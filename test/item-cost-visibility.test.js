'use strict';
// Item cost is the owner's number (owner, 2026-12-21): a tech must not
// see it anywhere in Inventory — not in the list, not on the item page,
// not in the dashboard low-stock rows, and not in the JSON either, so
// the API leaves the cost field out of item payloads served to a tech
// (stock-history moves included). Manager/admin keep it. The stripping
// is serialization only: when a tech attaches a part to a repair, the
// server still freezes the item's real cost as the line's unit_cost.
// These tests fail without the change: a tech's GET /items row carries
// cost today.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-item-cost-test-'));
const app = process.env.TEST_URL ? null : require('../server');

let base; let server; let cookie = '';
const EMAIL = 'o@x.com'; const PASSWORD = 'password123'; // same as app.test.js
const TECH = { email: 'tech-cost@x.com', password: 'password123' };
const MGR = { email: 'mgr-cost@x.com', password: 'password123' };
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
const login = async (email) => {
  const l = await call('POST', '/api/login', { email, password: PASSWORD });
  assert.equal(l.status, 200, JSON.stringify(l.body));
};

test.before(async () => {
  if (!app) {
    base = process.env.TEST_URL.replace(/\/$/, '');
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
    await login(EMAIL);
    return;
  }
  server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`;
  const s = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  await login(EMAIL);
});
test.after(() => server?.close());

test('wiring: item reads strip cost for tech at the API layer; the pages render no Cost for tech', () => {
  const api = fs.readFileSync(path.join(__dirname, '..', 'src', 'api.js'), 'utf8');
  assert.match(api, /add\('GET', '\/items', 'tech', \(c\) => itemsForRole\(c, S\.searchItems/);
  assert.match(api, /add\('GET', '\/items\/:id', 'tech', \(c\) => itemForRole\(c, S\.getItem\(c\.id\)\)\);/);
  assert.match(api, /add\('GET', '\/dashboard', 'tech', \(c\) => dashboardForRole\(c, S\.dashboard\(\)\)\);/);
  // The services keep the real cost: stripping lives in api.js only.
  const services = fs.readFileSync(path.join(__dirname, '..', 'src', 'services.js'), 'utf8');
  assert.ok(!services.includes('itemsForRole'), 'services must not strip cost — internal reads keep it');
  const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.match(appJs, /const showCost = isRole\('manager'\);/);
  assert.match(appJs, /showCost \? '<th class="right">Cost<\/th>' : ''/);
  assert.match(appJs, /isRole\('manager'\) \? `<div class="card stat"><div class="n">\$\{money\(i\.cost\)\}<\/div><div class="l">Cost<\/div>/);
});

test('tech item payloads carry no cost anywhere; a manager\u2019s do', async () => {
  // Owner sets up: a low-stock part with a known cost, one stock move
  // on it, a tech and a manager.
  const item = (await call('POST', '/api/items', { name: 'Cost visibility screen', kind: 'part', cost: 42.5, price: 100, stock: 3, min_stock: 5 })).body;
  assert.equal(item.cost, 42.5, 'the owner\u2019s own create response keeps the cost');
  const adj = await call('POST', `/api/items/${item.id}/adjust`, { qty: 1, reason: 'Received', ref: 'COST-TEST' });
  assert.equal(adj.status, 200, JSON.stringify(adj.body));
  await call('POST', '/api/users', { name: 'Tech', email: TECH.email, password: TECH.password, role: 'tech' });
  await call('POST', '/api/users', { name: 'Mgr', email: MGR.email, password: MGR.password, role: 'manager' });

  await login(TECH.email);
  // The list the till and Inventory load: no cost key, price intact.
  const list = await call('GET', '/api/items?limit=5000');
  assert.equal(list.status, 200);
  const row = list.body.find((x) => x.id === item.id);
  assert.ok(row, 'tech still receives the item itself');
  assert.ok(!('cost' in row), 'tech list row must not carry cost');
  assert.equal(row.price, 100);
  // The item page payload: no cost on the item, none on its moves.
  const detail = await call('GET', `/api/items/${item.id}`);
  assert.equal(detail.status, 200);
  assert.ok(!('cost' in detail.body), 'tech item payload must not carry cost');
  assert.ok(detail.body.moves.length >= 1, 'the stock move is there to be checked');
  for (const m of detail.body.moves) assert.ok(!('cost' in m), 'tech stock-history moves must not carry cost');
  // The dashboard low-stock rows are item rows too.
  const dash = await call('GET', '/api/dashboard');
  assert.equal(dash.status, 200);
  const low = dash.body.low_stock.find((x) => x.id === item.id);
  assert.ok(low, 'the part is in the dashboard low-stock rows');
  assert.ok(!('cost' in low), 'tech dashboard low-stock row must not carry cost');

  await login(MGR.email);
  const mgrDetail = await call('GET', `/api/items/${item.id}`);
  assert.equal(mgrDetail.body.cost, 42.5, 'a manager still sees the cost on the item page payload');
  const mgrList = await call('GET', '/api/items?limit=5000');
  assert.equal(mgrList.body.find((x) => x.id === item.id).cost, 42.5, 'a manager still sees the cost in the list');

  // Back to the tech for the costing regression below.
  await login(TECH.email);
  const cust = (await call('POST', '/api/customers', { first_name: 'Cost', last_name: 'Check', phone: '514-555-0100' })).body;
  const tk = (await call('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 13', issue: 'cracked' })).body;
  const after = await call('POST', `/api/tickets/${tk.id}/items`, { item_id: item.id, qty: 1 });
  assert.equal(after.status, 200, JSON.stringify(after.body));
  const line = after.body.items.find((x) => x.item_id === item.id);
  assert.ok(line, 'the part landed on the ticket');
  assert.equal(line.unit_cost, 42.5, 'the server froze the real cost on the line even though the tech never received it');
});
