import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations } from './db';
import { seedDatabaseIfEmpty } from './seed';
import { createApp } from './app';

interface TestServerContext {
  db: DatabaseSync;
  baseUrl: string;
  backupDir: string;
  cleanup: () => Promise<void>;
}

async function startTestServer(): Promise<TestServerContext> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecclesia-http-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const backupDir = path.join(tmpDir, 'backups');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  runMigrations(db);
  seedDatabaseIfEmpty(db);

  const app = createApp({
    db,
    sessionSigningKey: 'phase2-http-integration-test-signing-key-32bytes!',
    backupDir,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind ephemeral HTTP test port.');
  }
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    db,
    baseUrl,
    backupDir,
    cleanup: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

async function apiJson(
  baseUrl: string,
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; data: any }> {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function loginAsDemoUser(baseUrl: string, userId: string): Promise<string> {
  const prevDisable = process.env.DISABLE_DEMO_LOGIN;
  delete process.env.DISABLE_DEMO_LOGIN;
  try {
    const res = await apiJson(baseUrl, '/api/auth/demo-role', {
      method: 'POST',
      body: { userId },
    });
    assert.equal(res.status, 200, `Expected demo login for ${userId} to succeed`);
    assert.ok(res.data?.token);
    return res.data.token as string;
  } finally {
    if (prevDisable !== undefined) {
      process.env.DISABLE_DEMO_LOGIN = prevDisable;
    }
  }
}

test('HTTP auth boundaries: login, token tampering, logout invalidation, demo toggle, church onboarding, and Super Admin passcode', async () => {
  const ctx = await startTestServer();
  const prevDisableDemo = process.env.DISABLE_DEMO_LOGIN;
  const prevSuperPass = process.env.SUPER_ADMIN_PASSCODE;
  delete process.env.DISABLE_DEMO_LOGIN;
  delete process.env.SUPER_ADMIN_PASSCODE;

  try {
    // 1. Health check
    const health = await apiJson(ctx.baseUrl, '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.ok, true);

    // 2. Unauthenticated, malformed, tampered, and expired tokens rejected with 401
    assert.equal((await apiJson(ctx.baseUrl, '/api/auth/me')).status, 401);
    assert.equal((await apiJson(ctx.baseUrl, '/api/workspace')).status, 401);
    assert.equal((await apiJson(ctx.baseUrl, '/api/auth/me', { token: 'invalid-token' })).status, 401);

    const adminToken = await loginAsDemoUser(ctx.baseUrl, 'usr_admin');
    const tamperedToken = `${adminToken.slice(0, -4)}XXXX`;
    assert.equal((await apiJson(ctx.baseUrl, '/api/auth/me', { token: tamperedToken })).status, 401);

    // Expired session row rejected with 401
    ctx.db.prepare('UPDATE sessions SET expires_at = ? WHERE token = ?').run('2000-01-01T00:00:00.000Z', adminToken);
    assert.equal((await apiJson(ctx.baseUrl, '/api/auth/me', { token: adminToken })).status, 401);

    // 3. Logout invalidates active token immediately
    const freshToken = await loginAsDemoUser(ctx.baseUrl, 'usr_admin');
    assert.equal((await apiJson(ctx.baseUrl, '/api/auth/me', { token: freshToken })).status, 200);
    const logoutRes = await apiJson(ctx.baseUrl, '/api/auth/logout', { method: 'POST', token: freshToken });
    assert.equal(logoutRes.status, 200);
    assert.equal((await apiJson(ctx.baseUrl, '/api/auth/me', { token: freshToken })).status, 401);
    assert.equal((await apiJson(ctx.baseUrl, '/api/workspace', { token: freshToken })).status, 401);

    // 4. DISABLE_DEMO_LOGIN=true blocks quick demo login routes
    process.env.DISABLE_DEMO_LOGIN = 'true';
    const demoListDisabled = await apiJson(ctx.baseUrl, '/api/auth/demo-accounts');
    assert.equal(demoListDisabled.status, 200);
    assert.equal(demoListDisabled.data.enabled, false);
    assert.deepEqual(demoListDisabled.data.accounts, []);
    const demoPostDisabled = await apiJson(ctx.baseUrl, '/api/auth/demo-role', {
      method: 'POST',
      body: { userId: 'usr_admin' },
    });
    assert.equal(demoPostDisabled.status, 403);
    delete process.env.DISABLE_DEMO_LOGIN;

    // 5. Church registration validates password, creates isolated tenant, and blocks duplicate church
    const shortPassReg = await apiJson(ctx.baseUrl, '/api/churches/register', {
      method: 'POST',
      body: {
        name: 'Calvary Temple',
        contactNumber: '+233 24 777 0001',
        location: 'Spintex Road',
        region: 'Greater Accra',
        district: 'Tema West',
        country: 'Ghana',
        pastorName: 'Rev. John Annan',
        adminName: 'Martha Sackey',
        adminEmail: 'admin@calvarytemple.org',
        adminPassword: '123',
      },
    });
    assert.equal(shortPassReg.status, 400);

    const validReg = await apiJson(ctx.baseUrl, '/api/churches/register', {
      method: 'POST',
      body: {
        name: 'Calvary Temple',
        contactNumber: '+233 24 777 0001',
        location: 'Spintex Road',
        region: 'Greater Accra',
        district: 'Tema West',
        country: 'Ghana',
        pastorName: 'Rev. John Annan',
        adminName: 'Martha Sackey',
        adminEmail: 'admin@calvarytemple.org',
        adminPassword: 'StrongPassword#2026',
      },
    });
    assert.equal(validReg.status, 201);
    assert.ok(validReg.data.token);
    assert.equal(validReg.data.user.role, 'CHURCH_ADMIN');

    const newTenantWorkspace = await apiJson(ctx.baseUrl, '/api/workspace', { token: validReg.data.token });
    assert.equal(newTenantWorkspace.status, 200);
    assert.equal(newTenantWorkspace.data.church.name, 'Calvary Temple');
    assert.equal(newTenantWorkspace.data.members.length, 0);
    assert.ok(newTenantWorkspace.data.categories.length >= 10);
    assert.ok(newTenantWorkspace.data.departments.length >= 10);

    // Duplicate church returns 409
    const dupReg = await apiJson(ctx.baseUrl, '/api/churches/register', {
      method: 'POST',
      body: {
        name: 'Calvary Temple',
        contactNumber: '+233 24 777 0001',
        location: 'Spintex Road',
        region: 'Greater Accra',
        district: 'Tema West',
        country: 'Ghana',
        pastorName: 'Rev. John Annan',
        adminName: 'Other Admin',
        adminEmail: 'other@calvarytemple.org',
        adminPassword: 'StrongPassword#2026',
      },
    });
    assert.equal(dupReg.status, 409);

    // Login with registered credentials works; bad password returns 401
    const badLogin = await apiJson(ctx.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@calvarytemple.org', password: 'WrongPassword' },
    });
    assert.equal(badLogin.status, 401);

    const goodLogin = await apiJson(ctx.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'admin@calvarytemple.org', password: 'StrongPassword#2026' },
    });
    assert.equal(goodLogin.status, 200);
    assert.ok(goodLogin.data.token);

    // 6. Super Admin env passcode authentication and disabled-user rejection
    process.env.SUPER_ADMIN_PASSCODE = 'SuperSecretPasscode#99';
    const badSuperLogin = await apiJson(ctx.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'super@ecclesiaregister.org', password: 'wrong' },
    });
    assert.equal(badSuperLogin.status, 401);

    const superLogin = await apiJson(ctx.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { email: 'super@ecclesiaregister.org', password: 'SuperSecretPasscode#99' },
    });
    assert.equal(superLogin.status, 200);
    assert.equal(superLogin.data.user.role, 'SUPER_ADMIN');

    // Disable usr_member -> existing active session and login both rejected (403)
    const memberToken = await loginAsDemoUser(ctx.baseUrl, 'usr_member');
    const graceAdminToken = await loginAsDemoUser(ctx.baseUrl, 'usr_admin');
    const disableRes = await apiJson(ctx.baseUrl, '/api/users/usr_member/permissions', {
      method: 'PATCH',
      token: graceAdminToken,
      body: { status: 'disabled' },
    });
    assert.equal(disableRes.status, 200);
    assert.equal((await apiJson(ctx.baseUrl, '/api/auth/me', { token: memberToken })).status, 403);

    // Self-disable attempt by Church Admin must fail (400)
    const selfDisable = await apiJson(ctx.baseUrl, '/api/users/usr_admin/permissions', {
      method: 'PATCH',
      token: graceAdminToken,
      body: { status: 'disabled' },
    });
    assert.equal(selfDisable.status, 400);
  } finally {
    if (prevDisableDemo !== undefined) process.env.DISABLE_DEMO_LOGIN = prevDisableDemo;
    else delete process.env.DISABLE_DEMO_LOGIN;
    if (prevSuperPass !== undefined) process.env.SUPER_ADMIN_PASSCODE = prevSuperPass;
    else delete process.env.SUPER_ADMIN_PASSCODE;
    await ctx.cleanup();
  }
});

