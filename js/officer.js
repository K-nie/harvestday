// Extension officer mode: the logic behind the farm list, visit plan, SMS
// reminders and exports. Nothing here touches the screen, so it can be tested
// on its own (test/officer.test.mjs).
import * as E from './engine.js';

export const STAGE_TYPES = ['emergence', 'leaves', 'tassel', 'silk', 'milkline', 'maturity'];
export const VISIT_EVERY = 21; // days between routine visits
export const LANGS = { en: 'English', tw: 'Twi (draft, please check)' };
export const PHONE_TYPES = { smart: 'Smartphone', basic: 'Basic phone' };

const day = (iso) => String(iso || '').slice(0, 10);
const maxIso = (...a) => a.filter(Boolean).sort().pop() || null;
const minIso = (...a) => a.filter(Boolean).sort()[0] || null;

// ---------- the forecast summary kept with each field ----------
// Everything that changes the estimate. A summary made from other inputs is stale.
export function inputsKey(f) {
  const logs = (f.logs || []).filter((l) => STAGE_TYPES.includes(l.type)).map((l) => `${l.type}@${l.date}:${l.value ?? ''}`).sort().join('|');
  return [f.lat, f.lon, f.elev ?? '', f.sowing, f.cls, logs].join(';');
}
export const isStale = (f, today) => !f.sum || f.sum.key !== inputsKey(f) || f.sum.day !== today;

export function stageLogs(f) { return (f.logs || []).filter((l) => STAGE_TYPES.includes(l.type)); }

// Builds the summary from an estimate already made (the field screen does that), or
// makes one from the weather.
export function summarize(f, { est, risk, harvest, wx, today, siteBias = null }) {
  if (!est) {
    est = E.estimate({ field: siteBias ? { ...f, siteBias } : f, logs: stageLogs(f), daily: wx.daily, today, awc: wx.soil?.awc ?? 140, gridElev: wx.elevation ?? null, basis: wx.basis || 'era5' });
    risk = E.floweringRisk(est, { awc: wx.soil?.awc });
    harvest = E.harvestWindow(est);
  }
  const hot = risk.heatDays.length ? risk.heatDays.reduce((a, d) => (d.tmax > a.tmax ? d : a)) : null;
  return {
    key: inputsKey(f), day: today, at: Date.now(),
    simulated: !!wx?.simulated, offline: !!wx?.offline,
    stage: est.stage.code, stageName: est.stage.name,
    mat: { ...est.matDates }, matLater: !!est.matLater,
    harvest: { start: harvest.start, end: harvest.end, best: harvest.best ? { from: harvest.best.from, to: harvest.best.to } : null },
    flower: { start: risk.window.start, end: risk.window.end },
    flowerPast: !!risk.past,
    heatChance: risk.heatChance, droughtChance: risk.droughtChance,
    heat: hot ? { date: risk.heatDays[0].date, tmax: Math.round(hot.tmax), n: risk.heatDays.length } : null,
    drought: risk.droughtDays.length ? { date: risk.droughtDays[0].date, n: risk.droughtDays.length } : null,
  };
}

export const harvested = (f) => (f.logs || []).some((l) => l.type === 'harvest');

// ---------- flowering risk ----------
// 'high' when the forecast already shows heat or dry soil while the crop flowers,
// or when past years make it more likely than not; 'medium' from 1 in 4.
export function riskOf(sum) {
  if (!sum) return { level: null, label: 'Forecast not ready' };
  if (sum.flowerPast) return { level: 'past', label: 'Flowering over' };
  if (sum.heat) return { level: 'high', label: `Heat ${sum.heat.tmax}°C`, why: 'heat' };
  if (sum.drought) return { level: 'high', label: 'Soil drying', why: 'drought' };
  const c = Math.max(sum.heatChance || 0, sum.droughtChance || 0);
  const which = (sum.heatChance || 0) >= (sum.droughtChance || 0) ? 'Heat' : 'Dry';
  if (c >= 0.5) return { level: 'high', label: `${which} risk ${Math.round(c * 100)}%`, chance: c };
  if (c >= 0.25) return { level: 'medium', label: `${which} risk ${Math.round(c * 100)}%`, chance: c };
  return { level: 'low', label: 'Low risk', chance: c };
}

// ---------- visit plan ----------
// A routine visit every 3 weeks, plus one when flowering starts and one in the
// week before the crop is mature, if the officer has not been since.
export function lastVisit(f) { return (f.visits || []).map((v) => v.date).sort().pop() || null; }

