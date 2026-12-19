'use strict';
// Repair Prices Apple order (owner, 2026-12-18). Malek's layout: under
// Apple, iPhone comes first and iPad second (not alphabetical). Under
// iPhone, models are grouped one row per series, newest series first,
// and inside a row the top trim comes first (Pro Max, Pro, base, Plus,
// Mini, e). iPad models form one row per line, newest first. This test
// pulls the two ordering helpers out of public/app.js and runs them on
// the shop's real model list; it fails without the change because the
// helpers do not exist yet.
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

test('Apple families come iPhone first, then iPad', () => {
  assert.deepEqual(priceFamilyOrder('Apple', ['iPad', 'iPhone']), ['iPhone', 'iPad']);
  assert.deepEqual(priceFamilyOrder('Apple', ['iPhone', 'iPad']), ['iPhone', 'iPad']);
  assert.deepEqual(priceFamilyOrder('Samsung', ['Galaxy']), ['Galaxy']);
});

const IPHONES = ['iPhone 11', 'iPhone 11 Pro', 'iPhone 11 Pro Max', 'iPhone 12', 'iPhone 12 Mini', 'iPhone 12 Pro', 'iPhone 12 Pro Max',
  'iPhone 13', 'iPhone 13 Mini', 'iPhone 13 Pro', 'iPhone 13 Pro Max', 'iPhone 14', 'iPhone 14 Plus', 'iPhone 14 Pro', 'iPhone 14 Pro Max',
  'iPhone 15', 'iPhone 15 Plus', 'iPhone 15 Pro', 'iPhone 15 Pro Max', 'iPhone 16', 'iPhone 16 Plus', 'iPhone 16 Pro', 'iPhone 16 Pro Max', 'iPhone 16e',
  'iPhone 17', 'iPhone 17 Air', 'iPhone 17 Pro', 'iPhone 17 Pro Max', 'iPhone 17e', 'iPhone 5', 'iPhone 5C', 'iPhone 5S', 'iPhone 6', 'iPhone 6 Plus', 'iPhone 6S', 'iPhone 6S Plus',
  'iPhone 7', 'iPhone 7 Plus', 'iPhone 8', 'iPhone 8 Plus', 'iPhone SE', 'iPhone SE 2016', 'iPhone SE 2020', 'iPhone SE 3 2022',
  'iPhone X', 'iPhone XR', 'iPhone XS', 'iPhone XS Max'];

test('iPhone models group one row per series, newest series first', () => {
  const groups = priceModelGroups('Apple', 'iPhone', IPHONES);
  assert.deepEqual(groups.map((g) => g.label),
    ['iPhone 17', 'iPhone 16', 'iPhone 15', 'iPhone 14', 'iPhone 13', 'iPhone 12', 'iPhone 11', 'iPhone X', 'iPhone SE', 'iPhone 8', 'iPhone 7', 'iPhone 6', 'iPhone 5']);
  assert.deepEqual(groups.flatMap((g) => g.models).length, IPHONES.length);
});

test('inside a series row the top trim comes first', () => {
  const groups = priceModelGroups('Apple', 'iPhone', IPHONES);
  const byLabel = Object.fromEntries(groups.map((g) => [g.label, g.models]));
  assert.deepEqual(byLabel['iPhone 17'], ['iPhone 17 Pro Max', 'iPhone 17 Pro', 'iPhone 17 Air', 'iPhone 17', 'iPhone 17e']);
  assert.deepEqual(byLabel['iPhone 16'], ['iPhone 16 Pro Max', 'iPhone 16 Pro', 'iPhone 16', 'iPhone 16 Plus', 'iPhone 16e']);
  assert.deepEqual(byLabel['iPhone 13'], ['iPhone 13 Pro Max', 'iPhone 13 Pro', 'iPhone 13', 'iPhone 13 Mini']);
  assert.deepEqual(byLabel['iPhone X'], ['iPhone XS Max', 'iPhone XS', 'iPhone XR', 'iPhone X']);
  assert.deepEqual(byLabel['iPhone SE'], ['iPhone SE 3 2022', 'iPhone SE 2020', 'iPhone SE 2016', 'iPhone SE']);
  assert.deepEqual(byLabel['iPhone 6'], ['iPhone 6S Plus', 'iPhone 6S', 'iPhone 6', 'iPhone 6 Plus']);
});

test('iPad models form one row per line, newest first', () => {
  const groups = priceModelGroups('Apple', 'iPad', ['iPad Mini 1', 'iPad Mini 2', 'iPad Mini 3', 'iPad Mini 4', 'iPad Mini 5', 'iPad Mini 6']);
  assert.deepEqual(groups, [{ label: 'iPad Mini', models: ['iPad Mini 6', 'iPad Mini 5', 'iPad Mini 4', 'iPad Mini 3', 'iPad Mini 2', 'iPad Mini 1'] }]);
});

test('other brands keep the flat model list', () => {
  assert.equal(priceModelGroups('Samsung', null, ['Galaxy S24', 'Galaxy S23']), null);
  assert.equal(priceModelGroups('Google', 'Pixel', ['Pixel 8', 'Pixel 7']), null);
});

test('the prices page uses the grouping helpers', () => {
  assert.ok(appJs.includes('priceFamilyOrder(brand,'), 'family order applied to subcategories');
  assert.ok(appJs.includes('priceModelGroups(brand, sub, models)'), 'series rows applied to the model view');
});
