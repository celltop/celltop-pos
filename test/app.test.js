// End-to-end tests: npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Runs against a fresh Node server by default, or against any running instance with TEST_URL
// (e.g. `npx wrangler dev --persist-to /tmp/x` then `TEST_URL=http://localhost:8787 npm test`).
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-test-'));
const app = process.env.TEST_URL ? null : require('../server');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');

let base; let server; let cookie = '';
const call = async (method, url, body, headers = {}) => {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  return { status: r.status, body: await r.json() };
};

test.before(async () => {
  if (!app) { base = process.env.TEST_URL.replace(/\/$/, ''); return; }
  server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server?.close());

test('setup, tickets, inventory, invoices, MCP', async (t) => {
  let r = await call('GET', '/api/status');
  assert.equal(r.body.setup_required, true);
  r = await call('POST', '/api/setup', { name: 'Owner', email: 'o@x.com', password: 'password123', store_name: 'Test Shop' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  cookie = ''; // sign in again to exercise the login path
  r = await call('POST', '/api/login', { email: 'o@x.com', password: 'password123' });
  assert.equal(r.status, 200);
  assert.equal((await call('POST', '/api/setup', { name: 'X', email: 'x@x.com', password: 'password123' })).status, 403);

  const part = (await call('POST', '/api/items', { name: 'iPhone 13 Screen', cost: 50, price: 120, stock: 3, min_stock: 2 })).body;
  assert.equal(part.stock, 3);
  const cust = (await call('POST', '/api/customers', { first_name: 'Ana', phone: '713-555-0100' })).body;
  const tk = (await call('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 13', issue: 'cracked' })).body;
  assert.match(tk.number, /^T-\d+/);

  await t.test('attaching a part reserves stock and shows low stock', async () => {
    await call('POST', `/api/tickets/${tk.id}/items`, { item_id: part.id });
    await call('POST', `/api/tickets/${tk.id}/items`, { description: 'Labor', unit_price: 40 });
    const low = (await call('GET', '/api/items?low=1')).body;
    assert.equal(low.length, 1);
    assert.equal(low[0].stock, 2);
  });

  await t.test('status change + public tracking hides internal notes', async () => {
    await call('POST', `/api/tickets/${tk.id}/notes`, { type: 'internal', body: 'secret' });
    await call('POST', `/api/tickets/${tk.id}/notes`, { type: 'diagnostic', body: 'Screen replaced' });
    await call('PUT', `/api/tickets/${tk.id}`, { status: 'Ready for pickup' });
    const pub = (await call('GET', `/api/track/${tk.tracking_code}`, null, { cookie: '' })).body;
    assert.equal(pub.status, 'Ready for pickup');
    assert.deepEqual(pub.updates.map((u) => u.body), ['Screen replaced']);
    assert.ok(!JSON.stringify(pub).includes('secret'));
  });

  await t.test('invoice from ticket does not double-deduct stock; payment marks paid', async () => {
    const inv = (await call('POST', `/api/tickets/${tk.id}/invoice`)).body;
    assert.equal(inv.subtotal, 160);
    assert.equal((await call('GET', `/api/items/${part.id}`)).body.stock, 2);
    const paid = (await call('POST', `/api/invoices/${inv.id}/payments`, { method: 'card', amount: inv.total })).body;
    assert.equal(paid.status, 'paid');
    assert.equal((await call('POST', `/api/tickets/${tk.id}/invoice`)).status, 400);
  });

  await t.test('retail sale deducts stock, void returns it', async () => {
    const inv = (await call('POST', '/api/invoices', { lines: [{ item_id: part.id, qty: 1 }] })).body;
    assert.equal((await call('GET', `/api/items/${part.id}`)).body.stock, 1);
    await call('POST', `/api/invoices/${inv.id}/void`);
    assert.equal((await call('GET', `/api/items/${part.id}`)).body.stock, 2);
  });

  await t.test('sale and void stock moves carry their invoice id, so the item page can link to the invoice', async () => {
    const inv = (await call('POST', '/api/invoices', { lines: [{ item_id: part.id, qty: 1 }] })).body;
    let detail = (await call('GET', `/api/items/${part.id}`)).body;
    const sale = detail.moves.find((m) => m.reason === 'Sale' && m.ref === inv.number);
    assert.ok(sale, 'sale move found');
    assert.equal(sale.invoice_id, inv.id);
    await call('POST', `/api/invoices/${inv.id}/void`);
    detail = (await call('GET', `/api/items/${part.id}`)).body;
    const vd = detail.moves.find((m) => m.reason === 'Void' && m.ref === inv.number);
    assert.ok(vd, 'void move found');
    assert.equal(vd.invoice_id, inv.id);
    assert.ok(detail.moves.filter((m) => m.reason !== 'Sale' && m.reason !== 'Void').every((m) => !m.invoice_id), 'other moves carry no invoice id');
    assert.ok(detail.moves.filter((m) => m.reason === 'Sale' || m.reason === 'Void').every((m) => !m.ticket_id), 'sale and void moves carry no ticket id');
  });

  await t.test('used-in-repair stock moves carry their ticket id, so the item page can link to the ticket', async () => {
    const lp = (await call('POST', '/api/items', { name: 'Link Test Part', kind: 'part', category: 'Parts', cost: 10, price: 20, stock: 2 })).body;
    const tk3 = (await call('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 12', issue: 'screen' })).body;
    await call('POST', `/api/tickets/${tk3.id}/items`, { item_id: lp.id });
    const detail = (await call('GET', `/api/items/${lp.id}`)).body;
    const used = detail.moves.find((m) => m.reason === 'Used in repair' && m.ref === tk3.number);
    assert.ok(used, 'used-in-repair move found');
    assert.equal(used.ticket_id, tk3.id);
    assert.ok(!used.invoice_id, 'used-in-repair move carries no invoice id');
  });

  await t.test('purchase order receive adds stock', async () => {
    const po = (await call('POST', '/api/purchase-orders', { supplier: 'Parts4Cells', lines: [{ item_id: part.id, qty: 5 }] })).body;
    const rec = (await call('POST', `/api/purchase-orders/${po.id}/receive`, {})).body;
    assert.equal(rec.status, 'received');
    assert.equal((await call('GET', `/api/items/${part.id}`)).body.stock, 7);
  });

  await t.test('deposits apply to the invoice; repair-type profit, job time and commission show in reports', async () => {
    await call('PUT', '/api/settings', { ticket_custom_fields: ['VIN'], commission_basis: 'profit' });
    const me = (await call('GET', '/api/me')).body;
    await call('PUT', `/api/users/${me.id}`, { commission_rate: 10 });
    const tk2 = (await call('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 13', issue: 'battery', repair_type: 'Battery replacement', custom: { VIN: 'ABC123' }, assigned_to: me.id, deposit: { amount: 20, method: 'cash' } })).body;
    assert.equal(tk2.deposit_total, 20);
    assert.equal(tk2.custom.VIN, 'ABC123');
    await call('POST', `/api/tickets/${tk2.id}/items`, { item_id: part.id });           // part cost 50
    await call('POST', `/api/tickets/${tk2.id}/items`, { description: 'Labor', unit_price: 30 });
    await call('POST', `/api/tickets/${tk2.id}/timer/start`);
    assert.ok((await call('GET', '/api/me')).body.running_timer);
    await call('POST', `/api/tickets/${tk2.id}/timer/stop`);
    await call('POST', `/api/tickets/${tk2.id}/time`, { minutes: 90 });
    const inv = (await call('POST', `/api/tickets/${tk2.id}/invoice`)).body;
    assert.equal(inv.paid, 20);
    assert.equal(inv.status, 'partial');
    assert.equal((await call('POST', `/api/tickets/${tk2.id}/deposits`, { amount: 5 })).status, 400); // invoiced → no more deposits
    // voiding returns the deposit to the ticket; re-invoicing applies it again
    await call('POST', `/api/invoices/${inv.id}/void`);
    assert.equal((await call('GET', `/api/tickets/${tk2.id}`)).body.deposit_total, 20);
    const inv2 = (await call('POST', `/api/tickets/${tk2.id}/invoice`)).body;
    assert.equal(inv2.paid, 20);
    await call('PUT', `/api/tickets/${tk2.id}`, { status: 'Completed' });
    const rep = (await call('GET', '/api/reports')).body;
    const bt = rep.by_repair_type.find((x) => x.repair_type === 'Battery replacement');
    assert.equal(bt.jobs, 1); assert.equal(bt.revenue, 150); assert.equal(bt.cost, 50); assert.equal(bt.profit, 100);
    const tech = rep.by_technician.find((x) => x.id === me.id);
    assert.ok(tech.hours >= 1.5);
    assert.equal(tech.commission, 10); // 10% of 100 profit
  });

  await t.test('webhooks validate URLs', async () => {
    assert.equal((await call('PUT', '/api/settings', { webhooks: [{ url: 'http://insecure.example' }] })).status, 400);
    const ok = await call('PUT', '/api/settings', { webhooks: [{ url: 'https://example.com/hook', events: ['ticket.created', 'bogus'] }] });
    assert.deepEqual(ok.body.webhooks, [{ url: 'https://example.com/hook', events: ['ticket.created'] }]);
    await call('PUT', '/api/settings', { webhooks: [] });
  });

  await t.test('regressions from the pre-release review', async () => {
    // payments: no negatives, no overpaying, store credit can't be overspent and is refunded on void
    const c2 = (await call('POST', '/api/customers', { first_name: 'Credit' })).body;
    await call('POST', `/api/customers/${c2.id}/store-credit`, { amount: 100 });
    const sale = (await call('POST', '/api/invoices', { customer_id: c2.id, lines: [{ description: 'Case', unit_price: 10, taxable: 0 }] })).body;
    assert.equal((await call('POST', `/api/invoices/${sale.id}/payments`, { method: 'store_credit', amount: -500 })).status, 400);
    assert.equal((await call('POST', `/api/invoices/${sale.id}/payments`, { method: 'store_credit', amount: 100 })).status, 400);
    await call('POST', `/api/invoices/${sale.id}/payments`, { method: 'store_credit', amount: 10 });
    assert.equal((await call('GET', `/api/customers/${c2.id}`)).body.store_credit, 90);
    await call('POST', `/api/invoices/${sale.id}/void`);
    assert.equal((await call('GET', `/api/customers/${c2.id}`)).body.store_credit, 100);
    // negative quantities and discounts are rejected / ignored
    assert.equal((await call('POST', '/api/invoices', { lines: [{ item_id: part.id, qty: -100 }] })).status, 400);
    const neg = (await call('POST', '/api/invoices', { lines: [{ description: 'X', unit_price: 100, taxable: 0 }], discount: -50 })).body;
    assert.equal(neg.total, 100);
    // extra retail line on a ticket invoice: stock comes back on void
    const tk3 = (await call('POST', '/api/tickets', { customer_id: cust.id, issue: 'x' })).body;
    const before = (await call('GET', `/api/items/${part.id}`)).body.stock;
    const ti = (await call('POST', `/api/tickets/${tk3.id}/invoice`, { lines: [{ item_id: part.id, qty: 2 }] })).body;
    assert.equal((await call('GET', `/api/items/${part.id}`)).body.stock, before - 2);
    // invoiced tickets are locked
    assert.equal((await call('POST', `/api/tickets/${tk3.id}/items`, { item_id: part.id })).status, 400);
    await call('POST', `/api/invoices/${ti.id}/void`);
    assert.equal((await call('GET', `/api/items/${part.id}`)).body.stock, before);
    // numeric fields can't carry HTML
    const tk4 = (await call('POST', '/api/tickets', { customer_id: cust.id, issue: 'x', warranty_days: '<img src=x onerror=alert(1)>' })).body;
    assert.equal(typeof tk4.warranty_days, 'number');
    // settings validation
    assert.equal((await call('PUT', '/api/settings', { ticket_statuses: [] })).status, 400);
    // blank stock count does not zero the stock
    const st = (await call('GET', `/api/items/${part.id}`)).body.stock;
    await call('POST', '/api/stock-count', { counts: [{ item_id: part.id, counted: '' }] });
    assert.equal((await call('GET', `/api/items/${part.id}`)).body.stock, st);
    // cross-site cookie write is blocked
    assert.equal((await call('POST', '/api/customers', { first_name: 'Evil' }, { origin: 'https://evil.example' })).status, 403);
    // forged forwarded host does not change the public URL
    await call('GET', '/health', null, { 'x-forwarded-host': 'evil.example' });
    assert.ok(!String((await call('GET', '/api/settings')).body.public_url).includes('evil'));
    // a bad % escape is a 400, not a crash
    assert.equal((await call('GET', '/api/tickets/%E0')).status, 400);
  });

  await t.test('Parts4Cells integration is off in this fork and cannot be switched on from settings', async () => {
    await call('POST', '/api/items', { name: 'Low part', cost: 5, price: 10, stock: 0, min_stock: 2 });
    await call('PUT', '/api/settings', { p4c_enabled: true, p4c_search_url: 'https://other.example/?q={query}' });
    const st = (await call('GET', '/api/settings')).body;
    assert.equal(st.p4c_enabled, false);
    assert.ok(st.p4c_search_url.startsWith('https://parts4cells.com/'));
    // No reorder links while the integration is off.
    const list = (await call('GET', '/api/parts-order-list')).body;
    assert.ok(list.length && list.every((r) => !('parts4cells_url' in r)));
  });

  await t.test('sign out ends the session', async () => {
    const saved = cookie;
    await call('POST', '/api/logout');
    cookie = saved;
    assert.equal((await call('GET', '/api/me')).status, 401);
    cookie = '';
    await call('POST', '/api/login', { email: 'o@x.com', password: 'password123' });
    assert.equal((await call('GET', '/api/me')).status, 200);
  });

  await t.test('MCP: rejects without key, works with key', async () => {
    const bad = await fetch(base + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
    assert.equal(bad.status, 401);
    const key = (await call('POST', '/api/api-keys', { name: 'test' })).body.key;
    // API key also works on REST
    assert.equal((await call('GET', '/api/tickets', null, { cookie: '', authorization: `Bearer ${key}` })).status, 200);
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp/${key}`)));
    const tools = (await client.listTools()).tools.map((x) => x.name);
    for (const n of ['search', 'fetch', 'create_ticket', 'quote_repair', 'parts_reorder_list', 'book_appointment', 'record_deposit', 'log_repair_time']) assert.ok(tools.includes(n), n);
    const res = await client.callTool({ name: 'list_tickets', arguments: { open_only: false } });
    assert.ok(res.content[0].text.includes(tk.number));
    const made = await client.callTool({ name: 'create_ticket', arguments: { new_customer: { first_name: 'Bo', phone: '1' }, issue: 'battery', brand: 'Samsung' } });
    assert.ok(!made.isError, made.content[0].text);
    const err = await client.callTool({ name: 'update_ticket_status', arguments: { ticket_id: tk.id, status: 'Nope' } });
    assert.ok(err.isError);
    await client.close();
  });

  await t.test('API key roles: manager by default, admin when the key says so', async () => {
    const mgr = (await call('POST', '/api/api-keys', { name: 'mgr-key' })).body;
    assert.equal(mgr.role, 'manager');
    // A manager key is refused on the admin-only phone orders list.
    assert.equal((await call('GET', '/api/phone-orders', null, { cookie: '', authorization: `Bearer ${mgr.key}` })).status, 403);
    const adm = (await call('POST', '/api/api-keys', { name: 'adm-key', role: 'admin' })).body;
    assert.equal(adm.role, 'admin');
    assert.equal((await call('GET', '/api/phone-orders', null, { cookie: '', authorization: `Bearer ${adm.key}` })).status, 200);
    // Raising an existing key's role takes effect on its next call.
    const listed = (await call('GET', '/api/api-keys')).body;
    const row = listed.find((k) => k.name === 'mgr-key');
    assert.equal(row.role, 'manager');
    await call('PUT', `/api/api-keys/${row.id}`, { role: 'admin' });
    assert.equal((await call('GET', '/api/phone-orders', null, { cookie: '', authorization: `Bearer ${mgr.key}` })).status, 200);
    // A bogus role is refused, not stored.
    assert.equal((await call('PUT', `/api/api-keys/${row.id}`, { role: 'owner' })).status, 400);
  });

  await t.test('launch review fixes', async () => {
    const mkCust = async (n) => (await call('POST', '/api/customers', { first_name: n })).body;
    // 1. open tickets are found even when many closed tickets have older due dates
    const old = await mkCust('Old');
    for (let i = 0; i < 6; i++) {
      const x = (await call('POST', '/api/tickets', { customer_id: old.id, issue: 'old', due_date: '2020-01-0' + (i + 1) })).body;
      await call('PUT', `/api/tickets/${x.id}`, { status: 'Completed' });
    }
    const fresh = (await call('POST', '/api/tickets', { customer_id: old.id, issue: 'new', due_date: '2099-01-01' })).body;
    const openList = (await call('GET', '/api/tickets?open=1&limit=3')).body;
    assert.ok(openList.some((x) => x.id === fresh.id), 'open ticket missing from limited open list');
    assert.equal((await call('GET', '/api/customers?limit=abc')).status, 200);

    // 2 + 3. excess deposit credit goes to the ticket's own customer, and can't be handed out twice by a void
    const alice = await mkCust('Alice'); const bob = await mkCust('Bob');
    const tk3 = (await call('POST', '/api/tickets', { customer_id: alice.id, issue: 'x', deposit: { amount: 100, method: 'cash' } })).body;
    await call('POST', `/api/tickets/${tk3.id}/items`, { description: 'Labor', unit_price: 60, taxable: false });
    const inv3 = (await call('POST', `/api/tickets/${tk3.id}/invoice`, { customer_id: bob.id })).body;
    assert.equal(inv3.customer_id, alice.id);
    assert.equal((await call('GET', `/api/customers/${bob.id}`)).body.store_credit, 0);
    const credit = Math.round((100 - inv3.total) * 100) / 100;
    assert.ok(credit > 0);
    assert.equal((await call('GET', `/api/customers/${alice.id}`)).body.store_credit, credit);
    const spend = (await call('POST', '/api/invoices', { customer_id: alice.id, lines: [{ description: 'Case', unit_price: credit, taxable: false }], payments: [{ method: 'store_credit' }] })).body;
    assert.equal(spend.status, 'paid');
    const v = await call('POST', `/api/invoices/${inv3.id}/void`);
    assert.equal(v.status, 400, 'void must be blocked while the credit it created is spent');
    assert.equal((await call('GET', `/api/customers/${alice.id}`)).body.store_credit, 0);

    // 4. clients can't mark their own lines as ticket parts (skipping stock) or sell negative quantities
    const item = (await call('POST', '/api/items', { name: 'Charger', kind: 'product', price: 25, cost: 6, stock: 10 })).body;
    await call('POST', '/api/invoices', { lines: [{ item_id: item.id, qty: 3, from_ticket: true }] });
    assert.equal((await call('GET', `/api/items/${item.id}`)).body.stock, 7);
    assert.equal((await call('POST', '/api/invoices', { lines: [{ item_id: item.id, qty: -5, from_ticket: true }] })).status, 400);

    // 8. bad input gets a clear 400, not a server error
    assert.equal((await call('POST', '/api/appointments', { customer_id: 999999, starts_at: '2030-01-01T10:00' })).status, 400);
    assert.equal((await call('POST', '/api/stock-count', {})).status, 400);
    await call('POST', '/api/items', { name: 'A', sku: 'DUPE-1' });
    assert.equal((await call('POST', '/api/items', { name: 'B', sku: 'DUPE-1' })).status, 400);
    const imp = await call('POST', '/api/items/import', { items: [{ name: 'C', sku: 'NEW-1' }, { name: 'D', sku: 'DUPE-1' }] });
    assert.equal(imp.status, 400);
    assert.ok(!(await call('GET', '/api/items?q=NEW-1')).body.some((x) => x.sku === 'NEW-1'), 'import must be all-or-nothing');

    // 5. device passcodes never reach the AI assistant
    const pc = (await call('POST', '/api/tickets', { customer_id: alice.id, issue: 'screen', passcode: '482916' })).body;
    const key = (await call('POST', '/api/api-keys', { name: 'pc' })).body.key;
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp/${key}`)));
    for (const [name, args] of [['get_ticket', { ticket: pc.number }], ['fetch', { id: `ticket:${pc.id}` }], ['list_tickets', {}]]) {
      const r = await client.callTool({ name, arguments: args });
      assert.ok(!JSON.stringify(r).includes('482916'), `${name} leaked the passcode`);
    }
    await client.close();
  });

  await t.test('two taxes (TPS + TVQ)', async () => {
    await call('PUT', '/api/settings', { tax1_name: 'TPS', tax1_rate: 5, tax2_name: 'TVQ', tax2_rate: 9.975 });
    const st = (await call('GET', '/api/settings')).body;
    assert.equal(st.tax1_name, 'TPS');
    assert.equal(st.tax2_rate, 9.975);
    // Both taxes apply to the same pre-tax subtotal (Quebec rule since 2013).
    const inv100 = (await call('POST', '/api/invoices', { lines: [{ description: 'Screen', unit_price: 100 }] })).body;
    assert.deepEqual(inv100.taxes, [{ name: 'TPS', rate: 5, amount: 5 }, { name: 'TVQ', rate: 9.975, amount: 9.98 }]);
    assert.equal(inv100.tax, 14.98);
    assert.equal(inv100.total, 114.98);
    const inv7999 = (await call('POST', '/api/invoices', { lines: [{ description: 'Battery', unit_price: 79.99 }] })).body;
    assert.deepEqual(inv7999.taxes, [{ name: 'TPS', rate: 5, amount: 4 }, { name: 'TVQ', rate: 9.975, amount: 7.98 }]);
    assert.equal(inv7999.tax, 11.98);
    assert.equal(inv7999.total, 91.97);
    // Discount: taxes apply to the discounted base.
    const invDisc = (await call('POST', '/api/invoices', { lines: [{ description: 'Screen', unit_price: 100 }], discount: 10 })).body;
    assert.deepEqual(invDisc.taxes, [{ name: 'TPS', rate: 5, amount: 4.5 }, { name: 'TVQ', rate: 9.975, amount: 8.98 }]);
    assert.equal(invDisc.total, 103.48);
    // Non-taxable line: no tax at all.
    const invFree = (await call('POST', '/api/invoices', { lines: [{ description: 'Case', unit_price: 100, taxable: 0 }] })).body;
    assert.deepEqual(invFree.taxes, []);
    assert.equal(invFree.tax, 0);
    assert.equal(invFree.total, 100);
    // Report breaks the tax down by name, and the parts add up to the total.
    const rep = (await call('GET', '/api/reports')).body;
    const byName = Object.fromEntries(rep.sales.taxes.map((x) => [x.name, x.amount]));
    assert.ok(byName.TPS >= 5 + 4 + 4.5, `TPS in report: ${JSON.stringify(rep.sales.taxes)}`);
    assert.ok(byName.TVQ >= 9.98 + 7.98 + 8.98, `TVQ in report: ${JSON.stringify(rep.sales.taxes)}`);
    assert.equal(Math.round(rep.sales.taxes.reduce((a, x) => a + x.amount, 0) * 100) / 100, rep.sales.tax);
    // Single-tax fallback: second tax at 0 behaves like the old single rate.
    await call('PUT', '/api/settings', { tax2_rate: 0 });
    const invSingle = (await call('POST', '/api/invoices', { lines: [{ description: 'Screen', unit_price: 100 }] })).body;
    assert.deepEqual(invSingle.taxes, [{ name: 'TPS', rate: 5, amount: 5 }]);
    assert.equal(invSingle.total, 105);
    await call('PUT', '/api/settings', { tax2_rate: 9.975 });
  });

  await t.test('inventory groups by category, filters by category', async () => {
    // Names interleave the categories on purpose: alphabetically "GrpApple"
    // (GrpScreens) comes before "GrpZebra" (GrpCases), so a name-only list
    // would put the screen first. Grouped by category, the GrpCases come
    // first and the item with no category comes before them all. The
    // category names are unique to this test: on Cloudflare all test files
    // share one server, and another file creates a real "Cases" item.
    await call('POST', '/api/items', { name: 'GrpZebra', category: 'GrpCases', cost: 1, price: 5, stock: 1 });
    await call('POST', '/api/items', { name: 'GrpApple', category: 'GrpScreens', cost: 1, price: 5, stock: 1 });
    await call('POST', '/api/items', { name: 'GrpMango', category: 'GrpCases', cost: 1, price: 5, stock: 1 });
    await call('POST', '/api/items', { name: 'GrpLoose', cost: 1, price: 5, stock: 1 }); // no category
    const names = (await call('GET', '/api/items?q=Grp')).body.map((i) => i.name);
    assert.deepEqual(names, ['GrpLoose', 'GrpMango', 'GrpZebra', 'GrpApple']);
    assert.deepEqual((await call('GET', '/api/items?category=GrpScreens')).body.map((i) => i.name), ['GrpApple']);
    assert.deepEqual((await call('GET', '/api/items?category=GrpCases')).body.map((i) => i.name), ['GrpMango', 'GrpZebra']);
    // The filter trims, like the kind filter.
    assert.deepEqual((await call('GET', '/api/items?category=' + encodeURIComponent(' GrpScreens '))).body.map((i) => i.name), ['GrpApple']);
  });
});

