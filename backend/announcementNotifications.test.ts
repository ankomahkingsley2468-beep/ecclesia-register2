import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations, generateId } from './db';
import { seedDatabaseIfEmpty } from './seed';
import { distributeAnnouncementAndPush, resolveEligibleRecipients } from './announcementService';

function withTempDb(fn: (db: DatabaseSync) => Promise<void> | void): Promise<void> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecclesia-db-'));
  const dbFile = path.join(tmpDir, 'test.db');
  const db = new DatabaseSync(dbFile);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  return Promise.resolve()
    .then(async () => {
      runMigrations(db);
      seedDatabaseIfEmpty(db);
      await fn(db);
    })
    .finally(() => {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });
}

test('migrations preserve existing records and remain idempotent across restarts', async () => {
  await withTempDb((db) => {
    const initialCount = (db.prepare('SELECT COUNT(*) as cnt FROM churches').get() as { cnt: number }).cnt;
    assert.ok(initialCount >= 2, 'Seed creates multiple independent churches');

    // Re-running migrations must not drop or duplicate records
    runMigrations(db);
    const afterCount = (db.prepare('SELECT COUNT(*) as cnt FROM churches').get() as { cnt: number }).cnt;
    assert.equal(afterCount, initialCount);

    const migRows = db.prepare('SELECT version FROM schema_migrations ORDER BY version ASC').all() as { version: number }[];
    assert.deepEqual(migRows.map((r) => r.version), [1, 2, 3, 4, 5, 6, 7]);
  });
});

test('multi-church announcement targeting isolates recipients strictly per church and department', async () => {
  await withTempDb(async (db) => {
    const churches = db.prepare('SELECT id, name FROM churches ORDER BY id ASC').all() as { id: string; name: string }[];
    assert.ok(churches.length >= 2);
    const churchA = churches.find((c) => c.id === 'church_grace_accra') || churches[0];
    const churchB = churches.find((c) => c.id !== churchA.id)!;

    const choirDept = db
      .prepare("SELECT id, name FROM departments WHERE church_id = ? AND type = 'choir' LIMIT 1")
      .get(churchA.id) as { id: string; name: string };
    assert.ok(choirDept);

    const annId = generateId('ann');
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO announcements (
        id, church_id, title, body, priority, target_type, target_department_id, target_group,
        target_member_ids_json, channels_json, delivery_status, scheduled_for, published_at,
        author_name, version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'normal', 'department', ?, '', '[]', '["in_app"]', 'published_in_app', '', ?, 'Pastor Test', 1, ?, ?)
    `).run(annId, churchA.id, 'Choir Rehearsal', 'Saturday 4 PM', choirDept.id, now, now, now);

    const recipients = resolveEligibleRecipients(db, churchA.id, {
      id: annId,
      churchId: churchA.id,
      title: 'Choir Rehearsal',
      body: 'Saturday 4 PM',
      priority: 'normal',
      targetType: 'department',
      targetDepartmentId: choirDept.id,
    });
    assert.ok(recipients.length >= 1);

    const prevSa = process.env.FCM_SERVICE_ACCOUNT;
    delete process.env.FCM_SERVICE_ACCOUNT;
    try {
      const summary = await distributeAnnouncementAndPush(db, churchA.id, {
        id: annId,
        churchId: churchA.id,
        title: 'Choir Rehearsal',
        body: 'Saturday 4 PM',
        priority: 'normal',
        targetType: 'department',
        targetDepartmentId: choirDept.id,
      });

      assert.equal(summary.fcmMode, 'sync_fallback');
      assert.equal(summary.targetedCount, recipients.length);

      // Verify zero Church B deliveries were created
      const churchBDeliveries = db
        .prepare('SELECT COUNT(*) as cnt FROM announcement_deliveries WHERE announcement_id = ? AND church_id = ?')
        .get(annId, churchB.id) as { cnt: number };
      assert.equal(churchBDeliveries.cnt, 0);

      // Re-running delivery backfill/distribution must not create duplicate delivery rows
      await distributeAnnouncementAndPush(
        db,
        churchA.id,
        {
          id: annId,
          churchId: churchA.id,
          title: 'Choir Rehearsal',
          body: 'Saturday 4 PM',
          priority: 'normal',
          targetType: 'department',
          targetDepartmentId: choirDept.id,
        },
        { skipFcm: true }
      );
      const totalDeliveries = db
        .prepare('SELECT COUNT(*) as cnt FROM announcement_deliveries WHERE announcement_id = ?')
        .get(annId) as { cnt: number };
      assert.equal(totalDeliveries.cnt, recipients.length);
    } finally {
      if (prevSa !== undefined) process.env.FCM_SERVICE_ACCOUNT = prevSa;
    }
  });
});

test('push token registration upserts per user/device, isolates churches, and supports deactivation', async () => {
  await withTempDb((db) => {
    const userA = db.prepare("SELECT id, church_id, member_id FROM users WHERE church_id = 'church_grace_accra' LIMIT 1").get() as any;
    const userB = db.prepare("SELECT id, church_id, member_id FROM users WHERE church_id != 'church_grace_accra' AND church_id IS NOT NULL LIMIT 1").get() as any;
    assert.ok(userA && userB);

    const now = new Date().toISOString();
    const upsertStmt = db.prepare(`
      INSERT INTO push_tokens (id, church_id, user_id, member_id, platform, fcm_token, device_label, is_active, last_error, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, '', ?, ?)
      ON CONFLICT(user_id, fcm_token) DO UPDATE SET
        church_id = excluded.church_id,
        device_label = excluded.device_label,
        is_active = 1,
        last_error = '',
        updated_at = excluded.updated_at
    `);

    upsertStmt.run(generateId('fcm'), userA.church_id, userA.id, userA.member_id || '', 'android', 'fcm_tok_alpha_device_1', 'Pixel 7', now, now);
    // Upserting same token updates label without duplicating rows
    upsertStmt.run(generateId('fcm'), userA.church_id, userA.id, userA.member_id || '', 'android', 'fcm_tok_alpha_device_1', 'Pixel 7 Pro', now, now);
    // Church B token remains strictly in Church B scope
    upsertStmt.run(generateId('fcm'), userB.church_id, userB.id, userB.member_id || '', 'web', 'fcm_tok_beta_device_1', 'Chrome', now, now);

    const churchATokens = db.prepare('SELECT device_label, is_active FROM push_tokens WHERE church_id = ? AND is_active = 1').all(userA.church_id) as any[];
    assert.equal(churchATokens.length, 1);
    assert.equal(churchATokens[0].device_label, 'Pixel 7 Pro');

    // Deactivate on logout / unregister
    db.prepare('UPDATE push_tokens SET is_active = 0, updated_at = ? WHERE church_id = ? AND user_id = ? AND fcm_token = ?')
      .run(now, userA.church_id, userA.id, 'fcm_tok_alpha_device_1');
    const activeAfterLogout = db.prepare('SELECT COUNT(*) as cnt FROM push_tokens WHERE church_id = ? AND is_active = 1').get(userA.church_id) as { cnt: number };
    assert.equal(activeAfterLogout.cnt, 0);

    // Church B active token remains untouched
    const churchBActive = db.prepare('SELECT COUNT(*) as cnt FROM push_tokens WHERE church_id = ? AND is_active = 1').get(userB.church_id) as { cnt: number };
    assert.equal(churchBActive.cnt, 1);
  });
});
