import * as E from './engine.js';
import { loadWeather, reverseLabel } from './data.js';
import * as Store from './store.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (iso, opts = { day: 'numeric', month: 'short' }) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' });
const fmtRange = (a, b) => `${fmt(a)} – ${fmt(b)}`;
const pct = (x) => `${Math.round(x * 100)}%`;
const localToday = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };

const LOG_TYPES = {
  emergence: 'Seedlings came up',
  leaves: 'Leaf count',
  tassel: 'Tassels showing',
  silk: 'Silks showing',
  maturity: 'Black layer (mature)',
  harvest: 'Harvested',
  photo: 'Photo',
  note: 'Note',
};

let state = Store.load();
const ctx = { wx: null, est: null, risk: null, harvest: null, advice: null, error: null, loading: false, chat: [] };

function active() { return state.fields.find((f) => f.id === state.activeId) || state.fields[0] || null; }
function persist() { if (!Store.save(state)) toast('Could not save on this device. Storage may be full.'); }

// ---------- computing ----------
async function refresh({ force = false } = {}) {
  const f = active();
  if (!f) { render(); return; }
  ctx.loading = true; ctx.error = null; render();
  try {
    ctx.wx = await loadWeather(f, { force });
    compute();
  } catch (e) {
    ctx.error = e.message;
  }
  ctx.loading = false;
  render();
}

function compute() {
  const f = active();
  if (!f || !ctx.wx) return;
  const today = ctx.wx.today || localToday();
  const logs = f.logs.filter((l) => l.type in { emergence: 1, leaves: 1, tassel: 1, silk: 1, maturity: 1 });
  try {
    ctx.est = E.estimate({ field: f, logs, daily: ctx.wx.daily, today });
    ctx.risk = E.floweringRisk(ctx.est, { awc: ctx.wx.soil?.awc });
    ctx.harvest = E.harvestWindow(ctx.est);
    ctx.error = null;
  } catch (e) { ctx.est = null; ctx.error = e.message; }
  ctx.advice = null; // computed lazily on the Plan tab
}