test('Cross-church isolation: blocks URL params, query params, request bodies, foreign references, and ID probing', async () => {
  const ctx = await startTestServer();
  try {
    const graceAdmin = await loginAsDemoUser(ctx.baseUrl, 'usr_admin');
    const bethelAdmin = await loginAsDemoUser(ctx.baseUrl, 'usr_bethel_admin');

    // Seed Bethel Kumasi entities via Bethel Admin so we test cross-church access on every resource type
    const bethelDept = await apiJson(ctx.baseUrl, '/api/departments', {
      method: 'POST',
      token: bethelAdmin,
      body: { name: 'Bethel Choir', type: 'choir' },
    });
    assert.equal(bethelDept.status, 201);

    const bethelEvt = await apiJson(ctx.baseUrl, '/api/events', {
      method: 'POST',
      token: bethelAdmin,
      body: { title: 'Bethel Night of Worship', date: '2026-12-20', location: 'Kumasi Hall' },
    });
    assert.equal(bethelEvt.status, 201);

    const bethelAnn = await apiJson(ctx.baseUrl, '/api/announcements', {
      method: 'POST',
      token: bethelAdmin,
      body: { title: 'Bethel Notice', body: 'Kumasi members notice', targetType: 'all' },
    });
    assert.equal(bethelAnn.status, 201);

    const bethelNote = await apiJson(ctx.baseUrl, '/api/secretary/notes', {
      method: 'POST',
      token: bethelAdmin,
      body: { id: 'note_bethel_1', title: 'Bethel Confidential Note', content: 'Private' },
    });
    assert.equal(bethelNote.status, 201);

    const bethelMin = await apiJson(ctx.baseUrl, '/api/secretary/minutes', {
      method: 'POST',
      token: bethelAdmin,
      body: { id: 'min_bethel_1', title: 'Bethel Council Minutes', date: '2026-12-01' },
    });
    assert.equal(bethelMin.status, 201);

    const bethelRep = await apiJson(ctx.baseUrl, '/api/departments/reports', {
      method: 'POST',
      token: bethelAdmin,
      body: { departmentId: bethelDept.data.id, periodLabel: 'Q4 2026', summary: 'Kumasi choir report' },
    });
    assert.equal(bethelRep.status, 201);

    const bethelInv = await apiJson(ctx.baseUrl, '/api/invitations', {
      method: 'POST',
      token: bethelAdmin,
      body: {},
    });
    assert.equal(bethelInv.status, 201);

    const bethelSnapshotBefore = ctx.db.prepare('SELECT id, full_name FROM members WHERE church_id = ?').all('church_bethel_kumasi');
    const bethelTxBefore = ctx.db.prepare('SELECT id, amount FROM financial_transactions WHERE church_id = ?').all('church_bethel_kumasi');

    // A. Cross-church via URL parameters (Grace Admin targeting Bethel Kumasi IDs)
    assert.equal((await apiJson(ctx.baseUrl, '/api/members/mem_bethel_001', { method: 'PUT', token: graceAdmin, body: { fullName: 'Hacked' } })).status, 404);
    assert.equal((await apiJson(ctx.baseUrl, '/api/finance/categories/cat_bethel_inc', { method: 'PATCH', token: graceAdmin, body: { name: 'Hacked' } })).status, 404);
    assert.equal((await apiJson(ctx.baseUrl, '/api/finance/transactions/tx_bethel_001', { method: 'PUT', token: graceAdmin, body: { amount: 1, correctionReason: 'hack' } })).status, 404);
    assert.equal((await apiJson(ctx.baseUrl, '/api/users/usr_bethel_admin/permissions', { method: 'PATCH', token: graceAdmin, body: { status: 'disabled' } })).status, 404);
    assert.equal((await apiJson(ctx.baseUrl, `/api/events/${bethelEvt.data.id}/rsvp`, { method: 'POST', token: graceAdmin })).status, 404);
    assert.equal((await apiJson(ctx.baseUrl, `/api/announcements/${bethelAnn.data.id}/deliveries`, { token: graceAdmin })).status, 404);
    assert.equal((await apiJson(ctx.baseUrl, `/api/announcements/${bethelAnn.data.id}/read`, { method: 'POST', token: graceAdmin })).status, 404);
    assert.equal((await apiJson(ctx.baseUrl, `/api/invitations/${bethelInv.data.invitation.id}`, { method: 'PATCH', token: graceAdmin, body: { status: 'revoked' } })).status, 404);
    assert.equal((await apiJson(ctx.baseUrl, '/api/secretary/notes/note_bethel_1', { method: 'DELETE', token: graceAdmin })).status, 404);
    assert.equal((await apiJson(ctx.baseUrl, '/api/secretary/minutes/min_bethel_1/approve', { method: 'PATCH', token: graceAdmin })).status, 404);
    assert.equal((await apiJson(ctx.baseUrl, `/api/departments/reports/${bethelRep.data.id}/review`, { method: 'PATCH', token: graceAdmin, body: { status: 'rejected' } })).status, 404);
    assert.equal((await apiJson(ctx.baseUrl, `/api/departments/${bethelDept.data.id}`, { method: 'PUT', token: graceAdmin, body: { name: 'Hijacked Dept' } })).status, 404);

    // B. Cross-church via Query parameters
    assert.equal((await apiJson(ctx.baseUrl, '/api/workspace?churchId=church_bethel_kumasi', { token: graceAdmin })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/backup/export?churchId=church_bethel_kumasi', { token: graceAdmin })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/members?churchId=church_bethel_kumasi', {
      method: 'POST',
      token: graceAdmin,
      body: { fullName: 'X', phone: '+233200001111', community: 'A', residentialAddress: 'B' },
    })).status, 403);

    // C. Cross-church via Request bodies (`churchId` spoofing)
    assert.equal((await apiJson(ctx.baseUrl, '/api/members', {
      method: 'POST',
      token: graceAdmin,
      body: { churchId: 'church_bethel_kumasi', fullName: 'Spoof Member', phone: '+233249991111', community: 'Ahodwo', residentialAddress: 'Plot 1' },
    })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/attendance', {
      method: 'POST',
      token: graceAdmin,
      body: { churchId: 'church_bethel_kumasi', memberId: 'mem_001', date: '2026-12-10', serviceType: 'Sunday Service' },
    })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/finance/transactions', {
      method: 'POST',
      token: graceAdmin,
      body: { churchId: 'church_bethel_kumasi', kind: 'income', categoryId: 'cat_inc_tithe', amount: 100, date: '2026-12-10' },
    })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/announcements', {
      method: 'POST',
      token: graceAdmin,
      body: { churchId: 'church_bethel_kumasi', title: 'Cross', body: 'Spoof' },
    })).status, 403);

    // D. Cross-church FK references (departmentId / memberId / categoryId from Bethel)
    assert.equal((await apiJson(ctx.baseUrl, '/api/departments/activities', {
      method: 'POST',
      token: graceAdmin,
      body: { departmentId: bethelDept.data.id, title: 'Cross-Tenant Activity', date: '2026-12-10' },
    })).status, 404);
    assert.equal((await apiJson(ctx.baseUrl, '/api/events', {
      method: 'POST',
      token: graceAdmin,
      body: { title: 'Cross Dept Event', date: '2026-12-15', location: 'Accra', responsibleDepartmentId: bethelDept.data.id },
    })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/members', {
      method: 'POST',
      token: graceAdmin,
      body: { fullName: 'Cross Dept Member', phone: '+233249992222', community: 'Osu', residentialAddress: 'Lane 2', departmentId: bethelDept.data.id },
    })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/members/mem_003', {
      method: 'PUT',
      token: graceAdmin,
      body: { departmentId: bethelDept.data.id },
    })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/attendance', {
      method: 'POST',
      token: graceAdmin,
      body: { memberId: 'mem_bethel_001', date: '2026-12-10', serviceType: 'Sunday Service' },
    })).status, 404);
    assert.equal((await apiJson(ctx.baseUrl, '/api/finance/transactions', {
      method: 'POST',
      token: graceAdmin,
      body: { kind: 'income', categoryId: 'cat_bethel_inc', amount: 500, date: '2026-12-10' },
    })).status, 400);
    assert.equal((await apiJson(ctx.baseUrl, '/api/users/invite', {
      method: 'POST',
      token: graceAdmin,
      body: { fullName: 'Bad Link', email: 'badlink@gracechapelaccra.org', password: 'Password123', role: 'MEMBER', assignedDepartmentId: bethelDept.data.id },
    })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/users/invite', {
      method: 'POST',
      token: graceAdmin,
      body: { fullName: 'Bad Member', email: 'badmem@gracechapelaccra.org', password: 'Password123', role: 'MEMBER', memberId: 'mem_bethel_001' },
    })).status, 403);

    // E. Cross-church caller-supplied ID collision returns clean 409/403 (never 500)
    assert.equal((await apiJson(ctx.baseUrl, '/api/members', {
      method: 'POST',
      token: graceAdmin,
      body: { id: 'mem_bethel_001', fullName: 'ID Probe', phone: '+233249993333', community: 'Osu', residentialAddress: 'Lane 3' },
    })).status, 409);
    assert.equal((await apiJson(ctx.baseUrl, '/api/secretary/notes', {
      method: 'POST',
      token: graceAdmin,
      body: { id: 'note_bethel_1', title: 'Overwrite Probe', content: 'x' },
    })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/secretary/minutes', {
      method: 'POST',
      token: graceAdmin,
      body: { id: 'min_bethel_1', title: 'Overwrite Probe', date: '2026-12-10' },
    })).status, 403);

    // Verify Bethel Kumasi data was completely untouched
    const bethelSnapshotAfter = ctx.db.prepare('SELECT id, full_name FROM members WHERE church_id = ?').all('church_bethel_kumasi');
    const bethelTxAfter = ctx.db.prepare('SELECT id, amount FROM financial_transactions WHERE church_id = ?').all('church_bethel_kumasi');
    assert.deepEqual(bethelSnapshotAfter, bethelSnapshotBefore);
    assert.deepEqual(bethelTxAfter, bethelTxBefore);
    assert.equal((ctx.db.prepare('SELECT title FROM secretary_notes WHERE id = ?').get('note_bethel_1') as any).title, 'Bethel Confidential Note');
  } finally {
    await ctx.cleanup();
  }
});

