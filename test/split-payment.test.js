'use strict';
// Split payment at the till (lot 7, 2026-12-09). Malek's case: a $120 sale,
// the client pays $20 cash + $100 debit. The till used to take the full
// total in one method only (Cash/Card/Transfer), so a split needed Save
// unpaid + two Take payment steps on the invoice. Now the till has Cash,
// Debit, Credit and Split buttons: Split opens Cash + Debit + Credit
// amounts that must add up to the total, and the sale is created already
// paid with one payment per method. Card is gone from the till (its old
// records still render as "Card"); Bank transfer stays on the invoice's
// Take payment. These tests fail without the change: recordPayment rejects
// debit/credit, and the till has no Split button.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-split-payment-test-'));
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

test('recordPayment accepts debit and credit, still accepts legacy card, rejects unknown methods', async () => {
  await login();
  // Debit pays a $120 invoice in full.
  let inv = await unpaid120();
  let r = await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'debit', amount: 120 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, 'paid');
  assert.equal(r.body.paid, 120);
  assert.equal(r.body.balance, 0);
  assert.deepEqual(r.body.payments.map((p) => [p.method, p.amount]), [['debit', 120]]);
  // Credit pays another $120 invoice in full.
  inv = await unpaid120();
  r = await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'credit', amount: 120 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, 'paid');
  // A payment with the old 'card' method still works (seed data and
  // invoices paid before this lot carry it).
  inv = await unpaid120();
  r = await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'card', amount: 120 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, 'paid');
  // An unknown method is refused and the invoice is untouched.
  inv = await unpaid120();
  r = await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'bitcoin', amount: 120 });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  const after = (await call('GET', `/api/invoices/${inv.id}`)).body;
  assert.equal(after.status, 'unpaid');
  assert.equal(after.paid, 0);
});

