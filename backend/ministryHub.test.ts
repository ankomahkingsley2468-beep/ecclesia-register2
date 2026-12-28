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
  cleanup: () => Promise<void>;
}

async function startTestServer(): Promise<TestServerContext> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecclesia-ministry-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const backupDir = path.join(tmpDir, 'backups');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  runMigrations(db);
  seedDatabaseIfEmpty(db);

  const app = createApp({
    db,
    sessionSigningKey: 'ministry-hub-integration-test-signing-key-32b!',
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

async function loginDemo(baseUrl: string, userId: string): Promise<string> {
  const res = await apiJson(baseUrl, '/api/auth/demo-role', {
    method: 'POST',
    body: { userId },
  });
  assert.equal(res.status, 200, `Expected 200 logging in ${userId}, got ${res.status}`);
  return res.data.token;
}

test('Ministry Hub: sermon RBAC and safe media URL enforcement', async () => {
  const ctx = await startTestServer();
  try {
    const adminToken = await loginDemo(ctx.baseUrl, 'usr_admin');
    const pastorToken = await loginDemo(ctx.baseUrl, 'usr_pastor');
    const memberToken = await loginDemo(ctx.baseUrl, 'usr_member');

    const denied = await apiJson(ctx.baseUrl, '/api/ministry/sermons', {
      method: 'POST',
      token: memberToken,
      body: { title: 'Unauthorized Sermon', speaker: 'Member' },
    });
    assert.equal(denied.status, 403);

    const badUrl = await apiJson(ctx.baseUrl, '/api/ministry/sermons', {
      method: 'POST',
      token: pastorToken,
      body: {
        title: 'Unsafe Link Sermon',
        speaker: 'Rev. Boateng',
        mediaUrl: 'javascript:alert(1)',
      },
    });
    assert.equal(badUrl.status, 400);

    const created = await apiJson(ctx.baseUrl, '/api/ministry/sermons', {
      method: 'POST',
      token: pastorToken,
      body: {
        title: 'Walking in Wisdom',
        speaker: 'Rev. Dr. Kwame Boateng',
        series: 'Proverbs',
        scriptureRef: 'Proverbs 3:5-6',
        date: '2026-12-27',
        mediaUrl: 'https://example.org/sermons/walking-in-wisdom',
        summary: 'Trusting God with all your heart.',
      },
    });
    assert.equal(created.status, 201);
    assert.ok(created.data.id);

    const memberOverview = await apiJson(ctx.baseUrl, '/api/ministry/overview', {
      token: memberToken,
    });
    assert.equal(memberOverview.status, 200);
    const savedSermon = memberOverview.data.sermons.find((s: any) => s.id === created.data.id);
    assert.ok(savedSermon);
    assert.equal(savedSermon.title, 'Walking in Wisdom');

    const del = await apiJson(ctx.baseUrl, `/api/ministry/sermons/${created.data.id}`, {
      method: 'DELETE',
      token: adminToken,
    });
    assert.equal(del.status, 200);
  } finally {
    await ctx.cleanup();
  }
});

test('Ministry Hub: confidential & anonymous prayer requests and tenant isolation', async () => {
  const ctx = await startTestServer();
  try {
    const pastorToken = await loginDemo(ctx.baseUrl, 'usr_pastor');
    const secretaryToken = await loginDemo(ctx.baseUrl, 'usr_secretary');
    const memberToken = await loginDemo(ctx.baseUrl, 'usr_member');
    const otherChurchToken = await loginDemo(ctx.baseUrl, 'usr_bethel_admin');

    // Member submits a confidential prayer request
    const confidential = await apiJson(ctx.baseUrl, '/api/ministry/prayer-requests', {
      method: 'POST',
      token: memberToken,
      body: {
        category: 'Family',
        requestText: 'Private family guidance needed',
        isAnonymous: true,
        isConfidential: true,
      },
    });
    assert.equal(confidential.status, 201);
    assert.ok(confidential.data.id);

    // Submitter sees their own confidential request with anonymous name preserved
    const ownOverview = await apiJson(ctx.baseUrl, '/api/ministry/overview', {
      token: memberToken,
    });
    const ownReq = ownOverview.data.prayerRequests.find((p: any) => p.id === confidential.data.id);
    assert.ok(ownReq);
    assert.equal(ownReq.requesterName, 'Anonymous Member');

    // Pastor sees confidential request
    const pastorOverview = await apiJson(ctx.baseUrl, '/api/ministry/overview', {
      token: pastorToken,
    });
    assert.ok(pastorOverview.data.prayerRequests.some((p: any) => p.id === confidential.data.id));

    // Non-pastoral peer (secretary) must NOT see confidential request or increment its count
    const secOverview = await apiJson(ctx.baseUrl, '/api/ministry/overview', {
      token: secretaryToken,
    });
    assert.ok(!secOverview.data.prayerRequests.some((p: any) => p.id === confidential.data.id));

    const blockedPray = await apiJson(
      ctx.baseUrl,
      `/api/ministry/prayer-requests/${confidential.data.id}/pray`,
      { method: 'PATCH', token: secretaryToken }
    );
    assert.equal(blockedPray.status, 403);

    // Other church tenant cannot see or pray on Grace Chapel request
    const crossTenant = await apiJson(ctx.baseUrl, '/api/ministry/overview', {
      token: otherChurchToken,
    });
    assert.ok(!crossTenant.data.prayerRequests.some((p: any) => p.id === confidential.data.id));

    const crossPray = await apiJson(
      ctx.baseUrl,
      `/api/ministry/prayer-requests/${confidential.data.id}/pray`,
      { method: 'PATCH', token: otherChurchToken }
    );
    assert.equal(crossPray.status, 404);

    // Pastor marks answered
    const markAnswered = await apiJson(
      ctx.baseUrl,
      `/api/ministry/prayer-requests/${confidential.data.id}/status`,
      { method: 'PATCH', token: pastorToken, body: { status: 'answered' } }
    );
    assert.equal(markAnswered.status, 200);
    assert.equal(markAnswered.data.status, 'answered');
  } finally {
    await ctx.cleanup();
  }
});

test('Ministry Hub: worship service plans & volunteer assignments tenant isolation', async () => {
  const ctx = await startTestServer();
  try {
    const adminToken = await loginDemo(ctx.baseUrl, 'usr_admin');
    const memberToken = await loginDemo(ctx.baseUrl, 'usr_member');
    const otherChurchToken = await loginDemo(ctx.baseUrl, 'usr_bethel_admin');

    const denied = await apiJson(ctx.baseUrl, '/api/ministry/service-plans', {
      method: 'POST',
      token: memberToken,
      body: { title: 'Unauthorized Plan', serviceDate: '2027-01-03' },
    });
    assert.equal(denied.status, 403);

    const created = await apiJson(ctx.baseUrl, '/api/ministry/service-plans', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'First Sunday Service',
        serviceDate: '2027-01-03',
        serviceTime: '09:00',
        theme: 'New Year Dedication',
        worshipLeader: 'Abena Sarpong',
        orderOfService: [{ id: 'o1', time: '09:00', segment: 'Opening Prayer', leader: 'Rev. Boateng' }],
        volunteers: [{ id: 'v1', role: 'Lead Usher', personName: 'Daniel Osei', department: 'Ushering', confirmed: true }],
      },
    });
    assert.equal(created.status, 201);

    const crossDel = await apiJson(ctx.baseUrl, `/api/ministry/service-plans/${created.data.id}`, {
      method: 'DELETE',
      token: otherChurchToken,
    });
    assert.equal(crossDel.status, 404);
  } finally {
    await ctx.cleanup();
  }
});
