'use strict';
// Dashboard "Today" card (2026-12-21). The owner reads his day by money
// in: he asked for the Daily's payments-by-method and tax figures on
// the dashboard itself, with the detail of what was sold — one row per
// invoice line with its tax-included total, plus the day's deposits not
// yet applied — and Open repairs moved below it. The card is visible to
// techs too (his call), so it must never carry cost or profit figures:
// Daily and Reports keep those, admin only. The payload therefore has
// no cost field anywhere. This test fails without the change:
// today_payments / today_entries / today_taxes do not exist.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-dash-today-test-'));
const app = process.env.TEST_URL ? null : require('../server');

let base; let server; let cookie = '';
const EMAIL = 'o@x.com'; const PASSWORD = 'password123'; // same as app.test.js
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
const sumByMethod = (list) => list.reduce((a, p) => a + p.amount, 0);
const methodAmount = (list, m) => (list.find((p) => p.method === m) || { amount: 0 }).amount;
const taxAmount = (list, n) => (list.find((t) => t.name === n) || { amount: 0 }).amount;

test("dashboard Today card: payments by method, sold lines with tax, deposits, tax split — and no cost figures", async () => {
  const d0 = (await call('GET', '/api/dashboard')).body;
  assert.ok(Array.isArray(d0.today_payments), 'dashboard exposes today_payments');
  assert.ok(Array.isArray(d0.today_entries), 'dashboard exposes today_entries');
  assert.ok(Array.isArray(d0.today_taxes), 'dashboard exposes today_taxes');

  // Invoice A (tax-exclusive): a $20 taxable line and a $25 non-taxable
  // line. TPS 5% + TVQ 9.975% on the $20 → tax $3.00, total $48.00.
  const invA = (await call('POST', '/api/invoices', {
    lines: [
      { description: `Dash case ${RUN}`, unit_price: 20, qty: 1, taxable: 1 },
      { description: `Dash recharge ${RUN}`, unit_price: 25, qty: 1, taxable: 0 },
    ],
  })).body;
  assert.equal(invA.total, 48, JSON.stringify(invA));
  assert.equal((await call('POST', `/api/invoices/${invA.id}/payments`, { method: 'cash', amount: 20 })).status, 200);
  assert.equal((await call('POST', `/api/invoices/${invA.id}/payments`, { method: 'credit', amount: 28 })).status, 200);

  // Invoice C (tax-inclusive line, the till's TTC sale): $23 tax in.
  const invC = (await call('POST', '/api/invoices', {
    lines: [{ description: `Dash incl ${RUN}`, unit_price: 23, qty: 1, taxable: 1, tax_inclusive: 1 }],
  })).body;
  assert.equal(invC.total, 23, JSON.stringify(invC));
  assert.equal((await call('POST', `/api/invoices/${invC.id}/payments`, { method: 'cash', amount: 23 })).status, 200);

  // Invoice B: paid, then voided — its line and its payment must vanish.
  const invB = (await call('POST', '/api/invoices', {
    lines: [{ description: `Dash voided ${RUN}`, unit_price: 10, qty: 1, taxable: 0 }],
  })).body;
  assert.equal((await call('POST', `/api/invoices/${invB.id}/payments`, { method: 'debit', amount: 10 })).status, 200);
  assert.equal((await call('POST', `/api/invoices/${invB.id}/void`, {})).status, 200);

  // A $30 debit deposit on a repair ticket, not yet applied.
  const cust = (await call('POST', '/api/customers', { first_name: `Dash ${RUN}`, phone: '514-555-02' + RUN.slice(0, 2) })).body;
  const tk = (await call('POST', '/api/tickets', { customer_id: cust.id, brand: 'Google', model: 'Pixel 8 Pro', issue: 'charging port' })).body;
  assert.equal((await call('POST', `/api/tickets/${tk.id}/deposits`, { amount: 30, method: 'debit' })).status, 200);

  const d1 = (await call('GET', '/api/dashboard')).body;

  // Payments by method: only A, C and the deposit count (B is void).
  assert.equal(r2(sumByMethod(d1.today_payments) - sumByMethod(d0.today_payments)), 101, 'payments by method delta = 48 + 23 + 30');
  assert.equal(r2(methodAmount(d1.today_payments, 'cash') - methodAmount(d0.today_payments, 'cash')), 43, 'cash = 20 + 23');
  assert.equal(r2(methodAmount(d1.today_payments, 'credit') - methodAmount(d0.today_payments, 'credit')), 28, 'credit = 28');
  assert.equal(r2(methodAmount(d1.today_payments, 'debit') - methodAmount(d0.today_payments, 'debit')), 30, 'debit = the deposit only; the voided payment is out');
  // …and the by-method sum is the Received today figure.
  assert.equal(r2(d1.today_received - d0.today_received), 101, 'received delta');
  assert.equal(r2(sumByMethod(d1.today_payments)), r2(d1.today_received), 'payments by method sums to Received today');

  // Tax collected, split by name: $3 on A + $3 inside C.
  assert.equal(r2(d1.today_tax_total - d0.today_tax_total), 6, 'tax collected delta');
  assert.equal(r2(taxAmount(d1.today_taxes, 'TPS') - taxAmount(d0.today_taxes, 'TPS')), 2, 'TPS delta');
  assert.equal(r2(taxAmount(d1.today_taxes, 'TVQ') - taxAmount(d0.today_taxes, 'TVQ')), 4, 'TVQ delta');

  // The detail: A's lines carry their tax-included totals and add back
  // up to the invoice total; C's inclusive line shows $20 + tax = $23;
  // the deposit is its own row with the ticket number; B is nowhere.
  const mine = d1.today_entries.filter((e) => String(e.description || '').includes(RUN) || e.type === 'deposit');
  const caseRow = d1.today_entries.find((e) => e.description === `Dash case ${RUN}`);
  const rechargeRow = d1.today_entries.find((e) => e.description === `Dash recharge ${RUN}`);
  const inclRow = d1.today_entries.find((e) => e.description === `Dash incl ${RUN}`);
  assert.ok(caseRow && rechargeRow && inclRow, 'all three sold lines are listed');
  assert.deepEqual([caseRow.amount, caseRow.total], [20, 23], 'taxable line: $20 + tax = $23');
  assert.deepEqual([rechargeRow.amount, rechargeRow.total], [25, 25], 'non-taxable line: no tax added');
  assert.equal(r2(caseRow.total + rechargeRow.total), 48, "invoice A's rows add back up to its total");
  assert.deepEqual([inclRow.amount, inclRow.total], [20, 23], 'inclusive line: $23 tax in = $20 + $3 tax');
  const depRow = d1.today_entries.find((e) => e.type === 'deposit' && e.ticket_number === tk.number);
  assert.ok(depRow, 'deposit row carries the ticket number');
  assert.deepEqual([depRow.amount, depRow.total], [30, 30], 'deposit row: amount, no tax');
  assert.ok(!d1.today_entries.some((e) => e.description === `Dash voided ${RUN}`), 'voided invoice line is excluded');
  assert.ok(mine.length >= 4, 'detail rows present');

  // No cost or profit figures anywhere in the new payload.
  for (const e of d1.today_entries) {
    assert.ok(!('unit_cost' in e) && !('cost' in e), 'entry carries no cost');
  }
  for (const p of d1.today_payments) assert.deepEqual(Object.keys(p).sort(), ['amount', 'method'], 'payment rows are method + amount only');
});

