// Minimal IndexedDB helper with graceful fallback when IndexedDB is unavailable (file://, private mode, Node).
const DB_NAME = 'zhiwei-lab-console'
const DB_VERSION = 1
export const STORES = ['kv', 'experiments', 'folders', 'meta'] as const
export type StoreName = (typeof STORES)[number]

export function idbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null
  } catch {
    return false
  }
}

let dbPromise: Promise<IDBDatabase> | null = null

export function openConsoleDB(): Promise<IDBDatabase> {
  if (!idbAvailable()) return Promise.reject(new Error('IndexedDB unavailable'))
  if (dbPromise) return dbPromise
  const created = new Promise<IDBDatabase>((resolve, reject) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        for (const name of STORES) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error || new Error('IndexedDB open failed'))
      request.onblocked = () => reject(new Error('IndexedDB blocked'))
    } catch (error) {
      reject(error)
    }
  })
  dbPromise = created.catch((error: unknown) => {
    dbPromise = null
    throw error
  })
  return dbPromise
}

async function withStore<T>(
  store: StoreName,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openConsoleDB()
  return new Promise<T>((resolve, reject) => {
    try {
      const tx = db.transaction(store, mode)
      const request = fn(tx.objectStore(store))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error || new Error('IndexedDB request failed'))
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'))
    } catch (error) {
      reject(error)
    }
  })
}

export async function idbGet<T = unknown>(store: StoreName, key: string): Promise<T | undefined> {
  return withStore<T | undefined>(store, 'readonly', (s) => s.get(key) as IDBRequest<T | undefined>)
}

export async function idbPut(store: StoreName, key: string, value: unknown): Promise<void> {
  await withStore(store, 'readwrite', (s) => s.put(value, key))
}

export async function idbDelete(store: StoreName, key: string): Promise<void> {
  await withStore(store, 'readwrite', (s) => s.delete(key))
}

export async function idbGetAll<T = unknown>(store: StoreName): Promise<T[]> {
  return withStore<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>)
}

export async function idbClear(store: StoreName): Promise<void> {
  await withStore(store, 'readwrite', (s) => s.clear())
}

/** Best-effort fire-and-forget write; never throws into callers. */
export function idbPutSafe(store: StoreName, key: string, value: unknown): void {
  if (!idbAvailable()) return
  idbPut(store, key, value).catch(() => {
    /* fallback layer handles durability */
  })
}

export function resetIDBCache() {
  dbPromise = null
}
