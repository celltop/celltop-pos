'use strict';
// POS generation buttons + model sort + no products before a model is
// pressed. Counter flow: category → brand → generation (17, 16, … 11,
// X, SE) → model → products. Grouped model names ("iPhone
// 13/13p/14/16e/17e") appear under every generation they cover, models
// sort newest first, and tiles stay hidden until a model (or All) is
// chosen — a typed search still shows matches immediately.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

function extractBlockArrow(src, name) {
  const marker = 'const ' + name + ' = ';
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, name + ' missing from pagePOS in public/app.js');
  const open = src.indexOf('{', start);
  let depth = 0; let end = -1;
  for (let k = open; k < src.length; k++) {
    if (src[k] === '{') depth++;
    if (src[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, 'could not find the body of ' + name);
  return src.slice(start, end + 1);
}
function extractStatement(src, name) {
  const marker = 'const ' + name + ' = ';
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, name + ' missing from pagePOS in public/app.js');
  const end = src.indexOf(';', start);
  return src.slice(start, end + 1);
}

const helpers = [
  extractBlockArrow(js, 'modelGens'),
  extractStatement(js, 'genValue'),
  extractBlockArrow(js, 'modelCompare'),
  extractStatement(js, 'posModels'),
  extractBlockArrow(js, 'posGenerations'),
].join('\n');
const { modelGens, posModels, posGenerations } = eval(helpers + '\n({ modelGens, posModels, posGenerations })');

test('generations are read out of grouped iPhone model names', () => {
  assert.deepEqual(modelGens('iPhone 13/13 pro /14/16e/17e').sort(), ['13', '14', '16', '17']);
  assert.deepEqual(modelGens('iPhone 11/XR').sort(), ['11', 'X']);
  assert.deepEqual(modelGens('iPhone X/XS/11pro').sort(), ['11', 'X']);
  assert.deepEqual(modelGens('iPhone 7/8/SE').sort(), ['7', '8', 'SE']);
  assert.deepEqual(modelGens('iPhone 6+/7+8+').sort(), ['6', '7', '8']);
  assert.deepEqual(modelGens('A16/A17'), [], 'non-iPhone models carry no generations');
});

const items = [
  'iPhone 11/XR', 'iPhone 18 Pro Max', 'iPhone 7/8/SE', 'iPhone 13/13 pro /14/16e/17e',
  'iPhone 12 mini', 'iPhone X/XS/11pro',
].map((model) => ({ category: 'Tempered glass', subcategory: 'Apple', model }));

test('models sort newest first', () => {
  assert.deepEqual(posModels(items, 'Tempered glass', 'Apple'), [
    'iPhone 18 Pro Max', 'iPhone 13/13 pro /14/16e/17e', 'iPhone 12 mini',
    'iPhone 11/XR', 'iPhone X/XS/11pro', 'iPhone 7/8/SE',
  ]);
});

test('generation buttons run newest to oldest, X between 11 and 8', () => {
  assert.deepEqual(posGenerations(items, 'Tempered glass', 'Apple'),
    ['18', '17', '16', '14', '13', '12', '11', 'X', '8', '7', 'SE']);
});

test('products stay hidden until a model is pressed', () => {
  assert.ok(js.includes('let activeModel = null'), 'no model pressed is its own state');
  assert.ok(js.includes('Pick a model above to see the products.'), 'prompt instead of tiles');
  assert.ok(js.includes('data-gen'), 'generation buttons exist');
});
