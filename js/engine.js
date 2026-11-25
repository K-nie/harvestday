// Maize maturity estimation engine (Phase 1).
// Pure functions only: no DOM, no network. Runs in the browser and in Node tests.
//
// Model in one paragraph: development is driven by thermal time (growing degree
// days, base 10 °C, max capped at 30 °C). The variety's thermal time to
// physiological maturity (TTmat) is unknown, so it starts as a prior from its
// maturity class. Weather after today is uncertain, so each Monte Carlo sample is
// paired with a weather scenario: observed days, then the 16-day forecast, then one
// past year's weather for the same calendar dates. Farmer logs (emergence, leaf
// count, tasselling/silking) re-weight the samples, which narrows the range.

export const BASE_T = 10;
export const CAP_T = 30;
export const HEAT_T = 35; // °C, heat stress threshold at flowering
export const PHYLLOCHRON = 47; // °C·d per leaf with a visible collar (base 10)
export const SEASON_DAYS = 260;

// Priors in °C·d from sowing to black layer, computed on Open-Meteo (ERA5)
// daily temperatures. Fitted to the CIMMYT TAMASA Ethiopia 2016 phenology trials
// (20 varieties, 4 sites at 1,230-2,150 m, 3 sowing dates each) and checked
// against Nigerian savanna trials. See docs/calibration.md. A class is a heat-unit
// class: highland hybrids that take 180+ days in the cold need about as many
// °C·d as mid-altitude medium hybrids. "Very late" has the least evidence.
export const CLASSES = {
  early:     { label: 'Early',      ttMean: 1300, ttSd: 85 },
  medium:    { label: 'Medium',     ttMean: 1450, ttSd: 95 },
  late:      { label: 'Late',       ttMean: 1550, ttSd: 100 },
  verylate:  { label: 'Very late',  ttMean: 1650, ttSd: 110 },
};
// Location bias between the gridded weather and the field: in the trials it was
// consistent at a site (-10% to +12%) and had an SD of about 8% across sites.
export const K_SD = 0.09;
// Silking (flowering) as a fraction of sowing-to-black-layer thermal time.
export const SILK_RATIO = 0.51;
export const SILK_RATIO_SD = 0.04;
// Sowing to emergence, °C·d.
export const EM_TT = 80;
export const UNKNOWN_MIX = { early: 0.25, medium: 0.4, late: 0.25, verylate: 0.1 };

// Approximate maturity classes from public seed-company descriptions.
// Used only to pick a prior; the logs correct it.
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
  { name: 'H614D', cls: 'verylate' },
  { name: 'H6213', cls: 'verylate' },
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
const npdf = (x, m, s) => Math.exp(-0.5 * ((x - m) / s) ** 2) / s;

// ---------- thermal time ----------
export function gdd(tmax, tmin) {
  if (tmax == null || tmin == null) return 0;
  const hi = Math.min(Math.max(tmax, BASE_T), CAP_T);
  const lo = Math.min(Math.max(tmin, BASE_T), CAP_T);
  return Math.max(0, (hi + lo) / 2 - BASE_T);
}

// ---------- weather scenarios ----------
// daily: { 'YYYY-MM-DD': {tmax, tmin, rain, et0, pop?, src} }
// Returns one scenario per past year. Known days (observed or forecast) are shared.
export function buildScenarios(daily, startIso, nDays, years = 10) {
  const known = [];
  for (let i = 0; i < nDays; i++) known.push(daily[addDays(startIso, i)] || null);
  let lastKnown = -1;
  for (let i = 0; i < nDays; i++) if (known[i] && known[i].src !== 'clim') lastKnown = i;
  const startYear = +startIso.slice(0, 4);
  const scen = [];
  for (let y = 1; y <= years; y++) {
    const days = new Array(nDays);
    const clim = new Array(nDays); // that past year's weather only, for "how often" statistics
    let ok = 0;
    for (let i = 0; i < nDays; i++) {
      const d = addDays(startIso, i);
      // the same calendar day y years before
      const h = daily[shiftYears(d, -y)];
      clim[i] = h && h.tmax != null ? { ...h, src: 'clim' } : null;
      if (i <= lastKnown && known[i]) { days[i] = known[i]; ok++; continue; }
      days[i] = clim[i];
      if (clim[i]) ok++;
    }
    if (ok < nDays * 0.6) continue; // not enough history for this year
    // fill gaps with neighbours
    for (let i = 0; i < nDays; i++) if (!days[i]) days[i] = days[i - 1] || days.find(Boolean);
    for (let i = 0; i < nDays; i++) if (!clim[i]) clim[i] = clim[i - 1] || days[i];
    const cum = new Float64Array(nDays + 1);
    for (let i = 0; i < nDays; i++) cum[i + 1] = cum[i] + gdd(days[i].tmax, days[i].tmin);
    scen.push({ year: startYear - y, days, clim, cum });
  }
  return { scenarios: scen, lastKnown };
}

