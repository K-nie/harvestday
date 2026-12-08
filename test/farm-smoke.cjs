// Farm team smoke test: role, crop and field screen; manager plot board; recording
// work; worker's Today list. The app files are served by Playwright itself (no web
// server needed) and the weather APIs are mocked from the simulator.
//   node test/farm-smoke.cjs <screenshot folder>
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const OUT = process.argv[2] || '.';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };

(async () => {
  const { simulatedWeather } = await import(path.join(ROOT, 'js/simulate.js'));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.route('http://app.test/**', (route) => {
    let f = new URL(route.request().url()).pathname;
    if (f === '/') f = '/index.html';
    const file = path.join(ROOT, f);
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ body: fs.readFileSync(file), contentType: TYPES[path.extname(file)] || 'application/octet-stream' });
  });
  const today = new Date().toISOString().slice(0, 10);
  const sim = simulatedWeather({ lat: 7.6, lon: -1.9, today, sowing: '2014-01-01' }).daily;
  const series = (a, z) => { const t = Object.keys(sim).filter((d) => d >= a && d <= z).sort(); return { time: t, temperature_2m_max: t.map((d) => sim[d].tmax), temperature_2m_min: t.map((d) => sim[d].tmin), precipitation_sum: t.map((d) => sim[d].rain), et0_fao_evapotranspiration: t.map(() => 4.5), precipitation_probability_max: t.map((d) => sim[d].pop ?? 0) }; };
  await p.route(/open-meteo\.com|isric\.org|nasa\.gov/, (route) => {
    const u = new URL(route.request().url());
    if (u.host.startsWith('archive')) return route.fulfill({ json: { daily: series(u.searchParams.get('start_date'), u.searchParams.get('end_date')) } });
    if (u.host.startsWith('api.open-meteo')) { const s = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10); const e = new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10); return route.fulfill({ json: { elevation: 250, timezone: 'Africa/Accra', daily: series(s, e) } }); }
    if (u.host.includes('isric')) return route.fulfill({ json: { properties: { layers: ['clay', 'sand', 'soc'].map((n) => ({ name: n, unit_measure: { d_factor: 10 }, depths: [{ values: { mean: n === 'clay' ? 250 : n === 'sand' ? 500 : 110 } }] })) } } });
    return route.abort();
  });
  const shot = async (n) => { await p.addStyleTag({ content: '.tabs{position:absolute;bottom:16px}' }); await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); };
  const text = async () => (await p.textContent('main')).replace(/\s+/g, ' ');
  const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

  await p.goto('http://app.test/');
  await p.waitForSelector('[data-role=manager]');
  await shot('f0-start');
  await p.click('[data-role=manager]');
  await p.waitForSelector('[data-crop=tomato]');
  await p.fill('#me-name', 'Ama Mensah'); await p.dispatchEvent('#me-name', 'change');
  await p.click('[data-crop=all]');
  await shot('f1-start-manager');

  // add three plots: tomato, pineapple, maize
  const addPlot = async (crop, name, sowing, town, acres) => {
    await p.click('[data-act=new-field]');
    await p.waitForSelector('#field-form');
    await p.check(`#field-form input[name=crop][value=${crop}]`, { force: true });
    await p.fill('#ff-find', town); await p.click('#ff-hits [data-hit]');
    await p.fill('#ff-acres', acres);
    await p.fill('#ff-sow', sowing);
    await p.fill('#ff-name', name);
    if (crop === 'tomato') await p.screenshot({ path: `${OUT}/f2-add-plot.png` });
    await p.click('#field-form button[type=submit]');
    await p.waitForSelector('.counts', { timeout: 20000 });
  };
  await addPlot('tomato', 'Tomato block A', daysAgo(75), 'Techi', '2');
  await addPlot('pineapple', 'Pineapple north', daysAgo(280), 'Nsawam', '5');
  await addPlot('maize', 'Maize river plot', daysAgo(40), 'Ejura', '8');
  await p.waitForFunction(() => !document.querySelector('#f-progress') || document.querySelector('#f-progress').hidden, null, { timeout: 60000 });
  await p.goto('http://app.test/#board'); await p.waitForSelector('.tally');
  await p.waitForTimeout(300);
  console.log('board:', (await text()).slice(0, 700));
  await shot('f3-board');

  // record scouting that finds fall armyworm on the maize plot
  await p.click('.plot:has-text("Maize river plot") .job[data-job=scout]');
  await p.waitForSelector('#job-form');
  await p.check('#job-form input[name=finding][value=act]', { force: true });
  await p.fill('#jf-pest', 'Fall armyworm');
  await p.fill('#jf-count', '28');
  console.log('verdict:', await p.textContent('#jf-verdict'));
  await p.screenshot({ path: `${OUT}/f4-record-scout.png` });
  await p.click('#job-form button[type=submit]');
  await p.waitForTimeout(400);
  console.log('after scout:', (await p.textContent('.plot:has-text("Maize river plot")')).replace(/\s+/g, ' '));

  // spray it, with a 14-day pre-harvest interval
  await p.click('.plot:has-text("Maize river plot") .job[data-job=spray]');
  await p.waitForSelector('#job-form');
  await p.fill('#jf-product', 'Emamectin benzoate 5 WG'); await p.fill('#jf-phi', '14'); await p.fill('#jf-rei', '12');
  await p.check('#job-form input[name=ppe]', { force: true });
  await p.click('#job-form button[type=submit]');
  await p.waitForTimeout(400);
  console.log('after spray:', (await p.textContent('.plot:has-text("Maize river plot")')).replace(/\s+/g, ' '));

  // open the tomato plot's field screen
  await p.click('.plot-head:has-text("Tomato block A")');
  await p.waitForSelector('.big', { timeout: 20000 });
  await p.waitForTimeout(300);
  console.log('tomato field:', (await text()).slice(0, 600));
  await shot('f5-tomato-field');
  await p.goto('http://app.test/#log'); await p.waitForSelector('#log-form');
  await shot('f6-tomato-record');
  await p.goto('http://app.test/#plan'); await p.waitForTimeout(300);
  await shot('f7-tomato-plan');
  await p.goto('http://app.test/#guide'); await p.waitForSelector('.guide');
  await p.$$eval('.guide details', (ds) => ds.slice(0, 3).forEach((d) => { d.open = true; }));
  console.log('tomato guide:', (await text()).slice(0, 500));
  await shot('g1-tomato-guide');

  // pineapple field screen
  await p.goto('http://app.test/#board'); await p.waitForSelector('.tally');
  await p.click('.plot-head:has-text("Pineapple north")');
  await p.waitForSelector('.big', { timeout: 20000 }); await p.waitForTimeout(300);
  console.log('pineapple field:', (await text()).slice(0, 500));
  await shot('f8-pineapple-field');

  // board as a map
  await p.goto('http://app.test/#board'); await p.waitForSelector('.tally');
  await p.click('[data-show=map]'); await p.waitForSelector('.pinmap');
  await shot('f8b-board-map');
  await p.click('[data-show=list]');

  // manager home: give Kofi a fertiliser job with a checklist, add costs and a person
  await p.goto('http://app.test/#dash'); await p.waitForSelector('.counts');
  await p.click('.panel [data-act=give]'); await p.waitForSelector('#give-form');
  await p.selectOption('#gj-plot', { label: await p.$eval('#gj-plot option:nth-child(1)', (o) => o.textContent) });
  await p.check('#give-form input[name=job][value=feed]', { force: true });
  await p.fill('#gj-who', 'Kofi');
  await p.fill('#gj-amount', '2 bags NPK 15-15-15, one cup per plant');
  await p.fill('#gj-checks', 'Collect 2 bags from the store\nApply 5 cm from each plant\nCover with soil');
  await p.screenshot({ path: `${OUT}/d2-give-job.png` });
  await p.click('#give-form button[type=submit]'); await p.waitForTimeout(400);
  await p.goto('http://app.test/#money'); await p.waitForSelector('[data-money=out]');
  for (const [cat, amt] of [['fert', '1800'], ['chem', '650'], ['labour', '900'], ['equip', '400']]) {
    await p.click('[data-money=out]'); await p.waitForSelector('#money-form');
    await p.check(`#money-form input[name=cat][value=${cat}]`, { force: true });
    await p.fill('#mf-amt', amt);
    if (cat !== 'equip') await p.selectOption('#mf-plot', { index: cat === 'fert' ? 3 : 1 });
    await p.click('#money-form button[type=submit]'); await p.waitForTimeout(250);
  }
  await p.click('[data-money=in]'); await p.waitForSelector('#money-form'); await p.fill('#mf-amt', '2400'); await p.selectOption('#mf-plot', { index: 1 }); await p.fill('#mf-note', 'Techiman market, 12 crates'); await p.click('#money-form button[type=submit]'); await p.waitForTimeout(300);
  console.log('money:', (await text()).slice(0, 400));
  await shot('d4-money');
  await p.goto('http://app.test/#team'); await p.waitForSelector('[data-act=add-person]');
  await p.click('[data-act=add-person]'); await p.fill('#pf-name', 'Kofi Boateng'); await p.fill('#pf-phone', '024 000 0000'); await p.fill('#pf-rate', '60'); await p.click('#person-form button[type=submit]'); await p.waitForTimeout(300);
  await p.check('#show-pay');
  await p.goto('http://app.test/#more'); await p.waitForSelector('#farm-name'); await p.fill('#farm-name', 'Green Valley Farms'); await p.dispatchEvent('#farm-name', 'change');

  // worker Kofi: next job card, start, tick, done; a quick sighting
  await p.click('#role-switch');
  await p.waitForSelector('[data-role=worker]');
  await p.click('[data-role=worker]');
  await p.fill('#me-name', 'Kofi Boateng'); await p.dispatchEvent('#me-name', 'change');
  await p.click('[data-go=today]');
  await p.waitForSelector('.nextjob, .panel', { timeout: 20000 }); await p.waitForTimeout(300);
  console.log('today:', (await text()).slice(0, 600));
  await shot('f9-worker-today');
  // the scouted job (given to nobody) is in the list; Kofi's job is next only if dated today
  if (await p.$('.nextjob [data-start]')) {
    await p.click('.nextjob [data-start]'); await p.waitForTimeout(200);
    await p.check('.nextjob [data-check="0"]');
    await p.click('.nextjob [data-done]'); await p.waitForSelector('#job-form');
    await p.fill('#jf-qty', '2'); await p.selectOption('#jf-unit', 'bags'); await p.fill('#jf-product', 'NPK 15-15-15');
    await p.click('#job-form button[type=submit]'); await p.waitForTimeout(400);
  }
  await p.click('[data-seen=pest]'); await p.waitForSelector('#seen-form');
  await p.fill('#sf-pest', 'Tomato leaf miner (Tuta absoluta)');
  await p.click('#seen-form button[type=submit]'); await p.waitForTimeout(300);
  // a harvest record far too big for the plot, to show the odd-entry check
  await p.goto('http://app.test/#record'); await p.waitForSelector('[data-act=any-job]');
  await p.click('[data-act=any-job]'); await p.waitForSelector('#job-form');
  await p.selectOption('#jf-plot', { index: 0 });
  await p.check('#job-form input[name=type][value=harvest]', { force: true });
  await p.fill('#jf-qty', '400'); await p.selectOption('#jf-unit', 'crates');
  await p.click('#job-form button[type=submit]'); await p.waitForTimeout(300);
  await shot('d6-worker-record');
  await p.goto('http://app.test/#week'); await p.waitForSelector('.counts');
  console.log('week:', (await text()).slice(0, 300));
  await shot('d7-worker-week');

  // back to the manager: decisions, approvals with a question
  await p.click('#role-switch'); await p.click('[data-role=manager]'); await p.fill('#me-name', 'Ama Mensah'); await p.dispatchEvent('#me-name', 'change');
  await p.click('[data-go=dash]'); await p.waitForSelector('.decide, .counts'); await p.waitForTimeout(300);
  console.log('manager home:', (await text()).slice(0, 900));
  await shot('d1-manager-home');
  await p.click('.decide [data-do=approve]'); await p.waitForSelector('.approvals');
  await p.screenshot({ path: `${OUT}/d3-approvals.png` });
  await p.click('.approvals li:first-child [data-ask]'); await p.fill('.approvals li:first-child .ask input', 'Was it really 400 crates?'); await p.click('.approvals li:first-child [data-send]'); await p.waitForTimeout(200);
  if (await p.$('.approvals [data-ok]')) await p.click('.approvals [data-ok]');
  await p.waitForTimeout(300);
  await p.goto('http://app.test/#team'); await p.waitForSelector('.minirows'); await shot('d5-team');

  // worker answers; supervisor view
  await p.click('#role-switch'); await p.click('[data-role=worker]'); await p.fill('#me-name', 'Kofi Boateng'); await p.dispatchEvent('#me-name', 'change'); await p.click('[data-go=today]');
  await p.waitForSelector('[data-q]', { timeout: 5000 }); await p.fill('[data-q] input', 'No, 40 crates. Sorry.'); await p.click('[data-q] [data-reply]'); await p.waitForTimeout(200);
  await p.click('#role-switch'); await p.click('[data-role=supervisor]'); await p.click('[data-go=today]'); await p.waitForSelector('.wrap.worker');
  await shot('d8-supervisor-today');

  // farmer: a maize field still opens on the maize screen
  await p.click('#role-switch');
  await p.click('[data-role=farmer]');
  await p.click('[data-crop=maize]');
  await p.click('.plotpick [data-field]');
  await p.waitForSelector('.ruler', { timeout: 20000 });
  await p.waitForTimeout(400);
  console.log('maize field:', (await text()).slice(0, 900));
  await shot('f10-farmer-maize');
  await p.goto('http://app.test/#guide'); await p.waitForSelector('.guide');
  await p.$$eval('.gpest', (ds) => { ds[0].open = true; });
  await shot('g2-maize-guide');
  await p.goto('http://app.test/#money');
  await p.click('#role-switch'); await p.click('[data-role=manager]'); await p.click('[data-go=dash]'); await p.waitForSelector('.counts');
  await p.goto('http://app.test/#money'); await p.waitForSelector('[data-money=out]'); await p.waitForTimeout(300);
  console.log('money with inputs:', (await text()).slice(0, 500));
  await shot('d4-money');

  console.log('errors', errs.filter((e) => !/Failed to load resource/.test(e)));
  await b.close();
})();
