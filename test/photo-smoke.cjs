// Photo walk, seed-bag scan, DryCard and export, end to end in Chromium with a fake
// camera and a fixed GPS position near Ejura. Text recognition is stubbed with a
// TextDetector that returns what window.__ocrText holds.
// Run: python3 -m http.server 8123 & node test/photo-smoke.cjs <out-dir> [width]
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = process.argv[2] || '.';
const WIDTH = +(process.argv[3] || 390);
(async () => {
  const { simulatedWeather } = await import(path.resolve(__dirname, '../js/simulate.js'));
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await b.newContext({ viewport: { width: WIDTH, height: 844 }, deviceScaleFactor: 2, permissions: ['camera', 'geolocation'], geolocation: { latitude: 7.385, longitude: -1.356, accuracy: 5 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript(() => {
    window.__ocrText = '';
    window.TextDetector = class { async detect() { return [{ rawValue: window.__ocrText }]; } };
  });
  const today = new Date().toISOString().slice(0, 10);
  const sim = simulatedWeather({ lat: 7.385, lon: -1.356, today, sowing: '2015-01-01' }).daily;
  const series = (a, z) => { const t = Object.keys(sim).filter((d) => d >= a && d <= z).sort(); return { time: t, temperature_2m_max: t.map((d) => sim[d].tmax), temperature_2m_min: t.map((d) => sim[d].tmin), precipitation_sum: t.map((d) => sim[d].rain), et0_fao_evapotranspiration: t.map(() => 4.5), precipitation_probability_max: t.map((d) => sim[d].pop ?? 0) }; };
  await p.route(/open-meteo\.com|isric\.org|nasa\.gov/, (route) => {
    const u = new URL(route.request().url());
    if (u.host.startsWith('archive')) return route.fulfill({ json: { daily: series(u.searchParams.get('start_date'), u.searchParams.get('end_date')) } });
    if (u.host.startsWith('api.open-meteo')) { const s = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10); const e = new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10); return route.fulfill({ json: { elevation: 230, timezone: 'Africa/Accra', daily: series(s, e) } }); }
    if (u.host.includes('isric')) return route.fulfill({ json: { properties: { layers: ['clay', 'sand', 'soc'].map((n) => ({ name: n, unit_measure: { d_factor: 10 }, depths: [{ values: { mean: n === 'clay' ? 280 : n === 'sand' ? 450 : 120 } }] })) } } });
    return route.abort();
  });
  const shot = (n, full = true) => p.screenshot({ path: `${OUT}/${n}.png`, fullPage: full });
  const snap = async () => { await p.waitForSelector('.cam-shutter:not([disabled])', { timeout: 10000 }); await p.click('.cam-shutter'); await p.waitForSelector('.cam', { state: 'detached' }); };
  await p.goto('http://localhost:8123/');
  await p.click('[data-act=demo]');
  await p.waitForSelector('.big', { timeout: 20000 });
  await p.goto('http://localhost:8123/#photos');
  await p.waitForSelector('#gallery');
  await shot('p1-photos-empty');
  console.log('tab current:', await p.getAttribute('.tabs a[data-tab=log]', 'aria-current'));

  // photo spot
  await p.click('[data-act="spot-set"]');
  await p.waitForSelector('.cam-shutter:not([disabled])');
  await p.waitForTimeout(400); await shot('p2-camera-spot', false);
  await snap();
  await p.waitForSelector('#spot-form');
  await p.fill('#spot-note', 'the mango tree at the top corner');
  await p.click('#spot-form button[type=submit]');
  await p.waitForSelector('[data-act="spot-check"]');
  await p.click('[data-act="spot-check"]');
  await p.waitForFunction(() => /photo spot/.test(document.getElementById('spot-status').textContent) && !/Finding/.test(document.getElementById('spot-status').textContent));
  console.log('spot:', await p.textContent('#spot-status'));

  // the walk: every suggested shot, answering each question with its first option
  console.log('walk button:', await p.textContent('[data-act=walk]'));
  await p.click('[data-act=walk]');
  for (let i = 0; i < 12; i++) {
    const what = await Promise.race([
      p.waitForSelector('.cam-shutter:not([disabled])', { timeout: 15000 }).then(() => 'cam'),
      p.waitForSelector('#sheet:not([hidden]) .answers', { timeout: 15000 }).then(() => 'q'),
      p.waitForSelector('#sheet:not([hidden]) [data-close].btn', { timeout: 15000 }).then(() => 'done'),
    ]);
    if (what === 'cam') { if (i === 1) { await p.waitForTimeout(300); await shot('p3-camera-ghost', false); } await snap(); }
    else if (what === 'q') { await shot('p4-question', false); await p.click('#sheet [data-a]'); await p.waitForSelector('#sheet', { state: 'hidden' }); }
    else break;
  }
  await shot('p5-summary', false);
  if (await p.$('#sheet [data-rec]')) { await p.click('#sheet [data-rec]'); console.log('offer:', await p.textContent('#sheet .offer')); }
  await p.click('#sheet .btn[data-close]');
  await p.waitForFunction(() => document.querySelectorAll('#gallery img[src]').length > 0);
  await p.waitForTimeout(300);
  await shot('p6-photos-after');
  console.log('gallery count:', await p.textContent('#gal-n'));

  // one photo
  await p.click('#gallery [data-photo]');
  await p.waitForSelector('.photo-full');
  await p.waitForTimeout(300);
  await shot('p7-photo-view', false);
  console.log('meta:', (await p.textContent('dl.meta')).replace(/\s+/g, ' '));
  await p.check('#ph-private');
  await p.click('.sheet-close');
  await p.waitForSelector('#sheet', { state: 'hidden' });

  // DryCard
  await p.click('[data-act=drycard]');
  await p.waitForSelector('#sheet [data-dry]');
  await shot('p8-drycard', false);
  await p.click('#sheet [data-dry=dry]');
  await p.click('#sheet .btn[data-close]');

  // sharing sheet
  await p.click('[data-act=sharing]');
  await p.waitForSelector('#share-yes');
  await shot('p9-sharing', false);
  console.log('share disabled:', await p.isDisabled('#share-yes'));
  await p.click('#sheet .btn[data-close]');

  // records show the dry test
  await p.goto('http://localhost:8123/#log'); await p.waitForSelector('.records');
  console.log('records:', (await p.textContent('.records')).replace(/\s+/g, ' ').slice(0, 300));

  // seed bag: a readable bag, then one with no listed name
  await p.goto('http://localhost:8123/#home'); await p.waitForSelector('.big');
  await p.click('#field-switch'); await p.click('#sheet [data-act=edit-field]'); await p.waitForSelector('#field-form');
  await p.evaluate(() => { window.__ocrText = 'CSIR - CROPS RESEARCH INSTITUTE\nCERTIFIED SEED\nMAIZE 0BATANPA GH\nMaturity: 105-110 days\nLOT No: CRI/23/0412'; });
  await p.click('#ff-scan');
  await p.waitForSelector('.cam-shutter:not([disabled])'); await p.waitForTimeout(300); await shot('p10-camera-bag', false);
  await snap();
  await p.waitForSelector('#ff-scan-out [data-use]');
  await p.$eval('#ff-scan-out', (e) => e.scrollIntoView({ block: 'center' }));
  await shot('p11-scan-found', false);
  await p.click('#ff-scan-out [data-use]');
  console.log('variety now:', await p.$eval('#ff-var', (s) => s.value), 'cls:', await p.$eval('input[name=cls]:checked', (i) => i.value), 'hint:', await p.textContent('#ff-var-hint'));
  await p.evaluate(() => { window.__ocrText = 'HYBRID MAIZE\nEXTRA EARLY 80-85 DAYS\nBatch: A1234'; });
  await p.click('#ff-scan'); await snap();
  await p.waitForFunction(() => /No variety name/.test(document.getElementById('ff-scan-out').textContent));
  await p.fill('#ff-var-other', 'akpos');
  await p.dispatchEvent('#ff-var-other', 'input');
  await p.$eval('#ff-scan-out', (e) => e.scrollIntoView({ block: 'start' }));
  await shot('p12-scan-notfound', false);
  await p.click('#ff-var-sugg [data-v]');
  console.log('after suggestion:', await p.$eval('#ff-var', (s) => s.value), await p.$eval('input[name=cls]:checked', (i) => i.value));
  await p.click('#field-form button[type=submit]');
  await p.waitForSelector('#sheet', { state: 'hidden' });
  await p.waitForTimeout(800);
  const st = await p.evaluate(async () => { let s = null; try { s = await (await import('/js/idb.js')).get('mm.state.v1'); } catch { /* older storage */ } return (s || JSON.parse(localStorage.getItem('mm.state.v1'))).fields[0]; });
  console.log('saved field:', st.variety, st.cls, JSON.stringify(st.seedBag), 'cover', !!st.cover, 'spot', JSON.stringify(st.photoSpot));
  await p.waitForSelector('.big', { timeout: 20000 });
  await shot('p13-home-with-photo', false);

  // export: example field photos are left out, so add a real field and photograph it
  await p.click('#field-switch'); await p.click('#sheet [data-act=new-field]'); await p.waitForSelector('#field-form');
  await p.fill('#ff-name', 'River plot'); await p.click('#ff-hand summary'); await p.fill('#ff-lat', '7.4'); await p.fill('#ff-lon', '-1.37'); await p.fill('#ff-sow', new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10));
  await p.click('#field-form button[type=submit]'); await p.waitForSelector('#sheet', { state: 'hidden' });
  await p.goto('http://localhost:8123/#photos'); await p.waitForSelector('#gallery');
  await p.click('[data-take=plant]'); await snap();
  await p.waitForSelector('#sheet:not([hidden]) .btn[data-close]'); await p.click('#sheet .btn[data-close]');
  await p.click('[data-act=export]'); await p.waitForSelector('#ex-go');
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.click('#ex-go')]);
  const zp = `${OUT}/export.zip`; await dl.saveAs(zp);
  console.log('export bytes:', fs.statSync(zp).size, dl.suggestedFilename());
  console.log('errors', errs);
  await b.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
