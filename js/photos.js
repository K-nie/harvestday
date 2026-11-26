// Field photos on the phone: the guided shots, their metadata, and a copy the farmer
// can save or hand to an extension officer. Photos are kept in IndexedDB (a few
// hundred kB each), not in localStorage, which holds only about 5 MB in all.
//
// Nothing here uploads anything. Sharing photos with HarvestDay is opt-in and stays
// closed until HarvestDay is registered with Ghana's Data Protection Commission
// (Data Protection Act, 2012, Act 843); see UPLOAD_OPEN and consent below.

// ---------- the protocol ----------
// Four guided shots from the computer vision study, plus the spot, seed bag and DryCard.
// `from` and `to` give the growth stages at which a shot is worth taking (V = leaf
// stages, R = after flowering); outside them it is still allowed, just not suggested.
export const SHOTS = {
  plant:  { label: 'Whole plant', short: 'Plant', how: 'Stand at your photo spot. Hold the phone upright and fit one whole plant in the outline, from the soil to the top.', from: 'VE', to: 'R6' },
  tassel: { label: 'Top of the plant', short: 'Tassel', how: 'Point the phone up at the top of a plant so the tassel, or where it will come out, fills the outline.', from: 'V10', to: 'R2' },
  ear:    { label: 'Ear and silks', short: 'Silks', how: 'Close up on the ear shoot, where the silks come out. Take one on each of 3 plants along the row.', from: 'V12', to: 'R3', repeat: 3 },
  cob:    { label: 'Broken cob', short: 'Cob', how: 'Break a cob in the middle. Hold the broken end against the back of the seed bag or a plain card, kernels facing the phone.', from: 'R3', to: 'R6' },
};
export const SHOT_ORDER = ['plant', 'tassel', 'ear', 'cob'];
export const OTHER_KINDS = {
  spot: 'Photo spot',
  seedbag: 'Seed bag',
  drycard: 'DryCard',
  legacy: 'Photo',
};
export const kindLabel = (k) => SHOTS[k]?.label || OTHER_KINDS[k] || 'Photo';

// Stage codes to a number so they can be compared: VE 0, V1..V20 1..20, VT 21, R1..R6 22..27.
export function stageRank(code) {
  if (!code || code === 'Planned') return -1;
  if (code === 'VE') return 0;
  if (code === 'VT') return 21;
  const m = /^([VR])(\d+)$/.exec(code);
  if (!m) return -1;
  return m[1] === 'V' ? Math.min(20, +m[2]) : 21 + +m[2];
}
/** The guided shots worth taking at this stage, in walk order. */
export function suggestedShots(stageCode) {
  const r = stageRank(stageCode);
  if (r < 0) return ['plant'];
  return SHOT_ORDER.filter((k) => r >= stageRank(SHOTS[k].from) && r <= stageRank(SHOTS[k].to));
}

// ---------- season label ----------
// Ghana's south (forest and transition, roughly below 8.5°N) has a major season
// (sown about March to July) and a minor one (about August to November). The
// savannah north has one season. Stored with every photo so models can be tested
// separately for each rhythm.
export function seasonOf(lat, sowingIso) {
  const y = +sowingIso.slice(0, 4), m = +sowingIso.slice(5, 7);
  if (!(lat >= 4 && lat <= 11.5)) return { zone: 'other', name: 'season', year: y, label: `${y} season` };
  if (lat >= 8.5) return { zone: 'north', name: 'main', year: y, label: `${y} main season` };
  if (m >= 8 && m <= 11) return { zone: 'south', name: 'minor', year: y, label: `${y} minor season` };
  if (m === 12) return { zone: 'south', name: 'major', year: y + 1, label: `${y + 1} major season (early sowing)` };
  return { zone: 'south', name: 'major', year: y, label: `${y} major season` };
}

// ---------- distance ----------
export function metres(a, b) {
  if (!a || !b) return null;
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}
/** How far from the photo spot, in words, or null when either position is unknown. */
export function spotStatus(spot, here) {
  const d = metres(spot, here);
  if (d == null) return null;
  // phone GPS is good to about 5 to 15 m; never claim more than it can tell
  const slack = Math.max(15, Math.round((spot.acc || 10) + (here.acc || 10)));
  return { d, at: d <= slack, slack };
}

