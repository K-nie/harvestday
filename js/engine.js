// Maize maturity estimation engine (Phase 1).
// Pure functions only: no DOM, no network. Runs in the browser and in Node tests.
//
// Model in brief. Development runs on thermal time, counted hour by hour with a
// response curve that rises from 8 °C to an optimum at 34 °C and falls to zero at
// 44 °C (the APSIM maize curve). The season has three phases: sowing to emergence,
// emergence to silking, and grain fill. The variety's heat needs are unknown, so
// they start from its maturity class. The gap between the gridded weather and the
// field is a temperature offset in °C, widened when the field sits far above or
// below the weather grid. Weather after today is uncertain, so each Monte Carlo
// sample is paired with one past year's weather after the forecast. Farmer logs
// (emergence, leaf counts, tassels, silks, black layer) re-weight the samples.
// Drought delays silking and shortens grain fill; frost ends grain fill; long days
// delay flowering in short-day tropical maize.
//
// All thermal times are in °C·d on this hourly curve ("TT"). The class values were
// fitted on the older daily 10/30 °C method and converted by a factor of 1.2, the
// ratio between the two methods at the Ethiopian trial sites. They are provisional
// until refitted on the trial data (docs/calibration.md).

export const HEAT_T = 35;   // °C, heat stress threshold at flowering
export const FROST_T = 0;   // °C screen minimum that ends grain fill
export const SEASON_DAYS = 330;
export const HIGH_ALT = 2300; // m, above this the cold-stop rule is not yet fitted
// Cold stop: grain fill ends (an early black layer) when the 7-day mean field
// temperature falls below COLD_STOP_T after COLD_STOP_FRAC of grain fill. This is
// what the trials at Holleta (2,369 m) suggest: black layer after about half the
// usual grain fill as the season turned cold. Provisional; fit on highland trials.
export const COLD_STOP_T = 11, COLD_STOP_FRAC = 0.4, COLD_STOP_DAYS = 7;

// Thermal time response (APSIM maize): 0 below 8 °C, +1 per °C to 34 °C, then
// falling to 0 at 44 °C. Evaluated on 24 hourly temperatures from a sine curve.
export const TT_BASE = 8, TT_OPT = 34, TT_MAX = 44;
// Conversion from the old daily 10/30 °C degree-days to TT at mid-altitude sites.
export const TT_FROM_GDD10 = 1.2;

// Heat needs from sowing to black layer, TT. A class is a heat-unit class: highland
// hybrids that take 180+ days in the cold need about as many TT as medium hybrids.
export const CLASSES = {
  early:     { label: 'Early',      ttMean: 1560, ttSd: 102 },
  medium:    { label: 'Medium',     ttMean: 1740, ttSd: 114 },
  late:      { label: 'Late',       ttMean: 1860, ttSd: 120 },
  verylate:  { label: 'Very late',  ttMean: 1980, ttSd: 132, unsupported: true },
};
// Silking as a fraction of sowing-to-black-layer TT (fit: 0.51 ± 0.04). Grain fill
// is the steadier phase, so the spread is split: most variety spread goes to the
// pre-silking phase.
export const SILK_RATIO = 0.51;
export const PRE_SD_SHARE = 0.85;   // share of class SD carried by sowing-to-silk
export const GF_CV = 0.06;          // variety spread in grain-fill TT
export const GF_MODEL_SD = 60;      // model error in grain fill, TT
export const EM_TT = 96;            // sowing to emergence in moist soil, TT
export const EM_SD = 18;
export const TASSEL_TO_SILK = 54;   // TT, in good conditions
// Leaf collars: about one per 56 TT up to the 10th, then one per 34 TT
// (47 and 28 °C·d base 10 in field guides).
export const PHYLLO_1 = 56, PHYLLO_2 = 34, PHYLLO_SWITCH = 10;
export const PHYLLO_SD = 0.12;      // variety spread in leaf rate
// Site offset (gridded weather minus field), °C. The trials showed about ±10% at
// sites up to 2,150 m, about 1 °C at those temperatures.
export const OFFSET_SD = 1.0;
export const LAPSE = 0.0065;        // °C per m
export const LAPSE_SD_SHARE = 0.3;  // uncertainty in a lapse-rate correction
export const POWER_EXTRA_SD = 0.7;  // extra offset spread when NASA POWER is the source
// Water stress: silking delay at full stress in the 2 weeks before silking (TT),
// and grain-fill speed-up at full stress (fraction). Provisional, from crop-model
// practice; refit with stress trials.
export const ASI_STRESS_TT = 84;
export const GF_STRESS = 0.5;
// Photoperiod: delay in TT per hour of day length (with civil twilight) above 12.5 h.
export const PHOTO_P2 = 0.3, PHOTO_BASE_H = 12.5, PHOTO_TT_PER_DAY = 18;

// Model switches, all on in the app. The back-test (scripts/backtest.mjs) turns them
// off one at a time to measure what each part adds.
export const MODEL = {
  emergenceClockOnly: true, // emergence sets the clock but does not weigh the site offset
  twoRateLeaves: true,      // collars faster after the 10th
  leaves: true,             // use leaf counts at all
  stress: true,             // drought delays silking and shortens grain fill
  frost: true,              // frost ends grain fill
  coldStop: true,           // a cold spell late in grain fill ends it
  photoperiod: true,        // long days delay flowering
  forecastBlend: true,      // forecast beyond a week is blended towards climate
  elevation: true,          // use the field's height against the weather grid
};

// Likelihood widths for farmer logs (TT), heavy-tailed (Student t, 4 d.f.).
export const OBS_SD = { tassel: 84, silk: 72, maturityDays: 5, milkDays: 3 };
// Half milk line (the hard starch reaches halfway down the kernel, mid-dent) comes at
// about 80% of grain fill, roughly two weeks before black layer. Provisional.
export const MILK_FRAC = 0.8, MILK_FRAC_SD = 0.04;
// The near-certain range is the 1st to 99th percentile, stretched or shrunk about the
// middle date so that it holds the true date 98% of the time. Factors by what has been
// logged, from the synthetic back-test (scripts/backtest.mjs with COVERAGE=1).
// Provisional: refit on trial data and, later, on farmers' own records.
export const RANGE98_SCALE = { none: 1.5, emergence: 1.15, leaves: 1.2, flowering: 1.1, milkline: 0.9, maturity: 0 };
const T_DF = 4;

// Unknown variety mix by altitude zone. Very late types have no trial support.
export const UNKNOWN_MIX_BY_ALT = [
  { maxElev: 1000, mix: { early: 0.4, medium: 0.4, late: 0.15, verylate: 0.05 } },
  { maxElev: 1800, mix: { early: 0.2, medium: 0.45, late: 0.3, verylate: 0.05 } },
  { maxElev: Infinity, mix: { early: 0.1, medium: 0.5, late: 0.35, verylate: 0.05 } },
];
export const UNKNOWN_MIX = { early: 0.25, medium: 0.4, late: 0.3, verylate: 0.05 };
export function unknownMix(elev) {
  if (elev == null || !isFinite(elev)) return UNKNOWN_MIX;
  return UNKNOWN_MIX_BY_ALT.find((z) => elev < z.maxElev).mix;
}

