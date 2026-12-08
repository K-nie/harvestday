// Extension officer mode: screens for many farmers. The app hands in what it
// shares (state, sheets, toasts, the field form) through `api`; the logic lives in
// officer.js.
import * as E from './engine.js';
import * as O from './officer.js';
import * as Locate from './locate.js';
import { loadWeather } from './data.js';
import * as Learn from './learn.js';

export const OFFICER_ROUTES = ['farms', 'visits', 'map', 'messages'];

const NAV = [
  ['farms', 'Farms', '<path d="M3 20h18"/><path d="M5 20V10l5-4 5 4v10"/><path d="M15 12h4v8"/><path d="M9 20v-4h2v4"/>'],
  ['visits', 'Visits', '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 12l2 2 4-4"/>'],
  ['map', 'Map', '<path d="M12 21s-6-5.6-6-11a6 6 0 0112 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/>'],
  ['messages', 'Messages', '<path d="M5 5h14a1 1 0 011 1v9a1 1 0 01-1 1h-8l-5 4v-4H5a1 1 0 01-1-1V6a1 1 0 011-1z"/><path d="M8 9h8M8 12h5"/>'],
];
export const navHtml = () => NAV.map(([r, l, p]) => `<a href="#${r}" data-tab="${r}"><svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg><span class="lbl">${l}</span></a>`).join('');

const ICON = {
  chev: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h3l2 5-2.5 1.5a11 11 0 006 6L16 13l5 2v3a2 2 0 01-2 2A17 17 0 014 5a2 2 0 012-2z"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  cam: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  pin: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6-5.6-6-11a6 6 0 0112 0c0 5.4-6 11-6 11z"/><circle cx="12" cy="10" r="2.2"/></svg>',
};