// ---------- metadata ----------
/** Local date and time with the phone's offset: 2027-05-02T07:41:10+00:00 */
export function localStamp(d = new Date()) {
  const off = -d.getTimezoneOffset(), sign = off >= 0 ? '+' : '-', p = (n) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  const local = new Date(d.getTime() + off * 6e4).toISOString().slice(0, 19);
  return `${local}${sign}${p(off / 60)}:${p(off % 60)}`;
}

/**
 * The record kept with each photo. `stageEst` is the engine's estimate on that day,
 * a weak label kept apart from what the farmer confirmed (`answer`).
 */
export function makeMeta({ field, kind, gps = null, est = null, answer = null, appVersion = '', width = 0, height = 0, bytes = 0, now = new Date() }) {
  const takenAt = localStamp(now);
  const date = takenAt.slice(0, 10);
  const spot = field.photoSpot || null;
  const s = spotStatus(spot, gps);
  return {
    id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4),
    fieldId: field.id,
    kind,
    takenAt, date,
    gps: gps ? { lat: +gps.lat.toFixed(6), lon: +gps.lon.toFixed(6), acc: gps.acc != null ? Math.round(gps.acc) : null } : null,
    fromSpot: s ? s.d : null,
    field: { lat: +field.lat, lon: +field.lon, elev: field.elev ?? null, sowing: field.sowing, variety: field.variety || '', cls: field.cls || 'unknown', seedLot: field.seedBag?.lot || null },
    daysAfterSowing: Math.round((Date.parse(date) - Date.parse(field.sowing)) / 864e5),
    season: seasonOf(+field.lat, field.sowing),
    stageEst: est?.stage ? { code: est.stage.code, name: est.stage.name, source: 'engine' } : null,
    answer,
    image: { width, height, bytes, type: 'image/jpeg' },
    app: appVersion,
    share: 'private',   // 'private' until the farmer opts in; 'never' keeps it off any upload
  };
}

// ---------- storage (IndexedDB) ----------
const DB = 'harvestday-photos', STORE = 'photos', VERSION = 1;
let dbP = null;
function db() {
  if (!globalThis.indexedDB) return Promise.reject(new Error('This phone cannot store photos.'));
  dbP ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB, VERSION);
    r.onupgradeneeded = () => {
      const s = r.result.createObjectStore(STORE, { keyPath: 'id' });
      s.createIndex('fieldId', 'fieldId');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => { dbP = null; rej(r.error); };
  });
  return dbP;
}
const tx = async (mode, fn) => {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => res(out?.result ?? out);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('Storage full'));
  });
};

/** Save a photo: meta plus the full image and a small thumbnail (Blobs). */
export async function put(meta, blob, thumb) {
  await tx('readwrite', (s) => s.put({ ...meta, blob, thumb }));
  // ask the browser not to clear photos when space runs low (granted silently or not at all)
  try { await navigator.storage?.persist?.(); } catch { /* not supported */ }
  return meta;
}
export const update = async (id, patch) => {
  const cur = await get(id);
  if (!cur) return null;
  await tx('readwrite', (s) => s.put({ ...cur, ...patch }));
  return { ...cur, ...patch };
};
export const get = (id) => tx('readonly', (s) => s.get(id));
export const remove = (id) => tx('readwrite', (s) => s.delete(id));
/** All photos of a field (or every field), newest first, without the full image. */
export async function list(fieldId) {
  const rows = await tx('readonly', (s) => (fieldId ? s.index('fieldId').getAll(fieldId) : s.getAll()));
  return (rows || []).map(({ blob, ...m }) => ({ ...m, hasImage: !!blob })).sort((a, b) => b.takenAt.localeCompare(a.takenAt));
}
export async function removeField(fieldId) {
  for (const p of await list(fieldId)) await remove(p.id);
}
/** Bytes used by stored photos, for the settings sheet. */
export async function usage() {
  const rows = await tx('readonly', (s) => s.getAll());
  return (rows || []).reduce((n, r) => n + (r.blob?.size || 0) + (r.thumb?.size || 0), 0);
}

