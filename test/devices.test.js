'use strict';
// Unique devices (2026-12-09): phones and computers sold as single units
// — "New device" in Inventory, one serial / IMEI each, stock of 1,
// grade A/B/C, battery %, color, storage. The serial is the thing that
// can only sell once: selling at the till marks it sold and prints the
// IMEI, battery and grade on the invoice line (composed server-side, so
// the cashier cannot erase them); a second sale fails; voiding the sale
// puts the serial back in stock. Attaching a device to a repair reserves
// it the same way, and removing it frees it again.
// These tests fail without the change: no device kind, no serial link
// to a sale, and the same phone could be sold twice.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-devices-test-'));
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
  if (!app) {
    base = process.env.TEST_URL.replace(/\/$/, '');
    // Shared instance: another test file may still be setting it up, so
    // wait for setup to finish instead of racing it.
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
    const l = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
    assert.equal(l.status, 200, JSON.stringify(l.body));
    return;
  }
  server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`;
  const s = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  cookie = '';
  const l = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(l.status, 200, JSON.stringify(l.body));
});
test.after(() => server?.close());

const device = (serial, extra = {}) => ({
  kind: 'device', brand: 'Apple', model: 'iPhone 13', serial,
  battery_pct: 85, grade: 'A', color: 'Noir', storage: '128 Go',
  price: 250, cost: 150, ...extra,
});
// Serials unique to this run: the Cloudflare instance is shared and its
// data survives between runs, so fixed IMEIs would collide with the
// previous run's devices and fail the duplicate guard.
const RUN = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
const S = (n) => `352${RUN}${String(n).padStart(6, '0')}`; // 15 digits
let d1; let d2; let d2Invoice;

test('New device: stock 1, composed name, serial in stock', async () => {
  const r = await call('POST', '/api/items', device(S(1)));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  d1 = r.body;
  assert.equal(d1.kind, 'device');
  assert.equal(d1.stock, 1);
  assert.equal(d1.name, 'Apple iPhone 13 · 128 Go · Noir');
  assert.equal(d1.category, 'Phones');
  assert.equal(d1.subcategory, 'Apple');
  assert.equal(d1.model, 'iPhone 13');
  assert.equal(d1.brand, 'Apple');
  assert.equal(d1.battery_pct, 85);
  assert.equal(d1.grade, 'A');
  assert.equal(d1.serials.length, 1);
  assert.equal(d1.serials[0].serial, S(1));
  assert.equal(d1.serials[0].status, 'in_stock');
});

test('New device: a laptop keeps its Laptop category', async () => {
  const r = await call('POST', '/api/items', device(S(21), { brand: 'Dell', model: 'XPS 13', category: 'Laptop' }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.kind, 'device');
  assert.equal(r.body.category, 'Laptop');
  assert.equal(r.body.subcategory, 'Dell');
  assert.equal(r.body.stock, 1);
});

test('New device: duplicate serial refused', async () => {
  const r = await call('POST', '/api/items', device(S(1), { model: 'iPhone 12' }));
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.match(r.body.error || '', /already exists/);
});

test('New device: validation — serial, grade and battery', async () => {
  assert.equal((await call('POST', '/api/items', device(''))).status, 400);
  const noSerial = device(S(11)); delete noSerial.serial;
  assert.equal((await call('POST', '/api/items', noSerial)).status, 400);
  assert.equal((await call('POST', '/api/items', device(S(12), { grade: 'D' }))).status, 400);
  assert.equal((await call('POST', '/api/items', device(S(13), { battery_pct: 150 }))).status, 400);
  assert.equal((await call('POST', '/api/items', device(S(14), { battery_pct: -5 }))).status, 400);
});

test('Till sale: IMEI, battery and grade on the invoice line; serial sold, stock 0', async () => {
  const inv = (await call('POST', '/api/invoices', { lines: [{ item_id: d1.id }] })).body;
  assert.ok(inv.id, JSON.stringify(inv));
  const saved = (await call('GET', `/api/invoices/${inv.id}`)).body;
  assert.equal(saved.lines.length, 1);
  assert.ok(saved.lines[0].description.includes(S(1)));
  assert.match(saved.lines[0].description, /Batterie 85%/);
  assert.match(saved.lines[0].description, /Grade A/);
  const after = (await call('GET', `/api/items/${d1.id}`)).body;
  assert.equal(after.stock, 0);
  assert.equal(after.serials[0].status, 'sold');
});

test('Till sale: the same device cannot be sold twice', async () => {
  const r = await call('POST', '/api/invoices', { lines: [{ item_id: d1.id }] });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.match(r.body.error || '', /already sold/);
});

test('Till sale: cashier description is kept, device facts are appended', async () => {
  d2 = (await call('POST', '/api/items', device(S(2)))).body;
  assert.ok(d2.id, JSON.stringify(d2));
  d2Invoice = (await call('POST', '/api/invoices', { lines: [{ item_id: d2.id, description: 'Super deal' }] })).body;
  assert.ok(d2Invoice.id, JSON.stringify(d2Invoice));
  const saved = (await call('GET', `/api/invoices/${d2Invoice.id}`)).body;
  assert.match(saved.lines[0].description, /Super deal/);
  assert.ok(saved.lines[0].description.includes(S(2)));
  assert.match(saved.lines[0].description, /Grade A/);
});

test('Till sale: a device sells one at a time', async () => {
  const d3 = (await call('POST', '/api/items', device(S(3)))).body;
  const r = await call('POST', '/api/invoices', { lines: [{ item_id: d3.id, qty: 2 }] });
  assert.equal(r.status, 400, JSON.stringify(r.body));
});

test('Voiding the sale puts the serial back in stock, and it sells again', async () => {
  const v = await call('POST', `/api/invoices/${d2Invoice.id}/void`);
  assert.equal(v.status, 200, JSON.stringify(v.body));
  const after = (await call('GET', `/api/items/${d2.id}`)).body;
  assert.equal(after.stock, 1);
  assert.equal(after.serials[0].status, 'in_stock');
  const again = await call('POST', '/api/invoices', { lines: [{ item_id: d2.id }] });
  assert.equal(again.status, 200, JSON.stringify(again.body));
});

test('Repair: attaching a device reserves its serial; removing it frees it', async () => {
  const cust = (await call('POST', '/api/customers', { first_name: 'Ana', phone: '514-555-0100' })).body;
  const tk = (await call('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 13', issue: 'cracked' })).body;
  assert.ok(tk.id, JSON.stringify(tk));
  const d4 = (await call('POST', '/api/items', device(S(4)))).body;
  const added = await call('POST', `/api/tickets/${tk.id}/items`, { item_id: d4.id });
  assert.equal(added.status, 200, JSON.stringify(added.body));
  let item = (await call('GET', `/api/items/${d4.id}`)).body;
  assert.equal(item.serials[0].status, 'sold');
  // The till cannot sell it while it is on the repair.
  assert.equal((await call('POST', '/api/invoices', { lines: [{ item_id: d4.id }] })).status, 400);
  const lineId = (await call('GET', `/api/tickets/${tk.id}`)).body.items[0].id;
  const removed = await call('DELETE', `/api/tickets/${tk.id}/items/${lineId}`);
  assert.equal(removed.status, 200, JSON.stringify(removed.body));
  item = (await call('GET', `/api/items/${d4.id}`)).body;
  assert.equal(item.serials[0].status, 'in_stock');
  assert.equal(item.stock, 1);
});

test('Repair invoice: the device bills with its IMEI', async () => {
  const cust = (await call('POST', '/api/customers', { first_name: 'Bob', phone: '514-555-0200' })).body;
  const tk = (await call('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 13', issue: 'cracked' })).body;
  const d5 = (await call('POST', '/api/items', device(S(5)))).body;
  assert.equal((await call('POST', `/api/tickets/${tk.id}/items`, { item_id: d5.id })).status, 200);
  const inv = (await call('POST', `/api/tickets/${tk.id}/invoice`)).body;
  assert.ok(inv.id, JSON.stringify(inv));
  const saved = (await call('GET', `/api/invoices/${inv.id}`)).body;
  assert.ok(saved.lines[0].description.includes(S(5)));
  assert.match(saved.lines[0].description, /Batterie 85%/);
});

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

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

test('Inventory has a New device button next to New item', () => {
  const inv = extractFunction(js, 'pageInventory');
  assert.ok(inv.includes('id="newdev"'), 'no New device button in Inventory');
  assert.ok(inv.includes('+ New device'), 'New device button has no label');
  assert.ok(inv.includes('newDevice('), 'New device button does not open the device form');
  assert.ok(inv.includes("['device', 'Devices']"), 'kind filter has no Devices option');
});

test('New device form asks for brand, model, serial, battery, grade, color, storage', () => {
  const f = extractFunction(js, 'newDevice');
  for (const field of ["inp('brand'", "inp('model'", "inp('serial'", "inp('battery_pct'", "sel('grade'", "inp('color'", "inp('storage'", "inp('price'"]) {
    assert.ok(f.includes(field), 'New device form is missing: ' + field);
  }
  assert.ok(f.includes("kind: 'device'"), 'New device form does not save kind=device');
});

test('New device form asks for the category and offers Laptop', () => {
  const f = extractFunction(js, 'newDevice');
  assert.ok(f.includes("inp('category'"), 'New device form is missing the category field');
  assert.ok(f.includes('devcats'), 'New device form has no category suggestion list');
  assert.ok(f.includes("'Laptop'"), 'New device form does not offer the Laptop category');
  assert.ok(f.includes("inp('category', 'Phones'"), 'New device category does not default to Phones');
});

test('Till: sold devices cannot be added, device lines stay at qty 1', () => {
  const pos = extractFunction(js, 'pagePOS');
  assert.ok(pos.includes("i.kind === 'device' && i.stock <= 0"), 'sold devices are not flagged on the tiles');
  assert.ok(pos.includes('is already sold'), 'till does not block a sold device');
  assert.ok(pos.includes('is already in the cart'), 'till does not block adding a device twice');
  assert.ok(pos.includes("kind: i.kind"), 'cart lines do not carry the item kind');
  assert.ok(pos.includes("line.kind === 'device' ? 1"), 'device quantity is not clamped to 1');
});

test('Edit item form handles devices', () => {
  const f = extractFunction(js, 'editItem');
  assert.ok(f.includes("'Device (unique, serialized)'"), 'edit form has no device type');
  assert.ok(f.includes('devfields'), 'edit form has no device fields block');
  assert.ok(f.includes("kindSel.value === 'device'"), 'device fields are not toggled by type');
});
