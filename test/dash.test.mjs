import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../js/dash.js';

const today = '2026-12-08';
const plot = (o = {}) => ({ id: 'p', name: 'A1', crop: 'maize', sowing: '2026-10-01', acres: 2, logs: [], jobs: [], ...o });
const none = () => [];

test("a worker's queue: their started job first, then their own and anyone's, then due jobs nobody was given", () => {
  const a = plot({ id: 'a', name: 'A' }), b = plot({ id: 'b', name: 'B' });
  const tasks = [
    { id: 't1', plot: 'a', job: 'weed', who: 'Kofi', date: '2026-12-07', status: 'planned' },
    { id: 't2', plot: 'b', job: 'feed', who: '', date: today, status: 'started' },
    { id: 't3', plot: 'a', job: 'spray', who: 'Ama', date: today, status: 'planned' },
    { id: 't4', plot: 'a', job: 'water', who: 'kofi ', date: '2026-12-10', status: 'planned' },
    { id: 't5', plot: 'b', job: 'scout', who: 'Kofi', date: today, status: 'done' },
  ];
  const jobsFor = (f) => (f.id === 'b' ? [{ job: 'scout', state: 'due', title: 'Scout', why: '' }, { job: 'feed', state: 'due', title: 'Feed', why: '' }] : []);
  const q = D.workerQueue({ fields: [a, b], tasks, me: 'Kofi', today, jobsFor });
  assert.deepEqual(q.map((x) => x.kind === 'task' ? x.t.id : `auto:${x.job}`), ['t2', 't1', 'auto:scout']);
  assert.equal(q[1].late, 1);
});

test('a repeating job comes back with the checklist cleared', () => {
  const t = { id: 'x', job: 'water', every: 4, status: 'done', checks: [{ t: 'Open the tap', done: true }] };
  const n = D.repeatOf(t, today);
  assert.equal(n.date, '2026-12-12'); assert.equal(n.status, 'planned'); assert.equal(n.checks[0].done, false);
  assert.equal(D.repeatOf({ ...t, every: 0 }, today), null);
});

test('odd entries: a huge harvest or fertiliser rate is flagged, normal ones are not', () => {
  const f = plot({ acres: 0.5 });
  assert.match(D.oddEntry(f, { type: 'harvest', qty: 800, unit: 'bags' }), /far above/);
  assert.equal(D.oddEntry(f, { type: 'harvest', qty: 8, unit: 'bags' }), null);
  assert.match(D.oddEntry(f, { type: 'feed', qty: 10, unit: 'bags' }), /fertiliser/);
  assert.equal(D.oddEntry(plot({ acres: undefined }), { type: 'harvest', qty: 800, unit: 'bags' }), null);
});

