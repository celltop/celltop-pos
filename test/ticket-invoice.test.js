'use strict';
// Invoicing a ticket from its own page (BATCH-LIST §12, as reworked):
// the till no longer sells tickets — "Add ticket" was removed from the
// POS, so a repair is invoiced from the ticket page ("Create invoice"),
// and the ticket closes automatically once its invoice is paid in full.
// Deposits taken at check-in still apply. The server side is unchanged:
// createInvoice bills the ticket's own lines (or its estimate when it
// has none), the TTC override still applies, and the MCP create_invoice
// tool keeps ticket_tax_inclusive. These tests keep the whole server
// behaviour, plus static checks that the till has no ticket field left.
// They fail if invoicing, the auto-close or the estimate fallback breaks.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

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

test('the POS has no ticket field left — tickets are invoiced from the ticket page', () => {
  const pos = extractFunction(js, 'pagePOS');
  for (const gone of ['id="tq"', 'Add ticket', 'ticketBillable', 'ticketSaleError', 'addTicket', 'clearTicket', 'saleTicketId', 'ticketDeposit', 'ticket_tax_inclusive', 'Ticket number', 'Deposit already taken', 'ticket_id']) {
    assert.ok(!pos.includes(gone), 'POS still contains ticket-sale code: ' + gone);
  }
  // The ticket page still invoices the ticket (the flow that remains).
  const ticket = extractFunction(js, 'pageTicket');
  assert.match(ticket, /Create invoice/);
  assert.match(ticket, /POST\(`\/tickets\/\$\{t\.id\}\/invoice`\)/);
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
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-ticketinv-test-'));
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
  let last = null;
  for (let i = 0; i < 40; i++) {
    const put = await call('PUT', '/api/settings', { tax1_name: 'TPS', tax1_rate: 5, tax2_name: 'TVQ', tax2_rate: 9.975 });
    const st = (await call('GET', '/api/settings')).body;
    last = { put: put.status, tax1_rate: st.tax1_rate, tax2_rate: st.tax2_rate };
    if (st.tax1_rate === 5 && st.tax2_rate === 9.975) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.fail('Quebec tax settings did not stick: ' + JSON.stringify(last));
}

// Calls that must succeed: a failed setup step (customer, ticket, item)
// would otherwise surface pages later as a confusing TypeError, so fail
// here with the server's answer attached.
async function mustCall(method, url, body) {
  const r = await call(method, url, body);
  assert.equal(r.status, 200, method + ' ' + url + ' -> ' + r.status + ' ' + JSON.stringify(r.body));
  return r;
}

async function makeCustomer() {
  return (await mustCall('POST', '/api/customers', { first_name: 'Mehdi', phone: '514-555-0100' })).body;
}

async function makeTicket(customerId, extra = {}) {
  return (await mustCall('POST', '/api/tickets', { customer_id: customerId, brand: 'Apple', model: 'iPhone 13', issue: 'cracked', ...extra })).body;
}

async function addLabor(ticketId, description, unitPrice) {
  await mustCall('POST', `/api/tickets/${ticketId}/items`, { description, unit_price: unitPrice, kind: 'labor' });
}

test('ticket invoice: repair + retail, one payment, ticket closes', async () => {
  await ensureTaxes();
  const cust = await makeCustomer();
  const screen = (await mustCall('POST', '/api/items', { name: 'Tempered Glass iPhone 13', cost: 5, price: 20, stock: 5 })).body;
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

test('ticket invoice with the TTC override: ticket amount already includes the taxes', async () => {
  await ensureTaxes();
  const cust = await makeCustomer();
  const protector = (await mustCall('POST', '/api/items', { name: 'Tempered Glass', cost: 5, price: 10, stock: 5 })).body;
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
  const protector = (await mustCall('POST', '/api/items', { name: 'Tempered Glass', cost: 5, price: 20, stock: 5 })).body;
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

test('partial payment leaves the ticket open', async () => {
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
