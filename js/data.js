// Weather and soil data for a field's GPS location, with an offline cache.
// Sources (all free, no API key, browser-callable):
//   Forecast, 16 days ........ Open-Meteo forecast API
//   Observed + 10-yr history . Open-Meteo historical API (ERA5 / ERA5-Land reanalysis)
//   Fallback history ......... NASA POWER daily API (agroclimatology community)
//   Soil texture ............. ISRIC SoilGrids v2.0
// CHIRPS rainfall has no browser API; it comes in with the Phase 2 server.
import { addDays, awcFromTexture } from './engine.js';
import { simulatedWeather } from './simulate.js';
import * as IDB from './idb.js';

const OM_FORECAST = 'https://api.open-meteo.com/v1/forecast';
const OM_ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive';
const POWER = 'https://power.larc.nasa.gov/api/temporal/daily/point';
const SOILGRIDS = 'https://rest.isric.org/soilgrids/v2.0/properties/query';
const CACHE_KEY = 'mm.wx.';
const MAX_AGE_H = 6;

async function getJSON(url, timeoutMs = 25000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctl.signal });
    if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
    return await r.json();
  } finally { clearTimeout(t); }
}

const r2 = (x) => Math.round(x * 100) / 100;

async function fetchForecast(lat, lon) {
  const u = `${OM_FORECAST}?latitude=${lat}&longitude=${lon}&timezone=auto&past_days=14&forecast_days=16` +
    '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,et0_fao_evapotranspiration';
  const j = await getJSON(u);
  const d = j.daily, out = {};
  const today = j.daily.time[14];
  d.time.forEach((t, i) => {
    out[t] = {
      tmax: d.temperature_2m_max[i], tmin: d.temperature_2m_min[i], rain: d.precipitation_sum[i] ?? 0,
      pop: d.precipitation_probability_max?.[i], et0: d.et0_fao_evapotranspiration?.[i],
      src: t > today ? 'fcst' : 'obs',
    };
  });
  return { days: out, today, elevation: j.elevation, tz: j.timezone };
}

async function fetchArchive(lat, lon, start, end) {
  const u = `${OM_ARCHIVE}?latitude=${lat}&longitude=${lon}&start_date=${start}&end_date=${end}&timezone=auto` +
    '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration';
  const j = await getJSON(u, 45000);
  const d = j.daily, out = {};
  d.time.forEach((t, i) => {
    if (d.temperature_2m_max[i] == null) return;
    out[t] = { tmax: d.temperature_2m_max[i], tmin: d.temperature_2m_min[i], rain: d.precipitation_sum[i] ?? 0, et0: d.et0_fao_evapotranspiration[i], src: 'obs' };
  });
  return out;
}

async function fetchPower(lat, lon, start, end) {
  const f = (s) => s.replaceAll('-', '');
  const u = `${POWER}?parameters=T2M_MAX,T2M_MIN,PRECTOTCORR&community=AG&longitude=${lon}&latitude=${lat}&start=${f(start)}&end=${f(end)}&format=JSON`;
  const j = await getJSON(u, 60000);
  const p = j.properties.parameter, out = {};
  for (const k of Object.keys(p.T2M_MAX)) {
    const tmax = p.T2M_MAX[k], tmin = p.T2M_MIN[k], rain = p.PRECTOTCORR[k];
    if (tmax <= -999 || tmin <= -999) continue;
    out[`${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6)}`] = { tmax, tmin, rain: rain <= -999 ? 0 : rain, src: 'obs' };
  }
  return out;
}

async function fetchSoil(lat, lon) {
  const u = `${SOILGRIDS}?lon=${lon}&lat=${lat}&property=clay&property=sand&property=soc&depth=0-5cm&depth=5-15cm&depth=15-30cm&depth=30-60cm&depth=60-100cm&value=mean`;
  const j = await getJSON(u, 30000);
  // average over the root zone, weighting each layer by its thickness
  const thick = (label) => { const m = /(\d+)-(\d+)cm/.exec(label || ''); return m ? +m[2] - +m[1] : 1; };
  const avg = (name) => {
    const layer = j.properties.layers.find((l) => l.name === name);
    if (!layer) return null;
    let sum = 0, w = 0;
    for (const d of layer.depths) {
      if (d.values.mean == null) continue;
      const t = thick(d.label || d.range?.label || '');
      sum += d.values.mean * t; w += t;
    }
    return w ? sum / w / layer.unit_measure.d_factor : null;
  };
  const clay = avg('clay'), sand = avg('sand'), soc = avg('soc'); // %, %, g/kg
  if (clay == null || sand == null) throw new Error('No soil data at this point');
  const som = soc != null ? (soc / 10) * 1.72 : 1.5;
  return { clay: r2(clay), sand: r2(sand), som: r2(som), awc: Math.round(awcFromTexture(sand, clay, som)), src: 'ISRIC SoilGrids' };
}

