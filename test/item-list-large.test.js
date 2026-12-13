'use strict';
// Item list must not 500 once the shop holds a few hundred items
// (2026-12-10, live outage). GET /api/items feeds the till and the
// Inventory page, and searchItems attached every item's serials with a
// single WHERE item_id IN (...): one bound variable per item. Past just
// over a hundred items that statement exceeds Cloudflare's SQLite bound
// variable cap and the whole list 500s ("Server error") — the till goes
// down while tickets and invoices keep working. The lookup is now
// chunked (50 ids per query), so the list works at any catalogue size.
// This test fails without the change on the Cloudflare runtime (wrangler
// dev); on Node it guards the chunking (serials still attached across
// chunk boundaries).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-biglist-test-'));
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

// Names unique to this run: the Cloudflare instance is shared and its
// data survives between runs, so fixed names would collide.
const RUN = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
const NAME = (n) => `BigList ${RUN} ${String(n).padStart(3, '0')}`;
const SERIAL = (n) => `353${RUN}${String(n).padStart(6, '0')}`; // 15 digits
const N = 260; // well past the ~130 items that 500d the live shop
const WITH_SERIAL = new Set([0, 55, 130, 259]); // spanning the 50-id chunks

test('GET /api/items works with 260 items and keeps serials attached', async () => {
  for (let n = 0; n < N; n++) {
    const body = WITH_SERIAL.has(n)
      ? { kind: 'device', name: NAME(n), brand: 'Samsung', model: 'Galaxy A14', serial: SERIAL(n), battery_pct: 90, grade: 'B', color: 'Noir', storage: '64 Go', price: 199, cost: 120 }
      : { kind: 'part', name: NAME(n), price: 10, cost: 5, stock: 5 };
    const r = await call('POST', '/api/items', body);
    assert.equal(r.status, 200, `create item ${n}: ` + JSON.stringify(r.body));
  }
  const res = await call('GET', '/api/items?limit=5000');
  assert.equal(res.status, 200, 'full item list must not 500: ' + JSON.stringify(res.body).slice(0, 200));
  const mine = res.body.filter((i) => i.name.startsWith(`BigList ${RUN} `));
  assert.equal(mine.length, N, `expected ${N} items, got ${mine.length}`);
  for (const n of WITH_SERIAL) {
    const found = mine.find((i) => i.name === NAME(n));
    assert.ok(found, `item ${n} missing from the list`);
    assert.deepEqual(found.serials, [SERIAL(n)], `item ${n} must keep its serial`);
  }
});
