// Synthetic back-test: seasons with a known true maturity date, scored the way the
// app would see them (history, a 16-day forecast, farmer logs with noise).
// The "true" crop follows a crop model that differs in its details from the engine
// (its own temperature curve, leaf rate, drought response and dry-planting rule),
// so this tests robustness, not just self-consistency. It is not a substitute for
// the trial-data back-test in docs/calibration.md.
//
//   node scripts/backtest.mjs [path/to/other-engine.js] [cases]
import * as NEW from '../js/engine.js';
import path from 'node:path';

const other = process.argv[2] && process.argv[2] !== '-' ? await import(path.resolve(process.argv[2])) : null;
const CASES = +(process.argv[3] || 240);
const E = NEW;
// ABLATE=stress,frost runs the engine again with each of those switches off
const ABLATE = (process.env.ABLATE || '').split(',').filter(Boolean);
const VARIANTS = [['new', NEW], ...(other ? [['old', other]] : []), ...ABLATE.map((f) => [`-${f}`, NEW, f])];
let r = E.rng(2026); // reseeded for each case, so variants see the same cases
const nrm = () => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

// truth temperature response: base 8, rising to 31, plateau to 34, zero at 42
const tresp = (T) => (T <= 8 ? 0 : T <= 31 ? (T - 8) * (26 / 23) : T <= 34 ? 26 : T < 42 ? 26 * (42 - T) / 8 : 0);
const SH = Array.from({ length: 24 }, (_, h) => (1 + Math.sin(Math.PI * (h - 9) / 12)) / 2 ** 1); // peak at 15h
const ttTrue = (tx, tn) => { let s = 0; for (let h = 0; h < 24; h++) s += tresp(tn + (tx - tn) * SH[h]); return s / 24; };

const SITES = [
  { name: 'hot lowland', tx: 34, tn: 21, elev: 400, lat: 11, wet: 0.35 },
  { name: 'warm lowland', tx: 31, tn: 19, elev: 900, lat: -15, wet: 0.4 },
  { name: 'mid-altitude', tx: 27, tn: 15, elev: 1500, lat: -1, wet: 0.45 },
  { name: 'highland', tx: 24, tn: 11, elev: 2000, lat: 9, wet: 0.5 },
  { name: 'cool highland', tx: 22, tn: 9, elev: 2250, lat: 0.5, wet: 0.5 },
];
const CLS = ['early', 'medium', 'late'];
// truth heat needs: the old daily-method classes converted at a mid-altitude day
const OLD = { early: 1300, medium: 1450, late: 1550 };
const conv = ttTrue(27, 14) / E.gdd(27, 14);

function weather(site, offsetGrid, seed) {
  const rr = E.rng(seed); const n3 = () => (rr() + rr() + rr() - 1.5) * 1.6;
  const grid = {}, field = {};
  const start = '2014-01-01', end = '2027-12-31';
  let spell = 0;
  for (let i = 0; i <= E.diffDays(end, start); i++) {
    const d = E.addDays(start, i); const doy = i % 365;
    const season = Math.cos(2 * Math.PI * (doy - 30) / 365) * (Math.abs(site.lat) > 8 ? 2 : 1);
    const wet = rr() < (spell > 0 ? 0.15 : site.wet); spell = wet ? 0 : rr() < 0.05 ? 8 : Math.max(0, spell - 1);
    const rain = wet ? -Math.log(1 - rr()) * 9 : 0;
    const tx = site.tx + season + n3() - (wet ? 1.5 : 0), tn = site.tn + season * 0.7 + n3() * 0.8;
    const et0 = 0.0023 * ((tx + tn) / 2 + 17.8) * Math.sqrt(Math.max(0, tx - tn)) * 15;
    grid[d] = { tmax: +tx.toFixed(1), tmin: +tn.toFixed(1), rain: +rain.toFixed(1), et0: +et0.toFixed(2), src: 'obs' };
    field[d] = { tmax: tx - offsetGrid, tmin: tn - offsetGrid, rain, et0 };
  }
  return { grid, field };
}

// the true crop on the field's own weather
function trueCrop(field, sow, cls, dryPlant) {
  const total = OLD[cls] * conv * (1 + 0.06 * nrm());
  const pre = total * (0.51 + 0.02 * nrm()), gf = total - pre;
  // emergence: 110 TT in moist soil; when planted dry it waits for a 15 mm rain
  let i = 0, tt = 0;
  if (dryPlant) { while (i < 60 && (field[E.addDays(sow, i)].rain || 0) < 15) i++; }
  while (tt < 110) { const w = field[E.addDays(sow, i)]; tt += ttTrue(w.tmax, w.tmin); i++; }
  const emDay = i;
  const phy1 = 58 * (1 + 0.07 * nrm()), phy2 = 33;
  const leafDay = [];
  let t2 = 0, silkDay = null, matDay = null, stressGF = 0, soil = 0.3;
  for (let d = emDay; d < 400; d++) {
    const w = field[E.addDays(sow, d)];
    soil = Math.min(1, Math.max(0, soil + (w.et0 * 0.9 - (w.rain > 1 ? w.rain * 0.7 : 0)) / 140));
    const stress = soil > 0.6 ? (soil - 0.6) / 0.4 : 0;
    const x = ttTrue(w.tmax, w.tmin);
    if (silkDay == null) { t2 += x * (1 - 0.15 * stress); leafDay.push(t2); if (t2 >= pre - 110) silkDay = d + 1; }
    else { stressGF += x * (1 + 0.4 * stress); if (stressGF >= gf) { matDay = d + 1; break; } }
  }
  const collars = (d) => { const t = leafDay[d - emDay] || 0; return t <= 10 * phy1 ? t / phy1 : 10 + (t - 10 * phy1) / phy2; };
  return { emDay, silkDay, matDay, collars, total };
}

