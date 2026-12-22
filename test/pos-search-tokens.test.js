'use strict';
// Word-by-word search at the till (Malek, 2026-12-17, follow-up to
// lot 55). The server-side item search learned to match word by word,
// but the Point of Sale filters its already-loaded list in the browser
// with the old whole-phrase rule, so "lcd 15" still found nothing at
// the till. filterPosItems now applies the same rule as the server:
// the whole phrase against name/SKU/barcode/category/serials (as
// before), OR every typed word in the item's name, brand, model,
// color or storage. These tests fail without the change.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

function extractFunction(src, name) {
  const start = src.indexOf('async function ' + name);
  assert.notEqual(start, -1, name + ' missing from public/app.js');
  const open = src.indexOf('{', start);
  let depth = 0; let end = -1;
  for (let k = open; k < src.length; k++) {
    if (src[k] === '{') depth++;
    if (src[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end);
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
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end + 1);
}

// The picker's pure helpers live at module level right after pagePOS
// (shared with the Reception page's Browse mode); read the same slice
// the other POS source tests use.
const posJs = js.slice(js.indexOf('async function pagePOS'), js.indexOf('// ------------------------------------------------------------------ invoices'));
const { filterPosItems } = new Function('itemModels',
  extractBlockArrow(posJs, 'filterPosItems') + '\nreturn { filterPosItems };')(() => []);

const items = [
  { kind: 'part', name: 'LCD iPhone 15', sku: 'SCR-15', barcode: '', category: 'Parts', brand: '', model: '', color: '', storage: '', serials: [], stock: 2 },
  { kind: 'product', name: 'iPhone 15/15 pro 16/ Tempered Glass', sku: 'GLS-1', barcode: '', category: 'Case/Temper', brand: '', model: '', color: '', storage: '', serials: [], stock: 13 },
  { kind: 'product', name: 'Case A15', sku: 'CAS-1', barcode: '', category: 'Case/Temper', brand: '', model: 'A15', color: '', storage: '', serials: [], stock: 2 },
  { kind: 'product', name: 'iPhone XR/11 Tempered Glass', sku: 'SKUMXGJMX15E750', barcode: '', category: 'Case/Temper', brand: '', model: '11,XR', color: '', storage: '', serials: [], stock: 14 },
];
const found = (q) => filterPosItems(items, q, null, null, null).map((i) => i.name);

test('"lcd 15" finds the till screen, in any word order', () => {
  assert.deepEqual(found('lcd 15'), ['LCD iPhone 15']);
  assert.deepEqual(found('15 lcd'), ['LCD iPhone 15']);
});

test('"temper 15" finds the glass only — no cases, no SKU-digit accidents', () => {
  assert.deepEqual(found('temper 15'), ['iPhone 15/15 pro 16/ Tempered Glass']);
});

test('the old till searches still work: whole phrase, single word, full SKU', () => {
  assert.deepEqual(found('lcd iphone 15'), ['LCD iPhone 15']);
  assert.deepEqual(found('tempered'), ['iPhone 15/15 pro 16/ Tempered Glass', 'iPhone XR/11 Tempered Glass']);
  assert.deepEqual(found('SKUMXGJMX15E750'), ['iPhone XR/11 Tempered Glass']);
});
