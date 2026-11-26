import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { simulatedWeather } from '../js/simulate.js';

const today = '2026-11-20';
const field = { sowing: '2026-10-02', cls: 'unknown', lat: -14.98, lon: 28.38 };
const { daily, soil } = simulatedWeather({ lat: field.lat, lon: field.lon, today, sowing: field.sowing });

test('gdd caps and floors', () => {
  assert.equal(E.gdd(40, 5), 10);   // (30+10)/2-10
  assert.equal(E.gdd(25, 15), 10);
  assert.equal(E.gdd(8, 2), 0);
});

test('range narrows as logs arrive', () => {
  const a = E.estimate({ field, daily, today });
  const b = E.estimate({ field, daily, today, logs: [{ type: 'emergence', date: '2026-10-08' }, { type: 'leaves', date: '2026-11-10', value: 10 }] });
  console.log('no logs', a.matDates, a.width, a.confidence, a.stage);
  console.log('logs   ', b.matDates, b.width, b.confidence, b.stage, 'ess', Math.round(b.ess));
  assert.ok(b.width < a.width);
  const silkDate = b.silkDates.p50;
  const c = E.estimate({ field, daily, today: '2027-01-10', logs: [{ type: 'emergence', date: '2026-10-08' }, { type: 'silk', date: silkDate }] });
  console.log('silk   ', c.matDates, c.width, c.confidence);
  assert.ok(c.width < b.width);
});

test('known class gives narrower prior than unknown', () => {
  const a = E.estimate({ field, daily, today });
  const b = E.estimate({ field: { ...field, cls: 'medium' }, daily, today });
  assert.ok(b.width < a.width);
});

test('flowering risk and harvest window', () => {
  const est = E.estimate({ field: { ...field, cls: 'medium' }, daily, today });
  const risk = E.floweringRisk(est, { awc: soil.awc });
  const hw = E.harvestWindow(est);
  console.log(est.silkDates, risk.window, risk.heatDays.length, risk.heatChance, risk.droughtChance);
  console.log(hw.start, hw.end, hw.best, hw.dryDownDays);
  assert.ok(hw.start < hw.end);
});

test('planting advice', () => {
  const t0 = Date.now();
  const adv = E.plantingAdvice({ daily, fromIso: today, weeks: 8, awc: 130 });
  console.log('ms', Date.now() - t0, adv.best);
  assert.ok(adv.rows.length > 0);
});

test('awc from texture is plausible', () => {
  const loam = E.awcFromTexture(40, 20, 2);
  const sand = E.awcFromTexture(90, 5, 1);
  console.log({ loam, sand });
  assert.ok(loam > sand);
});

// ---------- audit fixes ----------
function steady({ tmax = 28, tmin = 16, rain = 4, from = '2014-01-01', to = '2027-03-01', fcstAfter = today } = {}) {
  const r = E.rng(3), d = {};
  for (let i = 0; i <= E.diffDays(to, from); i++) {
    const t = E.addDays(from, i), n = () => (r() + r() + r() - 1.5) * 1.5;
    d[t] = { tmax: tmax + n(), tmin: tmin + n(), rain: r() < 0.4 ? rain * 3 * r() : 0, src: t > fcstAfter ? 'fcst' : 'obs' };
  }
  return d;
}

test('hourly thermal time: zero when cold, peaks near 34 °C, falls in great heat', () => {
  assert.equal(E.ttDay(7, 2), 0);
  assert.ok(Math.abs(E.ttDay(34, 34) - 26) < 1e-9);
  assert.ok(E.ttDay(42, 42) < E.ttDay(34, 34));
  assert.ok(E.ttDay(27, 15, 1) > E.ttDay(27, 15));
});

test('late emergence after dry planting does not push maturity late', () => {
  const daily = steady({ fcstAfter: '2026-11-25' });
  const sow = '2026-02-01', field = { sowing: sow, cls: 'medium' };
  const base = E.estimate({ field, daily, today: '2026-06-01', logs: [{ type: 'emergence', date: E.addDays(sow, 6) }] });
  const late = E.estimate({ field, daily, today: '2026-06-01', logs: [{ type: 'emergence', date: E.addDays(sow, 25) }] });
  const shift = late.mat.p50 - base.mat.p50;
  console.log('emergence 19 days later moves maturity by', shift, 'days; ess', Math.round(late.ess));
  assert.ok(shift >= 15 && shift <= 23, `shift ${shift}`);
  assert.ok(late.ess > 1000);
});

