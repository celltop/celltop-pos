'use strict';
// POS: scan a device IMEI to sell it (2026-12-09). At the till, the search
// box already adds a product when you scan its barcode and press Enter —
// but a phone added with "New device" has no barcode: its IMEI lives in
// the serials table, so scanning it found nothing. The item list now
// carries each item's serials, the Enter lookup matches a serial exactly
// like a barcode, and typing an IMEI filters the tiles too. The guards
// stay: a sold device is refused and a device already in the cart is not
// added twice (add() enforces both). These tests fail without the
// change: the list carries no serials and the Enter lookup never matches
// an IMEI.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-imei-test-'));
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

// Serials unique to this run: the Cloudflare instance is shared and its
// data survives between runs, so fixed IMEIs would collide with the
// previous run's devices and fail the duplicate guard.
const RUN = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
const S = (n) => `353${RUN}${String(n).padStart(6, '0')}`; // 15 digits
const device = (serial, extra = {}) => ({
  kind: 'device', brand: 'Samsung', model: 'Galaxy A14', serial,
  battery_pct: 90, grade: 'B', color: 'Noir', storage: '64 Go',
  price: 199, cost: 120, ...extra,
});
const list = async () => (await call('GET', '/api/items')).body;

test('POS list carries the device IMEI, and a q search finds it by IMEI', async () => {
  const r = await call('POST', '/api/items', device(S(1)));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const found = (await list()).find((i) => i.id === r.body.id);
  assert.ok(found, 'device must be in the item list');
  assert.deepEqual(found.serials, [S(1)], 'list must carry the device serial');
  const byQ = (await call('GET', `/api/items?q=${S(1)}`)).body;
  assert.ok(byQ.some((i) => i.id === r.body.id), 'q search must find the device by IMEI');
});

test('POS list: an unknown IMEI matches nothing', async () => {
  const rows = await list();
  assert.ok(!rows.some((i) => (i.serials || []).includes('000000000000000')), 'unknown IMEI must match no item');
  const byQ = (await call('GET', '/api/items?q=000000000000000')).body;
  assert.ok(!byQ.some((i) => (i.serials || []).includes('000000000000000')), 'q search must return no item for an unknown IMEI');
});

test('POS list: a sold device still shows its IMEI but has no stock to sell', async () => {
  const r = await call('POST', '/api/items', device(S(2)));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const inv = (await call('POST', '/api/invoices', { lines: [{ item_id: r.body.id, qty: 1 }] })).body;
  assert.ok(inv.id, JSON.stringify(inv));
  const found = (await list()).find((i) => i.id === r.body.id);
  assert.ok(found, 'sold device must still be in the item list');
  assert.deepEqual(found.serials, [S(2)], 'sold device still carries its IMEI');
  assert.equal(found.stock, 0, 'sold device has no stock — the till refuses to add it');
});

const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const posStart = appJs.indexOf('async function pagePOS');
assert.notEqual(posStart, -1, 'pagePOS missing from public/app.js');
const posEnd = appJs.indexOf('async function pageInvoices', posStart);
const pos = appJs.slice(posStart, posEnd === -1 ? undefined : posEnd);

test('POS Enter lookup matches a serial exactly like a barcode, then adds it', () => {
  const handler = pos.indexOf("$('#q').onkeydown");
  assert.notEqual(handler, -1, 'POS search must have an Enter handler');
  const line = pos.slice(handler, pos.indexOf('\n', handler));
  assert.ok(line.includes('(i.serials || []).includes(code)'), 'Enter lookup must match a serial');
  assert.ok(line.includes('i.barcode === code'), 'barcode lookup must stay');
  assert.ok(line.includes('i.sku === code'), 'SKU lookup must stay');
  assert.ok(line.includes('add(hit)'), 'a serial hit must be added to the cart like a barcode hit');
  // The search box says so, so the cashier knows scanning an IMEI works.
  assert.ok(pos.includes('Scan barcode / IMEI or search products'), 'search box must mention IMEI');
});

test('POS live tile filter matches an IMEI as you type', () => {
  assert.ok(pos.includes("(i.serials || []).join(' ')"), 'tile filter haystack must include serials');
});

test('POS guards stay: sold device refused, device already in cart not duplicated', () => {
  const addStart = pos.indexOf('const add = (i) => {');
  assert.notEqual(addStart, -1, 'add() missing from the till');
  const add = pos.slice(addStart, pos.indexOf('};', addStart));
  assert.ok(add.includes("if (i.stock <= 0) { toast(`${i.name} is already sold`); return; }"), 'sold device must be refused');
  assert.ok(add.includes("if (cart.find((x) => x.item_id === i.id)) { toast(`${i.name} is already in the cart`); return; }"), 'device already in the cart must not be added twice');
});
