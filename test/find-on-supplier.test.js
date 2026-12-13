'use strict';
// Find on supplier (lot 17, 2026-12-12). Malek asked for a "Find on
// supplier" menu on the item page: MobileSentrix, MK Mobile and Wplus,
// each opening that supplier's search for the item, always by SKU
// (supplier SKU, then shop SKU; name only as a last resort — his rule,
// 2026-12-13). He also had the "Find on Parts4Cells" button removed
// from the item page; the Parts4Cells integration itself stays on
// elsewhere in the app. URL formats were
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

test('every supplier searches by SKU, name only as last resort', () => {
  const { SUPPLIER_SEARCH, supplierSearchUrl } = loadSupplierSearch();
  const item = { supplier: 'MobileSentrix', supplier_sku: '107183137199', sku: 'S24FE-OLED', name: 'OLED Assembly Galaxy S24 FE' };
  assert.equal(supplierSearchUrl(item, SUPPLIER_SEARCH[0]),
    'https://www.mobilesentrix.ca/catalogsearch/result/?q=107183137199');
  // Malek's rule (2026-12-13): SKU at every supplier, never the description.
  assert.equal(supplierSearchUrl(item, SUPPLIER_SEARCH[1]),
    'https://mkmobile.ca/?s=107183137199&post_type=product');
  const skuOnly = { supplier: '', supplier_sku: '', sku: 'TPU75-47169', name: 'Glitter case' };
  assert.ok(supplierSearchUrl(skuOnly, SUPPLIER_SEARCH[2]).includes('?s=TPU75-47169&'));
  const bare = { supplier: '', supplier_sku: '', sku: '', name: 'iPhone 13 case' };
  assert.equal(supplierSearchUrl(bare, SUPPLIER_SEARCH[0]),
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

test('item page wires the button and menu, no Parts4Cells button there', () => {
  const start = appJs.indexOf('async function pageItem');
  const pageItem = appJs.slice(start, appJs.indexOf('// ------------------------------------------------------------------ repair price list', start));
  assert.ok(pageItem.includes('Find on supplier ▾'), 'button label on item page');
  assert.ok(pageItem.includes('id="supmenu"'), 'menu element on item page');
  assert.ok(!pageItem.includes('Find on Parts4Cells'), 'Parts4Cells button removed from item page (Malek, 2026-12-13)');
  assert.ok(appCss.includes('.supmenu'), 'menu styles in app.css');
});
