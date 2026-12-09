'use strict';
// Selling a ticket at the till (BATCH-LIST §12): Malek types the ticket
// number in the POS, the repair joins the cart as one "Ticket #… —
// Repair" line at the ticket's billable amount (its parts & labor lines,
// or its estimate when it has none), he adds retail products, takes one
// payment, and the ticket closes automatically once its invoice is paid
// in full. Deposits taken at check-in still apply, and the till shows
// the amount still due. The lookup helpers live inside pagePOS in
// public/app.js, so the unit tests pull them out and run them directly
// (same approach as the 80 mm receipt test in app.test.js), plus static
// checks that the till is wired up, plus HTTP checks of the whole sale.
// No schema change was needed: the ticket closes through its existing
// status, and the invoice lines carry the per-line flags. They fail if
// the lookup, the sale or the auto-close is missing.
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

// Extract `const name = ...;` — a single statement ending at its semicolon.
function extractStatement(src, name) {
  const marker = 'const ' + name + ' = ';
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, name + ' missing from pagePOS in public/app.js');
  const end = src.indexOf(';', start);
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end + 1);
}

// Extract `const name = (...) => { ... };` — a block-bodied arrow function.
function extractBlockArrow(src, name) {
  const marker = 'const ' + name + ' = ';
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, name + ' missing from pagePOS in public/app.js');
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

const posJs = extractFunction(js, 'pagePOS');
const money = (n) => Math.round(Number(n) * 100) / 100;
const { ticketBillable, ticketSaleError } = new Function('money',
  extractStatement(posJs, 'ticketBillable') + '\n' + extractBlockArrow(posJs, 'ticketSaleError') + '\nreturn { ticketBillable, ticketSaleError };',
)(money);

const openTicket = { number: 'T-42', status: 'In repair', invoice_id: null, items: [{ qty: 1, unit_price: 100 }, { qty: 2, unit_price: 25 }], estimate: 0, deposit_total: 0 };

test('ticketBillable: parts & labor total, or the estimate when empty', () => {
  assert.equal(ticketBillable(openTicket), 150);
  assert.equal(ticketBillable({ number: 'T-43', status: 'New', invoice_id: null, items: [], estimate: 149.99 }), 149.99);
  assert.equal(ticketBillable({ number: 'T-44', status: 'New', invoice_id: null, items: [], estimate: 0 }), 0);
  // Lines win over the estimate when both are present.
  assert.equal(ticketBillable({ ...openTicket, estimate: 999 }), 150);
});

test('ticketSaleError: invoiced, completed and cancelled tickets refuse', () => {
  assert.equal(ticketSaleError(openTicket), null);
  assert.equal(ticketSaleError({ ...openTicket, invoice_id: 7 }), 'Ticket already invoiced');
  assert.equal(ticketSaleError({ ...openTicket, status: 'Completed' }), 'Ticket already completed');
  assert.equal(ticketSaleError({ ...openTicket, status: 'Cancelled' }), 'Ticket already cancelled');
});

