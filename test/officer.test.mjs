import test from 'node:test';
import assert from 'node:assert/strict';
import * as O from '../js/officer.js';
import { simulatedWeather } from '../js/simulate.js';

const today = '2026-11-26';
const farmer = { id: 'a', name: 'Ama Serwaa', phone: '+233241234567', lang: 'en', community: 'Ejura' };
const mk = (id, sowing, extra = {}) => ({ id, name: 'Main field', farmerId: 'a', lat: 7.385, lon: -1.356, sowing, cls: 'unknown', logs: [], created: '2026-10-01', ...extra });
const wx = simulatedWeather({ lat: 7.385, lon: -1.356, today, sowing: '2026-09-01' });

test('phone numbers become +233', () => {
  assert.equal(O.normalizePhone('024 123 4567'), '+233241234567');
  assert.equal(O.normalizePhone('233241234567'), '+233241234567');
  assert.equal(O.normalizePhone('+233 24-123-4567'), '+233241234567');
  assert.equal(O.phoneLabel('+233241234567'), '024 123 4567');
  assert.ok(!O.phoneOk('12'));
});

test('summary, staleness and lists', () => {
  const f = mk('f1', '2026-09-20');
  f.sum = O.summarize(f, { wx, today });
  assert.ok(f.sum.mat.p10 <= f.sum.mat.p90);
  assert.ok(!O.isStale(f, today));
  f.logs.push({ type: 'leaves', date: '2026-11-20', value: 12 });
  assert.ok(O.isStale(f, today), 'a new record makes the forecast stale');
  const g = mk('f2', '2026-10-20');
  g.sum = O.summarize(g, { wx, today });
  const rows = O.farmRows({ fields: [g, f], farmers: [farmer] }, today);
  const h = O.filterRows(rows, 'harvest', today);
  assert.ok(h[0].f.sum.harvest.start <= h[1].f.sum.harvest.start, 'harvest soonest first');
  assert.equal(O.filterRows(rows, 'all', today, 'nothing-like-this').length, 0);
  assert.equal(O.filterRows(rows, 'all', today, 'ejura').length, 2);
});

test('visit plan: routine, never late before registration, none after harvest', () => {
  const f = mk('f', '2026-08-01', { created: '2026-11-20' });
  let p = O.visitPlan(f, today);
  assert.ok(p.due >= '2026-11-20');
  f.visits = [{ date: '2026-11-25' }];
  p = O.visitPlan(f, today);
  assert.equal(p.last, '2026-11-25');
  assert.equal(p.overdue, 0);
  f.logs.push({ type: 'harvest', date: '2026-11-26' });
  assert.equal(O.visitPlan(f, today).due, null);
});

test('SMS text and cost', () => {
  const f = mk('f', '2026-09-20');
  f.sum = O.summarize(f, { wx, today });
  const t = O.smsFor('harvest', { farmer, field: f, officer: { name: 'Kofi Mensah' } });
  assert.match(t, /^HarvestDay: Ama, your maize at Main field should be mature \d+ \w+ to \d+ \w+/);
  assert.match(t, /Kofi Mensah, extension officer$/);
  assert.ok(!O.smsParts(t).unicode, 'English reminders stay in the 160-character kind');
  assert.equal(O.smsParts('ɛ'.repeat(71)).n, 2);
  assert.equal(O.smsFor('harvest', { farmer, field: mk('x', '2026-09-20') }), null, 'no forecast, no reminder');
  assert.equal(O.smsUri('024 123 4567', 'a b'), 'sms:+233241234567?body=a%20b');
});

test('CSV keeps numbers and neutralises formulas', () => {
  const csv = O.toCsv([['=SUM(A1)', -1.356, '-x', 'a,b']]);
  assert.equal(csv, '﻿\'=SUM(A1),-1.356,\'-x,"a,b"\r\n');
});

test('backup round trip', () => {
  const s = { fields: [mk('f', '2026-09-20')], farmers: [farmer] };
  const b = O.readBackup(O.backupOf(s));
  assert.equal(b.fields, 1); assert.equal(b.farmers, 1);
  assert.throws(() => O.readBackup('{"a":1}'), /not a HarvestDay backup/);
});
