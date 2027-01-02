import express, { Request, Response, NextFunction } from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations, safeJsonParse } from '../backend/db';
import { seedDatabaseIfEmpty } from '../backend/seed';
import { resolveSessionSigningKey } from '../backend/sessionKey';
import { createApp } from '../backend/app';
import type { SyncPushItem } from '../backend/syncService';
import type { UserRole } from '../src/types/church';

export interface DesktopConfig {
  remoteServerUrl: string;
  autoSyncOnOnline: boolean;
}

export interface DesktopBackendOptions {
  userDataDir: string;
  appDistDir?: string;
  assetsDir?: string;
  schemaPath?: string;
  port?: number;
  host?: string;
  seedIfEmpty?: boolean;
}

export interface DesktopBackendInstance {
  db: DatabaseSync;
  server: http.Server;
  port: number;
  baseUrl: string;
  dbFilePath: string;
  backupDir: string;
  configPath: string;
  getStatus: () => DesktopBackendStatus;
  stop: () => Promise<void>;
}

export interface DesktopBackendStatus {
  running: boolean;
  baseUrl: string;
  port: number;
  dbFilePath: string;
  backupDir: string;
  startedAt: string;
  remoteServerUrl: string;
  autoSyncOnOnline: boolean;
}

interface AuthedDesktopUser {
  id: string;
  churchId: string | null;
  fullName: string;
  role: UserRole;
}

interface AuthedDesktopRequest extends Request {
  desktopUser?: AuthedDesktopUser;
}

export function validateRemoteServerUrl(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  if (typeof raw !== 'string') {
    throw new Error('Remote server URL must be a string.');
  }
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Remote server URL is not valid.');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Remote server URL must use http:// or https://.');
  }
  return parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname);
}

export function readDesktopConfig(configPath: string): DesktopConfig {
  try {
    if (!fs.existsSync(configPath)) {
      return { remoteServerUrl: '', autoSyncOnOnline: true };
    }
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Partial<DesktopConfig>;
    return {
      remoteServerUrl: raw.remoteServerUrl ? validateRemoteServerUrl(raw.remoteServerUrl) : '',
      autoSyncOnOnline: raw.autoSyncOnOnline !== false,
    };
  } catch {
    return { remoteServerUrl: '', autoSyncOnOnline: true };
  }
}

export function writeDesktopConfig(configPath: string, config: DesktopConfig): DesktopConfig {
  const safeConfig: DesktopConfig = {
    remoteServerUrl: validateRemoteServerUrl(config.remoteServerUrl),
    autoSyncOnOnline: Boolean(config.autoSyncOnOnline),
  };
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(safeConfig, null, 2), 'utf8');
  return safeConfig;
}

export function listDesktopSyncQueue(db: DatabaseSync, churchId: string): SyncPushItem[] {
  const rows = db
    .prepare('SELECT * FROM desktop_sync_queue WHERE church_id = ? ORDER BY queued_at ASC')
    .all(churchId) as any[];
  return rows.map((r) => ({
    id: r.id,
    churchId: r.church_id,
    entityType: r.entity_type,
    entityId: r.entity_id,
    operation: r.operation,
    payload: safeJsonParse(r.payload_json, {}),
    version: Number(r.version || 1),
    queuedAt: r.queued_at,
    status: r.status,
    errorMessage: r.error_message || '',
  })) as any[];
}

export function upsertDesktopSyncQueueItem(db: DatabaseSync, item: any, actorChurchId: string): void {
  if (!item || typeof item !== 'object' || !item.id || !item.entityType || !item.entityId) {
    throw new Error('Invalid sync queue item.');
  }
  if (item.churchId && item.churchId !== actorChurchId) {
    throw new Error('Cross-church sync queue write rejected.');
  }
  db.prepare(`
    INSERT INTO desktop_sync_queue (
      id, church_id, entity_type, entity_id, operation, payload_json, version, queued_at, status, error_message
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      operation = excluded.operation,
      payload_json = excluded.payload_json,
      version = excluded.version,
      queued_at = excluded.queued_at,
      status = excluded.status,
      error_message = excluded.error_message
    WHERE desktop_sync_queue.church_id = excluded.church_id
  `).run(
    String(item.id),
    actorChurchId,
    String(item.entityType),
    String(item.entityId),
    String(item.operation || 'upsert'),
    JSON.stringify(item.payload || {}),
    Number(item.version || 1),
    String(item.queuedAt || new Date().toISOString()),
    String(item.status || 'pending'),
    String(item.errorMessage || '')
  );
}

