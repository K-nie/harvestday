// Crops other than maize: their stages, starting values and routine jobs, and one
// estimator shared by all of them. Maize keeps its own, calibrated engine (engine.js).
//
// The starting values here are approximate. They come from typical durations in
// warm lowland Ghana and published heat-unit thresholds, and have not been checked
// against Ghana field records. The app says so wherever it shows these dates, and
// each logged stage narrows the estimate for that field.
import * as E from './engine.js';

// A warm lowland Ghana day, used to turn "days at typical warmth" into heat units.
export const REF_DAY = { tmax: 32, tmin: 22 };

const SIN24 = Array.from({ length: 24 }, (_, h) => (1 + Math.sin((Math.PI * (h - 8)) / 12)) / 2);
// Heat units for one day from its max and min: hourly temperatures, rising from
// `base` to `opt`, falling to nothing at `max`.
export function heatDay(tmax, tmin, { base, opt, max }) {
  if (tmax == null || tmin == null) return 0;
  const rg = tmax - tmin;
  let s = 0;
  for (let h = 0; h < 24; h++) {
    const T = tmin + rg * SIN24[h];
    s += T <= base ? 0 : T <= opt ? T - base : T < max ? ((opt - base) * (max - T)) / (max - opt) : 0;
  }
  return s / 24;
}

// Jobs every crop shares unless its profile says otherwise. Days are counted from
// the start date (sowing, transplanting or planting). Managers can change these later.
const CEREAL_JOBS = {
  scoutEvery: 7,
  weedAt: [21, 42],
  feed: [{ day: 0, label: 'Basal fertiliser at sowing' }, { day: 35, label: 'Top-dress' }],
  rootM: 0.6, waterP: 0.55, kc: [0.5, 1.05],
};

