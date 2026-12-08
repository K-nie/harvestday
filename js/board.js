// The plot board: which jobs each plot needs today, from its crop's routine, the
// work recorded on it, its weather and its estimate. No screen code here, so it
// can be tested on its own (test/board.test.mjs).
import * as E from './engine.js';
import { profileOf, cropOf, CROPS, nice } from './crops.js';
import { routine } from './guide.js';

// Work a farm team records against a plot. Kept apart from the stage records
// (f.logs), which feed the maturity estimate.
export const JOB_TYPES = {
  water: { label: 'Watering', verb: 'Water', icon: 'drop' },
  feed: { label: 'Fertiliser', verb: 'Apply fertiliser', icon: 'sack' },
  spray: { label: 'Spraying', verb: 'Spray', icon: 'spray' },
  scout: { label: 'Scouting', verb: 'Scout', icon: 'eye' },
  weed: { label: 'Weeding', verb: 'Weed', icon: 'hoe' },
  force: { label: 'Forcing', verb: 'Force', icon: 'sprout' },
  harvest: { label: 'Harvest', verb: 'Harvest', icon: 'basket' },
};
export const JOB_KEYS = Object.keys(JOB_TYPES);
export const UNITS = { kg: 'kg', bags: 'bags', crates: 'crates', fruits: 'fruits', litres: 'litres', mm: 'mm' };
export const FINDINGS = { none: 'Nothing found', watch: 'Some, keep watching', act: 'Above threshold, act now' };

// Order of urgency on the board.
export const STATES = ['blocked', 'due', 'soon', 'ok', 'done', 'unknown'];
export const STATE_LABEL = { blocked: 'Blocked', due: 'Due', soon: 'This week', ok: 'OK', done: 'Done', unknown: 'Needs weather' };

const jobsOf = (f) => (f.jobs || []).filter((j) => !j.void);
const last = (f, type) => jobsOf(f).filter((j) => j.type === type).map((j) => j.date).sort().pop() || null;
const since = (iso, today) => (iso ? E.diffDays(today, iso) : null);

// Re-entry and pre-harvest clocks from spray records.
//   noEntryUntil: ISO date-time, noHarvestBefore: ISO date
export function sprayClocks(f, now = new Date()) {
  let noEntryUntil = null, noHarvestBefore = null, product = null;
  for (const j of jobsOf(f)) {
    if (j.type !== 'spray') continue;
    if (j.rei > 0) {
      const t = new Date(Date.parse(`${j.date}T${j.time || '07:00'}:00`) + j.rei * 3.6e6).toISOString();
      if (t > now.toISOString() && (!noEntryUntil || t > noEntryUntil)) noEntryUntil = t;
    }
    if (j.phi > 0) {
      const d = E.addDays(j.date, j.phi);
      if (!noHarvestBefore || d > noHarvestBefore) { noHarvestBefore = d; product = j.product || null; }
    }
  }
  const today = now.toISOString().slice(0, 10);
  if (noHarvestBefore && noHarvestBefore <= today) { noHarvestBefore = null; product = null; }
  return { noEntryUntil, noHarvestBefore, product };
}

// Soil water used since the last soaking, as a share of what the crop can safely use.
// days: the field's weather from (today - 30) to today, oldest first: [{date, rain, et0}]
export function waterUse(f, days, { awc = 140, today }) {
  const J = profileOf(f).jobs;
  const taw = awc * J.rootM, raw = J.waterP * taw;
  let dr = 0;
  const waters = jobsOf(f).filter((j) => j.type === 'water');
  for (const d of days) {
    if (d.date < f.sowing || d.date > today) continue;
    const age = E.diffDays(d.date, f.sowing);
    const kc = age < 21 ? J.kc[0] : J.kc[1];
    const rain = (d.rain || 0) < 1 ? 0 : d.rain;
    dr = Math.min(taw, Math.max(0, dr + kc * (d.et0 ?? 4.5) - (rain > 5 ? 0.8 * rain : 0.3 * rain)));
    for (const w of waters) if (w.date === d.date) dr = w.unit === 'mm' && w.qty > 0 ? Math.max(0, dr - w.qty) : 0;
  }
  return { dr, taw, raw, share: raw > 0 ? dr / raw : 0 };
}

