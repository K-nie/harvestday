// Screens for the guided photo routine, seed-bag scanning, the DryCard check and
// photo sharing. Kept apart from app.js; app.js passes in its helpers with init().
import * as P from './photos.js';
import * as Scan from './seedscan.js';
import { GH_VARIETIES, GROUPS, SAVED_SEED, byName } from './varieties-gh.js';
import { openCamera, outlineSvg } from './camera.js';
import * as Locate from './locate.js';

let A = null; // helpers from app.js
export function init(api) { A = api; }

const FULL = 1280, THUMB = 360;

// ---------- questions after a shot: the farmer's own label ----------
const KERNEL = (top, line) => `<svg viewBox="0 0 40 48" aria-hidden="true"><path d="M8 6h24l4 18-6 20H10L4 24z" fill="#f3e3a6" stroke="#5b4a1a" stroke-width="1.4"/>${top ? `<path d="M8 6h24l${line ? 2.6 : 4} ${line ? 12 : 18}H${line ? 5.4 : 4}z" fill="#e8b93a"/>` : ''}${line === 'black' ? '<path d="M12 41h16" stroke="#1d1a14" stroke-width="3.2" stroke-linecap="round"/>' : ''}</svg>`;
export const QUESTIONS = {
  tassel: { q: 'Do most plants have tassels?', opts: [['yes', 'Yes, most plants'], ['some', 'A few plants'], ['no', 'Not yet'], ['unsure', 'Not sure']], record: { yes: 'tassel' } },
  ear: { q: 'How many plants show silks?', opts: [['half', 'Half or more'], ['few', 'A few'], ['none', 'None yet'], ['unsure', 'Not sure']], record: { half: 'silk' } },
  cob: {
    q: 'Look at the broken kernels from the side. Which looks most like yours?',
    opts: [['milky', 'Soft and milky all through', KERNEL(false)], ['half', 'Hard on top, milky at the base', KERNEL(true, true)], ['black', 'Hard, with a dark line at the base', KERNEL(true, 'black')], ['unsure', 'Not sure']],
    record: { half: 'milkline', black: 'maturity' },
  },
};
const RECORD_NAMES = { tassel: 'tassels', silk: 'silks', milkline: 'the milk line halfway down the kernels', maturity: 'the black layer' };

// ---------- thumbnails ----------
const urls = new Map();
async function thumbUrl(id) {
  if (urls.has(id)) return urls.get(id);
  const r = await P.get(id);
  const b = r?.thumb || r?.blob;
  if (!b) return null;
  const u = URL.createObjectURL(b); urls.set(id, u); return u;
}
async function lastOf(f, kind) {
  const all = await P.list(f.id).catch(() => []);
  const hit = all.find((p) => p.kind === kind);
  if (!hit) return null;
  const r = await P.get(hit.id);
  return r?.thumb ? P.blobToDataUrl(r.thumb) : null;
}

