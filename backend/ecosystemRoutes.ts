import type { Express, RequestHandler } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { generateId, safeJsonParse } from './db';

export const VALID_TOOLS = new Set([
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

export const VALID_WORKFLOW_PERMS = new Set([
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

export const TOOL_REQUIRED_PERMS: Record<string, string[]> = {
  notes: ['dept.notes.manage'],
  minutes: ['dept.minutes.manage'],
  reports: ['dept.reports.draft'],
  documents: ['dept.notes.manage', 'dept.minutes.manage', 'dept.reports.draft'],
  budgets: ['dept.budgets.manage'],
  finance_summary: ['dept.finance.view', 'dept.budgets.manage'],
  events: ['dept.events.manage', 'dept.events.view'],
  volunteers: ['dept.events.manage', 'dept.tasks.manage'],
  attendance: ['dept.attendance.record'],
  tasks: ['dept.tasks.manage'],
  directory: ['dept.members.view'],
  announcements: ['dept.announcements.manage'],
  prayer: ['dept.prayer.coordinate'],
  sermons: ['dept.sermons.manage'],
};

const ELEVATED_FINANCE_PERMS = new Set(['dept.finance.view', 'dept.budgets.manage']);

export function filterToolsByPermissions(tools: string[], permissions: string[]): string[] {
  const permSet = new Set(permissions.filter((p) => VALID_WORKFLOW_PERMS.has(p)));
  return Array.from(
    new Set(
      tools.filter((t) => {
        if (!VALID_TOOLS.has(t)) return false;
        const required = TOOL_REQUIRED_PERMS[t];
        if (!required || required.length === 0) return false;
        return required.some((r) => permSet.has(r));
      })
    )
  );
}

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

export function isChurchWideAdminOrPastor(role: string): boolean {
  return ['CHURCH_ADMIN', 'PASTOR', 'ADMINISTRATOR'].includes(role);
}

export function isDeptManagerForUser(db: DatabaseSync, user: MinimalAuthedUser, departmentId: string): boolean {
  if (!user.churchId) return false;
  if (isChurchWideAdminOrPastor(user.role)) return true;
  if (!departmentId) return false;
  const dept = db
    .prepare('SELECT id, leader_member_id FROM departments WHERE id = ? AND church_id = ?')
    .get(departmentId, user.churchId) as any;
  if (!dept) return false;
  if (user.role === 'DEPARTMENT_LEADER' && user.assignedDepartmentId === departmentId) return true;
  return Boolean(user.memberId && dept.leader_member_id && dept.leader_member_id === user.memberId);
}

export function getActiveAppointmentRows(
  db: DatabaseSync,
  user: MinimalAuthedUser,
  departmentId?: string
): any[] {
  if (!user.churchId || !user.memberId) return [];
  const today = new Date().toISOString().slice(0, 10);
  if (departmentId) {
    return db
      .prepare(`
        SELECT la.*, d.name as department_name, d.type as department_type,
               lp.title as position_title, lp.workspace_template_id,
               lp.enabled_tools_json, lp.permissions_json
        FROM leadership_appointments la
        JOIN departments d ON d.id = la.department_id
        JOIN leadership_positions lp ON lp.id = la.position_id
        WHERE la.church_id = ? AND la.department_id = ? AND la.member_id = ?
          AND la.status = 'active'
          AND (la.ends_at = '' OR la.ends_at IS NULL OR la.ends_at >= ?)
        ORDER BY d.name ASC, lp.title ASC
      `)
      .all(user.churchId, departmentId, user.memberId, today) as any[];
  }
  return db
    .prepare(`
      SELECT la.*, d.name as department_name, d.type as department_type,
             lp.title as position_title, lp.workspace_template_id,
             lp.enabled_tools_json, lp.permissions_json
      FROM leadership_appointments la
      JOIN departments d ON d.id = la.department_id
      JOIN leadership_positions lp ON lp.id = la.position_id
      WHERE la.church_id = ? AND la.member_id = ?
        AND la.status = 'active'
        AND (la.ends_at = '' OR la.ends_at IS NULL OR la.ends_at >= ?)
      ORDER BY d.name ASC, lp.title ASC
    `)
    .all(user.churchId, user.memberId, today) as any[];
}

export function hasActiveDeptPermission(
  db: DatabaseSync,
  user: MinimalAuthedUser,
  departmentId: string,
  perm: string
): boolean {
  if (!user.churchId || !departmentId) return false;
  if (isChurchWideAdminOrPastor(user.role)) return true;
  // Standard department manager holds non-finance departmental permissions
  if (isDeptManagerForUser(db, user, departmentId) && !ELEVATED_FINANCE_PERMS.has(perm)) {
    return true;
  }
  if (
    ELEVATED_FINANCE_PERMS.has(perm) &&
    (user.role === 'FINANCE_OFFICER' ||
      (user.role === 'DEPARTMENT_TREASURER' && user.assignedDepartmentId === departmentId))
  ) {
    return true;
  }
  const rows = getActiveAppointmentRows(db, user, departmentId);
  return rows.some((r) => safeJsonParse<string[]>(r.permissions_json, []).includes(perm));
}

export function getEffectiveDelegatableScope(
  db: DatabaseSync,
  user: MinimalAuthedUser,
  departmentId: string
): { permissions: string[]; tools: string[] } {
  if (!user.churchId) return { permissions: [], tools: [] };
  if (isChurchWideAdminOrPastor(user.role)) {
    const permissions = Array.from(VALID_WORKFLOW_PERMS);
    return { permissions, tools: Array.from(VALID_TOOLS) };
  }
  if (!departmentId) return { permissions: [], tools: [] };

  const dept = db
    .prepare('SELECT id FROM departments WHERE id = ? AND church_id = ?')
    .get(departmentId, user.churchId);
  if (!dept) return { permissions: [], tools: [] };

  const permSet = new Set<string>();

  if (isDeptManagerForUser(db, user, departmentId)) {
    for (const p of VALID_WORKFLOW_PERMS) {
      if (!ELEVATED_FINANCE_PERMS.has(p)) permSet.add(p);
    }
  }
  if (user.role === 'DEPARTMENT_TREASURER' && user.assignedDepartmentId === departmentId) {
    permSet.add('dept.finance.view');
    permSet.add('dept.budgets.manage');
  }

  // Add any active non-expired appointment permissions strictly in this department
  const aptRows = getActiveAppointmentRows(db, user, departmentId);
  for (const r of aptRows) {
    for (const p of safeJsonParse<string[]>(r.permissions_json, [])) {
      if (VALID_WORKFLOW_PERMS.has(p)) permSet.add(p);
    }
  }

  const permissions = Array.from(permSet);
  const tools = filterToolsByPermissions(Array.from(VALID_TOOLS), permissions);
  return { permissions, tools };
}

export function getAuthorizedDepartmentIds(
  db: DatabaseSync,
  user: MinimalAuthedUser,
  perm?: string
): string[] {
  if (!user.churchId) return [];
  const ids = new Set<string>();
  if (user.assignedDepartmentId) {
    if (!perm || hasActiveDeptPermission(db, user, user.assignedDepartmentId, perm)) {
      ids.add(user.assignedDepartmentId);
    }
  }
  if (user.memberId) {
    const ledDepts = db
      .prepare('SELECT id FROM departments WHERE church_id = ? AND leader_member_id = ?')
      .all(user.churchId, user.memberId) as { id: string }[];
    for (const d of ledDepts) {
      if (!perm || hasActiveDeptPermission(db, user, d.id, perm)) {
        ids.add(d.id);
      }
    }
    const aptRows = getActiveAppointmentRows(db, user);
    for (const r of aptRows) {
      const perms = safeJsonParse<string[]>(r.permissions_json, []);
      if (!perm || perms.includes(perm)) {
        ids.add(r.department_id);
      }
    }
  }
  return Array.from(ids);
}

export function authorizeAttendanceAccess(
  db: DatabaseSync,
  user: MinimalAuthedUser,
  opts: { departmentId?: string; eventId?: string; memberId?: string; requireBranchMatch?: boolean }
): { allowed: boolean; status: number; error?: string } {
  const churchId = user.churchId;
  if (!churchId) {
    return { allowed: false, status: 403, error: 'Church context is required.' };
  }

  const departmentId = String(opts.departmentId || '').trim();
  const eventId = String(opts.eventId || '').trim();

  // Validate event belongs to this church if provided
  if (eventId) {
    const evt = db
      .prepare('SELECT id, responsible_department_id FROM events WHERE id = ? AND church_id = ?')
      .get(eventId, churchId) as any;
    if (!evt) {
      return { allowed: false, status: 403, error: 'Event does not belong to your church.' };
    }
  }

  // Validate department belongs to this church if provided
  if (departmentId) {
    const dept = db
      .prepare('SELECT id FROM departments WHERE id = ? AND church_id = ?')
      .get(departmentId, churchId) as any;
    if (!dept) {
      return { allowed: false, status: 403, error: 'Department does not belong to your church.' };
    }
  }

  // Optional branch scoping when user's member profile is tied to a specific branch
  if (opts.requireBranchMatch && opts.memberId && user.memberId && !isChurchWideAdminOrPastor(user.role)) {
    const actorMember = db
      .prepare('SELECT branch_id FROM members WHERE id = ? AND church_id = ?')
      .get(user.memberId, churchId) as any;
    const targetMember = db
      .prepare('SELECT branch_id FROM members WHERE id = ? AND church_id = ?')
      .get(opts.memberId, churchId) as any;
    if (
      actorMember?.branch_id &&
      targetMember?.branch_id &&
      actorMember.branch_id !== targetMember.branch_id
    ) {
      return {
        allowed: false,
        status: 403,
        error: 'You are not authorized to record attendance for members outside your branch.',
      };
    }
  }

  // Church-wide attendance (no departmentId): strictly church-wide authorized roles ONLY
  if (!departmentId) {
    if (isChurchWideAdminOrPastor(user.role) || user.role === 'SECRETARY') {
      return { allowed: true, status: 200 };
    }
    return {
      allowed: false,
      status: 403,
      error: 'Only church administrators, pastors, or church secretaries can manage church-wide attendance.',
    };
  }

  // Department-scoped attendance
  if (isChurchWideAdminOrPastor(user.role) || user.role === 'SECRETARY') {
    return { allowed: true, status: 200 };
  }
  if (hasActiveDeptPermission(db, user, departmentId, 'dept.attendance.record')) {
    return { allowed: true, status: 200 };
  }
  return {
    allowed: false,
    status: 403,
    error: 'You are not authorized to record or view attendance for this department.',
  };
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

  const activeAppointments = getActiveAppointmentRows(db, user).map((r) => {
    const permissions = safeJsonParse<string[]>(r.permissions_json, []).filter((p) => VALID_WORKFLOW_PERMS.has(p));
    const rawTools = safeJsonParse<string[]>(r.enabled_tools_json, []).filter((t) => VALID_TOOLS.has(t));
    // Never grant a tool unless the appointment holds the required effective permission
    const enabledTools = filterToolsByPermissions(rawTools, permissions);
    return {
      id: r.id,
      churchId: r.church_id,
      departmentId: r.department_id,
      departmentName: r.department_name,
      departmentType: r.department_type || '',
      positionId: r.position_id,
      positionTitle: r.position_title,
      workspaceTemplateId: r.workspace_template_id || '',
      enabledTools,
      permissions,
      memberId: r.member_id,
      assignedByUserId: r.assigned_by_user_id,
      assignedByName: r.assigned_by_name || '',
      status: r.status,
      startsAt: r.starts_at,
      endsAt: r.ends_at || '',
      notes: r.notes || '',
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  });

  // Only generate workspaces for positions with at least one permission-authorized tool
  const authorizedWorkspaces = activeAppointments
    .filter((a) => Array.isArray(a.enabledTools) && a.enabledTools.length > 0)
    .map((a) => ({
      appointmentId: a.id,
      positionId: a.positionId,
      departmentId: a.departmentId,
      departmentName: a.departmentName || '',
      departmentType: a.departmentType || '',
      positionTitle: a.positionTitle || '',
      workspaceTemplateId: a.workspaceTemplateId || '',
      endsAt: a.endsAt || '',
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

  const isAdminOrPastor = (role: string) => isChurchWideAdminOrPastor(role);
  const isDeptManagerFor = (user: MinimalAuthedUser, departmentId: string): boolean =>
    isDeptManagerForUser(db, user, departmentId);
  const hasDeptPermission = (user: MinimalAuthedUser, departmentId: string, perm: string): boolean =>
    hasActiveDeptPermission(db, user, departmentId, perm);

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
    // Scope memberships to departments the caller manages (never leak whole church to single dept leader)
    const allowedMemberships = isLeader
      ? membershipsRaw
      : membershipsRaw.filter(
          (m) =>
            isDeptManagerFor(user, m.department_id) ||
            m.department_id === user.assignedDepartmentId ||
            (user.memberId && m.member_id === user.memberId)
        );

    const scopeDeptId =
      deptFilter ||
      user.assignedDepartmentId ||
      allowedPositions[0]?.department_id ||
      '';
    const delegatableScope = getEffectiveDelegatableScope(db, user, scopeDeptId);

    res.json({
      templates,
      delegatablePermissions: delegatableScope.permissions,
      delegatableTools: delegatableScope.tools,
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
      memberships: allowedMemberships.map((m) => ({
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

    const rawTools = Array.isArray(b.enabledTools) ? b.enabledTools : [];
    const rawPerms = Array.isArray(b.permissions) ? b.permissions : [];
    let enabledTools: string[] = Array.from(
      new Set(rawTools.map((t: any) => String(t)).filter((t: string) => VALID_TOOLS.has(t)))
    );
    let permissions: string[] = Array.from(
      new Set(rawPerms.map((p: any) => String(p)).filter((p: string) => VALID_WORKFLOW_PERMS.has(p)))
    );

    const tplId = String(b.workspaceTemplateId || '').trim();
    if (tplId) {
      const tpl = db.prepare('SELECT * FROM workspace_templates WHERE id = ? OR slug = ?').get(tplId, tplId) as any;
      if (tpl) {
        if (enabledTools.length === 0) enabledTools = safeJsonParse<string[]>(tpl.default_tools_json, []);
        if (permissions.length === 0) permissions = safeJsonParse<string[]>(tpl.default_permissions_json, []);
      }
    }

    // Strict server-side permission ceiling: cannot delegate perms/tools above caller's own scope (even via template)
    const ceiling = getEffectiveDelegatableScope(db, req.user, departmentId);
    const allowedPermSet = new Set(ceiling.permissions);
    const allowedToolSet = new Set(ceiling.tools);
    const unauthorizedPerms = permissions.filter((p) => !allowedPermSet.has(p));
    const unauthorizedTools = enabledTools.filter((t) => !allowedToolSet.has(t));
    if (unauthorizedPerms.length > 0 || unauthorizedTools.length > 0) {
      res.status(403).json({
        error: 'You cannot grant permissions or workspace tools that exceed your own authority.',
        unauthorizedPermissions: unauthorizedPerms,
        unauthorizedTools,
      });
      return;
    }

    // Never persist tools that lack matching permissions in this position
    enabledTools = filterToolsByPermissions(enabledTools, permissions);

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

  app.patch('/api/leadership/positions/:id', requireAuth, requireChurchContext, (req: any, res) => {
    const churchId = req.user.churchId;
    const existing = db
      .prepare('SELECT * FROM leadership_positions WHERE id = ? AND church_id = ?')
      .get(req.params.id, churchId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Leadership position not found.' });
      return;
    }
    if (!isDeptManagerFor(req.user, existing.department_id)) {
      res.status(403).json({ error: 'Not authorized to modify this position.' });
      return;
    }
    const b = req.body || {};
    const title = b.title !== undefined ? String(b.title).trim() : existing.title;
    if (!title) {
      res.status(400).json({ error: 'Position title cannot be empty.' });
      return;
    }
    let permissions: string[] = Array.isArray(b.permissions)
      ? Array.from(new Set(b.permissions.map((p: any) => String(p)).filter((p: string) => VALID_WORKFLOW_PERMS.has(p))))
      : safeJsonParse<string[]>(existing.permissions_json, []);
    let enabledTools: string[] = Array.isArray(b.enabledTools)
      ? Array.from(new Set(b.enabledTools.map((t: any) => String(t)).filter((t: string) => VALID_TOOLS.has(t))))
      : safeJsonParse<string[]>(existing.enabled_tools_json, []);

    const ceiling = getEffectiveDelegatableScope(db, req.user, existing.department_id);
    const allowedPermSet = new Set(ceiling.permissions);
    const allowedToolSet = new Set(ceiling.tools);
    const unauthorizedPerms = permissions.filter((p) => !allowedPermSet.has(p));
    const unauthorizedTools = enabledTools.filter((t) => !allowedToolSet.has(t));
    if (unauthorizedPerms.length > 0 || unauthorizedTools.length > 0) {
      res.status(403).json({
        error: 'You cannot assign permissions or workspace tools that exceed your own authority.',
        unauthorizedPermissions: unauthorizedPerms,
        unauthorizedTools,
      });
      return;
    }

    enabledTools = filterToolsByPermissions(enabledTools, permissions);
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE leadership_positions
      SET title = ?, description = ?, responsibilities = ?, enabled_tools_json = ?, permissions_json = ?, updated_at = ?
      WHERE id = ? AND church_id = ?
    `).run(
      title,
      b.description !== undefined ? String(b.description).trim() : existing.description,
      b.responsibilities !== undefined ? String(b.responsibilities).trim() : existing.responsibilities,
      JSON.stringify(enabledTools),
      JSON.stringify(permissions),
      now,
      existing.id,
      churchId
    );
    writeAuditLog(churchId, req.user.id, req.user.fullName, 'LEADERSHIP_POSITION_UPDATED', 'leadership_position', existing.id, existing, {
      title,
      enabledTools,
      permissions,
    });
    res.json({ ok: true, id: existing.id, title, enabledTools, permissions });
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

    // Ceiling check: cannot appoint someone to a position whose perms/tools exceed caller's authority
    const posPerms = safeJsonParse<string[]>(pos.permissions_json, []);
    const posTools = safeJsonParse<string[]>(pos.enabled_tools_json, []);
    const ceiling = getEffectiveDelegatableScope(db, req.user, departmentId);
    const allowedPermSet = new Set(ceiling.permissions);
    const allowedToolSet = new Set(ceiling.tools);
    if (posPerms.some((p) => !allowedPermSet.has(p)) || posTools.some((t) => !allowedToolSet.has(t))) {
      res.status(403).json({
        error: 'You cannot appoint a member to a position holding permissions beyond your own authority.',
      });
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

  app.patch('/api/leadership/appointments/:id', requireAuth, requireChurchContext, (req: any, res) => {
    const churchId = req.user.churchId;
    const apt = db
      .prepare('SELECT * FROM leadership_appointments WHERE id = ? AND church_id = ?')
      .get(req.params.id, churchId) as any;
    if (!apt) {
      res.status(404).json({ error: 'Appointment not found.' });
      return;
    }
    if (!isDeptManagerFor(req.user, apt.department_id)) {
      res.status(403).json({ error: 'Not authorized to update this appointment.' });
      return;
    }
    const b = req.body || {};
    const nextPositionId = b.positionId !== undefined ? String(b.positionId).trim() : apt.position_id;
    const pos = db
      .prepare('SELECT * FROM leadership_positions WHERE id = ? AND church_id = ? AND department_id = ?')
      .get(nextPositionId, churchId, apt.department_id) as any;
    if (!pos) {
      res.status(404).json({ error: 'Position not found in this department.' });
      return;
    }
    const posPerms = safeJsonParse<string[]>(pos.permissions_json, []);
    const posTools = safeJsonParse<string[]>(pos.enabled_tools_json, []);
    const ceiling = getEffectiveDelegatableScope(db, req.user, apt.department_id);
    if (posPerms.some((p) => !ceiling.permissions.includes(p)) || posTools.some((t) => !ceiling.tools.includes(t))) {
      res.status(403).json({
        error: 'You cannot reassign an appointment to a position holding permissions beyond your own authority.',
      });
      return;
    }
    const nextStatus = ['active', 'revoked'].includes(b.status) ? b.status : apt.status;
    const startsAt = b.startsAt !== undefined ? String(b.startsAt).trim() : apt.starts_at;
    const endsAt = b.endsAt !== undefined ? String(b.endsAt).trim() : apt.ends_at;
    const notes = b.notes !== undefined ? String(b.notes) : apt.notes;
    const now = new Date().toISOString();
    db.prepare(`
      UPDATE leadership_appointments
      SET position_id = ?, status = ?, starts_at = ?, ends_at = ?, notes = ?, updated_at = ?
      WHERE id = ? AND church_id = ?
    `).run(nextPositionId, nextStatus, startsAt, endsAt, notes, now, apt.id, churchId);
    writeAuditLog(churchId, req.user.id, req.user.fullName, 'LEADERSHIP_APPOINTMENT_UPDATED', 'leadership_appointment', apt.id, apt, {
      positionId: nextPositionId,
      status: nextStatus,
      startsAt,
      endsAt,
    });
    res.json({ ok: true, id: apt.id, status: nextStatus, endsAt });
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
    const allowCorrection = Boolean(b.allowCorrection || b.isCorrection);
    const correctionNote = String(b.correctionNote || '').trim();

    if (memberIds.length === 0 || !date) {
      res.status(400).json({ error: 'Select at least one member and a valid service date.' });
      return;
    }
    if (allowCorrection && !correctionNote) {
      res.status(400).json({ error: 'A correction reason is required when updating existing attendance entries.' });
      return;
    }

    // Strict server-side authorization: never let DEPARTMENT_LEADER record church-wide or cross-dept attendance
    const authCheck = authorizeAttendanceAccess(db, req.user, { departmentId, eventId });
    if (!authCheck.allowed) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const now = new Date().toISOString();
    const arrivalTime = String(b.arrivalTime || now.slice(11, 16));
    const savedIds: string[] = [];
    const correctedIds: string[] = [];
    const skippedDuplicates: string[] = [];

    db.exec('BEGIN TRANSACTION');
    try {
      for (const memberId of memberIds) {
        const member = db.prepare('SELECT id, full_name, membership_number FROM members WHERE id = ? AND church_id = ?').get(memberId, churchId) as any;
        if (!member) continue;
        const memberAuth = authorizeAttendanceAccess(db, req.user, {
          departmentId,
          eventId,
          memberId: member.id,
          requireBranchMatch: true,
        });
        if (!memberAuth.allowed) {
          db.exec('ROLLBACK');
          res.status(memberAuth.status).json({ error: memberAuth.error });
          return;
        }
        const dup = db
          .prepare(`
            SELECT * FROM attendance_records
            WHERE church_id = ? AND member_id = ? AND date = ? AND service_type = ? AND department_id = ? AND event_id = ?
              AND COALESCE(attendance_status, 'present') != 'reversed'
            ORDER BY version DESC, updated_at DESC LIMIT 1
          `)
          .get(churchId, memberId, date, serviceType, departmentId, eventId) as any;
        if (dup) {
          if (allowCorrection) {
            db.prepare(`
              UPDATE attendance_records
              SET attendance_status = ?, arrival_time = ?, is_correction = 1, correction_note = ?,
                  corrected_by = ?, corrected_at = ?, version = version + 1, updated_at = ?
              WHERE id = ? AND church_id = ?
            `).run(status, arrivalTime, correctionNote, req.user.fullName, now, now, dup.id, churchId);
            writeAuditLog(churchId, req.user.id, req.user.fullName, 'ATTENDANCE_BATCH_CORRECTED', 'attendance', dup.id, dup, {
              attendanceStatus: status,
              correctionNote,
            });
            correctedIds.push(dup.id);
          } else {
            skippedDuplicates.push(member.full_name);
          }
          continue;
        }
        const id = generateId('att');
        db.prepare(`
          INSERT INTO attendance_records (
            id, church_id, member_id, member_name, membership_number, date, service_type,
            department_id, event_id, arrival_time, method, recorded_by,
            attendance_status, is_correction, correction_note, corrected_by, corrected_at, version, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Manual', ?, ?, 0, '', '', '', 1, ?, ?)
        `).run(id, churchId, member.id, member.full_name, member.membership_number, date, serviceType, departmentId, eventId, arrivalTime, req.user.fullName, status, now, now);
        savedIds.push(id);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    writeAuditLog(churchId, req.user.id, req.user.fullName, 'ATTENDANCE_BATCH_CONFIRMED', 'attendance', `${date}:${serviceType}`, null, {
      departmentId,
      eventId,
      count: savedIds.length,
      correctedCount: correctedIds.length,
      skippedDuplicates: skippedDuplicates.length,
      status,
    });
    res.status(201).json({
      savedCount: savedIds.length,
      correctedCount: correctedIds.length,
      savedIds,
      correctedIds,
      skippedDuplicates,
    });
  });

  app.patch('/api/attendance/:id/correct', requireAuth, requireChurchContext, (req: any, res) => {
    const churchId = req.user.churchId;
    const existing = db.prepare('SELECT * FROM attendance_records WHERE id = ? AND church_id = ?').get(req.params.id, churchId) as any;
    if (!existing) {
      res.status(404).json({ error: 'Attendance record not found in your church.' });
      return;
    }
    const authCheck = authorizeAttendanceAccess(db, req.user, {
      departmentId: existing.department_id || '',
      eventId: existing.event_id || '',
      memberId: existing.member_id,
      requireBranchMatch: true,
    });
    if (!authCheck.allowed) {
      res.status(authCheck.status).json({ error: 'Not authorized to correct this attendance entry.' });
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
    if (req.body?.baseVersion !== undefined && existing.version > Number(req.body.baseVersion)) {
      res.status(409).json({
        error: `Server attendance record v${existing.version} is newer than your edit. Please refresh and review.`,
        serverVersion: existing.version,
      });
      return;
    }
    const now = new Date().toISOString();
    const nextVersion = Number(existing.version || 1) + 1;
    db.prepare(`
      UPDATE attendance_records
      SET attendance_status = ?, is_correction = 1, correction_note = ?, corrected_by = ?, corrected_at = ?, version = ?, updated_at = ?
      WHERE id = ? AND church_id = ?
    `).run(nextStatus, note, req.user.fullName, now, nextVersion, now, req.params.id, churchId);
    writeAuditLog(churchId, req.user.id, req.user.fullName, 'ATTENDANCE_CORRECTED', 'attendance', req.params.id, existing, {
      attendanceStatus: nextStatus,
      correctionNote: note,
      version: nextVersion,
    });
    res.json({
      ok: true,
      attendanceStatus: nextStatus,
      correctedBy: req.user.fullName,
      correctedAt: now,
      version: nextVersion,
    });
  });

  app.get('/api/attendance/analytics', requireAuth, requireChurchContext, (req: any, res) => {
    const churchId = req.user.churchId;
    const deptFilter = typeof req.query.departmentId === 'string' ? req.query.departmentId.trim() : '';

    const authCheck = authorizeAttendanceAccess(db, req.user, { departmentId: deptFilter });
    if (!authCheck.allowed) {
      res.status(authCheck.status).json({ error: authCheck.error });
      return;
    }

    const rows = (
      deptFilter
        ? db.prepare("SELECT date, service_type, department_id, attendance_status FROM attendance_records WHERE church_id = ? AND department_id = ? AND COALESCE(attendance_status,'present') != 'reversed'").all(churchId, deptFilter)
        : db.prepare("SELECT date, service_type, department_id, attendance_status FROM attendance_records WHERE church_id = ? AND COALESCE(attendance_status,'present') != 'reversed'").all(churchId)
    ) as any[];
    const totalActiveMembers = deptFilter
      ? (db.prepare("SELECT COUNT(DISTINCT dm.member_id) as c FROM department_memberships dm WHERE dm.church_id = ? AND dm.department_id = ? AND dm.status = 'active'").get(churchId, deptFilter) as any)?.c || 1
      : (db.prepare("SELECT COUNT(*) as c FROM members WHERE church_id = ? AND membership_status = 'Active'").get(churchId) as any)?.c || 1;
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
    const isGlobalFinance = isLeadership || req.user.role === 'FINANCE_OFFICER';
    const financeDeptIds = new Set<string>([
      ...getAuthorizedDepartmentIds(db, req.user, 'dept.finance.view'),
      ...getAuthorizedDepartmentIds(db, req.user, 'dept.budgets.manage'),
    ]);
    const appointedDeptIds = new Set<string>(getAuthorizedDepartmentIds(db, req.user));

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
      (!t.department_id && !t.assigned_member_id) ||
      (req.user.memberId && t.assigned_member_id === req.user.memberId) ||
      (t.department_id && appointedDeptIds.has(t.department_id))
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

    const allBudgets = (isGlobalFinance || financeDeptIds.size > 0)
      ? (db.prepare('SELECT * FROM department_budgets WHERE church_id = ? ORDER BY fiscal_period DESC, category ASC').all(churchId) as any[])
      : [];
    const budgets = allBudgets
      .filter((b) => isGlobalFinance || (b.department_id && financeDeptIds.has(b.department_id)))
      .map((b) => ({
        id: b.id, churchId: b.church_id, departmentId: b.department_id || '', departmentName: b.department_name || 'General Church',
        fiscalPeriod: b.fiscal_period, category: b.category, allocatedAmount: Number(b.allocated_amount || 0),
        spentAmount: Number(b.spent_amount || 0), currency: b.currency || 'GHS', status: b.status,
        notes: b.notes || '', createdBy: b.created_by || '', createdAt: b.created_at, updatedAt: b.updated_at,
      }));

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
    const deptId = String(b.departmentId || '').trim();
    const allowed =
      isAdminOrPastor(req.user.role) ||
      req.user.role === 'SECRETARY' ||
      (deptId && hasDeptPermission(req.user, deptId, 'dept.tasks.manage')) ||
      (!deptId && ['DEPARTMENT_LEADER', 'DEPARTMENT_ORGANIZER', 'DEPARTMENT_ASSISTANT'].includes(req.user.role));
    if (!allowed) {
      res.status(403).json({ error: 'Not authorized to assign tasks for this department.' });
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
    const b = req.body || {};
    const deptId = String(b.departmentId || '').trim();
    const isGlobalFinance = isAdminOrPastor(req.user.role) || req.user.role === 'FINANCE_OFFICER';
    const isDeptBudgetAllowed = deptId ? hasDeptPermission(req.user, deptId, 'dept.budgets.manage') : false;
    if (!isGlobalFinance && !isDeptBudgetAllowed) {
      res.status(403).json({ error: 'Not authorized to manage budgets for this department.' });
      return;
    }
    if (!b.category?.trim() || !b.fiscalPeriod?.trim()) {
      res.status(400).json({ error: 'Budget category and fiscal period are required.' });
      return;
    }
    const id = generateId('bdg');
    const now = new Date().toISOString();
    let deptName = 'General Church';
    if (deptId) {
      const d = db.prepare('SELECT name FROM departments WHERE id = ? AND church_id = ?').get(deptId, req.user.churchId) as any;
      if (!d) {
        res.status(404).json({ error: 'Department not found in your church.' });
        return;
      }
      deptName = d.name;
    }
    db.prepare(`
      INSERT INTO department_budgets (id, church_id, department_id, department_name, fiscal_period, category, allocated_amount, spent_amount, currency, status, notes, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?, ?, ?, ?)
    `).run(id, req.user.churchId, deptId, deptName, b.fiscalPeriod.trim(), b.category.trim(), Math.max(0, Number(b.allocatedAmount || 0)), Math.max(0, Number(b.spentAmount || 0)), String(b.currency || 'GHS'), String(b.notes || ''), req.user.fullName, now, now);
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