// Approximate maturity classes from seed-company descriptions, mapped to heat-unit
// classes. Highland hybrids are long in days only because highlands are cold.
export const VARIETIES = [
  { name: 'Katumani (KCB)', cls: 'early' },
  { name: 'SC403', cls: 'early' },
  { name: 'DH04', cls: 'early' },
  { name: 'SC513', cls: 'medium' },
  { name: 'Obatanpa', cls: 'medium' },
  { name: 'WH505', cls: 'medium' },
  { name: 'H513', cls: 'medium' },
  { name: 'SC627', cls: 'late' },
  { name: 'SC719', cls: 'late' },
  { name: 'H614D', cls: 'medium', highland: true },
  { name: 'H6213', cls: 'medium', highland: true },
];

// ---------- dates ----------
const DAY = 86400000;
export const toDay = (iso) => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY);
export const fromDay = (d) => new Date(d * DAY).toISOString().slice(0, 10);
export const addDays = (iso, n) => fromDay(toDay(iso) + n);
export const diffDays = (a, b) => toDay(a) - toDay(b);
export function shiftYears(iso, years) {
  const y = +iso.slice(0, 4) + years;
  let md = iso.slice(5);
  if (md === '02-29') md = '02-28';
  return `${y}-${md}`;
}
const dayOfYear = (iso) => diffDays(iso, iso.slice(0, 4) + '-01-01') + 1;

// ---------- random ----------
export function rng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function normal(r) {
  let u = 0, v = 0;
  while (u === 0) u = r();
  while (v === 0) v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
// log density of a Student t (location m, scale s), up to a constant
const logT = (x, m, s, df = T_DF) => -Math.log(s) - ((df + 1) / 2) * Math.log(1 + ((x - m) / s) ** 2 / df);
const logSig = (z) => (z > 0 ? -Math.log1p(Math.exp(-z)) : z - Math.log1p(Math.exp(z)));

// ---------- thermal time ----------
// Old daily method (base 10, cap 30), kept for comparison and conversion.
export function gdd(tmax, tmin) {
  if (tmax == null || tmin == null) return 0;
  const hi = Math.min(Math.max(tmax, 10), 30);
  const lo = Math.min(Math.max(tmin, 10), 30);
  return Math.max(0, (hi + lo) / 2 - 10);
}
const SIN24 = Array.from({ length: 24 }, (_, h) => (1 + Math.sin((Math.PI * (h - 8)) / 12)) / 2);
const resp = (T) => (T <= TT_BASE ? 0 : T <= TT_OPT ? T - TT_BASE : T < TT_MAX ? ((TT_OPT - TT_BASE) * (TT_MAX - T)) / (TT_MAX - TT_OPT) : 0);
// Thermal time for one day from its max and min, shifted by dT °C.
export function ttDay(tmax, tmin, dT = 0) {
  if (tmax == null || tmin == null) return 0;
  const lo = tmin + dT, rg = tmax - tmin;
  let s = 0;
  for (let h = 0; h < 24; h++) s += resp(lo + rg * SIN24[h]);
  return s / 24;
}

// Day length in hours including civil twilight (sun 6° below the horizon).
export function dayLength(lat, doy) {
  const decl = 0.4093 * Math.sin((2 * Math.PI * (284 + doy)) / 365);
  const phi = (lat * Math.PI) / 180;
  const c = (Math.sin(-6 * Math.PI / 180) - Math.sin(phi) * Math.sin(decl)) / (Math.cos(phi) * Math.cos(decl));
  if (c <= -1) return 24;
  if (c >= 1) return 0;
  return (2 * Math.acos(c) * 12) / Math.PI;
}
// Extraterrestrial radiation in mm/day of evaporation (FAO-56 eq. 21).
export function extraRad(lat, doy) {
  const phi = (lat * Math.PI) / 180;
  const dr = 1 + 0.033 * Math.cos((2 * Math.PI * doy) / 365);
  const decl = 0.409 * Math.sin((2 * Math.PI * doy) / 365 - 1.39);
  const ws = Math.acos(Math.max(-1, Math.min(1, -Math.tan(phi) * Math.tan(decl))));
  const ra = ((24 * 60) / Math.PI) * 0.082 * dr * (ws * Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.sin(ws));
  return 0.408 * ra;
}
function et0Of(d, lat, iso) {
  if (d.et0 != null) return d.et0;
  const ra = lat != null && iso ? extraRad(lat, dayOfYear(iso)) : 15;
  return Math.max(0.5, 0.0023 * ((d.tmax + d.tmin) / 2 + 17.8) * Math.sqrt(Math.max(0, d.tmax - d.tmin)) * ra);
}

// ---------- weather scenarios ----------
// Offsets are evaluated on a grid so each scenario's cumulative TT is computed once.
export const OFF_MIN = -8, OFF_STEP = 0.25, OFF_N = 65;
const offIndex = (dT) => Math.max(0, Math.min(OFF_N - 1, Math.round((dT - OFF_MIN) / OFF_STEP)));
const offValue = (i) => OFF_MIN + i * OFF_STEP;

function cumOf(days, dT) {
  const c = new Float64Array(days.length + 1);
  for (let i = 0; i < days.length; i++) c[i + 1] = c[i] + ttDay(days[i].tmax, days[i].tmin, dT);
  return c;
}
function makeTrack(days) {
  const cache = new Map();
  return {
    days,
    cum(oi) { let c = cache.get(oi); if (!c) { c = cumOf(days, offValue(oi)); cache.set(oi, c); } return c; },
  };
}

// daily: { 'YYYY-MM-DD': {tmax, tmin, rain, et0, pop?, src} }
// Returns one scenario per past year. Observed days are shared. Forecast days are
// trusted for a week, then blended towards that year's weather, so later forecast
// days carry the spread they really have.
export function buildScenarios(daily, startIso, nDays, years = 10) {
  const known = [];
  for (let i = 0; i < nDays; i++) known.push(daily[addDays(startIso, i)] || null);
  let lastKnown = -1, lastObs = -1;
  for (let i = 0; i < nDays; i++) {
    if (known[i] && known[i].src !== 'clim') lastKnown = i;
    if (known[i] && known[i].src === 'obs') lastObs = i;
  }
  const startYear = +startIso.slice(0, 4);
  const scen = [];
  for (let y = 1; y <= years; y++) {
    const days = new Array(nDays);
    const clim = new Array(nDays);
    let ok = 0, lead = 0;
    for (let i = 0; i < nDays; i++) {
      const h = daily[shiftYears(addDays(startIso, i), -y)];
      clim[i] = h && h.tmax != null ? { ...h, src: 'clim' } : null;
      const k = i <= lastKnown ? known[i] : null;
      if (k) {
        if (k.src === 'fcst') lead++;
        const w = !MODEL.forecastBlend || k.src !== 'fcst' || lead <= 7 || !clim[i] ? 1 : 1 - (0.7 * (lead - 7)) / 9;
        days[i] = w === 1 ? k : {
          ...k, tmax: w * k.tmax + (1 - w) * clim[i].tmax, tmin: w * k.tmin + (1 - w) * clim[i].tmin,
          rain: w * (k.rain || 0) + (1 - w) * (clim[i].rain || 0), lead,
        };
        ok++; continue;
      }
      days[i] = clim[i];
      if (clim[i]) ok++;
    }
    if (ok < nDays * 0.6) continue; // not enough history for this year
    for (let i = 0; i < nDays; i++) if (!days[i]) days[i] = days[i - 1] || days.find(Boolean);
    for (let i = 0; i < nDays; i++) if (!clim[i]) clim[i] = clim[i - 1] || days[i];
    const tr = makeTrack(days);
    scen.push({ year: startYear - y, days, clim, track: tr, get cum() { return tr.cum(offIndex(0)); } });
  }
  // the season as observed and forecast, without blending: used to score logs and for alerts
  const obsDays = known.map((d, i) => (i <= lastKnown && d ? d : scen[0] ? scen[0].days[i] : d));
  for (let i = 0; i < nDays; i++) if (!obsDays[i]) obsDays[i] = obsDays[i - 1] || obsDays.find(Boolean) || { tmax: 25, tmin: 15, rain: 0 };
  return { scenarios: scen, lastKnown, lastObs, known: obsDays, obsTrack: makeTrack(obsDays) };
}

// first day count d with cum[d] >= target (binary search); null if never
function dayAt(cum, target) {
  let lo = 0, hi = cum.length - 1;
  if (cum[hi] < target) return null;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] >= target) hi = mid; else lo = mid + 1; }
  return lo;
}

