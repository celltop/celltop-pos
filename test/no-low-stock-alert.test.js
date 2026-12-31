'use strict';
// Per-item low-stock opt-out (2026-12-11): some products will not be
// reordered, so "Don't alert when low on stock" keeps them out of every
// low-stock surface — the dashboard card, Inventory "Low stock only"
// (also combined with the supplier filter), the reorder list and the
// stock.low event all read the same flag. Before this, the workaround
// was min_stock = -1; the migration converts those rows to the flag
// and resets their level to 2 (the editor default), so unchecking the
// box later restores a normal alert. This test fails without the
// change: the flagged item is created without the flag (unknown field
// dropped) and shows up as low stock.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-noalert-test-'));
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

// Names/supplier unique to this run: the Cloudflare instance is shared
// and its data survives between runs.
const RUN = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
const SUP = `NoAlertSupplier ${RUN}`;
const lowList = async (extra = '') => (await call('GET', `/api/items?low=1&limit=5000${extra}`)).body;

test('flagged item never alerts, unflagged still does, flag persists', async () => {
  // Created already flagged, stock below its level: must not alert
  // anywhere (low list, supplier+low, dashboard, reorder list).
  const flagged = await call('POST', '/api/items', { kind: 'product', name: `NoAlert ${RUN}`, supplier: SUP, price: 50, cost: 20, stock: 1, min_stock: 5, no_low_stock_alert: true });
  assert.equal(flagged.status, 200, JSON.stringify(flagged.body));
  assert.equal(flagged.body.no_low_stock_alert, 1, 'flag persists through create');
  assert.equal(flagged.body.min_stock, 5, 'level is kept while flagged');

  const plain = await call('POST', '/api/items', { kind: 'product', name: `StillAlerts ${RUN}`, supplier: SUP, price: 50, cost: 20, stock: 1, min_stock: 5 });
  assert.equal(plain.status, 200, JSON.stringify(plain.body));
  assert.equal(plain.body.no_low_stock_alert, 0, 'default is alert as usual');

  assert.ok(!(await lowList()).some((i) => i.id === flagged.body.id), 'flagged item must not be low stock');
  assert.ok((await lowList()).some((i) => i.id === plain.body.id), 'unflagged low item must still alert');
  const bySupplier = await lowList('&supplier=' + encodeURIComponent(SUP));
  assert.ok(!bySupplier.some((i) => i.id === flagged.body.id), 'supplier + low stock must skip the flagged item');
  assert.ok(bySupplier.some((i) => i.id === plain.body.id), 'supplier + low stock must keep the unflagged item');

  const dash = (await call('GET', '/api/dashboard')).body;
  assert.ok(!dash.low_stock.some((i) => i.id === flagged.body.id), 'dashboard card must skip the flagged item');
  const reorder = (await call('GET', '/api/parts-order-list')).body;
  assert.ok(!reorder.some((i) => i.item_id === flagged.body.id), 'reorder list must skip the flagged item');
  assert.ok(reorder.some((i) => i.item_id === plain.body.id), 'reorder list must keep the unflagged item');

  // The item itself is still in the normal inventory list.
  const all = (await call('GET', '/api/items?q=' + encodeURIComponent(`NoAlert ${RUN}`))).body;
  assert.ok(all.some((i) => i.id === flagged.body.id), 'flagged item still lists normally');

  // Unchecking restores the alert at the level that was kept.
  const unflagged = await call('PUT', '/api/items/' + flagged.body.id, { no_low_stock_alert: false });
  assert.equal(unflagged.status, 200, JSON.stringify(unflagged.body));
  assert.equal(unflagged.body.no_low_stock_alert, 0, 'flag persists through update (off)');
  assert.ok((await lowList()).some((i) => i.id === flagged.body.id), 'unflagged again: alerts at the kept level');

  // Checking it again (API sends 1) silences it again.
  const reflagged = await call('PUT', '/api/items/' + flagged.body.id, { no_low_stock_alert: 1 });
  assert.equal(reflagged.body.no_low_stock_alert, 1, 'flag persists through update (on)');
  assert.ok(!(await lowList()).some((i) => i.id === flagged.body.id), 're-flagged item must not alert');

  // CSV import round-trips the flag as the string '1'.
  const imported = await call('POST', '/api/items/import', { items: [{ name: `NoAlertCsv ${RUN}`, kind: 'product', price: '10', stock: '0', min_stock: '3', no_low_stock_alert: '1' }] });
  assert.equal(imported.status, 200, JSON.stringify(imported.body));
  assert.equal(imported.body[0].no_low_stock_alert, 1, 'CSV string 1 sets the flag');
  assert.ok(!(await lowList()).some((i) => i.id === imported.body[0].id), 'imported flagged item must not alert');
});

// The migration itself, on a scratch database (Node only — the
// Cloudflare instance is shared and already migrated): build a current
// database, rewind it to just before the no-low-stock-alert migration
// (and the migrations appended after it: on-order, pending_items,
// stock_moves cost, custom_models, phone_orders, attached_parts,
// appointments ticket_id, api_keys role) with a min_stock = -1
// workaround row in place, migrate again, and check the row converted
// to the flag with its level reset to the editor default.
test('migration converts the min_stock = -1 workaround to the flag', { skip: !!process.env.TEST_URL }, () => {
  const script = `
    const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
    const { setDriver, migrate, all, run } = require('./src/db');
    const { nodeDriver } = require('./src/drivers/node');
    setDriver(nodeDriver(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'orp-mig-')), 't.db')));
    migrate();
    run('ALTER TABLE items DROP COLUMN no_low_stock_alert');
    run('ALTER TABLE items DROP COLUMN on_order');
    run('DROP TABLE IF EXISTS pending_items');
    run('ALTER TABLE stock_moves DROP COLUMN cost');
    run('DROP TABLE IF EXISTS custom_models');
    run('DROP TABLE IF EXISTS phone_orders');
    run('DROP TABLE IF EXISTS attached_parts');
    run('ALTER TABLE appointments DROP COLUMN ticket_id');
    run('ALTER TABLE api_keys DROP COLUMN role');
    run("INSERT INTO items (name, kind, stock, min_stock) VALUES ('Workaround', 'product', 0, -1), ('Normal', 'product', 0, 4)");
    run('DELETE FROM _migrations WHERE id IN (SELECT id FROM _migrations ORDER BY id DESC LIMIT 9)');
    migrate();
    console.log(JSON.stringify(all('SELECT name, min_stock, no_low_stock_alert FROM items ORDER BY name')));
  `;
  const out = execFileSync(process.execPath, ['--no-warnings', '-e', script], { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
  const rows = JSON.parse(out.trim().split('\n').pop());
  assert.deepEqual(rows, [
    { name: 'Normal', min_stock: 4, no_low_stock_alert: 0 },
    { name: 'Workaround', min_stock: 2, no_low_stock_alert: 1 },
  ]);
});
