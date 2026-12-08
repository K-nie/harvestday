import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateCrop, heatDay, CROPS, REF_DAY } from '../js/crops.js';
import { addDays, diffDays } from '../js/engine.js';

// a steady warm lowland climate for 12 years: every day like the reference day
function steady(start, years = 12, days = 900, t = REF_DAY) {
  const daily = {};
  const from = `${+start.slice(0, 4) - years}-01-01`;
  const n = diffDays(addDays(start, days), from);
  for (let i = 0; i <= n; i++) daily[addDays(from, i)] = { tmax: t.tmax, tmin: t.tmin, rain: 2, et0: 4.5, src: 'obs' };
  return daily;
}

test('heat units: none below base, most near the optimum', () => {
  const T = { base: 10, opt: 30, max: 40 };
  assert.equal(heatDay(8, 2, T), 0);
  assert.ok(heatDay(31, 29, T) > heatDay(38, 34, T));
  assert.ok(Math.abs(heatDay(25, 25, T) - 15) < 1e-9);
});

test('at the reference weather each crop lands near its typical days', () => {
  const start = '2026-03-01', today = '2026-03-02';
  const daily = steady(start);
  for (const [crop, cls, key, days] of [['rice', 'medium', 'maturity', 115], ['sorghum', 'early', 'maturity', 95], ['millet', 'medium', 'heading', 60], ['tomato', 'medium', 'firstripe', 70]]) {
    const est = estimateCrop({ field: { crop, sowing: start, cls }, daily, today });
    const got = diffDays(est.byKey[key].p50, start);
    assert.ok(Math.abs(got - days) <= 3, `${crop} ${key}: ${got} vs ${days}`);
    assert.equal(est.calibrated, false);
  }
});

test('pineapple: harvest counts from forcing, and a logged forcing moves it', () => {
  const start = '2025-01-10', today = '2025-06-01';
  const daily = steady(start);
  const f = { crop: 'pineapple', sowing: start, cls: 'md2' };
  const a = estimateCrop({ field: f, daily, today });
  assert.equal(diffDays(a.byKey.forcing.p50, start), 270);
  assert.ok(Math.abs(diffDays(a.byKey.ripe.p50, a.byKey.forcing.p50) - 155) <= 3);
  const b = estimateCrop({ field: f, logs: [{ type: 'forcing', date: '2025-05-20' }], daily, today });
  assert.ok(Math.abs(diffDays(b.byKey.ripe.p50, '2025-05-20') - 155) <= 3);
});

test('a logged heading narrows the maturity range', () => {
  const start = '2026-03-01', today = '2026-05-20';
  const daily = steady(start);
  const f = { crop: 'rice', sowing: start, cls: 'unknown' };
  const a = estimateCrop({ field: f, daily, today });
  const b = estimateCrop({ field: f, logs: [{ type: 'heading', date: '2026-05-18' }], daily, today });
  const w = (e) => diffDays(e.byKey.maturity.p90, e.byKey.maturity.p10);
  assert.ok(w(b) < w(a), `${w(b)} < ${w(a)}`);
  assert.ok(b.confidence !== 'Low');
});

test('local day-length sorghum sown early waits for shorter days', () => {
  const start = '2026-05-15', today = '2026-05-16';
  const daily = steady(start);
  const est = estimateCrop({ field: { crop: 'sorghum', sowing: start, cls: 'local' }, daily, today });
  assert.ok(est.byKey.heading.p50 >= '2026-09-10', est.byKey.heading.p50);
  const early = estimateCrop({ field: { crop: 'sorghum', sowing: start, cls: 'early' }, daily, today });
  assert.ok(early.byKey.heading.p50 < '2026-08-01');
});

test('every crop profile is complete', () => {
  for (const [k, P] of Object.entries(CROPS)) {
    assert.ok(P.label && P.start && P.jobs, k);
    if (k === 'maize') continue;
    for (const st of P.stages) if (st.log) assert.ok(P.logs[st.log], `${k} ${st.log}`);
    assert.ok(Math.abs(Object.values(P.unknownMix).reduce((a, b) => a + b, 0) - 1) < 1e-9, k);
  }
});
