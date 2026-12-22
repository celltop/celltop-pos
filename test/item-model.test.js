'use strict';
// Third level on items (BATCH-LIST §16): category → subcategory (brand)
// → model. Cases → Apple → iPhone 12, iPhone 15, and the same for any
// other category (Tempered Glass → Apple → iPhone 15). The POS gains a
// third row of model buttons under the subcategory row, derived from
// the items themselves — unchanged. The item form's models, on the
// other hand, no longer come from the items' accumulated free text
// (reworked 2026-12-15): they are the canonical catalog models for the
// chosen brand plus the shop's own custom models (2026-12-21), in the
// form the category files them in — full names for Phones / Parts,
// short forms for Cases / Tempered Glass. The form adds a model from
// a dropdown; a model the catalog does not know is saved on the
// server as a custom model. These tests pull the pure helpers out
// of pagePOS and editItem in public/app.js and run them directly (same
// approach as the POS subcategory tests), plus static checks that the
// rows and fields are wired up, plus an HTTP check that the field
// survives a round trip. They fail if the helpers, the buttons or the
// field are missing.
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
  assert.notEqual(start, -1, name + ' missing from public/app.js');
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
const { posModels, filterPosItems } = new Function(
  extractStatement(posJs, 'itemModels') + '\n' + extractStatement(posJs, 'genValue') + '\n'
  + extractStatement(posJs, 'modelCompare') + '\n'
  + extractStatement(posJs, 'posModels') + '\n' + extractBlockArrow(posJs, 'filterPosItems') + '\nreturn { posModels, filterPosItems };',
)();
const formJs = extractFunction(js, 'editItem');
const { itemModels } = new Function(
  extractStatement(js, 'MODEL_CATALOG') + '\n' + extractBlockArrow(js, 'modelShortForm') + '\n'
  + extractBlockArrow(formJs, 'itemModels') + '\nreturn { itemModels };',
)();

const items = [
  { name: 'Case iPhone 12', category: 'Cases', subcategory: 'Apple', model: 'iPhone 12', price: 20 },
  { name: 'Case iPhone 15', category: 'Cases', subcategory: 'Apple', model: 'iPhone 15', price: 20 },
  { name: 'Case iPhone 15 Pro', category: 'Cases', subcategory: 'Apple', model: 'iPhone 15', price: 25 },
  { name: 'Case Galaxy S24', category: 'Cases', subcategory: 'Samsung', model: 'Galaxy S24', price: 20 },
  { name: 'Case Pixel 8', category: 'Cases', subcategory: '  Google  ', model: 'Pixel 8', price: 20 },
  { name: 'Case generic', category: 'Cases', subcategory: 'Apple', model: '', price: 10 },
  { name: 'Case mystery', category: 'Cases', subcategory: 'Apple', model: '   ', price: 10 },
  { name: 'TG iPhone 15', category: 'Tempered Glass', subcategory: 'Apple', model: 'iPhone 15', price: 15 },
  { name: 'TG Galaxy S24', category: 'Tempered Glass', subcategory: 'Samsung', model: 'Galaxy S24', price: 15 },
  { name: 'Cable USB-C', category: 'Cables', subcategory: '', model: '', price: 10 },
  { name: 'Loose screw', category: '', subcategory: '', model: '', price: 1 },
];

test('posModels: scoped to the category and subcategory, unique, newest first, no empty', () => {
  assert.deepEqual(posModels(items, 'Cases', 'Apple'), ['iPhone 15', 'iPhone 12']);
  assert.deepEqual(posModels(items, 'Cases', 'Samsung'), ['Galaxy S24']);
  assert.deepEqual(posModels(items, 'Tempered Glass', 'Apple'), ['iPhone 15']);
  assert.deepEqual(posModels(items, 'Cases', 'Google'), ['Pixel 8']);
  // No subcategory selected yet: no model row, like the subcategory row
  // stays hidden until a category is selected.
  assert.deepEqual(posModels(items, 'Cases', ''), []);
  assert.deepEqual(posModels(items, '', 'Apple'), []);
  assert.deepEqual(posModels(items, 'Nope', 'Apple'), []);
  assert.deepEqual(posModels([], 'Cases', 'Apple'), []);
  // Missing model field behaves like an empty one.
  assert.deepEqual(posModels([{ category: 'Cases', subcategory: 'Apple' }], 'Cases', 'Apple'), []);
  assert.deepEqual(posModels([{ category: 'Cases', subcategory: 'Apple', model: 'iPhone 12' }], 'Cases', 'Apple'), ['iPhone 12']);
});

