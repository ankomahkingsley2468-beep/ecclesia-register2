import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runMigrations } from './db';
import { seedDatabaseIfEmpty } from './seed';
import {
  BackupValidationError,
  exportChurchBackup,
  restoreChurchBackup,
} from './backupService';

function createTempDb(): { db: DatabaseSync; cleanup: () => void; backupDir: string } {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecclesia-backup-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const backupDir = path.join(tmpDir, 'backups');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  runMigrations(db);
  seedDatabaseIfEmpty(db);
  return {
    db,
    backupDir,
    cleanup: () => {
      db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

test('backup export and transactional restore recover deleted & mutated church records completely', () => {
  const { db, backupDir, cleanup } = createTempDb();
  try {
    const churchId = 'church_grace_accra';
    const exported = exportChurchBackup(db, churchId);
    const initialMemberCount = exported.backup.members.length;
    const initialTxCount = exported.backup.transactions.length;
    assert.ok(initialMemberCount > 0, 'seeded church should have members');
    assert.ok(initialTxCount > 0, 'seeded church should have transactions');

    // Mutate church state: add a spurious member, modify church name, delete all transactions & attendance
    db.prepare('DELETE FROM financial_transactions WHERE church_id = ?').run(churchId);
    db.prepare('DELETE FROM attendance_records WHERE church_id = ?').run(churchId);
    db.prepare('UPDATE churches SET name = ? WHERE id = ?').run('Corrupted Temp Name', churchId);
    db.prepare('DELETE FROM members WHERE church_id = ? AND id != ?').run(churchId, exported.backup.members[0].id);

    assert.equal(
      (db.prepare('SELECT COUNT(*) as c FROM financial_transactions WHERE church_id = ?').get(churchId) as any).c,
      0
    );

    const result = restoreChurchBackup(db, churchId, exported, { backupDir, confirmOlderOverwrite: true });
    assert.equal(result.ok, true);
    assert.equal(result.counts.members, initialMemberCount);
    assert.equal(result.counts.transactions, initialTxCount);
    assert.ok(fs.existsSync(path.join(backupDir, result.safetyBackupCreated)), 'safety backup file should exist on disk');

    const restoredMembers = db.prepare('SELECT COUNT(*) as c FROM members WHERE church_id = ?').get(churchId) as any;
    const restoredTx = db.prepare('SELECT COUNT(*) as c FROM financial_transactions WHERE church_id = ?').get(churchId) as any;
    const restoredChurch = db.prepare('SELECT name FROM churches WHERE id = ?').get(churchId) as any;

    assert.equal(restoredMembers.c, initialMemberCount);
    assert.equal(restoredTx.c, initialTxCount);
    assert.equal(restoredChurch.name, exported.backup.church!.name);
  } finally {
    cleanup();
  }
});

test('backup restore enforces strict multi-church tenant isolation and never modifies another church', () => {
  const { db, backupDir, cleanup } = createTempDb();
  try {
    const churchA = 'church_grace_accra';
    const churchB = 'church_bethel_kumasi';

    const beforeChurchBMembers = db.prepare('SELECT id, full_name FROM members WHERE church_id = ? ORDER BY id').all(churchB);
    const beforeChurchBTx = db.prepare('SELECT id, amount FROM financial_transactions WHERE church_id = ? ORDER BY id').all(churchB);

    const exportA = exportChurchBackup(db, churchA);
    const exportB = exportChurchBackup(db, churchB);

    // 1. Cross-church archive rejection
    assert.throws(
      () => restoreChurchBackup(db, churchA, exportB, { backupDir }),
      (err: unknown) => err instanceof BackupValidationError && err.statusCode === 400
    );

    // 2. Tampered row carrying churchB inside churchA's archive must be rejected with 403
    const poisonedArchive = structuredClone(exportA.backup);
    poisonedArchive.members[0].church_id = churchB;
    assert.throws(
      () => restoreChurchBackup(db, churchA, { backup: poisonedArchive }, { backupDir, confirmOlderOverwrite: true }),
      (err: unknown) => err instanceof BackupValidationError && err.statusCode === 403
    );

    // 3. Valid restore of Church A leaves Church B completely untouched
    const res = restoreChurchBackup(db, churchA, exportA, { backupDir, confirmOlderOverwrite: true });
    assert.equal(res.ok, true);

    const afterChurchBMembers = db.prepare('SELECT id, full_name FROM members WHERE church_id = ? ORDER BY id').all(churchB);
    const afterChurchBTx = db.prepare('SELECT id, amount FROM financial_transactions WHERE church_id = ? ORDER BY id').all(churchB);
    assert.deepEqual(afterChurchBMembers, beforeChurchBMembers);
    assert.deepEqual(afterChurchBTx, beforeChurchBTx);
  } finally {
    cleanup();
  }
});

test('backup restore rolls back atomically on mid-transaction SQL failure and rejects bad checksums or unconfirmed older backups', () => {
  const { db, backupDir, cleanup } = createTempDb();
  try {
    const churchId = 'church_grace_accra';
    const exportA = exportChurchBackup(db, churchId);

    // 1. Checksum tampering rejection
    assert.throws(
      () => restoreChurchBackup(db, churchId, { backup: exportA.backup, checksum: 'deadbeef' }, { backupDir }),
      (err: unknown) => err instanceof BackupValidationError && err.statusCode === 400
    );

    // 2. Older backup requires explicit confirmation (409)
    db.prepare('UPDATE members SET updated_at = ? WHERE church_id = ?').run('2099-01-01T00:00:00.000Z', churchId);
    assert.throws(
      () => restoreChurchBackup(db, churchId, exportA, { backupDir }),
      (err: unknown) => err instanceof BackupValidationError && err.statusCode === 409 && err.requiresConfirmation === true
    );

    // 3. Atomic rollback on constraint violation mid-restore (transactions referencing non-existent category_id)
    const countBefore = (db.prepare('SELECT COUNT(*) as c FROM members WHERE church_id = ?').get(churchId) as any).c;
    const txCountBefore = (db.prepare('SELECT COUNT(*) as c FROM financial_transactions WHERE church_id = ?').get(churchId) as any).c;

    const brokenArchive = structuredClone(exportA.backup);
    brokenArchive.transactions[0].category_id = 'nonexistent_category_fk';

    assert.throws(() => {
      restoreChurchBackup(db, churchId, { backup: brokenArchive }, { backupDir, confirmOlderOverwrite: true });
    });

    // Verify all tables were rolled back cleanly (members and transactions were NOT deleted!)
    const countAfter = (db.prepare('SELECT COUNT(*) as c FROM members WHERE church_id = ?').get(churchId) as any).c;
    const txCountAfter = (db.prepare('SELECT COUNT(*) as c FROM financial_transactions WHERE church_id = ?').get(churchId) as any).c;
    assert.equal(countAfter, countBefore);
    assert.equal(txCountAfter, txCountBefore);
  } finally {
    cleanup();
  }
});