// ---------- GPS, never blocking for long ----------
async function where(ms = 12000) {
  try {
    return await whereInner(ms);
  } finally { document.querySelector('.toast')?.remove(); }
}
async function whereInner(ms) {
  try {
    const c = await Promise.race([Locate.getPosition(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
    return { lat: c.latitude, lon: c.longitude, acc: c.accuracy ?? null };
  } catch { return null; }
}

// ---------- saving one photo ----------
async function savePhoto(f, kind, source, { gps = null, answer = null } = {}) {
  const full = await P.resize(source, FULL, 0.82);
  const th = await P.resize(full.blob, THUMB, 0.75);
  const meta = P.makeMeta({ field: f, kind, gps, est: A.ctx.est, answer, appVersion: A.appVersion, width: full.width, height: full.height, bytes: full.blob.size });
  if (f.example) meta.example = true;
  await P.put(meta, full.blob, th.blob);
  if (kind === 'plant' || (kind === 'spot' && !f.cover)) {
    f.cover = await P.blobToDataUrl((await P.resize(full.blob, 480, 0.7)).blob);
    A.persist();
  }
  return meta;
}

// ========== the Photo walk screen ==========
export function viewPhotos(f) {
  const est = A.ctx.est;
  const stage = est?.stage;
  const suggested = P.suggestedShots(stage?.code);
  const others = P.SHOT_ORDER.filter((k) => !suggested.includes(k));
  const spot = f.photoSpot;
  const late = stage && P.stageRank(stage.code) >= P.stageRank('R5') || f.logs.some((l) => l.type === 'maturity' || l.type === 'harvest');
  const shotRow = (k) => `<li class="shot" data-shot="${k}">${outlineSvg(k, 'shot-ico')}<div><b>${P.SHOTS[k].label}</b><span class="small muted">${P.SHOTS[k].how}</span><span class="shot-done small" data-done="${k}"></span></div><button class="btn sm" data-take="${k}" aria-label="Take ${P.SHOTS[k].label} photo">Take</button></li>`;
  return `<div class="page-head"><h1>Photo walk</h1><p class="muted">The same spot and the same shots each week. Photos stay on this phone unless you choose to share them.${f.example ? ' Photos of the example field are never shared.' : ''}</p></div>
  <div class="stack">
    <section class="glass panel" aria-labelledby="spot-h">
      <div class="panel-head"><div class="panel-title" id="spot-h">Your photo spot</div>${spot ? `<span class="pill">Set ${A.fmt(spot.date)}</span>` : ''}</div>
      ${spot ? `<p>${spot.note ? `By <b>${A.esc(spot.note)}</b>. ` : ''}Stand here, facing the same way, every time.</p>
        <p class="small muted" id="spot-status" role="status">${spot.lat != null ? 'Tap Check to see if you are at the spot.' : 'No GPS was recorded for this spot, so use the mark you chose.'}</p>
        <div class="two">${spot.lat != null ? '<button class="btn sm" data-act="spot-check">Check</button>' : '<span></span>'}<button class="btn sm" data-act="spot-set">Move the spot</button></div>`
      : `<p>Pick a place you can find again, such as a stake, a tree or a field corner, a few steps into the maize. Stand there for every photo walk, so the photos can be compared week by week.</p>
        <button class="btn lime" data-act="spot-set">Set my photo spot here</button>`}
    </section>

    <section class="glass panel" aria-labelledby="walk-h">
      <div class="panel-head"><div class="panel-title" id="walk-h">Today's photos</div>${stage ? `<span class="pill">Likely ${A.esc(stage.code)}</span>` : ''}</div>
      <p class="small muted">${stage ? `Your maize is likely at the ${A.esc(stage.name.toLowerCase())}. These are the photos worth taking now.` : 'Start with the whole plant.'}</p>
      <ul class="shots">${suggested.map(shotRow).join('')}</ul>
      <button class="btn lime" data-act="walk">${suggested.length > 1 ? `Take all ${suggested.reduce((n, k) => n + (P.SHOTS[k].repeat || 1), 0)} photos` : 'Take the photo'}</button>
      ${others.length ? `<details class="more"><summary>Other photos</summary><ul class="shots">${others.map(shotRow).join('')}</ul></details>` : ''}
    </section>

    <section class="glass panel" aria-labelledby="dry-h">
      <div class="panel-head"><div class="panel-title" id="dry-h">Is the grain dry enough to store?</div></div>
      <p class="small muted">${late ? 'Check before you bag the grain. Wet grain grows mould that can make people sick.' : 'After harvest, check the grain before you store it.'} Use a DryCard or the salt test, not a photo.</p>
      <button class="btn${late ? ' lime' : ''}" data-act="drycard">Check the grain</button>
    </section>

    <section class="glass panel" aria-labelledby="gal-h">
      <div class="panel-head"><div class="panel-title" id="gal-h">Photos of this field</div><span class="pill" id="gal-n">…</span></div>
      <div id="gallery" aria-live="polite"><p class="muted small">Loading…</p></div>
    </section>

    <section class="glass panel" aria-labelledby="share-h">
      <div class="panel-title" id="share-h">Sharing and backup</div>
      <p class="small muted" id="share-status">${P.UPLOAD_OPEN && A.state().photoConsent?.yes ? 'You share photos to help improve HarvestDay.' : 'Nothing is sent. Every photo stays on this phone.'}</p>
      <div class="two"><button class="btn sm" data-act="sharing">Photo sharing</button><button class="btn sm" data-act="export">Save a copy</button></div>
    </section>
  </div>`;
}

export function bindPhotos(f) {
  const v = document.getElementById('view');
  v.querySelector('[data-act="walk"]').onclick = () => walk(f, P.suggestedShots(A.ctx.est?.stage?.code));
  v.querySelectorAll('[data-take]').forEach((b) => b.onclick = () => walk(f, [b.dataset.take]));
  v.querySelectorAll('[data-act="spot-set"]').forEach((b) => b.onclick = () => setSpot(f));
  v.querySelector('[data-act="spot-check"]')?.addEventListener('click', async (e) => {
    const out = document.getElementById('spot-status'), btn = e.currentTarget;
    btn.disabled = true; out.textContent = 'Finding where you are…';
    const here = await where();
    btn.disabled = false;
    out.textContent = spotWords(f.photoSpot, here);
  });
  v.querySelector('[data-act="drycard"]').onclick = () => openDryCard(f);
  v.querySelector('[data-act="sharing"]').onclick = () => openSharing();
  v.querySelector('[data-act="export"]').onclick = () => openExport();
  fillGallery(f);
}

function spotWords(spot, here) {
  if (!here) return 'Could not find your position. Use the mark you chose for the spot.';
  const s = P.spotStatus(spot, here);
  if (!s) return 'Use the mark you chose for the spot.';
  return s.at ? 'You are at your photo spot.' : `You are about ${s.d} m from your photo spot${spot.note ? ` (${spot.note})` : ''}. Walk there so the photos line up.`;
}

async function fillGallery(f) {
  const g = document.getElementById('gallery'), n = document.getElementById('gal-n');
  if (!g) return;
  let all;
  try { all = await P.list(f.id); }
  catch { g.innerHTML = '<p class="muted small">Photos cannot be stored in this browser.</p>'; n.textContent = '0'; return; }
  n.textContent = `${all.length}`;
  const today = A.localToday();
  for (const k of P.SHOT_ORDER) {
    const c = all.filter((p) => p.kind === k && p.date === today).length;
    document.querySelectorAll(`[data-done="${k}"]`).forEach((el) => { el.textContent = c ? `✓ ${c === 1 ? 'Taken today' : `${c} taken today`}` : ''; });
  }
  if (!all.length) { g.innerHTML = '<p class="muted small">No photos yet. Your first photo walk starts the record of this field.</p>'; return; }
  const byDate = new Map();
  for (const p of all) { if (!byDate.has(p.date)) byDate.set(p.date, []); byDate.get(p.date).push(p); }
  g.innerHTML = [...byDate].map(([d, ps]) => `<div class="gal-day"><h3>${A.fmt(d, { weekday: 'short', day: 'numeric', month: 'short' })}<span class="muted"> · ${ps[0].daysAfterSowing >= 0 ? `day ${ps[0].daysAfterSowing}` : 'before sowing'}</span></h3>
    <ul class="thumbs">${ps.map((p) => `<li><button data-photo="${p.id}" aria-label="${A.esc(P.kindLabel(p.kind))}, ${A.fmt(p.date)}"><img alt="" data-src="${p.id}"><span>${A.esc(P.SHOTS[p.kind]?.short || P.kindLabel(p.kind))}</span>${p.share === 'never' ? '<i class="lock" title="Kept private">●</i>' : ''}</button></li>`).join('')}</ul></div>`).join('');
  g.querySelectorAll('img[data-src]').forEach(async (img) => { const u = await thumbUrl(img.dataset.src); if (u) img.src = u; });
  g.querySelectorAll('[data-photo]').forEach((b) => b.onclick = () => openPhoto(f, b.dataset.photo));
}

// ---------- the photo spot ----------
async function setSpot(f) {
  A.toast('Finding where you are…');
  const gpsP = where();
  const shot = await openCamera({ title: 'Your photo spot', how: 'Stand at the spot and face the maize. Keep the horizon on the line. This photo helps you find the same view next time.', outline: 'spot', ghost: await lastOf(f, 'spot') });
  if (!shot) return;
  const gps = await gpsP;
  let meta;
  try { meta = await savePhoto(f, 'spot', shot.source, { gps }); }
  catch (e) { return A.toast(`Could not save the photo: ${e.message}`); }
  A.openSheet(`<h2>What marks the spot?</h2>
    <p>A few words to help you find it again, such as "the mango tree at the top corner".</p>
    <form id="spot-form"><label class="field" for="spot-note"><span>Mark <span class="hint">optional</span></span><input id="spot-note" maxlength="60" value="${A.esc(f.photoSpot?.note || '')}"></label>
    <p class="small muted" role="note">${gps ? `Position saved, to within about ${Math.max(5, Math.round(gps.acc || 10))} m.` : 'No GPS position, so the mark is all you have to go by.'}</p>
    <button class="btn lime" type="submit">Save spot</button></form>`);
  document.getElementById('spot-form').onsubmit = (e) => {
    e.preventDefault();
    f.photoSpot = { lat: gps?.lat ?? null, lon: gps?.lon ?? null, acc: gps?.acc ?? null, date: A.localToday(), note: document.getElementById('spot-note').value.trim(), photoId: meta.id };
    A.persist(); A.closeSheet().then(() => { A.render(); A.toast('Photo spot saved.'); });
  };
}

// ---------- the walk ----------
async function walk(f, kinds) {
  if (!kinds.length) return;
  // where are we? only wait when there is a spot to compare with
  let gps = null;
  if (f.photoSpot?.lat != null) {
    A.toast('Finding where you are…');
    gps = await where(10000);
    const s = P.spotStatus(f.photoSpot, gps);
    if (s && !s.at) {
      const go = await choice(`You are about ${s.d} m from your photo spot`, `${f.photoSpot.note ? `The spot is by ${A.esc(f.photoSpot.note)}. ` : ''}Photos from the same spot each time show changes best.`, [['here', 'Take them here anyway'], ['back', 'I will walk to the spot']]);
      if (go !== 'here') return;
    }
  } else {
    gps = where(); // don't wait; fill in when saving
  }
  const saved = [], answers = {};
  for (const k of kinds) {
    const S = P.SHOTS[k], n = S.repeat || 1;
    const ghost = await lastOf(f, k);
    const metas = [];
    for (let i = 0; i < n; i++) {
      const shot = await openCamera({ title: S.label, how: S.how, outline: k, ghost, step: n > 1 ? `Plant ${i + 1} of ${n}` : kinds.length > 1 ? `Photo ${kinds.indexOf(k) + 1} of ${kinds.length}` : '' });
      if (!shot) break;
      try { metas.push(await savePhoto(f, k, shot.source, { gps: await gps })); }
      catch (e) { A.toast(`Could not save the photo: ${e.message}`); break; }
    }
    if (!metas.length) continue;
    saved.push(...metas);
    if (QUESTIONS[k]) {
      const a = await ask(k);
      if (a) { answers[k] = a; for (const m of metas) await P.update(m.id, { answer: a }); }
    }
  }
  if (!saved.length) return A.render();
  await summary(f, saved, answers);
}

// A sheet with big answer buttons; resolves to the chosen key, or null if closed.
function choice(title, body, opts, { pictures = false } = {}) {
  return new Promise((res) => {
    let picked = null;
    A.openSheet(`<h2>${title}</h2>${body ? `<p>${body}</p>` : ''}
      <div class="answers${pictures ? ' pics' : ''}" role="group" aria-label="${A.esc(title)}">${opts.map(([k, l, pic]) => `<button type="button" class="answer" data-a="${k}">${pic || ''}<span>${A.esc(l)}</span></button>`).join('')}</div>`,
    { onClose: () => res(picked) });
    document.querySelectorAll('#sheet [data-a]').forEach((b) => b.onclick = () => { picked = b.dataset.a; A.closeSheet(); });
  });
}
const ask = (k) => choice(QUESTIONS[k].q, '', QUESTIONS[k].opts, { pictures: k === 'cob' });

async function summary(f, saved, answers) {
  const offers = [];
  for (const [k, a] of Object.entries(answers)) {
    const type = QUESTIONS[k].record[a];
    if (type && !f.logs.some((l) => l.type === type)) offers.push(type);
  }
  await new Promise((res) => {
    A.openSheet(`<h2>${saved.length === 1 ? 'Photo saved' : `${saved.length} photos saved`}</h2>
      <p>They are on this phone, with today's date${saved.some((m) => m.gps) ? ', the position' : ''} and the likely growth stage.</p>
      ${offers.map((t) => `<div class="offer glass"><p>You said you see <b>${RECORD_NAMES[t]}</b>. Add it as a record? This narrows the range.</p>
        <div class="two"><button class="btn lime sm" data-rec="${t}">Add for today</button><button type="button" class="btn sm" data-other="${t}">Another day</button></div></div>`).join('')}
      <button class="btn" data-close>Done</button>`, { onClose: res });
    document.querySelectorAll('#sheet [data-rec]').forEach((b) => b.onclick = () => {
      const msg = A.addRecord(f, { type: b.dataset.rec, date: A.localToday(), note: 'From photo walk' });
      b.closest('.offer').innerHTML = `<p>${A.esc(msg)}</p>`;
    });
    document.querySelectorAll('#sheet [data-other]').forEach((b) => b.onclick = () => { A.setNextLogType(b.dataset.other); A.closeSheet().then(() => { location.hash = '#log'; }); });
  });
  A.render();
}

// ---------- one photo ----------
async function openPhoto(f, id) {
  const r = await P.get(id);
  if (!r) return;
  const url = URL.createObjectURL(r.blob || r.thumb);
  const same = (await P.list(f.id)).filter((p) => p.kind === r.kind).reverse();
  const lines = [
    ['Taken', `${A.fmt(r.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}, ${r.takenAt.slice(11, 16)}`],
    ['Days after sowing', r.daysAfterSowing],
    ['Likely stage then', r.stageEst ? `${r.stageEst.code}, ${r.stageEst.name}` : 'Not known'],
    r.answer && QUESTIONS[r.kind] ? ['You said', QUESTIONS[r.kind].opts.find((o) => o[0] === r.answer)?.[1] || r.answer] : null,
    r.fromSpot != null ? ['Photo spot', r.fromSpot <= 15 ? 'Taken at the spot' : `About ${r.fromSpot} m away`] : null,
    ['Position', r.gps ? `${r.gps.lat.toFixed(4)}, ${r.gps.lon.toFixed(4)}` : 'Not recorded'],
  ].filter(Boolean);
  A.openSheet(`<h2>${A.esc(P.kindLabel(r.kind))}</h2>
    <img class="photo-full" src="${url}" alt="${A.esc(P.kindLabel(r.kind))} on ${A.fmt(r.date)}">
    ${same.length > 1 ? `<div><p class="small muted">The same photo over the season</p><ul class="strip">${same.map((p) => `<li><button data-photo="${p.id}" aria-label="${A.fmt(p.date)}" ${p.id === id ? 'aria-current="true"' : ''}><img alt="" data-src="${p.id}"><span>${A.fmt(p.date)}</span></button></li>`).join('')}</ul></div>` : ''}
    <dl class="meta">${lines.map(([k, v]) => `<dt>${k}</dt><dd>${A.esc(v)}</dd>`).join('')}</dl>
    <label class="toggle"><input type="checkbox" id="ph-private" ${r.share === 'never' ? 'checked' : ''}> Keep this photo private, even if I share others</label>
    <button class="btn warn" id="ph-del">Delete this photo</button>`, { onClose: () => URL.revokeObjectURL(url) });
  document.querySelectorAll('#sheet img[data-src]').forEach(async (img) => { const u = await thumbUrl(img.dataset.src); if (u) img.src = u; });
  document.querySelectorAll('#sheet [data-photo]').forEach((b) => b.onclick = () => { if (b.dataset.photo !== id) openPhoto(f, b.dataset.photo); });
  document.getElementById('ph-private').onchange = async (e) => { await P.update(id, { share: e.target.checked ? 'never' : 'private' }); A.toast(e.target.checked ? 'This photo will never be shared.' : 'Private mark removed.'); };
  document.getElementById('ph-del').onclick = async (e) => {
    const b = e.currentTarget;
    if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again to delete'; return; }
    await P.remove(id); urls.delete(id);
    if (f.photoSpot?.photoId === id) f.photoSpot.photoId = null;
    A.persist(); A.closeSheet().then(() => { A.render(); A.toast('Photo deleted.'); });
  };
}

// ========== DryCard ==========
function openDryCard(f) {
  A.openSheet(`<h2>Is the grain dry enough to store?</h2>
    <ol class="steps">
      <li><b>Take grain from 3 cobs</b> in different parts of the field, and shell a handful from each.</li>
      <li><b>Seal it in a clear plastic bag or a dry jar with a DryCard.</b> Keep it out of the sun for 30 minutes.</li>
      <li><b>Compare the card's colour with the guide printed on it.</b></li>
    </ol>
    <details class="more"><summary>No DryCard? Use the salt test</summary>
      <p>Dry some salt in the sun. Put 2 spoons of it in a dry glass jar with a handful of grain, close it, shake for 2 minutes and wait 15 minutes. If salt sticks to the glass, the grain is too wet to store. If the salt stays loose, it is dry enough.</p>
      <p class="small">DryCards are sold by some agro-dealers. Ask your extension officer.</p></details>
    <p class="small muted">A photo cannot tell how dry grain is, so ${A.appName} asks you to read the card or the salt.</p>
    <div class="answers" role="group" aria-label="What does the test show?">
      <button type="button" class="answer" data-dry="dry"><span><b>Dry enough to store</b></span></button>
      <button type="button" class="answer" data-dry="wet"><span><b>Not dry yet</b></span></button>
    </div>
    <button class="btn sm" data-act="dry-photo">Photograph the card or jar</button>`);
  document.querySelectorAll('#sheet [data-dry]').forEach((b) => b.onclick = () => {
    const dry = b.dataset.dry === 'dry';
    A.addRecord(f, { type: 'drycard', value: dry ? 'dry' : 'wet', date: A.localToday() });
    A.openSheet(`<h2>${dry ? 'Dry enough to store' : 'Not dry yet'}</h2>
      <p>${dry ? 'Store the grain in clean, airtight bags (such as hermetic bags) off the floor. Check again if it gets damp.' : 'Keep drying the grain on a clean tarpaulin or raised platform, in the sun, turning it often. Check again in 2 or 3 days. Do not bag wet grain.'}</p>
      <p class="small muted">Saved to your records for ${A.fmt(A.localToday())}.</p>
      <button class="btn" data-close>Done</button>`);
  });
  document.querySelector('#sheet [data-act="dry-photo"]').onclick = async () => {
    await A.closeSheet();
    const shot = await openCamera({ title: 'DryCard or salt jar', how: 'Fill the outline with the card, next to its colour guide.', outline: 'card' });
    if (!shot) return openDryCard(f);
    try { await savePhoto(f, 'drycard', shot.source, { gps: null }); A.toast('Photo saved.'); } catch (e) { A.toast(`Could not save the photo: ${e.message}`); }
    openDryCard(f);
  };
}

// ========== sharing (opt-in, closed until registration) ==========
async function openSharing() {
  const st = A.state();
  const c = st.photoConsent || {};
  let used = 0; try { used = await P.usage(); } catch { /* no storage */ }
  const mb = (used / 1048576).toFixed(used > 10485760 ? 0 : 1);
  A.openSheet(`<h2>Share photos to improve ${A.appName}</h2>
    ${P.UPLOAD_OPEN ? '' : `<div class="notice glass alert"><span class="tag">Not open yet</span><span>${A.appName} must first be registered with Ghana's Data Protection Commission. Until then nothing is sent and every photo stays on this phone.</span></div>`}
    <p>If you choose to share:</p>
    <ul class="points">${P.CONSENT_POINTS.map((t) => `<li>${A.esc(t)}</li>`).join('')}</ul>
    <label class="toggle"><input type="checkbox" id="share-yes" ${P.UPLOAD_OPEN && c.yes ? 'checked' : ''} ${P.UPLOAD_OPEN ? '' : 'disabled'}> Yes, share my field photos</label>
    <label class="toggle"><input type="checkbox" id="share-data" ${c.mobileData ? 'checked' : ''} ${P.UPLOAD_OPEN ? '' : 'disabled'}> Also send on mobile data</label>
    <p class="small muted">Photos on this phone: ${mb} MB. Deleting a field deletes its photos.</p>
    <button class="btn" data-close>Close</button>`);
  if (!P.UPLOAD_OPEN) return;
  const yes = document.getElementById('share-yes'), data = document.getElementById('share-data');
  const save = () => {
    st.photoConsent = { yes: yes.checked, mobileData: data.checked, version: P.CONSENT_VERSION, at: new Date().toISOString() };
    A.persist(); A.toast(yes.checked ? 'Thank you. Photos will be shared.' : 'Sharing is off.');
  };
  yes.onchange = save; data.onchange = save;
}

// ---------- export ----------
function openExport() {
  A.openSheet(`<h2>Save a copy of your photos</h2>
    <p>Makes one file with all your field photos and what was recorded with them, to keep safe or to give to your extension officer, for example on WhatsApp.</p>
    <p class="small muted">Field names, notes and the example field are left out. Positions are rounded to about 1 km unless you tick the box. Photos you marked private are left out.</p>
    <label class="toggle"><input type="checkbox" id="ex-exact"> Include exact positions</label>
    <button class="btn lime" id="ex-go">Make the file</button>`);
  document.getElementById('ex-go').onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Making the file…';
    try {
      const blob = await buildExport({ exact: document.getElementById('ex-exact').checked });
      if (!blob) { b.textContent = 'No photos to save yet'; return; }
      await saveFile(blob, `harvestday-photos-${A.localToday()}.zip`);
      b.textContent = 'Saved'; b.disabled = false;
    } catch (err) { b.disabled = false; b.textContent = 'Make the file'; A.toast(`Could not make the file: ${err.message}`); }
  };
}

export async function buildExport({ exact = false } = {}) {
  const fields = A.state().fields.filter((x) => !x.example);
  const ids = new Set(fields.map((x) => x.id));
  const photos = (await P.list()).filter((p) => ids.has(p.fieldId) && !p.example).reverse();
  const rows = P.exportRows(photos, fields, { exact });
  if (!rows.length) return null;
  const enc = new TextEncoder();
  const files = [];
  for (const row of rows) {
    const r = await P.get(row.id);
    if (r?.blob) files.push({ name: row.file, data: new Uint8Array(await r.blob.arrayBuffer()) });
  }
  files.push({ name: 'photos.csv', data: enc.encode(P.toCsv(rows)) });
  files.push({ name: 'README.txt', data: enc.encode(`${A.appName} field photos, saved ${A.localToday()} (version ${A.appVersion}).\nOne row per photo in photos.csv. kind: plant, tassel, ear (silks), cob, spot, seedbag or drycard.\nstage_estimated is the app's estimate on that day, not a check by a person. farmer_answer is what the farmer said after the photo. records_same_day lists the field records logged that day.\nPositions are ${exact ? 'exact' : 'rounded to 0.01 degree (about 1 km)'}.\n`) });
  return P.zip(files);
}

async function saveFile(blob, name) {
  const file = new File([blob], name, { type: 'application/zip' });
  const C = globalThis.Capacitor;
  if (C?.isNativePlatform?.() && C.Plugins?.Filesystem && C.Plugins?.Share) {
    const data = (await P.blobToDataUrl(blob)).split(',')[1];
    const w = await C.Plugins.Filesystem.writeFile({ path: name, data, directory: 'CACHE' });
    await C.Plugins.Share.share({ title: name, url: w.uri, dialogTitle: 'Save or send the photos' });
    return;
  }
  if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

// ========== seed-bag scanning (used inside the field form) ==========
/**
 * Photograph the bag and read it. Resolves to { reading, blob } or null if cancelled.
 * `status(text)` reports progress on the form.
 */
export async function scanBag(status) {
  const shot = await openCamera({ title: 'Seed bag', how: 'Lay the bag flat in good light. Fit the variety name inside the frame and hold still.', outline: 'bag' });
  if (!shot) return null;
  const { blob } = await P.resize(shot.source, 1600, 0.9);
  const kind = Scan.readerKind();
  if (!kind) return { reading: Scan.readBag(''), blob, reader: null };
  status(kind === 'web' ? 'Reading the bag… The first time, the reader downloads (about 5 MB).' : 'Reading the bag…');
  try {
    const text = await Scan.recognise(blob, { onProgress: (p) => status(`Reading the bag… ${Math.round(p * 100)}%`) });
    return { reading: Scan.readBag(text), blob, reader: kind };
  } catch (e) {
    return { reading: Scan.readBag(''), blob, reader: kind, error: e.message };
  }
}

/** Store the bag photo once the field exists. */
export async function keepBagPhoto(f, blob) {
  try { const m = await savePhoto(f, 'seedbag', blob, { gps: null }); return m.id; } catch { return null; }
}

/** Plain words for a variety: "Medium, about 110 days, CSIR-CRI" */
export const varietyLine = (v) => `${GROUPS[v.group].label}, about ${v.days} days, ${v.breeder}`;
export { GH_VARIETIES, SAVED_SEED, byName, GROUPS };
export const suggestVarieties = Scan.suggest;
