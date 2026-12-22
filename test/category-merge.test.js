'use strict';
// Category merge (owner, 2026-12-15): 'Cases' and 'Tempered Glass' are
// one category now — 'Case/Temper' — because at the till they are the
// same pick (brand, then model, short-form models). Three things must
// hold:
//  1. An item CREATED under either old name (any case) is filed under
//     'Case/Temper', so the split categories can never grow back; an
//     item created under 'Case/Temper' keeps it.
//  2. Inside the merged context the alias is the only rewrite left
//     (the spelling guard was removed 2026-12-21): a subcategory or
//     model typed with a different case under an old category name is
//     filed under 'Case/Temper' but keeps its submitted spelling.
//  3. The Daily table does not move: a 'Case/Temper' sale lands in
//     Accessories, exactly where 'Cases' and 'Tempered Glass' landed.
// These tests fail without the change: creations keep 'Cases' /
// 'Tempered Glass' as their own categories.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-catmerge-test-'));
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

test('creation under an old name files under Case/Temper', async () => {
  const mk = async (body) => {
    const r = await call('POST', '/api/items', body);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body;
  };
  const fromCases = await mk({ name: 'Merge case', category: 'Cases', subcategory: 'Apple', kind: 'product', price: 20, stock: 3 });
  assert.equal(fromCases.category, 'Case/Temper');
  const fromGlass = await mk({ name: 'Merge glass', category: 'Tempered Glass', subcategory: 'Apple', kind: 'product', price: 15, stock: 3 });
  assert.equal(fromGlass.category, 'Case/Temper');
  const lower = await mk({ name: 'Merge glass lower', category: 'tempered glass', subcategory: 'Apple', kind: 'product', price: 15, stock: 3 });
  assert.equal(lower.category, 'Case/Temper');
  const direct = await mk({ name: 'Merge direct', category: 'Case/Temper', subcategory: 'Apple', kind: 'product', price: 18, stock: 3 });
  assert.equal(direct.category, 'Case/Temper');
  // The stored values agree when read back, not just on the response.
  const again = (await call('GET', `/api/items/${fromCases.id}`)).body;
  assert.equal(again.category, 'Case/Temper');
  // An unrelated category is untouched by the alias.
  const other = await mk({ name: 'Merge cable', category: 'Accessories', subcategory: 'Cables', kind: 'product', price: 10, stock: 3 });
  assert.equal(other.category, 'Accessories');
});

test('inside the merged context only the alias rewrites: spellings are stored as submitted', async () => {
  const mk = async (body) => {
    const r = await call('POST', '/api/items', body);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body;
  };
  const first = await mk({ name: 'Merge S24 glass', category: 'Case/Temper', subcategory: 'Samsung', model: 's24', kind: 'product', price: 15, stock: 3 });
  assert.equal(first.model, 's24'); // kept as typed
  // Created under the OLD category name, with case variants of the
  // subcategory and model: the alias files it under 'Case/Temper',
  // and the other two values are stored exactly as submitted — no
  // spelling guard reuses the ones already living there.
  const variant = await mk({ name: 'Merge S24 case', category: 'Cases', subcategory: 'SAMSUNG', model: 'S24', kind: 'product', price: 20, stock: 3 });
  assert.equal(variant.category, 'Case/Temper');
  assert.equal(variant.subcategory, 'SAMSUNG');
  assert.equal(variant.model, 'S24');
});

test('daily buckets: Case/Temper sales land in Accessories, like the old two', async () => {
  // A quiet month five months back, so no other test's sales land in it.
  const now = new Date(); const baseDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 18));
  const month = baseDate.toISOString().slice(0, 7); const day = `${month}-18`;
  const mk = async (body) => {
    const r = await call('POST', '/api/items', body);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body;
  };
  const merged = await mk({ name: 'Merge daily merged', category: 'Case/Temper', subcategory: 'Apple', kind: 'product', price: 30, cost: 10, stock: 5, taxable: 0 });
  const viaOld = await mk({ name: 'Merge daily via old name', category: 'Cases', subcategory: 'Apple', kind: 'product', price: 20, cost: 5, stock: 5, taxable: 0 });
  assert.equal(viaOld.category, 'Case/Temper');
  const inv = (await call('POST', '/api/invoices', {
    date: day,
    lines: [merged, viaOld].map((i) => ({ item_id: i.id, qty: 1 })),
    payments: [{ method: 'cash', amount: 50 }],
  })).body;
  assert.equal(inv.total, 50, JSON.stringify(inv));
  const r = await call('GET', `/api/daily?month=${month}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const row = r.body.days.find((x) => x.date === day);
  assert.ok(row, `no daily row for ${day}`);
  assert.equal(row.accessories, 50);
  assert.equal(row.accessories_profit, 35); // 50 - (10 + 5)
  assert.equal(row.phones, 0);
  assert.equal(row.recharge, 0);
  assert.equal(row.repair, 0);
});
