// What each role's home screen shows: the manager's decisions and counts, the
// worker's job queue and week, the farmer's week and money notebook. No screen
// code here, so it can be tested on its own (test/dash.test.mjs).
import * as E from './engine.js';
import * as B from './board.js';
import { cropOf, nice } from './crops.js';

export const norm = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
// "Kofi" given a job matches the worker "Kofi Boateng", and the other way round.
export const sameName = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `)); };
const live = (f) => (f.jobs || []).filter((j) => !j.void);
const seenOf = (f) => (f.seen || []).filter((s) => !s.void);

// ---------- jobs given by a manager (state.tasks) ----------
// task: { id, plot, job, who, date, note, amount, checks: [{ t, done }], every,
//         status: planned | started | done | cant, reason, by, at, startedAt, doneAt, jobId }
export const OPEN = ['planned', 'started'];
export const isOpen = (t) => OPEN.includes(t.status) && !t.void;

// What to wear or bring for each kind of job, shown on the worker's job card.
export const GEAR = {
  spray: 'Gloves, face mask, boots and long sleeves. Wash after.',
  feed: 'Gloves.',
  force: 'Gloves and eye cover.',
  harvest: 'Bags or crates.',
  weed: 'Hoe or cutlass.',
  scout: 'Phone for photos.',
  water: '',
};

// Reasons a worker can give for not doing a job.
export const CANT = { rain: 'Rain', inputs: 'No inputs', tool: 'Tool broken', sick: 'Sick', time: 'Not enough time', other: 'Other' };

// Things seen in the field without a job, from the worker's quick record buttons.
// job: the work it usually calls for, so a manager can give that job in one tap.
export const SEEN = {
  pest: { label: 'Pest or disease', job: 'scout', urgent: true },
  weeds: { label: 'Weeds', job: 'weed' },
  dry: { label: 'Dry soil', job: 'water' },
  ripe: { label: 'Ripe now', job: 'harvest', urgent: true },
  theft: { label: 'Animals or theft', job: 'scout', urgent: true },
  tool: { label: 'Broken tool', job: null, urgent: true },
};

// The worker's list: jobs given to them (or to anyone), then jobs the plot
// rules say are due that nobody has been given. Started jobs come first.
export function workerQueue({ fields, tasks = [], me = '', today, jobsFor }) {
  const name = me;
  const plotById = new Map(fields.map((f) => [f.id, f]));
  const mine = tasks.filter((t) => isOpen(t) && plotById.has(t.plot) && (!t.who || sameName(t.who, name)) && t.date <= today)
    .map((t) => ({ kind: 'task', t, f: plotById.get(t.plot), job: t.job, late: E.diffDays(today, t.date) }))
    .sort((a, b) => (b.t.status === 'started') - (a.t.status === 'started') || (a.t.order ?? 0) - (b.t.order ?? 0) || a.t.date.localeCompare(b.t.date));
  const covered = new Set(tasks.filter(isOpen).map((t) => `${t.plot}:${t.job}`));
  const auto = [];
  for (const f of fields) {
    for (const j of jobsFor(f)) {
      if (j.state !== 'due' || !B.JOB_TYPES[j.job] || covered.has(`${f.id}:${j.job}`)) continue;
      auto.push({ kind: 'auto', f, job: j.job, title: j.title, why: j.why });
    }
  }
  return [...mine, ...auto];
}

// The next date a repeating job comes back, or null.
export const repeatOf = (t, doneDate) => (t.every > 0 ? { ...t, date: E.addDays(doneDate, t.every), status: 'planned', startedAt: undefined, doneAt: undefined, jobId: undefined, reason: undefined, checks: (t.checks || []).map((c) => ({ t: c.t, done: false })) } : null);

// ---------- odd entries ----------
// Rough upper limits per acre. A record above one is not refused, only flagged.
const MAX_KG_ACRE = { maize: 3200, rice: 3200, sorghum: 2400, millet: 2000, tomato: 16000, pineapple: 40000 };
const KG_PER = { kg: 1, bags: 100, crates: 50, fruits: 1.5 };
export function oddEntry(f, j) {
  const acres = +f.acres || 0;
  if (!acres || !(j.qty > 0)) return null;
  if (j.type === 'harvest' && KG_PER[j.unit]) {
    const crop = cropOf(f);
    const perHarvest = cropOf(f) === 'tomato' ? 0.25 : 1; // tomato is picked many times
    const kg = j.qty * KG_PER[j.unit];
    if (kg / acres > MAX_KG_ACRE[crop] * perHarvest) return `${j.qty} ${j.unit} from ${acres} acre${acres === 1 ? '' : 's'} is far above a normal ${crop} harvest.`;
  }
  if (j.type === 'feed' && (j.unit === 'kg' || j.unit === 'bags')) {
    const kg = j.qty * (j.unit === 'bags' ? 50 : 1);
    if (kg / acres > 400) return `${j.qty} ${j.unit} of fertiliser on ${acres} acre${acres === 1 ? '' : 's'} is far above a normal rate.`;
  }
  return null;
}

// Records a manager should look at: from workers and supervisors, or flagged.
export const needsLook = (j) => !j.approved && !j.void && (j.role === 'worker' || j.role === 'supervisor' || j.needsApproval);

// ---------- manager: what needs a decision ----------
// Returns cards, most urgent first: { kind, text, act, plot?, task?, job?, n? }
export function decisions({ fields, tasks = [], today, now = new Date(`${today}T12:00:00`), jobsFor }) {
  const out = [];
  const name = (f) => f?.name || 'a plot';
  const byId = new Map(fields.map((f) => [f.id, f]));
  // a worker cannot do a job
  for (const t of tasks) if (t.status === 'cant' && !t.void) out.push({ kind: 'cant', rank: 0, act: 'reassign', task: t.id, text: `${t.who || 'A worker'} can't do ${B.JOB_TYPES[t.job]?.label.toLowerCase() || t.job} on ${name(byId.get(t.plot))}: ${CANT[t.reason] || t.reason || 'no reason given'}.` });
  // harvest close but inside a spray interval
  for (const f of fields) {
    const c = B.sprayClocks(f, now);
    const h = f.plot?.harvest;
    if (c.noHarvestBefore && h && h.start <= c.noHarvestBefore) out.push({ kind: 'safety', rank: 1, act: 'plot', plot: f.id, text: `Do not harvest ${name(f)} before ${nice(c.noHarvestBefore)}${c.product ? `, sprayed with ${c.product}` : ''}.` });
  }
  // jobs given and now late
  for (const t of tasks) {
    if (!isOpen(t) || t.date >= today || !byId.has(t.plot)) continue;
    const d = E.diffDays(today, t.date);
    out.push({ kind: 'late', rank: 2, act: 'reassign', task: t.id, text: `${B.JOB_TYPES[t.job]?.label || t.job} on ${name(byId.get(t.plot))} is ${d} day${d === 1 ? '' : 's'} late${t.who ? ` (${t.who})` : ''}.` });
  }
  // urgent things seen in the field
  for (const f of fields) for (const s of seenOf(f)) {
    if (s.done || !SEEN[s.what]?.urgent || E.diffDays(today, s.date) > 14) continue;
    out.push({ kind: 'seen', rank: 3, act: SEEN[s.what].job ? 'give' : 'seen-ok', plot: f.id, job: SEEN[s.what].job, seen: s.id, text: `${s.by || 'Someone'} saw ${SEEN[s.what].label.toLowerCase()} on ${name(f)}${s.note ? `: ${s.note}` : ''}.` });
  }
  // records to approve, as one card
  const look = fields.flatMap((f) => live(f).filter(needsLook).map((j) => ({ f, j })));
  const odd = look.filter(({ f, j }) => oddEntry(f, j));
  for (const { f, j } of odd) out.push({ kind: 'odd', rank: 4, act: 'approve', plot: f.id, job: j.id, text: `Check: ${oddEntry(f, j)} (${name(f)}${j.by ? `, ${j.by}` : ''})` });
  const rest = look.length - odd.length;
  if (rest > 0) {
    const { f, j } = look.find(({ f: ff, j: jj }) => !oddEntry(ff, jj));
    out.push({ kind: 'approve', rank: 5, act: 'approve', n: rest, text: rest === 1 ? `${j.by || 'A worker'} recorded ${B.JOB_TYPES[j.type]?.label.toLowerCase() || j.type} on ${name(f)}. Approve?` : `${rest} work records to approve, the newest from ${j.by || 'a worker'}.` });
  }
  // answers to the manager's questions
  for (const f of fields) for (const j of live(f)) if (j.query?.reply && !j.query.read) out.push({ kind: 'reply', rank: 6, act: 'approve', plot: f.id, job: j.id, text: `${j.by || 'A worker'} answered about ${name(f)}: "${j.query.reply}"` });
  // due jobs nobody has been given
  const covered = new Set(tasks.filter(isOpen).map((t) => `${t.plot}:${t.job}`));
  const free = fields.flatMap((f) => jobsFor(f).filter((j) => j.state === 'due' && B.JOB_TYPES[j.job] && !covered.has(`${f.id}:${j.job}`)));
  if (free.length) out.push({ kind: 'free', rank: 7, act: 'give', n: free.length, text: `${free.length} job${free.length === 1 ? ' is' : 's are'} due with nobody given ${free.length === 1 ? 'it' : 'them'}.` });
  return out.sort((a, b) => a.rank - b.rank);
}

