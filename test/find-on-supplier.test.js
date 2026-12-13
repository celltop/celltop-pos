'use strict';
// Find on supplier (lot 17, 2026-12-12). Malek asked for a "Find on
// supplier" menu next to the Parts4Cells button on the item page:
// MobileSentrix, MK Mobile and Wplus, each opening that supplier's
// search for the item. The supplier SKU is used only at the supplier
// it came from; other suppliers get a name search. URL formats were
// verified live on 2026-12-12 (MobileSentrix SKU search returned the
// exact product; Wplus search URL captured from its own search box;
// MK Mobile is WooCommerce). This test fails without the change:
// SUPPLIER_SEARCH does not exist in app.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const appCss = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.css'), 'utf8');

function loadSupplierSearch() {
  const start = appJs.indexOf('const SUPPLIER_SEARCH');
  const end = appJs.indexOf('async function pageItem');
  assert.ok(start >= 0 && end > start, 'SUPPLIER_SEARCH block exists in app.js');
  return new Function(`${appJs.slice(start, end)}\nreturn { SUPPLIER_SEARCH, supplierSearchUrl };`)();
}

test('menu lists MobileSentrix, MK Mobile and Wplus', () => {
  const { SUPPLIER_SEARCH } = loadSupplierSearch();
  assert.deepEqual(SUPPLIER_SEARCH.map((s) => s.name), ['MobileSentrix', 'MK Mobile', 'Wplus']);
});

test('own supplier searches by supplier SKU', () => {
  const { SUPPLIER_SEARCH, supplierSearchUrl } = loadSupplierSearch();
  const item = { supplier: 'MobileSentrix', supplier_sku: '107183137199', name: 'OLED Assembly Galaxy S24 FE' };
  assert.equal(supplierSearchUrl(item, SUPPLIER_SEARCH[0]),
    'https://www.mobilesentrix.ca/catalogsearch/result/?q=107183137199');
  const mk = { supplier: 'mkmobile', supplier_sku: 'LTSAM-10195', name: 'Pixel screen' };
  assert.equal(supplierSearchUrl(mk, SUPPLIER_SEARCH[1]),
    'https://mkmobile.ca/?s=LTSAM-10195&post_type=product');
});

test('another supplier searches by item name, not the foreign SKU', () => {
  const { SUPPLIER_SEARCH, supplierSearchUrl } = loadSupplierSearch();
  const item = { supplier: 'MobileSentrix', supplier_sku: '107183137199', name: 'OLED Assembly Galaxy S24 FE' };
  assert.equal(supplierSearchUrl(item, SUPPLIER_SEARCH[1]),
    'https://mkmobile.ca/?s=OLED%20Assembly%20Galaxy%20S24%20FE&post_type=product');
  const noSupplier = { supplier: '', supplier_sku: 'ABC123', name: 'iPhone 13 case' };
  assert.equal(supplierSearchUrl(noSupplier, SUPPLIER_SEARCH[0]),
    'https://www.mobilesentrix.ca/catalogsearch/result/?q=iPhone%2013%20case');
});

test('Wplus URL matches the format its own search box produces', () => {
  const { SUPPLIER_SEARCH, supplierSearchUrl } = loadSupplierSearch();
  const item = { supplier: 'WPlus', supplier_sku: 'TPU75-47169', name: 'Glitter case' };
  const url = supplierSearchUrl(item, SUPPLIER_SEARCH[2]);
  assert.ok(url.startsWith('https://wplus.ca/products/search/?s=TPU75-47169&activeFilters='), url);
  const filters = JSON.parse(decodeURIComponent(decodeURIComponent(url.split('activeFilters=')[1])));
  assert.equal(filters.listBy, 'SEARCH');
  assert.equal(filters.value, 'TPU75-47169');
  assert.deepEqual(filters.searchTerms, ['TPU75-47169']);
  const byName = supplierSearchUrl({ supplier: '', supplier_sku: '', name: 'iPhone 13 case' }, SUPPLIER_SEARCH[2]);
  assert.ok(byName.includes('?s=iPhone+13+case&'), byName);
  const f2 = JSON.parse(decodeURIComponent(decodeURIComponent(byName.split('activeFilters=')[1])));
  assert.deepEqual(f2.searchTerms, ['iPhone', '13', 'case']);
});

test('item page wires the button and menu, Parts4Cells button untouched', () => {
  assert.ok(appJs.includes('Find on supplier ▾'), 'button label in app.js');
  assert.ok(appJs.includes('id="supmenu"'), 'menu element in app.js');
  assert.ok(appJs.includes('Find on Parts4Cells ↗'), 'Parts4Cells button still there');
  assert.ok(appCss.includes('.supmenu'), 'menu styles in app.css');
});
