import type { SyncQueueItem } from '../types/church';
import { getAuthToken, resolveApiUrl } from './apiClient';

const DB_NAME = 'ecclesia_offline_db';
const DB_VERSION = 1;
const STORE_CACHE = 'workspace_cache';
const STORE_QUEUE = 'sync_queue';
const STORE_META = 'meta';

function isDesktopSqliteSyncAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.ecclesiaDesktop?.isElectron) &&
    Boolean(getAuthToken())
  );
}

async function desktopSyncFetch(path: string, init: RequestInit = {}): Promise<any | null> {
  if (!isDesktopSqliteSyncAvailable()) return null;
  try {
    const token = getAuthToken();
    const res = await fetch(resolveApiUrl(path), {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  }
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        db.createObjectStore(STORE_CACHE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveWorkspaceCache(key: string, data: unknown): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CACHE, 'readwrite');
      tx.objectStore(STORE_CACHE).put({ key, data, savedAt: new Date().toISOString() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed.'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction was aborted.'));
    });
    return;
  } catch (indexedDbError) {
    // Use localStorage only as an explicit fallback. Never report success if
    // both storage mechanisms fail, because that would risk losing a note.
    try {
      if (typeof localStorage === 'undefined') {
        throw new Error('Local storage is unavailable.');
      }
      localStorage.setItem(`ecclesia_cache_${key}`, JSON.stringify(data));
    } catch (fallbackError) {
      const detail = fallbackError instanceof Error ? fallbackError.message : 'Storage quota or permission error.';
      throw new Error(`Could not save data on this device. IndexedDB and local storage both failed: ${detail}`);
    }
  }
}