test('appointment "Create ticket" creates the repair ticket pre-filled, once only', async () => {
  // Booked the way the Amelia sync books it: no customer_id, the
  // service as the title, the customer's email in the notes.
  const appt = (await call('POST', '/api/appointments', {
    name: 'Camille Gaumond', phone: '', starts_at: '2030-06-15T14:30', minutes: 30,
    title: 'Battery Replacement iPhone 13 Pro', notes: 'camille@example.com', source: 'amelia',
  })).body;
  assert.equal(appt.ticket_id, null);

  const r = await call('POST', `/api/appointments/${appt.id}/create-ticket`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.status, 'done');
  assert.ok(r.body.ticket_id, 'appointment must remember its ticket');
  assert.match(r.body.ticket_number, /^T-\d+/);

  // The ticket carries the appointment's title as its issue — the
  // problem text is never retyped — and belongs to a customer created
  // from the appointment's name, email lifted from the notes.
  const tk = (await call('GET', `/api/tickets/${r.body.ticket_id}`)).body;
  assert.equal(tk.issue, 'Battery Replacement iPhone 13 Pro');
  assert.equal(tk.customer_name, 'Camille Gaumond');
  assert.equal(tk.customer_email, 'camille@example.com');

  // The list feeds the page the ticket number, so it can link to it.
  const list = (await call('GET', '/api/appointments?from=2030-06-15&to=2030-06-15')).body;
  const row = list.find((a) => a.id === appt.id);
  assert.equal(row.ticket_id, tk.id);
  assert.equal(row.ticket_number, tk.number);

  // A second click is refused and creates no second ticket.
  const again = await call('POST', `/api/appointments/${appt.id}/create-ticket`);
  assert.equal(again.status, 400);
  const cust = (await call('GET', `/api/customers/${tk.customer_id}`)).body;
  assert.equal(cust.tickets.length, 1);

  // Unknown appointment: 404, nothing created.
  assert.equal((await call('POST', '/api/appointments/999999/create-ticket')).status, 404);
});