export function visitPlan(f, today) {
  if (harvested(f) || f.example) return { due: null };
  const last = lastVisit(f);
  const start = maxIso(day(f.created) || null, f.sowing <= today ? f.sowing : null) || today;
  const routine = E.addDays(last || start, VISIT_EVERY);
  const cands = [{ due: routine, reason: last ? 'Routine visit' : 'First visit' }];
  const s = f.sum;
  if (s && !s.flowerPast && !(last && last >= E.addDays(s.flower.start, -3))) cands.push({ due: E.addDays(s.flower.start, -3), reason: 'Flowering visit' });
  if (s && !(last && last >= E.addDays(s.mat.p10, -7))) cands.push({ due: E.addDays(s.mat.p10, -7), reason: 'Before harvest' });
  // a planned field is only visited once it is sown
  const ok = cands.filter((c) => f.sowing <= today || c.due >= f.sowing);
  const next = ok.sort((a, b) => a.due.localeCompare(b.due))[0];
  // nothing is late from before the officer registered the field
  if (f.created && next.due < day(f.created)) next.due = day(f.created);
  const late = E.diffDays(today, next.due);
  return { ...next, last, overdue: late > 0 ? late : 0, inDays: late < 0 ? -late : 0 };
}

// ---------- the four lists ----------
export const FILTERS = {
  harvest: 'Harvest soon',
  risk: 'Flowering risk',
  visit: 'Visit overdue',
  all: 'All',
};

export function farmRows(state, today) {
  const farmers = new Map((state.farmers || []).map((x) => [x.id, x]));
  return state.fields.filter((f) => !f.example).map((f) => ({ f, farmer: farmers.get(f.farmerId) || null, plan: visitPlan(f, today), risk: riskOf(f.sum) }));
}

const RANK = { high: 0, medium: 1, low: 2 };
export function filterRows(rows, filter, today, q = '') {
  const s = q.trim().toLowerCase();
  let out = s ? rows.filter((r) => [r.farmer?.name, r.farmer?.community, r.farmer?.phone, r.f.name, r.f.place].some((x) => String(x || '').toLowerCase().includes(s))) : rows.slice();
  const name = (r) => `${r.farmer?.name || ''} ${r.f.name}`.toLowerCase();
  if (filter === 'harvest') {
    out = out.filter((r) => r.f.sum && !harvested(r.f) && r.f.sowing <= today);
    out.sort((a, b) => a.f.sum.harvest.start.localeCompare(b.f.sum.harvest.start) || name(a).localeCompare(name(b)));
  } else if (filter === 'risk') {
    const soon = E.addDays(today, 21);
    out = out.filter((r) => r.f.sum && !harvested(r.f) && !r.f.sum.flowerPast && r.f.sum.flower.start <= soon && r.risk.level !== 'low');
    out.sort((a, b) => RANK[a.risk.level] - RANK[b.risk.level] || (b.risk.chance ?? 1) - (a.risk.chance ?? 1) || a.f.sum.flower.start.localeCompare(b.f.sum.flower.start));
  } else if (filter === 'visit') {
    out = out.filter((r) => r.plan.due && r.plan.due <= today);
    out.sort((a, b) => b.plan.overdue - a.plan.overdue || name(a).localeCompare(name(b)));
  } else {
    out.sort((a, b) => name(a).localeCompare(name(b)));
  }
  return out;
}

export function counts(rows, today) {
  return Object.fromEntries(Object.keys(FILTERS).map((k) => [k, filterRows(rows, k, today).length]));
}

// ---------- phones and SMS ----------
// Ghana numbers: 024 123 4567, 0241234567, 233241234567 and +233 24 123 4567 all become +233241234567.
export function normalizePhone(s) {
  let p = String(s || '').replace(/[^\d+]/g, '');
  if (!p) return '';
  if (p.startsWith('00')) p = `+${p.slice(2)}`;
  if (/^0\d{9}$/.test(p)) return `+233${p.slice(1)}`;
  if (/^233\d{9}$/.test(p)) return `+${p}`;
  return p;
}
export const phoneOk = (p) => /^\+\d{9,15}$/.test(normalizePhone(p));
export function phoneLabel(p) {
  const n = normalizePhone(p);
  const m = /^\+233(\d{2})(\d{3})(\d{4})$/.exec(n);
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : n;
}