// collars visible after `tt` TT since emergence, for a leaf-rate multiplier phy
export function collarsAt(tt, phy = 1) {
  if (tt <= 0) return 0;
  const p1 = PHYLLO_1 * phy, p2 = (MODEL.twoRateLeaves ? PHYLLO_2 : PHYLLO_1) * phy, sw = PHYLLO_SWITCH * p1;
  return tt <= sw ? tt / p1 : PHYLLO_SWITCH + (tt - sw) / p2;
}

// ---------- soil water ----------
// Available water capacity in mm per m of soil from texture (Saxton & Rawls 2006).
export function awcFromTexture(sandPct, clayPct, somPct = 1.5) {
  const S = sandPct / 100, C = clayPct / 100, OM = somPct;
  const t1500 = -0.024 * S + 0.487 * C + 0.006 * OM + 0.005 * S * OM - 0.013 * C * OM + 0.068 * S * C + 0.031;
  const wp = t1500 + (0.14 * t1500 - 0.02);
  const t33 = -0.251 * S + 0.195 * C + 0.011 * OM + 0.006 * S * OM - 0.027 * C * OM + 0.452 * S * C + 0.299;
  const fc = t33 + (1.283 * t33 * t33 - 0.374 * t33 - 0.015);
  return Math.max(50, Math.min(250, (fc - wp) * 1000));
}

// Daily bucket model along one weather series with one phenology.
// Returns per-day {stress: 0..1, dr, taw}. Rain under 1 mm is dropped: gridded
// rainfall in the tropics has too many drizzle days.
export function waterBalance(days, { silkDay, matDay, awc = 140, startDepletion = 0.3, lat = null, sowing = null }) {
  const out = [];
  let dr = null;
  silkDay = Math.max(10, silkDay);
  matDay = Math.max(silkDay + 10, matDay);
  for (let i = 0; i < days.length && i <= matDay + 5; i++) {
    const f = i / silkDay;
    const root = Math.min(1.0, 0.15 + 0.85 * Math.min(1, f)); // m
    const taw = awc * root;
    if (dr == null) dr = startDepletion * taw;
    const gf = matDay - silkDay;
    const kc = i < 0.2 * silkDay ? 0.35 : i < silkDay ? 0.35 + (0.85 * (i - 0.2 * silkDay)) / (0.8 * silkDay)
      : i < silkDay + 0.5 * gf ? 1.2 : Math.max(0.35, 1.2 - (0.6 * (i - silkDay - 0.5 * gf)) / (0.5 * gf));
    const d = days[i];
    const et0 = et0Of(d, lat, sowing ? addDays(sowing, i) : null);
    const raw = 0.55 * taw;
    const ks = dr > raw ? Math.max(0, (taw - dr) / (taw - raw)) : 1;
    const etc = kc * et0 * ks;
    const rain = (d.rain || 0) < 1 ? 0 : d.rain;
    const effRain = rain > 5 ? 0.8 * rain : 0.3 * rain;
    dr = Math.min(taw, Math.max(0, dr + etc - effRain));
    out.push({ stress: 1 - ks, dr, taw });
  }
  return out;
}

// ---------- log checks ----------
// Returns { logs: usable logs, issues: [{log, msg, drop}] }.
export function validateLogs(field, logs = [], today = null) {
  const issues = [];
  const sorted = [...logs].sort((a, b) => a.date.localeCompare(b.date));
  const first = (t) => sorted.find((l) => l.type === t);
  const em = first('emergence'), ta = first('tassel'), si = first('silk'), ma = first('maturity');
  let prevLeaf = null;
  for (const l of sorted) {
    let msg = null, drop = false;
    if (l.date < field.sowing) { msg = 'is dated before sowing'; drop = true; }
    else if (today && l.date > today) { msg = 'is dated in the future'; drop = true; }
    else if (l.type === 'leaves') {
      const v = +l.value;
      if (!(v >= 1 && v <= 30)) { msg = 'needs a leaf count between 1 and 30'; drop = true; }
      else if (prevLeaf && v < +prevLeaf.value - 2) msg = `is lower than the count of ${prevLeaf.value} on ${prevLeaf.date}`;
      if (!drop) prevLeaf = l;
    } else if (l.type === 'emergence' && [ta, si, ma].some((x) => x && x.date <= l.date)) { msg = 'comes after flowering or maturity'; drop = true; }
    else if (l.type === 'emergence' && diffDays(l.date, field.sowing) > 45) msg = 'is more than 45 days after sowing';
    else if (l.type === 'silk' && ta && diffDays(ta.date, l.date) > 10) msg = 'is more than 10 days before tassels';
    else if (l.type === 'milkline' && (si || ta) && diffDays(l.date, (si || ta).date) < 15) { msg = 'is less than 15 days after flowering'; drop = true; }
    else if (l.type === 'milkline' && ma && l.date > ma.date) { msg = 'comes after black layer'; drop = true; }
    else if (l.type === 'maturity' && (si || ta) && diffDays(l.date, (si || ta).date) < 25) { msg = 'is less than 25 days after flowering'; drop = true; }
    if (msg) issues.push({ log: l, msg, drop });
  }
  return { logs: sorted.filter((l) => !issues.some((i) => i.drop && i.log === l)), issues };
}

// ---------- estimation ----------
// field: { sowing, cls: 'early'|...|'unknown', lat?, elev? (field height, m),
//          siteBias?: {mean, sd} (°C, e.g. learnt from nearby fields) }
// logs: [{ type: 'emergence'|'leaves'|'tassel'|'silk'|'maturity', date, value? }]
// gridElev: height of the weather grid point (Open-Meteo 'elevation'), m
// basis: 'era5' (default) or 'power' when NASA POWER supplied the history
export function estimate({ field, logs = [], daily, today, n = 2000, seed = 7, awc = 140, gridElev = null, basis = 'era5', years = 10 }) {
  const out = runEstimate({ field, logs, daily, today, n, seed, awc, gridElev, basis, years });
  if (out.ess < 200 && n < 8000) {
    const more = runEstimate({ field, logs, daily, today, n: 8000, seed: seed + 1, awc, gridElev, basis, years });
    if (more.ess > out.ess) return more;
  }
  return out;
}