// first day index i such that k * cum[i+1] >= tt ; returns fractional day count
function dayAtTT(cum, tt, k) {
  const target = tt / k;
  let lo = 0, hi = cum.length - 1;
  if (cum[hi] < target) return null;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] >= target) hi = mid; else lo = mid + 1;
  }
  return lo; // days after sowing
}

// ---------- estimation ----------
// field: { sowing, cls: 'early'|...|'unknown' }
// logs: [{ type: 'emergence'|'leaves'|'tassel'|'silk'|'maturity', date, value? }]
export function estimate({ field, logs = [], daily, today, n = 2000, seed = 7 }) {
  const sow = field.sowing;
  const { scenarios, lastKnown } = buildScenarios(daily, sow, SEASON_DAYS);
  if (!scenarios.length) throw new Error('Not enough weather history for this location.');
  const r = rng(seed);
  const todayIdx = diffDays(today, sow);
  // observed cumulative GDD is shared by all scenarios up to lastKnown
  const obsCum = scenarios[0].cum;

  const mix = field.cls in CLASSES ? { [field.cls]: 1 } : UNKNOWN_MIX;
  const mixKeys = Object.keys(mix);
  const pick = () => {
    let u = r(), acc = 0;
    for (const k of mixKeys) { acc += mix[k]; if (u <= acc) return k; }
    return mixKeys[mixKeys.length - 1];
  };

  const byType = (t) => logs.filter((l) => l.type === t).sort((a, b) => a.date.localeCompare(b.date));
  const emergLog = byType('emergence')[0];
  const leafLogs = byType('leaves');
  const tasselLog = byType('tassel')[0];
  const silkLog = byType('silk')[0];
  const matLog = byType('maturity')[0];
  const ttAt = (iso) => {
    const i = diffDays(iso, sow);
    if (i < 0) return 0;
    return obsCum[Math.min(i + 1, obsCum.length - 1)];
  };

  const S = [];
  for (let j = 0; j < n; j++) {
    const cls = pick();
    const c = CLASSES[cls];
    const s = {
      cls,
      ttMat: c.ttMean + c.ttSd * normal(r),
      k: 1 + K_SD * normal(r),          // local thermal bias (grid weather vs field)
      ratio: SILK_RATIO + SILK_RATIO_SD * normal(r), // silking as a fraction of TTmat
      ttEm: EM_TT + 15 * normal(r),        // sowing to emergence
      scen: scenarios[Math.floor(r() * scenarios.length)],
      w: 1,
    };
    if (s.ttEm < 30) s.ttEm = 30;

    // --- likelihoods from logs ---
    if (emergLog) {
      const obs = s.k * ttAt(emergLog.date);
      s.w *= npdf(obs, s.ttEm, 12);
      s.ttEm = obs; // condition on the observed emergence
    }
    for (const l of leafLogs) {
      const since = s.k * ttAt(l.date) - s.ttEm;
      const expected = Math.max(0, since / PHYLLOCHRON);
      s.w *= npdf(+l.value, expected, 1.2);
    }
    const ttSilk = s.ratio * s.ttMat + (s.ttEm - EM_TT);
    // A leaf count with no tassel logged yet means tasselling had not happened on that date.
    const lastLeaf = leafLogs[leafLogs.length - 1];
    if (lastLeaf && !tasselLog && !silkLog) {
      const z = (ttSilk - 45 - s.k * ttAt(lastLeaf.date)) / 20;
      s.w *= 1 / (1 + Math.exp(-z));
      // visible collars n need at least n phyllochrons before tasselling
      s.w *= 1 / (1 + Math.exp(-((ttSilk - 45 - s.ttEm) / PHYLLOCHRON - +lastLeaf.value) / 0.8));
    }
    if (silkLog) s.w *= npdf(s.k * ttAt(silkLog.date), ttSilk, 25);
    else if (tasselLog) s.w *= npdf(s.k * ttAt(tasselLog.date), ttSilk - 45, 35);
    if (matLog) s.w *= npdf(s.k * ttAt(matLog.date), s.ttMat + (s.ttEm - EM_TT), 20);

    s.silkTT = ttSilk;
    s.matTT = s.ttMat + (s.ttEm - EM_TT);
    s.silkDay = dayAtTT(s.scen.cum, s.silkTT, s.k);
    s.matDay = dayAtTT(s.scen.cum, s.matTT, s.k);
    S.push(s);
  }
  const valid = S.filter((s) => s.matDay != null && s.silkDay != null && s.w > 0);
  const W = valid.reduce((a, s) => a + s.w, 0);
  if (!valid.length || !(W > 0)) throw new Error('Logs are inconsistent with the weather data. Check the dates.');
  for (const s of valid) s.w /= W;
  const ess = 1 / valid.reduce((a, s) => a + s.w * s.w, 0);

  const q = (key, p) => wquantile(valid, key, p);
  const mat = { p10: q('matDay', 0.1), p50: q('matDay', 0.5), p90: q('matDay', 0.9) };
  const silk = { p10: q('silkDay', 0.1), p50: q('silkDay', 0.5), p90: q('silkDay', 0.9) };
  const width = mat.p90 - mat.p10;
  const confidence = width <= 10 ? 'High' : width <= 20 ? 'Medium' : 'Low';
  const confScore = Math.max(0.05, Math.min(1, 1 - (width - 4) / 46));

  // class posterior (useful for "what variety is this behaving like")
  const clsPost = {};
  for (const s of valid) clsPost[s.cls] = (clsPost[s.cls] || 0) + s.w;

  const k50 = wquantile(valid, 'k', 0.5);
  const ttEm50 = emergLog ? k50 * ttAt(emergLog.date) : wquantile(valid, 'ttEm', 0.5);
  const silkTT50 = wquantile(valid, 'silkTT', 0.5);
  const matTT50 = wquantile(valid, 'matTT', 0.5);
  const ttNow = todayIdx < 0 ? 0 : k50 * obsCum[Math.min(todayIdx + 1, obsCum.length - 1)];
  const stage = growthStage({ ttNow, ttEm: ttEm50, silkTT: silkTT50, matTT: matTT50, daysSinceSowing: todayIdx, logs });

  return {
    sowing: sow, today, todayIdx, lastKnown, scenarios, samples: valid, ess,
    mat, silk, width, confidence, confScore, clsPost, stage,
    matDates: { p10: addDays(sow, mat.p10), p50: addDays(sow, mat.p50), p90: addDays(sow, mat.p90) },
    silkDates: { p10: addDays(sow, silk.p10), p50: addDays(sow, silk.p50), p90: addDays(sow, silk.p90) },
    nYears: scenarios.length,
    reason: explainRange({ field, logs, width, confidence, emergLog, leafLogs, silkLog, tasselLog }),
  };
}

