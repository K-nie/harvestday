import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../js/guide.js';
import * as B from '../js/board.js';
import { CROP_KEYS } from '../js/crops.js';

const plot = (o = {}) => ({ id: 'p', name: 'A', crop: 'maize', sowing: '2026-10-01', acres: 4, logs: [], jobs: [], ...o });

test('every crop has a guide with sources, dated steps, pests and harvest targets', () => {
  for (const c of CROP_KEYS) {
    const g = G.GUIDES[c];
    assert.ok(g, c);
    assert.ok(g.sources.length && g.sources.every((s) => /^https:\/\//.test(s.url)), `${c} sources`);
    assert.ok(g.steps.length >= 6, `${c} steps`);
    assert.ok(g.steps.every((s) => s.how?.length && s.at && (s.job === null || B.JOB_TYPES[s.job])), `${c} step fields`);
    assert.ok(g.pests.length >= 3 && g.pests.every((p) => p.look && p.act.length && p.when.length === 2), `${c} pests`);
    assert.ok(g.harvest.signs.length && g.water.length && g.setup.length && g.varieties.length, `${c} harvest, water, setup`);
    assert.equal(new Set(g.steps.map((s) => s.id)).size, g.steps.length, `${c} step ids unique`);
  }
});

test('the maize programme is dated from sowing, scaled to the plot and marks recorded work', () => {
  const f = plot({ jobs: [{ id: 'j1', type: 'feed', date: '2026-10-01' }, { id: 'j2', type: 'weed', date: '2026-10-20', step: 'weed1' }] });
  const p = G.programme(f, { today: '2026-11-05', harvestStart: '2027-01-20' });
  const by = Object.fromEntries(p.map((s) => [s.id, s]));
  assert.equal(by.basal.date, '2026-10-01'); assert.equal(by.basal.done, true);
  assert.equal(by.basal.amounts[0].total, 8, '2 bags an acre on 4 acres');
  assert.equal(by.weed1.done, true);
  assert.equal(by.weed2.state, 'now');
  assert.equal(by.topdress.date, '2026-11-05'); assert.equal(by.topdress.state, 'now');
  assert.equal(by.harvest.date, '2027-01-20'); assert.equal(by.harvest.state, 'later');
});

test('pineapple steps after forcing follow the forcing record, or the planned forcing date', () => {
  const f = plot({ crop: 'pineapple', cls: 'md2', sowing: '2026-01-01' });
  const planned = G.programme(f, { today: '2026-09-01' }).find((s) => s.id === 'force');
  assert.equal(planned.date, '2026-09-28'); assert.equal(planned.planned, true);
  f.logs.push({ type: 'forcing', date: '2026-09-10' });
  const ripe = G.programme(f, { today: '2026-09-20' }).find((s) => s.id === 'ripe-check');
  assert.equal(ripe.date, '2027-01-23'); assert.equal(ripe.planned, false);
});

test('a scouting count becomes a decision at the action level', () => {
  const faw = G.GUIDES.maize.pests.find((p) => p.name === 'Fall armyworm');
  assert.equal(G.judgeCount(faw, 0).finding, 'none');
  assert.equal(G.judgeCount(faw, 12).finding, 'watch');
  const a = G.judgeCount(faw, 25);
  assert.equal(a.finding, 'act'); assert.match(a.text, /25% of plants, at or above the 20%/);
  assert.equal(G.judgeCount({ name: 'x' }, 3), null);
});

test('pests to look for now follow the crop age', () => {
  const f = plot({ crop: 'tomato', sowing: '2026-11-01' });
  const names = G.pestsNow(f, '2026-11-10').map((p) => p.name);
  assert.ok(names.includes('Tomato leaf miner (Tuta absoluta)'));
  assert.ok(!names.includes('Blossom-end rot'));
});

test('the buying list adds up inputs across plots and flags plots without a size', () => {
  const a = plot({ id: 'a', name: 'A', acres: 4, sowing: '2026-11-01' });
  const b = plot({ id: 'b', name: 'B', acres: 2, sowing: '2026-11-03' });
  const c = plot({ id: 'c', name: 'C', acres: undefined, sowing: '2026-11-03' });
  const need = G.inputsNeeded([a, b, c], { today: '2026-10-28', within: 10 });
  const npk = need.find((x) => /NPK/.test(x.item));
  assert.equal(npk.total, 12); assert.equal(npk.unknownSize, true);
  assert.deepEqual(npk.plots, ['A', 'B', 'C']);
});

test('the board follows the guide routine', () => {
  const r = G.routine('rice');
  assert.deepEqual(r.feed.map((s) => s.day), [7, 22, 43, 63]);
  const f = plot({ crop: 'sorghum', sowing: '2026-11-01' });
  const js = B.plotJobs(f, { today: '2026-11-22' });
  assert.ok(js.some((j) => j.job === 'feed' && j.title === 'Basal fertiliser'), 'basal not done yet');
  assert.ok(js.some((j) => j.job === 'weed' && j.state === 'due'));
});
