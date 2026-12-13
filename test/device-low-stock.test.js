'use strict';
// Devices never trigger low-stock alerts (2026-12-11). A device is unique
// by IMEI: once sold, the same device can never be reordered, so listing
// it as "low stock" (dashboard card, Inventory "Low stock only" filter,
// reorder report) is pure noise. Devices were created with min_stock 0,
// so every sold device (stock 0 <= 0) showed up as low stock. The low
// query now excludes kind 'device' (like 'service'), the stock.low event
// skips devices, and the Inventory stock pill never turns red for one.
// Parts still alert as before. This test fails without the change: the
// sold device appears in GET /api/items?low=1.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-devlow-test-'));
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
  const l = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(l.status, 200, JSON.stringify(l.body));
});
test.after(() => server?.close());

// Serials and names unique to this run: the Cloudflare instance is shared
// and its data survives between runs.
const RUN = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
const S = (n) => `353${RUN}${String(n).padStart(6, '0')}`; // 15 digits
const device = (serial, extra = {}) => ({
  kind: 'device', brand: 'Samsung', model: 'Galaxy A14', serial,
  battery_pct: 90, grade: 'B', color: 'Noir', storage: '64 Go',
  price: 199, cost: 120, ...extra,
});
const lowList = async () => (await call('GET', '/api/items?low=1&limit=5000')).body;

test('a sold device is not low stock, a low part still alerts', async () => {
  // Device in stock: not low.
  const d1 = await call('POST', '/api/items', device(S(1)));
  assert.equal(d1.status, 200, JSON.stringify(d1.body));
  assert.ok(!(await lowList()).some((i) => i.id === d1.body.id), 'device in stock must not be low');

  // Sell it: stock drops to 0. It must still not be low — it is gone,
  // not reorderable.
  const inv = await call('POST', '/api/invoices', { lines: [{ item_id: d1.body.id, qty: 1 }] });
  assert.equal(inv.status, 200, JSON.stringify(inv.body));
  const after = await call('GET', '/api/items/' + d1.body.id);
  assert.equal(after.body.stock, 0, 'sold device stock is 0');
  assert.ok(!(await lowList()).some((i) => i.id === d1.body.id), 'sold device must not appear as low stock');

  // A part at/below its low-stock level still alerts.
  const part = await call('POST', '/api/items', { kind: 'part', name: `LowPart ${RUN}`, price: 50, cost: 20, stock: 1, min_stock: 2 });
  assert.equal(part.status, 200, JSON.stringify(part.body));
  assert.ok((await lowList()).some((i) => i.id === part.body.id), 'low part must still alert');
});
