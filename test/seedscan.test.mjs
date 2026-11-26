import test from 'node:test';
import assert from 'node:assert/strict';
import { matchVarieties, findLot, findMaturity, readBag, suggest, normalise } from '../js/seedscan.js';
import { GH_VARIETIES } from '../js/varieties-gh.js';

const bag = `CSIR - CROPS RESEARCH INSTITUTE
CERTIFIED SEED
MAIZE  OBATANPA GH
Quality Protein Maize
Maturity: 105-110 days
LOT No: CRI/23/0412   Net wt 5 kg
Germination 90%`;

test('reads a clean bag', () => {
  const r = readBag(bag);
  assert.equal(r.variety.name, 'Obatanpa');
  assert.equal(r.score, 1);
  assert.equal(r.lot, 'CRI/23/0412');
  assert.deepEqual(r.maturity, { group: 'intermediate', days: 108 });
  assert.equal(r.cls, 'medium');
});

test('tolerates OCR slips', () => {
  assert.equal(matchVarieties('0BATANPA')[0].variety.name, 'Obatanpa');           // zero for O
  assert.equal(matchVarieties('SANZAL- 5IMA maize')[0].variety.name, 'Sanzal-Sima'); // 5 for S, split word
  assert.equal(matchVarieties('AKP0S0E extra early')[0].variety.name, 'Akposoe');
  assert.equal(matchVarieties('Obaatanpa')[0].variety.name, 'Obatanpa');          // Twi spelling
  assert.equal(matchVarieties('W A N G  D A T A A')[0].variety.name, 'Wang Dataa');
  assert.equal(matchVarieties('ABURQHEMAA')[0].variety.name, 'Aburohemaa');        // one wrong letter
});

test('does not invent a variety', () => {
  assert.deepEqual(matchVarieties('HYBRID MAIZE SEED 10KG TREATED WITH INSECTICIDE NOT FOR FOOD'), []);
  assert.deepEqual(matchVarieties(''), []);
  // a short name only counts when it is spelt out exactly
  assert.deepEqual(matchVarieties('ETUB'), []);
  assert.equal(matchVarieties('ETUBI')[0].variety.name, 'Etubi');
});

test('maturity from the bag when the name is not in the list', () => {
  const r = readBag('PAN 12 HYBRID MAIZE  EXTRA EARLY  80-85 DAYS');
  assert.equal(r.variety, null);
  assert.equal(r.maturity.group, 'extra-early');
  assert.equal(r.cls, 'early');
  assert.equal(findMaturity('germination within 7 days').days, null);
  assert.equal(findMaturity('120 days').group, 'late');
});

test('lot numbers', () => {
  assert.equal(findLot('Batch: A1234'), 'A1234');
  assert.equal(findLot('no lot here'), null);
});

test('typing suggestions', () => {
  assert.equal(suggest('oba')[0].name, 'Obatanpa');
  assert.equal(suggest('sanz')[0].name, 'Sanzal-Sima');
  assert.equal(suggest('akpos')[0].name, 'Akposoe');
  assert.deepEqual(suggest('x'), []);
});

test('variety list is marked unverified and maps to engine classes', () => {
  for (const v of GH_VARIETIES) {
    assert.equal(v.verified, false);
    assert.ok(['early', 'medium', 'late'].includes(v.cls), v.name);
  }
  assert.equal(normalise('5IMA'), 'SIMA');
  assert.equal(normalise('2026'), '2026'); // numbers stay numbers
});
