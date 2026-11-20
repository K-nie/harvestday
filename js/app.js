import * as E from './engine.js';
import { loadWeather, reverseLabel } from './data.js';
import * as Store from './store.js';

export const APP_NAME = 'Harvest';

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
  maturity: ['Black layer', 'Dark line at kernel base'],
  harvest: ['Harvested', 'The day you harvested'],
  note: ['Note', 'Anything else'],
  photo: ['Photo', ''],
};

let state = Store.load();
const ctx = { wx: null, est: null, risk: null, harvest: null, advice: null, error: null, loading: false, chat: [] };

function active() { return state.fields.find((f) => f.id === state.activeId) || state.fields[0] || null; }
function persist() { if (!Store.save(state)) toast('Could not save on this phone. Storage may be full.'); }

// ---------- computing ----------
async function refresh({ force = false } = {}) {
  const f = active();
  if (!f) { render(); return; }
  ctx.loading = true; ctx.error = null; render();
  try { ctx.wx = await loadWeather(f, { force }); compute(); }
  catch (e) { ctx.error = e.message; }
  ctx.loading = false;
  render();
}

function compute() {
  const f = active();
  if (!f || !ctx.wx) return;
  const today = ctx.wx.today || localToday();
  const logs = f.logs.filter((l) => ['emergence', 'leaves', 'tassel', 'silk', 'maturity'].includes(l.type));
  try {
    ctx.est = E.estimate({ field: f, logs, daily: ctx.wx.daily, today });
    ctx.risk = E.floweringRisk(ctx.est, { awc: ctx.wx.soil?.awc });
    ctx.harvest = E.harvestWindow(ctx.est);
    ctx.error = null;
  } catch (e) { ctx.est = null; ctx.error = e.message; }
  ctx.advice = null;
}
function advice() {
  if (!ctx.advice && ctx.wx) ctx.advice = E.plantingAdvice({ daily: ctx.wx.daily, fromIso: ctx.wx.today || localToday(), awc: ctx.wx.soil?.awc });
  return ctx.advice;
}

