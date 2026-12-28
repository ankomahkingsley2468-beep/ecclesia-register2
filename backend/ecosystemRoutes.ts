import type { Express, RequestHandler } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { generateId, safeJsonParse } from './db';

const VALID_TOOLS = new Set([
  'notes',
  'minutes',
  'reports',
  'documents',
  'budgets',
  'finance_summary',
  'events',
  'volunteers',
  'attendance',
  'tasks',
  'directory',
  'announcements',
  'prayer',
  'sermons',
]);

const VALID_WORKFLOW_PERMS = new Set([
  'dept.notes.manage',
  'dept.minutes.manage',
  'dept.reports.draft',
  'dept.finance.view',
  'dept.budgets.manage',
  'dept.events.manage',
  'dept.events.view',
  'dept.attendance.record',
  'dept.tasks.manage',
  'dept.members.view',
  'dept.announcements.manage',
  'dept.prayer.coordinate',
  'dept.sermons.manage',
]);

export function normalizePhoneDigits(raw: string): string {
  return String(raw || '').replace(/\D/g, '');
}

export function isDirectDownloadAssetUrl(url: string, platform: 'android' | 'windows'): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const pathLower = parsed.pathname.toLowerCase();
    return platform === 'android' ? pathLower.endsWith('.apk') : pathLower.endsWith('.exe');
  } catch {
    return false;
  }
}

export interface MinimalAuthedUser {
  id: string;
  churchId: string | null;
  fullName: string;
  role: string;
  assignedDepartmentId?: string | null;
  memberId?: string | null;
}

export function computeUserAccessProfile(db: DatabaseSync, user: MinimalAuthedUser) {
  if (user.role === 'SUPER_ADMIN') {
    return {
      interfaceType: 'platform_admin' as const,
      branchId: null,
      branchName: null,
      departmentMemberships: [],
      activeAppointments: [],
      authorizedWorkspaces: [],
    };
  }

  const churchId = user.churchId;
  if (!churchId) {
    return {
      interfaceType: 'regular_member' as const,
      branchId: null,
      branchName: null,
      departmentMemberships: [],
      activeAppointments: [],
      authorizedWorkspaces: [],
    };
  }

  let branchId: string | null = null;
  let branchName: string | null = null;
  if (user.memberId) {
    const memberRow = db
      .prepare('SELECT branch_id FROM members WHERE id = ? AND church_id = ?')
      .get(user.memberId, churchId) as any;
    if (memberRow?.branch_id) {
      branchId = memberRow.branch_id;
      const bRow = db
        .prepare('SELECT name FROM branches WHERE id = ? AND church_id = ?')
        .get(branchId, churchId) as any;
      branchName = bRow?.name || null;
    }
  }

  const departmentMemberships = user.memberId
    ? (db
        .prepare(`
          SELECT dm.*, d.name as department_name, d.type as department_type
          FROM department_memberships dm
          JOIN departments d ON d.id = dm.department_id
          WHERE dm.church_id = ? AND dm.member_id = ? AND dm.status = 'active'
          ORDER BY d.name ASC
        `)
        .all(churchId, user.memberId) as any[]
      ).map((r) => ({
        id: r.id,
        churchId: r.church_id,
        departmentId: r.department_id,
        departmentName: r.department_name,
        departmentType: r.department_type,
        memberId: r.member_id,
        roleLabel: r.role_label || 'Member',
        status: r.status,
        joinedAt: r.joined_at,
      }))
    : [];

  const today = new Date().toISOString().slice(0, 10);
  const activeAppointments = user.memberId
    ? (db
        .prepare(`
          SELECT la.*, d.name as department_name, lp.title as position_title,
                 lp.workspace_template_id, lp.enabled_tools_json, lp.permissions_json
          FROM leadership_appointments la
          JOIN departments d ON d.id = la.department_id
          JOIN leadership_positions lp ON lp.id = la.position_id
          WHERE la.church_id = ? AND la.member_id = ? AND la.status = 'active'
            AND (la.ends_at = '' OR la.ends_at IS NULL OR la.ends_at >= ?)
          ORDER BY d.name ASC, lp.title ASC
        `)
        .all(churchId, user.memberId, today) as any[]
      ).map((r) => ({
        id: r.id,
        churchId: r.church_id,
        departmentId: r.department_id,
        departmentName: r.department_name,
        positionId: r.position_id,
        positionTitle: r.position_title,
        workspaceTemplateId: r.workspace_template_id || '',
        enabledTools: safeJsonParse<string[]>(r.enabled_tools_json, []).filter((t) => VALID_TOOLS.has(t)),
        permissions: safeJsonParse<string[]>(r.permissions_json, []).filter((p) => VALID_WORKFLOW_PERMS.has(p)),
        memberId: r.member_id,
        assignedByUserId: r.assigned_by_user_id,
        assignedByName: r.assigned_by_name || '',
        status: r.status,
        startsAt: r.starts_at,
        endsAt: r.ends_at || '',
        notes: r.notes || '',
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      }))
    : [];

  // Only generate workspaces for positions that actually have configured tools
  const authorizedWorkspaces = activeAppointments
    .filter((a) => Array.isArray(a.enabledTools) && a.enabledTools.length > 0)
    .map((a) => ({
      appointmentId: a.id,
      departmentId: a.departmentId,
      departmentName: a.departmentName || '',
      positionTitle: a.positionTitle || '',
      tools: a.enabledTools,
      permissions: a.permissions,
    }));

  let interfaceType:
    | 'platform_admin'
    | 'church_leadership'
    | 'department_leader'
    | 'appointed_member'
    | 'department_member'
    | 'regular_member' = 'regular_member';

  if (['CHURCH_ADMIN', 'PASTOR', 'ADMINISTRATOR', 'FINANCE_OFFICER', 'SECRETARY'].includes(user.role)) {
    interfaceType = 'church_leadership';
  } else if (
    ['DEPARTMENT_LEADER', 'DEPARTMENT_ASSISTANT', 'DEPARTMENT_SECRETARY', 'DEPARTMENT_ORGANIZER', 'DEPARTMENT_TREASURER'].includes(
      user.role
    )
  ) {
    interfaceType = 'department_leader';
  } else if (authorizedWorkspaces.length > 0) {
    interfaceType = 'appointed_member';
  } else if (departmentMemberships.length > 0) {
    interfaceType = 'department_member';
  }

  return {
    interfaceType,
    branchId,
    branchName,
    departmentMemberships,
    activeAppointments,
    authorizedWorkspaces,
  };
}

