'use strict';
// Word-by-word item search (Malek, 2026-12-17). The Inventory search
// used to match the typed phrase as one block: "lcd 15" found nothing
// because the item is named "Écran LCD iPhone 15" — the words are not
// adjacent. Now every typed word must appear somewhere in the item's
// descriptive fields (name, brand, model, color, storage), in any
// order, partial words included ("temper" finds "Tempered"). Category
// and SKU digits stay out of the word matching, so "temper 15" does
// not pull in every Case/Temper case or an item whose random SKU
// happens to contain "15". The old whole-phrase match stays as an
// alternative, so anything findable before is still findable (full
// SKUs, barcodes, serials included). These tests fail without the
// change: the token queries below return nothing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-tokensearch-test-'));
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

const RUN = Date.now().toString(36);
let screen; let glass15; let caseA15; let glassXR;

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
  } else {
    await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
    base = `http://127.0.0.1:${server.address().port}`;
    const s = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
    if (s.status !== 200) await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  }
  const mk = async (body) => {
    const r = await call('POST', '/api/items', body);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body;
  };
  screen = await mk({ kind: 'part', name: `Écran LCD iPhone 15 ${RUN}`, price: 100, stock: 2 });
  glass15 = await mk({ kind: 'product', category: 'Case/Temper', name: `iPhone 15/15 pro 16/ Tempered Glass ${RUN}`, price: 20, stock: 13 });
  caseA15 = await mk({ kind: 'product', category: 'Case/Temper', model: 'A15', name: `Case A15 ${RUN}`, price: 15, stock: 2 });
  glassXR = await mk({ kind: 'product', category: 'Case/Temper', model: '11,XR', sku: `TOK${RUN}15ZZ`, name: `iPhone XR/11 Tempered Glass ${RUN}`, price: 20, stock: 14 });
});

test.after(async () => { if (server) await new Promise((r) => server.close(r)); });

const names = async (q) => (await call('GET', '/api/items?limit=5000&q=' + encodeURIComponent(q))).body.map((i) => i.id);

test('"lcd 15" finds the screen whose name has other words in between', async () => {
  assert.ok((await names('lcd 15')).includes(screen.id), 'non-adjacent words match');
  assert.ok((await names('15 lcd')).includes(screen.id), 'word order does not matter');
});

test('"temper 15" finds the 15 tempered glass by a partial word', async () => {
  const hits = await names('temper 15');
  assert.ok(hits.includes(glass15.id), 'partial "temper" matches "Tempered"');
  assert.ok(!hits.includes(caseA15.id), 'a case in the Case/Temper category is not pulled in by its category');
  assert.ok(!hits.includes(glassXR.id), 'an item whose SKU digits contain "15" is not pulled in');
});

test('the old searches still work: whole phrase, single word, full SKU', async () => {
  assert.ok((await names('LCD iPhone 15')).includes(screen.id), 'whole phrase still matches');
  assert.ok((await names('Tempered')).includes(glassXR.id), 'single word still matches');
  assert.ok((await names(`TOK${RUN}15ZZ`)).includes(glassXR.id), 'a full SKU still finds its item');
});
