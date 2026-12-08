// Farm team screens: the first screen (role, crop, field), the manager's plot
// board, the worker's Today list, recording work on a plot, and the field screen
// for crops other than maize. The rules live in board.js and crops.js.
import * as E from './engine.js';
import * as B from './board.js';
import * as C from './crops.js';
import * as D from './dash.js';
import * as G from './guide.js';
import { loadWeather } from './data.js';

export const ROLES = {
  manager: { label: 'Manager', sub: 'Decisions, plots, team and money', home: 'dash' },
  supervisor: { label: 'Supervisor', sub: 'Jobs and people on one block', home: 'today' },
  worker: { label: 'Worker', sub: 'My next job and my week', home: 'today' },
  farmer: { label: 'Farmer', sub: 'My own fields and their dates', home: 'home' },
  agent: { label: 'Extension agent', sub: 'The farmers I advise', home: 'farms' },
};
export const FARM_ROUTES = ['start', 'board', 'today', 'dash', 'team', 'money', 'more', 'record', 'week'];
export const TEAM_ROLES = ['manager', 'supervisor', 'worker'];

const svg = (p, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
export const ICON = {
  manager: svg('<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M8.5 10h7M8.5 14h7M8.5 18h4"/>'),
  worker: svg('<path d="M5 20l9-9"/><path d="M13 6c2-2 5-2 6 0l-4 4c-1.5-.5-2.5-1.5-2-4z"/><circle cx="7" cy="6" r="2"/>'),
  farmer: svg('<path d="M4 11h16"/><path d="M7 11c0-3 2-6 5-6s5 3 5 6"/><path d="M8 15c1 3 2.5 5 4 5s3-2 4-5"/>'),
  agent: svg('<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.5a3 3 0 010 5M18 14.5c1.8.8 3 2.6 3 5.5"/>'),
  drop: svg('<path d="M12 3c3.5 4.6 6 7.8 6 11a6 6 0 01-12 0c0-3.2 2.5-6.4 6-11z"/>'),
  sack: svg('<path d="M8 6h8l-1-3H9z"/><path d="M8 6c-3 3-4 7-3 12a2 2 0 002 2h10a2 2 0 002-2c1-5 0-9-3-12"/><path d="M10 13h4"/>'),
  spray: svg('<rect x="7" y="9" width="8" height="12" rx="2"/><path d="M9 9V6h4v3M13 6h3l2-2M18 7h2M18 10l2 1M18 4l2-1"/>'),
  eye: svg('<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/>'),
  hoe: svg('<path d="M4 20L15 9"/><path d="M13 5l6 6-3 1-4-4z"/>'),
  sprout: svg('<path d="M12 21V11"/><path d="M12 14c-3.5 0-6-2.2-6.5-6 3.6.2 6 2 6.5 6zM12 11c.4-3.6 3-5.6 6.5-6-.4 3.8-3 6-6.5 6z"/>'),
  basket: svg('<path d="M4 10h16l-1.6 9a1 1 0 01-1 .8H6.6a1 1 0 01-1-.8z"/><path d="M8 10l4-6 4 6"/>'),
  plant: svg('<path d="M12 21V8"/><path d="M8 4l4 4 4-4"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  chev: svg('<path d="M9 6l6 6-6 6"/>', 'ico'),
  board: svg('<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>'),
  home: svg('<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>'),
  team: svg('<circle cx="8" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M2.5 20c0-3 2.5-5.5 5.5-5.5s5.5 2.5 5.5 5.5M14 15c3.5-.6 7 1.4 7 5"/>'),
  money: svg('<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v.01M18 15v.01"/>'),
  more: svg('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>'),
  week: svg('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4M8 14h2M12 14h2M16 14h.01M8 17h2"/>'),
  pen: svg('<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>'),
  alert: svg('<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17v.01"/>'),
  pin: svg('<path d="M12 21s-6-5.5-6-11a6 6 0 0112 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>'),
  tool: svg('<path d="M14.5 5.5a4 4 0 00-5 5L4 16l4 4 5.5-5.5a4 4 0 005-5L16 12l-4-4z"/>'),
  bug: svg('<ellipse cx="12" cy="14" rx="4.5" ry="6"/><path d="M12 8V20M8 6l2 2M16 6l-2 2M4 12h3.5M16.5 12H20M4.5 18l3-1.5M19.5 18l-3-1.5"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  phone: svg('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a1 1 0 01-1 1A16 16 0 014 5a1 1 0 011-1z"/>'),
  list: svg('<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2"/>'),
};
// Small line drawings of each crop, for the crop picker and plot rows.
export const CROP_ICON = {
  maize: svg('<path d="M12 21V16"/><path d="M9 8c0-3 1.3-5 3-5s3 2 3 5v5c0 2-1.3 3-3 3s-3-1-3-3z"/><path d="M10.5 7h3M10.5 10h3M10.5 13h3"/><path d="M12 16c-2-1-4-3-5-6M12 16c2-1 4-3 5-6"/>'),
  rice: svg('<path d="M6 21c0-7 2-12 6-16"/><path d="M12 5c3 1 5 4 5.5 8"/><path d="M13.5 6.5l2-1M15 9l2-.8M16.3 11.5l1.8-.3M9.5 9l-2-1M8.2 12l-2-.6"/>'),
  sorghum: svg('<path d="M12 21V12"/><path d="M12 12c-3 0-4.5-2.2-4.5-4.5S9.5 3 12 3s4.5 2.2 4.5 4.5S15 12 12 12z"/><path d="M10 6.5h.01M14 6.5h.01M12 5h.01M11 9h.01M13 9h.01"/>'),
  millet: svg('<path d="M12 21v-5"/><rect x="10" y="3" width="4" height="13" rx="2"/><path d="M10 6h4M10 9h4M10 12h4"/>'),
  tomato: svg('<circle cx="12" cy="14" r="6.5"/><path d="M12 7.5V4M9 7l3 1.5L15 7M9.5 9.5l2.5-1 2.5 1"/>'),
  pineapple: svg('<ellipse cx="12" cy="15" rx="5" ry="6"/><path d="M12 9V3M12 9l-3.5-4M12 9l3.5-4M9 13l6 4M15 13l-6 4"/>'),
};

export function createFarm(api) {
  const { esc, fmt, fmtRange, toast, openSheet, closeSheet, localToday } = api;
  const S = () => api.state();
  const ui = { running: false, progress: null };
  const role = () => S().role || null;
  const me = () => (S().me ||= { name: '' });
  const myBlock = () => (role() === 'supervisor' ? me().block || '' : '');
  const plots = (crop = S().crop, { block = myBlock() } = {}) => S().fields.filter((f) => !f.example && (!crop || crop === 'all' || C.cropOf(f) === crop) && (!block || (f.block || '') === block));
  const cropName = (f) => C.profileOf(f).label;
  const short = (iso) => (iso ? fmt(iso) : '');

  // ---------- navigation ----------
  const NAV = {
    manager: [['dash', 'Home', ICON.home], ['board', 'Plots', ICON.board], ['team', 'Team', ICON.team], ['money', 'Money', ICON.money], ['more', 'More', ICON.more]],
    supervisor: [['today', 'Today', ICON.list], ['board', 'Plots', ICON.board], ['team', 'Team', ICON.team], ['record', 'Record', ICON.pen]],
    worker: [['today', 'Today', ICON.list], ['record', 'Record', ICON.pen], ['week', 'My week', ICON.week]],
  };
  // farmer and agent keep the bars app.js and officer-ui.js already draw
  function navHtml(r, farmerNav) {
    const items = NAV[r];
    if (!items) return null;
    const tmp = document.createElement('div'); tmp.innerHTML = farmerNav;
    return items.map(([key, label, ico]) => {
      if (ico) return `<a href="#${key}" data-tab="${key}">${ico}<span class="lbl">${label}</span></a>`;
      const a = tmp.querySelector(`[data-tab="${key}"]`);
      return a ? a.outerHTML : '';
    }).join('');
  }

  // ---------- first screen: role, then crop, then field ----------
  function viewStart() {
    const r = role();
    const team = TEAM_ROLES.includes(r);
    const crop = S().crop || (team ? 'all' : 'maize');
    const blocks = [...new Set(S().fields.filter((f) => !f.example && f.block).map((f) => f.block))].sort();
    const list = r && r !== 'agent' ? plots(crop) : [];
    const roles = Object.entries(ROLES).map(([k, v]) => `<button type="button" role="radio" aria-checked="${k === r}" class="role ${k === r ? 'on' : ''}" data-role="${k}"><span class="circle">${ICON[k]}</span><b>${v.label}</b><small>${esc(v.sub)}</small></button>`).join('');
    const crops = [...(team ? [['all', 'All crops']] : []), ...C.CROP_KEYS.map((k) => [k, C.CROPS[k].label])]
      .map(([k, l]) => `<button type="button" role="radio" aria-checked="${k === crop}" class="crop ${k === crop ? 'on' : ''}" data-crop="${k}">${CROP_ICON[k] || ICON.board}<span>${l}</span></button>`).join('');
    const rows = list.map((f) => `<li><button data-field="${f.id}"><span class="crop-ico">${CROP_ICON[C.cropOf(f)]}</span><span><b>${esc(f.name)}</b><small>${esc(cropName(f))} · ${esc(f.place || '')} · ${C.profileOf(f).start.replace(' date', '').toLowerCase()} ${short(f.sowing)}</small></span>${ICON.chev}</button></li>`).join('');
    const go = r === 'manager' ? '<button class="btn lime" data-go="dash">Open the farm home</button>' : r === 'worker' || r === 'supervisor' ? `<button class="btn lime" data-go="today">Open today's jobs</button>` : '';
    return `<div class="wrap start">
      <div class="page-head"><h1>Who is using ${esc(api.APP_NAME)}?</h1><p class="muted">Choose once. You can change it from the header.</p></div>
      <div class="roles" role="radiogroup" aria-label="Role">${roles}</div>
      ${r === 'agent' ? `<section class="glass panel"><div class="panel-title">Extension agent</div><p class="why">Register the farmers you advise and their fields, plan visits and send SMS reminders. Works offline.</p><button class="btn lime" data-go="agent">Open extension agent mode</button></section>` : ''}
      ${r && r !== 'agent' ? `
      <h2 class="step"><span>2</span>Crop</h2>
      <div class="crops" role="radiogroup" aria-label="Crop">${crops}</div>
      <h2 class="step"><span>3</span>${team ? 'Plot' : 'Field'}</h2>
      ${team ? `<label class="field" for="me-name"><span>Your name <span class="hint">signs your records</span></span><input id="me-name" value="${esc(me().name)}" maxlength="40" autocomplete="name" placeholder="For example Ama Mensah"></label>` : ''}
      ${r === 'supervisor' ? `<label class="field" for="me-block"><span>My block or area</span><select id="me-block"><option value="">All plots</option>${blocks.map((b) => `<option ${b === me().block ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>${blocks.length ? '' : '<span class="hint">A manager names blocks when adding plots.</span>'}</label>` : ''}
      ${list.length ? `<ul class="plotpick">${rows}</ul>` : `<p class="muted">${crop === 'all' ? 'No plots yet.' : `No ${C.CROPS[crop].label.toLowerCase()} ${team ? 'plots' : 'fields'} yet.`}</p>`}
      <div class="two">${go || ''}<button class="btn ${go ? '' : 'lime'}" data-act="new-field">${ICON.plus}Add a ${team ? 'plot' : 'field'}</button></div>
      ${!list.length && r === 'farmer' && crop === 'maize' ? '<button class="btn" data-act="demo">See an example first</button>' : ''}
      ${team ? '<p class="small muted">Until company accounts arrive, plots and records stay on this phone. Sign-in and sharing with every manager come next.</p>' : ''}` : ''}
    </div>`;
  }
  function bindStart(v) {
    v.querySelectorAll('[data-role]').forEach((b) => b.onclick = () => {
      const r = b.dataset.role;
      S().role = r;
      if (r !== 'agent' && S().officer?.on) S().officer.on = false;
      if (r === 'farmer' && (!S().crop || S().crop === 'all')) S().crop = 'maize';
      if (location.hash !== '#start') history.replaceState(history.state, '', '#start'); // stay here for the crop and field steps
      api.persist(); api.render();
    });
    v.querySelectorAll('[data-crop]').forEach((b) => b.onclick = () => { S().crop = b.dataset.crop; api.persist(); api.render(); });
    const nm = v.querySelector('#me-name');
    if (nm) nm.onchange = () => { me().name = nm.value.trim(); api.persist(); };
    const bl = v.querySelector('#me-block');
    if (bl) bl.onchange = () => { me().block = bl.value; api.persist(); api.render(); };
    v.querySelectorAll('[data-field]').forEach((b) => b.onclick = () => api.openField(b.dataset.field));
    v.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => {
      if (b.dataset.go === 'agent') { if (S().officer?.name) { S().officer.on = true; api.persist(); location.hash = '#farms'; } else api.openOfficerSetup(); return; }
      location.hash = `#${b.dataset.go}`;
    });
  }

  // ---------- forecasts for every plot, in the background ----------
  const plotKey = (f) => [f.crop || 'maize', f.lat, f.lon, f.sowing, f.cls, (f.logs || []).map((l) => `${l.type}@${l.date}`).sort().join('|'), (f.jobs || []).filter((j) => j.type === 'water').map((j) => j.date).join('|')].join(';');
  const stale = (f, today) => !f.plot || f.plot.key !== plotKey(f) || f.plot.day !== today;
  function summarizePlot(f, wx, today) {
    let harvest = null, stage = null, warn = null;
    if (C.isMaize(f)) {
      const logs = (f.logs || []).filter((l) => ['emergence', 'leaves', 'tassel', 'silk', 'milkline', 'maturity'].includes(l.type));
      const est = E.estimate({ field: f, logs, daily: wx.daily, today, n: 800, awc: wx.soil?.awc ?? 140, gridElev: wx.elevation ?? null, basis: wx.basis || 'era5' });
      const h = E.harvestWindow(est);
      harvest = { start: h.start, end: h.end, mid: h.mid }; stage = est.stage.name;
    } else {
      const est = C.estimateCrop({ field: f, logs: f.logs || [], daily: wx.daily, today });
      harvest = { start: est.harvest.start, end: est.harvest.end, mid: est.harvest.mid }; stage = est.current.name;
      warn = est.warnings.find((w) => w.code === 'heat' || w.code === 'natural-flowering')?.msg || null;
    }
    const days = [];
    for (let i = 30; i >= 0; i--) { const d = E.addDays(today, -i); if (wx.daily[d]) days.push({ date: d, ...wx.daily[d] }); }
    const water = B.waterUse(f, days, { awc: wx.soil?.awc ?? 140, today });
    let rainSoon = 0;
    for (let i = 1; i <= 3; i++) { const d = wx.daily[E.addDays(today, i)]; if (d) rainSoon += (d.rain || 0) * (d.pop != null ? Math.min(1, d.pop / 100 + 0.2) : 1); }
    const week = [];
    for (let i = 0; i < 7; i++) { const d = E.addDays(today, i), x = wx.daily[d]; if (x) week.push({ date: d, tmax: x.tmax, tmin: x.tmin, rain: x.rain || 0, pop: x.pop ?? null }); }
    D.pushHist(f, today, harvest?.mid);
    return { key: plotKey(f), day: today, harvest, stage, warn, water: { share: water.share }, rainSoon, week, offline: !!wx.offline };
  }
  async function summarizePlots({ force = false } = {}) {
    if (ui.running) return;
    const today = localToday();
    const todo = S().fields.filter((f) => !f.example && f.lat !== '' && f.lat != null && (force || stale(f, today)));
    if (!todo.length) return;
    ui.running = true; ui.progress = { done: 0, total: todo.length };
    paintProgress();
    try {
      for (const f of todo) {
        try { const wx = await loadWeather(f, { shared: true, force }); f.plot = summarizePlot(f, wx, today); } catch { /* tried again next time */ }
        ui.progress.done++; paintProgress();
        await new Promise((r) => setTimeout(r, 0));
      }
    } finally {
      ui.running = false; ui.progress = null;
      api.persist();
      if (FARM_ROUTES.includes(api.route()) && api.route() !== 'start') api.render();
    }
  }
  function paintProgress() {
    const el = document.getElementById('f-progress');
    if (!el) return;
    el.textContent = ui.progress ? `Updating plots: ${ui.progress.done} of ${ui.progress.total}` : '';
    el.hidden = !ui.progress;
  }
  // a plot's jobs from its saved summary, or from what the field screen just worked out
  function jobsFor(f, today = localToday()) {
    const p = f.plot; // may be a day old until the background update finishes
    return B.plotJobs(f, { today, est: p?.harvest ? { harvest: p.harvest } : null, water: p?.water || null, rainSoon: p?.rainSoon ?? null });
  }
  // keep the board in step with what the field screen shows
  function afterCompute(f, ctx) {
    if (f.example || !ctx.wx) return;
    try { f.plot = summarizePlot(f, ctx.wx, localToday()); } catch { /* keep the old one */ }
  }

  // ---------- manager: plot board ----------
  const chip = (j, f) => `<button type="button" class="job ${j.state}" data-job="${j.job}" data-f="${f.id}" title="${esc(j.why)}">${ICON[B.JOB_TYPES[j.job]?.icon] || ICON.plant}<span>${esc(B.JOB_TYPES[j.job]?.label || j.title)}</span></button>`;
  function viewBoard() {
    const today = localToday();
    const crop = S().crop || 'all';
    const rows = plots(crop).map((f) => ({ f, jobs: jobsFor(f, today) })).map((x) => ({ ...x, state: B.plotState(x.jobs) }));
    rows.sort((a, b) => B.STATES.indexOf(a.state) - B.STATES.indexOf(b.state) || a.f.name.localeCompare(b.f.name));
    const n = (s) => rows.reduce((a, r) => a + r.jobs.filter((j) => j.state === s).length, 0);
    const filters = [['all', 'All'], ...C.CROP_KEYS.filter((k) => plots(k).length).map((k) => [k, C.CROPS[k].label])];
    const acres = plots(crop).reduce((a, f) => a + (+f.acres || 0), 0);
    return `<div class="wrap">
      <div class="page-head"><h1>Plots</h1><p class="muted">${rows.length} plot${rows.length === 1 ? '' : 's'}${acres ? ` · ${acres.toLocaleString('en-GB', { maximumFractionDigits: 1 })} acres` : ''}${me().name ? ` · ${esc(me().name)}` : ''}</p></div>
      <div class="tally"><span class="due"><b>${n('due')}</b>due</span><span class="soon"><b>${n('soon')}</b>this week</span><span class="blocked"><b>${n('blocked')}</b>blocked</span></div>
      ${filters.length > 2 ? `<div class="chips filter" role="radiogroup" aria-label="Crop">${filters.map(([k, l]) => `<button class="chip ${k === crop ? 'on' : ''}" role="radio" aria-checked="${k === crop}" data-crop="${k}">${l}</button>`).join('')}</div>` : ''}
      <div class="chips filter" role="radiogroup" aria-label="Show as"><button class="chip ${ui.map ? '' : 'on'}" role="radio" aria-checked="${!ui.map}" data-show="list">${ICON.list}List</button><button class="chip ${ui.map ? 'on' : ''}" role="radio" aria-checked="${!!ui.map}" data-show="map">${ICON.pin}Map</button></div>
      <p class="small muted" id="f-progress" role="status" hidden></p>
      ${ui.map ? pinMap(rows) : ''}
      <div class="stack" ${ui.map ? 'hidden' : ''}>
        ${rows.map(({ f, jobs, state }) => {
          const p = f.plot;
          const open = jobs.filter((j) => j.state !== 'ok');
          return `<article class="glass plot ${state}">
            <button class="plot-head" data-open="${f.id}"><span class="crop-ico">${CROP_ICON[C.cropOf(f)]}</span><span><b>${esc(f.name)}</b><small>${esc(cropName(f))}${f.acres ? ` · ${esc(f.acres)} ac` : ''}${p?.stage ? ` · ${esc(p.stage)}` : ''}</small></span><span class="pstate ${state}">${B.STATE_LABEL[state]}</span></button>
            ${open.length ? `<div class="jobs">${open.map((j) => chip(j, f)).join('')}</div>` : '<p class="small muted">Nothing due this week.</p>'}
            ${p?.harvest ? `<p class="small muted">Harvest ${fmtRange(p.harvest.start, p.harvest.end)}${C.isMaize(f) ? '' : ' (rough: not yet checked in Ghana)'}</p>` : ''}
            ${p?.warn ? `<p class="small warnline">${esc(p.warn)}</p>` : ''}
          </article>`;
        }).join('') || '<p class="muted">No plots yet.</p>'}
        <button class="btn" data-act="new-field">${ICON.plus}Add a plot</button>
        <p class="small muted">A chip shows a job that is due, coming this week, or blocked by a spray interval. Tap it to record the work.</p>
      </div></div>`;
  }
  // Plots as pins placed by their GPS point, coloured by their most urgent state.
  // Shapes drawn from walked boundaries come later.
  function pinMap(rows) {
    const pts = rows.filter((r) => r.f.lat !== '' && r.f.lat != null);
    if (!pts.length) return '<p class="muted">No plot has a location yet.</p>';
    const lats = pts.map((r) => +r.f.lat), lons = pts.map((r) => +r.f.lon);
    const pad = 0.0005, la0 = Math.min(...lats) - pad, la1 = Math.max(...lats) + pad, lo0 = Math.min(...lons) - pad, lo1 = Math.max(...lons) + pad;
    const W = 320, H = 240, sx = (lo) => 24 + (lo - lo0) / (lo1 - lo0) * (W - 48), sy = (la) => H - 24 - (la - la0) / (la1 - la0) * (H - 48);
    return `<section class="glass panel pinmap"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Map of ${pts.length} plots by state">
      ${pts.map((r) => `<g class="pin ${r.state}" data-open="${r.f.id}" tabindex="0" role="button" aria-label="${esc(r.f.name)}: ${B.STATE_LABEL[r.state]}"><circle cx="${sx(+r.f.lon).toFixed(1)}" cy="${sy(+r.f.lat).toFixed(1)}" r="9"/><text x="${sx(+r.f.lon).toFixed(1)}" y="${(sy(+r.f.lat) - 13).toFixed(1)}" text-anchor="middle">${esc(r.f.name.slice(0, 14))}</text></g>`).join('')}
    </svg><p class="small muted">North is up. Plots that share one GPS point sit on top of each other; walked boundaries come later.</p>
    <div class="legend">${['blocked', 'due', 'soon', 'ok'].map((s) => `<span class="pin ${s}"><i></i>${B.STATE_LABEL[s]}</span>`).join('')}</div></section>`;
  }
  function bindBoard(v) {
    v.querySelectorAll('[data-show]').forEach((b) => b.onclick = () => { ui.map = b.dataset.show === 'map'; api.render(); });
    v.querySelectorAll('[data-crop]').forEach((b) => b.onclick = () => { S().crop = b.dataset.crop; api.persist(); api.render(); });
    v.querySelectorAll('[data-open]').forEach((b) => { b.onclick = () => api.openField(b.dataset.open); b.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') api.openField(b.dataset.open); }; });
    v.querySelectorAll('[data-job]').forEach((b) => b.onclick = () => openJob(S().fields.find((x) => x.id === b.dataset.f), b.dataset.job));
    paintProgress();
    summarizePlots();
  }

  // ---------- worker: today's jobs ----------
  function viewToday() {
    const today = localToday();
    const crop = S().crop || 'all';
    const list = B.todayList(plots(crop).map((f) => ({ f, jobs: jobsFor(f, today) })));
    return `<div class="wrap">
      <div class="page-head"><h1>Today</h1><p class="muted">${fmt(today, { weekday: 'long', day: 'numeric', month: 'long' })}${me().name ? ` · ${esc(me().name)}` : ''}</p></div>
      <p class="small muted" id="f-progress" role="status" hidden></p>
      <div class="stack">
        <section class="glass panel">
          ${list.length ? `<ul class="todo">${list.map((j) => `<li class="${j.state}"><span class="circle">${ICON[B.JOB_TYPES[j.job]?.icon] || ICON.plant}</span><span><b>${esc(j.title)}</b><small>${esc(j.f.name)} · ${esc(j.why)}</small></span>${j.state === 'blocked' ? `<span class="pstate blocked">Wait</span>` : `<button class="btn sm ${j.state === 'due' ? 'lime' : ''}" data-job="${j.job}" data-f="${j.f.id}">Done</button>`}</li>`).join('')}</ul>` : '<p class="muted">Nothing due today. Record any other work below.</p>'}
        </section>
        <button class="btn" data-act="any-job">${ICON.plus}Record other work</button>
      </div></div>`;
  }
  function bindToday(v) {
    v.querySelectorAll('[data-job]').forEach((b) => b.onclick = () => openJob(S().fields.find((x) => x.id === b.dataset.f), b.dataset.job));
    v.querySelectorAll('[data-act="any-job"]').forEach((b) => b.onclick = () => openJob(null, 'scout'));
    paintProgress();
    summarizePlots();
  }

  // ---------- recording work ----------
  function openJob(f, type = 'scout', { task = null, step = null } = {}) {
    const list = plots('all');
    if (!list.length) { toast('Add a plot first.'); return; }
    f ||= api.active() && !api.active().example ? api.active() : list[0];
    const today = localToday();
    const crop = C.cropOf(f);
    const types = B.JOB_KEYS.filter((k) => k !== 'force' || crop === 'pineapple');
    openSheet(`<h2>${task ? 'Job done' : 'Record work'}</h2>
    <form id="job-form">
      <label class="field" for="jf-plot"><span>Plot</span><select id="jf-plot" name="plot">${list.map((x) => `<option value="${x.id}" ${x.id === f.id ? 'selected' : ''}>${esc(x.name)} · ${esc(cropName(x))}</option>`).join('')}</select></label>
      <fieldset><legend>Work done</legend><div class="tiles jobtiles">${types.map((k) => `<label><input type="radio" name="type" value="${k}" ${k === type ? 'checked' : ''}>${ICON[B.JOB_TYPES[k].icon]}<b>${B.JOB_TYPES[k].label}</b></label>`).join('')}</div></fieldset>
      <div class="two">
        <label class="field" for="jf-date"><span>Date</span><input type="date" id="jf-date" name="date" value="${today}" max="${today}" required></label>
        <label class="field" for="jf-by"><span>Done by</span><input id="jf-by" name="by" value="${esc(me().name)}" maxlength="40" autocomplete="name"></label>
      </div>
      <div data-for="water feed harvest" class="two">
        <label class="field" for="jf-qty"><span>Amount <span class="hint">optional</span></span><input id="jf-qty" name="qty" inputmode="decimal" pattern="\\d{1,6}(\\.\\d{1,2})?"></label>
        <label class="field" for="jf-unit"><span>Unit</span><select id="jf-unit" name="unit"></select></label>
      </div>
      <div data-for="feed spray force"><label class="field" for="jf-product"><span>Product</span><input id="jf-product" name="product" maxlength="60" placeholder="Name on the label"></label></div>
      <div data-for="spray" class="two">
        <label class="field" for="jf-phi"><span>Days before harvest <span class="hint">from label</span></span><input id="jf-phi" name="phi" inputmode="numeric" pattern="\\d{1,3}" placeholder="0"></label>
        <label class="field" for="jf-rei"><span>Hours before re-entry <span class="hint">from label</span></span><input id="jf-rei" name="rei" inputmode="numeric" pattern="\\d{1,3}" placeholder="0"></label>
      </div>
      <div data-for="spray"><label class="toggle"><input type="checkbox" name="ppe"> Protective clothing worn</label></div>
      <div data-for="scout" id="jf-look"></div>
      <div data-for="scout" id="jf-countbox" hidden><label class="field" for="jf-count"><span id="jf-count-label">How many plants?</span><input id="jf-count" name="count" inputmode="numeric" pattern="\\d{1,3}"></label><p class="small" id="jf-verdict" role="status"></p></div>
      <fieldset data-for="scout"><legend>What was found?</legend><div class="tiles three">${Object.entries(B.FINDINGS).map(([k, l]) => `<label><input type="radio" name="finding" value="${k}" ${k === 'none' ? 'checked' : ''}><b>${l}</b></label>`).join('')}</div></fieldset>
      <div data-for="scout spray"><label class="field" for="jf-pest"><span>Pest or disease <span class="hint">optional</span></span><input id="jf-pest" name="pest" maxlength="60" list="jf-pests"></label><datalist id="jf-pests"></datalist></div>
      <div data-for="harvest"><label class="toggle"><input type="checkbox" name="final"> Last harvest of this season</label></div>
      <label class="field" for="jf-note"><span>Note <span class="hint">optional</span></span><input id="jf-note" name="note" maxlength="140"></label>
      <p class="small warnline" id="jf-warn" role="status" hidden></p>
      <button class="btn lime" type="submit">Save</button>
    </form>`);
    const form = document.getElementById('job-form');
    const unitsFor = (c) => ({ water: ['mm', 'litres'], feed: ['kg', 'bags', 'litres'], harvest: c === 'tomato' ? ['crates', 'kg'] : c === 'pineapple' ? ['fruits', 'kg'] : ['bags', 'kg'] });
    const sync = () => {
      const t = form.type.value;
      const UNITS_FOR = unitsFor(C.cropOf(S().fields.find((x) => x.id === form.plot.value)));
      form.querySelectorAll('[data-for]').forEach((el) => { el.hidden = !el.dataset.for.split(' ').includes(t); });
      const units = UNITS_FOR[t] || [];
      form.unit.innerHTML = units.map((u) => `<option>${u}</option>`).join('');
      form.product.required = t === 'spray';
      form.phi.required = t === 'spray';
      form.product.placeholder = t === 'feed' ? 'For example NPK 15-15-15 or urea' : t === 'force' ? 'For example ethephon' : 'Name on the label';
      form.qty.placeholder = t === 'water' ? 'Leave empty if soaked' : '';
      warnFor();
    };
    const warnFor = () => {
      const plot = S().fields.find((x) => x.id === form.plot.value);
      const chk = B.checkJob(plot, { type: form.type.value, date: form.date.value, product: 'x', phi: 0 });
      const w = document.getElementById('jf-warn');
      w.textContent = chk.warn || ''; w.hidden = !chk.warn;
    };
    // scouting: the pests to look for now, and a count that decides for the worker
    const plotNow = () => S().fields.find((x) => x.id === form.plot.value);
    const guidePest = () => { const pl = plotNow(); const name = form.pest.value.trim().toLowerCase(); return (G.GUIDES[C.cropOf(pl)]?.pests || []).find((p) => p.name.toLowerCase() === name) || null; };
    const lookFor = () => {
      const pl = plotNow(); const now = G.pestsNow(pl, today);
      document.getElementById('jf-pests').innerHTML = [...new Set([...(G.GUIDES[C.cropOf(pl)]?.pests || []).map((p) => p.name), ...pestsFor(C.cropOf(pl))])].map((p) => `<option>${esc(p)}</option>`).join('');
      document.getElementById('jf-look').innerHTML = now.length ? `<p class="small"><b>Look for now:</b></p><ul class="looklist">${now.map((p) => `<li><button type="button" class="linkbtn" data-pickpest="${esc(p.name)}">${esc(p.name)}</button><small>${esc(p.look)}</small></li>`).join('')}</ul>` : '';
      document.querySelectorAll('[data-pickpest]').forEach((b) => b.onclick = () => { form.pest.value = b.dataset.pickpest; countFor(); });
    };
    const countFor = () => {
      const p = guidePest(), box = document.getElementById('jf-countbox');
      box.hidden = !p?.count || form.type.value !== 'scout';
      if (!p?.count) return;
      document.getElementById('jf-count-label').textContent = `Of ${p.count.n} plants checked, how many had ${p.count.of.replace(/^plants with /, '')}?`;
      const j = G.judgeCount(p, form.count.value.trim() === '' ? NaN : +form.count.value);
      document.getElementById('jf-verdict').textContent = j ? j.text : '';
      document.getElementById('jf-verdict').className = `small ${j?.finding === 'act' ? 'warnline' : ''}`;
      if (j) { const r = form.querySelector(`input[name=finding][value=${j.finding}]`); if (r) r.checked = true; }
    };
    form.pest.oninput = countFor; form.count.oninput = countFor;
    lookFor(); countFor();
    form.querySelectorAll('input[name=type]').forEach((r) => r.onchange = () => { sync(); countFor(); });
    form.date.onchange = warnFor;
    form.plot.onchange = () => { const p = S().fields.find((x) => x.id === form.plot.value); const ok = C.cropOf(p) === 'pineapple'; form.querySelector('input[value=force]')?.closest('label')?.toggleAttribute('hidden', !ok); sync(); lookFor(); countFor(); };
    sync();
    form.onsubmit = (e) => {
      e.preventDefault();
      const plot = S().fields.find((x) => x.id === form.plot.value);
      const t = form.type.value;
      const job = { id: api.uid(), type: t, date: form.date.value, by: form.by.value.trim() || undefined, role: role() || undefined, at: new Date().toISOString(), note: form.note.value.trim() || undefined };
      if (['water', 'feed', 'harvest'].includes(t) && form.qty.value.trim() !== '') { job.qty = +form.qty.value; job.unit = form.unit.value; }
      if (['feed', 'spray', 'force'].includes(t)) job.product = form.product.value.trim() || undefined;
      if (t === 'spray') { job.phi = form.phi.value.trim() === '' ? NaN : +form.phi.value; job.rei = +form.rei.value || 0; job.ppe = form.ppe.checked; job.time = new Date().toTimeString().slice(0, 5); }
      if (t === 'scout') job.finding = form.finding.value;
      if (['scout', 'spray'].includes(t) && form.pest.value.trim()) job.pest = form.pest.value.trim();
      if (t === 'scout' && guidePest()?.count && form.count.value.trim() !== '') job.count = { seen: +form.count.value, n: guidePest().count.n };
      if (step) job.step = step; else if (task?.step) job.step = task.step;
      if (t === 'harvest' && form.final.checked) job.final = true;
      const chk = B.checkJob(plot, job);
      if (!chk.ok) { toast(chk.msg); return; }
      if (chk.warn) job.needsApproval = true;
      if (task) { task.status = 'done'; task.doneAt = job.at; task.jobId = job.id; job.task = task.id; const next = D.repeatOf(task, job.date); if (next) (S().tasks ||= []).push({ ...next, id: api.uid(), at: job.at }); }
      if (form.by.value.trim() && !me().name) me().name = form.by.value.trim();
      (plot.jobs ||= []).push(job);
      if (t === 'force' && !(plot.logs || []).some((l) => l.type === 'forcing')) (plot.logs ||= []).push({ id: api.uid(), type: 'forcing', date: job.date });
      api.persist();
      closeSheet().then(() => { api.afterJob(plot); toast(chk.warn ? 'Saved and marked for a manager to approve.' : `${B.JOB_TYPES[t].label} saved.`); });
    };
  }

  // Common pests and diseases, offered as suggestions when scouting.
  function pestsFor(crop) {
    return {
      maize: ['Fall armyworm', 'Stem borer', 'Maize streak virus', 'Leaf blight', 'Striga'],
      rice: ['Rice blast', 'Stem borer', 'African rice gall midge', 'Rice yellow mottle virus', 'Birds'],
      sorghum: ['Sorghum midge', 'Stem borer', 'Head bug', 'Anthracnose', 'Striga', 'Birds'],
      millet: ['Millet head miner', 'Downy mildew', 'Striga', 'Birds'],
      tomato: ['Tomato leaf miner (Tuta absoluta)', 'Whitefly', 'Fruit worm', 'Early blight', 'Late blight', 'Bacterial wilt', 'Leaf curl virus'],
      pineapple: ['Mealybug wilt', 'Heart rot', 'Root rot', 'Nematodes', 'Symphylids'],
    }[crop] || [];
  }

  // records of work on a field, newest first, for the Record screen
  function workList(f) {
    const jobs = (f.jobs || []).filter((j) => !j.void).sort((a, b) => b.date.localeCompare(a.date) || String(b.at).localeCompare(String(a.at)));
    if (!jobs.length) return '<p class="muted">No work recorded yet.</p>';
    return `<ul class="records">${jobs.slice(0, 40).map((j) => {
      const what = [j.product, j.qty != null ? `${j.qty} ${j.unit}` : '', j.type === 'scout' ? B.FINDINGS[j.finding] : '', j.pest, j.type === 'spray' && j.phi > 0 ? `no harvest for ${j.phi} days` : '', j.final ? 'last harvest' : ''].filter(Boolean).join(' · ');
      return `<li><div class="d"><b>${fmt(j.date, { day: 'numeric' })}</b><small>${fmt(j.date, { month: 'short' })}</small></div><div><b style="font-weight:500">${esc(B.JOB_TYPES[j.type]?.label || (j.type === 'note' ? j.note || 'Field work' : j.type))}</b>${j.approved ? ' <span class="pill okpill">Approved</span>' : j.needsApproval ? ' <span class="pill warnpill">Needs approval</span>' : D.needsLook(j) ? ' <span class="pill">Waiting for approval</span>' : ''}${j.query && !j.query.reply ? ` <span class="pill warnpill">Question: ${esc(j.query.msg)}</span>` : ''}${what ? `<div class="small muted">${esc(what)}</div>` : ''}<div class="small muted">${esc(j.by || '')}${j.note ? ` · ${esc(j.note)}` : ''}</div></div><button class="x" data-void="${j.id}" aria-label="Remove ${esc(B.JOB_TYPES[j.type]?.label || '')} record from ${fmt(j.date)}">✕</button></li>`;
    }).join('')}</ul>`;
  }
  function workPanel(f) {
    const clocks = B.sprayClocks(f);
    return `<section class="glass panel">
      <div class="panel-head"><div class="panel-title">Work on this ${role() === 'farmer' ? 'field' : 'plot'}</div><button class="btn sm lime" data-act="add-job">${ICON.plus}Record work</button></div>
      ${clocks.noHarvestBefore ? `<p class="warnline small">No harvest before ${fmt(clocks.noHarvestBefore)}${clocks.product ? ` (${esc(clocks.product)})` : ''}.</p>` : ''}
      ${clocks.noEntryUntil ? `<p class="warnline small">No entry until ${fmt(clocks.noEntryUntil.slice(0, 10))}, ${clocks.noEntryUntil.slice(11, 16)}.</p>` : ''}
      ${workList(f)}
      <p class="small muted">Removing a record keeps it in the history, marked as removed.</p>
    </section>`;
  }
  function bindWork(v, f) {
    v.querySelectorAll('[data-act="add-job"]').forEach((b) => b.onclick = () => openJob(f, 'scout'));
    v.querySelectorAll('[data-void]').forEach((b) => b.onclick = () => {
      const j = (f.jobs || []).find((x) => x.id === b.dataset.void);
      if (!j) return;
      j.void = { at: new Date().toISOString(), by: me().name || undefined };
      api.persist(); api.afterJob(f);
      toast(`${B.JOB_TYPES[j.type]?.label || 'Record'} removed.`, { action: 'Undo', ms: 7000, onAction: () => { delete j.void; api.persist(); api.afterJob(f); } });
    });
  }

  // ---------- field screen for crops other than maize ----------
  function cropHome(f, est, wx) {
    const P = C.profileOf(f);
    const [d, mon] = fmt(est.harvest.mid).split(' ');
    const planned = est.todayIdx < 0;
    const harvestWord = C.cropOf(f) === 'tomato' ? 'First picking about' : 'Harvest from about';
    const jobs = B.plotJobs(f, { today: est.today, est, water: f.plot?.water || null, rainSoon: f.plot?.rainSoon ?? null }).filter((j) => j.state !== 'ok');
    // the stage most likely seen by now and not yet logged, else the next one
    const open = est.stages.filter((s) => P.stages.find((x) => x.key === s.key)?.log && !s.logged && !s.planned);
    const nextLog = P.stages.find((s) => s.key === ([...open].reverse().find((s) => s.p10 <= est.today) || open[0])?.key);
    return `
    <section class="hero">
      <div><div class="hero-label">${harvestWord}</div><div class="big">${d}<small>${mon}</small></div></div>
      <div class="glass stage-tile">
        <div style="display:flex;justify-content:space-between;align-items:end"><span class="crop-ico big-ico">${CROP_ICON[C.cropOf(f)]}</span></div>
        <div class="name">${esc(est.current.name)}</div>
        <div class="pills"><span class="pill">${planned ? 'Planned' : `Day ${est.todayIdx}`}</span></div>
      </div>
    </section>
    <div class="hero-sub"><p class="hero-range">Could be <b>${est.harvest.spread} days</b> earlier or later.${nextLog ? ` Log ${esc(P.logs[nextLog.log][0].toLowerCase())} to make it sharper.` : ''}</p></div>
    <div class="notice glass"><span><b>Rough estimate.</b> ${esc(P.label)} dates start from typical values and are not yet checked against Ghana fields. Your records and harvests will calibrate them.</span></div>
    <!--farmer-mid-->
    <div class="stack">
      ${jobs.length ? `<section class="glass panel"><div class="panel-head"><div class="panel-title">Jobs</div></div><ul class="todo">${jobs.map((j) => `<li class="${j.state}"><span class="circle">${ICON[B.JOB_TYPES[j.job]?.icon] || ICON.plant}</span><span><b>${esc(j.title)}</b><small>${esc(j.why)}</small></span>${j.state === 'blocked' ? '<span class="pstate blocked">Wait</span>' : `<button class="btn sm ${j.state === 'due' ? 'lime' : ''}" data-job="${j.job}">Done</button>`}</li>`).join('')}</ul></section>` : ''}
      <section class="glass panel">
        <div class="panel-head"><div class="panel-title">Season</div><span class="pill">${f.cls && P.classes[f.cls] ? esc(P.classes[f.cls].label) : 'Type not known'}</span></div>
        <dl class="stagelist">${est.stages.map((s) => `<dt>${esc(s.name)}</dt><dd>${s.logged || s.key === 'start' ? `${fmt(s.p50)} <span class="hint">recorded</span>` : s.planned ? `${fmt(s.p50)} <span class="hint">if done then</span>` : `${fmtRange(s.p10, s.p90)}`}</dd>`).join('')}
          <dt>${C.cropOf(f) === 'tomato' ? 'Picking' : 'Harvest window'}</dt><dd>${fmtRange(est.harvest.start, est.harvest.end)}</dd></dl>
        ${est.warnings.map((w) => `<p class="why small ${w.code === 'heat' ? 'warnline' : ''}" role="note">${esc(w.msg)}</p>`).join('')}
      </section>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <a class="btn lime" href="#log">${ICON.sprout}Log a record</a>
        <button class="btn" data-act="add-job">${ICON.plus}Record work</button>
      </div>
      <a class="btn" href="#guide">${ICON.list}${esc(P.label)} guide: programme, pests, harvest</a>
    </div>
    <footer class="src">Weather: ${esc((wx?.sources || []).join(', '))}. After the forecast, the season is run with each of the last ${est.nYears} years. Heat units from ${P.temps.base}°C, rising to ${P.temps.opt}°C.</footer>`;
  }
  function bindCropHome(v, f) {
    v.querySelectorAll('[data-job]').forEach((b) => b.onclick = () => openJob(f, b.dataset.job));
    v.querySelectorAll('[data-act="add-job"]').forEach((b) => b.onclick = () => openJob(f, 'scout'));
  }

  // stage records for a crop other than maize
  function cropLogForm(f, today) {
    const P = C.profileOf(f);
    const types = Object.keys(P.logs);
    const next = types.find((t) => !(f.logs || []).some((l) => l.type === t)) || types[types.length - 1];
    return `<form id="log-form">
      <fieldset><legend>What did you see?</legend>
        <div class="tiles">${types.map((t) => `<label><input type="radio" name="type" value="${t}" ${t === next ? 'checked' : ''}><b>${P.logs[t][0]}</b><small>${P.logs[t][1]}</small></label>`).join('')}
        <label><input type="radio" name="type" value="note"><b>Note</b><small>Anything else</small></label></div>
      </fieldset>
      <label class="field" for="log-date"><span>Date</span><input type="date" id="log-date" name="date" value="${today}" max="${today}" min="${f.sowing}" required></label>
      <label class="field" for="log-note"><span>Note <span class="hint">optional</span></span><input id="log-note" name="note" maxlength="140"></label>
      <button class="btn lime" type="submit">Save record</button>
    </form>`;
  }

  // the routine for the Plan screen of a crop other than maize
  function cropPlan(f, est) {
    const P = C.profileOf(f), J = P.jobs;
    const steps = [
      ...(J.feed || []).map((s) => ({ date: E.addDays(f.sowing, s.day), t: s.label, k: 'feed' })),
      ...(J.weedAt || []).map((d) => ({ date: E.addDays(f.sowing, d), t: 'Weed', k: 'weed' })),
      ...(est ? est.stages.filter((s) => s.key !== 'start').map((s) => ({ date: s.p50, t: s.planned ? `${s.name} (planned)` : `${s.name} (expected)`, k: 'stage' })) : []),
    ].sort((a, b) => a.date.localeCompare(b.date));
    return `<div class="page-head"><h1>Season plan</h1><p class="muted">The usual routine for ${esc(P.label.toLowerCase())}, dated from ${esc(P.start.toLowerCase())} ${fmt(f.sowing)}.</p></div>
    <div class="stack"><section class="glass panel"><ul class="records">${steps.map((s) => `<li><div class="d"><b>${fmt(s.date, { day: 'numeric' })}</b><small>${fmt(s.date, { month: 'short' })}</small></div><div><b style="font-weight:500">${esc(s.t)}</b></div><span></span></li>`).join('')}</ul>
    <p class="small muted">Typical timings, to be adjusted to your agronomist's programme. Best sowing dates for ${esc(P.label.toLowerCase())} come later; they are available for maize now.</p></section></div>`;
  }

  return { navHtml, viewStart, bindStart, viewBoard, bindBoard, viewToday, bindToday, openJob, workPanel, bindWork, cropHome, bindCropHome, cropLogForm, cropPlan, summarizePlots, paintProgress, afterCompute, role, me, plots, jobsFor, pestsFor };
}
