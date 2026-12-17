'use strict';
// Item form Category / Subcategory lists (reworked 2026-12-15). The two
// fields keep the pick-from-a-list gesture (datalist inputs, free typing
// still possible), but the lists are no longer whatever free text
// accumulated on the items:
//  - Categories: the shop's cleaned set first, in the fixed order the
//    till shows, then any other category already in use. A new category
//    can still be created by typing it — it joins the list.
//  - Subcategories: only the chosen category's own list — its guided
//    values (brands for Cases / Tempered Glass / Phones / Parts, types
//    for Accessories, carriers for Recharge) plus the subcategories
//    already used inside that category — never all of them mixed.
//  - Server guard on creation: a value that already exists (trimmed,
//    case-insensitive) reuses the existing spelling instead of filing a
//    near-duplicate — for the category, for the subcategory inside its
//    category, and for each model inside its category + subcategory.
//    Edits are never rewritten.
// These tests pull the helpers out of editItem in public/app.js and run
// them directly, plus static checks that the datalists are wired up,
// plus HTTP checks of the creation guard. They fail if the lists, the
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

test('item form: Category and Subcategory are datalist inputs, not closed selects', () => {
  // Still <input> elements (pick from the list, or type), pointed at datalists.
  assert.match(formJs, /inp\('category', i\?\.category, 'list="itemcats"'\)/);
  assert.match(formJs, /inp\('subcategory', i\?\.subcategory, 'list="itemsubcats"'\)/);
  assert.doesNotMatch(formJs, /sel\('category'/);
  assert.doesNotMatch(formJs, /sel\('subcategory'/);
  // The datalists are built from the two helpers above.
  assert.match(formJs, /<datalist id="itemcats">\$\{itemCategories\(items\)\.map\(\(c\) => `<option value="\$\{esc\(c\)\}">`\)\.join\(''\)\}<\/datalist>/);
  assert.match(formJs, /<datalist id="itemsubcats">\$\{itemSubcategories\(items, \(i\?\.category \|\| ''\)\.trim\(\)\)\.map\(\(s\) => `<option value="\$\{esc\(s\)\}">`\)\.join\(''\)\}<\/datalist>/);
});

test('item form: changing the category refreshes the subcategory list', () => {
  assert.match(formJs, /\$\('#itemsubcats', m\)\.innerHTML = itemSubcategories\(items, cat\.value\.trim\(\)\)\.map\(\(s\) => `<option value="\$\{esc\(s\)\}">`\)\.join\(''\);/);
  assert.match(formJs, /cat\.oninput = \(\) => \{/);
});

test('item form: the form loads the items before opening, like the POS does', () => {
  assert.match(formJs, /const items = await GET\('\/items\?limit=5000'\);/);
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

test('a brand-new category and subcategory can still be created by typing them', async () => {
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
  // Renaming on edit works the same way (edits are never rewritten).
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
  // …and an edit is not rewritten by the guard either.
  const edited = (await call('PUT', `/api/items/${other.id}`, { subcategory: 'SAMSUNG' })).body;
  assert.equal(edited.subcategory, 'SAMSUNG');
});