test('Role-based permissions: enforces access control and granular sub-permissions across all 7 roles', async () => {
  const ctx = await startTestServer();
  try {
    const adminToken = await loginAsDemoUser(ctx.baseUrl, 'usr_admin');
    const pastorToken = await loginAsDemoUser(ctx.baseUrl, 'usr_pastor');
    const financeToken = await loginAsDemoUser(ctx.baseUrl, 'usr_finance');
    const secretaryToken = await loginAsDemoUser(ctx.baseUrl, 'usr_secretary');
    const youthLdrToken = await loginAsDemoUser(ctx.baseUrl, 'usr_youth_ldr');
    const memberToken = await loginAsDemoUser(ctx.baseUrl, 'usr_member');
    const superToken = await loginAsDemoUser(ctx.baseUrl, 'usr_super');

    // 1. MEMBER privacy & write boundaries
    const memberWs = await apiJson(ctx.baseUrl, '/api/workspace', { token: memberToken });
    assert.equal(memberWs.status, 200);
    assert.equal(memberWs.data.transactions.length, 0);
    assert.equal(memberWs.data.categories.length, 0);
    assert.equal(memberWs.data.secretaryNotes.length, 0);
    assert.equal(memberWs.data.users.length, 0);
    const otherMember = memberWs.data.members.find((m: any) => m.id === 'mem_003');
    assert.ok(otherMember);
    assert.equal(otherMember.phone, '', 'MEMBER must not see other members phone numbers');
    assert.equal(otherMember.email, '', 'MEMBER must not see other members emails');

    assert.equal((await apiJson(ctx.baseUrl, '/api/members', { method: 'POST', token: memberToken, body: { fullName: 'X', phone: '1', community: 'A', residentialAddress: 'B' } })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/attendance', { method: 'POST', token: memberToken, body: { memberId: 'mem_010', date: '2026-12-10', serviceType: 'Sunday Service' } })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/finance/transactions', { method: 'POST', token: memberToken, body: { kind: 'income', categoryId: 'cat_inc_tithe', amount: 10, date: '2026-12-10' } })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/announcements', { method: 'POST', token: memberToken, body: { title: 'Hi', body: 'Blocked' } })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/backup/export', { token: memberToken })).status, 403);

    // Allowed MEMBER actions: profile request, invitation creation, RSVP, Bible bookmark
    assert.equal((await apiJson(ctx.baseUrl, '/api/members/profile-request', { method: 'POST', token: memberToken, body: { changes: { community: 'Adenta New' } } })).status, 201);
    assert.equal((await apiJson(ctx.baseUrl, '/api/invitations', { method: 'POST', token: memberToken })).status, 201);
    assert.equal((await apiJson(ctx.baseUrl, '/api/events/evt_002/rsvp', { method: 'POST', token: memberToken })).status, 200);
    assert.equal((await apiJson(ctx.baseUrl, '/api/bible/bookmarks', { method: 'POST', token: memberToken, body: { book: 'John', chapter: 3, verse: 16 } })).status, 201);
    assert.equal((await apiJson(ctx.baseUrl, '/api/bible/bookmarks', { method: 'POST', token: memberToken, body: { book: 'John', chapter: 'invalid' } })).status, 400);

    // 2. DEPARTMENT_LEADER scoping & department spoofing prevention
    const youthWs = await apiJson(ctx.baseUrl, '/api/workspace', { token: youthLdrToken });
    assert.equal(youthWs.status, 200);
    assert.ok(youthWs.data.members.every((m: any) => m.departmentId === 'dept_youth' || m.id === 'mem_003'));
    assert.ok(youthWs.data.departmentReports.every((r: any) => r.departmentId === 'dept_youth'));

    const actSpoofAttempt = await apiJson(ctx.baseUrl, '/api/departments/activities', {
      method: 'POST',
      token: youthLdrToken,
      body: { departmentId: 'dept_choir', title: 'Youth Activity Forced Scope', date: '2026-12-10' },
    });
    assert.equal(actSpoofAttempt.status, 201);
    const savedAct = ctx.db.prepare('SELECT department_id FROM department_activities WHERE id = ?').get(actSpoofAttempt.data.id) as any;
    assert.equal(savedAct.department_id, 'dept_youth', 'DEPARTMENT_LEADER must be forced to their assignedDepartmentId');

    assert.equal((await apiJson(ctx.baseUrl, '/api/departments/reports/drep_001/review', { method: 'PATCH', token: youthLdrToken, body: { status: 'approved' } })).status, 403);

    // 3. SECRETARY boundaries
    assert.equal((await apiJson(ctx.baseUrl, '/api/members', { method: 'POST', token: secretaryToken, body: { fullName: 'S', phone: '+233200001234', community: 'A', residentialAddress: 'B' } })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/finance/transactions', { method: 'POST', token: secretaryToken, body: { kind: 'income', categoryId: 'cat_inc_tithe', amount: 100, date: '2026-12-10' } })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/secretary/minutes/min_001/approve', { method: 'PATCH', token: secretaryToken })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/secretary/notes', { method: 'POST', token: secretaryToken, body: { title: 'Council Draft', content: 'Notes' } })).status, 201);

    // 4. PASTOR boundaries (cannot record/edit finance or export backup or invite users)
    assert.equal((await apiJson(ctx.baseUrl, '/api/finance/transactions', { method: 'POST', token: pastorToken, body: { kind: 'income', categoryId: 'cat_inc_tithe', amount: 100, date: '2026-12-10' } })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/finance/transactions/tx_001', { method: 'PUT', token: pastorToken, body: { amount: 200, correctionReason: 'Test' } })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/backup/export', { token: pastorToken })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/departments/reports/drep_001/review', { method: 'PATCH', token: pastorToken, body: { status: 'approved', comments: 'Well done' } })).status, 200);

    // 5. FINANCE_OFFICER sub-permission boundaries
    assert.equal((await apiJson(ctx.baseUrl, '/api/finance/categories', { method: 'POST', token: financeToken, body: { kind: 'income', name: 'Thanksgiving Harvest' } })).status, 201);

    // Strip manageCategories, recordFinance, editTransactions from usr_finance
    const restrictedPermsRes = await apiJson(ctx.baseUrl, '/api/users/usr_finance/permissions', {
      method: 'PATCH',
      token: adminToken,
      body: {
        permissions: {
          viewFinanceSummary: true,
          recordFinance: false,
          editTransactions: false,
          manageCategories: false,
          approveMembers: false,
          manageSettings: false,
          exportReports: true,
          viewMemberAttendance: false,
        },
      },
    });
    assert.equal(restrictedPermsRes.status, 200);

    assert.equal((await apiJson(ctx.baseUrl, '/api/finance/categories', { method: 'POST', token: financeToken, body: { kind: 'income', name: 'Blocked Category' } })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/finance/categories/cat_inc_tithe', { method: 'PATCH', token: financeToken, body: { description: 'Blocked edit' } })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/finance/transactions', { method: 'POST', token: financeToken, body: { kind: 'income', categoryId: 'cat_inc_tithe', amount: 50, date: '2026-12-10' } })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/finance/transactions/tx_001', { method: 'PUT', token: financeToken, body: { amount: 6500, correctionReason: 'Blocked edit' } })).status, 403);

    // Sync push must also enforce recordFinance=false
    const blockedFinanceSync = await apiJson(ctx.baseUrl, '/api/sync/push', {
      method: 'POST',
      token: financeToken,
      body: {
        items: [
          {
            id: 'sq_fin_denied',
            churchId: 'church_grace_accra',
            entityType: 'transaction',
            entityId: 'tx_sync_denied',
            payload: { kind: 'income', categoryId: 'cat_inc_tithe', categoryName: 'Tithes', amount: 90, date: '2026-12-10' },
          },
        ],
      },
    });
    assert.equal(blockedFinanceSync.status, 200);
    assert.equal(blockedFinanceSync.data.results[0].status, 'error');

    // 6. CHURCH_ADMIN cannot invite SUPER_ADMIN or invalid role
    assert.equal((await apiJson(ctx.baseUrl, '/api/users/invite', {
      method: 'POST',
      token: adminToken,
      body: { fullName: 'Escalation', email: 'esc@grace.org', password: 'Password123', role: 'SUPER_ADMIN' },
    })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/users/invite', {
      method: 'POST',
      token: adminToken,
      body: { fullName: 'Invalid', email: 'inv@grace.org', password: 'Password123', role: 'FAKE_ROLE' },
    })).status, 400);

    // 7. SUPER_ADMIN isolation: zero church finances/members leaked, blocked from tenant mutations
    const superWs = await apiJson(ctx.baseUrl, '/api/workspace', { token: superToken });
    assert.equal(superWs.status, 200);
    assert.equal(superWs.data.mode, 'SUPER_ADMIN');
    assert.equal(superWs.data.transactions, undefined);
    assert.equal(superWs.data.categories, undefined);
    assert.equal(superWs.data.members, undefined);

    assert.equal((await apiJson(ctx.baseUrl, '/api/members', { method: 'POST', token: superToken, body: { fullName: 'X', phone: '1', community: 'A', residentialAddress: 'B' } })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/invitations', { method: 'POST', token: superToken })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/events/evt_001/rsvp', { method: 'POST', token: superToken })).status, 403);
    assert.equal((await apiJson(ctx.baseUrl, '/api/backup/export', { token: superToken })).status, 403);

    assert.equal((await apiJson(ctx.baseUrl, '/api/super-admin/users/nonexistent_usr/status', { method: 'PATCH', token: superToken, body: { status: 'disabled' } })).status, 404);
    assert.equal((await apiJson(ctx.baseUrl, '/api/super-admin/users/usr_super/status', { method: 'PATCH', token: superToken, body: { status: 'disabled' } })).status, 400);
  } finally {
    await ctx.cleanup();
  }
});

