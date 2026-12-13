'use strict';
// "Received today" (lot 15, 2026-12-11). The shop reads its day by money
// in, but the dashboard headline and the report revenue count invoice
// totals by creation date: a $60 repair deposit taken today did not show
// in the day's $396.66, and Malek thought it was lost. It was recorded
// as a ticket deposit (visible in payments by method and deposits held),
// just not revenue until the repair is invoiced. The dashboard now shows
// "Received today" next to "Sales today", and the report Summary shows
// "Money received" for the period: invoice payments plus ticket deposits
// not yet applied (the same union as payments by method, so an applied
// deposit is never counted twice). This test fails without the change:
// today_received / sales.received do not exist.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-received-test-'));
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

const RUN = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
const r2 = (n) => Math.round(n * 100) / 100;

test('a deposit counts in Received today, not in Sales today', async () => {
  const dash0 = (await call('GET', '/api/dashboard')).body;
  assert.equal(typeof dash0.today_received, 'number', 'dashboard exposes today_received');
  const today = dash0.today;
  const rep0 = (await call('GET', `/api/reports?from=${today}&to=${today}`)).body;
  assert.equal(typeof rep0.sales.received, 'number', 'report exposes sales.received');

  // A $60 cash deposit on a repair ticket, not yet invoiced.
  const cust = (await call('POST', '/api/customers', { first_name: `Recv ${RUN}`, phone: '514-555-01' + RUN.slice(0, 2) })).body;
  const tk = (await call('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 13', issue: 'screen' })).body;
  const dep = await call('POST', `/api/tickets/${tk.id}/deposits`, { amount: 60, method: 'cash' });
  assert.equal(dep.status, 200, JSON.stringify(dep.body));

  // A $120 invoice created and paid today (non-taxable line: exact total).
  const inv = (await call('POST', '/api/invoices', { lines: [{ description: `Received test ${RUN}`, unit_price: 120, qty: 1, taxable: 0 }] })).body;
  assert.equal(inv.total, 120);
  const pay = await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'debit', amount: 120 });
  assert.equal(pay.status, 200, JSON.stringify(pay.body));

  const dash1 = (await call('GET', '/api/dashboard')).body;
  const rep1 = (await call('GET', `/api/reports?from=${today}&to=${today}`)).body;

  // Deltas, tolerant of other test files transacting today on the shared
  // instance: received grows by at least deposit + invoice payment,
  // revenue by at least the invoice, and received outgrows revenue by at
  // least the deposit.
  const dReceived = r2(dash1.today_received - dash0.today_received);
  const dRevenue = r2(dash1.today_revenue - dash0.today_revenue);
  assert.ok(dReceived >= 180, `today_received grew by ${dReceived}, expected at least 180 (60 deposit + 120 payment)`);
  assert.ok(dRevenue >= 120, `today_revenue grew by ${dRevenue}, expected at least 120 (invoice only)`);
  assert.ok(r2(dReceived - dRevenue) >= 60, `received outgrew revenue by ${r2(dReceived - dRevenue)}, expected at least the 60 deposit`);

  const dRepReceived = r2(rep1.sales.received - rep0.sales.received);
  const dRepRevenue = r2(rep1.sales.revenue - rep0.sales.revenue);
  assert.ok(dRepReceived >= 180, `report received grew by ${dRepReceived}, expected at least 180`);
  assert.ok(r2(dRepReceived - dRepRevenue) >= 60, 'report received outgrows revenue by at least the deposit');
});