// Site offset prior. field.siteBias = { residual, sd } is what is left after the
// lapse-rate correction, learnt from this field's past seasons or from nearby fields
// (see poolSiteBias); it replaces the generic spread.
export function siteOffsetPrior(field, gridElev, basis) {
  let mean = 0, sd = OFFSET_SD, lapse = 0;
  const fe = field.elev != null && field.elev !== '' ? +field.elev : null;
  if (MODEL.elevation && fe != null && isFinite(fe) && gridElev != null && isFinite(gridElev)) {
    // the field is cooler than the grid point when it is higher: weather minus field > 0
    const gap = fe - gridElev;
    lapse = mean = LAPSE * gap;
    sd = Math.hypot(sd, LAPSE_SD_SHARE * LAPSE * gap);
  }
  const sb = field.siteBias;
  if (sb && isFinite(sb.residual) && isFinite(sb.sd) && sb.sd > 0) {
    mean = lapse + +sb.residual;
    // the learnt value stands in for the generic spread; a lapse correction still adds
    // its own, and a field of unknown height may sit above or below its neighbours
    const elevKnown = MODEL.elevation && fe != null && isFinite(fe) && gridElev != null && isFinite(gridElev);
    sd = Math.hypot(+sb.sd, lapse ? LAPSE_SD_SHARE * lapse : 0, elevKnown ? 0 : LAPSE * GAP_SD_UNKNOWN);
  }
  if (basis === 'power') sd = Math.hypot(sd, POWER_EXTRA_SD);
  return { mean, sd, lapse, elevKnown: MODEL.elevation && fe != null && isFinite(fe) && gridElev != null && isFinite(gridElev) };
}

