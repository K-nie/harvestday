import * as E from './engine.js';
import { loadWeather, reverseLabel, DEMO_BUILD, NO_WEATHER } from './data.js';
import * as Store from './store.js';
import * as Learn from './learn.js';
import * as Locate from './locate.js';
import * as Places from './places-gh.js';
import { paintField } from './scene.js';
import { BUILD } from './version.js';
import { DEVELOPER, COPYRIGHT_HOLDER, COPYRIGHT_FROM } from './credits.js';
import * as Walk from './photowalk.js';
import * as Photos from './photos.js';
import { createOfficer, OFFICER_ROUTES } from './officer-ui.js';
import * as Crops from './crops.js';
import { createFarm, FARM_ROUTES, ROLES, CROP_ICON, TEAM_ROLES } from './farm-ui.js';
import { createDash } from './dash-ui.js';
import { createGuide } from './guide-ui.js';

export const APP_NAME = 'HarvestDay';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (iso, opts = { day: 'numeric', month: 'short' }) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' });
const fmtRange = (a, b) => `${fmt(a)} – ${fmt(b)}`;
const pct = (x) => `${Math.round(x * 100)}%`;
const localToday = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const an = (w) => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`);

const LOG_TYPES = {
  emergence: ['Seedlings up', 'Most plants broke the soil'],
  leaves: ['Leaf count', 'Leaves with a visible collar'],
  tassel: ['Tassels', 'Tassels on most plants'],
  silk: ['Silks', 'Silks on half the plants'],
  milkline: ['Half milk line', 'Kernels half hard'],
  maturity: ['Black layer', 'Dark line at kernel base'],
  harvest: ['Harvested', 'The day you harvested'],
  note: ['Note', 'Anything else'],
  photo: ['Photo', ''],
  drycard: ['Grain dry test', 'DryCard or salt test'],
};

let state = await Store.init();
const ctx = { siteBias: null, wx: null, est: null, cest: null, risk: null, harvest: null, advice: null, error: null, errorCode: null, loading: false, chat: [] };

function active() { return state.fields.find((f) => f.id === state.activeId) || state.fields[0] || null; }
const saveFailed = () => toast('Could not save on this phone. Storage may be full.');
function persist() { if (!Store.save(state, saveFailed)) saveFailed(); }
// With no role chosen yet the app opens on the role, crop and field screen.
function homeRoute() {
  if (officer.on()) return 'farms';
  const r = state.role;
  if (!r || r === 'agent') return 'start';
  return ROLES[r].home;
}
const route = () => location.hash.slice(1) || homeRoute();
const team = () => TEAM_ROLES.includes(state.role);

// ---------- computing ----------
async function refresh({ force = false } = {}) {
  const f = active();
  if (!f) { render(); return; }
  ctx.loading = true; ctx.error = null; ctx.errorCode = null; render();
  // made-up weather only ever for the example field or the test build
  try { ctx.wx = await loadWeather(f, { force, shared: officer.on(), allowSimulated: !!f.example || DEMO_BUILD() }); compute(); }
  catch (e) {
    ctx.error = e.message; ctx.errorCode = e.code || null;
    // a field moved or re-dated offline must not keep the dates of the old weather
    if (e.code === NO_WEATHER) { ctx.wx = null; ctx.est = null; }
  }
  ctx.loading = false;
  render();
}

function compute() {
  const f = active();
  if (!f || !ctx.wx) return;
  // the phone's date, not the date the weather was fetched: an old offline cache must not freeze the season
  const today = localToday();
  ctx.cest = null;
  if (!Crops.isMaize(f)) {
    // other crops: the shared crop estimator; maize-only parts (risk, advice, learning) stay empty
    try { ctx.est = null; ctx.cest = Crops.estimateCrop({ field: f, logs: f.logs, daily: ctx.wx.daily, today }); ctx.error = null; farm.afterCompute(f, ctx); }
    catch (e) { ctx.cest = null; ctx.error = e.message; }
    ctx.advice = null;
    return;
  }
  const logs = f.logs.filter((l) => ['emergence', 'leaves', 'tassel', 'silk', 'milkline', 'maturity'].includes(l.type));
  try {
    const run = { logs, daily: ctx.wx.daily, today, awc: ctx.wx.soil?.awc ?? 140, gridElev: ctx.wx.elevation ?? null, basis: ctx.wx.basis || 'era5' };
    // learn this season's warmth correction first (without neighbours), then start from what nearby seasons showed
    if (!f.example) {
      const before = JSON.stringify(state.siteRecords || []);
      try { state.siteRecords = Learn.learnSeason(f, state.siteRecords, run); } catch { /* learning is a bonus, never block the estimate */ }
      if (JSON.stringify(state.siteRecords) !== before) persist();
    }
    ctx.siteBias = f.example ? null : Learn.siteBiasFor(f, state.siteRecords);
    ctx.est = E.estimate({ field: ctx.siteBias ? { ...f, siteBias: ctx.siteBias } : f, ...run });
    ctx.risk = E.floweringRisk(ctx.est, { awc: ctx.wx.soil?.awc });
    ctx.harvest = E.harvestWindow(ctx.est);
    ctx.error = null;
    officer.afterCompute(f, ctx);
    farm.afterCompute(f, ctx);
  } catch (e) { ctx.est = null; ctx.error = e.message; }
  ctx.advice = null;
}
function advice() {
  if (!ctx.advice && ctx.wx) ctx.advice = E.plantingAdvice({ daily: ctx.wx.daily, fromIso: localToday(), awc: ctx.wx.soil?.awc, lat: +active()?.lat, offset: E.siteOffsetPrior(ctx.siteBias ? { ...active(), siteBias: ctx.siteBias } : (active() || {}), ctx.wx.elevation ?? null, ctx.wx.basis || 'era5') });
  return ctx.advice;
}

// ---------- render ----------
let sceneKey = '';
function paintScene(f, short) {
  const el = $('#scene');
  el.classList.toggle('short', !!short);
  const photo = f ? f.cover || [...f.logs].reverse().find((l) => l.photo)?.photo : null;
  const key = photo ? `p:${photo.length}:${photo.slice(-24)}:${f.id}` : `s:${Math.round(innerWidth / 50)}`;
  if (key === sceneKey) return;
  sceneKey = key;
  el.innerHTML = '';
  if (photo) { const img = new Image(); img.src = photo; img.alt = ''; el.append(img); return; }
  el.append(paintField(Math.min(innerWidth, 640), 560, { dpr: Math.min(2, devicePixelRatio || 1) }));
}

const FARMER_NAV = document.querySelector('.tabs').innerHTML;
function render() {
  const r = route();
  const off = officer.on();
  const nav = document.querySelector('.tabs');
  const mode = off ? 'officer' : team() ? state.role : 'farmer';
  if (nav.dataset.mode !== mode) { nav.innerHTML = off ? officer.navHtml() : farm.navHtml(state.role, FARMER_NAV) || FARMER_NAV; nav.dataset.mode = mode; }
  nav.hidden = r === 'start';
  paintRoleChip();
  const tab = off && !OFFICER_ROUTES.includes(r) ? 'farms' : r === 'photos' ? 'log' : r;
  nav.querySelectorAll('a').forEach((a) => {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  if (off && OFFICER_ROUTES.includes(r)) {
    const o = state.officer;
    $('#fs-name').textContent = o.name || 'Extension officer';
    $('#field-switch').setAttribute('aria-label', `Officer: ${o.name || ''}. Officer details`);
    $('#place').textContent = [o.area, o.district].filter(Boolean).join(', ') || 'Extension officer';
    paintScene(null, true);
    officer.renderRoute(r);
    return;
  }
  if (FARM_ROUTES.includes(r) && !off) {
    $('#fs-name').textContent = r === 'start' ? 'Choose your role' : r === 'board' && state.crop && state.crop !== 'all' ? `${Crops.CROPS[state.crop].label} plots` : (state.farm?.name || 'All plots');
    $('#field-switch').setAttribute('aria-label', 'Choose a field or plot');
    $('#place').textContent = r === 'start' ? 'Welcome' : `${state.fields.filter((x) => !x.example).length} plots`;
    paintScene(null, true);
    const v = $('#view');
    const views = {
      start: [farm.viewStart, farm.bindStart], board: [() => farm.viewBoard(), farm.bindBoard],
      today: [dash.viewToday, dash.bindToday], dash: [dash.viewDash, dash.bindDash], team: [dash.viewTeam, dash.bindTeam],
      money: [dash.viewMoney, dash.bindMoney], more: [dash.viewMore, dash.bindMore], record: [dash.viewRecord, dash.bindRecord], week: [dash.viewWeek, dash.bindWeek],
    };
    // screens that belong to another role send you to your own home
    const allowed = { manager: ['dash', 'board', 'team', 'money', 'more', 'record'], supervisor: ['today', 'board', 'team', 'record'], worker: ['today', 'record', 'week'] }[state.role];
    if (r !== 'start' && (!allowed || !allowed.includes(r))) { location.replace(`#${state.role && ROLES[state.role] ? ROLES[state.role].home : 'start'}`); return; }
    const [view, bind] = views[r];
    v.innerHTML = r === 'start' ? view() : `${notices()}${view()}`;
    bindCommon(null);
    bind(v);
    return;
  }
  const f = active();
  const fa = off ? officer.farmerOf(f) : null;
  $('#fs-name').textContent = f ? (fa ? `${fa.name}: ${f.name.trim() || 'field'}` : (f.name.trim() || 'My field')) : 'Add a field';
  $('#field-switch').setAttribute('aria-label', f ? `Field: ${f.name}. Choose or add a field` : 'Add a field');
  $('#place').textContent = f ? (f.place || reverseLabel(f.lat, f.lon)) : 'No field yet';
  paintScene(f, r !== 'home');
  const v = $('#view');
  if (!f || (off && f.example && !state.fields.some((x) => !x.example))) { if (off) { location.hash = '#farms'; return; } location.hash = '#start'; return; }
  const views = { home: viewHome, log: viewLog, plan: viewPlan, ask: viewAsk, photos: Walk.viewPhotos, guide: (x) => guideUI.viewGuide(x) };
  if (!Crops.isMaize(f) && r === 'photos') { location.hash = '#log'; return; }
  const farmerHome = !off && !team() && (r === 'home' || !views[r]) && !f.example;
  let body = (views[r] || viewHome)(f);
  if (farmerHome) body = `${dash.farmerTop(f)}${body.replace('<!--farmer-mid-->', dash.farmerMid(f))}${dash.farmerBottom(f)}`;
  v.innerHTML = `<div class="wrap">${off ? officer.fieldBar(f) : ''}${notices()}${body}</div>`;
  $('#view').dataset.crop = Crops.cropOf(f);
  bindCommon(f);
  if (off) officer.bindFieldBar(f);
  binders[r]?.(f);
  if (farmerHome) dash.bindFarmer(v, f);
}

