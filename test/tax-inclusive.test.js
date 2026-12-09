'use strict';
// Tax-inclusive sales (Quebec): when the POS "Prix taxes incluses" box is
// checked, the entered prices already include TPS + TVQ and the invoice
// extracts the taxes (price ÷ 1.14975) instead of adding them on top.
// The discount applies to the tax-inclusive amount before extraction.
// These tests fail without the change: calcTotals used to only add taxes
// on top, createInvoice had nowhere to store the flag, and the invoice
// builders had no "taxes incluses" mention.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { calcTotals } = require('../src/services');

const TAXES = [
  { name: 'TPS', rate: 5 },
  { name: 'TVQ', rate: 9.975 },
];
const TAXES_BREAKDOWN = [
  { name: 'TPS', rate: 5, amount: 5 },
  { name: 'TVQ', rate: 9.975, amount: 9.98 },
];

test('calcTotals extracts both taxes from a tax-inclusive price', () => {
  // Reference case: 114,98 $ taxes incluses → 100,00 $ + TPS 5,00 $ + TVQ 9,98 $.
  assert.deepEqual(
    calcTotals([{ qty: 1, unit_price: 114.98, taxable: 1 }], 0, TAXES, { tax_inclusive: true }),
    { subtotal: 100, discount: 0, taxes: TAXES_BREAKDOWN, tax: 14.98, total: 114.98 });
});

test('calcTotals applies the discount to the tax-inclusive amount first', () => {
  // 114,98 $ − rabais 11,50 $ = 103,48 $ → base 90,00 $, TPS 4,50 $, TVQ 8,98 $.
  const t = calcTotals([{ qty: 1, unit_price: 114.98, taxable: 1 }], 11.5, TAXES, { tax_inclusive: true });
  assert.equal(t.subtotal, 90);
  assert.equal(t.discount, 11.5);
  assert.deepEqual(t.taxes, [{ name: 'TPS', rate: 5, amount: 4.5 }, { name: 'TVQ', rate: 9.975, amount: 8.98 }]);
  assert.equal(t.tax, 13.48);
  assert.equal(t.total, 103.48);
});

test('calcTotals leaves the tax-exclusive path unchanged', () => {
  assert.deepEqual(
    calcTotals([{ qty: 1, unit_price: 100, taxable: 1 }], 0, TAXES),
    { subtotal: 100, discount: 0, taxes: TAXES_BREAKDOWN, tax: 14.98, total: 114.98 });
});

test('calcTotals tax-inclusive: non-taxable lines keep their price', () => {
  const lines = [
    { qty: 1, unit_price: 114.98, taxable: 1 },
    { qty: 1, unit_price: 10, taxable: 0 },
  ];
  const t = calcTotals(lines, 0, TAXES, { tax_inclusive: true });
  assert.equal(t.subtotal, 110);
  assert.deepEqual(t.taxes, TAXES_BREAKDOWN);
  assert.equal(t.total, 124.98);
  // Discount shared pro-rata between taxable and non-taxable lines:
  // 12,50 $ off 124,98 $ → base 99,00 $, TPS 4,50 $, TVQ 8,98 $, total 112,48 $.
  const d = calcTotals(lines, 12.5, TAXES, { tax_inclusive: true });
  assert.equal(d.subtotal, 99);
  assert.deepEqual(d.taxes, [{ name: 'TPS', rate: 5, amount: 4.5 }, { name: 'TVQ', rate: 9.975, amount: 8.98 }]);
  assert.equal(d.total, 112.48);
});

test('calcTotals tax-inclusive: the total stays the price the customer pays', () => {
  // 10 $ tout compris: base 8,70 $, TPS 0,44 $, TVQ 0,87 $ — the separately
  // rounded lines add to 10,01 $, so the total is the inclusive 10,00 $,
  // not subtotal + tax.
  const t = calcTotals([{ qty: 1, unit_price: 10, taxable: 1 }], 0, TAXES, { tax_inclusive: true });
  assert.equal(t.subtotal, 8.7);
  assert.deepEqual(t.taxes, [{ name: 'TPS', rate: 5, amount: 0.44 }, { name: 'TVQ', rate: 9.975, amount: 0.87 }]);
  assert.equal(t.tax, 1.31);
  assert.equal(t.total, 10);
});

