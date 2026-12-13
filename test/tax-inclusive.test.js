'use strict';
// Tax-inclusive sales (Quebec), PER LINE: a cart/invoice line whose
// "TTC" box is ticked has a price that already includes TPS + TVQ, and the
// invoice extracts the taxes for that line only (price ÷ 1.14975) instead
// of adding them on top. Other lines keep the normal tax-added math, so
// one invoice can mix both. The same per-line flag exists on repair
// lines (ticket parts and labor): set it when the line is added, or flip
// it on the ticket before invoicing; the repair invoice mixes TTC and
// taxed lines the same way. The discount is shared pro-rata between
// lines by gross amount and applies before extraction on inclusive lines.
// The whole-invoice `tax_inclusive` flag is kept for backward
// compatibility (old API callers, old invoices): it marks every line.
// These tests fail without the change: calcTotals used to only know the
// whole-invoice flag, createInvoice had nowhere to store a per-line flag,
// and the invoice builders had no per-line "TTC" mention.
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

test('calcTotals mixes inclusive and exclusive lines on one invoice', () => {
  // 114,98 $ TTC (base 100,00 $) + 100,00 $ HT (taxes 5,00 $ + 9,98 $) :
  // sous-total 200,00 $, taxes 10,00 $ + 19,95 $, total 229,96 $ — the
  // price the customer pays (114,98 $ + 100,00 $ + 14,98 $).
  assert.deepEqual(
    calcTotals([
      { qty: 1, unit_price: 114.98, taxable: 1, tax_inclusive: 1 },
      { qty: 1, unit_price: 100, taxable: 1 },
    ], 0, TAXES),
    { subtotal: 200, discount: 0, taxes: [{ name: 'TPS', rate: 5, amount: 10 }, { name: 'TVQ', rate: 9.975, amount: 19.95 }], tax: 29.95, total: 229.96 });
});

test('calcTotals mixed invoice shares the discount pro-rata per line', () => {
  // 21,50 $ off 214,98 $: the inclusive line keeps 103,48 $ net (base
  // 90,00 $), the exclusive line 90,00 $ net. Sous-total 180,00 $,
  // taxes 9,00 $ + 17,95 $, total 206,96 $ = price paid (103,48 $ +
  // 90,00 $ + 13,48 $ of tax on the exclusive line).
  const t = calcTotals([
    { qty: 1, unit_price: 114.98, taxable: 1, tax_inclusive: 1 },
    { qty: 1, unit_price: 100, taxable: 1 },
  ], 21.5, TAXES);
  assert.equal(t.subtotal, 180);
  assert.equal(t.discount, 21.5);
  assert.deepEqual(t.taxes, [{ name: 'TPS', rate: 5, amount: 9 }, { name: 'TVQ', rate: 9.975, amount: 17.95 }]);
  assert.equal(t.tax, 26.95);
  assert.equal(t.total, 206.96);
});

test('calcTotals honours the per-line flag without the whole-invoice flag', () => {
  assert.deepEqual(
    calcTotals([{ qty: 1, unit_price: 114.98, taxable: 1, tax_inclusive: 1 }], 0, TAXES),
    { subtotal: 100, discount: 0, taxes: TAXES_BREAKDOWN, tax: 14.98, total: 114.98 });
  // An explicit 0 stays tax-exclusive.
  assert.deepEqual(
    calcTotals([{ qty: 1, unit_price: 100, taxable: 1, tax_inclusive: 0 }], 0, TAXES),
    { subtotal: 100, discount: 0, taxes: TAXES_BREAKDOWN, tax: 14.98, total: 114.98 });
});