// ---------- rendering ----------
function render() {
  const route = (location.hash.slice(1) || 'home');
  document.querySelectorAll('.tabs a').forEach((a) => {
    if (a.dataset.tab === route) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const f = active();
  $('#fs-name').textContent = f ? f.name : 'Add a field';
  $('#net').textContent = !navigator.onLine ? 'Offline' : ctx.wx?.simulated ? 'Simulated weather' : ctx.wx ? `Updated ${ago(ctx.wx.fetchedAt)}` : '';
  const v = $('#view');
  if (!f) { v.innerHTML = viewWelcome(); bindWelcome(); return; }
  const views = { home: viewHome, log: viewLog, plan: viewPlan, ask: viewAsk };
  v.innerHTML = (views[route] || viewHome)(f);
  (binders[route] || binders.home)(f);
}

function ago(t) {
  const m = Math.round((Date.now() - t) / 6e4);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

function banners() {
  const out = [];
  const f = active();
  if (f?.example) out.push(`<div class="banner info">This is an example field so you can see how the app works. <a href="#" data-act="new-field">Add your own field</a>.</div>`);
  if (ctx.wx?.simulated) out.push(`<div class="banner">Showing simulated weather because the weather services could not be reached (${esc(ctx.wx.error || 'no connection')}). Dates below are for demonstration only. <a href="#" data-act="retry">Try again</a></div>`);
  else if (ctx.wx?.offline) out.push(`<div class="banner">You are offline. Showing weather saved ${ago(ctx.wx.fetchedAt)}.</div>`);
  for (const w of ctx.wx?.warnings || []) out.push(`<div class="banner">${esc(w)}</div>`);
  return out.join('');
}

function viewHome(f) {
  if (ctx.loading && !ctx.est) return `${banners()}<div class="skeleton"></div><div class="skeleton"></div><p class="muted small">Getting weather for your field…</p>`;
  if (ctx.error && !ctx.est) return `${banners()}<div class="card"><b>Could not make an estimate</b><p class="muted">${esc(ctx.error)}</p><button class="btn" data-act="retry">Try again</button></div>`;
  const { est, risk, harvest } = ctx;
  if (!est) return '';
  const planned = est.todayIdx < 0;
  const days = (iso) => E.diffDays(iso, f.sowing);
  const varietyLine = f.variety ? esc(f.variety) : f.cls in E.CLASSES ? `${E.CLASSES[f.cls].label} variety` : 'Variety unknown';
  return `
  ${banners()}
  <section class="card" aria-labelledby="fh">
    <div class="field-head">
      <div><h1 id="fh">${esc(f.name)}</h1>
      <div class="muted small">${esc(f.place || reverseLabel(f.lat, f.lon))}</div></div>
      <span class="chip">Maize</span>
    </div>
    <div class="row small muted">${planned ? 'Planned sowing' : 'Sown'} ${fmt(f.sowing, { day: 'numeric', month: 'short', year: 'numeric' })} · ${varietyLine}${planned ? '' : ` · day ${est.todayIdx}`}</div>
  </section>

  <section class="card" aria-labelledby="mh">
    <div class="eyebrow" id="mh">Ready (physiological maturity)</div>
    <div class="mat-main"><span class="mat-date">${fmt(est.matDates.p50)}</span><span class="mat-days">most likely · ${days(est.matDates.p50)} days</span></div>
    <div class="range-line">Likely between <b>${fmtRange(est.matDates.p10, est.matDates.p90)}</b> <span class="muted">(${days(est.matDates.p10)}–${days(est.matDates.p90)} days)</span></div>
    <div class="conf"><span>Confidence</span><span class="conf-bar ${est.confidence}" role="meter" aria-valuenow="${Math.round(est.confScore * 100)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.round(est.confScore * 100)}%"></i></span><b>${est.confidence}</b></div>
    <p class="reason">${esc(est.reason)}</p>
    ${timeline(est, harvest)}
  </section>

  <section class="card stage" aria-label="Growth stage">
    <div class="stage-code">${esc(est.stage.code)}</div>
    <div><div class="eyebrow">Growth stage now</div><b>${esc(est.stage.name)}</b>
    <div class="small muted">${planned ? `Flowering expected around ${fmt(est.silkDates.p50)}` : est.stage.code.startsWith('R') ? 'Flowering has started or passed' : `Flowering expected ${fmtRange(est.silkDates.p10, est.silkDates.p90)}`}</div></div>
  </section>

  ${alertCard(risk, est)}

  <section class="card" aria-labelledby="hh">
    <div class="row between"><div class="eyebrow" id="hh">Harvest window</div>${harvest.best?.fcst ? '<span class="chip">From forecast</span>' : '<span class="chip husk">From past years</span>'}</div>
    <b style="font-size:20px">${fmtRange(harvest.start, harvest.end)}</b>
    ${harvest.best ? `<div>Driest days ${harvest.best.fcst ? 'forecast' : 'in past years'}: <b>${fmtRange(harvest.best.from, harvest.best.to)}</b></div>` : ''}
    ${rainStrip(harvest)}
    <div class="small muted">Allows about ${harvest.dryDownDays} days for grain to dry in the field after maturity. The rain forecast covers 16 days, so this firms up as harvest gets closer.</div>
    <button class="btn ghost small" data-act="sms" style="justify-self:start">Copy as SMS reminder</button>
  </section>

  <section class="actions" aria-label="Actions">
    <button class="btn act" data-act="photo"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>Photo</button>
    <a class="btn act" href="#log"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Log</a>
    <a class="btn act" href="#ask"><svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg>Ask</a>
  </section>
  <input type="file" accept="image/*" capture="environment" id="photo-input" hidden>

  <footer class="src">Weather: ${esc((ctx.wx.sources || []).join(', '))}. Soil: ${esc(ctx.wx.soil?.src || '')}${ctx.wx.soil?.awc ? ` (holds about ${ctx.wx.soil.awc} mm of water per metre)` : ''}. Future weather beyond the forecast uses each of the last ${est.nYears} years. <a href="#" data-act="about">How this works</a></footer>
  `;
}

function alertCard(risk, est) {
  const icon = {
    heat: '<svg viewBox="0 0 24 24"><path d="M12 3v11"/><circle cx="12" cy="17" r="3.5"/><path d="M15 6h3M15 9h3M15 12h2"/></svg>',
    dry: '<svg viewBox="0 0 24 24"><path d="M12 3c3 5 6 8 6 11a6 6 0 01-12 0c0-3 3-6 6-11z"/><path d="M4 20L20 4"/></svg>',
    ok: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/></svg>',
  };
  if (risk.past) return `<section class="alert calm">${icon.ok}<div><b>Flowering is over</b><p>Heat and drought at flowering are no longer a risk this season.</p></div></section>`;
  const parts = [];
  if (risk.heatDays.length) {
    const hottest = risk.heatDays.reduce((a, d) => (d.tmax > a.tmax ? d : a));
    parts.push(`<section class="alert heat" role="alert">${icon.heat}<div><b>Heat alert during flowering</b><p>${risk.heatDays.length} day${risk.heatDays.length > 1 ? 's' : ''} at ${E.HEAT_T}°C or hotter forecast from ${fmt(risk.heatDays[0].date)} (up to ${Math.round(hottest.tmax)}°C on ${fmt(hottest.date)}). Heat at flowering can stop kernels from forming. If you can irrigate, water in the early morning these days.</p></div></section>`);
  }
  if (risk.droughtDays.length) {
    parts.push(`<section class="alert dry" role="alert">${icon.dry}<div><b>Soil is drying out during flowering</b><p>The water balance for your soil shows the crop running short of water from ${fmt(risk.droughtDays[0].date)}. Mulch or irrigate if you can.</p></div></section>`);
  }
  if (!parts.length) {
    const hc = Math.round(risk.heatChance * 100), dc = Math.round(risk.droughtChance * 100);
    const worry = hc >= 30 || dc >= 30;
    parts.push(`<section class="alert ${worry ? 'dry' : 'calm'}">${worry ? icon.dry : icon.ok}<div><b>${risk.inForecast ? 'No heat or drought forecast at flowering' : `Flowering ${fmtRange(risk.window.start, risk.window.end)}`}</b><p>${risk.inForecast ? '' : 'Too far ahead for the forecast. '}In the last ${risk.nYears} years, ${hc}% had 2+ days at ${E.HEAT_T}°C in this window and ${dc}% ran short of water. You will get an alert when the forecast reaches flowering.</p></div></section>`);
  }
  return parts.join('');
}

function timeline(est, harvest) {
  const W = 340, H = 64, x0 = 8, x1 = W - 8;
  const end = Math.max(E.diffDays(harvest.end, est.sowing), est.todayIdx) + 4;
  const x = (d) => x0 + ((x1 - x0) * Math.max(0, Math.min(end, d))) / end;
  const sd = (iso) => E.diffDays(iso, est.sowing);
  const t = Math.max(0, est.todayIdx);
  const ticks = [];
  for (let m = 0; m < 12; m++) {
    const iso = E.addDays(est.sowing, 0).slice(0, 8) + '01';
    const mIso = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1 + m + 1, 1)).toISOString().slice(0, 10);
    const d = sd(mIso);
    if (d > 0 && d < end && (est.todayIdx < 0 || Math.abs(x(d) - x(t)) > 22)) ticks.push(`<line x1="${x(d)}" x2="${x(d)}" y1="26" y2="40" stroke="var(--surface)" stroke-width="1.5"/><text x="${x(d) + 2}" y="54">${fmt(mIso, { month: 'short' })}</text>`);
  }
  return `<svg class="timeline" viewBox="0 0 ${W} ${H}" role="img" aria-label="Season timeline from sowing to harvest">
    <rect class="tl-track" x="${x0}" y="26" width="${x1 - x0}" height="14" rx="7"/>
    ${est.todayIdx > 0 ? `<rect class="tl-done" x="${x0}" y="26" width="${x(t) - x0}" height="14" rx="7"/>` : ''}
    <rect class="tl-silk" x="${x(est.silk.p10)}" y="26" width="${Math.max(3, x(est.silk.p90) - x(est.silk.p10))}" height="14"/>
    <rect class="tl-mat" x="${x(est.mat.p10)}" y="26" width="${Math.max(3, x(est.mat.p90) - x(est.mat.p10))}" height="14"/>
    <rect class="tl-harv" x="${x(sd(harvest.start))}" y="23" width="${Math.max(3, x(sd(harvest.end)) - x(sd(harvest.start)))}" height="20" rx="4"/>
    ${ticks.join('')}
    <text x="${x(est.silk.p50)}" y="18" text-anchor="middle">Flowering</text>
    <text x="${Math.min(x(est.mat.p50), x1 - 30)}" y="18" text-anchor="middle">Mature</text>
    <text x="${x1}" y="18" text-anchor="end" fill="var(--rain)" style="fill:var(--rain)">Harvest</text>
    ${est.todayIdx >= 0 ? `<line class="tl-today" x1="${x(t)}" x2="${x(t)}" y1="22" y2="44"/><text class="tl-today-t" x="${Math.max(x0 + 12, x(t))}" y="${H - 1}" text-anchor="middle">Today</text>` : ''}
  </svg>`;
}

function rainStrip(h) {
  if (!h.days.length) return '';
  const best = h.best ? [h.best.from, E.addDays(h.best.from, 1), h.best.to] : [];
  return `<div class="strip" role="img" aria-label="Daily chance of rain across the harvest window">${h.days.map((d) =>
    `<i class="${best.includes(d.date) ? 'best' : ''}" style="opacity:${(0.12 + 0.88 * d.pRain).toFixed(2)}" title="${fmt(d.date)}: ${pct(d.pRain)} chance of rain"></i>`).join('')}</div>
    <div class="strip-legend"><span>${fmt(h.days[0].date)}</span><span>${fmt(h.days[h.days.length - 1].date)}</span></div>
    <div class="small muted">Darker bars mean more chance of rain. Outlined bars are the best days.</div>`;
}

// ---------- Log view ----------
function viewLog(f) {
  const today = localToday();
  const logs = [...f.logs].sort((a, b) => b.date.localeCompare(a.date));
  const next = !f.logs.some((l) => l.type === 'emergence') ? 'emergence' : !f.logs.some((l) => l.type === 'silk' || l.type === 'tassel') ? 'leaves' : 'maturity';
  return `${banners()}
  <section class="card">
    <h2>Log what you see</h2>
    <p class="muted small" style="margin:0">Each record narrows the maturity range. The most useful next one is <b>${LOG_TYPES[next].toLowerCase()}</b>.</p>
    <form id="log-form">
      <label for="log-type">What did you see?
        <select id="log-type" name="type">
          ${['emergence', 'leaves', 'tassel', 'silk', 'maturity', 'harvest', 'note'].map((t) => `<option value="${t}" ${t === next ? 'selected' : ''}>${LOG_TYPES[t]}</option>`).join('')}
        </select></label>
      <div class="two">
        <label for="log-date">Date<input type="date" id="log-date" name="date" value="${today}" max="${today}" min="${f.sowing}" required></label>
        <label for="log-value" id="log-value-wrap">Leaves<input type="number" id="log-value" name="value" min="1" max="25" step="1" inputmode="numeric" placeholder="e.g. 8"></label>
      </div>
      <p class="muted small" id="log-help" style="margin:0"></p>
      <label for="log-note">Note <span class="hint">optional</span><input id="log-note" name="note" maxlength="140"></label>
      <button class="btn" type="submit">Save record</button>
    </form>
  </section>
  <section class="card">
    <div class="row between"><h2>Records</h2><button class="btn secondary small" data-act="photo" style="min-height:40px">Add photo</button></div>
    <input type="file" accept="image/*" capture="environment" id="photo-input" hidden>
    ${logs.length ? `<ul class="loglist">${logs.map((l) => `<li><div class="row">${l.photo ? `<img src="${l.photo}" alt="Field photo">` : ''}<div><b>${LOG_TYPES[l.type] || esc(l.type)}${l.type === 'leaves' ? `: ${esc(l.value)}` : ''}</b><div class="small muted">${fmt(l.date, { day: 'numeric', month: 'short', year: 'numeric' })}${l.note ? ` · ${esc(l.note)}` : ''}</div></div></div><button class="x" data-del="${l.id}" aria-label="Delete record">✕</button></li>`).join('')}</ul>` : '<p class="muted">No records yet.</p>'}
    <p class="small muted" style="margin:0">Photos are stored on this phone with your records. Reading the growth stage from a photo comes in a later version; your photos will help train it.</p>
  </section>`;
}

const HELP = {
  emergence: 'The day most seedlings broke through the soil.',
  leaves: 'Count leaves with a visible collar (where the leaf meets the stem) on 5 plants. Enter the average.',
  tassel: 'The day you first see tassels on most plants.',
  silk: 'The day silks show on about half the plants. This is the single most useful record.',
  maturity: 'Break a cob: kernels at the base have a dark line (black layer). Grain is fully formed.',
  harvest: 'The day you harvested. This improves forecasts for other farmers nearby.',
  note: '',
};

// ---------- Plan view ----------
function viewPlan(f) {
  if (!ctx.wx) return `${banners()}<div class="skeleton"></div>`;
  if (!ctx.advice) {
    const from = ctx.wx.today || localToday();
    try { ctx.advice = E.plantingAdvice({ daily: ctx.wx.daily, fromIso: from, awc: ctx.wx.soil?.awc }); }
    catch (e) { return `<div class="card">Could not compute planting advice: ${esc(e.message)}</div>`; }
  }
  const a = ctx.advice;
  if (!a.best) return `${banners()}<div class="card">Not enough weather history at this location for planting advice.</div>`;
  const color = (s) => `background: color-mix(in srgb, var(--ok) ${Math.round(15 + 70 * s)}%, var(--surface)); color: ${s > 0.6 ? 'var(--leaf-ink)' : 'var(--ink)'}`;
  const b = a.best;
  const issues = [];
  if (b.establish < 0.9) issues.push(`rains too weak to establish the crop in ${pct(1 - b.establish)} of years`);
  if (b.heat > 0) issues.push(`heat at flowering in ${pct(b.heat)}`);
  if (b.dryFlower > 0) issues.push(`dry soil at flowering in ${pct(b.dryFlower)}`);
  if (b.dryFill > 0) issues.push(`rains ending before grain fill in ${pct(b.dryFill)}`);
  return `${banners()}
  <section class="card">
    <div class="eyebrow">Planting advice for ${esc(f.place || 'this location')}</div>
    <h2>Sow ${/^[aeiou]/i.test(E.CLASSES[b.cls].label) ? 'an' : 'a'} ${E.CLASSES[b.cls].label.toLowerCase()} variety around ${fmt(b.sow)}</h2>
    <p style="margin:0">${b.success < 0.3 ? 'No sowing date in the next 12 months worked well in most past seasons here. This was the best option: it' : 'That'} worked in <b>${pct(b.success)}</b> of the last ${b.n} seasons at this spot, and takes about ${b.days} days to mature.${issues.length ? ` Watch for ${issues.join(', ')}.` : ''}</p>
  </section>
  <section class="card">
    <h3>Share of past seasons without a major setback</h3>
    <div class="grid-wrap"><table class="plan">
      <thead><tr><th>Sow on</th>${a.classes.map((c) => `<th>${E.CLASSES[c].label}</th>`).join('')}</tr></thead>
      <tbody>${a.rows.map((r) => `<tr><th>${fmt(r.sow)}</th>${a.classes.map((c) => { const cell = r.cells[c]; if (!cell) return '<td>–</td>'; const isBest = r.sow === b.sow && c === b.cls; return `<td class="${isBest ? 'best' : ''}" style="${color(cell.success)}" title="Establishment ${pct(cell.establish)}, heat at flowering ${pct(cell.heat)}, dry flowering ${pct(cell.dryFlower)}, dry grain fill ${pct(cell.dryFill)}; about ${cell.days} days">${pct(cell.success)}</td>`; }).join('')}</tr>`).join('')}</tbody>
    </table></div>
    <div class="legend"><span><i style="${color(0.1)}"></i>Few good seasons</span><span><i style="${color(0.9)}"></i>Most seasons good</span><span>Outlined: best</span></div>
    <p class="small muted" style="margin:0">A setback is any of: less than 25 mm of rain in the 2 weeks after sowing or a dry spell over 10 days in the first month; 2 or more days at ${E.HEAT_T}°C around flowering; dry soil at flowering; or rains ending during grain fill. Sowing dates are every 2 weeks for the next 12 months. Uses the 16-day forecast where it reaches, then ${b.n} past years of weather and your soil's water holding.</p>
  </section>`;
}

// ---------- Ask view ----------
function viewAsk() {
  const intro = ctx.chat.length ? '' : `<div class="msg bot">Ask me about your field. I explain the forecast in plain words; the dates come from the estimate on the Home tab.</div>`;
  return `
  <section class="chat" id="chat">${intro}${ctx.chat.map((m) => `<div class="msg ${m.who}">${esc(m.text)}</div>`).join('')}</section>
  <div class="suggest">${['When will my maize be ready?', 'When should I harvest?', 'Is there a heat risk?', 'Why is the range so wide?', 'What should I log next?', 'When should I plant next season?'].map((q) => `<button data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
  <form class="ask-form" id="ask-form"><input id="ask-input" name="q" placeholder="Type a question" autocomplete="off" aria-label="Your question"><button class="btn" type="submit">Ask</button></form>
  <p class="small muted">Local languages and voice come in a later version.</p>`;
}

// ---------- Welcome / field form ----------
function viewWelcome() {
  return `<section class="card"><h1>Know when your maize will be ready</h1>
  <p>Add a field with its location and sowing date. The app gets the weather and soil for that spot and gives you a maturity range, a harvest window and heat or drought alerts at flowering.</p>
  <button class="btn" data-act="new-field">Add a field</button>
  <button class="btn secondary" data-act="demo">See an example field</button></section>`;
}
function bindWelcome() {
  $('#view').querySelector('[data-act="demo"]').onclick = () => {
    const f = Store.demoField(localToday());
    state.fields.push(f); state.activeId = f.id; persist(); refresh();
  };
  $('#view').querySelector('[data-act="new-field"]').onclick = () => openFieldForm();
}

function openFieldForm(existing) {
  const f = existing || { name: '', lat: '', lon: '', sowing: localToday(), cls: 'unknown', variety: '' };
  openSheet(`<h2>${existing ? 'Edit field' : 'Add a field'}</h2>
  <form id="field-form">
    <label for="ff-name">Field name<input id="ff-name" name="name" value="${esc(f.name)}" required maxlength="40" placeholder="e.g. River plot"></label>
    <div class="row between"><b class="small">Location</b><button type="button" class="btn secondary small" id="ff-gps" style="min-height:38px">Use my location</button></div>
    <div class="two">
      <label for="ff-lat">Latitude<input id="ff-lat" name="lat" value="${esc(f.lat)}" inputmode="decimal" required pattern="-?\\d+(\\.\\d+)?"></label>
      <label for="ff-lon">Longitude<input id="ff-lon" name="lon" value="${esc(f.lon)}" inputmode="decimal" required pattern="-?\\d+(\\.\\d+)?"></label>
    </div>
    <label for="ff-place">Place name <span class="hint">optional</span><input id="ff-place" name="place" value="${esc(f.place || '')}" maxlength="40"></label>
    <label for="ff-sow">Sowing date <span class="hint">a future date gives a plan</span><input type="date" id="ff-sow" name="sowing" value="${esc(f.sowing)}" required></label>
    <label for="ff-var">Variety <span class="hint">pick one, or say you don't know</span>
      <select id="ff-var" name="variety">
        <option value="">I don't know</option>
        ${E.VARIETIES.map((v) => `<option ${f.variety === v.name ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}
        <option value="__other" ${f.variety && !E.VARIETIES.some((v) => v.name === f.variety) ? 'selected' : ''}>Other (type below)</option>
      </select></label>
    <input id="ff-var-other" name="varietyOther" placeholder="Variety name" value="${esc(f.variety && !E.VARIETIES.some((v) => v.name === f.variety) ? f.variety : '')}" maxlength="40">
    <fieldset style="border:0;padding:0;margin:0;display:grid;gap:6px"><legend class="small" style="font-weight:600;margin-bottom:4px">Maturity on the seed bag</legend>
      <div class="seg">${[['unknown', 'Not sure'], ['early', 'Early'], ['medium', 'Medium'], ['late', 'Late'], ['verylate', 'Very late']].map(([k, l]) => `<label><input type="radio" name="cls" value="${k}" ${f.cls === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
    </fieldset>
    <button class="btn" type="submit">${existing ? 'Save changes' : 'Add field'}</button>
    ${existing ? '<button type="button" class="btn danger" id="ff-del">Delete this field</button>' : ''}
  </form>`);
  const form = $('#field-form');
  const other = $('#ff-var-other');
  const syncOther = () => { other.hidden = form.variety.value !== '__other'; };
  form.variety.onchange = () => {
    syncOther();
    const v = E.VARIETIES.find((x) => x.name === form.variety.value);
    if (v) form.querySelector(`input[name="cls"][value="${v.cls}"]`).checked = true;
  };
  syncOther();
  $('#ff-gps').onclick = () => {
    if (!navigator.geolocation) return toast('This phone does not share its location with the app.');
    $('#ff-gps').textContent = 'Finding…';
    navigator.geolocation.getCurrentPosition(
      (p) => { form.lat.value = p.coords.latitude.toFixed(4); form.lon.value = p.coords.longitude.toFixed(4); $('#ff-gps').textContent = 'Location found'; },
      (e) => { $('#ff-gps').textContent = 'Use my location'; toast(e.code === 1 ? 'Location permission was refused. Type the coordinates instead.' : 'Could not get a location. Try again outside.'); },
      { enableHighAccuracy: true, timeout: 20000 });
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const lat = +form.lat.value, lon = +form.lon.value;
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return toast('Latitude must be between -90 and 90, longitude between -180 and 180.');
    const variety = form.variety.value === '__other' ? form.varietyOther.value.trim() : form.variety.value;
    const data = { name: form.name.value.trim(), lat, lon, place: form.place.value.trim(), sowing: form.sowing.value, cls: form.cls.value, variety };
    if (existing) Object.assign(existing, data, { example: false });
    else { const nf = { id: Store.uid(), logs: [], ...data }; state.fields.push(nf); state.activeId = nf.id; }
    persist(); closeSheet(); location.hash = '#home'; refresh();
  };
  if (existing) $('#ff-del').onclick = (e) => {
    const b = e.currentTarget;
    if (b.dataset.armed) {
      state.fields = state.fields.filter((x) => x.id !== existing.id);
      state.activeId = state.fields[0]?.id || null; persist(); closeSheet(); ctx.est = null; refresh();
    } else { b.dataset.armed = '1'; b.textContent = 'Tap again to delete the field and its records'; }
  };
}

function openFieldList() {
  const f = active();
  openSheet(`<h2>Your fields</h2>
  <ul class="fieldlist">${state.fields.map((x) => `<li><button data-pick="${x.id}" aria-current="${x.id === f?.id}"><b>${esc(x.name)}</b><span class="small muted">${esc(x.place || reverseLabel(x.lat, x.lon))} · sown ${fmt(x.sowing)}</span></button></li>`).join('')}</ul>
  <div class="two"><button class="btn" data-act="new-field">Add a field</button>${f ? '<button class="btn secondary" data-act="edit-field">Edit this field</button>' : ''}</div>
  <button class="btn ghost" data-act="refresh">Refresh weather now</button>`);
  $('#sheet').querySelectorAll('[data-pick]').forEach((b) => b.onclick = () => { state.activeId = b.dataset.pick; persist(); closeSheet(); ctx.est = null; ctx.chat = []; refresh(); });
}

function openAbout() {
  openSheet(`<h2>How this works</h2>
  <p>Maize develops with heat, not with calendar days. The app adds up daily warmth above 10°C (growing degree days, capped at 30°C) from the weather at your field's location.</p>
  <p>How much warmth your variety needs to mature is not known in advance, so it starts from typical values for its maturity class (or all classes if you're not sure). Every record you log, such as emergence, leaf counts or silking, checks that guess against what your crop is actually doing, and the range gets narrower.</p>
  <p>Weather after today is uncertain. The app uses the 16-day forecast, then runs the rest of the season once with each of the last ${ctx.est?.nYears || 10} years' weather. The range covers 80% of those outcomes.</p>
  <p class="small muted">Data: Open-Meteo forecast and historical reanalysis (ERA5), NASA POWER as a backup, ISRIC SoilGrids for soil texture. Starting values for each maturity class are placeholders until they are fitted to variety trial data. Everything you log stays on this phone.</p>
  <button class="btn secondary" data-close>Close</button>`);
}

// ---------- bindings ----------
const binders = {
  home(f) { bindCommon(f); },
  log(f) {
    bindCommon(f);
    const form = $('#log-form');
    const sync = () => { const t = form.type.value; $('#log-value-wrap').hidden = t !== 'leaves'; form.value.required = t === 'leaves'; $('#log-help').textContent = HELP[t] || ''; };
    form.type.onchange = sync; sync();
    form.onsubmit = (e) => {
      e.preventDefault();
      const rec = { id: Store.uid(), type: form.type.value, date: form.date.value, note: form.note.value.trim() || undefined };
      if (rec.type === 'leaves') rec.value = +form.value.value;
      if (rec.date < f.sowing) return toast('That date is before sowing.');
      f.logs.push(rec); persist();
      const before = ctx.est?.width;
      compute(); render();
      toast(before != null && ctx.est ? `Saved. Range is now ${ctx.est.width} days wide (was ${before}).` : 'Saved.');
    };
    $('#view').querySelectorAll('[data-del]').forEach((b) => b.onclick = () => {
      f.logs = f.logs.filter((l) => l.id !== b.dataset.del); persist(); compute(); render(); toast('Record deleted.');
    });
  },
  plan(f) { bindCommon(f); },
  ask(f) {
    const ask = (q) => {
      ctx.chat.push({ who: 'me', text: q });
      const text = E.answer(q, { est: ctx.est, risk: ctx.risk, harvest: ctx.harvest, logs: f.logs, advice: ctx.advice ||= (ctx.wx ? E.plantingAdvice({ daily: ctx.wx.daily, fromIso: ctx.wx.today || localToday(), awc: ctx.wx.soil?.awc }) : null), fmt });
      ctx.chat.push({ who: 'bot', text });
      render();
      const c = $('#chat'); c.lastElementChild?.scrollIntoView({ block: 'nearest' });
    };
    $('#view').querySelectorAll('[data-q]').forEach((b) => b.onclick = () => ask(b.dataset.q));
    $('#ask-form').onsubmit = (e) => { e.preventDefault(); const q = $('#ask-input').value.trim(); if (q) ask(q); };
  },
};

function bindCommon(f) {
  const v = $('#view');
  v.querySelectorAll('[data-act="retry"]').forEach((b) => b.onclick = (e) => { e.preventDefault(); refresh({ force: true }); });
  v.querySelectorAll('[data-act="new-field"]').forEach((b) => b.onclick = (e) => { e.preventDefault(); openFieldForm(); });
  v.querySelectorAll('[data-act="about"]').forEach((b) => b.onclick = (e) => { e.preventDefault(); openAbout(); });
  v.querySelectorAll('[data-act="sms"]').forEach((b) => b.onclick = async () => {
    const h = ctx.harvest, est = ctx.est;
    const text = `${f.name}: maize likely mature ${fmtRange(est.matDates.p10, est.matDates.p90)}. Harvest ${fmtRange(h.start, h.end)}${h.best ? `, driest ${fmtRange(h.best.from, h.best.to)}` : ''}.`;
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into an SMS or WhatsApp.'); } catch { toast(text); }
  });
  const input = $('#photo-input');
  v.querySelectorAll('[data-act="photo"]').forEach((b) => b.onclick = () => input?.click());
  if (input) input.onchange = async () => {
    const file = input.files[0]; if (!file) return;
    try {
      const photo = await thumbnail(file, 480);
      f.logs.push({ id: Store.uid(), type: 'photo', date: localToday(), photo, note: ctx.est ? `Estimated stage ${ctx.est.stage.code}` : undefined });
      persist(); toast('Photo saved to your records.'); if (location.hash !== '#log') location.hash = '#log'; else render();
    } catch { toast('Could not read that photo.'); }
  };
}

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

// ---------- sheet, toast ----------
function openSheet(html) {
  const s = $('#sheet'); s.innerHTML = html; s.hidden = false; $('#sheet-backdrop').hidden = false;
  s.querySelectorAll('[data-close]').forEach((b) => b.onclick = closeSheet);
  s.querySelectorAll('[data-act="new-field"]').forEach((b) => b.onclick = () => openFieldForm());
  s.querySelectorAll('[data-act="edit-field"]').forEach((b) => b.onclick = () => openFieldForm(active()));
  s.querySelectorAll('[data-act="refresh"]').forEach((b) => b.onclick = () => { closeSheet(); refresh({ force: true }); });
  s.querySelector('input,select,button')?.focus({ preventScroll: true });
}
function closeSheet() { $('#sheet').hidden = true; $('#sheet-backdrop').hidden = true; }
let toastT;
function toast(msg) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div'); t.className = 'toast'; t.role = 'status'; t.textContent = msg; document.body.append(t);
  clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 4000);
}

// ---------- boot ----------
$('#field-switch').onclick = () => (state.fields.length ? openFieldList() : openFieldForm());
$('#sheet-backdrop').onclick = closeSheet;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
window.addEventListener('hashchange', () => { document.querySelector('.toast')?.remove(); render(); window.scrollTo(0, 0); });
window.addEventListener('online', () => refresh());
window.addEventListener('offline', render);

if (!state.fields.length) { state.fields.push(Store.demoField(localToday())); state.activeId = 'demo'; persist(); }
refresh();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => { /* not available in this context */ });
}