test('pagePOS has a ticket lookup that adds one ticket line', () => {
  assert.match(posJs, /id="tq"/);
  assert.match(posJs, /Ticket number \(e\.g\. T-42\)…/);
  assert.match(posJs, /id="tadd">Add ticket<\//);
  assert.match(posJs, /GET\('\/tickets\/' \+ encodeURIComponent\(q\)\)/);
  assert.match(posJs, /Only one ticket per sale/);
  assert.match(posJs, /Ticket \$\{t\.number\} — Repair/);
  assert.match(posJs, /ticket_id: t\.id/);
  // The ticket line shows its amount read-only (the server bills the
  // ticket's own lines, so the till must not be able to change it).
  assert.match(posJs, /<span class="pill">ticket<\/span>/);
  assert.match(posJs, /l\.ticket_id \? '1'/);
  assert.match(posJs, /l\.ticket_id \? money\(l\.unit_price\)/);
  // Removing the ticket line (or clearing the cart) drops the ticket.
  assert.match(posJs, /if \(l\?\.ticket_id\) clearTicket\(\);/);
  assert.match(posJs, /if \(saleTicketId\) clearTicket\(\);/);
});

test('pagePOS sends the ticket once, never as a retail line', () => {
  // The ticket line is only a till display: the server bills the ticket's
  // own lines, so sending it as a retail line would charge twice.
  assert.match(posJs, /cart\.filter\(\(l\) => l\.qty > 0 && !l\.ticket_id\)/);
  assert.match(posJs, /body\.ticket_id = ticketLine\.ticket_id;/);
  assert.match(posJs, /body\.ticket_tax_inclusive = ticketLine\.tax_inclusive;/);
  // A ticket-only sale is allowed (no retail lines needed).
  assert.match(posJs, /if \(!lines\.length && !ticketLine\) throw new Error\('Cart is empty'\);/);
  // Deposits already taken show as an amount due, and the cash prompt
  // asks for the balance, not the full bill.
  assert.match(posJs, /Deposit already taken/);
  assert.match(posJs, /<td>Due<\/td>/);
  assert.match(posJs, /const due = money\(Math\.max\(0, total - ticketDeposit\)\);/);
  assert.match(posJs, /prompt\(`Total \$\{money\(due\)\}/);
});

test('MCP create_invoice accepts the ticket TTC override', () => {
  const mcp = fs.readFileSync(path.join(__dirname, '..', 'src', 'mcp.js'), 'utf8');
  assert.match(mcp, /create_invoice/);
  assert.match(mcp, /ticket_tax_inclusive: z\.boolean\(\)/);
});

// ------------------------------------------------------------------ HTTP
// Runs against a fresh Node server by default, or against any running
// instance with TEST_URL (e.g. `npx wrangler dev` then
// `TEST_URL=http://localhost:8787 npm test`).
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-posticket-test-'));
const app = process.env.TEST_URL ? null : require('../server');

let base; let server; let cookie = '';
const call = async (method, url, body, headers = {}) => {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  return { status: r.status, body: await r.json() };
};

const EMAIL = 'o@x.com'; const PASSWORD = 'password123'; // same as app.test.js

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
    // Shared instance: another test file may still be setting it up, so
    // wait for setup to finish instead of racing it — and never attempt
    // a second setup while the other file asserts its own succeeds.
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

async function makeCustomer() {
  return (await call('POST', '/api/customers', { first_name: 'Mehdi', phone: '514-555-0100' })).body;
}

async function makeTicket(customerId, extra = {}) {
  return (await call('POST', '/api/tickets', { customer_id: customerId, brand: 'Apple', model: 'iPhone 13', issue: 'cracked', ...extra })).body;
}

async function addLabor(ticketId, description, unitPrice) {
  await call('POST', `/api/tickets/${ticketId}/items`, { description, unit_price: unitPrice, kind: 'labor' });
}

test('POS ticket sale: repair + retail, one payment, ticket closes', async () => {
  await ensureTaxes();
  const cust = await makeCustomer();
  const screen = (await call('POST', '/api/items', { name: 'Tempered Glass iPhone 13', cost: 5, price: 20, stock: 5 })).body;
  const tk = await makeTicket(cust.id);
  await addLabor(tk.id, 'Screen repair', 100);
  const inv = (await call('POST', '/api/invoices', { ticket_id: tk.id, lines: [{ item_id: screen.id, qty: 1 }], payments: [{ method: 'cash' }] })).body;
  assert.equal(inv.subtotal, 120);
  assert.deepEqual(inv.taxes, [{ name: 'TPS', rate: 5, amount: 6 }, { name: 'TVQ', rate: 9.975, amount: 11.97 }]);
  assert.equal(inv.tax, 17.97);
  assert.equal(inv.total, 137.97);
  assert.equal(inv.status, 'paid');
  // The repair is billed once, from the ticket's own lines — not twice.
  assert.equal(inv.lines.length, 2);
  assert.equal(inv.lines[0].from_ticket, 1);
  assert.equal(inv.lines[0].description, 'Screen repair');
  assert.equal(inv.lines[1].from_ticket, 0);
  const after = (await call('GET', `/api/tickets/${tk.id}`)).body;
  assert.equal(after.invoice_id, inv.id);
  assert.equal(after.status, 'Completed');
});

test('POS ticket sale with the TTC box: ticket amount already includes the taxes', async () => {
  await ensureTaxes();
  const cust = await makeCustomer();
  const protector = (await call('POST', '/api/items', { name: 'Tempered Glass', cost: 5, price: 10, stock: 5 })).body;
  const tk = await makeTicket(cust.id);
  await addLabor(tk.id, 'Screen repair', 114.98);
  const inv = (await call('POST', '/api/invoices', { ticket_id: tk.id, lines: [{ item_id: protector.id, qty: 1 }], ticket_tax_inclusive: true, payments: [{ method: 'cash' }] })).body;
  // Ticket line extracts its base (100 $) while the retail line pays tax.
  assert.equal(inv.subtotal, 110);
  assert.deepEqual(inv.taxes, [{ name: 'TPS', rate: 5, amount: 5.5 }, { name: 'TVQ', rate: 9.975, amount: 10.97 }]);
  assert.equal(inv.total, 126.48);
  assert.equal(inv.tax_inclusive, 1);
  assert.equal(inv.lines[0].tax_inclusive, 1);
  assert.equal(inv.lines[1].tax_inclusive, 0);
  assert.equal((await call('GET', `/api/tickets/${tk.id}`)).body.status, 'Completed');
});

test('ticket with no lines bills its estimate even with retail products', async () => {
  await ensureTaxes();
  const cust = await makeCustomer();
  const protector = (await call('POST', '/api/items', { name: 'Tempered Glass', cost: 5, price: 20, stock: 5 })).body;
  // The real T-1001 case: estimate 149,99 $ + a 20 $ screen protector.
  const tk = await makeTicket(cust.id, { estimate: 149.99 });
  const inv = (await call('POST', '/api/invoices', { ticket_id: tk.id, lines: [{ item_id: protector.id, qty: 1 }], payments: [{ method: 'cash' }] })).body;
  assert.equal(inv.lines.length, 2);
  assert.equal(inv.lines[0].from_ticket, 1);
  assert.equal(inv.lines[0].unit_price, 149.99);
  assert.equal(inv.subtotal, 169.99);
  assert.equal(inv.total, 195.45);
  assert.equal((await call('GET', `/api/tickets/${tk.id}`)).body.status, 'Completed');
});

test('deposit applies, ticket closes only when the balance is paid', async () => {
  await ensureTaxes();
  const cust = await makeCustomer();
  const tk = await makeTicket(cust.id, { deposit: { amount: 50, method: 'cash' } });
  await addLabor(tk.id, 'Screen repair', 100);
  const inv = (await call('POST', '/api/invoices', { ticket_id: tk.id, lines: [] })).body;
  assert.equal(inv.total, 114.98);
  assert.equal(inv.paid, 50);
  assert.equal(inv.status, 'partial');
  assert.ok(inv.payments.some((p) => p.deposit_id));
  // Not paid in full yet: the ticket stays open.
  assert.equal((await call('GET', `/api/tickets/${tk.id}`)).body.status, 'New');
  const paid = (await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'cash' })).body;
  assert.equal(paid.status, 'paid');
  assert.equal(paid.paid, 114.98);
  assert.equal((await call('GET', `/api/tickets/${tk.id}`)).body.status, 'Completed');
});

test('deposit that covers the bill closes the ticket at invoicing', async () => {
  await ensureTaxes();
  const cust = await makeCustomer();
  const tk = await makeTicket(cust.id, { deposit: { amount: 150, method: 'cash' } });
  await addLabor(tk.id, 'Screen repair', 100);
  const inv = (await call('POST', '/api/invoices', { ticket_id: tk.id, lines: [] })).body;
  assert.equal(inv.status, 'paid');
  assert.equal((await call('GET', `/api/tickets/${tk.id}`)).body.status, 'Completed');
  // The excess deposit becomes store credit (150 − 114,98).
  assert.equal((await call('GET', `/api/customers/${cust.id}`)).body.store_credit, 35.02);
});

test('partial payment at the till leaves the ticket open', async () => {
  await ensureTaxes();
  const cust = await makeCustomer();
  const tk = await makeTicket(cust.id);
  await addLabor(tk.id, 'Screen repair', 100);
  const inv = (await call('POST', '/api/invoices', { ticket_id: tk.id, lines: [], payments: [{ method: 'cash', amount: 50 }] })).body;
  assert.equal(inv.status, 'partial');
  assert.equal((await call('GET', `/api/tickets/${tk.id}`)).body.status, 'New');
});

test('a ticket cannot be invoiced twice', async () => {
  await ensureTaxes();
  const cust = await makeCustomer();
  const tk = await makeTicket(cust.id);
  await addLabor(tk.id, 'Screen repair', 100);
  const inv = (await call('POST', '/api/invoices', { ticket_id: tk.id, lines: [] })).body;
  assert.ok(inv.id);
  const again = await call('POST', '/api/invoices', { ticket_id: tk.id, lines: [] });
  assert.equal(again.status, 400);
  assert.match(again.body.error, /already invoiced/);
});

test('ticket with no lines and no estimate cannot be invoiced', async () => {
  await ensureTaxes();
  const cust = await makeCustomer();
  const tk = await makeTicket(cust.id);
  const r = await call('POST', '/api/invoices', { ticket_id: tk.id, lines: [] });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /at least one line/);
});