function paintRoleChip() {
  const b = $('#role-switch');
  if (!b) return;
  const r = officer.on() ? 'agent' : state.role;
  b.hidden = !r || route() === 'start';
  b.textContent = r ? ROLES[r].label : '';
  b.setAttribute('aria-label', r ? `Role: ${ROLES[r].label}. Change role, crop or field` : 'Choose your role');
}

function ago(t) {
  const m = Math.round((Date.now() - t) / 6e4);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

function notices() {
  const out = [];
  const f = active();
  if (ctx.wx?.simulated) out.push(['alert', `<span class="tag">Demo</span><span>Simulated weather: the weather services could not be reached.</span><button class="btn sm" data-act="retry">Try again</button>`]);
  else if (ctx.wx && (!navigator.onLine || ctx.wx.offline)) out.push(['alert', `<span class="tag">Offline</span><span>Using weather saved ${ago(ctx.wx.fetchedAt)}.</span>`]);
  if (f?.example) out.push(['', `<span><b>This is an example field.</b></span><button class="btn sm lime" data-act="new-field">Add my field</button>`]);
  for (const w of ctx.wx?.warnings || []) out.push(['', `<span>${esc(w)}</span>`]);
  return out.map(([cls, n]) => `<div class="notice glass ${cls}">${n}</div>`).join('');
}

const I = {
  chev: '<svg class="ico" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
  sprout: '<svg viewBox="0 0 24 24"><path d="M12 21V11"/><path d="M12 14c-3.5 0-6-2.2-6.5-6 3.6.2 6 2 6.5 6zM12 11c.4-3.6 3-5.6 6.5-6-.4 3.8-3 6-6.5 6z"/></svg>',
  heat: '<svg viewBox="0 0 24 24"><path d="M10 4a2 2 0 014 0v9.5a4 4 0 11-4 0z"/><path d="M12 9v7"/></svg>',
  drop: '<svg viewBox="0 0 24 24"><path d="M12 3c3.5 4.6 6 7.8 6 11a6 6 0 01-12 0c0-3.2 2.5-6.4 6-11z"/></svg>',
  basket: '<svg viewBox="0 0 24 24"><path d="M4 10h16l-1.6 9a1 1 0 01-1 .8H6.6a1 1 0 01-1-.8z"/><path d="M8 10l4-6 4 6"/></svg>',
  ruler: '<svg viewBox="0 0 24 24"><path d="M4 16L16 4l4 4L8 20z"/><path d="M8 12l2 2M11 9l2 2M14 6l2 2"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  cam: '<svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-6-5.6-6-11a6 6 0 0112 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/></svg>',
  rain: '<svg viewBox="0 0 24 24"><path d="M7 15a4 4 0 01.5-8 5 5 0 019.5 1.5A3.5 3.5 0 0117 15"/><path d="M9 18l-1 2M13 18l-1 2M17 18l-1 2"/></svg>',
};

// ---------- drawings ----------
function plantSVG(stage) {
  const code = stage.code, repro = code.startsWith('R'), vt = code === 'VT' || repro;
  const dry = code === 'R5' || code === 'R6';
  const leaves = repro || vt ? 8 : Math.max(1, Math.min(8, Math.ceil((stage.leaves || 1) / 2)));
  const top = 50 - 40 * (repro || vt ? 1 : Math.min(1, 0.25 + 0.75 * (stage.pct / 0.48)));
  const fill = dry ? '#d7c48a' : '#9be08a';
  let p = '';
  for (let i = 0; i < leaves; i++) {
    const y = 50 - (50 - top) * ((i + 1) / (leaves + 1.3)), d = i % 2 ? 1 : -1, L = 15;
    p += `<path d="M20 ${y.toFixed(1)} q ${d * L * 0.5} ${-L * 0.42} ${d * L} ${L * 0.05} q ${-d * L * 0.5} ${-L * 0.1} ${-d * L} ${L * 0.24}z" fill="${fill}"/>`;
  }
  const tassel = vt ? `<path d="M20 ${top} v-6 M20 ${top - 2} l-4 -4 M20 ${top - 2} l4 -4" stroke="#f3c74a" stroke-width="1.6" stroke-linecap="round" fill="none"/>` : '';
  const cob = repro ? `<ellipse cx="24" cy="${(50 + top) / 2}" rx="2.6" ry="6.5" transform="rotate(14 24 ${(50 + top) / 2})" fill="#f3c74a"/>` : '';
  return `<svg class="plant" viewBox="0 0 40 54" aria-hidden="true"><path d="M20 52 V ${top}" stroke="${fill}" stroke-width="2" stroke-linecap="round"/>${p}${cob}${tassel}<path d="M4 52.5h32" stroke="rgb(255 255 255 / .35)" stroke-width="1"/></svg>`;
}

function ruler(est, harvest) {
  const W = 360, x0 = 4, x1 = W - 4, yB = 36, hB = 10;
  const end = Math.max(E.diffDays(harvest.end, est.sowing), est.todayIdx) + 3;
  const x = (d) => x0 + ((x1 - x0) * Math.max(0, Math.min(end, d))) / end;
  const sd = (iso) => E.diffDays(iso, est.sowing);
  const t = est.todayIdx;
  const seg = (a, b, color, extra = '') => `<rect x="${x(a).toFixed(1)}" y="${yB}" width="${Math.max(3, x(b) - x(a)).toFixed(1)}" height="${hB}" rx="5" fill="${color}" ${extra}/>`;
  let ticks = '';
  const m0 = new Date(est.sowing + 'T00:00:00Z');
  for (let m = 1; m < 14; m++) {
    const iso = new Date(Date.UTC(m0.getUTCFullYear(), m0.getUTCMonth() + m, 1)).toISOString().slice(0, 10);
    const d = sd(iso);
    if (d <= 0 || d >= end) continue;
    ticks += `<text x="${x(d).toFixed(1)}" y="${yB + hB + 22}" text-anchor="middle">${fmt(iso, { month: 'short' })}</text>`;
  }
  const near = (d) => t >= 0 && Math.abs(x(d) - x(t)) < 72;
  const lab = (d, txt) => (near(d) ? '' : `<text class="strong" x="${Math.min(x1 - 38, Math.max(x0 + 38, x(d))).toFixed(1)}" y="${yB - 11}" text-anchor="middle">${txt}</text>`);
  const p10 = x(est.mat.p10), p90 = x(est.mat.p90);
  return `<svg class="ruler" viewBox="0 0 ${W} 112" role="img" aria-label="Season from sowing to harvest">
    <rect x="${x0}" y="${yB}" width="${x1 - x0}" height="${hB}" rx="5" fill="rgb(255 255 255 / .12)"/>
    ${seg(0, est.silk.p10, '#7cc46a')}
    ${seg(est.silk.p10, est.silk.p90, '#c6f36b')}
    ${seg(est.silk.p90, est.mat.p50, '#f3c74a')}
    ${seg(est.mat.p50, sd(harvest.end), 'rgb(243 199 74 / .35)')}
    ${ticks}
    ${lab(est.silk.p50, 'Flowering')}
    ${Math.abs(x(sd(harvest.start) + 8) - x(est.silk.p50)) > 80 ? lab(sd(harvest.start) + 8, 'Harvest') : ''}
    ${t >= 0 ? `<circle cx="${x(t).toFixed(1)}" cy="${yB + hB / 2}" r="8" fill="#f1f6ec"/><circle cx="${x(t).toFixed(1)}" cy="${yB + hB / 2}" r="3.5" fill="#0e2216"/><text class="strong" x="${Math.min(x1 - 26, Math.max(x0 + 26, x(t))).toFixed(1)}" y="${yB - 11}" text-anchor="middle">Today</text>` : ''}
    <rect x="${p10.toFixed(1)}" y="80" width="${Math.max(4, p90 - p10).toFixed(1)}" height="8" rx="4" fill="rgb(243 199 74 / .3)"/>
    <circle cx="${x(est.mat.p50).toFixed(1)}" cy="84" r="5.5" fill="#f3c74a"/>
    <text x="${Math.min(x1 - 100, Math.max(x0 + 100, (p10 + p90) / 2)).toFixed(1)}" y="108" text-anchor="middle">Grain fully formed</text>
  </svg>
  <div class="key"><span><i style="background:#7cc46a"></i>Growing</span><span><i style="background:#c6f36b"></i>Flowering</span><span><i style="background:#f3c74a"></i>Filling grain</span><span><i style="background:rgb(243 199 74 / .35)"></i>Drying</span></div>`;
}

function rainChart(h) {
  if (!h.days.length) return '';
  const W = 360, n = h.days.length, bw = W / n, base = 62, top = 6;
  const bestSet = h.best ? [h.best.from, E.addDays(h.best.from, 1), h.best.to] : [];
  const bars = h.days.map((d, i) => {
    const hh = Math.max(3, d.pRain * (base - top));
    const best = bestSet.includes(d.date);
    const bwid = Math.max(2, bw - 2.5);
    return `<rect x="${(i * bw + 1.2).toFixed(1)}" y="${(base - hh).toFixed(1)}" width="${bwid.toFixed(1)}" height="${hh.toFixed(1)}" rx="${Math.min(3, bwid / 2).toFixed(1)}" fill="${best ? '#c6f36b' : 'rgb(140 200 255 / .75)'}"><title>${fmt(d.date)}: ${pct(d.pRain)} chance of rain</title></rect>`;
  }).join('');
  let labels = '';
  const step = n > 28 ? 14 : 7;
  for (let i = 0; i < n; i += step) if (i * bw < W - 56) labels += `<text x="${(i * bw).toFixed(1)}" y="${base + 20}">${fmt(h.days[i].date)}</text>`;
  return `<svg class="rainchart" viewBox="0 0 ${W} ${base + 24}" role="img" aria-label="Chance of rain on each day of the harvest window">${bars}${labels}</svg>
  <div class="key"><span><i style="background:rgb(140 200 255 / .75)"></i>Chance of rain</span><span><i style="background:#c6f36b"></i>Driest 3 days</span></div>`;
}

function forecastTemps(est, risk) {
  const days = est.known, out = [];
  for (let i = Math.max(0, est.todayIdx + 1); i <= est.lastKnown && out.length < 7; i++) {
    const d = days[i]; if (!d || d.src !== 'fcst') continue;
    const iso = E.addDays(est.sowing, i);
    const fl = iso >= risk.window.start && iso <= risk.window.end;
    out.push(`<div class="${d.tmax >= E.HEAT_T ? 'hot' : ''} ${fl ? 'fl' : ''}"><small>${fmt(iso, { day: 'numeric' })}</small>${Math.round(d.tmax)}°</div>`);
  }
  return out.length ? `<div class="temps" aria-label="Forecast highest temperature for each day">${out.join('')}</div>` : '';
}

// ---------- what to record next ----------
// Chosen from the estimated stage, so a farmer is never asked to recall a date
// from weeks ago (emergence is only suggested in the first 3 weeks).
function nextRecord(f, est = ctx.est) {
  const has = (t) => f.logs.some((l) => l.type === t);
  if (has('maturity')) return 'harvest';
  if (has('milkline')) return 'maturity';
  const flowered = has('silk') || has('tassel');
  const code = est?.stage?.code || '';
  const rNum = code.startsWith('R') ? +code.slice(1) : 0;
  if (!est) return !has('emergence') ? 'emergence' : !flowered ? 'leaves' : 'milkline';
  if (rNum >= 4) return 'milkline';
  if (code === 'VT' || rNum >= 1) return flowered ? 'milkline' : 'silk';
  if (!has('emergence') && est.todayIdx <= 21) return 'emergence';
  return 'leaves';
}
const NEXT_ROW = {
  emergence: { icon: 'sprout', t: 'Log when seedlings came up', s: 'Starts the crop clock' },
  leaves: { icon: 'ruler', t: 'Count leaves this week', s: 'Narrows your range' },
  silk: { icon: 'sprout', t: 'Watch for silks', s: 'Log the day half the plants show silks. Narrows the date most' },
  milkline: { icon: 'sprout', t: 'Check the kernel milk line', s: 'Log when it is halfway down. Narrows the date most' },
  maturity: { icon: 'sprout', t: 'Watch for the black layer', s: null },
  harvest: { icon: 'basket', t: 'Log your harvest day', s: 'Helps forecasts for farmers nearby' },
};

// ---------- Home ----------
function adviceRows(f) {
  const { est, risk } = ctx;
  const rows = [];
  if (risk.heatDays.length) rows.push({ cls: 'heat', icon: I.heat, t: `Water early on ${fmt(risk.heatDays[0].date)}`, s: `${Math.round(risk.heatDays.reduce((a, d) => Math.max(a, d.tmax), 0))}°C forecast while flowering`, href: '#ask', q: 'Is there a heat risk?' });
  if (risk.droughtDays.length) rows.push({ cls: 'heat', icon: I.drop, t: 'Soil drying at flowering', s: `From ${fmt(risk.droughtDays[0].date)}. Mulch or irrigate`, href: '#ask', q: 'Is there a heat risk?' });
  const nx = NEXT_ROW[nextRecord(f, est)];
  rows.push({ cls: 'lime', icon: I[nx.icon], t: nx.t, s: nx.s ?? `Expected from ${fmt(est.matDates.p10)}`, href: '#log' });
  rows.push({ icon: I.cal, t: 'Plan next season', s: 'Best sowing dates here', href: '#plan' });
  return rows.slice(0, 4).map((r) => `<a class="advice-row ${r.cls || ''}" href="${r.href}" ${r.q ? `data-ask="${esc(r.q)}"` : ''}><span class="circle">${r.icon}</span><span><b>${esc(r.t)}</b><span class="sub">${esc(r.s)}</span></span><span class="chev">${I.chev}</span></a>`).join('');
}

// How sure the date is, as three steps a farmer can climb by logging.
const SURE = {
  Low: { n: 1, word: 'Rough guess', long: 'This is a rough guess from the weather and typical varieties. Each record you log makes it sharper; silks and the milk line help most.' },
  Medium: { n: 2, word: 'Better', long: 'Your records have narrowed the date. Logging silks or the milk line will make it sharper still.' },
  High: { n: 3, word: 'Sure', long: 'Your records from the field pin the date down well.' },
};
function sureSteps(est) {
  const s = SURE[est.confidence] || SURE.Low;
  return `<div class="sure-steps" role="img" aria-label="How sure: ${s.word}, step ${s.n} of 3">${[1, 2, 3].map((i) => `<i class="${i <= s.n ? 'on' : ''}"></i>`).join('')}<span>${s.word}</span></div>`;
}

// Shown instead of dates when there is no weather for the field yet.
function waitingPanel() {
  if (ctx.errorCode === NO_WEATHER) return `<div class="loading"><div class="glass panel waiting" role="status">
    <div class="panel-title">Your field is saved</div>
    <p>${APP_NAME} needs the internet once to get the weather for this field. The dates will appear by themselves when your phone has signal.</p>
    <p class="muted small">You can still log what you see in the field. Nothing is lost.</p>
    <div class="two"><button class="btn lime" data-act="retry">Try again</button><a class="btn" href="#log">Log a record</a></div></div></div>`;
  return `<div class="loading"><div class="glass panel"><div class="panel-title">No estimate yet</div><p class="muted">${esc(ctx.error)}</p><button class="btn lime" data-act="retry">Try again</button></div></div>`;
}

function viewHome(f) {
  if (!Crops.isMaize(f)) {
    if (ctx.loading && !ctx.cest) return `<div class="loading"><div class="glass"></div><div class="glass"></div><p class="muted small">Getting the weather for your ${team() ? 'plot' : 'field'}…</p></div>`;
    if (ctx.error && !ctx.cest) return waitingPanel();
    return ctx.cest ? farm.cropHome(f, ctx.cest, ctx.wx) : '';
  }
  if (ctx.loading && !ctx.est) return `<div class="loading"><div class="glass"></div><div class="glass"></div><p class="muted small">Getting the weather for your field…</p></div>`;
  if (ctx.error && !ctx.est) return waitingPanel();
  const { est, risk, harvest } = ctx;
  if (!est) return '';
  const planned = est.todayIdx < 0;
  const harvested = f.logs.some((l) => l.type === 'harvest');
  // One date leads: when the grain should be dry enough to harvest. The maturity
  // (black layer) ranges are one tap away under "How sure is this?".
  const [d, mon] = fmt(harvest.mid).split(' ');
  const nx = nextRecord(f, est);
  const sharper = { emergence: 'Log when the seedlings came up to make it sharper.', leaves: 'Count leaves to make it sharper.', silk: 'Log silks to make it sharper.', milkline: 'Log the milk line to make it sharper.' }[nx] || '';
  return `
  <section class="hero">
    <div>
      <div class="hero-label">${f.example ? '<span class="tag">Example</span>' : ''}${harvested ? 'Harvested' : 'Harvest from about'}</div>
      <div class="big">${d}<small>${mon}</small></div>
    </div>
    <div class="glass stage-tile">
      <div style="display:flex;justify-content:space-between;align-items:end">${plantSVG(est.stage)}<span class="code">${esc(est.stage.code)}</span></div>
      <div class="name">${esc(est.stage.name)}</div>
      <div class="pills"><span class="pill">${planned ? 'Not sown yet' : `Day ${est.todayIdx} since sowing`}</span></div>
    </div>
  </section>
  <div class="hero-sub">
    <p class="hero-range">Could be <b>${harvest.spread} days</b> earlier or later. ${sharper}</p>
    ${sureSteps(est)}
  </div>
  <details class="glass sure" id="sure">
    <summary>How sure is this?</summary>
    <div class="sure-body">
      <p>${esc(SURE[est.confidence]?.long || '')}</p>
      <dl>
        <dt>Grain fully formed (black layer)</dt><dd>Likely ${fmtRange(est.matDates.p10, est.matDates.p90)}${est.matLater ? ' or later' : ''}. Almost certainly ${fmtRange(est.mat98Dates.from, est.mat98Dates.to)}${est.mat98Later ? ' or later' : ''}.</dd>
        <dt>Dry enough to harvest</dt><dd>${fmtRange(harvest.start, harvest.end)}, about ${harvest.dryDownDays} days after the black layer.</dd>
      </dl>
      <p class="small muted">"Likely" holds 8 in 10 outcomes. "Almost certainly" held the true date 98 times in 100 in tests.</p>
    </div>
  </details>
  <!--farmer-mid-->
  <div class="stack">
    <section class="glass panel" aria-labelledby="adv">
      <div class="panel-head"><div class="panel-title" id="adv">Today on your field</div><span class="pill">${fmt(est.today, { weekday: 'short', day: 'numeric', month: 'short' })}</span></div>
      <div class="advice">${adviceRows(f)}</div>
    </section>

    <section class="glass panel" aria-labelledby="ssn">
      <div class="panel-head"><div class="panel-title" id="ssn">Season</div><span class="pill">${f.variety ? esc(f.variety) : f.cls in E.CLASSES ? `${E.CLASSES[f.cls].label} variety` : 'Variety unknown'}</span></div>
      ${ruler(est, harvest)}
      <p class="why">${esc(est.reason)}</p>
      ${est.warnings.filter((w) => w.code !== 'log').map((w) => `<p class="why small" role="note">${esc(w.msg)}</p>`).join('')}
    </section>

    ${alertPanel(risk, est)}

    <section class="glass panel" aria-labelledby="hv">
      <div class="harvest-top"><div class="panel-title" id="hv">Harvest window</div></div>
      <div class="big2">${fmt(harvest.start)} <small>to ${fmt(harvest.end)}</small></div>
      ${rainChart(harvest)}
      <p class="why">Allows about ${harvest.dryDownDays} days for the grain to dry in the field. ${harvest.best?.fcst ? 'Rain chances come from the forecast.' : 'Rain chances come from past years until the forecast reaches harvest.'}</p>
      <button class="linkbtn" data-act="sms">Copy as SMS reminder</button>
    </section>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <a class="btn lime" href="#photos">${I.cam}Photo walk</a>
      <a class="btn" href="#log">${I.sprout}Log a record</a>
    </div>
    ${f.example ? '' : '<a class="btn" href="#guide">Maize guide: programme, pests, harvest</a>'}
  </div>
  <footer class="src">Weather: ${esc((ctx.wx.sources || []).join(', '))}. Soil: ${esc(ctx.wx.soil?.src || '')}${ctx.wx.soil?.awc ? `, about ${ctx.wx.soil.awc} mm of water per metre` : ''}. After the forecast, the season is run with each of the last ${est.nYears} years.${ctx.siteBias ? ` Warmth correction learnt from ${ctx.siteBias.n === 1 ? 'one earlier season' : `${ctx.siteBias.n} earlier seasons`} on this phone within 40 km.` : ''}<br><button class="linkbtn src-more" data-act="about">How this works</button></footer>`;
}

function alertPanel(risk, est) {
  if (risk.past) return `<section class="glass panel"><div class="panel-title">Flowering is over</div><p class="why">Heat and drought at flowering are no longer a risk this season.</p></section>`;
  const temps = risk.inForecast ? forecastTemps(est, risk) : '';
  if (risk.heatDays.length) {
    const hottest = risk.heatDays.reduce((a, d) => (d.tmax > a.tmax ? d : a));
    const n = risk.heatDays.length;
    return `<section class="glass panel heat" role="alert">
      <div class="panel-head"><div class="panel-title">Heat alert at flowering</div><span class="circle" style="background:var(--heat-bg);border:0;color:#fff">${I.heat}</span></div>
      <div class="big2">${Math.round(hottest.tmax)}°C <small>on ${fmt(hottest.date)}</small></div>
      <p>${n} day${n > 1 ? 's' : ''} at ${E.HEAT_T}°C or hotter from ${fmt(risk.heatDays[0].date)}, while your maize flowers. Heat now can stop kernels from forming. If you can, water early in the morning.</p>
      ${temps}<p class="small muted">Forecast highs. Outlined days fall in the flowering window.</p>
    </section>`;
  }
  if (risk.droughtDays.length) {
    return `<section class="glass panel heat" role="alert"><div class="panel-title">Soil drying at flowering</div>
      <p>From ${fmt(risk.droughtDays[0].date)} the water balance for your soil shows the crop short of water while it flowers. Mulch, or irrigate if you can.</p>${temps}</section>`;
  }
  const hc = Math.round(risk.heatChance * 100), dc = Math.round(risk.droughtChance * 100);
  return `<section class="glass panel">
    <div class="panel-head"><div class="panel-title">Flowering ${fmtRange(risk.window.start, risk.window.end)}</div><span class="circle">${I.rain}</span></div>
    <p class="why">${risk.inForecast ? 'No heat or drought in the forecast. ' : 'Too far ahead for the forecast. '}In the last ${risk.nYears} years, ${hc}% had 2 or more days at ${E.HEAT_T}°C in this window and ${dc}% ran short of water.</p>
    ${temps}
  </section>`;
}

// ---------- Log ----------
const HELP = {
  emergence: 'The day most seedlings broke through the soil.',
  leaves: 'Count the leaves with a visible collar, where the leaf meets the stem, on 5 plants. Include the dead lower leaves (look for their scars). Enter the average.',
  tassel: 'The day you first see tassels on most plants.',
  silk: 'The day silks show on about half the plants. This record narrows the range the most.',
  milkline: 'Break a cob in the middle and look at the kernels from the side. Log the day the line between the hard yellow top and the milky base is halfway down. Black layer usually follows about two weeks later.',
  maturity: 'Break a cob. Kernels at the base show a dark line (the black layer) when the grain is fully formed.',
  harvest: 'The day you harvested. It improves forecasts for other farmers nearby.',
  note: '',
};
function viewLog(f) {
  const today = localToday();
  if (!Crops.isMaize(f)) {
    const P = Crops.profileOf(f);
    const logs = [...f.logs].sort((a, b) => b.date.localeCompare(a.date));
    return `<div class="page-head"><h1>Record</h1><p class="muted">${esc(P.label)} stages narrow the dates. Work done keeps every manager up to date.</p></div>
    <div class="stack">
      ${farm.workPanel(f)}
      <section class="glass panel"><div class="panel-title">Crop stage</div>${farm.cropLogForm(f, today)}</section>
      <section class="glass panel"><div class="panel-title">Stage records</div>
        ${logs.length ? `<ul class="records">${logs.map((l) => `<li><div class="d"><b>${fmt(l.date, { day: 'numeric' })}</b><small>${fmt(l.date, { month: 'short' })}</small></div><div><b style="font-weight:500">${esc(P.logs[l.type]?.[0] || LOG_TYPES[l.type]?.[0] || l.type)}</b>${l.note ? `<div class="small muted">${esc(l.note)}</div>` : ''}</div><button class="x" data-del="${l.id}" aria-label="Delete record from ${fmt(l.date)}">✕</button></li>`).join('')}</ul>` : '<p class="muted">No stage records yet.</p>'}
      </section>
    </div>`;
  }
  const logs = [...f.logs].sort((a, b) => b.date.localeCompare(a.date));
  const next = forcedLogType || nextRecord(f);
  forcedLogType = null;
  return `${team() ? `<div class="stack">${farm.workPanel(f)}</div>` : ''}<div class="page-head"><h1>Log what you see</h1><p class="muted">Each record narrows the maturity range. Most useful next: <b style="color:var(--ink);font-weight:500">${LOG_TYPES[next][0].toLowerCase()}</b>.</p></div>
  <div class="stack">
    <section class="glass panel">
      <form id="log-form">
        <fieldset><legend>What did you see?</legend>
          <div class="tiles">${['emergence', 'leaves', 'tassel', 'silk', 'milkline', 'maturity', 'harvest'].map((t) => `<label><input type="radio" name="type" value="${t}" ${t === next ? 'checked' : ''}><b>${LOG_TYPES[t][0]}</b><small>${LOG_TYPES[t][1]}</small></label>`).join('')}</div>
        </fieldset>
        <p class="muted small" id="log-help"></p>
        <div class="two">
          <label class="field" for="log-date"><span>Date</span><input type="date" id="log-date" name="date" value="${today}" max="${today}" min="${f.sowing}" required></label>
          <label class="field" for="log-value" id="log-value-wrap"><span>Leaves</span><input type="number" id="log-value" name="value" min="1" max="25" step="1" inputmode="numeric" placeholder="8"></label>
        </div>
        <label class="field" for="log-note"><span>Note <span class="hint">optional</span></span><input id="log-note" name="note" maxlength="140"></label>
        <button class="btn lime" type="submit">Save record</button>
      </form>
    </section>
    <section class="glass panel">
      <div class="panel-head"><div class="panel-title">Records</div><a class="btn sm" href="#photos">${I.cam}Photo walk</a></div>
      ${logs.length ? `<ul class="records">${logs.map((l) => `<li><div class="d"><b>${fmt(l.date, { day: 'numeric' })}</b><small>${fmt(l.date, { month: 'short' })}</small></div><div><b style="font-weight:500">${esc(LOG_TYPES[l.type]?.[0] || l.type)}${l.type === 'leaves' ? `: ${esc(l.value)} leaves` : l.type === 'drycard' ? `: ${l.value === 'dry' ? 'dry enough to store' : 'not dry yet'}` : ''}</b>${l.note ? `<div class="small muted">${esc(l.note)}</div>` : ''}${l.photo ? `<img src="${l.photo}" alt="Field photo">` : ''}</div><button class="x" data-del="${l.id}" aria-label="Delete ${esc(LOG_TYPES[l.type]?.[0] || 'record')} record from ${fmt(l.date)}">✕</button></li>`).join('')}</ul>` : '<p class="muted">No records yet.</p>'}
      <p class="small muted">Photo walk photos stay on this phone. Your latest whole-plant photo becomes the background of your field screen. Reading the growth stage from photos comes later.</p>
    </section>
    ${team() ? '' : farm.workPanel(f)}
  </div>`;
}

// ---------- Plan ----------
function viewPlan(f) {
  if (!Crops.isMaize(f)) return farm.cropPlan(f, ctx.cest);
  if (!ctx.wx) return ctx.error && !ctx.loading ? waitingPanel() : `<div class="loading"><div class="glass"></div></div>`;
  let a;
  try { a = advice(); } catch (e) { return `<div class="page-head"><p>Could not work out planting advice: ${esc(e.message)}</p></div>`; }
  if (!a?.best) return `<div class="page-head"><p>Not enough weather history at this location for planting advice.</p></div>`;
  const b = a.best;
  const dot = (s) => `background: color-mix(in srgb, #c6f36b ${Math.round(8 + 92 * s)}%, rgb(255 255 255 / .08)); color: ${s > 0.45 ? 'var(--lime-ink)' : 'var(--ink-2)'}`;
  const issues = [];
  if (b.establish < 0.9) issues.push(`weak rain at sowing in ${pct(1 - b.establish)} of years`);
  if (b.heat > 0) issues.push(`heat at flowering in ${pct(b.heat)}`);
  if (b.dryFlower > 0) issues.push(`dry soil at flowering in ${pct(b.dryFlower)}`);
  if (b.dryFill > 0) issues.push(`rain ending during grain fill in ${pct(b.dryFill)}`);
  return `<div class="page-head"><h1>Plan next season</h1><p class="muted">Tested against ${b.n} past seasons at ${esc(f.place || 'this location')}.</p></div>
  <div class="stack">
    <section class="glass panel">
      <div class="panel-head"><span class="pill lime">Best option</span><span class="pill">${pct(b.success)} of seasons good</span></div>
      <p class="verdict-big">Sow ${an(E.CLASSES[b.cls].label.toLowerCase())} variety around <b>${fmt(b.sow)}</b></p>
      <p class="why">${b.success < 0.3 ? 'No date in the next 12 months worked well in most past seasons here; this was the best. ' : ''}It matures in about ${b.days} days.${issues.length ? ` Watch for ${issues.join(', ')}.` : ''}</p>
    </section>
    <section class="glass panel">
      <div class="panel-title">Good seasons by sowing date</div>
      <div class="dots" style="--cols:${a.classes.length}" role="table" aria-label="Share of past seasons without a major setback">
        <span></span>${a.classes.map((c) => `<span class="h">${E.CLASSES[c].label}</span>`).join('')}
        ${a.rows.map((r) => `<span class="rl">${fmt(r.sow)}</span>${a.classes.map((c) => { const cell = r.cells[c]; if (!cell) return '<span class="dot">–</span>'; const best = r.sow === b.sow && c === b.cls; return `<span class="dot ${best ? 'best' : ''}" style="${dot(cell.success)}" title="Establishment ${pct(cell.establish)}, heat at flowering ${pct(cell.heat)}, dry flowering ${pct(cell.dryFlower)}, dry grain fill ${pct(cell.dryFill)}; about ${cell.days} days">${Math.round(cell.success * 100)}</span>`; }).join('')}`).join('')}
      </div>
      <div class="legend"><span><i style="${dot(0)}"></i>Few good seasons</span><span><i style="${dot(1)}"></i>Most seasons good</span><span><i style="box-shadow:0 0 0 2px var(--ink)"></i>Best</span></div>
      <p class="small muted">Numbers are the percentage of past seasons with no major setback: under 25 mm of rain in the 2 weeks after sowing or a dry spell over 10 days in the first month; 2 or more days at ${E.HEAT_T}°C around flowering; dry soil at flowering; or rain ending during grain fill.</p>
    </section>
  </div>`;
}

// ---------- Ask ----------
function viewAsk(f) {
  if (f && !Crops.isMaize(f)) return `<div class="page-head"><h1>Ask about your field</h1><p class="muted">Questions and answers are ready for maize. For ${esc(Crops.profileOf(f).label.toLowerCase())}, the field screen shows the dates and jobs.</p></div>`;
  const prompts = ['When will my maize be ready?', 'When should I harvest?', 'Is there a heat risk?', 'Why is the range so wide?', 'What should I log next?', 'When should I plant next season?'];
  return `<div class="page-head"><h1>Ask about your field</h1><p class="muted">Plain answers from your field's forecast. Local languages and voice come later.</p></div>
  <div class="stack">
    <div class="qa" id="chat">${ctx.chat.map((m) => `<div class="qa-q">${esc(m.q)}</div><div class="qa-a glass">${esc(m.a)}</div>`).join('')}</div>
    <div class="prompts">${prompts.map((q) => `<button data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <form class="ask-form" id="ask-form"><input id="ask-input" name="q" autocomplete="off" placeholder="Type a question" aria-label="Your question"><button class="btn lime" type="submit">Ask</button></form>
  </div>`;
}

// ---------- Welcome / forms ----------
// In officer mode a new field belongs to a farmer (opts.farmerId) and also records its size.
function openFieldForm(existing, { farmerId } = {}) {
  const off = officer.on();
  const owner = off ? (state.farmers || []).find((x) => x.id === (farmerId || existing?.farmerId)) : null;
  const f = existing || { name: owner && !(state.fields.some((x) => x.farmerId === owner.id)) ? 'Main field' : '', lat: '', lon: '', sowing: localToday(), cls: 'unknown', variety: '', crop: !off && state.crop && state.crop !== 'all' ? state.crop : 'maize' };
  const word = team() ? 'plot' : 'field';
  const OTHER_COUNTRIES = E.VARIETIES.filter((v) => !Walk.byName(v.name));
  const known = f.variety === Walk.SAVED_SEED || Walk.GH_VARIETIES.some((v) => v.name === f.variety) || OTHER_COUNTRIES.some((v) => v.name === f.variety);
  let bag = null; // a seed-bag scan waiting to be saved with the field
  openSheet(`<h2>${existing ? `Edit ${word}` : owner ? `Add ${esc(owner.name.split(/\s+/)[0])}'s field` : `Add a ${word}`}</h2>
  ${!existing && owner ? '<p>Stand in the field and tap the green location button.</p>' : ''}
  <form id="field-form">
    ${off ? '' : `<fieldset><legend>Crop</legend><div class="crops in-form">${Crops.CROP_KEYS.map((k) => `<label class="crop"><input type="radio" name="crop" value="${k}" ${Crops.cropOf(f) === k ? 'checked' : ''}>${CROP_ICON[k]}<span>${Crops.CROPS[k].label}</span></label>`).join('')}</div></fieldset>`}
    <fieldset class="where"><legend>Where is the field?</legend>
      <button type="button" class="btn lime gps-big" id="ff-gps">${I.pin}I'm at my field: use my location</button>
      <p class="hint gps-note" id="ff-gps-note" role="status" hidden></p>
      <label class="field" for="ff-find"><span>Or type the nearest town or village</span><input id="ff-find" autocomplete="off" placeholder="For example Ejura" maxlength="40"></label>
      <div class="place-hits" id="ff-hits" role="list" hidden></div>
      <p class="place-picked" id="ff-picked" role="status" ${f.lat !== '' && f.lat != null ? '' : 'hidden'}></p>
      <details class="more" id="ff-hand"><summary>Enter coordinates by hand</summary>
        <p class="hint">For extension officers with a GPS reader or a map.</p>
        <div class="two">
          <label class="field" for="ff-lat"><span>Latitude</span><input id="ff-lat" name="lat" value="${esc(f.lat)}" inputmode="decimal" pattern="-?\\d+(\\.\\d+)?"></label>
          <label class="field" for="ff-lon"><span>Longitude</span><input id="ff-lon" name="lon" value="${esc(f.lon)}" inputmode="decimal" pattern="-?\\d+(\\.\\d+)?"></label>
        </div>
        <label class="field" for="ff-elev"><span>Height above sea level, m <span class="hint" style="text-transform:none;letter-spacing:0">optional</span></span><input id="ff-elev" name="elev" value="${esc(f.elev ?? '')}" inputmode="numeric" pattern="\\d{1,4}" maxlength="4"></label>
        <label class="field" for="ff-place"><span>Place name</span><input id="ff-place" name="place" value="${esc(f.place || '')}" maxlength="40"></label>
      </details>
    </fieldset>
    ${off || team() ? `<label class="field" for="ff-acres"><span>Size in acres <span class="hint" style="text-transform:none;letter-spacing:0">optional</span></span><input id="ff-acres" name="acres" value="${esc(f.acres ?? '')}" inputmode="decimal" pattern="\\d{1,4}(\\.\\d{1,2})?" maxlength="7"></label>` : ''}
    ${team() ? `<label class="field" for="ff-block"><span>Block or area <span class="hint" style="text-transform:none;letter-spacing:0">optional, for supervisors</span></span><input id="ff-block" name="block" value="${esc(f.block ?? '')}" maxlength="30" list="ff-blocks" placeholder="For example North block"><datalist id="ff-blocks">${[...new Set(state.fields.map((x) => x.block).filter(Boolean))].map((b) => `<option>${esc(b)}</option>`).join('')}</datalist></label>` : ''}
    <label class="field" for="ff-sow"><span id="ff-sow-label">Sowing date</span><input type="date" id="ff-sow" name="sowing" value="${esc(f.sowing)}" required><span class="hint" id="ff-sow-hint">A future date gives you a plan.</span></label>
    <div id="ff-other-crop" hidden>
      <label class="field" for="ff-var-free"><span>Variety <span class="hint">optional</span></span><input id="ff-var-free" name="varietyFree" maxlength="40" value="${esc(Crops.isMaize(f) ? '' : f.variety || '')}" autocomplete="off"></label>
      <fieldset><legend>Type</legend><div class="tiles" id="ff-types"></div></fieldset>
    </div>
    <div id="ff-maize">
    <div class="field"><span>Variety</span>
      <button type="button" class="btn" id="ff-scan">${I.cam}Scan the seed bag</button>
      <div class="scan-out" id="ff-scan-out" role="status" hidden></div>
      <select id="ff-var" name="variety" aria-label="Variety">
        <option value="">I don't know</option>
        <option value="${Walk.SAVED_SEED}" ${f.variety === Walk.SAVED_SEED ? 'selected' : ''}>Seed from my own harvest</option>
        <optgroup label="Ghana">${Walk.GH_VARIETIES.map((v) => `<option ${f.variety === v.name ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</optgroup>
        <optgroup label="Other countries">${OTHER_COUNTRIES.map((v) => `<option ${f.variety === v.name ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</optgroup>
        <option value="__other" ${f.variety && !known ? 'selected' : ''}>Other (type it)</option>
      </select>
      <span class="hint" id="ff-var-hint"></span></div>
    <input id="ff-var-other" name="varietyOther" aria-label="Variety name" placeholder="Variety name" value="${esc(f.variety && !known ? f.variety : '')}" maxlength="40" autocomplete="off">
    <div class="chips" id="ff-var-sugg" hidden></div>
    <fieldset><legend>Maturity on the seed bag</legend>
      <div class="tiles five">${[['unknown', 'Not sure'], ['early', 'Early'], ['medium', 'Medium'], ['late', 'Late'], ['verylate', 'V. late']].map(([k, l]) => `<label><input type="radio" name="cls" value="${k}" ${f.cls === k ? 'checked' : ''}><b>${l}</b></label>`).join('')}</div>
    </fieldset>
    </div>
    <label class="field" for="ff-name"><span>${team() ? 'Plot' : 'Field'} name <span class="hint" style="text-transform:none;letter-spacing:0">optional</span></span><input id="ff-name" name="name" value="${esc(f.name)}" maxlength="40" placeholder="${esc(defaultName())}"></label>
    <button class="btn lime" type="submit">${existing ? 'Save changes' : `Add ${word}`}</button>
    ${existing ? `<button type="button" class="btn warn" id="ff-del">Delete this ${word}</button>` : ''}
  </form>`);
  const form = $('#field-form');
  // crops other than maize have their own types and start date; the maize variety list and seed scan are hidden
  const syncCrop = () => {
    const crop = form.crop ? form.crop.value : 'maize';
    const P = Crops.CROPS[crop];
    const maize = crop === 'maize';
    $('#ff-maize').hidden = !maize; $('#ff-other-crop').hidden = maize;
    $('#ff-sow-label').textContent = P.start;
    $('#ff-sow-hint').textContent = P.startHint || 'A future date gives you a plan.';
    if (!maize) {
      const cur = form.querySelector('#ff-types input:checked')?.value || (Crops.cropOf(f) === crop ? f.cls : 'unknown');
      $('#ff-types').innerHTML = [['unknown', 'Not sure'], ...Object.entries(P.classes).map(([k, c]) => [k, c.label])].map(([k, l]) => `<label><input type="radio" name="ctype" value="${k}" ${k === cur || (!P.classes[cur] && k === 'unknown') ? 'checked' : ''}><b>${esc(l)}</b></label>`).join('');
    }
    form.querySelectorAll('#ff-maize input[name=cls]').forEach((i) => { i.disabled = !maize; });
  };
  form.querySelectorAll('input[name=crop]').forEach((r) => r.onchange = syncCrop);
  syncCrop();
  const other = $('#ff-var-other');
  const sugg = $('#ff-var-sugg'), hint = $('#ff-var-hint'), scanOut = $('#ff-scan-out');
  const setCls = (cls) => { if (cls) form.querySelector(`input[name="cls"][value="${cls}"]`).checked = true; };
  const syncOther = () => {
    other.hidden = form.variety.value !== '__other';
    if (other.hidden) sugg.hidden = true;
    const gh = Walk.byName(form.variety.value);
    hint.textContent = gh ? `${Walk.varietyLine(gh)}. To be checked with CSIR.` : form.variety.value === Walk.SAVED_SEED ? 'Saved seed can be a mix, so the range starts wide. Your records narrow it.' : '';
  };
  const pick = (name) => { form.variety.value = name; const v = Walk.byName(name) || E.VARIETIES.find((x) => x.name === name); setCls(v?.cls); syncOther(); };
  form.variety.onchange = () => {
    if (bag && form.variety.value !== bag.variety) bag.variety = null;
    syncOther();
    const v = Walk.byName(form.variety.value) || E.VARIETIES.find((x) => x.name === form.variety.value);
    if (v) setCls(v.cls);
  };
  // typing a name the list doesn't have: offer the closest Ghana varieties
  other.oninput = () => {
    const s = Walk.suggestVarieties(other.value);
    sugg.hidden = !s.length;
    sugg.innerHTML = s.length ? `<span class="hint">Did you mean</span>${s.map((v) => `<button type="button" class="chip" data-v="${esc(v.name)}">${esc(v.name)}</button>`).join('')}` : '';
    sugg.querySelectorAll('[data-v]').forEach((b) => b.onclick = () => pick(b.dataset.v));
  };
  syncOther();
  $('#ff-scan').onclick = async () => {
    const say = (t) => { scanOut.hidden = false; scanOut.innerHTML = `<p>${esc(t)}</p>`; };
    let res;
    try { res = await Walk.scanBag(say); } catch (e) { return say(`Could not use the photo: ${e.message}`); }
    if (!res) return;
    const r = res.reading;
    bag = { blob: res.blob, lot: r.lot, variety: r.variety?.name || null, score: r.score, reader: res.reader, scannedAt: new Date().toISOString(), days: r.maturity.days, group: r.maturity.group };
    const lot = r.lot ? ` Lot ${esc(r.lot)}.` : '';
    if (r.variety) {
      scanOut.innerHTML = `<p>The bag says <b>${esc(r.variety.name)}</b>: ${esc(Walk.varietyLine(r.variety))}.${lot}</p>
        <div class="two"><button type="button" class="btn lime sm" data-use>Use ${esc(r.variety.name)}</button><button type="button" class="btn sm" data-not>Not right</button></div>
        ${r.others.length ? `<div class="chips"><span class="hint">Or</span>${r.others.map((v) => `<button type="button" class="chip" data-v="${esc(v.name)}">${esc(v.name)}</button>`).join('')}</div>` : ''}`;
      scanOut.querySelector('[data-use]').onclick = () => { pick(r.variety.name); bag.variety = r.variety.name; scanOut.innerHTML = `<p>✓ ${esc(r.variety.name)} set from the seed bag.${lot}</p>`; };
      scanOut.querySelector('[data-not]').onclick = () => { form.variety.value = '__other'; syncOther(); other.focus(); scanOut.innerHTML = '<p>Type the name from the bag below.</p>'; };
      scanOut.querySelectorAll('[data-v]').forEach((b) => b.onclick = () => { pick(b.dataset.v); bag.variety = b.dataset.v; });
    } else {
      const why = !res.reader ? 'This phone cannot read text from photos yet.' : res.error ? 'The bag could not be read.' : 'No variety name from the Ghana list was found on the bag.';
      const m = r.maturity;
      scanOut.innerHTML = `<p>${why} Type the name printed on the bag below.${m.group ? ` The bag says <b>${esc(Walk.GROUPS[m.group].label.toLowerCase())}</b>${m.days ? `, about ${m.days} days` : ''}, so the maturity is set to match.` : ''}${lot}</p>
        ${r.text ? `<details class="more"><summary>What was read</summary><pre>${esc(r.text.slice(0, 600))}</pre></details>` : ''}
        <p class="small muted">The photo of the bag is kept with the field.</p>`;
      if (r.cls) setCls(r.cls);
      form.variety.value = '__other'; syncOther(); other.focus();
    }
  };
  // ---- where the field is: GPS, a town from the list, or coordinates by hand ----
  const picked = $('#ff-picked'), hits = $('#ff-hits'), find = $('#ff-find');
  const showPicked = (how) => {
    const lat = +form.lat.value, lon = +form.lon.value;
    if (form.lat.value === '' || form.lon.value === '' || !Number.isFinite(lat) || !Number.isFinite(lon)) { picked.hidden = true; return; }
    const where = form.place.value.trim() || reverseLabel(lat, lon);
    picked.innerHTML = `${I.pin}<span><b>${esc(where)}</b>${how === 'gps' ? '<small>From your phone\'s location</small>' : how === 'town' ? '<small>Town centre. If your field is far from town, use the location button at the field.</small>' : ''}</span>`;
    picked.hidden = false;
  };
  function setPlace(p, how) {
    form.lat.value = p.lat; form.lon.value = p.lon;
    form.elev.value = p.elev ?? '';
    form.place.value = p.place || '';
    showPicked(how);
  }
  showPicked();
  let findSeq = 0;
  const pickHit = (p) => { setPlace({ lat: p.lat, lon: p.lon, elev: p.elev ?? '', place: p.name }, 'town'); find.value = ''; hits.hidden = true; };
  const paintHits = (list, online) => {
    hits.hidden = !list.length && !online;
    hits.innerHTML = list.map((p, i) => `<button type="button" role="listitem" data-hit="${i}">${I.pin}<span><b>${esc(p.name)}</b><small>${esc(p.region || 'Ghana')}</small></span></button>`).join('')
      + (online ? `<p class="hint">${esc(online)}</p>` : '');
    hits.querySelectorAll('[data-hit]').forEach((b) => b.onclick = () => pickHit(list[+b.dataset.hit]));
  };
  find.oninput = () => {
    const q = find.value, seq = ++findSeq;
    const local = Places.searchPlaces(q);
    if (q.trim().length < 3) { paintHits(local); return; }
    paintHits(local, navigator.onLine === false ? (local.length ? '' : 'Not in the list. With internet, more villages can be found; or use the location button at the field.') : 'Looking for more places…');
    clearTimeout(find.t);
    find.t = setTimeout(async () => {
      const more = await Places.searchOnline(q);
      if (seq !== findSeq) return;
      const seen = new Set(local.map((p) => `${p.name}|${p.region}`));
      const all = [...local, ...more.filter((p) => !seen.has(`${p.name}|${p.region}`))].slice(0, 8);
      paintHits(all, all.length ? '' : 'No place found with that name. Check the spelling, or use the location button at the field.');
    }, 350);
  };
  find.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); hits.querySelector('[data-hit]')?.click(); } };
  ['lat', 'lon', 'place'].forEach((n) => form[n].addEventListener('input', () => showPicked('hand')));
  // a hand-typed value that fails its pattern sits in the closed "by hand" section: open it so the message shows
  form.addEventListener('invalid', (e) => { const d = e.target.closest('details'); if (d) d.open = true; }, true);
  $('#ff-gps').onclick = async () => {
    const btn = $('#ff-gps'), note = $('#ff-gps-note');
    const app = !!globalThis.Capacitor?.isNativePlatform?.();
    note.hidden = true;
    if ((await Locate.permissionState()) !== 'granted') { note.textContent = `${APP_NAME} will ask to use your location. It is used only to place this field and is not shared.`; note.hidden = false; }
    btn.textContent = 'Finding your field…'; btn.disabled = true;
    const label = btn.innerHTML;
    try {
      const c = await Locate.getPosition();
      const near = Places.nearestPlace(c.latitude, c.longitude);
      const elev = c.altitude != null && (c.altitudeAccuracy == null || c.altitudeAccuracy < 50) ? Math.round(c.altitude) : '';
      setPlace({ lat: +c.latitude.toFixed(4), lon: +c.longitude.toFixed(4), elev, place: near ? (near.km < 3 ? near.name : `Near ${near.name}`) : '' }, 'gps');
      btn.innerHTML = label; note.hidden = true;
    } catch (e) {
      btn.innerHTML = label;
      note.textContent = Locate.explain(e.code, { app }).replace('type the coordinates below', 'type the nearest town below'); note.hidden = false;
      $('#ff-find').focus();
    } finally { btn.disabled = false; }
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (form.lat.value.trim() === '' || form.lon.value.trim() === '') {
      find.focus();
      return toast('Tell us where the field is: tap the location button at the field, or type the nearest town.');
    }
    const lat = +form.lat.value, lon = +form.lon.value;
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) { $('#ff-hand').open = true; return toast('Latitude must be between -90 and 90, and longitude between -180 and 180.'); }
    const crop = form.crop ? form.crop.value : (existing?.crop || 'maize');
    const maize = crop === 'maize';
    const variety = !maize ? form.varietyFree.value.trim() : form.variety.value === '__other' ? form.varietyOther.value.trim() : form.variety.value;
    const elev = form.elev.value.trim() === '' ? null : Math.round(+form.elev.value);
    if (elev != null && !(elev >= 0 && elev <= 5000)) return toast('Height must be between 0 and 5,000 m.');
    const cls = maize ? form.querySelector('#ff-maize input[name=cls]:checked')?.value || 'unknown' : form.querySelector('#ff-types input:checked')?.value || 'unknown';
    const data = { name: form.name.value.trim() || defaultName(form.place.value.trim()), lat, lon, elev, place: form.place.value.trim(), sowing: form.sowing.value, cls, variety, crop };
    if (form.acres) data.acres = form.acres.value.trim() === '' ? undefined : +form.acres.value;
    if (form.block) data.block = form.block.value.trim() || undefined;
    if (bag && maize) data.seedBag = { variety: bag.variety, lot: bag.lot, matched: bag.variety && bag.variety === variety ? 'scan' : 'typed', score: bag.score, reader: bag.reader, scannedAt: bag.scannedAt };
    let target = existing;
    if (existing) Object.assign(existing, data, { example: false });
    else {
      target = { id: Store.uid(), logs: [], ...data, created: localToday() };
      if (owner) target.farmerId = owner.id;
      state.fields.push(target); state.activeId = target.id;
    }
    if (bag?.blob) Walk.keepBagPhoto(target, bag.blob).then((id) => { if (id && target.seedBag) { target.seedBag.photoId = id; persist(); } });
    persist(); ctx.est = null; ctx.chat = [];
    if (!off && !existing) state.crop = state.crop === 'all' ? 'all' : crop;
    if (team() && !existing) {
      closeSheet().then(() => { location.hash = `#${ROLES[state.role].home}`; render(); toast(`Saved. Working out ${data.name}'s jobs and dates.`); farm.summarizePlots(); });
      return;
    }
    if (off && !existing) {
      closeSheet().then(() => { if (location.hash !== '#farms') location.hash = '#farms'; else render(); toast(`Saved. ${owner ? `${owner.name.split(/\s+/)[0]}'s` : 'The'} forecast is on its way.`); officer.summarizeAll(); });
      return;
    }
    closeSheet().then(() => { if (!off && location.hash && location.hash !== '#home') location.hash = '#home'; refresh(); });
  };
  if (existing) $('#ff-del').onclick = (e) => {
    const b = e.currentTarget;
    if (b.dataset.armed) {
      state.fields = state.fields.filter((x) => x.id !== existing.id);
      Photos.removeField(existing.id).catch(() => { /* nothing stored */ });
      state.activeId = state.fields[0]?.id || null; persist(); ctx.est = null;
      closeSheet().then(() => { if (officer.on()) location.hash = '#farms'; refresh(); });
    } else { b.dataset.armed = '1'; b.textContent = 'Tap again to delete it and its records'; }
  };
}

// A name for a field the farmer did not name: the place, or Field 1, Field 2…
function defaultName(place = '') {
  if (place && !/^near /i.test(place) && !state.fields.some((x) => x.name === place)) return place;
  let n = state.fields.length + 1;
  while (state.fields.some((x) => x.name === `Field ${n}`)) n++;
  return `Field ${n}`;
}

function openFieldList() {
  const f = active();
  openSheet(`<h2>Your fields</h2>
  <ul class="fieldlist">${state.fields.map((x) => `<li><button data-pick="${x.id}" aria-current="${x.id === f?.id}"><b>${esc(x.name)}</b><span class="small muted">${esc(x.place || reverseLabel(x.lat, x.lon))} · sown ${fmt(x.sowing)}</span></button></li>`).join('')}</ul>
  <div class="two"><button class="btn lime" data-act="new-field">Add field</button>${f ? '<button class="btn" data-act="edit-field">Edit field</button>' : ''}</div>
  <button class="linkbtn" data-act="refresh">Refresh the weather now</button>
  ${learnBlock()}`);
  const share = $('#share-site');
  if (share) share.onchange = () => { state.shareSite = share.checked; persist(); toast(share.checked ? 'Thank you. Corrections will be shared when the HarvestDay service starts.' : 'Sharing is off.'); };
  $('#sheet').querySelectorAll('[data-pick]').forEach((b) => b.onclick = () => { state.activeId = b.dataset.pick; persist(); closeSheet(); ctx.est = null; ctx.chat = []; refresh(); });
}

function learnBlock() {
  const recs = state.siteRecords || [];
  const n = recs.length;
  return `<div class="learn small">
    <p class="muted">${n ? `${n === 1 ? 'One season' : `${n} seasons`} with silking or later logged ${n === 1 ? 'has' : 'have'} taught ${APP_NAME} how warm your fields run compared with the weather data. New seasons nearby start from this, so the range is narrower.` : `When you log silking or later, ${APP_NAME} learns how warm your field runs compared with the weather data, and new seasons nearby start from it.`}</p>
    <label class="toggle"><input type="checkbox" id="share-site" ${state.shareSite ? 'checked' : ''}> Share these corrections with farmers nearby</label>
    <p class="muted">Only the rounded location and the correction are shared, never names, notes or photos. Sharing starts when the HarvestDay service is live.${state.shareSite && Learn.shareQueue(recs).length ? ` ${Learn.shareQueue(recs).length} waiting to send.` : ''}</p>
  </div>`;
}

function openAbout() {
  openSheet(`<h2>How ${APP_NAME} works</h2>
  <p>Maize develops with warmth, not with calendar days. ${APP_NAME} adds up warmth hour by hour from the weather at your field: nothing below 8°C, more as it gets warmer up to 34°C, and less again in great heat. If you give your field's height, it corrects for the difference from the weather data, which can be a few hundred metres off in hilly places.</p>
  <p>How much warmth your variety needs is not known in advance, so it starts from typical values for its maturity class, or all classes if you're not sure. Each record you log, such as emergence, leaf counts or silking, checks that guess against what your crop is doing, and the range narrows.</p>
  <p>The "likely" range holds 8 in 10 outcomes. The "almost certainly" range is set so that in tests it held the true date 98 times in 100. It is wider, and it narrows most when you log silking and the kernel milk line.</p>
  <p>Weather after today is uncertain. ${APP_NAME} uses the 16-day forecast, trusting it less after the first week, then runs the rest of the season with each of the last ${ctx.est?.nYears || 10} years' weather. Dry soil delays silking and speeds up grain fill, and frost ends it. The range covers 8 in 10 of those outcomes.</p>
  <p class="small muted">Data: Open-Meteo forecast and historical reanalysis (ERA5), NASA POWER as a backup, ISRIC SoilGrids for soil texture. Starting values for each maturity class are fitted to public maize variety trials from Ethiopia and Nigeria. Everything you log stays on this phone unless you turn on sharing of warmth corrections in Your fields.</p>
  <p class="small muted">Rice, sorghum, millet, tomato and pineapple use the same weather with starting values from typical Ghana durations. They are not yet calibrated, so their ranges are wider and the screens say so.</p>
  <button class="btn" data-act="change-role">Change role, crop or field</button>
  ${officer.aboutBlock()}
  ${creditsBlock()}
  <button class="btn" data-close>Close</button>`);
  $('#sheet').querySelectorAll('[data-o="setup"]').forEach((b) => b.onclick = () => officer.openSetup());
  $('#sheet').querySelectorAll('[data-act="change-role"]').forEach((b) => b.onclick = () => closeSheet().then(() => { if (officer.on()) { state.officer.on = false; state.role = 'agent'; persist(); } location.hash = '#start'; }));
}

function creditsBlock() {
  const year = Math.max(COPYRIGHT_FROM, Number((BUILD.date || '').slice(0, 4)) || new Date().getFullYear());
  const years = year > COPYRIGHT_FROM ? `${COPYRIGHT_FROM}–${year}` : `${COPYRIGHT_FROM}`;
  const ver = BUILD.build ? `Version ${BUILD.name} (build ${BUILD.build})` : 'Development version';
  return `<div class="credits">
    <p class="ver">${esc(ver)}${BUILD.commit ? ` <span>· ${esc(BUILD.commit)}</span>` : ''}</p>
    <p>Developed by ${esc(DEVELOPER)}</p>
    <p>© ${years} ${esc(COPYRIGHT_HOLDER)}. All rights reserved.</p>
  </div>`;
}

// ---------- bindings ----------
const binders = {
  log(f) {
    const form = $('#log-form');
    farm.bindWork($('#view'), f);
    const sync = () => { const t = form.type.value; if (!$('#log-value-wrap')) return; $('#log-value-wrap').hidden = t !== 'leaves'; form.value.required = t === 'leaves'; $('#log-help').textContent = HELP[t] || ''; };
    form.querySelectorAll('input[name=type]').forEach((r) => (r.onchange = sync)); sync();
    form.onsubmit = (e) => {
      e.preventDefault();
      const rec = { type: form.type.value, date: form.date.value, note: form.note.value.trim() || undefined };
      if (rec.type === 'leaves' && form.value) rec.value = +form.value.value;
      const msg = addRecord(f, rec);
      render(); toast(msg);
    };
    $('#view').querySelectorAll('[data-del]').forEach((b) => b.onclick = () => {
      const i = f.logs.findIndex((l) => l.id === b.dataset.del);
      if (i < 0) return;
      const [gone] = f.logs.splice(i, 1);
      persist(); compute(); render();
      toast(`${Crops.profileOf(f).logs?.[gone.type]?.[0] || LOG_TYPES[gone.type]?.[0] || 'Record'} deleted.`, { action: 'Undo', ms: 7000, onAction: () => {
        f.logs.splice(Math.min(i, f.logs.length), 0, gone); persist(); compute(); render(); toast('Record restored.');
      } });
    });
  },
  photos(f) { Walk.bindPhotos(f); },
  home(f) { farm.bindCropHome($('#view'), f); },
  guide(f) { guideUI.bindGuide($('#view'), f); },
  ask(f) {
    if (pendingQ) { const q = pendingQ; pendingQ = null; setTimeout(() => ask(q)); }
    const ask = (q) => {
      let a;
      try { a = E.answer(q, { est: ctx.est, risk: ctx.risk, harvest: ctx.harvest, logs: f.logs, next: nextRecord(f), advice: advice(), fmt }); }
      catch { a = 'I could not work that out from the data I have.'; }
      ctx.chat.push({ q, a });
      render();
      $('#chat').lastElementChild?.scrollIntoView({ block: 'nearest' });
    };
    $('#view').querySelectorAll('[data-q]').forEach((b) => b.onclick = () => ask(b.dataset.q));
    $('#ask-form').onsubmit = (e) => { e.preventDefault(); const q = $('#ask-input').value.trim(); if (q) ask(q); };
  },
};

// Saves a record and returns what to tell the farmer. Used by the Log form and the photo walk.
function addRecord(f, input) {
  const rec = { id: Store.uid(), ...input };
  if (rec.date < f.sowing) return 'Not saved: that date is before sowing.';
  let warn = null;
  if (['emergence', 'leaves', 'tassel', 'silk', 'milkline', 'maturity'].includes(rec.type)) {
    const chk = E.validateLogs(f, [...f.logs, rec], localToday()).issues.find((i) => i.log === rec);
    if (chk?.drop) return `Not saved: this record ${chk.msg}.`;
    if (chk) warn = `Saved, but please check: this record ${chk.msg}.`;
  }
  f.logs.push(rec); persist();
  const before = ctx.est?.width;
  compute();
  if (!Crops.isMaize(f)) return ctx.cest ? `Saved. ${Crops.profileOf(f).label} dates updated.` : 'Saved.';
  return warn || (before != null && ctx.est && ctx.est.width !== before ? `Saved. The range is now ${ctx.est.width} days wide (was ${before}).` : 'Saved.');
}
let forcedLogType = null;

let pendingQ = null;
function bindCommon(f) {
  const v = $('#view');
  v.querySelectorAll('[data-act="demo"]').forEach((b) => b.onclick = () => {
    const d = Store.demoField(localToday());
    if (!state.fields.some((x) => x.id === d.id)) state.fields.push(d);
    state.activeId = d.id; persist(); location.hash = '#home'; refresh();
  });
  v.querySelectorAll('[data-ask]').forEach((a) => a.onclick = () => { pendingQ = a.dataset.ask; });
  v.querySelectorAll('[data-act="retry"]').forEach((b) => b.onclick = (e) => { e.preventDefault(); refresh({ force: true }); });
  v.querySelectorAll('[data-act="new-field"]').forEach((b) => b.onclick = (e) => { e.preventDefault(); openFieldForm(); });
  v.querySelectorAll('[data-act="about"]').forEach((b) => b.onclick = (e) => { e.preventDefault(); openAbout(); });
  v.querySelectorAll('[data-act="sms"]').forEach((b) => b.onclick = async () => {
    const h = ctx.harvest, est = ctx.est;
    const text = `${APP_NAME} · ${f.name}: harvest from about ${fmt(h.mid)} (window ${fmtRange(h.start, h.end)}${h.best ? `, driest ${fmtRange(h.best.from, h.best.to)}` : ''}). Grain likely fully formed ${fmtRange(est.matDates.p10, est.matDates.p90)}.`;
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into an SMS or WhatsApp.'); } catch { toast(text); }
  });
}

// A small JPEG data URL of a picked photo (used for visit photos in officer mode).
function thumbnail(file, max) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src); res(c.toDataURL('image/jpeg', 0.7));
    };
    img.onerror = rej; img.src = URL.createObjectURL(file);
  });
}