test('itemModels: the catalog models for the chosen brand, full names for Phones/Parts', () => {
  // The source is the fixed catalog (MODEL_CATALOG in public/app.js),
  // never the items' accumulated values — the fixtures above play no
  // role here.
  const apple = itemModels('Phones', 'Apple');
  assert.ok(apple.includes('iPhone 15'));
  assert.ok(apple.includes('iPhone 15 Pro Max'));
  assert.ok(!apple.includes('15')); // no short forms in this context
  assert.ok(itemModels('Parts', 'Samsung').includes('Galaxy S24'));
  assert.ok(itemModels('Phones', 'Google').includes('Pixel 9 Pro XL'));
  // The brand match is case-insensitive, like the form's values are.
  assert.ok(itemModels('Phones', 'samsung').includes('Galaxy S24'));
});

test('itemModels: short forms for Cases and Tempered Glass', () => {
  // The same catalog, filed the way cases and glass are at the till:
  // the brand word drops ("15", "S24", "9 Pro XL").
  const apple = itemModels('Cases', 'Apple');
  assert.ok(apple.includes('15'));
  assert.ok(apple.includes('15 Pro Max'));
  assert.ok(!apple.includes('iPhone 15'));
  assert.ok(itemModels('Tempered Glass', 'Samsung').includes('S24'));
  assert.ok(itemModels('Cases', 'Google').includes('9 Pro XL'));
});

test('itemModels: short forms for the merged Case/Temper category', () => {
  // Cases + Tempered Glass merged into 'Case/Temper' (2026-12-15): the
  // merged category files its models in the same short forms.
  const apple = itemModels('Case/Temper', 'Apple');
  assert.ok(apple.includes('15'));
  assert.ok(apple.includes('15 Pro Max'));
  assert.ok(!apple.includes('iPhone 15'));
  assert.ok(itemModels('Case/Temper', 'Samsung').includes('S24'));
  assert.ok(itemModels('Case/Temper', 'Google').includes('9 Pro XL'));
});

test('itemModels: the shop\u2019s custom models merge into the catalog for their brand', () => {
  const custom = [
    { brand: 'Apple', name: 'iPhone 18 Pro Max' },
    { brand: 'apple', name: 'iPhone 18' },
    { brand: 'Samsung', name: 'Galaxy S27' },
  ];
  // Custom names are catalog-style full names and file the same way:
  // full for Phones, short form for Case/Temper.
  assert.ok(itemModels('Phones', 'Apple', custom).includes('iPhone 18 Pro Max'));
  assert.ok(itemModels('Phones', 'Apple', custom).includes('iPhone 18'));
  assert.ok(itemModels('Case/Temper', 'Apple', custom).includes('18 Pro Max'));
  assert.ok(!itemModels('Case/Temper', 'Apple', custom).includes('iPhone 18 Pro Max'));
  // A custom model only joins its own brand's list.
  assert.ok(!itemModels('Phones', 'Apple', custom).includes('Galaxy S27'));
  assert.ok(itemModels('Phones', 'Samsung', custom).includes('Galaxy S27'));
  // No custom list passed: the catalog alone, as before.
  assert.ok(!itemModels('Phones', 'Apple').includes('iPhone 18 Pro Max'));
});

test('itemModels: no MacBook models in Case/Temper, where no case or glass is sold for them', () => {
  const ct = itemModels('Case/Temper', 'Apple');
  assert.ok(ct.length > 0);
  assert.ok(!ct.some((n) => n.startsWith('MacBook')), 'a MacBook model leaked into Case/Temper');
  assert.ok(!itemModels('Cases', 'Apple').some((n) => n.startsWith('MacBook')));
  assert.ok(!itemModels('Tempered Glass', 'Apple').some((n) => n.startsWith('MacBook')));
  // Other categories keep the full Apple list, MacBooks included.
  assert.ok(itemModels('Phones', 'Apple').includes('MacBook Air 13 M2'));
});

test('itemModels: no brand (or a brand outside the catalog) means no chips', () => {
  assert.deepEqual(itemModels('Cases', ''), []);
  assert.deepEqual(itemModels('Accessories', 'Audio'), []);
  assert.deepEqual(itemModels('Cases', 'Autres'), []);
  assert.deepEqual(itemModels('', ''), []);
});

