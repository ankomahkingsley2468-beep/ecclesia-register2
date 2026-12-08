-- Migration 001: Initial Church Register & Core Ecosystem Tables
-- Safe, idempotent migration preserving existing records across upgrades.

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
  qr_payload TEXT NOT NULL,
  history_json TEXT NOT NULL DEFAULT '[]',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(church_id, membership_number)
);