// ---------- drawer, toast ----------
// An open sheet adds a history entry, so the phone's Back button closes it
// instead of switching tabs underneath it.
let sheetEntry = false;
let sheetOnClose = null;
function sheetClosed() { const cb = sheetOnClose; sheetOnClose = null; cb?.(); }
function openSheet(html, { onClose } = {}) {
  const replaced = sheetOnClose; sheetOnClose = onClose || null;
  replaced?.();
  const s = $('#sheet');
  s.innerHTML = `<button type="button" class="sheet-close" data-close aria-label="Close">✕</button>${html}`;
  if (s.hidden && !sheetEntry) { history.pushState({ sheet: true }, ''); sheetEntry = true; }
  s.hidden = false; $('#sheet-backdrop').hidden = false;
  s.querySelectorAll('[data-close]').forEach((b) => b.onclick = () => closeSheet());
  s.querySelectorAll('[data-act="new-field"]').forEach((b) => b.onclick = () => openFieldForm());
  s.querySelectorAll('[data-act="edit-field"]').forEach((b) => b.onclick = () => openFieldForm(active()));
  s.querySelectorAll('[data-act="refresh"]').forEach((b) => b.onclick = () => { closeSheet(); refresh({ force: true }); });
  s.querySelector('[data-close]').focus({ preventScroll: true });
}
function hideSheet() { $('#sheet').hidden = true; $('#sheet-backdrop').hidden = true; }
// Resolves once the sheet is closed and its history entry is gone.
function closeSheet() {
  if ($('#sheet').hidden) return Promise.resolve();
  hideSheet();
  if (!sheetEntry) { sheetClosed(); return Promise.resolve(); }
  return new Promise((res) => { sheetPopped = () => { sheetClosed(); res(); }; history.back(); });
}
let sheetPopped = null;
window.addEventListener('popstate', () => {
  if (sheetEntry && !(history.state && history.state.sheet)) {
    sheetEntry = false; hideSheet();
    const r = sheetPopped; sheetPopped = null;
    if (r) r(); else sheetClosed();
  }
});
let toastT;
function toast(msg, { action, onAction, ms = 4000 } = {}) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div'); t.className = 'toast'; t.role = 'status';
  const m = document.createElement('span'); m.textContent = msg; t.append(m);
  if (action) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = action;
    b.onclick = () => { clearTimeout(toastT); t.remove(); onAction?.(); };
    t.append(b);
  }
  document.body.append(t);
  clearTimeout(toastT); toastT = setTimeout(() => t.remove(), ms);
}