// ---------- manager: the four counts ----------
export function counters({ fields, tasks = [], today, jobsFor }) {
  const due = fields.reduce((a, f) => a + jobsFor(f).filter((j) => j.state === 'due').length, 0) + tasks.filter((t) => isOpen(t) && t.date === today).length;
  const late = tasks.filter((t) => isOpen(t) && t.date < today).length;
  const soon = E.addDays(today, 14);
  const ready = fields.filter((f) => f.plot?.harvest?.start && f.plot.harvest.start <= soon && !live(f).some((j) => j.type === 'harvest' && j.final)).length;
  const people = new Set();
  for (const f of fields) for (const j of live(f)) if (j.date === today && j.by) people.add(norm(j.by));
  for (const t of tasks) if (t.status === 'started' && t.startedAt?.slice(0, 10) === today && t.who) people.add(norm(t.who));
  return { due, late, ready, people: people.size };
}

// ---------- newest records, across plots ----------
export function activity(fields, n = 8) {
  const rows = [];
  for (const f of fields) {
    for (const j of live(f)) rows.push({ f, at: j.at || `${j.date}T12:00:00`, date: j.date, by: j.by, kind: 'job', type: j.type, j });
    for (const s of seenOf(f)) rows.push({ f, at: s.at || `${s.date}T12:00:00`, date: s.date, by: s.by, kind: 'seen', type: s.what, s });
  }
  return rows.sort((a, b) => b.at.localeCompare(a.at)).slice(0, n);
}

