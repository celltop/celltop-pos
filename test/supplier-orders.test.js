'use strict';
// Supplier orders (2026-12-21, asked by Malek after RepairDesk's
// Purchase Orders): an import used to leave the order number as plain
// text in a product's stock history — not clickable, and not findable
// without starting from a product. Now a received order can be listed
// and searched by its number under Inventory → Supplier orders, and
// the ref in the stock history opens the same detail. The order is
// rebuilt from its 'Received' stock moves plus its waiting
// pending_items rows; the unit cost recorded on each move at receipt
// time is what makes the lines and the total possible. These tests
// fail without the change: there is no /items/orders route and stock
// moves carry no cost.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-supplier-orders-test-'));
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
});
test.after(() => server?.close());

test('a received supplier order is listed, searchable by its number, and opens with its lines and total', async () => {
  let r = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  if (r.status !== 200) r = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  // Unique SKUs and order numbers per run: on the shared Cloudflare test
  // instance a previous run may have left rows behind.
  const uniq = Date.now().toString(36);
  const knownSku = `207082104304-${uniq}`;
  const newSku = `207099900001-${uniq}`;
  const orderNo = `SO1-${uniq}`;
  const ref = `MS-${orderNo}`;

  const screen = (await call('POST', '/api/items', { name: 'Known Screen SO', kind: 'part', category: 'Parts', supplier: 'MobileSentrix', supplier_sku: knownSku, cost: 40, price: 120, stock: 1 })).body;
  assert.ok(screen.id);

  r = await call('POST', '/api/items/import-order', {
    supplier: 'mobilesentrix', order_number: orderNo,
    lines: [
      { name: 'Known Screen SO', sku: knownSku, unit_price: 40, qty: 2 },
      { name: 'Brand New Widget SO', sku: newSku, unit_price: 12.5, qty: 3 },
    ],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.received.length, 1);
  assert.equal(r.body.skipped.length, 1);

  // The list finds the order by its bare number, with the received
  // line's cost already totalled and the skipped line counted as
  // waiting — and a search that matches nothing returns nothing.
  const found = (await call('GET', `/api/items/orders?q=${encodeURIComponent(orderNo)}`)).body;
  const mine = found.find((o) => o.ref === ref);
  assert.ok(mine, JSON.stringify(found));
  assert.equal(mine.supplier, 'MobileSentrix');
  assert.equal(mine.lines_received, 1);
  assert.equal(mine.lines_pending, 1);
  assert.equal(mine.total_cost, 80); // 2 × 40, recorded at receipt
  const none = (await call('GET', `/api/items/orders?q=no-such-order-${uniq}`)).body;
  assert.equal(none.find((o) => o.ref === ref), undefined);

  // The detail shows both sides of the order: the received line with
  // the cost the move recorded, and the waiting line from the order.
  let detail = (await call('GET', `/api/items/orders/detail?ref=${encodeURIComponent(ref)}`)).body;
  assert.equal(detail.received.length, 1);
  assert.equal(detail.received[0].item_name, 'Known Screen SO');
  assert.equal(detail.received[0].qty, 2);
  assert.equal(detail.received[0].cost, 40);
  assert.equal(detail.pending.length, 1);
  assert.equal(detail.pending[0].sku, newSku);
  assert.equal(detail.total_cost, 80);
  assert.equal(detail.cost_complete, true);

  // Creating the waiting product receives its quantity under the same
  // ref, with its cost recorded too — the order is then complete.
  const prow = (await call('GET', '/api/items-to-create')).body.find((p) => p.sku === newSku);
  assert.ok(prow);
  r = await call('POST', `/api/items-to-create/${prow.id}/create`, {
    name: 'Brand New Widget SO', kind: 'part', category: 'Parts', subcategory: 'Apple',
    supplier: 'MobileSentrix', supplier_sku: newSku, cost: 12.5, price: 99,
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  detail = (await call('GET', `/api/items/orders/detail?ref=${encodeURIComponent(ref)}`)).body;
  assert.equal(detail.received.length, 2);
  assert.equal(detail.pending.length, 0);
  const created = detail.received.find((l) => l.item_name === 'Brand New Widget SO');
  assert.equal(created.qty, 3);
  assert.equal(created.cost, 12.5);
  assert.equal(detail.total_cost, 117.5); // 80 + 3 × 12.5

  // A stock move that is not a receipt never becomes an order, even
  // with a reference on it.
  r = await call('POST', `/api/items/${screen.id}/adjust`, { qty: 1, reason: 'Adjustment', ref: `ADJ-${uniq}` });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const adj = (await call('GET', `/api/items/orders?q=${encodeURIComponent(`ADJ-${uniq}`)}`)).body;
  assert.equal(adj.length, 0);

  // An unknown order number is a clean 404, not an empty order.
  r = await call('GET', `/api/items/orders/detail?ref=${encodeURIComponent(`MS-NOPE-${uniq}`)}`);
  assert.equal(r.status, 404, JSON.stringify(r.body));
});
