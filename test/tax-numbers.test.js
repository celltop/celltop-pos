'use strict';
// TPS/TVQ registration numbers on invoices and receipts (BATCH-LIST §7).
// The numbers live in Settings → Store (tax1_number / tax2_number) and
// are shown on the A4 invoice (docHead with showTaxNumbers) and the
// 80 mm invoice receipt (receipt80) only when filled in — the defaults
// are empty, the real numbers are typed in by the shop owner after
// deployment, never hardcoded. They NEVER appear on a ticket receipt
// (A4 or 80 mm) or on a purchase order: docHead hides them unless the
// caller asks for them, and only the invoice does.
// The client-side builders are pulled out of public/app.js and run with
// stubbed helpers, same approach as the 80 mm receipt test in app.test.js.
// All numbers below are obviously fictitious (999…).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-taxnum-test-'));
const app = process.env.TEST_URL ? null : require('../server');

let base; let server; let cookie = '';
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

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// Extract a top-level `function name(...) { ... }` by brace counting.
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, name + ' builder missing from public/app.js');
  let depth = 0; let end = -1;
  for (let k = start; k < src.length; k++) {
    if (src[k] === '{') depth++;
    if (src[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end);
}

// Extract `const name = (...) => { ... };` — a block-bodied arrow function.
function extractBlockArrow(src, name) {
  const marker = 'const ' + name + ' = ';
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, name + ' missing from public/app.js');
  const open = src.indexOf('{', start);
  assert.notEqual(open, -1, 'could not find the body of ' + name);
  let depth = 0; let end = -1;
  for (let k = open; k < src.length; k++) {
    if (src[k] === '{') depth++;
    if (src[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end + 1); // trailing ';'
}

const escStub = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const moneyStub = (n) => `$${(Number(n) || 0).toFixed(2)}`;
const dtStub = (s) => s || '';

function loadDocHead(S) {
  return new Function('esc', 'dt', 'S', extractFunction(js, 'docHead') + '; return docHead;')(escStub, dtStub, S);
}
function loadReceipt80(S) {
  // receipt80 prints tax-inclusive lines at their before-tax price, so it
  // needs the printUnitPrice helper (and printRateSum behind it) in scope.
  return new Function('esc', 'money', 'dt', 'S',
    extractBlockArrow(js, 'printRateSum') + '\n'
    + extractBlockArrow(js, 'printUnitPrice') + '\n'
    + extractFunction(js, 'receipt80') + '; return receipt80;')(escStub, moneyStub, dtStub, S);
}

const EMAIL = 'o@x.com'; const PASSWORD = 'password123'; // same as app.test.js

// On a shared instance (TEST_URL) another test file may still be setting it
// up, so wait for setup to finish instead of racing it — and never attempt
// a second setup while the other file asserts its own succeeds (same pattern
// as test/tax-inclusive.test.js).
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

const SEmpty = { store_name: 'CellTop', store_address: '1134-A Mont-Royal E', store_phone: '514-523-2008', store_email: '', terms: 'No refunds on parts.', tax1_number: '', tax2_number: '' };
const SWithNumbers = { ...SEmpty, tax1_number: '999999999RT0001', tax2_number: '9999999999TQ0001' };

const baseInv = {
  number: 'INV-1', status: 'paid', created_at: '2026-12-07 10:00:00', customer_name: 'Ana', customer_phone: '', customer_email: '',
  ticket_number: 'T-1', warranty_days: 30,
  lines: [{ description: 'iPhone 13 Screen Econo', qty: 1, unit_price: 100 }],
  subtotal: 100, discount: 0,
  taxes: [{ name: 'TPS', rate: 5, amount: 5 }, { name: 'TVQ', rate: 9.975, amount: 9.98 }],
  total: 114.98, paid: 114.98, balance: 0, overpaid: 0, payments: [],
};

test('tax numbers default to empty and are stored via settings', async () => {
  await login();
  // (a) defaults are empty — nothing is shown on documents before the
  // shop owner types the real numbers in.
  const defaults = (await call('GET', '/api/settings')).body;
  assert.equal(defaults.tax1_number, '');
  assert.equal(defaults.tax2_number, '');
  // (b) updateSettings accepts the numbers and trims them, like tax names.
  const saved = (await call('PUT', '/api/settings', { tax1_number: '  999999999RT0001  ', tax2_number: '9999999999TQ0001' })).body;
  assert.equal(saved.tax1_number, '999999999RT0001');
  assert.equal(saved.tax2_number, '9999999999TQ0001');
  const reloaded = (await call('GET', '/api/settings')).body;
  assert.equal(reloaded.tax1_number, '999999999RT0001');
  assert.equal(reloaded.tax2_number, '9999999999TQ0001');
  // Same 40-character cap as the tax names.
  const capped = (await call('PUT', '/api/settings', { tax1_number: '9'.repeat(50) })).body;
  assert.equal(capped.tax1_number.length, 40);
  // The Settings → Store form has both fields and saves them.
  assert.match(js, /field\('N° TPS', inp\('tax1_number', S\.tax1_number\)\)/);
  assert.match(js, /field\('N° TVQ', inp\('tax2_number', S\.tax2_number\)\)/);
  assert.match(js, /'tax1_number'/);
  assert.match(js, /'tax2_number'/);
});

test('docHead (A4) shows the numbers only for invoices, only when set', () => {
  // The invoice asks for them (4th argument); anything else gets none.
  const withNumbers = loadDocHead(SWithNumbers)('Facture', 'INV-1', '2026-12-07 10:00:00', true);
  assert.match(withNumbers, /N° TPS : 999999999RT0001/);
  assert.match(withNumbers, /N° TVQ : 9999999999TQ0001/);
  const empty = loadDocHead(SEmpty)('Facture', 'INV-1', '2026-12-07 10:00:00', true);
  assert.doesNotMatch(empty, /N° TPS/);
  assert.doesNotMatch(empty, /N° TVQ/);
  // Default callers (ticket receipt, purchase order) never see them,
  // even with the numbers filled in.
  const notInvoice = loadDocHead(SWithNumbers)('Reçu de réparation', 'T-1001', '2026-12-07 10:00:00');
  assert.doesNotMatch(notInvoice, /N° TPS/);
  assert.doesNotMatch(notInvoice, /N° TVQ/);
});

test('only the invoice asks docHead for the tax numbers', () => {
  assert.match(js, /docHead\(i\.status === 'paid' \? 'Reçu' : 'Facture', i\.number, i\.created_at, true\)/);
  assert.match(js, /docHead\('Reçu de réparation', t\.number, t\.created_at\)/);
  assert.match(js, /docHead\('Purchase order', p\.number, p\.created_at\)/);
  assert.ok(!js.includes("docHead('Reçu de réparation', t.number, t.created_at, true)"), 'ticket receipt asks for the tax numbers');
  assert.ok(!js.includes("docHead('Purchase order', p.number, p.created_at, true)"), 'purchase order asks for the tax numbers');
});

test('receipt80 shows the numbers only when set', () => {
  const withNumbers = loadReceipt80(SWithNumbers)(baseInv);
  assert.match(withNumbers, /N° TPS : 999999999RT0001/);
  assert.match(withNumbers, /N° TVQ : 9999999999TQ0001/);
  const empty = loadReceipt80(SEmpty)(baseInv);
  assert.doesNotMatch(empty, /N° TPS/);
  assert.doesNotMatch(empty, /N° TVQ/);
});
