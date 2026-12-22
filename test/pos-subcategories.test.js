'use strict';
// POS subcategories (BATCH-LIST §10 extension): a category is a product
// type (Tempered Glass, Cables, Cases…), a subcategory is the brand
// (Apple, Samsung…). Both come only from the item's free-text fields —
// no category table or setting. When a category is selected in the POS,
// a second row of subcategory buttons appears, derived from that
// category's items; "All" at either level resets that level, and an item
// with no subcategory only shows under "All". The filtering logic lives
// inside pagePOS in public/app.js, so these tests pull the pure helpers
// out of it and run them directly (same approach as the 80 mm receipt
// test in app.test.js), plus static checks that the rows are wired up,
// plus an HTTP check that the field survives a round trip. They fail if
// the helpers, the buttons or the field are missing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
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
const { posSubcategories, filterPosItems } = new Function(
  extractStatement(posJs, 'posSubcategories') + '\n' + extractBlockArrow(posJs, 'filterPosItems') + '\nreturn { posSubcategories, filterPosItems };',
)();

const items = [
  { name: 'TG iPhone 13', sku: 'TG-13', barcode: '', category: 'Tempered Glass', subcategory: 'Apple', price: 15 },
  { name: 'TG iPhone 14', sku: 'TG-14', barcode: '', category: 'Tempered Glass', subcategory: 'Apple', price: 15 },
  { name: 'TG Galaxy S24', sku: 'TG-S24', barcode: '', category: 'Tempered Glass', subcategory: 'Samsung', price: 15 },
  { name: 'TG Pixel 8', sku: 'TG-P8', barcode: '', category: 'Tempered Glass', subcategory: '  Google  ', price: 15 },
  { name: 'TG generic', sku: 'TG-G', barcode: '', category: 'Tempered Glass', subcategory: '', price: 10 },
  { name: 'TG mystery', sku: 'TG-M', barcode: '', category: 'Tempered Glass', subcategory: '   ', price: 10 },
  { name: 'USB-C Cable', sku: 'CAB-1', barcode: '', category: 'Cables', subcategory: '', price: 10 },
  { name: 'Cable Apple', sku: 'CAB-A', barcode: '', category: 'Cables', subcategory: 'Apple', price: 12 },
  { name: 'Loose screw', sku: '', barcode: '', category: '', subcategory: '', price: 1 },
];

test('posSubcategories: scoped to the category, unique, sorted, no empty', () => {
  assert.deepEqual(posSubcategories(items, 'Tempered Glass'), ['Apple', 'Google', 'Samsung']);
  assert.deepEqual(posSubcategories(items, 'Cables'), ['Apple']);
  assert.deepEqual(posSubcategories(items, ''), []);
  assert.deepEqual(posSubcategories(items, 'Nope'), []);
  assert.deepEqual(posSubcategories([], 'Tempered Glass'), []);
  // Missing subcategory field behaves like an empty one.
  assert.deepEqual(posSubcategories([{ category: 'Tempered Glass' }], 'Tempered Glass'), []);
  assert.deepEqual(posSubcategories([{ category: 'Tempered Glass', subcategory: 'Apple' }], 'Tempered Glass'), ['Apple']);
});

test('filterPosItems: subcategory narrows within its category', () => {
  assert.deepEqual(filterPosItems(items, '', 'Tempered Glass', 'Apple').map((i) => i.name), ['TG iPhone 13', 'TG iPhone 14']);
  assert.deepEqual(filterPosItems(items, '', 'Tempered Glass', 'Samsung').map((i) => i.name), ['TG Galaxy S24']);
  // The same subcategory name under another category matches only there.
  assert.deepEqual(filterPosItems(items, '', 'Cables', 'Apple').map((i) => i.name), ['Cable Apple']);
  // "All" at the subcategory level shows the whole category.
  assert.deepEqual(filterPosItems(items, '', 'Tempered Glass', '').map((i) => i.name),
    ['TG iPhone 13', 'TG iPhone 14', 'TG Galaxy S24', 'TG Pixel 8', 'TG generic', 'TG mystery']);
  // "All" at both levels shows everything.
  assert.deepEqual(filterPosItems(items, '', '', '').map((i) => i.name), items.map((i) => i.name));
  // Old three-argument calls still work (category only, no subcategory).
  assert.deepEqual(filterPosItems(items, '', 'Cables').map((i) => i.name), ['USB-C Cable', 'Cable Apple']);
});

