'use strict';
// Till tile order for the recharge shelf (owner, 2026-12-30): inside
// Lucky/Chatr the SIM card goes first, then the top-ups from the
// lowest price up. The item list arrives alphabetical by name, which
// put the 100 $ card second and the SIM last. posTileOrder is a pure
// helper in public/app.js; these tests pull it out and run it
// directly (same approach as pos-subcategories.test.js), plus static
// checks that both tile renderers (the till and the Reception /
// appointment Browse mode) apply it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const posJs = js.slice(js.indexOf('async function pagePOS'), js.indexOf('// ------------------------------------------------------------------ invoices'));

function extractStatement(src, name) {
  const marker = 'const ' + name + ' = ';
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, name + ' missing from public/app.js');
  const end = src.indexOf(';', start);
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end + 1);
}

function extractBlockArrow(src, name) {
  const marker = 'const ' + name + ' = ';
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, name + ' missing from public/app.js');
  const open = src.indexOf('{', start);
  assert.notEqual(open, -1, 'could not find the body of ' + name);
  let depth = 0; let end = -1;
  for (let k = open; k < src.length; k++) {
    if (src[k] === '{') depth++;
    if (src[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end + 1);
}

const { posTileOrder } = new Function(
  extractStatement(posJs, 'RECHARGE_CATS') + '\n' + extractBlockArrow(posJs, 'posTileOrder') + '\nreturn { posTileOrder };',
)();

// The order the API serves (alphabetical by name within the category).
const lucky = [
  { name: 'Carte de recharge lucky 10', price: 10 },
  { name: 'Carte de recharge lucky 100', price: 100 },
  { name: 'Carte de recharge lucky 15', price: 15 },
  { name: 'Carte de recharge lucky 20', price: 20 },
  { name: 'Carte de recharge lucky 25', price: 25 },
  { name: 'Carte de recharge lucky 50', price: 50 },
  { name: 'SIM LUCKY', price: 10 },
];
const chatr = [
  { name: 'Carte de recharge chatr 10', price: 10 },
  { name: 'Carte de recharge chatr 100', price: 100 },
  { name: 'Carte de recharge chatr 25', price: 25 },
  { name: 'Carte de recharge chatr 40', price: 40 },
  { name: 'Carte de recharge chatr 5', price: 5 },
  { name: 'Carte de recharge chatr 50', price: 50 },
];

test('posTileOrder: SIM first, then prices low to high (Lucky)', () => {
  assert.deepEqual(posTileOrder(lucky, 'Lucky/Chatr').map((i) => i.name), [
    'SIM LUCKY',
    'Carte de recharge lucky 10',
    'Carte de recharge lucky 15',
    'Carte de recharge lucky 20',
    'Carte de recharge lucky 25',
    'Carte de recharge lucky 50',
    'Carte de recharge lucky 100',
  ]);
});

test('posTileOrder: prices low to high (Chatr, no SIM)', () => {
  assert.deepEqual(posTileOrder(chatr, 'Lucky/Chatr').map((i) => i.price), [5, 10, 25, 40, 50, 100]);
});

test('posTileOrder: legacy Recharge spelling sorts the same', () => {
  assert.deepEqual(posTileOrder(chatr, 'Recharge').map((i) => i.price), [5, 10, 25, 40, 50, 100]);
});

test('posTileOrder: other categories keep the list order', () => {
  const phones = [{ name: 'iPhone 15', price: 800 }, { name: 'iPhone 13', price: 600 }];
  assert.deepEqual(posTileOrder(phones, 'Phones').map((i) => i.name), ['iPhone 15', 'iPhone 13']);
  assert.deepEqual(posTileOrder(lucky, '').map((i) => i.name), lucky.map((i) => i.name));
  assert.deepEqual(posTileOrder(lucky, null).map((i) => i.name), lucky.map((i) => i.name));
});

test('posTileOrder: does not mutate the input list', () => {
  const before = lucky.map((i) => i.name);
  posTileOrder(lucky, 'Lucky/Chatr');
  assert.deepEqual(lucky.map((i) => i.name), before);
});

test('both tile renderers apply posTileOrder', () => {
  assert.match(posJs, /posTileOrder\(list, activeCategory\)/);
  // The Browse renderer lives in another page function, outside posJs.
  assert.match(js, /posTileOrder\(shown, bCategory\)/);
});
