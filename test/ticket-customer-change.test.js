'use strict';
// Changing a ticket's customer from the Edit window (requested
// 2026-12-15: an imported ticket sits under a catch-all customer and
// must move to the real customer, already created). The Edit modal
// reuses the check-in customer search (server-capped, 8 shown — never
// the whole customer list), the current customer starts selected and
// Cancel sends nothing. Server side, updateTicket accepts customer_id
// with validation, leaves a system note (old → new), and refuses to
// move an invoiced ticket: the invoice, its payments and any store
// credit belong to the invoiced customer, so void first — the same
// rule as parts/labor. Sending the current customer_id is a no-op, so
// saving Edit on an invoiced ticket still works.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

test('Edit modal: customer pre-selected, search picker reused, Cancel sends nothing', () => {
  assert.match(js, /let selectedCustomer = \{ id: t\.customer_id/);
  assert.match(js, /customerPicker\(\$\('#ecust', m\), showEditCustomer, \{ allowNew: false \}\)/);
  assert.match(js, /customer_id: selectedCustomer\.id/);
  assert.match(js, /<h2>Edit ticket<\/h2>/);
  assert.match(js, /data-action="close-modal">Cancel<\/button>/);
  // Invoiced tickets explain instead of offering the change.
  assert.match(js, /Ticket already invoiced — void the invoice first to change the customer/);
});

test('customer picker stays bounded: server search, first 8 shown, no full list', () => {
  assert.match(js, /GET\('\/customers\?q=' \+ encodeURIComponent\(q\)\)/);
  assert.match(js, /rows\.slice\(0, 8\)/);
  const services = fs.readFileSync(path.join(__dirname, '..', 'src', 'services.js'), 'utf8');
  assert.match(services, /function searchCustomers\(\{ q = '', limit = 50 \} = \{\}\)/);
  assert.match(services, /ORDER BY c\.id DESC LIMIT \?/);
});

// ------------------------------------------------------------------ HTTP
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-ticket-customer-test-'));
const app = process.env.TEST_URL ? null : require('../server');

let base; let server; let cookie = '';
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

const EMAIL = 'o@x.com'; const PASSWORD = 'password123'; // same as app.test.js
// Unique names per run: on the shared Cloudflare instance, customers
// from earlier runs must not pollute the searches below.
const SFX = Date.now().toString(36);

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

async function mustCall(method, url, body) {
  const r = await call(method, url, body);
  assert.equal(r.status, 200, method + ' ' + url + ' -> ' + r.status + ' ' + JSON.stringify(r.body));
  return r;
}

const makeCustomer = async (first) => (await mustCall('POST', '/api/customers', { first_name: first + SFX })).body;
const makeTicket = async (customerId, extra = {}) =>
  (await mustCall('POST', '/api/tickets', { customer_id: customerId, brand: 'Apple', model: 'iPhone SE 2020', issue: 'screen', ...extra })).body;

test('changing the customer moves the ticket everywhere, with a system note', async () => {
  const jay = await makeCustomer('Jay');
  const camilla = await makeCustomer('Camilla');
  const tk = await makeTicket(jay.id, { deposit: { amount: 20, method: 'cash' } });

  const put = await mustCall('PUT', `/api/tickets/${tk.id}`, { customer_id: camilla.id, brand: 'Apple' });
  assert.equal(put.body.customer_id, camilla.id);
  assert.match(put.body.customer_name, new RegExp('Camilla' + SFX));

  // Visible after reload, on both customers' pages and in the list filter.
  const after = (await mustCall('GET', `/api/tickets/${tk.id}`)).body;
  assert.equal(after.customer_id, camilla.id);
  assert.equal(after.deposit_total, 20); // the deposit follows the ticket
  const note = after.notes.find((n) => n.type === 'system' && n.body.startsWith('Customer changed:'));
  assert.ok(note, 'system note old → new missing: ' + JSON.stringify(after.notes.map((n) => n.body)));
  assert.match(note.body, new RegExp('Jay' + SFX + '.*→.*Camilla' + SFX));

  const camillaPage = (await mustCall('GET', `/api/customers/${camilla.id}`)).body;
  assert.ok(camillaPage.tickets.some((x) => x.id === tk.id));
  const jayPage = (await mustCall('GET', `/api/customers/${jay.id}`)).body;
  assert.ok(!jayPage.tickets.some((x) => x.id === tk.id));
  const filtered = (await mustCall('GET', `/api/tickets?customer_id=${camilla.id}`)).body;
  assert.ok(filtered.some((x) => x.id === tk.id));

  // Invoicing now bills the new customer and applies the deposit.
  await mustCall('POST', `/api/tickets/${tk.id}/items`, { description: 'Screen', unit_price: 100, kind: 'labor' });
  const inv = (await mustCall('POST', `/api/tickets/${tk.id}/invoice`, {})).body;
  assert.equal(inv.customer_id, camilla.id);
  assert.equal(inv.paid, 20);
});

test('unknown or invalid customer is refused and nothing else in the edit applies', async () => {
  const jay = await makeCustomer('Jay');
  const tk = await makeTicket(jay.id);

  const missing = await call('PUT', `/api/tickets/${tk.id}`, { customer_id: 999999999, brand: 'Samsung' });
  assert.equal(missing.status, 404, JSON.stringify(missing.body));
  assert.match(missing.body.error, /Customer not found/);

  for (const bad of [null, '', 'abc', 0, -3, 1.5]) {
    const r = await call('PUT', `/api/tickets/${tk.id}`, { customer_id: bad });
    assert.equal(r.status, 400, `customer_id=${JSON.stringify(bad)} -> ` + JSON.stringify(r.body));
  }

  const after = (await mustCall('GET', `/api/tickets/${tk.id}`)).body;
  assert.equal(after.customer_id, jay.id);
  assert.equal(after.brand, 'Apple'); // the refused edit changed nothing at all
  assert.ok(!after.notes.some((n) => n.body.startsWith('Customer changed:')));
});

test('no customer change = nothing moves (same id, or field absent)', async () => {
  const jay = await makeCustomer('Jay');
  const tk = await makeTicket(jay.id);
  const notesBefore = tk.notes.length;

  // What the Edit form sends when the customer was not touched.
  const same = await mustCall('PUT', `/api/tickets/${tk.id}`, { customer_id: jay.id, model: 'iPhone SE (2020)' });
  assert.equal(same.body.customer_id, jay.id);
  assert.equal(same.body.model, 'iPhone SE (2020)');
  assert.equal(same.body.notes.length, notesBefore); // no change note

  const absent = await mustCall('PUT', `/api/tickets/${tk.id}`, { issue: 'screen + battery' });
  assert.equal(absent.body.customer_id, jay.id);
  assert.equal(absent.body.notes.length, notesBefore);
});

test('invoiced ticket keeps its customer until the invoice is voided', async () => {
  const jay = await makeCustomer('Jay');
  const camilla = await makeCustomer('Camilla');
  const tk = await makeTicket(jay.id);
  await mustCall('POST', `/api/tickets/${tk.id}/items`, { description: 'Screen', unit_price: 100, kind: 'labor' });
  const inv = (await mustCall('POST', `/api/tickets/${tk.id}/invoice`, {})).body;
  assert.equal(inv.customer_id, jay.id);

  const refused = await call('PUT', `/api/tickets/${tk.id}`, { customer_id: camilla.id });
  assert.equal(refused.status, 400, JSON.stringify(refused.body));
  assert.match(refused.body.error, /already invoiced — void the invoice first/);

  // Money and attribution are untouched.
  const tkAfter = (await mustCall('GET', `/api/tickets/${tk.id}`)).body;
  assert.equal(tkAfter.customer_id, jay.id);
  const invAfter = (await mustCall('GET', `/api/invoices/${inv.id}`)).body;
  assert.equal(invAfter.customer_id, jay.id);
  assert.equal(invAfter.total, inv.total);

  // Saving Edit with the current customer still works on an invoiced ticket.
  const edit = await mustCall('PUT', `/api/tickets/${tk.id}`, { customer_id: jay.id, issue: 'screen (done)' });
  assert.equal(edit.body.issue, 'screen (done)');

  // Void, then the move is allowed and the replacement invoice follows.
  await mustCall('POST', `/api/invoices/${inv.id}/void`, {});
  const moved = await mustCall('PUT', `/api/tickets/${tk.id}`, { customer_id: camilla.id });
  assert.equal(moved.body.customer_id, camilla.id);
  const inv2 = (await mustCall('POST', `/api/tickets/${tk.id}/invoice`, {})).body;
  assert.equal(inv2.customer_id, camilla.id);
  assert.equal(inv2.total, inv.total);
});

test('customer search stays bounded however many customers match', async () => {
  // ~3,389 customers in the real shop: the picker must never pull them
  // all. 60 matches here already prove the server cap (50) holds.
  const prefix = 'Bounded' + SFX;
  for (let i = 0; i < 60; i += 10) {
    await Promise.all(Array.from({ length: 10 }, (_, k) =>
      mustCall('POST', '/api/customers', { first_name: `${prefix}${i + k}` })));
  }
  const rows = (await mustCall('GET', '/api/customers?q=' + encodeURIComponent(prefix))).body;
  assert.equal(rows.length, 50);
});