// ---------- files ----------
// Shares the file where the phone can (Android and iOS share sheet: WhatsApp, Drive,
// email), otherwise downloads it. Resolves true once handed over.
async function saveFile(name, text, type) {
  const C = globalThis.Capacitor;
  const FS = C?.isNativePlatform?.() && C.Plugins?.Filesystem, SH = C?.Plugins?.Share;
  try {
    if (FS && SH) {
      const r = await FS.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
      await SH.share({ title: name, files: [r.uri], dialogTitle: `Share ${name}` });
      return true;
    }
    const file = new File([text], name, { type });
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: name }); return true; }
    const url = URL.createObjectURL(file);
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast(`Saved ${name} to your downloads.`);
    return true;
  } catch (e) {
    if (e?.name === 'AbortError' || /cancel/i.test(e?.message || '')) return false;
    toast('Could not save the file on this phone.');
    return false;
  }
}

function openField(id) {
  if (!state.fields.some((x) => x.id === id)) return;
  if (state.activeId !== id) { state.activeId = id; ctx.est = null; ctx.wx = null; ctx.chat = []; persist(); }
  if (location.hash !== '#home') location.hash = '#home';
  refresh();
}

const officer = createOfficer({
  APP_NAME, LOG_TYPES, HELP, esc, fmt, fmtRange, toast, openSheet, closeSheet, localToday, thumbnail, saveFile, openField,
  state: () => state, persist, render, refresh, route, uid: Store.uid,
  openFieldForm: (ex, opts) => openFieldForm(ex, opts),
  recompute: () => { compute(); render(); },
  replaceState: (s) => { state = s; ctx.est = null; ctx.wx = null; ctx.chat = []; officer.resetMap(); persist(); },
});