test('Finance transaction corrections and Mobile Money verification rules over HTTP', async () => {
  const ctx = await startTestServer();
  try {
    const financeToken = await loginAsDemoUser(ctx.baseUrl, 'usr_finance');

    // 1. Mobile Money claiming 'Recorded' is forced to 'Pending Verification'
    const momoRecordedAttempt = await apiJson(ctx.baseUrl, '/api/finance/transactions', {
      method: 'POST',
      token: financeToken,
      body: {
        kind: 'income',
        categoryId: 'cat_inc_tithe',
        amount: 450,
        date: '2026-12-10',
        paymentMethod: 'Mobile Money',
        paymentStatus: 'Recorded',
        description: 'MoMo tithe attempt',
      },
    });
    assert.equal(momoRecordedAttempt.status, 201);
    assert.equal(momoRecordedAttempt.data.transaction.paymentStatus, 'Pending Verification');

    // 2. Mobile Money claiming 'Reconciled' without transactionReference is rejected (400)
    const momoReconcileNoRef = await apiJson(ctx.baseUrl, '/api/finance/transactions', {
      method: 'POST',
      token: financeToken,
      body: {
        kind: 'income',
        categoryId: 'cat_inc_tithe',
        amount: 300,
        date: '2026-12-10',
        paymentMethod: 'Mobile Money',
        paymentStatus: 'Reconciled',
        transactionReference: '   ',
      },
    });
    assert.equal(momoReconcileNoRef.status, 400);

    // 3. Invalid paymentStatus rejected (400)
    const badStatusTx = await apiJson(ctx.baseUrl, '/api/finance/transactions', {
      method: 'POST',
      token: financeToken,
      body: {
        kind: 'income',
        categoryId: 'cat_inc_tithe',
        amount: 100,
        date: '2026-12-10',
        paymentMethod: 'Cash',
        paymentStatus: 'BogusStatus',
      },
    });
    assert.equal(badStatusTx.status, 400);

    // 4. Correction via PUT requires correctionReason (400)
    const missingReason = await apiJson(ctx.baseUrl, '/api/finance/transactions/tx_003', {
      method: 'PUT',
      token: financeToken,
      body: {
        amount: 3600,
        correctionReason: '   ',
      },
    });
    assert.equal(missingReason.status, 400);

    // 5. Mobile Money reconciliation via PUT rejects empty reference (400)
    const momoPutNoRef = await apiJson(ctx.baseUrl, '/api/finance/transactions/tx_003', {
      method: 'PUT',
      token: financeToken,
      body: {
        paymentStatus: 'Reconciled',
        transactionReference: '',
        correctionReason: 'Attempt reconcile without reference',
      },
    });
    assert.equal(momoPutNoRef.status, 400);

    // 6. Valid correction & Mobile Money reconciliation succeeds, sets isCorrected=true, increments version, logs audit trail
    const validReconcile = await apiJson(ctx.baseUrl, '/api/finance/transactions/tx_003', {
      method: 'PUT',
      token: financeToken,
      body: {
        amount: 3650,
        paymentStatus: 'Reconciled',
        transactionReference: 'MTN-MM-VERIFIED-9981',
        correctionReason: 'Confirmed MTN MoMo settlement statement + updated pledge batch',
      },
    });
    assert.equal(validReconcile.status, 200);
    assert.equal(validReconcile.data.paymentStatus, 'Reconciled');

    const ws = await apiJson(ctx.baseUrl, '/api/workspace', { token: financeToken });
    const updatedTx = ws.data.transactions.find((t: any) => t.id === 'tx_003');
    assert.ok(updatedTx);
    assert.equal(updatedTx.amount, 3650);
    assert.equal(updatedTx.paymentStatus, 'Reconciled');
    assert.equal(updatedTx.transactionReference, 'MTN-MM-VERIFIED-9981');
    assert.equal(updatedTx.isCorrected, true);
    assert.equal(updatedTx.version, 2);

    const correctionAudit = ws.data.auditLogs.find(
      (a: any) => a.action === 'TRANSACTION_CORRECTED' && a.entityId === 'tx_003'
    );
    assert.ok(correctionAudit, 'Expected TRANSACTION_CORRECTED audit log entry');
  } finally {
    await ctx.cleanup();
  }
});

