'use strict';
// Printed invoices show tax-inclusive lines at their before-tax price
// (2026-12-10). Malek's case: repair invoice INV-1024, battery entered
// at 80,00 $ TTC + LCD at 120,00 $ TTC, subtotal 173,95 $, total 200,00 $.
// The printed lines still showed the TTC prices with a "(TTC)" mark, and
// a "Prix taxes incluses" row with no amount sat in the totals. Now the
// printed A4 lines and the 80 mm receipt lines show the extracted
// before-tax price (80 ÷ 1,14975 = 69,58 $; 120 ÷ 1,14975 = 104,37 $),
// with no "(TTC)" mark and no amount-less "Prix taxes incluses" row —
// on repair invoices and on normal till invoices alike. Stored prices
// and all totals are untouched: subtotal, taxes and total stay exactly
// as the server computed them. These tests fail without the change: the
// renderers print the TTC prices with "(TTC)" and the note row.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// Extract a top-level `function name(...) { ... }` by brace counting.
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, name + ' missing from public/app.js');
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

// Settings the shop runs: TPS 5 % + TVQ 9,975 % on the same base.
const S = {
  currency: 'CAD', store_name: 'CellTop', store_address: '1134-A Avenue du Mont-Royal E',
  store_phone: '(514) 523-2008', store_email: 'celltopmtl@gmail.com',
  tax1_name: 'TPS', tax1_rate: 5, tax2_name: 'TVQ', tax2_rate: 9.975,
  tax1_number: '747060606 RT0001', tax2_number: '1229011410 TQ0001', terms: 'Garantie 30 jours.',
};
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Fixed two-decimal money so the assertions do not depend on the test
// runner's locale; the point here is which numbers print, not Intl.
const money = (n) => (Math.round((Number(n) || 0) * 100) / 100).toFixed(2);
const dt = (s) => String(s || '');
const payLabel = (m) => m;

const receipt80 = new Function(
  'S', 'esc', 'money', 'dt', 'payLabel',
  extractBlockArrow(js, 'printRateSum') + '\n'
  + extractBlockArrow(js, 'printUnitPrice') + '\n'
  + extractFunction(js, 'receipt80') + '\nreturn receipt80;',
)(S, esc, money, dt, payLabel);
const printUnitPrice = new Function(
  'S', extractBlockArrow(js, 'printRateSum') + '\n' + extractBlockArrow(js, 'printUnitPrice') + '\nreturn printUnitPrice;',
)(S);

// Malek's INV-1024, as the API returns it: TTC prices stored, totals
// already computed by the server.
const inv1024 = () => ({
  number: 'INV-1024', status: 'paid', created_at: '2026-12-10 14:09:00',
  customer_name: 'Marie-andre', customer_phone: '4384020160', customer_email: '',
  ticket_number: 'T-3235', warranty_days: 30, tax_inclusive: 0,
  lines: [
    { description: 'BATTERIE 13 PRO EXTENDED', qty: 1, unit_price: 80, taxable: 1, tax_inclusive: 1 },
    { description: 'LCD 13 PRO', qty: 1, unit_price: 120, taxable: 1, tax_inclusive: 1 },
  ],
  subtotal: 173.95, taxes: [{ name: 'TPS', rate: 5, amount: 8.7 }, { name: 'TVQ', rate: 9.975, amount: 17.35 }],
  tax: 26.05, discount: 0, total: 200, paid: 200, balance: 0, overpaid: 0,
  payments: [{ method: 'cash', amount: 200, created_at: '2026-12-10 14:09:00' }],
});

test('printUnitPrice: a TTC line extracts its before-tax price', () => {
  const inv = inv1024();
  assert.equal(printUnitPrice(inv, inv.lines[0]), 69.58, '80 TTC must print 69.58');
  assert.equal(printUnitPrice(inv, inv.lines[1]), 104.37, '120 TTC must print 104.37');
  // The extraction uses the invoice's own rates, so it still works if the
  // shop's settings changed after invoicing.
  assert.equal(printUnitPrice({ ...inv, taxes: [{ name: 'TPS', rate: 5, amount: 1 }, { name: 'TVQ', rate: 9.975, amount: 1 }] }, inv.lines[0]), 69.58);
  // A tax-exclusive line and a non-taxable TTC line keep their price.
  assert.equal(printUnitPrice(inv, { ...inv.lines[0], tax_inclusive: 0 }), 80);
  assert.equal(printUnitPrice(inv, { ...inv.lines[0], taxable: 0 }), 80);
  // A legacy invoice whose lines carry no flag but whose whole-invoice
  // flag is set extracts too, like the server's totals.
  assert.equal(printUnitPrice({ ...inv, tax_inclusive: 1 }, { ...inv.lines[0], tax_inclusive: 0 }), 69.58);
  // No usable rate anywhere: the TTC price prints as-is, never NaN.
  const noRate = new Function(
    'S', extractBlockArrow(js, 'printRateSum') + '\n' + extractBlockArrow(js, 'printUnitPrice') + '\nreturn printUnitPrice;',
  )({ tax1_rate: 0, tax2_rate: 0, tax_rate: 0 });
  assert.equal(noRate({ taxes: [] }, inv.lines[0]), 80);
});

