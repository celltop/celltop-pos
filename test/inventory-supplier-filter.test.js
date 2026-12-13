'use strict';
// Inventory supplier filter (2026-12-11). Ordering is per supplier: the
// shop wants "Low stock only" narrowed to one supplier (MobileSentrix,
// then MK Mobile, ...) to place each order. searchItems now accepts a
// supplier parameter — exact match on the trimmed free-text supplier,
// like the category filter — and the Inventory tab gains an "All
// suppliers" dropdown built from the items' own supplier values. The
// route already passes query params through, so GET /api/items?supplier=
// works with no API change. This test fails without the change: the
// supplier parameter is ignored and every item comes back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-supfilter-test-'));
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

// Supplier and item names unique to this run: the Cloudflare instance is
// shared and its data survives between runs.
const RUN = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
const SUP_A = `Sentrix ${RUN}`;
const SUP_B = `MKMobile ${RUN}`;

test('supplier filter narrows the list, and pairs with low stock', async () => {
  const mk = async (name, supplier, stock, min_stock) => {
    const r = await call('POST', '/api/items', { kind: 'part', name, supplier, price: 50, cost: 20, stock, min_stock });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.id;
  };
  const aLow = await mk(`SupPart ${RUN} A-low`, SUP_A, 1, 2);   // low
  const aOk = await mk(`SupPart ${RUN} A-ok`, SUP_A, 10, 2);    // fine
  const bLow = await mk(`SupPart ${RUN} B-low`, SUP_B, 0, 2);   // low, other supplier

  const onlyA = (await call('GET', '/api/items?supplier=' + encodeURIComponent(SUP_A) + '&limit=5000')).body;
  assert.ok(onlyA.some((i) => i.id === aLow) && onlyA.some((i) => i.id === aOk), 'supplier filter keeps that supplier\'s items');
  assert.ok(!onlyA.some((i) => i.id === bLow), 'supplier filter drops the other supplier\'s items');
  assert.ok(onlyA.every((i) => (i.supplier || '').trim() === SUP_A), 'every returned item belongs to the supplier');

  const lowA = (await call('GET', '/api/items?low=1&supplier=' + encodeURIComponent(SUP_A) + '&limit=5000')).body;
  assert.ok(lowA.some((i) => i.id === aLow), 'low + supplier keeps the low item of that supplier');
  assert.ok(!lowA.some((i) => i.id === aOk), 'low + supplier drops the stocked item');
  assert.ok(!lowA.some((i) => i.id === bLow), 'low + supplier drops the other supplier\'s low item');
});
