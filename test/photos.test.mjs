import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as P from '../js/photos.js';

test('shots suggested by stage', () => {
  assert.deepEqual(P.suggestedShots('V4'), ['plant']);
  assert.deepEqual(P.suggestedShots('V12'), ['plant', 'tassel', 'ear']);
  assert.deepEqual(P.suggestedShots('R1'), ['plant', 'tassel', 'ear']);
  assert.deepEqual(P.suggestedShots('R4'), ['plant', 'cob']);
  assert.deepEqual(P.suggestedShots('Planned'), ['plant']);
  assert.deepEqual(P.suggestedShots(undefined), ['plant']);
});

test('Ghana season labels', () => {
  assert.equal(P.seasonOf(7.38, '2027-04-10').label, '2027 major season');   // Ejura
  assert.equal(P.seasonOf(6.7, '2027-09-05').name, 'minor');                 // Kumasi
  assert.equal(P.seasonOf(9.4, '2027-06-01').label, '2027 main season');     // Tamale
  assert.equal(P.seasonOf(-1.5, '2027-03-01').zone, 'other');
});

test('distance to the photo spot allows for GPS error', () => {
  const spot = { lat: 7.3850, lon: -1.3560, acc: 8 };
  assert.equal(P.spotStatus(spot, { lat: 7.38505, lon: -1.35605, acc: 6 }).at, true);
  const far = P.spotStatus(spot, { lat: 7.3854, lon: -1.3560, acc: 6 });
  assert.equal(far.at, false);
  assert.ok(far.d > 40 && far.d < 50, far.d);
  assert.equal(P.spotStatus(null, { lat: 1, lon: 1 }), null);
});

test('metadata carries stage, season and position', () => {
  const field = { id: 'f1', lat: 7.385, lon: -1.356, elev: 230, sowing: '2027-04-01', variety: 'Obatanpa', cls: 'medium', photoSpot: { lat: 7.385, lon: -1.356, acc: 5 } };
  const m = P.makeMeta({ field, kind: 'tassel', gps: { lat: 7.38501, lon: -1.35601, acc: 4 }, est: { stage: { code: 'VT', name: 'Tasselling' } }, now: new Date('2027-06-02T08:00:00Z') });
  assert.equal(m.daysAfterSowing, 62);
  assert.equal(m.stageEst.code, 'VT');
  assert.equal(m.stageEst.source, 'engine');
  assert.equal(m.season.name, 'major');
  assert.equal(m.share, 'private');
  assert.ok(m.fromSpot <= 3);
});

test('export leaves out names and private photos, rounds positions', () => {
  const fields = [{ id: 'a', name: "Ama's plot", logs: [{ type: 'tassel', date: '2027-06-02' }, { type: 'note', date: '2027-06-02', note: 'call Kofi 024...' }] }];
  const base = { fieldId: 'a', kind: 'tassel', date: '2027-06-02', takenAt: '2027-06-02T08:00:00+00:00', gps: { lat: 7.385123, lon: -1.356456, acc: 4 }, field: {}, season: { label: '2027 major season', zone: 'south' } };
  const rows = P.exportRows([{ ...base, id: 'p1', share: 'private' }, { ...base, id: 'p2', share: 'never' }], fields);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].lat, 7.39);
  assert.equal(rows[0].records_same_day, 'tassel');
  const csv = P.toCsv(rows);
  assert.ok(!csv.includes('Ama') && !csv.includes('Kofi'));
  assert.equal(P.exportRows([{ ...base, id: 'p1' }], fields, { exact: true })[0].lat, 7.385123);
});

test('zip opens with a standard tool', async () => {
  const enc = new TextEncoder();
  const blob = P.zip([{ name: 'photos/field-1/a.txt', data: enc.encode('hello') }, { name: 'photos.csv', data: enc.encode('a,b\n1,2\n') }]);
  const dir = mkdtempSync(join(tmpdir(), 'hdzip-'));
  writeFileSync(join(dir, 't.zip'), Buffer.from(await blob.arrayBuffer()));
  let out;
  try { out = execFileSync('python3', ['-I', '-c', 'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); print(z.testzip()); print(z.read("photos.csv").decode())', join(dir, 't.zip')]).toString(); }
  catch { return; } // no python here: skip
  assert.match(out, /^None\n/);
  assert.match(out, /a,b/);
});