// Site offsets learnt from records nearby. records: [{ lat, lon, residual, sd }],
// residual = learnt offset minus that field's lapse correction. Nearby fields share
// most of the weather grid's error; NEIGHBOUR_SD is what differs between two fields
// in the same place, and it grows with distance (NEIGHBOUR_KM).
export const NEIGHBOUR_SD = 0.5, NEIGHBOUR_KM = 20, NEIGHBOUR_MAX_KM = 40;
export const GAP_SD_UNKNOWN = 100; // m, typical height difference when a field's height is not known
export function poolSiteBias(records, { lat, lon }) {
  if (!records?.length || !isFinite(lat) || !isFinite(lon)) return null;
  let sw = 0, swx = 0, n = 0;
  for (const r of records) {
    const km = distanceKm(lat, lon, r.lat, r.lon);
    if (!(km <= NEIGHBOUR_MAX_KM) || !isFinite(r.residual) || !(r.sd > 0)) continue;
    // an unknown height matters only off the spot: the same field's own seasons share its height gap
    const v = r.sd ** 2 + NEIGHBOUR_SD ** 2 * (1 + km / NEIGHBOUR_KM) + (r.elevKnown === false ? (LAPSE * GAP_SD_UNKNOWN) ** 2 * Math.min(1, km / 2) : 0);
    sw += 1 / v; swx += r.residual / v; n++;
  }
  if (!n) return null;
  const sd = Math.sqrt(1 / sw);
  // never more certain than two fields side by side, never wider than knowing nothing
  return { residual: swx / sw, sd: Math.min(OFFSET_SD, Math.max(0.35, sd)), n };
}
export function distanceKm(a1, o1, a2, o2) {
  const R = 6371, rad = Math.PI / 180;
  const dA = (a2 - a1) * rad, dO = (o2 - o1) * rad;
  const h = Math.sin(dA / 2) ** 2 + Math.cos(a1 * rad) * Math.cos(a2 * rad) * Math.sin(dO / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// What this season taught about the site, once flowering or later is logged:
// the offset's posterior, minus the lapse correction, ready to store or share.
export function learnedSiteBias(est) {
  if (!est?.offset?.informative) return null;
  return { residual: +(est.offset.mean - est.offset.prior.lapse).toFixed(2), sd: +Math.max(0.2, est.offset.sd).toFixed(2), elevKnown: !!est.offset.prior.elevKnown };
}

function runEstimate({ field, logs, daily, today, n, seed, awc, gridElev, basis, years }) {
  const sow = field.sowing;
  const { scenarios, lastKnown, lastObs, known, obsTrack } = buildScenarios(daily, sow, SEASON_DAYS, years);
  if (!scenarios.length) throw new Error('Not enough weather history for this location.');
  const r = rng(seed);
  const todayIdx = diffDays(today, sow);
  const lat = field.lat != null && field.lat !== '' ? +field.lat : null;
  const elev = field.elev != null && field.elev !== '' && isFinite(+field.elev) ? +field.elev : gridElev;
  const warnings = [];

  // logs: drop invalid ones, and ones past the last day with real weather
  const checked = validateLogs(field, logs, today);
  const usable = checked.logs.filter((l) => {
    if (diffDays(l.date, sow) <= lastKnown) return true;
    checked.issues.push({ log: l, msg: 'is after the last day of weather data, so it was not used yet', drop: true });
    return false;
  });
  const byType = (t) => usable.filter((l) => l.type === t);
  const emergLog = byType('emergence')[0];
  const leafLogs = byType('leaves');
  const tasselLog = byType('tassel')[0];
  const silkLog = byType('silk')[0];
  const matLog = byType('maturity')[0];
  const milkLog = byType('milkline')[0];
  const idxOf = (iso) => Math.max(0, diffDays(iso, sow));
  const ttAt = (iso, oi) => obsTrack.cum(oi)[Math.min(idxOf(iso) + 1, SEASON_DAYS)];

  const mix = field.cls in CLASSES ? { [field.cls]: 1 } : unknownMix(elev);
  const mixKeys = Object.keys(mix);
  const pick = () => {
    let u = r(), acc = 0;
    for (const k of mixKeys) { acc += mix[k]; if (u <= acc) return k; }
    return mixKeys[mixKeys.length - 1];
  };
  const prior = siteOffsetPrior(field, gridElev, basis);
  const highAlt = elev != null && elev > HIGH_ALT;

  // photoperiod delay from day length about 25 days after sowing (tassel initiation)
  let photoTT = 0;
  if (MODEL.photoperiod && lat != null) {
    const dl = dayLength(lat, dayOfYear(addDays(sow, 25)));
    photoTT = PHOTO_P2 * Math.max(0, dl - PHOTO_BASE_H) * PHOTO_TT_PER_DAY;
  }

  // prefix sums of daily mean temperature per scenario, for the cold-stop rule
  const coldCache = new Map();
  const coldOf = (k) => {
    let p = coldCache.get(k);
    if (!p) {
      const d = scenarios[k].days;
      p = new Float64Array(d.length + 1);
      for (let i = 0; i < d.length; i++) p[i + 1] = p[i] + (d[i].tmax + d[i].tmin) / 2;
      coldCache.set(k, p);
    }
    return p;
  };
  // per-scenario stress series, filled after a first pass
  const stressOf = new Map();
  const S = [];
  for (let j = 0; j < n; j++) {
    const cls = pick();
    const c = CLASSES[cls];
    const preMean = SILK_RATIO * c.ttMean - EM_TT; // emergence to silking
    const gfMean = (1 - SILK_RATIO) * c.ttMean;
    const z = normal(r);
    const dT = prior.mean + prior.sd * normal(r);
    S.push({
      cls,
      dT, oi: offIndex(-dT), // field temperature = weather - dT
      pre: preMean + PRE_SD_SHARE * c.ttSd * z + photoTT,
      gf: gfMean + Math.hypot(GF_CV * gfMean, GF_MODEL_SD, highAlt ? 0.1 * gfMean : 0) * normal(r) + 0.3 * c.ttSd * z,
      phy: 1 + PHYLLO_SD * normal(r),
      milk: MILK_FRAC + MILK_FRAC_SD * normal(r),
      ttEm: Math.max(40, EM_TT + EM_SD * normal(r)),
      sc: Math.floor(r() * scenarios.length),
      lw: 0,
    });
  }

  const score = (s, withStress) => {
    const sc = scenarios[s.sc];
    const oi = s.oi;
    let lw = 0;
    // emergence sets the clock; it says nothing about the site's warmth
    if (emergLog) {
      const obs = ttAt(emergLog.date, oi);
      if (!MODEL.emergenceClockOnly) lw += logT(obs, s.ttEm, 15);
      s.ttEm = obs;
    }
    const cum = sc.track.cum(oi);
    let silkTT = s.ttEm + s.pre;
    if (withStress && MODEL.stress) {
      const st = stressOf.get(s.sc);
      const d0 = dayAt(cum, silkTT);
      if (st && d0 != null) silkTT += ASI_STRESS_TT * st.meanBefore(d0, 14);
    }
    const tasselTT = silkTT - TASSEL_TO_SILK;
    for (const l of MODEL.leaves ? leafLogs : []) {
      const v = +l.value;
      const cap = collarsAt(tasselTT - s.ttEm, s.phy);
      const exp = Math.min(collarsAt(ttAt(l.date, oi) - s.ttEm, s.phy), cap);
      lw += logT(v, exp, 1.5 + 0.1 * v);
    }
    const lastLeaf = MODEL.leaves && leafLogs[leafLogs.length - 1];
    if (lastLeaf && !tasselLog && !silkLog) {
      // no tassels logged yet: tasselling had probably not happened on that date
      lw += logSig((tasselTT - ttAt(lastLeaf.date, oi)) / 30);
      // and the plant had room for that many collars before tasselling
      lw += logSig((collarsAt(tasselTT - s.ttEm, s.phy) + 1 - +lastLeaf.value) / 1.2);
    }
    if (silkLog) lw += logT(ttAt(silkLog.date, oi), silkTT, OBS_SD.silk);
    else if (tasselLog) lw += logT(ttAt(tasselLog.date, oi), tasselTT, OBS_SD.tassel);
    s.lw = lw;
    s.silkTT = silkTT;
    s.silkDay = dayAt(cum, silkTT);
    // grain fill: drought speeds it up; frost ends it
    let matDay = null;
    if (s.silkDay != null) {
      const st = withStress && MODEL.stress ? stressOf.get(s.sc) : null;
      const gcum = st ? st.gcum(oi) : cum;
      matDay = dayAt(gcum, gcum[s.silkDay] + s.gf);
      const end = matDay ?? SEASON_DAYS;
      const g0 = gcum[s.silkDay];
      const mt = coldOf(s.sc);
      for (let i = s.silkDay + 1; (MODEL.frost || MODEL.coldStop) && i < end; i++) {
        const frac = (gcum[i] - g0) / s.gf;
        if (MODEL.frost && frac >= 0.25 && sc.days[i] && sc.days[i].tmin - s.dT <= FROST_T) { matDay = i + 1; s.frost = true; break; }
        if (MODEL.coldStop && frac >= COLD_STOP_FRAC && i >= COLD_STOP_DAYS &&
            (mt[i + 1] - mt[i + 1 - COLD_STOP_DAYS]) / COLD_STOP_DAYS - s.dT < COLD_STOP_T) { matDay = i + 1; s.frost = true; s.cold = true; break; }
      }
    }
    if (milkLog && s.silkDay != null) {
      const st = withStress && MODEL.stress ? stressOf.get(s.sc) : null;
      const gcum = st ? st.gcum(oi) : cum;
      const md = dayAt(gcum, gcum[s.silkDay] + s.milk * s.gf) ?? SEASON_DAYS;
      lw += logT(idxOf(milkLog.date), md, OBS_SD.milkDays);
    }
    // a logged black layer is compared in days, after drought and frost have had their effect
    if (matLog) lw += logT(idxOf(matLog.date), matDay ?? SEASON_DAYS, OBS_SD.maturityDays);
    s.lw = lw;
    s.matTT = silkTT + s.gf;
    s.censored = matDay == null;
    s.silkDay = s.silkDay ?? SEASON_DAYS;
    s.matDay = matDay ?? SEASON_DAYS;
  };

  for (const s of S) score(s, false);
  normalise(S);
  // stress for each scenario from its weighted median phenology
  for (let k = 0; k < scenarios.length; k++) {
    const mine = S.filter((s) => s.sc === k);
    if (!mine.length) continue;
    const W = mine.reduce((a, s) => a + s.w, 0) || 1;
    const sub = mine.map((s) => ({ ...s, w: s.w / W }));
    const silkDay = Math.round(wquantile(sub, 'silkDay', 0.5));
    const matDay = Math.round(wquantile(sub, 'matDay', 0.5));
    const wb = waterBalance(scenarios[k].days, { silkDay, matDay, awc, lat, sowing: sow });
    const stress = new Float64Array(SEASON_DAYS);
    for (let i = 0; i < SEASON_DAYS; i++) stress[i] = wb[Math.min(i, wb.length - 1)]?.stress || 0;
    const pre = new Float64Array(SEASON_DAYS + 1);
    for (let i = 0; i < SEASON_DAYS; i++) pre[i + 1] = pre[i] + stress[i];
    const cache = new Map();
    const days = scenarios[k].days;
    stressOf.set(k, {
      meanBefore: (d, w) => { const a = Math.max(0, d - w), b = Math.min(SEASON_DAYS, d); return b > a ? (pre[b] - pre[a]) / (b - a) : 0; },
      gcum: (oi) => {
        let g = cache.get(oi);
        if (!g) {
          g = new Float64Array(SEASON_DAYS + 1);
          const base = scenarios[k].track.cum(oi);
          for (let i = 0; i < SEASON_DAYS; i++) g[i + 1] = g[i] + (base[i + 1] - base[i]) * (1 + GF_STRESS * stress[i]);
          cache.set(oi, g);
        }
        return g;
      },
      days,
    });
  }
  for (const s of S) { s.frost = false; score(s, true); }
  normalise(S);
  const valid = S;
  const ess = 1 / valid.reduce((a, s) => a + s.w * s.w, 0);
  const censored = valid.reduce((a, s) => a + (s.censored ? s.w : 0), 0);
  const frostShare = valid.reduce((a, s) => a + (s.frost ? s.w : 0), 0);

  const q = (key, p) => wquantile(valid, key, p);
  let mat = { p10: q('matDay', 0.1), p50: q('matDay', 0.5), p90: q('matDay', 0.9) };
  // outer quantiles, for the near-certain range
  const matQ = { p01: q('matDay', 0.01), p05: q('matDay', 0.05), p95: q('matDay', 0.95), p99: q('matDay', 0.99) };
  const silk = { p10: q('silkDay', 0.1), p50: q('silkDay', 0.5), p90: q('silkDay', 0.9) };
  const stageKey = matLog ? 'maturity' : milkLog ? 'milkline' : silkLog || tasselLog ? 'flowering' : leafLogs.length ? 'leaves' : emergLog ? 'emergence' : 'none';
  const f98 = RANGE98_SCALE[stageKey];
  let mat98 = {
    lo: Math.max(Math.max(0, todayIdx), Math.round(mat.p50 - f98 * (mat.p50 - matQ.p01))),
    hi: Math.min(SEASON_DAYS, Math.round(mat.p50 + f98 * (matQ.p99 - mat.p50))),
  };
  if (matLog) { const d = idxOf(matLog.date); mat = { p10: d, p50: d, p90: d }; mat98 = { lo: d, hi: d }; }
  const width = mat.p90 - mat.p10;
  let level = width <= 10 ? 2 : width <= 20 ? 1 : 0;
  if (ess < 200) warnings.push({ code: 'low-ess', msg: 'Your records do not fit together well. Check the dates, as the range may be off.' });
  if (censored > 0.1) warnings.push({ code: 'long-season', msg: `In ${Math.round(censored * 100)}% of outcomes the crop had not matured ${SEASON_DAYS} days after sowing.` });
  if (highAlt) warnings.push({ code: 'high-alt', msg: `Above ${HIGH_ALT.toLocaleString('en')} m cold can end grain fill early. That part of the model is not yet checked against trials here, so the range is wider.` });
  if (basis === 'power') warnings.push({ code: 'fallback', msg: 'Weather history came from the backup source, so the range is wider.' });
  if (field.cls === 'verylate') warnings.push({ code: 'verylate', msg: 'Very late varieties have no trial data yet. Log flowering to correct the estimate.' });
  if (frostShare > 0.2) warnings.push({ code: 'frost', msg: `Frost or cold may end grain fill early in ${Math.round(frostShare * 100)}% of outcomes, which brings maturity forward and lowers yield.` });
  for (const i of checked.issues) warnings.push({ code: 'log', msg: `The ${i.log.type} record of ${i.log.date} ${i.msg}.`, drop: i.drop });
  if (!matLog && warnings.some((w) => ['low-ess', 'long-season', 'high-alt', 'fallback'].includes(w.code))) level = Math.max(0, level - 1);
  const confidence = matLog ? 'High' : ['Low', 'Medium', 'High'][level];
  const confScore = matLog ? 1 : Math.max(0.05, Math.min(1, 1 - (width - 4) / 46)) * (level < (width <= 10 ? 2 : width <= 20 ? 1 : 0) ? 0.7 : 1);

  const clsPost = {};
  for (const s of valid) clsPost[s.cls] = (clsPost[s.cls] || 0) + s.w;

  const oi50 = offIndex(-wquantile(valid, 'dT', 0.5));
  const ttEm50 = wquantile(valid, 'ttEm', 0.5);
  const silkTT50 = wquantile(valid, 'silkTT', 0.5);
  const matTT50 = wquantile(valid, 'matTT', 0.5);
  const phy50 = wquantile(valid, 'phy', 0.5);
  const ttNow = todayIdx < 0 ? 0 : obsTrack.cum(oi50)[Math.min(todayIdx + 1, SEASON_DAYS)];
  const stage = growthStage({ ttNow, ttEm: ttEm50, silkTT: silkTT50, matTT: matTT50, daysSinceSowing: todayIdx, logs: usable, phy: phy50 });
  const dates = (o) => ({ p10: addDays(sow, o.p10), p50: addDays(sow, o.p50), p90: addDays(sow, o.p90) });

  return {
    sowing: sow, today, todayIdx, lastKnown, lastObs, scenarios, known, samples: valid, ess,
    mat, matQ, silk, width, confidence, confScore, clsPost, stage, warnings, censored, frostShare,
    offset: (() => {
      const m = valid.reduce((a, s) => a + s.w * s.dT, 0);
      const sd = Math.sqrt(valid.reduce((a, s) => a + s.w * (s.dT - m) ** 2, 0));
      return { mean: m, sd, prior, informative: !!(silkLog || tasselLog || matLog || milkLog) };
    })(), lat, elev, awc,
    matLater: mat.p90 >= SEASON_DAYS,
    matDates: dates(mat), silkDates: dates(silk),
    mat98, mat98Dates: { from: addDays(sow, mat98.lo), to: addDays(sow, mat98.hi) }, mat98Later: mat98.hi >= SEASON_DAYS,
    nYears: scenarios.length,
    reason: explainRange({ field, logs: usable, confidence, emergLog, leafLogs, silkLog, tasselLog }),
  };
}

function normalise(S) {
  let m = -Infinity;
  for (const s of S) if (s.lw > m) m = s.lw;
  let W = 0;
  for (const s of S) { s.w = Math.exp(s.lw - m); W += s.w; }
  for (const s of S) s.w /= W;
}

export function wquantile(samples, key, p) {
  const arr = samples.map((s) => [s[key], s.w]).sort((a, b) => a[0] - b[0]);
  let acc = 0;
  for (const [v, w] of arr) { acc += w; if (acc >= p) return v; }
  return arr[arr.length - 1][0];
}

// draw m samples in proportion to weight (systematic resampling)
function resample(samples, m, r) {
  const out = [];
  let u = r() / m, acc = 0, i = 0;
  for (let k = 0; k < m; k++) {
    const t = u + k / m;
    while (i < samples.length - 1 && acc + samples[i].w < t) { acc += samples[i].w; i++; }
    out.push(samples[i]);
  }
  return out;
}

function explainRange({ field, logs, confidence, silkLog, tasselLog, leafLogs, emergLog }) {
  if (logs.some((l) => l.type === 'maturity')) return 'Maturity was logged, so the date is known.';
  if (silkLog || tasselLog) return 'Flowering is logged, so only grain-fill weather is still uncertain.';
  if (leafLogs.length) return 'Leaf counts show how fast this crop is developing. Logging flowering will narrow it most.';
  if (emergLog) return 'Emergence is logged. A leaf count in about 3 weeks will narrow the range.';
  if (!(field.cls in CLASSES)) return 'The variety is unknown, so the range covers early to late types. Log emergence and leaf counts to narrow it.';
  return `Based on typical ${CLASSES[field.cls].label.toLowerCase()} varieties and ${confidence === 'Low' ? 'uncertain' : 'expected'} weather. Logging emergence and leaf counts will narrow it.`;
}

// ---------- growth stage ----------
// Grain-fill stages as fractions of silking-to-black-layer time (blister, milk,
// dough, dent), from the usual 10-14, 18-22, 24-28 and 35-42 days of a 60-day fill.
export const R_STAGES = [0.18, 0.32, 0.44, 0.62];
export function growthStage({ ttNow, ttEm, silkTT, matTT, daysSinceSowing, logs = [], phy = 1 }) {
  if (daysSinceSowing < 0) return { code: 'Planned', name: 'Not sown yet', pct: 0 };
  const has = (t) => logs.some((l) => l.type === t);
  if (has('maturity')) return { code: 'R6', name: 'Physiological maturity', pct: 1 };
  const pct = Math.min(1, ttNow / matTT);
  if (ttNow < ttEm && !has('emergence')) return { code: 'VE', name: 'Germinating', pct };
  const tasselTT = silkTT - TASSEL_TO_SILK;
  if (ttNow < tasselTT && !has('tassel') && !has('silk')) {
    const leaves = Math.max(1, Math.floor(collarsAt(ttNow - ttEm, phy)));
    return { code: `V${leaves}`, name: `${leaves}-leaf stage`, pct, leaves };
  }
  if (ttNow < silkTT && !has('silk')) return { code: 'VT', name: 'Tasselling', pct };
  const f = (ttNow - silkTT) / (matTT - silkTT);
  if (f < R_STAGES[0]) return { code: 'R1', name: 'Silking (flowering)', pct };
  if (f < R_STAGES[1]) return { code: 'R2', name: 'Blister', pct };
  if (f < R_STAGES[2]) return { code: 'R3', name: 'Milk', pct };
  if (f < R_STAGES[3]) return { code: 'R4', name: 'Dough', pct };
  if (f < 1) return { code: 'R5', name: 'Dent', pct };
  return { code: 'R6', name: 'Physiological maturity', pct: 1 };
}

// ---------- stress alerts at flowering ----------
// Heat and drought chances are counted per sample, each with its own flowering day
// and its own past year, so they follow the spread of the estimate.
export function floweringRisk(est, { awc = est.awc ?? 140, m = 200 } = {}) {
  const { silk, scenarios, lastKnown, sowing, todayIdx, known, samples, lat } = est;
  const win0 = Math.round(silk.p10) - 5, win1 = Math.round(silk.p90) + 5;
  const heatDays = [];
  for (let i = Math.max(0, win0, todayIdx); i <= Math.min(win1, lastKnown); i++) {
    const d = known[i];
    if (d && d.tmax >= HEAT_T && d.src === 'fcst') heatDays.push({ date: addDays(sowing, i), tmax: d.tmax });
  }
  const r = rng(11);
  const draw = resample(samples, m, r);
  let heat = 0, dry = 0;
  const wbCache = new Map();
  for (const s of draw) {
    const sc = scenarios[s.sc];
    let h = 0;
    for (let i = s.silkDay - 7; i <= s.silkDay + 7; i++) if (sc.clim[i] && sc.clim[i].tmax >= HEAT_T) h++;
    if (h >= 2) heat++;
    const key = `${s.sc}:${Math.round(s.silkDay / 3)}:${Math.round(s.matDay / 5)}`;
    let wb = wbCache.get(key);
    if (!wb) { wb = waterBalance(sc.clim, { silkDay: s.silkDay, matDay: s.matDay, awc, lat, sowing }); wbCache.set(key, wb); }
    let c = 0;
    for (let i = s.silkDay - 7; i <= s.silkDay + 7; i++) if (wb[i] && wb[i].stress > 0.3) c++;
    if (c >= 4) dry++;
  }
  // drought in the coming days, on the observed and forecast weather
  const droughtDays = [];
  const wbNow = waterBalance(known, { silkDay: Math.round(silk.p50), matDay: Math.round(est.mat.p50), awc, lat, sowing });
  for (let i = Math.max(0, win0, todayIdx); i <= Math.min(win1, lastKnown, wbNow.length - 1); i++)
    if (wbNow[i].stress > 0.3) droughtDays.push({ date: addDays(sowing, i), stress: wbNow[i].stress });
  return {
    window: { start: addDays(sowing, win0), end: addDays(sowing, win1) },
    inForecast: win0 <= lastKnown && win1 >= todayIdx,
    past: win1 < todayIdx,
    heatDays, droughtDays,
    heatChance: heat / draw.length, droughtChance: dry / draw.length, nYears: scenarios.length,
  };
}

// ---------- harvest window ----------
// Grain dries from about 32% moisture at black layer to about 20% for harvest. The
// drying rate follows evaporative demand (reference evapotranspiration), slower on
// rain days. Run per sample, so the window carries the spread of maturity and of
// the weather. DRY_RATE is set so a typical 4.5 mm/day dries about 0.66 points/day.
export const DRY_RATE = 0.147, MOIST_BLACK = 32, MOIST_HARVEST = 20;
export function harvestWindow(est, { m = 300 } = {}) {
  const { scenarios, lastKnown, sowing, samples, lat, known } = est;
  const r = rng(13);
  const draw = resample(samples, m, r);
  const ready = [], dd = [];
  for (const s of draw) {
    const days = scenarios[s.sc].days;
    let moist = MOIST_BLACK, i = Math.min(s.matDay, days.length - 1);
    while (moist > MOIST_HARVEST && i < days.length - 1) {
      const d = days[i];
      moist -= DRY_RATE * et0Of(d, lat, addDays(sowing, i)) * (d.rain > 2 ? 0.4 : 1);
      i++;
    }
    ready.push({ v: i, w: 1 / m });
    dd.push({ v: i - s.matDay, w: 1 / m });
  }
  const qq = (arr, p) => wquantile(arr.map((x) => ({ x: x.v, w: x.w })), 'x', p);
  const start = Math.round(qq(ready, 0.1));
  const end = Math.round(qq(ready, 0.9)) + 7;
  const dryDownDays = Math.round(qq(dd, 0.5));
  // the single date to lead with: when the grain is most likely dry enough to harvest,
  // and how many days it could move either way (8 in 10 outcomes)
  const mid = Math.round(qq(ready, 0.5));
  const spread = Math.max(1, Math.round((Math.round(qq(ready, 0.9)) - start) / 2));
  const days = [];
  const nDays = scenarios[0].days.length;
  for (let j = start; j <= end && j < nDays; j++) {
    let p;
    if (j <= lastKnown && known[j].src === 'fcst') {
      const d = known[j];
      p = d.pop != null ? d.pop / 100 : d.rain > 1 ? 0.8 : 0.1;
    } else {
      let wet = 0;
      for (const sc of scenarios) {
        let w = 0;
        for (let o = -2; o <= 2; o++) { const d = sc.days[j + o]; if (d && d.rain > 2) w++; }
        wet += w / 5;
      }
      p = wet / scenarios.length;
    }
    days.push({ idx: j, date: addDays(sowing, j), pRain: p, fcst: j <= lastKnown });
  }
  let best = null;
  for (let j = 0; j + 2 < days.length; j++) {
    const score = days[j].pRain + days[j + 1].pRain + days[j + 2].pRain;
    if (!best || score < best.score) best = { score, from: days[j].date, to: days[j + 2].date, fcst: days[j].fcst };
  }
  return {
    start: addDays(sowing, start), end: addDays(sowing, end), mid: addDays(sowing, mid), spread, days, best, dryDownDays,
    meanRainChance: days.reduce((a, d) => a + d.pRain, 0) / (days.length || 1),
  };
}

// ---------- planting advice ----------
// For each candidate sowing date and maturity class, run every past year with a few
// draws of variety heat need and site offset, and count seasons without a setback.
export function plantingAdvice({ daily, fromIso, weeks = 26, step = 14, awc = 140, years = 11, lat = null, draws = 3, seed = 5, offset = { mean: 0, sd: OFFSET_SD } }) {
  const classes = Object.keys(CLASSES).filter((k) => !CLASSES[k].unsupported);
  const r = rng(seed);
  const rows = [];
  for (let w = 0; w < weeks; w++) {
    const sow = addDays(fromIso, w * step);
    const { scenarios } = buildScenarios(daily, sow, SEASON_DAYS, years);
    if (!scenarios.length) continue;
    const row = { sow, cells: {} };
    for (const cls of classes) {
      const c = CLASSES[cls];
      let good = 0, est = 0, heat = 0, dryFlower = 0, dryFill = 0, n = 0, matDaysSum = 0;
      for (const sc of scenarios) {
        for (let k = 0; k < draws; k++) {
          const z = normal(r);
          const tt = c.ttMean + c.ttSd * z;
          const cum = sc.track.cum(offIndex(-(offset.mean + offset.sd * normal(r))));
          const silkDay = dayAt(cum, SILK_RATIO * tt);
          const matDay = dayAt(cum, tt);
          if (silkDay == null || matDay == null) { n++; continue; } // did not mature: a setback
          n++; matDaysSum += matDay;
          let r14 = 0, spell = 0, maxSpell = 0;
          for (let i = 0; i < 30; i++) {
            const rain = sc.days[i].rain || 0;
            if (i < 14) r14 += rain;
            spell = rain < 1 ? spell + 1 : 0;
            maxSpell = Math.max(maxSpell, spell);
          }
          const estOk = r14 >= 25 && maxSpell <= 10;
          let h = 0;
          for (let i = silkDay - 7; i <= silkDay + 7; i++) if (sc.days[i] && sc.days[i].tmax >= HEAT_T) h++;
          const wb = waterBalance(sc.days, { silkDay, matDay, awc, lat, sowing: sow });
          let sf = 0, sg = 0;
          for (let i = silkDay - 7; i <= silkDay + 7; i++) if (wb[i] && wb[i].stress > 0.3) sf++;
          for (let i = silkDay + 8; i <= matDay; i++) if (wb[i] && wb[i].stress > 0.5) sg++;
          const fillBad = sg > 0.35 * (matDay - silkDay);
          if (estOk) est++;
          if (h >= 2) heat++;
          if (sf >= 4) dryFlower++;
          if (fillBad) dryFill++;
          if (estOk && h < 2 && sf < 4 && !fillBad) good++;
        }
      }
      if (!n) continue;
      row.cells[cls] = {
        success: good / n, establish: est / n, heat: heat / n, dryFlower: dryFlower / n, dryFill: dryFill / n,
        days: Math.round(matDaysSum / Math.max(1, n)), n: scenarios.length,
      };
    }
    rows.push(row);
  }
  let best = null;
  for (const r of rows) for (const [cls, c] of Object.entries(r.cells)) {
    if (!best || c.success > best.success + 1e-9) best = { sow: r.sow, cls, ...c };
  }
  return { rows, best, classes };
}

// ---------- plain-language answers (Phase 1 assistant, rule-based) ----------
const NEXT_ANSWER = {
  emergence: 'Log the date when most seedlings came up. It sets the start of the crop clock.',
  leaves: 'Count the leaves with a visible collar on 5 plants, including dead lower leaves, and log the average. Then log the day half the plants show silks.',
  silk: 'Watch for silks. Log the day about half the plants show silks. That record narrows the range the most.',
  milkline: 'Break a cob in the middle and look at the kernels from the side. Log the day the line between the hard top and the milky base is halfway down. Black layer usually follows about two weeks later.',
  maturity: 'Log the date most cobs reach black layer (a dark line at the base of the kernel). That confirms maturity and improves forecasts for your area.',
  harvest: 'Log the day you harvest. It improves forecasts for other farmers nearby.',
};

export function answer(q, ctx) {
  const t = q.toLowerCase();
  const { est, risk, harvest, fmt } = ctx;
  if (!est) return 'Add a field first, then I can answer questions about it.';
  const range = `${fmt(est.matDates.p10)} and ${fmt(est.matDates.p90)}${est.matLater ? ' or later' : ''}`;
  const an = (w) => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
  // Questions about the grain or the harvest go to the harvest answer even when they say "dry".
  const aboutHarvest = /(harvest|pick|grain|cob|kernel)/.test(t);
  if (!aboutHarvest && /(heat|hot|temperature|drought|dry|water|stress)/.test(t)) {
    if (risk.past) return 'Flowering has passed, so heat and drought at flowering are no longer a risk this season.';
    const parts = [];
    if (risk.heatDays.length) parts.push(`The forecast shows ${risk.heatDays.length} day${risk.heatDays.length > 1 ? 's' : ''} at ${HEAT_T}°C or hotter while your maize flowers, the stage when heat does most harm to yield.`);
    else if (risk.inForecast) parts.push(`No days at ${HEAT_T}°C or hotter are forecast during flowering.`);
    parts.push(`In ${Math.round(risk.heatChance * 100)}% of likely outcomes over the last ${risk.nYears} years, flowering had 2 or more very hot days, and in ${Math.round(risk.droughtChance * 100)}% the crop ran short of water.`);
    if (risk.droughtDays.length) parts.push('Soil water is forecast to run low during flowering. If you can irrigate, do it then.');
    return parts.join(' ');
  }
  if (aboutHarvest || /(rain|dry)/.test(t)) {
    const b = harvest.best;
    return `Plan to harvest between ${fmt(harvest.start)} and ${fmt(harvest.end)}. That allows about ${harvest.dryDownDays} days for the grain to dry in the field after it matures.` +
      (b ? ` The driest stretch ${b.fcst ? 'in the forecast' : 'in past years'} is ${fmt(b.from)} to ${fmt(b.to)}.` : '');
  }
  if (/(wide|why|sure|confiden|accura|range)/.test(t)) return `${est.reason} Right now 80% of likely outcomes fall between ${range}.${est.warnings.length ? ' ' + est.warnings[0].msg : ''}`;
  if (/(log|record|next|observe|count)/.test(t)) {
    const has = (x) => (ctx.logs || []).some((l) => l.type === x);
    const next = ctx.next || (has('maturity') ? 'harvest' : has('milkline') ? 'maturity' : !has('emergence') ? 'emergence' : !has('silk') && !has('tassel') ? 'leaves' : 'milkline');
    return NEXT_ANSWER[next] || NEXT_ANSWER.leaves;
  }
  if (/(plant|sow|variety|seed|when should)/.test(t)) {
    const a = ctx.advice?.best;
    if (!a) return 'Open the Plan tab to see the best sowing weeks for your field.';
    return `For this location, sowing ${an(CLASSES[a.cls].label.toLowerCase())} variety around ${fmt(a.sow)} worked best in the last ${a.n} years (${Math.round(a.success * 100)}% of seasons without a major setback).`;
  }
  return `Your maize will most likely reach maturity around ${fmt(est.matDates.p50)}, probably between ${range}. Ask me about harvest, heat, the range, or what to log next.`;
}
