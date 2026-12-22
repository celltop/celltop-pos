'use strict';
// Reception (2026-12-22): Supplier orders also arrive by hand now —
// the "New reception" page on the Supplier orders page records a
// delivery without a supplier PDF. It must record through the exact
// same path as the PDF import (one 'Received' stock move per line
// under the order ref, the line's cost on the move) so the order is
// indistinguishable in the list and detail, and the import's
// double-receipt guard — keyed on the ref (supplier tag + invoice
// number) — covers both paths. The tech receives stock too, and can
// create a missing product only through the create-only receiving
// route: plain item create/edit stay manager. These tests fail
// without the change: there is no /items/receive-invoice route.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-manual-receive-test-'));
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

const uniq = Date.now().toString(36);
const setup = async () => {
  let r = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  if (r.status !== 200) r = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
};

test('a manual reception records stock moves with ref and cost, and the order lists and opens like an imported one', async () => {
  await setup();
  const part = (await call('POST', '/api/items', { name: 'Reception Screen', kind: 'part', category: 'Parts', supplier: 'MobileSentrix', supplier_sku: `RC-${uniq}`, cost: 40, price: 120, stock: 1 })).body;
  assert.ok(part.id);
  const invNo = `MR1-${uniq}`;
  const r = await call('POST', '/api/items/receive-invoice', { supplier: 'MobileSentrix', invoice_number: invNo, lines: [{ item_id: part.id, qty: 3, cost: 25 }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.ref, `MS-${invNo}`);
  assert.equal(r.body.total_cost, 75);
  const after = (await call('GET', `/api/items/${part.id}`)).body;
  assert.equal(after.stock, 4);
  const list = (await call('GET', `/api/items/orders?q=${encodeURIComponent(invNo)}`)).body;
  const row = list.find((o) => o.ref === `MS-${invNo}`);
  assert.ok(row, 'the hand-received order is in the Supplier orders list');
  assert.equal(row.supplier, 'MobileSentrix');
  const detail = (await call('GET', `/api/items/orders/detail?ref=${encodeURIComponent(`MS-${invNo}`)}`)).body;
  assert.equal(detail.received.length, 1);
  assert.equal(detail.received[0].qty, 3);
  assert.equal(detail.received[0].cost, 25);
  assert.equal(detail.total_cost, 75);
});

test('the duplicate guard keys on the ref: same supplier + number refused on both paths, another supplier is another order', async () => {
  const part = (await call('POST', '/api/items', { name: 'Reception Guard Part', kind: 'part', category: 'Parts', supplier: 'MobileSentrix', supplier_sku: `RG-${uniq}`, cost: 10, price: 30, stock: 0 })).body;
  const invNo = `MR2-${uniq}`;
  let r = await call('POST', '/api/items/receive-invoice', { supplier: 'MobileSentrix', invoice_number: invNo, lines: [{ item_id: part.id, qty: 2, cost: 10 }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  // Same supplier + same number again, by hand: refused, stock untouched.
  r = await call('POST', '/api/items/receive-invoice', { supplier: 'MobileSentrix', invoice_number: invNo, lines: [{ item_id: part.id, qty: 5, cost: 10 }] });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.match(r.body.error || '', /already received/i);
  // The same number arriving through the PDF import is refused too:
  // the guard is the ref, not the door the order came through.
  r = await call('POST', '/api/items/import-order', { supplier: 'mobilesentrix', order_number: invNo, lines: [{ name: 'Reception Guard Part', sku: `RG-${uniq}`, unit_price: 10, qty: 1 }] });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  const after = (await call('GET', `/api/items/${part.id}`)).body;
  assert.equal(after.stock, 2);
  // The same number under another supplier is a different ref: fine.
  r = await call('POST', '/api/items/receive-invoice', { supplier: 'Wplus', invoice_number: invNo, lines: [{ item_id: part.id, qty: 1, cost: 9 }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.ref, `Wplus-${invNo}`);
});

test('a tech completes a reception, creating the missing product through the create-only route', async () => {
  await call('POST', '/api/users', { name: 'Recv Tech', email: `recvtech-${uniq}@x.com`, password: 'password123', role: 'tech' });
  await call('POST', '/api/login', { email: `recvtech-${uniq}@x.com`, password: 'password123' });
  // Plain item create and edit stay manager for a tech…
  const probe = (await call('GET', '/api/items?limit=1')).body[0];
  assert.equal((await call('POST', '/api/items', { name: 'Tech Should Not Create', kind: 'part' })).status, 403);
  assert.equal((await call('PUT', `/api/items/${probe.id}`, { price: 1 })).status, 403);
  // …but inside a reception the missing product can be created.
  const created = await call('POST', '/api/items/receive-create', { name: 'Wplus Case Received By Tech', kind: 'part', category: 'Case/Temper', subcategory: 'Apple', model: '13', supplier: 'Wplus', supplier_sku: `WT-${uniq}`, cost: 6, price: 25, stock: 0 });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.ok(created.body.id);
  const invNo = `MR3-${uniq}`;
  const r = await call('POST', '/api/items/receive-invoice', { supplier: 'Wplus', invoice_number: invNo, lines: [{ item_id: created.body.id, qty: 4, cost: 6 }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.ref, `Wplus-${invNo}`);
  await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  const after = (await call('GET', `/api/items/${created.body.id}`)).body;
  assert.equal(after.stock, 4);
});

test('a PDF-imported order and a hand-received order coexist in the Supplier orders list', async () => {
  const part = (await call('POST', '/api/items', { name: 'Coexist Part', kind: 'part', category: 'Parts', supplier: 'MobileSentrix', supplier_sku: `CX-${uniq}`, cost: 15, price: 45, stock: 0 })).body;
  const impNo = `MR4-${uniq}`;
  let r = await call('POST', '/api/items/import-order', { supplier: 'mobilesentrix', order_number: impNo, lines: [{ name: 'Coexist Part', sku: `CX-${uniq}`, unit_price: 15, qty: 2 }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const manNo = `MR5-${uniq}`;
  r = await call('POST', '/api/items/receive-invoice', { supplier: 'MobileSentrix', invoice_number: manNo, lines: [{ item_id: part.id, qty: 1, cost: 15 }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const list = (await call('GET', '/api/items/orders?q=MR')).body;
  const refs = list.map((o) => o.ref);
  assert.ok(refs.includes(`MS-${impNo}`), 'imported order listed');
  assert.ok(refs.includes(`MS-${manNo}`), 'hand-received order listed');
});

test('validation: supplier, invoice number and a real product line are required; devices never receive', async () => {
  const part = (await call('POST', '/api/items', { name: 'Reception Validation Part', kind: 'part', category: 'Parts', supplier: 'Wplus', cost: 5, price: 15, stock: 0 })).body;
  assert.equal((await call('POST', '/api/items/receive-invoice', { supplier: '', invoice_number: `MR6-${uniq}`, lines: [{ item_id: part.id, qty: 1, cost: 5 }] })).status, 400);
  assert.equal((await call('POST', '/api/items/receive-invoice', { supplier: 'Wplus', invoice_number: '', lines: [{ item_id: part.id, qty: 1, cost: 5 }] })).status, 400);
  assert.equal((await call('POST', '/api/items/receive-invoice', { supplier: 'Wplus', invoice_number: `MR6-${uniq}`, lines: [] })).status, 400);
  const device = (await call('POST', '/api/items', { name: 'Reception Validation Phone', kind: 'device', category: 'Phones', supplier: 'Wplus', cost: 100, price: 200, stock: 0 })).body;
  const r = await call('POST', '/api/items/receive-invoice', { supplier: 'Wplus', invoice_number: `MR7-${uniq}`, lines: [{ item_id: device.id, qty: 1, cost: 100 }] });
  assert.equal(r.status, 400, JSON.stringify(r.body));
});

test('the Reception page is a routed page named Reception, and its Browse mode lands on the same addLine as the scan', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.ok(!js.includes('Add invoice'), 'the flow is not called "Add invoice" anywhere in the UI');
  assert.ok(js.includes('#/supplier-orders/reception'), 'the reception route exists');
  assert.ok(js.includes('New reception'), 'the Supplier orders page button reads "New reception"');
  const start = js.indexOf('async function pageReception');
  assert.notEqual(start, -1, 'pageReception exists');
  const page = js.slice(start, js.indexOf('async function supplierOrderDetail', start));
  assert.ok(page.includes("pageTop('Reception'"), 'the page is titled Reception');
  // Browse: the till picker on the shared helpers, Parts excluded,
  // and its tiles feed the one addLine the scan path uses.
  assert.ok(page.includes('id="rbrowse"'), 'browse container rendered');
  assert.ok(page.includes('posCategories('), 'browse uses the shared category helper');
  assert.ok(page.includes('filterPosItems('), 'browse uses the shared tile filter');
  assert.ok(page.includes('navShown('), 'browse uses the shared one-level navigation rule');
  assert.ok(page.includes("category !== 'Parts'"), 'browse excludes Parts like the till');
  assert.ok(/data-badd/.test(page) && page.includes('addLine(it)'), 'a browse tile tap adds the line through addLine');
  // The localStorage draft lets him leave the page and come back
  // (its helpers sit right above the page function).
  const section = js.slice(js.indexOf('RECEIVE_DRAFT_KEY'), js.indexOf('async function supplierOrderDetail', start));
  assert.ok(section.includes('localStorage'), 'the draft persists in localStorage');
});

test('a tech receives a phone through Add device: created at stock 0, received as exactly one unit with one Received move at cost', async () => {
  await setup();
  await call('POST', '/api/users', { name: 'Dev Tech', email: `devtech-${uniq}@x.com`, password: 'password123', role: 'tech' });
  await call('POST', '/api/login', { email: `devtech-${uniq}@x.com`, password: 'password123' });
  // Created through the create-only receiving route, the way the
  // Reception page's "Add device" button does it.
  const created = await call('POST', '/api/items/receive-create', { kind: 'device', brand: 'Apple', model: 'iPhone 13', category: 'Phones', serial: `IMEI-DV-${uniq}`, grade: 'B', battery_pct: 88, storage: '128 Go', color: 'Noir', supplier: '2nd Turn', cost: 300, price: 450 });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  const dev = created.body;
  assert.equal(dev.kind, 'device');
  // No opening stock: the reception is the stock-in, so the device
  // waits at 0 with no stock move at all — and its serial is kept.
  assert.equal(dev.stock, 0);
  assert.equal(dev.moves.length, 0);
  assert.equal(dev.serials[0].serial, `IMEI-DV-${uniq}`);
  const invNo = `DV1-${uniq}`;
  const r = await call('POST', '/api/items/receive-invoice', { supplier: '2nd Turn', invoice_number: invNo, lines: [{ item_id: dev.id, qty: 1, cost: 300 }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.ref, `2nd Turn-${invNo}`);
  assert.equal(r.body.total_cost, 300);
  await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  const after = (await call('GET', `/api/items/${dev.id}`)).body;
  assert.equal(after.stock, 1, 'exactly one unit in stock — no double stock-in');
  const received = after.moves.filter((mv) => mv.reason === 'Received');
  assert.equal(received.length, 1, 'exactly one Received move');
  assert.equal(received[0].ref, `2nd Turn-${invNo}`);
  assert.equal(Number(received[0].cost), 300);
  assert.equal(after.moves.filter((mv) => mv.reason === 'Opening stock').length, 0, 'no opening-stock move');
  const detail = (await call('GET', `/api/items/orders/detail?ref=${encodeURIComponent(`2nd Turn-${invNo}`)}`)).body;
  assert.equal(detail.received.length, 1);
  assert.equal(detail.received[0].item_id, dev.id);
  assert.equal(detail.received[0].cost, 300);
  assert.equal(detail.total_cost, 300);
});

test('a device that already exists is refused as a reception line — only Add device receives phones', async () => {
  await setup();
  const dev = (await call('POST', '/api/items', { kind: 'device', brand: 'Samsung', model: 'Galaxy S23', category: 'Phones', serial: `IMEI-EX-${uniq}`, grade: 'A', battery_pct: 95, supplier: '2nd Turn', cost: 350, price: 520 })).body;
  assert.ok(dev.id, JSON.stringify(dev));
  assert.equal(dev.stock, 1);
  const r = await call('POST', '/api/items/receive-invoice', { supplier: '2nd Turn', invoice_number: `DV2-${uniq}`, lines: [{ item_id: dev.id, qty: 1, cost: 350 }] });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.match(r.body.error || '', /Add device/);
  const after = (await call('GET', `/api/items/${dev.id}`)).body;
  assert.equal(after.stock, 1);
  assert.equal(after.moves.filter((mv) => mv.reason === 'Received').length, 0);
});

test('a mixed reception (parts + a device) records in one transaction, and the duplicate guard covers it', async () => {
  await setup();
  const part = (await call('POST', '/api/items', { name: 'Mixed Reception Part', kind: 'part', category: 'Parts', supplier: '2nd Turn', cost: 20, price: 60, stock: 0 })).body;
  const dev = (await call('POST', '/api/items/receive-create', { kind: 'device', brand: 'Google', model: 'Pixel 8', category: 'Phones', serial: `IMEI-MX-${uniq}`, grade: 'B', battery_pct: 91, supplier: '2nd Turn', cost: 280, price: 420 })).body;
  assert.ok(dev.id, JSON.stringify(dev));
  assert.equal(dev.stock, 0);
  const invNo = `DV3-${uniq}`;
  const lines = [{ item_id: part.id, qty: 2, cost: 20 }, { item_id: dev.id, qty: 1, cost: 280 }];
  const r = await call('POST', '/api/items/receive-invoice', { supplier: '2nd Turn', invoice_number: invNo, lines });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.total_cost, 320);
  assert.equal((await call('GET', `/api/items/${part.id}`)).body.stock, 2);
  assert.equal((await call('GET', `/api/items/${dev.id}`)).body.stock, 1);
  const detail = (await call('GET', `/api/items/orders/detail?ref=${encodeURIComponent(`2nd Turn-${invNo}`)}`)).body;
  assert.equal(detail.received.length, 2);
  assert.equal(detail.total_cost, 320);
  // Same supplier + invoice number again: refused as a whole, and
  // neither stock moves.
  const again = await call('POST', '/api/items/receive-invoice', { supplier: '2nd Turn', invoice_number: invNo, lines });
  assert.equal(again.status, 400, JSON.stringify(again.body));
  assert.match(again.body.error || '', /already received/i);
  assert.equal((await call('GET', `/api/items/${part.id}`)).body.stock, 2);
  assert.equal((await call('GET', `/api/items/${dev.id}`)).body.stock, 1);
  // And the received device cannot be received a second time under a
  // fresh invoice number either: it is an existing device now.
  const sneaky = await call('POST', '/api/items/receive-invoice', { supplier: '2nd Turn', invoice_number: `DV4-${uniq}`, lines: [{ item_id: dev.id, qty: 1, cost: 280 }] });
  assert.equal(sneaky.status, 400, JSON.stringify(sneaky.body));
  assert.match(sneaky.body.error || '', /Add device/);
});

test('the Reception page has an Add device button wired to the New device form on the create-only route', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const start = js.indexOf('async function pageReception');
  assert.notEqual(start, -1, 'pageReception exists');
  const page = js.slice(start, js.indexOf('async function supplierOrderDetail', start));
  assert.ok(page.includes('id="rmode-device"'), 'the Add device button sits with the mode buttons');
  assert.ok(page.includes('>Add device</button>'), 'the button reads Add device');
  assert.ok(page.includes('newDevice('), 'it opens the usual New device form');
  assert.ok(page.includes('addDeviceLine('), 'the saved device joins the lines through addDeviceLine');
  assert.ok(page.includes('devices are received with “Add device”'), 'an existing device tapped as a line is refused with the Add device message');
});

test('the Reception scan lookup also runs from a Search button and the change event, not only Enter', () => {
  // Regression (2026-12-22): on Malek's iPhone, typing a nonexistent
  // code in the scan field did nothing — the lookup was bound only
  // to a keydown Enter, which an on-screen keyboard does not
  // reliably deliver. The lookup is now one named function called by
  // three triggers; these source assertions fail without the fix.
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const start = js.indexOf('async function pageReception');
  assert.notEqual(start, -1, 'pageReception exists');
  const page = js.slice(start, js.indexOf('async function supplierOrderDetail', start));
  assert.ok(page.includes('id="rsearch"'), 'a button sits beside the scan field');
  assert.ok(page.includes('id="rsearch" type="button">Search</button>'), 'the button is labelled Search');
  assert.ok(page.includes('const runScan = async () =>'), 'the lookup is one named function');
  assert.ok(page.includes("if (e.key !== 'Enter') return; e.preventDefault(); runScan();"), 'the Enter keydown calls runScan');
  assert.ok(page.includes("$('#rsearch', el).onclick = () => runScan();"), 'the Search button calls runScan');
  assert.ok(page.includes('code !== lastLookup) runScan();'), 'the change event calls runScan for a value not yet processed');
  assert.ok(page.includes('scan.onchange'), 'the change trigger is wired');
  // The double-processing guard: runScan records the value it
  // processed, and typing a different value re-arms the trigger.
  assert.ok(page.includes('lastLookup = code;'), 'runScan records the processed value');
  assert.ok(page.includes('scan.oninput') && page.includes('lastLookup = null'), 'editing the field re-arms the change guard');
});