test('calcTotals extracts the base per inclusive line, not on the total', () => {
  // Two 3,33 $ TTC lines: 2,90 $ + 2,90 $ = 5,80 $ (an aggregate
  // extraction over 6,66 $ would give 5,79 $). Total stays 6,66 $.
  const t = calcTotals([
    { qty: 1, unit_price: 3.33, taxable: 1, tax_inclusive: 1 },
    { qty: 1, unit_price: 3.33, taxable: 1, tax_inclusive: 1 },
  ], 0, TAXES);
  assert.equal(t.subtotal, 5.8);
  assert.deepEqual(t.taxes, [{ name: 'TPS', rate: 5, amount: 0.29 }, { name: 'TVQ', rate: 9.975, amount: 0.58 }]);
  assert.equal(t.total, 6.66);
});

test('calcTotals per-line flag on a non-taxable line keeps its price', () => {
  const t = calcTotals([
    { qty: 1, unit_price: 114.98, taxable: 1, tax_inclusive: 1 },
    { qty: 1, unit_price: 10, taxable: 0, tax_inclusive: 1 },
  ], 0, TAXES);
  assert.equal(t.subtotal, 110);
  assert.deepEqual(t.taxes, TAXES_BREAKDOWN);
  assert.equal(t.total, 124.98);
});

// ------------------------------------------------------------------ HTTP
// Runs against a fresh Node server by default, or against any running
// instance with TEST_URL (e.g. `npx wrangler dev` then
// `TEST_URL=http://localhost:8787 npm test`).
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-taxincl-test-'));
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

  await t.test('mixed invoice: per-line flags, one line TTC and one taxed', async () => {
    await ensureTaxes();
    const inv = (await call('POST', '/api/invoices', { lines: [
      { description: 'Accessoire', unit_price: 114.98, tax_inclusive: true },
      { description: 'Coque', unit_price: 100 },
    ] })).body;
    assert.equal(inv.subtotal, 200);
    assert.deepEqual(inv.taxes, [{ name: 'TPS', rate: 5, amount: 10 }, { name: 'TVQ', rate: 9.975, amount: 19.95 }]);
    assert.equal(inv.tax, 29.95);
    assert.equal(inv.total, 229.96);
    assert.equal(inv.tax_inclusive, 1);
    // Re-read: each line keeps its own flag.
    const again = (await call('GET', `/api/invoices/${inv.id}`)).body;
    assert.equal(again.tax_inclusive, 1);
    assert.equal(again.lines[0].tax_inclusive, 1);
    assert.equal(again.lines[1].tax_inclusive, 0);
    assert.equal(again.total, 229.96);
  });

  await t.test('legacy whole-invoice flag still marks every line', async () => {
    await ensureTaxes();
    const inv = (await call('POST', '/api/invoices', { lines: [{ description: 'Accessoire', unit_price: 114.98 }], tax_inclusive: true })).body;
    assert.equal(inv.subtotal, 100);
    assert.equal(inv.total, 114.98);
    assert.equal(inv.tax_inclusive, 1);
    const again = (await call('GET', `/api/invoices/${inv.id}`)).body;
    assert.equal(again.lines[0].tax_inclusive, 1);
  });

  await t.test('ticket part TTC flows into the repair invoice', async () => {
    await ensureTaxes();
    const cust = (await call('POST', '/api/customers', { first_name: 'Mehdi', phone: '514-555-0100' })).body;
    const part = (await call('POST', '/api/items', { name: 'iPhone 13 Screen', cost: 50, price: 114.98, stock: 5 })).body;
    const tk = (await call('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 13', issue: 'cracked' })).body;
    await call('POST', `/api/tickets/${tk.id}/items`, { item_id: part.id, qty: 1, tax_inclusive: true });
    await call('POST', `/api/tickets/${tk.id}/items`, { description: 'Main-d’œuvre', unit_price: 100, kind: 'labor' });
    const before = (await call('GET', `/api/tickets/${tk.id}`)).body;
    assert.equal(before.items[0].tax_inclusive, 1);
    assert.equal(before.items[1].tax_inclusive, 0);
    const inv = (await call('POST', `/api/tickets/${tk.id}/invoice`)).body;
    assert.equal(inv.subtotal, 200);
    assert.deepEqual(inv.taxes, [{ name: 'TPS', rate: 5, amount: 10 }, { name: 'TVQ', rate: 9.975, amount: 19.95 }]);
    assert.equal(inv.tax, 29.95);
    assert.equal(inv.total, 229.96);
    assert.equal(inv.tax_inclusive, 1);
    const again = (await call('GET', `/api/invoices/${inv.id}`)).body;
    assert.equal(again.lines[0].tax_inclusive, 1);
    assert.equal(again.lines[1].tax_inclusive, 0);
    assert.equal(again.ticket_number, tk.number);
  });

  await t.test('TTC flag toggles on a ticket line, locked once invoiced', async () => {
    await ensureTaxes();
    const cust = (await call('POST', '/api/customers', { first_name: 'Sara', phone: '514-555-0101' })).body;
    const tk = (await call('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 13', issue: 'battery' })).body;
    await call('POST', `/api/tickets/${tk.id}/items`, { description: 'Main-d’œuvre', unit_price: 50, kind: 'labor' });
    const lineId = (await call('GET', `/api/tickets/${tk.id}`)).body.items[0].id;
    const on = (await call('PUT', `/api/tickets/${tk.id}/items/${lineId}`, { tax_inclusive: true })).body;
    assert.equal(on.items[0].tax_inclusive, 1);
    const off = (await call('PUT', `/api/tickets/${tk.id}/items/${lineId}`, { tax_inclusive: false })).body;
    assert.equal(off.items[0].tax_inclusive, 0);
    await call('POST', `/api/tickets/${tk.id}/invoice`);
    assert.equal((await call('PUT', `/api/tickets/${tk.id}/items/${lineId}`, { tax_inclusive: true })).status, 400);
  });

  await t.test('ticket lines without the flag stay exclusive', async () => {
    await ensureTaxes();
    const cust = (await call('POST', '/api/customers', { first_name: 'Léa', phone: '514-555-0102' })).body;
    const part = (await call('POST', '/api/items', { name: 'iPhone 13 Battery', cost: 30, price: 114.98, stock: 5 })).body;
    const tk = (await call('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 13', issue: 'battery' })).body;
    await call('POST', `/api/tickets/${tk.id}/items`, { item_id: part.id, qty: 1 });
    await call('POST', `/api/tickets/${tk.id}/items`, { description: 'Main-d’œuvre', unit_price: 100, kind: 'labor' });
    const inv = (await call('POST', `/api/tickets/${tk.id}/invoice`)).body;
    assert.equal(inv.subtotal, 214.98);
    assert.deepEqual(inv.taxes, [{ name: 'TPS', rate: 5, amount: 10.75 }, { name: 'TVQ', rate: 9.975, amount: 21.44 }]);
    assert.equal(inv.total, 247.17);
    assert.equal(inv.tax_inclusive, 0);
  });
});

