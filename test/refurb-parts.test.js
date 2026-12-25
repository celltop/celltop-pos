'use strict';
// Refurb parts (2026-12-25): a part taken from inventory and put
// into a phone bought for resale — the flow the owner knew from
// RepairDesk. The part leaves stock at attach time, its cost is
// frozen on the attached row, and the unit's total cost becomes
// purchase price + parts, before stock-in (on the phone order row)
// and after (on the stocked device). Removing a part reverses
// both. At sale time the part is never an invoice line: the device
// line's cost already carries it, so Reports and Daily profit come
// out right once, with no double counting. These tests fail
// without the change: there are no /parts routes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-refurb-parts-test-'));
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
const REF = `RB-${uniq}`;
const setup = async () => {
  let r = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  if (r.status !== 200) r = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
};
const asUser = async (email) => { await call('POST', '/api/login', { email, password: PASSWORD }); };
const asAdmin = () => asUser(EMAIL);
const eq2 = (a, b, msg) => assert.ok(Math.abs(Number(a) - Number(b)) < 0.005, `${msg || 'amount'}: ${a} != ${b}`);

let battery; let screen; let row;
const mkPart = async (name, cost, stock) => {
  const r = await call('POST', '/api/items', { name, kind: 'part', category: 'Parts', cost, price: cost * 2, stock });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
const getRow = async () => (await call('GET', '/api/phone-orders')).body.find((o) => o.order_ref === REF);
const getItem = async (id) => (await call('GET', `/api/items/${id}`)).body;

test('attach before stock: the part leaves inventory, its cost freezes, and the order shows purchase + parts = total cost', async () => {
  await setup();
  battery = await mkPart(`Battery iPhone 14 ${uniq}`, 25, 3);
  screen = await mkPart(`Screen iPhone 14 ${uniq}`, 80, 2);
  await call('POST', '/api/phone-orders/import', { rows: [{ source: '2ndturn', order_ref: REF, category: 'phone', model: 'iPhone 14', storage: '128 Go', color: 'Midnight', purchase_date: '2026-12-19', tracking: '520993508685', price_before_tax: 304.99 }] });
  row = await getRow();
  assert.ok(row);
  // The owner's real case: the 2nd Turn iPhone 14 (order 6371699,
  // $304.99) needs a battery before it can be sold.
  const r = await call('POST', `/api/phone-orders/${row.id}/parts`, { part_item_id: battery.id, qty: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  eq2(r.body.unit_cost, 25, 'the part cost is frozen on the row');
  eq2(r.body.line_total, 25);
  const b = await getItem(battery.id);
  assert.equal(b.stock, 2, 'the battery left inventory at once');
  assert.equal(b.moves[0].reason, 'Used in refurb');
  assert.equal(b.moves[0].qty, -1);
  assert.match(b.moves[0].ref, new RegExp(REF), 'the stock move names the unit it went into');
  const after = await getRow();
  assert.equal(after.parts.length, 1);
  assert.equal(after.parts[0].part_name, battery.name);
  eq2(after.parts_total, 25);
  eq2(after.total_cost, 329.99, '304.99 purchase + 25 battery');
  // Not enough stock: refused clearly, and nothing moves.
  const big = await call('POST', `/api/phone-orders/${row.id}/parts`, { part_item_id: battery.id, qty: 5 });
  assert.equal(big.status, 400, JSON.stringify(big.body));
  assert.match(big.body.error || '', /Not enough stock/i);
  assert.equal((await getItem(battery.id)).stock, 2, 'the refused attach took nothing');
  assert.equal((await getRow()).parts.length, 1, 'the refused attach added no row');
  // A device or a service is not a part.
  const dev = await call('POST', '/api/items', { kind: 'device', brand: 'Apple', model: 'iPhone 13', serial: `IMEI-DEV-${uniq}`, grade: 'A', cost: 300, price: 600 });
  assert.equal(dev.status, 200, JSON.stringify(dev.body));
  assert.equal((await call('POST', `/api/phone-orders/${row.id}/parts`, { part_item_id: dev.body.id, qty: 1 })).status, 400, 'a device cannot be used as a part');
  const svc = await call('POST', '/api/items', { name: `Labour ${uniq}`, kind: 'service', price: 50 });
  assert.equal((await call('POST', `/api/phone-orders/${row.id}/parts`, { part_item_id: svc.body.id, qty: 1 })).status, 400, 'a service cannot be used as a part');
  // A $0-cost part is allowed and recorded at $0 — no price is invented.
  const free = await mkPart(`Screw kit ${uniq}`, 0, 1);
  const z = await call('POST', `/api/phone-orders/${row.id}/parts`, { part_item_id: free.id, qty: 1 });
  assert.equal(z.status, 200, JSON.stringify(z.body));
  eq2(z.body.unit_cost, 0);
  eq2((await getRow()).total_cost, 329.99, 'a $0 part changes no cost');
  assert.equal((await call('DELETE', `/api/attached-parts/${z.body.id}`)).status, 200);
  assert.equal((await getItem(free.id)).stock, 1, 'removing the $0 part puts it back');
  assert.equal((await getRow()).parts.length, 1);
});

test('add to stock: the device is created at purchase + parts, and the parts list follows it', async () => {
  await setup();
  row = await getRow();
  const r = await call('POST', `/api/phone-orders/${row.id}/add-to-stock`, { imei: `IMEI-RB-${uniq}`, battery_pct: 78, grade: 'B', price: 500 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const item = await getItem(r.body.item_id);
  eq2(item.cost, 329.99, 'device cost = 304.99 purchase + 25 battery');
  eq2(item.price, 500);
  assert.equal(item.attached_parts.length, 1, 'the parts list followed the device');
  assert.equal(item.attached_parts[0].part_item_id, battery.id);
  eq2(item.parts_total, 25);
  assert.equal(item.phone_order_id, row.id);
  assert.equal(item.moves.length, 1, 'still exactly one stock move on the device itself');
  row = await getRow();
  assert.equal(row.status, 'en_stock');
  eq2(row.total_cost, 329.99, 'the order row keeps showing the same total');
});

test('attach after stock moves the device cost directly; removing a part reverses stock and cost', async () => {
  await setup();
  row = await getRow();
  const itemId = row.item_id;
  const r = await call('POST', `/api/items/${itemId}/parts`, { part_item_id: screen.id, qty: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  let item = await getItem(itemId);
  eq2(item.cost, 409.99, '329.99 + the 80 screen');
  assert.equal(item.attached_parts.length, 2);
  const s = await getItem(screen.id);
  assert.equal(s.stock, 1);
  assert.equal(s.moves[0].reason, 'Used in refurb');
  assert.equal(s.moves[0].ref, `IMEI-RB-${uniq}`, 'the move names the device by its serial');
  // Remove the screen: stock comes back, cost drops back.
  const screenRow = item.attached_parts.find((p) => p.part_item_id === screen.id);
  assert.equal((await call('DELETE', `/api/attached-parts/${screenRow.id}`)).status, 200);
  item = await getItem(itemId);
  eq2(item.cost, 329.99);
  assert.equal(item.attached_parts.length, 1, 'only the battery remains');
  const s2 = await getItem(screen.id);
  assert.equal(s2.stock, 2, 'the screen is back in inventory');
  assert.equal(s2.moves[0].reason, 'Refurb return');
  // The order row agrees with the device fiche.
  eq2((await getRow()).total_cost, 329.99);
});

test('roles: a tech can do none of it; a manager can attach and remove', async () => {
  await setup();
  row = await getRow();
  await call('POST', '/api/users', { name: 'RB Manager', email: `rbmgr-${uniq}@x.com`, password: PASSWORD, role: 'manager' });
  await call('POST', '/api/users', { name: 'RB Tech', email: `rbtech-${uniq}@x.com`, password: PASSWORD, role: 'tech' });
  const batteryRow = (await getItem(row.item_id)).attached_parts[0];
  await asUser(`rbtech-${uniq}@x.com`);
  assert.equal((await call('POST', `/api/items/${row.item_id}/parts`, { part_item_id: screen.id, qty: 1 })).status, 403);
  assert.equal((await call('POST', `/api/phone-orders/${row.id}/parts`, { part_item_id: screen.id, qty: 1 })).status, 403);
  assert.equal((await call('DELETE', `/api/attached-parts/${batteryRow.id}`)).status, 403);
  await asUser(`rbmgr-${uniq}@x.com`);
  const r = await call('POST', `/api/items/${row.item_id}/parts`, { part_item_id: screen.id, qty: 1 });
  assert.equal(r.status, 200, 'a manager (the assistant API key level) can attach');
  assert.equal((await call('DELETE', `/api/attached-parts/${r.body.id}`)).status, 200, 'and remove');
  await asAdmin();
  const item = await getItem(row.item_id);
  eq2(item.cost, 329.99, 'the manager round-trip left the cost where it was');
  assert.equal((await getItem(screen.id)).stock, 2);
});

test('sale: profit comes out of the device cost once — the part is never sold — and a sold unit refuses parts both ways', async () => {
  await setup();
  row = await getRow();
  const today = (await call('GET', '/api/dashboard')).body.today;
  const rep = async () => (await call('GET', `/api/reports?from=${today}&to=${today}`)).body.sales;
  const phonesProfit = async () => (await call('GET', '/api/daily')).body.days.find((x) => x.date === today).phones_profit;
  const before = await rep(); const beforeDaily = await phonesProfit();
  const inv = await call('POST', '/api/invoices', { tax_inclusive: true, lines: [{ item_id: row.item_id, unit_price: 500 }], payments: [{ method: 'cash', amount: 500 }] });
  assert.equal(inv.status, 200, JSON.stringify(inv.body));
  assert.equal(inv.body.lines.length, 1, 'one invoice line only — the battery is not sold separately');
  assert.equal(inv.body.lines[0].item_id, row.item_id);
  eq2(inv.body.lines[0].unit_cost, 329.99, 'the device line carries purchase + battery');
  const after = await rep();
  eq2(after.revenue - before.revenue, 500, 'revenue is the phone alone');
  eq2(after.cogs - before.cogs, 329.99, 'COGS is the total cost, counted once');
  eq2(after.gross_profit - before.gross_profit, 170.01, 'cash profit = 500 − 329.99');
  eq2((await phonesProfit()) - beforeDaily, 170.01, 'Daily Phones profit agrees');
  assert.equal((await getItem(battery.id)).stock, 2, 'the sale did not touch the battery stock again');
  // Sold: no part in, no part out, through either door.
  const inR = await call('POST', `/api/items/${row.item_id}/parts`, { part_item_id: screen.id, qty: 1 });
  assert.equal(inR.status, 400, JSON.stringify(inR.body));
  assert.match(inR.body.error || '', /already sold/i);
  assert.equal((await call('POST', `/api/phone-orders/${row.id}/parts`, { part_item_id: screen.id, qty: 1 })).status, 400);
  const batteryRow = (await getItem(row.item_id)).attached_parts[0];
  assert.equal((await call('DELETE', `/api/attached-parts/${batteryRow.id}`)).status, 400, 'a part cannot come out of a sold unit');
  assert.equal((await getItem(battery.id)).stock, 2);
  eq2((await getItem(row.item_id)).cost, 329.99, 'the sold device keeps its cost');
});

test('a laptop order takes parts the same way, before and after stock-in', async () => {
  await setup();
  const lref = `RL-${uniq}`;
  await call('POST', '/api/phone-orders/import', { rows: [{ source: 'bestbuy', order_ref: lref, category: 'laptop', model: 'Lenovo IdeaPad Flex 5i 14', storage: 'i5 · 512 SSD · 16GB RAM', purchase_date: '2026-12-10', price_before_tax: 499.99 }] });
  const lrow = (await call('GET', '/api/phone-orders')).body.find((o) => o.order_ref === lref);
  const battBefore = (await getItem(battery.id)).stock;
  const r = await call('POST', `/api/phone-orders/${lrow.id}/parts`, { part_item_id: battery.id, qty: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await getItem(battery.id)).stock, battBefore - 1);
  const stocked = await call('POST', `/api/phone-orders/${lrow.id}/add-to-stock`, { price: 899 });
  assert.equal(stocked.status, 200, JSON.stringify(stocked.body));
  let item = await getItem(stocked.body.item_id);
  assert.notEqual(item.kind, 'device');
  eq2(item.cost, 524.99, 'laptop cost = 499.99 + 25 battery');
  assert.equal(item.attached_parts.length, 1);
  // After stock-in the item door works too (the product is the
  // phone order's unit), and removal reverses it.
  const r2 = await call('POST', `/api/items/${item.id}/parts`, { part_item_id: screen.id, qty: 1 });
  assert.equal(r2.status, 200, JSON.stringify(r2.body));
  eq2((await getItem(item.id)).cost, 604.99);
  assert.equal((await call('DELETE', `/api/attached-parts/${r2.body.id}`)).status, 200);
  item = await getItem(item.id);
  eq2(item.cost, 524.99);
  // Sell it: once its stock is gone the unit is sold, parts refuse.
  const inv = await call('POST', '/api/invoices', { tax_inclusive: true, lines: [{ item_id: item.id, unit_price: 899 }], payments: [{ method: 'cash', amount: 899 }] });
  assert.equal(inv.status, 200, JSON.stringify(inv.body));
  eq2(inv.body.lines[0].unit_cost, 524.99);
  assert.equal((await call('POST', `/api/items/${item.id}/parts`, { part_item_id: screen.id, qty: 1 })).status, 400, 'a sold laptop refuses parts');
});

test('the pages carry the feature: Add part buttons, the parts list and the total cost', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.ok(js.includes('function addPartModal'), 'the part picker exists');
  assert.ok(js.includes('data-addpart'), 'the pages render Add part buttons');
  assert.ok(js.includes('/parts`'), 'the pages post to the parts routes');
  assert.ok(js.includes('data-unpart'), 'attached parts render a Remove button');
  assert.ok(js.includes('/attached-parts/'), 'removal calls the detach route');
  assert.ok(js.includes('Parts added'), 'the lists are labelled');
  assert.ok(js.includes('Total cost'), 'the total cost shows on the fiche');
  assert.ok(js.includes('Parts added (refurb)'), 'the item page has the refurb card');
});
