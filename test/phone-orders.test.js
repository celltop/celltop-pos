'use strict';
// Phone orders (2026-12-24): phones, laptops and watches bought online
// (Best Buy, 2nd Turn) are followed on their own page until the unit
// is in hand, then "Add to stock" creates the real device or product
// at the order's before-tax cost. The page is the owner's alone:
// managers and techs are refused by the API and see no menu entry —
// the one exception is the bulk import, which accepts manager because
// the shop's assistant feeds the table through its (manager) API key.
// Only phones, laptops and watches may be imported: games and other
// extras on an order are filtered out. Re-importing an order inserts
// nothing twice. These tests fail without the change: there is no
// /phone-orders route.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-phone-orders-test-'));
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
const BB = `BB-${uniq}`;
const setup = async () => {
  let r = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  if (r.status !== 200) r = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
};
const asUser = async (email) => { await call('POST', '/api/login', { email, password: PASSWORD }); };
const asAdmin = () => asUser(EMAIL);

test('import stores one row per unit, filters out games and accessories, and a re-import inserts nothing twice', async () => {
  await setup();
  const rows = [
    { source: 'bestbuy', order_ref: BB, category: 'phone', model: 'Galaxy S23', storage: '128 Go', color: 'Crème', purchase_date: '2026-12-23', tracking: '520999209817', price_before_tax: 274.99, units: 2 },
    { source: 'bestbuy', order_ref: BB, category: 'phone', model: 'iPhone 15', storage: '128 Go', color: 'Blue', purchase_date: '2026-12-23', tracking: '520999209817', price_before_tax: 500 },
    { source: 'bestbuy', order_ref: BB, category: 'game', model: 'Red Dead Redemption PS5', purchase_date: '2026-12-23', price_before_tax: 19.99 },
    { source: 'bestbuy', order_ref: BB, category: 'accessory', model: 'Phone Case', purchase_date: '2026-12-23', price_before_tax: 15 },
    { source: '2ndturn', order_ref: `TT-${uniq}`, category: 'watch', model: 'Watch Series 10', storage: '46 mm', color: 'Jet Black', purchase_date: '2026-12-22', tracking: '520997814048', price_before_tax: 159.99 },
  ];
  let r = await call('POST', '/api/phone-orders/import', { rows });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.inserted, 4, 'two S23 units + one iPhone + one watch');
  assert.equal(r.body.filtered, 2, 'the game and the accessory are filtered out');
  const list = (await call('GET', '/api/phone-orders')).body;
  const mine = list.filter((o) => o.order_ref === BB || o.order_ref === `TT-${uniq}`);
  assert.equal(mine.length, 4);
  assert.equal(mine.filter((o) => o.model === 'Galaxy S23').length, 2, 'one row per physical unit');
  assert.ok(mine.every((o) => o.status === 'en_route' && o.received_date === null && o.item_id === null));
  assert.ok(!mine.some((o) => /Red Dead|Case/.test(o.model)), 'no game or accessory row stored');
  // Re-import of the very same payload: nothing new, everything skipped.
  r = await call('POST', '/api/phone-orders/import', { rows });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.inserted, 0);
  assert.equal(r.body.skipped, 4);
  const after = (await call('GET', '/api/phone-orders')).body.filter((o) => o.order_ref === BB || o.order_ref === `TT-${uniq}`);
  assert.equal(after.length, 4, 'still four rows — no duplicates');
});

test('import validation: an unknown source is refused and an empty list is refused', async () => {
  await setup();
  assert.equal((await call('POST', '/api/phone-orders/import', { rows: [] })).status, 400);
  const r = await call('POST', '/api/phone-orders/import', { rows: [{ source: 'amazon', order_ref: `X-${uniq}`, model: 'iPhone 15', price_before_tax: 1 }] });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.match(r.body.error || '', /source/i);
});

