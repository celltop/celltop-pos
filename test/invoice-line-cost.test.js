'use strict';
// Correcting the cost on an issued invoice's line. Invoice lines carry
// a snapshot of the item's cost taken at sale time, and Reports/Daily
// profit is computed from that snapshot. A device entered in inventory
// with its purchase cost missing (0) therefore reports its whole sale
// price as profit, and there was no way to fix the record afterwards:
// ticket lines lock at invoicing and invoice lines had no editor at
// all (found live on INV-1079: an iPhone 15 Pro Max bought for $700
// and sold for $899.99 sat in inventory at cost 0, so Daily showed
// $900 of phantom profit). A manager can now correct a line's cost on
// a non-void invoice; the price, the taxes and the payments never
// move — only the cost basis of the profit reports. These tests fail
// if the correction route disappears or stops feeding the reports.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-invoice-line-cost-'));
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

// Wide range: the report assertions are deltas against a baseline, so
// other invoices in a shared test database never disturb them. Deltas
// are rounded to cents: a difference of two money() values can carry
// floating-point dust (899.9899999999998) that is not a real cent.
const RANGE = 'from=2020-01-01&to=2030-01-01';
const delta = (a, b) => Math.round((a - b) * 100) / 100;
async function report() {
  return (await mustCall('GET', `/api/reports?${RANGE}`)).body.sales;
}

test('correcting a line cost on an issued invoice fixes the reported profit', async () => {
  const item = (await mustCall('POST', '/api/items', { name: 'Cost Fix Phone', kind: 'product', cost: 0, price: 899.99, stock: 5 })).body;
  const before = await report();

  const inv = (await mustCall('POST', '/api/invoices', { lines: [{ item_id: item.id, qty: 1, unit_price: 899.99, taxable: 0 }] })).body;
  assert.equal(inv.total, 899.99);
  const line = inv.lines[0];
  assert.equal(line.unit_cost, 0, 'cost snapshot starts at the item cost (0)');

  const mid = await report();
  assert.equal(delta(mid.cogs, before.cogs), 0, 'no cost reported before the correction');
  assert.equal(delta(mid.gross_profit, before.gross_profit), 899.99, 'whole price reads as profit before the correction');

  const fixed = (await mustCall('PUT', `/api/invoices/${inv.id}/lines/${line.id}`, { unit_cost: 700 })).body;
  const fixedLine = fixed.lines.find((l) => l.id === line.id);
  assert.equal(fixedLine.unit_cost, 700, 'line carries the corrected cost');
  assert.equal(fixedLine.unit_price, 899.99, 'price untouched');
  assert.equal(fixed.total, 899.99, 'total untouched');

  const after = await report();
  assert.equal(delta(after.cogs, before.cogs), 700, 'reports now count the real cost');
  assert.equal(delta(after.gross_profit, before.gross_profit), 199.99, 'profit is price minus the real cost');
});

test('a line cost correction validates its input and its invoice', async () => {
  const inv = (await mustCall('POST', '/api/invoices', { lines: [{ description: 'Loose line', qty: 1, unit_price: 50, unit_cost: 10, taxable: 0 }] })).body;
  const line = inv.lines[0];

  let r = await call('PUT', `/api/invoices/${inv.id}/lines/${line.id}`, { unit_cost: -5 });
  assert.equal(r.status, 400, `negative cost refused: ${r.status}`);
  r = await call('PUT', `/api/invoices/${inv.id}/lines/${line.id}`, {});
  assert.equal(r.status, 400, `missing cost refused: ${r.status}`);
  r = await call('PUT', `/api/invoices/${inv.id}/lines/999999`, { unit_cost: 5 });
  assert.equal(r.status, 404, `unknown line refused: ${r.status}`);

  const other = (await mustCall('POST', '/api/invoices', { lines: [{ description: 'Other line', qty: 1, unit_price: 20, taxable: 0 }] })).body;
  r = await call('PUT', `/api/invoices/${other.id}/lines/${line.id}`, { unit_cost: 5 });
  assert.equal(r.status, 404, `a line from another invoice refused: ${r.status}`);

  await mustCall('POST', `/api/invoices/${inv.id}/void`);
  r = await call('PUT', `/api/invoices/${inv.id}/lines/${line.id}`, { unit_cost: 5 });
  assert.equal(r.status, 400, `void invoice refused: ${r.status}`);
});
