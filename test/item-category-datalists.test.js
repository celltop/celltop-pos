'use strict';
// Item form Category / Subcategory lists (reworked 2026-12-15, closed
// dropdowns 2026-12-21). The fields are real <select> elements now —
// the existing values plus one "＋ Add new…" entry — instead of
// free-text inputs with suggestions, where a slip like 'APPLE' filed
// a second value next to 'Apple':
//  - Categories: the shop's cleaned set first, in the fixed order the
//    till shows, then any other category already in use. A new category
//    is created through "＋ Add new…" — it joins the list.
//  - Subcategories: only the chosen category's own list — its guided
//    values (brands for Cases / Tempered Glass / Phones / Parts, types
//    for Accessories, carriers for Recharge) plus the subcategories
//    already used inside that category — never all of them mixed.
//  - Server guard, on creation and on edit: a value that already
//    exists (trimmed, case-insensitive) reuses the existing spelling
//    instead of filing a near-duplicate — for the category, for the
//    subcategory inside its category, for the supplier, and (creation
//    only) for each model inside its category + subcategory. On an
//    edit the item's own row is excluded, so a spelling only this
//    item carries is never rewritten under it.
// These tests pull the helpers out of editItem in public/app.js and run
// them directly, plus static checks that the selects are wired up,
// plus HTTP checks of the guard. They fail if the lists, the
// filtering or the guard go missing.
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
  assert.notEqual(start, -1, name + ' missing from editItem in public/app.js');
  const end = src.indexOf(';', start);
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end + 1);
}

// Extract `const name = (...) => { ... };` — a block-bodied arrow function.
function extractBlockArrow(src, name) {
  const marker = 'const ' + name + ' = ';
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, name + ' missing from editItem in public/app.js');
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

const formJs = extractFunction(js, 'editItem');
const { itemCategories, itemSubcategories } = new Function(
  extractStatement(formJs, 'CATEGORY_ORDER') + '\n' + extractStatement(formJs, 'ITEM_SUBCATEGORIES') + '\n'
  + extractBlockArrow(formJs, 'itemCategories') + '\n' + extractBlockArrow(formJs, 'itemSubcategories')
  + '\nreturn { itemCategories, itemSubcategories };',
)();

const items = [
  { name: 'TG iPhone 13', category: 'Tempered Glass', subcategory: 'Apple' },
  { name: 'Case iPhone 13', category: 'Cases', subcategory: 'Apple' },
  { name: 'Case Galaxy', category: 'Cases', subcategory: 'samsung' },
  { name: 'Case LG', category: 'Cases', subcategory: 'LG' },
  { name: 'USB-C Cable', category: 'Accessories', subcategory: 'Cables' },
  { name: 'EarPods', category: 'Accessories', subcategory: 'ECOUTEURS' },
  { name: 'Topup', category: 'Recharge', subcategory: 'Chatr' },
  { name: 'Quick fix', category: 'Services', subcategory: 'Walk-in' },
  { name: 'Gadget', category: 'Gadgets', subcategory: 'Misc2' },
  { name: 'Loose screw', category: '', subcategory: '' },
  { name: 'Mystery part', category: '   ', subcategory: '   ' },
];

test('itemCategories: cleaned set first in its fixed order, extras after, trimmed, no empty', () => {
  assert.deepEqual(itemCategories(items), ['Cases', 'Tempered Glass', 'Accessories', 'Recharge', 'Services', 'Gadgets']);
  assert.deepEqual(itemCategories([]), []);
  assert.deepEqual(itemCategories([{ category: 'Cases' }]), ['Cases']);
  // Missing category field behaves like an empty one.
  assert.deepEqual(itemCategories([{ name: 'x' }, { category: 'Cases' }]), ['Cases']);
});

