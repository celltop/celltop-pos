'use strict';
// "Items to create" (2026-12-16, asked by Malek after the MS-401714141
// double receipt): a supplier order line that matches no product used to
// be lost when the import result screen closed — the shop had to create
// the product by hand and receive its quantity separately with Adjust
// stock. Now each skipped line waits server-side in pending_items (one
// row per supplier + supplier SKU, refreshed — never duplicated — when a
// later order names the same product), the Inventory shows an "Items to
// create" button with the waiting count, and creating the product from
// the list receives the ordered quantity under the original order ref.
// These tests fail without the change: there is no /items-to-create
// route and skipped lines leave nothing behind.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-items-to-create-test-'));
const app = process.env.TEST_URL ? null : require('../server');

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

test('skipped order lines wait in Items to create, refresh instead of duplicating, and creating one receives its stock', async () => {
  let r = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  if (r.status !== 200) r = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  // Unique SKUs and order numbers per run: on the shared Cloudflare test
  // instance a previous run may have left rows behind.
  const uniq = Date.now().toString(36);
  const knownSku = `107082104304-${uniq}`;
  const skuA = `107099900001-${uniq}`;
  const skuB = `107099900002-${uniq}`;
  const skuC = `LTMK-900003-${uniq}`;
  const order1 = `ITC1-${uniq}`;
  const order2 = `ITC2-${uniq}`;
  const order3 = `ITC3-${uniq}`;
  const mine = (rows) => rows.filter((p) => [skuA, skuB, skuC].includes(p.sku));

  const screen = (await call('POST', '/api/items', { name: 'Known Screen', kind: 'part', category: 'Parts', supplier: 'MobileSentrix', supplier_sku: knownSku, cost: 40, price: 120, stock: 1 })).body;
  assert.ok(screen.id);

  // Order 1: one matched line, two unknown lines — one carrying the unit
  // cost the PDF parser read, one without any cost.
  r = await call('POST', '/api/items/import-order', {
    supplier: 'mobilesentrix', order_number: order1,
    lines: [
      { name: 'Known Screen', sku: knownSku, unit_price: 40, qty: 2 },
      { name: 'Brand New Widget', sku: skuA, unit_price: 12.5, qty: 3 },
      { name: 'Costless Gadget', sku: skuB, qty: 1 },
    ],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.received.length, 1);
  assert.deepEqual(r.body.skipped.map((s) => s.sku), [skuA, skuB]);

  let pending = mine((await call('GET', '/api/items-to-create')).body);
  assert.equal(pending.length, 2);
  const rowA = pending.find((p) => p.sku === skuA);
  const rowB = pending.find((p) => p.sku === skuB);
  assert.equal(rowA.supplier, 'MobileSentrix');
  assert.equal(rowA.ref, `MS-${order1}`);
  assert.equal(rowA.qty, 3);
  assert.equal(rowA.cost, 12.5); // the cost the parsed line carried
  assert.equal(rowB.cost, null); // no cost on the line — none invented

  // Re-importing the same numbered order is refused (it already put
  // stock in) and must not duplicate the waiting rows.
  r = await call('POST', '/api/items/import-order', {
    supplier: 'mobilesentrix', order_number: order1,
    lines: [
      { name: 'Known Screen', sku: knownSku, unit_price: 40, qty: 2 },
      { name: 'Brand New Widget', sku: skuA, unit_price: 12.5, qty: 3 },
      { name: 'Costless Gadget', sku: skuB, qty: 1 },
    ],
  });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  pending = mine((await call('GET', '/api/items-to-create')).body);
  assert.equal(pending.length, 2);

  // A later order naming the same new product refreshes its row —
  // quantity, cost and order ref follow the newest order — and an
  // MK Mobile line lands under its own supplier label and ref.
  r = await call('POST', '/api/items/import-order', {
    supplier: 'mobilesentrix', order_number: order2,
    lines: [{ name: 'Brand New Widget', sku: skuA, unit_price: 13, qty: 5 }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await call('POST', '/api/items/import-order', {
    supplier: 'mk-mobile', order_number: order3,
    lines: [{ name: 'MK Thing', sku: skuC, unit_price: 8, qty: 2 }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  pending = mine((await call('GET', '/api/items-to-create')).body);
  assert.equal(pending.length, 3);
  const rowA2 = pending.find((p) => p.sku === skuA);
  assert.equal(rowA2.id, rowA.id); // same row, refreshed
  assert.equal(rowA2.qty, 5);
  assert.equal(rowA2.cost, 13);
  assert.equal(rowA2.ref, `MS-${order2}`);
  const rowC = pending.find((p) => p.sku === skuC);
  assert.equal(rowC.supplier, 'MK Mobile');
  assert.equal(rowC.ref, `MK-${order3}`);

  // Creating the product from the list: the item is saved with the
  // order's supplier SKU, the waiting quantity is received under the
  // original order ref, and the row clears.
  r = await call('POST', `/api/items-to-create/${rowA2.id}/create`, {
    name: 'Brand New Widget', kind: 'part', category: 'Parts', subcategory: 'Apple',
    supplier: 'MobileSentrix', supplier_sku: skuA, cost: 13, price: 99,
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.item.supplier_sku, skuA);
  assert.equal(r.body.item.sku, skuA); // the form sent no SKU: the order's SKU fills it
  assert.equal(r.body.item.stock, 5);
  assert.equal(r.body.received_qty, 5);
  assert.equal(r.body.order_ref, `MS-${order2}`);
  const detail = (await call('GET', `/api/items/${r.body.item.id}`)).body;
  const move = detail.moves.find((mv) => mv.reason === 'Received');
  assert.ok(move, 'a Received stock move exists');
  assert.equal(move.qty, 5);
  assert.equal(move.ref, `MS-${order2}`);
  pending = mine((await call('GET', '/api/items-to-create')).body);
  assert.deepEqual(pending.map((p) => p.sku).sort(), [skuB, skuC].sort());

  // Dismissing a row removes it without creating anything, and a
  // dismissed (or already-created) row can no longer be created from.
  r = await call('DELETE', `/api/items-to-create/${rowB.id}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  pending = mine((await call('GET', '/api/items-to-create')).body);
  assert.deepEqual(pending.map((p) => p.sku), [skuC]);
  r = await call('POST', `/api/items-to-create/${rowB.id}/create`, { name: 'Costless Gadget', kind: 'part' });
  assert.equal(r.status, 404, JSON.stringify(r.body));
  r = await call('DELETE', `/api/items-to-create/${rowC.id}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
});