test('roles: a manager can import but cannot list, stock-in or edit; a tech cannot even import', async () => {
  await setup();
  await call('POST', '/api/users', { name: 'PO Manager', email: `pomgr-${uniq}@x.com`, password: PASSWORD, role: 'manager' });
  await call('POST', '/api/users', { name: 'PO Tech', email: `potech-${uniq}@x.com`, password: PASSWORD, role: 'tech' });
  const rows = [{ source: '2ndturn', order_ref: `RL-${uniq}`, category: 'phone', model: 'Pixel 9 Pro', storage: '128 Go', color: 'Obsidian', purchase_date: '2026-12-21', tracking: '520995888960', price_before_tax: 316.99 }];
  // Manager: the import door is open (the assistant's API key is manager)…
  await asUser(`pomgr-${uniq}@x.com`);
  let r = await call('POST', '/api/phone-orders/import', { rows });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.inserted, 1);
  // …but the owner's page data is not: list, add-to-stock and edit refuse.
  assert.equal((await call('GET', '/api/phone-orders')).status, 403);
  await asAdmin();
  const row = (await call('GET', '/api/phone-orders')).body.find((o) => o.order_ref === `RL-${uniq}`);
  assert.ok(row);
  await asUser(`pomgr-${uniq}@x.com`);
  assert.equal((await call('POST', `/api/phone-orders/${row.id}/add-to-stock`, { imei: `IMEI-MGR-${uniq}` })).status, 403);
  assert.equal((await call('PUT', `/api/phone-orders/${row.id}`, { received_date: '2026-12-24' })).status, 403);
  // Tech: refused everywhere, import included.
  await asUser(`potech-${uniq}@x.com`);
  assert.equal((await call('GET', '/api/phone-orders')).status, 403);
  assert.equal((await call('POST', '/api/phone-orders/import', { rows })).status, 403);
  assert.equal((await call('POST', `/api/phone-orders/${row.id}/add-to-stock`, { imei: `IMEI-TECH-${uniq}` })).status, 403);
  await asAdmin();
  // Nothing was stocked in by the refused calls.
  const after = (await call('GET', '/api/phone-orders')).body.find((o) => o.id === row.id);
  assert.equal(after.status, 'en_route');
  assert.equal(after.item_id, null);
});

