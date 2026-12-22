'use strict';
// POS category cards (BATCH-LIST §10): the categories are derived from the
// items' existing `category` field — no category table or setting — and
// shown in the shop's fixed order (the cleaned set first, in the order the
// owner validated on 2026-12-15; anything created later appends at the end).
// Since 2026-12-15 the level-1 controls are visual cards (icon + name +
// count), the top-up category is 'Lucky/Chatr' (its pre-rename spelling
// 'Recharge' keeps the same slot), and Parts items never reach the till
// list at all — parts are used on repair tickets, not sold at the counter.
// The filtering logic lives inside pagePOS in public/app.js, so these tests
// pull the two pure helpers out of it and run them directly (same approach
// as the 80 mm receipt test in app.test.js), plus static checks that the
// button row is wired up. They fail if the helpers or the buttons are missing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// Extract a top-level `function name(...) { ... }` by brace counting.
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, name + ' missing from public/app.js');
  let depth = 0; let end = -1;
  for (let k = start; k < src.length; k++) {
    if (src[k] === '{') depth++;
    if (src[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end);
}

// Extract `const name = ...;` — a single statement ending at its semicolon.
function extractStatement(src, name) {
  const marker = 'const ' + name + ' = ';
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, name + ' missing from pagePOS in public/app.js');
  const end = src.indexOf(';', start);
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end + 1);
}

