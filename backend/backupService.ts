import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export interface ChurchBackupSnapshot {
  schemaVersion: number;
  exportedAt: string;
  churchId: string;
  church: Record<string, any> | undefined;
  members: Record<string, any>[];
  departments: Record<string, any>[];
  attendance: Record<string, any>[];
  categories: Record<string, any>[];
  transactions: Record<string, any>[];
  events: Record<string, any>[];
  announcements: Record<string, any>[];
  announcementDeliveries: Record<string, any>[];
  secretaryNotes: Record<string, any>[];
  meetingMinutes: Record<string, any>[];
  departmentActivities?: Record<string, any>[];
  departmentReports?: Record<string, any>[];
  memberProfileRequests?: Record<string, any>[];
  invitations?: Record<string, any>[];
  referrals?: Record<string, any>[];
}

export interface BackupExportPayload {
  checksum: string;
  backup: ChurchBackupSnapshot;
}

export interface RestoreBackupOptions {
  confirmOlderOverwrite?: boolean;
  backupDir?: string;
}

export interface RestoreBackupResult {
  ok: true;
  safetyBackupCreated: string;
  restoredRecords: number;
  counts: {
    departments: number;
    members: number;
    categories: number;
    transactions: number;
    attendance: number;
    events: number;
    announcements: number;
    announcementDeliveries: number;
    secretaryNotes: number;
    meetingMinutes: number;
  };
}

export class BackupValidationError extends Error {
  statusCode: number;
  requiresConfirmation?: boolean;

  constructor(message: string, statusCode = 400, requiresConfirmation = false) {
    super(message);
    this.name = 'BackupValidationError';
    this.statusCode = statusCode;
    this.requiresConfirmation = requiresConfirmation;
  }
}

export function computeBackupChecksum(backup: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(backup)).digest('hex');
}

export function exportChurchBackup(db: DatabaseSync, churchId: string): BackupExportPayload {
  const church = db.prepare('SELECT * FROM churches WHERE id = ?').get(churchId) as Record<string, any> | undefined;
  if (!church) {
    throw new BackupValidationError('Active church record was not found for backup export.', 404);
  }

  const backup: ChurchBackupSnapshot = {
    schemaVersion: 4,
    exportedAt: new Date().toISOString(),
    churchId,
    church,
    members: db.prepare('SELECT * FROM members WHERE church_id = ?').all(churchId) as Record<string, any>[],
    departments: db.prepare('SELECT * FROM departments WHERE church_id = ?').all(churchId) as Record<string, any>[],
    attendance: db.prepare('SELECT * FROM attendance_records WHERE church_id = ?').all(churchId) as Record<string, any>[],
    categories: db.prepare('SELECT * FROM financial_categories WHERE church_id = ?').all(churchId) as Record<string, any>[],
    transactions: db.prepare('SELECT * FROM financial_transactions WHERE church_id = ?').all(churchId) as Record<string, any>[],
    events: db.prepare('SELECT * FROM events WHERE church_id = ?').all(churchId) as Record<string, any>[],
    announcements: db.prepare('SELECT * FROM announcements WHERE church_id = ?').all(churchId) as Record<string, any>[],
    announcementDeliveries: db.prepare('SELECT * FROM announcement_deliveries WHERE church_id = ?').all(churchId) as Record<string, any>[],
    secretaryNotes: db.prepare('SELECT * FROM secretary_notes WHERE church_id = ?').all(churchId) as Record<string, any>[],
    meetingMinutes: db.prepare('SELECT * FROM meeting_minutes WHERE church_id = ?').all(churchId) as Record<string, any>[],
    departmentActivities: db.prepare('SELECT * FROM department_activities WHERE church_id = ?').all(churchId) as Record<string, any>[],
    departmentReports: db.prepare('SELECT * FROM department_reports WHERE church_id = ?').all(churchId) as Record<string, any>[],
    memberProfileRequests: db.prepare('SELECT * FROM member_profile_requests WHERE church_id = ?').all(churchId) as Record<string, any>[],
    invitations: db.prepare('SELECT * FROM church_invitations WHERE church_id = ?').all(churchId) as Record<string, any>[],
    referrals: db.prepare('SELECT * FROM referral_records WHERE church_id = ?').all(churchId) as Record<string, any>[],
  };

  return {
    checksum: computeBackupChecksum(backup),
    backup,
  };
}

