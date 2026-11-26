// A tiny key-value store on IndexedDB, which holds far more than localStorage
// (hundreds of farms, visit photos, weather for many places). Every call falls
// back quietly when IndexedDB is missing or blocked (private windows, previews):
// get resolves to undefined and set rejects, so callers can use localStorage instead.
const DB = 'harvestday';
const STORE = 'kv';
let opening = null;

function open() {
  if (opening) return opening;
  opening = new Promise((res, rej) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
      req.onblocked = () => rej(new Error('blocked'));
    } catch (e) { rej(e); }
  });
  opening.catch(() => { opening = null; });
  return opening;
}

function run(mode, fn) {
  return open().then((db) => new Promise((res, rej) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => res(req?.result);
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error || new Error('aborted'));
  }));
}

export const available = () => open().then(() => true, () => false);
export const get = (key) => run('readonly', (s) => s.get(key)).catch(() => undefined);
export const set = (key, val) => run('readwrite', (s) => s.put(val, key));
export const del = (key) => run('readwrite', (s) => s.delete(key)).catch(() => undefined);
