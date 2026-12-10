'use strict';
// Inventory grouped by category (lot 7, 2026-12-10). Malek asked why the
// Inventory tab did not show items grouped by category: the list was
// ordered by name only (ORDER BY name), with the category as a plain
// column and no category filter. Now the list is grouped by category
// (server order), with a header row per group, and a Category dropdown
// next to the kind filter. These tests pull the pieces out of
// pageInventory in public/app.js and check them directly (same approach
// as the POS category tests), plus static checks that the dropdown and
// the header are wired up. They fail if the grouping or the filter is
// missing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// Extract a top-level `async function name(...) { ... }` by brace counting.
function extractFunction(src, name) {
  const start = src.indexOf('async function ' + name + '(');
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
  assert.notEqual(start, -1, name + ' missing from pageInventory in public/app.js');
  const end = src.indexOf(';', start);
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end + 1);
}

const invJs = extractFunction(js, 'pageInventory');
const { invCategories } = new Function(
  extractStatement(invJs, 'invCategories') + '\nreturn { invCategories };',
)();

const items = [
  { name: 'USB-C Cable', category: 'Cables' },
  { name: 'Lightning Cable', category: 'Cables' },
  { name: 'Tempered Glass iPhone 13', category: 'Tempered Glass' },
  { name: 'iPhone 13 Case', category: 'Cases' },
  { name: 'Screen iPhone 13', category: '  Téléphone  ' },
  { name: 'Loose screw', category: '' },
  { name: 'Mystery part', category: '   ' },
];

test('invCategories: unique, trimmed, sorted, no empty category', () => {
  assert.deepEqual(invCategories(items), ['Cables', 'Cases', 'Téléphone', 'Tempered Glass']);
  assert.deepEqual(invCategories([]), []);
  assert.deepEqual(invCategories([{ category: 'Cables' }]), ['Cables']);
  assert.deepEqual(invCategories([{ name: 'x' }, { category: 'Cables' }]), ['Cables']);
});

test('pageInventory renders a Category filter next to the kind filter', () => {
  // The dropdown sits in the same filter row as the search box and the
  // kind select, and starts with "All categories".
  assert.match(invJs, /sel\('category', \[\['', 'All categories'\]\], ''\)/);
  // Options come from the items themselves (fetched once, so the dropdown
  // does not shrink when a filter is applied), via the same derivation.
  assert.match(invJs, /const cats = await GET\('\/items\?limit=200'\);/);
  assert.match(invJs, /invCategories\(cats\)\.map\(\(c\) => \[c, c\]\)/);
  // Changing it reloads the list.
  assert.match(invJs, /catSel\.onchange = load;/);
});

test('pageInventory sends the category to the server and groups the rows', () => {
  // The list request carries the selected category.
  assert.match(invJs, /category: catSel\.value/);
  // A header row opens each group; items with no category file under
  // "Sans catégorie". The header is not clickable (no "click" class).
  assert.match(invJs, /<tr class="group"><td colspan="6">\$\{esc\(cat \|\| 'Sans catégorie'\)\}<\/td><\/tr>/);
  // The header only appears when the category changes between rows.
  assert.match(invJs, /const head = cat === lastCat \? '' : /);
  // The group header has its own style, distinct from the data rows.
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.css'), 'utf8');
  assert.match(css, /tr\.group td \{[^}]*font-weight:\s*700/);
});