function assertTenantRows(
  rows: unknown,
  label: string,
  expectedChurchId: string
): Record<string, any>[] {
  if (rows === undefined || rows === null) return [];
  if (!Array.isArray(rows)) {
    throw new BackupValidationError(`Backup archive contains invalid "${label}" collection.`);
  }
  for (const row of rows) {
    if (!row || typeof row !== 'object') {
      throw new BackupValidationError(`Backup archive contains malformed row in "${label}".`);
    }
    const rowChurchId = (row as Record<string, any>).church_id ?? (row as Record<string, any>).churchId;
    if (rowChurchId !== undefined && rowChurchId !== '' && rowChurchId !== expectedChurchId) {
      throw new BackupValidationError(
        `Cross-church isolation violation: "${label}" contains a record belonging to another church.`,
        403
      );
    }
  }
  return rows as Record<string, any>[];
}

export function restoreChurchBackup(
  db: DatabaseSync,
  churchId: string,
  payload: { backup?: ChurchBackupSnapshot; checksum?: string; confirmOlderOverwrite?: boolean },
  options: RestoreBackupOptions = {}
): RestoreBackupResult {
  const { backup, checksum } = payload || {};
  const confirmOlderOverwrite = Boolean(payload?.confirmOlderOverwrite ?? options.confirmOlderOverwrite);

  if (!backup || typeof backup !== 'object' || backup.churchId !== churchId) {
    throw new BackupValidationError('Backup file does not match this church workspace.');
  }

  if (backup.church && backup.church.id && backup.church.id !== churchId) {
    throw new BackupValidationError('Backup church metadata does not match this church workspace.', 403);
  }

  if (checksum) {
    const computed = computeBackupChecksum(backup);
    if (computed !== checksum) {
      throw new BackupValidationError('Backup integrity verification failed (checksum mismatch).');
    }
  }

  const departments = assertTenantRows(backup.departments, 'departments', churchId);
  const members = assertTenantRows(backup.members, 'members', churchId);
  const categories = assertTenantRows(backup.categories, 'categories', churchId);
  const transactions = assertTenantRows(backup.transactions, 'transactions', churchId);
  const attendance = assertTenantRows(backup.attendance, 'attendance', churchId);
  const events = assertTenantRows(backup.events, 'events', churchId);
  const announcements = assertTenantRows(backup.announcements, 'announcements', churchId);
  const announcementDeliveries = assertTenantRows(backup.announcementDeliveries, 'announcementDeliveries', churchId);
  const secretaryNotes = assertTenantRows(backup.secretaryNotes, 'secretaryNotes', churchId);
  const meetingMinutes = assertTenantRows(backup.meetingMinutes, 'meetingMinutes', churchId);
  const departmentActivities = assertTenantRows(backup.departmentActivities, 'departmentActivities', churchId);
  const departmentReports = assertTenantRows(backup.departmentReports, 'departmentReports', churchId);
  const memberProfileRequests = assertTenantRows(backup.memberProfileRequests, 'memberProfileRequests', churchId);
  const invitations = assertTenantRows(backup.invitations, 'invitations', churchId);
  const referrals = assertTenantRows(backup.referrals, 'referrals', churchId);

  const latestDates = [
    (db.prepare('SELECT MAX(updated_at) as m FROM members WHERE church_id = ?').get(churchId) as any)?.m,
    (db.prepare('SELECT MAX(updated_at) as m FROM financial_transactions WHERE church_id = ?').get(churchId) as any)?.m,
  ].filter(Boolean) as string[];
  const latestTimestamp = latestDates.sort().pop();
  if (latestTimestamp && backup.exportedAt && backup.exportedAt < latestTimestamp && !confirmOlderOverwrite) {
    throw new BackupValidationError(
      'This backup is older than your current database records. Confirm explicitly to proceed after safety backup.',
      409,
      true
    );
  }

  // Create full pre-restore safety snapshot on disk before starting transaction
  const safetyDir = options.backupDir || process.env.CHURCH_BACKUP_DIR || path.resolve(process.cwd(), 'backups');
  if (!fs.existsSync(safetyDir)) {
    fs.mkdirSync(safetyDir, { recursive: true });
  }
  const safetyFile = path.join(safetyDir, `safety_${churchId}_${Date.now()}.json`);
  const preRestoreExport = exportChurchBackup(db, churchId);
  fs.writeFileSync(safetyFile, JSON.stringify(preRestoreExport, null, 2));

  const now = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE;');
  try {
    // 1. Delete existing church-scoped records strictly in reverse foreign-key order
    db.prepare('DELETE FROM announcement_deliveries WHERE church_id = ?').run(churchId);
    db.prepare('DELETE FROM announcements WHERE church_id = ?').run(churchId);
    db.prepare('DELETE FROM events WHERE church_id = ?').run(churchId);
    db.prepare('DELETE FROM attendance_records WHERE church_id = ?').run(churchId);
    db.prepare('DELETE FROM financial_transactions WHERE church_id = ?').run(churchId);
    db.prepare('DELETE FROM financial_categories WHERE church_id = ?').run(churchId);
    db.prepare('DELETE FROM secretary_notes WHERE church_id = ?').run(churchId);
    db.prepare('DELETE FROM meeting_minutes WHERE church_id = ?').run(churchId);
    db.prepare('DELETE FROM referral_records WHERE church_id = ?').run(churchId);
    db.prepare('DELETE FROM church_invitations WHERE church_id = ?').run(churchId);
    db.prepare('DELETE FROM member_profile_requests WHERE church_id = ?').run(churchId);
    db.prepare('DELETE FROM department_reports WHERE church_id = ?').run(churchId);
    db.prepare('DELETE FROM department_activities WHERE church_id = ?').run(churchId);
    db.prepare('DELETE FROM members WHERE church_id = ?').run(churchId);
    db.prepare('DELETE FROM departments WHERE church_id = ?').run(churchId);

    // 2. Restore church settings metadata if present (without changing id or church_code ownership)
    if (backup.church) {
      const c = backup.church;
      db.prepare(`
        UPDATE churches
        SET name = ?, logo_url = ?, contact_number = ?, email = ?, location = ?, region = ?,
            district = ?, country = ?, denomination = ?, founding_date = ?, pastor_name = ?,
            admin_name = ?, currency = ?, require_approval_for_invites = ?, welcome_intro = ?,
            version = ?, updated_at = ?
        WHERE id = ?
      `).run(
        c.name,
        c.logo_url ?? '',
        c.contact_number,
        c.email ?? '',
        c.location,
        c.region,
        c.district,
        c.country,
        c.denomination ?? '',
        c.founding_date ?? '',
        c.pastor_name,
        c.admin_name,
        c.currency ?? 'GHS',
        c.require_approval_for_invites ?? 1,
        c.welcome_intro ?? '',
        c.version ?? 1,
        c.updated_at || now,
        churchId
      );
    }

    // 3. Restore departments
    const insertDept = db.prepare(`
      INSERT INTO departments (
        id, church_id, name, type, description, leader_member_id, leader_name,
        assistant_leader_member_id, assistant_leader_name, meeting_schedule,
        custom_modules_json, permissions_json, reporting_fields_json, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const d of departments) {
      insertDept.run(
        d.id, churchId, d.name, d.type, d.description ?? '', d.leader_member_id ?? '', d.leader_name ?? '',
        d.assistant_leader_member_id ?? '', d.assistant_leader_name ?? '', d.meeting_schedule ?? '',
        d.custom_modules_json ?? '[]', d.permissions_json ?? '{}', d.reporting_fields_json ?? '[]',
        d.version ?? 1, d.created_at || now, d.updated_at || now
      );
    }

    // 4. Restore members
    const insertMember = db.prepare(`
      INSERT INTO members (
        id, church_id, membership_number, full_name, photo_url, gender, date_of_birth,
        phone, email, residential_address, community, region, emergency_contact, occupation,
        marital_status, date_joined, baptism_status, baptism_date, department_id, department_name,
        ministry, membership_category, assigned_leader, membership_status, previous_church,
        referred_by_member_id, invitation_id, qr_payload, history_json, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const m of members) {
      insertMember.run(
        m.id, churchId, m.membership_number, m.full_name, m.photo_url ?? '', m.gender, m.date_of_birth ?? '',
        m.phone, m.email ?? '', m.residential_address, m.community, m.region, m.emergency_contact ?? '',
        m.occupation ?? '', m.marital_status ?? 'Single', m.date_joined, m.baptism_status ?? 'Not Baptized',
        m.baptism_date ?? '', m.department_id ?? '', m.department_name ?? '', m.ministry ?? '',
        m.membership_category ?? 'Full Member', m.assigned_leader ?? '', m.membership_status ?? 'Active',
        m.previous_church ?? '', m.referred_by_member_id ?? '', m.invitation_id ?? '',
        m.qr_payload, m.history_json ?? '[]', m.version ?? 1, m.created_at || now, m.updated_at || now
      );
    }

    // 5. Restore financial categories & transactions
    const insertCat = db.prepare(`
      INSERT INTO financial_categories (
        id, church_id, kind, name, description, code, is_default, status, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of categories) {
      insertCat.run(
        c.id, churchId, c.kind, c.name, c.description ?? '', c.code ?? '',
        c.is_default ?? 0, c.status ?? 'active', c.version ?? 1, c.created_at || now, c.updated_at || now
      );
    }

    const insertTx = db.prepare(`
      INSERT INTO financial_transactions (
        id, church_id, kind, category_id, category_name, amount, currency, date,
        payment_method, transaction_reference, payment_status, description,
        recording_officer_id, recording_officer_name, attachment_name, is_corrected,
        correction_reason, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const t of transactions) {
      insertTx.run(
        t.id, churchId, t.kind, t.category_id, t.category_name, t.amount, t.currency ?? 'GHS', t.date,
        t.payment_method, t.transaction_reference ?? '', t.payment_status ?? 'Recorded', t.description ?? '',
        t.recording_officer_id, t.recording_officer_name, t.attachment_name ?? '',
        t.is_corrected ?? 0, t.correction_reason ?? '', t.version ?? 1, t.created_at || now, t.updated_at || now
      );
    }

    // 6. Restore attendance records
    const insertAtt = db.prepare(`
      INSERT INTO attendance_records (
        id, church_id, member_id, member_name, membership_number, date, service_type,
        department_id, event_id, arrival_time, method, recorded_by, is_correction,
        correction_note, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const a of attendance) {
      insertAtt.run(
        a.id, churchId, a.member_id, a.member_name, a.membership_number, a.date, a.service_type,
        a.department_id ?? '', a.event_id ?? '', a.arrival_time, a.method, a.recorded_by,
        a.is_correction ?? 0, a.correction_note ?? '', a.version ?? 1, a.created_at || now, a.updated_at || now
      );
    }

    // 7. Restore events
    const insertEvent = db.prepare(`
      INSERT INTO events (
        id, church_id, title, description, date, start_time, end_time, location, category,
        responsible_department_id, responsible_department_name, expected_participants,
        registered_member_ids_json, status, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const ev of events) {
      insertEvent.run(
        ev.id, churchId, ev.title, ev.description ?? '', ev.date, ev.start_time, ev.end_time,
        ev.location, ev.category, ev.responsible_department_id ?? '', ev.responsible_department_name ?? '',
        ev.expected_participants ?? 0, ev.registered_member_ids_json ?? '[]', ev.status ?? 'upcoming',
        ev.version ?? 1, ev.created_at || now, ev.updated_at || now
      );
    }

    // 8. Restore announcements & deliveries
    const insertAnn = db.prepare(`
      INSERT INTO announcements (
        id, church_id, title, body, priority, target_type, target_department_id, target_group,
        target_member_ids_json, channels_json, delivery_status, scheduled_for, published_at,
        author_name, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const an of announcements) {
      insertAnn.run(
        an.id, churchId, an.title, an.body, an.priority ?? 'normal', an.target_type ?? 'all',
        an.target_department_id ?? '', an.target_group ?? '', an.target_member_ids_json ?? '[]',
        an.channels_json ?? '["in_app"]', an.delivery_status ?? 'published_in_app', an.scheduled_for ?? '',
        an.published_at, an.author_name, an.version ?? 1, an.created_at || now, an.updated_at || now
      );
    }

    const insertDel = db.prepare(`
      INSERT INTO announcement_deliveries (
        id, church_id, announcement_id, recipient_user_id, recipient_member_id, recipient_name,
        delivery_channel, delivery_status, fcm_message_id, error_message, delivered_at, read_at,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const dl of announcementDeliveries) {
      insertDel.run(
        dl.id, churchId, dl.announcement_id, dl.recipient_user_id ?? '', dl.recipient_member_id ?? '',
        dl.recipient_name, dl.delivery_channel ?? 'in_app_sync', dl.delivery_status ?? 'pending_delivery',
        dl.fcm_message_id ?? '', dl.error_message ?? '', dl.delivered_at ?? '', dl.read_at ?? '',
        dl.created_at || now, dl.updated_at || now
      );
    }

    // 9. Restore secretary notes & meeting minutes
    const insertNote = db.prepare(`
      INSERT INTO secretary_notes (
        id, church_id, author_user_id, folder, title, content, pinned, linked_meeting_id,
        history_json, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const sn of secretaryNotes) {
      insertNote.run(
        sn.id, churchId, sn.author_user_id, sn.folder ?? 'General', sn.title, sn.content,
        sn.pinned ?? 0, sn.linked_meeting_id ?? '', sn.history_json ?? '[]',
        sn.version ?? 1, sn.created_at || now, sn.updated_at || now
      );
    }

    const insertMin = db.prepare(`
      INSERT INTO meeting_minutes (
        id, church_id, title, date, venue, chairperson, secretary_name, attendees_json,
        agenda, discussions, decisions, action_points_json, approval_status, approved_by,
        version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const mm of meetingMinutes) {
      insertMin.run(
        mm.id, churchId, mm.title, mm.date, mm.venue, mm.chairperson, mm.secretary_name,
        mm.attendees_json ?? '[]', mm.agenda, mm.discussions, mm.decisions,
        mm.action_points_json ?? '[]', mm.approval_status ?? 'draft', mm.approved_by ?? '',
        mm.version ?? 1, mm.created_at || now, mm.updated_at || now
      );
    }

    // 10. Restore optional extended church tables when included in backup
    const insertAct = db.prepare(`
      INSERT INTO department_activities (
        id, church_id, department_id, title, activity_type, date, notes, privacy_level,
        metadata_json, created_by, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const act of departmentActivities) {
      insertAct.run(
        act.id, churchId, act.department_id, act.title, act.activity_type, act.date,
        act.notes ?? '', act.privacy_level ?? 'department', act.metadata_json ?? '{}',
        act.created_by, act.version ?? 1, act.created_at || now, act.updated_at || now
      );
    }

    const insertRep = db.prepare(`
      INSERT INTO department_reports (
        id, church_id, department_id, department_name, submitted_by_user_id, submitted_by_name,
        period_type, period_label, summary, attendance_count, activities_completed, challenges,
        needs, status, reviewer_id, reviewer_comments, reviewed_at, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of departmentReports) {
      insertRep.run(
        r.id, churchId, r.department_id, r.department_name, r.submitted_by_user_id, r.submitted_by_name,
        r.period_type, r.period_label, r.summary, r.attendance_count ?? 0, r.activities_completed ?? '',
        r.challenges ?? '', r.needs ?? '', r.status ?? 'submitted', r.reviewer_id ?? '',
        r.reviewer_comments ?? '', r.reviewed_at ?? '', r.version ?? 1, r.created_at || now, r.updated_at || now
      );
    }

    const insertReq = db.prepare(`
      INSERT INTO member_profile_requests (
        id, church_id, member_id, member_name, requested_changes_json, status, reviewed_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const rq of memberProfileRequests) {
      insertReq.run(
        rq.id, churchId, rq.member_id, rq.member_name, rq.requested_changes_json,
        rq.status ?? 'pending', rq.reviewed_by ?? '', rq.created_at || now, rq.updated_at || now
      );
    }

    const insertInv = db.prepare(`
      INSERT INTO church_invitations (
        id, church_id, inviting_member_id, inviting_member_name, token, status, usage_count, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const inv of invitations) {
      insertInv.run(
        inv.id, churchId, inv.inviting_member_id, inv.inviting_member_name, inv.token,
        inv.status ?? 'active', inv.usage_count ?? 0, inv.created_at || now, inv.updated_at || now
      );
    }

    const insertRef = db.prepare(`
      INSERT INTO referral_records (
        id, church_id, invitation_id, inviting_member_id, inviting_member_name, applicant_name,
        applicant_phone, applicant_email, applicant_gender, applicant_community, applicant_address,
        registered_member_id, approval_status, referral_status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const rf of referrals) {
      insertRef.run(
        rf.id, churchId, rf.invitation_id, rf.inviting_member_id, rf.inviting_member_name,
        rf.applicant_name, rf.applicant_phone, rf.applicant_email ?? '', rf.applicant_gender,
        rf.applicant_community, rf.applicant_address, rf.registered_member_id ?? '',
        rf.approval_status ?? 'pending', rf.referral_status ?? 'submitted', rf.created_at || now, rf.updated_at || now
      );
    }

    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore if transaction already rolled back
    }
    throw err;
  }

  const counts = {
    departments: departments.length,
    members: members.length,
    categories: categories.length,
    transactions: transactions.length,
    attendance: attendance.length,
    events: events.length,
    announcements: announcements.length,
    announcementDeliveries: announcementDeliveries.length,
    secretaryNotes: secretaryNotes.length,
    meetingMinutes: meetingMinutes.length,
  };
  const restoredRecords = Object.values(counts).reduce((sum, n) => sum + n, 0) +
    departmentActivities.length + departmentReports.length + memberProfileRequests.length +
    invitations.length + referrals.length;

  return {
    ok: true,
    safetyBackupCreated: path.basename(safetyFile),
    restoredRecords,
    counts,
  };
}