test('filterPosItems: items without a subcategory only match "All"', () => {
  const apple = filterPosItems(items, '', 'Tempered Glass', 'Apple').map((i) => i.name);
  assert.equal(apple.includes('TG generic'), false);
  assert.equal(apple.includes('TG mystery'), false);
  assert.ok(filterPosItems(items, '', 'Tempered Glass', '').some((i) => i.name === 'TG generic'));
  assert.ok(filterPosItems(items, '', 'Tempered Glass', '').some((i) => i.name === 'TG mystery'));
});

test('filterPosItems: subcategory combines with the text search', () => {
  assert.deepEqual(filterPosItems(items, 'iphone', 'Tempered Glass', 'Apple').map((i) => i.name), ['TG iPhone 13', 'TG iPhone 14']);
  assert.deepEqual(filterPosItems(items, 'galaxy', 'Tempered Glass', 'Apple').map((i) => i.name), []);
  assert.deepEqual(filterPosItems(items, 'tg', 'Tempered Glass', 'Samsung').map((i) => i.name), ['TG Galaxy S24']);
});

test('pagePOS renders the subcategory row under the category row', () => {
  // Second level, empty until a category is selected: the entries are
  // derived from that category's items, "All" first — brand cards with
  // the official logos for the brand-led categories, plain pills for
  // the others (Accessories types, Lucky/Chatr carriers, Services).
  assert.match(posJs, /id="subcats"/);
  assert.match(posJs, /activeCategory \? posSubcategories\(items, activeCategory\) : \[\]/);
  assert.match(posJs, /\['', \.\.\.subs\]\.map\(\(s\) => `<button class="pos-brand-card\$\{s === activeSubcategory \? ' sel' : ''\}" data-sub=/);
  assert.match(posJs, /\['', \.\.\.subs\]\.map\(\(s\) => `<button class="pos-pill\$\{s === activeSubcategory \? ' sel' : ''\}" data-sub=/);
  assert.match(posJs, />\$\{s \? esc\(s\) : 'All'\}<\/button>/);
  // The row is drawn on load (empty: no category selected yet).
  assert.match(posJs, /showCust\(customer\); drawSubcats\(\); tiles\(\); draw\(\);/);
  // Clicking a subcategory selects it, marks it active and re-renders.
  assert.match(posJs, /activeSubcategory = b\.dataset\.sub; drawSubcats\(\); tiles\(\);/);
  // Switching category resets the subcategory and rebuilds both rows.
  assert.match(posJs, /activeCategory = b\.dataset\.cat; activeSubcategory = null; drawCats\(\); drawSubcats\(\); tiles\(\);/);
  // "All" is active by default at both levels.
  assert.match(posJs, /let activeCategory = null;/);
  assert.match(posJs, /let activeSubcategory = null;/);
  // The tile list goes through the combined filter (model level added later).
  assert.match(posJs, /filterPosItems\(items, \$\('#q'\)\.value, activeCategory, activeSubcategory, activeModel || ''\)/);
});

test('item form and details show the subcategory field', () => {
  // The fields are closed dropdowns now (item-category-datalists.test.js):
  // real selects of the existing values, plus an "＋ Add new…" entry.
  assert.match(js, /<select name="category">\$\{optionsHtml\(itemCategories\(items\), i\?\.category\)\}<\/select>/);
  assert.match(js, /<select name="subcategory">\$\{optionsHtml\(itemSubcategories\(items, \(i\?\.category \|\| ''\)\.trim\(\)\), i\?\.subcategory\)\}<\/select>/);
  assert.match(js, /Subcategory<\/td><td>\$\{esc\(i\.subcategory\)\}<\/td>/);
});

test('migration appends the subcategory column at the end', () => {
  const db = fs.readFileSync(path.join(__dirname, '..', 'src', 'db.js'), 'utf8');
  assert.match(db, /ALTER TABLE items ADD COLUMN subcategory TEXT DEFAULT '';/);
  // Appended after the ticket-items tax_inclusive migration, never
  // inserted before an older one.
  assert.ok(db.indexOf('ALTER TABLE items ADD COLUMN subcategory') > db.indexOf('ALTER TABLE ticket_items ADD COLUMN tax_inclusive'), 'subcategory migration must be appended after the ticket-items one');
});

// ------------------------------------------------------------------ HTTP
// Runs against a fresh Node server by default, or against any running
// instance with TEST_URL (e.g. `npx wrangler dev` then
// `TEST_URL=http://localhost:8787 npm test`).
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-subcat-test-'));
const app = process.env.TEST_URL ? null : require('../server');

let base; let server; let cookie = '';
const call = async (method, url, body, headers = {}, _retried = false) => {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const res = { status: r.status, body: await r.json() };
  // Another test file signs the shared owner out mid-run (app.test.js
  // calls POST /logout, which bumps session_version and kills every
  // session of that user): sign in again and retry the call once.
  if (res.status === 401 && !_retried && !url.endsWith('/api/login') && !url.endsWith('/api/setup')) {
    const l = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD }, {}, true);
    if (l.status === 200) return call(method, url, body, headers, true);
  }
  return res;
};