test("the manager's decisions come most urgent first", () => {
  const f = plot({
    id: 'a', name: 'A', acres: 0.5,
    plot: { harvest: { start: '2026-12-10', end: '2026-12-20' } },
    jobs: [
      { id: 'j1', type: 'spray', date: '2026-12-06', product: 'X', phi: 14, by: 'Ama', role: 'manager' },
      { id: 'j2', type: 'weed', date: today, by: 'Kofi', role: 'worker' },
      { id: 'j3', type: 'harvest', date: today, qty: 800, unit: 'bags', by: 'Kofi', role: 'worker' },
    ],
    seen: [{ id: 's1', what: 'pest', date: today, by: 'Kofi', note: 'Fall armyworm' }, { id: 's2', what: 'weeds', date: today }],
  });
  const tasks = [
    { id: 't1', plot: 'a', job: 'feed', who: 'Kofi', date: '2026-12-05', status: 'planned' },
    { id: 't2', plot: 'a', job: 'water', who: 'Yaw', date: today, status: 'cant', reason: 'rain' },
  ];
  const jobsFor = () => [{ job: 'scout', state: 'due' }, { job: 'feed', state: 'due' }];
  const d = D.decisions({ fields: [f], tasks, today, jobsFor });
  assert.deepEqual(d.map((x) => x.kind), ['cant', 'safety', 'late', 'seen', 'odd', 'approve', 'free']);
  assert.match(d[0].text, /Yaw can't do watering on A: Rain/);
  assert.match(d[1].text, /Do not harvest A before 20 Dec/);
  assert.match(d[2].text, /3 days late \(Kofi\)/);
  assert.equal(d[5].n, 1);
  assert.equal(d[6].n, 1, 'feed is covered by a task, scout is not');
});

test('counts, calendar and activity', () => {
  const f = plot({ id: 'a', plot: { harvest: { start: '2026-12-15', end: '2026-12-29' } }, jobs: [{ id: 'j', type: 'weed', date: today, by: 'Kofi', at: `${today}T09:00:00Z` }], seen: [{ id: 's', what: 'dry', date: today, at: `${today}T10:00:00Z` }] });
  const g = plot({ id: 'b', plot: { harvest: { start: '2027-03-01', end: '2027-03-10' } } });
  const n = D.counters({ fields: [f, g], tasks: [{ plot: 'a', job: 'feed', date: '2026-12-01', status: 'planned' }], today, jobsFor: () => [{ state: 'due' }] });
  assert.deepEqual(n, { due: 2, late: 1, ready: 1, people: 1 });
  const cal = D.harvestCalendar([f, g], today);
  assert.equal(cal.from, '2026-12-07');
  assert.equal(cal.rows.length, 1);
  assert.ok(Math.abs(cal.rows[0].left - 8 / 56) < 1e-9);
  assert.equal(D.activity([f])[0].kind, 'seen');
});

test('spray line and how far the date moved', () => {
  assert.equal(D.sprayLine([{ date: today, rain: 0, pop: 10 }]).ok, true);
  const wet = D.sprayLine([{ date: today, rain: 12, pop: 90 }, { date: '2026-12-09', rain: 8, pop: 80 }, { date: '2026-12-10', rain: 0, pop: 20 }]);
  assert.equal(wet.ok, false); assert.match(wet.text, /10 Dec/);
  const f = plot({ logs: [{ type: 'silk', date: '2026-12-05' }] });
  D.pushHist(f, '2026-12-01', '2027-01-20');
  D.pushHist(f, today, '2027-01-17');
  D.pushHist(f, today, '2027-01-16');
  assert.equal(f.hist.length, 2);
  const m = D.moved(f, today);
  assert.equal(m.days, -4); assert.match(m.text, /4 days earlier than last week, after your silk record/);
});

test('days, approvals and pay owed', () => {
  const f = plot({ jobs: [
    { type: 'weed', date: '2026-12-07', by: 'Kofi', approved: { by: 'Ama' } },
    { type: 'water', date: '2026-12-07', by: 'Kofi' },
    { type: 'harvest', date: '2026-12-08', by: 'kofi', qty: 5, unit: 'bags' },
    { type: 'weed', date: '2026-11-30', by: 'Kofi', approved: { by: 'Ama' } },
  ] });
  const w = D.personWeek([f], 'Kofi', '2026-12-07', today);
  assert.equal(w.days, 2); assert.equal(w.approvedDays, 1); assert.deepEqual(w.pieces, { bags: 5 });
  const owed = D.payOwed([f], { name: 'Kofi', rate: 60, paidTo: '2026-12-01' }, today);
  assert.deepEqual([owed.days, owed.waiting, owed.amount], [1, 1, 60]);
  assert.equal(D.payOwed([f], { name: 'Kofi' }, today), null);
});

test('money: totals by category, cost per acre and the spreadsheet export', () => {
  const a = plot({ id: 'a', crop: 'maize', acres: 4 }), b = plot({ id: 'b', crop: 'tomato', acres: 1 });
  const entries = [
    { kind: 'out', cat: 'fert', amount: 800, date: '2026-11-01', plot: 'a' },
    { kind: 'out', cat: 'chem', amount: 300, date: '2026-11-05', plot: 'b' },
    { kind: 'out', cat: 'equip', amount: 500, date: '2026-11-05' },
    { kind: 'in', cat: 'sales', amount: 2000, date: '2026-12-01', plot: 'b', note: 'Buyer "Akua"' },
    { kind: 'out', cat: 'fert', amount: 999, date: '2026-01-01' },
    { kind: 'out', cat: 'seed', amount: 50, date: '2026-11-01', void: { at: 'x' } },
  ];
  const m = D.moneySummary(entries, [a, b], '2026-09-01');
  assert.equal(m.spent, 1600); assert.equal(m.sold, 2000); assert.equal(m.unsplit, 500);
  assert.deepEqual(m.perAcre.map((c) => [c.crop, c.perAcre]), [['maize', 200], ['tomato', 300]]);
  const csv = D.moneyCsv(entries, [a, b]).split('\n');
  assert.equal(csv.length, 6);
  assert.match(csv.at(-1), /"Buyer ""Akua"""/);
  assert.equal(D.cedis(1240.4), 'GH¢ 1,240');
  assert.equal(D.monday('2026-12-13'), '2026-12-07');
});

test('season report per plot and the spray log export', () => {
  const f = plot({ id: 'a', name: 'A', acres: 2, jobs: [{ type: 'harvest', date: '2026-12-01', qty: 40, unit: 'bags', by: 'Kofi' }, { type: 'spray', date: '2026-11-01', time: '07:10', product: 'X, 5 WG', phi: 14, rei: 12, ppe: true, by: 'Ama', approved: { by: 'Ama' } }] });
  const rows = D.plotReport([f, plot({ id: 'b' })], [{ kind: 'out', amount: 1000, date: '2026-11-01', plot: 'a' }, { kind: 'in', amount: 3000, date: '2026-12-02', plot: 'a' }], '2026-09-01');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].perAcre, 500); assert.deepEqual(rows[0].perUnit, { unit: 'bags', cost: 25 });
  const csv = D.recordsCsv([f], { type: 'spray' }).split('\n');
  assert.equal(csv.length, 2);
  assert.equal(csv[1], '2026-11-01,07:10,"A",maize,spray,"X, 5 WG",,,"",14,12,yes,"Ama","Ama",""');
});