// The jobs one plot needs. ctx: { today, est (crop estimate or maize summary), water (from waterUse), rainSoon (mm, next 3 days) }
// Returns [{ job, state, title, why, date }] in board order.
export function plotJobs(f, { today, est = null, water = null, rainSoon = null, now = new Date(`${today}T12:00:00`) } = {}) {
  const P = profileOf(f), crop = cropOf(f);
  const R = routine(crop);
  const J = R ? { ...P.jobs, feed: R.feed, weedAt: R.weedAt } : P.jobs;
  const age = since(f.sowing, today);
  const out = [];
  const push = (job, state, title, why = '', date = null) => out.push({ job, state, title, why, date });
  const finished = jobsOf(f).some((j) => j.type === 'harvest' && j.final) || (crop === 'maize' && (f.logs || []).some((l) => l.type === 'harvest'));
  if (age == null || age < 0) {
    push('plant', 'soon', crop === 'tomato' ? 'Transplant' : crop === 'pineapple' ? 'Plant' : 'Sow', `Planned for ${nice(f.sowing)}`, f.sowing);
    return out;
  }
  if (finished) { push('harvest', 'done', 'Harvested', 'Season finished'); return out; }
  const clocks = sprayClocks(f, now);

  // harvest
  const hv = est?.harvest;
  if (hv) {
    const ripe = (f.logs || []).some((l) => l.type === 'firstripe') || jobsOf(f).some((j) => j.type === 'harvest');
    if (crop === 'tomato' && !ripe && today >= E.addDays(hv.start, -7)) {
      push('harvest', 'soon', 'Watch for ripe fruit', `First ripe fruit expected from ${nice(hv.start)}. Log it when you see it`, hv.start);
    } else if (crop === 'tomato' && ripe) {
      const lp = last(f, 'harvest'), gap = since(lp, today);
      const st = gap == null || gap >= (P.pickEvery || 4) ? 'due' : 'ok';
      if (clocks.noHarvestBefore && st === 'due') push('harvest', 'blocked', 'Pick ripe fruit', `Spray interval: no picking before ${nice(clocks.noHarvestBefore)}`, clocks.noHarvestBefore);
      else push('harvest', st, 'Pick ripe fruit', lp ? `Last picked ${gap} day${gap === 1 ? '' : 's'} ago` : 'First picking', lp ? E.addDays(lp, P.pickEvery || 4) : today);
    } else if (today >= hv.start) {
      if (clocks.noHarvestBefore) push('harvest', 'blocked', 'Harvest', `Spray interval: no harvest before ${nice(clocks.noHarvestBefore)}`, clocks.noHarvestBefore);
      else push('harvest', 'due', 'Harvest', `Window ${nice(hv.start)} to ${nice(hv.end)}`, hv.start);
    } else if (E.diffDays(hv.start, today) <= 7) {
      push('harvest', clocks.noHarvestBefore && clocks.noHarvestBefore > hv.start ? 'blocked' : 'soon', 'Harvest', clocks.noHarvestBefore > hv.start ? `Spray interval runs to ${nice(clocks.noHarvestBefore)}, after the window opens` : `Window opens ${nice(hv.start)}`, hv.start);
    }
  }

  // pineapple forcing
  if (J.forceAt && !jobsOf(f).some((j) => j.type === 'force') && !(f.logs || []).some((l) => l.type === 'forcing')) {
    const cls = CROPS.pineapple.classes[f.cls] || CROPS.pineapple.classes.md2;
    const due = E.addDays(f.sowing, cls.days.forcing);
    const left = E.diffDays(due, today);
    if (left <= 0) push('force', 'due', 'Force flowering', 'Plants have reached forcing age. Check they weigh 2.5 to 3 kg', due);
    else if (left <= 30) push('force', 'soon', 'Force flowering', `Forcing age on ${nice(due)}. Weigh a few plants`, due);
  }

  // watering
  if (crop !== 'pineapple' || water?.share >= 1.5) { // pineapple stores water and is mostly rain-fed
    if (!water) push('water', 'unknown', 'Watering', 'Weather not loaded yet');
    else if (water.share >= 1) push('water', rainSoon >= 10 ? 'soon' : 'due', 'Water', rainSoon >= 10 ? `Soil is dry, but about ${Math.round(rainSoon)} mm of rain is forecast` : 'Soil water is below the safe level', today);
    else if (water.share >= 0.75 && !(rainSoon >= 10)) push('water', 'soon', 'Water', 'Soil is drying; no good rain forecast', today);
  }

  // fertiliser: the next step of the routine not yet done
  const feeds = jobsOf(f).filter((j) => j.type === 'feed').map((j) => j.date);
  const forced = jobsOf(f).some((j) => j.type === 'force') || (f.logs || []).some((l) => l.type === 'forcing');
  for (const step of J.feed || []) {
    if (crop === 'pineapple' && forced) break; // feeding stops at forcing
    const d = E.addDays(f.sowing, step.day);
    const done = feeds.some((x) => x >= E.addDays(d, -7));
    if (done) continue;
    const left = E.diffDays(d, today);
    if (left < -21) continue; // long missed; not worth nagging
    if (left <= 0) push('feed', 'due', step.label, step.day === 0 ? 'At sowing or planting' : `Planned for day ${step.day}`, d);
    else if (left <= 7) push('feed', 'soon', step.label, `On ${nice(d)}`, d);
    break;
  }

  // weeding
  const weeds = jobsOf(f).filter((j) => j.type === 'weed').map((j) => j.date);
  for (const day of J.weedAt || []) {
    const d = E.addDays(f.sowing, day);
    if (weeds.some((x) => x >= E.addDays(d, -10))) continue;
    const left = E.diffDays(d, today);
    if (left < -21) continue;
    if (left <= 0) push('weed', 'due', 'Weed', `Planned for week ${Math.round(day / 7)}`, d);
    else if (left <= 7) push('weed', 'soon', 'Weed', `On ${nice(d)}`, d);
    break;
  }

  // scouting, and spraying when scouting found something to act on
  const ls = jobsOf(f).filter((j) => j.type === 'scout').sort((a, b) => a.date.localeCompare(b.date)).pop();
  const gap = ls ? since(ls.date, today) : age;
  if (gap >= J.scoutEvery) push('scout', 'due', 'Scout for pests and disease', ls ? `Last scouted ${gap} days ago` : 'Not scouted yet', ls ? E.addDays(ls.date, J.scoutEvery) : E.addDays(f.sowing, J.scoutEvery));
  if (ls?.finding === 'act' && !jobsOf(f).some((j) => j.type === 'spray' && j.date >= ls.date)) {
    push('spray', 'due', `Spray${ls.pest ? `: ${ls.pest}` : ''}`, `Found on ${nice(ls.date)}. Check the label for the pre-harvest interval`, ls.date);
  }
  if (clocks.noEntryUntil) {
    const t = new Date(clocks.noEntryUntil), pad = (x) => String(x).padStart(2, '0');
    const local = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
    push('spray', 'blocked', 'No entry', `Re-entry interval until ${pad(t.getHours())}:${pad(t.getMinutes())}${local === today ? ' today' : ` on ${nice(local)}`}`);
  }

  const rank = (s) => STATES.indexOf(s);
  return out.sort((a, b) => rank(a.state) - rank(b.state) || String(a.date || '').localeCompare(String(b.date || '')));
}