test('HTTP backup export & transactional restore: full recovery, 409 older-confirm flow, checksum & cross-church rejection, and rollback', async () => {
  const ctx = await startTestServer();
  try {
    const graceAdmin = await loginAsDemoUser(ctx.baseUrl, 'usr_admin');
    const bethelAdmin = await loginAsDemoUser(ctx.baseUrl, 'usr_bethel_admin');

    const bethelMembersBefore = ctx.db.prepare('SELECT id, full_name FROM members WHERE church_id = ? ORDER BY id').all('church_bethel_kumasi');

    // 1. Export clean Grace Chapel backup over HTTP
    const exportRes = await apiJson(ctx.baseUrl, '/api/backup/export', { token: graceAdmin });
    assert.equal(exportRes.status, 200);
    assert.ok(exportRes.data.checksum);
    assert.equal(exportRes.data.backup.churchId, 'church_grace_accra');
    const baselineMemberCount = exportRes.data.backup.members.length;
    const baselineChurchName = exportRes.data.backup.church.name;

    const bethelExportRes = await apiJson(ctx.baseUrl, '/api/backup/export', { token: bethelAdmin });
    assert.equal(bethelExportRes.status, 200);

    // 2. Checksum tampering returns 400
    const badChecksumRes = await apiJson(ctx.baseUrl, '/api/backup/restore', {
      method: 'POST',
      token: graceAdmin,
      body: { backup: exportRes.data.backup, checksum: 'tampered_checksum_value' },
    });
    assert.equal(badChecksumRes.status, 400);

    // 3. Restoring Bethel's backup into Grace Chapel is rejected (400 header mismatch, 403 poisoned tenant row)
    const crossRestoreRes = await apiJson(ctx.baseUrl, '/api/backup/restore', {
      method: 'POST',
      token: graceAdmin,
      body: { ...bethelExportRes.data, confirmOlderOverwrite: true },
    });
    assert.equal(crossRestoreRes.status, 400);

    const poisonedGraceBackup = structuredClone(exportRes.data.backup);
    poisonedGraceBackup.members[0].church_id = 'church_bethel_kumasi';
    const poisonedRestoreRes = await apiJson(ctx.baseUrl, '/api/backup/restore', {
      method: 'POST',
      token: graceAdmin,
      body: { backup: poisonedGraceBackup, confirmOlderOverwrite: true },
    });
    assert.equal(poisonedRestoreRes.status, 403);

    // 4. Mutate Grace Chapel live state via HTTP (new member + updated settings + new transaction)
    const addMemberRes = await apiJson(ctx.baseUrl, '/api/members', {
      method: 'POST',
      token: graceAdmin,
      body: {
        fullName: 'Temporary Added Member',
        phone: '+233 24 888 0099',
        community: 'Dansoman',
        residentialAddress: 'Plot 99',
      },
    });
    assert.equal(addMemberRes.status, 201);

    const renameRes = await apiJson(ctx.baseUrl, '/api/church/settings', {
      method: 'PUT',
      token: graceAdmin,
      body: { name: 'Temporary Mutated Name' },
    });
    assert.equal(renameRes.status, 200);

    // 5. Restoring older backup without explicit confirmation returns 409 requiresConfirmation: true
    const olderUnconfirmed = await apiJson(ctx.baseUrl, '/api/backup/restore', {
      method: 'POST',
      token: graceAdmin,
      body: exportRes.data,
    });
    assert.equal(olderUnconfirmed.status, 409);
    assert.equal(olderUnconfirmed.data.requiresConfirmation, true);

    // 6. Corrupted archive causing mid-transaction FK error rolls back atomically (live mutated state survives intact)
    const corruptedBackup = structuredClone(exportRes.data.backup);
    corruptedBackup.transactions[0].category_id = 'missing_fk_category';
    const brokenRestore = await apiJson(ctx.baseUrl, '/api/backup/restore', {
      method: 'POST',
      token: graceAdmin,
      body: { backup: corruptedBackup, confirmOlderOverwrite: true },
    });
    assert.equal(brokenRestore.status, 500);

    const wsAfterRollback = await apiJson(ctx.baseUrl, '/api/workspace', { token: graceAdmin });
    assert.equal(wsAfterRollback.data.church.name, 'Temporary Mutated Name');
    assert.equal(wsAfterRollback.data.members.length, baselineMemberCount + 1);

    // 7. Confirmed valid restore recovers exact baseline state, leaves safety snapshot, logs audit, preserves Bethel
    const confirmedRestore = await apiJson(ctx.baseUrl, '/api/backup/restore', {
      method: 'POST',
      token: graceAdmin,
      body: { ...exportRes.data, confirmOlderOverwrite: true },
    });
    assert.equal(confirmedRestore.status, 200);
    assert.equal(confirmedRestore.data.ok, true);
    assert.ok(fs.existsSync(path.join(ctx.backupDir, confirmedRestore.data.safetyBackupCreated)));

    const wsAfterRestore = await apiJson(ctx.baseUrl, '/api/workspace', { token: graceAdmin });
    assert.equal(wsAfterRestore.data.church.name, baselineChurchName);
    assert.equal(wsAfterRestore.data.members.length, baselineMemberCount);
    assert.ok(wsAfterRestore.data.auditLogs.some((a: any) => a.action === 'BACKUP_RESTORED'));

    const bethelMembersAfter = ctx.db.prepare('SELECT id, full_name FROM members WHERE church_id = ? ORDER BY id').all('church_bethel_kumasi');
    assert.deepEqual(bethelMembersAfter, bethelMembersBefore);
  } finally {
    await ctx.cleanup();
  }
});

