-- Migration 003: Automatic Church Announcements, Targeting, Push Tokens & Delivery Tracking
ALTER TABLE announcements ADD COLUMN target_group TEXT DEFAULT '';
ALTER TABLE announcements ADD COLUMN target_member_ids_json TEXT NOT NULL DEFAULT '[]';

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
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_push_tokens_unique
  ON push_tokens(user_id, fcm_token);
CREATE INDEX IF NOT EXISTS idx_push_tokens_church
  ON push_tokens(church_id, is_active);