function caseOne(k) {
  r = E.rng(7919 * (k + 1));
  const site = SITES[k % SITES.length];
  const gap = 200 * nrm();                         // field height minus grid height, m
  const unexplained = 0.7 * nrm();                 // °C the height gap does not explain
  const offset = 0.0065 * gap + unexplained;       // grid minus field, °C
  const { grid, field } = weather(site, offset, 1000 + k);
  const sow = E.addDays('2026-01-15', Math.floor(r() * 120));
  const cls = CLS[Math.floor(r() * 3)];
  const dry = r() < 0.3;
  const truth = trueCrop(field, sow, cls, dry);
  if (truth.matDay == null) return null;
  const knowCls = r() < 0.5;
  const fieldIn = { sowing: sow, cls: knowCls ? cls : 'unknown', lat: site.lat, elev: r() < 0.6 ? Math.round(site.elev + gap) : null };
  // farmer logs, with noise and the odd mistake
  const jitter = (d, sd) => d + Math.round(sd * nrm()) + (r() < 0.05 ? (r() < 0.5 ? -10 : 10) : 0);
  const emLog = { type: 'emergence', date: E.addDays(sow, Math.max(3, jitter(truth.emDay, 1.5))) };
  const leafD = Math.min(truth.emDay + 40, truth.silkDay - 8); // before tassels show
  const leafLog = { type: 'leaves', date: E.addDays(sow, leafD), value: Math.max(1, Math.round(truth.collars(leafD) - (truth.collars(leafD) > 8 ? r() * 2 : 0) + nrm())) };
  const silkLog = { type: 'silk', date: E.addDays(sow, jitter(truth.silkDay, 2.5)) };
  const stages = [
    { name: 'sowing', at: 5, logs: [] },
    { name: 'emergence', at: truth.emDay + 5, logs: [emLog] },
    { name: 'leaf count', at: leafD + 1, logs: [emLog, leafLog] },
    { name: 'silking', at: truth.silkDay + 6, logs: [emLog, leafLog, silkLog] },
  ];
  const res = [];
  for (const st of stages) {
    const today = E.addDays(sow, st.at);
    // what the app knows: grid history up to today, a forecast with growing error, nothing after
    const daily = {};
    for (const [d, w] of Object.entries(grid)) {
      if (d <= today) daily[d] = w;
      else if (E.diffDays(d, today) <= 16) { const e = 0.25 * E.diffDays(d, today) ** 0.7; daily[d] = { ...w, tmax: w.tmax + e * nrm(), tmin: w.tmin + e * nrm(), src: 'fcst' }; }
    }
    // keep only the needed history (sowing minus 11 years onward)
    for (const d of Object.keys(daily)) if (d < E.addDays(sow, -12 * 365)) delete daily[d];
    const row = { site: site.name, stage: st.name, dry, truth: truth.matDay };
    for (const [label, eng, flag] of VARIANTS) {
      if (flag) NEW.MODEL[flag] = false;
      try {
        const est = eng.estimate({ field: fieldIn, logs: st.logs.filter((l) => l.date <= today), daily, today, gridElev: site.elev });
        row[label] = { p10: est.mat.p10, p50: est.mat.p50, p90: est.mat.p90 };
      } catch (e) { row[label] = { err: e.message }; }
      if (flag) NEW.MODEL[flag] = true;
    }
    res.push(row);
  }
  return res;
}

const rows = [];
for (let k = 0; k < CASES; k++) { const c = caseOne(k); if (c) rows.push(...c); }
const summ = (sel, label) => {
  const xs = rows.filter(sel).map((x) => ({ t: x.truth, e: x[label] })).filter((x) => x.e && !x.e.err);
  const errs = xs.map((x) => Math.abs(x.e.p50 - x.t)).sort((a, b) => a - b);
  const bias = xs.reduce((a, x) => a + x.e.p50 - x.t, 0) / (xs.length || 1);
  const cover = xs.filter((x) => x.t >= x.e.p10 && x.t <= x.e.p90).length / (xs.length || 1);
  const fail = rows.filter(sel).filter((x) => x[label]?.err).length;
  return { n: xs.length, median: errs[Math.floor(errs.length / 2)] ?? NaN, mean: errs.reduce((a, b) => a + b, 0) / (errs.length || 1), bias, cover, fail };
};
const fmt = (s) => `${String(s.n).padStart(4)}  ${s.mean.toFixed(1).padStart(5)} ${String(s.median).padStart(4)} ${s.bias.toFixed(1).padStart(6)}  ${(100 * s.cover).toFixed(0).padStart(3)}%${s.fail ? `  ${s.fail} failed` : ''}`;
const groups = [
  ['all', () => true],
  ...['sowing', 'emergence', 'leaf count', 'silking'].map((s) => [`stage: ${s}`, (x) => x.stage === s]),
  ...SITES.map((s) => [`site: ${s.name}`, (x) => x.site === s.name]),
  ['dry planting', (x) => x.dry && x.stage !== 'sowing'],
];
console.log(`cases ${CASES}, rows ${rows.length}.  n, mean |error| d, median, bias d, 80% range hit rate`);
for (const [g, sel] of groups) {
  VARIANTS.forEach(([label], i) => console.log((i ? '' : g).padEnd(22), label.padEnd(20), fmt(summ(sel, label))));
}
