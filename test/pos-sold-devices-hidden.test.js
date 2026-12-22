'use strict';
// POS: sold devices are hidden from the till (2026-12-10). A used phone
// added with "New device" has stock of 1; once it is sold there is nothing
// left to sell, but it still showed on the till as a disabled "Sold" tile,
// so the device list filled up with phones that could never be tapped.
// The tiles now hide devices with stock 0 entirely. Only the till hides
// them: the Inventory page and the item list still show the sold device,
// and scanning its IMEI still reaches add(), which refuses it with a
// toast. These tests fail without the change: filterPosItems lets a sold
// device through and the tiles render it as "Sold".
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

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

// The picker's pure helpers live at module level right after pagePOS
// (shared with the Reception page's Browse mode); read the same slice
// the other POS source tests use.
const posJs = js.slice(js.indexOf('async function pagePOS'), js.indexOf('// ------------------------------------------------------------------ invoices'));
const { filterPosItems } = new Function(
  extractBlockArrow(posJs, 'filterPosItems') + '\nreturn { filterPosItems };',
)();
const tilesJs = extractBlockArrow(posJs, 'tiles');

const items = [
  { name: 'Galaxy A14', kind: 'device', stock: 1, category: 'Phones', subcategory: 'Samsung', model: 'Galaxy A14', sku: '', barcode: '', serials: ['353111111111111'] },
  { name: 'Galaxy S21', kind: 'device', stock: 0, category: 'Phones', subcategory: 'Samsung', model: 'Galaxy S21', sku: '', barcode: '', serials: ['353222222222222'] },
  { name: 'iPhone 12', kind: 'device', stock: 0, category: 'Phones', subcategory: 'Apple', model: 'iPhone 12', sku: '', barcode: '', serials: ['353333333333333'] },
  { name: 'Screen iPhone 13', kind: 'part', stock: 0, category: 'Parts', subcategory: 'Apple', model: '', sku: 'SCR13', barcode: '', serials: [] },
  { name: 'Screen iPhone 14', kind: 'part', stock: 5, category: 'Parts', subcategory: 'Apple', model: '', sku: 'SCR14', barcode: '', serials: [] },
];

test('filterPosItems: a sold device is hidden from every till view', () => {
  assert.deepEqual(filterPosItems(items, '', '', '', '').map((i) => i.name),
    ['Galaxy A14', 'Screen iPhone 13', 'Screen iPhone 14']);
  // Under its own category, and when searched by name or IMEI.
  assert.deepEqual(filterPosItems(items, '', 'Phones', '', '').map((i) => i.name), ['Galaxy A14']);
  assert.deepEqual(filterPosItems(items, 's21', '', '', '').map((i) => i.name), []);
  assert.deepEqual(filterPosItems(items, '353222222222222', '', '', '').map((i) => i.name), []);
  assert.deepEqual(filterPosItems(items, '353333333333333', '', '', '').map((i) => i.name), []);
});

test('filterPosItems: an in-stock device still shows, and out-of-stock parts still show', () => {
  assert.ok(filterPosItems(items, '', '', '', '').some((i) => i.name === 'Galaxy A14'), 'in-stock device must still show');
  assert.ok(filterPosItems(items, '353111111111111', '', '', '').some((i) => i.name === 'Galaxy A14'), 'in-stock device must still be found by IMEI');
  assert.ok(filterPosItems(items, '', '', '', '').some((i) => i.name === 'Screen iPhone 13'), 'an out-of-stock part must still show — only devices are hidden');
});

test('tiles: no disabled "Sold" tile is rendered any more', () => {
  assert.ok(!tilesJs.includes(`'Sold'`), 'tiles must not render a Sold label');
  assert.ok(!tilesJs.includes('disabled'), 'tiles must not render a disabled tile');
  assert.ok(tilesJs.includes('filterPosItems(items,'), 'tiles must go through filterPosItems');
});

// ---------------------------------------------------------------- HTTP: the
// Inventory page keeps showing the sold device — only the till hides it.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-sold-devices-test-'));
const app = process.env.TEST_URL ? null : require('../server');

let base; let server; let cookie = '';
const EMAIL = 'o@x.com'; const PASSWORD = 'password123'; // same as app.test.js
const call = async (method, url, body, headers = {}, _retried = false) => {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const res = { status: r.status, body: await r.json() };
  if (res.status === 401 && !_retried && !url.endsWith('/api/login') && !url.endsWith('/api/setup')) {
    const l = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD }, {}, true);
    if (l.status === 200) return call(method, url, body, headers, true);
  }
  return res;
};

test.before(async () => {
  if (!app) { base = process.env.TEST_URL.replace(/\/$/, ''); return; }
  server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`;
  const s = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  assert.equal(s.status, 200, JSON.stringify(s.body));
});
test.after(() => server?.close());

async function login() {
  let r = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  if (r.status !== 200) r = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
}

test('item list: a sold device is still listed (Inventory keeps showing it)', async () => {
  await login();
  // Serials unique to this run: the Cloudflare instance is shared and its
  // data survives between runs, so fixed IMEIs would collide with the
  // previous run's devices and fail the duplicate guard.
  const RUN = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
  const serial = `353${RUN}000001`;
  const r = await call('POST', '/api/items', {
    kind: 'device', brand: 'Samsung', model: 'Galaxy A14', serial,
    battery_pct: 90, grade: 'B', color: 'Noir', storage: '64 Go', price: 199, cost: 120,
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const inv = (await call('POST', '/api/invoices', { lines: [{ item_id: r.body.id, qty: 1 }] })).body;
  assert.ok(inv.id, JSON.stringify(inv));
  const found = (await call('GET', '/api/items')).body.find((i) => i.id === r.body.id);
  assert.ok(found, 'sold device must still be in the item list');
  assert.equal(found.stock, 0, 'sold device has no stock');
  assert.deepEqual(found.serials, [serial], 'sold device still carries its IMEI');
});