export function wquantile(samples, key, p) {
  const arr = samples.map((s) => [s[key], s.w]).sort((a, b) => a[0] - b[0]);
  let acc = 0;
  for (const [v, w] of arr) { acc += w; if (acc >= p) return v; }
  return arr[arr.length - 1][0];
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
export function growthStage({ ttNow, ttEm, silkTT, matTT, daysSinceSowing, logs = [] }) {
  if (daysSinceSowing < 0) return { code: 'Planned', name: 'Not sown yet', pct: 0 };
  const has = (t) => logs.some((l) => l.type === t);
  if (has('maturity')) return { code: 'R6', name: 'Physiological maturity', pct: 1 };
  const pct = Math.min(1, ttNow / matTT);
  if (ttNow < ttEm && !has('emergence')) return { code: 'VE', name: 'Germinating', pct };
  const tasselTT = silkTT - 45;
  if (ttNow < tasselTT && !has('tassel') && !has('silk')) {
    const leaves = Math.max(1, Math.floor((ttNow - ttEm) / PHYLLOCHRON));
    return { code: `V${leaves}`, name: `${leaves}-leaf stage`, pct, leaves };
  }
  if (ttNow < silkTT && !has('silk')) return { code: 'VT', name: 'Tasselling', pct };
  const f = (ttNow - silkTT) / (matTT - silkTT);
  if (f < 0.1) return { code: 'R1', name: 'Silking (flowering)', pct };
  if (f < 0.22) return { code: 'R2', name: 'Blister', pct };
  if (f < 0.38) return { code: 'R3', name: 'Milk', pct };
  if (f < 0.6) return { code: 'R4', name: 'Dough', pct };
  if (f < 1) return { code: 'R5', name: 'Dent', pct };
  return { code: 'R6', name: 'Physiological maturity', pct: 1 };
}

// ---------- soil water ----------
// Available water capacity in mm per m of soil from texture (Saxton & Rawls 2006, simplified).
export function awcFromTexture(sandPct, clayPct, somPct = 1.5) {
  const S = sandPct / 100, C = clayPct / 100, OM = somPct;
  const t1500 = -0.024 * S + 0.487 * C + 0.006 * OM + 0.005 * S * OM - 0.013 * C * OM + 0.068 * S * C + 0.031;
  const wp = t1500 + (0.14 * t1500 - 0.02);
  const t33 = -0.251 * S + 0.195 * C + 0.011 * OM + 0.006 * S * OM - 0.027 * C * OM + 0.452 * S * C + 0.299;
  const fc = t33 + (1.283 * t33 * t33 - 0.374 * t33 - 0.015);
  return Math.max(50, Math.min(250, (fc - wp) * 1000));
}

// Daily bucket model along one scenario with one phenology.
// Returns per-day {stress: 0..1, dr, taw}
export function waterBalance(days, { silkDay, matDay, awc = 140, startDepletion = 0.3 }) {
  const out = [];
  let dr = null;
  for (let i = 0; i < days.length && i <= matDay + 5; i++) {
    const f = i / silkDay;
    const root = Math.min(1.0, 0.15 + 0.85 * Math.min(1, f)); // m
    const taw = awc * root;
    if (dr == null) dr = startDepletion * taw;
    const kc = i < 0.2 * silkDay ? 0.35 : i < silkDay ? 0.35 + 0.85 * (i - 0.2 * silkDay) / (0.8 * silkDay)
      : i < silkDay + 0.5 * (matDay - silkDay) ? 1.2 : 1.2 - 0.6 * (i - silkDay - 0.5 * (matDay - silkDay)) / (0.5 * (matDay - silkDay) || 1);
    const d = days[i];
    const et0 = d.et0 != null ? d.et0 : Math.max(1, 0.0023 * ((d.tmax + d.tmin) / 2 + 17.8) * Math.sqrt(Math.max(0, d.tmax - d.tmin)) * 15);
    const raw = 0.55 * taw;
    const ks = dr > raw ? Math.max(0, (taw - dr) / (taw - raw)) : 1;
    const etc = kc * et0 * ks;
    const effRain = d.rain > 5 ? 0.8 * d.rain : 0.3 * (d.rain || 0);
    dr = Math.min(taw, Math.max(0, dr + etc - effRain));
    out.push({ stress: 1 - ks, dr, taw });
  }
  return out;
}

// ---------- stress alerts at flowering ----------
export function floweringRisk(est, { awc = 140 } = {}) {
  const { silk, mat, scenarios, lastKnown, sowing, todayIdx } = est;
  const win0 = Math.round(silk.p10) - 5, win1 = Math.round(silk.p90) + 5;
  const known = scenarios[0].days;
  const heatDays = [];
  for (let i = Math.max(0, win0, todayIdx); i <= Math.min(win1, lastKnown); i++) {
    const d = known[i];
    if (d && d.tmax >= HEAT_T && d.src === 'fcst') heatDays.push({ date: addDays(sowing, i), tmax: d.tmax });
  }
  // climatological risk across scenarios
  let heatYears = 0, droughtYears = 0;
  const droughtDays = [];
  for (const sc of scenarios) {
    let h = 0;
    for (let i = Math.max(0, win0); i <= win1; i++) if (sc.clim[i] && sc.clim[i].tmax >= HEAT_T) h++;
    if (h >= 2) heatYears++;
    const wb = waterBalance(sc.clim, { silkDay: Math.round(silk.p50), matDay: Math.round(mat.p50), awc });
    let s = 0;
    for (let i = Math.max(0, win0); i <= Math.min(win1, wb.length - 1); i++) if (wb[i].stress > 0.3) s++;
    if (s >= 4) droughtYears++;
    if (sc === scenarios[0]) {
      const wbNow = waterBalance(sc.days, { silkDay: Math.round(silk.p50), matDay: Math.round(mat.p50), awc });
      for (let i = Math.max(0, win0, todayIdx); i <= Math.min(win1, lastKnown, wbNow.length - 1); i++)
        if (wbNow[i].stress > 0.3) droughtDays.push({ date: addDays(sowing, i), stress: wbNow[i].stress });
    }
  }
  const n = scenarios.length;
  const inForecast = win0 <= lastKnown && win1 >= todayIdx;
  const past = win1 < todayIdx;
  return {
    window: { start: addDays(sowing, win0), end: addDays(sowing, win1) },
    inForecast, past,
    heatDays, droughtDays,
    heatChance: heatYears / n, droughtChance: droughtYears / n, nYears: n,
  };
}

// ---------- harvest window ----------
export function harvestWindow(est) {
  const { mat, scenarios, lastKnown, sowing } = est;
  const sc0 = scenarios[0];
  const m = Math.round(mat.p50);
  // grain dry-down from ~32% at black layer to ~20%: about 0.03 * Tmean %-points per day, slower on rain days
  let moist = 32, i = m;
  while (moist > 20 && i < sc0.days.length - 1) {
    const d = sc0.days[i];
    const t = (d.tmax + d.tmin) / 2;
    moist -= 0.03 * t * (d.rain > 2 ? 0.4 : 1);
    i++;
  }
  const start = Math.max(Math.round(mat.p10) + (i - m), m + 7);
  const end = Math.round(mat.p90) + (i - m) + 10;
  // daily chance of rain from forecast (when in range) or from history
  const days = [];
  for (let j = start; j <= end && j < sc0.days.length; j++) {
    let p;
    if (j <= lastKnown && sc0.days[j].src === 'fcst') {
      const d = sc0.days[j];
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
  // best 3-day dry stretch
  let best = null;
  for (let j = 0; j + 2 < days.length; j++) {
    const score = days[j].pRain + days[j + 1].pRain + days[j + 2].pRain;
    if (!best || score < best.score) best = { score, from: days[j].date, to: days[j + 2].date, fcst: days[j].fcst };
  }
  return {
    start: addDays(sowing, start), end: addDays(sowing, end), days, best,
    dryDownDays: i - m,
    meanRainChance: days.reduce((a, d) => a + d.pRain, 0) / (days.length || 1),
  };
}

// ---------- planting advice ----------
// For each candidate sowing week and maturity class, run every past year and score it.
export function plantingAdvice({ daily, fromIso, weeks = 26, step = 14, awc = 140, years = 11 }) {
  const classes = Object.keys(CLASSES);
  const rows = [];
  for (let w = 0; w < weeks; w++) {
    const sow = addDays(fromIso, w * step);
    const { scenarios } = buildScenarios(daily, sow, SEASON_DAYS, years);
    if (!scenarios.length) continue;
    const row = { sow, cells: {} };
    for (const cls of classes) {
      const c = CLASSES[cls];
      let good = 0, est = 0, heat = 0, dryStart = 0, dryFlower = 0, dryFill = 0, n = 0, matDaysSum = 0;
      for (const sc of scenarios) {
        const silkDay = dayAtTT(sc.cum, SILK_RATIO * c.ttMean, 1);
        const matDay = dayAtTT(sc.cum, c.ttMean, 1);
        if (silkDay == null || matDay == null) continue;
        n++; matDaysSum += matDay;
        // establishment: >= 25 mm in the first 14 days and no dry spell over 10 days in the first 30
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
        const wb = waterBalance(sc.days, { silkDay, matDay, awc });
        let sf = 0, sg = 0;
        for (let i = silkDay - 7; i <= silkDay + 7; i++) if (wb[i] && wb[i].stress > 0.3) sf++;
        for (let i = silkDay + 8; i <= matDay; i++) if (wb[i] && wb[i].stress > 0.5) sg++;
        const fillBad = sg > 0.35 * (matDay - silkDay);
        if (estOk) est++; else dryStart++;
        if (h >= 2) heat++;
        if (sf >= 4) dryFlower++;
        if (fillBad) dryFill++;
        if (estOk && h < 2 && sf < 4 && !fillBad) good++;
      }
      if (!n) continue;
      row.cells[cls] = {
        success: good / n, establish: est / n, heat: heat / n, dryFlower: dryFlower / n, dryFill: dryFill / n,
        days: Math.round(matDaysSum / n), n,
      };
    }
    rows.push(row);
  }
  let best = null;
  for (const r of rows) for (const [cls, c] of Object.entries(r.cells)) {
    // prefer later classes on ties: they yield more when the season allows
    const score = c.success + 0.02 * classes.indexOf(cls);
    if (!best || score > best.score) best = { score, sow: r.sow, cls, ...c };
  }
  return { rows, best, classes };
}

// ---------- plain-language answers (Phase 1 assistant, rule-based) ----------
export function answer(q, ctx) {
  const t = q.toLowerCase();
  const { est, risk, harvest, fmt } = ctx;
  if (!est) return 'Add a field first, then I can answer questions about it.';
  const range = `${fmt(est.matDates.p10)} and ${fmt(est.matDates.p90)}`;
  const an = (w) => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);
  if (/(heat|hot|temperature|drought|dry|water|stress)/.test(t)) {
    if (risk.past) return 'Flowering has passed, so heat and drought at flowering are no longer a risk this season.';
    const parts = [];
    if (risk.heatDays.length) parts.push(`The forecast shows ${risk.heatDays.length} day${risk.heatDays.length > 1 ? 's' : ''} at ${HEAT_T}°C or hotter while your maize flowers, the stage when heat does most harm to yield.`);
    else if (risk.inForecast) parts.push(`No days at ${HEAT_T}°C or hotter are forecast during flowering.`);
    parts.push(`In ${Math.round(risk.heatChance * 100)}% of the last ${risk.nYears} years this flowering window had 2 or more very hot days, and in ${Math.round(risk.droughtChance * 100)}% the crop ran short of water.`);
    if (risk.droughtDays.length) parts.push('Soil water is forecast to run low during flowering. If you can irrigate, do it then.');
    return parts.join(' ');
  }
  if (/(harvest|rain|pick|dry)/.test(t)) {
    const b = harvest.best;
    return `Plan to harvest between ${fmt(harvest.start)} and ${fmt(harvest.end)}. That allows about ${harvest.dryDownDays} days for the grain to dry in the field after it matures.` +
      (b ? ` The driest stretch ${b.fcst ? 'in the forecast' : 'in past years'} is ${fmt(b.from)} to ${fmt(b.to)}.` : '');
  }
  if (/(wide|why|sure|confiden|accura|range)/.test(t)) return `${est.reason} Right now 80% of likely outcomes fall between ${range}.`;
  if (/(log|record|next|observe|count)/.test(t)) {
    const has = (x) => ctx.logs.some((l) => l.type === x);
    if (!has('emergence')) return 'Log the date when most seedlings came up. It sets the start of the crop clock.';
    if (!has('silk') && !has('tassel')) return 'Count the leaves with a visible collar on 5 plants and log the average. Then log the day you first see silks.';
    return 'Log the date most cobs reach black layer (a dark line at the base of the kernel). That confirms maturity and improves forecasts for your area.';
  }
  if (/(plant|sow|variety|seed|when should)/.test(t)) {
    const a = ctx.advice?.best;
    if (!a) return 'Open the Plan tab to see the best sowing weeks for your field.';
    return `For this location, sowing ${an(CLASSES[a.cls].label.toLowerCase())} variety around ${fmt(a.sow)} worked best in the last ${a.n} years (${Math.round(a.success * 100)}% of seasons without a major setback).`;
  }
  return `Your maize will most likely reach maturity around ${fmt(est.matDates.p50)}, probably between ${range}. Ask me about harvest, heat, the range, or what to log next.`;
}
