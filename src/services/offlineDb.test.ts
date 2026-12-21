import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { coalesceSecretaryNoteQueueItems, saveWorkspaceCache } from './offlineDb';

const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

afterEach(() => {
  if (originalLocalStorage) {
    Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
  } else {
    Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('saveWorkspaceCache persists workspace data to localStorage when IndexedDB is unavailable', async () => {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      setItem: (key: string, value: string) => values.set(key, value),
      getItem: (key: string) => values.get(key) ?? null,
    },
  });

  const workspace = { secretaryNotes: [{ id: 'note-test', title: 'Meeting notes' }] };
  await saveWorkspaceCache('user_church', workspace);

  assert.deepEqual(JSON.parse(values.get('ecclesia_cache_user_church') || 'null'), workspace);
});

test('saveWorkspaceCache reports a real failure when both local storage paths fail', async () => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      setItem: () => { throw new Error('QuotaExceededError'); },
      getItem: () => null,
    },
  });

  await assert.rejects(
    () => saveWorkspaceCache('user_church', { secretaryNotes: [] }),
    /Could not save data on this device.*QuotaExceededError/
  );
});


test('coalesces repeated offline edits to one secretary note and retains the original base version', () => {
  const items = [
    { id: 'q1', churchId: 'c1', entityType: 'secretary_note', entityId: 'n1', operation: 'upsert', payload: { id: 'n1', title: 'Draft 1', content: 'first', baseVersion: 14 }, version: 15, queuedAt: '2026-12-21T10:00:00.000Z', status: 'pending' },
    { id: 'q2', churchId: 'c1', entityType: 'secretary_note', entityId: 'n1', operation: 'upsert', payload: { id: 'n1', title: 'Draft 2', content: 'second', baseVersion: 15 }, version: 16, queuedAt: '2026-12-21T10:01:00.000Z', status: 'pending' },
    { id: 'q3', churchId: 'c1', entityType: 'secretary_note', entityId: 'n1', operation: 'upsert', payload: { id: 'n1', title: 'Final draft', content: 'latest', baseVersion: 16 }, version: 17, queuedAt: '2026-12-21T10:02:00.000Z', status: 'pending' },
  ] as any;
  const result = coalesceSecretaryNoteQueueItems(items);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'q1');
  assert.equal((result[0].payload as any).content, 'latest');
  assert.equal((result[0].payload as any).baseVersion, 14);
  assert.equal(result[0].version, 17);
});

test('a conflicted secretary note stays blocked after further offline edits', () => {
  const items = [
    { id: 'q1', churchId: 'c1', entityType: 'secretary_note', entityId: 'n1', operation: 'upsert', payload: { id: 'n1', content: 'first', baseVersion: 14 }, version: 15, queuedAt: '2026-12-21T10:00:00.000Z', status: 'error', errorMessage: 'Server secretary note v15 is newer than your offline edit.' },
    { id: 'q2', churchId: 'c1', entityType: 'secretary_note', entityId: 'n1', operation: 'upsert', payload: { id: 'n1', content: 'new local edit', baseVersion: 15 }, version: 16, queuedAt: '2026-12-21T10:01:00.000Z', status: 'pending' },
  ] as any;
  const result = coalesceSecretaryNoteQueueItems(items);
  assert.equal(result.length, 1);
  assert.equal(result[0].status, 'error');
  assert.match(result[0].errorMessage || '', /newer than your offline edit/);
  assert.equal((result[0].payload as any).content, 'new local edit');
  assert.equal((result[0].payload as any).baseVersion, 14);
});
