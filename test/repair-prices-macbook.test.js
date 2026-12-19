'use strict';
// Repair Prices MacBook grouping (owner, 2026-12-19, 64 models back to
// 2011). Under Apple the families come iPhone, iPad, then MacBook.
// Inside MacBook the models group by family — Air, Pro, Neo, then the
// 12-inch — and inside Air and Pro one row per generation, newest
// first: chip generations (M6 down to M1, with the PROLED XDR row
// between M6 and M5 on Pro) ahead of the Intel years (2020 down to
// 2011). Chip rows are labelled "MacBook Air · Série M5", year rows
// "MacBook Air · 2015" (no "Série"), and Neo / the 12-inch stand alone
// under their family name. Inside a row: sizes ascending, Retina
// before non-Retina at the same size (2012), base variant before its
// "Pro" variant (14 M5 before 14 M5 Pro). This test pulls the two
// ordering helpers out of public/app.js; without the change
// priceModelGroups has no MacBook branch and returns null, and the
// item form catalog still carries the old 12 model names.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const extractFn = (name) => {
  const start = appJs.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, name + ' missing from public/app.js');
  let depth = 0; let end = -1;
  for (let k = start; k < appJs.length; k++) {
    if (appJs[k] === '{') depth++;
    if (appJs[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return appJs.slice(start, end);
};

const priceFamilyOrder = new Function(extractFn('priceFamilyOrder') + '; return priceFamilyOrder;')();
const priceModelGroups = new Function(extractFn('priceModelGroups') + '; return priceModelGroups;')();

// The 64 canonical model names (spec, 2026-12-19), in display order.
const MACBOOKS = [
  'MacBook Air 13 M5', 'MacBook Air 15 M5', 'MacBook Air 13 M4', 'MacBook Air 15 M4',
  'MacBook Air 13 M3', 'MacBook Air 15 M3', 'MacBook Air 13 M2', 'MacBook Air 15 M2',
  'MacBook Air 13 M1', 'MacBook Air 13 2020 Intel', 'MacBook Air 13 2019', 'MacBook Air 13 2018',
  'MacBook Air 13 2017', 'MacBook Air 11 2015', 'MacBook Air 13 2015', 'MacBook Air 11 2014',
  'MacBook Air 13 2014', 'MacBook Air 11 2013', 'MacBook Air 13 2013', 'MacBook Air 11 2012',
  'MacBook Air 13 2012', 'MacBook Air 11 2011', 'MacBook Air 13 2011',
  'MacBook Pro 14 M6', 'MacBook Pro 14 PROLED XDR', 'MacBook Pro 16 PROLED XDR',
  'MacBook Pro 14 M5', 'MacBook Pro 14 M5 Pro', 'MacBook Pro 16 M5 Pro',
  'MacBook Pro 14 M4', 'MacBook Pro 16 M4', 'MacBook Pro 14 M3', 'MacBook Pro 16 M3',
  'MacBook Pro 13 M2', 'MacBook Pro 14 M2 Pro', 'MacBook Pro 16 M2 Pro',
  'MacBook Pro 13 M1', 'MacBook Pro 14 M1 Pro', 'MacBook Pro 16 M1 Pro',
  'MacBook Pro 13 2019', 'MacBook Pro 15 2019', 'MacBook Pro 16 2019', 'MacBook Pro 13 2020 Intel',
  'MacBook Pro 13 2018', 'MacBook Pro 15 2018', 'MacBook Pro 13 2017', 'MacBook Pro 15 2017',
  'MacBook Pro 13 2016', 'MacBook Pro 15 2016', 'MacBook Pro 13 2015', 'MacBook Pro 15 2015',
  'MacBook Pro 13 2014', 'MacBook Pro 15 2014', 'MacBook Pro 13 2013', 'MacBook Pro 15 2013',
  'MacBook Pro 13 Retina 2012', 'MacBook Pro 13 2012', 'MacBook Pro 15 Retina 2012', 'MacBook Pro 15 2012',
  'MacBook Pro 13 2011', 'MacBook Pro 15 2011', 'MacBook Pro 17 2011',
  'MacBook Neo 13', 'MacBook 12 (2015-2017)',
];

test('Apple families come iPhone, iPad, then MacBook', () => {
  assert.deepEqual(priceFamilyOrder('Apple', ['MacBook', 'iPad', 'iPhone']), ['iPhone', 'iPad', 'MacBook']);
  assert.deepEqual(priceFamilyOrder('Apple', ['MacBook', 'iPhone']), ['iPhone', 'MacBook']);
});

test('MacBook models group by family, then generation, newest first', () => {
  // Fed in reverse order: the helper must sort, not trust the input.
  const groups = priceModelGroups('Apple', 'MacBook', [...MACBOOKS].reverse());
  assert.deepEqual(groups, [
    { label: 'MacBook Air · Série M5', models: ['MacBook Air 13 M5', 'MacBook Air 15 M5'] },
    { label: 'MacBook Air · Série M4', models: ['MacBook Air 13 M4', 'MacBook Air 15 M4'] },
    { label: 'MacBook Air · Série M3', models: ['MacBook Air 13 M3', 'MacBook Air 15 M3'] },
    { label: 'MacBook Air · Série M2', models: ['MacBook Air 13 M2', 'MacBook Air 15 M2'] },
    { label: 'MacBook Air · Série M1', models: ['MacBook Air 13 M1'] },
    { label: 'MacBook Air · 2020', models: ['MacBook Air 13 2020 Intel'] },
    { label: 'MacBook Air · 2019', models: ['MacBook Air 13 2019'] },
    { label: 'MacBook Air · 2018', models: ['MacBook Air 13 2018'] },
    { label: 'MacBook Air · 2017', models: ['MacBook Air 13 2017'] },
    { label: 'MacBook Air · 2015', models: ['MacBook Air 11 2015', 'MacBook Air 13 2015'] },
    { label: 'MacBook Air · 2014', models: ['MacBook Air 11 2014', 'MacBook Air 13 2014'] },
    { label: 'MacBook Air · 2013', models: ['MacBook Air 11 2013', 'MacBook Air 13 2013'] },
    { label: 'MacBook Air · 2012', models: ['MacBook Air 11 2012', 'MacBook Air 13 2012'] },
    { label: 'MacBook Air · 2011', models: ['MacBook Air 11 2011', 'MacBook Air 13 2011'] },
    { label: 'MacBook Pro · Série M6', models: ['MacBook Pro 14 M6'] },
    { label: 'MacBook Pro · PROLED XDR', models: ['MacBook Pro 14 PROLED XDR', 'MacBook Pro 16 PROLED XDR'] },
    { label: 'MacBook Pro · Série M5', models: ['MacBook Pro 14 M5', 'MacBook Pro 14 M5 Pro', 'MacBook Pro 16 M5 Pro'] },
    { label: 'MacBook Pro · Série M4', models: ['MacBook Pro 14 M4', 'MacBook Pro 16 M4'] },
    { label: 'MacBook Pro · Série M3', models: ['MacBook Pro 14 M3', 'MacBook Pro 16 M3'] },
    { label: 'MacBook Pro · Série M2', models: ['MacBook Pro 13 M2', 'MacBook Pro 14 M2 Pro', 'MacBook Pro 16 M2 Pro'] },
    { label: 'MacBook Pro · Série M1', models: ['MacBook Pro 13 M1', 'MacBook Pro 14 M1 Pro', 'MacBook Pro 16 M1 Pro'] },
    { label: 'MacBook Pro · 2020', models: ['MacBook Pro 13 2020 Intel'] },
    { label: 'MacBook Pro · 2019', models: ['MacBook Pro 13 2019', 'MacBook Pro 15 2019', 'MacBook Pro 16 2019'] },
    { label: 'MacBook Pro · 2018', models: ['MacBook Pro 13 2018', 'MacBook Pro 15 2018'] },
    { label: 'MacBook Pro · 2017', models: ['MacBook Pro 13 2017', 'MacBook Pro 15 2017'] },
    { label: 'MacBook Pro · 2016', models: ['MacBook Pro 13 2016', 'MacBook Pro 15 2016'] },
    { label: 'MacBook Pro · 2015', models: ['MacBook Pro 13 2015', 'MacBook Pro 15 2015'] },
    { label: 'MacBook Pro · 2014', models: ['MacBook Pro 13 2014', 'MacBook Pro 15 2014'] },
    { label: 'MacBook Pro · 2013', models: ['MacBook Pro 13 2013', 'MacBook Pro 15 2013'] },
    { label: 'MacBook Pro · 2012', models: ['MacBook Pro 13 Retina 2012', 'MacBook Pro 13 2012', 'MacBook Pro 15 Retina 2012', 'MacBook Pro 15 2012'] },
    { label: 'MacBook Pro · 2011', models: ['MacBook Pro 13 2011', 'MacBook Pro 15 2011', 'MacBook Pro 17 2011'] },
    { label: 'MacBook Neo', models: ['MacBook Neo 13'] },
    { label: 'MacBook 12', models: ['MacBook 12 (2015-2017)'] },
  ]);
  assert.deepEqual(groups.flatMap((g) => g.models).length, 64);
});

test('the item form catalog carries the 64 canonical MacBook names', () => {
  for (const name of MACBOOKS) {
    assert.ok(appJs.includes("'" + name + "'"), 'catalog missing ' + name);
  }
  // The old short names are gone (sized / dated canonical names only).
  assert.ok(!appJs.includes("'MacBook Air M1'"), 'old Air M1 name still present');
  assert.ok(!appJs.includes("'MacBook Air M2'"), 'old Air M2 name still present');
  assert.ok(!appJs.includes("'MacBook Air 13 2020'"), 'old Air 13 2020 name still present');
});
