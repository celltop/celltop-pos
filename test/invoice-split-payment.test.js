'use strict';
// Split payment on the invoice (2026-12-10). Malek's case, again: a $120
// repair, the client pays $20 cash + $100 debit. The till Split (lot 7)
// only covers shop sales — a repair is paid on its invoice, and Take
// payment took one amount in one method, so a split needed two separate
// Take payment steps. Now Take payment has a Split button that opens the
// same Cash + Debit + Credit amounts as the till, against the balance;
// each non-zero part is recorded as its own payment through the same
// endpoint, so the invoice ends paid with one payment per method. Debit
// and Credit are stored as the debit or credit they really were, like at
// the till. These tests fail without the change: the Take payment modal
// has no Split button and no split modal.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-invoice-split-test-'));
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
  if (!app) { base = process.env.TEST_URL.replace(/\/$/, ''); return; }
  server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server?.close());

async function login() {
  let r = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  if (r.status !== 200) r = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
}

// One non-taxable $120 line: the payment logic is what is tested here,
// and a non-taxable line makes the total exactly $120.00 with no tax math.
const line120 = () => ({ description: 'Screen repair — iPhone 13', unit_price: 120, qty: 1, taxable: 0 });
async function unpaid120() {
  const r = await call('POST', '/api/invoices', { lines: [line120()] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.total, 120);
  assert.equal(r.body.status, 'unpaid');
  return r.body;
}

// The split modal's flow, step by step: two Take payment calls against
// the same invoice, one per method.
test('invoice split: $20 cash + $100 debit ends Paid with both payments listed', async () => {
  await login();
  const inv = await unpaid120();
  let r = await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'cash', amount: 20 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, 'partial');
  assert.equal(r.body.paid, 20);
  assert.equal(r.body.balance, 100);
  r = await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'debit', amount: 100 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, 'paid');
  assert.equal(r.body.paid, 120);
  assert.equal(r.body.balance, 0);
  assert.deepEqual(r.body.payments.map((p) => [p.method, p.amount]), [['cash', 20], ['debit', 100]]);
});

test('invoice split: three methods, and a short split stays partial until the rest lands', async () => {
  await login();
  // Cash + Debit + Credit in one split.
  let inv = await unpaid120();
  let r = await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'cash', amount: 20 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'debit', amount: 50 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'credit', amount: 50 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, 'paid');
  assert.deepEqual(r.body.payments.map((p) => [p.method, p.amount]), [['cash', 20], ['debit', 50], ['credit', 50]]);
  // A split that does not add up to the balance is a partial payment,
  // not a paid invoice: the modal refuses it, but the invoice waits for
  // the rest instead of pretending to be paid.
  inv = await unpaid120();
  r = await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'cash', amount: 20 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'debit', amount: 50 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, 'partial');
  assert.equal(r.body.paid, 70);
  assert.equal(r.body.balance, 50);
  r = await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'credit', amount: 50 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, 'paid');
  assert.equal(r.body.balance, 0);
});

// ---------------------------------------------------------------- front-end
const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const invStart = js.indexOf('async function pageInvoice');
assert.notEqual(invStart, -1, 'pageInvoice missing from public/app.js');
const invEnd = js.indexOf('async function pagePOs', invStart);
const inv = js.slice(invStart, invEnd === -1 ? undefined : invEnd);

test('Take payment has a Split button; the split modal mirrors the till split', () => {
  assert.ok(inv.includes('id="splitpay">Split'), 'Take payment must have a Split button');
  assert.ok(inv.includes('<h2>Split payment</h2>'), 'invoice Split modal missing');
  assert.ok(inv.includes('Balance ${money(total)}'), 'invoice Split modal must show the balance');
  for (const f of [`field('Cash'`, `field('Debit'`, `field('Credit'`]) assert.ok(inv.includes(f), 'invoice Split modal missing field: ' + f);
  assert.ok(inv.includes('id="srem">Remaining:'), 'invoice Split modal must show the remaining amount');
  assert.ok(inv.includes(`$('#sgo', m2).disabled = Math.abs(rem) >= 0.005`), 'invoice Split Confirm must stay disabled until the amounts sum to the balance');
  // The modal reuses the till's remaining check, so the amounts must add
  // up to the balance before Confirm unlocks.
  assert.ok(inv.includes('splitRemaining(total, vals[0], vals[1], vals[2])'), 'invoice Split must use splitRemaining against the balance');
  // One payment per non-zero method, through the same endpoint as Take
  // payment, posted in turn so the invoice ends paid.
  assert.ok(inv.includes(`payments = ['cash', 'debit', 'credit'].map((k) => ({ method: k, amount:`), 'invoice Split must build one payment per method with its amount');
  assert.ok(inv.includes(`.filter((p) => p.amount > 0)`), 'invoice Split must drop zero-amount methods');
  assert.ok(inv.includes('for (const p of payments) await POST(`/invoices/${i.id}/payments`, p);'), 'invoice Split must record each part through the payments endpoint');
});