// Weather is cached in IndexedDB when it is there (a season of history for one
// place is a few hundred kB, too much for localStorage once there are many places),
// and in localStorage otherwise.
async function cacheGet(key) {
  const v = await IDB.get(CACHE_KEY + key);
  if (v) return v;
  try { const l = localStorage.getItem(CACHE_KEY + key); return l ? JSON.parse(l) : null; } catch { return null; }
}
async function cacheSet(key, val) {
  try { await IDB.set(CACHE_KEY + key, val); try { localStorage.removeItem(CACHE_KEY + key); } catch { /* */ } return; } catch { /* no IndexedDB */ }
  try { localStorage.setItem(CACHE_KEY + key, JSON.stringify(val)); } catch { /* storage full or blocked */ }
}

// Weather grid for many farms: fields in the same cell of about 11 km (0.1 degree)
// share one download, which keeps data costs down for an extension officer.
// ERA5 is on a 0.25 degree grid, so this loses almost nothing.
export const gridPoint = (field, step = 0.1) => ({ lat: Math.round(+field.lat / step) * step, lon: Math.round(+field.lon / step) * step });

// Simulated weather is only for the test build (it sets globalThis.HARVESTDAY_DEMO)
// and the example field. A farmer's own field never gets dates from made-up weather.
export const DEMO_BUILD = () => !!globalThis.HARVESTDAY_DEMO;

// The error loadWeather throws when there is no internet and nothing saved for this place.
export const NO_WEATHER = 'no-weather';

// Weather saved for the same spot under another sowing date (for example after the
// sowing date was edited offline). Its history reaches 11 years back, so it serves
// any sowing date it covers.
async function cachedForPlace(placeKey, sowing) {
  const k = await cacheGet(placeKey);
  const c = k ? await cacheGet(k) : null;
  if (!c || c.simulated) return null;
  const first = Object.keys(c.daily || {}).sort()[0];
  return first && first <= sowing ? c : null;
}

// Returns { daily, soil, today, sources, fetchedAt, offline, simulated, warnings }
// With { shared: true } the weather comes from the field's grid cell and is cached
// for every field there sown in the same year.
export async function loadWeather(field, { force = false, allowSimulated = DEMO_BUILD(), shared = false } = {}) {
  const pt = shared ? gridPoint(field) : field;
  const lat = (+pt.lat).toFixed(shared ? 1 : 3), lon = (+pt.lon).toFixed(shared ? 1 : 3);
  const sowYear = String(field.sowing).slice(0, 4);
  const key = shared ? `g${lat},${lon},${sowYear}` : `${lat},${lon},${field.sowing}`;
  const placeKey = `loc:${shared ? 'g' : ''}${lat},${lon}`;
  const cached = await cacheGet(key);
  const fresh = cached && !cached.simulated && (Date.now() - cached.fetchedAt) / 3.6e6 < MAX_AGE_H;
  if (fresh && !force) return { ...cached, offline: false, fromCache: true };

  const warnings = [];
  const sources = [];
  try {
    const fc = await fetchForecast(lat, lon);
    const today = fc.today;
    const histEnd = addDays(today, -7);
    // shared weather starts on 1 January so it serves any sowing date in that year
    const sow = shared ? `${sowYear}-01-01` : field.sowing;
    const earliest = sow < today ? sow : today;
    // 11 past years, plus room for a season of up to 330 days
    const histStart = `${+earliest.slice(0, 4) - 11}${earliest.slice(4)}`;
    let hist, basis = 'era5';
    try { hist = await fetchArchive(lat, lon, histStart, histEnd); sources.push('Open-Meteo historical (ERA5)'); }
    catch (e) {
      warnings.push(`Open-Meteo history failed (${e.message}); using NASA POWER.`);
      hist = await fetchPower(lat, lon, histStart, histEnd); sources.push('NASA POWER'); basis = 'power';
    }
    sources.push('Open-Meteo forecast');
    const daily = { ...hist, ...fc.days };
    let soil;
    try { soil = await fetchSoil(lat, lon); sources.push('ISRIC SoilGrids'); }
    catch (e) { soil = { awc: 140, src: 'default loam' }; warnings.push(`Soil data unavailable (${e.message}); assuming a loam soil.`); }
    const out = { daily, soil, today, elevation: fc.elevation, basis, sources, warnings, fetchedAt: Date.now(), simulated: false };
    await cacheSet(key, out);
    await cacheSet(placeKey, key);
    return { ...out, offline: false };
  } catch (e) {
    const saved = cached && !cached.simulated ? cached : await cachedForPlace(placeKey, field.sowing);
    if (saved) return { ...saved, offline: true, error: e.message };
    if (!allowSimulated) throw Object.assign(new Error('No internet, and no weather saved for this place yet.'), { code: NO_WEATHER, cause: e });
    const today = new Date().toISOString().slice(0, 10);
    const sim = simulatedWeather({ lat: +lat, lon: +lon, today, sowing: field.sowing });
    return { ...sim, today, simulated: true, error: e.message, fetchedAt: Date.now(), sources: ['Simulated weather'], warnings: [] };
  }
}

export function reverseLabel(lat, lon) {
  return `${Math.abs(lat).toFixed(3)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(3)}°${lon >= 0 ? 'E' : 'W'}`;
}
