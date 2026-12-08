-- Migration 004: FCM Push Error Tracking & Token Health
ALTER TABLE announcement_deliveries ADD COLUMN error_message TEXT DEFAULT '';
ALTER TABLE push_tokens ADD COLUMN last_error TEXT DEFAULT '';