test('filterPosItems: model narrows within its subcategory', () => {
  assert.deepEqual(filterPosItems(items, '', 'Cases', 'Apple', 'iPhone 15').map((i) => i.name), ['Case iPhone 15', 'Case iPhone 15 Pro']);
  assert.deepEqual(filterPosItems(items, '', 'Cases', 'Apple', 'iPhone 12').map((i) => i.name), ['Case iPhone 12']);
  // The same model name under another brand or category matches only there.
  assert.deepEqual(filterPosItems(items, '', 'Tempered Glass', 'Apple', 'iPhone 15').map((i) => i.name), ['TG iPhone 15']);
  assert.deepEqual(filterPosItems(items, '', 'Cases', 'Samsung', 'iPhone 15').map((i) => i.name), []);
  // "All" at the model level shows the whole subcategory.
  assert.deepEqual(filterPosItems(items, '', 'Cases', 'Apple', '').map((i) => i.name),
    ['Case iPhone 12', 'Case iPhone 15', 'Case iPhone 15 Pro', 'Case generic', 'Case mystery']);
  // "All" at all three levels shows everything.
  assert.deepEqual(filterPosItems(items, '', '', '', '').map((i) => i.name), items.map((i) => i.name));
  // Old three- and four-argument calls still work (no model filter).
  assert.deepEqual(filterPosItems(items, '', 'Cases').map((i) => i.name),
    ['Case iPhone 12', 'Case iPhone 15', 'Case iPhone 15 Pro', 'Case Galaxy S24', 'Case Pixel 8', 'Case generic', 'Case mystery']);
  assert.deepEqual(filterPosItems(items, '', 'Cases', 'Apple').map((i) => i.name),
    ['Case iPhone 12', 'Case iPhone 15', 'Case iPhone 15 Pro', 'Case generic', 'Case mystery']);
});

test('filterPosItems: items without a model only match "All"', () => {
  const fifteen = filterPosItems(items, '', 'Cases', 'Apple', 'iPhone 15').map((i) => i.name);
  assert.equal(fifteen.includes('Case generic'), false);
  assert.equal(fifteen.includes('Case mystery'), false);
  assert.ok(filterPosItems(items, '', 'Cases', 'Apple', '').some((i) => i.name === 'Case generic'));
  assert.ok(filterPosItems(items, '', 'Cases', 'Apple', '').some((i) => i.name === 'Case mystery'));
});

test('filterPosItems: model combines with the text search', () => {
  assert.deepEqual(filterPosItems(items, 'pro', 'Cases', 'Apple', 'iPhone 15').map((i) => i.name), ['Case iPhone 15 Pro']);
  assert.deepEqual(filterPosItems(items, 'galaxy', 'Cases', 'Apple', 'iPhone 15').map((i) => i.name), []);
});