test('add to stock: a phone becomes a device with the typed IMEI and battery, the order cost, exactly one stock move', async () => {
  await setup();
  const ref = `AS-${uniq}`;
  await call('POST', '/api/phone-orders/import', { rows: [{ source: 'bestbuy', order_ref: ref, category: 'phone', model: 'iPhone 15 Pro Max', storage: '512 Go', color: 'Titane blanc', purchase_date: '2026-12-18', tracking: '269995046', price_before_tax: 649.99, note: 'reçu boîte Pixel 7a' }] });
  const row = (await call('GET', '/api/phone-orders')).body.find((o) => o.order_ref === ref);
  // No IMEI, no stock-in.
  assert.equal((await call('POST', `/api/phone-orders/${row.id}/add-to-stock`, { battery_pct: 95, price: 999 })).status, 400);
  const today = (await call('GET', '/api/dashboard')).body.today;
  const r = await call('POST', `/api/phone-orders/${row.id}/add-to-stock`, { imei: `IMEI-AS-${uniq}`, battery_pct: 95, grade: 'B', price: 999 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, 'en_stock');
  assert.equal(r.body.received_date, today, 'received date is today (shop timezone)');
  assert.ok(r.body.item_id);
  const item = (await call('GET', `/api/items/${r.body.item_id}`)).body;
  assert.equal(item.kind, 'device');
  assert.equal(item.brand, 'Apple');
  assert.equal(item.model, 'iPhone 15 Pro Max');
  assert.equal(item.storage, '512 Go');
  assert.equal(item.color, 'Titane blanc');
  assert.equal(item.battery_pct, 95);
  assert.equal(item.grade, 'B');
  assert.equal(Number(item.cost), 649.99, 'cost is the order price before tax');
  assert.equal(Number(item.price), 999, 'the sale price typed at stock-in is the item price');
  assert.equal(item.stock, 1);
  assert.equal(item.moves.length, 1, 'exactly one stock movement');
  assert.equal(item.serials.length, 1);
  assert.equal(item.serials[0].serial, `IMEI-AS-${uniq}`);
  // A second stock-in of the same row is refused, and the same IMEI
  // cannot be stocked in twice from another row either.
  assert.equal((await call('POST', `/api/phone-orders/${row.id}/add-to-stock`, { imei: `IMEI-OTHER-${uniq}`, price: 999 })).status, 400);
  const ref2 = `AS2-${uniq}`;
  await call('POST', '/api/phone-orders/import', { rows: [{ source: 'bestbuy', order_ref: ref2, category: 'phone', model: 'iPhone 15 Pro Max', storage: '512 Go', color: 'Titane blanc', purchase_date: '2026-12-18', price_before_tax: 649.99 }] });
  const row2 = (await call('GET', '/api/phone-orders')).body.find((o) => o.order_ref === ref2);
  const dup = await call('POST', `/api/phone-orders/${row2.id}/add-to-stock`, { imei: `IMEI-AS-${uniq}`, price: 999 });
  assert.equal(dup.status, 400, JSON.stringify(dup.body));
  assert.match(dup.body.error || '', /already exists/i);
  const row2After = (await call('GET', '/api/phone-orders')).body.find((o) => o.id === row2.id);
  assert.equal(row2After.status, 'en_route', 'the refused stock-in leaves the row untouched');
});

test('add to stock: a watch becomes a device too; a laptop becomes an ordinary product with no serial', async () => {
  await setup();
  const wref = `WA-${uniq}`;
  await call('POST', '/api/phone-orders/import', { rows: [{ source: '2ndturn', order_ref: wref, category: 'watch', model: 'Watch Series 10', storage: '46 mm', color: 'Jet Black', purchase_date: '2026-12-22', tracking: '520997814048', price_before_tax: 159.99 }] });
  const wrow = (await call('GET', '/api/phone-orders')).body.find((o) => o.order_ref === wref);
  const wr = await call('POST', `/api/phone-orders/${wrow.id}/add-to-stock`, { imei: `SER-WA-${uniq}`, battery_pct: 100, grade: 'A', price: 299 });
  assert.equal(wr.status, 200, JSON.stringify(wr.body));
  const witem = (await call('GET', `/api/items/${wr.body.item_id}`)).body;
  assert.equal(witem.kind, 'device');
  assert.equal(witem.brand, 'Apple');
  assert.equal(Number(witem.cost), 159.99);
  assert.equal(Number(witem.price), 299, 'the watch carries the sale price typed at stock-in');
  assert.equal(witem.stock, 1);

  const lref = `LA-${uniq}`;
  await call('POST', '/api/phone-orders/import', { rows: [{ source: 'bestbuy', order_ref: lref, category: 'laptop', model: 'Lenovo IdeaPad Flex 5i 14', storage: 'i5 · 512 SSD · 16GB RAM', purchase_date: '2026-12-10', price_before_tax: 499.99 }] });
  const lrow = (await call('GET', '/api/phone-orders')).body.find((o) => o.order_ref === lref);
  // No IMEI is asked for a laptop — and none may be recorded.
  const lr = await call('POST', `/api/phone-orders/${lrow.id}/add-to-stock`, { price: 899 });
  assert.equal(lr.status, 200, JSON.stringify(lr.body));
  const litem = (await call('GET', `/api/items/${lr.body.item_id}`)).body;
  assert.notEqual(litem.kind, 'device');
  assert.equal(litem.category, 'Laptop');
  assert.equal(litem.stock, 1);
  assert.equal(litem.moves.length, 1, 'exactly one stock movement');
  assert.equal(litem.serials.length, 0, 'a laptop carries no serial');
  assert.equal(Number(litem.cost), 499.99);
  assert.equal(Number(litem.price), 899, 'the laptop carries the sale price typed at stock-in');
  assert.equal(litem.no_low_stock_alert, 1, 'laptops never alert when low');
});

// The sale price is set at stock-in, by hand, like the IMEI — the
// first unit stocked in without one sat in inventory at $0. Stock-in
// refuses an empty or $0 price, and once an identical unit is in
// stock the list suggests its price for the next one. Fails without
// the change: add-to-stock used to create the item priced 0 and
// the list carried no suggested_price.
test('add to stock: a sale price is required, and an identical unit in stock suggests its price', async () => {
  await setup();
  const ref = `SP-${uniq}`;
  await call('POST', '/api/phone-orders/import', { rows: [{ source: 'bestbuy', order_ref: ref, category: 'phone', model: 'iPhone 18 Pro Max', storage: '256 Go', color: 'Noir', purchase_date: '2026-12-18', price_before_tax: 1499.99 }] });
  const row = (await call('GET', '/api/phone-orders')).body.find((o) => o.order_ref === ref);
  assert.equal(row.suggested_price, null, 'no identical unit in stock yet, no suggestion');
  // No price at all, and a $0 price: both refused, nothing created.
  let r = await call('POST', `/api/phone-orders/${row.id}/add-to-stock`, { imei: `IMEI-SP-${uniq}`, battery_pct: 100 });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.match(r.body.error || '', /sale price/i);
  r = await call('POST', `/api/phone-orders/${row.id}/add-to-stock`, { imei: `IMEI-SP-${uniq}`, battery_pct: 100, price: 0 });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.match(r.body.error || '', /sale price/i);
  let after = (await call('GET', '/api/phone-orders')).body.find((o) => o.id === row.id);
  assert.equal(after.status, 'en_route', 'the refused stock-ins leave the row untouched');
  assert.equal(after.item_id, null);
  // With a price, the unit stocks in and the item carries it.
  r = await call('POST', `/api/phone-orders/${row.id}/add-to-stock`, { imei: `IMEI-SP-${uniq}`, battery_pct: 100, price: 1800 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const item = (await call('GET', `/api/items/${r.body.item_id}`)).body;
  assert.equal(Number(item.price), 1800, 'the created device sells at the typed price, not $0');
  // A second unit of the same phone (same model, storage, colour)
  // is suggested the first unit's price; another colour is not.
  const ref2 = `SP2-${uniq}`;
  await call('POST', '/api/phone-orders/import', { rows: [
    { source: 'bestbuy', order_ref: ref2, category: 'phone', model: 'iPhone 18 Pro Max', storage: '256 Go', color: 'Noir', purchase_date: '2026-12-19', price_before_tax: 1499.99 },
    { source: 'bestbuy', order_ref: ref2, category: 'phone', model: 'iPhone 18 Pro Max', storage: '256 Go', color: 'Blanc', purchase_date: '2026-12-19', price_before_tax: 1499.99 },
  ] });
  const rows2 = (await call('GET', '/api/phone-orders')).body.filter((o) => o.order_ref === ref2);
  assert.equal(rows2.find((o) => o.color === 'Noir').suggested_price, 1800, 'the twin in stock suggests its $1,800');
  assert.equal(rows2.find((o) => o.color === 'Blanc').suggested_price, null, 'a different colour has no twin, no suggestion');
  // Laptops suggest too, matched on model and specs.
  const lref = `SP3-${uniq}`;
  await call('POST', '/api/phone-orders/import', { rows: [{ source: 'bestbuy', order_ref: lref, category: 'laptop', model: 'Lenovo IdeaPad Flex 5i 14', storage: 'i5 · 512 SSD · 16GB RAM', purchase_date: '2026-12-10', price_before_tax: 499.99 }] });
  const lrow = (await call('GET', '/api/phone-orders')).body.find((o) => o.order_ref === lref);
  assert.equal(lrow.suggested_price, 899, 'the laptop already stocked in at $899 suggests its price');
});

test('the received date stays editable by hand, admin only', async () => {
  await setup();
  const ref = `RD-${uniq}`;
  await call('POST', '/api/phone-orders/import', { rows: [{ source: '2ndturn', order_ref: ref, category: 'phone', model: 'Galaxy S25', storage: '128 Go', color: 'Mint', purchase_date: '2026-12-22', price_before_tax: 388.68 }] });
  const row = (await call('GET', '/api/phone-orders')).body.find((o) => o.order_ref === ref);
  let r = await call('PUT', `/api/phone-orders/${row.id}`, { received_date: '2026-12-24' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.received_date, '2026-12-24');
  r = await call('PUT', `/api/phone-orders/${row.id}`, { received_date: 'not-a-date' });
  assert.equal(r.status, 400);
  r = await call('PUT', `/api/phone-orders/${row.id}`, { received_date: null });
  assert.equal(r.status, 200);
  assert.equal(r.body.received_date, null, 'the date can be cleared again');
});

// Neither Best Buy nor 2nd Turn reports a delivery date, so a unit
// can be stocked in by hand before its order row knows. An import
// row that names the unit (unit_seq) and explicitly sets status,
// received_date, item_id, tracking or note updates that unit only;
// a plain re-import still changes nothing. Fails without the
// change: the update fields used to be ignored with the duplicate
// row.
test('import updates status, received date, item link, tracking and note of one named unit only', async () => {
  await setup();
  const ref = `UP-${uniq}`;
  const base = { source: 'bestbuy', order_ref: ref, category: 'phone', model: 'Pixel 9 Pro', storage: '128 Go', color: 'Obsidian', purchase_date: '2026-12-21', tracking: '520995888960', price_before_tax: 316.99, units: 2 };
  let r = await call('POST', '/api/phone-orders/import', { rows: [base] });
  assert.equal(r.body.inserted, 2);
  r = await call('POST', '/api/phone-orders/import', { rows: [base] });
  assert.equal(r.body.inserted, 0);
  assert.equal(r.body.updated, 0, 'a plain re-import updates nothing');
  let rows = (await call('GET', '/api/phone-orders')).body.filter((o) => o.order_ref === ref);
  assert.equal(rows.length, 2);
  assert.ok(rows.every((o) => o.status === 'en_route' && !o.received_date && !o.item_id), 'both units start in transit, undated, unlinked');
  r = await call('POST', '/api/phone-orders/import', { rows: [{ ...base, unit_seq: 1, status: 'en_stock', received_date: '2026-12-22', item_id: 424242 }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.updated, 1, 'exactly the named unit was updated');
  rows = (await call('GET', '/api/phone-orders')).body.filter((o) => o.order_ref === ref).sort((a, b) => a.unit_seq - b.unit_seq);
  assert.equal(rows[0].status, 'en_stock');
  assert.equal(rows[0].received_date, '2026-12-22');
  assert.equal(rows[0].item_id, 424242);
  assert.equal(rows[1].status, 'en_route', 'the second unit is untouched');
  assert.equal(rows[1].received_date, null);
  assert.equal(rows[1].item_id, null);
  r = await call('POST', '/api/phone-orders/import', { rows: [{ ...base, status: 'en_stock' }] });
  assert.equal(r.status, 400, 'update fields without unit_seq are refused');
  r = await call('POST', '/api/phone-orders/import', { rows: [{ ...base, unit_seq: 2, status: 'lost' }] });
  assert.equal(r.status, 400, 'an unknown status is refused');
  r = await call('POST', '/api/phone-orders/import', { rows: [{ ...base, unit_seq: 3, status: 'en_stock' }] });
  assert.equal(r.status, 400, 'a unit_seq past the row\'s units is refused');
  // Tracking is a follow-up fact too: a seller's shipment number
  // first taken for the carrier's tracking can be replaced by the
  // real numbers on the one unit they belong to.
  r = await call('POST', '/api/phone-orders/import', { rows: [{ ...base, unit_seq: 2, tracking: '520993544045, 2003830656477564' }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.updated, 1, 'exactly the named unit got the corrected tracking');
  rows = (await call('GET', '/api/phone-orders')).body.filter((o) => o.order_ref === ref).sort((a, b) => a.unit_seq - b.unit_seq);
  assert.equal(rows[1].tracking, '520993544045, 2003830656477564');
  assert.equal(rows[0].tracking, '520995888960', 'the other unit keeps its tracking');
  assert.equal(rows[1].status, 'en_route', 'a tracking-only update touches nothing else');
  // Tracking without unit_seq is no update at all: every ordinary
  // row carries a tracking value, so a re-import that merely shows
  // a different one stays the usual no-op and changes nothing.
  r = await call('POST', '/api/phone-orders/import', { rows: [{ ...base, tracking: '520993544045' }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.updated, 0, 'no unit named, no tracking rewritten');
  rows = (await call('GET', '/api/phone-orders')).body.filter((o) => o.order_ref === ref).sort((a, b) => a.unit_seq - b.unit_seq);
  assert.equal(rows[0].tracking, '520995888960');
  assert.equal(rows[1].tracking, '520993544045, 2003830656477564');
  // The note follows the same rule: corrected on the named unit
  // only (a dispute note written before the facts were checked),
  // and a plain re-import carrying another note changes nothing.
  r = await call('POST', '/api/phone-orders/import', { rows: [{ ...base, unit_seq: 1, note: 'reçu — seul le deuxième article manque' }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.updated, 1, 'exactly the named unit got the corrected note');
  rows = (await call('GET', '/api/phone-orders')).body.filter((o) => o.order_ref === ref).sort((a, b) => a.unit_seq - b.unit_seq);
  assert.equal(rows[0].note, 'reçu — seul le deuxième article manque');
  assert.equal(rows[1].note, null, 'the other unit keeps its (empty) note');
  r = await call('POST', '/api/phone-orders/import', { rows: [{ ...base, note: 'autre note' }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.updated, 0, 'no unit named, no note rewritten');
  rows = (await call('GET', '/api/phone-orders')).body.filter((o) => o.order_ref === ref).sort((a, b) => a.unit_seq - b.unit_seq);
  assert.equal(rows[0].note, 'reçu — seul le deuxième article manque');
});

// The tracking cell is client-side only, so this test pulls the
// trackingLinks renderer out of public/app.js and runs it with a
// stubbed esc, like the receipt80 test in app.test.js. It fails
// without the change: the cell used to print the raw comma-joined
// string on one wide line.
test('tracking numbers render stacked, one per line, each linking to its own carrier', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const start = js.indexOf('function trackingLinks(tracking, pickId) {');
  assert.notEqual(start, -1, 'trackingLinks missing from public/app.js');
  let depth = 0; let end = -1;
  for (let k = start; k < js.length; k++) {
    if (js[k] === '{') depth++;
    if (js[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, 'could not find the end of trackingLinks');
  const escStub = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const trackingLinks = new Function('esc', js.slice(start, end) + '; return trackingLinks;')(escStub);
  const six = '520999209817, 520999209825,520999209833 , 520999209783,520999209841,520999209791';
  const html = trackingLinks(six);
  assert.equal((html.match(/<a class="track-link"/g) || []).length, 6, 'six numbers, six links');
  assert.ok(html.includes('href="https://www.purolator.com/en/shipping/tracker?pins=520999209817"'), 'each link opens the Purolator tracker for its number');
  assert.ok(html.includes('target="_blank" rel="noopener"'), 'links open in a new tab');
  assert.ok(!html.includes(', '), 'no comma-joined run of numbers is left');
  const one = trackingLinks('520997814048');
  assert.equal((one.match(/<a class="track-link"/g) || []).length, 1, 'a single number stays a single link');
  assert.ok(one.includes('pins=520997814048'));
  // A 16-digit number is Canada Post, not Purolator.
  const cp = trackingLinks('2003830656477564');
  assert.equal((cp.match(/<a class="track-link"/g) || []).length, 1, 'a 16-digit number links once');
  assert.ok(cp.includes('href="https://www.canadapost-postescanada.ca/track-reperage/en#/search?searchFor=2003830656477564"'), 'the link opens the Canada Post tracker');
  assert.ok(!cp.includes('purolator'), 'a Canada Post number never points at Purolator');
  // A number in no carrier format — a seller's shipment number —
  // stays plain text: no link to the wrong carrier.
  const plain = trackingLinks('269995046');
  assert.ok(!plain.includes('<a '), 'an unknown format gets no link');
  assert.ok(plain.includes('269995046'), 'the number itself still shows');
  const mixed = trackingLinks('520990177914, 2003830656477564, 269868456');
  assert.equal((mixed.match(/<a class="track-link"/g) || []).length, 2, 'a mixed list links only the two carrier numbers');
  assert.ok(mixed.includes('pins=520990177914') && mixed.includes('searchFor=2003830656477564'));
  assert.equal(trackingLinks(''), '—', 'no tracking shows a dash');
  assert.equal(trackingLinks(null), '—');
  assert.equal(trackingLinks(' , '), '—', 'blank entries are dropped');
  // The page cell uses the renderer, and the links stack via CSS.
  assert.ok(js.includes('${trackingLinks(o.tracking, o.id)}'), 'the Phone Orders cell renders through trackingLinks');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.css'), 'utf8');
  assert.match(css, /\.track-link\s*\{\s*display:\s*block/, 'tracking links stack one per line');
});

test('the Phone Orders page is routed, admin-gated in the shell, and its modal asks IMEI and battery for a phone', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.ok(js.includes("['#/phone-orders', 'Phone Orders', 'admin']"), 'the menu entry exists and is admin-only');
  assert.ok(js.includes('[/^\\/phone-orders$/, pagePhoneOrders]'), 'the route exists');
  assert.ok(js.includes("[/^\\/phone-orders/, 'admin']"), 'the shell refuses the page below admin');
  const start = js.indexOf('async function pagePhoneOrders');
  assert.notEqual(start, -1, 'pagePhoneOrders exists');
  const page = js.slice(start, js.indexOf('function phoneOrderStockModal', start));
  for (const col of ['Model', 'Purchase date', 'Tracking', 'Price before tax', 'Received date', 'Storage', 'Color', 'Add to stock']) {
    assert.ok(page.includes(col), `the table shows ${col}`);
  }
  const mstart = js.indexOf('function phoneOrderStockModal');
  const modalSrc = js.slice(mstart, js.indexOf('// Reception', mstart));
  assert.ok(modalSrc.includes("inp('imei'"), 'the modal asks for the IMEI');
  assert.ok(modalSrc.includes("inp('battery_pct'"), 'the modal asks for the battery %');
  assert.ok(modalSrc.includes("inp('price'"), 'the modal asks for the sale price');
  assert.ok(modalSrc.includes('Sale price'), 'the sale price field is labelled');
  assert.ok(modalSrc.includes('o.suggested_price'), 'the sale price opens pre-filled from an identical unit in stock');
  assert.ok(modalSrc.includes("o.category === 'laptop'"), 'a laptop row skips the IMEI form');
});
