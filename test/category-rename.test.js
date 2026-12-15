'use strict';
// Category cleanup (2026-12-15): the Point of Sale categories were renamed
// to one clean English set — 'Devices' → 'Phones', 'PARTS' → 'Parts',
// 'Tempered glass' → 'Tempered Glass', 'Accessoires' → 'Accessories',
// 'Carte de recharge' → 'Recharge', and later the same evening 'Recharge'
// → 'Lucky/Chatr' (the only two top-ups the shop sells). Two things must hold:
//  1. A device created without an explicit category files under 'Phones'
//     (saveItem used to default to 'Devices').
//  2. The Daily table keeps classifying sales into the same buckets
//     (Phones / Recharge / Accessories / Repair) whether the sold item
//     carries the NEW category name or the OLD one still sitting on
//     pre-rename invoices — the rename must not move a single dollar
//     between the owner's columns.
// These tests fail without the change: a new device lands in 'Devices',
// and a line whose item is categorized 'Phones' (kind not 'device')
// falls through to Accessories.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-catrename-test-'));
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
  if (app) {
    server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`;
    const s = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
    assert.equal(s.status, 200, JSON.stringify(s.body));
  } else {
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
  }
  const l = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(l.status, 200, JSON.stringify(l.body));
});
test.after(() => server?.close());

const RUN = String(Math.floor(Math.random() * 1e6)).padStart(6, '0');
const SERIAL = `357${RUN}${String(Math.floor(Math.random() * 1e6)).padStart(6, '0')}`; // 15 digits

test('new device without a category files under Phones, not Devices', async () => {
  const r = await call('POST', '/api/items', {
    kind: 'device', brand: 'Apple', model: 'iPhone 12', serial: SERIAL,
    battery_pct: 88, grade: 'B', color: 'Noir', storage: '128 Go', price: 300, cost: 200,
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.category, 'Phones');
  assert.equal(r.body.subcategory, 'Apple');
});

test('daily buckets: new and legacy category names land in the same columns', async () => {
  // A quiet month five months back, so no other test's sales land in it.
  const now = new Date(); const baseDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 12));
  const month = baseDate.toISOString().slice(0, 7); const day = `${month}-12`;
  const mk = async (body) => {
    const r = await call('POST', '/api/items', body);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body;
  };
  // New names (post-rename inventory).
  const phoneNewCat = await mk({ name: 'CatRename phone (new cat)', category: 'Phones', kind: 'product', price: 100, cost: 50, stock: 5, taxable: 0 });
  const topupNew = await mk({ name: 'CatRename topup new', category: 'Recharge', kind: 'service', price: 25, cost: 24, taxable: 0 });
  const topupCarrier = await mk({ name: 'CatRename topup carriers', category: 'Lucky/Chatr', kind: 'service', price: 25, cost: 24, taxable: 0 });
  const partNew = await mk({ name: 'CatRename part new', category: 'Parts', kind: 'part', price: 80, cost: 30, stock: 5, taxable: 0 });
  const glassNew = await mk({ name: 'CatRename glass new', category: 'Tempered Glass', subcategory: 'Apple', kind: 'product', price: 20, cost: 5, stock: 5, taxable: 0 });
  const accNew = await mk({ name: 'CatRename accessory new', category: 'Accessories', subcategory: 'Audio', kind: 'product', price: 15, cost: 6, stock: 5, taxable: 0 });
  // Legacy names (what pre-rename items and invoices still carry).
  const phoneLegacyCat = await mk({ name: 'CatRename phone (legacy cat)', category: 'Devices', kind: 'product', price: 100, cost: 50, stock: 5, taxable: 0 });
  const topupLegacy = await mk({ name: 'CatRename topup legacy', category: 'Carte de recharge', kind: 'service', price: 25, cost: 24, taxable: 0 });
  const partLegacy = await mk({ name: 'CatRename part legacy', category: 'PARTS', kind: 'part', price: 80, cost: 30, stock: 5, taxable: 0 });

  const total = 100 + 25 + 25 + 80 + 20 + 15 + 100 + 25 + 80; // 470
  const inv = (await call('POST', '/api/invoices', {
    date: day,
    lines: [phoneNewCat, topupNew, topupCarrier, partNew, glassNew, accNew, phoneLegacyCat, topupLegacy, partLegacy].map((i) => ({ item_id: i.id, qty: 1 })),
    payments: [{ method: 'cash', amount: total }],
  })).body;
  assert.equal(inv.total, total, JSON.stringify(inv));

  const r = await call('GET', `/api/daily?month=${month}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const row = r.body.days.find((x) => x.date === day);
  assert.ok(row, `no daily row for ${day}`);
  // Phones: the 'Phones' line + the legacy 'Devices' line.
  assert.equal(row.phones, 200);
  assert.equal(row.phones_profit, 100); // 200 - (50 + 50)
  // Recharge: 'Lucky/Chatr' + 'Recharge' + legacy 'Carte de recharge'.
  assert.equal(row.recharge, 75);
  assert.equal(row.recharge_profit, 3); // 75 - (24 + 24 + 24)
  // Accessories: Parts + Tempered Glass + Accessories, new and legacy.
  assert.equal(row.accessories, 195); // 80 + 20 + 15 + 80
  assert.equal(row.accessories_profit, 124); // 195 - (30 + 5 + 6 + 30)
  assert.equal(row.repair, 0);
  assert.equal(row.total, total);
});
