// Field and log storage on the phone. Works offline; nothing leaves the device.
const KEY = 'mm.state.v1';

const blank = () => ({ fields: [], activeId: null });

export function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    return s && Array.isArray(s.fields) ? s : blank();
  } catch { return blank(); }
}

export function save(state) {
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
