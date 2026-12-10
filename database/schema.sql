-- Ecclesia Register: Complete Relational Database Schema (SQLite / PostgreSQL compatible)
-- Includes multi-church isolation, RBAC, offline-first sync metadata, and addendum modules.

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS churches (
  id TEXT PRIMARY KEY,
  church_code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  logo_url TEXT NOT NULL DEFAULT '',
  contact_number TEXT NOT NULL,
  email TEXT DEFAULT '',
  location TEXT NOT NULL,
  region TEXT NOT NULL,
  district TEXT NOT NULL,
  country TEXT NOT NULL,
  denomination TEXT DEFAULT '',
  founding_date TEXT DEFAULT '',
  pastor_name TEXT NOT NULL,
  admin_name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'GHS',
  require_approval_for_invites INTEGER NOT NULL DEFAULT 1,
  welcome_intro TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  church_id TEXT REFERENCES churches(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  phone TEXT DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL,
  assigned_department_id TEXT,
  assigned_department_type TEXT,
  member_id TEXT,
  permissions_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  avatar_url TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_church ON users(church_id);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  church_id TEXT,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  membership_number TEXT NOT NULL,
  full_name TEXT NOT NULL,
  photo_url TEXT DEFAULT '',
  gender TEXT NOT NULL,
  date_of_birth TEXT DEFAULT '',
  phone TEXT NOT NULL,
  email TEXT DEFAULT '',
  residential_address TEXT NOT NULL,
  community TEXT NOT NULL,
  region TEXT NOT NULL,
  emergency_contact TEXT DEFAULT '',
  occupation TEXT DEFAULT '',
  marital_status TEXT DEFAULT 'Single',
  date_joined TEXT NOT NULL,
  baptism_status TEXT NOT NULL DEFAULT 'Not Baptized',
  baptism_date TEXT DEFAULT '',
  department_id TEXT DEFAULT '',
  department_name TEXT DEFAULT '',
  ministry TEXT DEFAULT '',
  membership_category TEXT NOT NULL DEFAULT 'Full Member',
  assigned_leader TEXT DEFAULT '',
  membership_status TEXT NOT NULL DEFAULT 'Active',
  previous_church TEXT DEFAULT '',
  referred_by_member_id TEXT DEFAULT '',
  invitation_id TEXT DEFAULT '',
  qr_payload TEXT NOT NULL,
  history_json TEXT NOT NULL DEFAULT '[]',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(church_id, membership_number)
);

CREATE INDEX IF NOT EXISTS idx_members_church_name ON members(church_id, full_name);
CREATE INDEX IF NOT EXISTS idx_members_church_dept ON members(church_id, department_id);
CREATE INDEX IF NOT EXISTS idx_members_church_status ON members(church_id, membership_status);

CREATE TABLE IF NOT EXISTS member_profile_requests (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  member_name TEXT NOT NULL,
  requested_changes_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  description TEXT DEFAULT '',
  leader_member_id TEXT DEFAULT '',
  leader_name TEXT DEFAULT '',
  assistant_leader_member_id TEXT DEFAULT '',
  assistant_leader_name TEXT DEFAULT '',
  meeting_schedule TEXT DEFAULT '',
  custom_modules_json TEXT NOT NULL DEFAULT '[]',
  permissions_json TEXT NOT NULL DEFAULT '{}',
  reporting_fields_json TEXT NOT NULL DEFAULT '[]',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_departments_church ON departments(church_id);

CREATE TABLE IF NOT EXISTS department_activities (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  activity_type TEXT NOT NULL,
  date TEXT NOT NULL,
  notes TEXT DEFAULT '',
  privacy_level TEXT NOT NULL DEFAULT 'department',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS department_reports (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  department_id TEXT NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  department_name TEXT NOT NULL,
  submitted_by_user_id TEXT NOT NULL,
  submitted_by_name TEXT NOT NULL,
  period_type TEXT NOT NULL,
  period_label TEXT NOT NULL,
  summary TEXT NOT NULL,
  attendance_count INTEGER NOT NULL DEFAULT 0,
  activities_completed TEXT DEFAULT '',
  challenges TEXT DEFAULT '',
  needs TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'submitted',
  reviewer_id TEXT DEFAULT '',
  reviewer_comments TEXT DEFAULT '',
  reviewed_at TEXT DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attendance_records (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  member_name TEXT NOT NULL,
  membership_number TEXT NOT NULL,
  date TEXT NOT NULL,
  service_type TEXT NOT NULL,
  department_id TEXT DEFAULT '',
  event_id TEXT DEFAULT '',
  arrival_time TEXT NOT NULL,
  method TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  is_correction INTEGER NOT NULL DEFAULT 0,
  correction_note TEXT DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_attendance_church_date ON attendance_records(church_id, date);
CREATE INDEX IF NOT EXISTS idx_attendance_dedup ON attendance_records(church_id, member_id, date, service_type, department_id, event_id);

CREATE TABLE IF NOT EXISTS financial_categories (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  code TEXT DEFAULT '',
  is_default INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fin_categories_church ON financial_categories(church_id, kind);

CREATE TABLE IF NOT EXISTS financial_transactions (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  category_id TEXT NOT NULL REFERENCES financial_categories(id),
  category_name TEXT NOT NULL,
  amount REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'GHS',
  date TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  transaction_reference TEXT DEFAULT '',
  payment_status TEXT NOT NULL DEFAULT 'Recorded',
  description TEXT DEFAULT '',
  recording_officer_id TEXT NOT NULL,
  recording_officer_name TEXT NOT NULL,
  attachment_name TEXT DEFAULT '',
  is_corrected INTEGER NOT NULL DEFAULT 0,
  correction_reason TEXT DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fin_tx_church_date ON financial_transactions(church_id, date);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  location TEXT NOT NULL,
  category TEXT NOT NULL,
  responsible_department_id TEXT DEFAULT '',
  responsible_department_name TEXT DEFAULT '',
  expected_participants INTEGER NOT NULL DEFAULT 0,
  registered_member_ids_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'upcoming',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS announcements (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal',
  target_type TEXT NOT NULL DEFAULT 'all',
  target_department_id TEXT DEFAULT '',
  target_group TEXT DEFAULT '',
  target_member_ids_json TEXT NOT NULL DEFAULT '[]',
  channels_json TEXT NOT NULL DEFAULT '["in_app"]',
  delivery_status TEXT NOT NULL DEFAULT 'published_in_app',
  scheduled_for TEXT DEFAULT '',
  published_at TEXT NOT NULL,
  author_name TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS announcement_deliveries (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  announcement_id TEXT NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  recipient_user_id TEXT DEFAULT '',
  recipient_member_id TEXT DEFAULT '',
  recipient_name TEXT NOT NULL,
  delivery_channel TEXT NOT NULL DEFAULT 'in_app_sync',
  delivery_status TEXT NOT NULL DEFAULT 'pending_delivery',
  fcm_message_id TEXT DEFAULT '',
  error_message TEXT DEFAULT '',
  delivered_at TEXT DEFAULT '',
  read_at TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ann_delivery_unique
  ON announcement_deliveries(announcement_id, recipient_user_id, recipient_member_id);
CREATE INDEX IF NOT EXISTS idx_ann_delivery_church_ann
  ON announcement_deliveries(church_id, announcement_id);
CREATE INDEX IF NOT EXISTS idx_ann_delivery_recipient
  ON announcement_deliveries(church_id, recipient_user_id, recipient_member_id);

CREATE TABLE IF NOT EXISTS push_tokens (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  member_id TEXT DEFAULT '',
  platform TEXT NOT NULL DEFAULT 'web',
  fcm_token TEXT NOT NULL,
  device_label TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  last_error TEXT DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_push_tokens_unique
  ON push_tokens(user_id, fcm_token);
CREATE INDEX IF NOT EXISTS idx_push_tokens_church
  ON push_tokens(church_id, is_active);

CREATE TABLE IF NOT EXISTS church_invitations (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  inviting_member_id TEXT NOT NULL,
  inviting_member_name TEXT NOT NULL,
  token TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  usage_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS referral_records (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  invitation_id TEXT NOT NULL REFERENCES church_invitations(id) ON DELETE CASCADE,
  inviting_member_id TEXT NOT NULL,
  inviting_member_name TEXT NOT NULL,
  applicant_name TEXT NOT NULL,
  applicant_phone TEXT NOT NULL,
  applicant_email TEXT DEFAULT '',
  applicant_gender TEXT NOT NULL,
  applicant_community TEXT NOT NULL,
  applicant_address TEXT NOT NULL,
  registered_member_id TEXT DEFAULT '',
  approval_status TEXT NOT NULL DEFAULT 'pending',
  referral_status TEXT NOT NULL DEFAULT 'submitted',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS secretary_notes (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  author_user_id TEXT NOT NULL,
  folder TEXT NOT NULL DEFAULT 'General',
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0,
  linked_meeting_id TEXT DEFAULT '',
  history_json TEXT NOT NULL DEFAULT '[]',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meeting_minutes (
  id TEXT PRIMARY KEY,
  church_id TEXT NOT NULL REFERENCES churches(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  venue TEXT NOT NULL,
  chairperson TEXT NOT NULL,
  secretary_name TEXT NOT NULL,
  attendees_json TEXT NOT NULL DEFAULT '[]',
  agenda TEXT NOT NULL,
  discussions TEXT NOT NULL,
  decisions TEXT NOT NULL,
  action_points_json TEXT NOT NULL DEFAULT '[]',
  approval_status TEXT NOT NULL DEFAULT 'draft',
  approved_by TEXT DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bible_bookmarks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  church_id TEXT NOT NULL,
  translation TEXT NOT NULL,
  book TEXT NOT NULL,
  chapter INTEGER NOT NULL,
  verse INTEGER NOT NULL,
  verse_text TEXT NOT NULL,
  highlight_color TEXT NOT NULL DEFAULT 'amber',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bible_notes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  church_id TEXT NOT NULL,
  translation TEXT NOT NULL,
  book TEXT NOT NULL,
  chapter INTEGER NOT NULL,
  verse INTEGER NOT NULL,
  note_text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_releases (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  version TEXT NOT NULL,
  min_supported_version TEXT NOT NULL,
  release_date TEXT NOT NULL,
  release_notes TEXT NOT NULL,
  download_url TEXT NOT NULL,
  file_name TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  is_verified INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  church_id TEXT,
  actor_user_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_json TEXT DEFAULT '',
  after_json TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_church_time ON audit_logs(church_id, created_at);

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

