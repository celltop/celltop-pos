'use strict';
// Item form category/subcategory dropdowns: when creating or editing an
// item, Category and Subcategory are dropdowns listing the values already
// used on other items — but free typing stays possible (datalist, not a
// closed select), so typing a value that doesn't exist yet creates it on
// save, exactly as the free-text fields did before. The subcategory list
// follows the category chosen in the form (all subcategories when the
// category field is empty). The derivation is the same as the POS
// (pagePOS): distinct non-empty trimmed values, sorted. These tests pull
// the helpers out of editItem in public/app.js and run them directly
// (same approach as the POS category tests), plus static checks that the
// datalists are wired up, plus an HTTP check that a brand-new typed
// value is saved. They fail if the datalists, the refresh or the free
// typing are missing.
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

const formJs = extractFunction(js, 'editItem');
const { itemCategories, itemSubcategories } = new Function(
  extractStatement(formJs, 'itemCategories') + '\n' + extractStatement(formJs, 'itemSubcategories') + '\nreturn { itemCategories, itemSubcategories };',
)();

const items = [
  { name: 'TG iPhone 13', category: 'Tempered Glass', subcategory: 'Apple' },
  { name: 'TG iPhone 14', category: 'Tempered Glass', subcategory: 'Apple' },
  { name: 'TG Galaxy S24', category: 'Tempered Glass', subcategory: 'Samsung' },
  { name: 'TG Pixel 8', category: 'Tempered Glass', subcategory: '  Google  ' },
  { name: 'TG generic', category: 'Tempered Glass', subcategory: '' },
  { name: 'USB-C Cable', category: 'Cables', subcategory: '' },
  { name: 'Cable Apple', category: 'Cables', subcategory: 'Apple' },
  { name: 'Screen iPhone 13', category: '  Téléphone  ', subcategory: '' },
  { name: 'Loose screw', category: '', subcategory: '' },
  { name: 'Mystery part', category: '   ', subcategory: '   ' },
];

test('itemCategories: unique, sorted, trimmed, no empty category', () => {
  assert.deepEqual(itemCategories(items), ['Cables', 'Téléphone', 'Tempered Glass']);
  assert.deepEqual(itemCategories([]), []);
  assert.deepEqual(itemCategories([{ category: 'Cables' }]), ['Cables']);
  // Missing category field behaves like an empty one.
  assert.deepEqual(itemCategories([{ name: 'x' }, { category: 'Cables' }]), ['Cables']);
});

test('itemSubcategories: scoped to the chosen category', () => {
  assert.deepEqual(itemSubcategories(items, 'Tempered Glass'), ['Apple', 'Google', 'Samsung']);
  assert.deepEqual(itemSubcategories(items, 'Cables'), ['Apple']);
  assert.deepEqual(itemSubcategories(items, 'Nope'), []);
  assert.deepEqual(itemSubcategories([], 'Tempered Glass'), []);
  // Missing subcategory field behaves like an empty one.
  assert.deepEqual(itemSubcategories([{ category: 'Tempered Glass' }], 'Tempered Glass'), []);
  assert.deepEqual(itemSubcategories([{ category: 'Tempered Glass', subcategory: 'Apple' }], 'Tempered Glass'), ['Apple']);
});

test('itemSubcategories: no category chosen means all subcategories', () => {
  // Unlike the POS (where an empty category shows no subcategory row),
  // the form suggests every existing subcategory until a category is
  // picked, so the owner can reuse a brand across categories.
  assert.deepEqual(itemSubcategories(items, ''), ['Apple', 'Google', 'Samsung']);
});

test('item form: Category and Subcategory are datalist inputs, not closed selects', () => {
  // Still <input> elements (free typing), pointed at datalists.
  assert.match(formJs, /inp\('category', i\?\.category, 'list="itemcats"'\)/);
  assert.match(formJs, /inp\('subcategory', i\?\.subcategory, 'list="itemsubcats"'\)/);
  assert.doesNotMatch(formJs, /sel\('category'/);
  assert.doesNotMatch(formJs, /sel\('subcategory'/);
  // The datalists are built from the existing items, with the same
  // derivation as the POS.
  assert.match(formJs, /<datalist id="itemcats">\$\{itemCategories\(items\)\.map\(\(c\) => `<option value="\$\{esc\(c\)\}">`\)\.join\(''\)\}<\/datalist>/);
  assert.match(formJs, /<datalist id="itemsubcats">\$\{itemSubcategories\(items, \(i\?\.category \|\| ''\)\.trim\(\)\)\.map\(\(s\) => `<option value="\$\{esc\(s\)\}">`\)\.join\(''\)\}<\/datalist>/);
});

test('item form: changing the category refreshes the subcategory list', () => {
  // Typing or picking a category rebuilds the subcategory datalist from
  // that category's items (all of them when the field is emptied).
  assert.match(formJs, /\$\('#itemsubcats', m\)\.innerHTML = itemSubcategories\(items, cat\.value\.trim\(\)\)\.map\(\(s\) => `<option value="\$\{esc\(s\)\}">`\)\.join\(''\);/);
  assert.match(formJs, /cat\.oninput = \(\) => \{/);
});

test('item form: the dropdown values come from the existing items', () => {
  // editItem loads the items before opening the form, like the POS does.
  assert.match(formJs, /const items = await GET\('\/items'\);/);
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

test('typing a brand-new category and subcategory saves them', async () => {
  await login();
  // A value that exists nowhere yet — typed straight into the field,
  // exactly what the datalist allows and a closed select would block.
  const created = (await call('POST', '/api/items', { name: 'TG iPhone 15', category: 'Brand New Category', subcategory: 'Brand New Brand', price: 15, stock: 5 })).body;
  assert.equal(created.category, 'Brand New Category');
  assert.equal(created.subcategory, 'Brand New Brand');
  const again = (await call('GET', `/api/items/${created.id}`)).body;
  assert.equal(again.category, 'Brand New Category');
  assert.equal(again.subcategory, 'Brand New Brand');
  // Renaming to yet another new value on edit works the same way.
  const updated = (await call('PUT', `/api/items/${created.id}`, { category: 'Another Category', subcategory: 'Another Brand' })).body;
  assert.equal(updated.category, 'Another Category');
  assert.equal(updated.subcategory, 'Another Brand');
});