test('appointment "Create ticket" pre-fills brand, model, repair type and estimate from the price list', async () => {
  // Price fixtures mirroring the shop's real list. A line that is
  // already there is reused (the Cloudflare test instance is shared
  // between files and reruns) instead of piling up duplicates, and
  // the assertions read the line's own values back.
  const ensurePrice = async (brand, model, repair, price, warranty_days) => {
    const rows = (await call('GET', '/api/prices')).body;
    const found = rows.find((p) => p.brand === brand && p.model === model && p.repair === repair);
    if (found) return found;
    return (await call('POST', '/api/prices', { brand, model, repair, price, minutes: 30, warranty_days })).body;
  };
  const pixelStd = await ensurePrice('Google', 'Pixel 8', 'Screen replacement Standard', 162.99, 90);
  await ensurePrice('Google', 'Pixel 8', 'Screen replacement Genuine', 369.99, 180);
  const pixelProStd = await ensurePrice('Google', 'Pixel 8 Pro', 'Screen replacement Standard', 160.99, 90);
  const iphoneBatt = await ensurePrice('Apple', 'iPhone 13 Pro', 'Battery replacement', 129, 365);

  const book = async (title, name) => (await call('POST', '/api/appointments', {
    name, phone: '', starts_at: '2030-06-16T10:00', minutes: 30, title, notes: '', source: 'amelia',
  })).body;
  const createFor = async (appt) => {
    const r = await call('POST', `/api/appointments/${appt.id}/create-ticket`);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return (await call('GET', `/api/tickets/${r.body.ticket_id}`)).body;
  };

  // Case A: Amelia's "Econo" is the price list's "Standard" tier —
  // the Standard line fills the ticket, not the Genuine one.
  const tkA = await createFor(await book('Screen Repair Econo Pixel 8', 'Test Prefill A'));
  assert.equal(tkA.brand, 'Google');
  assert.equal(tkA.model, 'Pixel 8');
  assert.deepEqual(tkA.repair_types, ['Screen replacement']);
  assert.equal(tkA.estimate, pixelStd.price);
  assert.equal(tkA.warranty_days, pixelStd.warranty_days);
  assert.equal(tkA.issue, 'Screen Repair Econo Pixel 8');

  // A longer model name gets its own line, not the shorter model's.
  const tkA2 = await createFor(await book('Screen Repair Econo Pixel 8 Pro', 'Test Prefill A2'));
  assert.equal(tkA2.brand, 'Google');
  assert.equal(tkA2.model, 'Pixel 8 Pro');
  assert.equal(tkA2.estimate, pixelProStd.price);
  assert.equal(tkA2.warranty_days, pixelProStd.warranty_days);

  // Case B: battery — brand, model, type and the battery line's price.
  const tkB = await createFor(await book('Battery Replacement iPhone 13 Pro', 'Test Prefill B'));
  assert.equal(tkB.brand, 'Apple');
  assert.equal(tkB.model, 'iPhone 13 Pro');
  assert.deepEqual(tkB.repair_types, ['Battery replacement']);
  assert.equal(tkB.estimate, iphoneBatt.price);
  assert.equal(tkB.warranty_days, iphoneBatt.warranty_days);

  // Family recognised and model matched, but the price list has no
  // line for that repair on this model: brand, model and type are
  // filled, the estimate stays at 0 — never a guessed price.
  const tkD = await createFor(await book('Charging Port Repair Pixel 8', 'Test Prefill D'));
  assert.equal(tkD.brand, 'Google');
  assert.equal(tkD.model, 'Pixel 8');
  assert.deepEqual(tkD.repair_types, ['Charging port']);
  assert.equal(tkD.estimate, 0);

  // Case C: no model in the title that the price list knows — the
  // ticket is exactly what Create ticket produced before pre-fill.
  const tkC = await createFor(await book('Battery Replacement Nokia 3310', 'Test Prefill C'));
  assert.equal(tkC.brand, '');
  assert.equal(tkC.model, '');
  assert.deepEqual(tkC.repair_types, []);
  assert.equal(tkC.estimate, 0);
});

