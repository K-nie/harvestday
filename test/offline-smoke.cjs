// Offline checks: a farmer's own field never shows dates from made-up weather, and
// weather saved for a place still serves the field after its sowing date is edited offline.
// Run with a static server on :8123 (python3 -m http.server 8123).
const { chromium } = require('playwright');
const path = require('path');
const OUT = process.argv[2] || '.';
(async () => {
  const { simulatedWeather } = await import(path.resolve(__dirname, '../js/simulate.js'));
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 360, height: 740 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  const today = new Date().toISOString().slice(0, 10);
  let online = false;
  const sim = simulatedWeather({ lat: 7.6, lon: -1.9, today, sowing: '2014-01-01' }).daily;
  const series = (a, z) => { const t = Object.keys(sim).filter((d) => d >= a && d <= z).sort(); return { time: t, temperature_2m_max: t.map((d) => sim[d].tmax), temperature_2m_min: t.map((d) => sim[d].tmin), precipitation_sum: t.map((d) => sim[d].rain), et0_fao_evapotranspiration: t.map(() => 4.5), precipitation_probability_max: t.map((d) => sim[d].pop ?? 0) }; };
  await p.route(/open-meteo\.com|isric\.org|nasa\.gov/, (route) => {
    const u = new URL(route.request().url());
    if (!online || u.host.startsWith('geocoding')) return route.abort();
    if (u.host.startsWith('archive')) return route.fulfill({ json: { daily: series(u.searchParams.get('start_date'), u.searchParams.get('end_date')) } });
    if (u.host.startsWith('api.open-meteo')) { const s = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10); const e = new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10); return route.fulfill({ json: { elevation: 300, timezone: 'Africa/Accra', daily: series(s, e) } }); }
    return route.fulfill({ json: { properties: { layers: ['clay', 'sand', 'soc'].map((n) => ({ name: n, unit_measure: { d_factor: 10 }, depths: [{ values: { mean: n === 'clay' ? 280 : n === 'sand' ? 450 : 120 } }] })) } } });
  });
  const check = (ok, msg) => { console.log(ok ? 'ok  ' : 'FAIL', msg); if (!ok) process.exitCode = 1; };

  // 1. offline, first field: no dates, a clear waiting message
  await p.goto('http://localhost:8123/');
  await p.click('[data-act=new-field]');
  await p.fill('#ff-find', 'Techiman'); await p.click('#ff-hits [data-hit]');
  await p.fill('#ff-sow', new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10));
  await p.screenshot({ path: `${OUT}/off-1-form.png`, fullPage: true });
  await p.click('#field-form button[type=submit]');
  await p.waitForSelector('.waiting', { timeout: 15000 });
  check(!(await p.$('.big')), 'offline new field shows no date');
  check(!(await p.$('.notice .tag')) || !/Demo/.test(await p.textContent('main')), 'no Demo/simulated weather shown');
  await p.screenshot({ path: `${OUT}/off-2-waiting.png`, fullPage: true });
  await p.goto('http://localhost:8123/#plan'); await p.waitForTimeout(300);
  check(!!(await p.$('.waiting')), 'Plan tab shows the waiting message too');

  // 2. signal comes back: dates appear by themselves
  online = true;
  await p.goto('http://localhost:8123/#home');
  await p.evaluate(() => window.dispatchEvent(new Event('online')));
  await p.waitForSelector('.big', { timeout: 20000 }).catch(async (e) => { await p.screenshot({ path: `${OUT}/fail.png`, fullPage: true }); console.log(await p.textContent('main')); throw e; });
  check(true, 'dates appear by themselves when the phone is back online');
  await p.screenshot({ path: `${OUT}/off-3-online.png`, fullPage: true });

  // 3. offline again, sowing date edited: weather saved for the place is reused
  online = false;
  await p.evaluate(() => window.dispatchEvent(new Event('offline')));
  await p.click('#field-switch'); await p.click('#sheet [data-act=edit-field]');
  await p.fill('#ff-sow', new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10));
  await p.click('#field-form button[type=submit]');
  await p.waitForSelector('.big', { timeout: 20000 });
  const txt = await p.textContent('main');
  check(/Offline/.test(txt), 'edited field uses saved weather, marked Offline');
  check(!/Demo|Simulated/.test(txt), 'still no simulated weather');
  await p.screenshot({ path: `${OUT}/off-4-edited.png`, fullPage: true });
  check(!errs.length, `no page errors ${errs.join(' | ')}`);
  await b.close();
})();