test('split invoice: $20 cash + $100 debit on a $120 total ends Paid with both payments', async () => {
  await login();
  const r = await call('POST', '/api/invoices', {
    lines: [line120()],
    payments: [{ method: 'cash', amount: 20 }, { method: 'debit', amount: 100 }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, 'paid');
  assert.equal(r.body.total, 120);
  assert.equal(r.body.paid, 120);
  assert.equal(r.body.balance, 0);
  assert.deepEqual(r.body.payments.map((p) => [p.method, p.amount]), [['cash', 20], ['debit', 100]]);
});

test('split invoice: three methods, and a short split stays partial (the till blocks it, the server records it)', async () => {
  await login();
  // Cash + Debit + Credit in one sale.
  let r = await call('POST', '/api/invoices', {
    lines: [line120()],
    payments: [{ method: 'cash', amount: 20 }, { method: 'debit', amount: 50 }, { method: 'credit', amount: 50 }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, 'paid');
  assert.deepEqual(r.body.payments.map((p) => [p.method, p.amount]), [['cash', 20], ['debit', 50], ['credit', 50]]);
  // A split that does not add up to the total is a partial payment, not a
  // paid invoice: the till modal refuses it, but the server never pretends
  // the sale is fully paid.
  r = await call('POST', '/api/invoices', {
    lines: [line120()],
    payments: [{ method: 'cash', amount: 20 }, { method: 'debit', amount: 50 }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, 'partial');
  assert.equal(r.body.paid, 70);
  assert.equal(r.body.balance, 50);
});

test('split invoice over the total is rejected and creates no invoice', async () => {
  await login();
  const uniq = `Split${Date.now().toString(36)}`;
  const cust = (await call('POST', '/api/customers', { first_name: uniq })).body;
  const r = await call('POST', '/api/invoices', {
    customer_id: cust.id,
    lines: [line120()],
    payments: [{ method: 'cash', amount: 100 }, { method: 'debit', amount: 100 }],
  });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.match(JSON.stringify(r.body), /balance/i);
  // The whole creation rolled back: no invoice exists for that customer.
  const found = (await call('GET', `/api/invoices?q=${encodeURIComponent(uniq)}`)).body;
  assert.deepEqual(found, []);
});

// ---------------------------------------------------------------- front-end
const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

function extract(re, what) {
  const m = js.match(re);
  assert.ok(m, what + ' missing from public/app.js');
  return m[0];
}

test('splitRemaining: the three amounts must add up to the total', () => {
  const src = extract(/const splitRemaining = \(total, cash, debit, credit\) => [^;]+;/, 'splitRemaining');
  const splitRemaining = new Function(`${src}; return splitRemaining;`)();
  assert.equal(splitRemaining(120, 20, 100, 0), 0);
  assert.equal(splitRemaining(120, 20, 50, 0), 50);
  assert.equal(splitRemaining(120, 0, 0, 0), 120);
  assert.equal(splitRemaining(120, 20, 100, 10), -10);
  assert.equal(splitRemaining(120, 60, 60, 0), 0);
  // Empty fields count as zero, like the modal's inputs.
  assert.equal(splitRemaining(120, '20', '100', ''), 0);
});

test('payLabel: debit, credit and every legacy method render with a label', () => {
  const src = extract(/const PAY_LABELS = \{[^}]+\};\s*const payLabel = \(m\) => [^;]+;/, 'payLabel');
  const payLabel = new Function(`${src}; return payLabel;`)();
  assert.equal(payLabel('cash'), 'Cash');
  assert.equal(payLabel('debit'), 'Debit');
  assert.equal(payLabel('credit'), 'Credit');
  assert.equal(payLabel('card'), 'Card');
  assert.equal(payLabel('transfer'), 'Bank transfer');
  assert.equal(payLabel('store_credit'), 'Store credit');
  assert.equal(payLabel('other'), 'Other');
});

test('till buttons are Cash, Debit, Credit, Split — no Card or Transfer', () => {
  const posStart = js.indexOf('async function pagePOS');
  assert.notEqual(posStart, -1, 'pagePOS missing from public/app.js');
  const posEnd = js.indexOf('async function pageTicket', posStart);
  const pos = js.slice(posStart, posEnd === -1 ? undefined : posEnd);
  // The buttons row: three labelled pay buttons plus Split.
  assert.ok(pos.includes(`[['cash', 'Cash'], ['debit', 'Debit'], ['credit', 'Credit']]`), 'till pay buttons must be Cash, Debit, Credit');
  assert.ok(pos.includes('id="split">Split'), 'till must have a Split button');
  // No Card/Transfer pay button and no card reference prompt at the till.
  assert.ok(!pos.includes(`data-pay="card"`), 'till still has a Card button');
  assert.ok(!pos.includes(`data-pay="transfer"`), 'till still has a Transfer button');
  assert.ok(pos.includes(`if (method === 'credit')`), 'the card reference prompt must follow Credit, not Card');
  // The Split modal: three amount fields, Confirm disabled until the
  // amounts add up to the total, one payment per non-zero method.
  assert.ok(pos.includes('Split payment'), 'Split modal missing');
  for (const f of [`field('Cash'`, `field('Debit'`, `field('Credit'`]) assert.ok(pos.includes(f), 'Split modal missing field: ' + f);
  assert.ok(pos.includes(`$('#sgo', m).disabled = Math.abs(rem) >= 0.005`), 'Split Confirm must stay disabled until the amounts sum to the total');
  assert.ok(pos.includes(`payments = ['cash', 'debit', 'credit'].map((k) => ({ method: k, amount:`), 'Split must post one payment per method with its amount');
  assert.ok(pos.includes(`.filter((p) => p.amount > 0)`), 'Split must drop zero-amount methods');
});

test('Take payment offers Debit and Credit, keeps Bank transfer; deposits offer Debit and Credit too', () => {
  assert.ok(js.includes(`const PAY_METHODS = [['cash', 'Cash'], ['debit', 'Debit'], ['credit', 'Credit'], ['transfer', 'Bank transfer'], ['other', 'Other']]`),
    'PAY_METHODS must be Cash, Debit, Credit, Bank transfer, Other');
  assert.ok(js.includes(`sel('method', PAY_METHODS_FULL, 'cash')`), 'Take payment must use the full method list');
  assert.ok(js.includes(`['store_credit', 'Store credit']`), 'Take payment must still offer Store credit');
  assert.ok(js.includes(`sel('deposit_method', PAY_METHODS, 'cash')`), 'deposit selector must use PAY_METHODS');
  assert.ok(js.includes(`sel('method', PAY_METHODS, 'cash')`), 'Take deposit modal must use PAY_METHODS');
  // Payments are shown with their label everywhere, never the raw method.
  assert.equal((js.match(/esc\(p\.method\)|esc\(x\.method\)/g) || []).length, 0, 'a payment method is still displayed raw');
  assert.ok(js.includes('esc(payLabel(p.method))'), 'invoice/receipt/report must show the payment label');
  assert.ok(js.includes('esc(payLabel(x.method))'), 'deposits must show the payment label');
});