const EMAIL = 'o@x.com'; const PASSWORD = 'password123'; // same as app.test.js

test.before(async () => {
  if (!app) { base = process.env.TEST_URL.replace(/\/$/, ''); return; }
  server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server?.close());

async function login() {
  if (app) {
    const s = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
    assert.equal(s.status, 200, JSON.stringify(s.body));
  } else {
    // Shared instance: another test file may still be setting it up, so
    // wait for setup to finish instead of racing it — and never attempt
    // a second setup while the other file asserts its own succeeds.
    for (let i = 0; i < 120; i++) {
      const st = await call('GET', '/api/status');
      if (st.body.setup_required === false) break;
      if (i === 119) {
        const s = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
        assert.equal(s.status, 200, JSON.stringify(s.body));
        break;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  const r = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
}

test('items keep their subcategory over HTTP, create and update', async () => {
  await login();
  const created = (await call('POST', '/api/items', { name: 'TG iPhone 13', category: 'Tempered Glass', subcategory: 'Apple', price: 15, stock: 5 })).body;
  assert.equal(created.subcategory, 'Apple');
  assert.equal(created.category, 'Case/Temper'); // 'Tempered Glass' merged into 'Case/Temper' (2026-12-15)
  const again = (await call('GET', `/api/items/${created.id}`)).body;
  assert.equal(again.subcategory, 'Apple');
  // The subcategory is editable like the category, and searchable via
  // the item list the POS loads.
  const updated = (await call('PUT', `/api/items/${created.id}`, { subcategory: 'Samsung' })).body;
  assert.equal(updated.subcategory, 'Samsung');
  const list = (await call('GET', '/api/items?q=TG%20iPhone')).body;
  assert.ok(list.some((i) => i.id === created.id && i.subcategory === 'Samsung'));
  // An item saved without a subcategory defaults to empty, like the
  // category field.
  const plain = (await call('POST', '/api/items', { name: 'Loose screw', category: 'Cables', price: 1, stock: 5 })).body;
  assert.equal(plain.subcategory, '');
});