export const CROPS = {
  maize: {
    label: 'Maize', start: 'Sowing date', calibrated: true,
    jobs: CEREAL_JOBS,
  },
  rice: {
    label: 'Rice', start: 'Sowing date', startHint: 'For transplanted rice, the day the nursery was sown.',
    temps: { base: 8, opt: 30, max: 42 }, cv: 0.07,
    classes: {
      early: { label: 'Early', days: { heading: 70, maturity: 100 } },
      medium: { label: 'Medium', days: { heading: 85, maturity: 115 } },
      late: { label: 'Late', days: { heading: 100, maturity: 130 } },
    },
    unknownMix: { early: 0.3, medium: 0.5, late: 0.2 },
    stages: [
      { key: 'start', name: 'Sown' },
      { key: 'heading', name: 'Heading', log: 'heading' },
      { key: 'maturity', name: 'Grain mature', log: 'maturity' },
    ],
    harvest: { stage: 'maturity', after: [0, 10] },
    heatStage: 'heading', heatT: 35,
    logs: {
      heading: ['Heading', 'Panicles out on half the plants'],
      maturity: ['Grain mature', 'Most grains hard and straw-coloured'],
    },
    jobs: { ...CEREAL_JOBS, feed: [{ day: 0, label: 'Basal fertiliser' }, { day: 30, label: 'Top-dress at tillering' }, { day: 55, label: 'Top-dress at panicle start' }], rootM: 0.4, waterP: 0.2, kc: [0.7, 1.15] },
  },
  sorghum: {
    label: 'Sorghum', start: 'Sowing date',
    temps: { base: 10, opt: 34, max: 42 }, cv: 0.07,
    classes: {
      early: { label: 'Early', days: { heading: 60, maturity: 95 } },
      medium: { label: 'Medium', days: { heading: 70, maturity: 110 } },
      // Local photoperiod-sensitive types flower near the end of the rains whatever the sowing date.
      local: { label: 'Local (day-length)', days: { heading: 60, maturity: 95 }, photo: { stage: 'heading', from: '09-25', sd: 8 } },
    },
    unknownMix: { early: 0.35, medium: 0.35, local: 0.3 },
    stages: [
      { key: 'start', name: 'Sown' },
      { key: 'heading', name: 'Heading and flowering', log: 'heading' },
      { key: 'maturity', name: 'Grain mature', log: 'maturity' },
    ],
    harvest: { stage: 'maturity', after: [3, 14] },
    heatStage: 'heading', heatT: 38,
    logs: {
      heading: ['Heads out', 'Heads out and flowering on half the plants'],
      maturity: ['Grain mature', 'Dark spot at the base of the grain'],
    },
    jobs: { ...CEREAL_JOBS, feed: [{ day: 0, label: 'Basal fertiliser' }, { day: 30, label: 'Top-dress' }] },
  },
  millet: {
    label: 'Millet', start: 'Sowing date',
    temps: { base: 10, opt: 33, max: 44 }, cv: 0.07,
    classes: {
      early: { label: 'Early', days: { heading: 50, maturity: 80 } },
      medium: { label: 'Medium', days: { heading: 60, maturity: 95 } },
      local: { label: 'Local (day-length)', days: { heading: 55, maturity: 90 }, photo: { stage: 'heading', from: '09-10', sd: 8 } },
    },
    unknownMix: { early: 0.4, medium: 0.3, local: 0.3 },
    stages: [
      { key: 'start', name: 'Sown' },
      { key: 'heading', name: 'Heading and flowering', log: 'heading' },
      { key: 'maturity', name: 'Grain mature', log: 'maturity' },
    ],
    harvest: { stage: 'maturity', after: [3, 14] },
    heatStage: 'heading', heatT: 40,
    logs: {
      heading: ['Heads out', 'Heads out and flowering on half the plants'],
      maturity: ['Grain mature', 'Grain hard, dark spot at its base'],
    },
    jobs: { ...CEREAL_JOBS, feed: [{ day: 0, label: 'Basal fertiliser' }, { day: 25, label: 'Top-dress' }] },
  },
  tomato: {
    label: 'Tomato', start: 'Transplanting date', startHint: 'The day the seedlings went into the field.',
    temps: { base: 10, opt: 28, max: 36 }, cv: 0.08,
    classes: {
      early: { label: 'Early', days: { flowering: 22, firstripe: 60 } },
      medium: { label: 'Medium', days: { flowering: 25, firstripe: 70 } },
      late: { label: 'Late', days: { flowering: 30, firstripe: 80 } },
    },
    unknownMix: { early: 0.3, medium: 0.5, late: 0.2 },
    stages: [
      { key: 'start', name: 'Transplanted' },
      { key: 'flowering', name: 'First flowers', log: 'flowering' },
      { key: 'firstripe', name: 'First ripe fruit', log: 'firstripe' },
    ],
    // picking runs for about six weeks after the first ripe fruit
    harvest: { stage: 'firstripe', after: [0, 45], lead: 0 },
    pickEvery: 4,
    logs: {
      flowering: ['First flowers', 'Flowers open on most plants'],
      firstripe: ['First ripe fruit', 'First fruit turning red'],
    },
    jobs: { scoutEvery: 4, weedAt: [21, 42], feed: [{ day: 0, label: 'Basal fertiliser at transplanting' }, { day: 21, label: 'Side-dress' }, { day: 42, label: 'Side-dress at fruiting' }], rootM: 0.5, waterP: 0.4, kc: [0.6, 1.1] },
  },
  pineapple: {
    label: 'Pineapple', start: 'Planting date', startHint: 'The day the suckers or slips were planted.',
    temps: { base: 10, opt: 30, max: 40 }, cv: 0.05,
    classes: {
      // forcing is a farm decision: by default about 9 months after planting, when plants weigh 2.5 to 3 kg
      md2: { label: 'MD2', days: { forcing: 270, flowering: 55, ripe: 155 } },
      cayenne: { label: 'Smooth Cayenne', days: { forcing: 300, flowering: 55, ripe: 160 } },
      sugarloaf: { label: 'Sugarloaf', days: { forcing: 330, flowering: 55, ripe: 150 } },
    },
    unknownMix: { md2: 0.5, cayenne: 0.25, sugarloaf: 0.25 },
    stages: [
      { key: 'start', name: 'Planted' },
      { key: 'forcing', name: 'Forcing', log: 'forcing', planned: true },
      { key: 'flowering', name: 'Red heart and flowers', log: 'flowering', from: 'forcing' },
      { key: 'ripe', name: 'Fruit ripe', log: 'ripe', from: 'forcing' },
    ],
    harvest: { stage: 'ripe', after: [0, 14], lead: 0 },
    logs: {
      forcing: ['Forcing done', 'The day the plants were forced'],
      flowering: ['Red heart', 'Red heart or flowers on most plants'],
      ripe: ['Fruit ripe', 'Fruit colouring from the base'],
    },
    jobs: { scoutEvery: 14, weedAt: [45, 120, 200], feed: [{ day: 60, label: 'Foliar feed' }, { day: 105, label: 'Foliar feed' }, { day: 150, label: 'Foliar feed' }, { day: 195, label: 'Foliar feed' }, { day: 240, label: 'Foliar feed' }], rootM: 0.35, waterP: 0.6, kc: [0.3, 0.35], forceAt: true },
  },
};
export const CROP_KEYS = Object.keys(CROPS);
export const cropOf = (f) => (f && CROPS[f.crop] ? f.crop : 'maize');
export const profileOf = (f) => CROPS[cropOf(f)];
export const isMaize = (f) => cropOf(f) === 'maize';

// The log types a crop uses for its stages (maize keeps its own in app.js).
export function stageLogTypes(crop) { return Object.keys(CROPS[crop]?.logs || {}); }

