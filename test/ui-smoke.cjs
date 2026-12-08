// UI smoke test. Weather APIs are mocked with Open-Meteo/SoilGrids-shaped responses
// built from the simulator, so the live-data code path runs end to end.
const { chromium } = require('playwright');
const path = require('path');
const OUT = process.argv[2] || '.';
const MODE = process.argv[3] || 'mock'; // 'mock' or 'offline'
const shot0 = (p, file) => p.screenshot({ path: file });
(async () => {
  const { simulatedWeather } = await import(path.resolve(__dirname, '../js/simulate.js'));
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: process.argv[4] || 'light' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const today = new Date().toISOString().slice(0, 10);
  if (MODE === 'mock') {
    const sim = simulatedWeather({ lat: -1.517, lon: 37.263, today, sowing: '2015-01-01' }).daily;
    const series = (a, z) => { const t = Object.keys(sim).filter((d) => d >= a && d <= z).sort(); return { time: t, temperature_2m_max: t.map((d) => sim[d].tmax), temperature_2m_min: t.map((d) => sim[d].tmin), precipitation_sum: t.map((d) => sim[d].rain), et0_fao_evapotranspiration: t.map(() => 4.5), precipitation_probability_max: t.map((d) => sim[d].pop ?? 0) }; };
    let calls = [];
    await p.route(/open-meteo\.com|isric\.org|nasa\.gov/, (route) => {
      const u = new URL(route.request().url()); calls.push(u.host);
      if (u.host.startsWith('archive')) return route.fulfill({ json: { daily: series(u.searchParams.get('start_date'), u.searchParams.get('end_date')) } });
      if (u.host.startsWith('api.open-meteo')) { const s = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10); const e = new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10); return route.fulfill({ json: { elevation: 1600, timezone: 'Africa/Nairobi', daily: series(s, e) } }); }
      if (u.host.includes('isric')) return route.fulfill({ json: { properties: { layers: ['clay', 'sand', 'soc'].map((n) => ({ name: n, unit_measure: { d_factor: 10 }, depths: [{ values: { mean: n === 'clay' ? 280 : n === 'sand' ? 450 : 120 } }] })) } } });
      return route.abort();
    });
    p.on('close', () => console.log('calls', calls));
  } else {
    await p.route(/open-meteo\.com|isric\.org|nasa\.gov/, (r) => r.abort());
  }
  await p.goto('http://localhost:8123/');
  // first run opens on the welcome screen; open the example field from there
  // the first screen now asks for a role; a farmer can open the example maize field from there
  await p.waitForSelector('[data-role=farmer]'); await shot0(p, `${OUT}/0-welcome.png`);
  await p.click('[data-role=farmer]');
  await p.waitForSelector('[data-act=demo]');
  await p.click('[data-act=demo]');
  await p.waitForSelector('.big', { timeout: 20000 });
  const shot = async (n) => { await p.addStyleTag({ content: '.tabs{position:absolute;bottom:16px}' }); await p.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); };
  await shot('1-home');
  console.log('home text:', (await p.textContent('main')).replace(/\s+/g, ' ').slice(0, 900));
  await p.goto('http://localhost:8123/#log'); await p.waitForSelector('#log-form');
  await p.check('input[name=type][value=leaves]', { force: true }); await p.fill('#log-value', '10');
  await p.click('#log-form button[type=submit]'); await p.waitForTimeout(300);
  console.log('toast:', await p.textContent('.toast'));
  await shot('2-log');
  await p.goto('http://localhost:8123/#plan'); await p.waitForSelector('.dots', { timeout: 20000 });
  await shot('3-plan');
  await p.goto('http://localhost:8123/#ask'); await p.click('.prompts >> text=Is there a heat risk?'); await p.click('.prompts >> text=When should I harvest?');
  await shot('4-ask');
  await p.goto('http://localhost:8123/#home'); await p.waitForSelector('.big'); await p.click('#field-switch'); await p.click('#sheet [data-act=new-field]');
  await p.waitForSelector('#field-form'); await p.screenshot({ path: `${OUT}/5-add-field.png` });
  await p.fill('#ff-name', 'Test'); await p.fill('#ff-find', 'Techi'); await p.click('#ff-hits [data-hit]'); console.log('picked:', (await p.textContent('#ff-picked')).trim()); await p.fill('#ff-sow', today);
  await p.check('input[name=cls][value=medium]', { force: true }); await p.click('#field-form button[type=submit]');
  await p.waitForSelector('.big', { timeout: 20000 }); await p.waitForTimeout(300);
  console.log('new field:', (await p.textContent('main')).replace(/\s+/g, ' ').slice(0, 300));
  const sw = await p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()));
  console.log('sw registered', sw, 'errors', errs);
  await b.close();
})();