export function registerEcosystemRoutes(
  app: Express,
  deps: {
    db: DatabaseSync;
    requireAuth: RequestHandler;
    requireChurchContext: RequestHandler;
    writeAuditLog: (
      churchId: string | null,
      actorUserId: string,
      actorName: string,
      action: string,
      entityType: string,
      entityId: string,
      beforeObj?: unknown,
      afterObj?: unknown
    ) => void;
  }
) {
  const { db, requireAuth, requireChurchContext, writeAuditLog } = deps;

  const isAdminOrPastor = (role: string) => ['CHURCH_ADMIN', 'PASTOR', 'ADMINISTRATOR'].includes(role);
  const isDeptManagerFor = (user: MinimalAuthedUser, departmentId: string): boolean => {
    if (isAdminOrPastor(user.role)) return true;
    if (user.role === 'DEPARTMENT_LEADER' && user.assignedDepartmentId === departmentId) return true;
    if (!user.churchId || !user.memberId) return false;
    const dept = db
      .prepare('SELECT leader_member_id FROM departments WHERE id = ? AND church_id = ?')
      .get(departmentId, user.churchId) as any;
    return Boolean(dept && dept.leader_member_id && dept.leader_member_id === user.memberId);
  };

  // Helper to check if a user has a specific active appointment permission scoped to a department
  const hasDeptPermission = (user: MinimalAuthedUser, departmentId: string, perm: string): boolean => {
    if (isDeptManagerFor(user, departmentId)) return true;
    if (!user.churchId || !user.memberId) return false;
    const today = new Date().toISOString().slice(0, 10);
    const rows = db
      .prepare(`
        SELECT lp.permissions_json
        FROM leadership_appointments la
        JOIN leadership_positions lp ON lp.id = la.position_id
        WHERE la.church_id = ? AND la.department_id = ? AND la.member_id = ? AND la.status = 'active'
          AND (la.ends_at = '' OR la.ends_at IS NULL OR la.ends_at >= ?)
      `)
      .all(user.churchId, departmentId, user.memberId, today) as any[];
    return rows.some((r) => safeJsonParse<string[]>(r.permissions_json, []).includes(perm));
  };

  // ── 1. ACCESS PROFILE & WORKSPACE TEMPLATES ────────────────────────────────
  app.get('/api/ecosystem/access-profile', requireAuth, (req: any, res) => {
    res.json({ accessProfile: computeUserAccessProfile(db, req.user) });
  });

  app.get('/api/ecosystem/templates', requireAuth, (_req, res) => {
    const rows = db.prepare('SELECT * FROM workspace_templates ORDER BY name ASC').all() as any[];
    res.json({
      templates: rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        description: r.description,
        defaultTools: safeJsonParse<string[]>(r.default_tools_json, []),
        defaultPermissions: safeJsonParse<string[]>(r.default_permissions_json, []),
      })),
    });
  });

  // ── 2. DYNAMIC LEADERSHIP BUILDER ──────────────────────────────────────────
  app.get('/api/leadership/overview', requireAuth, requireChurchContext, (req: any, res) => {
    const churchId = req.user.churchId;
    const user: MinimalAuthedUser = req.user;
    const deptFilter = typeof req.query.departmentId === 'string' ? req.query.departmentId.trim() : '';

    const templates = (db.prepare('SELECT * FROM workspace_templates ORDER BY name ASC').all() as any[]).map((r) => ({
      id: r.id,
      slug: r.slug,
      name: r.name,
      description: r.description,
      defaultTools: safeJsonParse<string[]>(r.default_tools_json, []),
      defaultPermissions: safeJsonParse<string[]>(r.default_permissions_json, []),
    }));

    const positionsRaw = deptFilter
      ? (db
          .prepare(`
            SELECT lp.*, d.name as department_name
            FROM leadership_positions lp
            JOIN departments d ON d.id = lp.department_id
            WHERE lp.church_id = ? AND lp.department_id = ?
            ORDER BY lp.title ASC
          `)
          .all(churchId, deptFilter) as any[])
      : (db
          .prepare(`
            SELECT lp.*, d.name as department_name
            FROM leadership_positions lp
            JOIN departments d ON d.id = lp.department_id
            WHERE lp.church_id = ?
            ORDER BY d.name ASC, lp.title ASC
          `)
          .all(churchId) as any[]);

    const appointmentsRaw = deptFilter
      ? (db
          .prepare(`
            SELECT la.*, d.name as department_name, lp.title as position_title,
                   lp.workspace_template_id, lp.enabled_tools_json, lp.permissions_json,
                   m.full_name as member_name
            FROM leadership_appointments la
            JOIN departments d ON d.id = la.department_id
            JOIN leadership_positions lp ON lp.id = la.position_id
            JOIN members m ON m.id = la.member_id
            WHERE la.church_id = ? AND la.department_id = ?
            ORDER BY la.created_at DESC
          `)
          .all(churchId, deptFilter) as any[])
      : (db
          .prepare(`
            SELECT la.*, d.name as department_name, lp.title as position_title,
                   lp.workspace_template_id, lp.enabled_tools_json, lp.permissions_json,
                   m.full_name as member_name
            FROM leadership_appointments la
            JOIN departments d ON d.id = la.department_id
            JOIN leadership_positions lp ON lp.id = la.position_id
            JOIN members m ON m.id = la.member_id
            WHERE la.church_id = ?
            ORDER BY la.created_at DESC
          `)
          .all(churchId) as any[]);

    const membershipsRaw = db
      .prepare(`
        SELECT dm.*, d.name as department_name, d.type as department_type
        FROM department_memberships dm
        JOIN departments d ON d.id = dm.department_id
        WHERE dm.church_id = ?
        ORDER BY d.name ASC
      `)
      .all(churchId) as any[];

    const isLeader = isAdminOrPastor(user.role);
    const allowedPositions = isLeader
      ? positionsRaw
      : positionsRaw.filter((p) => isDeptManagerFor(user, p.department_id) || p.department_id === user.assignedDepartmentId);
    const allowedAppointments = isLeader
      ? appointmentsRaw
      : appointmentsRaw.filter(
          (a) =>
            isDeptManagerFor(user, a.department_id) ||
            a.department_id === user.assignedDepartmentId ||
            (user.memberId && a.member_id === user.memberId)
        );

    res.json({
      templates,
      positions: allowedPositions.map((p) => ({
        id: p.id,
        churchId: p.church_id,
        departmentId: p.department_id,
        departmentName: p.department_name,
        title: p.title,
        description: p.description || '',
        responsibilities: p.responsibilities || '',
        workspaceTemplateId: p.workspace_template_id || '',
        enabledTools: safeJsonParse<string[]>(p.enabled_tools_json, []),
        permissions: safeJsonParse<string[]>(p.permissions_json, []),
        isCustom: Boolean(p.is_custom),
        createdByUserId: p.created_by_user_id || '',
        createdAt: p.created_at,
        updatedAt: p.updated_at,
      })),
      appointments: allowedAppointments.map((a) => ({
        id: a.id,
        churchId: a.church_id,
        departmentId: a.department_id,
        departmentName: a.department_name,
        positionId: a.position_id,
        positionTitle: a.position_title,
        workspaceTemplateId: a.workspace_template_id || '',
        enabledTools: safeJsonParse<string[]>(a.enabled_tools_json, []),
        permissions: safeJsonParse<string[]>(a.permissions_json, []),
        memberId: a.member_id,
        memberName: a.member_name,
        assignedByUserId: a.assigned_by_user_id,
        assignedByName: a.assigned_by_name || '',
        status: a.status,
        startsAt: a.starts_at,
        endsAt: a.ends_at || '',
        notes: a.notes || '',
        createdAt: a.created_at,
        updatedAt: a.updated_at,
      })),
      memberships: membershipsRaw.map((m) => ({
        id: m.id,
        churchId: m.church_id,
        departmentId: m.department_id,
        departmentName: m.department_name,
        departmentType: m.department_type,
        memberId: m.member_id,
        roleLabel: m.role_label || 'Member',
        status: m.status,
        joinedAt: m.joined_at,
      })),
    });
  });

  app.post('/api/leadership/positions', requireAuth, requireChurchContext, (req: any, res) => {
    const churchId = req.user.churchId;
    const b = req.body || {};
    const departmentId = String(b.departmentId || '').trim();
    const title = String(b.title || '').trim();
    if (!departmentId || !title) {
      res.status(400).json({ error: 'Department and position title are required.' });
      return;
    }
    const dept = db.prepare('SELECT id, name FROM departments WHERE id = ? AND church_id = ?').get(departmentId, churchId) as any;
    if (!dept) {
      res.status(404).json({ error: 'Department not found in your church.' });
      return;
    }
    if (!isDeptManagerFor(req.user, departmentId)) {
      res.status(403).json({ error: 'You are not authorized to create leadership positions in this department.' });
      return;
    }

    // Disallow privilege escalation via position title/permissions
    const rawTools = Array.isArray(b.enabledTools) ? b.enabledTools : [];
    const rawPerms = Array.isArray(b.permissions) ? b.permissions : [];
    let enabledTools = rawTools.map((t: any) => String(t)).filter((t: string) => VALID_TOOLS.has(t));
    let permissions = rawPerms.map((p: any) => String(p)).filter((p: string) => VALID_WORKFLOW_PERMS.has(p));

    const tplId = String(b.workspaceTemplateId || '').trim();
    if (tplId) {
      const tpl = db.prepare('SELECT * FROM workspace_templates WHERE id = ? OR slug = ?').get(tplId, tplId) as any;
      if (tpl) {
        if (enabledTools.length === 0) enabledTools = safeJsonParse<string[]>(tpl.default_tools_json, []);
        if (permissions.length === 0) permissions = safeJsonParse<string[]>(tpl.default_permissions_json, []);
      }
    }

    const id = generateId('pos');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO leadership_positions (
        id, church_id, department_id, title, description, responsibilities,
        workspace_template_id, enabled_tools_json, permissions_json, is_custom,
        created_by_user_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      churchId,
      departmentId,
      title,
      String(b.description || '').trim(),
      String(b.responsibilities || '').trim(),
      tplId,
      JSON.stringify(enabledTools),
      JSON.stringify(permissions),
      b.isCustom === false ? 0 : 1,
      req.user.id,
      now,
      now
    );
    writeAuditLog(churchId, req.user.id, req.user.fullName, 'LEADERSHIP_POSITION_CREATED', 'leadership_position', id, null, {
      departmentId,
      title,
      enabledTools,
      permissions,
    });
    res.status(201).json({ id, enabledTools, permissions });
  });

  app.delete('/api/leadership/positions/:id', requireAuth, requireChurchContext, (req: any, res) => {
    const churchId = req.user.churchId;
    const pos = db.prepare('SELECT * FROM leadership_positions WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!pos) {
      res.status(404).json({ error: 'Leadership position not found.' });
      return;
    }
    if (!isDeptManagerFor(req.user, pos.department_id)) {
      res.status(403).json({ error: 'Not authorized to remove this position.' });
      return;
    }
    db.prepare('DELETE FROM leadership_positions WHERE id = ? AND church_id = ?').run(req.params.id, churchId);
    writeAuditLog(churchId, req.user.id, req.user.fullName, 'LEADERSHIP_POSITION_DELETED', 'leadership_position', req.params.id, pos, null);
    res.json({ ok: true });
  });

  app.post('/api/leadership/appointments', requireAuth, requireChurchContext, (req: any, res) => {
    const churchId = req.user.churchId;
    const b = req.body || {};
    const departmentId = String(b.departmentId || '').trim();
    const positionId = String(b.positionId || '').trim();
    const memberId = String(b.memberId || '').trim();
    if (!departmentId || !positionId || !memberId) {
      res.status(400).json({ error: 'Department, position, and member are required.' });
      return;
    }
    if (!isDeptManagerFor(req.user, departmentId)) {
      res.status(403).json({ error: 'You are not authorized to appoint leaders in this department.' });
      return;
    }
    const pos = db
      .prepare('SELECT * FROM leadership_positions WHERE id = ? AND church_id = ? AND department_id = ?')
      .get(positionId, churchId, departmentId) as any;
    if (!pos) {
      res.status(404).json({ error: 'Position not found in this department.' });
      return;
    }
    const member = db.prepare('SELECT id, full_name FROM members WHERE id = ? AND church_id = ?').get(memberId, churchId) as any;
    if (!member) {
      res.status(404).json({ error: 'Member not found in your church.' });
      return;
    }

    const now = new Date().toISOString();
    const id = generateId('apt');
    const startsAt = String(b.startsAt || now.slice(0, 10)).trim();
    const endsAt = String(b.endsAt || '').trim();

    db.prepare(`
      INSERT INTO leadership_appointments (
        id, church_id, department_id, position_id, member_id,
        assigned_by_user_id, assigned_by_name, status, starts_at, ends_at, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)
    `).run(id, churchId, departmentId, positionId, memberId, req.user.id, req.user.fullName, startsAt, endsAt, String(b.notes || ''), now, now);

    // Ensure the member also has an active membership record in this department
    db.prepare(`
      INSERT OR IGNORE INTO department_memberships (id, church_id, department_id, member_id, role_label, status, joined_at)
      VALUES (?, ?, ?, ?, ?, 'active', ?)
    `).run(`dm_${departmentId}_${memberId}`, churchId, departmentId, memberId, pos.title, startsAt);

    writeAuditLog(churchId, req.user.id, req.user.fullName, 'LEADERSHIP_APPOINTED', 'leadership_appointment', id, null, {
      departmentId,
      positionTitle: pos.title,
      memberId,
      memberName: member.full_name,
    });
    res.status(201).json({ id });
  });

  app.patch('/api/leadership/appointments/:id/revoke', requireAuth, requireChurchContext, (req: any, res) => {
    const churchId = req.user.churchId;
    const apt = db.prepare('SELECT * FROM leadership_appointments WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!apt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    if (!isDeptManagerFor(req.user, apt.department_id)) {
      res.status(403).json({ error: 'Not authorized to revoke this appointment.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare("UPDATE leadership_appointments SET status = 'revoked', updated_at = ? WHERE id = ? AND church_id = ?").run(
      now,
      req.params.id,
      churchId
    );
    writeAuditLog(churchId, req.user.id, req.user.fullName, 'LEADERSHIP_REVOKED', 'leadership_appointment', req.params.id, apt, {
      status: 'revoked',
    });
    res.json({ ok: true });
  });

  // ── 3. DEPARTMENT MEMBERSHIPS & LEADER APPOINTMENT ─────────────────────────
  app.post('/api/departments/:id/memberships', requireAuth, requireChurchContext, (req: any, res) => {
    const churchId = req.user.churchId;
    const departmentId = req.params.id;
    const { memberId, roleLabel, action } = req.body || {};
    if (!isDeptManagerFor(req.user, departmentId)) {
      res.status(403).json({ error: 'Not authorized to manage memberships in this department.' });
      return;
    }
    const dept = db.prepare('SELECT id FROM departments WHERE id = ? AND church_id = ?').get(departmentId, churchId);
    const member = db.prepare('SELECT id, full_name FROM members WHERE id = ? AND church_id = ?').get(memberId, churchId) as any;
    if (!dept || !member) {
      res.status(404).json({ error: 'Department or member not found in your church.' });
      return;
    }
    if (action === 'remove') {
      db.prepare('DELETE FROM department_memberships WHERE department_id = ? AND member_id = ? AND church_id = ?').run(
        departmentId,
        memberId,
        churchId
      );
      res.json({ ok: true, removed: true });
      return;
    }
    const now = new Date().toISOString().slice(0, 10);
    db.prepare(`
      INSERT INTO department_memberships (id, church_id, department_id, member_id, role_label, status, joined_at)
      VALUES (?, ?, ?, ?, ?, 'active', ?)
      ON CONFLICT(department_id, member_id) DO UPDATE SET role_label = excluded.role_label, status = 'active'
    `).run(`dm_${departmentId}_${memberId}`, churchId, departmentId, memberId, String(roleLabel || 'Member'), now);
    res.status(201).json({ ok: true });
  });

  app.post('/api/departments/:id/leader', requireAuth, requireChurchContext, (req: any, res) => {
    if (!isAdminOrPastor(req.user.role)) {
      res.status(403).json({ error: 'Only church administrators or pastors can appoint department leaders.' });
      return;
    }
    const churchId = req.user.churchId;
    const departmentId = req.params.id;
    const { memberId } = req.body || {};
    const dept = db.prepare('SELECT * FROM departments WHERE id = ? AND church_id = ?').get(departmentId, churchId) as any;
    const member = db.prepare('SELECT * FROM members WHERE id = ? AND church_id = ?').get(memberId, churchId) as any;
    if (!dept || !member) {
      res.status(404).json({ error: 'Department or member not found in your church.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare('UPDATE departments SET leader_member_id = ?, leader_name = ?, updated_at = ? WHERE id = ? AND church_id = ?').run(
      member.id,
      member.full_name,
      now,
      departmentId,
      churchId
    );
    // Ensure membership record exists
    db.prepare(`
      INSERT INTO department_memberships (id, church_id, department_id, member_id, role_label, status, joined_at)
      VALUES (?, ?, ?, ?, 'Department Leader', 'active', ?)
      ON CONFLICT(department_id, member_id) DO UPDATE SET role_label = 'Department Leader', status = 'active'
    `).run(`dm_${departmentId}_${member.id}`, churchId, departmentId, member.id, now.slice(0, 10));

    // If this member has a regular MEMBER login account, promote it to DEPARTMENT_LEADER for this department
    db.prepare(`
      UPDATE users SET role = 'DEPARTMENT_LEADER', assigned_department_id = ?, assigned_department_type = ?, updated_at = ?
      WHERE church_id = ? AND member_id = ? AND role = 'MEMBER'
    `).run(departmentId, dept.type, now, churchId, member.id);

    writeAuditLog(churchId, req.user.id, req.user.fullName, 'DEPARTMENT_LEADER_APPOINTED', 'department', departmentId, dept, {
      leaderMemberId: member.id,
      leaderName: member.full_name,
    });
    res.json({ ok: true, leaderMemberId: member.id, leaderName: member.full_name });
  });

  // ── 4. BATCH ATTENDANCE CHECK/CONFIRM, CORRECTIONS & ANALYTICS ─────────────
  app.post('/api/attendance/batch', requireAuth, requireChurchContext, (req: any, res) => {
    const churchId = req.user.churchId;
    const b = req.body || {};
    const memberIds: string[] = Array.isArray(b.memberIds) ? Array.from(new Set(b.memberIds.map((x: any) => String(x)))) : [];
    const date = String(b.date || '').trim();
    const serviceType = String(b.serviceType || 'Sunday Service').trim();
    const departmentId = String(b.departmentId || '').trim();
    const eventId = String(b.eventId || '').trim();
    const status = ['present', 'late', 'excused', 'absent'].includes(b.attendanceStatus) ? b.attendanceStatus : 'present';

    if (memberIds.length === 0 || !date) {
      res.status(400).json({ error: 'Select at least one member and a valid service date.' });
      return;
    }

    const canRecordChurch = ['CHURCH_ADMIN', 'PASTOR', 'ADMINISTRATOR', 'SECRETARY', 'DEPARTMENT_LEADER'].includes(req.user.role);
    const canRecordDept = departmentId ? hasDeptPermission(req.user, departmentId, 'dept.attendance.record') : false;
    if (!canRecordChurch && !canRecordDept) {
      res.status(403).json({ error: 'You are not authorized to record attendance for this session.' });
      return;
    }

    const now = new Date().toISOString();
    const arrivalTime = String(b.arrivalTime || now.slice(11, 16));
    const savedIds: string[] = [];
    const skippedDuplicates: string[] = [];

    db.exec('BEGIN TRANSACTION');
    try {
      for (const memberId of memberIds) {
        const member = db.prepare('SELECT id, full_name, membership_number FROM members WHERE id = ? AND church_id = ?').get(memberId, churchId) as any;
        if (!member) continue;
        const dup = db
          .prepare(`
            SELECT id FROM attendance_records
            WHERE church_id = ? AND member_id = ? AND date = ? AND service_type = ? AND department_id = ? AND event_id = ?
              AND COALESCE(attendance_status, 'present') != 'reversed'
          `)
          .get(churchId, memberId, date, serviceType, departmentId, eventId) as any;
        if (dup) {
          skippedDuplicates.push(member.full_name);
          continue;
        }
        const id = generateId('att');
        db.prepare(`
          INSERT INTO attendance_records (
            id, church_id, member_id, member_name, membership_number, date, service_type,
            department_id, event_id, arrival_time, method, recorded_by,
            attendance_status, is_correction, correction_note, version, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Manual', ?, ?, 0, '', 1, ?, ?)
        `).run(id, churchId, member.id, member.full_name, member.membership_number, date, serviceType, departmentId, eventId, arrivalTime, req.user.fullName, status, now, now);
        savedIds.push(id);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    writeAuditLog(churchId, req.user.id, req.user.fullName, 'ATTENDANCE_BATCH_CONFIRMED', 'attendance', `${date}:${serviceType}`, null, {
      count: savedIds.length,
      skippedDuplicates: skippedDuplicates.length,
      status,
    });
    res.status(201).json({ savedCount: savedIds.length, savedIds, skippedDuplicates });
  });

  app.patch('/api/attendance/:id/correct', requireAuth, requireChurchContext, (req: any, res) => {
    const churchId = req.user.churchId;
    const existing = db.prepare('SELECT * FROM attendance_records WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Attendance record not found in your church.' });
      return;
    }
    const allowed =
      isAdminOrPastor(req.user.role) ||
      req.user.role === 'SECRETARY' ||
      (existing.department_id && hasDeptPermission(req.user, existing.department_id, 'dept.attendance.record'));
    if (!allowed) {
      res.status(403).json({ error: 'Not authorized to correct this attendance entry.' });
      return;
    }
    const nextStatus = ['present', 'late', 'excused', 'absent', 'reversed'].includes(req.body?.attendanceStatus)
      ? req.body.attendanceStatus
      : null;
    const note = String(req.body?.correctionNote || '').trim();
    if (!nextStatus || !note) {
      res.status(400).json({ error: 'Valid status and correction reason are required.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE attendance_records
      SET attendance_status = ?, is_correction = 1, correction_note = ?, corrected_by = ?, corrected_at = ?, version = version + 1, updated_at = ?
      WHERE id = ? AND church_id = ?
    `).run(nextStatus, note, req.user.fullName, now, now, req.params.id, churchId);
    writeAuditLog(churchId, req.user.id, req.user.fullName, 'ATTENDANCE_CORRECTED', 'attendance', req.params.id, existing, {
      attendanceStatus: nextStatus,
      correctionNote: note,
    });
    res.json({ ok: true, attendanceStatus: nextStatus, correctedBy: req.user.fullName, correctedAt: now });
  });

  app.get('/api/attendance/analytics', requireAuth, requireChurchContext, (req: any, res) => {
    const churchId = req.user.churchId;
    const deptFilter = typeof req.query.departmentId === 'string' ? req.query.departmentId.trim() : '';
    const rows = (
      deptFilter
        ? db.prepare("SELECT date, service_type, department_id, attendance_status FROM attendance_records WHERE church_id = ? AND department_id = ? AND COALESCE(attendance_status,'present') != 'reversed'").all(churchId, deptFilter)
        : db.prepare("SELECT date, service_type, department_id, attendance_status FROM attendance_records WHERE church_id = ? AND COALESCE(attendance_status,'present') != 'reversed'").all(churchId)
    ) as any[];
    const totalActiveMembers = (db.prepare("SELECT COUNT(*) as c FROM members WHERE church_id = ? AND membership_status = 'Active'").get(churchId) as any)?.c || 1;
    const byDate = new Map<string, number>();
    const byService = new Map<string, number>();
    const byStatus = { present: 0, late: 0, excused: 0, absent: 0 };
    for (const r of rows) {
      const st = (r.attendance_status || 'present') as keyof typeof byStatus;
      if (st in byStatus) byStatus[st] += 1;
      if (st === 'present' || st === 'late') {
        byDate.set(r.date, (byDate.get(r.date) || 0) + 1);
        byService.set(r.service_type, (byService.get(r.service_type) || 0) + 1);
      }
    }
    const sessions = Array.from(byDate.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 12)
      .map(([date, count]) => ({ date, count, ratePercent: Math.min(100, Math.round((count / Math.max(1, totalActiveMembers)) * 100)) }));
    res.json({
      totalRecords: rows.length,
      totalActiveMembers,
      byStatus,
      byService: Array.from(byService.entries()).map(([serviceType, count]) => ({ serviceType, count })),
      recentSessions: sessions,
    });
  });

  // ── 5. REPORT WORKFLOW (DRAFT -> SUBMITTED -> UNDER REVIEW -> APPROVED / RETURNED) ──
  app.patch('/api/reports/:id/workflow', requireAuth, requireChurchContext, (req: any, res) => {
    const churchId = req.user.churchId;
    const rep = db.prepare('SELECT * FROM department_reports WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!rep) {
      res.status(404).json({ error: 'Department report not found.' });
      return;
    }
    const nextStatus = String(req.body?.status || '').trim();
    const comments = String(req.body?.comments || '').trim();
    const allowedStatuses = ['draft', 'submitted', 'under_review', 'approved', 'returned_for_correction', 'correction_requested', 'rejected'];
    if (!allowedStatuses.includes(nextStatus)) {
      res.status(400).json({ error: 'Invalid report workflow status.' });
      return;
    }
    // Only pastor/admin can review/approve/return; owning dept leader can submit from draft/returned
    const isReviewer = isAdminOrPastor(req.user.role);
    const isOwnerDept = isDeptManagerFor(req.user, rep.department_id);
    if (['under_review', 'approved', 'returned_for_correction', 'correction_requested', 'rejected'].includes(nextStatus) && !isReviewer) {
      res.status(403).json({ error: 'Only pastors or church administrators can review or approve reports.' });
      return;
    }
    if (nextStatus === 'submitted' && !isOwnerDept) {
      res.status(403).json({ error: 'Not authorized to submit reports for this department.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE department_reports
      SET status = ?, reviewer_id = ?, reviewer_comments = ?, reviewed_at = ?, version = version + 1, updated_at = ?
      WHERE id = ? AND church_id = ?
    `).run(nextStatus, isReviewer ? req.user.id : rep.reviewer_id, comments || rep.reviewer_comments, now, now, req.params.id, churchId);
    writeAuditLog(churchId, req.user.id, req.user.fullName, 'REPORT_WORKFLOW_UPDATED', 'department_report', req.params.id, rep, {
      status: nextStatus,
      comments,
    });
    res.json({ ok: true, status: nextStatus });
  });

  // ── 6. OPERATIONS HUB (BRANCHES, TASKS, HOUSEHOLDS, VISITORS, BUDGETS, ASSETS, DOCS) ──
  app.get('/api/operations/overview', requireAuth, requireChurchContext, (req: any, res) => {
    const churchId = req.user.churchId;
    const isLeadership = isAdminOrPastor(req.user.role);
    const isFinance = isLeadership || req.user.role === 'FINANCE_OFFICER' || req.user.role === 'DEPARTMENT_TREASURER';

    const branches = (db.prepare('SELECT * FROM branches WHERE church_id = ? ORDER BY name ASC').all(churchId) as any[]).map((b) => ({
      id: b.id, churchId: b.church_id, name: b.name, code: b.code, location: b.location || '',
      pastorName: b.pastor_name || '', phone: b.phone || '', status: b.status, createdAt: b.created_at, updatedAt: b.updated_at,
    }));

    const allTasks = db.prepare(`
      SELECT t.*, d.name as department_name
      FROM church_tasks t
      LEFT JOIN departments d ON d.id = t.department_id
      WHERE t.church_id = ?
      ORDER BY t.due_date ASC, t.created_at DESC
    `).all(churchId) as any[];
    const tasks = (isLeadership ? allTasks : allTasks.filter((t) =>
      !t.assigned_member_id ||
      t.assigned_member_id === req.user.memberId ||
      t.department_id === req.user.assignedDepartmentId
    )).map((t) => ({
      id: t.id, churchId: t.church_id, departmentId: t.department_id || '', departmentName: t.department_name || '',
      assignedMemberId: t.assigned_member_id || '', assignedMemberName: t.assigned_member_name || '',
      title: t.title, description: t.description || '', dueDate: t.due_date || '', priority: t.priority,
      status: t.status, createdByName: t.created_by_name || '', createdAt: t.created_at, updatedAt: t.updated_at,
    }));

    const householdsRaw = db.prepare('SELECT * FROM households WHERE church_id = ? ORDER BY family_name ASC').all(churchId) as any[];
    const hhMembersRaw = db.prepare(`
      SELECT hm.*, m.full_name as member_name, m.membership_number
      FROM household_members hm
      JOIN members m ON m.id = hm.member_id
      WHERE hm.church_id = ?
    `).all(churchId) as any[];
    const households = householdsRaw.map((h) => ({
      id: h.id, churchId: h.church_id, familyName: h.family_name, headMemberId: h.head_member_id || '',
      address: h.address || '', phone: h.phone || '', notes: h.notes || '', createdAt: h.created_at, updatedAt: h.updated_at,
      members: hhMembersRaw.filter((hm) => hm.household_id === h.id).map((hm) => ({
        id: hm.id, householdId: hm.household_id, memberId: hm.member_id,
        memberName: hm.member_name, membershipNumber: hm.membership_number, relationship: hm.relationship,
      })),
    }));

    const visitors = (db.prepare('SELECT * FROM visitors WHERE church_id = ? ORDER BY visit_date DESC').all(churchId) as any[]).map((v) => ({
      id: v.id, churchId: v.church_id, fullName: v.full_name, phone: v.phone || '', email: v.email || '',
      visitDate: v.visit_date, invitedBy: v.invited_by || '', followUpOwner: v.follow_up_owner || '',
      followUpStatus: v.follow_up_status, notes: v.notes || '', createdAt: v.created_at, updatedAt: v.updated_at,
    }));

    const budgets = isFinance
      ? (db.prepare('SELECT * FROM department_budgets WHERE church_id = ? ORDER BY fiscal_period DESC, category ASC').all(churchId) as any[]).map((b) => ({
          id: b.id, churchId: b.church_id, departmentId: b.department_id || '', departmentName: b.department_name || 'General Church',
          fiscalPeriod: b.fiscal_period, category: b.category, allocatedAmount: Number(b.allocated_amount || 0),
          spentAmount: Number(b.spent_amount || 0), currency: b.currency || 'GHS', status: b.status,
          notes: b.notes || '', createdBy: b.created_by || '', createdAt: b.created_at, updatedAt: b.updated_at,
        }))
      : [];

    const assets = (db.prepare('SELECT * FROM church_assets WHERE church_id = ? ORDER BY name ASC').all(churchId) as any[]).map((a) => ({
      id: a.id, churchId: a.church_id, name: a.name, assetTag: a.asset_tag || '', category: a.category,
      location: a.location || '', condition: a.condition, quantity: Number(a.quantity || 1),
      estimatedValue: Number(a.estimated_value || 0), acquiredDate: a.acquired_date || '',
      notes: a.notes || '', createdAt: a.created_at, updatedAt: a.updated_at,
    }));

    const memberDocuments = (
      isLeadership
        ? (db.prepare('SELECT * FROM member_documents WHERE church_id = ? ORDER BY created_at DESC').all(churchId) as any[])
        : req.user.memberId
        ? (db.prepare('SELECT * FROM member_documents WHERE church_id = ? AND member_id = ? ORDER BY created_at DESC').all(churchId, req.user.memberId) as any[])
        : []
    ).map((d) => ({
      id: d.id, churchId: d.church_id, memberId: d.member_id, memberName: d.member_name || '',
      title: d.title, docType: d.doc_type, fileRef: d.file_ref || '', uploadedBy: d.uploaded_by || '', createdAt: d.created_at,
    }));

    res.json({ branches, tasks, households, visitors, budgets, assets, memberDocuments });
  });

  app.post('/api/operations/branches', requireAuth, requireChurchContext, (req: any, res) => {
    if (!isAdminOrPastor(req.user.role)) {
      res.status(403).json({ error: 'Only administrators or pastors can create branches.' });
      return;
    }
    const b = req.body || {};
    if (!b.name?.trim()) {
      res.status(400).json({ error: 'Branch name is required.' });
      return;
    }
    const id = generateId('br');
    const now = new Date().toISOString();
    const code = String(b.code || b.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase());
    db.prepare(`
      INSERT INTO branches (id, church_id, name, code, location, pastor_name, phone, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `).run(id, req.user.churchId, b.name.trim(), code, String(b.location || ''), String(b.pastorName || ''), String(b.phone || ''), now, now);
    writeAuditLog(req.user.churchId, req.user.id, req.user.fullName, 'BRANCH_CREATED', 'branch', id);
    res.status(201).json({ id });
  });

  app.post('/api/operations/tasks', requireAuth, requireChurchContext, (req: any, res) => {
    const b = req.body || {};
    if (!b.title?.trim()) {
      res.status(400).json({ error: 'Task title is required.' });
      return;
    }
    const allowed = isAdminOrPastor(req.user.role) || ['SECRETARY', 'DEPARTMENT_LEADER', 'DEPARTMENT_ORGANIZER', 'DEPARTMENT_ASSISTANT'].includes(req.user.role);
    if (!allowed) {
      res.status(403).json({ error: 'Not authorized to assign tasks.' });
      return;
    }
    const id = generateId('tsk');
    const now = new Date().toISOString();
    let memberName = String(b.assignedMemberName || '');
    if (b.assignedMemberId) {
      const m = db.prepare('SELECT full_name FROM members WHERE id = ? AND church_id = ?').get(b.assignedMemberId, req.user.churchId) as any;
      if (m) memberName = m.full_name;
    }
    db.prepare(`
      INSERT INTO church_tasks (id, church_id, department_id, assigned_member_id, assigned_member_name, title, description, due_date, priority, status, created_by_user_id, created_by_name, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?)
    `).run(
      id, req.user.churchId, String(b.departmentId || ''), String(b.assignedMemberId || ''), memberName,
      b.title.trim(), String(b.description || ''), String(b.dueDate || ''),
      ['low', 'normal', 'high'].includes(b.priority) ? b.priority : 'normal',
      req.user.id, req.user.fullName, now, now
    );
    res.status(201).json({ id });
  });

  app.patch('/api/operations/tasks/:id/status', requireAuth, requireChurchContext, (req: any, res) => {
    const nextStatus = ['open', 'in_progress', 'done'].includes(req.body?.status) ? req.body.status : null;
    if (!nextStatus) {
      res.status(400).json({ error: 'Invalid task status.' });
      return;
    }
    const info = db.prepare('UPDATE church_tasks SET status = ?, updated_at = ? WHERE id = ? AND church_id = ?').run(
      nextStatus, new Date().toISOString(), req.params.id, req.user.churchId
    );
    if (!info.changes) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    res.json({ ok: true, status: nextStatus });
  });

  app.post('/api/operations/households', requireAuth, requireChurchContext, (req: any, res) => {
    if (!isAdminOrPastor(req.user.role) && req.user.role !== 'SECRETARY') {
      res.status(403).json({ error: 'Not authorized to manage households.' });
      return;
    }
    const b = req.body || {};
    if (!b.familyName?.trim()) {
      res.status(400).json({ error: 'Family name is required.' });
      return;
    }
    const id = generateId('hh');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO households (id, church_id, family_name, head_member_id, address, phone, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, req.user.churchId, b.familyName.trim(), String(b.headMemberId || ''), String(b.address || ''), String(b.phone || ''), String(b.notes || ''), now, now);
    res.status(201).json({ id });
  });

  app.post('/api/operations/households/:id/members', requireAuth, requireChurchContext, (req: any, res) => {
    if (!isAdminOrPastor(req.user.role) && req.user.role !== 'SECRETARY') {
      res.status(403).json({ error: 'Not authorized to update households.' });
      return;
    }
    const { memberId, relationship } = req.body || {};
    const hh = db.prepare('SELECT id FROM households WHERE id = ? AND church_id = ?').get(req.params.id, req.user.churchId);
    const m = db.prepare('SELECT id FROM members WHERE id = ? AND church_id = ?').get(memberId, req.user.churchId);
    if (!hh || !m) {
      res.status(404).json({ error: 'Household or member not found in your church.' });
      return;
    }
    db.prepare(`
      INSERT OR REPLACE INTO household_members (id, household_id, church_id, member_id, relationship)
      VALUES (?, ?, ?, ?, ?)
    `).run(`hm_${req.params.id}_${memberId}`, req.params.id, req.user.churchId, memberId, String(relationship || 'Member'));
    res.status(201).json({ ok: true });
  });

  app.post('/api/operations/visitors', requireAuth, requireChurchContext, (req: any, res) => {
    const b = req.body || {};
    if (!b.fullName?.trim()) {
      res.status(400).json({ error: 'Visitor name is required.' });
      return;
    }
    const id = generateId('vis');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO visitors (id, church_id, full_name, phone, email, visit_date, invited_by, follow_up_owner, follow_up_status, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?)
    `).run(id, req.user.churchId, b.fullName.trim(), String(b.phone || ''), String(b.email || ''), String(b.visitDate || now.slice(0, 10)), String(b.invitedBy || ''), String(b.followUpOwner || ''), String(b.notes || ''), now, now);
    res.status(201).json({ id });
  });

  app.patch('/api/operations/visitors/:id/status', requireAuth, requireChurchContext, (req: any, res) => {
    const st = ['new', 'contacted', 'returning', 'integrated'].includes(req.body?.followUpStatus) ? req.body.followUpStatus : null;
    if (!st) {
      res.status(400).json({ error: 'Invalid visitor follow-up status.' });
      return;
    }
    const info = db.prepare('UPDATE visitors SET follow_up_status = ?, updated_at = ? WHERE id = ? AND church_id = ?').run(
      st, new Date().toISOString(), req.params.id, req.user.churchId
    );
    if (!info.changes) {
      res.status(404).json({ error: 'Visitor not found.' });
      return;
    }
    res.json({ ok: true, followUpStatus: st });
  });

  app.post('/api/operations/budgets', requireAuth, requireChurchContext, (req: any, res) => {
    if (!isAdminOrPastor(req.user.role) && !['FINANCE_OFFICER', 'DEPARTMENT_TREASURER'].includes(req.user.role)) {
      res.status(403).json({ error: 'Not authorized to manage budgets.' });
      return;
    }
    const b = req.body || {};
    if (!b.category?.trim() || !b.fiscalPeriod?.trim()) {
      res.status(400).json({ error: 'Budget category and fiscal period are required.' });
      return;
    }
    const id = generateId('bdg');
    const now = new Date().toISOString();
    let deptName = 'General Church';
    if (b.departmentId) {
      const d = db.prepare('SELECT name FROM departments WHERE id = ? AND church_id = ?').get(b.departmentId, req.user.churchId) as any;
      if (d) deptName = d.name;
    }
    db.prepare(`
      INSERT INTO department_budgets (id, church_id, department_id, department_name, fiscal_period, category, allocated_amount, spent_amount, currency, status, notes, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?, ?)
    `).run(id, req.user.churchId, String(b.departmentId || ''), deptName, b.fiscalPeriod.trim(), b.category.trim(), Math.max(0, Number(b.allocatedAmount || 0)), Math.max(0, Number(b.spentAmount || 0)), String(b.currency || 'GHS'), String(b.notes || ''), req.user.fullName, now, now);
    writeAuditLog(req.user.churchId, req.user.id, req.user.fullName, 'BUDGET_CREATED', 'budget', id);
    res.status(201).json({ id });
  });

  app.post('/api/operations/assets', requireAuth, requireChurchContext, (req: any, res) => {
    if (!isAdminOrPastor(req.user.role) && !['SECRETARY', 'FINANCE_OFFICER'].includes(req.user.role)) {
      res.status(403).json({ error: 'Not authorized to manage church assets.' });
      return;
    }
    const b = req.body || {};
    if (!b.name?.trim()) {
      res.status(400).json({ error: 'Asset name is required.' });
      return;
    }
    const id = generateId('ast');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO church_assets (id, church_id, name, asset_tag, category, location, condition, quantity, estimated_value, acquired_date, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, req.user.churchId, b.name.trim(), String(b.assetTag || ''), String(b.category || 'Equipment'),
      String(b.location || ''), ['Excellent', 'Good', 'Fair', 'Needs Repair', 'Retired'].includes(b.condition) ? b.condition : 'Good',
      Math.max(1, Number(b.quantity || 1)), Math.max(0, Number(b.estimatedValue || 0)),
      String(b.acquiredDate || now.slice(0, 10)), String(b.notes || ''), now, now
    );
    writeAuditLog(req.user.churchId, req.user.id, req.user.fullName, 'ASSET_CREATED', 'asset', id);
    res.status(201).json({ id });
  });

  app.post('/api/operations/member-documents', requireAuth, requireChurchContext, (req: any, res) => {
    if (!isAdminOrPastor(req.user.role) && req.user.role !== 'SECRETARY') {
      res.status(403).json({ error: 'Not authorized to record member documents.' });
      return;
    }
    const b = req.body || {};
    const member = db.prepare('SELECT id, full_name FROM members WHERE id = ? AND church_id = ?').get(b.memberId, req.user.churchId) as any;
    if (!member || !b.title?.trim()) {
      res.status(400).json({ error: 'Valid member and document title are required.' });
      return;
    }
    const id = generateId('doc');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO member_documents (id, church_id, member_id, member_name, title, doc_type, file_ref, uploaded_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, req.user.churchId, member.id, member.full_name, b.title.trim(), String(b.docType || 'Record'), String(b.fileRef || ''), req.user.fullName, now);
    res.status(201).json({ id });
  });
}
