// Learning the site's warmth correction from finished seasons on this phone.
// Each season with silking or later logged leaves one record: how much warmer or
// cooler the field ran than the weather data, after the height correction.
// New seasons on this field, and fields nearby, start from those records.
// Sharing with other farmers is opt-in and waits for the HarvestDay service.
import * as E from './engine.js';

const STAGES = ['tassel', 'silk', 'milkline', 'maturity'];

const seasonKey = (f) => `${f.id}:${f.sowing}`;

// A short fingerprint of the records that inform the offset, so a season is
// re-learnt only when they change.
function logsSig(f) {
  return (f.logs || []).filter((l) => ['emergence', 'leaves', ...STAGES].includes(l.type))
    .map((l) => `${l.type}${l.date}${l.value ?? ''}`).sort().join('|');
}

export function informs(f) { return (f.logs || []).some((l) => STAGES.includes(l.type)); }

// Records from other seasons and other fields, pooled for this field.
export function siteBiasFor(field, records) {
  const key = seasonKey(field);
  const others = (records || []).filter((r) => r.key !== key);
  return E.poolSiteBias(others, { lat: +field.lat, lon: +field.lon });
}

// Learn this season's record. The estimate is run without neighbour records so
// that a record holds only what this field showed, and pooling never counts
// the same information twice. Returns the updated records list.
export function learnSeason(field, records, { daily, today, awc, gridElev, basis, logs }) {
  const list = (records || []).slice();
  const key = seasonKey(field);
  const i = list.findIndex((r) => r.key === key);
  if (!informs(field)) { if (i >= 0) list.splice(i, 1); return list; }
  const sig = logsSig(field);
  if (i >= 0 && list[i].sig === sig && list[i].gridElev === (gridElev ?? null)) return list;
  const { siteBias, ...plain } = field;
  const est = E.estimate({ field: plain, logs, daily, today, awc, gridElev, basis, n: 1500, seed: 7 });
  const b = E.learnedSiteBias(est);
  if (!b) { if (i >= 0) list.splice(i, 1); return list; }
  const rec = {
    key, sig, fieldId: field.id, season: field.sowing,
    lat: +(+field.lat).toFixed(3), lon: +(+field.lon).toFixed(3),
    elev: field.elev ?? null, gridElev: gridElev ?? null, ...b,
    learnt: today, shared: i >= 0 ? list[i].shared && list[i].sig === sig : false,
  };
  if (i >= 0) list[i] = rec; else list.push(rec);
  return list;
}

// What would go to the service if sharing is on: the rounded place and the
// correction only. No names, notes, photos or dates beyond the season.
export function shareQueue(records) {
  return (records || []).filter((r) => !r.shared).map(({ lat, lon, elev, gridElev, residual, sd, elevKnown, season }) =>
    ({ lat: +lat.toFixed(2), lon: +lon.toFixed(2), elev, gridElev, residual, sd, elevKnown, season: season.slice(0, 7) }));
}
