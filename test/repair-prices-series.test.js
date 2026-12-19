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
    ['Série 17', 'Série 16', 'Série 15', 'Série 14', 'Série 13', 'Série 12', 'Série 11', 'Série X', 'Série SE', 'Série 8', 'Série 7', 'Série 6', 'Série 5']);
  assert.deepEqual(groups.flatMap((g) => g.models).length, IPHONES.length);
});

test('inside a series row the top trim comes first', () => {
  const groups = priceModelGroups('Apple', 'iPhone', IPHONES);
  const byLabel = Object.fromEntries(groups.map((g) => [g.label, g.models]));
  assert.deepEqual(byLabel['Série 17'], ['iPhone 17 Pro Max', 'iPhone 17 Pro', 'iPhone 17 Air', 'iPhone 17', 'iPhone 17e']);
  assert.deepEqual(byLabel['Série 16'], ['iPhone 16 Pro Max', 'iPhone 16 Pro', 'iPhone 16', 'iPhone 16 Plus', 'iPhone 16e']);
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

// Samsung (owner, 2026-12-18): first separation Phone, then Tab; second
// separation Série A, Série S, Note; inside a series, one row per model,
// newest first. The helpers below do not exist yet, so these tests fail
// without the change.
const samsungFamily = new Function(extractFn('samsungFamily') + '; return samsungFamily;')();
const samsungSeries = new Function(extractFn('samsungFamily') + '\n' + extractFn('samsungSeries') + '; return samsungSeries;')();
const samsungSeriesList = new Function(extractFn('samsungSeriesList') + '; return samsungSeriesList;')();
const samsungSeriesLabel = new Function(extractFn('samsungSeriesLabel') + '; return samsungSeriesLabel;')();
const samsungModelSort = new Function(extractFn('samsungModelSort') + '; return samsungModelSort;')();

const SAMSUNG_A = ['Galaxy A03', 'Galaxy A03 Core', 'Galaxy A03s', 'Galaxy A04', 'Galaxy A04e', 'Galaxy A04s', 'Galaxy A10', 'Galaxy A10e', 'Galaxy A10s', 'Galaxy A11', 'Galaxy A12', 'Galaxy A13', 'Galaxy A13 5G', 'Galaxy A14 5G', 'Galaxy A20'];
const SAMSUNG_S = ['Galaxy S10', 'Galaxy S10 5G', 'Galaxy S10 Plus', 'Galaxy S10e', 'Galaxy S20', 'Galaxy S20 FE', 'Galaxy S20 Plus', 'Galaxy S20 Ultra', 'Galaxy S21', 'Galaxy S21 FE 5G', 'Galaxy S21 Plus', 'Galaxy S21 Ultra', 'Galaxy S22', 'Galaxy S22 Plus', 'Galaxy S22 Ultra', 'Galaxy S23', 'Galaxy S23 Plus', 'Galaxy S23 Ultra', 'Galaxy S6', 'Galaxy S6 Edge', 'Galaxy S7', 'Galaxy S7 Edge', 'Galaxy S8', 'Galaxy S8 Plus', 'Galaxy S9', 'Galaxy S9 Plus'];
const SAMSUNG_NOTE = ['Galaxy Note 10', 'Galaxy Note 10 Plus', 'Galaxy Note 20', 'Galaxy Note 20 Ultra', 'Galaxy Note 8', 'Galaxy Note9', 'Galaxy Note9 Plus'];

test('Samsung separates Phone and Tab first', () => {
  assert.equal(samsungFamily('Galaxy S23'), 'Phone');
  assert.equal(samsungFamily('Galaxy A14 5G'), 'Phone');
  assert.equal(samsungFamily('Galaxy Tab S9'), 'Tab');
  assert.equal(samsungFamily('Galaxy Tab A8'), 'Tab');
});

test('Samsung series are A, S, Note in that order', () => {
  assert.equal(samsungSeries('Galaxy A13 5G'), 'A');
  assert.equal(samsungSeries('Galaxy S23 Ultra'), 'S');
  assert.equal(samsungSeries('Galaxy Note 20 Ultra'), 'Note');
  assert.deepEqual(samsungSeriesList('Phone', ['Note', 'S', 'A']), ['A', 'S', 'Note']);
  assert.equal(samsungSeriesLabel('Phone', 'A'), 'Série A');
  assert.equal(samsungSeriesLabel('Phone', 'S'), 'Série S');
  assert.equal(samsungSeriesLabel('Phone', 'Note'), 'Note');
});

test('Samsung models sort newest first inside a series', () => {
  assert.deepEqual(samsungModelSort(SAMSUNG_S).slice(0, 7),
    ['Galaxy S23 Ultra', 'Galaxy S23 Plus', 'Galaxy S23', 'Galaxy S22 Ultra', 'Galaxy S22 Plus', 'Galaxy S22', 'Galaxy S21 Ultra']);
  assert.deepEqual(samsungModelSort(SAMSUNG_S).slice(-4),
    ['Galaxy S7 Edge', 'Galaxy S7', 'Galaxy S6 Edge', 'Galaxy S6']);
  assert.deepEqual(samsungModelSort(SAMSUNG_A),
    ['Galaxy A20', 'Galaxy A14 5G', 'Galaxy A13 5G', 'Galaxy A13', 'Galaxy A12', 'Galaxy A11', 'Galaxy A10s', 'Galaxy A10', 'Galaxy A10e', 'Galaxy A04s', 'Galaxy A04', 'Galaxy A04e', 'Galaxy A03s', 'Galaxy A03', 'Galaxy A03 Core']);
  assert.deepEqual(samsungModelSort(SAMSUNG_NOTE),
    ['Galaxy Note 20 Ultra', 'Galaxy Note 20', 'Galaxy Note 10 Plus', 'Galaxy Note 10', 'Galaxy Note9 Plus', 'Galaxy Note9', 'Galaxy Note 8']);
});

test('the prices page has the Samsung Phone Tab level and one row per model', () => {
  assert.ok(appJs.includes("tiles(fams, 'data-fam')"), 'Phone/Tab tiles exist');
  assert.ok(appJs.includes('samsungSeriesLabel(fam,'), 'series tiles carry their labels');
  assert.ok(appJs.includes('class="tiles rows"'), 'models render one per row');
  const appCss = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.css'), 'utf8');
  assert.ok(appCss.includes('.tiles.rows'), 'rows layout is styled');
});

// Samsung A rows (owner, 2026-12-18): inside Série A, models group by
// their last digit — A07, A17, A57 on one row; A05, A15, A25, A35, A55
// on the next — newest digit row first, ascending inside a row,
// variants right after their base model.
const samsungAGroups = new Function(extractFn('samsungAGroups') + '; return samsungAGroups;')();

const SAMSUNG_A_ALL = ['Galaxy A03', 'Galaxy A03 Core', 'Galaxy A03s', 'Galaxy A04', 'Galaxy A04e', 'Galaxy A04s', 'Galaxy A05', 'Galaxy A06', 'Galaxy A07', 'Galaxy A10', 'Galaxy A10e', 'Galaxy A10s', 'Galaxy A11', 'Galaxy A12', 'Galaxy A13', 'Galaxy A13 5G', 'Galaxy A14 5G', 'Galaxy A15', 'Galaxy A16', 'Galaxy A17', 'Galaxy A20', 'Galaxy A21', 'Galaxy A22', 'Galaxy A23', 'Galaxy A24', 'Galaxy A25', 'Galaxy A26', 'Galaxy A30', 'Galaxy A32', 'Galaxy A33', 'Galaxy A34', 'Galaxy A35', 'Galaxy A36', 'Galaxy A50', 'Galaxy A51', 'Galaxy A52', 'Galaxy A53', 'Galaxy A54', 'Galaxy A55', 'Galaxy A56', 'Galaxy A57'];

test('Samsung A models group one row per last digit', () => {
  assert.deepEqual(samsungAGroups(SAMSUNG_A_ALL), [
    ['Galaxy A07', 'Galaxy A17', 'Galaxy A57'],
    ['Galaxy A06', 'Galaxy A16', 'Galaxy A26', 'Galaxy A36', 'Galaxy A56'],
    ['Galaxy A05', 'Galaxy A15', 'Galaxy A25', 'Galaxy A35', 'Galaxy A55'],
    ['Galaxy A04', 'Galaxy A04s', 'Galaxy A04e', 'Galaxy A14 5G', 'Galaxy A24', 'Galaxy A34', 'Galaxy A54'],
    ['Galaxy A03', 'Galaxy A03s', 'Galaxy A03 Core', 'Galaxy A13', 'Galaxy A13 5G', 'Galaxy A23', 'Galaxy A33', 'Galaxy A53'],
    ['Galaxy A12', 'Galaxy A22', 'Galaxy A32', 'Galaxy A52'],
    ['Galaxy A11', 'Galaxy A21', 'Galaxy A51'],
    ['Galaxy A10', 'Galaxy A10s', 'Galaxy A10e', 'Galaxy A20', 'Galaxy A30', 'Galaxy A50'],
  ]);
  assert.ok(appJs.includes('samsungAGroups(models)'), 'the A page renders the digit rows');
});

// Google (owner, 2026-12-18, "même stratégie"): Pixel models group one
// row per generation, newest generation first; inside a row Pro XL,
// then Pro, then the base model, then the a model. Display only — no
// models added.
const googleModelGroups = new Function(extractFn('googleModelGroups') + '; return googleModelGroups;')();

test('Google Pixel models group one row per generation', () => {
  const models = ['Pixel 10', 'Pixel 10 Pro', 'Pixel 10 Pro XL', 'Pixel 10a', 'Pixel 11', 'Pixel 11 Pro', 'Pixel 11 Pro XL', 'Pixel 6', 'Pixel 6 Pro', 'Pixel 6a', 'Pixel 7', 'Pixel 7 Pro', 'Pixel 7a', 'Pixel 8', 'Pixel 8 Pro', 'Pixel 8a', 'Pixel 9', 'Pixel 9 Pro', 'Pixel 9 Pro XL', 'Pixel 9a'];
  assert.deepEqual(googleModelGroups(models), [
    { label: 'Série 11', models: ['Pixel 11 Pro XL', 'Pixel 11 Pro', 'Pixel 11'] },
    { label: 'Série 10', models: ['Pixel 10 Pro XL', 'Pixel 10 Pro', 'Pixel 10', 'Pixel 10a'] },
    { label: 'Série 9', models: ['Pixel 9 Pro XL', 'Pixel 9 Pro', 'Pixel 9', 'Pixel 9a'] },
    { label: 'Série 8', models: ['Pixel 8 Pro', 'Pixel 8', 'Pixel 8a'] },
    { label: 'Série 7', models: ['Pixel 7 Pro', 'Pixel 7', 'Pixel 7a'] },
    { label: 'Série 6', models: ['Pixel 6 Pro', 'Pixel 6', 'Pixel 6a'] },
  ]);
  assert.ok(appJs.includes('googleModelGroups(models)'), 'the Google page renders the generation rows');
});

// Row labels (owner, 2026-12-18): every generation row is labelled
// "Série NN" — iPhone, Pixel and Samsung S alike. Samsung S models
// group one row per generation with that label; inside a row Ultra,
// Plus, base, then the rest (Edge, FE, 5G, e).
const samsungSGroups = new Function(extractFn('samsungSGroups') + '; return samsungSGroups;')();

test('Samsung S models group one row per generation labelled Série NN', () => {
  const models = ['Galaxy S10', 'Galaxy S10 5G', 'Galaxy S10 Plus', 'Galaxy S10e', 'Galaxy S20', 'Galaxy S20 FE', 'Galaxy S20 Plus', 'Galaxy S20 Ultra', 'Galaxy S21', 'Galaxy S21 FE 5G', 'Galaxy S21 Plus', 'Galaxy S21 Ultra', 'Galaxy S22', 'Galaxy S22 Plus', 'Galaxy S22 Ultra', 'Galaxy S23', 'Galaxy S23 Plus', 'Galaxy S23 Ultra', 'Galaxy S24', 'Galaxy S24 Plus', 'Galaxy S24 Ultra', 'Galaxy S25', 'Galaxy S25 Plus', 'Galaxy S25 Ultra', 'Galaxy S26', 'Galaxy S26 Plus', 'Galaxy S26 Ultra', 'Galaxy S6', 'Galaxy S6 Edge', 'Galaxy S7', 'Galaxy S7 Edge', 'Galaxy S8', 'Galaxy S8 Plus', 'Galaxy S9', 'Galaxy S9 Plus'];
  const groups = samsungSGroups(models);
  assert.deepEqual(groups.map((g) => g.label),
    ['Série 26', 'Série 25', 'Série 24', 'Série 23', 'Série 22', 'Série 21', 'Série 20', 'Série 10', 'Série 9', 'Série 8', 'Série 7', 'Série 6']);
  const byLabel = Object.fromEntries(groups.map((g) => [g.label, g.models]));
  assert.deepEqual(byLabel['Série 25'], ['Galaxy S25 Ultra', 'Galaxy S25 Plus', 'Galaxy S25']);
  assert.deepEqual(byLabel['Série 20'], ['Galaxy S20 Ultra', 'Galaxy S20 Plus', 'Galaxy S20', 'Galaxy S20 FE']);
  assert.deepEqual(byLabel['Série 10'], ['Galaxy S10 Plus', 'Galaxy S10', 'Galaxy S10 5G', 'Galaxy S10e']);
  assert.deepEqual(byLabel['Série 7'], ['Galaxy S7', 'Galaxy S7 Edge']);
  assert.ok(appJs.includes('samsungSGroups(models)'), 'the S page renders the Série rows');
});