// SMS dates avoid the en dash, which would turn the message into the 70-character kind.
const sd = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const sr = (a, b) => `${sd(a)} to ${sd(b)}`;
const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';

export const TEMPLATES = {
  harvest: 'Harvest reminder',
  flowering: 'Flowering advice',
  visit: 'Visit this week',
  custom: 'Your own message',
};

const TEXT = {
  en: {
    harvest: (v) => `HarvestDay: ${v.first}, your maize at ${v.field} should be mature ${v.mat}. Plan to harvest ${v.harvest}.`,
    heat: (v) => `HarvestDay: ${v.first}, very hot days (up to ${v.tmax}C) are forecast from ${v.date} while your maize at ${v.field} flowers. If you can, water early in the morning.`,
    drought: (v) => `HarvestDay: ${v.first}, the soil at ${v.field} is drying while your maize flowers. Mulch, or water if you can.`,
    flower: (v) => `HarvestDay: ${v.first}, your maize at ${v.field} should flower ${v.flower}. Keep the field free of weeds then.`,
    visit: (v) => `HarvestDay: ${v.first}, I will visit your field ${v.field} this week.`,
    sign: (o) => ` - ${o}, extension officer`,
  },
  tw: {
    harvest: (v) => `HarvestDay: ${v.first}, w'aburo a ɛwɔ ${v.field} no bɛbere ${v.mat}. Siesie wo ho na woatwa no ${v.harvest}.`,
    heat: (v) => `HarvestDay: ${v.first}, ɔhyew kɛse (${v.tmax}C) reba ${v.date} bere a w'aburo a ɛwɔ ${v.field} no resi nhwiren. Sɛ wobetumi a, gu so nsuo anɔpa.`,
    drought: (v) => `HarvestDay: ${v.first}, asase a ɛwɔ ${v.field} no rewo bere a w'aburo resi nhwiren. Fa nwura kata so, anaa gu so nsuo sɛ wobetumi a.`,
    flower: (v) => `HarvestDay: ${v.first}, w'aburo a ɛwɔ ${v.field} no bɛsi nhwiren ${v.flower}. Saa bere no, yi wura no fi mu.`,
    visit: (v) => `HarvestDay: ${v.first}, mɛba wo afuo ${v.field} ho nnawɔtwe yi.`,
    sign: (o) => ` - ${o}, extension officer`,
  },
};

// Returns the message for one farmer and field, or null when the template does not
// fit this field yet (no forecast, or already harvested for a harvest reminder).
export function smsFor(template, { farmer, field, officer, custom = '' }) {
  const lang = TEXT[farmer?.lang] ? farmer.lang : 'en';
  const T = TEXT[lang];
  const s = field?.sum;
  const v = { first: first(farmer?.name), field: field?.name || 'your field' };
  let body;
  if (template === 'custom') body = String(custom).replaceAll('{name}', v.first).replaceAll('{field}', v.field).trim();
  else if (template === 'visit') body = T.visit(v);
  else if (!s) return null;
  else if (template === 'harvest') {
    if (harvested(field)) return null;
    body = T.harvest({ ...v, mat: sr(s.mat.p10, s.mat.p90), harvest: sr(s.harvest.start, s.harvest.end) });
  } else if (template === 'flowering') {
    if (s.flowerPast) return null;
    body = s.heat ? T.heat({ ...v, tmax: s.heat.tmax, date: sd(s.heat.date) })
      : s.drought ? T.drought(v)
        : T.flower({ ...v, flower: sr(s.flower.start, s.flower.end) });
  }
  if (!body) return null;
  if (officer?.name) body += T.sign(officer.name.trim());
  return body;
}

// How many SMS a message costs: 160 characters, or 70 once any character is outside
// the basic GSM set (Twi letters such as ɛ and ɔ are, and so is °), and less per part
// when split. Templates write temperatures as 36C for that reason.
const GSM = /^[\x20-\x7E\n\r£¥èéùìòÇØøÅåÆæßÉÄÖÑÜ§¿äöñüà¡]*$/;
export function smsParts(text) {
  const t = String(text || '');
  const unicode = !GSM.test(t);
  const [one, many] = unicode ? [70, 67] : [160, 153];
  return { n: t.length <= one ? 1 : Math.ceil(t.length / many), chars: t.length, unicode };
}