// The most urgent state among a plot's jobs, for its row on the board.
export function plotState(jobs) {
  for (const s of STATES) if (jobs.some((j) => j.state === s)) return s;
  return 'ok';
}

// Every job due or soon across plots, for a worker's Today list, most urgent first.
export function todayList(rows) {
  const list = [];
  for (const { f, jobs } of rows) for (const j of jobs) if (j.state === 'due' || j.state === 'soon' || j.state === 'blocked') list.push({ f, ...j });
  const rank = (s) => ({ due: 0, blocked: 1, soon: 2 }[s] ?? 3);
  return list.sort((a, b) => rank(a.state) - rank(b.state) || String(a.date || '').localeCompare(String(b.date || '')));
}

// Checks a job record before it is saved. Returns { ok, msg, warn }.
export function checkJob(f, job, now = new Date()) {
  if (!JOB_TYPES[job.type]) return { ok: false, msg: 'Unknown kind of work.' };
  if (!job.date) return { ok: false, msg: 'Choose the date.' };
  const today = now.toISOString().slice(0, 10);
  if (job.date > today) return { ok: false, msg: 'The date is in the future.' };
  if (job.type === 'harvest') {
    const c = sprayClocks(f, new Date(`${job.date}T12:00:00`));
    if (c.noHarvestBefore && job.date < c.noHarvestBefore) {
      return { ok: true, warn: `Inside the spray interval${c.product ? ` for ${c.product}` : ''}: no harvest before ${nice(c.noHarvestBefore)}. A manager must approve this record.` };
    }
  }
  if (job.type === 'spray' && !job.product) return { ok: false, msg: 'Name the product sprayed.' };
  if (job.type === 'spray' && !(job.phi >= 0)) return { ok: false, msg: 'Enter the pre-harvest interval from the label, in days (0 if none).' };
  return { ok: true };
}