test('pagePOS renders the model row under the subcategory row', () => {
  // Third row, empty until a subcategory is selected: the buttons are
  // the model families derived from that subcategory's items, "All"
  // first; a family with several variants opens the variant row
  // under it (same pills, one per variant model).
  assert.match(posJs, /id="models"/);
  assert.match(posJs, /id="variants"/);
  assert.match(posJs, /activeSubcategory \? posModels\(items, activeCategory, activeSubcategory\) : \[\]/);
  assert.match(posJs, /\[\['', 'All'\], \.\.\.families\.map\(\(f\) => \[f\.key, f\.label\]\)\]/);
  assert.match(posJs, /<button class="pos-pill\$\{k === activeFamily \? ' sel' : ''\}" data-family=/);
  assert.match(posJs, /\['', \.\.\.variants\]\.map\(\(s\) => `<button class="pos-pill\$\{s === activeModel \? ' sel' : ''\}" data-model=/);
  assert.match(posJs, />\$\{s \? esc\(s\) : 'All'\}<\/button>/);
  // The row is drawn on load (empty: no subcategory selected yet).
  assert.match(posJs, /showCust\(customer\); drawSubcats\(\); tiles\(\); draw\(\);/);
  // Clicking a variant selects it, marks it active and re-renders.
  assert.match(posJs, /activeModel = b\.dataset\.model; drawVariants\(\); tiles\(\);/);
  // "All" is active by default at all three levels.
  assert.match(posJs, /let activeCategory = null;/);
  assert.match(posJs, /let activeSubcategory = null;/);
  assert.match(posJs, /let activeModel = null;/);
  // The tile list goes through the combined filter.
  assert.match(posJs, /filterPosItems\(items, \$\('#q'\)\.value, activeCategory, activeSubcategory, activeModel || ''\)/);
});

test('pagePOS: switching subcategory resets the model and redraws its row', () => {
  // The family row hangs off the subcategory: redrawing the subcategory
  // row resets the family and model selections and rebuilds the family
  // row, so a model from the old brand can never stay selected.
  const drawSubcats = extractBlockArrow(posJs, 'drawSubcats');
  assert.match(drawSubcats, /activeFamily = null;/);
  assert.match(drawSubcats, /activeModel = null;/);
  assert.match(drawSubcats, /drawFamilies\(\);/);
});

test('item form: Category and Subcategory are closed selects, Model is a dropdown plus chips', () => {
  // Closed <select> elements of the existing values (plus "＋ Add
  // new…") — no free-text input can file a near-duplicate any more.
  assert.match(formJs, /<select name="category">\$\{optionsHtml\(itemCategories\(items\), i\?\.category\)\}<\/select>/);
  assert.match(formJs, /<select name="subcategory">\$\{optionsHtml\(itemSubcategories\(items, \(i\?\.category \|\| ''\)\.trim\(\)\), i\?\.subcategory\)\}<\/select>/);
  assert.doesNotMatch(formJs, /list="itemcats"/);
  assert.doesNotMatch(formJs, /list="itemsubcats"/);
  assert.doesNotMatch(formJs, /<datalist/);
  // Models: a dropdown adds one, the checked ones sit under it as
  // removable chips, and the hidden field keeps the comma list the
  // POS splits on. The dropdown offers catalog + custom models.
  assert.match(formJs, /id="modeladd"/);
  assert.match(formJs, /id="modelchips"/);
  assert.match(formJs, /<input type="hidden" name="model"/);
  assert.match(formJs, /data-chip=/);
  assert.match(formJs, /＋ Add new model…/);
  assert.match(formJs, /itemModels\(cat\.value\.trim\(\), sub\.value\.trim\(\), customModels\)/);
  // A new model is saved on the server, not just typed into the form.
  assert.match(formJs, /await POST\('\/custom-models', \{ brand, name \}\)/);
  assert.match(formJs, /let customModels = await GET\('\/custom-models'\)\.catch\(\(\) => \[\]\);/);
});

test('item form: changing a level above refreshes the levels below', () => {
  // Picking a category rebuilds the subcategory dropdown and the
  // model picker; picking a subcategory rebuilds the model picker.
  assert.match(formJs, /growSelect\(cat, 'New category', \(\) => \{/);
  assert.match(formJs, /sub\.innerHTML = optionsHtml\(subs,/);
  assert.match(formJs, /growSelect\(sub, 'New subcategory \(brand\)', drawModels\);/);
  assert.match(formJs, /growSelect\(sup, 'New supplier'\);/);
});

test('item form and details show the model field', () => {
  assert.match(formJs, /Models — add every model this item fits/);
  assert.match(js, /Model<\/td><td>\$\{esc\(i\.model\)\}<\/td>/);
});

test('migration appends the model column at the end', () => {
  const db = fs.readFileSync(path.join(__dirname, '..', 'src', 'db.js'), 'utf8');
  assert.match(db, /ALTER TABLE items ADD COLUMN model TEXT DEFAULT '';/);
  // Appended after the subcategory migration, never inserted before an
  // older one.
  assert.ok(db.indexOf('ALTER TABLE items ADD COLUMN model') > db.indexOf('ALTER TABLE items ADD COLUMN subcategory'), 'model migration must be appended after the subcategory one');
});

test('saveItem stores the model like the category and subcategory', () => {
  const services = fs.readFileSync(path.join(__dirname, '..', 'src', 'services.js'), 'utf8');
  assert.match(services, /'subcategory', 'model', 'brand', 'battery_pct', 'grade', 'color', 'storage', 'kind'/);
});

// ------------------------------------------------------------------ HTTP
// Runs against a fresh Node server by default, or against any running
// instance with TEST_URL (e.g. `npx wrangler dev` then
// `TEST_URL=http://localhost:8787 npm test`).
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-model-test-'));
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

test('items keep their model over HTTP, create and update', async () => {
  await login();
  const created = (await call('POST', '/api/items', { name: 'Case iPhone 15', category: 'Cases', subcategory: 'Apple', model: 'iPhone 15', price: 20, stock: 5 })).body;
  assert.equal(created.model, 'iPhone 15');
  assert.equal(created.subcategory, 'Apple');
  assert.equal(created.category, 'Case/Temper'); // 'Cases' merged into 'Case/Temper' (2026-12-15)
  const again = (await call('GET', `/api/items/${created.id}`)).body;
  assert.equal(again.model, 'iPhone 15');
  // The model is editable like the category and subcategory, and
  // searchable via the item list the POS loads.
  const updated = (await call('PUT', `/api/items/${created.id}`, { model: 'iPhone 12' })).body;
  assert.equal(updated.model, 'iPhone 12');
  const list = (await call('GET', '/api/items?q=Case%20iPhone')).body;
  assert.ok(list.some((i) => i.id === created.id && i.model === 'iPhone 12'));
  // An item saved without a model defaults to empty, like the category
  // and subcategory fields.
  const plain = (await call('POST', '/api/items', { name: 'Loose screw', category: 'Cables', price: 1, stock: 5 })).body;
  assert.equal(plain.model, '');
});
