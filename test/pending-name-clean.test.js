'use strict';
// Pending name cleanup (2026-12-16): the new MobileSentrix order page
// prints the line's fulfillment status and the shipment weight inside
// the product description cell, so the name a skipped line carried into
// "Items to create" came out as "... (Black) Order fulfilled 0.30 lbs"
// and the pre-filled creation form opened with that whole string as the
// product name. Names are now cleaned on their way into pending_items,
// and rows stored before the cleanup are repaired in place when the
// list is read. Inventory item names are never touched.
// These tests fail without the change: cleanPendingName does not exist
// and the imported pending row keeps the glued-on text.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-pending-name-test-'));
const app = process.env.TEST_URL ? null : require('../server');
const { cleanPendingName } = require('../src/services');
const db = process.env.TEST_URL ? null : require('../src/db');

let base; let server; let cookie = '';
const EMAIL = 'o@x.com'; const PASSWORD = 'password123'; // same as app.test.js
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

test.before(async () => {
  if (!app) { base = process.env.TEST_URL.replace(/\/$/, ''); return; }
  server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server?.close());

test('cleanPendingName strips fulfillment status and shipment weight, nothing else', () => {
  // The glued-on text Malek saw, in the shapes the task named.
  assert.equal(cleanPendingName('Back Glass For iPhone 13 (Black) Order fulfilled 0.30 lbs'), 'Back Glass For iPhone 13 (Black)');
  assert.equal(cleanPendingName('LCD Assembly For iPhone 12 - Weight: 150 g'), 'LCD Assembly For iPhone 12');
  assert.equal(cleanPendingName('Widget Pro - 1.2 kg'), 'Widget Pro');
  assert.equal(cleanPendingName('Gadget X Weight: 0.45 lb'), 'Gadget X');
  assert.equal(cleanPendingName('Tempered Glass For iPhone 16 (Order fulfilled)'), 'Tempered Glass For iPhone 16');
  assert.equal(cleanPendingName('Battery For iPhone 11 - 0.25lbs'), 'Battery For iPhone 11');
  // Already-clean names come out byte for byte unchanged — including a
  // colon inside parentheses and the "5G" that is a feature, not grams.
  assert.equal(cleanPendingName('OLED Assembly For iPhone 15 Pro (Aftermarket: AQ7 / Incell) (120HZ)'), 'OLED Assembly For iPhone 15 Pro (Aftermarket: AQ7 / Incell) (120HZ)');
  assert.equal(cleanPendingName('Case For Samsung Galaxy S21 5G (Clear)'), 'Case For Samsung Galaxy S21 5G (Clear)');
  assert.equal(cleanPendingName('Charging Port Flex Cable For iPhone 14 (Premium) (Purple)'), 'Charging Port Flex Cable For iPhone 14 (Premium) (Purple)');
  // A name that is nothing but the glued-on text keeps its original:
  // an ugly waiting row beats an empty one.
  assert.equal(cleanPendingName('Order fulfilled 0.30 lbs'), 'Order fulfilled 0.30 lbs');
  assert.equal(cleanPendingName(''), '');
});

test('a skipped line is stored in Items to create under the cleaned name', async () => {
  let r = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  if (r.status !== 200) r = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const uniq = Date.now().toString(36);
  const sku = `107099900101-${uniq}`;
  r = await call('POST', '/api/items/import-order', {
    supplier: 'mobilesentrix', order_number: `PNC1-${uniq}`,
    lines: [{ name: 'Back Glass For iPhone 13 (Black) Order fulfilled 0.30 lbs', sku, unit_price: 21, qty: 1 }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.skipped.length, 1);
  const pending = (await call('GET', '/api/items-to-create')).body;
  const row = pending.find((p) => p.sku === sku);
  assert.ok(row, 'the skipped line waits in Items to create');
  assert.equal(row.name, 'Back Glass For iPhone 13 (Black)');
});

test('a row stored before the cleanup is repaired in place when the list is read', async (t) => {
  if (!db) { t.skip('needs the in-process server'); return; }
  const uniq = Date.now().toString(36);
  const sku = `107099900102-${uniq}`;
  // A legacy row, written straight into the table the way the import
  // stored it before the cleanup existed.
  const ins = db.run('INSERT INTO pending_items (supplier, ref, name, sku, qty, cost) VALUES (?, ?, ?, ?, ?, ?)',
    'MobileSentrix', 'MS-LEGACY', 'LCD Assembly For iPhone 12 - Weight: 150 g', sku, 2, 30);
  const id = Number(ins.lastInsertRowid);
  const pending = (await call('GET', '/api/items-to-create')).body;
  const row = pending.find((p) => p.sku === sku);
  assert.ok(row, 'the legacy row is listed');
  assert.equal(row.name, 'LCD Assembly For iPhone 12');
  // Repaired in the table itself, name only — the row is otherwise the
  // same row (same id, ref, quantity and cost).
  const stored = db.get('SELECT * FROM pending_items WHERE id = ?', id);
  assert.equal(stored.name, 'LCD Assembly For iPhone 12');
  assert.equal(stored.ref, 'MS-LEGACY');
  assert.equal(stored.qty, 2);
  assert.equal(stored.cost, 30);
});
