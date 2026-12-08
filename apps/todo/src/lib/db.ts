/** A small promise wrapper around IndexedDB: where everything lives on the device. */

const NAME = 'muvance-todo';
const VERSION = 1;
export type StoreName = 'boards' | 'items' | 'outbox' | 'meta';

let opening: Promise<IDBDatabase> | undefined;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('boards'))
        db.createObjectStore('boards', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('items')) db.createObjectStore('items', { keyPath: 'id' });
      // Things changed here that the server hasn't got yet: { key: 'item:<id>' }.
      if (!db.objectStoreNames.contains('outbox'))
        db.createObjectStore('outbox', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return opening;
}

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

export const idb = {
  async all<T>(store: StoreName): Promise<T[]> {
    const db = await open();
    return new Promise((resolve, reject) => {
      const req = db.transaction(store).objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result as T[]);
      req.onerror = () => reject(req.error);
    });
  },

  async get<T>(store: StoreName, key: string): Promise<T | undefined> {
    const db = await open();
    return new Promise((resolve, reject) => {
      const req = db.transaction(store).objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
  },

  /** Puts and deletes in one go: `put` values carry their own key, except in `meta`. */
  async write(
    ops: Array<
      | { store: StoreName; put: unknown; key?: string }
      | { store: StoreName; del: string }
      | { store: StoreName; clear: true }
    >,
  ) {
    if (!ops.length) return;
    const db = await open();
    const stores = [...new Set(ops.map((o) => o.store))];
    const tx = db.transaction(stores, 'readwrite');
    for (const op of ops) {
      const s = tx.objectStore(op.store);
      if ('clear' in op) s.clear();
      else if ('del' in op) s.delete(op.del);
      else if (op.key !== undefined) s.put(op.put, op.key);
      else s.put(op.put);
    }
    await done(tx);
  },
};