test('80 mm receipt: TTC lines print before taxes, no (TTC), no note row', () => {
  const html = receipt80(inv1024());
  assert.ok(html.includes('69.58'), 'battery must print 69.58, got: ' + html);
  assert.ok(html.includes('104.37'), 'LCD must print 104.37');
  assert.ok(!html.includes('80.00'), 'the TTC battery price must not print');
  assert.ok(!html.includes('120.00'), 'the TTC LCD price must not print');
  assert.ok(!html.includes('(TTC)'), 'no (TTC) mark on printed lines');
  assert.ok(!html.includes('Prix taxes incluses'), 'no amount-less note row');
  // Totals are untouched: the same subtotal, taxes and total as the photo.
  assert.ok(html.includes('173.95'), 'subtotal stays 173.95');
  assert.ok(html.includes('8.70'), 'TPS stays 8.70');
  assert.ok(html.includes('17.35'), 'TVQ stays 17.35');
  assert.ok(html.includes('200.00'), 'total stays 200.00');
});

test('80 mm receipt: a mixed invoice extracts only its TTC lines', () => {
  const inv = inv1024();
  inv.lines = [
    { description: 'Screen', qty: 1, unit_price: 114.98, taxable: 1, tax_inclusive: 1 },
    { description: 'Labor', qty: 1, unit_price: 50, taxable: 1, tax_inclusive: 0 },
  ];
  inv.subtotal = 150; inv.taxes = [{ name: 'TPS', rate: 5, amount: 7.5 }, { name: 'TVQ', rate: 9.975, amount: 14.96 }];
  inv.tax = 22.46; inv.total = 172.46; inv.paid = 0; inv.balance = 172.46; inv.payments = [];
  const html = receipt80(inv);
  assert.ok(html.includes('100.00'), '114.98 TTC must print 100.00');
  assert.ok(html.includes('50.00'), 'the tax-exclusive labor line keeps 50.00');
  assert.ok(!html.includes('114.98'), 'the TTC price must not print');
  assert.ok(!html.includes('(TTC)'), 'no (TTC) mark');
});

// ---------------------------------------------------------------- A4 invoice
const invStart = js.indexOf('async function pageInvoice(el, id)');
assert.notEqual(invStart, -1, 'pageInvoice missing from public/app.js');
const invEnd = js.indexOf('async function pagePOs', invStart);
const pageInvoice = js.slice(invStart, invEnd === -1 ? undefined : invEnd);

test('A4 invoice: lines print through printUnitPrice, no (TTC), no note row', () => {
  assert.ok(pageInvoice.includes('const p = printUnitPrice(i, l)'), 'A4 lines must go through printUnitPrice');
  assert.ok(pageInvoice.includes('${money(p)}'), 'A4 price column must show the extracted price');
  assert.ok(pageInvoice.includes('${money(l.qty * p)}'), 'A4 amount column must use the extracted price');
  assert.ok(!pageInvoice.includes('(TTC)'), 'no (TTC) mark on A4 lines');
  assert.ok(!pageInvoice.includes('Prix taxes incluses'), 'no amount-less note row in the A4 totals');
});

test('till totals: no "Prix taxes incluses" row any more', () => {
  const posJs = extractFunction(js, 'pagePOS');
  const drawTotals = extractBlockArrow(posJs, 'drawTotals');
  assert.ok(!drawTotals.includes('Prix taxes incluses'), 'till totals must not render the note row');
  assert.ok(!posJs.includes('anyIncl'), 'the anyIncl flag is gone with the row');
  // The entry UI is untouched: the Tx in checkbox still ticks TTC lines.
  assert.ok(posJs.includes('> Tx in</label>'), 'till cart keeps its Tx in checkbox');
});

// ---------------------------------------------------------------- HTTP: the
// stored invoice keeps its TTC prices — only the printed display changes.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-invoice-print-test-'));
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
  if (!app) { base = process.env.TEST_URL.replace(/\/$/, ''); return; }
  server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server?.close());

async function login() {
  let r = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  if (r.status !== 200) r = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
}

test('stored invoice: TTC prices and totals stay exactly as entered', async () => {
  await login();
  const inv = (await call('POST', '/api/invoices', {
    lines: [
      { description: 'BATTERIE 13 PRO EXTENDED', qty: 1, unit_price: 80, taxable: 1, tax_inclusive: 1 },
      { description: 'LCD 13 PRO', qty: 1, unit_price: 120, taxable: 1, tax_inclusive: 1 },
    ],
  })).body;
  assert.equal(inv.subtotal, 173.95, 'subtotal stays 173.95');
  assert.equal(inv.total, 200, 'total stays 200.00');
  assert.deepEqual(inv.taxes.map((t) => [t.name, t.amount]), [['TPS', 8.7], ['TVQ', 17.35]]);
  assert.deepEqual(inv.lines.map((l) => l.unit_price), [80, 120], 'stored line prices stay TTC');
  assert.deepEqual(inv.lines.map((l) => l.tax_inclusive), [1, 1], 'stored TTC flags stay set');
});
