'use strict';
// Phone Orders supplier codes (owner, 2026-12-30): the screens never
// name where the shop buys — every source shows as a code (BB, TOC,
// TOH, TR2, MS, Autres), on the Phone Orders page and on the item a
// stock-in creates (its supplier field is staff-visible in
// Inventory). His Best Buy orders split between two marketplace
// sellers, so Tech Outlet Center (TOC) and Tech Outlet Hub (TOH)
// are sources of their own beside the platform's, MobileSentrix
// (MS) joins them, and "autre" takes any future supplier without
// another code change. An order first filed under the platform can
// be reclassed to its seller in one manager-level call. These tests
// fail without the change: the import refuses the new sources and
// there is no reclass route.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-phone-orders-sources-test-'));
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
const setup = async () => {
  let r = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  if (r.status !== 200) r = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
};
const asUser = async (email) => { await call('POST', '/api/login', { email, password: PASSWORD }); };
const asAdmin = () => asUser(EMAIL);
const listRows = async () => (await call('GET', '/api/phone-orders')).body;

test('import accepts the new sources — mobilesentrix, toc, toh, autre — and still refuses an unknown one', async () => {
  await setup();
  const mk = (source, ref) => ({ source, order_ref: ref, category: 'phone', model: 'Galaxy A14 5G', storage: '64 Go', color: 'Black', purchase_date: '2026-12-20', price_before_tax: 107.61 });
  for (const [source, ref] of [['mobilesentrix', `MS-${uniq}`], ['toc', `TOC-${uniq}`], ['toh', `TOH-${uniq}`], ['autre', `AU-${uniq}`]]) {
    const r = await call('POST', '/api/phone-orders/import', { rows: [mk(source, ref)] });
    assert.equal(r.status, 200, `${source}: ${JSON.stringify(r.body)}`);
    assert.equal(r.body.inserted, 1, source);
  }
  const bad = await call('POST', '/api/phone-orders/import', { rows: [mk('walmart', `WM-${uniq}`)] });
  assert.equal(bad.status, 400, JSON.stringify(bad.body));
});

test('reclass-source moves every row of an order to its real seller, and reports a wrong source', async () => {
  await asAdmin();
  const ORD = `BB-R-${uniq}`;
  const rows = [
    { source: 'bestbuy', order_ref: ORD, category: 'phone', model: 'Galaxy S24', storage: '128 Go', color: 'Noir', purchase_date: '2026-12-23', price_before_tax: 332.50, units: 2 },
    { source: 'bestbuy', order_ref: ORD, category: 'phone', model: 'Galaxy S23 FE', storage: '128 Go', color: 'Graphite', purchase_date: '2026-12-23', price_before_tax: 249.99 },
  ];
  const imp = await call('POST', '/api/phone-orders/import', { rows });
  assert.equal(imp.body.inserted, 3);

  const wrong = await call('POST', '/api/phone-orders/reclass-source', { order_ref: ORD, from_source: '2ndturn', to_source: 'toh' });
  assert.equal(wrong.status, 400, JSON.stringify(wrong.body));

  const r = await call('POST', '/api/phone-orders/reclass-source', { order_ref: ORD, from_source: 'bestbuy', to_source: 'toh' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.updated, 3);
  const after = await listRows();
  assert.equal(after.filter((o) => o.order_ref === ORD).every((o) => o.source === 'toh'), true, 'every row of the order moved');

  const again = await call('POST', '/api/phone-orders/reclass-source', { order_ref: ORD, from_source: 'bestbuy', to_source: 'toc' });
  assert.equal(again.status, 400, 'nothing left under the old source');
});

test('reclass-source: a manager may reclass (the assistant files through its key), a tech may not', async () => {
  await asAdmin();
  const ORD = `BB-M-${uniq}`;
  await call('POST', '/api/phone-orders/import', { rows: [{ source: 'bestbuy', order_ref: ORD, category: 'phone', model: 'Pixel 7', storage: '128 Go', color: 'Citronnelle', purchase_date: '2026-12-18', price_before_tax: 194.99 }] });
  await call('POST', '/api/users', { name: 'Src Mgr', email: `srcmgr-${uniq}@x.com`, password: PASSWORD, role: 'manager' });
  await call('POST', '/api/users', { name: 'Src Tech', email: `srctech-${uniq}@x.com`, password: PASSWORD, role: 'tech' });
  await asUser(`srctech-${uniq}@x.com`);
  const techTry = await call('POST', '/api/phone-orders/reclass-source', { order_ref: ORD, from_source: 'bestbuy', to_source: 'toc' });
  assert.equal(techTry.status, 403, JSON.stringify(techTry.body));
  await asUser(`srcmgr-${uniq}@x.com`);
  const mgrTry = await call('POST', '/api/phone-orders/reclass-source', { order_ref: ORD, from_source: 'bestbuy', to_source: 'toc' });
  assert.equal(mgrTry.status, 200, JSON.stringify(mgrTry.body));
  assert.equal(mgrTry.body.updated, 1);
  await asAdmin();
});

test('a unit stocked in from a coded source carries the code as its supplier, never the name', async () => {
  await asAdmin();
  const rowsNow = await listRows();
  const ms = rowsNow.find((o) => o.order_ref === `MS-${uniq}`);
  assert.ok(ms, 'MobileSentrix row listed');
  const r = await call('POST', `/api/phone-orders/${ms.id}/add-to-stock`, { imei: '354519747526094', battery_pct: 91, grade: 'C', price: 200 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const item = (await call('GET', `/api/items/${r.body.item.id}`)).body;
  assert.equal(item.supplier, 'MS', 'the staff-visible supplier is the code');
});

test('the screens show codes: the page label map and the service label map agree', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.match(js, /PO_SOURCE_LABELS = \{ bestbuy: 'BB', toc: 'TOC', toh: 'TOH', '2ndturn': 'TR2', mobilesentrix: 'MS', autre: 'Autres' \}/);
  assert.ok(js.includes('${poSourceLabel(o.source)} · Order'), 'the row prints the code');
  assert.ok(!js.includes("o.source === 'bestbuy' ? 'Best Buy' : '2nd Turn'"), 'no name-printing ternary left on the page');
  const svc = fs.readFileSync(path.join(__dirname, '..', 'src', 'services.js'), 'utf8');
  assert.match(svc, /PHONE_ORDER_SOURCE_LABELS = \{ bestbuy: 'BB', toc: 'TOC', toh: 'TOH', '2ndturn': 'TR2', mobilesentrix: 'MS', autre: 'Autres' \}/);
  assert.ok(!svc.includes("row.source === 'bestbuy' ? 'Best Buy' : '2nd Turn'"), 'stock-in no longer stamps the name');
});