// Extract `const name = (...) => { ... };` — a block-bodied arrow function.
function extractBlockArrow(src, name) {
  const marker = 'const ' + name + ' = ';
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, name + ' missing from pagePOS in public/app.js');
  const open = src.indexOf('{', start);
  assert.notEqual(open, -1, 'could not find the body of ' + name);
  let depth = 0; let end = -1;
  for (let k = open; k < src.length; k++) {
    if (src[k] === '{') depth++;
    if (src[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end + 1); // trailing ';'
}

// The picker's pure helpers live at module level right after pagePOS
// (shared with the Reception page's Browse mode); read the same slice
// the other POS source tests use.
const posJs = js.slice(js.indexOf('async function pagePOS'), js.indexOf('// ------------------------------------------------------------------ invoices'));
const { posCategories, filterPosItems } = new Function(
  extractStatement(posJs, 'CATEGORY_ORDER') + '\n' + extractBlockArrow(posJs, 'posCategories') + '\n' + extractBlockArrow(posJs, 'filterPosItems') + '\nreturn { posCategories, filterPosItems };',
)();

const items = [
  { name: 'USB-C Cable', sku: 'CAB-1', barcode: '', category: 'Cables', price: 10 },
  { name: 'Lightning Cable', sku: 'CAB-2', barcode: '', category: 'Cables', price: 12 },
  { name: 'Tempered Glass iPhone 13', sku: 'TG-13', barcode: '', category: 'Tempered Glass', price: 15 },
  { name: 'iPhone 13 Case', sku: 'CASE-13', barcode: '', category: 'Cases', price: 20 },
  { name: 'Screen iPhone 13', sku: 'SCR-13', barcode: '', category: '  Téléphone  ', price: 120 },
  { name: 'Loose screw', sku: '', barcode: '', category: '', price: 1 },
  { name: 'Mystery part', sku: '', barcode: '', category: '   ', price: 2 },
];

test('posCategories: unique, no empty category, cleaned set first in its fixed order', () => {
  // The shop's cleaned categories come first in the validated order
  // (Cases before Tempered Glass); any other category in use appends
  // after them, alphabetical — a category created later never jumps the
  // queue.
  assert.deepEqual(posCategories(items), ['Cases', 'Tempered Glass', 'Cables', 'Téléphone']);
  assert.deepEqual(posCategories([]), []);
  // A single category still yields one button (the row is always rendered).
  assert.deepEqual(posCategories([{ category: 'Cables' }]), ['Cables']);
  // Missing category field behaves like an empty one.
  assert.deepEqual(posCategories([{ name: 'x' }, { category: 'Cables' }]), ['Cables']);
  // The full cleaned set renders in exactly the validated order,
  // whatever order the items arrive in. ('Parts' is not in the till's
  // order list — the page filters Parts items out before this runs —
  // so as a bare helper input it appends with the extras.)
  const full = ['Services', 'Parts', 'Recharge', 'Phones', 'Accessories', 'Tempered Glass', 'Cases'].map((category) => ({ category }));
  assert.deepEqual(posCategories(full), ['Cases', 'Tempered Glass', 'Accessories', 'Phones', 'Recharge', 'Services', 'Parts']);
  // The renamed top-up category takes the same slot as 'Recharge'.
  const renamed = ['Services', 'Lucky/Chatr', 'Phones', 'Accessories', 'Tempered Glass', 'Cases'].map((category) => ({ category }));
  assert.deepEqual(posCategories(renamed), ['Cases', 'Tempered Glass', 'Accessories', 'Phones', 'Lucky/Chatr', 'Services']);
  // The merged category leads: 'Case/Temper' (Cases + Tempered Glass,
  // merged 2026-12-15) is the first card at the till, ahead of the
  // pre-merge spellings if any item still carries one.
  const merged = ['Services', 'Cases', 'Case/Temper', 'Accessories'].map((category) => ({ category }));
  assert.deepEqual(posCategories(merged), ['Case/Temper', 'Cases', 'Accessories', 'Services']);
});

test('filterPosItems: "All" shows everything, category narrows it', () => {
  assert.deepEqual(filterPosItems(items, '', '').map((i) => i.name), items.map((i) => i.name));
  assert.deepEqual(filterPosItems(items, '', 'Cables').map((i) => i.name), ['USB-C Cable', 'Lightning Cable']);
  assert.deepEqual(filterPosItems(items, '', 'Cases').map((i) => i.name), ['iPhone 13 Case']);
});

test('filterPosItems: category combines with the text search', () => {
  assert.deepEqual(filterPosItems(items, 'iphone', 'Cables').map((i) => i.name), []);
  assert.deepEqual(filterPosItems(items, 'iphone', 'Cases').map((i) => i.name), ['iPhone 13 Case']);
  assert.deepEqual(filterPosItems(items, 'cable', 'Cables').map((i) => i.name), ['USB-C Cable', 'Lightning Cable']);
  // Text search alone is unchanged: it still matches name, sku and category.
  assert.deepEqual(filterPosItems(items, 'cables', '').map((i) => i.name), ['USB-C Cable', 'Lightning Cable']);
  assert.deepEqual(filterPosItems(items, 'CAB-2', '').map((i) => i.name), ['Lightning Cable']);
});

test('filterPosItems: items without a category only match "All"', () => {
  assert.deepEqual(filterPosItems(items, '', 'Cables').map((i) => i.name).includes('Loose screw'), false);
  assert.deepEqual(filterPosItems(items, '', 'Tempered Glass').map((i) => i.name).includes('Mystery part'), false);
  assert.ok(filterPosItems(items, '', '').some((i) => i.name === 'Loose screw'));
  assert.ok(filterPosItems(items, '', '').some((i) => i.name === 'Mystery part'));
  // …but a text search still finds them when "All" is active.
  assert.deepEqual(filterPosItems(items, 'screw', '').map((i) => i.name), ['Loose screw']);
});

test('pagePOS renders the category cards above the tiles', () => {
  // Card grid sits between the search input and the tiles, built from
  // every derived category — unconditionally, even with a single
  // category. Each card is icon + name + item count. There is no "All"
  // card (owner, 2026-12-15: it was never clicked); the level starts
  // straight at the categories.
  assert.match(posJs, /id="cats"/);
  assert.match(posJs, /\$\{categories\.map\(\(c\) => `<button class="pos-cat-card\$\{c === activeCategory \? ' sel' : ''\}" data-cat=/);
  assert.match(posJs, /<span class="pos-cat-name">\$\{esc\(c\)\}<\/span>/);
  assert.match(posJs, /<span class="pos-cat-icon">\$\{catIcon\(c\)\}<\/span>/);
  assert.match(posJs, /<span class="pos-cat-count">\$\{catCount\(c\)\}<\/span>/);
  // Parts items are filtered out of the till list before anything
  // renders: no Parts card, and no part can be searched or scanned in.
  assert.match(posJs, /const items = \(await GET\('\/items\?limit=5000'\)\)\.filter\(\(i\) => \(i\.category \|\| ''\)\.trim\(\) !== 'Parts'\);/);
  // Clicking a card selects its category, resets the subcategory (and
  // the model, via drawSubcats), marks it active and re-renders the rows
  // and the tiles.
  assert.match(posJs, /activeCategory = b\.dataset\.cat; activeSubcategory = null; drawCats\(\); drawSubcats\(\); tiles\(\);/);
  assert.match(posJs, /classList\.toggle\('sel', b\.dataset\.cat === activeCategory\)/);
  // The tile list goes through the combined filter, not the old search-only one.
  assert.match(posJs, /filterPosItems\(items, \$\('#q'\)\.value, activeCategory, activeSubcategory, activeModel || ''\)/);
  // Nothing is selected by default: no card is marked and no product
  // shows until a category is picked.
  assert.match(posJs, /let activeCategory = null;/);
});
