'use strict';
// Editable ticket estimate (lot 18, 2026-12-13). Malek: "when I create
// a ticket I put the estimate and I can't change it afterwards." The
// estimate was only editable inside the "Edit device" modal and only
// displayed while the ticket had no parts or labor, so in practice it
// looked locked. The ticket page now always shows the estimate in the
// Parts & labor card as an inline field saved on change (read-only
// once invoiced). This test fails without the change: the inline
// estimate field does not exist in app.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-estimate-test-'));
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
      await new Promise((r) => setTimeout(r, 250));
    }
  } else {
    server = app.listen(0); await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}`;
  }
  await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
});
test.after(() => server?.close());

test('estimate can be changed after ticket creation', async () => {
  const cust = await call('POST', '/api/customers', { first_name: 'Estimate', phone: '514-555-0100' });
  const t = await call('POST', '/api/tickets', { customer_id: cust.body.id, brand: 'Apple', model: 'iPhone 13', issue: 'Screen', estimate: 149.99 });
  assert.equal(t.status, 200);
  assert.equal(t.body.estimate, 149.99);
  const upd = await call('PUT', `/api/tickets/${t.body.id}`, { estimate: 179.99 });
  assert.equal(upd.status, 200);
  const got = await call('GET', `/api/tickets/${t.body.id}`);
  assert.equal(got.body.estimate, 179.99);
});

test('ticket page shows an inline estimate field', () => {
  const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.ok(appJs.includes('id="est"'), 'inline estimate input in app.js');
  assert.ok(appJs.includes("PUT('/tickets/' + t.id, { estimate:"), 'estimate saved on change');
});