test('calcTotals tax-inclusive with no active tax is the gross price', () => {
  assert.deepEqual(
    calcTotals([{ qty: 1, unit_price: 10, taxable: 1 }], 0, [], { tax_inclusive: true }),
    { subtotal: 10, discount: 0, taxes: [], tax: 0, total: 10 });
});

// ------------------------------------------------------------------ HTTP
// Runs against a fresh Node server by default, or against any running
// instance with TEST_URL (e.g. `npx wrangler dev` then
// `TEST_URL=http://localhost:8787 npm test`).
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-taxincl-test-'));
const app = process.env.TEST_URL ? null : require('../server');

let base; let server; let cookie = '';
const call = async (method, url, body, headers = {}) => {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  return { status: r.status, body: await r.json() };
};

const EMAIL = 'o@x.com'; const PASSWORD = 'password123'; // same as app.test.js

test.before(async () => {
  if (!app) { base = process.env.TEST_URL.replace(/\/$/, ''); return; }
  server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server?.close());

async function login() {
  if (app) {
    // Own server: set it up directly.
    const s = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
    assert.equal(s.status, 200, JSON.stringify(s.body));
  } else {
    // Shared instance: another test file may still be setting it up, so
    // wait for setup to finish instead of racing it — and never attempt
    // a second setup while the other file asserts its own succeeds.
    for (let i = 0; i < 120; i++) {
      const st = await call('GET', '/api/status');
      if (st.body.setup_required === false) break;
      if (i === 119) {
        // Nobody set the instance up (this file run on its own): do it.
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

// The other test file briefly sets tax2_rate to 0 mid-run (single-tax
// fallback check): set the Quebec rates right before creating invoices,
// and retry until a read-back confirms they stuck.
async function ensureTaxes() {
  for (let i = 0; i < 20; i++) {
    await call('PUT', '/api/settings', { tax1_name: 'TPS', tax1_rate: 5, tax2_name: 'TVQ', tax2_rate: 9.975 });
    const st = (await call('GET', '/api/settings')).body;
    if (st.tax1_rate === 5 && st.tax2_rate === 9.975) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.fail('Quebec tax settings did not stick');
}

test('tax-inclusive invoice over HTTP persists the flag and re-displays', async (t) => {
  await login();

  await t.test('114,98 $ taxes incluses extracts TPS + TVQ', async () => {
    await ensureTaxes();
    const inv = (await call('POST', '/api/invoices', { lines: [{ description: 'Accessoire', unit_price: 114.98 }], tax_inclusive: true })).body;
    assert.equal(inv.subtotal, 100);
    assert.deepEqual(inv.taxes, TAXES_BREAKDOWN);
    assert.equal(inv.tax, 14.98);
    assert.equal(inv.total, 114.98);
    assert.equal(inv.tax_inclusive, 1);
    // Re-read: the flag and the extracted amounts come back as stored.
    const again = (await call('GET', `/api/invoices/${inv.id}`)).body;
    assert.equal(again.tax_inclusive, 1);
    assert.equal(again.subtotal, 100);
    assert.deepEqual(again.taxes, TAXES_BREAKDOWN);
    assert.equal(again.total, 114.98);
  });

  await t.test('discount applies before extraction', async () => {
    await ensureTaxes();
    const inv = (await call('POST', '/api/invoices', { lines: [{ description: 'Accessoire', unit_price: 114.98 }], discount: 11.5, tax_inclusive: true })).body;
    assert.equal(inv.subtotal, 90);
    assert.deepEqual(inv.taxes, [{ name: 'TPS', rate: 5, amount: 4.5 }, { name: 'TVQ', rate: 9.975, amount: 8.98 }]);
    assert.equal(inv.total, 103.48);
    assert.equal(inv.tax_inclusive, 1);
  });

  await t.test('invoice without the flag stays tax-exclusive (tax_inclusive 0)', async () => {
    await ensureTaxes();
    const inv = (await call('POST', '/api/invoices', { lines: [{ description: 'Accessoire', unit_price: 100 }] })).body;
    assert.equal(inv.subtotal, 100);
    assert.equal(inv.total, 114.98);
    assert.equal(inv.tax_inclusive, 0);
  });
});

test('migration appends the tax_inclusive column at the end', () => {
  const db = fs.readFileSync(path.join(__dirname, '..', 'src', 'db.js'), 'utf8');
  assert.match(db, /ALTER TABLE invoices ADD COLUMN tax_inclusive INTEGER NOT NULL DEFAULT 0;/);
  // Appended after the two-tax migration, never inserted before an older one.
  assert.ok(db.indexOf('tax_inclusive') > db.indexOf('ADD COLUMN taxes'), 'migration must be appended after the taxes migration');
});

// ------------------------------------------------------------------ frontend
const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const escStub = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const moneyStub = (n) => `$${(Number(n) || 0).toFixed(2)}`;
const SStub = { store_name: 'CellTop', store_address: '1134-A Mont-Royal E', store_phone: '514-523-2008', store_email: '', terms: 'No refunds on parts.' };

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

// Extract the `const doc = () => `...`;` template inside pageInvoice.
function extractDoc(src) {
  const m = src.match(/const doc = \(\) => `([\s\S]*?)`;/);
  assert.ok(m, 'doc() builder missing from pageInvoice in public/app.js');
  return m[1];
}

const inclInv = {
  number: 'INV-1', status: 'paid', created_at: '2026-12-08 10:00:00', customer_name: 'Ana', customer_phone: '', customer_email: '',
  ticket_number: '', warranty_days: 30, tax_inclusive: 1,
  lines: [{ description: 'Accessoire', qty: 1, unit_price: 114.98 }],
  subtotal: 100, discount: 0,
  taxes: TAXES_BREAKDOWN,
  total: 114.98, paid: 114.98, balance: 0, overpaid: 0, payments: [{ method: 'cash', amount: 114.98, created_at: '2026-12-08 10:00:00' }],
};

function loadReceipt80() {
  return new Function('esc', 'money', 'dt', 'S', extractFunction(js, 'receipt80') + '; return receipt80;')(escStub, moneyStub, (s) => s || '', SStub);
}

function loadDoc() {
  const docHeadStub = (title, number) => 'TITLE:' + title + ' ' + number;
  const build = new Function('docHead', 'esc', 'money', 'dt', 'S', 'i', 'const doc = () => `' + extractDoc(js) + '`; return doc();');
  return (inv) => build(docHeadStub, escStub, moneyStub, (s) => s || '', SStub, inv);
}

test('POS checkbox sends tax_inclusive and extracts with the same formula', () => {
  assert.match(js, /id="taxinc"/);
  assert.match(js, /Prix taxes incluses/);
  assert.match(js, /taxInclusive = e\.target\.checked/);
  assert.match(js, /tax_inclusive: taxInclusive/);
  // Same extraction as the server: base = gross ÷ (1 + sum of active rates).
  assert.match(js, /\/ \(1 \+ rateSum\)/);
});

test('80mm receipt and A4 invoice show "Prix taxes incluses" only when flagged', () => {
  const receipt80 = loadReceipt80();
  const doc = loadDoc();
  for (const [name, render] of [['receipt80', receipt80], ['doc', doc]]) {
    const html = render(inclInv);
    assert.match(html, /Prix taxes incluses/, name + ': missing mention on a tax-inclusive invoice');
    assert.match(html, /\$114\.98/, name + ': line keeps the price as entered (taxes incluses)');
    assert.match(html, /\$100\.00/, name + ': subtotal is the extracted pre-tax base');
    assert.match(html, /TPS \(5%\)/);
    assert.match(html, /TVQ \(9\.975%\)/);
    const plain = render({ ...inclInv, tax_inclusive: 0 });
    assert.doesNotMatch(plain, /Prix taxes incluses/, name + ': mention shown on a tax-exclusive invoice');
  }
});