test('migration appends the per-line tax_inclusive columns at the end', () => {
  const db = fs.readFileSync(path.join(__dirname, '..', 'src', 'db.js'), 'utf8');
  assert.match(db, /ALTER TABLE invoices ADD COLUMN tax_inclusive INTEGER NOT NULL DEFAULT 0;/);
  assert.match(db, /ALTER TABLE invoice_lines ADD COLUMN tax_inclusive INTEGER NOT NULL DEFAULT 0;/);
  assert.match(db, /ALTER TABLE ticket_items ADD COLUMN tax_inclusive INTEGER NOT NULL DEFAULT 0;/);
  // Appended after the two-tax migration, never inserted before an older one.
  assert.ok(db.indexOf('tax_inclusive') > db.indexOf('ADD COLUMN taxes'), 'migration must be appended after the taxes migration');
  // The per-line columns come after the invoice-level one.
  assert.ok(db.indexOf('ALTER TABLE invoice_lines ADD COLUMN tax_inclusive') > db.indexOf('ALTER TABLE invoices ADD COLUMN tax_inclusive'), 'per-line migration must be appended after the invoice-level one');
  assert.ok(db.indexOf('ALTER TABLE ticket_items ADD COLUMN tax_inclusive') > db.indexOf('ALTER TABLE invoice_lines ADD COLUMN tax_inclusive'), 'ticket-items migration must be appended after the invoice-lines one');
});

