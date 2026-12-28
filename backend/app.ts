import express, { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { hashPassword, verifyPassword, generateId, generateSecureToken, safeJsonParse } from './db';
import { backfillAnnouncementDeliveries, distributeAnnouncementAndPush } from './announcementService';
import { getFcmConfigStatus } from './fcmService';
import { BackupValidationError, exportChurchBackup, restoreChurchBackup } from './backupService';
import { processSyncPushBatch } from './syncService';
import { isAnnouncementForRecipient } from '../src/utils/churchLogic';
import {
  authorizeAttendanceAccess,
  computeUserAccessProfile,
  getAuthorizedDepartmentIds,
  isDirectDownloadAssetUrl,
  normalizePhoneDigits,
  registerEcosystemRoutes,
} from './ecosystemRoutes';
import type { Announcement, UserRole, UserPermissions } from '../src/types/church';

export interface CreateAppOptions {
  db: DatabaseSync;
  sessionSigningKey: string;
  backupDir?: string;
}

export interface AuthedUser {
  id: string;
  churchId: string | null;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  assignedDepartmentId: string | null;
  assignedDepartmentType: string | null;
  memberId: string | null;
  permissions: UserPermissions;
  status: string;
  avatarUrl: string;
}

interface AuthedRequest extends Request {
  user?: AuthedUser;
  authToken?: string;
}

const VALID_CHURCH_ROLES: UserRole[] = [
  'CHURCH_ADMIN',
  'PASTOR',
  'ADMINISTRATOR',
  'FINANCE_OFFICER',
  'SECRETARY',
  'DEPARTMENT_LEADER',
  'DEPARTMENT_ASSISTANT',
  'DEPARTMENT_SECRETARY',
  'DEPARTMENT_ORGANIZER',
  'DEPARTMENT_TREASURER',
  'MEMBER',
];

const VALID_PAYMENT_STATUSES = ['Recorded', 'Pending Verification', 'Reconciled'] as const;

export function createApp(options: CreateAppOptions) {
  const { db, sessionSigningKey, backupDir } = options;

  // Backfill delivery tracking for any announcements created prior to migration v3
  const announcementsWithoutDeliveries = db.prepare(`
    SELECT a.id FROM announcements a
    WHERE NOT EXISTS (SELECT 1 FROM announcement_deliveries d WHERE d.announcement_id = a.id)
  `).all() as { id: string }[];
  for (const row of announcementsWithoutDeliveries) {
    backfillAnnouncementDeliveries(db, row.id);
  }

  function mapUserRow(row: any): AuthedUser {
    return {
      id: row.id,
      churchId: row.church_id,
      fullName: row.full_name,
      email: row.email,
      phone: row.phone || '',
      role: row.role as UserRole,
      assignedDepartmentId: row.assigned_department_id || null,
      assignedDepartmentType: row.assigned_department_type || null,
      memberId: row.member_id || null,
      permissions: safeJsonParse<UserPermissions>(row.permissions_json, {
        viewFinanceSummary: false,
        recordFinance: false,
        editTransactions: false,
        manageCategories: false,
        approveMembers: false,
        manageSettings: false,
        exportReports: false,
        viewMemberAttendance: true,
      }),
      status: row.status,
      avatarUrl: row.avatar_url || '',
    };
  }

  function signSessionToken(rawToken: string): string {
    const sig = crypto.createHmac('sha256', sessionSigningKey).update(rawToken).digest('base64url');
    return `${rawToken}.${sig}`;
  }

  function verifySignedSessionToken(token: string): boolean {
    const dotIdx = token.lastIndexOf('.');
    if (dotIdx <= 0) return false;
    const rawToken = token.slice(0, dotIdx);
    const sig = token.slice(dotIdx + 1);
    const expected = crypto.createHmac('sha256', sessionSigningKey).update(rawToken).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expBuf);
  }

  function createSession(userId: string, churchId: string | null): string {
    const token = signSessionToken(generateSecureToken(32));
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    db.prepare(
      'INSERT INTO sessions (token, user_id, church_id, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(token, userId, churchId, expiresAt, now);
    return token;
  }

  function writeAuditLog(
    churchId: string | null,
    actorUserId: string,
    actorName: string,
    action: string,
    entityType: string,
    entityId: string,
    beforeObj?: unknown,
    afterObj?: unknown
  ): void {
    db.prepare(`
      INSERT INTO audit_logs (id, church_id, actor_user_id, actor_name, action, entity_type, entity_id, before_json, after_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      generateId('aud'),
      churchId,
      actorUserId,
      actorName,
      action,
      entityType,
      entityId,
      beforeObj !== undefined ? JSON.stringify(beforeObj) : '',
      afterObj !== undefined ? JSON.stringify(afterObj) : '',
      new Date().toISOString()
    );
  }

  function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || !verifySignedSessionToken(token)) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const session = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token) as any;
    if (!session || new Date(session.expires_at).getTime() < Date.now()) {
      res.status(401).json({ error: 'Session expired or invalid.' });
      return;
    }
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(session.user_id) as any;
    if (!userRow || userRow.status !== 'active') {
      res.status(403).json({ error: 'Account is disabled or unavailable.' });
      return;
    }
    req.user = mapUserRow(userRow);
    req.authToken = token;
    next();
  }

  function requireRoles(...roles: UserRole[]) {
    return (req: AuthedRequest, res: Response, next: NextFunction): void => {
      if (!req.user || !roles.includes(req.user.role)) {
        res.status(403).json({ error: 'You do not have permission to perform this action.' });
        return;
      }
      next();
    };
  }

  function requireChurchContext(req: AuthedRequest, res: Response, next: NextFunction): void {
    const user = req.user;
    if (!user?.churchId) {
      res.status(403).json({ error: 'Active church workspace required for this action.' });
      return;
    }
    const queryChurchId = typeof req.query?.churchId === 'string' ? req.query.churchId.trim() : '';
    if (queryChurchId && queryChurchId !== user.churchId) {
      res.status(403).json({ error: 'Cross-church query parameter access denied.' });
      return;
    }
    if (
      req.path !== '/api/sync/push' &&
      req.body &&
      typeof req.body === 'object' &&
      !Array.isArray(req.body) &&
      typeof req.body.churchId === 'string' &&
      req.body.churchId.trim() &&
      req.body.churchId.trim() !== user.churchId
    ) {
      res.status(403).json({ error: 'Cross-church request body access denied.' });
      return;
    }
    next();
  }

  function ensureIdAvailable(table: string, id: unknown): boolean {
    if (typeof id !== 'string' || !id.trim()) return true;
    const row = db.prepare(`SELECT id FROM ${table} WHERE id = ?`).get(id.trim());
    return !row;
  }

  function mapChurchRow(c: any) {
    return {
      id: c.id,
      churchCode: c.church_code,
      name: c.name,
      logoUrl: c.logo_url || '',
      contactNumber: c.contact_number,
      email: c.email || '',
      location: c.location,
      region: c.region,
      district: c.district,
      country: c.country,
      denomination: c.denomination || '',
      foundingDate: c.founding_date || '',
      pastorName: c.pastor_name,
      adminName: c.admin_name,
      currency: c.currency || 'GHS',
      requireApprovalForInvites: Boolean(c.require_approval_for_invites),
      welcomeIntro: c.welcome_intro || '',
      version: c.version,
      createdAt: c.created_at,
      updatedAt: c.updated_at,
      syncStatus: 'synced' as const,
    };
  }

  function mapMemberRow(m: any, limitedForMember = false) {
    return {
      id: m.id,
      churchId: m.church_id,
      membershipNumber: m.membership_number,
      fullName: m.full_name,
      photoUrl: m.photo_url || '',
      gender: m.gender,
      dateOfBirth: limitedForMember ? '' : m.date_of_birth || '',
      phone: limitedForMember ? '' : m.phone,
      email: limitedForMember ? '' : m.email || '',
      residentialAddress: limitedForMember ? '' : m.residential_address,
      community: m.community,
      region: m.region,
      emergencyContact: limitedForMember ? '' : m.emergency_contact || '',
      occupation: m.occupation || '',
      maritalStatus: m.marital_status || 'Single',
      dateJoined: m.date_joined,
      baptismStatus: m.baptism_status,
      baptismDate: m.baptism_date || '',
      departmentId: m.department_id || '',
      departmentName: m.department_name || '',
      ministry: m.ministry || '',
      membershipCategory: m.membership_category,
      assignedLeader: m.assigned_leader || '',
      membershipStatus: m.membership_status,
      previousChurch: limitedForMember ? '' : m.previous_church || '',
      referredByMemberId: m.referred_by_member_id || '',
      invitationId: m.invitation_id || '',
      qrPayload: m.qr_payload,
      history: limitedForMember ? [] : safeJsonParse(m.history_json, []),
      version: m.version,
      createdAt: m.created_at,
      updatedAt: m.updated_at,
      syncStatus: 'synced' as const,
    };
  }

  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'ecclesia-register', timestamp: new Date().toISOString() });
  });

  // ── AUTHENTICATION & ONBOARDING ─────────────────────────────────────────────
  app.get('/api/auth/demo-accounts', (_req, res) => {
    if (process.env.DISABLE_DEMO_LOGIN === 'true') {
      res.json({ enabled: false, accounts: [] });
      return;
    }
    const rows = db
      .prepare(`
        SELECT u.id, u.full_name, u.email, u.role, u.assigned_department_type, c.name as church_name
        FROM users u
        LEFT JOIN churches c ON c.id = u.church_id
        WHERE u.status = 'active'
        ORDER BY CASE u.role
          WHEN 'CHURCH_ADMIN' THEN 1
          WHEN 'PASTOR' THEN 2
          WHEN 'FINANCE_OFFICER' THEN 3
          WHEN 'SECRETARY' THEN 4
          WHEN 'DEPARTMENT_LEADER' THEN 5
          WHEN 'MEMBER' THEN 6
          WHEN 'SUPER_ADMIN' THEN 7
          ELSE 8 END
      `)
      .all() as any[];

    res.json({
      enabled: true,
      accounts: rows.map((r) => ({
        id: r.id,
        fullName: r.full_name,
        email: r.email,
        role: r.role,
        departmentType: r.assigned_department_type,
        churchName: r.church_name || 'Platform Administration',
      })),
    });
  });

  app.post('/api/auth/demo-role', (req, res) => {
    if (process.env.DISABLE_DEMO_LOGIN === 'true') {
      res.status(403).json({ error: 'Demo quick login is disabled in production.' });
      return;
    }
    const { userId } = req.body || {};
    if (!userId || typeof userId !== 'string') {
      res.status(400).json({ error: 'User ID is required.' });
      return;
    }
    const userRow = db.prepare('SELECT * FROM users WHERE id = ? AND status = ?').get(userId, 'active') as any;
    if (!userRow) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const user = mapUserRow(userRow);
    const accessProfile = computeUserAccessProfile(db, user);
    const token = createSession(user.id, user.churchId);
    const church = user.churchId
      ? mapChurchRow(db.prepare('SELECT * FROM churches WHERE id = ?').get(user.churchId))
      : null;
    res.json({ token, user: { ...user, accessProfile }, church });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, phone, identifier, password } = req.body || {};
    const rawIdentifier = String(identifier || email || phone || '').trim();
    if (!rawIdentifier || !password || typeof password !== 'string') {
      res.status(400).json({ error: 'Email or phone number and password are required.' });
      return;
    }
    let userRow = db.prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?)').get(rawIdentifier) as any;
    if (!userRow) {
      const targetDigits = normalizePhoneDigits(rawIdentifier);
      if (targetDigits.length >= 7) {
        const candidates = db.prepare('SELECT * FROM users WHERE phone IS NOT NULL AND phone != \'\'').all() as any[];
        userRow = candidates.find((u) => {
          const stored = normalizePhoneDigits(u.phone);
          return stored === targetDigits || (stored.length >= 9 && targetDigits.length >= 9 && stored.slice(-9) === targetDigits.slice(-9));
        });
      }
    }
    const configuredSuperPass = process.env.SUPER_ADMIN_PASSCODE?.trim();
    const matchesEnvSuperPass =
      Boolean(configuredSuperPass) &&
      userRow?.role === 'SUPER_ADMIN' &&
      crypto.timingSafeEqual(
        crypto.createHash('sha256').update(password).digest(),
        crypto.createHash('sha256').update(configuredSuperPass!).digest()
      );
    if (!userRow || (!verifyPassword(password, userRow.password_hash) && !matchesEnvSuperPass)) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }
    if (userRow.status !== 'active') {
      res.status(403).json({ error: 'This account has been disabled by an administrator.' });
      return;
    }
    const user = mapUserRow(userRow);
    const accessProfile = computeUserAccessProfile(db, user);
    const token = createSession(user.id, user.churchId);
    const church = user.churchId
      ? mapChurchRow(db.prepare('SELECT * FROM churches WHERE id = ?').get(user.churchId))
      : null;
    res.json({ token, user: { ...user, accessProfile }, church });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.authToken) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(req.authToken);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const accessProfile = computeUserAccessProfile(db, user);
    const church = user.churchId
      ? mapChurchRow(db.prepare('SELECT * FROM churches WHERE id = ?').get(user.churchId))
      : null;
    res.json({ user: { ...user, accessProfile }, church });
  });

  app.post('/api/churches/register', (req, res) => {
    const body = req.body || {};
    const requiredFields = ['name', 'contactNumber', 'location', 'region', 'district', 'country', 'pastorName', 'adminName', 'adminEmail', 'adminPassword'];
    for (const field of requiredFields) {
      if (!body[field] || typeof body[field] !== 'string' || !body[field].trim()) {
        res.status(400).json({ error: `Missing required field: ${field}` });
        return;
      }
    }
    if (body.adminPassword.length < 6) {
      res.status(400).json({ error: 'Administrator password must be at least 6 characters.' });
      return;
    }

    const dupChurch = db
      .prepare('SELECT id FROM churches WHERE (LOWER(name) = LOWER(?) AND LOWER(district) = LOWER(?)) OR contact_number = ?')
      .get(body.name.trim(), body.district.trim(), body.contactNumber.trim()) as any;
    if (dupChurch) {
      res.status(409).json({ error: 'A church with this name/district or contact number is already registered.' });
      return;
    }

    const dupEmail = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(body.adminEmail.trim()) as any;
    if (dupEmail) {
      res.status(409).json({ error: 'An account with this administrator email already exists.' });
      return;
    }

    const now = new Date().toISOString();
    const churchId = generateId('church');
    const codeSuffix = String(Math.floor(10000 + Math.random() * 89999));
    const countryPrefix = (body.country.trim().slice(0, 2) || 'GH').toUpperCase();
    const churchCode = `CH-${countryPrefix}-${codeSuffix}`;

    db.prepare(`
      INSERT INTO churches (
        id, church_code, name, logo_url, contact_number, email, location, region, district,
        country, denomination, founding_date, pastor_name, admin_name, currency,
        require_approval_for_invites, welcome_intro, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      churchId,
      churchCode,
      body.name.trim(),
      body.logoUrl || '',
      body.contactNumber.trim(),
      (body.email || '').trim(),
      body.location.trim(),
      body.region.trim(),
      body.district.trim(),
      body.country.trim(),
      (body.denomination || '').trim(),
      (body.foundingDate || '').trim(),
      body.pastorName.trim(),
      body.adminName.trim(),
      body.currency || 'GHS',
      1,
      body.welcomeIntro || `Welcome to ${body.name.trim()}. We look forward to worshipping with you.`,
      1,
      now,
      now
    );

    const defaultInc = ['Tithes', 'Sunday Offerings', 'Special Offerings', 'Donations', 'Fundraising', 'Building Projects', 'Welfare Contributions', 'Mission Contributions', 'Other Income'];
    const defaultExp = ['Salaries and Allowances', 'Utilities', 'Transportation', 'Church Maintenance', 'Welfare', 'Missions', 'Events', 'Equipment', 'Building Projects', 'Other Expenses'];
    const insertCat = db.prepare(`
      INSERT INTO financial_categories (id, church_id, kind, name, description, code, is_default, status, version, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, 'active', 1, ?, ?)
    `);
    defaultInc.forEach((n, idx) => insertCat.run(generateId('cat'), churchId, 'income', n, `${n} default category`, `INC-0${idx + 1}`, now, now));
    defaultExp.forEach((n, idx) => insertCat.run(generateId('cat'), churchId, 'expense', n, `${n} default category`, `EXP-0${idx + 1}`, now, now));

    const starterDepts = [
      ['Youth Ministry', 'youth'],
      ["Children's Ministry", 'children'],
      ['Choir & Music', 'choir'],
      ['Ushering', 'ushering'],
      ['Evangelism', 'evangelism'],
      ["Women's Ministry", 'women'],
      ["Men's Ministry", 'men'],
      ['Prayer Team', 'prayer'],
      ['Welfare', 'welfare'],
      ['Media Team', 'media'],
    ];
    const insertDept = db.prepare(`
      INSERT INTO departments (id, church_id, name, type, description, meeting_schedule, custom_modules_json, permissions_json, reporting_fields_json, version, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    starterDepts.forEach(([name, type]) => {
      insertDept.run(
        generateId('dept'),
        churchId,
        name,
        type,
        `${name} department`,
        'Weekly Schedule',
        JSON.stringify([type]),
        JSON.stringify({ canRecordAttendance: true, canPublishAnnouncements: true, canSubmitReports: true, restrictedPrivacy: type === 'children' || type === 'prayer' || type === 'welfare' }),
        JSON.stringify(['attendanceCount', 'activitiesCompleted', 'challenges', 'needs']),
        now,
        now
      );
    });

    const adminUserId = generateId('usr');
    const perms: UserPermissions = {
      viewFinanceSummary: true,
      recordFinance: true,
      editTransactions: true,
      manageCategories: true,
      approveMembers: true,
      manageSettings: true,
      exportReports: true,
      viewMemberAttendance: true,
    };

    db.prepare(`
      INSERT INTO users (
        id, church_id, full_name, email, phone, password_hash, role, permissions_json, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'CHURCH_ADMIN', ?, 'active', ?, ?)
    `).run(
      adminUserId,
      churchId,
      body.adminName.trim(),
      body.adminEmail.trim(),
      (body.adminPhone || body.contactNumber).trim(),
      hashPassword(body.adminPassword),
      JSON.stringify(perms),
      now,
      now
    );

    const token = createSession(adminUserId, churchId);
    const church = mapChurchRow(db.prepare('SELECT * FROM churches WHERE id = ?').get(churchId));
    const user = mapUserRow(db.prepare('SELECT * FROM users WHERE id = ?').get(adminUserId));
    writeAuditLog(churchId, adminUserId, user.fullName, 'CHURCH_REGISTERED', 'church', churchId, null, { name: church.name, churchCode });
    res.status(201).json({ token, user, church });
  });

  // ── PUBLIC INVITATION & APP RELEASE ENDPOINTS ───────────────────────────────
  app.get('/api/public/invite/:token', (req, res) => {
    const inv = db.prepare('SELECT * FROM church_invitations WHERE token = ?').get(req.params.token) as any;
    if (!inv || inv.status !== 'active') {
      res.status(404).json({ error: 'This church invitation link is invalid, disabled, or revoked.' });
      return;
    }
    const c = db.prepare('SELECT * FROM churches WHERE id = ?').get(inv.church_id) as any;
    if (!c) {
      res.status(404).json({ error: 'Associated church not found.' });
      return;
    }
    res.json({
      invitationId: inv.id,
      invitingMemberName: inv.inviting_member_name,
      church: {
        id: c.id,
        churchCode: c.church_code,
        name: c.name,
        logoUrl: c.logo_url || '',
        location: c.location,
        region: c.region,
        district: c.district,
        country: c.country,
        contactNumber: c.contact_number,
        welcomeIntro: c.welcome_intro || `Welcome to ${c.name}.`,
        requireApprovalForInvites: Boolean(c.require_approval_for_invites),
      },
    });
  });

  app.post('/api/public/invite/:token/register', (req, res) => {
    const inv = db.prepare('SELECT * FROM church_invitations WHERE token = ?').get(req.params.token) as any;
    if (!inv || inv.status !== 'active') {
      res.status(404).json({ error: 'Invitation link is no longer active.' });
      return;
    }
    const c = db.prepare('SELECT * FROM churches WHERE id = ?').get(inv.church_id) as any;
    const { fullName, phone, email, gender, community, residentialAddress } = req.body || {};
    if (!fullName || !phone || !community || !residentialAddress) {
      res.status(400).json({ error: 'Full name, phone number, community, and residential address are required.' });
      return;
    }

    const existingMember = db.prepare('SELECT id FROM members WHERE church_id = ? AND phone = ?').get(inv.church_id, phone.trim()) as any;
    if (existingMember) {
      res.status(409).json({ error: 'A member with this phone number is already registered in this church.' });
      return;
    }
    const existingReferral = db
      .prepare('SELECT id FROM referral_records WHERE church_id = ? AND applicant_phone = ? AND approval_status = ?')
      .get(inv.church_id, phone.trim(), 'pending') as any;
    if (existingReferral) {
      res.status(409).json({ error: 'A registration request with this phone number is already awaiting approval.' });
      return;
    }

    const now = new Date().toISOString();
    const refId = generateId('ref');
    const requiresApproval = Boolean(c?.require_approval_for_invites ?? 1);
    let createdMemberId = '';

    if (!requiresApproval) {
      createdMemberId = generateId('mem');
      const countRow = db.prepare('SELECT COUNT(*) as cnt FROM members WHERE church_id = ?').get(inv.church_id) as { cnt: number };
      const prefix = c.name.split(/\s+/).map((w: string) => w[0]).join('').toUpperCase().slice(0, 3) || 'CHR';
      const memNum = `${prefix}-${new Date().getFullYear()}-${String(countRow.cnt + 1).padStart(4, '0')}`;
      db.prepare(`
        INSERT INTO members (
          id, church_id, membership_number, full_name, gender, phone, email, residential_address,
          community, region, date_joined, baptism_status, membership_category, membership_status,
          referred_by_member_id, invitation_id, qr_payload, history_json, version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Not Baptized', 'Visitor', 'Active', ?, ?, ?, ?, 1, ?, ?)
      `).run(
        createdMemberId,
        inv.church_id,
        memNum,
        fullName.trim(),
        gender || 'Other',
        phone.trim(),
        (email || '').trim(),
        residentialAddress.trim(),
        community.trim(),
        c.region || 'Greater Accra',
        now.slice(0, 10),
        inv.inviting_member_id,
        inv.id,
        JSON.stringify({ churchId: inv.church_id, memberId: createdMemberId, ref: memNum }),
        JSON.stringify([{ date: now.slice(0, 10), action: 'Joined via Invitation', details: `Invited by ${inv.inviting_member_name}`, actor: 'Public Invitation' }]),
        now,
        now
      );
    }

    db.prepare(`
      INSERT INTO referral_records (
        id, church_id, invitation_id, inviting_member_id, inviting_member_name,
        applicant_name, applicant_phone, applicant_email, applicant_gender,
        applicant_community, applicant_address, registered_member_id, approval_status, referral_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      refId,
      inv.church_id,
      inv.id,
      inv.inviting_member_id,
      inv.inviting_member_name,
      fullName.trim(),
      phone.trim(),
      (email || '').trim(),
      gender || 'Other',
      community.trim(),
      residentialAddress.trim(),
      createdMemberId,
      requiresApproval ? 'pending' : 'approved',
      requiresApproval ? 'submitted' : 'joined',
      now,
      now
    );

    db.prepare('UPDATE church_invitations SET usage_count = usage_count + 1, updated_at = ? WHERE id = ?').run(now, inv.id);
    res.status(201).json({
      id: refId,
      approvalStatus: requiresApproval ? 'pending' : 'approved',
      message: requiresApproval
        ? 'Your registration has been submitted and is awaiting church administrator approval.'
        : 'Welcome! Your membership registration has been confirmed.',
    });
  });

  const releaseCache: { fetchedAt: number; repo: string; releases: any[] } = {
    fetchedAt: 0,
    repo: '',
    releases: [],
  };

  async function fetchLiveGitHubReleases(cleanRepo: string): Promise<any[]> {
    const nowMs = Date.now();
    if (releaseCache.repo === cleanRepo && nowMs - releaseCache.fetchedAt < 5 * 60 * 1000 && releaseCache.releases.length > 0) {
      return releaseCache.releases;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const ghRes = await fetch(`https://api.github.com/repos/${cleanRepo}/releases?per_page=15`, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Ecclesia-Register-Server',
        },
        signal: controller.signal,
      });
      if (!ghRes.ok) return releaseCache.repo === cleanRepo ? releaseCache.releases : [];
      const ghReleases = (await ghRes.json()) as any[];
      if (!Array.isArray(ghReleases)) return [];

      const parsed: any[] = [];
      for (const rel of ghReleases) {
        if (rel?.draft) continue;
        const assets = Array.isArray(rel.assets) ? rel.assets : [];
        for (const asset of assets) {
          const name = String(asset?.name || '');
          const nameLower = name.toLowerCase();
          const url = String(asset?.browser_download_url || '');
          const platform: 'android' | 'windows' | null = nameLower.endsWith('.apk')
            ? 'android'
            : nameLower.endsWith('.exe')
            ? 'windows'
            : null;
          if (!platform || !isDirectDownloadAssetUrl(url, platform)) continue;
          const published = String(rel.published_at || rel.created_at || new Date().toISOString());
          parsed.push({
            id: `gh_${rel.id}_${asset.id}`,
            platform,
            version: String(rel.tag_name || rel.name || 'release'),
            minSupportedVersion: '',
            releaseDate: published.slice(0, 10),
            releaseNotes: String(rel.body || rel.name || '').trim() || `Verified ${platform} release asset from GitHub Releases.`,
            downloadUrl: url,
            fileName: name,
            sizeBytes: Number(asset.size || 0),
            releaseTag: String(rel.tag_name || ''),
            sha256: '',
            isVerified: true,
            hasDirectAsset: true,
            createdAt: published,
          });
        }
      }
      parsed.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      releaseCache.fetchedAt = nowMs;
      releaseCache.repo = cleanRepo;
      releaseCache.releases = parsed;
      return parsed;
    } catch {
      return releaseCache.repo === cleanRepo ? releaseCache.releases : [];
    } finally {
      clearTimeout(timer);
    }
  }

  app.get('/api/public/releases', async (_req, res) => {
    const rows = db.prepare('SELECT * FROM app_releases ORDER BY created_at DESC').all() as any[];
    const repo = (process.env.GITHUB_RELEASE_REPO || 'ankomahkingsley2468-beep/ecclesia-register2').trim();
    const cleanRepo = repo.replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '');
    const githubReleasesUrl = cleanRepo ? `https://github.com/${cleanRepo}/releases` : '';

    const dbReleases = rows.map((r) => {
      const platform: 'android' | 'windows' = r.platform === 'windows' ? 'windows' : 'android';
      const hasDirectAsset = isDirectDownloadAssetUrl(r.download_url, platform);
      return {
        id: r.id,
        platform,
        version: r.version,
        minSupportedVersion: r.min_supported_version,
        releaseDate: r.release_date,
        releaseNotes: r.release_notes,
        downloadUrl: r.download_url,
        fileName: r.file_name,
        sizeBytes: 0,
        releaseTag: '',
        sha256: r.sha256,
        isVerified: Boolean(r.is_verified),
        hasDirectAsset,
        createdAt: r.created_at,
      };
    });

    const liveReleases = cleanRepo ? await fetchLiveGitHubReleases(cleanRepo) : [];
    const liveAndroid = liveReleases.filter((r) => r.platform === 'android');
    const liveWindows = liveReleases.filter((r) => r.platform === 'windows');

    // Always prefer verified live GitHub release assets; fall back honestly to DB records
    const merged: any[] = [];
    if (liveAndroid.length > 0) {
      merged.push(...liveAndroid);
    } else {
      merged.push(...dbReleases.filter((r) => r.platform === 'android'));
    }
    if (liveWindows.length > 0) {
      merged.push(...liveWindows);
    } else {
      merged.push(...dbReleases.filter((r) => r.platform === 'windows'));
    }

    res.json({
      githubReleasesUrl,
      releases: merged,
    });
  });

  app.get('/api/releases/manifest/:platform', (req, res) => {
    const platform = req.params.platform === 'windows' ? 'windows' : 'android';
    const rel = db
      .prepare('SELECT * FROM app_releases WHERE platform = ? AND is_verified = 1 ORDER BY created_at DESC LIMIT 1')
      .get(platform) as any;
    if (!rel) {
      res.status(404).json({ error: 'No verified release found for this platform.' });
      return;
    }
    res.json({
      platform: rel.platform,
      version: rel.version,
      fileName: rel.file_name,
      releaseDate: rel.release_date,
      releaseNotes: rel.release_notes,
      sha256: rel.sha256,
      githubRepo: process.env.GITHUB_RELEASE_REPO || 'Configure GITHUB_RELEASE_REPO or publish via .github/workflows',
      installationGuide:
        platform === 'android'
          ? [
              '1. Build or download ChurchManagement.apk from the verified GitHub Release.',
              '2. On Android, allow installation from trusted source when prompted.',
              '3. Open Ecclesia Register and enter your Church Code or scan your Church Invitation QR.',
            ]
          : [
              '1. Build or download ChurchManagement-Setup.exe from the verified Windows GitHub Release.',
              '2. Run ChurchManagement-Setup.exe to install desktop and Start Menu shortcuts.',
              '3. Upgrades preserve your local SQLite database automatically.',
            ],
    });
  });

  // ── PROTECTED WORKSPACE SNAPSHOT (STRICT CHURCH & ROLE ISOLATION) ───────────
  app.get('/api/workspace', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role === 'SUPER_ADMIN') {
      const churches = (db.prepare('SELECT * FROM churches ORDER BY created_at DESC').all() as any[]).map(mapChurchRow);
      const stats = churches.map((ch) => {
        const mCnt = (db.prepare('SELECT COUNT(*) as c FROM members WHERE church_id = ?').get(ch.id) as any).c;
        const uCnt = (db.prepare('SELECT COUNT(*) as c FROM users WHERE church_id = ?').get(ch.id) as any).c;
        return { churchId: ch.id, churchName: ch.name, churchCode: ch.churchCode, region: ch.region, memberCount: mCnt, userCount: uCnt };
      });
      const releases = db.prepare('SELECT * FROM app_releases ORDER BY created_at DESC').all() as any[];
      const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 60').all() as any[];
      const users = (db.prepare('SELECT id, church_id, full_name, email, phone, role, status, created_at FROM users ORDER BY created_at DESC').all() as any[]);
      res.json({
        mode: 'SUPER_ADMIN',
        churches,
        churchStats: stats,
        releases: releases.map((r) => ({
          id: r.id, platform: r.platform, version: r.version, minSupportedVersion: r.min_supported_version,
          releaseDate: r.release_date, releaseNotes: r.release_notes, downloadUrl: r.download_url,
          fileName: r.file_name, sha256: r.sha256, isVerified: Boolean(r.is_verified), createdAt: r.created_at,
        })),
        users,
        auditLogs: auditLogs.map((a) => ({
          id: a.id, churchId: a.church_id, actorUserId: a.actor_user_id, actorName: a.actor_name,
          action: a.action, entityType: a.entity_type, entityId: a.entity_id,
          beforeJson: a.before_json, afterJson: a.after_json, createdAt: a.created_at,
        })),
      });
      return;
    }

    const queryChurchId = typeof req.query?.churchId === 'string' ? req.query.churchId.trim() : '';
    if (queryChurchId && queryChurchId !== user.churchId) {
      res.status(403).json({ error: 'Cross-church workspace query access denied.' });
      return;
    }
    if (!user.churchId) {
      res.status(403).json({ error: 'Active church workspace required.' });
      return;
    }

    const churchId = user.churchId;
    const church = mapChurchRow(db.prepare('SELECT * FROM churches WHERE id = ?').get(churchId));
    const isMember = user.role === 'MEMBER';
    const isDeptLeader = user.role === 'DEPARTMENT_LEADER';
    const appointedDeptIds = new Set(getAuthorizedDepartmentIds(db, user));
    const appointedAttendanceDeptIds = new Set(getAuthorizedDepartmentIds(db, user, 'dept.attendance.record'));
    const canViewFinance =
      user.role === 'CHURCH_ADMIN' ||
      user.role === 'FINANCE_OFFICER' ||
      (user.role === 'PASTOR' && user.permissions.viewFinanceSummary);

    const rawMembers = db.prepare('SELECT * FROM members WHERE church_id = ? ORDER BY full_name ASC').all(churchId) as any[];
    const members = isMember
      ? rawMembers.map((m) =>
          m.id === user.memberId || (m.department_id && appointedDeptIds.has(m.department_id))
            ? mapMemberRow(m, false)
            : mapMemberRow(m, true)
        )
      : isDeptLeader
      ? rawMembers
          .filter((m) => m.department_id === user.assignedDepartmentId || m.id === user.memberId || appointedDeptIds.has(m.department_id))
          .map((m) => mapMemberRow(m, false))
      : rawMembers.map((m) => mapMemberRow(m, false));

    const departments = (db.prepare('SELECT * FROM departments WHERE church_id = ? ORDER BY name ASC').all(churchId) as any[]).map((d) => ({
      id: d.id,
      churchId: d.church_id,
      name: d.name,
      type: d.type,
      description: d.description || '',
      leaderMemberId: d.leader_member_id || '',
      leaderName: d.leader_name || '',
      assistantLeaderMemberId: d.assistant_leader_member_id || '',
      assistantLeaderName: d.assistant_leader_name || '',
      meetingSchedule: d.meeting_schedule || '',
      customModules: safeJsonParse(d.custom_modules_json, []),
      permissions: safeJsonParse(d.permissions_json, { canRecordAttendance: true, canPublishAnnouncements: true, canSubmitReports: true, restrictedPrivacy: false }),
      reportingFields: safeJsonParse(d.reporting_fields_json, []),
      version: d.version,
      createdAt: d.created_at,
      updatedAt: d.updated_at,
      syncStatus: 'synced' as const,
    }));

    const allAttendanceRows = db
      .prepare('SELECT * FROM attendance_records WHERE church_id = ? ORDER BY date DESC, arrival_time DESC')
      .all(churchId) as any[];
    const attendance = isMember
      ? allAttendanceRows.filter(
          (a) => a.member_id === user.memberId || (a.department_id && appointedAttendanceDeptIds.has(a.department_id))
        )
      : isDeptLeader
      ? allAttendanceRows.filter(
          (a) => a.member_id === user.memberId || (a.department_id && appointedAttendanceDeptIds.has(a.department_id))
        )
      : allAttendanceRows;

    const categories = canViewFinance || user.role === 'CHURCH_ADMIN' || user.role === 'FINANCE_OFFICER'
      ? (db.prepare('SELECT * FROM financial_categories WHERE church_id = ? ORDER BY kind ASC, name ASC').all(churchId) as any[]).map((c) => ({
          id: c.id, churchId: c.church_id, kind: c.kind, name: c.name, description: c.description || '',
          code: c.code || '', isDefault: Boolean(c.is_default), status: c.status, version: c.version,
          createdAt: c.created_at, updatedAt: c.updated_at, syncStatus: 'synced' as const,
        }))
      : [];

    const transactions = canViewFinance
      ? (db.prepare('SELECT * FROM financial_transactions WHERE church_id = ? ORDER BY date DESC, created_at DESC').all(churchId) as any[]).map((t) => ({
          id: t.id, churchId: t.church_id, kind: t.kind, categoryId: t.category_id, categoryName: t.category_name,
          amount: t.amount, currency: t.currency, date: t.date, paymentMethod: t.payment_method,
          transactionReference: t.transaction_reference || '', paymentStatus: t.payment_status,
          description: t.description || '', recordingOfficerId: t.recording_officer_id,
          recordingOfficerName: t.recording_officer_name, attachmentName: t.attachment_name || '',
          isCorrected: Boolean(t.is_corrected), correctionReason: t.correction_reason || '',
          version: t.version, createdAt: t.created_at, updatedAt: t.updated_at, syncStatus: 'synced' as const,
        }))
      : [];

    const events = (db.prepare('SELECT * FROM events WHERE church_id = ? ORDER BY date ASC').all(churchId) as any[]).map((e) => ({
      id: e.id, churchId: e.church_id, title: e.title, description: e.description || '',
      date: e.date, startTime: e.start_time, endTime: e.end_time, location: e.location,
      category: e.category, responsibleDepartmentId: e.responsible_department_id || '',
      responsibleDepartmentName: e.responsible_department_name || '',
      expectedParticipants: e.expected_participants,
      registeredMemberIds: safeJsonParse(e.registered_member_ids_json, []),
      status: e.status, version: e.version, createdAt: e.created_at, updatedAt: e.updated_at, syncStatus: 'synced' as const,
    }));

    const deptNameById = new Map(departments.map((d) => [d.id, d.name]));
    const myMemberRaw = user.memberId
      ? (rawMembers.find((m) => m.id === user.memberId) as any | undefined)
      : undefined;
    const mappedMemberProfile = myMemberRaw
      ? {
          id: myMemberRaw.id,
          churchId: myMemberRaw.church_id,
          departmentId: myMemberRaw.department_id || '',
          membershipCategory: myMemberRaw.membership_category || 'Full Member',
          membershipStatus: myMemberRaw.membership_status || 'Active',
        }
      : undefined;

    const allChurchAnnouncements: Announcement[] = (
      db.prepare('SELECT * FROM announcements WHERE church_id = ? ORDER BY published_at DESC').all(churchId) as any[]
    ).map((a) => ({
      id: a.id,
      churchId: a.church_id,
      title: a.title,
      body: a.body,
      priority: a.priority === 'emergency' ? 'emergency' : 'normal',
      targetType: (a.target_type || 'all') as Announcement['targetType'],
      targetDepartmentId: a.target_department_id || '',
      targetDepartmentName: a.target_department_id ? deptNameById.get(a.target_department_id) || '' : '',
      targetGroup: a.target_group || '',
      targetMemberIds: safeJsonParse<string[]>(a.target_member_ids_json, []),
      channels: safeJsonParse(a.channels_json, ['in_app']),
      deliveryStatus: a.delivery_status,
      scheduledFor: a.scheduled_for || '',
      publishedAt: a.published_at,
      authorName: a.author_name,
      version: a.version,
      createdAt: a.created_at,
      updatedAt: a.updated_at,
      syncStatus: 'synced' as const,
    }));

    const syncAckNow = new Date().toISOString();
    db.prepare(`
      UPDATE announcement_deliveries
      SET delivery_status = CASE
            WHEN delivery_status IN ('pending_delivery', 'push_sent', 'push_failed') THEN 'delivered_in_app'
            ELSE delivery_status
          END,
          delivered_at = CASE WHEN delivered_at = '' THEN ? ELSE delivered_at END,
          updated_at = ?
      WHERE church_id = ? AND (
        (recipient_user_id != '' AND recipient_user_id = ?) OR
        (recipient_member_id != '' AND recipient_member_id = ?)
      ) AND delivery_status != 'read'
    `).run(syncAckNow, syncAckNow, churchId, user.id, user.memberId || '__none__');

    const myDeliveryAnnIds = new Set(
      (
        db.prepare(`
          SELECT announcement_id FROM announcement_deliveries
          WHERE church_id = ? AND (
            (recipient_user_id != '' AND recipient_user_id = ?) OR
            (recipient_member_id != '' AND recipient_member_id = ?)
          )
        `).all(churchId, user.id, user.memberId || '__none__') as { announcement_id: string }[]
      ).map((r) => r.announcement_id)
    );

    const announcements = allChurchAnnouncements.filter(
      (a) => isAnnouncementForRecipient(a, user, mappedMemberProfile) || myDeliveryAnnIds.has(a.id)
    );

    const canViewAllDeliveries = ['CHURCH_ADMIN', 'PASTOR', 'SECRETARY', 'DEPARTMENT_LEADER'].includes(user.role);
    const announcementDeliveries = (
      canViewAllDeliveries
        ? (db.prepare('SELECT * FROM announcement_deliveries WHERE church_id = ? ORDER BY updated_at DESC').all(churchId) as any[])
        : (db.prepare(`
            SELECT * FROM announcement_deliveries
            WHERE church_id = ? AND (
              (recipient_user_id != '' AND recipient_user_id = ?) OR
              (recipient_member_id != '' AND recipient_member_id = ?)
            )
            ORDER BY updated_at DESC
          `).all(churchId, user.id, user.memberId || '__none__') as any[])
    ).map((d) => ({
      id: d.id,
      churchId: d.church_id,
      announcementId: d.announcement_id,
      recipientUserId: d.recipient_user_id || '',
      recipientMemberId: d.recipient_member_id || '',
      recipientName: d.recipient_name,
      deliveryChannel: d.delivery_channel,
      deliveryStatus: d.delivery_status,
      fcmMessageId: d.fcm_message_id || '',
      errorMessage: d.error_message || '',
      deliveredAt: d.delivered_at || '',
      readAt: d.read_at || '',
      createdAt: d.created_at,
      updatedAt: d.updated_at,
    }));

    const invitations = (isMember
      ? db.prepare('SELECT * FROM church_invitations WHERE church_id = ? AND inviting_member_id = ? ORDER BY created_at DESC').all(churchId, user.memberId || '')
      : db.prepare('SELECT * FROM church_invitations WHERE church_id = ? ORDER BY created_at DESC').all(churchId)) as any[];

    const referrals = (isMember
      ? db.prepare('SELECT * FROM referral_records WHERE church_id = ? AND inviting_member_id = ? ORDER BY created_at DESC').all(churchId, user.memberId || '')
      : db.prepare('SELECT * FROM referral_records WHERE church_id = ? ORDER BY created_at DESC').all(churchId)) as any[];

    const secretaryNotes = (user.role === 'SECRETARY' || user.role === 'CHURCH_ADMIN' || user.role === 'PASTOR')
      ? (db.prepare('SELECT * FROM secretary_notes WHERE church_id = ? ORDER BY pinned DESC, updated_at DESC').all(churchId) as any[]).map((n) => ({
          id: n.id, churchId: n.church_id, authorUserId: n.author_user_id, folder: n.folder,
          title: n.title, content: n.content, pinned: Boolean(n.pinned), linkedMeetingId: n.linked_meeting_id || '',
          history: safeJsonParse(n.history_json, []), version: n.version, createdAt: n.created_at, updatedAt: n.updated_at, syncStatus: 'synced' as const,
        }))
      : [];

    const meetingMinutes = (user.role === 'SECRETARY' || user.role === 'CHURCH_ADMIN' || user.role === 'PASTOR')
      ? (db.prepare('SELECT * FROM meeting_minutes WHERE church_id = ? ORDER BY date DESC').all(churchId) as any[]).map((m) => ({
          id: m.id, churchId: m.church_id, title: m.title, date: m.date, venue: m.venue,
          chairperson: m.chairperson, secretaryName: m.secretary_name,
          attendees: safeJsonParse(m.attendees_json, []), agenda: m.agenda, discussions: m.discussions,
          decisions: m.decisions, actionPoints: safeJsonParse(m.action_points_json, []),
          approvalStatus: m.approval_status, approvedBy: m.approved_by || '',
          version: m.version, createdAt: m.created_at, updatedAt: m.updated_at, syncStatus: 'synced' as const,
        }))
      : [];

    const canReadActivities = !isMember || appointedDeptIds.size > 0;
    const departmentActivities = canReadActivities
      ? (db.prepare('SELECT * FROM department_activities WHERE church_id = ? ORDER BY date DESC').all(churchId) as any[])
          .filter((a) => (!isDeptLeader && !isMember) || appointedDeptIds.has(a.department_id) || a.department_id === user.assignedDepartmentId)
          .map((a) => ({
            id: a.id, churchId: a.church_id, departmentId: a.department_id, title: a.title,
            activityType: a.activity_type, date: a.date, notes: a.notes, privacyLevel: a.privacy_level,
            metadata: safeJsonParse(a.metadata_json, {}), createdBy: a.created_by,
            version: a.version, createdAt: a.created_at, updatedAt: a.updated_at, syncStatus: 'synced' as const,
          }))
      : [];

    const reportDeptIds = new Set(getAuthorizedDepartmentIds(db, user, 'dept.reports.draft'));
    const canReadReports = !isMember || reportDeptIds.size > 0;
    const departmentReports = canReadReports
      ? (db.prepare('SELECT * FROM department_reports WHERE church_id = ? ORDER BY created_at DESC').all(churchId) as any[])
          .filter((r) => (!isDeptLeader && !isMember) || reportDeptIds.has(r.department_id) || r.department_id === user.assignedDepartmentId)
          .map((r) => ({
            id: r.id, churchId: r.church_id, departmentId: r.department_id, departmentName: r.department_name,
            submittedByUserId: r.submitted_by_user_id, submittedByName: r.submitted_by_name,
            periodType: r.period_type, periodLabel: r.period_label, summary: r.summary,
            attendanceCount: r.attendance_count, activitiesCompleted: r.activities_completed,
            challenges: r.challenges, needs: r.needs, status: r.status,
            reviewerId: r.reviewer_id || '', reviewerComments: r.reviewer_comments || '',
            reviewedAt: r.reviewed_at || '', version: r.version, createdAt: r.created_at, updatedAt: r.updated_at, syncStatus: 'synced' as const,
          }))
      : [];

    const profileRequests = (user.role === 'CHURCH_ADMIN' || user.role === 'PASTOR')
      ? (db.prepare('SELECT * FROM member_profile_requests WHERE church_id = ? ORDER BY created_at DESC').all(churchId) as any[])
      : (db.prepare('SELECT * FROM member_profile_requests WHERE church_id = ? AND member_id = ? ORDER BY created_at DESC').all(churchId, user.memberId || '') as any[]);

    const users = user.role === 'CHURCH_ADMIN'
      ? (db.prepare('SELECT * FROM users WHERE church_id = ? ORDER BY created_at DESC').all(churchId) as any[]).map(mapUserRow)
      : [];

    const auditLogs = (user.role === 'CHURCH_ADMIN' || user.role === 'FINANCE_OFFICER' || user.role === 'PASTOR')
      ? (db.prepare('SELECT * FROM audit_logs WHERE church_id = ? ORDER BY created_at DESC LIMIT 80').all(churchId) as any[]).map((a) => ({
          id: a.id, churchId: a.church_id, actorUserId: a.actor_user_id, actorName: a.actor_name,
          action: a.action, entityType: a.entity_type, entityId: a.entity_id,
          beforeJson: a.before_json, afterJson: a.after_json, createdAt: a.created_at,
        }))
      : [];

    const bibleBookmarks = (db.prepare('SELECT * FROM bible_bookmarks WHERE user_id = ? ORDER BY created_at DESC').all(user.id) as any[]).map((b) => ({
      id: b.id, userId: b.user_id, churchId: b.church_id, translation: b.translation,
      book: b.book, chapter: b.chapter, verse: b.verse, verseText: b.verse_text,
      highlightColor: b.highlight_color, createdAt: b.created_at,
    }));

    const bibleNotes = (db.prepare('SELECT * FROM bible_notes WHERE user_id = ? ORDER BY updated_at DESC').all(user.id) as any[]).map((n) => ({
      id: n.id, userId: n.user_id, churchId: n.church_id, translation: n.translation,
      book: n.book, chapter: n.chapter, verse: n.verse, noteText: n.note_text,
      createdAt: n.created_at, updatedAt: n.updated_at,
    }));

    const releases = (db.prepare('SELECT * FROM app_releases WHERE is_verified = 1 ORDER BY created_at DESC').all() as any[]).map((r) => ({
      id: r.id, platform: r.platform, version: r.version, minSupportedVersion: r.min_supported_version,
      releaseDate: r.release_date, releaseNotes: r.release_notes, downloadUrl: r.download_url,
      fileName: r.file_name, sha256: r.sha256, isVerified: Boolean(r.is_verified), createdAt: r.created_at,
    }));

    res.json({
      mode: user.role,
      church,
      members,
      departments,
      attendance: attendance.map((a) => ({
        id: a.id, churchId: a.church_id, memberId: a.member_id, memberName: a.member_name,
        membershipNumber: a.membership_number, date: a.date, serviceType: a.service_type,
        departmentId: a.department_id || '', eventId: a.event_id || '', arrivalTime: a.arrival_time,
        method: a.method, recordedBy: a.recorded_by,
        attendanceStatus: a.attendance_status || 'present',
        isCorrection: Boolean(a.is_correction),
        correctionNote: a.correction_note || '',
        correctedBy: a.corrected_by || '',
        correctedAt: a.corrected_at || '',
        version: a.version, createdAt: a.created_at, updatedAt: a.updated_at, syncStatus: 'synced' as const,
      })),
      categories,
      transactions,
      events,
      announcements,
      announcementDeliveries,
      fcmStatus: getFcmConfigStatus(),
      invitations: invitations.map((i) => ({
        id: i.id, churchId: i.church_id, invitingMemberId: i.inviting_member_id,
        invitingMemberName: i.inviting_member_name, token: i.token, status: i.status,
        usageCount: i.usage_count, createdAt: i.created_at, updatedAt: i.updated_at,
      })),
      referrals: referrals.map((r) => ({
        id: r.id, churchId: r.church_id, invitationId: r.invitation_id,
        invitingMemberId: r.inviting_member_id, invitingMemberName: r.inviting_member_name,
        applicantName: r.applicant_name, applicantPhone: r.applicant_phone,
        applicantEmail: r.applicant_email || '', applicantGender: r.applicant_gender,
        applicantCommunity: r.applicant_community, applicantAddress: r.applicant_address,
        registeredMemberId: r.registered_member_id || '', approvalStatus: r.approval_status,
        referralStatus: r.referral_status, createdAt: r.created_at, updatedAt: r.updated_at,
      })),
      secretaryNotes,
      meetingMinutes,
      departmentActivities,
      departmentReports,
      profileRequests: profileRequests.map((p) => ({
        id: p.id, churchId: p.church_id, memberId: p.member_id, memberName: p.member_name,
        requestedChanges: safeJsonParse(p.requested_changes_json, {}), status: p.status,
        reviewedBy: p.reviewed_by || '', createdAt: p.created_at, updatedAt: p.updated_at,
      })),
      users,
      auditLogs,
      bibleBookmarks,
      bibleNotes,
      releases,
    });
  });

  // ── CHURCH LOGO & SETTINGS ──────────────────────────────────────────────────
  app.put('/api/church/settings', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const { name, logoUrl, contactNumber, email, location, region, district, country, denomination, currency, welcomeIntro, requireApprovalForInvites } = req.body || {};
    const existing = db.prepare('SELECT * FROM churches WHERE id = ?').get(churchId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Church not found.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE churches SET
        name = ?, logo_url = ?, contact_number = ?, email = ?, location = ?, region = ?,
        district = ?, country = ?, denomination = ?, currency = ?, welcome_intro = ?,
        require_approval_for_invites = ?, version = version + 1, updated_at = ?
      WHERE id = ?
    `).run(
      name ?? existing.name,
      logoUrl !== undefined ? logoUrl : existing.logo_url,
      contactNumber ?? existing.contact_number,
      email ?? existing.email,
      location ?? existing.location,
      region ?? existing.region,
      district ?? existing.district,
      country ?? existing.country,
      denomination ?? existing.denomination,
      currency ?? existing.currency,
      welcomeIntro ?? existing.welcome_intro,
      requireApprovalForInvites !== undefined ? (requireApprovalForInvites ? 1 : 0) : existing.require_approval_for_invites,
      now,
      churchId
    );
    const updated = mapChurchRow(db.prepare('SELECT * FROM churches WHERE id = ?').get(churchId));
    writeAuditLog(churchId, req.user!.id, req.user!.fullName, 'CHURCH_SETTINGS_UPDATED', 'church', churchId, { name: existing.name }, { name: updated.name, logoUpdated: logoUrl !== undefined });
    res.json({ church: updated });
  });

  // ── MEMBERS & BULK IMPORT ───────────────────────────────────────────────────
  app.post('/api/members', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'PASTOR'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const b = req.body || {};
    if (!b.fullName || !b.phone || !b.community || !b.residentialAddress) {
      res.status(400).json({ error: 'Full name, phone, community, and residential address are required.' });
      return;
    }
    if (b.id && !ensureIdAvailable('members', b.id)) {
      res.status(409).json({ error: 'Member identifier already exists.' });
      return;
    }
    if (b.departmentId) {
      const dept = db.prepare('SELECT id FROM departments WHERE id = ? AND church_id = ?').get(b.departmentId, churchId);
      if (!dept) {
        res.status(403).json({ error: 'Assigned department does not belong to your church.' });
        return;
      }
    }
    const dup = db
      .prepare('SELECT id FROM members WHERE church_id = ? AND (phone = ? OR (LOWER(full_name) = LOWER(?) AND date_of_birth = ? AND date_of_birth != ?))')
      .get(churchId, b.phone.trim(), b.fullName.trim(), b.dateOfBirth || '', '') as any;
    if (dup) {
      res.status(409).json({ error: 'Duplicate member detected with matching phone or full name & date of birth.' });
      return;
    }

    const id = b.id || generateId('mem');
    const church = db.prepare('SELECT name FROM churches WHERE id = ?').get(churchId) as any;
    const countRow = db.prepare('SELECT COUNT(*) as cnt FROM members WHERE church_id = ?').get(churchId) as { cnt: number };
    const prefix = (church?.name || 'CHR').split(/\s+/).map((w: string) => w[0]).join('').toUpperCase().slice(0, 3) || 'CHR';
    const membershipNumber = b.membershipNumber || `${prefix}-${new Date().getFullYear()}-${String(countRow.cnt + 1).padStart(4, '0')}`;
    const now = new Date().toISOString();
    const qrPayload = JSON.stringify({ churchId, memberId: id, ref: membershipNumber });

    db.prepare(`
      INSERT INTO members (
        id, church_id, membership_number, full_name, photo_url, gender, date_of_birth,
        phone, email, residential_address, community, region, emergency_contact, occupation,
        marital_status, date_joined, baptism_status, baptism_date, department_id, department_name,
        ministry, membership_category, assigned_leader, membership_status, previous_church,
        qr_payload, history_json, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      id, churchId, membershipNumber, b.fullName.trim(), b.photoUrl || '', b.gender || 'Male',
      b.dateOfBirth || '', b.phone.trim(), b.email || '', b.residentialAddress.trim(),
      b.community.trim(), b.region || 'Greater Accra', b.emergencyContact || '', b.occupation || '',
      b.maritalStatus || 'Single', b.dateJoined || now.slice(0, 10), b.baptismStatus || 'Not Baptized',
      b.baptismDate || '', b.departmentId || '', b.departmentName || '', b.ministry || b.departmentName || '',
      b.membershipCategory || 'Full Member', b.assignedLeader || '', b.membershipStatus || 'Active',
      b.previousChurch || '', qrPayload,
      JSON.stringify([{ date: now.slice(0, 10), action: 'Registered', details: `Added to ${b.departmentName || 'General'}`, actor: req.user!.fullName }]),
      now, now
    );
    const created = mapMemberRow(db.prepare('SELECT * FROM members WHERE id = ?').get(id));
    writeAuditLog(churchId, req.user!.id, req.user!.fullName, 'MEMBER_CREATED', 'member', id, null, { fullName: created.fullName, membershipNumber });
    res.status(201).json({ member: created });
  });

  app.put('/api/members/:id', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'PASTOR'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const existing = db.prepare('SELECT * FROM members WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Member not found in your church.' });
      return;
    }
    const b = req.body || {};
    if (b.departmentId) {
      const dept = db.prepare('SELECT id FROM departments WHERE id = ? AND church_id = ?').get(b.departmentId, churchId);
      if (!dept) {
        res.status(403).json({ error: 'Target department does not belong to your church.' });
        return;
      }
    }
    const now = new Date().toISOString();
    const prevHistory = safeJsonParse<any[]>(existing.history_json, []);
    const deptChanged = b.departmentId !== undefined && b.departmentId !== existing.department_id;
    const statusChanged = b.membershipStatus !== undefined && b.membershipStatus !== existing.membership_status;
    if (deptChanged) {
      prevHistory.unshift({
        date: now.slice(0, 10),
        action: 'Department Transfer',
        details: `Transferred from ${existing.department_name || 'None'} to ${b.departmentName || 'None'}`,
        actor: req.user!.fullName,
      });
    } else if (statusChanged) {
      prevHistory.unshift({
        date: now.slice(0, 10),
        action: 'Status Updated',
        details: `Status changed from ${existing.membership_status} to ${b.membershipStatus}`,
        actor: req.user!.fullName,
      });
    }

    db.prepare(`
      UPDATE members SET
        full_name = ?, photo_url = ?, gender = ?, date_of_birth = ?, phone = ?, email = ?,
        residential_address = ?, community = ?, region = ?, emergency_contact = ?, occupation = ?,
        marital_status = ?, baptism_status = ?, baptism_date = ?, department_id = ?, department_name = ?,
        ministry = ?, membership_category = ?, assigned_leader = ?, membership_status = ?,
        previous_church = ?, history_json = ?, version = version + 1, updated_at = ?
      WHERE id = ? AND church_id = ?
    `).run(
      b.fullName ?? existing.full_name,
      b.photoUrl !== undefined ? b.photoUrl : existing.photo_url,
      b.gender ?? existing.gender,
      b.dateOfBirth !== undefined ? b.dateOfBirth : existing.date_of_birth,
      b.phone ?? existing.phone,
      b.email !== undefined ? b.email : existing.email,
      b.residentialAddress ?? existing.residential_address,
      b.community ?? existing.community,
      b.region ?? existing.region,
      b.emergencyContact !== undefined ? b.emergencyContact : existing.emergency_contact,
      b.occupation !== undefined ? b.occupation : existing.occupation,
      b.maritalStatus ?? existing.marital_status,
      b.baptismStatus ?? existing.baptism_status,
      b.baptismDate !== undefined ? b.baptismDate : existing.baptism_date,
      b.departmentId !== undefined ? b.departmentId : existing.department_id,
      b.departmentName !== undefined ? b.departmentName : existing.department_name,
      b.ministry !== undefined ? b.ministry : existing.ministry,
      b.membershipCategory ?? existing.membership_category,
      b.assignedLeader !== undefined ? b.assignedLeader : existing.assigned_leader,
      b.membershipStatus ?? existing.membership_status,
      b.previousChurch !== undefined ? b.previousChurch : existing.previous_church,
      JSON.stringify(prevHistory),
      now,
      req.params.id,
      churchId
    );
    const updated = mapMemberRow(db.prepare('SELECT * FROM members WHERE id = ?').get(req.params.id));
    writeAuditLog(churchId, req.user!.id, req.user!.fullName, 'MEMBER_UPDATED', 'member', req.params.id, { fullName: existing.full_name, department: existing.department_name, status: existing.membership_status }, { fullName: updated.fullName, department: updated.departmentName, status: updated.membershipStatus });
    res.json({ member: updated });
  });

  app.post('/api/members/import', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const rows = Array.isArray(req.body?.records) ? req.body.records : [];
    const church = db.prepare('SELECT name FROM churches WHERE id = ?').get(churchId) as any;
    const prefix = (church?.name || 'CHR').split(/\s+/).map((w: string) => w[0]).join('').toUpperCase().slice(0, 3) || 'CHR';
    let countRow = (db.prepare('SELECT COUNT(*) as cnt FROM members WHERE church_id = ?').get(churchId) as { cnt: number }).cnt;
    const now = new Date().toISOString();
    let imported = 0;
    let skippedDuplicates = 0;

    for (const r of rows) {
      if (!r.fullName || !r.phone) continue;
      const dup = db.prepare('SELECT id FROM members WHERE church_id = ? AND phone = ?').get(churchId, String(r.phone).trim()) as any;
      if (dup) {
        skippedDuplicates++;
        continue;
      }
      countRow++;
      const id = generateId('mem');
      const memNum = `${prefix}-${new Date().getFullYear()}-${String(countRow).padStart(4, '0')}`;
      db.prepare(`
        INSERT INTO members (
          id, church_id, membership_number, full_name, gender, phone, email, residential_address,
          community, region, date_joined, baptism_status, department_name, membership_category,
          membership_status, qr_payload, history_json, version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, 1, ?, ?)
      `).run(
        id, churchId, memNum, String(r.fullName).trim(), r.gender || 'Other', String(r.phone).trim(),
        r.email || '', r.residentialAddress || 'Not Provided', r.community || 'Accra', r.region || 'Greater Accra',
        now.slice(0, 10), r.baptismStatus || 'Not Baptized', r.departmentName || '', r.membershipCategory || 'Full Member',
        JSON.stringify({ churchId, memberId: id, ref: memNum }), JSON.stringify([{ date: now.slice(0, 10), action: 'Bulk Import', details: 'Imported via spreadsheet', actor: req.user!.fullName }]),
        now, now
      );
      imported++;
    }
    writeAuditLog(churchId, req.user!.id, req.user!.fullName, 'MEMBERS_BULK_IMPORTED', 'member', churchId, null, { imported, skippedDuplicates });
    res.json({ imported, skippedDuplicates });
  });

  app.post('/api/members/profile-request', requireAuth, requireChurchContext, (req: AuthedRequest, res) => {
    const user = req.user!;
    if (!user.memberId || !user.churchId) {
      res.status(400).json({ error: 'Only linked church members can submit profile update requests.' });
      return;
    }
    const id = generateId('mreq');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO member_profile_requests (id, church_id, member_id, member_name, requested_changes_json, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)
    `).run(id, user.churchId, user.memberId, user.fullName, JSON.stringify(req.body?.changes || {}), now, now);
    res.status(201).json({ id, status: 'pending' });
  });

  app.post('/api/members/profile-request/:id/review', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'PASTOR'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const reqRow = db.prepare('SELECT * FROM member_profile_requests WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!reqRow) {
      res.status(404).json({ error: 'Profile update request not found.' });
      return;
    }
    const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
    const now = new Date().toISOString();
    db.prepare('UPDATE member_profile_requests SET status = ?, reviewed_by = ?, updated_at = ? WHERE id = ? AND church_id = ?')
      .run(decision, req.user!.fullName, now, req.params.id, churchId);

    if (decision === 'approved') {
      const changes = safeJsonParse<Record<string, string>>(reqRow.requested_changes_json, {});
      const m = db.prepare('SELECT * FROM members WHERE id = ? AND church_id = ?').get(reqRow.member_id, churchId) as any;
      if (m) {
        db.prepare(`
          UPDATE members SET phone = ?, email = ?, residential_address = ?, community = ?, occupation = ?, marital_status = ?, emergency_contact = ?, version = version + 1, updated_at = ?
          WHERE id = ? AND church_id = ?
        `).run(
          changes.phone ?? m.phone,
          changes.email ?? m.email,
          changes.residentialAddress ?? m.residential_address,
          changes.community ?? m.community,
          changes.occupation ?? m.occupation,
          changes.maritalStatus ?? m.marital_status,
          changes.emergencyContact ?? m.emergency_contact,
          now,
          m.id,
          churchId
        );
      }
    }
    res.json({ ok: true, status: decision });
  });

  // ── INVITATIONS & REFERRALS ─────────────────────────────────────────────────
  app.post('/api/invitations', requireAuth, requireChurchContext, (req: AuthedRequest, res) => {
    const user = req.user!;
    const churchId = user.churchId!;
    const id = generateId('inv');
    const token = generateSecureToken(12);
    const now = new Date().toISOString();
    const memberId = user.memberId || user.id;
    db.prepare(`
      INSERT INTO church_invitations (id, church_id, inviting_member_id, inviting_member_name, token, status, usage_count, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'active', 0, ?, ?)
    `).run(id, churchId, memberId, user.fullName, token, now, now);
    res.status(201).json({
      invitation: { id, churchId, invitingMemberId: memberId, invitingMemberName: user.fullName, token, status: 'active', usageCount: 0, createdAt: now, updatedAt: now },
    });
  });

  app.patch('/api/invitations/:id', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'PASTOR'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const inv = db.prepare('SELECT * FROM church_invitations WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!inv) {
      res.status(404).json({ error: 'Invitation not found.' });
      return;
    }
    const now = new Date().toISOString();
    if (req.body?.regenerate) {
      const newToken = generateSecureToken(12);
      db.prepare('UPDATE church_invitations SET token = ?, status = ?, updated_at = ? WHERE id = ? AND church_id = ?').run(newToken, 'active', now, inv.id, churchId);
      res.json({ ok: true, token: newToken, status: 'active' });
      return;
    }
    const status = ['active', 'disabled', 'revoked'].includes(req.body?.status) ? req.body.status : 'disabled';
    db.prepare('UPDATE church_invitations SET status = ?, updated_at = ? WHERE id = ? AND church_id = ?').run(status, now, inv.id, churchId);
    res.json({ ok: true, status });
  });

  app.post('/api/referrals/:id/review', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'PASTOR'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const refRow = db.prepare('SELECT * FROM referral_records WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!refRow) {
      res.status(404).json({ error: 'Referral record not found.' });
      return;
    }
    const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
    const now = new Date().toISOString();
    let memberId = refRow.registered_member_id || '';

    if (decision === 'approved' && !memberId) {
      const dupPhone = db.prepare('SELECT id FROM members WHERE church_id = ? AND phone = ?').get(churchId, refRow.applicant_phone) as any;
      if (dupPhone) {
        res.status(409).json({ error: 'A member with this phone number already exists.' });
        return;
      }
      const church = db.prepare('SELECT name, region FROM churches WHERE id = ?').get(churchId) as any;
      const countRow = db.prepare('SELECT COUNT(*) as cnt FROM members WHERE church_id = ?').get(churchId) as { cnt: number };
      const prefix = (church?.name || 'CHR').split(/\s+/).map((w: string) => w[0]).join('').toUpperCase().slice(0, 3) || 'CHR';
      memberId = generateId('mem');
      const memNum = `${prefix}-${new Date().getFullYear()}-${String(countRow.cnt + 1).padStart(4, '0')}`;
      db.prepare(`
        INSERT INTO members (
          id, church_id, membership_number, full_name, gender, phone, email, residential_address,
          community, region, date_joined, baptism_status, membership_category, membership_status,
          referred_by_member_id, invitation_id, qr_payload, history_json, version, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Not Baptized', 'New Convert', 'Active', ?, ?, ?, ?, 1, ?, ?)
      `).run(
        memberId, churchId, memNum, refRow.applicant_name, refRow.applicant_gender, refRow.applicant_phone,
        refRow.applicant_email || '', refRow.applicant_address, refRow.applicant_community, church?.region || 'Greater Accra',
        now.slice(0, 10), refRow.inviting_member_id, refRow.invitation_id,
        JSON.stringify({ churchId, memberId, ref: memNum }),
        JSON.stringify([{ date: now.slice(0, 10), action: 'Approved Referral', details: `Invited by ${refRow.inviting_member_name}`, actor: req.user!.fullName }]),
        now, now
      );
    }

    db.prepare(`
      UPDATE referral_records SET approval_status = ?, referral_status = ?, registered_member_id = ?, updated_at = ? WHERE id = ? AND church_id = ?
    `).run(decision, decision === 'approved' ? 'joined' : 'declined', memberId, now, refRow.id, churchId);

    writeAuditLog(churchId, req.user!.id, req.user!.fullName, `REFERRAL_${decision.toUpperCase()}`, 'referral', refRow.id, null, { applicant: refRow.applicant_name, memberId });
    res.json({ ok: true, approvalStatus: decision, memberId });
  });

  // ── ATTENDANCE ──────────────────────────────────────────────────────────────
  app.post('/api/attendance', requireAuth, requireChurchContext, (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const b = req.body || {};
    if (!b.memberId || !b.date || !b.serviceType) {
      res.status(400).json({ error: 'Member, date, and service type are required.' });
      return;
    }
    const departmentId = String(b.departmentId || '').trim();
    const eventId = String(b.eventId || '').trim();
    const member = db.prepare('SELECT * FROM members WHERE id = ? AND church_id = ?').get(b.memberId, churchId) as any;
    if (!member) {
      res.status(404).json({ error: 'Member does not belong to your church.' });
      return;
    }

    // Strict server-side authorization: department leaders & appointed members only within their own authorized department
    const authCheck = authorizeAttendanceAccess(db, req.user!, {
      departmentId,
      eventId,
      memberId: member.id,
      requireBranchMatch: true,
    });
    if (!authCheck.allowed) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const validStatuses = ['present', 'late', 'excused', 'absent', 'reversed'];
    const attendanceStatus = validStatuses.includes(b.attendanceStatus) ? b.attendanceStatus : 'present';
    const isCorrection = Boolean(b.isCorrection);
    const correctionNote = String(b.correctionNote || '').trim();
    const now = new Date().toISOString();
    const arrivalTime = String(b.arrivalTime || now.slice(11, 16));

    const existing = b.id
      ? (db.prepare('SELECT * FROM attendance_records WHERE id = ? AND church_id = ?').get(b.id, churchId) as any)
      : (db.prepare(`
          SELECT * FROM attendance_records
          WHERE church_id = ? AND member_id = ? AND date = ? AND service_type = ? AND department_id = ? AND event_id = ?
            AND COALESCE(attendance_status, 'present') != 'reversed'
          ORDER BY version DESC, updated_at DESC LIMIT 1
        `).get(churchId, b.memberId, b.date, b.serviceType, departmentId, eventId) as any);

    if (isCorrection) {
      if (!correctionNote) {
        res.status(400).json({ error: 'A correction reason is required.' });
        return;
      }
      if (existing) {
        if (b.baseVersion !== undefined && existing.version > Number(b.baseVersion)) {
          res.status(409).json({
            error: `Server attendance record v${existing.version} is newer than your edit. Please refresh and review.`,
            serverVersion: existing.version,
          });
          return;
        }
        const nextVersion = Number(existing.version || 1) + 1;
        db.prepare(`
          UPDATE attendance_records
          SET attendance_status = ?, arrival_time = ?, is_correction = 1, correction_note = ?,
              corrected_by = ?, corrected_at = ?, version = ?, updated_at = ?
          WHERE id = ? AND church_id = ?
        `).run(attendanceStatus, arrivalTime, correctionNote, req.user!.fullName, now, nextVersion, now, existing.id, churchId);
        writeAuditLog(churchId, req.user!.id, req.user!.fullName, 'ATTENDANCE_CORRECTED', 'attendance', existing.id, existing, {
          attendanceStatus,
          correctionNote,
          version: nextVersion,
        });
        res.status(200).json({
          record: {
            id: existing.id,
            churchId,
            memberId: member.id,
            memberName: member.full_name,
            membershipNumber: member.membership_number,
            date: existing.date,
            serviceType: existing.service_type,
            departmentId: existing.department_id || '',
            eventId: existing.event_id || '',
            arrivalTime,
            method: existing.method,
            recordedBy: existing.recorded_by,
            attendanceStatus,
            isCorrection: true,
            correctionNote,
            correctedBy: req.user!.fullName,
            correctedAt: now,
            version: nextVersion,
            createdAt: existing.created_at,
            updatedAt: now,
            syncStatus: 'synced',
          },
        });
        return;
      }
    } else if (b.id && !ensureIdAvailable('attendance_records', b.id)) {
      res.status(409).json({ error: 'Attendance identifier already exists.' });
      return;
    } else if (existing) {
      res.status(409).json({ error: `${member.full_name} is already marked for ${b.serviceType} on ${b.date}.` });
      return;
    }

    const id = b.id || generateId('att');
    const correctedBy = isCorrection ? req.user!.fullName : '';
    const correctedAt = isCorrection ? now : '';
    db.prepare(`
      INSERT INTO attendance_records (
        id, church_id, member_id, member_name, membership_number, date, service_type,
        department_id, event_id, arrival_time, method, recorded_by, attendance_status,
        is_correction, correction_note, corrected_by, corrected_at, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      id, churchId, member.id, member.full_name, member.membership_number, b.date, b.serviceType,
      departmentId, eventId, arrivalTime, b.method || 'Manual', req.user!.fullName, attendanceStatus,
      isCorrection ? 1 : 0, correctionNote, correctedBy, correctedAt, now, now
    );
    if (isCorrection) {
      writeAuditLog(churchId, req.user!.id, req.user!.fullName, 'ATTENDANCE_CORRECTED', 'attendance', id, null, {
        attendanceStatus,
        correctionNote,
      });
    }
    res.status(201).json({
      record: {
        id, churchId, memberId: member.id, memberName: member.full_name, membershipNumber: member.membership_number,
        date: b.date, serviceType: b.serviceType, departmentId, eventId,
        arrivalTime, method: b.method || 'Manual', recordedBy: req.user!.fullName,
        attendanceStatus,
        isCorrection, correctionNote, correctedBy, correctedAt,
        version: 1, createdAt: now, updatedAt: now, syncStatus: 'synced',
      },
    });
  });

  // ── FINANCIAL CATEGORIES & TRANSACTIONS ─────────────────────────────────────
  app.post('/api/finance/categories', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'FINANCE_OFFICER'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    if (req.user!.role !== 'CHURCH_ADMIN' && !req.user!.permissions.manageCategories) {
      res.status(403).json({ error: 'You do not have permission to manage financial categories.' });
      return;
    }
    const b = req.body || {};
    if (!b.name || !['income', 'expense'].includes(b.kind)) {
      res.status(400).json({ error: 'Category name and valid kind (income/expense) are required.' });
      return;
    }
    if (b.id && !ensureIdAvailable('financial_categories', b.id)) {
      res.status(409).json({ error: 'Category identifier already exists.' });
      return;
    }
    const dup = db
      .prepare('SELECT id FROM financial_categories WHERE church_id = ? AND kind = ? AND LOWER(name) = LOWER(?)')
      .get(churchId, b.kind, b.name.trim()) as any;
    if (dup) {
      res.status(409).json({ error: 'A category with this name already exists.' });
      return;
    }
    const id = b.id || generateId('cat');
    const now = new Date().toISOString();
    const status = b.status === 'archived' ? 'archived' : 'active';
    db.prepare(`
      INSERT INTO financial_categories (id, church_id, kind, name, description, code, is_default, status, version, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1, ?, ?)
    `).run(id, churchId, b.kind, b.name.trim(), b.description || '', b.code || '', status, now, now);
    writeAuditLog(churchId, req.user!.id, req.user!.fullName, 'FINANCE_CATEGORY_CREATED', 'financial_category', id, null, { kind: b.kind, name: b.name.trim() });
    res.status(201).json({
      category: { id, churchId, kind: b.kind, name: b.name.trim(), description: b.description || '', code: b.code || '', isDefault: false, status, version: 1, createdAt: now, updatedAt: now, syncStatus: 'synced' },
    });
  });

  app.patch('/api/finance/categories/:id', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'FINANCE_OFFICER'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    if (req.user!.role !== 'CHURCH_ADMIN' && !req.user!.permissions.manageCategories) {
      res.status(403).json({ error: 'You do not have permission to modify financial categories.' });
      return;
    }
    const existing = db.prepare('SELECT * FROM financial_categories WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    const b = req.body || {};
    if (b.status !== undefined && !['active', 'archived'].includes(b.status)) {
      res.status(400).json({ error: 'Category status must be active or archived.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare('UPDATE financial_categories SET name = ?, description = ?, code = ?, status = ?, version = version + 1, updated_at = ? WHERE id = ? AND church_id = ?')
      .run(b.name ?? existing.name, b.description ?? existing.description, b.code ?? existing.code, b.status ?? existing.status, now, existing.id, churchId);
    writeAuditLog(churchId, req.user!.id, req.user!.fullName, 'FINANCE_CATEGORY_UPDATED', 'financial_category', existing.id, { name: existing.name, status: existing.status }, b);
    res.json({ ok: true });
  });

  app.post('/api/finance/transactions', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'FINANCE_OFFICER'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    if (req.user!.role !== 'CHURCH_ADMIN' && !req.user!.permissions.recordFinance) {
      res.status(403).json({ error: 'You do not have permission to record financial transactions.' });
      return;
    }
    const b = req.body || {};
    const amount = Number(b.amount);
    if (!['income', 'expense'].includes(b.kind) || !b.categoryId || !Number.isFinite(amount) || amount <= 0 || !b.date) {
      res.status(400).json({ error: 'Valid kind, category, positive amount, and date are required.' });
      return;
    }
    if (b.id && !ensureIdAvailable('financial_transactions', b.id)) {
      res.status(409).json({ error: 'Transaction identifier already exists.' });
      return;
    }
    const cat = db.prepare('SELECT * FROM financial_categories WHERE id = ? AND church_id = ?').get(b.categoryId, churchId) as any;
    if (!cat) {
      res.status(400).json({ error: 'Selected financial category does not exist for your church.' });
      return;
    }
    if (b.paymentStatus !== undefined && !VALID_PAYMENT_STATUSES.includes(b.paymentStatus)) {
      res.status(400).json({ error: 'Invalid payment verification status.' });
      return;
    }
    const paymentMethod = b.paymentMethod || 'Cash';
    const txRef = typeof b.transactionReference === 'string' ? b.transactionReference.trim() : '';

    // Enforce Mobile Money verification integrity: Mobile Money cannot silently be saved as 'Recorded',
    // and marking 'Reconciled' requires a non-empty transaction reference.
    let paymentStatus: (typeof VALID_PAYMENT_STATUSES)[number] = b.paymentStatus || (paymentMethod === 'Mobile Money' ? 'Pending Verification' : 'Recorded');
    if (paymentMethod === 'Mobile Money') {
      if (paymentStatus === 'Recorded') {
        paymentStatus = 'Pending Verification';
      }
      if (paymentStatus === 'Reconciled' && !txRef) {
        res.status(400).json({ error: 'Mobile Money reconciliation requires a verified transaction reference.' });
        return;
      }
    }

    const church = db.prepare('SELECT currency FROM churches WHERE id = ?').get(churchId) as any;
    const id = b.id || generateId('tx');
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO financial_transactions (
        id, church_id, kind, category_id, category_name, amount, currency, date,
        payment_method, transaction_reference, payment_status, description,
        recording_officer_id, recording_officer_name, attachment_name, is_corrected,
        correction_reason, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, '', 1, ?, ?)
    `).run(
      id, churchId, b.kind, cat.id, cat.name, amount, church?.currency || 'GHS', b.date,
      paymentMethod, txRef, paymentStatus, b.description || '',
      req.user!.id, req.user!.fullName, b.attachmentName || '', now, now
    );
    writeAuditLog(churchId, req.user!.id, req.user!.fullName, 'TRANSACTION_RECORDED', 'financial_transaction', id, null, { kind: b.kind, category: cat.name, amount, paymentMethod, paymentStatus, reference: txRef });
    res.status(201).json({
      transaction: {
        id, churchId, kind: b.kind, categoryId: cat.id, categoryName: cat.name, amount,
        currency: church?.currency || 'GHS', date: b.date, paymentMethod,
        transactionReference: txRef, paymentStatus, description: b.description || '',
        recordingOfficerId: req.user!.id, recordingOfficerName: req.user!.fullName,
        attachmentName: b.attachmentName || '', isCorrected: false, correctionReason: '',
        version: 1, createdAt: now, updatedAt: now, syncStatus: 'synced',
      },
    });
  });

  app.put('/api/finance/transactions/:id', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'FINANCE_OFFICER'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    if (!req.user!.permissions.editTransactions && req.user!.role !== 'CHURCH_ADMIN') {
      res.status(403).json({ error: 'You do not have permission to correct transactions.' });
      return;
    }
    const existing = db.prepare('SELECT * FROM financial_transactions WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }
    const b = req.body || {};
    if (!b.correctionReason || !String(b.correctionReason).trim()) {
      res.status(400).json({ error: 'An audit correction reason is required when modifying a financial record.' });
      return;
    }
    const amount = b.amount !== undefined ? Number(b.amount) : existing.amount;
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Amount must be greater than zero.' });
      return;
    }
    if (b.paymentStatus !== undefined && !VALID_PAYMENT_STATUSES.includes(b.paymentStatus)) {
      res.status(400).json({ error: 'Invalid payment verification status.' });
      return;
    }
    const nextStatus = b.paymentStatus ?? existing.payment_status;
    const nextReference = b.transactionReference !== undefined ? String(b.transactionReference).trim() : existing.transaction_reference;
    if (existing.payment_method === 'Mobile Money' && nextStatus === 'Reconciled' && !nextReference) {
      res.status(400).json({ error: 'Mobile Money reconciliation requires a transaction reference.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(`
      UPDATE financial_transactions SET
        amount = ?, payment_status = ?, transaction_reference = ?, description = ?,
        is_corrected = 1, correction_reason = ?, version = version + 1, updated_at = ?
      WHERE id = ? AND church_id = ?
    `).run(
      amount,
      nextStatus,
      nextReference,
      b.description ?? existing.description,
      b.correctionReason.trim(),
      now,
      existing.id,
      churchId
    );
    writeAuditLog(
      churchId,
      req.user!.id,
      req.user!.fullName,
      'TRANSACTION_CORRECTED',
      'financial_transaction',
      existing.id,
      { amount: existing.amount, paymentStatus: existing.payment_status, reference: existing.transaction_reference },
      { amount, paymentStatus: nextStatus, reference: nextReference, reason: b.correctionReason.trim() }
    );
    res.json({ ok: true, paymentStatus: nextStatus });
  });

  // ── DEPARTMENTS, ACTIVITIES & CENTRAL REPORTING ─────────────────────────────
  app.post('/api/departments', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const b = req.body || {};
    if (!b.name) {
      res.status(400).json({ error: 'Department name is required.' });
      return;
    }
    const id = generateId('dept');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO departments (
        id, church_id, name, type, description, leader_member_id, leader_name,
        assistant_leader_member_id, assistant_leader_name, meeting_schedule,
        custom_modules_json, permissions_json, reporting_fields_json, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      id, churchId, b.name.trim(), b.type || 'custom', b.description || '',
      b.leaderMemberId || '', b.leaderName || '', b.assistantLeaderMemberId || '', b.assistantLeaderName || '',
      b.meetingSchedule || '', JSON.stringify(b.customModules || [b.type || 'custom']),
      JSON.stringify(b.permissions || { canRecordAttendance: true, canPublishAnnouncements: true, canSubmitReports: true, restrictedPrivacy: false }),
      JSON.stringify(b.reportingFields || ['attendanceCount', 'activitiesCompleted', 'challenges', 'needs']),
      now, now
    );
    res.status(201).json({ id });
  });

  app.put('/api/departments/:id', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const existing = db.prepare('SELECT * FROM departments WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Department not found.' });
      return;
    }
    const b = req.body || {};
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE departments SET name = ?, description = ?, leader_member_id = ?, leader_name = ?,
      assistant_leader_member_id = ?, assistant_leader_name = ?, meeting_schedule = ?,
      custom_modules_json = ?, permissions_json = ?, version = version + 1, updated_at = ?
      WHERE id = ? AND church_id = ?
    `).run(
      b.name ?? existing.name,
      b.description ?? existing.description,
      b.leaderMemberId ?? existing.leader_member_id,
      b.leaderName ?? existing.leader_name,
      b.assistantLeaderMemberId ?? existing.assistant_leader_member_id,
      b.assistantLeaderName ?? existing.assistant_leader_name,
      b.meetingSchedule ?? existing.meeting_schedule,
      b.customModules ? JSON.stringify(b.customModules) : existing.custom_modules_json,
      b.permissions ? JSON.stringify(b.permissions) : existing.permissions_json,
      now,
      existing.id,
      churchId
    );
    res.json({ ok: true });
  });

  app.post('/api/departments/activities', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'PASTOR', 'DEPARTMENT_LEADER'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const b = req.body || {};
    const deptId = req.user!.role === 'DEPARTMENT_LEADER' ? req.user!.assignedDepartmentId : b.departmentId;
    if (!deptId || !b.title || !b.date) {
      res.status(400).json({ error: 'Department, title, and date are required.' });
      return;
    }
    if (b.id && !ensureIdAvailable('department_activities', b.id)) {
      res.status(409).json({ error: 'Activity identifier already exists.' });
      return;
    }
    const dept = db.prepare('SELECT id FROM departments WHERE id = ? AND church_id = ?').get(deptId, churchId);
    if (!dept) {
      res.status(404).json({ error: 'Department not found in your church.' });
      return;
    }
    const id = b.id || generateId('dact');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO department_activities (id, church_id, department_id, title, activity_type, date, notes, privacy_level, metadata_json, created_by, version, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(id, churchId, deptId, b.title.trim(), b.activityType || 'activity', b.date, b.notes || '', b.privacyLevel || 'department', JSON.stringify(b.metadata || {}), req.user!.fullName, now, now);
    res.status(201).json({ id });
  });

  app.post('/api/departments/reports', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'PASTOR', 'DEPARTMENT_LEADER'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const b = req.body || {};
    const deptId = req.user!.role === 'DEPARTMENT_LEADER' ? req.user!.assignedDepartmentId : b.departmentId;
    if (!deptId || !b.periodLabel || !b.summary) {
      res.status(400).json({ error: 'Department, reporting period, and summary are required.' });
      return;
    }
    if (b.id && !ensureIdAvailable('department_reports', b.id)) {
      res.status(409).json({ error: 'Department report identifier already exists.' });
      return;
    }
    const dept = db.prepare('SELECT name FROM departments WHERE id = ? AND church_id = ?').get(deptId, churchId) as any;
    if (!dept) {
      res.status(404).json({ error: 'Department not found.' });
      return;
    }
    const id = b.id || generateId('drep');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO department_reports (
        id, church_id, department_id, department_name, submitted_by_user_id, submitted_by_name,
        period_type, period_label, summary, attendance_count, activities_completed, challenges, needs,
        status, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', 1, ?, ?)
    `).run(
      id, churchId, deptId, dept.name, req.user!.id, req.user!.fullName,
      b.periodType || 'Monthly', b.periodLabel.trim(), b.summary.trim(),
      Number(b.attendanceCount || 0), b.activitiesCompleted || '', b.challenges || '', b.needs || '',
      now, now
    );
    res.status(201).json({ id });
  });

  app.patch('/api/departments/reports/:id/review', requireAuth, requireChurchContext, requireRoles('PASTOR', 'CHURCH_ADMIN'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const rep = db.prepare('SELECT * FROM department_reports WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!rep) {
      res.status(404).json({ error: 'Department report not found.' });
      return;
    }
    const status = ['approved', 'correction_requested', 'rejected'].includes(req.body?.status) ? req.body.status : 'approved';
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE department_reports SET status = ?, reviewer_id = ?, reviewer_comments = ?, reviewed_at = ?, version = version + 1, updated_at = ?
      WHERE id = ? AND church_id = ?
    `).run(status, req.user!.id, req.body?.comments || '', now, now, rep.id, churchId);
    writeAuditLog(churchId, req.user!.id, req.user!.fullName, `DEPT_REPORT_${status.toUpperCase()}`, 'department_report', rep.id, { status: rep.status }, { status, comments: req.body?.comments || '' });
    res.json({ ok: true, status });
  });

  // ── EVENTS & ANNOUNCEMENTS ──────────────────────────────────────────────────
  app.post('/api/events', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'PASTOR', 'SECRETARY', 'DEPARTMENT_LEADER'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const b = req.body || {};
    if (!b.title || !b.date || !b.location) {
      res.status(400).json({ error: 'Event title, date, and location are required.' });
      return;
    }
    if (b.id && !ensureIdAvailable('events', b.id)) {
      res.status(409).json({ error: 'Event identifier already exists.' });
      return;
    }
    if (b.responsibleDepartmentId) {
      const dept = db.prepare('SELECT id FROM departments WHERE id = ? AND church_id = ?').get(b.responsibleDepartmentId, churchId);
      if (!dept) {
        res.status(403).json({ error: 'Responsible department does not belong to your church.' });
        return;
      }
    }
    const id = b.id || generateId('evt');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO events (
        id, church_id, title, description, date, start_time, end_time, location, category,
        responsible_department_id, responsible_department_name, expected_participants, registered_member_ids_json,
        status, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', 'upcoming', 1, ?, ?)
    `).run(
      id, churchId, b.title.trim(), b.description || '', b.date, b.startTime || '09:00', b.endTime || '12:00',
      b.location.trim(), b.category || 'General', b.responsibleDepartmentId || '', b.responsibleDepartmentName || '',
      Number(b.expectedParticipants || 0), now, now
    );
    res.status(201).json({ id });
  });

  app.post('/api/events/:id/rsvp', requireAuth, requireChurchContext, (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const evt = db.prepare('SELECT * FROM events WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!evt) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }
    const memberId = req.user!.memberId || req.user!.id;
    const list = safeJsonParse<string[]>(evt.registered_member_ids_json, []);
    const exists = list.includes(memberId);
    const updatedList = exists ? list.filter((x) => x !== memberId) : [...list, memberId];
    db.prepare('UPDATE events SET registered_member_ids_json = ?, updated_at = ? WHERE id = ? AND church_id = ?')
      .run(JSON.stringify(updatedList), new Date().toISOString(), evt.id, churchId);
    res.json({ registered: !exists, registeredMemberIds: updatedList });
  });

  app.post('/api/announcements', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'PASTOR', 'SECRETARY', 'DEPARTMENT_LEADER'), async (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const b = req.body || {};
    if (!b.title || !b.body) {
      res.status(400).json({ error: 'Announcement title and message body are required.' });
      return;
    }
    if (b.id && !ensureIdAvailable('announcements', b.id)) {
      res.status(409).json({ error: 'Announcement identifier already exists.' });
      return;
    }
    const targetType = ['all', 'department', 'leadership', 'selected_group'].includes(b.targetType)
      ? (b.targetType as Announcement['targetType'])
      : 'all';
    let targetDepartmentId = '';
    if (targetType === 'department' && b.targetDepartmentId) {
      const dept = db.prepare('SELECT id FROM departments WHERE id = ? AND church_id = ?').get(b.targetDepartmentId, churchId) as any;
      if (!dept) {
        res.status(400).json({ error: 'Target department does not belong to your church.' });
        return;
      }
      targetDepartmentId = dept.id;
    }
    const rawTargetMemberIds: string[] = Array.isArray(b.targetMemberIds)
      ? b.targetMemberIds.filter((x: unknown): x is string => typeof x === 'string' && x.length > 0)
      : [];
    const validTargetMemberIds = rawTargetMemberIds.filter((mid) =>
      Boolean(db.prepare('SELECT id FROM members WHERE id = ? AND church_id = ?').get(mid, churchId))
    );

    const id = b.id || generateId('ann');
    const now = new Date().toISOString();
    const targetGroup = typeof b.targetGroup === 'string' ? b.targetGroup.trim() : '';

    db.prepare(`
      INSERT INTO announcements (
        id, church_id, title, body, priority, target_type, target_department_id, target_group,
        target_member_ids_json, channels_json, delivery_status, scheduled_for, published_at,
        author_name, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      id,
      churchId,
      b.title.trim(),
      b.body.trim(),
      b.priority === 'emergency' ? 'emergency' : 'normal',
      targetType,
      targetDepartmentId,
      targetGroup,
      JSON.stringify(validTargetMemberIds),
      JSON.stringify(b.channels || ['in_app']),
      b.deliveryStatus || 'published_in_app',
      b.scheduledFor || '',
      now,
      req.user!.fullName,
      now,
      now
    );

    const deliverySummary = await distributeAnnouncementAndPush(db, churchId, {
      id,
      churchId,
      title: b.title.trim(),
      body: b.body.trim(),
      priority: b.priority === 'emergency' ? 'emergency' : 'normal',
      targetType,
      targetDepartmentId,
      targetGroup,
      targetMemberIds: validTargetMemberIds,
      authorName: req.user!.fullName,
      publishedAt: now,
    });

    if (deliverySummary.pushSentCount > 0) {
      db.prepare('UPDATE announcements SET channels_json = ?, delivery_status = ?, updated_at = ? WHERE id = ? AND church_id = ?')
        .run(JSON.stringify(['in_app', 'fcm_push']), 'published_with_push', new Date().toISOString(), id, churchId);
    }

    writeAuditLog(churchId, req.user!.id, req.user!.fullName, 'ANNOUNCEMENT_PUBLISHED', 'announcement', id, null, {
      targetType,
      targetDepartmentId,
      targetGroup,
      targetedCount: deliverySummary.targetedCount,
      pushSentCount: deliverySummary.pushSentCount,
      pushFailedCount: deliverySummary.pushFailedCount,
    });

    res.status(201).json({ id, deliverySummary });
  });

  app.get('/api/notifications/status', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const fcmStatus = getFcmConfigStatus();
    if (!user.churchId) {
      res.json({ fcmStatus, registeredDeviceCount: 0, churchActiveTokens: 0, devices: [] });
      return;
    }
    const myDevices = (
      db.prepare(
        `SELECT id, platform, device_label, is_active, last_error, updated_at
         FROM push_tokens
         WHERE church_id = ? AND user_id = ?
         ORDER BY updated_at DESC`
      ).all(user.churchId, user.id) as any[]
    ).map((d) => ({
      id: d.id,
      platform: d.platform,
      deviceLabel: d.device_label || 'Registered Device',
      isActive: Boolean(d.is_active),
      lastError: d.last_error || '',
      updatedAt: d.updated_at,
    }));

    const canViewChurchCount = ['CHURCH_ADMIN', 'PASTOR', 'SECRETARY', 'DEPARTMENT_LEADER'].includes(user.role);
    const churchActiveTokens = canViewChurchCount
      ? (db.prepare('SELECT COUNT(*) as cnt FROM push_tokens WHERE church_id = ? AND is_active = 1').get(user.churchId) as { cnt: number }).cnt
      : myDevices.filter((d) => d.isActive).length;

    res.json({
      fcmStatus,
      registeredDeviceCount: myDevices.filter((d) => d.isActive).length,
      churchActiveTokens,
      devices: myDevices,
    });
  });

  app.post('/api/notifications/fcm-token', requireAuth, requireChurchContext, (req: AuthedRequest, res) => {
    const user = req.user!;
    const fcmToken = typeof req.body?.fcmToken === 'string' ? req.body.fcmToken.trim() : '';
    const platform = ['web', 'android', 'desktop'].includes(req.body?.platform) ? req.body.platform : 'web';
    const deviceLabel = typeof req.body?.deviceLabel === 'string' ? req.body.deviceLabel.trim().slice(0, 120) : '';
    if (!fcmToken || fcmToken.length < 8) {
      res.status(400).json({ error: 'Valid FCM device token is required.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO push_tokens (id, church_id, user_id, member_id, platform, fcm_token, device_label, is_active, last_error, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, '', ?, ?)
      ON CONFLICT(user_id, fcm_token) DO UPDATE SET
        church_id = excluded.church_id,
        member_id = excluded.member_id,
        platform = excluded.platform,
        device_label = excluded.device_label,
        is_active = 1,
        last_error = '',
        updated_at = excluded.updated_at
    `).run(generateId('fcm'), user.churchId!, user.id, user.memberId || '', platform, fcmToken, deviceLabel, now, now);

    const fcmStatus = getFcmConfigStatus();
    res.json({ ok: true, fcmConfigured: fcmStatus.configured, fcmStatus });
  });

  app.delete('/api/notifications/fcm-token', requireAuth, requireChurchContext, (req: AuthedRequest, res) => {
    const user = req.user!;
    const fcmToken = typeof req.body?.fcmToken === 'string' ? req.body.fcmToken.trim() : '';
    const now = new Date().toISOString();
    if (fcmToken) {
      db.prepare('UPDATE push_tokens SET is_active = 0, updated_at = ? WHERE church_id = ? AND user_id = ? AND fcm_token = ?')
        .run(now, user.churchId!, user.id, fcmToken);
    } else {
      db.prepare('UPDATE push_tokens SET is_active = 0, updated_at = ? WHERE church_id = ? AND user_id = ?')
        .run(now, user.churchId!, user.id);
    }
    res.json({ ok: true });
  });

  app.post('/api/announcements/:id/read', requireAuth, requireChurchContext, (req: AuthedRequest, res) => {
    const user = req.user!;
    const churchId = user.churchId!;
    const ann = db.prepare('SELECT * FROM announcements WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!ann) {
      res.status(404).json({ error: 'Announcement not found in your church.' });
      return;
    }
    const now = new Date().toISOString();
    const existing = db.prepare(`
      SELECT id FROM announcement_deliveries
      WHERE church_id = ? AND announcement_id = ? AND (
        (recipient_user_id != '' AND recipient_user_id = ?) OR
        (recipient_member_id != '' AND recipient_member_id = ?)
      )
    `).get(churchId, ann.id, user.id, user.memberId || '__none__') as { id: string } | undefined;

    if (existing) {
      db.prepare(`
        UPDATE announcement_deliveries
        SET delivery_status = 'read',
            delivered_at = CASE WHEN delivered_at = '' THEN ? ELSE delivered_at END,
            read_at = CASE WHEN read_at = '' THEN ? ELSE read_at END,
            updated_at = ?
        WHERE id = ? AND church_id = ?
      `).run(now, now, now, existing.id, churchId);
    } else {
      const myMember = user.memberId
        ? (db.prepare('SELECT id, department_id, membership_category, membership_status FROM members WHERE id = ? AND church_id = ?').get(user.memberId, churchId) as any)
        : undefined;
      const mappedAnn: Announcement = {
        id: ann.id,
        churchId: ann.church_id,
        title: ann.title,
        body: ann.body,
        priority: ann.priority === 'emergency' ? 'emergency' : 'normal',
        targetType: (ann.target_type || 'all') as Announcement['targetType'],
        targetDepartmentId: ann.target_department_id || '',
        targetGroup: ann.target_group || '',
        targetMemberIds: safeJsonParse<string[]>(ann.target_member_ids_json, []),
        channels: safeJsonParse(ann.channels_json, ['in_app']),
        deliveryStatus: ann.delivery_status,
        publishedAt: ann.published_at,
        authorName: ann.author_name,
        version: ann.version,
        createdAt: ann.created_at,
        updatedAt: ann.updated_at,
      };
      const eligible = isAnnouncementForRecipient(
        mappedAnn,
        user,
        myMember
          ? {
              id: myMember.id,
              churchId,
              departmentId: myMember.department_id || '',
              membershipCategory: myMember.membership_category || 'Full Member',
              membershipStatus: myMember.membership_status || 'Active',
            }
          : undefined
      );
      if (!eligible) {
        res.status(403).json({ error: 'You are not a targeted recipient for this announcement.' });
        return;
      }
      db.prepare(`
        INSERT OR IGNORE INTO announcement_deliveries (
          id, church_id, announcement_id, recipient_user_id, recipient_member_id,
          recipient_name, delivery_channel, delivery_status, fcm_message_id,
          delivered_at, read_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'in_app_sync', 'read', '', ?, ?, ?, ?)
      `).run(generateId('adel'), churchId, ann.id, user.id, user.memberId || '', user.fullName, now, now, now, now);
    }

    res.json({ ok: true, announcementId: ann.id, readAt: now });
  });

  app.post('/api/announcements/acknowledge-delivery', requireAuth, requireChurchContext, (req: AuthedRequest, res) => {
    const user = req.user!;
    const churchId = user.churchId!;
    const ids = Array.isArray(req.body?.announcementIds)
      ? req.body.announcementIds.filter((x: unknown): x is string => typeof x === 'string' && x.length > 0)
      : [];
    const now = new Date().toISOString();
    const stmt = db.prepare(`
      UPDATE announcement_deliveries
      SET delivery_status = CASE WHEN delivery_status IN ('pending_delivery', 'push_sent', 'push_failed') THEN 'delivered_in_app' ELSE delivery_status END,
          delivered_at = CASE WHEN delivered_at = '' THEN ? ELSE delivered_at END,
          updated_at = ?
      WHERE church_id = ? AND announcement_id = ? AND (
        (recipient_user_id != '' AND recipient_user_id = ?) OR
        (recipient_member_id != '' AND recipient_member_id = ?)
      ) AND delivery_status != 'read'
    `);
    let updated = 0;
    for (const annId of ids) {
      const info = stmt.run(now, now, churchId, annId, user.id, user.memberId || '__none__');
      updated += Number(info.changes || 0);
    }
    res.json({ ok: true, acknowledged: updated });
  });

  app.get('/api/announcements/:id/deliveries', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'PASTOR', 'SECRETARY', 'DEPARTMENT_LEADER'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const ann = db.prepare('SELECT id, church_id, title FROM announcements WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!ann) {
      res.status(404).json({ error: 'Announcement not found in your church.' });
      return;
    }
    const deliveries = (db.prepare('SELECT * FROM announcement_deliveries WHERE church_id = ? AND announcement_id = ? ORDER BY recipient_name ASC').all(churchId, ann.id) as any[]).map((d) => ({
      id: d.id,
      churchId: d.church_id,
      announcementId: d.announcement_id,
      recipientUserId: d.recipient_user_id || '',
      recipientMemberId: d.recipient_member_id || '',
      recipientName: d.recipient_name,
      deliveryChannel: d.delivery_channel,
      deliveryStatus: d.delivery_status,
      fcmMessageId: d.fcm_message_id || '',
      errorMessage: d.error_message || '',
      deliveredAt: d.delivered_at || '',
      readAt: d.read_at || '',
      createdAt: d.created_at,
      updatedAt: d.updated_at,
    }));
    res.json({ announcementId: ann.id, title: ann.title, deliveries });
  });

  // ── SECRETARY NOTES & MEETING MINUTES ───────────────────────────────────────
  app.post('/api/secretary/notes', requireAuth, requireChurchContext, requireRoles('SECRETARY', 'CHURCH_ADMIN', 'PASTOR'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const b = req.body || {};
    if (!b.title) {
      res.status(400).json({ error: 'Note title is required.' });
      return;
    }
    const now = new Date().toISOString();
    if (b.id) {
      const existing = db.prepare('SELECT * FROM secretary_notes WHERE id = ? AND church_id = ?').get(b.id, churchId) as any;
      if (existing) {
        const hist = safeJsonParse<any[]>(existing.history_json, []);
        hist.unshift({ timestamp: now, summary: 'Note updated' });
        db.prepare(`
          UPDATE secretary_notes SET folder = ?, title = ?, content = ?, pinned = ?, linked_meeting_id = ?, history_json = ?, version = version + 1, updated_at = ?
          WHERE id = ? AND church_id = ?
        `).run(b.folder || existing.folder, b.title.trim(), b.content ?? existing.content, b.pinned ? 1 : 0, b.linkedMeetingId || '', JSON.stringify(hist.slice(0, 15)), now, existing.id, churchId);
        res.json({ id: existing.id });
        return;
      }
      if (!ensureIdAvailable('secretary_notes', b.id)) {
        res.status(403).json({ error: 'Note identifier belongs to another church.' });
        return;
      }
    }
    const id = b.id || generateId('note');
    db.prepare(`
      INSERT INTO secretary_notes (id, church_id, author_user_id, folder, title, content, pinned, linked_meeting_id, history_json, version, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(id, churchId, req.user!.id, b.folder || 'General', b.title.trim(), b.content || '', b.pinned ? 1 : 0, b.linkedMeetingId || '', JSON.stringify([{ timestamp: now, summary: 'Note created' }]), now, now);
    res.status(201).json({ id });
  });

  app.delete('/api/secretary/notes/:id', requireAuth, requireChurchContext, requireRoles('SECRETARY', 'CHURCH_ADMIN'), (req: AuthedRequest, res) => {
    const info = db.prepare('DELETE FROM secretary_notes WHERE id = ? AND church_id = ?').run(req.params.id, req.user!.churchId!);
    if (!info.changes) {
      res.status(404).json({ error: 'Note not found in your church.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/secretary/minutes', requireAuth, requireChurchContext, requireRoles('SECRETARY', 'CHURCH_ADMIN', 'PASTOR'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const b = req.body || {};
    if (!b.title || !b.date) {
      res.status(400).json({ error: 'Meeting title and date are required.' });
      return;
    }
    const now = new Date().toISOString();
    const id = b.id || generateId('min');
    const existing = b.id ? db.prepare('SELECT id FROM meeting_minutes WHERE id = ? AND church_id = ?').get(b.id, churchId) : null;
    if (existing) {
      db.prepare(`
        UPDATE meeting_minutes SET title = ?, date = ?, venue = ?, chairperson = ?, attendees_json = ?, agenda = ?, discussions = ?, decisions = ?, action_points_json = ?, approval_status = ?, version = version + 1, updated_at = ?
        WHERE id = ? AND church_id = ?
      `).run(b.title, b.date, b.venue || '', b.chairperson || '', JSON.stringify(b.attendees || []), b.agenda || '', b.discussions || '', b.decisions || '', JSON.stringify(b.actionPoints || []), b.approvalStatus || 'pending_approval', now, id, churchId);
      res.json({ id });
      return;
    }
    if (b.id && !ensureIdAvailable('meeting_minutes', b.id)) {
      res.status(403).json({ error: 'Meeting minutes identifier belongs to another church.' });
      return;
    }
    db.prepare(`
      INSERT INTO meeting_minutes (
        id, church_id, title, date, venue, chairperson, secretary_name, attendees_json,
        agenda, discussions, decisions, action_points_json, approval_status, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(id, churchId, b.title, b.date, b.venue || 'Church Hall', b.chairperson || '', req.user!.fullName, JSON.stringify(b.attendees || []), b.agenda || '', b.discussions || '', b.decisions || '', JSON.stringify(b.actionPoints || []), b.approvalStatus || 'pending_approval', now, now);
    res.status(201).json({ id });
  });

  app.patch('/api/secretary/minutes/:id/approve', requireAuth, requireChurchContext, requireRoles('PASTOR', 'CHURCH_ADMIN'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const now = new Date().toISOString();
    const info = db.prepare('UPDATE meeting_minutes SET approval_status = ?, approved_by = ?, updated_at = ? WHERE id = ? AND church_id = ?')
      .run('approved', req.user!.fullName, now, req.params.id, churchId);
    if (!info.changes) {
      res.status(404).json({ error: 'Meeting minutes record not found in your church.' });
      return;
    }
    res.json({ ok: true });
  });

  // ── BIBLE BOOKMARKS & NOTES ─────────────────────────────────────────────────
  app.post('/api/bible/bookmarks', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const b = req.body || {};
    if (!b.book || !Number.isFinite(Number(b.chapter)) || !Number.isFinite(Number(b.verse))) {
      res.status(400).json({ error: 'Book, chapter, and verse are required.' });
      return;
    }
    const id = b.id || generateId('bbm');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO bible_bookmarks (id, user_id, church_id, translation, book, chapter, verse, verse_text, highlight_color, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, user.id, user.churchId || 'platform', b.translation || 'KJV', b.book, Number(b.chapter), Number(b.verse), b.verseText || '', b.highlightColor || 'amber', now);
    res.status(201).json({ id });
  });

  app.delete('/api/bible/bookmarks/:id', requireAuth, (req: AuthedRequest, res) => {
    db.prepare('DELETE FROM bible_bookmarks WHERE id = ? AND user_id = ?').run(req.params.id, req.user!.id);
    res.json({ ok: true });
  });

  app.post('/api/bible/notes', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const b = req.body || {};
    if (!b.book || !Number.isFinite(Number(b.chapter)) || !Number.isFinite(Number(b.verse))) {
      res.status(400).json({ error: 'Book, chapter, and verse are required.' });
      return;
    }
    const id = b.id || generateId('bnt');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO bible_notes (id, user_id, church_id, translation, book, chapter, verse, note_text, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, user.id, user.churchId || 'platform', b.translation || 'KJV', b.book, Number(b.chapter), Number(b.verse), b.noteText || '', now, now);
    res.status(201).json({ id });
  });

  // ── USER ACCOUNTS & PERMISSIONS ─────────────────────────────────────────────
  app.post('/api/users/invite', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const b = req.body || {};
    if (!b.fullName || !b.email || !b.password || !b.role) {
      res.status(400).json({ error: 'Full name, email, temporary password, and role are required.' });
      return;
    }
    if (typeof b.password !== 'string' || b.password.length < 6) {
      res.status(400).json({ error: 'Temporary password must be at least 6 characters.' });
      return;
    }
    if (b.role === 'SUPER_ADMIN') {
      res.status(403).json({ error: 'Cannot create Super Admin from a church workspace.' });
      return;
    }
    if (!VALID_CHURCH_ROLES.includes(b.role)) {
      res.status(400).json({ error: 'Invalid user role specified.' });
      return;
    }
    if (b.assignedDepartmentId) {
      const dept = db.prepare('SELECT id FROM departments WHERE id = ? AND church_id = ?').get(b.assignedDepartmentId, churchId);
      if (!dept) {
        res.status(403).json({ error: 'Assigned department does not belong to your church.' });
        return;
      }
    }
    if (b.memberId) {
      const mem = db.prepare('SELECT id FROM members WHERE id = ? AND church_id = ?').get(b.memberId, churchId);
      if (!mem) {
        res.status(403).json({ error: 'Linked member does not belong to your church.' });
        return;
      }
    }
    const dup = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(b.email.trim()) as any;
    if (dup) {
      res.status(409).json({ error: 'A user with this email already exists.' });
      return;
    }
    const id = generateId('usr');
    const now = new Date().toISOString();
    const defaultPerms: UserPermissions = b.permissions || {
      viewFinanceSummary: b.role === 'FINANCE_OFFICER' || b.role === 'PASTOR',
      recordFinance: b.role === 'FINANCE_OFFICER',
      editTransactions: b.role === 'FINANCE_OFFICER',
      manageCategories: b.role === 'FINANCE_OFFICER',
      approveMembers: b.role === 'PASTOR',
      manageSettings: false,
      exportReports: b.role !== 'MEMBER',
      viewMemberAttendance: true,
    };
    db.prepare(`
      INSERT INTO users (
        id, church_id, full_name, email, phone, password_hash, role,
        assigned_department_id, assigned_department_type, member_id, permissions_json, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `).run(
      id, churchId, b.fullName.trim(), b.email.trim(), b.phone || '',
      hashPassword(b.password), b.role, b.assignedDepartmentId || null, b.assignedDepartmentType || null,
      b.memberId || null, JSON.stringify(defaultPerms), now, now
    );
    writeAuditLog(churchId, req.user!.id, req.user!.fullName, 'USER_ACCOUNT_CREATED', 'user', id, null, { email: b.email.trim(), role: b.role });
    res.status(201).json({ user: mapUserRow(db.prepare('SELECT * FROM users WHERE id = ?').get(id)) });
  });

  app.patch('/api/users/:id/permissions', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const target = db.prepare('SELECT * FROM users WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!target) {
      res.status(404).json({ error: 'User not found in your church.' });
      return;
    }
    const b = req.body || {};
    if (b.status !== undefined && !['active', 'disabled'].includes(b.status)) {
      res.status(400).json({ error: 'User status must be active or disabled.' });
      return;
    }
    if (target.id === req.user!.id && b.status === 'disabled') {
      res.status(400).json({ error: 'You cannot disable your own active administrator account.' });
      return;
    }
    if (b.assignedDepartmentId) {
      const dept = db.prepare('SELECT id FROM departments WHERE id = ? AND church_id = ?').get(b.assignedDepartmentId, churchId);
      if (!dept) {
        res.status(403).json({ error: 'Assigned department does not belong to your church.' });
        return;
      }
    }
    const now = new Date().toISOString();
    db.prepare('UPDATE users SET permissions_json = ?, status = ?, assigned_department_id = ?, assigned_department_type = ?, updated_at = ? WHERE id = ? AND church_id = ?')
      .run(
        b.permissions ? JSON.stringify(b.permissions) : target.permissions_json,
        b.status ?? target.status,
        b.assignedDepartmentId !== undefined ? b.assignedDepartmentId : target.assigned_department_id,
        b.assignedDepartmentType !== undefined ? b.assignedDepartmentType : target.assigned_department_type,
        now,
        target.id,
        churchId
      );
    writeAuditLog(churchId, req.user!.id, req.user!.fullName, 'USER_PERMISSIONS_UPDATED', 'user', target.id, null, b);
    res.json({ ok: true });
  });

  // ── OFFLINE SYNC ENGINE BATCH PUSH ──────────────────────────────────────────
  app.post('/api/sync/push', requireAuth, requireChurchContext, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const items = Array.isArray(req.body?.items) ? req.body.items : [];
    const output = await processSyncPushBatch(db, user, items);
    res.json(output);
  });

  // ── BACKUP & RESTORE ────────────────────────────────────────────────────────
  app.get('/api/backup/export', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN'), (req: AuthedRequest, res) => {
    try {
      const payload = exportChurchBackup(db, req.user!.churchId!);
      res.json(payload);
    } catch (err: any) {
      if (err instanceof BackupValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: err?.message || 'Failed to export church backup.' });
    }
  });

  app.post('/api/backup/restore', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN'), (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    try {
      const result = restoreChurchBackup(db, churchId, req.body || {}, { backupDir });
      writeAuditLog(
        churchId,
        req.user!.id,
        req.user!.fullName,
        'BACKUP_RESTORED',
        'church',
        churchId,
        { safetyFile: result.safetyBackupCreated },
        { exportedAt: req.body?.backup?.exportedAt, counts: result.counts }
      );
      res.json(result);
    } catch (err: any) {
      if (err instanceof BackupValidationError) {
        res.status(err.statusCode).json({
          error: err.message,
          ...(err.requiresConfirmation ? { requiresConfirmation: true } : {}),
        });
        return;
      }
      res.status(500).json({ error: err?.message || 'Backup restoration failed and was rolled back.' });
    }
  });

  // ── SUPER ADMIN ROUTES ──────────────────────────────────────────────────────
  app.post('/api/super-admin/releases', requireAuth, requireRoles('SUPER_ADMIN'), (req: AuthedRequest, res) => {
    const b = req.body || {};
    if (!['android', 'windows'].includes(b.platform) || !b.version || !b.fileName) {
      res.status(400).json({ error: 'Platform, semantic version, and package filename are required.' });
      return;
    }
    const id = generateId('rel');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO app_releases (id, platform, version, min_supported_version, release_date, release_notes, download_url, file_name, sha256, is_verified, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(id, b.platform, b.version.trim(), b.minSupportedVersion || b.version.trim(), b.releaseDate || now.slice(0, 10), b.releaseNotes || '', b.downloadUrl || `/api/releases/manifest/${b.platform}`, b.fileName.trim(), b.sha256 || 'pending-ci-signature', now);
    res.status(201).json({ id });
  });

  app.patch('/api/super-admin/users/:id/status', requireAuth, requireRoles('SUPER_ADMIN'), (req: AuthedRequest, res) => {
    const target = db.prepare('SELECT id FROM users WHERE id = ?').get(req.params.id) as any;
    if (!target) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }
    if (target.id === req.user!.id && req.body?.status === 'disabled') {
      res.status(400).json({ error: 'Cannot disable your own active Super Admin account.' });
      return;
    }
    const status = req.body?.status === 'disabled' ? 'disabled' : 'active';
    db.prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ?').run(status, new Date().toISOString(), req.params.id);
    writeAuditLog(null, req.user!.id, req.user!.fullName, `USER_${status.toUpperCase()}`, 'user', req.params.id);
    res.json({ ok: true, status });
  });

  // ── MINISTRY HUB: SERMONS, PRAYER REQUESTS & WORSHIP SERVICE PLANS ──────────
  const LEADERSHIP_ROLES: UserRole[] = [
    'CHURCH_ADMIN',
    'PASTOR',
    'ADMINISTRATOR',
    'SECRETARY',
    'DEPARTMENT_LEADER',
    'DEPARTMENT_ASSISTANT',
    'DEPARTMENT_SECRETARY',
    'DEPARTMENT_ORGANIZER',
  ];

  function isSafeHttpUrl(raw: unknown): boolean {
    if (typeof raw !== 'string' || !raw.trim()) return true;
    try {
      const parsed = new URL(raw.trim());
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }

  app.get('/api/ministry/overview', requireAuth, requireChurchContext, (req: AuthedRequest, res) => {
    const user = req.user!;
    const churchId = user.churchId!;
    const canSeeConfidential = ['CHURCH_ADMIN', 'PASTOR', 'ADMINISTRATOR'].includes(user.role);

    const sermons = (db.prepare(
      'SELECT * FROM sermons WHERE church_id = ? ORDER BY date DESC, created_at DESC'
    ).all(churchId) as any[]).map((r) => ({
      id: r.id,
      churchId: r.church_id,
      title: r.title,
      speaker: r.speaker,
      series: r.series || '',
      scriptureRef: r.scripture_ref || '',
      date: r.date,
      mediaUrl: r.media_url || '',
      summary: r.summary || '',
      status: r.status || 'published',
      createdBy: r.created_by || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    const rawPrayers = db.prepare(
      canSeeConfidential
        ? 'SELECT * FROM prayer_requests WHERE church_id = ? ORDER BY created_at DESC'
        : 'SELECT * FROM prayer_requests WHERE church_id = ? AND (is_confidential = 0 OR submitted_by_user_id = ?) ORDER BY created_at DESC'
    ).all(...(canSeeConfidential ? [churchId] : [churchId, user.id])) as any[];

    const prayerRequests = rawPrayers.map((r) => ({
      id: r.id,
      churchId: r.church_id,
      requesterName: r.is_anonymous && !canSeeConfidential && r.submitted_by_user_id !== user.id
        ? 'Anonymous Member'
        : r.requester_name,
      submittedByUserId: r.submitted_by_user_id || '',
      category: r.category || 'General',
      requestText: r.request_text,
      isAnonymous: Boolean(r.is_anonymous),
      isConfidential: Boolean(r.is_confidential),
      status: r.status || 'open',
      prayerCount: Number(r.prayer_count || 0),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    const servicePlans = (db.prepare(
      'SELECT * FROM service_plans WHERE church_id = ? ORDER BY service_date DESC, created_at DESC'
    ).all(churchId) as any[]).map((r) => ({
      id: r.id,
      churchId: r.church_id,
      title: r.title,
      serviceDate: r.service_date,
      serviceTime: r.service_time || '09:00',
      theme: r.theme || '',
      worshipLeader: r.worship_leader || '',
      orderOfService: safeJsonParse(r.order_of_service_json, []),
      volunteers: safeJsonParse(r.volunteers_json, []),
      notes: r.notes || '',
      status: r.status || 'planned',
      createdBy: r.created_by || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    res.json({ sermons, prayerRequests, servicePlans });
  });

  app.post('/api/ministry/sermons', requireAuth, requireChurchContext, requireRoles(...LEADERSHIP_ROLES), (req: AuthedRequest, res) => {
    const b = req.body || {};
    const title = String(b.title || '').trim();
    const speaker = String(b.speaker || '').trim();
    if (!title || !speaker) {
      res.status(400).json({ error: 'Sermon title and speaker are required.' });
      return;
    }
    if (!isSafeHttpUrl(b.mediaUrl)) {
      res.status(400).json({ error: 'Media link must use https:// or http://.' });
      return;
    }
    const id = generateId('srm');
    const now = new Date().toISOString();
    const status = b.status === 'draft' ? 'draft' : 'published';
    db.prepare(`
      INSERT INTO sermons (id, church_id, title, speaker, series, scripture_ref, date, media_url, summary, status, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.user!.churchId!,
      title,
      speaker,
      String(b.series || '').trim(),
      String(b.scriptureRef || '').trim(),
      String(b.date || now.slice(0, 10)).trim(),
      String(b.mediaUrl || '').trim(),
      String(b.summary || '').trim(),
      status,
      req.user!.fullName,
      now,
      now
    );
    writeAuditLog(req.user!.churchId!, req.user!.id, req.user!.fullName, 'SERMON_CREATED', 'sermon', id);
    res.status(201).json({ id });
  });

  app.delete('/api/ministry/sermons/:id', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'PASTOR', 'ADMINISTRATOR'), (req: AuthedRequest, res) => {
    const info = db.prepare('DELETE FROM sermons WHERE id = ? AND church_id = ?').run(req.params.id, req.user!.churchId!);
    if (!info.changes) {
      res.status(404).json({ error: 'Sermon not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/ministry/prayer-requests', requireAuth, requireChurchContext, (req: AuthedRequest, res) => {
    const b = req.body || {};
    const requestText = String(b.requestText || '').trim();
    if (!requestText || requestText.length < 4) {
      res.status(400).json({ error: 'Please enter a prayer request message.' });
      return;
    }
    const id = generateId('pry');
    const now = new Date().toISOString();
    const isAnon = Boolean(b.isAnonymous);
    const isConf = Boolean(b.isConfidential);
    const requesterName = isAnon ? 'Anonymous Member' : String(b.requesterName || req.user!.fullName).trim();
    db.prepare(`
      INSERT INTO prayer_requests (id, church_id, requester_name, submitted_by_user_id, category, request_text, is_anonymous, is_confidential, status, prayer_count, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', 0, ?, ?)
    `).run(
      id,
      req.user!.churchId!,
      requesterName,
      req.user!.id,
      String(b.category || 'General').trim(),
      requestText,
      isAnon ? 1 : 0,
      isConf ? 1 : 0,
      now,
      now
    );
    res.status(201).json({ id });
  });

  app.patch('/api/ministry/prayer-requests/:id/pray', requireAuth, requireChurchContext, (req: AuthedRequest, res) => {
    const churchId = req.user!.churchId!;
    const row = db.prepare('SELECT id, is_confidential, submitted_by_user_id, prayer_count FROM prayer_requests WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!row) {
      res.status(404).json({ error: 'Prayer request not found.' });
      return;
    }
    const canSeeConfidential = ['CHURCH_ADMIN', 'PASTOR', 'ADMINISTRATOR'].includes(req.user!.role);
    if (row.is_confidential && !canSeeConfidential && row.submitted_by_user_id !== req.user!.id) {
      res.status(403).json({ error: 'This prayer request is confidential.' });
      return;
    }
    db.prepare('UPDATE prayer_requests SET prayer_count = prayer_count + 1, updated_at = ? WHERE id = ? AND church_id = ?').run(
      new Date().toISOString(),
      req.params.id,
      churchId
    );
    res.json({ ok: true, prayerCount: Number(row.prayer_count || 0) + 1 });
  });

  app.patch('/api/ministry/prayer-requests/:id/status', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'PASTOR', 'ADMINISTRATOR'), (req: AuthedRequest, res) => {
    const nextStatus = ['open', 'praying', 'answered'].includes(req.body?.status) ? req.body.status : null;
    if (!nextStatus) {
      res.status(400).json({ error: 'Invalid prayer request status.' });
      return;
    }
    const info = db.prepare('UPDATE prayer_requests SET status = ?, updated_at = ? WHERE id = ? AND church_id = ?').run(
      nextStatus,
      new Date().toISOString(),
      req.params.id,
      req.user!.churchId!
    );
    if (!info.changes) {
      res.status(404).json({ error: 'Prayer request not found.' });
      return;
    }
    res.json({ ok: true, status: nextStatus });
  });

  app.post('/api/ministry/service-plans', requireAuth, requireChurchContext, requireRoles(...LEADERSHIP_ROLES), (req: AuthedRequest, res) => {
    const b = req.body || {};
    const title = String(b.title || '').trim();
    const serviceDate = String(b.serviceDate || '').trim();
    if (!title || !serviceDate) {
      res.status(400).json({ error: 'Service plan title and date are required.' });
      return;
    }
    const id = typeof b.id === 'string' && b.id.trim() ? b.id.trim() : generateId('sp');
    const now = new Date().toISOString();
    const order = Array.isArray(b.orderOfService) ? b.orderOfService : [];
    const volunteers = Array.isArray(b.volunteers) ? b.volunteers : [];
    const status = ['planned', 'ready', 'completed'].includes(b.status) ? b.status : 'planned';
    const existing = db.prepare('SELECT id, church_id FROM service_plans WHERE id = ?').get(id) as any;
    if (existing) {
      if (existing.church_id !== req.user!.churchId!) {
        res.status(403).json({ error: 'Cross-church service plan modification denied.' });
        return;
      }
      db.prepare(`
        UPDATE service_plans SET title=?, service_date=?, service_time=?, theme=?, worship_leader=?, order_of_service_json=?, volunteers_json=?, notes=?, status=?, updated_at=?
        WHERE id=? AND church_id=?
      `).run(
        title,
        serviceDate,
        String(b.serviceTime || '09:00'),
        String(b.theme || ''),
        String(b.worshipLeader || ''),
        JSON.stringify(order),
        JSON.stringify(volunteers),
        String(b.notes || ''),
        status,
        now,
        id,
        req.user!.churchId!
      );
      res.json({ id, updated: true });
      return;
    }
    db.prepare(`
      INSERT INTO service_plans (id, church_id, title, service_date, service_time, theme, worship_leader, order_of_service_json, volunteers_json, notes, status, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      req.user!.churchId!,
      title,
      serviceDate,
      String(b.serviceTime || '09:00'),
      String(b.theme || ''),
      String(b.worshipLeader || ''),
      JSON.stringify(order),
      JSON.stringify(volunteers),
      String(b.notes || ''),
      status,
      req.user!.fullName,
      now,
      now
    );
    res.status(201).json({ id });
  });

  app.delete('/api/ministry/service-plans/:id', requireAuth, requireChurchContext, requireRoles('CHURCH_ADMIN', 'PASTOR', 'ADMINISTRATOR'), (req: AuthedRequest, res) => {
    const info = db.prepare('DELETE FROM service_plans WHERE id = ? AND church_id = ?').run(req.params.id, req.user!.churchId!);
    if (!info.changes) {
      res.status(404).json({ error: 'Service plan not found.' });
      return;
    }
    res.json({ ok: true });
  });

  registerEcosystemRoutes(app, {
    db,
    requireAuth,
    requireChurchContext,
    writeAuditLog,
  });

  return app;
}
