'use strict';
// POS multi-model items: the model field holds every model an item
// fits, comma-separated ("13,14,16,17", "11,XR"). Each value is its own
// model button, newest first, and the item shows under every one of
// them. Products stay hidden until a model (or All) is pressed; a typed
// search still shows matches immediately. Item names are untouched —
// they keep the full compatibility text.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

function extractStatement(src, name) {
  const marker = 'const ' + name + ' = ';
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, name + ' missing from pagePOS in public/app.js');
  const end = src.indexOf(';', start);
  return src.slice(start, end + 1);
}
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
  return src.slice(start, end + 1);
}

const posJs = js.slice(js.indexOf('async function pagePOS'));
const helpers = [
  extractStatement(posJs, 'itemModels'),
  extractStatement(posJs, 'genValue'),
  extractStatement(posJs, 'modelCompare'),
  extractStatement(posJs, 'posModels'),
  extractBlockArrow(posJs, 'filterPosItems'),
].join('\n');
const { itemModels, posModels, filterPosItems } = eval(helpers + '\n({ itemModels, posModels, filterPosItems })');

const items = [
  { name: 'iPhone XR/11 Tempered Glass', category: 'Tempered glass', subcategory: 'Apple', model: '11,XR', kind: 'product', stock: 14 },
  { name: 'iPhone 13/13p/14/16e/17e Tempered Glass', category: 'Tempered glass', subcategory: 'Apple', model: '13,14,16,17', kind: 'product', stock: 25 },
  { name: 'iPhone 7/8/SE Tempered Glass', category: 'Tempered glass', subcategory: 'Apple', model: '7,8,SE', kind: 'product', stock: 12 },
];

test('model field splits into one value per fitted model', () => {
  assert.deepEqual(itemModels(items[0]), ['11', 'XR']);
  assert.deepEqual(itemModels(items[1]), ['13', '14', '16', '17']);
  assert.deepEqual(itemModels({ model: '' }), []);
});

test('model buttons run newest first, XR with the 10s, SE last', () => {
  assert.deepEqual(posModels(items, 'Tempered glass', 'Apple'),
    ['17', '16', '14', '13', '11', 'XR', '8', '7', 'SE']);
});

test('a grouped item shows under each of its models', () => {
  const names = (model) => filterPosItems(items, '', 'Tempered glass', 'Apple', model).map((i) => i.name);
  assert.deepEqual(names('11'), ['iPhone XR/11 Tempered Glass']);
  assert.deepEqual(names('XR'), ['iPhone XR/11 Tempered Glass']);
  assert.deepEqual(names('16'), ['iPhone 13/13p/14/16e/17e Tempered Glass']);
  assert.deepEqual(names('15'), []);
});

test('products stay hidden until a model is pressed', () => {
  assert.ok(js.includes('let activeModel = null'), 'no model pressed is its own state');
  assert.ok(js.includes('Pick a model above to see the products.'), 'prompt instead of tiles');
  assert.ok(!js.includes('data-gen'), 'no separate generation row');
});