export async function loadWorkspaceCache<T>(key: string): Promise<T | null> {
  try {
    const db = await openOfflineDb();
    const row = await new Promise<any>((resolve, reject) => {
      const tx = db.transaction(STORE_CACHE, 'readonly');
      const req = tx.objectStore(STORE_CACHE).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return row ? (row.data as T) : null;
  } catch {
    try {
      const raw = localStorage.getItem(`ecclesia_cache_${key}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }
}

async function readLocalIdbQueue(churchId?: string): Promise<SyncQueueItem[]> {
  try {
    const db = await openOfflineDb();
    const items = await new Promise<SyncQueueItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_QUEUE).getAll();
      req.onsuccess = () => resolve((req.result || []) as SyncQueueItem[]);
      req.onerror = () => reject(req.error);
    });
    return churchId ? items.filter((i) => i.churchId === churchId) : items;
  } catch {
    try {
      const raw = localStorage.getItem('ecclesia_sync_queue');
      const list = raw ? (JSON.parse(raw) as SyncQueueItem[]) : [];
      return churchId ? list.filter((i) => i.churchId === churchId) : list;
    } catch {
      return [];
    }
  }
}


/** Collapse repeated edits to the same Secretary note into one durable queue item.
 * The earliest baseVersion is retained so the server can detect concurrent edits;
 * the newest payload wins, and an existing error remains blocked for review.
 */
export function coalesceSecretaryNoteQueueItems(items: SyncQueueItem[]): SyncQueueItem[] {
  const groups = new Map<string, SyncQueueItem[]>();
  const others: SyncQueueItem[] = [];
  for (const item of items) {
    if (item.entityType !== 'secretary_note' || item.operation === 'delete') {
      others.push(item);
      continue;
    }
    const key = `${item.churchId}:${item.entityId}`;
    groups.set(key, [...(groups.get(key) || []), item]);
  }
  for (const group of groups.values()) {
    const ordered = [...group].sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
    const first = ordered[0];
    const latest = ordered[ordered.length - 1];
    const firstPayload = (first.payload || {}) as Record<string, unknown>;
    const latestPayload = (latest.payload || {}) as Record<string, unknown>;
    const hasError = ordered.find((item) => item.status === 'error');
    others.push({
      ...latest,
      id: first.id,
      queuedAt: first.queuedAt,
      payload: {
        ...latestPayload,
        ...(firstPayload.baseVersion !== undefined ? { baseVersion: firstPayload.baseVersion } : {}),
      },
      status: hasError ? 'error' : 'pending',
      ...(hasError?.errorMessage ? { errorMessage: hasError.errorMessage } : {}),
    });
  }
  return others.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
}

async function persistQueueItem(item: SyncQueueItem): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      tx.objectStore(STORE_QUEUE).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Could not persist sync queue item.'));
    });
  } catch {
    const current = await readLocalIdbQueue();
    localStorage.setItem('ecclesia_sync_queue', JSON.stringify([...current.filter((x) => x.id !== item.id), item]));
  }
  await desktopSyncFetch('/api/desktop/sync-queue', { method: 'POST', body: JSON.stringify({ item }) });
}

export async function enqueueSyncMutation(item: SyncQueueItem): Promise<void> {
  if (item.entityType === 'secretary_note' && item.operation !== 'delete') {
    const existing = (await getSyncQueue(item.churchId)).filter((queued) =>
      queued.entityType === 'secretary_note' && queued.entityId === item.entityId && queued.operation !== 'delete'
    );
    if (existing.length > 0) {
      const merged = coalesceSecretaryNoteQueueItems([...existing, item])[0];
      const obsoleteIds = existing.map((queued) => queued.id).filter((id) => id !== merged.id);
      await removeSyncQueueItems(obsoleteIds);
      await persistQueueItem(merged);
      return;
    }
  }
  await persistQueueItem(item);
}

export async function getSyncQueue(churchId?: string): Promise<SyncQueueItem[]> {
  const localItems = await readLocalIdbQueue(churchId);
  const sqliteData = await desktopSyncFetch('/api/desktop/sync-queue');
  if (!sqliteData || !Array.isArray(sqliteData.items)) {
    return localItems;
  }

  const sqliteItems = (sqliteData.items as SyncQueueItem[]).filter((i) =>
    churchId ? i.churchId === churchId : true
  );
  const byId = new Map<string, SyncQueueItem>();
  for (const item of sqliteItems) byId.set(item.id, item);
  for (const item of localItems) {
    if (!byId.has(item.id)) byId.set(item.id, item);
  }
  const combined = Array.from(byId.values()).sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
  const compacted = coalesceSecretaryNoteQueueItems(combined);
  const compactedIds = new Set(compacted.map((item) => item.id));
  const obsoleteIds = combined.filter((item) => !compactedIds.has(item.id)).map((item) => item.id);
  if (obsoleteIds.length > 0) {
    await removeSyncQueueItems(obsoleteIds);
    const canonicalNotes = compacted.filter((item) => item.entityType === 'secretary_note');
    for (const item of canonicalNotes) await persistQueueItem(item);
  }
  return compacted;
}

export async function removeSyncQueueItems(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      const store = tx.objectStore(STORE_QUEUE);
      for (const id of ids) store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const current = await readLocalIdbQueue();
    localStorage.setItem('ecclesia_sync_queue', JSON.stringify(current.filter((x) => !ids.includes(x.id))));
  }

  await desktopSyncFetch('/api/desktop/sync-queue', {
    method: 'DELETE',
    body: JSON.stringify({ ids }),
  });
}

export async function markSyncItemError(id: string, errorMessage: string): Promise<void> {
  const queue = await getSyncQueue();
  const target = queue.find((q) => q.id === id);
  if (target) {
    await enqueueSyncMutation({ ...target, status: 'error', errorMessage });
  }
}

export async function saveMeta(key: string, value: unknown): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    localStorage.setItem(`ecclesia_meta_${key}`, JSON.stringify(value));
  }
}

export async function loadMeta<T>(key: string): Promise<T | null> {
  try {
    const db = await openOfflineDb();
    const row = await new Promise<any>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return row ? (row.value as T) : null;
  } catch {
    const raw = localStorage.getItem(`ecclesia_meta_${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  }
}
