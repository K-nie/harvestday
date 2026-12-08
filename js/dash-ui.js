// The home screens for each role (see js/dash.js for the rules):
//   manager:    Home (decisions, counts, plots, team, harvest calendar, money, activity),
//               Team, Money and More
//   worker:     Today (next job, keep out, quick record, questions), Record, My week
//   supervisor: the worker screens for one block, plus Team and giving jobs
//   farmer:     extra parts around the field screen: field cards, this week,
//               7-day weather, money notebook and the extension agent's number
import * as E from './engine.js';
import * as B from './board.js';
import * as C from './crops.js';
import * as D from './dash.js';
import * as G from './guide.js';
import { ICON, CROP_ICON } from './farm-ui.js';

const SEEN_ICON = { pest: 'bug', weeds: 'hoe', dry: 'drop', ripe: 'basket', theft: 'alert', tool: 'tool' };

export function createDash(api, farm) {
  const { esc, fmt, fmtRange, toast, openSheet, closeSheet, localToday } = api;
  const S = () => api.state();
  const role = () => S().role;
  const me = () => farm.me();
  const tasks = () => (S().tasks ||= []);
  const team = () => (S().team ||= []);
  const money = () => (S().money ||= []);
  const farmInfo = () => (S().farm ||= { name: '', showPay: false });
  const plots = () => farm.plots('all');
  const byId = (id) => S().fields.find((f) => f.id === id);
  const jobsFor = (f) => farm.jobsFor(f, localToday());
  const ico = (k) => ICON[k] || ICON.plant;
  const jobLabel = (k) => B.JOB_TYPES[k]?.label || k;
  const jobVerb = (k) => B.JOB_TYPES[k]?.verb || k;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const save = () => api.persist();
  const rerender = () => { save(); api.render(); };

  // ---------- shared parts ----------
  // Until company accounts are on, everything stays on this phone. Say so plainly.
  const syncBadge = (big = false) => `<p class="sync ${big ? 'big' : ''}" role="status">${ICON.phone}<span><b>Saved on this phone</b>${big ? '<small>Sharing with your manager starts when company accounts are switched on.</small>' : ''}</span></p>`;
  function keepOut(fields) {
    const now = new Date();
    const rows = fields.map((f) => ({ f, c: B.sprayClocks(f, now) })).filter((x) => x.c.noEntryUntil);
    return rows.map(({ f, c }) => {
      const t = new Date(c.noEntryUntil);
      const when = `${t.toISOString().slice(0, 10) === localToday() ? 'today' : fmt(c.noEntryUntil.slice(0, 10))} at ${t.toTimeString().slice(0, 5)}`;
      return `<div class="keepout" role="alert">${ICON.alert}<span><b>Do not enter ${esc(f.name)} until ${when}.</b><small>Sprayed${c.product ? ` with ${esc(c.product)}` : ''}. Wait for the re-entry time on the label.</small></span></div>`;
    }).join('');
  }
  const weekOf = () => plots().map((f) => f.plot?.week).find((w) => w?.length) || null;
  function weatherStrip(week) {
    if (!week?.length) return '<p class="small muted">The forecast appears once a plot has weather.</p>';
    return `<div class="wx7">${week.map((d) => `<div class="${(d.rain || 0) >= 2 || (d.pop ?? 0) >= 60 ? 'wet' : ''}"><small>${d.date === localToday() ? 'Today' : fmt(d.date, { weekday: 'short' })}</small><b>${Math.round(d.tmax)}°</b><span>${Math.round(d.tmin)}°</span><em>${d.rain >= 1 ? `${Math.round(d.rain)} mm` : d.pop != null ? `${d.pop}%` : ''}</em></div>`).join('')}</div>`;
  }
  const quickButtons = () => `<div class="quick">${Object.entries(D.SEEN).map(([k, v]) => `<button type="button" data-seen="${k}">${ico(SEEN_ICON[k])}<span>${esc(v.label)}</span></button>`).join('')}</div>`;
  const recWhat = (j) => [j.product, j.qty != null ? `${j.qty} ${j.unit}` : '', j.type === 'scout' ? B.FINDINGS[j.finding] : '', j.pest].filter(Boolean).join(' · ');

  // ---------- sheets ----------
  function giveJob({ plot = null, job = 'scout', task = null, seen = null } = {}) {
    const list = plots();
    if (!list.length) { toast('Add a plot first.'); return; }
    const t = task ? tasks().find((x) => x.id === task) : null;
    const f = byId(t?.plot || plot) || list[0];
    const today = localToday();
    const names = [...new Set([...team().map((p) => p.name), ...S().fields.flatMap((x) => (x.jobs || []).map((j) => j.by))].filter(Boolean))];
    const types = B.JOB_KEYS;
    openSheet(`<h2>${t ? 'Change or reassign job' : 'Give a job'}</h2>
    <form id="give-form">
      <label class="field" for="gj-plot"><span>Plot</span><select id="gj-plot" name="plot">${list.map((x) => `<option value="${x.id}" ${x.id === f.id ? 'selected' : ''}>${esc(x.name)} · ${esc(C.profileOf(x).label)}${x.block ? ` · ${esc(x.block)}` : ''}</option>`).join('')}</select></label>
      <fieldset><legend>Job</legend><div class="tiles jobtiles">${types.map((k) => `<label><input type="radio" name="job" value="${k}" ${k === (t?.job || job) ? 'checked' : ''}>${ico(B.JOB_TYPES[k].icon)}<b>${B.JOB_TYPES[k].label}</b></label>`).join('')}</div></fieldset>
      <div class="two">
        <label class="field" for="gj-who"><span>Who <span class="hint">empty = anyone</span></span><input id="gj-who" name="who" list="gj-names" maxlength="40" value="${esc(t?.who || '')}"><datalist id="gj-names">${names.map((n) => `<option>${esc(n)}</option>`).join('')}</datalist></label>
        <label class="field" for="gj-date"><span>Day</span><input type="date" id="gj-date" name="date" value="${t && t.date >= today ? t.date : today}" min="${today}" required></label>
      </div>
      <label class="field" for="gj-amount"><span>How much <span class="hint">optional</span></span><input id="gj-amount" name="amount" maxlength="80" value="${esc(t?.amount || '')}" placeholder="For example 2 bags NPK, one cup per plant"></label>
      <label class="field" for="gj-note"><span>Instructions <span class="hint">optional</span></span><textarea id="gj-note" name="note" rows="2" maxlength="300">${esc(t?.note || '')}</textarea></label>
      <label class="field" for="gj-checks"><span>Checklist <span class="hint">one step a line</span></span><textarea id="gj-checks" name="checks" rows="3" maxlength="400" placeholder="Mix in the knapsack, not the bucket&#10;Spray rows 1 to 20">${esc((t?.checks || []).map((c) => c.t).join('\n'))}</textarea></label>
      <label class="field" for="gj-every"><span>Repeat</span><select id="gj-every" name="every">${[[0, 'Once'], [3, 'Every 3 days'], [4, 'Every 4 days'], [7, 'Every week'], [14, 'Every 2 weeks'], [30, 'Every month']].map(([d, l]) => `<option value="${d}" ${(t?.every || 0) === d ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <button class="btn lime" type="submit">${t ? 'Save changes' : 'Give the job'}</button>
      ${t ? '<button class="btn" type="button" data-act="cancel-task">Cancel this job</button>' : ''}
    </form>`);
    const form = document.getElementById('give-form');
    form.onsubmit = (e) => {
      e.preventDefault();
      const checks = form.checks.value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 12).map((x) => ({ t: x, done: false }));
      const data = { plot: form.plot.value, job: form.job.value, who: form.who.value.trim(), date: form.date.value, amount: form.amount.value.trim() || undefined, note: form.note.value.trim() || undefined, checks, every: +form.every.value || 0 };
      if (t) Object.assign(t, data, { status: 'planned', reason: undefined, startedAt: undefined });
      else tasks().push({ id: api.uid(), ...data, status: 'planned', by: me().name || undefined, at: new Date().toISOString(), order: tasks().length });
      if (seen) { const s = (byId(plot)?.seen || []).find((x) => x.id === seen); if (s) s.done = true; }
      closeSheet().then(() => { rerender(); toast(t ? 'Job changed.' : `${jobLabel(data.job)} given${data.who ? ` to ${data.who}` : ''}.`); });
    };
    form.querySelector('[data-act="cancel-task"]')?.addEventListener('click', () => { t.void = { at: new Date().toISOString(), by: me().name || undefined }; closeSheet().then(() => { rerender(); toast('Job cancelled.', { action: 'Undo', ms: 7000, onAction: () => { delete t.void; rerender(); } }); }); });
  }

  function approvals() {
    const rows = plots().flatMap((f) => (f.jobs || []).filter((j) => D.needsLook(j) || (j.query?.reply && !j.query.read)).map((j) => ({ f, j }))).sort((a, b) => b.j.date.localeCompare(a.j.date));
    if (!rows.length) { toast('Nothing waiting for approval.'); return; }
    const plain = rows.filter(({ f, j }) => !D.oddEntry(f, j) && !j.needsApproval && !j.query);
    openSheet(`<h2>Work to approve</h2>
      <p class="muted small">Approved days count towards pay. Ask a question when something looks wrong.</p>
      <ul class="records approvals">${rows.map(({ f, j }) => {
        const odd = D.oddEntry(f, j);
        return `<li data-rec="${j.id}" data-f="${f.id}"><div class="d"><b>${fmt(j.date, { day: 'numeric' })}</b><small>${fmt(j.date, { month: 'short' })}</small></div><div>
          <b style="font-weight:500">${esc(jobLabel(j.type))} · ${esc(f.name)}</b>
          <div class="small muted">${esc(j.by || 'Unknown')}${recWhat(j) ? ` · ${esc(recWhat(j))}` : ''}${j.note ? ` · ${esc(j.note)}` : ''}</div>
          ${odd ? `<p class="small warnline">${esc(odd)}</p>` : ''}${j.needsApproval ? '<p class="small warnline">Recorded inside a spray interval.</p>' : ''}
          ${j.query ? `<p class="small">You asked: ${esc(j.query.msg)}${j.query.reply ? `<br><b>Answer:</b> ${esc(j.query.reply)}` : ' <span class="muted">(no answer yet)</span>'}</p>` : ''}
          <div class="two"><button class="btn sm lime" data-ok>Approve</button><button class="btn sm" data-ask>Ask a question</button></div>
          <div class="ask" hidden><input maxlength="120" placeholder="For example: how many bags did you use?" aria-label="Question"><button class="btn sm" data-send>Send</button></div>
        </div><span></span></li>`;
      }).join('')}</ul>
      ${plain.length > 1 ? `<button class="btn" data-act="approve-all">Approve the ${plain.length} ordinary records</button>` : ''}`);
    const sheet = document.getElementById('sheet');
    const find = (li) => (byId(li.dataset.f)?.jobs || []).find((x) => x.id === li.dataset.rec);
    const done = (li) => { li.remove(); if (!sheet.querySelector('[data-rec]')) closeSheet().then(api.render); };
    sheet.querySelectorAll('[data-rec]').forEach((li) => {
      li.querySelector('[data-ok]').onclick = () => { const j = find(li); j.approved = { by: me().name || 'Manager', at: new Date().toISOString() }; if (j.query) j.query.read = true; save(); done(li); };
      li.querySelector('[data-ask]').onclick = () => { li.querySelector('.ask').hidden = false; li.querySelector('.ask input').focus(); };
      li.querySelector('[data-send]').onclick = () => {
        const msg = li.querySelector('.ask input').value.trim();
        if (!msg) return;
        find(li).query = { msg, by: me().name || 'Manager', at: new Date().toISOString() };
        save(); toast('Question saved for the worker.'); done(li);
      };
    });
    sheet.querySelector('[data-act="approve-all"]')?.addEventListener('click', () => {
      const at = new Date().toISOString();
      for (const { j } of plain) j.approved = { by: me().name || 'Manager', at };
      closeSheet().then(() => { rerender(); toast(`${plain.length} records approved.`); });
    });
  }

  function cantDo(taskId) {
    const t = tasks().find((x) => x.id === taskId);
    if (!t) return;
    openSheet(`<h2>Can't do this job</h2><p class="muted">${esc(jobLabel(t.job))} on ${esc(byId(t.plot)?.name || '')}. Your manager will see why.</p>
      <form id="cant-form"><div class="tiles three">${Object.entries(D.CANT).map(([k, l]) => `<label><input type="radio" name="reason" value="${k}" ${k === 'rain' ? 'checked' : ''}><b>${l}</b></label>`).join('')}</div>
      <label class="field" for="cf-note"><span>Note <span class="hint">optional</span></span><input id="cf-note" name="note" maxlength="120"></label>
      <button class="btn lime" type="submit">Tell my manager</button></form>`);
    const form = document.getElementById('cant-form');
    form.onsubmit = (e) => {
      e.preventDefault();
      Object.assign(t, { status: 'cant', reason: form.reason.value, cantNote: form.note.value.trim() || undefined, cantAt: new Date().toISOString(), cantBy: me().name || undefined });
      closeSheet().then(() => { rerender(); toast('Saved. Your manager will see it.'); });
    };
  }

  function quickSeen(what) {
    const list = plots();
    if (!list.length) { toast('Add a plot first.'); return; }
    const v = D.SEEN[what];
    const last = S().lastPlot && list.some((x) => x.id === S().lastPlot) ? S().lastPlot : list[0].id;
    openSheet(`<h2>${ico(SEEN_ICON[what])} ${esc(v.label)}</h2>
      <form id="seen-form">
        <label class="field" for="sf-plot"><span>Where</span><select id="sf-plot" name="plot">${list.map((x) => `<option value="${x.id}" ${x.id === last ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        ${what === 'pest' ? `<label class="field" for="sf-pest"><span>Which one <span class="hint">if you know</span></span><input id="sf-pest" name="pest" maxlength="60" list="sf-pests"><datalist id="sf-pests"></datalist></label>` : ''}
        <label class="field" for="sf-note"><span>Note <span class="hint">optional</span></span><input id="sf-note" name="note" maxlength="120"></label>
        <button class="btn lime" type="submit">Save</button>
      </form>`);
    const form = document.getElementById('seen-form');
    const fillPests = () => { const dl = document.getElementById('sf-pests'); if (dl) dl.innerHTML = farm.pestsFor(C.cropOf(byId(form.plot.value))).map((p) => `<option>${esc(p)}</option>`).join(''); };
    form.plot.onchange = fillPests; fillPests();
    form.onsubmit = (e) => {
      e.preventDefault();
      const f = byId(form.plot.value);
      const note = [form.pest?.value.trim(), form.note.value.trim()].filter(Boolean).join(': ');
      (f.seen ||= []).push({ id: api.uid(), what, date: localToday(), at: new Date().toISOString(), by: me().name || undefined, role: role(), note: note || undefined });
      S().lastPlot = f.id;
      closeSheet().then(() => { rerender(); toast(`Saved: ${v.label.toLowerCase()} on ${f.name}.`); });
    };
  }

  function moneyEntry(kind = 'out', { plot = null, farmer = false } = {}) {
    const list = farmer ? S().fields.filter((f) => !f.example) : plots();
    const cats = farmer ? D.FARMER_SPEND : Object.keys(D.SPEND);
    openSheet(`<h2>${kind === 'in' ? 'Money received' : 'Money spent'}</h2>
      <form id="money-form">
        ${kind === 'out' ? `<fieldset><legend>On what</legend><div class="tiles three">${cats.map((k, i) => `<label><input type="radio" name="cat" value="${k}" ${i === 0 ? 'checked' : ''}><b>${D.SPEND[k]}</b></label>`).join('')}</div></fieldset>` : ''}
        <div class="two">
          <label class="field" for="mf-amt"><span>Amount, GH¢</span><input id="mf-amt" name="amount" inputmode="decimal" pattern="\\d{1,7}(\\.\\d{1,2})?" required></label>
          <label class="field" for="mf-date"><span>Date</span><input type="date" id="mf-date" name="date" value="${localToday()}" max="${localToday()}" required></label>
        </div>
        <label class="field" for="mf-plot"><span>${farmer ? 'Field' : 'Plot'} <span class="hint">optional</span></span><select id="mf-plot" name="plot"><option value="">${farmer ? 'All fields' : 'Whole farm'}</option>${list.map((x) => `<option value="${x.id}" ${x.id === plot ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
        <label class="field" for="mf-note"><span>Note <span class="hint">optional</span></span><input id="mf-note" name="note" maxlength="80" placeholder="${kind === 'in' ? 'Buyer, how many bags' : 'Shop, how many'}"></label>
        <button class="btn lime" type="submit">Save</button>
      </form>`);
    const form = document.getElementById('money-form');
    form.onsubmit = (e) => {
      e.preventDefault();
      const amount = +form.amount.value;
      if (!(amount > 0)) { toast('Enter the amount.'); return; }
      money().push({ id: api.uid(), kind, cat: kind === 'in' ? 'sales' : form.cat.value, amount, date: form.date.value, plot: form.plot.value || undefined, note: form.note.value.trim() || undefined, by: me().name || undefined, at: new Date().toISOString() });
      closeSheet().then(() => { rerender(); toast(`${D.cedis(amount)} saved.`); });
    };
  }

  function personSheet(name) {
    let p = team().find((x) => D.norm(x.name) === D.norm(name));
    const isNew = !p;
    p ||= { id: api.uid(), name: name || '', role: 'worker' };
    const today = localToday();
    const owed = isNew ? null : D.payOwed(plots(), p, today);
    const mgr = role() === 'manager';
    openSheet(`<h2>${isNew ? 'Add a person' : esc(p.name)}</h2>
      <form id="person-form">
        <label class="field" for="pf-name"><span>Name</span><input id="pf-name" name="name" value="${esc(p.name)}" maxlength="40" required></label>
        <div class="two">
          <label class="field" for="pf-phone"><span>Phone <span class="hint">optional</span></span><input id="pf-phone" name="phone" type="tel" value="${esc(p.phone || '')}" maxlength="20"></label>
          <label class="field" for="pf-role"><span>Role</span><select id="pf-role" name="role">${['worker', 'supervisor', 'manager'].map((r) => `<option value="${r}" ${p.role === r ? 'selected' : ''}>${r[0].toUpperCase() + r.slice(1)}</option>`).join('')}</select></label>
        </div>
        ${mgr ? `<label class="field" for="pf-rate"><span>Day rate, GH¢ <span class="hint">optional, for pay owed</span></span><input id="pf-rate" name="rate" inputmode="decimal" value="${esc(p.rate ?? '')}" pattern="\\d{1,5}(\\.\\d{1,2})?"></label>` : ''}
        ${owed ? `<div class="glass panel owed"><b>${D.cedis(owed.amount)} owed</b><small>${plural(owed.days, 'approved day')} since ${owed.from === '2000-01-01' ? 'the start' : fmt(owed.from)}${owed.waiting ? `, ${owed.waiting} more waiting for approval` : ''}.</small>${owed.amount > 0 ? '<button type="button" class="btn sm" data-act="paid">Mark as paid</button>' : ''}</div>` : ''}
        ${p.phone ? `<a class="btn" href="tel:${esc(p.phone.replace(/[^\d+]/g, ''))}">${ICON.phone}Call</a>` : ''}
        <button class="btn lime" type="submit">Save</button>
        ${!isNew && mgr ? '<button type="button" class="btn" data-act="remove-person">Remove from team</button>' : ''}
      </form>`);
    const form = document.getElementById('person-form');
    form.onsubmit = (e) => {
      e.preventDefault();
      Object.assign(p, { name: form.name.value.trim(), phone: form.phone.value.trim() || undefined, role: form.role.value });
      if (form.rate) p.rate = form.rate.value.trim() === '' ? undefined : +form.rate.value;
      if (isNew) team().push(p);
      closeSheet().then(() => { rerender(); toast('Saved.'); });
    };
    form.querySelector('[data-act="paid"]')?.addEventListener('click', () => {
      money().push({ id: api.uid(), kind: 'out', cat: 'labour', amount: owed.amount, date: today, note: `Pay: ${p.name}, ${plural(owed.days, 'day')}`, by: me().name || undefined, at: new Date().toISOString() });
      p.paidTo = today;
      closeSheet().then(() => { rerender(); toast(`${D.cedis(owed.amount)} recorded as paid to ${p.name}.`); });
    });
    form.querySelector('[data-act="remove-person"]')?.addEventListener('click', () => { const i = team().indexOf(p); if (i >= 0) team().splice(i, 1); closeSheet().then(() => { rerender(); toast(`${p.name} removed. Their records stay.`); }); });
  }

  // runs the action on a decision card
  function act(b) {
    const d = b.dataset;
    if (d.do === 'approve') approvals();
    else if (d.do === 'reassign') giveJob({ task: d.task });
    else if (d.do === 'give') giveJob({ plot: d.plot || null, job: d.job || 'scout', seen: d.seen || null });
    else if (d.do === 'plot') api.openField(d.plot);
    else if (d.do === 'seen-ok') { const s = (byId(d.plot)?.seen || []).find((x) => x.id === d.seen); if (s) s.done = true; rerender(); }
  }
  const bindSeen = (v) => v.querySelectorAll('[data-seen]').forEach((b) => b.onclick = () => quickSeen(b.dataset.seen));

  // ---------- manager: Home ----------
  const ui = { allDecisions: false };
  function viewDash() {
    const today = localToday();
    const fields = plots();
    const wk = weekOf();
    const spray = D.sprayLine(wk);
    const dec = D.decisions({ fields, tasks: tasks(), today, jobsFor });
    const shown = ui.allDecisions ? dec : dec.slice(0, 5);
    const n = D.counters({ fields, tasks: tasks(), today, jobsFor });
    const rows = fields.map((f) => ({ f, jobs: jobsFor(f) })).map((x) => ({ ...x, state: B.plotState(x.jobs) }))
      .sort((a, b) => B.STATES.indexOf(a.state) - B.STATES.indexOf(b.state) || a.f.name.localeCompare(b.f.name));
    const todays = tasks().filter((t) => !t.void && (t.date === today || t.status === 'started' || (t.status === 'done' && t.doneAt?.slice(0, 10) === today) || (t.status === 'cant' && t.date <= today)));
    const cal = D.harvestCalendar(fields, today);
    const m = D.moneySummary(money(), fields, D.seasonStart(fields, today));
    const feed = D.activity(fields, 8);
    const btn = { approve: 'Review', reassign: 'Reassign', give: 'Give a job', plot: 'Open plot', 'seen-ok': 'Seen' };
    return `<div class="wrap dash">
      <div class="page-head"><h1>${esc(farmInfo().name || 'Farm')}</h1><p class="muted">${fmt(today, { weekday: 'long', day: 'numeric', month: 'long' })}${me().name ? ` · ${esc(me().name)}` : ''}</p></div>
      <section class="glass daystrip">
        <div class="wxnow">${ICON.sun}${wk ? `<b>${Math.round(wk[0].tmax)}°</b><span>${Math.round(wk[0].tmin)}° · rain ${wk[0].pop != null ? `${wk[0].pop}%` : `${Math.round(wk[0].rain)} mm`}</span>` : '<span class="muted">No forecast yet</span>'}</div>
        ${spray ? `<p class="${spray.ok ? 'okline' : 'warnline'} small">${esc(spray.text)}</p>` : ''}
        ${syncBadge()}
      </section>
      <p class="small muted" id="f-progress" role="status" hidden></p>
      <section class="glass panel" aria-labelledby="dec-h">
        <div class="panel-head"><div class="panel-title" id="dec-h">Needs your decision</div>${dec.length ? `<span class="pill">${dec.length}</span>` : ''}</div>
        ${shown.length ? `<ul class="decide">${shown.map((c) => `<li class="${c.kind}"><span>${esc(c.text)}</span><button class="btn sm ${['cant', 'safety', 'late'].includes(c.kind) ? 'lime' : ''}" data-do="${c.act}" ${c.task ? `data-task="${c.task}"` : ''} ${c.plot ? `data-plot="${c.plot}"` : ''} ${c.job && c.act === 'give' ? `data-job="${c.job}"` : ''} ${c.seen ? `data-seen-id="${c.seen}"` : ''}>${btn[c.act]}</button></li>`).join('')}</ul>` : '<p class="muted">Nothing waiting. The team is on track.</p>'}
        ${dec.length > 5 ? `<button class="linkbtn" data-act="all-dec">${ui.allDecisions ? 'Show fewer' : `Show all ${dec.length}`}</button>` : ''}
      </section>
      <div class="counts">
        <a href="#board" class="glass"><b>${n.due}</b><span>Due today</span></a>
        <a href="#team" class="glass ${n.late ? 'bad' : ''}"><b>${n.late}</b><span>Overdue</span></a>
        <a href="#cal" class="glass"><b>${n.ready}</b><span>Harvest in 14 days</span></a>
        <a href="#team" class="glass"><b>${n.people}</b><span>Working today</span></a>
      </div>
      <section class="glass panel" aria-labelledby="pl-h">
        <div class="panel-head"><div class="panel-title" id="pl-h">Plots</div><a class="linkbtn" href="#board">All ${fields.length}, or map</a></div>
        ${rows.length ? `<ul class="minirows">${rows.slice(0, 5).map(({ f, jobs, state }) => `<li><button data-open="${f.id}"><span class="crop-ico">${CROP_ICON[C.cropOf(f)]}</span><span><b>${esc(f.name)}</b><small>${esc(f.plot?.stage || C.profileOf(f).label)}${jobs.filter((j) => j.state === 'due' || j.state === 'blocked').map((j) => ` · ${esc(jobLabel(j.job))}`).join('')}</small></span><span class="pstate ${state}">${B.STATE_LABEL[state]}</span></button></li>`).join('')}</ul>` : '<p class="muted">No plots yet.</p>'}
        <button class="btn" data-act="new-field">${ICON.plus}Add a plot</button>
      </section>
      <section class="glass panel" aria-labelledby="tm-h">
        <div class="panel-head"><div class="panel-title" id="tm-h">Team today</div><button class="btn sm lime" data-act="give">${ICON.plus}Give a job</button></div>
        ${todays.length ? `<ul class="minirows">${todays.map((t) => `<li><button data-task="${t.id}"><span class="circle">${ico(B.JOB_TYPES[t.job]?.icon)}</span><span><b>${esc(t.who || 'Anyone')}</b><small>${esc(jobLabel(t.job))} · ${esc(byId(t.plot)?.name || '')}</small></span><span class="pstate ${t.status === 'done' ? 'ok' : t.status === 'cant' ? 'blocked' : t.status === 'started' ? 'soon' : t.date < today ? 'due' : 'unknown'}">${{ done: 'Done', cant: "Can't", started: 'Started', planned: t.date < today ? 'Late' : 'Not started' }[t.status]}</span></button></li>`).join('')}</ul>` : '<p class="muted">No jobs given for today. Workers still see the jobs the plots need.</p>'}
      </section>
      <section class="glass panel" id="cal" aria-labelledby="cal-h">
        <div class="panel-head"><div class="panel-title" id="cal-h">Harvest calendar</div><span class="pill">8 weeks</span></div>
        ${cal.rows.length ? `<div class="cal"><div class="cal-weeks">${Array.from({ length: cal.weeks }, (_, i) => `<span>${fmt(E.addDays(cal.from, i * 7), { day: 'numeric', month: 'short' })}</span>`).join('')}</div>
          ${cal.rows.map((r) => `<div class="cal-row"><span class="cal-name">${esc(r.f.name)}</span><span class="cal-track"><i style="left:${(r.left * 100).toFixed(1)}%;width:${Math.max(2, r.width * 100).toFixed(1)}%" title="${esc(fmtRange(r.start, r.end))}"></i><u style="left:${(cal.today * 100).toFixed(1)}%"></u></span></div>`).join('')}</div>
          <p class="small muted">Bars show each plot's harvest window. The line is today.${cal.rows.some((r) => !C.isMaize(r.f)) ? ' Crops other than maize are rough until calibrated.' : ''}</p>` : '<p class="muted">No harvest in the next 8 weeks.</p>'}
      </section>
      <section class="glass panel" aria-labelledby="mn-h">
        <div class="panel-head"><div class="panel-title" id="mn-h">Money this season</div><a class="linkbtn" href="#money">Open</a></div>
        ${m.n ? `<div class="two money2"><div><small>Spent</small><b>${D.cedis(m.spent)}</b></div><div><small>Sold</small><b>${D.cedis(m.sold)}</b></div></div>
          <p class="small muted">${Object.entries(m.out).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${esc(D.SPEND[k] || k)} ${D.cedis(v)}`).join(' · ')}</p>` : '<p class="muted">No costs or sales recorded yet.</p>'}
      </section>
      ${buyList(fields, today, 21)}
      <section class="glass panel" aria-labelledby="ac-h">
        <div class="panel-head"><div class="panel-title" id="ac-h">Latest from the field</div></div>
        ${feed.length ? `<ul class="feed">${feed.map((r) => `<li><span class="circle">${ico(r.kind === 'seen' ? SEEN_ICON[r.type] : B.JOB_TYPES[r.type]?.icon)}</span><span><b>${esc(r.by || 'Someone')}</b> ${r.kind === 'seen' ? `saw ${esc(D.SEEN[r.type]?.label.toLowerCase() || r.type)}` : esc(jobLabel(r.type).toLowerCase())} on ${esc(r.f.name)}${r.kind === 'seen' && r.s.note ? `: ${esc(r.s.note)}` : r.kind === 'job' && recWhat(r.j) ? ` · ${esc(recWhat(r.j))}` : ''}<small>${fmt(r.date)}</small></span></li>`).join('')}</ul>` : '<p class="muted">Records from the team will show here.</p>'}
      </section>
    </div>`;
  }
  function bindDash(v) {
    v.querySelectorAll('[data-do]').forEach((b) => b.onclick = () => { if (b.dataset.seenId) b.dataset.seen = b.dataset.seenId; act(b); });
    v.querySelector('[data-act="all-dec"]')?.addEventListener('click', () => { ui.allDecisions = !ui.allDecisions; api.render(); });
    v.querySelectorAll('[data-act="give"]').forEach((b) => b.onclick = () => giveJob());
    v.querySelectorAll('[data-open]').forEach((b) => b.onclick = () => api.openField(b.dataset.open));
    v.querySelectorAll('[data-task]').forEach((b) => { if (b.tagName === 'BUTTON' && !b.dataset.do) b.onclick = () => giveJob({ task: b.dataset.task }); });
    v.querySelectorAll('a[href="#cal"]').forEach((a) => a.onclick = (e) => { e.preventDefault(); document.getElementById('cal')?.scrollIntoView({ behavior: 'smooth' }); });
    farm.paintProgress(); farm.summarizePlots();
  }

  // ---------- manager and supervisor: Team ----------
  function viewTeam() {
    const today = localToday();
    const mgr = role() === 'manager';
    const fields = plots();
    const from = D.monday(today);
    const known = new Set(team().map((p) => D.norm(p.name)));
    const blockNames = new Set(fields.flatMap((f) => (f.jobs || []).map((j) => D.norm(j.by))));
    const people = team().filter((p) => mgr || !me().block || blockNames.has(D.norm(p.name)) || p.block === me().block);
    const unknown = [...new Set(fields.flatMap((f) => (f.jobs || []).filter((j) => j.by && !j.void).map((j) => j.by.trim())))].filter((n) => !known.has(D.norm(n)));
    const open = tasks().filter((t) => !t.void && t.status !== 'done' && fields.some((f) => f.id === t.plot)).sort((a, b) => a.date.localeCompare(b.date));
    const look = fields.reduce((a, f) => a + (f.jobs || []).filter(D.needsLook).length, 0);
    return `<div class="wrap">
      <div class="page-head"><h1>Team</h1><p class="muted">${plural(people.length, 'person')}${role() === 'supervisor' && me().block ? ` · ${esc(me().block)}` : ''} · this week from ${fmt(from)}</p></div>
      <div class="stack">
        ${mgr && look ? `<button class="btn lime" data-act="approvals">${plural(look, 'record')} to approve</button>` : ''}
        <section class="glass panel"><div class="panel-head"><div class="panel-title">Jobs given</div><button class="btn sm lime" data-act="give">${ICON.plus}Give a job</button></div>
          ${open.length ? `<ul class="minirows">${open.map((t) => `<li><button data-task="${t.id}"><span class="circle">${ico(B.JOB_TYPES[t.job]?.icon)}</span><span><b>${esc(jobLabel(t.job))} · ${esc(byId(t.plot)?.name || '')}</b><small>${esc(t.who || 'Anyone')} · ${t.date === today ? 'today' : fmt(t.date)}${t.every ? ` · every ${t.every} days` : ''}${t.status === 'cant' ? ` · can't: ${esc(D.CANT[t.reason] || '')}` : ''}</small></span><span class="pstate ${t.status === 'cant' || t.date < today ? 'blocked' : t.status === 'started' ? 'soon' : 'unknown'}">${t.status === 'cant' ? "Can't" : t.date < today ? 'Late' : t.status === 'started' ? 'Started' : 'Waiting'}</span></button></li>`).join('')}</ul>` : '<p class="muted">No open jobs.</p>'}
        </section>
        <section class="glass panel"><div class="panel-head"><div class="panel-title">People</div>${mgr ? `<button class="btn sm" data-act="add-person">${ICON.plus}Add</button>` : ''}</div>
          ${people.length ? `<ul class="minirows">${people.map((p) => {
            const w = D.personWeek(fields, p.name, from, today);
            const owed = mgr ? D.payOwed(fields, p, today) : null;
            return `<li><button data-person="${esc(p.name)}"><span class="circle">${ICON.team}</span><span><b>${esc(p.name)}</b><small>${esc(p.role || 'worker')} · ${plural(w.days, 'day')} this week${Object.entries(w.pieces).map(([u, q]) => ` · ${q} ${u}`).join('')}</small></span>${owed ? `<span class="pill">${D.cedis(owed.amount)} owed</span>` : ''}</button></li>`;
          }).join('')}</ul>` : '<p class="muted">No people added yet.</p>'}
          ${mgr && unknown.length ? `<p class="small muted">Also recording work: ${unknown.map((n) => `<button class="linkbtn" data-person="${esc(n)}">${esc(n)}</button>`).join(', ')}. Tap a name to add them.</p>` : ''}
        </section>
        ${mgr ? `<section class="glass panel"><label class="toggle"><input type="checkbox" id="show-pay" ${farmInfo().showPay ? 'checked' : ''}> Workers see their own pay owed</label><p class="small muted">They never see other people's pay, costs or sales.</p></section>` : ''}
      </div></div>`;
  }
  function bindTeam(v) {
    v.querySelectorAll('[data-act="give"]').forEach((b) => b.onclick = () => giveJob());
    v.querySelectorAll('[data-task]').forEach((b) => b.onclick = () => giveJob({ task: b.dataset.task }));
    v.querySelectorAll('[data-person]').forEach((b) => b.onclick = () => (role() === 'manager' ? personSheet(b.dataset.person) : null));
    v.querySelector('[data-act="add-person"]')?.addEventListener('click', () => personSheet(''));
    v.querySelector('[data-act="approvals"]')?.addEventListener('click', approvals);
    const sp = v.querySelector('#show-pay');
    if (sp) sp.onchange = () => { farmInfo().showPay = sp.checked; save(); };
  }

  // ---------- inputs to buy, from every plot's guide ----------
  function buyList(fields, today, within = 60) {
    const need = G.inputsNeeded(fields, { today, within });
    if (!need.length) return '';
    return `<section class="glass panel"><div class="panel-head"><div class="panel-title">Inputs needed, next ${within} days</div></div>
      <ul class="feed">${need.map((x) => `<li><span class="circle">${ICON.sack}</span><span><b>${x.total ? `${x.total.toLocaleString('en-GB')} ${esc(x.unit)}` : ''}</b> ${esc(x.item)}${x.unknownSize ? ' <span class="pill warnpill">plot size missing</span>' : ''}<small>From ${fmt(x.first)} · ${esc([...new Set(x.plots)].join(', '))}</small></span></li>`).join('')}</ul>
      <p class="small muted">From each plot's crop guide and size. Check the store before buying.</p></section>`;
  }

  function reportHtml(rows) {
    if (!rows.length) return '';
    return `<section class="glass panel"><div class="panel-title">By plot</div><table class="prod"><thead><tr><th>Plot</th><th>Spent</th><th>Sold</th><th>Harvested</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.f.name)}<small>${r.perAcre != null ? `${D.cedis(r.perAcre)} an acre` : ''}</small></td><td>${D.cedis(r.spent)}</td><td>${D.cedis(r.sold)}</td><td>${Object.entries(r.harvested).map(([u, q]) => `${q} ${esc(u)}`).join(', ') || '–'}${r.perUnit ? `<small>${D.cedis(r.perUnit.cost)} cost a ${esc(r.perUnit.unit.replace(/s$/, ''))}</small>` : ''}</td></tr>`).join('')}</tbody></table>
      <p class="small muted">Costs and sales tied to a plot. Whole-farm costs are left out.</p></section>`;
  }

  // ---------- manager: Money ----------
  function viewMoney() {
    const today = localToday();
    const fields = plots();
    const from = D.seasonStart(fields, today);
    const m = D.moneySummary(money(), fields, from);
    const max = Math.max(1, ...Object.values(m.out));
    const list = money().filter((e) => !e.void).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
    return `<div class="wrap">
      <div class="page-head"><h1>Money</h1><p class="muted">This season, since ${fmt(from)}</p></div>
      <div class="stack">
        <div class="two money2 glass panel"><div><small>Spent</small><b>${D.cedis(m.spent)}</b></div><div><small>Sold</small><b>${D.cedis(m.sold)}</b></div><div><small>${m.sold - m.spent >= 0 ? 'Ahead' : 'Behind'}</small><b>${D.cedis(Math.abs(m.sold - m.spent))}</b></div></div>
        <div class="two"><button class="btn lime" data-money="out">${ICON.plus}Add a cost</button><button class="btn" data-money="in">${ICON.plus}Add a sale</button></div>
        ${buyList(fields, today)}
        ${m.spent ? `<section class="glass panel"><div class="panel-title">Where it went</div><ul class="bars">${Object.entries(m.out).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<li><span>${esc(D.SPEND[k] || k)}</span><i style="width:${(v / max * 100).toFixed(1)}%"></i><b>${D.cedis(v)}</b></li>`).join('')}</ul></section>` : ''}
        ${m.perAcre.length ? `<section class="glass panel"><div class="panel-title">Cost per acre</div><dl class="stagelist">${m.perAcre.map((c) => `<dt>${esc(C.CROPS[c.crop].label)} · ${c.acres} ac</dt><dd>${D.cedis(c.perAcre)} an acre${c.sold ? ` · sold ${D.cedis(c.sold)}` : ''}</dd>`).join('')}</dl>${m.unsplit ? `<p class="small muted">${D.cedis(m.unsplit)} of whole-farm costs is not split between crops.</p>` : ''}</section>` : ''}
        ${reportHtml(D.plotReport(fields, money(), from))}
        <section class="glass panel"><div class="panel-head"><div class="panel-title">Entries</div>${list.length ? '<button class="linkbtn" data-act="csv">Export for a spreadsheet</button>' : ''}</div>
          ${list.length ? `<ul class="records">${list.map((e) => `<li><div class="d"><b>${fmt(e.date, { day: 'numeric' })}</b><small>${fmt(e.date, { month: 'short' })}</small></div><div><b style="font-weight:500">${e.kind === 'in' ? 'Sale' : esc(D.SPEND[e.cat] || e.cat)} · ${D.cedis(e.amount)}</b><div class="small muted">${esc(byId(e.plot)?.name || 'Whole farm')}${e.note ? ` · ${esc(e.note)}` : ''}</div></div><button class="x" data-void-money="${e.id}" aria-label="Remove entry">✕</button></li>`).join('')}</ul>` : '<p class="muted">Record fertiliser, chemicals, seed, labour, equipment, transport and marketing here, against a plot when you can.</p>'}
        </section>
        <p class="small muted">Stock in the store, buyers and season reports come in a later update.</p>
      </div></div>`;
  }
  function bindMoney(v) {
    v.querySelectorAll('[data-money]').forEach((b) => b.onclick = () => moneyEntry(b.dataset.money));
    v.querySelectorAll('[data-void-money]').forEach((b) => b.onclick = () => {
      const e = money().find((x) => x.id === b.dataset.voidMoney); if (!e) return;
      e.void = { at: new Date().toISOString() }; rerender();
      toast('Entry removed.', { action: 'Undo', ms: 7000, onAction: () => { delete e.void; rerender(); } });
    });
    v.querySelector('[data-act="csv"]')?.addEventListener('click', () => api.saveFile(`harvestday-money-${localToday()}.csv`, D.moneyCsv(money(), S().fields), 'text/csv'));
  }

  // ---------- manager: More ----------
  function viewMore() {
    const f = api.active();
    return `<div class="wrap">
      <div class="page-head"><h1>More</h1></div>
      <div class="stack">
        <section class="glass panel"><label class="field" for="farm-name"><span>Farm or company name</span><input id="farm-name" value="${esc(farmInfo().name || '')}" maxlength="60" placeholder="Shown at the top of Home"></label></section>
        <ul class="plotpick">
          ${f && !f.example ? `<li><button data-go="home"><span class="circle">${CROP_ICON[C.cropOf(f)]}</span><span><b>Plot screen</b><small>${esc(f.name)}: dates, stages and work</small></span>${ICON.chev}</button></li>
          <li><button data-go="plan"><span class="circle">${ICON.week}</span><span><b>Season plan</b><small>${esc(f.name)}</small></span>${ICON.chev}</button></li>
          <li><button data-go="ask"><span class="circle">${ICON.eye}</span><span><b>Ask</b><small>Questions about a plot</small></span>${ICON.chev}</button></li>` : ''}
          <li><button data-go="record"><span class="circle">${ICON.pen}</span><span><b>Record work or a sighting</b><small>As a manager</small></span>${ICON.chev}</button></li>
          <li><button data-export="spray"><span class="circle">${ICON.spray}</span><span><b>Spray records</b><small>For buyers and certification, as a spreadsheet</small></span>${ICON.chev}</button></li>
          <li><button data-export="all"><span class="circle">${ICON.list}</span><span><b>All work records</b><small>Every plot, as a spreadsheet</small></span>${ICON.chev}</button></li>
          <li><button data-act="new-field"><span class="circle">${ICON.plus}</span><span><b>Add a plot</b><small>Crop, place, size and block</small></span>${ICON.chev}</button></li>
          <li><button data-go="start"><span class="circle">${ICON.manager}</span><span><b>Change role or crop</b><small>Manager, supervisor, worker, farmer, agent</small></span>${ICON.chev}</button></li>
        </ul>
        <p class="small muted">Inviting people, sign-in and sharing between phones come with company accounts.</p>
      </div></div>`;
  }
  function bindMore(v) {
    const n = v.querySelector('#farm-name');
    if (n) n.onchange = () => { farmInfo().name = n.value.trim(); save(); };
    v.querySelectorAll('[data-go]').forEach((b) => b.onclick = () => { location.hash = `#${b.dataset.go}`; });
    v.querySelectorAll('[data-export]').forEach((b) => b.onclick = () => api.saveFile(`harvestday-${b.dataset.export === 'spray' ? 'spray-records' : 'work-records'}-${localToday()}.csv`, D.recordsCsv(plots(), { type: b.dataset.export === 'spray' ? 'spray' : null }), 'text/csv'));
  }

  // ---------- worker and supervisor: Today ----------
  function viewToday() {
    const today = localToday();
    const fields = plots();
    const q = D.workerQueue({ fields, tasks: tasks(), me: me().name, today, jobsFor });
    const [next, ...rest] = q;
    const questions = fields.flatMap((f) => (f.jobs || []).filter((j) => !j.void && j.query && !j.query.reply && D.norm(j.by) === D.norm(me().name)).map((j) => ({ f, j })));
    return `<div class="wrap worker">
      <div class="page-head"><h1>Today</h1><p class="muted">${fmt(today, { weekday: 'long', day: 'numeric', month: 'long' })}${me().name ? ` · ${esc(me().name)}` : ''}${role() === 'supervisor' && me().block ? ` · ${esc(me().block)}` : ''}</p></div>
      ${syncBadge(true)}
      ${keepOut(fields)}
      <p class="small muted" id="f-progress" role="status" hidden></p>
      ${!me().name ? '<p class="small warnline">Add your name on the first screen so your work is counted for you.</p>' : ''}
      ${next ? nextCard(next, today) : `<section class="glass panel"><div class="panel-title">No jobs right now</div><p class="muted">Record anything you see below.</p></section>`}
      ${rest.length ? `<section class="glass panel"><div class="panel-title">Rest of today</div><ul class="todo">${rest.map((x) => `<li class="${x.kind === 'task' && x.late > 0 ? 'due' : 'soon'}"><span class="circle">${ico(B.JOB_TYPES[x.job]?.icon)}</span><span><b>${esc(jobVerb(x.job))} · ${esc(x.f.name)}</b><small>${x.kind === 'task' ? esc([x.t.amount, x.late > 0 ? `${x.late} day${x.late === 1 ? '' : 's'} late` : '', x.t.who ? '' : 'for anyone'].filter(Boolean).join(' · ') || 'Given by your manager') : esc(x.why)}</small></span><button class="btn sm" data-done="${x.kind === 'task' ? x.t.id : ''}" data-f="${x.f.id}" data-job="${x.job}">Done</button></li>`).join('')}</ul></section>` : ''}
      ${questions.length ? `<section class="glass panel"><div class="panel-title">Questions from your manager</div>${questions.map(({ f, j }) => `<div class="question" data-q="${j.id}" data-f="${f.id}"><p><b>${esc(jobLabel(j.type))} on ${esc(f.name)}, ${fmt(j.date)}:</b> ${esc(j.query.msg)}</p><div class="ask"><input maxlength="120" aria-label="Your answer" placeholder="Your answer"><button class="btn sm lime" data-reply>Send</button></div></div>`).join('')}</section>` : ''}
      <section class="glass panel"><div class="panel-title">Saw something?</div>${quickButtons()}</section>
    </div>`;
  }
  function nextCard(x, today) {
    const t = x.kind === 'task' ? x.t : null;
    const gear = D.GEAR[x.job];
    const where = [x.f.block, x.f.place].filter(Boolean).join(' · ');
    const prog = G.programme(x.f, { today });
    const st = (t?.step && prog.find((s) => s.id === t.step)) || G.stepFor(x.f, x.job, today);
    const pests = x.job === 'scout' ? G.pestsNow(x.f, today) : [];
    return `<section class="glass nextjob" aria-labelledby="nj-h">
      <div class="nj-top"><span class="circle big">${ico(B.JOB_TYPES[x.job]?.icon)}</span><div><small>${t?.status === 'started' ? 'Doing now' : 'Next job'}${t && x.late > 0 ? ` · ${x.late} day${x.late === 1 ? '' : 's'} late` : ''}</small><h2 id="nj-h">${esc(jobVerb(x.job))} · ${esc(x.f.name)}</h2></div></div>
      <dl class="nj">
        ${where ? `<dt>Where</dt><dd>${esc(where)}</dd>` : ''}
        <dt>What</dt><dd>${esc(t ? [t.note, `${C.profileOf(x.f).label}${x.f.acres ? `, ${x.f.acres} acres` : ''}`].filter(Boolean).join('. ') : x.why)}</dd>
        ${t?.amount ? `<dt>How much</dt><dd>${esc(t.amount)}</dd>` : st?.amounts.length ? `<dt>How much</dt><dd>${st.amounts.map((a) => esc(a.total != null ? `${a.total} ${a.unit} ${a.item}` : `${a.qty} ${a.unit} an acre, ${a.item}`)).join('; ')}</dd>` : ''}
        ${st?.gear || gear ? `<dt>Wear or bring</dt><dd>${esc(st?.gear || gear)}</dd>` : ''}
      </dl>
      ${st && !t?.checks?.length ? `<div class="how"><b>How</b><ol>${st.how.map((h) => `<li>${esc(h)}</li>`).join('')}</ol></div>` : ''}
      ${pests.length ? `<div class="how"><b>Look for</b><ul>${pests.map((p) => `<li><b>${esc(p.name)}:</b> ${esc(p.look)}${p.count ? ` Count ${p.count.n} plants.` : ''}</li>`).join('')}</ul></div>` : ''}
      ${t?.checks?.length ? `<ul class="checks">${t.checks.map((c, i) => `<li><label><input type="checkbox" data-check="${i}" ${c.done ? 'checked' : ''}> ${esc(c.t)}</label></li>`).join('')}</ul>` : ''}
      <div class="nj-btns">
        ${t && t.status === 'planned' ? `<button class="btn" data-start="${t.id}">Start</button>` : ''}
        <button class="btn lime" data-done="${t ? t.id : ''}" data-f="${x.f.id}" data-job="${x.job}">Done</button>
      </div>
      ${t ? `<button class="linkbtn" data-cant="${t.id}">Can't do this job</button>` : ''}
    </section>`;
  }
  function bindToday(v) {
    v.querySelectorAll('[data-done]').forEach((b) => b.onclick = () => {
      const t = b.dataset.done ? tasks().find((x) => x.id === b.dataset.done) : null;
      farm.openJob(byId(b.dataset.f), b.dataset.job, { task: t });
    });
    v.querySelectorAll('[data-start]').forEach((b) => b.onclick = () => { const t = tasks().find((x) => x.id === b.dataset.start); t.status = 'started'; t.startedAt = new Date().toISOString(); t.startedBy = me().name || undefined; rerender(); toast('Started. Tap Done when finished.'); });
    v.querySelectorAll('[data-cant]').forEach((b) => b.onclick = () => cantDo(b.dataset.cant));
    v.querySelectorAll('[data-check]').forEach((c) => c.onchange = () => {
      const id = v.querySelector('[data-cant]')?.dataset.cant; const t = tasks().find((x) => x.id === id);
      if (t) { t.checks[+c.dataset.check].done = c.checked; save(); }
    });
    v.querySelectorAll('[data-q]').forEach((d) => d.querySelector('[data-reply]').onclick = () => {
      const a = d.querySelector('input').value.trim(); if (!a) return;
      const j = (byId(d.dataset.f)?.jobs || []).find((x) => x.id === d.dataset.q);
      j.query.reply = a; j.query.replyAt = new Date().toISOString(); rerender(); toast('Answer saved for your manager.');
    });
    bindSeen(v);
    farm.paintProgress(); farm.summarizePlots();
  }

  // ---------- worker: Record ----------
  function viewRecord() {
    const fields = plots();
    const mine = fields.flatMap((f) => [...(f.jobs || []).filter((j) => !j.void && D.norm(j.by) === D.norm(me().name)).map((j) => ({ f, j, at: j.at || j.date })), ...(f.seen || []).filter((s) => !s.void && D.norm(s.by) === D.norm(me().name)).map((s) => ({ f, s, at: s.at || s.date }))])
      .sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 12);
    return `<div class="wrap worker">
      <div class="page-head"><h1>Record</h1><p class="muted">Work done, or something you saw.</p></div>
      <div class="stack">
        <button class="btn lime big" data-act="any-job">${ICON.pen}Record work done</button>
        <section class="glass panel"><div class="panel-title">Saw something?</div>${quickButtons()}</section>
        <section class="glass panel"><div class="panel-title">My latest records</div>
          ${mine.length ? `<ul class="feed">${mine.map((r) => `<li><span class="circle">${ico(r.s ? SEEN_ICON[r.s.what] : B.JOB_TYPES[r.j.type]?.icon)}</span><span>${r.s ? `Saw ${esc(D.SEEN[r.s.what]?.label.toLowerCase() || '')}` : esc(jobLabel(r.j.type))} · ${esc(r.f.name)}<small>${fmt((r.j || r.s).date)}${r.j ? ` · ${r.j.approved ? 'approved' : 'waiting for approval'}` : ''}</small></span></li>`).join('')}</ul>` : '<p class="muted">Nothing recorded yet.</p>'}
        </section>
      </div></div>`;
  }
  function bindRecord(v) {
    v.querySelectorAll('[data-act="any-job"]').forEach((b) => b.onclick = () => farm.openJob(null, 'scout'));
    bindSeen(v);
  }

  // ---------- worker: My week ----------
  function viewWeek() {
    const today = localToday();
    const from = D.monday(today);
    const w = D.personWeek(plots(), me().name, from, today);
    const p = team().find((x) => D.norm(x.name) === D.norm(me().name));
    const owed = farmInfo().showPay && p ? D.payOwed(plots(), p, today) : null;
    return `<div class="wrap worker">
      <div class="page-head"><h1>My week</h1><p class="muted">${me().name ? esc(me().name) : 'Add your name on the first screen'} · from ${fmt(from, { weekday: 'short', day: 'numeric', month: 'short' })}</p></div>
      <div class="counts three">
        <div class="glass"><b>${w.days}</b><span>Days worked</span></div>
        <div class="glass"><b>${w.approvedDays}</b><span>Days approved</span></div>
        <div class="glass"><b>${Object.entries(w.pieces).map(([u, q]) => `${q}<small> ${u}</small>`).join(' ') || 0}</b><span>Harvested</span></div>
      </div>
      ${owed ? `<section class="glass panel owed"><div class="panel-title">Pay owed</div><b class="big2">${D.cedis(owed.amount)}</b><p class="small muted">${plural(owed.days, 'approved day')}${owed.waiting ? `, ${owed.waiting} more waiting for approval` : ''}.</p></section>` : ''}
      <section class="glass panel"><div class="panel-title">This week's records</div>
        ${w.recs.length ? `<ul class="records">${w.recs.map(({ f, j }) => `<li><div class="d"><b>${fmt(j.date, { day: 'numeric' })}</b><small>${fmt(j.date, { month: 'short' })}</small></div><div><b style="font-weight:500">${esc(jobLabel(j.type))} · ${esc(f.name)}</b><div class="small muted">${esc(recWhat(j))}</div></div><span class="pill ${j.approved ? 'okpill' : j.query ? 'warnpill' : ''}">${j.approved ? 'Approved' : j.query ? 'Question' : 'Waiting'}</span></li>`).join('')}</ul>` : '<p class="muted">No work recorded this week yet.</p>'}
      </section>
      ${syncBadge(true)}
    </div>`;
  }

  // ---------- farmer: parts around the field screen ----------
  function farmerTop(f) {
    const list = S().fields.filter((x) => !x.example);
    if (list.length < 2) return '';
    return `<div class="fcards" role="list">${list.map((x) => `<button role="listitem" class="glass fcard ${x.id === f.id ? 'on' : ''}" data-fcard="${x.id}" aria-current="${x.id === f.id}"><span class="crop-ico">${CROP_ICON[C.cropOf(x)]}</span><b>${esc(x.name || 'Field')}</b><small>${esc(x.plot?.stage || C.profileOf(x).label)}</small>${x.plot?.harvest ? `<small>Harvest ${fmtRange(x.plot.harvest.start, x.plot.harvest.end)}</small>` : ''}</button>`).join('')}<button class="glass fcard add" data-act="new-field">${ICON.plus}<b>Add a field</b></button></div>`;
  }
  function farmerMid(f) {
    if (f.example) return '';
    const mv = D.moved(f, localToday());
    const jobs = jobsFor(f).filter((j) => (j.state === 'due' || j.state === 'soon' || j.state === 'blocked') && B.JOB_TYPES[j.job]).slice(0, 3);
    return `${mv ? `<p class="moved small ${mv.days < 0 ? 'early' : mv.days > 0 ? 'late' : ''}">${esc(mv.text)}</p>` : ''}
    <section class="glass panel" aria-labelledby="tw-h"><div class="panel-head"><div class="panel-title" id="tw-h">This week</div></div>
      ${jobs.length ? `<ul class="todo">${jobs.map((j) => `<li class="${j.state}"><span class="circle">${ico(B.JOB_TYPES[j.job]?.icon)}</span><span><b>${esc(j.title)}</b><small>${esc(j.why)}</small></span>${j.state === 'blocked' ? '<span class="pstate blocked">Wait</span>' : `<button class="btn sm ${j.state === 'due' ? 'lime' : ''}" data-fjob="${j.job}">Done</button>`}</li>`).join('')}</ul>` : '<p class="muted">Nothing needed this week. Keep logging what you see.</p>'}
    </section>
    <a class="btn guidebtn" href="#guide">${ICON.list}${esc(C.profileOf(f).label)} guide: what to do, when and how much</a>
    <section class="glass panel" aria-labelledby="wx-h"><div class="panel-head"><div class="panel-title" id="wx-h">Weather, 7 days</div></div>${weatherStrip(f.plot?.week)}${D.sprayLine(f.plot?.week) ? `<p class="small muted">${esc(D.sprayLine(f.plot.week).text)}</p>` : ''}</section>`;
  }
  function farmerBottom(f) {
    if (f.example) return '';
    const mine = money().filter((e) => !e.void && (!e.plot || e.plot === f.id));
    const spent = mine.filter((e) => e.kind !== 'in' && e.date >= E.addDays(f.sowing, -60)).reduce((a, e) => a + e.amount, 0);
    const sold = mine.filter((e) => e.kind === 'in' && e.date >= E.addDays(f.sowing, -60)).reduce((a, e) => a + e.amount, 0);
    const ag = S().agent || {};
    return `<div class="stack farmer-bottom">
      <section class="glass panel" aria-labelledby="mb-h"><div class="panel-head"><div class="panel-title" id="mb-h">Money notebook</div></div>
        <p>So far this season: spent <b>${D.cedis(spent)}</b>, received <b>${D.cedis(sold)}</b>.</p>
        <div class="two"><button class="btn" data-fmoney="out">${ICON.plus}Money spent</button><button class="btn" data-fmoney="in">${ICON.plus}Money received</button></div>
      </section>
      <section class="glass panel" aria-labelledby="hp-h"><div class="panel-head"><div class="panel-title" id="hp-h">Help</div></div>
        ${ag.phone ? `<p>${esc(ag.name || 'My extension agent')}</p><div class="two"><a class="btn lime" href="tel:${esc(ag.phone.replace(/[^\d+]/g, ''))}">${ICON.phone}Call</a><a class="btn" href="#ask">Ask a question</a></div><button class="linkbtn" data-act="agent">Change</button>` : `<p class="muted small">Save your extension agent's number to call them from here.</p><div class="two"><button class="btn" data-act="agent">${ICON.plus}Add my agent</button><a class="btn" href="#ask">Ask a question</a></div>`}
      </section>
    </div>`;
  }
  function bindFarmer(v, f) {
    v.querySelectorAll('[data-fcard]').forEach((b) => b.onclick = () => api.openField(b.dataset.fcard));
    v.querySelectorAll('[data-fjob]').forEach((b) => b.onclick = () => farm.openJob(f, b.dataset.fjob));
    v.querySelectorAll('[data-fmoney]').forEach((b) => b.onclick = () => moneyEntry(b.dataset.fmoney, { plot: f.id, farmer: true }));
    v.querySelectorAll('[data-act="agent"]').forEach((b) => b.onclick = () => {
      const ag = S().agent || {};
      openSheet(`<h2>My extension agent</h2><form id="agent-form"><label class="field" for="ag-name"><span>Name</span><input id="ag-name" name="name" value="${esc(ag.name || '')}" maxlength="40"></label><label class="field" for="ag-phone"><span>Phone</span><input id="ag-phone" name="phone" type="tel" value="${esc(ag.phone || '')}" maxlength="20" required></label><button class="btn lime" type="submit">Save</button></form>`);
      const form = document.getElementById('agent-form');
      form.onsubmit = (e) => { e.preventDefault(); S().agent = { name: form.name.value.trim(), phone: form.phone.value.trim() }; closeSheet().then(rerender); };
    });
    if (S().fields.filter((x) => !x.example).length > 1) farm.summarizePlots();
  }

  return { viewDash, bindDash, viewTeam, bindTeam, viewMoney, bindMoney, viewMore, bindMore, viewToday, bindToday, viewRecord, bindRecord, viewWeek, bindWeek: () => {}, farmerTop, farmerMid, farmerBottom, bindFarmer, giveJob, approvals };
}
