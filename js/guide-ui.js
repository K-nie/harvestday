// The crop guide screen for one plot (#guide): what to do now, the dated season
// programme with amounts for the plot's size, pests and diseases with their action
// levels, water by stage, harvest, drying and storage, and the sources.
import * as E from './engine.js';
import * as B from './board.js';
import * as C from './crops.js';
import * as G from './guide.js';
import { ICON, CROP_ICON } from './farm-ui.js';

const STATE_WORD = { done: 'Done', missed: 'Not recorded', late: 'Late', now: 'Now', soon: 'Soon', later: '' };

export function createGuide(api, farm) {
  const { esc, fmt, localToday } = api;
  const S = () => api.state();
  const canGive = () => ['manager', 'supervisor'].includes(S().role);
  const qty = (a) => `${a.total != null ? `${a.total.toLocaleString('en-GB')} ${a.unit}` : `${a.qty} ${a.unit} an acre`} ${esc(a.item)}${a.total != null ? ` <span class="hint">(${a.qty} an acre)</span>` : ''}`;

  function stepHtml(s, open = false) {
    return `<details class="gstep ${s.state}" ${open ? 'open' : ''}><summary><span class="gdate"><b>${fmt(s.date, { day: 'numeric' })}</b><small>${fmt(s.date, { month: 'short' })}</small></span><span class="gtitle"><b>${esc(s.title)}${s.key ? ' <span class="pill keypill">Key</span>' : ''}</b><small>${s.planned ? 'if forced as planned · ' : ''}${s.amounts.length ? s.amounts.map((a) => (a.total != null ? `${a.total} ${a.unit}` : `${a.qty} ${a.unit}/acre`)).join(', ') : s.job ? esc(B.JOB_TYPES[s.job]?.label || '') : 'Field work'}</small></span>${STATE_WORD[s.state] ? `<span class="pstate ${s.state === 'done' ? 'ok' : s.state === 'missed' ? 'unknown' : s.state === 'late' ? 'blocked' : s.state === 'now' ? 'due' : 'soon'}">${STATE_WORD[s.state]}${s.done && s.doneDate ? ` ${fmt(s.doneDate)}` : ''}</span>` : ''}</summary>
      <div class="gbody">
        ${s.amounts.length ? `<p><b>Amount:</b> ${s.amounts.map(qty).join('; ')}</p>` : ''}
        <ol>${s.how.map((h) => `<li>${esc(h)}</li>`).join('')}</ol>
        ${s.why ? `<p class="small muted"><b>Why:</b> ${esc(s.why)}</p>` : ''}
        ${s.gear ? `<p class="small warnline"><b>Wear:</b> ${esc(s.gear)}</p>` : ''}
        ${!s.done ? `<div class="two">${s.job ? `<button class="btn sm lime" data-gdone="${s.id}" data-job="${s.job}">Record as done</button>` : `<button class="btn sm lime" data-gmark="${s.id}">Mark as done</button>`}${canGive() && s.job ? `<button class="btn sm" data-ggive="${s.id}">Give as a job</button>` : ''}</div>` : ''}
      </div></details>`;
  }

  function pestHtml(p, f) {
    const from = fmt(E.addDays(f.sowing, Math.max(0, p.when[0]))), to = fmt(E.addDays(f.sowing, p.when[1]));
    return `<details class="gpest"><summary><b>${esc(p.name)}</b><small>Watch ${from} to ${to}${p.count ? ` · act at ${Math.round(p.count.act * 100)}% of plants` : ''}</small></summary><div class="gbody">
      <p><b>Look for:</b> ${esc(p.look)}</p>
      ${p.count ? `<p><b>Action level:</b> ${Math.round(p.count.act * 100)}% of ${p.count.n} ${esc(p.count.of)}. Record the count when scouting and the app decides.</p>` : ''}
      <p><b>What to do:</b></p><ol>${p.act.map((a) => `<li>${esc(a)}</li>`).join('')}</ol>
      ${p.products?.length ? `<table class="prod"><thead><tr><th>Example product</th><th>Group</th><th>No harvest</th><th>No entry</th></tr></thead><tbody>${p.products.map((x) => `<tr><td>${esc(x.name)}<small>${esc(x.note || '')}</small></td><td>${esc(x.group)}</td><td>${x.phi != null ? `${x.phi} days` : 'label'}</td><td>${x.rei != null ? `${x.rei} h` : 'label'}</td></tr>`).join('')}</tbody></table><p class="small muted">Use only products registered in Ghana for this crop, at the label rate. Rotate groups to slow resistance.</p>` : ''}
    </div></details>`;
  }

  function viewGuide(f) {
    const crop = C.cropOf(f), P = C.profileOf(f), GD = G.GUIDES[crop];
    if (!GD) return '<p class="muted">No guide for this crop yet.</p>';
    const today = localToday();
    const prog = G.programme(f, { today });
    const now = prog.filter((s) => s.state === 'late' || s.state === 'now');
    const soon = prog.filter((s) => s.state === 'soon');
    const pests = G.pestsNow(f, today);
    const done = prog.filter((s) => s.done).length;
    return `<div class="page-head"><h1>${esc(P.label)} guide</h1><p class="muted">${esc(f.name)}${f.acres ? ` · ${f.acres} acres` : ''}${f.variety ? ` · ${esc(f.variety)}` : ''} · ${done} of ${prog.length} steps done</p></div>
    <div class="stack guide">
      ${!f.acres ? '<p class="small warnline">Add the plot size (Edit field) to see amounts for the whole plot.</p>' : ''}
      <section class="glass panel"><div class="panel-head"><div class="panel-title">Now</div>${canGive() && (now.length || soon.length) ? '<button class="btn sm" data-act="give-all">Give these as jobs</button>' : ''}</div>
        ${now.length ? now.map((s) => stepHtml(s, true)).join('') : '<p class="muted">Nothing in the programme is due this week.</p>'}
        ${pests.length ? `<p class="small"><b>Scout for:</b> ${pests.map((p) => esc(p.name)).join(', ')}</p>` : ''}
      </section>
      ${soon.length ? `<section class="glass panel"><div class="panel-title">Next 2 weeks</div>${soon.map((s) => stepHtml(s)).join('')}</section>` : ''}
      <section class="glass panel"><div class="panel-title">Season programme</div>${prog.map((s) => stepHtml(s)).join('')}
        <p class="small muted">Dates count from ${esc(P.start.toLowerCase())} ${fmt(f.sowing)}${crop === 'pineapple' ? ' and from forcing' : ''}; harvest steps move with the harvest estimate. Amounts are per acre, scaled to this plot.</p></section>
      <section class="glass panel"><div class="panel-title">Pests and diseases</div>${GD.pests.map((p) => pestHtml(p, f)).join('')}</section>
      <section class="glass panel"><div class="panel-title">Water</div><dl class="stagelist left">${GD.water.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></section>
      <section class="glass panel"><div class="panel-title">Harvest, drying and storage</div>
        <p><b>Ready when:</b> ${GD.harvest.signs.map(esc).join('; ')}.</p>
        ${GD.harvest.moisture ? `<p><b>Dry to:</b> ${GD.harvest.moisture}% moisture before storing or selling.</p>` : ''}
        <ol>${[...GD.harvest.drying, ...GD.harvest.storage].map((x) => `<li>${esc(x)}</li>`).join('')}</ol></section>
      <section class="glass panel"><div class="panel-title">Planting</div><dl class="stagelist left">${GD.setup.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></section>
      <section class="glass panel"><div class="panel-title">Varieties</div><dl class="stagelist left">${GD.varieties.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></section>
      <section class="glass panel"><div class="panel-title">Sources</div><ul class="srcs">${GD.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.t)}</a></li>`).join('')}</ul>
        <p class="small muted">Adjust to your soil test, your agronomist and the product label. Rates are for 50 kg bags.</p></section>
    </div>`;
  }

  function bindGuide(v, f) {
    const today = localToday();
    const prog = () => G.programme(f, { today });
    const find = (id) => prog().find((s) => s.id === id);
    v.querySelectorAll('[data-gdone]').forEach((b) => b.onclick = () => farm.openJob(f, b.dataset.job, { step: b.dataset.gdone }));
    v.querySelectorAll('[data-gmark]').forEach((b) => b.onclick = () => {
      (f.jobs ||= []).push({ id: api.uid(), type: 'note', step: b.dataset.gmark, date: today, at: new Date().toISOString(), by: farm.me().name || undefined, role: S().role || undefined, note: find(b.dataset.gmark)?.title });
      api.persist(); api.render(); api.toast('Marked as done.');
    });
    const give = (s) => {
      const amount = s.amounts.map((a) => (a.total != null ? `${a.total} ${a.unit} ${a.item}` : `${a.qty} ${a.unit} an acre ${a.item}`)).join('; ') || undefined;
      (S().tasks ||= []).push({ id: api.uid(), plot: f.id, job: s.job, step: s.id, who: '', date: s.date < today ? today : s.date, amount, note: s.how.join(' '), checks: s.how.slice(0, 6).map((t) => ({ t, done: false })), every: s.every || 0, status: 'planned', by: farm.me().name || undefined, at: new Date().toISOString(), order: (S().tasks || []).length });
    };
    v.querySelectorAll('[data-ggive]').forEach((b) => b.onclick = () => { const s = find(b.dataset.ggive); if (s) { give(s); api.persist(); api.render(); api.toast(`${s.title} given as a job for anyone. Change who in Team.`); } });
    v.querySelector('[data-act="give-all"]')?.addEventListener('click', () => {
      const open = new Set((S().tasks || []).filter((t) => !t.void && t.status !== 'done' && t.plot === f.id).map((t) => t.step || t.job));
      const list = prog().filter((s) => (s.state === 'late' || s.state === 'now' || s.state === 'soon') && s.job && !open.has(s.id));
      list.forEach(give); api.persist(); api.render();
      api.toast(list.length ? `${list.length} job${list.length === 1 ? '' : 's'} given. Assign people in Team.` : 'These are already given.');
    });
  }

  return { viewGuide, bindGuide };
}