test('itemSubcategories: the chosen category\'s guided list plus what it already uses', () => {
  // Brands for Cases; the existing 'samsung' does not duplicate the
  // guided 'Samsung', and the extra brand in use (LG) appends after.
  assert.deepEqual(itemSubcategories(items, 'Cases'), ['Apple', 'Samsung', 'Google', 'Motorola', 'Autres', 'LG']);
  // Types for Accessories, the legacy extra in use appends after.
  assert.deepEqual(itemSubcategories(items, 'Accessories'), ['Cables', 'Chargers', 'Audio', 'Power Banks', 'Car Mounts', 'Misc', 'ECOUTEURS']);
  // Carriers for Lucky/Chatr (and for its legacy 'Recharge' spelling,
  // which keeps the same guided list).
  assert.deepEqual(itemSubcategories(items, 'Lucky/Chatr'), ['Lucky Mobile', 'Chatr']);
  assert.deepEqual(itemSubcategories(items, 'Recharge'), ['Lucky Mobile', 'Chatr']);
  // No guided list for Services or for a category created on the fly:
  // only what that category already uses.
  assert.deepEqual(itemSubcategories(items, 'Services'), ['Walk-in']);
  assert.deepEqual(itemSubcategories(items, 'Gadgets'), ['Misc2']);
  // A guided category with nothing in use yet still offers its list.
  assert.deepEqual(itemSubcategories(items, 'Phones'), ['Apple', 'Samsung', 'Google', 'Motorola', 'Autres']);
  assert.deepEqual(itemSubcategories([], 'Parts'), ['Apple', 'Samsung', 'Google', 'Motorola', 'Dell', 'Autres']);
});

test('itemSubcategories: no category chosen means no suggestions, never a mix of everything', () => {
  assert.deepEqual(itemSubcategories(items, ''), []);
  assert.deepEqual(itemSubcategories(items, 'Nope'), []);
});