test('dashboard Today detail: a balance paid today on an older invoice gets its own row', async () => {
  const d0 = (await call('GET', '/api/dashboard')).body;
  const today = d0.today;
  const y = new Date(Date.parse(today + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
  // Invoice backdated to yesterday, partly paid with it (stamped
  // yesterday); the rest of the balance is paid today.
  const inv = (await call('POST', '/api/invoices', {
    date: y,
    lines: [{ description: `Dash old ${RUN}`, unit_price: 40, qty: 1, taxable: 0 }],
    payments: [{ method: 'cash', amount: 15 }],
  })).body;
  assert.equal(inv.total, 40, JSON.stringify(inv));
  assert.equal((await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'cash', amount: 25 })).status, 200);

  const d1 = (await call('GET', '/api/dashboard')).body;
  const bal = d1.today_entries.find((e) => e.type === 'balance' && e.invoice_number === inv.number);
  assert.ok(bal, 'balance row names the older invoice');
  assert.deepEqual([bal.amount, bal.total], [25, 25], 'balance row carries the payment amount');
  // The older invoice's sold line stays on its own day, not today's.
  assert.ok(!d1.today_entries.some((e) => e.description === `Dash old ${RUN}`), 'old invoice line is not in today detail');
  // The $25 is inside today's cash, like any money received today.
  assert.equal(r2(methodAmount(d1.today_payments, 'cash') - methodAmount(d0.today_payments, 'cash')), 25, 'cash delta = the balance payment');
  // A payment on an invoice created today produces no balance row.
  const invT = (await call('POST', '/api/invoices', {
    lines: [{ description: `Dash same-day ${RUN}`, unit_price: 10, qty: 1, taxable: 0 }],
  })).body;
  assert.equal((await call('POST', `/api/invoices/${invT.id}/payments`, { method: 'cash', amount: 10 })).status, 200);
  const d2 = (await call('GET', '/api/dashboard')).body;
  assert.ok(!d2.today_entries.some((e) => e.type === 'balance' && e.invoice_number === invT.number), 'same-day invoice payment has no balance row');
});

test('dashboard page: Today card is the detail table only; payments by method moved to the right column', async () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const dash = src.slice(src.indexOf('async function pageDashboard'), src.indexOf('function ticketTable'));
  assert.ok(dash.includes('today_entries'), 'Today card renders the detail entries');
  assert.ok(dash.includes('today-detail'), 'the detail renders as a table');
  assert.ok(dash.indexOf('<h2>Today</h2>') < dash.indexOf('Open repairs'), 'Today card sits above Open repairs');
  // Payments by method left the main block (owner, 2026-12-21): it is the
  // first card of the right column, above the appointments.
  assert.ok(dash.indexOf('Payments by method') > dash.indexOf('Open repairs'), 'payments card is out of the main column');
  assert.ok(dash.indexOf('Payments by method') < dash.indexOf("Today's appointments"), 'payments card sits above the appointments');
  // The totals lines left the card too: the Received today tile carries
  // the total and the tax detail stays on the Daily.
  assert.ok(!dash.includes('Money received'), 'no money-received line in the dashboard cards');
  assert.ok(!dash.includes('Tax collected'), 'no tax-collected line in the dashboard cards');
});
