import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from './app';
import { runMigrations, hashPassword } from './db';
import { seedDatabaseIfEmpty } from './seed';
import { computeUserAccessProfile, isDirectDownloadAssetUrl, normalizePhoneDigits } from './ecosystemRoutes';

function withTempServer(fn: (ctx: { baseUrl: string; db: DatabaseSync }) => Promise<void>): Promise<void> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecclesia-v2-test-'));
  const dbPath = path.join(tmpDir, 'ecclesia2.db');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  runMigrations(db);
  seedDatabaseIfEmpty(db);
  const app = createApp({ db, sessionSigningKey: 'test-session-signing-key-ecclesia-2' });
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;
  return fn({ baseUrl, db }).finally(
    () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          db.close();
          fs.rmSync(tmpDir, { recursive: true, force: true });
          resolve();
        });
      })
  );
}

async function api(baseUrl: string, route: string, opts: { method?: string; token?: string; body?: any } = {}) {
  const res = await fetch(`${baseUrl}${route}`, {
    method: opts.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

test('normalizePhoneDigits and isDirectDownloadAssetUrl validate phone inputs and real installer assets', () => {
  assert.equal(normalizePhoneDigits('+233 24-123-4567'), '233241234567');
  assert.equal(normalizePhoneDigits(''), '');

  assert.equal(isDirectDownloadAssetUrl('https://github.com/org/repo/releases/download/v2.0/Ecclesia.apk', 'android'), true);
  assert.equal(isDirectDownloadAssetUrl('https://github.com/org/repo/releases/download/v2.0/Setup.exe', 'windows'), true);
  assert.equal(isDirectDownloadAssetUrl('https://github.com/org/repo/releases', 'android'), false);
  assert.equal(isDirectDownloadAssetUrl('/api/releases/manifest/android', 'android'), false);
  assert.equal(isDirectDownloadAssetUrl('https://example.com/Setup.exe', 'android'), false);
  assert.equal(isDirectDownloadAssetUrl('https://example.com/app.apk', 'windows'), false);
});

test('phone-only member login, dynamic leadership builder, multi-appointments, revocation, and RBAC enforcement', async () => {
  await withTempServer(async ({ baseUrl, db }) => {
    // 1. Login as demo CHURCH_ADMIN
    const demoRes = await api(baseUrl, '/api/auth/demo-accounts');
    assert.equal(demoRes.status, 200);
    const adminAcc = demoRes.json.accounts.find((a: any) => a.role === 'CHURCH_ADMIN' && a.churchName.includes('Grace'));
    const memberAcc = demoRes.json.accounts.find((a: any) => a.role === 'MEMBER' && a.churchName.includes('Grace'));
    assert.ok(adminAcc && memberAcc);

    const adminLogin = await api(baseUrl, '/api/auth/demo-role', { method: 'POST', body: { userId: adminAcc.id } });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.json.token;
    assert.ok(adminLogin.json.user.accessProfile);

    const memberLogin = await api(baseUrl, '/api/auth/demo-role', { method: 'POST', body: { userId: memberAcc.id } });
    assert.equal(memberLogin.status, 200);
    const memberToken = memberLogin.json.token;
    assert.equal(memberLogin.json.user.accessProfile.authorizedWorkspaces.length, 0);

    // 2. Verify phone-number login works for a member account (even with empty email)
    const memberRow = db
      .prepare('SELECT id, phone FROM members WHERE id = ?')
      .get(memberLogin.json.user.memberId) as { id: string; phone: string };
    assert.ok(memberRow?.phone, 'Seeded member has a phone number');
    db.prepare('UPDATE users SET password_hash = ?, email = ? WHERE id = ?').run(
      hashPassword('PhoneTestPass!'),
      '',
      memberAcc.id
    );
    const phoneAuth = await api(baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { identifier: memberRow.phone, password: 'PhoneTestPass!' },
    });
    assert.equal(phoneAuth.status, 200, 'Member without email can authenticate using phone number');
    assert.equal(phoneAuth.json.user.id, memberAcc.id);

    // 3. Regular MEMBER cannot create positions or appoint leaders (RBAC)
    const deptsRes = await api(baseUrl, '/api/leadership/overview', { token: adminToken });
    assert.equal(deptsRes.status, 200);
    const firstDept = db.prepare("SELECT id FROM departments WHERE church_id = 'church_grace_accra' ORDER BY name LIMIT 1").get() as { id: string };
    const secondDept = db.prepare("SELECT id FROM departments WHERE church_id = 'church_grace_accra' AND id != ? ORDER BY name LIMIT 1").get(firstDept.id) as { id: string };
    assert.ok(firstDept && secondDept);

    const deniedPos = await api(baseUrl, '/api/leadership/positions', {
      method: 'POST',
      token: memberToken,
      body: { departmentId: firstDept.id, title: 'Unauthorized Role', enabledTools: ['notes'], permissions: ['dept.notes.manage'] },
    });
    assert.equal(deniedPos.status, 403);

    // 4. Admin creates custom position "Youth Media Coordinator" in dept 1 and another in dept 2
    const pos1 = await api(baseUrl, '/api/leadership/positions', {
      method: 'POST',
      token: adminToken,
      body: {
        departmentId: firstDept.id,
        title: 'Youth Media Coordinator',
        description: 'Handles youth media, slides, and event announcements.',
        enabledTools: ['notes', 'events', 'announcements', 'sermons'],
        permissions: ['dept.notes.manage', 'dept.events.manage'],
      },
    });
    assert.equal(pos1.status, 201);

    const pos2 = await api(baseUrl, '/api/leadership/positions', {
      method: 'POST',
      token: adminToken,
      body: {
        departmentId: secondDept.id,
        title: 'Assistant Financial Secretary',
        enabledTools: ['reports', 'budgets', 'finance_summary'],
        permissions: ['dept.finance.view', 'dept.reports.draft'],
      },
    });
    assert.equal(pos2.status, 201);

    // 5. Appoint the same regular MEMBER to BOTH positions (no duplicate accounts)
    const apt1 = await api(baseUrl, '/api/leadership/appointments', {
      method: 'POST',
      token: adminToken,
      body: { departmentId: firstDept.id, positionId: pos1.json.id, memberId: memberRow.id },
    });
    const apt2 = await api(baseUrl, '/api/leadership/appointments', {
      method: 'POST',
      token: adminToken,
      body: { departmentId: secondDept.id, positionId: pos2.json.id, memberId: memberRow.id },
    });
    assert.equal(apt1.status, 201);
    assert.equal(apt2.status, 201);

    // Access profile automatically reflects BOTH workspaces
    const profileRes = await api(baseUrl, '/api/ecosystem/access-profile', { token: memberToken });
    assert.equal(profileRes.status, 200);
    assert.equal(profileRes.json.accessProfile.authorizedWorkspaces.length, 2);
    assert.equal(profileRes.json.accessProfile.interfaceType, 'appointed_member');

    // 6. Revoke first appointment -> immediate workspace removal, second remains
    const revokeRes = await api(baseUrl, `/api/leadership/appointments/${apt1.json.id}/revoke`, {
      method: 'PATCH',
      token: adminToken,
    });
    assert.equal(revokeRes.status, 200);

    const afterRevoke = computeUserAccessProfile(db, {
      id: memberAcc.id,
      fullName: memberAcc.fullName,
      role: 'MEMBER',
      churchId: 'church_grace_accra',
      memberId: memberRow.id,
    });
    assert.equal(afterRevoke.authorizedWorkspaces.length, 1);
    assert.equal(afterRevoke.authorizedWorkspaces[0].positionTitle, 'Assistant Financial Secretary');

    // Audit log recorded creation and revocation
    const auditCount = (db
      .prepare("SELECT COUNT(*) as c FROM audit_logs WHERE church_id = 'church_grace_accra' AND action IN ('LEADERSHIP_APPOINTED', 'LEADERSHIP_REVOKED')")
      .get() as { c: number }).c;
    assert.ok(auditCount >= 3);
  });
});

test('batch attendance check/confirm, duplicate skipping, correction/reversal, and analytics', async () => {
  await withTempServer(async ({ baseUrl, db }) => {
    const demoRes = await api(baseUrl, '/api/auth/demo-accounts');
    const adminAcc = demoRes.json.accounts.find((a: any) => a.role === 'CHURCH_ADMIN' && a.churchName.includes('Grace'));
    const adminLogin = await api(baseUrl, '/api/auth/demo-role', { method: 'POST', body: { userId: adminAcc.id } });
    const token = adminLogin.json.token;

    const members = db
      .prepare("SELECT id FROM members WHERE church_id = 'church_grace_accra' LIMIT 2")
      .all() as { id: string }[];
    assert.equal(members.length, 2);

    const sessionDate = '2026-12-13';
    const batch1 = await api(baseUrl, '/api/attendance/batch', {
      method: 'POST',
      token,
      body: {
        memberIds: members.map((m) => m.id),
        date: sessionDate,
        serviceType: 'Sunday Service',
        attendanceStatus: 'present',
      },
    });
    assert.equal(batch1.status, 201);
    assert.equal(batch1.json.savedCount, 2);
    assert.equal(batch1.json.skippedDuplicates.length, 0);

    // Repeating same batch skips duplicates cleanly
    const batchDup = await api(baseUrl, '/api/attendance/batch', {
      method: 'POST',
      token,
      body: {
        memberIds: members.map((m) => m.id),
        date: sessionDate,
        serviceType: 'Sunday Service',
        attendanceStatus: 'present',
      },
    });
    assert.equal(batchDup.status, 201);
    assert.equal(batchDup.json.savedCount, 0);
    assert.equal(batchDup.json.skippedDuplicates.length, 2);

    // Correct first record to 'late' with audit reason
    const firstAttId = batch1.json.savedIds[0];
    const corr = await api(baseUrl, `/api/attendance/${firstAttId}/correct`, {
      method: 'PATCH',
      token,
      body: { attendanceStatus: 'late', correctionNote: 'Arrived during worship.' },
    });
    assert.equal(corr.status, 200);
    assert.equal(corr.json.attendanceStatus, 'late');
    assert.ok(corr.json.correctedBy);

    // Analytics endpoint returns counts & sessions
    const analytics = await api(baseUrl, '/api/attendance/analytics', { token });
    assert.equal(analytics.status, 200);
    assert.ok(analytics.json.byStatus.late >= 1);
    assert.ok(analytics.json.recentSessions.length >= 1);
  });
});

test('operations hub CRUD, report workflow transitions, and strict cross-church isolation', async () => {
  await withTempServer(async ({ baseUrl, db }) => {
    const demoRes = await api(baseUrl, '/api/auth/demo-accounts');
    const graceAdmin = demoRes.json.accounts.find((a: any) => a.role === 'CHURCH_ADMIN' && a.churchName.includes('Grace'));
    const bethelAdmin = demoRes.json.accounts.find((a: any) => a.role === 'CHURCH_ADMIN' && a.churchName.includes('Bethel'));
    assert.ok(graceAdmin && bethelAdmin);

    const graceLogin = await api(baseUrl, '/api/auth/demo-role', { method: 'POST', body: { userId: graceAdmin.id } });
    const bethelLogin = await api(baseUrl, '/api/auth/demo-role', { method: 'POST', body: { userId: bethelAdmin.id } });
    const graceToken = graceLogin.json.token;
    const bethelToken = bethelLogin.json.token;

    // Create records in Grace Chapel
    const br = await api(baseUrl, '/api/operations/branches', { method: 'POST', token: graceToken, body: { name: 'Tema Campus', code: 'TEMA' } });
    const hh = await api(baseUrl, '/api/operations/households', { method: 'POST', token: graceToken, body: { familyName: 'Mensah Family', phone: '+233200000001' } });
    const vis = await api(baseUrl, '/api/operations/visitors', { method: 'POST', token: graceToken, body: { fullName: 'Abena Osei', phone: '+233200000002' } });
    const bdg = await api(baseUrl, '/api/operations/budgets', { method: 'POST', token: graceToken, body: { fiscalPeriod: '2026', category: 'Media Upgrade', allocatedAmount: 5000 } });
    const ast = await api(baseUrl, '/api/operations/assets', { method: 'POST', token: graceToken, body: { name: 'Wireless Mic Set', quantity: 2, estimatedValue: 1800 } });
    const tsk = await api(baseUrl, '/api/operations/tasks', { method: 'POST', token: graceToken, body: { title: 'Prepare projector slides', priority: 'high' } });

    assert.equal(br.status, 201);
    assert.equal(hh.status, 201);
    assert.equal(vis.status, 201);
    assert.equal(bdg.status, 201);
    assert.equal(ast.status, 201);
    assert.equal(tsk.status, 201);

    // Grace sees them; Bethel CANNOT see Grace's records
    const graceOps = await api(baseUrl, '/api/operations/overview', { token: graceToken });
    const bethelOps = await api(baseUrl, '/api/operations/overview', { token: bethelToken });
    assert.ok(graceOps.json.households.some((h: any) => h.familyName === 'Mensah Family'));
    assert.equal(bethelOps.json.households.some((h: any) => h.familyName === 'Mensah Family'), false);
    assert.equal(bethelOps.json.visitors.some((v: any) => v.fullName === 'Abena Osei'), false);

    // Report workflow transition: draft -> submitted -> approved
    const reportRow = db
      .prepare("SELECT id FROM department_reports WHERE church_id = 'church_grace_accra' LIMIT 1")
      .get() as { id: string };
    assert.ok(reportRow);
    const wfRes = await api(baseUrl, `/api/reports/${reportRow.id}/workflow`, {
      method: 'PATCH',
      token: graceToken,
      body: { status: 'approved', comments: 'Reviewed and approved by pastorate.' },
    });
    assert.equal(wfRes.status, 200);
    assert.equal(wfRes.json.status, 'approved');

    // Public releases endpoint returns honest hasDirectAsset boolean and githubReleasesUrl
    const relRes = await api(baseUrl, '/api/public/releases');
    assert.equal(relRes.status, 200);
    assert.ok(typeof relRes.json.githubReleasesUrl === 'string');
    assert.ok(relRes.json.releases.every((r: any) => typeof r.hasDirectAsset === 'boolean'));
  });
});