// ---------- harvest calendar ----------
// Bars as shares of an 8-week strip that starts on this week's Monday.
export const monday = (iso) => E.addDays(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
export function harvestCalendar(fields, today, weeks = 8) {
  const from = monday(today), span = weeks * 7;
  const rows = [];
  for (const f of fields) {
    const h = f.plot?.harvest;
    if (!h?.start || live(f).some((j) => j.type === 'harvest' && j.final)) continue;
    const a = E.diffDays(h.start, from), b = E.diffDays(h.end || h.start, from) + 1;
    if (b <= 0 || a >= span) continue;
    rows.push({ f, start: h.start, end: h.end, left: Math.max(0, a) / span, width: (Math.min(span, b) - Math.max(0, a)) / span });
  }
  return { from, weeks, today: E.diffDays(today, from) / span, rows: rows.sort((x, y) => x.start.localeCompare(y.start)) };
}

// ---------- weather words ----------
// week: [{ date, tmax, tmin, rain, pop }] from today on
export function sprayLine(week) {
  const d = week?.[0];
  if (!d) return null;
  const wet = (x) => (x.rain || 0) >= 2 || (x.pop ?? 0) >= 60;
  if (!wet(d)) return { ok: true, text: `Good day to spray: ${d.rain ? `about ${Math.round(d.rain)} mm of rain expected` : 'little rain expected'}.` };
  const next = week.slice(1).find((x) => !wet(x));
  return { ok: false, text: `Rain likely today (${Math.round(d.rain || 0)} mm). ${next ? `Next dry day to spray: ${nice(next.date)}.` : 'No dry day in the forecast yet.'}` };
}

// ---------- farmer: how far the date moved in a week ----------
// f.hist: [{ d: day, m: harvest mid }] kept by the plot summary
export function moved(f, today) {
  const h = f.hist || [];
  const cur = h[h.length - 1];
  const old = [...h].reverse().find((x) => E.diffDays(today, x.d) >= 6);
  if (!cur || !old || cur === old) return null;
  const days = E.diffDays(cur.m, old.m);
  const rec = (f.logs || []).filter((l) => l.date > old.d && l.type !== 'note').pop();
  const why = rec ? `after your ${rec.type} record` : 'from the latest weather';
  if (days === 0) return { days, text: `Same as last week, ${why}.` };
  return { days, text: `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} ${days < 0 ? 'earlier' : 'later'} than last week, ${why}.` };
}
// Keeps one harvest midpoint a day for the last 40 days.
export function pushHist(f, day, mid) {
  if (!mid) return;
  const h = (f.hist ||= []);
  if (h.length && h[h.length - 1].d === day) h[h.length - 1].m = mid; else h.push({ d: day, m: mid });
  if (h.length > 40) h.splice(0, h.length - 40);
}

// ---------- people: days, pieces and pay ----------
// person: { name, rate (GH¢ a day), paidTo (ISO date) }
export function personWeek(fields, name, from, to) {
  const n = norm(name);
  const days = new Set(), approved = new Set();
  const recs = [];
  const pieces = {};
  for (const f of fields) for (const j of live(f)) {
    if (norm(j.by) !== n || j.date < from || j.date > to) continue;
    days.add(j.date); if (j.approved) approved.add(j.date);
    recs.push({ f, j });
    if (j.type === 'harvest' && j.qty > 0) pieces[j.unit] = (pieces[j.unit] || 0) + j.qty;
  }
  recs.sort((a, b) => b.j.date.localeCompare(a.j.date));
  return { days: days.size, approvedDays: approved.size, recs, pieces };
}
export function payOwed(fields, person, today) {
  if (!(person.rate > 0)) return null;
  const from = person.paidTo ? E.addDays(person.paidTo, 1) : '2000-01-01';
  const w = personWeek(fields, person.name, from, today);
  return { days: w.approvedDays, waiting: w.days - w.approvedDays, amount: w.approvedDays * person.rate, from };
}

// ---------- money ----------
export const SPEND = { fert: 'Fertiliser', chem: 'Chemicals', seed: 'Seed', labour: 'Labour', equip: 'Equipment and tools', transport: 'Transport', market: 'Marketing', other: 'Other' };
export const FARMER_SPEND = ['seed', 'fert', 'chem', 'labour', 'other'];
export const cedis = (n) => `GH¢ ${Math.round(n).toLocaleString('en-GB')}`;
// entries: [{ id, date, kind: 'out' | 'in', cat, amount, plot, note }]
export function moneySummary(entries, fields, from) {
  const list = entries.filter((e) => !e.void && e.date >= from);
  const out = {}; let spent = 0, sold = 0;
  for (const e of list) {
    if (e.kind === 'in') sold += +e.amount || 0;
    else { out[e.cat] = (out[e.cat] || 0) + (+e.amount || 0); spent += +e.amount || 0; }
  }
  // cost per acre for each crop, from entries tied to a plot
  const byId = new Map(fields.map((f) => [f.id, f]));
  const crops = {};
  for (const f of fields) { const c = cropOf(f); (crops[c] ||= { acres: 0, spent: 0, sold: 0 }).acres += +f.acres || 0; }
  let unsplit = 0;
  for (const e of list) {
    const f = byId.get(e.plot);
    if (!f) { if (e.kind !== 'in') unsplit += +e.amount || 0; continue; }
    crops[cropOf(f)][e.kind === 'in' ? 'sold' : 'spent'] += +e.amount || 0;
  }
  const perAcre = Object.entries(crops).filter(([, c]) => c.acres > 0 && c.spent > 0).map(([crop, c]) => ({ crop, acres: c.acres, perAcre: c.spent / c.acres, spent: c.spent, sold: c.sold }));
  return { spent, sold, out, perAcre, unsplit, n: list.length };
}
// Start of the season: a month before the earliest sowing among plots still growing.
export function seasonStart(fields, today) {
  const s = fields.map((f) => f.sowing).filter((d) => d && d <= today).sort()[0];
  return s ? E.addDays(s, -30) : E.addDays(today, -180);
}
export function moneyCsv(entries, fields) {
  const byId = new Map(fields.map((f) => [f.id, f.name]));
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const rows = [['date', 'type', 'category', 'amount_ghs', 'plot', 'note'].join(',')];
  for (const e of entries.filter((x) => !x.void).sort((a, b) => a.date.localeCompare(b.date))) {
    rows.push([e.date, e.kind === 'in' ? 'sale' : 'cost', q(e.kind === 'in' ? 'Sales' : SPEND[e.cat] || e.cat), e.amount, q(byId.get(e.plot) || ''), q(e.note)].join(','));
  }
  return rows.join('\n');
}

// ---------- season report per plot: costs, sales and harvest ----------
export function plotReport(fields, entries, from) {
  return fields.map((f) => {
    const mine = entries.filter((e) => !e.void && e.plot === f.id && e.date >= from);
    const spent = mine.filter((e) => e.kind !== 'in').reduce((a, e) => a + (+e.amount || 0), 0);
    const sold = mine.filter((e) => e.kind === 'in').reduce((a, e) => a + (+e.amount || 0), 0);
    const harvested = {};
    for (const j of live(f)) if (j.type === 'harvest' && j.qty > 0 && j.date >= from) harvested[j.unit] = (harvested[j.unit] || 0) + j.qty;
    const [unit, qty] = Object.entries(harvested).sort((a, b) => b[1] - a[1])[0] || [];
    return { f, spent, sold, harvested, perAcre: +f.acres > 0 ? spent / +f.acres : null, perUnit: qty ? { unit, cost: spent / qty } : null };
  }).filter((r) => r.spent || r.sold || Object.keys(r.harvested).length);
}

// ---------- records for buyers and certification (spray log, all work) ----------
export function recordsCsv(fields, { type = null } = {}) {
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const head = ['date', 'time', 'plot', 'crop', 'work', 'product', 'amount', 'unit', 'pest', 'no_harvest_days', 'no_entry_hours', 'ppe', 'by', 'approved_by', 'note'];
  const rows = [head.join(',')];
  const all = fields.flatMap((f) => live(f).filter((j) => !type || j.type === type).map((j) => ({ f, j }))).sort((a, b) => a.j.date.localeCompare(b.j.date));
  for (const { f, j } of all) {
    rows.push([j.date, j.time || '', q(f.name), cropOf(f), j.type, q(j.product), j.qty ?? '', j.unit || '', q(j.pest), Number.isFinite(j.phi) ? j.phi : '', j.rei ?? '', j.type === 'spray' ? (j.ppe ? 'yes' : 'no') : '', q(j.by), q(j.approved?.by), q(j.note)].join(','));
  }
  return rows.join('\n');
}
