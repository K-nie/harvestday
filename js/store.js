// Field and log storage on the phone. Works offline; nothing leaves the device.
// The state lives in IndexedDB, which holds hundreds of farms and their photos.
// localStorage is the fallback where IndexedDB is unavailable, and the source
// of state saved by builds before IndexedDB was used (copied over once).
import * as IDB from './idb.js';

const KEY = 'mm.state.v1';
let useIdb = false;

const blank = () => ({ fields: [], activeId: null });
const valid = (s) => s && typeof s === 'object' && Array.isArray(s.fields);

export function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return valid(s) ? s : blank();
  } catch { return blank(); }
}

// Resolves to the saved state. Call once at start-up, before save().
export async function init() {
  useIdb = await IDB.available();
  if (!useIdb) return load();
  const s = await IDB.get(KEY);
  if (valid(s)) return s;
  const old = load();
  try { await IDB.set(KEY, old); localStorage.removeItem(KEY); } catch { useIdb = false; }
  return old;
}

// Returns false when the state could not be saved. With IndexedDB the write
// finishes after this returns; onError is called if it then fails.
export function save(state, onError) {
  if (useIdb) {
    IDB.set(KEY, state).catch(() => onError?.());
    return true;
  }
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
  catch { return false; }
}

export const uid = () => Math.random().toString(36).slice(2, 10);

export function demoField(today) {
  // An example field so the app opens in a working state. Clearly named as an example.
  const d = (n) => new Date(Date.parse(today) + n * 864e5).toISOString().slice(0, 10);
  return {
    id: 'demo', name: 'Example field', place: 'Ejura, Ghana', lat: 7.385, lon: -1.356, elev: 230,
    sowing: d(-41), cls: 'unknown', variety: '', seedNote: 'Seed from local market',
    example: true,
    logs: [
      { id: uid(), type: 'emergence', date: d(-35) },
      { id: uid(), type: 'leaves', date: d(-6), value: 9 },
    ],
  };
}
