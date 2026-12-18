'use strict';
// Cancelling a ticket must give its stock back. Attaching a line to a
// ticket takes the item out of stock immediately (addTicketItem,
// "Used in repair") — repair parts, but also products sold with the
// repair such as a tempered glass. Removing a line by hand restores
// it; cancelling the whole ticket restored nothing, so a cancelled
// ticket quietly ate one unit of everything on it (found live on
// T-5079: an iPhone 15 screen vanished from stock when its ticket
// was cancelled four minutes after creation). The fix restores every
// stocked line on cancel (never-invoiced tickets only) and drops the
// lines, so reopening and re-cancelling cannot restore twice.
// Completing a ticket must NOT restore — the parts were really used.
// These tests fail if cancel stops restocking or starts double-
// restocking.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-cancel-restock-'));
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
const mustCall = async (method, url, body) => {
  const r = await call(method, url, body);
  assert.equal(r.status, 200, `${method} ${url} → ${r.status}: ${JSON.stringify(r.body)}`);
  return r;
};

const EMAIL = 'o@x.com'; const PASSWORD = 'password123';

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

async function stockOf(itemId) {
  const it = (await mustCall('GET', `/api/items/${itemId}`)).body;
  return (it.item || it).stock;
}

test('cancelling a ticket restores its part AND its tempered glass, and clears the lines', async () => {
  const cust = (await mustCall('POST', '/api/customers', { first_name: 'Cancel', last_name: 'Case' })).body;
  const screen = (await mustCall('POST', '/api/items', { name: 'LCD Test Screen', kind: 'part', cost: 30, price: 90, stock: 3 })).body;
  const glass = (await mustCall('POST', '/api/items', { name: 'Tempered Glass Test', cost: 5, price: 20, stock: 5 })).body;
  const tk = (await mustCall('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 15', issue: 'Screen replacement Econo' })).body;
  await mustCall('POST', `/api/tickets/${tk.id}/items`, { item_id: screen.id, qty: 1 });
  await mustCall('POST', `/api/tickets/${tk.id}/items`, { item_id: glass.id, qty: 1 });
  assert.equal(await stockOf(screen.id), 2, 'screen deducted on attach');
  assert.equal(await stockOf(glass.id), 4, 'tempered glass deducted on attach');

  await mustCall('PUT', `/api/tickets/${tk.id}`, { status: 'Cancelled' });

  assert.equal(await stockOf(screen.id), 3, 'screen restored on cancel');
  assert.equal(await stockOf(glass.id), 5, 'tempered glass restored on cancel');
  const after = (await mustCall('GET', `/api/tickets/${tk.id}`)).body;
  assert.equal(after.status, 'Cancelled');
  assert.equal(after.items.length, 0, 'cancelled ticket holds no lines');
});

test('reopening then re-cancelling does not restore twice', async () => {
  const cust = (await mustCall('POST', '/api/customers', { first_name: ' twice ', last_name: 'Case' })).body;
  const part = (await mustCall('POST', '/api/items', { name: 'Battery Test', kind: 'part', cost: 20, price: 80, stock: 2 })).body;
  const tk = (await mustCall('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 12', issue: 'Battery' })).body;
  await mustCall('POST', `/api/tickets/${tk.id}/items`, { item_id: part.id, qty: 1 });
  assert.equal(await stockOf(part.id), 1);
  await mustCall('PUT', `/api/tickets/${tk.id}`, { status: 'Cancelled' });
  assert.equal(await stockOf(part.id), 2, 'restored once');
  await mustCall('PUT', `/api/tickets/${tk.id}`, { status: 'New' });
  await mustCall('PUT', `/api/tickets/${tk.id}`, { status: 'Cancelled' });
  assert.equal(await stockOf(part.id), 2, 'no second restore — the lines are gone');
});

test('completing a ticket does NOT restore stock', async () => {
  const cust = (await mustCall('POST', '/api/customers', { first_name: 'Done', last_name: 'Case' })).body;
  const part = (await mustCall('POST', '/api/items', { name: 'Charging Port Test', kind: 'part', cost: 10, price: 90, stock: 4 })).body;
  const tk = (await mustCall('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 13', issue: 'Charging port' })).body;
  await mustCall('POST', `/api/tickets/${tk.id}/items`, { item_id: part.id, qty: 1 });
  assert.equal(await stockOf(part.id), 3);
  await mustCall('PUT', `/api/tickets/${tk.id}`, { status: 'Completed' });
  assert.equal(await stockOf(part.id), 3, 'a completed repair really used the part');
});
