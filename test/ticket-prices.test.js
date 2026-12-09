'use strict';
// Editable prices on ticket lines: a part added with "+ Part" can be
// priced below (or above) its catalog price, and the price of a line
// already on the ticket — part or labor — can be changed afterwards,
// like the TTC box. The server clamps negative prices to 0 and refuses
// any change once the ticket is invoiced, with the same guard as
// removing a line. Tests fail without the unit_price support in
// addTicketItem / updateTicketItem (src/services.js) and the price
// field in pickItem / the ticket table (public/app.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, name + ' missing from public/app.js');
  // Skip the parameter list first: it may itself contain braces (e.g.
  // pickItem's destructured default), which would end the count early.
  let parens = 0; let body = -1;
  for (let k = src.indexOf('(', start); k < src.length; k++) {
    if (src[k] === '(') parens++;
    if (src[k] === ')') { parens--; if (parens === 0) { body = src.indexOf('{', k); break; } }
  }
  assert.notEqual(body, -1, 'could not find the body of ' + name);
  let depth = 0; let end = -1;
  for (let k = body; k < src.length; k++) {
    if (src[k] === '{') depth++;
    if (src[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end);
}

test('pickItem has an editable price field, pre-filled from the catalog', () => {
  const pick = extractFunction(js, 'pickItem');
  assert.match(pick, /id="price"/);
  assert.match(pick, /placeholder="Catalog price"/);
  assert.match(pick, /\$\('#price', m\)\.value = selected\.price/);
  assert.match(pick, /id="add">Add<\//);
  assert.match(pick, /onPick\(selected, Number\(\$\('#qty', m\)\.value\) \|\| 1, \$\('#ttc', m\)\.checked, p === '' \? undefined : Math\.max\(0, Number\(p\) \|\| 0\)\)/);
  // "+ Part" sends the chosen price as unit_price.
  const ticket = extractFunction(js, 'pageTicket');
  assert.match(ticket, /\$\('#addpart'\)\.onclick = \(\) => pickItem\(async \(item, qty, ttc, unitPrice\) => \{ await POST\(`\/tickets\/\$\{t\.id\}\/items`, \{ item_id: item\.id, qty, tax_inclusive: ttc, unit_price: unitPrice \}\)/);
});

test('ticket table has an editable price per line, hidden once invoiced', () => {
  const ticket = extractFunction(js, 'pageTicket');
  assert.match(ticket, /data-p="\$\{i\.id\}"/);
  assert.match(ticket, /PUT\(`\/tickets\/\$\{t\.id\}\/items\/\$\{x\.dataset\.p\}`, \{ unit_price: Number\(x\.value\) \|\| 0 \}\)/);
  // Invoiced tickets show a static price, like the TTC box and the ✕.
  assert.match(ticket, /t\.invoice_id \? money\(i\.qty \* i\.unit_price\) : `<input type="number"[^>]*data-p=/);
});

// ------------------------------------------------------------------ HTTP
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-ticketprices-test-'));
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

async function makeTicket() {
  const cust = (await mustCall('POST', '/api/customers', { first_name: 'Mehdi', phone: '514-555-0100' })).body;
  return (await mustCall('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 13', issue: 'cracked' })).body;
}

async function makePart(price) {
  return (await mustCall('POST', '/api/items', { name: 'iPhone 13 Screen', cost: 40, price, stock: 5 })).body;
}

test('adding a part with unit_price stores that price, not the catalog price', async () => {
  const tk = await makeTicket();
  const part = await makePart(120);
  const after = (await mustCall('POST', `/api/tickets/${tk.id}/items`, { item_id: part.id, qty: 1, unit_price: 99.99 })).body;
  assert.equal(after.items.length, 1);
  assert.equal(after.items[0].unit_price, 99.99);
  assert.equal(after.items[0].kind, 'part');
});

test('adding a part without unit_price still uses the catalog price', async () => {
  const tk = await makeTicket();
  const part = await makePart(120);
  const after = (await mustCall('POST', `/api/tickets/${tk.id}/items`, { item_id: part.id, qty: 1 })).body;
  assert.equal(after.items[0].unit_price, 120);
});

test('a negative unit_price is clamped to 0 on add', async () => {
  const tk = await makeTicket();
  const part = await makePart(120);
  const after = (await mustCall('POST', `/api/tickets/${tk.id}/items`, { item_id: part.id, qty: 1, unit_price: -5 })).body;
  assert.equal(after.items[0].unit_price, 0);
});

test('the price of a part line already on the ticket can be changed', async () => {
  const tk = await makeTicket();
  const part = await makePart(120);
  const added = (await mustCall('POST', `/api/tickets/${tk.id}/items`, { item_id: part.id, qty: 1 })).body;
  const line = added.items[0];
  const after = (await mustCall('PUT', `/api/tickets/${tk.id}/items/${line.id}`, { unit_price: 89.5 })).body;
  assert.equal(after.items[0].unit_price, 89.5);
  // The TTC flag still flips on its own, and together with a price.
  const both = (await mustCall('PUT', `/api/tickets/${tk.id}/items/${line.id}`, { unit_price: 95, tax_inclusive: true })).body;
  assert.equal(both.items[0].unit_price, 95);
  assert.equal(both.items[0].tax_inclusive, 1);
});

test('the price of a labor line can be changed too', async () => {
  const tk = await makeTicket();
  const added = (await mustCall('POST', `/api/tickets/${tk.id}/items`, { description: 'Screen repair', unit_price: 100, kind: 'labor' })).body;
  const line = added.items[0];
  const after = (await mustCall('PUT', `/api/tickets/${tk.id}/items/${line.id}`, { unit_price: 79.99 })).body;
  assert.equal(after.items[0].unit_price, 79.99);
  assert.equal(after.items[0].description, 'Screen repair');
});

test('price changes are refused once the ticket is invoiced', async () => {
  await ensureTaxes();
  const tk = await makeTicket();
  const part = await makePart(120);
  const added = (await mustCall('POST', `/api/tickets/${tk.id}/items`, { item_id: part.id, qty: 1 })).body;
  const line = added.items[0];
  const inv = (await call('POST', '/api/invoices', { ticket_id: tk.id, lines: [] })).body;
  assert.ok(inv.id);
  const put = await call('PUT', `/api/tickets/${tk.id}/items/${line.id}`, { unit_price: 50 });
  assert.equal(put.status, 400);
  assert.match(put.body.error, /already invoiced/);
  const post = await call('POST', `/api/tickets/${tk.id}/items`, { item_id: part.id, qty: 1, unit_price: 50 });
  assert.equal(post.status, 400);
  assert.match(post.body.error, /already invoiced/);
  // The invoiced price is untouched.
  const after = (await call('GET', `/api/tickets/${tk.id}`)).body;
  assert.equal(after.items[0].unit_price, 120);
});
