'use strict';
// Editable description per POS cart line (2026-12-09): at the till, each
// line used to show the item name as plain text — quantity and price were
// editable, the description was not. The cart row now has a text field
// (data-d) that writes back to the cart line, and the line is sent as-is
// with the sale. The server already stored a per-line description
// (createInvoice: description || item name) and the invoice / 80mm
// receipt already print l.description, so no server change was needed.
// These tests fail without the change: the cart row has no description
// input, and a custom description never reaches the invoice line.
// Also pins the tracking page (public/track.js) carrying no
// "Powered by OpenRepairPOS" — customers open it from the ticket QR
// code, and the shop does not want competitors to know what it runs on.
// The staff-only footer in public/app.js is intentionally left alone.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-test-'));
const app = process.env.TEST_URL ? null : require('../server');

let base; let server; let cookie = '';
const call = async (method, url, body, headers = {}) => {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  return { status: r.status, body: await r.json() };
};

test.before(async () => {
  if (!app) { base = process.env.TEST_URL.replace(/\/$/, ''); return; }
  server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server?.close());

test('POS sale: a custom line description survives onto the invoice line', async () => {
  let r = await call('POST', '/api/setup', { name: 'Owner', email: 'o@x.com', password: 'password123', store_name: 'Test Shop' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  cookie = '';
  r = await call('POST', '/api/login', { email: 'o@x.com', password: 'password123' });
  assert.equal(r.status, 200);
  const item = (await call('POST', '/api/items', { name: 'Câble Micro USB', cost: 2, price: 10, stock: 6 })).body;
  assert.equal(item.stock, 6);
  const custom = 'Câble Micro USB — offert au client';
  const inv = (await call('POST', '/api/invoices', { lines: [{ item_id: item.id, description: custom, qty: 1 }] })).body;
  assert.ok(inv.id, JSON.stringify(inv));
  const saved = (await call('GET', `/api/invoices/${inv.id}`)).body;
  assert.equal(saved.lines.length, 1);
  assert.equal(saved.lines[0].description, custom);
});

test('POS sale: a line without a description falls back to the item name', async () => {
  const item = (await call('GET', '/api/items')).body.find((i) => i.name === 'Câble Micro USB');
  const inv = (await call('POST', '/api/invoices', { lines: [{ item_id: item.id, qty: 1 }] })).body;
  const saved = (await call('GET', `/api/invoices/${inv.id}`)).body;
  assert.equal(saved.lines[0].description, 'Câble Micro USB');
});

const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const trackJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'track.js'), 'utf8');

test('POS cart row has an editable description field bound to the cart line', () => {
  const posStart = appJs.indexOf('async function pagePOS');
  assert.notEqual(posStart, -1, 'pagePOS missing from public/app.js');
  const posEnd = appJs.indexOf('async function pageTicket', posStart);
  const pos = appJs.slice(posStart, posEnd === -1 ? undefined : posEnd);
  assert.ok(pos.includes('data-d="${i}"'), 'cart row must have a description input (data-d)');
  assert.ok(pos.includes('type="text"'), 'description input must be a text field');
  assert.ok(pos.includes('cart[x.dataset.d].description = x.value'), 'description edits must write back to the cart line');
  // The description travels with the sale: the cart lines are posted as-is.
  assert.ok(pos.includes("POST('/invoices', { customer_id: customer?.id || null, lines, payments:"), 'cart lines must be posted with the invoice');
});

test('tracking page has no Powered by OpenRepairPOS; staff footer untouched', () => {
  assert.ok(!trackJs.includes('Powered by'), 'track.js must not say Powered by');
  assert.ok(!trackJs.includes('openrepairpos.com'), 'track.js must not link openrepairpos.com');
  // The login/sidebar footer in the staff app stays as it is.
  assert.ok(appJs.includes('>OpenRepairPOS</a> · free & open source'), 'staff footer in app.js must stay');
});
