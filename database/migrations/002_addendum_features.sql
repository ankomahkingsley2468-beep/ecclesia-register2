-- Migration 002: Addendum Features (Invitations, Custom Categories, Secretary, Bible, Department Leadership, App Releases)
-- Non-destructive ALTER/CREATE extensions.

ALTER TABLE members ADD COLUMN referred_by_member_id TEXT DEFAULT '';
ALTER TABLE members ADD COLUMN invitation_id TEXT DEFAULT '';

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