export function smsUri(phones, body, { ios = false } = {}) {
  const to = [].concat(phones).map(normalizePhone).filter(Boolean).join(',');
  return `sms:${to}${ios ? '&' : '?'}body=${encodeURIComponent(body)}`;
}

// ---------- distance and direction ----------
export function distanceM(a, b) {
  const R = 6371e3, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function bearingWord(a, b) {
  const rad = Math.PI / 180;
  const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
  const deg = (Math.atan2(y, x) / rad + 360) % 360;
  return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(deg / 45) % 8];
}
export function distanceLabel(m) {
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  return `${m < 10000 ? (m / 1000).toFixed(1) : Math.round(m / 1000)} km`;
}

// ---------- export and backup ----------
// Text that a spreadsheet would run as a formula gets a leading apostrophe; numbers are left alone.
const cell = (v) => {
  if (typeof v === 'number') return String(v);
  let s = v == null ? '' : String(v);
  if (/^[=+@\t\r]/.test(s) || /^-(?![\d.])/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows) => `﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

const LOG_NAMES = { emergence: 'Seedlings up', leaves: 'Leaf count', tassel: 'Tassels', silk: 'Silks', milkline: 'Half milk line', maturity: 'Black layer', harvest: 'Harvested' };

export function farmsCsv(state, today) {
  const head = ['Farmer', 'Phone', 'Community', 'Language', 'Phone type', 'Consent recorded', 'Field', 'Place', 'Latitude', 'Longitude', 'Acres', 'Sowing date', 'Variety', 'Maturity class',
    'Stage', 'Likely mature from', 'Likely mature to', 'Harvest from', 'Harvest to', 'Flowering from', 'Flowering to', 'Heat risk at flowering %', 'Drought risk at flowering %', 'Harvested on', 'Last visit', 'Next visit due', 'Forecast date'];
  const rows = farmRows(state, today).map(({ f, farmer, plan }) => {
    const s = f.sum;
    return [farmer?.name, phoneLabel(farmer?.phone), farmer?.community, LANGS[farmer?.lang]?.split(' ')[0], PHONE_TYPES[farmer?.phoneType], day(farmer?.consent),
      f.name, f.place, f.lat, f.lon, f.acres, f.sowing, f.variety, f.cls,
      s?.stage, s?.mat.p10, s?.mat.p90, s?.harvest.start, s?.harvest.end, s?.flower.start, s?.flower.end,
      s ? Math.round(s.heatChance * 100) : '', s ? Math.round(s.droughtChance * 100) : '',
      (f.logs || []).find((l) => l.type === 'harvest')?.date, plan.last, plan.due, s?.day];
  });
  return toCsv([head, ...rows]);
}

export function visitsCsv(state) {
  const farmers = new Map((state.farmers || []).map((x) => [x.id, x]));
  const rows = [];
  for (const f of state.fields) for (const v of f.visits || []) {
    const fa = farmers.get(f.farmerId);
    rows.push([v.date, fa?.name, phoneLabel(fa?.phone), fa?.community, f.name, LOG_NAMES[v.stage] || '', v.value ?? '', v.distance != null ? Math.round(v.distance) : '', v.notes, v.advice, v.photo ? 'yes' : '']);
  }
  rows.sort((a, b) => String(b[0]).localeCompare(String(a[0])));
  return toCsv([['Date', 'Farmer', 'Phone', 'Community', 'Field', 'Stage seen', 'Leaves', 'Metres from field', 'Notes', 'Advice given', 'Photo'], ...rows]);
}

export function backupOf(state) {
  return JSON.stringify({ app: 'HarvestDay', kind: 'backup', version: 1, savedAt: new Date().toISOString(), state });
}
// Throws with a plain message when the file is not a HarvestDay backup.
export function readBackup(text) {
  let j;
  try { j = JSON.parse(text); } catch { throw new Error('This file is not a HarvestDay backup.'); }
  if (j?.app !== 'HarvestDay' || j.kind !== 'backup' || !Array.isArray(j.state?.fields)) throw new Error('This file is not a HarvestDay backup.');
  if (j.version > 1) throw new Error('This backup was made by a newer HarvestDay. Update the app first.');
  return { state: j.state, savedAt: j.savedAt, farmers: (j.state.farmers || []).length, fields: j.state.fields.filter((f) => !f.example).length };
}

export const daysSince = (iso, today) => (iso ? E.diffDays(today, day(iso)) : null);
export { minIso, maxIso };
