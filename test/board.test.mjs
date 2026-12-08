import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../js/board.js';

const plot = (o = {}) => ({ id: 'p', crop: 'maize', sowing: '2026-10-01', logs: [], jobs: [], ...o });
const titles = (js) => js.map((j) => `${j.state}:${j.job}`);

test('a spray blocks harvest until its pre-harvest interval ends', () => {
  const f = plot({ jobs: [{ id: 's', type: 'spray', date: '2026-12-01', product: 'X', phi: 14, rei: 24 }] });
  const est = { harvest: { start: '2026-12-05', end: '2026-12-20' } };
  const js = B.plotJobs(f, { today: '2026-12-08', est });
  assert.ok(titles(js).includes('blocked:harvest'));
  assert.equal(js[0].state, 'blocked');
  const later = B.plotJobs(f, { today: '2026-12-16', est });
  assert.ok(titles(later).includes('due:harvest'));
  assert.equal(B.checkJob(f, { type: 'harvest', date: '2026-12-08' }, new Date('2026-12-08T12:00:00Z')).warn?.includes('15 Dec'), true);
});

test('re-entry clock runs in hours from the spray time', () => {
  const f = plot({ jobs: [{ type: 'spray', date: '2026-12-08', time: '07:00', product: 'X', phi: 0, rei: 12 }] });
  assert.ok(B.sprayClocks(f, new Date('2026-12-08T10:00:00')).noEntryUntil);
  assert.equal(B.sprayClocks(f, new Date('2026-12-08T20:00:00')).noEntryUntil, null);
});

test('scouting comes due after the interval, and an "act" finding asks for a spray', () => {
  const f = plot({ jobs: [{ type: 'scout', date: '2026-11-25', finding: 'act', pest: 'Fall armyworm' }] });
  const js = B.plotJobs(f, { today: '2026-12-08' });
  assert.ok(titles(js).includes('due:scout'));
  assert.ok(js.some((j) => j.job === 'spray' && j.title.includes('Fall armyworm')));
  f.jobs.push({ type: 'spray', date: '2026-11-26', product: 'Y', phi: 7 });
  assert.ok(!B.plotJobs(f, { today: '2026-12-08' }).some((j) => j.job === 'spray' && j.state === 'due'));
});

test('fertiliser steps come due once and stop when recorded', () => {
  const f = plot({ sowing: '2026-11-01' }); // top-dress at day 35 = 6 Dec
  assert.ok(titles(B.plotJobs(f, { today: '2026-12-08' })).includes('due:feed'));
  f.jobs.push({ type: 'feed', date: '2026-12-07' });
  assert.ok(!titles(B.plotJobs(f, { today: '2026-12-08' })).includes('due:feed'));
});

test('watering follows the soil water balance and the rain forecast', () => {
  const f = plot({ sowing: '2026-10-01' });
  const days = Array.from({ length: 31 }, (_, i) => ({ date: new Date(Date.UTC(2026, 10, 8 + i)).toISOString().slice(0, 10), rain: 0, et0: 5 }));
  const w = B.waterUse(f, days, { awc: 140, today: '2026-12-08' });
  assert.ok(w.share >= 1);
  assert.ok(titles(B.plotJobs(f, { today: '2026-12-08', water: w, rainSoon: 0 })).includes('due:water'));
  assert.ok(titles(B.plotJobs(f, { today: '2026-12-08', water: w, rainSoon: 25 })).includes('soon:water'));
  f.jobs.push({ type: 'water', date: '2026-12-08' });
  assert.equal(B.waterUse(f, days, { awc: 140, today: '2026-12-08' }).share, 0);
});

test('pineapple: forcing comes due at forcing age; tomato: picking every few days', () => {
  const pa = plot({ crop: 'pineapple', cls: 'md2', sowing: '2026-03-01' });
  assert.ok(titles(B.plotJobs(pa, { today: '2026-12-08' })).includes('due:force'));
  const to = plot({ crop: 'tomato', sowing: '2026-09-20', logs: [{ type: 'firstripe', date: '2026-12-02' }], jobs: [{ type: 'harvest', date: '2026-12-06' }] });
  const est = { harvest: { start: '2026-12-01', end: '2027-01-15' } };
  assert.ok(titles(B.plotJobs(to, { today: '2026-12-08', est })).includes('ok:harvest'));
  assert.ok(titles(B.plotJobs(to, { today: '2026-12-10', est })).includes('due:harvest'));
});

test('a final harvest closes the plot; removed records do not count', () => {
  const f = plot({ jobs: [{ type: 'harvest', date: '2026-12-01', final: true }] });
  assert.deepEqual(titles(B.plotJobs(f, { today: '2026-12-08' })), ['done:harvest']);
  f.jobs[0].void = { at: 'x' };
  assert.notDeepEqual(titles(B.plotJobs(f, { today: '2026-12-08' })), ['done:harvest']);
  assert.equal(B.checkJob(f, { type: 'spray', date: '2026-12-08' }).ok, false);
});

test('the worker list puts due work first', () => {
  const a = plot({ id: 'a', jobs: [{ type: 'scout', date: '2026-12-07' }] });
  const b = plot({ id: 'b' });
  const list = B.todayList([{ f: a, jobs: B.plotJobs(a, { today: '2026-12-08' }) }, { f: b, jobs: B.plotJobs(b, { today: '2026-12-08' }) }]);
  assert.equal(list[0].state, 'due');
});
