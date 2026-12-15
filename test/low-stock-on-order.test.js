'use strict';
// Low-stock order toggle (requested 2026-12-15): in Inventory with
// "Low stock only" on, each item row carries an iOS-style switch with
// the state written beside it — off "En attente de commande", on
// "Commandé" (the shop's labels, in French on purpose). The flag is
// stored per item, flips through a manager-only route, never opens
// the item page when clicked, and clears itself when the stock comes
// back above the low-stock level, whichever path received the stock.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

test('Inventory low-stock rows: switch + written state, click cannot navigate', () => {
  assert.match(js, /En attente de commande/);
  assert.match(js, /Commandé/);
  assert.match(js, /data-ord="\$\{i\.id\}"/);
  assert.match(js, /`\/items\/\$\{b\.dataset\.ord\}\/on-order`/);
  // The row itself navigates on click; the toggle must stop that.
  const block = js.slice(js.indexOf("$$('.ord-sw', el)"));
  assert.match(block.slice(0, 400), /e\.stopPropagation\(\)/);
  // Only in the Low stock view, only for managers (the route refuses less).
  assert.match(js, /const showOrder = lowMode && isRole\('manager'\)/);
});

test('server: on_order is a migrated items column with a reset on restock', () => {
  const db = fs.readFileSync(path.join(__dirname, '..', 'src', 'db.js'), 'utf8');
  assert.match(db, /ALTER TABLE items ADD COLUMN on_order INTEGER NOT NULL DEFAULT 0/);
  const services = fs.readFileSync(path.join(__dirname, '..', 'src', 'services.js'), 'utf8');
  assert.match(services, /function setItemOnOrder/);
  assert.match(services, /after\.on_order && after\.stock > after\.min_stock/);
  const api = fs.readFileSync(path.join(__dirname, '..', 'src', 'api.js'), 'utf8');
  assert.match(api, /add\('POST', '\/items\/:id\/on-order', 'manager'/);
});

// ------------------------------------------------------------------ HTTP
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-on-order-test-'));
const app = process.env.TEST_URL ? null : require('../server');

let base; let server; let cookie = '';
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

const EMAIL = 'o@x.com'; const PASSWORD = 'password123'; // same as app.test.js
const SFX = Date.now().toString(36);

test.before(async () => {
  if (!app) { base = process.env.TEST_URL.replace(/\/$/, ''); }
  else { server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; }
  await login();
});
test.after(() => server?.close());

async function login() {
  if (app) {
    const s = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
    assert.equal(s.status, 200, JSON.stringify(s.body));
  } else {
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
  }
  const r = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
}

async function mustCall(method, url, body) {
  const r = await call(method, url, body);
  assert.equal(r.status, 200, method + ' ' + url + ' -> ' + r.status + ' ' + JSON.stringify(r.body));
  return r;
}

// A stockable part, already low: 1 on hand, alert at 2. Each one gets
// its own supplier SKU: the supplier-order import matches on it, so a
// shared SKU would receive into whichever item the lookup finds first.
let itemSeq = 0;
const makeLowItem = async () => {
  itemSeq += 1;
  return (await mustCall('POST', '/api/items', {
    name: 'Screen widget ' + SFX + '-' + itemSeq, kind: 'part', cost: 40, price: 90, stock: 1, min_stock: 2,
    supplier: 'Test Supplier', supplier_sku: 'SUP-' + SFX + '-' + itemSeq,
  })).body;
};

test('toggle persists: set Commandé, read it back everywhere, unset it', async () => {
  const item = await makeLowItem();
  assert.equal(item.on_order, 0);

  const low = (await mustCall('GET', '/api/items?low=1&q=' + encodeURIComponent(SFX))).body;
  const row = low.find((x) => x.id === item.id);
  assert.ok(row, 'item missing from the low-stock list');
  assert.equal(row.on_order, 0);

  const set = await mustCall('POST', `/api/items/${item.id}/on-order`, { on_order: true });
  assert.equal(set.body.on_order, 1);

  // Still there after a fresh read (a reload in the browser).
  const after = (await mustCall('GET', `/api/items/${item.id}`)).body;
  assert.equal(after.on_order, 1);
  const lowAfter = (await mustCall('GET', '/api/items?low=1&q=' + encodeURIComponent(SFX))).body;
  assert.equal(lowAfter.find((x) => x.id === item.id).on_order, 1);

  const unset = await mustCall('POST', `/api/items/${item.id}/on-order`, { on_order: false });
  assert.equal(unset.body.on_order, 0);
});

test('restock above the level clears the flag — adjust and supplier import alike', async () => {
  const item = await makeLowItem();
  await mustCall('POST', `/api/items/${item.id}/on-order`, { on_order: true });

  // A small top-up that stays low keeps the flag…
  const still = await mustCall('POST', `/api/items/${item.id}/adjust`, { qty: 1, reason: 'Received' });
  assert.equal(still.body.stock, 2); // == min_stock: still low
  assert.equal(still.body.on_order, 1);

  // …crossing above the level clears it, and the item leaves Low stock.
  const topped = await mustCall('POST', `/api/items/${item.id}/adjust`, { qty: 3, reason: 'Received' });
  assert.equal(topped.body.stock, 5);
  assert.equal(topped.body.on_order, 0);
  const low = (await mustCall('GET', '/api/items?low=1&q=' + encodeURIComponent(SFX))).body;
  assert.ok(!low.some((x) => x.id === item.id));

  // Supplier order import receives through the same funnel.
  const item2 = await makeLowItem();
  await mustCall('POST', `/api/items/${item2.id}/on-order`, { on_order: 1 });
  const imp = await mustCall('POST', '/api/items/import-order', {
    order_number: 'T' + SFX, supplier: '', lines: [{ sku: item2.supplier_sku, qty: 10, name: 'Screen widget' }],
  });
  assert.ok(imp.body.received.length >= 1, JSON.stringify(imp.body));
  const after2 = (await mustCall('GET', `/api/items/${item2.id}`)).body;
  assert.equal(after2.on_order, 0);
});

test('unknown item is a clean 404, and the flag defaults off on new items', async () => {
  const missing = await call('POST', '/api/items/999999999/on-order', { on_order: true });
  assert.equal(missing.status, 404, JSON.stringify(missing.body));
  const fresh = await makeLowItem();
  assert.equal(fresh.on_order, 0);
});