// ---------- images ----------
/** Resize to fit `max` px on the long side and re-encode as JPEG. Drops EXIF. */
export function resize(source, max, quality = 0.82) {
  return new Promise((res, rej) => {
    const draw = (img, w0, h0) => {
      const s = Math.min(1, max / Math.max(w0, h0));
      const c = document.createElement('canvas'); c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => (b ? res({ blob: b, width: c.width, height: c.height }) : rej(new Error('Could not make the image'))), 'image/jpeg', quality);
    };
    if (source instanceof HTMLCanvasElement || source instanceof HTMLVideoElement) {
      const w = source.videoWidth || source.width, h = source.videoHeight || source.height;
      return draw(source, w, h);
    }
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(img.src); draw(img, img.naturalWidth, img.naturalHeight); };
    img.onerror = () => rej(new Error('Could not read that photo.'));
    img.src = URL.createObjectURL(source);
  });
}
export const blobToDataUrl = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });

// ---------- consent ----------
// Upload stays closed until registration with the Data Protection Commission is done
// and a server exists. Flip this only together with the consent text below.
export const UPLOAD_OPEN = false;
export const CONSENT_VERSION = '2026-11-draft-1';
export const CONSENT_POINTS = [
  'Your photos help teach HarvestDay to see tassels, silks and ripe cobs, so the dates get better for every farmer.',
  'If you say yes, HarvestDay sends your field photos with the date, the growth stage, the variety and your location rounded to about 1 km.',
  'Your name, phone number, field names and notes are never sent.',
  'Point the camera at the maize, not at people. Photos with people in them are not used.',
  'Photos are sent only on Wi-Fi unless you allow mobile data.',
  'You can stop at any time, mark any photo "keep private", or ask for your photos to be deleted.',
  'Saying no changes nothing else in the app.',
];

// ---------- export: a zip the farmer can save or share ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

/** A store-only zip (JPEGs don't compress further). files: [{ name, data: Uint8Array }] */
export function zip(files, date = new Date()) {
  const enc = new TextEncoder();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const dosDate = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = f.data, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, dosTime, true); h.setUint16(12, dosDate, true); h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, dosTime, true); c.setUint16(14, dosDate, true); c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cSize = central.reduce((n, p) => n + p.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, cSize, true); e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
}

const csvCell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const round = (x, dp) => (x == null ? null : Math.round(x * 10 ** dp) / 10 ** dp);

/**
 * Photos and labels for a set of fields, ready to zip. Field names and notes are left
 * out; locations are rounded to 2 decimals (about 1 km) unless `exact` is set.
 * Typed records on the same day are listed with each photo as its label.
 */
export function exportRows(photos, fields, { exact = false } = {}) {
  const fieldNo = new Map(fields.map((f, i) => [f.id, `field-${i + 1}`]));
  const byField = new Map(fields.map((f) => [f.id, f]));
  const dp = exact ? 6 : 2;
  return photos.filter((p) => p.share !== 'never').map((p) => {
    const f = byField.get(p.fieldId);
    const sameDay = (f?.logs || []).filter((l) => l.date === p.date && l.type !== 'photo' && l.type !== 'note').map((l) => (l.type === 'leaves' ? `leaves:${l.value}` : l.type === 'drycard' ? `drycard:${l.value}` : l.type));
    return {
      file: `photos/${fieldNo.get(p.fieldId) || 'field'}/${p.date}_${p.kind}_${p.id}.jpg`,
      id: p.id, field: fieldNo.get(p.fieldId) || '', kind: p.kind, taken_at: p.takenAt, days_after_sowing: p.daysAfterSowing,
      season: p.season?.label || '', zone: p.season?.zone || '',
      lat: round(p.gps?.lat ?? p.field?.lat, dp), lon: round(p.gps?.lon ?? p.field?.lon, dp), gps_accuracy_m: p.gps?.acc ?? '',
      from_spot_m: p.fromSpot ?? '', elevation_m: p.field?.elev ?? '',
      variety: p.field?.variety || '', maturity_class: p.field?.cls || '', seed_lot: p.field?.seedLot || '',
      stage_estimated: p.stageEst?.code || '', farmer_answer: p.answer || '', records_same_day: sameDay.join(' '),
      width: p.image?.width || '', height: p.image?.height || '', app_version: p.app || '',
    };
  });
}
export function toCsv(rows) {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  return [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n') + '\n';
}