// ------------------------------------------------------------------ frontend
const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// receipt80 and doc render payment methods through payLabel (lot 7):
// take the real definitions out of public/app.js so the extracted
// builders render exactly what the till renders.
const payLabelSrc = js.match(/const PAY_LABELS = \{[^}]+\};\s*const payLabel = \(m\) => [^;]+;/);
assert.ok(payLabelSrc, 'payLabel missing from public/app.js');
const payLabel = new Function(`${payLabelSrc[0]}; return payLabel;`)();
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

// Extract the `const doc = () => `...`;` template inside pageInvoice.
// The template nests other templates and block-bodied arrows inside
// ${...}, so a regex for the first `;` would stop inside it: scan with
// a template/code stack instead, and return the outer template's body.
function extractDoc(src) {
  const prefix = 'const doc = () => `';
  const start = src.indexOf(prefix);
  assert.notEqual(start, -1, 'doc() builder missing from pageInvoice in public/app.js');
  let i = start + prefix.length;
  const stack = ['tpl'];
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') { i += 2; continue; }
    const top = stack[stack.length - 1];
    if (top === 'tpl') {
      if (c === '`') { stack.pop(); if (!stack.length) return src.slice(start + prefix.length, i); }
      else if (c === '$' && src[i + 1] === '{') { stack.push('code'); i += 2; continue; }
    } else if (c === '`') { stack.push('tpl'); }
    else if (c === "'" || c === '"') {
      // Skip a string literal inside ${...}: it may hold braces.
      const q = c; i++;
      while (i < src.length && src[i] !== q) { if (src[i] === '\\') i++; i++; }
    } else if (c === '{') { stack.push('code'); }
    else if (c === '}') { stack.pop(); }
    i++;
  }
  assert.fail('could not find the end of doc()');
}

const inclInv = {
  number: 'INV-1', status: 'paid', created_at: '2026-12-08 10:00:00', customer_name: 'Ana', customer_phone: '', customer_email: '',
  ticket_number: '', warranty_days: 30, tax_inclusive: 1,
  lines: [{ description: 'Accessoire', qty: 1, unit_price: 114.98, taxable: 1 }],
  subtotal: 100, discount: 0,
  taxes: TAXES_BREAKDOWN,
  total: 114.98, paid: 114.98, balance: 0, overpaid: 0, payments: [{ method: 'cash', amount: 114.98, created_at: '2026-12-08 10:00:00' }],
};

// The renderers print tax-inclusive lines at their before-tax price, so
// they need the printUnitPrice helper (and printRateSum behind it).
const printHelpers = extractBlockArrow(js, 'printRateSum') + '\n' + extractBlockArrow(js, 'printUnitPrice') + '\n';

function loadReceipt80() {
  return new Function('esc', 'money', 'dt', 'S', 'payLabel', printHelpers + extractFunction(js, 'receipt80') + '; return receipt80;')(escStub, moneyStub, (s) => s || '', SStub, payLabel);
}

function loadDoc() {
  const docHeadStub = (title, number) => 'TITLE:' + title + ' ' + number;
  const build = new Function('docHead', 'esc', 'money', 'dt', 'S', 'i', 'payLabel', printHelpers + 'const doc = () => `' + extractDoc(js) + '`; return doc();');
  return (inv) => build(docHeadStub, escStub, moneyStub, (s) => s || '', SStub, inv, payLabel);
}