export function createOfficer(api) {
  const { esc, fmt, fmtRange, toast, openSheet, closeSheet, localToday } = api;
  const S = () => api.state();
  const ui = { q: '', progress: null, running: false, pos: null, map: null, pick: null, audience: null, template: null, custom: '' };
  const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || globalThis.Capacitor?.getPlatform?.() === 'ios';

  const on = () => !!S().officer?.on;
  const farmers = () => (S().farmers ||= []);
  const farmerOf = (f) => farmers().find((x) => x.id === f?.farmerId) || null;
  const fieldsOf = (fa) => S().fields.filter((f) => f.farmerId === fa.id);
  const rows = () => O.farmRows(S(), localToday());
  const first = (n) => String(n || '').trim().split(/\s+/)[0];

  // ---------- forecasts for every field, in the background ----------
  async function summarizeAll({ force = false } = {}) {
    if (ui.running) return;
    const today = localToday();
    const todo = S().fields.filter((f) => !f.example && f.lat !== '' && (!f.crop || f.crop === 'maize') && (force || O.isStale(f, today)));
    if (!todo.length) return;
    ui.running = true; ui.progress = { done: 0, total: todo.length };
    paintProgress();
    try {
      for (const f of todo) {
        try {
          const wx = await loadWeather(f, { shared: true, force });
          const siteBias = Learn.siteBiasFor(f, S().siteRecords);
          f.sum = O.summarize(f, { wx, today, siteBias });
        } catch { /* leave this field without a forecast; it is tried again next time */ }
        ui.progress.done++;
        paintProgress();
        if (ui.progress.done % 5 === 0) api.persist();
        await new Promise((r) => setTimeout(r, 0));
      }
    } finally {
      ui.running = false; ui.progress = null;
      api.persist();
      if (OFFICER_ROUTES.includes(api.route())) api.render();
    }
  }
  function paintProgress() {
    const el = document.getElementById('o-progress');
    if (!el) return;
    el.textContent = ui.progress ? `Updating forecasts: ${ui.progress.done} of ${ui.progress.total}` : '';
    el.hidden = !ui.progress;
  }

  // ---------- shared pieces ----------
  function badge(r, filter, today) {
    const { f, plan, risk } = r;
    const s = f.sum;
    if (O.harvested(f)) return ['done', 'Harvested'];
    if (filter === 'visit' || (filter === 'all' && plan.due && plan.due <= today)) {
      if (plan.overdue) return ['high', `${plan.overdue} day${plan.overdue > 1 ? 's' : ''} late`];
      if (plan.due === today) return ['medium', 'Visit today'];
    }
    if (!s) return ['none', 'Updating'];
    if (filter === 'risk') return [risk.level, risk.label];
    const h = E.diffDays(s.harvest.start, today);
    if (filter === 'harvest' || filter === 'all') {
      if (f.sowing > today) return ['none', 'Not sown'];
      if (h <= 0) return ['medium', 'Harvest now'];
      if (h <= 14) return ['medium', `Harvest in ${h} days`];
      if (filter === 'all' && (risk.level === 'high')) return ['high', risk.label];
      return ['low', `Harvest in ${h} days`];
    }
    return ['low', ''];
  }

  function rowLine(r, filter, today) {
    const { f, plan } = r;
    const s = f.sum;
    if (!s) return f.sowing > today ? `Sowing ${fmt(f.sowing)}` : 'Forecast on its way';
    if (filter === 'visit') return `${plan.reason}${plan.last ? `. Last visit ${fmt(plan.last)}` : '. Not visited yet'}`;
    if (filter === 'risk') return s.heat ? `${s.heat.n} hot day${s.heat.n > 1 ? 's' : ''} from ${fmt(s.heat.date)}, flowering ${fmtRange(s.flower.start, s.flower.end)}` : s.drought ? `Dry soil from ${fmt(s.drought.date)}, flowering ${fmtRange(s.flower.start, s.flower.end)}` : `Flowering ${fmtRange(s.flower.start, s.flower.end)}`;
    if (O.harvested(f)) return `Harvested ${fmt(f.logs.find((l) => l.type === 'harvest').date)}`;
    return `Mature ${fmtRange(s.mat.p10, s.mat.p90)}. Harvest ${fmtRange(s.harvest.start, s.harvest.end)}`;
  }

  function farmRow(r, filter, today, { visitBtn = false } = {}) {
    const [cls, txt] = badge(r, filter, today);
    const who = r.farmer?.name || r.f.name;
    const sub = [r.farmer ? r.f.name : null, r.farmer?.community || r.f.place, r.f.sum?.stage && !O.harvested(r.f) ? `Stage ${r.f.sum.stage}` : null].filter(Boolean).join(' · ');
    return `<li class="farm-item"><button class="farm-row" data-open="${r.f.id}">
      <span class="fr-main"><b>${esc(who)}</b><span class="sub">${esc(sub)}</span><span class="sub">${esc(rowLine(r, filter, today))}</span></span>
      ${txt ? `<span class="badge ${cls}">${esc(txt)}</span>` : ''}
    </button>${visitBtn ? `<button class="btn sm" data-visit="${r.f.id}">Log visit</button>` : ''}</li>`;
  }

  function bindRows(root) {
    root.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => api.openField(b.dataset.open));
    root.querySelectorAll('[data-visit]').forEach((b) => b.onclick = () => openVisitForm(S().fields.find((f) => f.id === b.dataset.visit)));
  }

  function notices() {
    const out = [];
    const o = S().officer || {};
    const anySim = S().fields.some((f) => f.sum?.simulated);
    if (anySim) out.push(['alert', '<span class="tag">Demo</span><span>Some forecasts use simulated weather: the weather services could not be reached.</span>']);
    else if (!navigator.onLine) out.push(['alert', '<span class="tag">Offline</span><span>Forecasts use the weather saved last time this phone was online.</span>']);
    const n = farmers().length;
    const since = O.daysSince(o.backupAt, localToday());
    if (n && (since == null || since >= 7)) out.push(['alert', `<span>Back up your farms. ${since == null ? 'No backup yet' : `Last backup ${since} days ago`}. If this phone is lost, the records go with it.</span><button class="btn sm lime" data-o="backup">Back up now</button>`]);
    return out.map(([c, h]) => `<div class="notice glass ${c}">${h}</div>`).join('');
  }

  // ---------- Farms ----------
  function viewFarms() {
    const today = localToday();
    const all = rows();
    const filter = S().officer.filter || 'harvest';
    const c = O.counts(all, today);
    const nf = farmers().length;
    return `<div class="page-head"><h1>Farms</h1><p class="muted">${nf} farmer${nf === 1 ? '' : 's'}, ${all.length} field${all.length === 1 ? '' : 's'}${S().officer.district ? ` in ${esc(S().officer.district)}` : ''}</p><p class="muted small" id="o-progress" role="status" ${ui.progress ? '' : 'hidden'}>${ui.progress ? `Updating forecasts: ${ui.progress.done} of ${ui.progress.total}` : ''}</p></div>
    ${notices()}
    <div class="stack">
      <button class="btn lime" data-o="add-farmer">${ICON.plus}Register a farmer</button>
      ${all.length ? `
      <label class="sr" for="o-q">Search farms</label>
      <input type="search" id="o-q" placeholder="Search name, community or phone" value="${esc(ui.q)}" autocomplete="off">
      <div class="chips" role="group" aria-label="Show">${Object.entries(O.FILTERS).map(([k, l]) => `<button class="chip" data-filter="${k}" aria-pressed="${k === filter}">${l} <span class="n">${c[k]}</span></button>`).join('')}</div>
      <section class="glass panel" aria-live="polite"><ul class="farms" id="o-list">${listHtml(all, filter, today)}</ul></section>` : `
      <section class="glass panel"><div class="panel-title">No farmers yet</div><p class="why">Register each farmer you work with and their fields. ${api.APP_NAME} then sorts them by the next harvest, flowering heat or drought, and visits that are due. Farmers with basic phones get reminders by SMS.</p></section>`}
      ${toolsPanel()}
    </div>`;
  }
  const EMPTY = { harvest: 'No sown fields with a forecast yet.', risk: 'No field flowers in the next 3 weeks with a heat or drought risk.', visit: 'No visits are due. Well done.', all: 'Nothing matches.' };
  function listHtml(all, filter, today) {
    const list = O.filterRows(all, filter, today, ui.q);
    return list.length ? list.map((r) => farmRow(r, filter, today)).join('') : `<li class="muted empty">${ui.q ? 'Nothing matches that search.' : EMPTY[filter]}</li>`;
  }

  function toolsPanel() {
    const o = S().officer;
    return `<section class="glass panel" aria-labelledby="o-tools">
      <div class="panel-title" id="o-tools">Export and backup</div>
      <p class="why">Exports open in Excel or Google Sheets for reports. A backup file holds everything, photos too, and restores it on another phone.${o.backupAt ? ` Last backup ${fmt(String(o.backupAt).slice(0, 10))}.` : ''}</p>
      <div class="two"><button class="btn" data-o="csv-farms">Farms (CSV)</button><button class="btn" data-o="csv-visits">Visits (CSV)</button></div>
      <div class="two"><button class="btn" data-o="backup">Backup file</button><button class="btn" data-o="restore">Restore</button></div>
      <input type="file" id="o-restore" accept="application/json,.json" hidden>
    </section>`;
  }

  function bindFarms() {
    const v = document.getElementById('view');
    const q = document.getElementById('o-q');
    if (q) q.oninput = () => { ui.q = q.value; const l = document.getElementById('o-list'); l.innerHTML = listHtml(rows(), S().officer.filter || 'harvest', localToday()); bindRows(l); };
    v.querySelectorAll('[data-filter]').forEach((b) => b.onclick = () => { S().officer.filter = b.dataset.filter; api.persist(); api.render(); });
    bindRows(v);
    bindTools(v);
    summarizeAll();
  }

  function bindTools(v) {
    v.querySelectorAll('[data-o="add-farmer"]').forEach((b) => b.onclick = () => openFarmerForm());
    v.querySelectorAll('[data-o="backup"]').forEach((b) => b.onclick = async () => {
      const ok = await api.saveFile(`harvestday-backup-${localToday()}.json`, O.backupOf(S()), 'application/json');
      if (ok) { S().officer.backupAt = new Date().toISOString(); api.persist(); api.render(); toast('Backup saved. Keep it somewhere off this phone, such as your email or Google Drive.'); }
    });
    v.querySelectorAll('[data-o="csv-farms"]').forEach((b) => b.onclick = () => api.saveFile(`harvestday-farms-${localToday()}.csv`, O.farmsCsv(S(), localToday()), 'text/csv'));
    v.querySelectorAll('[data-o="csv-visits"]').forEach((b) => b.onclick = () => api.saveFile(`harvestday-visits-${localToday()}.csv`, O.visitsCsv(S()), 'text/csv'));
    const input = document.getElementById('o-restore');
    v.querySelectorAll('[data-o="restore"]').forEach((b) => b.onclick = () => input?.click());
    if (input) input.onchange = async () => {
      const file = input.files[0]; input.value = '';
      if (!file) return;
      let b;
      try { b = O.readBackup(await file.text()); } catch (e) { toast(e.message); return; }
      openSheet(`<h2>Restore this backup?</h2>
        <p>It was saved ${b.savedAt ? fmt(b.savedAt.slice(0, 10), { day: 'numeric', month: 'long', year: 'numeric' }) : 'at an unknown date'} and holds ${b.farmers} farmer${b.farmers === 1 ? '' : 's'} and ${b.fields} field${b.fields === 1 ? '' : 's'}.</p>
        <p><b>Everything now on this phone is replaced.</b> Make a backup of this phone first if you may need it.</p>
        <button class="btn lime" id="o-restore-go">Replace with the backup</button>
        <button class="btn" data-close>Cancel</button>`);
      document.getElementById('o-restore-go').onclick = () => {
        const st = b.state;
        st.officer = { ...(st.officer || {}), on: true };
        api.replaceState(st);
        closeSheet().then(() => { location.hash = '#farms'; api.render(); toast('Backup restored.'); summarizeAll(); });
      };
    };
  }

  // ---------- turning the mode on ----------
  function openSetup() {
    const o = S().officer || {};
    openSheet(`<h2>${o.on ? 'Officer details' : 'Extension officer mode'}</h2>
    <p>Manage many farmers on this phone: register them and their fields, see whose harvest is near or whose crop faces heat or drought at flowering, log visits and send SMS reminders. It all works offline.</p>
    <form id="o-setup">
      <label class="field" for="os-name"><span>Your name</span><input id="os-name" name="name" required maxlength="50" value="${esc(o.name || '')}" autocomplete="name"></label>
      <label class="field" for="os-dist"><span>District</span><input id="os-dist" name="district" required maxlength="50" value="${esc(o.district || '')}" placeholder="Ejura-Sekyedumase"></label>
      <label class="field" for="os-area"><span>Operational area <span class="hint">optional</span></span><input id="os-area" name="area" maxlength="50" value="${esc(o.area || '')}"></label>
      <button class="btn lime" type="submit">${o.on ? 'Save' : 'Turn on officer mode'}</button>
      ${o.on ? '<button type="button" class="btn" id="os-off">Switch to the farmer view</button>' : ''}
    </form>
    <p class="small muted">Your name signs the SMS reminders. Farmers' details stay on this phone until syncing with the HarvestDay service starts.</p>`);
    const form = document.getElementById('o-setup');
    form.onsubmit = (e) => {
      e.preventDefault();
      const s = S();
      s.officer = { ...(s.officer || {}), on: true, name: form.name.value.trim(), district: form.district.value.trim(), area: form.area.value.trim() };
      s.officer.filter ||= 'harvest';
      api.persist();
      closeSheet().then(() => { if (location.hash !== '#farms') location.hash = '#farms'; else api.render(); });
    };
    const off = document.getElementById('os-off');
    if (off) off.onclick = () => { S().officer.on = false; api.persist(); closeSheet().then(() => { location.hash = '#home'; api.refresh(); }); };
  }

  function aboutBlock() {
    const o = S().officer;
    return `<div class="credits o-about">${o?.on
      ? `<p class="ver">Officer mode: ${esc(o.name)}, ${esc(o.district)}</p><button class="btn" data-o="setup">Officer details or farmer view</button>`
      : '<p class="ver">Extension officer?</p><p>Manage many farmers, plan visits and send SMS reminders.</p><button class="btn" data-o="setup">Turn on officer mode</button>'}</div>`;
  }

  // ---------- farmers ----------
  function openFarmerForm(existing) {
    const x = existing || { name: '', phone: '', community: '', lang: 'en', phoneType: 'basic' };
    openSheet(`<h2>${existing ? 'Edit farmer' : 'Register a farmer'}</h2>
    <form id="farmer-form">
      <label class="field" for="fa-name"><span>Farmer's name</span><input id="fa-name" name="name" required maxlength="60" value="${esc(x.name)}" autocomplete="off"></label>
      <label class="field" for="fa-phone"><span>Phone number <span class="hint">for SMS reminders</span></span><input id="fa-phone" name="phone" type="tel" inputmode="tel" maxlength="20" value="${esc(O.phoneLabel(x.phone))}" placeholder="024 123 4567" autocomplete="off"></label>
      <fieldset><legend>Phone type</legend><div class="tiles">${Object.entries(O.PHONE_TYPES).map(([k, l]) => `<label><input type="radio" name="phoneType" value="${k}" ${x.phoneType === k ? 'checked' : ''}><b>${l}</b><small>${k === 'basic' ? 'SMS only' : 'Can also use the app'}</small></label>`).join('')}</div></fieldset>
      <label class="field" for="fa-com"><span>Community</span><input id="fa-com" name="community" maxlength="50" value="${esc(x.community)}"></label>
      <label class="field" for="fa-lang"><span>Language for messages</span><select id="fa-lang" name="lang">${Object.entries(O.LANGS).map(([k, l]) => `<option value="${k}" ${x.lang === k ? 'selected' : ''}>${l}</option>`).join('')}</select><span class="hint">Ewe, Dagbani and Ga come once translations are checked.</span></label>
      ${existing ? '' : `<label class="toggle consent"><input type="checkbox" name="consent" required> I explained that their name, phone number and field are kept to send them crop reminders, and they agreed.</label>`}
      <button class="btn lime" type="submit">${existing ? 'Save' : 'Next: add their field'}</button>
      ${existing ? '<button type="button" class="btn warn" id="fa-del">Delete farmer</button>' : ''}
    </form>`);
    const form = document.getElementById('farmer-form');
    form.onsubmit = (e) => {
      e.preventDefault();
      const phone = O.normalizePhone(form.phone.value);
      if (phone && !O.phoneOk(phone)) return toast('Check the phone number. For example 024 123 4567.');
      const data = { name: form.name.value.trim(), phone, community: form.community.value.trim(), lang: form.lang.value, phoneType: form.phoneType.value };
      if (existing) {
        Object.assign(existing, data); api.persist();
        closeSheet().then(() => api.render());
        return;
      }
      const fa = { id: api.uid(), ...data, consent: new Date().toISOString(), created: localToday() };
      farmers().push(fa); api.persist();
      api.openFieldForm(null, { farmerId: fa.id });
    };
    const del = document.getElementById('fa-del');
    if (del) del.onclick = () => {
      const n = fieldsOf(existing).length;
      if (!del.dataset.armed) { del.dataset.armed = '1'; del.textContent = n ? `Tap again to delete them and ${n === 1 ? 'their field' : `their ${n} fields`}` : 'Tap again to delete'; return; }
      const s = S();
      s.fields = s.fields.filter((f) => f.farmerId !== existing.id);
      s.farmers = farmers().filter((x2) => x2.id !== existing.id);
      if (!s.fields.some((f) => f.id === s.activeId)) s.activeId = s.fields[0]?.id || null;
      api.persist();
      closeSheet().then(() => { location.hash = '#farms'; api.render(); toast('Farmer deleted.'); });
    };
  }

  function openFarmer(fa) {
    const fs = fieldsOf(fa);
    openSheet(`<h2>${esc(fa.name)}</h2>
      <p>${[fa.community, O.PHONE_TYPES[fa.phoneType], O.LANGS[fa.lang]?.split(' ')[0]].filter(Boolean).map(esc).join(' · ')}</p>
      ${fa.phone ? `<div class="two"><a class="btn" href="tel:${esc(fa.phone)}">${ICON.phone}Call</a><a class="btn" href="${esc(O.smsUri(fa.phone, '', { ios: isIos() }))}">SMS</a></div><p class="small muted">${esc(O.phoneLabel(fa.phone))}</p>` : '<p class="small muted">No phone number yet.</p>'}
      <ul class="fieldlist">${fs.map((f) => `<li><button data-pick-field="${f.id}"><b>${esc(f.name)}</b><span class="small muted">${esc(f.place || '')}${f.place ? ' · ' : ''}sown ${fmt(f.sowing)}${f.acres ? ` · ${esc(f.acres)} acres` : ''}</span></button></li>`).join('')}</ul>
      <div class="two"><button class="btn lime" id="fa-add-field">Add a field</button><button class="btn" id="fa-edit">Edit details</button></div>`);
    document.querySelectorAll('[data-pick-field]').forEach((b) => b.onclick = () => closeSheet().then(() => api.openField(b.dataset.pickField)));
    document.getElementById('fa-add-field').onclick = () => api.openFieldForm(null, { farmerId: fa.id });
    document.getElementById('fa-edit').onclick = () => openFarmerForm(fa);
  }

  // ---------- the bar above a field's screens ----------
  function fieldBar(f) {
    const fa = farmerOf(f);
    const plan = O.visitPlan(f, localToday());
    const due = plan.due ? (plan.overdue ? `Visit ${plan.overdue} day${plan.overdue > 1 ? 's' : ''} late` : plan.due === localToday() ? 'Visit due today' : `Next visit ${fmt(plan.due)}`) : '';
    return `<section class="o-bar glass" aria-label="Farmer">
      <div class="o-bar-top">
        <a class="circle" href="#farms" aria-label="Back to all farms">${ICON.back}</a>
        <button class="o-who" data-o="farmer"><b>${esc(fa?.name || f.name)}</b><span class="sub">${esc([fa ? f.name : '', fa?.community, due].filter(Boolean).join(' · '))}</span></button>
        ${fa?.phone ? `<a class="circle" href="tel:${esc(fa.phone)}" aria-label="Call ${esc(fa.name)}">${ICON.phone}</a>` : ''}
      </div>
      <div class="two"><button class="btn lime sm" data-o="visit">Log visit</button><a class="btn sm" href="#log">Records</a></div>
    </section>`;
  }
  function bindFieldBar(f) {
    const v = document.getElementById('view');
    v.querySelectorAll('[data-o="visit"]').forEach((b) => b.onclick = () => openVisitForm(f));
    v.querySelectorAll('[data-o="farmer"]').forEach((b) => b.onclick = () => { const fa = farmerOf(f); if (fa) openFarmer(fa); else api.openFieldForm(f); });
  }

  // ---------- visits ----------
  function openVisitForm(f) {
    if (!f) return;
    const today = localToday();
    const fa = farmerOf(f);
    const types = ['emergence', 'leaves', 'tassel', 'silk', 'milkline', 'maturity', 'harvest'];
    let photo = null, gps = null;
    openSheet(`<h2>Visit to ${esc(fa ? first(fa.name) : f.name)}</h2>
    <p>${esc(f.name)}${f.place ? `, ${esc(f.place)}` : ''}</p>
    <form id="visit-form">
      <label class="field" for="vi-date"><span>Date</span><input type="date" id="vi-date" name="date" value="${today}" max="${today}" required></label>
      <div class="gps-row"><span class="muted small">At the field?</span><button type="button" class="btn sm" id="vi-gps">${ICON.pin}Check my location</button></div>
      <p class="hint gps-note" id="vi-gps-note" role="status" hidden></p>
      <fieldset><legend>Stage you saw</legend>
        <div class="tiles"><label><input type="radio" name="stage" value="" checked><b>Not checked</b><small>Visit only</small></label>${types.map((t) => `<label><input type="radio" name="stage" value="${t}"><b>${api.LOG_TYPES[t][0]}</b><small>${api.LOG_TYPES[t][1]}</small></label>`).join('')}</div>
      </fieldset>
      <p class="muted small" id="vi-help"></p>
      <label class="field" for="vi-value" id="vi-value-wrap" hidden><span>Leaves, average of 5 plants</span><input type="number" id="vi-value" name="value" min="1" max="25" step="1" inputmode="numeric"></label>
      <label class="field" for="vi-notes"><span>What you saw <span class="hint">optional</span></span><textarea id="vi-notes" name="notes" rows="2" maxlength="300" placeholder="Fall armyworm on some plants, weeds, poor stand"></textarea></label>
      <label class="field" for="vi-adv"><span>Advice given <span class="hint">optional</span></span><textarea id="vi-adv" name="advice" rows="2" maxlength="300"></textarea></label>
      <div class="gps-row"><span class="muted small" id="vi-photo-note">No photo</span><button type="button" class="btn sm" id="vi-photo">${ICON.cam}Add photo</button></div>
      <input type="file" accept="image/*" capture="environment" id="vi-photo-input" hidden>
      <button class="btn lime" type="submit">Save visit</button>
    </form>`);
    const form = document.getElementById('visit-form');
    const sync = () => {
      const t = form.stage.value;
      document.getElementById('vi-value-wrap').hidden = t !== 'leaves'; form.value.required = t === 'leaves';
      document.getElementById('vi-help').textContent = api.HELP[t] || '';
    };
    form.querySelectorAll('input[name=stage]').forEach((r) => (r.onchange = sync)); sync();
    document.getElementById('vi-gps').onclick = async () => {
      const btn = document.getElementById('vi-gps'), note = document.getElementById('vi-gps-note');
      btn.disabled = true; btn.lastChild.textContent = 'Finding…';
      try {
        const c = await Locate.getPosition();
        gps = { lat: +c.latitude.toFixed(5), lon: +c.longitude.toFixed(5), acc: c.accuracy != null ? Math.round(c.accuracy) : null };
        ui.pos = { lat: gps.lat, lon: gps.lon };
        const d = O.distanceM(gps, { lat: +f.lat, lon: +f.lon });
        gps.distance = Math.round(d);
        note.textContent = d <= 500 ? `You are at the field (${O.distanceLabel(d)} from its saved point).` : `You are ${O.distanceLabel(d)} ${O.bearingWord({ lat: +f.lat, lon: +f.lon }, gps)} of the field's saved point. The visit is saved with this distance.`;
        btn.lastChild.textContent = 'Checked';
      } catch (e) {
        note.textContent = Locate.explain(e.code, { app: !!globalThis.Capacitor?.isNativePlatform?.() }).replace(/,? or type the coordinates below\.?|Or type the coordinates below\./, '.');
        btn.lastChild.textContent = 'Check my location';
      } finally { note.hidden = false; btn.disabled = false; }
    };
    const pin = document.getElementById('vi-photo-input');
    document.getElementById('vi-photo').onclick = () => pin.click();
    pin.onchange = async () => {
      const file = pin.files[0]; if (!file) return;
      try { photo = await api.thumbnail(file, 640); document.getElementById('vi-photo-note').textContent = 'Photo added'; } catch { toast('Could not read that photo.'); }
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      const date = form.date.value, stage = form.stage.value;
      const visit = { id: api.uid(), date, stage: stage || undefined, notes: form.notes.value.trim() || undefined, advice: form.advice.value.trim() || undefined, by: S().officer?.name };
      if (gps) { visit.gps = { lat: gps.lat, lon: gps.lon, acc: gps.acc }; visit.distance = gps.distance; }
      if (photo) visit.photo = photo;
      let warn = null;
      if (stage) {
        if (date < f.sowing) return toast('That date is before sowing.');
        const rec = { id: api.uid(), type: stage, date, note: 'Seen on a visit', by: 'officer', visitId: visit.id };
        if (stage === 'leaves') { rec.value = +form.value.value; visit.value = rec.value; }
        if (O.STAGE_TYPES.includes(stage)) {
          const chk = E.validateLogs(f, [...f.logs, rec], today).issues.find((i) => i.log === rec);
          if (chk?.drop) return toast(`Not saved: this record ${chk.msg}.`);
          if (chk) warn = `Saved, but please check: this record ${chk.msg}.`;
        }
        f.logs.push(rec);
      }
      if (photo) f.logs.push({ id: api.uid(), type: 'photo', date, photo, note: 'Visit photo', visitId: visit.id });
      (f.visits ||= []).push(visit);
      api.persist();
      closeSheet().then(() => {
        toast(warn || 'Visit saved.');
        if (OFFICER_ROUTES.includes(api.route())) { api.render(); summarizeAll(); } else api.recompute();
      });
    };
  }

  function viewVisits() {
    const today = localToday();
    const all = rows();
    const due = O.filterRows(all, 'visit', today);
    const week = E.addDays(today, 7);
    const soon = all.filter((r) => r.plan.due && r.plan.due > today && r.plan.due <= week).sort((a, b) => a.plan.due.localeCompare(b.plan.due));
    const recent = [];
    for (const r of all) for (const v of r.f.visits || []) recent.push({ r, v });
    recent.sort((a, b) => b.v.date.localeCompare(a.v.date));
    const last30 = recent.filter((x) => x.v.date >= E.addDays(today, -30)).length;
    return `<div class="page-head"><h1>Visits</h1><p class="muted">${due.length} due or late · ${last30} in the last 30 days</p></div>
    <div class="stack">
      <section class="glass panel"><div class="panel-title">Due now</div>
        ${due.length ? `<ul class="farms">${due.slice(0, 40).map((r) => farmRow(r, 'visit', today, { visitBtn: true })).join('')}</ul>` : '<p class="why">No visits are due today.</p>'}
        <p class="small muted">A visit is due every 3 weeks, when flowering starts, and in the week before the crop is mature.</p>
      </section>
      ${soon.length ? `<section class="glass panel"><div class="panel-title">In the next 7 days</div><ul class="farms">${soon.map((r) => `<li class="farm-item"><button class="farm-row" data-open="${r.f.id}"><span class="fr-main"><b>${esc(r.farmer?.name || r.f.name)}</b><span class="sub">${esc(r.plan.reason)} · ${esc(r.farmer?.community || r.f.place || '')}</span></span><span class="badge low">${fmt(r.plan.due, { weekday: 'short', day: 'numeric' })}</span></button></li>`).join('')}</ul></section>` : ''}
      <section class="glass panel"><div class="panel-title">Recent visits</div>
        ${recent.length ? `<ul class="records">${recent.slice(0, 30).map(({ r, v }) => `<li><div class="d"><b>${fmt(v.date, { day: 'numeric' })}</b><small>${fmt(v.date, { month: 'short' })}</small></div><button class="o-visit" data-open="${r.f.id}"><b>${esc(r.farmer?.name || r.f.name)}</b><span class="small muted">${esc([r.f.name, v.stage ? api.LOG_TYPES[v.stage][0] + (v.value ? `: ${v.value}` : '') : null, v.distance != null ? (v.distance <= 500 ? 'at the field' : `${O.distanceLabel(v.distance)} away`) : null].filter(Boolean).join(' · '))}</span>${v.notes ? `<span class="small muted">${esc(v.notes)}</span>` : ''}</button><span></span></li>`).join('')}</ul>` : '<p class="why">Visits you log show here.</p>'}
      </section>
    </div>`;
  }

  // ---------- map ----------
  const TILE = 256;
  const wx = (lon, z) => ((lon + 180) / 360) * TILE * 2 ** z;
  const wy = (lat, z) => { const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * TILE * 2 ** z; };

  function pinKind(r, today) {
    if (O.harvested(r.f)) return ['done', '✓', 'Harvested'];
    if (r.plan.overdue || r.risk.level === 'high') return ['high', '!', r.plan.overdue ? 'Visit late' : r.risk.label];
    if (r.f.sum && r.f.sowing <= today && E.diffDays(r.f.sum.harvest.start, today) <= 14) return ['medium', 'H', 'Harvest soon'];
    return ['low', '', 'On track'];
  }

  function viewMap() {
    const today = localToday();
    const all = rows().filter((r) => isFinite(+r.f.lat) && isFinite(+r.f.lon) && r.f.lat !== '');
    let near = '';
    if (all.length) {
      const list = ui.pos ? all.map((r) => ({ r, d: O.distanceM(ui.pos, { lat: +r.f.lat, lon: +r.f.lon }) })).sort((a, b) => a.d - b.d) : all.map((r) => ({ r })).sort((a, b) => String(a.r.farmer?.community || '').localeCompare(String(b.r.farmer?.community || '')));
      near = `<section class="glass panel"><div class="panel-head"><div class="panel-title">${ui.pos ? 'Nearest first' : 'By community'}</div></div>
        <ul class="farms">${list.slice(0, 50).map(({ r, d }) => { const [c, , label] = pinKind(r, today); return `<li class="farm-item"><button class="farm-row" data-open="${r.f.id}"><span class="fr-main"><b>${esc(r.farmer?.name || r.f.name)}</b><span class="sub">${esc([r.f.name, r.farmer?.community].filter(Boolean).join(' · '))}</span>${d != null ? `<span class="sub">${O.distanceLabel(d)} ${O.bearingWord(ui.pos, { lat: +r.f.lat, lon: +r.f.lon })}</span>` : ''}</span><span class="badge ${c}">${esc(label)}</span></button></li>`; }).join('')}</ul></section>`;
    }
    return `<div class="page-head"><h1>Map</h1><p class="muted">${all.length} field${all.length === 1 ? '' : 's'}${ui.pos ? '' : '. Tap Where am I to sort by distance.'}</p></div>
    <div class="stack">
      <section class="glass panel map-panel">
        <div class="map" id="o-map" role="application" aria-label="Map of fields. Use the list below the map for the same fields in order."><div class="map-layer" id="o-map-layer"></div>
          <div class="map-zoom"><button class="circle" data-zoom="1" aria-label="Zoom in">+</button><button class="circle" data-zoom="-1" aria-label="Zoom out">−</button></div>
        </div>
        <div class="map-card" id="o-map-card" hidden></div>
        <div class="key"><span><i class="k high"></i>! Visit late or high risk</span><span><i class="k medium"></i>H Harvest within 2 weeks</span><span><i class="k low"></i>On track</span><span><i class="k you"></i>You</span></div>
        <button class="btn" data-o="where">${ICON.pin}Where am I?</button>
        <p class="small muted" id="o-map-note">Map © OpenStreetMap contributors. With no signal the map background is blank, and the fields and distances still show.</p>
      </section>
      ${near}
    </div>`;
  }

  function drawMap() {
    const el = document.getElementById('o-map'), layer = document.getElementById('o-map-layer');
    if (!el || !layer) return;
    const today = localToday();
    const all = rows().filter((r) => isFinite(+r.f.lat) && isFinite(+r.f.lon) && r.f.lat !== '');
    const W = el.clientWidth, H = el.clientHeight;
    if (!ui.map) {
      const pts = all.map((r) => ({ lat: +r.f.lat, lon: +r.f.lon }));
      if (ui.pos) pts.push(ui.pos);
      if (!pts.length) pts.push({ lat: 7.95, lon: -1.03 }); // Ghana
      let z = 16;
      const fit = (zz) => {
        const xs = pts.map((p) => wx(p.lon, zz)), ys = pts.map((p) => wy(p.lat, zz));
        return { ok: Math.max(...xs) - Math.min(...xs) <= W - 64 && Math.max(...ys) - Math.min(...ys) <= H - 64, cx: (Math.max(...xs) + Math.min(...xs)) / 2, cy: (Math.max(...ys) + Math.min(...ys)) / 2 };
      };
      while (z > 3 && !fit(z).ok) z--;
      if (pts.length === 1) z = Math.min(z, 13);
      if (!all.length) z = 6;
      const c = fit(z);
      ui.map = { z, cx: c.cx, cy: c.cy };
    }
    const { z, cx, cy } = ui.map;
    const x0 = cx - W / 2, y0 = cy - H / 2, n = 2 ** z;
    let html = '';
    for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + W) / TILE); tx++) {
      for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + H) / TILE); ty++) {
        if (ty < 0 || ty >= n) continue;
        const wxT = ((tx % n) + n) % n;
        html += `<img class="tile" alt="" draggable="false" src="https://tile.openstreetmap.org/${z}/${wxT}/${ty}.png" style="left:${Math.round(tx * TILE - x0)}px;top:${Math.round(ty * TILE - y0)}px" onerror="this.remove()">`;
      }
    }
    for (const r of all) {
      const [c, g, label] = pinKind(r, today);
      const px = wx(+r.f.lon, z) - x0, py = wy(+r.f.lat, z) - y0;
      if (px < -24 || py < -24 || px > W + 24 || py > H + 24) continue;
      html += `<button class="pin ${c}" data-pin="${r.f.id}" style="left:${px.toFixed(0)}px;top:${py.toFixed(0)}px" aria-label="${esc(`${r.farmer?.name || r.f.name}, ${r.f.name}: ${label}`)}"><i>${g}</i></button>`;
    }
    if (ui.pos) html += `<span class="pin you" style="left:${(wx(ui.pos.lon, z) - x0).toFixed(0)}px;top:${(wy(ui.pos.lat, z) - y0).toFixed(0)}px" aria-label="You are here"><i></i></span>`;
    layer.innerHTML = html;
    layer.querySelectorAll('[data-pin]').forEach((b) => b.onclick = (e) => { e.stopPropagation(); showPin(b.dataset.pin); });
  }

  function showPin(id) {
    const card = document.getElementById('o-map-card');
    const r = rows().find((x) => x.f.id === id);
    if (!card || !r) return;
    const [, , label] = pinKind(r, localToday());
    card.innerHTML = `<div><b>${esc(r.farmer?.name || r.f.name)}</b><span class="small muted">${esc([r.f.name, r.farmer?.community, label].filter(Boolean).join(' · '))}</span>${ui.pos ? `<span class="small muted">${O.distanceLabel(O.distanceM(ui.pos, { lat: +r.f.lat, lon: +r.f.lon }))} ${O.bearingWord(ui.pos, { lat: +r.f.lat, lon: +r.f.lon })}</span>` : ''}</div><button class="btn sm lime" data-open="${r.f.id}">Open</button>`;
    card.hidden = false;
    bindRows(card);
  }

  function bindMap() {
    const v = document.getElementById('view');
    const el = document.getElementById('o-map');
    bindRows(v);
    drawMap();
    v.querySelectorAll('[data-zoom]').forEach((b) => b.onclick = () => {
      const m = ui.map, dz = +b.dataset.zoom, z = Math.max(3, Math.min(18, m.z + dz));
      const k = 2 ** (z - m.z);
      ui.map = { z, cx: m.cx * k, cy: m.cy * k }; drawMap();
    });
    let drag = null;
    el.onpointerdown = (e) => { if (e.target.closest('button')) return; drag = { x: e.clientX, y: e.clientY, cx: ui.map.cx, cy: ui.map.cy, moved: false }; el.setPointerCapture(e.pointerId); };
    el.onpointermove = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      ui.map.cx = drag.cx - dx; ui.map.cy = drag.cy - dy; drawMap();
    };
    el.onpointerup = el.onpointercancel = () => { drag = null; };
    v.querySelectorAll('[data-o="where"]').forEach((b) => b.onclick = async () => {
      b.disabled = true;
      try {
        const c = await Locate.getPosition();
        ui.pos = { lat: c.latitude, lon: c.longitude }; ui.map = null; api.render();
      } catch (e) {
        const note = document.getElementById('o-map-note');
        if (note) note.textContent = Locate.explain(e.code, { app: !!globalThis.Capacitor?.isNativePlatform?.() }).replace(/,? or type the coordinates below\.?|Or type the coordinates below\./, '.');
      } finally { b.disabled = false; }
    });
  }

  // ---------- messages ----------
  const AUDIENCES = { harvest: 'Harvest in the next 30 days', risk: 'Flowering risk', visit: 'Visit due', all: 'All farmers' };
  const DEFAULT_T = { harvest: 'harvest', risk: 'flowering', visit: 'visit', all: 'custom' };

  function recipients(audience, template) {
    const today = localToday();
    const all = rows().filter((r) => r.farmer);
    let list;
    if (audience === 'harvest') list = O.filterRows(all, 'harvest', today).filter((r) => r.f.sum.harvest.start <= E.addDays(today, 30));
    else if (audience === 'risk') list = O.filterRows(all, 'risk', today);
    else if (audience === 'visit') list = O.filterRows(all, 'visit', today);
    else list = O.filterRows(all, 'all', today);
    // one message per farmer for messages not about a particular field
    if (template === 'custom') { const seen = new Set(); list = list.filter((r) => !seen.has(r.farmer.id) && seen.add(r.farmer.id)); }
    return list.map((r) => ({ r, text: O.smsFor(template, { farmer: r.farmer, field: r.f, officer: S().officer, custom: ui.custom }) }));
  }

  function sentOn(r, template) {
    const s = (S().sent || []).filter((x) => x.fieldId === r.f.id && x.template === template).map((x) => x.date).sort().pop();
    return s || null;
  }

  function viewMessages() {
    const audience = ui.audience || 'harvest';
    const template = ui.template || DEFAULT_T[audience];
    const counts = Object.fromEntries(Object.keys(AUDIENCES).map((k) => [k, recipients(k, 'visit').length]));
    return `<div class="page-head"><h1>Messages</h1><p class="muted">SMS reminders go out from your phone's messaging app at normal SMS rates. Farmers with basic phones get them too.</p></div>
    <div class="stack">
      <section class="glass panel">
        <fieldset><legend>Send to</legend><div class="chips" role="group">${Object.entries(AUDIENCES).map(([k, l]) => `<button class="chip" data-aud="${k}" aria-pressed="${k === audience}">${l} <span class="n">${counts[k]}</span></button>`).join('')}</div></fieldset>
        <fieldset><legend>Message</legend><div class="tiles">${Object.entries(O.TEMPLATES).map(([k, l]) => `<label><input type="radio" name="tpl" value="${k}" ${k === template ? 'checked' : ''}><b>${l}</b></label>`).join('')}</div></fieldset>
        <label class="field" for="m-custom" ${template === 'custom' ? '' : 'hidden'}><span>Your message</span><textarea id="m-custom" rows="3" maxlength="459" placeholder="Training on safe storage, Thursday 10am at the chief's palace.">${esc(ui.custom)}</textarea><span class="hint">{name} becomes each farmer's first name.</span></label>
      </section>
      <section class="glass panel" id="m-list" aria-live="polite">${messageList(audience, template)}</section>
    </div>`;
  }

  function messageList(audience, template) {
    const list = recipients(audience, template);
    const ready = list.filter((x) => x.text && x.r.farmer.phone);
    const skipped = list.length - ready.length;
    if (!list.length) return '<p class="why">No farmers in this group right now.</p>';
    const same = template === 'custom' && !ui.custom.includes('{name}');
    const group = same && ready.length > 1 && !isIos() && ui.custom.trim();
    return `<div class="panel-head"><div class="panel-title">${ready.length} message${ready.length === 1 ? '' : 's'}</div>${ready.length ? '<button class="btn sm" data-m="copy">Copy all</button>' : ''}</div>
      ${group ? `<a class="btn lime" data-m="group" href="${esc(O.smsUri(ready.map((x) => x.r.farmer.phone), ready[0].text))}">Send one SMS to all ${ready.length}</a>` : ''}
      <ul class="msgs">${list.map(({ r, text }) => {
        const p = O.smsParts(text);
        const sent = sentOn(r, template);
        const who = `<b>${esc(r.farmer.name)}</b><span class="small muted">${esc([r.farmer.phone ? O.phoneLabel(r.farmer.phone) : 'No phone number', template === 'custom' ? null : r.f.name].filter(Boolean).join(' · '))}</span>`;
        if (!text) return `<li><div>${who}<p class="small muted">${template === 'custom' ? 'Write the message above.' : 'This message does not fit this field yet.'}</p></div></li>`;
        return `<li><div>${who}<p class="msg">${esc(text)}</p><span class="small muted">${p.n} SMS${p.unicode ? ', special letters' : ''}${sent ? ` · sent ${fmt(sent)}` : ''}</span></div>
          ${r.farmer.phone ? `<a class="btn sm ${sent ? '' : 'lime'}" data-send="${r.f.id}" href="${esc(O.smsUri(r.farmer.phone, text, { ios: isIos() }))}">${sent ? 'Send again' : 'Send'}</a>` : `<button class="btn sm" data-fix="${r.farmer.id}">Add number</button>`}</li>`;
      }).join('')}</ul>
      ${skipped ? `<p class="small muted">${skipped} without a phone number or a forecast are not counted.</p>` : ''}
      <p class="small muted">Send opens your SMS app with the message filled in. Check it, then press send there.${list.some((x) => x.r.farmer.lang === 'tw') ? ' Twi messages are a first draft: please check the wording with a Twi speaker before relying on them.' : ''}</p>`;
  }

  function bindMessages() {
    const v = document.getElementById('view');
    const audience = () => ui.audience || 'harvest';
    const template = () => ui.template || DEFAULT_T[audience()];
    const paintList = () => { const el = document.getElementById('m-list'); el.innerHTML = messageList(audience(), template()); bindList(el); };
    v.querySelectorAll('[data-aud]').forEach((b) => b.onclick = () => { ui.audience = b.dataset.aud; ui.template = null; api.render(); });
    v.querySelectorAll('input[name=tpl]').forEach((r) => r.onchange = () => { ui.template = r.value; api.render(); });
    const c = document.getElementById('m-custom');
    if (c) c.oninput = () => { ui.custom = c.value; paintList(); };
    const bindList = (root) => {
      root.querySelectorAll('[data-send]').forEach((a) => a.addEventListener('click', () => {
        const s = S();
        const r = rows().find((x) => x.f.id === a.dataset.send);
        (s.sent ||= []).push({ date: localToday(), fieldId: a.dataset.send, farmerId: r?.farmer?.id, template: template() });
        if (s.sent.length > 1000) s.sent.splice(0, s.sent.length - 1000);
        api.persist();
        setTimeout(paintList, 400);
      }));
      root.querySelectorAll('[data-m="group"]').forEach((a) => a.addEventListener('click', () => {
        const s = S();
        for (const { r } of recipients(audience(), template()).filter((x) => x.text && x.r.farmer.phone)) (s.sent ||= []).push({ date: localToday(), fieldId: r.f.id, farmerId: r.farmer.id, template: template() });
        api.persist(); setTimeout(paintList, 400);
      }));
      root.querySelectorAll('[data-fix]').forEach((b) => b.onclick = () => openFarmerForm(farmers().find((x) => x.id === b.dataset.fix)));
      root.querySelectorAll('[data-m="copy"]').forEach((b) => b.onclick = async () => {
        const text = recipients(audience(), template()).filter((x) => x.text && x.r.farmer.phone).map((x) => `${x.r.farmer.name} (${O.phoneLabel(x.r.farmer.phone)}): ${x.text}`).join('\n\n');
        try { await navigator.clipboard.writeText(text); toast('Copied. Paste into WhatsApp or a note.'); } catch { toast('Could not copy on this phone.'); }
      });
    };
    bindList(v);
  }

  // ---------- routing ----------
  const views = { farms: viewFarms, visits: viewVisits, map: viewMap, messages: viewMessages };
  const binders = { farms: bindFarms, visits: () => { bindRows(document.getElementById('view')); summarizeAll(); }, map: bindMap, messages: bindMessages };
  function renderRoute(route) {
    const v = document.getElementById('view');
    v.innerHTML = `<div class="wrap">${(views[route] || viewFarms)()}</div>`;
    v.querySelectorAll('[data-o="setup"]').forEach((b) => b.onclick = () => openSetup());
    (binders[route] || bindFarms)();
  }

  // the field's screens keep the officer's summary in step with what they show
  function afterCompute(f, ctx) {
    if (!on() || f.example || !ctx.est) return;
    try { f.sum = O.summarize(f, { est: ctx.est, risk: ctx.risk, harvest: ctx.harvest, wx: ctx.wx, today: localToday() }); } catch { /* keep the old one */ }
  }

  return { on, navHtml, renderRoute, fieldBar, bindFieldBar, openSetup, aboutBlock, openFarmerForm, openVisitForm, summarizeAll, afterCompute, farmerOf, resetMap: () => { ui.map = null; } };
}
