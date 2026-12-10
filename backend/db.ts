import Database from 'libsql';
import type { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const CURRENT_DIR =
  typeof __dirname !== 'undefined'
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));

const DB_PATH = process.env.CHURCH_DB_PATH || path.resolve(process.cwd(), 'church_ecosystem.db');
const TURSO_DATABASE_URL = process.env.TURSO_DATABASE_URL?.trim() || '';
const TURSO_AUTH_TOKEN = process.env.TURSO_AUTH_TOKEN?.trim() || '';

if (Boolean(TURSO_DATABASE_URL) !== Boolean(TURSO_AUTH_TOKEN)) {
  throw new Error('TURSO_DATABASE_URL and TURSO_AUTH_TOKEN must both be configured, or both left empty.');
}

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  // libsql preserves the existing synchronous SQLite-style query API while
  // allowing the production server to connect to a durable remote libSQL DB.
  const connection = TURSO_DATABASE_URL
    ? new Database(TURSO_DATABASE_URL, { authToken: TURSO_AUTH_TOKEN } as any)
    : new Database(DB_PATH);

  if (!TURSO_DATABASE_URL) {
    connection.exec('PRAGMA journal_mode = WAL;');
  }
  connection.exec('PRAGMA foreign_keys = ON;');
  dbInstance = connection as unknown as DatabaseSync;
  runMigrations(dbInstance);
  return dbInstance;
}

export function runMigrations(db: DatabaseSync, customSchemaPath?: string): void {
  const candidateSchemas = [
    customSchemaPath,
    path.resolve(process.cwd(), 'database', 'schema.sql'),
    path.resolve(CURRENT_DIR, 'database', 'schema.sql'),
    path.resolve(CURRENT_DIR, '..', 'database', 'schema.sql'),
  ].filter((p): p is string => Boolean(p));
  const schemaPath = candidateSchemas.find((p) => fs.existsSync(p));
  if (schemaPath) {
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    db.exec(schemaSql);
  }

  const applied = db.prepare('SELECT version FROM schema_migrations').all() as { version: number }[];
  const appliedSet = new Set(applied.map((r) => r.version));

  const migrations: { version: number; name: string; up: () => void }[] = [
    {
      version: 1,
      name: '001_initial_baseline',
      up: () => {
        // Core schema created via schema.sql idempotently
      },
    },
    {
      version: 2,
      name: '002_addendum_extensions',
      up: () => {
        const cols = db.prepare("PRAGMA table_info('members')").all() as { name: string }[];
        const colNames = new Set(cols.map((c) => c.name));
        if (!colNames.has('referred_by_member_id')) {
          db.exec("ALTER TABLE members ADD COLUMN referred_by_member_id TEXT DEFAULT ''");
        }
        if (!colNames.has('invitation_id')) {
          db.exec("ALTER TABLE members ADD COLUMN invitation_id TEXT DEFAULT ''");
        }
      },
    },
    {
      version: 3,
      name: '003_announcement_notifications',
      up: () => {
        const annCols = db.prepare("PRAGMA table_info('announcements')").all() as { name: string }[];
        const annColNames = new Set(annCols.map((c) => c.name));
        if (!annColNames.has('target_group')) {
          db.exec("ALTER TABLE announcements ADD COLUMN target_group TEXT DEFAULT ''");
        }
        if (!annColNames.has('target_member_ids_json')) {
          db.exec("ALTER TABLE announcements ADD COLUMN target_member_ids_json TEXT NOT NULL DEFAULT '[]'");
        }
      },
    },
    {
      version: 4,
      name: '004_fcm_delivery_errors',
      up: () => {
        const delCols = db.prepare("PRAGMA table_info('announcement_deliveries')").all() as { name: string }[];
        const delColNames = new Set(delCols.map((c) => c.name));
        if (!delColNames.has('error_message')) {
          db.exec("ALTER TABLE announcement_deliveries ADD COLUMN error_message TEXT DEFAULT ''");
        }
        const tokenCols = db.prepare("PRAGMA table_info('push_tokens')").all() as { name: string }[];
        const tokenColNames = new Set(tokenCols.map((c) => c.name));
        if (!tokenColNames.has('last_error')) {
          db.exec("ALTER TABLE push_tokens ADD COLUMN last_error TEXT DEFAULT ''");
        }
      },
    },
    {
      version: 5,
      name: '005_desktop_sync_queue',
      up: () => {
        db.exec(`
          CREATE TABLE IF NOT EXISTS desktop_sync_queue (
            id TEXT PRIMARY KEY,
            church_id TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL,
            operation TEXT NOT NULL DEFAULT 'upsert',
            payload_json TEXT NOT NULL,
            version INTEGER NOT NULL DEFAULT 1,
            queued_at TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            error_message TEXT DEFAULT ''
          );
          CREATE INDEX IF NOT EXISTS idx_desktop_sync_church_status ON desktop_sync_queue(church_id, status);
        `);
      },
    },
  ];

  const insertMigration = db.prepare(
    'INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
  );

  for (const m of migrations) {
    if (!appliedSet.has(m.version)) {
      m.up();
      insertMigration.run(m.version, m.name, new Date().toISOString());
    }
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function generateSecureToken(bytes = 18): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