test('POS has a TTC checkbox per cart line, no per-sale checkbox', () => {
  // The whole-sale box is gone: each cart line carries its own flag.
  assert.doesNotMatch(js, /id="taxinc"/, 'per-sale checkbox must be gone');
  assert.doesNotMatch(js, /taxInclusive = e\.target\.checked/, 'per-sale checkbox handler must be gone');
  assert.doesNotMatch(js, /tax_inclusive: taxInclusive/, 'the sale must not send a whole-invoice flag');
  assert.doesNotMatch(js, /let taxInclusive/, 'per-sale variable must be gone');
  // Per-line: a TTC checkbox in every cart row, wired to that line only.
  assert.match(js, /data-t="\$\{i\}"/);
  assert.match(js, /> TTC</);
  assert.match(js, /tax_inclusive: false/);
  assert.match(js, /cart\[x\.dataset\.t\]\.tax_inclusive = x\.checked/);
  // The cart totals mirror the server: per-line extraction, same formula.
  assert.match(js, /l\.tax_inclusive/);
  assert.match(js, /\/ \(1 \+ rateSum\)/);
  // The amount-less "Prix taxes incluses" note row is gone from the till
  // totals (see invoice-print-ht-prices.test.js); the string only survives
  // as the tooltip of the per-line TTC checkboxes.
  assert.doesNotMatch(js, /Prix taxes incluses<\/td>/);
});