// ---------- render ----------
function render() {
  const route = location.hash.slice(1) || 'home';
  document.querySelectorAll('.tabs a').forEach((a) => {
    if (a.dataset.tab === route) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const f = active();
  $('#fs-name').textContent = f ? f.name : 'Add a field';
  const v = $('#view');
  if (!f) { v.innerHTML = viewWelcome(); bindWelcome(); return; }
  const views = { home: viewHome, log: viewLog, plan: viewPlan, ask: viewAsk };
  v.innerHTML = notices() + (views[route] || viewHome)(f);
  bindCommon(f);
  binders[route]?.(f);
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
  if (ctx.wx?.simulated) out.push(`<span class="tag">Demo</span>Simulated weather. The weather services could not be reached, so these dates only show how the app works. <a href="#" data-act="retry">Try again</a>`);
  else if (!navigator.onLine || ctx.wx?.offline) out.push(`<span class="tag">Offline</span>Using weather saved ${ago(ctx.wx.fetchedAt)}.`);
  if (f?.example) out.push(`<b>Example field.</b> <a href="#" data-act="new-field">Add your own field</a>`);
  for (const w of ctx.wx?.warnings || []) out.push(esc(w));
  if (!out.length) return '';
  return `<div class="notices">${out.map((n) => `<div class="notice"><div class="wrap">${n}</div></div>`).join('')}</div>`;
}

// ---------- drawings ----------
function plantSVG(stage) {
  const code = stage.code;
  const repro = code.startsWith('R');
  const vt = code === 'VT' || repro;
  const dry = code === 'R5' || code === 'R6';
  const leaves = repro || vt ? 13 : Math.max(0, Math.min(13, stage.leaves || (code === 'VE' ? 1 : 0)));
  const grow = repro || vt ? 1 : Math.min(1, 0.18 + 0.82 * (stage.pct / 0.48));
  const ground = 160, top = ground - 26 - 116 * grow;
  const leafFill = dry ? 'var(--husk)' : 'var(--leaf-lite)';
  let leafSvg = '';
  for (let i = 0; i < leaves; i++) {
    const t = (i + 1) / (leaves + 1.5);
    const y = ground - 6 - (ground - 6 - top) * t;
    const dir = i % 2 ? 1 : -1;
    const len = 26 + 18 * Math.sin(Math.PI * Math.min(1, t * 1.1)) * Math.min(1, grow + 0.2);
    leafSvg += `<path d="M56 ${y.toFixed(1)} q ${dir * len * 0.5} ${-len * 0.42} ${dir * len} ${len * 0.05} q ${-dir * len * 0.5} ${-len * 0.12} ${-dir * len} ${len * 0.22}z" style="fill:${leafFill}"/>`;
  }
  const tassel = vt ? `<g style="stroke:var(--kernel)" stroke-width="2" stroke-linecap="round" fill="none"><path d="M56 ${top} v-18"/><path d="M56 ${top - 6} l-9 -9M56 ${top - 6} l9 -9M56 ${top - 1} l-12 -5M56 ${top - 1} l12 -5"/></g>` : '';
  const cobY = ground - (ground - top) * 0.5;
  const cob = repro ? `<g><ellipse cx="65" cy="${cobY}" rx="7" ry="17" transform="rotate(14 65 ${cobY})" style="fill:${code === 'R1' || code === 'R2' ? 'var(--leaf-lite)' : 'var(--kernel)'};stroke:var(--leaf)" stroke-width="1.5"/>${code === 'R1' || code === 'R2' ? `<path d="M69 ${cobY - 16} q 6 -6 4 -12 M70 ${cobY - 15} q 9 -3 9 -9" style="stroke:var(--kernel)" stroke-width="1.6" fill="none"/>` : ''}</g>` : '';
  return `<svg class="plant" viewBox="0 0 112 168" role="img" aria-label="Drawing of a maize plant at stage ${esc(code)}">
    <g class="grow"><path d="M56 ${ground} V ${top}" style="stroke:${dry ? 'var(--husk)' : 'var(--leaf-lite)'}" stroke-width="4" stroke-linecap="round"/>${leafSvg}${cob}${tassel}</g>
    <path d="M6 ${ground + 1} H106" style="stroke:var(--on-soil-2)" stroke-width="1.5"/>
    <path d="M14 ${ground + 6} h10 M40 ${ground + 6} h14 M70 ${ground + 6} h8 M88 ${ground + 6} h10" style="stroke:var(--soil-2)" stroke-width="2"/>
  </svg>`;
}

function ruler(est, harvest) {
  const W = 360, x0 = 2, x1 = W - 2;
  const end = Math.max(E.diffDays(harvest.end, est.sowing), est.todayIdx) + 3;
  const x = (d) => x0 + ((x1 - x0) * Math.max(0, Math.min(end, d))) / end;
  const sd = (iso) => E.diffDays(iso, est.sowing);
  const t = est.todayIdx;
  const yB = 30, hB = 14;
  const seg = (a, b, style, extra = '') => `<rect x="${x(a).toFixed(1)}" y="${yB}" width="${Math.max(2, x(b) - x(a)).toFixed(1)}" height="${hB}" style="${style}" ${extra}/>`;
  let ticks = '';
  for (let d = 7; d < end; d += 7) ticks += `<path d="M${x(d).toFixed(1)} ${yB + hB} v4" style="stroke:var(--ink-2)" stroke-width="1"/>`;
  const m0 = new Date(est.sowing + 'T00:00:00Z');
  for (let m = 1; m < 14; m++) {
    const iso = new Date(Date.UTC(m0.getUTCFullYear(), m0.getUTCMonth() + m, 1)).toISOString().slice(0, 10);
    const d = sd(iso);
    if (d <= 0 || d >= end) continue;
    ticks += `<path d="M${x(d).toFixed(1)} ${yB - 4} v${hB + 14}" style="stroke:var(--ink)" stroke-width="1.5"/><text x="${(x(d) + 3).toFixed(1)}" y="${yB + hB + 15}">${fmt(iso, { month: 'short' }).toUpperCase()}</text>`;
  }
  const near = (d) => t >= 0 && Math.abs(x(d) - x(t)) < 46;
  const lab = (d, txt) => (near(d) ? '' : `<text class="t-strong" x="${Math.min(x1 - 30, Math.max(x0 + 30, x(d))).toFixed(1)}" y="${yB - 8}" text-anchor="middle">${txt}</text>`);
  const p10 = x(est.mat.p10), p90 = x(est.mat.p90);
  return `<svg class="ruler" viewBox="0 0 ${W} 100" role="img" aria-label="Season from sowing to harvest. Today is day ${Math.max(0, t)}.">
    <defs><pattern id="hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" style="fill:var(--sheet)"/><path d="M0 0v5" style="stroke:var(--husk)" stroke-width="2.4"/></pattern></defs>
    <rect x="${x0}" y="${yB}" width="${x1 - x0}" height="${hB}" style="fill:var(--paper)"/>
    ${seg(0, est.silk.p10, 'fill:var(--leaf)')}
    ${seg(est.silk.p10, est.silk.p90, 'fill:var(--kernel)')}
    ${seg(est.silk.p90, est.mat.p50, 'fill:var(--husk)')}
    ${seg(est.mat.p50, sd(harvest.end), 'fill:url(#hatch)')}
    ${ticks}
    ${lab(est.silk.p50, 'FLOWERING')}
    ${lab(sd(harvest.start) + 6, 'HARVEST')}
    ${t >= 0 ? `<path d="M${x(t).toFixed(1)} ${yB - 12} V ${yB + hB + 4}" style="stroke:var(--heat)" stroke-width="2.5"/><circle cx="${x(t).toFixed(1)}" cy="${yB - 13}" r="3.5" style="fill:var(--heat)"/><text x="${Math.min(x1 - 26, Math.max(x0 + 22, x(t))).toFixed(1)}" y="${yB - 20}" text-anchor="middle" style="fill:var(--heat)" class="t-strong">TODAY</text>` : ''}
    <path d="M${p10.toFixed(1)} 78 v8 M${p10.toFixed(1)} 82 H${p90.toFixed(1)} M${p90.toFixed(1)} 78 v8" style="stroke:var(--ink)" stroke-width="2" fill="none"/>
    <circle cx="${x(est.mat.p50).toFixed(1)}" cy="82" r="4" style="fill:var(--kernel);stroke:var(--ink)" stroke-width="1.5"/>
    <text x="${Math.min(x1, Math.max(x0 + 70, (p10 + p90) / 2)).toFixed(1)}" y="98" text-anchor="middle" class="t-strong">MATURE · 8 IN 10 OUTCOMES</text>
  </svg>
  <div class="ruler-key"><span><i style="background:var(--leaf)"></i>Growing</span><span><i style="background:var(--kernel)"></i>Flowering</span><span><i style="background:var(--husk)"></i>Filling grain</span><span><i style="background:repeating-linear-gradient(45deg,var(--husk) 0 2px,transparent 2px 5px)"></i>Drying in field</span></div>`;
}

function rainChart(h) {
  if (!h.days.length) return '';
  const W = 360, n = h.days.length, bw = W / n, base = 64, top = 14;
  const bestSet = h.best ? [h.best.from, E.addDays(h.best.from, 1), h.best.to] : [];
  const bars = h.days.map((d, i) => {
    const hh = Math.max(2, d.pRain * (base - top));
    const best = bestSet.includes(d.date);
    return `<rect x="${(i * bw + 0.6).toFixed(1)}" y="${(base - hh).toFixed(1)}" width="${Math.max(1, bw - 1.2).toFixed(1)}" height="${hh.toFixed(1)}" style="fill:${best ? 'var(--kernel)' : 'var(--rain)'}"><title>${fmt(d.date)}: ${pct(d.pRain)} chance of rain</title></rect>`;
  }).join('');
  let labels = '';
  for (let i = 0; i < n; i += 7) labels += `<text x="${(i * bw).toFixed(1)}" y="${base + 14}">${fmt(h.days[i].date).toUpperCase()}</text>`;
  const bi = h.best ? h.days.findIndex((d) => d.date === h.best.from) : -1;
  const bracket = bi >= 0 ? `<path d="M${(bi * bw).toFixed(1)} 8 v-4 H${((bi + 3) * bw).toFixed(1)} v4" style="stroke:var(--ink)" stroke-width="1.5" fill="none"/>` : '';
  return `<svg class="rainchart" viewBox="0 0 ${W} ${base + 18}" role="img" aria-label="Chance of rain on each day of the harvest window">
    <path d="M0 ${base} H${W}" style="stroke:var(--ink)" stroke-width="1.5"/>
    <path d="M0 ${top + (base - top) / 2} H${W}" style="stroke:var(--hair)" stroke-dasharray="2 3"/>
    ${bars}${labels}
  </svg>
  <div class="ruler-key"><span><i style="background:var(--rain)"></i>Chance of rain (taller = wetter)</span><span><i style="background:var(--kernel)"></i>Driest 3 days</span></div>`;
}

function forecastTemps(est, risk) {
  const days = est.scenarios[0].days;
  const out = [];
  for (let i = Math.max(0, est.todayIdx + 1); i <= est.lastKnown && out.length < 14; i++) {
    const d = days[i]; if (!d || d.src !== 'fcst') continue;
    const iso = E.addDays(est.sowing, i);
    const fl = iso >= risk.window.start && iso <= risk.window.end;
    out.push(`<div class="${d.tmax >= E.HEAT_T ? 'hot' : ''} ${fl ? 'fl' : ''}"><small>${fmt(iso, { day: 'numeric' })}</small>${Math.round(d.tmax)}°</div>`);
  }
  return out.length ? `<div class="temps" aria-label="Forecast highest temperature for each day">${out.join('')}</div>` : '';
}

// ---------- Home ----------
function viewHome(f) {
  if (ctx.loading && !ctx.est) return `<div class="skeleton"></div><div class="skeleton"></div><p class="wrap muted small" style="padding-block:12px">Getting the weather for your field…</p>`;
  if (ctx.error && !ctx.est) return `<section class="wrap page"><h1 class="page-title">No estimate yet</h1><p>${esc(ctx.error)}</p><button class="btn" data-act="retry">Try again</button></section>`;
  const { est, risk, harvest } = ctx;
  if (!est) return '';
  const planned = est.todayIdx < 0;
  const days = (iso) => E.diffDays(iso, f.sowing);
  const bars = est.confidence === 'High' ? 5 : est.confidence === 'Medium' ? 3 : 1;
  const variety = f.variety ? esc(f.variety) : f.cls in E.CLASSES ? `${E.CLASSES[f.cls].label} variety` : 'Variety unknown';
  const [d, mon] = fmt(est.matDates.p50).split(' ');
  return `
  <section class="hero"><div class="wrap hero-grid">
    <div>
      <div class="label">Mature, most likely</div>
      <div class="big-date">${d} ${mon}</div>
      <p class="hero-range">Likely <b>${fmtRange(est.matDates.p10, est.matDates.p90)}</b>, ${days(est.matDates.p10)} to ${days(est.matDates.p90)} days after sowing.</p>
      <div class="hero-meta">
        <span><span class="meter" aria-hidden="true">${[1, 2, 3, 4, 5].map((i) => `<i class="${i <= bars ? 'on' : ''}"></i>`).join('')}</span>${est.confidence} confidence</span>
        <span>${planned ? `Sowing ${fmt(f.sowing)}` : `Day ${est.todayIdx}`} · ${variety}</span>
      </div>
    </div>
    ${plantSVG(est.stage)}
  </div></section>

  <section class="sheet-rows"><div class="wrap">
    <div class="row-item">
      <div class="row-head"><span class="label">Season</span><span class="src-tag">${esc(f.place || reverseLabel(f.lat, f.lon))}</span></div>
      ${ruler(est, harvest)}
      <p class="why">${esc(est.reason)}</p>
    </div>
    <div class="row-item">
      <span class="label">Growth stage now</span>
      <div class="stage-line"><div class="stage-code">${esc(est.stage.code)}</div>
      <div><div class="row-title">${esc(est.stage.name)}</div>
      <div class="muted small">${planned ? `Flowering expected around ${fmt(est.silkDates.p50)}` : est.stage.code.startsWith('R') ? 'Flowering has started or passed' : `Flowering expected ${fmtRange(est.silkDates.p10, est.silkDates.p90)}`}</div></div></div>
    </div>
  </div></section>

  ${alertBand(risk, est)}

  <section class="sheet-rows"><div class="wrap">
    <div class="row-item">
      <div class="row-head"><span class="label">Harvest window</span><span class="src-tag">${harvest.best?.fcst ? 'From forecast' : 'From past years'}</span></div>
      <div class="row-title">${fmtRange(harvest.start, harvest.end)}</div>
      ${harvest.best ? `<p>Driest stretch ${harvest.best.fcst ? 'in the forecast' : 'in past years'}: <b>${fmtRange(harvest.best.from, harvest.best.to)}</b>.</p>` : ''}
      ${rainChart(harvest)}
      <p class="why">This allows about ${harvest.dryDownDays} days for the grain to dry in the field after it matures. The forecast covers 16 days, so the window firms up as harvest gets closer.</p>
      <button class="textbtn" data-act="sms">Copy as SMS reminder</button>
    </div>
  </div></section>

  <div class="wrap" style="padding-top:18px">
    <div class="quick">
      <button data-act="photo"><svg viewBox="0 0 24 24"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>Photo</button>
      <a href="#log"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Log</a>
      <a href="#ask"><svg viewBox="0 0 24 24"><path d="M4 5h16v11H10l-6 4z"/></svg>Ask</a>
    </div>
    <input type="file" accept="image/*" capture="environment" id="photo-input" hidden>
    <footer class="src">Weather: ${esc((ctx.wx.sources || []).join(', '))}. Soil: ${esc(ctx.wx.soil?.src || '')}${ctx.wx.soil?.awc ? `, holds about ${ctx.wx.soil.awc} mm of water per metre` : ''}. After the forecast, the rest of the season is run once with each of the last ${est.nYears} years. <a href="#" data-act="about">How this works</a></footer>
  </div>`;
}

function alertBand(risk, est) {
  if (risk.past) return `<section class="alert-band calm"><div class="wrap"><span class="label">Flowering</span><div class="alert-title">Flowering is over</div><p>Heat and drought at flowering are no longer a risk this season.</p></div></section>`;
  const temps = risk.inForecast ? forecastTemps(est, risk) : '';
  if (risk.heatDays.length) {
    const hottest = risk.heatDays.reduce((a, d) => (d.tmax > a.tmax ? d : a));
    const n = risk.heatDays.length;
    return `<section class="alert-band heat" role="alert"><div class="wrap" style="display:grid;gap:10px">
      <span class="label">Heat alert · flowering</span>
      <div class="alert-title">${n} day${n > 1 ? 's' : ''} at ${E.HEAT_T}°C or hotter from ${fmt(risk.heatDays[0].date)}</div>
      <p>Up to ${Math.round(hottest.tmax)}°C on ${fmt(hottest.date)}, while your maize is flowering. Heat now can stop kernels from forming. If you can irrigate, water early in the morning on these days.</p>
      ${temps}<p class="small" style="opacity:.85">Forecast highest temperature by date. Underlined days fall in the flowering window.</p>
    </div></section>`;
  }
  if (risk.droughtDays.length) {
    return `<section class="alert-band dry" role="alert"><div class="wrap" style="display:grid;gap:10px">
      <span class="label">Drought alert · flowering</span>
      <div class="alert-title">Soil runs short of water from ${fmt(risk.droughtDays[0].date)}</div>
      <p>The water balance for your soil shows the crop short of water while it flowers. Mulch, or irrigate if you can.</p>${temps}
    </div></section>`;
  }
  const hc = Math.round(risk.heatChance * 100), dc = Math.round(risk.droughtChance * 100);
  return `<section class="alert-band calm"><div class="wrap" style="display:grid;gap:10px">
    <span class="label">Heat and drought at flowering</span>
    <div class="alert-title">${risk.inForecast ? 'Nothing forecast' : `Flowering ${fmtRange(risk.window.start, risk.window.end)}`}</div>
    <p>${risk.inForecast ? '' : 'Too far ahead for the forecast. '}In the last ${risk.nYears} years, ${hc}% had 2 or more days at ${E.HEAT_T}°C in this window and ${dc}% ran short of water. You will get an alert when the forecast reaches flowering.</p>
    ${temps}
  </div></section>`;
}

// ---------- Log ----------
const HELP = {
  emergence: 'The day most seedlings broke through the soil.',
  leaves: 'Count the leaves with a visible collar, where the leaf meets the stem, on 5 plants. Enter the average.',
  tassel: 'The day you first see tassels on most plants.',
  silk: 'The day silks show on about half the plants. This record narrows the range the most.',
  maturity: 'Break a cob. Kernels at the base show a dark line (the black layer) when the grain is fully formed.',
  harvest: 'The day you harvested. It improves forecasts for other farmers nearby.',
  note: '',
};
function viewLog(f) {
  const today = localToday();
  const logs = [...f.logs].sort((a, b) => b.date.localeCompare(a.date));
  const next = !f.logs.some((l) => l.type === 'emergence') ? 'emergence' : !f.logs.some((l) => l.type === 'silk' || l.type === 'tassel') ? 'leaves' : 'maturity';
  return `<section class="wrap page">
    <div style="display:grid;gap:6px"><span class="label">${esc(f.name)}</span><h1 class="page-title">Log what you see</h1>
    <p class="muted">Each record narrows the maturity range. Most useful next: <b style="color:var(--ink)">${LOG_TYPES[next][0].toLowerCase()}</b>.</p></div>
    <form id="log-form">
      <fieldset><legend>What did you see?</legend>
        <div class="tiles">${['emergence', 'leaves', 'tassel', 'silk', 'maturity', 'harvest'].map((t) => `<label><input type="radio" name="type" value="${t}" ${t === next ? 'checked' : ''}><b>${LOG_TYPES[t][0]}</b><small>${LOG_TYPES[t][1]}</small></label>`).join('')}</div>
      </fieldset>
      <p class="muted small" id="log-help"></p>
      <div class="two">
        <label class="field" for="log-date"><span>Date</span><input type="date" id="log-date" name="date" value="${today}" max="${today}" min="${f.sowing}" required></label>
        <label class="field" for="log-value" id="log-value-wrap"><span>Leaves</span><input type="number" id="log-value" name="value" min="1" max="25" step="1" inputmode="numeric" placeholder="8"></label>
      </div>
      <label class="field" for="log-note"><span>Note <span class="hint" style="text-transform:none;letter-spacing:0">optional</span></span><input id="log-note" name="note" maxlength="140"></label>
      <button class="btn kernel" type="submit">Save record</button>
    </form>
    <div style="display:grid;gap:10px">
      <div class="row-head"><h2 style="font-size:26px">Records</h2><button class="btn line" data-act="photo" style="min-height:40px;font-size:15px;padding:6px 12px">Add photo</button></div>
      <input type="file" accept="image/*" capture="environment" id="photo-input" hidden>
      ${logs.length ? `<ul class="records">${logs.map((l) => `<li><div class="d">${fmt(l.date, { day: 'numeric' })} ${fmt(l.date, { month: 'short' })}<small>${fmt(l.date, { year: 'numeric' })}</small></div><div><b>${esc(LOG_TYPES[l.type]?.[0] || l.type)}${l.type === 'leaves' ? `: ${esc(l.value)} leaves` : ''}</b>${l.note ? `<div class="small muted">${esc(l.note)}</div>` : ''}${l.photo ? `<img src="${l.photo}" alt="Field photo">` : ''}</div><button class="x" data-del="${l.id}" aria-label="Delete record">✕</button></li>`).join('')}</ul>` : '<p class="muted">No records yet.</p>'}
      <p class="small muted">Photos stay on this phone with your records. Reading the growth stage from a photo comes in a later version, and your photos will help train it.</p>
    </div>
  </section>`;
}

// ---------- Plan ----------
function viewPlan(f) {
  if (!ctx.wx) return `<div class="skeleton"></div>`;
  let a;
  try { a = advice(); } catch (e) { return `<section class="wrap page"><p>Could not work out planting advice: ${esc(e.message)}</p></section>`; }
  if (!a?.best) return `<section class="wrap page"><p>Not enough weather history at this location for planting advice.</p></section>`;
  const b = a.best;
  const shade = (s) => `background: color-mix(in srgb, var(--leaf) ${Math.round(6 + 84 * s)}%, var(--sheet)); color: ${s > 0.5 ? 'var(--sheet)' : s === 0 ? 'var(--ink-2); font-weight:500' : 'var(--ink)'}`;
  const issues = [];
  if (b.establish < 0.9) issues.push(`rain too weak to establish the crop in ${pct(1 - b.establish)} of years`);
  if (b.heat > 0) issues.push(`heat at flowering in ${pct(b.heat)}`);
  if (b.dryFlower > 0) issues.push(`dry soil at flowering in ${pct(b.dryFlower)}`);
  if (b.dryFill > 0) issues.push(`rain ending before the grain filled in ${pct(b.dryFill)}`);
  let lastMonth = '';
  return `<section class="verdict"><div class="wrap" style="display:grid;gap:8px">
    <span class="label">Planting advice · ${esc(f.place || reverseLabel(f.lat, f.lon))}</span>
    <h2>Sow ${an(E.CLASSES[b.cls].label.toLowerCase())} variety around ${fmt(b.sow)}</h2>
    <p>${b.success < 0.3 ? 'No date in the next 12 months worked well in most past seasons here. This was the best: it' : 'It'} worked in <b>${pct(b.success)}</b> of the last ${b.n} seasons and matures in about ${b.days} days.${issues.length ? ` Watch for ${issues.join(', ')}.` : ''}</p>
  </div></section>
  <section class="wrap page">
    <div style="display:grid;gap:4px"><h2 style="font-size:26px">Good seasons by sowing date</h2><p class="muted small">Share of past seasons with no major setback, for each maturity class.</p></div>
    <div class="grid-wrap"><table class="plan">
      <thead><tr><th>Sow on</th>${a.classes.map((c) => `<th>${E.CLASSES[c].label}</th>`).join('')}</tr></thead>
      <tbody>${a.rows.map((r) => {
        const m = r.sow.slice(0, 7); const newMonth = m !== lastMonth; lastMonth = m;
        return `<tr class="${newMonth ? 'month' : ''}"><th>${fmt(r.sow)}</th>${a.classes.map((c) => { const cell = r.cells[c]; if (!cell) return '<td>–</td>'; const isBest = r.sow === b.sow && c === b.cls; return `<td class="${isBest ? 'best' : ''}" style="${shade(cell.success)}" title="Establishment ${pct(cell.establish)}, heat at flowering ${pct(cell.heat)}, dry flowering ${pct(cell.dryFlower)}, dry grain fill ${pct(cell.dryFill)}; about ${cell.days} days">${Math.round(cell.success * 100)}</td>`; }).join('')}</tr>`;
      }).join('')}</tbody>
    </table></div>
    <div class="legend"><span><i style="${shade(0.05)}"></i>Few good seasons</span><span><i style="${shade(0.95)}"></i>Most seasons good</span><span><i style="box-shadow:inset 0 0 0 3px var(--ink)"></i>Best</span></div>
    <p class="small muted">Numbers are percentages. A setback is any of: less than 25 mm of rain in the 2 weeks after sowing, or a dry spell over 10 days in the first month; 2 or more days at ${E.HEAT_T}°C around flowering; dry soil at flowering; or rain ending while the grain fills. Uses the forecast where it reaches, then ${b.n} past years of weather and your soil's water holding.</p>
  </section>`;
}

// ---------- Ask ----------
function viewAsk(f) {
  const prompts = ['When will my maize be ready?', 'When should I harvest?', 'Is there a heat risk?', 'Why is the range so wide?', 'What should I log next?', 'When should I plant next season?'];
  return `<section class="wrap page">
    <div style="display:grid;gap:6px"><span class="label">${esc(f.name)}</span><h1 class="page-title">Ask about your field</h1></div>
    <div class="qa" id="chat">
      ${ctx.chat.length ? '' : `<div class="qa-item intro"><div class="qa-a">I explain the forecast in plain words. The dates come from the estimate on the Field tab.</div></div>`}
      ${ctx.chat.map((m) => `<div class="qa-item"><div class="qa-q">${esc(m.q)}</div><div class="qa-a">${esc(m.a)}</div></div>`).join('')}
    </div>
    <form class="ask-form" id="ask-form"><label class="field" for="ask-input"><span>Your question</span><input id="ask-input" name="q" autocomplete="off" placeholder="When will it be ready?"></label><button class="btn" type="submit">Ask</button></form>
    <div class="prompts">${prompts.map((q) => `<button data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <p class="small muted">Local languages and voice come in a later version.</p>
  </section>`;
}

// ---------- Welcome / forms ----------
function viewWelcome() {
  return `<section class="welcome"><div class="wrap" style="display:grid;gap:16px">
    <h1>Know when your maize is ready</h1>
    <p style="color:var(--on-soil-2)">Add a field with its location and sowing date. ${APP_NAME} gets the weather and soil for that spot and gives you a maturity range, a harvest window and heat or drought alerts at flowering.</p>
    <button class="btn kernel" data-act="new-field">Add a field</button>
    <button class="btn line" style="color:var(--on-soil);border-color:var(--on-soil-2)" data-act="demo">See an example field</button>
  </div></section>`;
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
  const known = E.VARIETIES.some((v) => v.name === f.variety);
  openSheet(`<h2>${existing ? 'Edit field' : 'Add a field'}</h2>
  <form id="field-form">
    <label class="field" for="ff-name"><span>Field name</span><input id="ff-name" name="name" value="${esc(f.name)}" required maxlength="40" placeholder="River plot"></label>
    <div class="gps-row"><span class="label">Location</span><button type="button" class="btn line" id="ff-gps" style="min-height:40px;font-size:15px;padding:6px 12px">Use my location</button></div>
    <div class="two">
      <label class="field" for="ff-lat"><span>Latitude</span><input id="ff-lat" name="lat" value="${esc(f.lat)}" inputmode="decimal" required pattern="-?\\d+(\\.\\d+)?"></label>
      <label class="field" for="ff-lon"><span>Longitude</span><input id="ff-lon" name="lon" value="${esc(f.lon)}" inputmode="decimal" required pattern="-?\\d+(\\.\\d+)?"></label>
    </div>
    <label class="field" for="ff-place"><span>Place name <span class="hint" style="text-transform:none;letter-spacing:0">optional</span></span><input id="ff-place" name="place" value="${esc(f.place || '')}" maxlength="40"></label>
    <label class="field" for="ff-sow"><span>Sowing date</span><input type="date" id="ff-sow" name="sowing" value="${esc(f.sowing)}" required><span class="hint">A future date gives you a plan.</span></label>
    <label class="field" for="ff-var"><span>Variety</span>
      <select id="ff-var" name="variety">
        <option value="">I don't know</option>
        ${E.VARIETIES.map((v) => `<option ${f.variety === v.name ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}
        <option value="__other" ${f.variety && !known ? 'selected' : ''}>Other (type it)</option>
      </select></label>
    <input id="ff-var-other" name="varietyOther" aria-label="Variety name" placeholder="Variety name" value="${esc(f.variety && !known ? f.variety : '')}" maxlength="40">
    <fieldset><legend>Maturity on the seed bag</legend>
      <div class="tiles five">${[['unknown', 'Not sure'], ['early', 'Early'], ['medium', 'Medium'], ['late', 'Late'], ['verylate', 'V. late']].map(([k, l]) => `<label><input type="radio" name="cls" value="${k}" ${f.cls === k ? 'checked' : ''}><b>${l}</b></label>`).join('')}</div>
    </fieldset>
    <button class="btn kernel" type="submit">${existing ? 'Save changes' : 'Add field'}</button>
    ${existing ? '<button type="button" class="btn warn" id="ff-del">Delete this field</button>' : ''}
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
      (p) => { form.lat.value = p.coords.latitude.toFixed(4); form.lon.value = p.coords.longitude.toFixed(4); $('#ff-gps').textContent = 'Found'; },
      (e) => { $('#ff-gps').textContent = 'Use my location'; toast(e.code === 1 ? 'Location permission was refused. Type the coordinates instead.' : 'Could not get a location. Try again outside.'); },
      { enableHighAccuracy: true, timeout: 20000 });
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const lat = +form.lat.value, lon = +form.lon.value;
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return toast('Latitude must be between -90 and 90, and longitude between -180 and 180.');
    const variety = form.variety.value === '__other' ? form.varietyOther.value.trim() : form.variety.value;
    const data = { name: form.name.value.trim(), lat, lon, place: form.place.value.trim(), sowing: form.sowing.value, cls: form.cls.value, variety };
    if (existing) Object.assign(existing, data, { example: false });
    else { const nf = { id: Store.uid(), logs: [], ...data }; state.fields.push(nf); state.activeId = nf.id; }
    persist(); closeSheet(); ctx.est = null; ctx.chat = []; location.hash = '#home'; refresh();
  };
  if (existing) $('#ff-del').onclick = (e) => {
    const b = e.currentTarget;
    if (b.dataset.armed) {
      state.fields = state.fields.filter((x) => x.id !== existing.id);
      state.activeId = state.fields[0]?.id || null; persist(); closeSheet(); ctx.est = null; refresh();
    } else { b.dataset.armed = '1'; b.textContent = 'Tap again to delete it and its records'; }
  };
}

function openFieldList() {
  const f = active();
  openSheet(`<h2>Your fields</h2>
  <ul class="fieldlist">${state.fields.map((x) => `<li><button data-pick="${x.id}" aria-current="${x.id === f?.id}"><b>${esc(x.name)}</b><span class="small muted">${esc(x.place || reverseLabel(x.lat, x.lon))} · sown ${fmt(x.sowing)}</span></button></li>`).join('')}</ul>
  <div class="two"><button class="btn kernel" data-act="new-field">Add field</button>${f ? '<button class="btn line" data-act="edit-field">Edit field</button>' : ''}</div>
  <button class="textbtn" data-act="refresh">Refresh the weather now</button>`);
  $('#sheet').querySelectorAll('[data-pick]').forEach((b) => b.onclick = () => { state.activeId = b.dataset.pick; persist(); closeSheet(); ctx.est = null; ctx.chat = []; refresh(); });
}

function openAbout() {
  openSheet(`<h2>How ${APP_NAME} works</h2>
  <p>Maize develops with warmth, not with calendar days. ${APP_NAME} adds up each day's warmth above 10°C (growing degree days, capped at 30°C) from the weather at your field.</p>
  <p>How much warmth your variety needs is not known in advance, so it starts from typical values for its maturity class, or all classes if you're not sure. Each record you log, such as emergence, leaf counts or silking, checks that guess against what your crop is doing, and the range narrows.</p>
  <p>Weather after today is uncertain. ${APP_NAME} uses the 16-day forecast, then runs the rest of the season once with each of the last ${ctx.est?.nYears || 10} years' weather. The range covers 8 in 10 of those outcomes.</p>
  <p class="small muted">Data: Open-Meteo forecast and historical reanalysis (ERA5), NASA POWER as a backup, ISRIC SoilGrids for soil texture. Starting values for each maturity class are placeholders until they are fitted to variety trial data. Everything you log stays on this phone.</p>
  <button class="btn line" data-close>Close</button>`);
}

// ---------- bindings ----------
const binders = {
  log(f) {
    const form = $('#log-form');
    const sync = () => { const t = form.type.value; $('#log-value-wrap').hidden = t !== 'leaves'; form.value.required = t === 'leaves'; $('#log-help').textContent = HELP[t] || ''; };
    form.querySelectorAll('input[name=type]').forEach((r) => (r.onchange = sync)); sync();
    form.onsubmit = (e) => {
      e.preventDefault();
      const rec = { id: Store.uid(), type: form.type.value, date: form.date.value, note: form.note.value.trim() || undefined };
      if (rec.type === 'leaves') rec.value = +form.value.value;
      if (rec.date < f.sowing) return toast('That date is before sowing.');
      f.logs.push(rec); persist();
      const before = ctx.est?.width;
      compute(); render();
      toast(before != null && ctx.est ? `Saved. The range is now ${ctx.est.width} days wide (was ${before}).` : 'Saved.');
    };
    $('#view').querySelectorAll('[data-del]').forEach((b) => b.onclick = () => {
      f.logs = f.logs.filter((l) => l.id !== b.dataset.del); persist(); compute(); render(); toast('Record deleted.');
    });
  },
  ask(f) {
    const ask = (q) => {
      let a;
      try { a = E.answer(q, { est: ctx.est, risk: ctx.risk, harvest: ctx.harvest, logs: f.logs, advice: advice(), fmt }); }
      catch { a = 'I could not work that out from the data I have.'; }
      ctx.chat.push({ q, a });
      render();
      $('#chat').lastElementChild?.scrollIntoView({ block: 'nearest' });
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
    const text = `${APP_NAME} · ${f.name}: maize likely mature ${fmtRange(est.matDates.p10, est.matDates.p90)}. Harvest ${fmtRange(h.start, h.end)}${h.best ? `, driest ${fmtRange(h.best.from, h.best.to)}` : ''}.`;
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

// ---------- drawer, toast ----------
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
document.title = APP_NAME;
$('#brand-name').textContent = APP_NAME;
$('#field-switch').onclick = () => (state.fields.length ? openFieldList() : openFieldForm());
$('#sheet-backdrop').onclick = closeSheet;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
window.addEventListener('hashchange', () => { document.querySelector('.toast')?.remove(); render(); window.scrollTo(0, 0); });
window.addEventListener('online', () => refresh());
window.addEventListener('offline', render);

if (!state.fields.length) { state.fields.push(Store.demoField(localToday())); state.activeId = 'demo'; persist(); }
refresh();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => { /* not available here */ });
}