test('Synchronization conflicts, duplicate submissions, and unauthorized mutations over HTTP', async () => {
  const ctx = await startTestServer();
  try {
    const adminToken = await loginAsDemoUser(ctx.baseUrl, 'usr_admin');
    const secretaryToken = await loginAsDemoUser(ctx.baseUrl, 'usr_secretary');
    const memberToken = await loginAsDemoUser(ctx.baseUrl, 'usr_member');

    // 1. Duplicate member phone via HTTP POST returns 409
    const dupMember = await apiJson(ctx.baseUrl, '/api/members', {
      method: 'POST',
      token: adminToken,
      body: {
        fullName: 'Duplicate Phone Test',
        phone: '+233 54 221 9087', // already belongs to mem_003
        community: 'Madina',
        residentialAddress: 'Block C',
      },
    });
    assert.equal(dupMember.status, 409);

    // 2. Duplicate attendance on same date/service blocked with 409; explicit isCorrection=true allowed (201)
    const att1 = await apiJson(ctx.baseUrl, '/api/attendance', {
      method: 'POST',
      token: secretaryToken,
      body: { memberId: 'mem_009', date: '2026-12-10', serviceType: 'Midweek Prayer Service', method: 'Manual' },
    });
    assert.equal(att1.status, 201);

    const attDup = await apiJson(ctx.baseUrl, '/api/attendance', {
      method: 'POST',
      token: secretaryToken,
      body: { memberId: 'mem_009', date: '2026-12-10', serviceType: 'Midweek Prayer Service', method: 'Manual' },
    });
    assert.equal(attDup.status, 409);

    const attCorrection = await apiJson(ctx.baseUrl, '/api/attendance', {
      method: 'POST',
      token: secretaryToken,
      body: {
        memberId: 'mem_009',
        date: '2026-12-10',
        serviceType: 'Midweek Prayer Service',
        method: 'Manual',
        isCorrection: true,
        correctionNote: 'Verified second check-in adjustment',
      },
    });
    assert.equal(attCorrection.status, 201);

    // 3. Duplicate public referral registration blocked with 409
    const dupPublicReg = await apiJson(ctx.baseUrl, '/api/public/invite/gci-welcome-beatrice-2026/register', {
      method: 'POST',
      body: {
        fullName: 'Priscilla Duplicate',
        phone: '+233 50 441 2290', // pending ref_001
        gender: 'Female',
        community: 'Adenta',
        residentialAddress: 'Lane 4',
      },
    });
    assert.equal(dupPublicReg.status, 409);

    // 4. Offline sync HTTP conflict detection + unauthorized & cross-church batch rejections
    const wsBefore = await apiJson(ctx.baseUrl, '/api/workspace', { token: adminToken });
    const targetMember = wsBefore.data.members.find((m: any) => m.id === 'mem_005');
    assert.ok(targetMember);
    assert.equal(targetMember.version, 1);

    const syncUpdateOk = await apiJson(ctx.baseUrl, '/api/sync/push', {
      method: 'POST',
      token: adminToken,
      body: {
        items: [
          {
            id: 'http_sq_1',
            churchId: 'church_grace_accra',
            entityType: 'member',
            entityId: targetMember.id,
            operation: 'update',
            version: 2,
            payload: {
              ...targetMember,
              community: 'Tema Community 12',
              baseVersion: 1,
              version: 2,
            },
          },
        ],
      },
    });
    assert.equal(syncUpdateOk.status, 200);
    assert.equal(syncUpdateOk.data.results[0].status, 'synced');

    // Stale edit still based on version 1 returns conflict without overwriting v2
    const syncConflict = await apiJson(ctx.baseUrl, '/api/sync/push', {
      method: 'POST',
      token: adminToken,
      body: {
        items: [
          {
            id: 'http_sq_stale',
            churchId: 'church_grace_accra',
            entityType: 'member',
            entityId: targetMember.id,
            operation: 'update',
            version: 2,
            payload: {
              community: 'Stale Clobber Community',
              baseVersion: 1,
              version: 2,
            },
          },
        ],
      },
    });
    assert.equal(syncConflict.status, 200);
    assert.equal(syncConflict.data.results[0].status, 'conflict');

    const memberAfter = (await apiJson(ctx.baseUrl, '/api/workspace', { token: adminToken })).data.members.find(
      (m: any) => m.id === targetMember.id
    );
    assert.equal(memberAfter.version, 2);
    assert.equal(memberAfter.community, 'Tema Community 12');

    // Unauthorized mutations and cross-church references rejected in /api/sync/push
    const memberUnauthSync = await apiJson(ctx.baseUrl, '/api/sync/push', {
      method: 'POST',
      token: memberToken,
      body: {
        items: [
          {
            id: 'sq_mem_att',
            churchId: 'church_grace_accra',
            entityType: 'attendance',
            entityId: 'att_unauth',
            payload: { memberId: 'mem_010', date: '2026-12-10', serviceType: 'Sunday Service' },
          },
          {
            id: 'sq_mem_ann',
            churchId: 'church_grace_accra',
            entityType: 'announcement',
            entityId: 'ann_unauth',
            payload: { title: 'Blocked Notice', body: 'Should fail' },
          },
          {
            id: 'sq_mem_tx',
            churchId: 'church_grace_accra',
            entityType: 'transaction',
            entityId: 'tx_unauth',
            payload: { kind: 'income', categoryId: 'cat_inc_tithe', categoryName: 'Tithes', amount: 10, date: '2026-12-10' },
          },
        ],
      },
    });
    assert.equal(memberUnauthSync.status, 200);
    assert.deepEqual(
      memberUnauthSync.data.results.map((r: any) => r.status),
      ['error', 'error', 'error']
    );

    const adminCrossRefSync = await apiJson(ctx.baseUrl, '/api/sync/push', {
      method: 'POST',
      token: adminToken,
      body: {
        items: [
          {
            id: 'sq_cross_church',
            churchId: 'church_bethel_kumasi',
            entityType: 'member',
            entityId: 'mem_hack',
            payload: { membershipNumber: 'X-1', fullName: 'Hack', phone: '0240009999' },
          },
          {
            id: 'sq_cross_att_mem',
            churchId: 'church_grace_accra',
            entityType: 'attendance',
            entityId: 'att_cross_mem',
            payload: { memberId: 'mem_bethel_001', memberName: 'Kofi Adu', membershipNumber: 'BAK-2026-0001', date: '2026-12-10', serviceType: 'Sunday Service' },
          },
          {
            id: 'sq_cross_tx_cat',
            churchId: 'church_grace_accra',
            entityType: 'transaction',
            entityId: 'tx_cross_cat',
            payload: { kind: 'income', categoryId: 'cat_bethel_inc', categoryName: 'Sunday Offerings', amount: 100, date: '2026-12-10' },
          },
        ],
      },
    });
    assert.equal(adminCrossRefSync.status, 200);
    assert.deepEqual(
      adminCrossRefSync.data.results.map((r: any) => r.status),
      ['error', 'error', 'error']
    );
  } finally {
    await ctx.cleanup();
  }
});