test('slow seasons are counted as late, not dropped', () => {
  const daily = steady({ tmax: 16, tmin: 4 });
  const est = E.estimate({ field: { sowing: '2026-03-15', cls: 'late' }, daily, today: '2026-04-01' });
  console.log('cold site: censored', est.censored.toFixed(2), 'p90', est.mat.p90, 'later', est.matLater);
  assert.equal(est.samples.length >= 2000, true);
  assert.ok(est.censored > 0 && est.matLater && est.warnings.some((w) => w.code === 'long-season'));
});

test('a field above the weather grid is predicted later', () => {
  const daily = steady();
  const f = { sowing: '2026-02-01', cls: 'medium', lat: 0 };
  const same = E.estimate({ field: { ...f, elev: 1500 }, daily, today: '2026-02-10', gridElev: 1500 });
  const higher = E.estimate({ field: { ...f, elev: 1900 }, daily, today: '2026-02-10', gridElev: 1500 });
  console.log('400 m above grid: p50', same.mat.p50, '->', higher.mat.p50);
  assert.ok(higher.mat.p50 > same.mat.p50 + 5);
});

test('frost ends grain fill', () => {
  const daily = steady({ tmax: 23, tmin: 8 });
  for (const [d, w] of Object.entries(daily)) if (d.slice(5, 7) === '07') w.tmin = -1;
  const est = E.estimate({ field: { sowing: '2026-02-01', cls: 'late' }, daily, today: '2026-02-10' });
  console.log('frost share', est.frostShare.toFixed(2), 'p50 date', est.matDates.p50);
  assert.ok(est.frostShare > 0.2);
  assert.ok(est.matDates.p50 <= '2026-08-01');
});

test('bad records are caught', () => {
  const f = { sowing: '2026-03-01' };
  const v = E.validateLogs(f, [
    { type: 'emergence', date: '2026-02-20' },
    { type: 'leaves', date: '2026-04-01', value: 0 },
    { type: 'silk', date: '2026-05-20' },
    { type: 'maturity', date: '2026-05-30' },
  ], '2026-07-01');
  assert.equal(v.logs.length, 1);
  assert.equal(v.issues.filter((i) => i.drop).length, 3);
});

test('a wrong record does not collapse the estimate', () => {
  const daily = steady({ fcstAfter: '2026-11-25' });
  const sow = '2026-02-01';
  const est = E.estimate({ field: { sowing: sow, cls: 'unknown' }, daily, today: '2026-04-20', logs: [
    { type: 'emergence', date: E.addDays(sow, 7) }, { type: 'leaves', date: '2026-03-20', value: 4 }, { type: 'leaves', date: '2026-04-10', value: 20 }] });
  console.log('contradictory leaf counts: ess', Math.round(est.ess), 'width', est.width);
  assert.ok(est.ess > 50);
});

test('highland hybrids sit in a heat-unit class, and very late is flagged', () => {
  assert.equal(E.VARIETIES.find((v) => v.name === 'H614D').cls, 'medium');
  assert.ok(E.CLASSES.verylate.unsupported);
});

test('sowing advice follows the field height too', () => {
  const daily = steady();
  const flat = E.plantingAdvice({ daily, fromIso: '2026-02-01', weeks: 2 });
  const high = E.plantingAdvice({ daily, fromIso: '2026-02-01', weeks: 2, offset: E.siteOffsetPrior({ elev: 1900 }, 1500, 'era5') });
  assert.ok(high.rows[0].cells.medium.days > flat.rows[0].cells.medium.days + 5);
});

test('a logged black layer fixes the date and narrows the class', () => {
  const daily = steady({ fcstAfter: '2026-11-25' });
  const sow = '2026-02-01';
  const est = E.estimate({ field: { sowing: sow, cls: 'unknown' }, daily, today: '2026-08-01', logs: [{ type: 'silk', date: '2026-04-05' }, { type: 'maturity', date: '2026-05-20' }] });
  assert.equal(est.matDates.p50, '2026-05-20');
  assert.ok(est.ess > 50);
});

