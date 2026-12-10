import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations } from './db';
import { seedDatabaseIfEmpty } from './seed';
import { processSyncPushBatch, type SyncActor } from './syncService';

function setupTestDb() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecclesia-sync-test-'));
  const db = new DatabaseSync(path.join(tmpDir, 'sync.db'));
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  runMigrations(db);
  seedDatabaseIfEmpty(db);
  return {
    db,
    cleanup: () => {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

test('syncService applies offline member updates when baseVersion matches and flags conflicts when server is newer', async () => {
  const { db, cleanup } = setupTestDb();
  const prevSa = process.env.FCM_SERVICE_ACCOUNT;
  delete process.env.FCM_SERVICE_ACCOUNT;
  try {
    const admin: SyncActor = {
      id: 'usr_admin',
      churchId: 'church_grace_accra',
      fullName: 'Grace Admin',
      role: 'CHURCH_ADMIN',
      memberId: null,
    };

    const existing = db.prepare('SELECT * FROM members WHERE church_id = ? LIMIT 1').get('church_grace_accra') as any;
    assert.ok(existing);
    assert.equal(existing.version, 1);

    // 1. Valid offline update from v1 -> v2
    const okRes = await processSyncPushBatch(db, admin, [
      {
        id: 'sq_upd_1',
        churchId: 'church_grace_accra',
        entityType: 'member',
        entityId: existing.id,
        operation: 'update',
        version: 2,
        payload: {
          ...existing,
          fullName: 'Updated Offline Name',
          community: 'East Legon',
          baseVersion: 1,
          version: 2,
        },
      },
    ]);
    assert.equal(okRes.results[0].status, 'synced');

    const afterUpdate = db.prepare('SELECT full_name, community, version FROM members WHERE id = ?').get(existing.id) as any;
    assert.equal(afterUpdate.full_name, 'Updated Offline Name');
    assert.equal(afterUpdate.community, 'East Legon');
    assert.equal(afterUpdate.version, 2);

    // 2. Stale offline update still basing on v1 must return 'conflict' without clobbering v2
    const conflictRes = await processSyncPushBatch(db, admin, [
      {
        id: 'sq_upd_stale',
        churchId: 'church_grace_accra',
        entityType: 'member',
        entityId: existing.id,
        operation: 'update',
        version: 2,
        payload: {
          fullName: 'Stale Overwrite Attempt',
          baseVersion: 1,
          version: 2,
        },
      },
    ]);
    assert.equal(conflictRes.results[0].status, 'conflict');
    const afterConflict = db.prepare('SELECT full_name, version FROM members WHERE id = ?').get(existing.id) as any;
    assert.equal(afterConflict.full_name, 'Updated Offline Name');
    assert.equal(afterConflict.version, 2);
  } finally {
    if (prevSa !== undefined) process.env.FCM_SERVICE_ACCOUNT = prevSa;
    cleanup();
  }
});

test('syncService enforces cross-church isolation, role permissions, and supports offline note deletion & Bible study sync', async () => {
  const { db, cleanup } = setupTestDb();
  try {
    const secretary: SyncActor = {
      id: 'usr_secretary',
      churchId: 'church_grace_accra',
      fullName: 'Grace Secretary',
      role: 'SECRETARY',
      memberId: null,
    };

    const existingNote = db.prepare('SELECT id FROM secretary_notes WHERE church_id = ? LIMIT 1').get('church_grace_accra') as any;
    assert.ok(existingNote);

    const res = await processSyncPushBatch(db, secretary, [
      // Cross-church attack must fail
      {
        id: 'sq_cross',
        churchId: 'church_bethel_kumasi',
        entityType: 'secretary_note',
        entityId: 'note_hack',
        operation: 'upsert',
        payload: { id: 'note_hack', title: 'X' },
      },
      // Unauthorized role trying to sync member must fail
      {
        id: 'sq_unauth_member',
        churchId: 'church_grace_accra',
        entityType: 'member',
        entityId: 'mem_x',
        operation: 'upsert',
        payload: { id: 'mem_x', membershipNumber: 'X-1', fullName: 'X', phone: '0240000000' },
      },
      // Secretary deleting a note offline
      {
        id: 'sq_note_del',
        churchId: 'church_grace_accra',
        entityType: 'secretary_note',
        entityId: existingNote.id,
        operation: 'delete',
      },
      // Offline Bible bookmark + note
      {
        id: 'sq_bm_1',
        churchId: 'church_grace_accra',
        entityType: 'bible_bookmark',
        entityId: 'bm_offline_1',
        operation: 'upsert',
        payload: { id: 'bm_offline_1', translation: 'KJV', book: 'Psalms', chapter: 23, verse: 1, verseText: 'The LORD is my shepherd', highlightColor: 'amber' },
      },
      {
        id: 'sq_bn_1',
        churchId: 'church_grace_accra',
        entityType: 'bible_note',
        entityId: 'bn_offline_1',
        operation: 'upsert',
        payload: { id: 'bn_offline_1', translation: 'KJV', book: 'Psalms', chapter: 23, verse: 1, noteText: 'Sunday meditation note' },
      },
    ]);

    assert.equal(res.results[0].status, 'error');
    assert.equal(res.results[1].status, 'error');
    assert.equal(res.results[2].status, 'synced');
    assert.equal(res.results[3].status, 'synced');
    assert.equal(res.results[4].status, 'synced');

    assert.equal(db.prepare('SELECT id FROM secretary_notes WHERE id = ?').get(existingNote.id), undefined);
    assert.ok(db.prepare('SELECT id FROM bible_bookmarks WHERE id = ?').get('bm_offline_1'));
    assert.ok(db.prepare('SELECT id FROM bible_notes WHERE id = ?').get('bn_offline_1'));
  } finally {
    cleanup();
  }
});

test('syncService supports offline meeting_minute sync and blocks overwriting approved minutes or newer note versions', async () => {
  const { db, cleanup } = setupTestDb();
  try {
    const secretary: SyncActor = {
      id: 'usr_secretary',
      churchId: 'church_grace_accra',
      fullName: 'Grace Secretary',
      role: 'SECRETARY',
      memberId: null,
    };

    const approvedMinute = db
      .prepare("SELECT id, title FROM meeting_minutes WHERE church_id = ? AND approval_status = 'approved' LIMIT 1")
      .get('church_grace_accra') as any;
    const noteRow = db
      .prepare('SELECT id, version, title FROM secretary_notes WHERE church_id = ? LIMIT 1')
      .get('church_grace_accra') as any;

    assert.ok(approvedMinute && noteRow);

    // Server note advances to version + 1
    db.prepare('UPDATE secretary_notes SET version = ?, title = ? WHERE id = ?').run(
      noteRow.version + 2,
      'Newer Server Note Title',
      noteRow.id
    );

    const res = await processSyncPushBatch(db, secretary, [
      {
        id: 'sq_min_new',
        churchId: 'church_grace_accra',
        entityType: 'meeting_minute',
        entityId: 'min_offline_created',
        operation: 'upsert',
        payload: {
          id: 'min_offline_created',
          title: 'Offline Council Draft',
          date: '2026-12-06',
          discussions: 'Reviewed annual outreach goals',
        },
      },
      {
        id: 'sq_min_approved_conflict',
        churchId: 'church_grace_accra',
        entityType: 'meeting_minute',
        entityId: approvedMinute.id,
        operation: 'update',
        payload: {
          id: approvedMinute.id,
          title: 'Tampered Offline Title',
          baseVersion: 1,
        },
      },
      {
        id: 'sq_note_stale_conflict',
        churchId: 'church_grace_accra',
        entityType: 'secretary_note',
        entityId: noteRow.id,
        operation: 'update',
        payload: {
          id: noteRow.id,
          title: 'Stale Offline Note Overwrite',
          baseVersion: noteRow.version,
        },
      },
    ]);

    assert.equal(res.results[0].status, 'synced');
    assert.equal(res.results[1].status, 'conflict');
    assert.equal(res.results[2].status, 'conflict');

    const createdMin = db.prepare('SELECT title, approval_status FROM meeting_minutes WHERE id = ?').get('min_offline_created') as any;
    assert.equal(createdMin.title, 'Offline Council Draft');
    assert.equal(createdMin.approval_status, 'draft');

    const unchangedApproved = db.prepare('SELECT title FROM meeting_minutes WHERE id = ?').get(approvedMinute.id) as any;
    assert.equal(unchangedApproved.title, approvedMinute.title);

    const unchangedNote = db.prepare('SELECT title FROM secretary_notes WHERE id = ?').get(noteRow.id) as any;
    assert.equal(unchangedNote.title, 'Newer Server Note Title');
  } finally {
    cleanup();
  }
});