test('item form: Category, Subcategory and Supplier are closed selects with an Add new entry', () => {
  // Real <select> elements: the existing values, plus "＋ Add new…" —
  // the free-text datalist inputs are gone, so nothing can be typed
  // into the fields themselves any more.
  assert.match(formJs, /<select name="category">\$\{optionsHtml\(itemCategories\(items\), i\?\.category\)\}<\/select>/);
  assert.match(formJs, /<select name="subcategory">\$\{optionsHtml\(itemSubcategories\(items, \(i\?\.category \|\| ''\)\.trim\(\)\), i\?\.subcategory\)\}<\/select>/);
  assert.match(formJs, /<select name="supplier">\$\{optionsHtml\(itemSuppliers\(items\), i\?\.supplier \?\? \(S\.p4c_enabled \? 'Parts4Cells' : ''\)\)\}<\/select>/);
  assert.doesNotMatch(formJs, /list="itemcats"/);
  assert.doesNotMatch(formJs, /list="itemsubcats"/);
  assert.doesNotMatch(formJs, /<datalist/);
  // The option lists are built by the optionsHtml helper: an empty
  // entry first, the values, "＋ Add new…" last.
  assert.match(formJs, /const optionsHtml = \(values, current\) => \{/);
  assert.match(formJs, /＋ Add new…/);
  // "＋ Add new…" goes through a prompt and restores the previous
  // choice when cancelled (growSelect).
  assert.match(formJs, /const growSelect = \(el, label, after\) => \{/);
  assert.match(formJs, /else el\.value = prev;/);
});

test('item form: changing the category rebuilds the subcategory dropdown', () => {
  assert.match(formJs, /growSelect\(cat, 'New category', \(\) => \{/);
  assert.match(formJs, /sub\.innerHTML = optionsHtml\(subs,/);
  assert.match(formJs, /growSelect\(sub, 'New subcategory \(brand\)', drawModels\);/);
  assert.match(formJs, /growSelect\(sup, 'New supplier'\);/);
});

test('item form: the form loads the items and the custom models before opening, like the POS does', () => {
  assert.match(formJs, /const items = await GET\('\/items\?limit=5000'\);/);
  assert.match(formJs, /let customModels = await GET\('\/custom-models'\)\.catch\(\(\) => \[\]\);/);
});

// ------------------------------------------------------------------ HTTP
// Runs against a fresh Node server by default, or against any running
// instance with TEST_URL (e.g. `npx wrangler dev` then
// `TEST_URL=http://localhost:8787 npm test`).
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-itemcats-test-'));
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

let loggedIn = false;
async function login() {
  if (loggedIn) return; // setup can only happen once; call() re-logs on 401
  loggedIn = true;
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

test('a brand-new category and subcategory can still be created', async () => {
  await login();
  const created = (await call('POST', '/api/items', { name: 'TG iPhone 15', category: 'Brand New Category', subcategory: 'Brand New Brand', price: 15, stock: 5 })).body;
  assert.equal(created.category, 'Brand New Category');
  assert.equal(created.subcategory, 'Brand New Brand');
  const again = (await call('GET', `/api/items/${created.id}`)).body;
  assert.equal(again.category, 'Brand New Category');
  assert.equal(again.subcategory, 'Brand New Brand');
  // Surrounding spaces are trimmed on creation.
  const padded = (await call('POST', '/api/items', { name: 'Padded', category: '  Gadgets  ', price: 1, stock: 1 })).body;
  assert.equal(padded.category, 'Gadgets');
  // Renaming on edit works the same way: a value nothing else uses
  // yet is filed exactly as sent.
  const updated = (await call('PUT', `/api/items/${created.id}`, { category: 'Another Category', subcategory: 'Another Brand' })).body;
  assert.equal(updated.category, 'Another Category');
  assert.equal(updated.subcategory, 'Another Brand');
});

test('creation guard: a case variant reuses the existing spelling (category, subcategory, model)', async () => {
  await login();
  const first = (await call('POST', '/api/items', { name: 'Case S21 FE', category: 'Cases', subcategory: 'Samsung', model: 's21 fe', price: 20, stock: 5 })).body;
  assert.equal(first.category, 'Case/Temper'); // 'Cases' merged into 'Case/Temper' (2026-12-15)
  assert.equal(first.subcategory, 'Samsung');
  assert.equal(first.model, 's21 fe'); // nothing existed yet: kept as typed
  // Same values, different case: no near-duplicates are filed — the
  // existing spellings win for all three fields.
  const variant = (await call('POST', '/api/items', { name: 'Case S21 FE bis', category: 'cases', subcategory: 'SAMSUNG', model: 'S21 FE', price: 20, stock: 5 })).body;
  assert.equal(variant.category, 'Case/Temper');
  assert.equal(variant.subcategory, 'Samsung');
  assert.equal(variant.model, 's21 fe');
  // The guard is scoped: the same subcategory word under another
  // category is that category's own value, untouched by the first one.
  const other = (await call('POST', '/api/items', { name: 'Screen S21 FE', category: 'Parts', subcategory: 'samsung', model: 'S21 FE', price: 90, stock: 2 })).body;
  assert.equal(other.subcategory, 'samsung'); // no 'Samsung' inside Parts yet
  assert.equal(other.model, 'S21 FE');
  // …but an edit is not rewritten onto a spelling only this item
  // itself carries: inside Parts, 'samsung' exists only on this item,
  // and the guard only reuses spellings another item already uses.
  const edited = (await call('PUT', `/api/items/${other.id}`, { subcategory: 'SAMSUNG' })).body;
  assert.equal(edited.subcategory, 'SAMSUNG');
});

test('guard: the supplier is canonicalized too, and edits reuse another item\u2019s spelling', async () => {
  await login();
  const first = (await call('POST', '/api/items', { name: 'Guard One', category: 'Phones', subcategory: 'Apple', supplier: 'Acme Parts', price: 10, stock: 1 })).body;
  assert.equal(first.category, 'Phones');
  assert.equal(first.subcategory, 'Apple');
  assert.equal(first.supplier, 'Acme Parts');
  // Creation: case variants of all three fields reuse the spellings
  // already in use — 'APPLE' can never be filed next to 'Apple'.
  const dupe = (await call('POST', '/api/items', { name: 'Guard Two', category: 'phones', subcategory: 'APPLE', supplier: 'ACME PARTS', price: 10, stock: 1 })).body;
  assert.equal(dupe.category, 'Phones');
  assert.equal(dupe.subcategory, 'Apple');
  assert.equal(dupe.supplier, 'Acme Parts');
  // Edit: the same reuse applies against the other items' spellings.
  const third = (await call('POST', '/api/items', { name: 'Guard Three', category: 'Phones', price: 10, stock: 1 })).body;
  const edited = (await call('PUT', `/api/items/${third.id}`, { subcategory: 'aPPLE', supplier: 'acme parts' })).body;
  assert.equal(edited.subcategory, 'Apple');
  assert.equal(edited.supplier, 'Acme Parts');
});
