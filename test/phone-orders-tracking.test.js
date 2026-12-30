'use strict';
// Confirming a phone order's real tracking number (owner, 2026-12-30):
// a multi-parcel order starts with every parcel number stacked on
// every row, because the seller never says which phone is in which
// parcel. When a parcel arrives, the owner clicks ✓ next to the
// right number on that unit's row (the number itself stays a link to
// the carrier). The row keeps only that number, and the same number
// comes off every other row of the same order. Admin only, like the
// rest of the page. These tests fail without the change: there is
// no /confirm-tracking route and no ✓ button in the page.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-phone-orders-tracking-test-'));
const app = process.env.TEST_URL ? null : require('../server');

let base; let server; let cookie = '';
const EMAIL = 'o@x.com'; const PASSWORD = 'password123';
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

const uniq = Date.now().toString(36);
const ORD = `BB-T-${uniq}`;
const ORD2 = `BB-U-${uniq}`;
const PINS = '520999209783,520999209809,520999209817';
const setup = async () => {
  let r = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  if (r.status !== 200) r = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
};
const asUser = async (email) => { await call('POST', '/api/login', { email, password: PASSWORD }); };
const asAdmin = () => asUser(EMAIL);
const listRows = async () => (await call('GET', '/api/phone-orders')).body;

test('confirm-tracking: the row keeps only its number, the order’s other rows lose it, other orders are untouched', async () => {
  await setup();
  const rows = [
    { source: 'bestbuy', order_ref: ORD, category: 'phone', model: 'Galaxy S24', storage: '128 Go', color: 'Noir', purchase_date: '2026-12-23', tracking: PINS, price_before_tax: 332.50 },
    { source: 'bestbuy', order_ref: ORD, category: 'phone', model: 'Galaxy S23', storage: '128 Go', color: 'Crème', purchase_date: '2026-12-23', tracking: PINS, price_before_tax: 274.99 },
    { source: 'bestbuy', order_ref: ORD, category: 'phone', model: 'Galaxy S23 FE', storage: '128 Go', color: 'Graphite', purchase_date: '2026-12-23', tracking: PINS, price_before_tax: 249.99 },
    { source: 'bestbuy', order_ref: ORD2, category: 'phone', model: 'Galaxy S24', storage: '256 Go', color: 'Gris', purchase_date: '2026-12-23', tracking: '520999209809,520999209825', price_before_tax: 350 },
  ];
  const imp = await call('POST', '/api/phone-orders/import', { rows });
  assert.equal(imp.status, 200, JSON.stringify(imp.body));
  assert.equal(imp.body.inserted, 4);

  const before = await listRows();
  const s24 = before.find((o) => o.order_ref === ORD && o.model === 'Galaxy S24');
  assert.ok(s24, 'S24 row listed');

  const r = await call('POST', `/api/phone-orders/${s24.id}/confirm-tracking`, { tracking: '520999209809' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.tracking, '520999209809');

  const after = await listRows();
  const byModel = (m) => after.find((o) => o.order_ref === ORD && o.model === m);
  assert.equal(byModel('Galaxy S24').tracking, '520999209809');
  assert.equal(byModel('Galaxy S23').tracking, '520999209783,520999209817');
  assert.equal(byModel('Galaxy S23 FE').tracking, '520999209783,520999209817');
  // A different order that happens to list the same number keeps it.
  const other = after.find((o) => o.order_ref === ORD2);
  assert.equal(other.tracking, '520999209809,520999209825');
});

test('confirm-tracking: a number that is not on the row is refused, and nothing changes', async () => {
  await asAdmin();
  const rowsNow = await listRows();
  const s23 = rowsNow.find((o) => o.order_ref === ORD && o.model === 'Galaxy S23');
  const r = await call('POST', `/api/phone-orders/${s23.id}/confirm-tracking`, { tracking: '520999209999' });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  const after = await listRows();
  assert.equal(after.find((o) => o.id === s23.id).tracking, '520999209783,520999209817');
});

test('confirm-tracking: confirming the last remaining number is a no-op that still succeeds', async () => {
  await asAdmin();
  const rowsNow = await listRows();
  const s24 = rowsNow.find((o) => o.order_ref === ORD && o.model === 'Galaxy S24');
  const r = await call('POST', `/api/phone-orders/${s24.id}/confirm-tracking`, { tracking: '520999209809' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.tracking, '520999209809');
});

test('confirm-tracking: a manager is refused (admin only, like the page)', async () => {
  await asAdmin();
  await call('POST', '/api/users', { name: 'PO Mgr', email: `potmgr-${uniq}@x.com`, password: PASSWORD, role: 'manager' });
  const rowsNow = await listRows();
  const s23 = rowsNow.find((o) => o.order_ref === ORD && o.model === 'Galaxy S23');
  await asUser(`potmgr-${uniq}@x.com`);
  const r = await call('POST', `/api/phone-orders/${s23.id}/confirm-tracking`, { tracking: '520999209783' });
  assert.equal(r.status, 403, JSON.stringify(r.body));
  await asAdmin();
  const after = await listRows();
  assert.equal(after.find((o) => o.id === s23.id).tracking, '520999209783,520999209817');
});

test('the Phone Orders page renders a ✓ pick button next to each candidate number', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.match(js, /data-picktrack=/);
  assert.match(js, /confirm-tracking/);
  // The number itself stays a carrier link.
  assert.match(js, /purolator\.com\/en\/shipping\/tracker\?pins=/);
});
