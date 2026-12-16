import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { saveWorkspaceCache } from './offlineDb';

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