test('canonical Android download link redirects only to the latest verified direct APK', async () => {
  const ctx = await startTestServer();
  const previousRepo = process.env.GITHUB_RELEASE_REPO;
  process.env.GITHUB_RELEASE_REPO = 'invalid/repo/config';
  try {
    // Keep the test isolated from any release rows created by the fixture seed.
    ctx.db.prepare('DELETE FROM app_releases').run();
    ctx.db.prepare(`
      INSERT INTO app_releases (
        id, platform, version, min_supported_version, release_date, release_notes,
        download_url, file_name, sha256, is_verified, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'release-test-android', 'android', '9.9.9', '9.9.9',
      '2026-12-21', 'Test release',
      'https://github.com/example/ecclesia/releases/download/v9.9.9/Ecclesia-Register-arm64-v8a.apk',
      'Ecclesia-Register-arm64-v8a.apk', 'a'.repeat(64), 1, '2026-12-21T00:00:00.000Z'
    );

    const permanentLink = await fetch(`${ctx.baseUrl}/download/android`, { redirect: 'manual' });
    assert.equal(permanentLink.status, 302);
    assert.equal(permanentLink.headers.get('location'), '/api/public/download/android');

    const response = await fetch(`${ctx.baseUrl}/api/public/download/android`, { redirect: 'manual' });
    assert.equal(response.status, 302, await response.clone().text());
    assert.equal(
      response.headers.get('location'),
      'https://github.com/example/ecclesia/releases/download/v9.9.9/Ecclesia-Register-arm64-v8a.apk'
    );
    assert.match(response.headers.get('cache-control') || '', /no-store/);

    ctx.db.prepare('UPDATE app_releases SET download_url = ? WHERE id = ?')
      .run('https://example.invalid/not-an-apk.apk', 'release-test-android');
    const rejected = await fetch(`${ctx.baseUrl}/api/public/download/android`, { redirect: 'manual' });
    assert.equal(rejected.status, 503);
  } finally {
    if (previousRepo === undefined) delete process.env.GITHUB_RELEASE_REPO;
    else process.env.GITHUB_RELEASE_REPO = previousRepo;
    await ctx.cleanup();
  }
});