test('a near-certain range sits outside the likely range and narrows with a milk-line record', () => {
  const daily = steady({ fcstAfter: '2026-11-25' });
  const sow = '2026-02-01';
  const silk = E.estimate({ field: { sowing: sow, cls: 'medium' }, daily, today: '2026-04-20', logs: [{ type: 'silk', date: '2026-04-12' }] });
  assert.ok(silk.mat98.lo <= silk.mat.p10 && silk.mat98.hi >= silk.mat.p90);
  const milk = E.estimate({ field: { sowing: sow, cls: 'medium' }, daily, today: '2026-05-25', logs: [{ type: 'silk', date: '2026-04-12' }, { type: 'milkline', date: '2026-05-20' }] });
  console.log('98% width after silking', silk.mat98.hi - silk.mat98.lo, 'after milk line', milk.mat98.hi - milk.mat98.lo);
  assert.ok(milk.mat98.hi - milk.mat98.lo < 0.6 * (silk.mat98.hi - silk.mat98.lo));
});

test('a season with silking teaches the site offset, and the next season nearby starts from it', async () => {
  const Learn = await import('../js/learn.js');
  const daily = steady({ fcstAfter: '2026-11-25' });
  // silking much later than a medium hybrid would manage in this weather: the field runs cooler than the grid
  const field = { id: 'a', lat: 7.5, lon: -1.2, sowing: '2025-03-01', cls: 'medium', logs: [{ type: 'silk', date: '2025-06-05' }] };
  const run = { logs: field.logs, daily, today: '2025-09-30', awc: 140, gridElev: null, basis: 'era5' };
  const recs = Learn.learnSeason(field, [], run);
  assert.equal(recs.length, 1);
  assert.ok(recs[0].residual > 0, `residual ${recs[0].residual}`);
  assert.equal(recs[0].shared, false);
  // the same season never informs itself
  assert.equal(Learn.siteBiasFor(field, recs), null);
  const next = { id: 'a', lat: 7.5, lon: -1.2, sowing: '2026-03-01', cls: 'medium', logs: [] };
  const sb = Learn.siteBiasFor(next, recs);
  assert.ok(sb && sb.n === 1 && sb.residual > 0 && sb.sd <= E.OFFSET_SD);
  // one silking date cannot tell a cool site from a slow variety; several seasons can
  const three = [recs[0], { ...recs[0], key: 'x' }, { ...recs[0], key: 'y' }];
  assert.ok(Learn.siteBiasFor(next, three).sd < 0.8 * E.OFFSET_SD);
  const near = Learn.siteBiasFor({ ...next, id: 'b', lat: 7.6 }, recs);
  assert.ok(near && near.residual > 0);
  const far = { ...next, id: 'c', lat: 9.5 };
  assert.equal(Learn.siteBiasFor(far, recs), null);
  // the shared record holds only the rounded place and the correction
  const q = Learn.shareQueue(recs)[0];
  assert.deepEqual(Object.keys(q).sort(), ['elev', 'elevKnown', 'gridElev', 'lat', 'lon', 'residual', 'sd', 'season']);
  assert.equal(q.season, '2025-03');
  // no flowering record, no learning
  assert.equal(Learn.learnSeason({ ...field, logs: [] }, recs, { ...run, logs: [] }).length, 0);
});

test('Ask sends grain-drying questions to the harvest answer and follows the next record', () => {
  const est = E.estimate({ field, daily, today });
  const risk = E.floweringRisk(est, { awc: soil.awc });
  const harvest = E.harvestWindow(est);
  const fmt = (iso) => iso;
  const ctx = { est, risk, harvest, logs: [], fmt };
  assert.match(E.answer('When will the grain be dry?', ctx), /^Plan to harvest/);
  assert.match(E.answer('Is there a heat risk?', ctx), /35°C|flower/i);
  assert.match(E.answer('What should I log next?', { ...ctx, next: 'milkline' }), /halfway down/);
  // without a suggestion from the screen, a logged milk line leads to black layer, not seedlings
  assert.match(E.answer('What should I log next?', { ...ctx, logs: [{ type: 'milkline', date: today }] }), /black layer/);
});