// Heat units a stage needs, from days at the reference day.
const refRate = (temps) => heatDay(REF_DAY.tmax, REF_DAY.tmin, temps);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// 15 Dec: dates in messages, the way the rest of the app shows them
export const nice = (iso) => `${+iso.slice(8, 10)} ${MONTHS[+iso.slice(5, 7) - 1]}`;

function normal(r) { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
const quant = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };

// Next date with month-day `md` (MM-DD) on or after `iso`.
function nextMonthDay(iso, md) {
  let d = `${iso.slice(0, 4)}-${md}`;
  if (d < iso) d = `${+iso.slice(0, 4) + 1}-${md}`;
  return d;
}

// Estimate the stage dates for a field of a non-maize crop.
//   field: { crop, sowing, cls, lat }
//   logs:  the field's stage records [{type, date}]
//   daily: the weather (observed, forecast and past years) as loadWeather gives it
// Returns { stages: [{key, name, p10, p50, p90, logged}], harvest, current, width, warnings, ... }
export function estimateCrop({ field, logs = [], daily, today, n = 400, seed = 11 }) {
  const crop = cropOf(field);
  const P = CROPS[crop];
  if (!P.classes) throw new Error(`${P.label} uses the maize engine`);
  const start = field.sowing;
  const rate = refRate(P.temps);
  const longest = Math.max(...Object.values(P.classes).map((c) => Object.values(c.days).reduce((a, b) => a + b, 0)));
  const nDays = Math.min(560, Math.ceil(longest * 1.6) + 30);
  const sc = E.buildScenarios(daily, start, nDays, 10);
  if (!sc.scenarios.length) throw new Error('Not enough past weather at this place to estimate the season.');
  const cumOf = (days) => { const c = new Float64Array(days.length + 1); for (let i = 0; i < days.length; i++) c[i + 1] = c[i] + heatDay(days[i].tmax, days[i].tmin, P.temps); return c; };
  const cums = sc.scenarios.map((s) => cumOf(s.days));
  const obsCum = cumOf(sc.known);
  const at = (cum, from, need) => { // first day index where heat since `from` reaches `need`
    const target = cum[from] + need;
    for (let i = from; i < cum.length - 1; i++) if (cum[i + 1] >= target) return i + 1;
    return null;
  };
  const logDay = {};
  for (const l of logs) if (P.logs[l.type] && l.date >= start) logDay[l.type] = Math.min(logDay[l.type] ?? Infinity, E.diffDays(l.date, start));
  const todayIdx = E.diffDays(today, start);

  // class weights; a logged heat-driven stage tells us how fast this field runs
  const clsKeys = field.cls && P.classes[field.cls] ? [field.cls] : Object.keys(P.unknownMix);
  const mix = clsKeys.length === 1 ? { [clsKeys[0]]: 1 } : P.unknownMix;
  let paceObs = null, paceSd = P.cv;
  for (const st of P.stages) {
    if (st.key === 'start' || st.planned || st.from || logDay[st.key] == null) continue;
    const heat = obsCum[Math.min(obsCum.length - 1, logDay[st.key])];
    // pace = observed heat / expected heat, per class (expected depends on the class)
    paceObs = { stage: st.key, heat };
    paceSd = Math.max(0.025, P.cv * 0.4);
  }

  const r = E.rng(seed);
  const pickCls = () => { let u = r(), acc = 0; for (const k of clsKeys) { acc += mix[k]; if (u <= acc) return k; } return clsKeys[clsKeys.length - 1]; };
  const out = Object.fromEntries(P.stages.map((s) => [s.key, []]));
  let censored = 0;
  for (let s = 0; s < n; s++) {
    const k = pickCls(), C = P.classes[k];
    const si = s % sc.scenarios.length, cum = cums[si];
    let pace;
    if (paceObs) pace = (paceObs.heat / (C.days[paceObs.stage] * rate)) * Math.exp(paceSd * normal(r));
    else pace = Math.exp(P.cv * normal(r));
    const when = { start: 0 };
    let prevKey = 'start', ok = true;
    for (const st of P.stages) {
      if (st.key === 'start') continue;
      let idx;
      if (logDay[st.key] != null) idx = logDay[st.key];
      else if (st.planned) idx = Math.max(todayIdx + 1, C.days[st.key]); // a planned step not yet done
      else {
        const fromKey = st.from || prevKey;
        const from = when[fromKey];
        const need = (st.from ? C.days[st.key] : C.days[st.key] - (C.days[prevKey] || 0)) * rate * pace;
        idx = from == null ? null : at(cum, from, need);
        if (idx != null && C.photo?.stage === st.key) {
          // days are already short from the critical date to about the March equinox: no wait then
          const d30 = E.addDays(start, 30), md = d30.slice(5);
          const shortDays = md >= C.photo.from || md < '03-20';
          if (!shortDays) idx = Math.max(idx, E.diffDays(nextMonthDay(d30, C.photo.from), start) + Math.round(C.photo.sd * normal(r)));
          if (idx >= nDays) idx = null;
        }
      }
      if (idx == null) { ok = false; break; }
      when[st.key] = idx; prevKey = st.key;
    }
    if (!ok) { censored++; continue; }
    for (const st of P.stages) out[st.key].push(when[st.key]);
  }
  const m = out.start.length;
  if (m < n * 0.25) throw new Error(`The season runs past ${nDays} days in most outcomes; the dates cannot be worked out yet.`);
  const day = (i) => E.addDays(start, i);
  const stages = P.stages.map((st) => {
    if (st.key === 'start') return { key: 'start', name: st.name, p10: start, p50: start, p90: start, logged: true };
    const a = out[st.key];
    const logged = logDay[st.key] != null;
    return { key: st.key, name: st.name, p10: day(quant(a, 0.1)), p50: day(quant(a, 0.5)), p90: day(quant(a, 0.9)), p01: day(quant(a, 0.01)), p99: day(quant(a, 0.99)), logged, planned: !!st.planned && !logged };
  });
  const byKey = Object.fromEntries(stages.map((s) => [s.key, s]));
  const hv = byKey[P.harvest.stage];
  const harvest = {
    start: E.addDays(hv.p10, P.harvest.after[0]),
    end: E.addDays(hv.p90, P.harvest.after[1]),
    mid: E.addDays(hv.p50, P.harvest.lead ?? Math.round((P.harvest.after[0] + P.harvest.after[1]) / 2)),
  };
  harvest.spread = Math.max(1, Math.round(E.diffDays(hv.p90, hv.p10) / 2));
  // where the crop is now: the last stage reached (logged, or past its middle date)
  let current = stages[0];
  for (const st of stages) if (st.logged || st.p50 <= today) current = st;
  if (todayIdx < 0) current = { key: 'planned', name: crop === 'tomato' ? 'Not transplanted yet' : crop === 'pineapple' ? 'Not planted yet' : 'Not sown yet' };
  const anyLogged = stages.some((s) => s.key !== 'start' && s.logged && !s.planned);
  const width = E.diffDays(hv.p90, hv.p10);
  const warnings = [];
  if (censored > n * 0.1) warnings.push({ code: 'long-season', msg: `In ${Math.round((censored / n) * 100)}% of outcomes the crop had not reached harvest within ${nDays} days.` });
  // heat at the sensitive stage, from the forecast
  if (P.heatStage && byKey[P.heatStage] && !byKey[P.heatStage].logged) {
    const s = byKey[P.heatStage];
    const hot = [];
    for (let i = Math.max(0, todayIdx + 1); i <= sc.lastKnown; i++) {
      const iso = day(i), d = sc.known[i];
      if (iso >= E.addDays(s.p10, -3) && iso <= E.addDays(s.p90, 3) && d?.tmax >= P.heatT) hot.push({ date: iso, tmax: d.tmax });
    }
    if (hot.length) warnings.push({ code: 'heat', msg: `${hot.length} forecast day${hot.length > 1 ? 's' : ''} at ${P.heatT}°C or hotter from ${nice(hot[0].date)}, around ${s.name.toLowerCase()}. Heat then can leave grains empty.`, days: hot });
  }
  if (crop === 'tomato' && todayIdx >= 0) {
    const hot = [];
    for (let i = Math.max(0, todayIdx + 1); i <= sc.lastKnown; i++) { const d = sc.known[i]; if (d && (d.tmax >= 35 || d.tmin >= 24)) hot.push(day(i)); }
    if (hot.length >= 3 && today < byKey.firstripe.p90) warnings.push({ code: 'heat', msg: `${hot.length} hot days or warm nights in the forecast from ${nice(hot[0])}. Flowers may drop without setting fruit; water in the evening and keep mulch on.` });
  }
  if (crop === 'pineapple' && logDay.forcing == null && todayIdx > 180) {
    const mon = +today.slice(5, 7);
    if (mon === 11 || mon === 12 || mon === 1) warnings.push({ code: 'natural-flowering', msg: 'Plants older than six months can flower on their own in the cool, short days of November to January, which spreads the harvest. Watch for red hearts and plan forcing.' });
  }
  return {
    crop, calibrated: false, sowing: start, today, todayIdx, stages, byKey, harvest, current, width,
    confidence: anyLogged ? (width <= 10 ? 'High' : 'Medium') : 'Low', warnings, nYears: sc.scenarios.length,
  };
}

// The routine schedule as dated steps, for the field screen and the plot board.
export function feedPlan(f) {
  const J = profileOf(f).jobs;
  return (J.feed || []).map((s) => ({ ...s, date: E.addDays(f.sowing, s.day) }));
}