test('ticket page has a TTC checkbox per repair line', () => {
  // One checkbox per parts & labor row, flipping that line only (PUT).
  assert.match(js, /<th>TTC<\/th>/);
  assert.match(js, /data-ttc="\$\{i\.id\}"/);
  assert.match(js, /PUT\(`\/tickets\/\$\{t\.id\}\/items\/\$\{x\.dataset\.ttc\}`/);
  // Invoiced tickets show a static TTC mark instead of the checkbox.
  assert.match(js, /<span class="muted small">TTC<\/span>/);
  // The flag is set where repair lines are entered: the Add labor form
  // and the Add part picker.
  assert.match(js, /name="tax_inclusive"/);
  assert.match(js, /id="ttc"/);
  assert.match(js, /tax_inclusive: ttc/);
  // The ticket total no longer claims to be "before tax": TTC lines
  // already carry their tax in the entered price.
  assert.doesNotMatch(js, /Total \(before tax\)/);
});

test('MCP add_part_to_ticket accepts the per-line flag', () => {
  const mcp = fs.readFileSync(path.join(__dirname, '..', 'src', 'mcp.js'), 'utf8');
  assert.match(mcp, /add_part_to_ticket/);
  assert.match(mcp, /tax_inclusive: z\.boolean\(\)/);
});

test('repair invoice from a ticket prints TTC lines before taxes', () => {
  const ticketInv = {
    ...mixedInv,
    ticket_number: 'T-42', warranty_days: 30,
  };
  const receipt80 = loadReceipt80();
  const doc = loadDoc();
  for (const [name, render] of [['receipt80', receipt80], ['doc', doc]]) {
    const html = render(ticketInv);
    assert.doesNotMatch(html, /\(TTC\)/, name + ': (TTC) mark must be gone from printed lines');
    assert.doesNotMatch(html, /Prix taxes incluses/, name + ': note row must be gone');
    assert.match(html, /\$100\.00/, name + ': inclusive repair line must print its before-tax price');
    assert.match(html, /T-42/, name + ': ticket number missing');
  }
});

test('80mm receipt and A4 invoice print TTC lines before taxes, no note', () => {
  const receipt80 = loadReceipt80();
  const doc = loadDoc();
  // The line row, per renderer: the total is $114.98 too, so the TTC
  // price must be checked on the line itself, not the whole document.
  const line = {
    receipt80: [/1 × \$100\.00/, /1 × \$114\.98/],
    doc: [
      /Accessoire<\/td><td style="text-align:right">1<\/td><td style="text-align:right">\$100\.00<\/td>/,
      /Accessoire<\/td><td style="text-align:right">1<\/td><td style="text-align:right">\$114\.98<\/td>/,
    ],
  };
  for (const [name, render] of [['receipt80', receipt80], ['doc', doc]]) {
    const html = render(inclInv);
    assert.doesNotMatch(html, /Prix taxes incluses/, name + ': note row must be gone');
    assert.doesNotMatch(html, /\(TTC\)/, name + ': (TTC) mark must be gone');
    assert.match(html, line[name][0], name + ': line must print the extracted pre-tax price');
    assert.doesNotMatch(html, line[name][1], name + ': line must not keep the TTC price as entered');
    assert.match(html, /TPS \(5%\)/);
    assert.match(html, /TVQ \(9\.975%\)/);
    // The same invoice with the flag off is a plain tax-exclusive one:
    // the line prints as entered, still with no note and no mark.
    const plain = render({ ...inclInv, tax_inclusive: 0 });
    assert.doesNotMatch(plain, /Prix taxes incluses/, name + ': note shown on a tax-exclusive invoice');
    assert.doesNotMatch(plain, /\(TTC\)/, name + ': mark shown on a tax-exclusive invoice');
    assert.match(plain, line[name][1], name + ': exclusive line prints its price as entered');
  }
});

const mixedInv = {
  ...inclInv,
  tax_inclusive: 1,
  lines: [
    { description: 'Accessoire', qty: 1, unit_price: 114.98, taxable: 1, tax_inclusive: 1 },
    { description: 'Coque', qty: 1, unit_price: 100, taxable: 1, tax_inclusive: 0 },
  ],
  subtotal: 200, discount: 0,
  taxes: [{ name: 'TPS', rate: 5, amount: 10 }, { name: 'TVQ', rate: 9.975, amount: 19.95 }],
  total: 229.96, paid: 229.96, balance: 0,
  payments: [{ method: 'cash', amount: 229.96, created_at: '2026-12-08 10:00:00' }],
};

test('mixed invoice prints only its inclusive lines before taxes, no note', () => {
  const receipt80 = loadReceipt80();
  const doc = loadDoc();
  for (const [name, render] of [['receipt80', receipt80], ['doc', doc]]) {
    const html = render(mixedInv);
    assert.doesNotMatch(html, /\(TTC\)/, name + ': (TTC) mark must be gone');
    assert.doesNotMatch(html, /Prix taxes incluses/, name + ': note row must be gone');
    assert.doesNotMatch(html, /\$114\.98/, name + ': inclusive line must not keep its TTC price');
    assert.match(html, /\$100\.00/, name + ': inclusive line prints 100.00, exclusive line prints 100.00');
    assert.match(html, /\$229\.96/, name + ': total must stay the price paid');
  }
  // No inclusive line at all: both lines print as entered, no TTC mark,
  // no note — even with the invoice flag off and lines unflagged.
  const plainInv = { ...mixedInv, tax_inclusive: 0, lines: mixedInv.lines.map((l) => ({ ...l, tax_inclusive: 0 })) };
  for (const [name, render] of [['receipt80', receipt80], ['doc', doc]]) {
    const html = render(plainInv);
    assert.doesNotMatch(html, /\(TTC\)/, name + ': TTC mark shown with no inclusive line');
    assert.doesNotMatch(html, /Prix taxes incluses/, name + ': note shown with no inclusive line');
    assert.match(html, /\$114\.98/, name + ': exclusive Accessoire prints as entered');
  }
  // The extraction also follows the per-line flags alone (invoice flag
  // off): a re-read invoice whose flag was never set still extracts its
  // flagged lines, with no note.
  const linesOnly = { ...mixedInv, tax_inclusive: 0 };
  for (const [name, render] of [['receipt80', receipt80], ['doc', doc]]) {
    const html = render(linesOnly);
    assert.doesNotMatch(html, /\$114\.98/, name + ': flagged line must still extract with the invoice flag off');
    assert.doesNotMatch(html, /Prix taxes incluses/, name + ': note shown when only lines are flagged');
  }
});