const farm = createFarm({
  APP_NAME, esc, fmt, fmtRange, toast, openSheet, closeSheet, localToday, openField, route, render, persist,
  state: () => state, uid: Store.uid, active,
  openOfficerSetup: () => officer.openSetup(),
  afterJob: (f) => { if (f.id === active()?.id && ctx.wx) compute(); render(); },
});
const dash = createDash({
  APP_NAME, esc, fmt, fmtRange, toast, openSheet, closeSheet, localToday, openField, route, render, persist, saveFile, active,
  state: () => state, uid: Store.uid,
}, farm);
const guideUI = createGuide({ esc, fmt, toast, localToday, persist, render, uid: Store.uid, state: () => state }, farm);

// ---------- boot ----------
Walk.init({
  $, esc, fmt, toast, openSheet, closeSheet, persist, render, localToday, ctx, addRecord,
  state: () => state, appName: APP_NAME, appVersion: BUILD.name || 'dev',
  setNextLogType: (t) => { forcedLogType = t; },
});
document.title = APP_NAME;
$('#brand-name').textContent = APP_NAME;
$('#about-btn').onclick = () => openAbout();
$('#role-switch').onclick = () => { if (officer.on()) { state.officer.on = false; state.role = 'agent'; persist(); } location.hash = '#start'; };
$('#field-switch').onclick = () => {
  if (route() === 'start') return;
  if (FARM_ROUTES.includes(route()) && state.fields.some((x) => !x.example)) { openFieldList(); return; }
  if (officer.on()) { if (OFFICER_ROUTES.includes(route())) officer.openSetup(); else location.hash = '#farms'; return; }
  if (state.fields.length) openFieldList(); else openFieldForm();
};
$('#sheet-backdrop').onclick = closeSheet;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
window.addEventListener('hashchange', () => { document.querySelector('.toast')?.remove(); render(); window.scrollTo(0, 0); });
window.addEventListener('online', () => { if (officer.on()) officer.summarizeAll(); if (!officer.on() || !OFFICER_ROUTES.includes(route())) refresh(); });
window.addEventListener('offline', render);

// First run opens on the welcome screen. An example field saved by an older build is swapped for the current one.
{ const i = state.fields.findIndex((x) => x.id === 'demo' && x.example); if (i >= 0 && state.fields[i].place !== Store.demoField(localToday()).place) { state.fields[i] = Store.demoField(localToday()); persist(); } }
if ((officer.on() && OFFICER_ROUTES.includes(route())) || FARM_ROUTES.includes(route())) render(); else refresh();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => { /* not available here */ });
}