export function removeDesktopSyncQueueItems(db: DatabaseSync, churchId: string, ids: string[]): number {
  if (!Array.isArray(ids) || ids.length === 0) return 0;
  const stmt = db.prepare('DELETE FROM desktop_sync_queue WHERE id = ? AND church_id = ?');
  let removed = 0;
  for (const id of ids) {
    if (typeof id === 'string' && id) {
      removed += Number(stmt.run(id, churchId).changes || 0);
    }
  }
  return removed;
}

export function markDesktopSyncQueueError(
  db: DatabaseSync,
  churchId: string,
  id: string,
  status: 'error' | 'conflict',
  errorMessage: string
): void {
  db.prepare(`
    UPDATE desktop_sync_queue
    SET status = ?, error_message = ?
    WHERE id = ? AND church_id = ?
  `).run(status, errorMessage.slice(0, 300), id, churchId);
}

export async function pushDesktopQueueToRemote(options: {
  db: DatabaseSync;
  churchId: string;
  remoteServerUrl: string;
  remoteToken: string;
}): Promise<{
  pushed: number;
  syncedIds: string[];
  issues: { id: string; status: string; message?: string }[];
  syncedAt: string;
}> {
  const { db, churchId, remoteServerUrl, remoteToken } = options;
  const normalizedUrl = validateRemoteServerUrl(remoteServerUrl);
  if (!normalizedUrl) {
    throw new Error('No online remote server URL is configured.');
  }
  if (!remoteToken || typeof remoteToken !== 'string') {
    throw new Error('Remote authentication token is required to synchronize with the central server.');
  }
  const items = listDesktopSyncQueue(db, churchId);
  if (items.length === 0) {
    return { pushed: 0, syncedIds: [], issues: [], syncedAt: new Date().toISOString() };
  }

  const res = await fetch(`${normalizedUrl}/api/sync/push`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${remoteToken}`,
    },
    body: JSON.stringify({ items }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    results?: { id: string; status: string; message?: string }[];
    syncedAt?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || `Remote synchronization failed (${res.status}).`);
  }

  const results = Array.isArray(data.results) ? data.results : [];
  const syncedIds = results.filter((r) => r.status === 'synced').map((r) => r.id);
  removeDesktopSyncQueueItems(db, churchId, syncedIds);

  const issues = results.filter((r) => r.status === 'conflict' || r.status === 'error');
  for (const issue of issues) {
    markDesktopSyncQueueError(
      db,
      churchId,
      issue.id,
      issue.status === 'conflict' ? 'conflict' : 'error',
      issue.message || (issue.status === 'conflict' ? 'Server record is newer' : 'Sync error')
    );
  }

  return {
    pushed: items.length,
    syncedIds,
    issues,
    syncedAt: data.syncedAt || new Date().toISOString(),
  };
}

export async function startDesktopBackend(options: DesktopBackendOptions): Promise<DesktopBackendInstance> {
  const userDataDir = path.resolve(options.userDataDir);
  fs.mkdirSync(userDataDir, { recursive: true });

  const dbFilePath = path.join(userDataDir, 'church_ecosystem_local.db');
  const backupDir = path.join(userDataDir, 'backups');
  const configPath = path.join(userDataDir, 'desktop-config.json');
  const keyFilePath = path.join(userDataDir, '.ecclesia-session.key');

  const db = new DatabaseSync(dbFilePath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  runMigrations(db, options.schemaPath);
  if (options.seedIfEmpty !== false) {
    seedDatabaseIfEmpty(db);
  }

  const sessionSigningKey = resolveSessionSigningKey({
    keyFilePath,
    nodeEnv: 'production',
  });

  function verifySignedToken(token: string): boolean {
    const dotIdx = token.lastIndexOf('.');
    if (dotIdx <= 0) return false;
    const rawToken = token.slice(0, dotIdx);
    const sig = token.slice(dotIdx + 1);
    const expected = crypto.createHmac('sha256', sessionSigningKey).update(rawToken).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  function requireLocalAuth(req: AuthedDesktopRequest, res: Response, next: NextFunction): void {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token || !verifySignedToken(token)) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const session = db.prepare('SELECT * FROM sessions WHERE token = ?').get(token) as any;
    if (!session || new Date(session.expires_at).getTime() < Date.now()) {
      res.status(401).json({ error: 'Session expired or invalid.' });
      return;
    }
    const userRow = db.prepare('SELECT id, church_id, full_name, role, status FROM users WHERE id = ?').get(session.user_id) as any;
    if (!userRow || userRow.status !== 'active') {
      res.status(403).json({ error: 'Account is disabled or unavailable.' });
      return;
    }
    req.desktopUser = {
      id: userRow.id,
      churchId: userRow.church_id,
      fullName: userRow.full_name,
      role: userRow.role as UserRole,
    };
    next();
  }

  const rootApp = express();
  const host = options.host || '127.0.0.1';
  const startedAt = new Date().toISOString();

  // Strict CORS allowance only for loopback Electron origin or local file:// fallback (never wildcard on auth endpoints)
  rootApp.use((req, res, next) => {
    const origin = req.headers.origin;
    if (
      origin &&
      (origin === 'null' ||
        origin.startsWith('http://127.0.0.1:') ||
        origin.startsWith('http://localhost:') ||
        origin.startsWith('file://'))
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  rootApp.use(express.json({ limit: '10mb' }));

  // Desktop status & persistent SQLite sync queue endpoints
  rootApp.get('/api/desktop/status', (_req, res) => {
    const cfg = readDesktopConfig(configPath);
    const addr = server.address();
    const activePort = addr && typeof addr !== 'string' ? addr.port : 0;
    res.json({
      running: true,
      mode: 'embedded_local',
      baseUrl: `http://${host}:${activePort}`,
      port: activePort,
      dbFilePath,
      backupDir,
      startedAt,
      remoteServerUrl: cfg.remoteServerUrl,
      autoSyncOnOnline: cfg.autoSyncOnOnline,
    });
  });

  rootApp.put('/api/desktop/remote-config', requireLocalAuth, (req: AuthedDesktopRequest, res) => {
    if (req.desktopUser?.role !== 'CHURCH_ADMIN') {
      res.status(403).json({ error: 'Only a Church Administrator can change remote synchronization settings.' });
      return;
    }
    try {
      const current = readDesktopConfig(configPath);
      const next = writeDesktopConfig(configPath, {
        remoteServerUrl:
          req.body?.remoteServerUrl !== undefined ? req.body.remoteServerUrl : current.remoteServerUrl,
        autoSyncOnOnline:
          req.body?.autoSyncOnOnline !== undefined ? req.body.autoSyncOnOnline : current.autoSyncOnOnline,
      });
      res.json({ ok: true, config: next });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Invalid remote server configuration.' });
    }
  });

  rootApp.get('/api/desktop/remote-health', requireLocalAuth, async (_req, res) => {
    const cfg = readDesktopConfig(configPath);
    if (!cfg.remoteServerUrl) {
      res.json({ configured: false, reachable: false, remoteServerUrl: '' });
      return;
    }
    try {
      const resp = await fetch(`${cfg.remoteServerUrl}/api/health`, {
        signal: AbortSignal.timeout(4000),
      });
      res.json({
        configured: true,
        reachable: resp.ok,
        status: resp.status,
        remoteServerUrl: cfg.remoteServerUrl,
      });
    } catch (err: any) {
      res.json({
        configured: true,
        reachable: false,
        remoteServerUrl: cfg.remoteServerUrl,
        error: err?.message || 'Remote server unreachable.',
      });
    }
  });

  rootApp.get('/api/desktop/sync-queue', requireLocalAuth, (req: AuthedDesktopRequest, res) => {
    const churchId = req.desktopUser?.churchId;
    if (!churchId) {
      res.status(403).json({ error: 'Active church workspace required.' });
      return;
    }
    res.json({ items: listDesktopSyncQueue(db, churchId) });
  });

  rootApp.post('/api/desktop/sync-queue', requireLocalAuth, (req: AuthedDesktopRequest, res) => {
    const churchId = req.desktopUser?.churchId;
    if (!churchId) {
      res.status(403).json({ error: 'Active church workspace required.' });
      return;
    }
    try {
      const items = Array.isArray(req.body?.items) ? req.body.items : req.body?.item ? [req.body.item] : [];
      for (const item of items) {
        upsertDesktopSyncQueueItem(db, item, churchId);
      }
      res.status(201).json({ ok: true, items: listDesktopSyncQueue(db, churchId) });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Failed to persist offline sync item.' });
    }
  });

  rootApp.delete('/api/desktop/sync-queue', requireLocalAuth, (req: AuthedDesktopRequest, res) => {
    const churchId = req.desktopUser?.churchId;
    if (!churchId) {
      res.status(403).json({ error: 'Active church workspace required.' });
      return;
    }
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const removed = removeDesktopSyncQueueItems(db, churchId, ids);
    res.json({ ok: true, removed });
  });

  rootApp.post('/api/desktop/remote-sync', requireLocalAuth, async (req: AuthedDesktopRequest, res) => {
    const churchId = req.desktopUser?.churchId;
    if (!churchId) {
      res.status(403).json({ error: 'Active church workspace required.' });
      return;
    }
    const cfg = readDesktopConfig(configPath);
    const targetUrl = req.body?.remoteServerUrl
      ? validateRemoteServerUrl(req.body.remoteServerUrl)
      : cfg.remoteServerUrl;

    if (!targetUrl) {
      res.status(400).json({ error: 'Configure an Online Central Server URL before pushing to remote.' });
      return;
    }

    try {
      let remoteToken = typeof req.body?.remoteToken === 'string' ? req.body.remoteToken.trim() : '';
      if (!remoteToken && req.body?.email && req.body?.password) {
        const loginResp = await fetch(`${targetUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: req.body.email, password: req.body.password }),
        });
        const loginData = (await loginResp.json().catch(() => ({}))) as { token?: string; error?: string };
        if (!loginResp.ok || !loginData.token) {
          res.status(loginResp.status || 401).json({ error: loginData.error || 'Remote authentication failed.' });
          return;
        }
        remoteToken = loginData.token;
      }
      if (!remoteToken) {
        res.status(400).json({ error: 'Remote credentials or token required to push to online central server.' });
        return;
      }

      const result = await pushDesktopQueueToRemote({
        db,
        churchId,
        remoteServerUrl: targetUrl,
        remoteToken,
      });
      res.json({ ok: true, ...result });
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'Remote sync failed.' });
    }
  });

  // Mount core Ecclesia Express API routes
  const coreApiApp = createApp({ db, sessionSigningKey, backupDir });
  rootApp.use(coreApiApp);

  // Static serving for bundled frontend (fixes file:// API connectivity completely!)
  const resolvedAssetsDir =
    options.assetsDir && fs.existsSync(options.assetsDir)
      ? options.assetsDir
      : options.appDistDir && fs.existsSync(path.join(options.appDistDir, 'src', 'assets'))
      ? path.join(options.appDistDir, 'src', 'assets')
      : undefined;

  if (resolvedAssetsDir) {
    rootApp.use('/src/assets', express.static(resolvedAssetsDir));
  }

  if (options.appDistDir && fs.existsSync(path.join(options.appDistDir, 'index.html'))) {
    const distDir = path.resolve(options.appDistDir);
    rootApp.use(express.static(distDir));
    rootApp.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(rootApp);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to obtain desktop backend HTTP port.');
  }
  const activePort = addr.port;
  const baseUrl = `http://${host}:${activePort}`;

  let stopped = false;
  return {
    db,
    server,
    port: activePort,
    baseUrl,
    dbFilePath,
    backupDir,
    configPath,
    getStatus: () => {
      const cfg = readDesktopConfig(configPath);
      return {
        running: !stopped && server.listening,
        baseUrl,
        port: activePort,
        dbFilePath,
        backupDir,
        startedAt,
        remoteServerUrl: cfg.remoteServerUrl,
        autoSyncOnOnline: cfg.autoSyncOnOnline,
      };
    },
    stop: async () => {
      if (stopped) return;
      stopped = true;
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        // Node fetch may leave keep-alive sockets open; force-close them during app shutdown.
        server.closeAllConnections();
      });
      try {
        db.close();
      } catch {
        // ignore double-close
      }
    },
  };
}
