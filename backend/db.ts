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
    {
      version: 6,
      name: '006_ministry_hub',
      up: () => {
        db.exec(`
          CREATE TABLE IF NOT EXISTS sermons (
            id TEXT PRIMARY KEY,
            church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            speaker TEXT NOT NULL,
            series TEXT DEFAULT '',
            scripture_ref TEXT DEFAULT '',
            date TEXT NOT NULL,
            media_url TEXT DEFAULT '',
            summary TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'published',
            created_by TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_sermons_church_date ON sermons(church_id, date);

          CREATE TABLE IF NOT EXISTS prayer_requests (
            id TEXT PRIMARY KEY,
            church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
            requester_name TEXT NOT NULL,
            submitted_by_user_id TEXT DEFAULT '',
            category TEXT NOT NULL DEFAULT 'General',
            request_text TEXT NOT NULL,
            is_anonymous INTEGER NOT NULL DEFAULT 0,
            is_confidential INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'open',
            prayer_count INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_prayer_church_status ON prayer_requests(church_id, status);

          CREATE TABLE IF NOT EXISTS service_plans (
            id TEXT PRIMARY KEY,
            church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            service_date TEXT NOT NULL,
            service_time TEXT DEFAULT '09:00',
            theme TEXT DEFAULT '',
            worship_leader TEXT DEFAULT '',
            order_of_service_json TEXT NOT NULL DEFAULT '[]',
            volunteers_json TEXT NOT NULL DEFAULT '[]',
            notes TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'planned',
            created_by TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_service_plans_church_date ON service_plans(church_id, service_date);
        `);
      },
    },
    {
      version: 7,
      name: '007_ecclesia_2_ecosystem',
      up: () => {
        db.exec(`
          CREATE TABLE IF NOT EXISTS branches (
            id TEXT PRIMARY KEY,
            church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            code TEXT NOT NULL,
            location TEXT DEFAULT '',
            pastor_name TEXT DEFAULT '',
            phone TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'active',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_branches_church ON branches(church_id);

          CREATE TABLE IF NOT EXISTS department_memberships (
            id TEXT PRIMARY KEY,
            church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
            department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
            member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
            role_label TEXT DEFAULT 'Member',
            status TEXT NOT NULL DEFAULT 'active',
            joined_at TEXT NOT NULL,
            UNIQUE(department_id, member_id)
          );
          CREATE INDEX IF NOT EXISTS idx_dept_memberships_church ON department_memberships(church_id, member_id);

          CREATE TABLE IF NOT EXISTS workspace_templates (
            id TEXT PRIMARY KEY,
            slug TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            description TEXT NOT NULL,
            default_tools_json TEXT NOT NULL DEFAULT '[]',
            default_permissions_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL
          );

          CREATE TABLE IF NOT EXISTS leadership_positions (
            id TEXT PRIMARY KEY,
            church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
            department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            description TEXT DEFAULT '',
            responsibilities TEXT DEFAULT '',
            workspace_template_id TEXT DEFAULT '',
            enabled_tools_json TEXT NOT NULL DEFAULT '[]',
            permissions_json TEXT NOT NULL DEFAULT '[]',
            is_custom INTEGER NOT NULL DEFAULT 1,
            created_by_user_id TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_leadership_positions_dept ON leadership_positions(church_id, department_id);

          CREATE TABLE IF NOT EXISTS leadership_appointments (
            id TEXT PRIMARY KEY,
            church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
            department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
            position_id TEXT NOT NULL REFERENCES leadership_positions(id) ON DELETE CASCADE,
            member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
            assigned_by_user_id TEXT NOT NULL,
            assigned_by_name TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'active',
            starts_at TEXT NOT NULL,
            ends_at TEXT DEFAULT '',
            notes TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_appointments_member ON leadership_appointments(church_id, member_id, status);
          CREATE INDEX IF NOT EXISTS idx_appointments_dept ON leadership_appointments(church_id, department_id, status);

          CREATE TABLE IF NOT EXISTS church_tasks (
            id TEXT PRIMARY KEY,
            church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
            department_id TEXT DEFAULT '',
            assigned_member_id TEXT DEFAULT '',
            assigned_member_name TEXT DEFAULT '',
            title TEXT NOT NULL,
            description TEXT DEFAULT '',
            due_date TEXT DEFAULT '',
            priority TEXT NOT NULL DEFAULT 'normal',
            status TEXT NOT NULL DEFAULT 'open',
            created_by_user_id TEXT DEFAULT '',
            created_by_name TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_tasks_church ON church_tasks(church_id, status);

          CREATE TABLE IF NOT EXISTS households (
            id TEXT PRIMARY KEY,
            church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
            family_name TEXT NOT NULL,
            head_member_id TEXT DEFAULT '',
            address TEXT DEFAULT '',
            phone TEXT DEFAULT '',
            notes TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_households_church ON households(church_id);

          CREATE TABLE IF NOT EXISTS household_members (
            id TEXT PRIMARY KEY,
            household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
            church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
            member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
            relationship TEXT NOT NULL DEFAULT 'Member',
            UNIQUE(household_id, member_id)
          );

          CREATE TABLE IF NOT EXISTS visitors (
            id TEXT PRIMARY KEY,
            church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
            full_name TEXT NOT NULL,
            phone TEXT DEFAULT '',
            email TEXT DEFAULT '',
            visit_date TEXT NOT NULL,
            invited_by TEXT DEFAULT '',
            follow_up_owner TEXT DEFAULT '',
            follow_up_status TEXT NOT NULL DEFAULT 'new',
            notes TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_visitors_church ON visitors(church_id, follow_up_status);

          CREATE TABLE IF NOT EXISTS department_budgets (
            id TEXT PRIMARY KEY,
            church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
            department_id TEXT DEFAULT '',
            department_name TEXT DEFAULT 'General Church',
            fiscal_period TEXT NOT NULL,
            category TEXT NOT NULL,
            allocated_amount REAL NOT NULL DEFAULT 0,
            spent_amount REAL NOT NULL DEFAULT 0,
            currency TEXT NOT NULL DEFAULT 'GHS',
            status TEXT NOT NULL DEFAULT 'approved',
            notes TEXT DEFAULT '',
            created_by TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_budgets_church ON department_budgets(church_id, fiscal_period);

          CREATE TABLE IF NOT EXISTS church_assets (
            id TEXT PRIMARY KEY,
            church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            asset_tag TEXT DEFAULT '',
            category TEXT NOT NULL DEFAULT 'Equipment',
            location TEXT DEFAULT '',
            condition TEXT NOT NULL DEFAULT 'Good',
            quantity INTEGER NOT NULL DEFAULT 1,
            estimated_value REAL NOT NULL DEFAULT 0,
            acquired_date TEXT DEFAULT '',
            notes TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_assets_church ON church_assets(church_id);

          CREATE TABLE IF NOT EXISTS member_documents (
            id TEXT PRIMARY KEY,
            church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
            member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
            member_name TEXT DEFAULT '',
            title TEXT NOT NULL,
            doc_type TEXT NOT NULL DEFAULT 'Record',
            file_ref TEXT DEFAULT '',
            uploaded_by TEXT DEFAULT '',
            created_at TEXT NOT NULL
          );
          CREATE INDEX IF NOT EXISTS idx_member_docs_church ON member_documents(church_id, member_id);
        `);

        // Additive columns preserving all existing records
        const memberCols = new Set((db.prepare("PRAGMA table_info('members')").all() as { name: string }[]).map((c) => c.name));
        if (!memberCols.has('branch_id')) {
          db.exec("ALTER TABLE members ADD COLUMN branch_id TEXT DEFAULT ''");
        }

        const attCols = new Set((db.prepare("PRAGMA table_info('attendance_records')").all() as { name: string }[]).map((c) => c.name));
        if (!attCols.has('attendance_status')) {
          db.exec("ALTER TABLE attendance_records ADD COLUMN attendance_status TEXT NOT NULL DEFAULT 'present'");
        }
        if (!attCols.has('corrected_by')) {
          db.exec("ALTER TABLE attendance_records ADD COLUMN corrected_by TEXT DEFAULT ''");
        }
        if (!attCols.has('corrected_at')) {
          db.exec("ALTER TABLE attendance_records ADD COLUMN corrected_at TEXT DEFAULT ''");
        }

        const repCols = new Set((db.prepare("PRAGMA table_info('department_reports')").all() as { name: string }[]).map((c) => c.name));
        if (!repCols.has('report_category')) {
          db.exec("ALTER TABLE department_reports ADD COLUMN report_category TEXT DEFAULT 'Monthly departmental report'");
        }
        if (!repCols.has('financial_summary_json')) {
          db.exec("ALTER TABLE department_reports ADD COLUMN financial_summary_json TEXT NOT NULL DEFAULT '{}'");
        }
        if (!repCols.has('attachment_name')) {
          db.exec("ALTER TABLE department_reports ADD COLUMN attachment_name TEXT DEFAULT ''");
        }

        // Seed reusable workspace templates (idempotent)
        const now = new Date().toISOString();
        const insertTpl = db.prepare(`
          INSERT OR IGNORE INTO workspace_templates (id, slug, name, description, default_tools_json, default_permissions_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        const templates = [
          {
            id: 'tpl_secretary',
            slug: 'secretary',
            name: 'Secretary Workspace',
            description: 'Digital notepad, meeting minutes, department records, report preparation, and document storage.',
            tools: ['notes', 'minutes', 'reports', 'documents'],
            perms: ['dept.notes.manage', 'dept.minutes.manage', 'dept.reports.draft'],
          },
          {
            id: 'tpl_financial_secretary',
            slug: 'financial_secretary',
            name: 'Financial Secretary Workspace',
            description: 'Department income records, expenditure tracking, budget planning, summaries, and financial reports.',
            tools: ['budgets', 'finance_summary', 'reports'],
            perms: ['dept.finance.view', 'dept.budgets.manage', 'dept.reports.draft'],
          },
          {
            id: 'tpl_organizer',
            slug: 'organizer',
            name: 'Organizer Workspace',
            description: 'Event creation, programme scheduling, volunteer assignments, event attendance, and reports.',
            tools: ['events', 'volunteers', 'attendance', 'tasks'],
            perms: ['dept.events.manage', 'dept.attendance.record', 'dept.tasks.manage'],
          },
          {
            id: 'tpl_assistant_leader',
            slug: 'assistant_leader',
            name: 'Assistant Leader Workspace',
            description: 'Department oversight, membership coordination, attendance supervision, reports, and tasks.',
            tools: ['directory', 'attendance', 'reports', 'tasks', 'announcements'],
            perms: ['dept.members.view', 'dept.attendance.record', 'dept.reports.draft', 'dept.tasks.manage'],
          },
          {
            id: 'tpl_prayer_coordinator',
            slug: 'prayer_coordinator',
            name: 'Prayer Coordinator Workspace',
            description: 'Prayer programme planning, schedules, authorized prayer request coordination, and activity reports.',
            tools: ['prayer', 'events', 'reports', 'announcements'],
            perms: ['dept.prayer.coordinate', 'dept.events.manage', 'dept.reports.draft'],
          },
          {
            id: 'tpl_media_comms',
            slug: 'media_communications',
            name: 'Communications & Media Workspace',
            description: 'Announcements, sermon media library, event publicity, and programme coverage planning.',
            tools: ['announcements', 'sermons', 'events', 'tasks'],
            perms: ['dept.announcements.manage', 'dept.sermons.manage', 'dept.events.view'],
          },
        ];
        for (const t of templates) {
          insertTpl.run(t.id, t.slug, t.name, t.description, JSON.stringify(t.tools), JSON.stringify(t.perms), now);
        }

        // Backfill existing member department assignments into department_memberships safely
        const existingMembers = db.prepare("SELECT id, church_id, department_id, date_joined FROM members WHERE department_id IS NOT NULL AND department_id != ''").all() as any[];
        const insertMembership = db.prepare(`
          INSERT OR IGNORE INTO department_memberships (id, church_id, department_id, member_id, role_label, status, joined_at)
          VALUES (?, ?, ?, ?, 'Member', 'active', ?)
        `);
        for (const m of existingMembers) {
          const deptExists = db.prepare('SELECT id FROM departments WHERE id = ? AND church_id = ?').get(m.department_id, m.church_id);
          if (deptExists) {
            insertMembership.run(`dm_${m.department_id}_${m.id}`, m.church_id, m.department_id, m.id, m.date_joined || now.slice(0, 10));
          }
        }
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
