import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations } from '../backend/db';
import { seedDatabaseIfEmpty } from '../backend/seed';
import { createApp } from '../backend/app';

const require = createRequire(import.meta.url);
const { createDesktopController } = require('./desktopLifecycle.cjs');

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

async function loginDemoRole(baseUrl: string, userId: string) {
  const res = await fetch(`${baseUrl}/api/auth/demo-role`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId }),
  });
  const data = (await res.json()) as { token: string; user: any; church: any };
  return { status: res.status, ...data };
}

describe('Phase 3: Windows packaged embedded backend, persistence, sync queue & IPC', () => {
  it('serves built React SPA over loopback HTTP (fixing file:// API calls) with strict loopback CORS', async () => {
    const bundlePath = path.resolve(process.cwd(), 'windows/backend-dist/desktop-backend.cjs');
    const appDistPath = path.resolve(process.cwd(), 'windows/app-dist');
    assert.equal(fs.existsSync(bundlePath), true, 'Expected compiled windows/backend-dist/desktop-backend.cjs');
    assert.equal(fs.existsSync(path.join(appDistPath, 'index.html')), true, 'Expected built windows/app-dist/index.html');

    const userDataDir = makeTempDir('ecclesia-win-spa-');
    const controller = createDesktopController({
      userDataDir,
      backendBundlePath: bundlePath,
      appDistDir: appDistPath,
      healthIntervalMs: 0,
    });

    const status = await controller.start();
    try {
      assert.equal(status.running, true);
      assert.match(status.baseUrl, /^http:\/\/127\.0\.0\.1:\d+$/);
      assert.equal(fs.existsSync(status.dbFilePath), true);

      const indexResp = await fetch(`${status.baseUrl}/`);
      assert.equal(indexResp.status, 200);
      const html = await indexResp.text();
      assert.match(html, /<div id="root"><\/div>/);

      const healthResp = await fetch(`${status.baseUrl}/api/health`);
      assert.equal(healthResp.status, 200);

      const desktopStatusResp = await fetch(`${status.baseUrl}/api/desktop/status`);
      const desktopStatus = await desktopStatusResp.json() as any;
      assert.equal(desktopStatus.mode, 'embedded_local');
      assert.equal(desktopStatus.port, status.port);

      // Strict CORS: allow loopback origin, block untrusted third-party web origins
      const loopbackCors = await fetch(`${status.baseUrl}/api/health`, {
        headers: { Origin: status.baseUrl },
      });
      assert.equal(loopbackCors.headers.get('access-control-allow-origin'), status.baseUrl);

      const externalCors = await fetch(`${status.baseUrl}/api/health`, {
        headers: { Origin: 'https://evil.example.com' },
      });
      assert.equal(externalCors.headers.get('access-control-allow-origin'), null);
    } finally {
      await controller.stop();
    }
  });

  it('persists SQLite members, attendance, finances, secretary notes & sync queue across restarts', async () => {
    const userDataDir = makeTempDir('ecclesia-win-persist-');
    const controller1 = createDesktopController({ userDataDir, healthIntervalMs: 0 });
    const s1 = await controller1.start();

    let createdMemberId = '';
    const customEmail = 'desktop.admin@example.org';
    const customPass = 'StrongDesktopPass!2026';
    try {
      // Test real onboarding registration + password auth on embedded desktop backend
      const regRes = await fetch(`${s1.baseUrl}/api/churches/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Desktop Heritage Chapel',
          contactNumber: '+233244556677',
          location: 'Takoradi',
          region: 'Western',
          district: 'Sekondi-Takoradi',
          country: 'Ghana',
          pastorName: 'Rev. Samuel Mensah',
          adminName: 'Abena Desktop Admin',
          adminEmail: customEmail,
          adminPassword: customPass,
        }),
      });
      assert.equal(regRes.status, 201);
      const regJson = (await regRes.json()) as any;
      const authHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regJson.token}`,
      };

      const memRes = await fetch(`${s1.baseUrl}/api/members`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          fullName: 'Abena Persistent Member',
          phone: '+233244998877',
          membershipNumber: 'DHC-PERSIST-001',
          gender: 'Female',
          community: 'Takoradi Central',
          residentialAddress: 'Plot 12 Market Circle',
        }),
      });
      assert.equal(memRes.status, 201);
      const memJson = (await memRes.json()) as any;
      createdMemberId = memJson.member.id;

      const attRes = await fetch(`${s1.baseUrl}/api/attendance`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          memberId: createdMemberId,
          memberName: 'Abena Persistent Member',
          membershipNumber: 'DHC-PERSIST-001',
          date: '2026-12-06',
          serviceType: 'Sunday Service',
          arrivalTime: '08:45',
          method: 'Manual',
        }),
      });
      assert.equal(attRes.status, 201);

      const wsInitial = (await (await fetch(`${s1.baseUrl}/api/workspace`, { headers: authHeaders })).json()) as any;
      const incomeCat = wsInitial.categories.find((c: any) => c.kind === 'income');
      assert.ok(incomeCat, 'Expected seeded default income category for new church');

      const txRes = await fetch(`${s1.baseUrl}/api/finance/transactions`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          kind: 'income',
          categoryId: incomeCat.id,
          categoryName: incomeCat.name,
          amount: 450,
          date: '2026-12-06',
          paymentMethod: 'Cash',
          description: 'Thanksgiving Offering Persist Test',
        }),
      });
      assert.equal(txRes.status, 201);

      const noteRes = await fetch(`${s1.baseUrl}/api/secretary/notes`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          folder: 'Leadership Meetings',
          title: 'Windows Restart Survival Note',
          content: 'Persisted safely in church_ecosystem_local.db.',
        }),
      });
      assert.equal(noteRes.status, 201);

      // Persist an offline queue mutation directly into SQLite desktop_sync_queue
      const qRes = await fetch(`${s1.baseUrl}/api/desktop/sync-queue`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          item: {
            id: 'sq_persist_01',
            churchId: regJson.user.churchId,
            entityType: 'secretary_note',
            entityId: 'note_queued_01',
            operation: 'upsert',
            payload: { id: 'note_queued_01', title: 'Queued Note', content: 'Offline queued content' },
            version: 1,
            queuedAt: new Date().toISOString(),
            status: 'pending',
          },
        }),
      });
      assert.equal(qRes.status, 201);
    } finally {
      await controller1.stop();
    }

    // Boot a brand-new controller against the SAME userDataDir (simulating desktop app restart)
    const controller2 = createDesktopController({ userDataDir, healthIntervalMs: 0 });
    const s2 = await controller2.start();
    try {
      const loginResp = await fetch(`${s2.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: customEmail, password: customPass }),
      });
      assert.equal(loginResp.status, 200);
      const admin2 = (await loginResp.json()) as any;
      const authHeaders2 = { Authorization: `Bearer ${admin2.token}` };

      const wsResp = await fetch(`${s2.baseUrl}/api/workspace`, { headers: authHeaders2 });
      const ws = (await wsResp.json()) as any;
      assert.equal(ws.members.some((m: any) => m.id === createdMemberId && m.fullName === 'Abena Persistent Member'), true);
      assert.equal(ws.attendance.some((a: any) => a.memberId === createdMemberId), true);
      assert.equal(ws.transactions.some((t: any) => t.description === 'Thanksgiving Offering Persist Test' && t.amount === 450), true);
      assert.equal(ws.secretaryNotes.some((n: any) => n.title === 'Windows Restart Survival Note'), true);

      const qResp2 = await fetch(`${s2.baseUrl}/api/desktop/sync-queue`, { headers: authHeaders2 });
      const qJson2 = (await qResp2.json()) as any;
      assert.equal(qJson2.items.some((q: any) => q.id === 'sq_persist_01'), true);
    } finally {
      await controller2.stop();
    }
  });

  it('pushes SQLite sync queue to configurable central server and preserves conflicts without overwriting newer server records', async () => {
    // 1. Spin up an isolated Remote Central Server Express instance
    const remoteDir = makeTempDir('ecclesia-remote-srv-');
    const remoteDb = new DatabaseSync(path.join(remoteDir, 'remote.db'));
    remoteDb.exec('PRAGMA foreign_keys = ON;');
    runMigrations(remoteDb);
    seedDatabaseIfEmpty(remoteDb);
    const remoteKey = crypto.randomBytes(32).toString('hex');
    const remoteApp = createApp({ db: remoteDb, sessionSigningKey: remoteKey, backupDir: path.join(remoteDir, 'backups') });
    const remoteServer = http.createServer(remoteApp);
    await new Promise<void>((resolve) => remoteServer.listen(0, '127.0.0.1', () => resolve()));
    const remotePort = (remoteServer.address() as any).port;
    const remoteUrl = `http://127.0.0.1:${remotePort}`;

    // 2. Spin up local Windows Desktop Controller
    const desktopDir = makeTempDir('ecclesia-win-remote-sync-');
    const controller = createDesktopController({ userDataDir: desktopDir, healthIntervalMs: 0 });
    const status = await controller.start();

    try {
      const localAdmin = await loginDemoRole(status.baseUrl, 'usr_admin');
      const remoteAdmin = await loginDemoRole(remoteUrl, 'usr_admin');
      const secretary = await loginDemoRole(status.baseUrl, 'usr_secretary');

      const localAdminHeaders = { 'Content-Type': 'application/json', Authorization: `Bearer ${localAdmin.token}` };

      // Non-admin RBAC enforcement on remote config
      const forbiddenCfg = await fetch(`${status.baseUrl}/api/desktop/remote-config`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secretary.token}` },
        body: JSON.stringify({ remoteServerUrl: remoteUrl }),
      });
      assert.equal(forbiddenCfg.status, 403);

      // Invalid URL scheme rejected
      const badCfg = await fetch(`${status.baseUrl}/api/desktop/remote-config`, {
        method: 'PUT',
        headers: localAdminHeaders,
        body: JSON.stringify({ remoteServerUrl: 'file:///C:/windows/system32' }),
      });
      assert.equal(badCfg.status, 400);

      // Save valid remote central server URL & verify health probe
      const goodCfg = await fetch(`${status.baseUrl}/api/desktop/remote-config`, {
        method: 'PUT',
        headers: localAdminHeaders,
        body: JSON.stringify({ remoteServerUrl: remoteUrl }),
      });
      assert.equal(goodCfg.status, 200);

      const healthProbe = await fetch(`${status.baseUrl}/api/desktop/remote-health`, { headers: localAdminHeaders });
      const healthData = await healthProbe.json() as any;
      assert.equal(healthData.reachable, true);

      // Bump mem_001 on Remote Server to version 2 ("Grace Remote Newer")
      const remoteMemUpdate = await fetch(`${remoteUrl}/api/members/mem_001`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${remoteAdmin.token}` },
        body: JSON.stringify({ fullName: 'Grace Remote Newer' }),
      });
      assert.equal(remoteMemUpdate.status, 200);

      // Queue 1 brand-new note AND 1 stale member edit (baseVersion: 1) in Desktop SQLite sync queue
      await fetch(`${status.baseUrl}/api/desktop/sync-queue`, {
        method: 'POST',
        headers: localAdminHeaders,
        body: JSON.stringify({
          items: [
            {
              id: 'sq_sync_ok',
              churchId: localAdmin.user.churchId,
              entityType: 'secretary_note',
              entityId: 'note_remote_sync_1',
              operation: 'upsert',
              payload: {
                id: 'note_remote_sync_1',
                folder: 'General',
                title: 'Synced Desktop Note',
                content: 'Captured offline on Windows laptop',
              },
              version: 1,
              queuedAt: new Date().toISOString(),
              status: 'pending',
            },
            {
              id: 'sq_sync_conflict',
              churchId: localAdmin.user.churchId,
              entityType: 'member',
              entityId: 'mem_001',
              operation: 'update',
              payload: {
                id: 'mem_001',
                fullName: 'Stale Offline Overwrite Attempt',
                baseVersion: 1,
                version: 2,
              },
              version: 2,
              queuedAt: new Date().toISOString(),
              status: 'pending',
            },
          ],
        }),
      });

      // Push queue from Desktop to Remote Server
      const pushRes = await fetch(`${status.baseUrl}/api/desktop/remote-sync`, {
        method: 'POST',
        headers: localAdminHeaders,
        body: JSON.stringify({ remoteToken: remoteAdmin.token }),
      });
      assert.equal(pushRes.status, 200);
      const pushJson = await pushRes.json() as any;

      assert.deepEqual(pushJson.syncedIds, ['sq_sync_ok']);
      assert.equal(pushJson.issues.length, 1);
      assert.equal(pushJson.issues[0].id, 'sq_sync_conflict');
      assert.equal(pushJson.issues[0].status, 'conflict');

      // Remote server received new note AND kept "Grace Remote Newer" un-clobbered!
      const remoteWs = await (await fetch(`${remoteUrl}/api/workspace`, {
        headers: { Authorization: `Bearer ${remoteAdmin.token}` },
      })).json() as any;
      assert.equal(remoteWs.secretaryNotes.some((n: any) => n.id === 'note_remote_sync_1'), true);
      const mem001 = remoteWs.members.find((m: any) => m.id === 'mem_001');
      assert.equal(mem001.fullName, 'Grace Remote Newer');

      // Desktop SQLite sync queue cleared sq_sync_ok and retained sq_sync_conflict flagged as 'conflict'
      const remainingQ = await (await fetch(`${status.baseUrl}/api/desktop/sync-queue`, { headers: localAdminHeaders })).json() as any;
      assert.equal(remainingQ.items.length, 1);
      assert.equal(remainingQ.items[0].id, 'sq_sync_conflict');
      assert.equal(remainingQ.items[0].status, 'conflict');
    } finally {
      await controller.stop();
      await new Promise<void>((resolve) => {
        remoteServer.close(() => resolve());
        remoteServer.closeAllConnections();
      });
      remoteDb.close();
    }
  });

  it('registers Electron IPC handlers cleanly and restarts backend on command', async () => {
    const userDataDir = makeTempDir('ecclesia-win-ipc-');
    const controller = createDesktopController({ userDataDir, healthIntervalMs: 0 });
    await controller.start();

    const handlers = new Map<string, (...args: any[]) => any>();
    const fakeIpcMain = {
      handle(channel: string, fn: (...args: any[]) => any) {
        handlers.set(channel, fn);
      },
    };
    controller.registerIpcHandlers(fakeIpcMain, () => null, '1.0.0');

    try {
      const storageInfo = await handlers.get('app:get-storage-info')!({});
      assert.equal(storageInfo.isElectron, true);
      assert.equal(storageInfo.version, '1.0.0');
      assert.ok(storageInfo.modelsDir.endsWith('whisper-models'));

      const beforeStatus = await handlers.get('backend:get-status')!({});
      assert.equal(beforeStatus.running, true);
      assert.equal(beforeStatus.restartCount, 0);

      const afterRestart = await handlers.get('backend:restart')!({});
      assert.equal(afterRestart.running, true);
      assert.equal(afterRestart.restartCount, 1);

      const whisperList = await handlers.get('whisper:list-models')!({});
      assert.equal(Array.isArray(whisperList.models), true);
      assert.equal(whisperList.models.length, 3);
    } finally {
      await controller.stop();
    }
  });

  it('preserves Windows applicationId, non-destructive uninstall data retention, and CI whisper packaging config', () => {
    const winPkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'windows/package.json'), 'utf8'));
    assert.equal(winPkg.build.appId, 'org.ecclesiaregister.desktop');
    assert.equal(winPkg.build.nsis.deleteAppDataOnUninstall, false);
    assert.equal(winPkg.build.win.artifactName, 'ChurchManagement-Setup-${version}.exe');
    assert.equal(winPkg.build.files.includes('app-dist/**/*'), true);
    assert.equal(winPkg.build.files.includes('backend-dist/**/*'), true);

    const wf = fs.readFileSync(path.resolve(process.cwd(), '.github/workflows/windows-release.yml'), 'utf8');
    assert.match(wf, /build:windows-bundle/);
    assert.match(wf, /whisper-bin-x64\.zip/);
    assert.match(wf, /whisper-cli\.exe/);
  });
});
