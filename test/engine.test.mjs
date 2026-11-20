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
