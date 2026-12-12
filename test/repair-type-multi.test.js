'use strict';
// Multi-select repair type (2026-12-11): a ticket can carry two repair
// types at once (screen + battery). They are stored as a JSON array in
// the existing repair_type text column; legacy single values (plain
// text, e.g. the 2,220+ imported tickets) still parse as one type.
// The API exposes repair_types (array) plus repair_type (joined string
// for older readers). "Profit by repair type" splits a multi-type
// job's revenue/cost/profit evenly between its types so the rows
// reconcile to the job total instead of double-counting it; jobs
// counts 1 for each type the job involved. Only configured repair
// types are accepted on create; a type already stored on a ticket
// (legacy, since removed from Settings) can be kept on edit.
// This test fails without the change: repair_types is dropped on
// create (String(array) garbage or ''), unknown types are accepted,
// and the report groups the whole job under one combined label.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-repairtype-test-'));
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
  if (!app) {
    base = process.env.TEST_URL.replace(/\/$/, '');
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
    const l = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
    assert.equal(l.status, 200, JSON.stringify(l.body));
    return;
  }
  server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`;
  const s = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  assert.equal(s.status, 200, JSON.stringify(s.body));
  const l = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(l.status, 200, JSON.stringify(l.body));
});
test.after(() => server?.close());

// Unique type names for this run: the Cloudflare instance is shared and
// its data survives between runs, and the report assertions must not
// see other runs' jobs. They are appended to the configured list (not
// replacing it) so parallel test files keep their own types.
const RUN = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
const SCREEN = `Screen ${RUN}`;
const BATTERY = `Battery ${RUN}`;
const LEGACY = `Legacy ${RUN}`;

test('ticket carries two repair types; report splits the job evenly and reconciles', async () => {
  const settings = (await call('GET', '/api/settings')).body;
  const configured = [...new Set([...(settings.repair_types || []), SCREEN, BATTERY, LEGACY])];
  let r = await call('PUT', '/api/settings', { repair_types: configured });
  assert.equal(r.status, 200, JSON.stringify(r.body));

  const cust = (await call('POST', '/api/customers', { first_name: `Multi ${RUN}` })).body;
  const part = (await call('POST', '/api/items', { name: `Part ${RUN}`, cost: 40, price: 100, stock: 5 })).body;

  // Create with two types (array form, as the checkboxes send).
  r = await call('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 13', issue: 'screen and battery', repair_types: [SCREEN, BATTERY, SCREEN] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const tk = r.body;
  assert.deepEqual(tk.repair_types, [SCREEN, BATTERY], 'both types stored, duplicates dropped');
  assert.equal(tk.repair_type, `${SCREEN}, ${BATTERY}`, 'joined string for older readers');

  // Round-trip through GET and the ticket list/search.
  const got = (await call('GET', `/api/tickets/${tk.id}`)).body;
  assert.deepEqual(got.repair_types, [SCREEN, BATTERY]);
  const listed = (await call('GET', `/api/tickets?q=${encodeURIComponent(BATTERY)}`)).body;
  const row = listed.find((x) => x.id === tk.id);
  assert.ok(row, 'ticket search finds the second repair type');
  assert.deepEqual(row.repair_types, [SCREEN, BATTERY]);

  // Edit down to one type, then back to two (legacy string form too).
  r = await call('PUT', `/api/tickets/${tk.id}`, { repair_types: [BATTERY] });
  assert.deepEqual(r.body.repair_types, [BATTERY]);
  r = await call('PUT', `/api/tickets/${tk.id}`, { repair_type: SCREEN });
  assert.deepEqual(r.body.repair_types, [SCREEN], 'single string still accepted');
  r = await call('PUT', `/api/tickets/${tk.id}`, { repair_types: [SCREEN, BATTERY] });
  assert.deepEqual(r.body.repair_types, [SCREEN, BATTERY]);

  // Unknown types are refused; empty selection stays allowed.
  r = await call('POST', '/api/tickets', { customer_id: cust.id, issue: 'x', repair_types: [`Nope ${RUN}`] });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  r = await call('PUT', `/api/tickets/${tk.id}`, { repair_types: [SCREEN, `Nope ${RUN}`] });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  r = await call('POST', '/api/tickets', { customer_id: cust.id, issue: 'no type' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.repair_types, []);
  assert.equal(r.body.repair_type, '');

  // Invoice the two-type job: revenue 150 (part 100 + labor 50), cost 40.
  await call('POST', `/api/tickets/${tk.id}/items`, { item_id: part.id });
  await call('POST', `/api/tickets/${tk.id}/items`, { description: 'Labor', unit_price: 50 });
  const inv = (await call('POST', `/api/tickets/${tk.id}/invoice`)).body;
  assert.equal(inv.subtotal, 150);

  const rep = (await call('GET', '/api/reports')).body;
  const sRow = rep.by_repair_type.find((x) => x.repair_type === SCREEN);
  const bRow = rep.by_repair_type.find((x) => x.repair_type === BATTERY);
  assert.ok(sRow && bRow, `both types in report: ${JSON.stringify(rep.by_repair_type)}`);
  for (const row2 of [sRow, bRow]) {
    assert.equal(row2.jobs, 1, 'job counts once for each type it involved');
    assert.equal(row2.revenue, 75, 'revenue split evenly');
    assert.equal(row2.cost, 20, 'parts cost split evenly');
    assert.equal(row2.profit, 55, 'profit split evenly');
  }
  assert.equal(sRow.profit + bRow.profit, 110, 'rows reconcile to the job profit, no double count');
  assert.equal(sRow.revenue + bRow.revenue, 150, 'rows reconcile to the job revenue');

  // Legacy value: stored while configured, then removed from Settings.
  // It must still display, be keepable on edit, but not be creatable.
  r = await call('POST', '/api/tickets', { customer_id: cust.id, issue: 'old job', repair_type: LEGACY });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const legacyTk = r.body;
  assert.deepEqual(legacyTk.repair_types, [LEGACY]);
  const without = configured.filter((x) => x !== LEGACY);
  r = await call('PUT', '/api/settings', { repair_types: without });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const legacyGot = (await call('GET', `/api/tickets/${legacyTk.id}`)).body;
  assert.deepEqual(legacyGot.repair_types, [LEGACY], 'legacy type still displays');
  r = await call('PUT', `/api/tickets/${legacyTk.id}`, { repair_types: [LEGACY, SCREEN] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.repair_types, [LEGACY, SCREEN], 'legacy type keepable alongside a configured one');
  r = await call('POST', '/api/tickets', { customer_id: cust.id, issue: 'new old', repair_types: [LEGACY] });
  assert.equal(r.status, 400, 'removed type cannot be put on a new ticket');
});