// The 80 mm receipt is client-side only, so this test pulls the receipt80
// builder out of public/app.js and runs it with stubbed helpers, instead of
// going through HTTP. It fails if the builder or its print rule is missing.
test('80mm thermal receipt renders the invoice with both taxes', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const start = js.indexOf('function receipt80(i) {');
  assert.notEqual(start, -1, 'receipt80 builder missing from public/app.js');
  let depth = 0; let end = -1;
  for (let k = start; k < js.length; k++) {
    if (js[k] === '{') depth++;
    if (js[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, 'could not find the end of receipt80');
  const escStub = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const moneyStub = (n) => `$${(Number(n) || 0).toFixed(2)}`;
  const SStub = { store_name: 'CellTop', store_address: '1134-A Mont-Royal E', store_phone: '514-523-2008', store_email: '', terms: 'No refunds on parts.' };
  // receipt80 prints tax-inclusive lines at their before-tax price, so it
  // needs the printUnitPrice helper (and printRateSum behind it) in scope.
  const blockArrow = (name) => {
    const marker = 'const ' + name + ' = ';
    const s0 = js.indexOf(marker); assert.notEqual(s0, -1, name + ' missing from public/app.js');
    const open = js.indexOf('{', s0); let d = 0; let e = -1;
    for (let k = open; k < js.length; k++) {
      if (js[k] === '{') d++;
      if (js[k] === '}') { d--; if (d === 0) { e = k + 1; break; } }
    }
    assert.notEqual(e, -1, 'could not find the end of ' + name);
    return js.slice(s0, e + 1);
  };
  const helpers = blockArrow('printRateSum') + '\n' + blockArrow('printUnitPrice') + '\n';
  // receipt80 renders payment methods through payLabel (lot 7): take the
  // real definitions out of public/app.js so the extracted builder renders
  // exactly what the till renders.
  const payLabelSrc = js.match(/const PAY_LABELS = \{[^}]+\};\s*const payLabel = \(m\) => [^;]+;/);
  assert.ok(payLabelSrc, 'payLabel missing from public/app.js');
  const payLabel = new Function(`${payLabelSrc[0]}; return payLabel;`)();
  const receipt80 = new Function('esc', 'money', 'dt', 'S', 'payLabel', helpers + js.slice(start, end) + '; return receipt80;')(escStub, moneyStub, (s) => s || '', SStub, payLabel);
  const inv = {
    number: 'INV-1', status: 'paid', created_at: '2026-12-07 10:00:00', customer_name: 'Ana', customer_phone: '', customer_email: '',
    ticket_number: 'T-1', warranty_days: 30,
    lines: [{ description: 'iPhone 13 Screen Econo', qty: 1, unit_price: 100 }],
    subtotal: 100, discount: 0,
    taxes: [{ name: 'TPS', rate: 5, amount: 5 }, { name: 'TVQ', rate: 9.975, amount: 9.98 }],
    total: 114.98, paid: 114.98, balance: 0, overpaid: 0, payments: [{ method: 'cash', amount: 114.98, created_at: '2026-12-07 10:00:00' }],
  };
  const html = receipt80(inv);
  assert.match(html, /TPS \(5%\)/);
  assert.match(html, /TVQ \(9\.975%\)/);
  assert.match(html, /\$114\.98/); // total: 100 $ + TPS 5,00 $ + TVQ 9,98 $
  assert.match(html, /\$100\.00/); // line amount
  assert.match(html, /CellTop/);
  assert.doesNotMatch(html, /<table/); // stacked rows, no wide table
  // The invoice page offers the 80 mm print, and the print CSS sizes it.
  assert.match(js, /id="print80"/);
  assert.match(js, /printAndReturn\(receipt80\(i\), 'receipt80'\)/);
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.css'), 'utf8');
  assert.match(css, /#print-area\.receipt80\s*\{\s*width:\s*80mm/);
  // Thermal printers render small monospace poorly: the receipt body must
  // print at 14px, not the 11px that came out tiny and unreadable.
  assert.match(css, /#print-area\.receipt80\s*\{[^}]*font-size:\s*14px/);
});

test('invoice date can be moved to a past day (manager only), reports follow', async () => {
  await call('PUT', '/api/settings', { timezone: 'America/Toronto' });
  const dayStr = (offset) => new Date(Date.now() + offset * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
  const today = dayStr(0); const yesterday = dayStr(-1); const tomorrow = dayStr(1);
  const repDay = async (d) => (await call('GET', `/api/reports?from=${d}&to=${d}`)).body.sales;
  // Reports open on today only, not the last month.
  const repDefault = (await call('GET', '/api/reports')).body;
  assert.equal(repDefault.from, today); assert.equal(repDefault.to, today);
  const beforeToday = await repDay(today); const beforeYday = await repDay(yesterday);
  // A sale rung up today, paid in full.
  const inv = (await call('POST', '/api/invoices', { lines: [{ description: 'Backdate test', unit_price: 100, taxable: 0 }], payments: [{ method: 'cash', amount: 100 }] })).body;
  assert.equal(inv.status, 'paid');
  assert.equal((await repDay(today)).revenue, beforeToday.revenue + 100);
  // Future and bogus dates are refused.
  assert.equal((await call('POST', `/api/invoices/${inv.id}/date`, { date: tomorrow })).status, 400);
  assert.equal((await call('POST', `/api/invoices/${inv.id}/date`, { date: '2026-02-30' })).status, 400);
  assert.equal((await call('POST', `/api/invoices/${inv.id}/date`, { date: 'yesterday' })).status, 400);
  // Moving it to yesterday moves revenue AND money received with it.
  const moved = await call('POST', `/api/invoices/${inv.id}/date`, { date: yesterday });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal((await repDay(today)).revenue, beforeToday.revenue);
  assert.equal((await repDay(today)).received, beforeToday.received);
  assert.equal((await repDay(yesterday)).revenue, beforeYday.revenue + 100);
  assert.equal((await repDay(yesterday)).received, beforeYday.received + 100);
  // Backdated creation stamps invoice and payment on that day too.
  const inv2 = (await call('POST', '/api/invoices', { date: yesterday, lines: [{ description: 'Backdated sale', unit_price: 50, taxable: 0 }], payments: [{ method: 'debit', amount: 50 }] })).body;
  assert.equal((await repDay(yesterday)).revenue, beforeYday.revenue + 150);
  assert.equal((await repDay(yesterday)).received, beforeYday.received + 150);
  assert.equal((await call('POST', '/api/invoices', { date: tomorrow, lines: [{ description: 'Future', unit_price: 1, taxable: 0 }] })).status, 400);
  // A tech can neither move a date nor backdate a new invoice.
  await call('POST', '/api/users', { name: 'Tech', email: 'tech@x.com', password: 'password123', role: 'tech' });
  await call('POST', '/api/login', { email: 'tech@x.com', password: 'password123' });
  assert.equal((await call('POST', `/api/invoices/${inv.id}/date`, { date: today })).status, 403);
  assert.equal((await call('POST', '/api/invoices', { date: yesterday, lines: [{ description: 'Tech backdate', unit_price: 1, taxable: 0 }] })).status, 403);
  await call('POST', '/api/login', { email: 'o@x.com', password: 'password123' });
});

test('gross profit keeps the tax on cash sales, subtracts it otherwise', async () => {
  // TPS 5% + TVQ 9.975% are set by the two-taxes test above: a 100.00
  // taxable sale totals 114.98 with 14.98 of tax. Part cost 40.
  const dayStr = (offset) => new Date(Date.now() + offset * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
  const repDay = async (d) => (await call('GET', `/api/reports?from=${d}&to=${d}`)).body.sales;
  const part = (await call('POST', '/api/items', { name: 'Gross profit part', cost: 40, price: 100, stock: 10 })).body;
  const sale = async (offset, payments) => {
    const inv = (await call('POST', '/api/invoices', { date: dayStr(offset), lines: [{ item_id: part.id, qty: 1 }], payments })).body;
    assert.equal(inv.total, 114.98); assert.equal(inv.tax, 14.98);
    return repDay(dayStr(offset));
  };
  // Cash: tax not collected from the customer, so it stays in profit.
  let s = await sale(-10, [{ method: 'cash' }]);
  assert.equal(s.revenue, 114.98); assert.equal(s.tax, 14.98); assert.equal(s.gross_profit, 74.98);
  // Card: tax subtracted as before.
  s = await sale(-11, [{ method: 'debit' }]);
  assert.equal(s.gross_profit, 60);
  // Split 50/50: only the card half of the tax is subtracted.
  s = await sale(-12, [{ method: 'cash', amount: 57.49 }, { method: 'debit', amount: 57.49 }]);
  assert.equal(s.gross_profit, 67.49);
  // Unpaid: treated as non-cash, tax subtracted.
  s = await sale(-13, []);
  assert.equal(s.gross_profit, 60);
});

test('daily table: month rows by payment method and sale type, card fees 2.3% of credit + 10c per debit, profit per category', async () => {
  // A quiet month four months back, so no other test's sales land in it.
  const now = new Date(); const base = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 4, 15));
  const month = base.toISOString().slice(0, 7); const day = `${month}-15`; const day2 = `${month}-16`;
  const mk = async (body) => (await call('POST', '/api/items', body)).body;
  const part = await mk({ name: 'Daily screen', category: 'PARTS', kind: 'part', price: 100, cost: 40, stock: 5, taxable: 0 });
  const cover = await mk({ name: 'Daily case', category: 'Cases', kind: 'product', price: 50, cost: 20, stock: 5, taxable: 0 });
  const phone = await mk({ name: 'Daily phone', category: 'Devices', kind: 'device', brand: 'Apple', model: 'iPhone 12', grade: 'B', serial: 'DAILY-IMEI-1', price: 200, cost: 120, taxable: 0 });
  const topup = await mk({ name: 'Carte de recharge daily 25', category: 'Carte de recharge', kind: 'service', price: 25, cost: 24, taxable: 0 });
  const inv = (await call('POST', '/api/invoices', {
    date: day,
    lines: [{ item_id: part.id, qty: 1 }, { item_id: cover.id, qty: 1 }, { item_id: phone.id, qty: 1 }, { item_id: topup.id, qty: 1 }],
    payments: [{ method: 'cash', amount: 200 }, { method: 'debit', amount: 25 }, { method: 'debit', amount: 25 }, { method: 'debit', amount: 25 }, { method: 'credit', amount: 100 }],
  })).body;
  assert.equal(inv.total, 375, JSON.stringify(inv));
  // A bank-transfer sale the same day lands in Other, still in Total.
  // Off a ticket, even labor is Accessories — Repair is ticket work only.
  await call('POST', '/api/invoices', { date: day, lines: [{ description: 'Labor', unit_price: 20, taxable: 0 }], payments: [{ method: 'transfer', amount: 20 }] });
  // Next day: a real ticket repair, taxable, split cash/debit. The part
  // on the ticket is Repair; profit keeps the cash half of the tax.
  const repairPart = await mk({ name: 'Daily repair screen', category: 'PARTS', kind: 'part', price: 100, cost: 40, stock: 5 });
  const cust = (await call('POST', '/api/customers', { first_name: 'Daily', phone: '514-555-0100' })).body;
  const tk = (await call('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 13', issue: 'cracked' })).body;
  await call('POST', `/api/tickets/${tk.id}/items`, { item_id: repairPart.id });
  const tkInv = (await call('POST', '/api/invoices', {
    date: day2, ticket_id: tk.id,
    payments: [{ method: 'cash', amount: 57.49 }, { method: 'debit', amount: 57.49 }],
  })).body;
  assert.equal(tkInv.total, 114.98, JSON.stringify(tkInv));

  const r = await call('GET', `/api/daily?month=${month}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.month, month);
  assert.equal(r.body.days.length, new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate());
  const row = r.body.days.find((x) => x.date === day);
  assert.equal(row.cash, 200); assert.equal(row.debit, 75); assert.equal(row.credit, 100);
  assert.equal(row.card, 175); assert.equal(row.other, 20); assert.equal(row.total, 395);
  assert.equal(row.debit_tx, 3);
  assert.equal(row.card_fees, 2.6); // 2.3% of 100 credit + 3 debit transactions x $0.10
  // Owner's buckets: Phones and Recharge stand alone, Repair is ticket
  // work only, everything else (the loose part, the case, the labor
  // line) is Accessories.
  assert.equal(row.repair, 0); assert.equal(row.accessories, 170);
  assert.equal(row.phones, 200); assert.equal(row.recharge, 25);
  // Profit per category = share received minus line cost (no tax here).
  assert.equal(row.repair_profit, 0);
  assert.equal(row.accessories_profit, 110); // 170 - (40 + 20 + 0)
  assert.equal(row.phones_profit, 80); // 200 - 120
  assert.equal(row.recharge_profit, 1); // 25 - 24
  assert.equal(row.total_profit, 191);
  // Total profit reconciles with the Reports gross profit for the day.
  const rep = (await call('GET', `/api/reports?from=${day}&to=${day}`)).body.sales;
  assert.equal(row.total_profit, rep.gross_profit);
  // Ticket day: repair profit 114.98 - 40 cost - half the 14.98 tax
  // (the debit half; the cash half stays), reconciling with Reports.
  const row2 = r.body.days.find((x) => x.date === day2);
  assert.equal(row2.repair, 114.98); assert.equal(row2.accessories, 0);
  assert.equal(row2.repair_profit, 67.49); assert.equal(row2.total_profit, 67.49);
  const rep2 = (await call('GET', `/api/reports?from=${day2}&to=${day2}`)).body.sales;
  assert.equal(row2.total_profit, rep2.gross_profit);
  assert.equal(r.body.totals.total, 509.98); assert.equal(r.body.totals.cash, 257.49);
  assert.equal(r.body.totals.card_fees, 2.7); assert.equal(r.body.totals.debit_tx, 4);
  assert.equal(r.body.totals.total_profit, 258.49); // 191 + 67.49
  assert.equal(r.body.totals.repair_profit, 67.49);
  assert.equal(r.body.totals.accessories_profit, 110);
  // Days with no sales are present at zero, like the owner's sheet.
  assert.equal(r.body.days[0].total, 0);
  // Manager and up: a manager passes on Daily and Reports (owner's
  // decision, 2026-12-23), a tech is still refused, the admin passes.
  // Reports (and its CSV export, built from this data) is locked the same way.
  await call('POST', '/api/users', { name: 'Mgr', email: 'mgr@x.com', password: 'password123', role: 'manager' });
  await call('POST', '/api/login', { email: 'mgr@x.com', password: 'password123' });
  assert.equal((await call('GET', `/api/daily?month=${month}`)).status, 200);
  assert.equal((await call('GET', '/api/reports')).status, 200);
  await call('POST', '/api/login', { email: 'tech@x.com', password: 'password123' });
  assert.equal((await call('GET', `/api/daily?month=${month}`)).status, 403);
  assert.equal((await call('GET', '/api/reports')).status, 403);
  await call('POST', '/api/login', { email: 'o@x.com', password: 'password123' });
  assert.equal((await call('GET', `/api/daily?month=${month}`)).status, 200);
  assert.equal((await call('GET', '/api/reports')).status, 200);
  // The month sheet scrolls in its own box with the header row pinned, so
  // the column names stay visible 31 rows down (and across, horizontally).
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.css'), 'utf8');
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.match(js, /table-wrap daily-wrap"><table class="daily-table">/);
  assert.match(css, /\.daily-wrap\s*\{[^}]*overflow:\s*auto/);
  assert.match(css, /\.daily-table th\s*\{[^}]*position:\s*sticky;[^}]*top:\s*0;[^}]*background:\s*var\(--panel\)/);
  // Owner's column order: headline numbers first, sale-type split, then
  // the debit/credit/fees detail far right; each group tinted.
  assert.match(js, /dc-cash">Cash<\/th><th class="right dc-card">Card<\/th><th class="right dc-total">Total<\/th><th class="right dc-tprofit">Total profit<\/th><th class="right dc-repair">Repair<\/th>/);
  assert.match(js, /dc-recharge">Recharge profit<\/th><th class="right dc-detail">Debit<\/th><th class="right dc-detail">Credit<\/th>/);
  assert.match(css, /\.daily-table \.dc-cash \{ --tint:/);
  assert.match(css, /\.daily-table td\[class\*="dc-"\] \{ background: color-mix/);
  // $300+ profit day: Total and Total profit green, under red, those two
  // cells only; future/no-sale days and the month row stay neutral.
  assert.match(js, /x\.total_profit >= 300 \? ' dc-good' : ' dc-bad'/);
  assert.match(js, /dc-total\$\{verdict\(x, day\)\}/);
  assert.match(css, /\.daily-table tr td\.dc-good \{ background: color-mix\(in srgb, #2f9e44/);
  assert.match(css, /\.daily-table tr td\.dc-bad \{ background: color-mix\(in srgb, #e03131/);
});

test('a device serial can be corrected until the unit is sold', async () => {
  const mk = async (body) => (await call('POST', '/api/items', body)).body;
  const dev = await mk({ name: 'Correction phone', category: 'Phones', kind: 'device', brand: 'Samsung', model: 'Galaxy A14 5G', grade: 'C', serial: '902A106241411,350545461622235', price: 200, cost: 107.61 });
  assert.equal(dev.serials.length, 1);
  const sid = dev.serials[0].id;
  // The two numbers typed into the one field become the IMEI alone.
  const fixed = await call('PUT', `/api/items/${dev.id}/serials/${sid}`, { serial: '350545461622235' });
  assert.equal(fixed.status, 200, JSON.stringify(fixed.body));
  assert.equal(fixed.body.serials[0].serial, '350545461622235');
  // A serial that already belongs to another item is refused.
  await mk({ name: 'Other phone', category: 'Phones', kind: 'device', brand: 'Samsung', model: 'Galaxy A14 5G', grade: 'C', serial: '354519747526094', price: 200, cost: 107.61 });
  const clash = await call('PUT', `/api/items/${dev.id}/serials/${sid}`, { serial: '354519747526094' });
  assert.equal(clash.status, 400);
  // Once the unit is sold, its serial is history and cannot change.
  await call('POST', '/api/invoices', { lines: [{ item_id: dev.id, qty: 1 }] });
  const sold = await call('PUT', `/api/items/${dev.id}/serials/${sid}`, { serial: '350000000000000' });
  assert.equal(sold.status, 400);
});

test('repair receipts show the estimate as + tx (owner, 2026-12-31)', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const hits = js.match(/Estimation :<\/b> \$\{money\(t\.estimate\)\} \+ tx/g) || [];
  assert.equal(hits.length, 2, 'both the 80 mm and the A4 repair receipt must print the estimate with + tx');
});
