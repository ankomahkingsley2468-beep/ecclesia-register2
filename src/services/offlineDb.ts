import type { SyncQueueItem } from '../types/church';

const DB_NAME = 'ecclesia_offline_db';
const DB_VERSION = 1;
const STORE_CACHE = 'workspace_cache';
const STORE_QUEUE = 'sync_queue';
const STORE_META = 'meta';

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
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback to localStorage if IndexedDB blocked
    try {
      localStorage.setItem(`ecclesia_cache_${key}`, JSON.stringify(data));
    } catch {
      // Ignore quota errors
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

export async function enqueueSyncMutation(item: SyncQueueItem): Promise<void> {
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_QUEUE, 'readwrite');
      tx.objectStore(STORE_QUEUE).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const current = await getSyncQueue();
    const filtered = current.filter((x) => x.id !== item.id);
    localStorage.setItem('ecclesia_sync_queue', JSON.stringify([...filtered, item]));
  }
}

export async function getSyncQueue(churchId?: string): Promise<SyncQueueItem[]> {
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
    const current = await getSyncQueue();
    localStorage.setItem('ecclesia_sync_queue', JSON.stringify(current.filter((x) => !ids.includes(x.id))));
  }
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
