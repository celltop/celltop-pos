'use strict';
// POS category cards + shop logo (owner-validated design, 2026-12-15):
// level 1 of the Point of Sale is a grid of visual cards (line icon,
// name, item count) with a breadcrumb over the three levels; level 2
// shows the official brand logos in gray — the same SVG files the
// shop's website selector uses — on brand cards, with a clean text
// fallback for a brand that has no logo; level 3 models are pills.
// The selected state is the Apple blue #0071e3. The sidebar carries
// the shop's official logo (an optimized WebP of the website header
// logo, well under 50 KB — never the 1.26 MB source PNG). Parts items
// are excluded from the till, but the repair-ticket flow must still
// find and attach them: the last test proves that over HTTP.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.css'), 'utf8');
const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
const posJs = js.slice(js.indexOf('async function pagePOS'), js.indexOf('// ------------------------------------------------------------------ invoices'));

test('level 1: category cards with house line icons, Lucky/Chatr on the SIM icon', () => {
  assert.match(posJs, /class="pos-cats" id="cats"/);
  assert.match(posJs, /const CAT_ICONS = \{/);
  // One icon per cleaned category, the top-ups on the SIM icon. Cases
  // and Tempered Glass merged into 'Case/Temper' (owner, 2026-12-15):
  // the merged card carries its own case + glass icon, first in order.
  for (const key of ["'Case/Temper':", "Cases:", "'Tempered Glass':", "Accessories:", "Phones:", "'Lucky/Chatr':", "Services:"]) {
    assert.ok(posJs.includes(key), `CAT_ICONS missing ${key}`);
  }
  assert.ok(posJs.indexOf("'Case/Temper'") < posJs.indexOf('Accessories:'), 'Case/Temper leads the category order');
  assert.match(posJs, /const catIcon = \(c\) => CAT_ICONS\[c\] \|\|/); // fallback icon for a later category
  // No external image anywhere in the picker: icons are inline SVG.
  assert.ok(!/pos-cat-icon[^;]*<img/.test(posJs), 'category icons must be inline SVG, not images');
});

test('level 1: no "All" card — the level starts straight at the categories', () => {
  // Owner, 2026-12-15: the All card ("All · 116 items") was never
  // clicked, so it is gone. The cards render from the category list
  // alone, with no empty-string entry and no 'All' name fallback; the
  // search box (rendered above the cards) still covers everything.
  assert.ok(!posJs.includes("['', ...categories]"), 'no empty-string entry in the category cards');
  assert.match(posJs, /\$\{categories\.map\(\(c\) => `<button class="pos-cat-card/);
  assert.ok(!posJs.includes("c ? esc(c) : 'All'"), 'no All fallback on the category card name');
  assert.ok(!/data-cat=""/.test(posJs), 'no card carries the empty category');
  // The levels below keep their own "All" (only level 1 lost it).
  assert.ok(posJs.includes("['', ...subs]"), 'subcategory All is untouched');
  assert.ok(posJs.includes("[['', 'All'], ...families"), 'family All is untouched');
  assert.ok(posJs.includes("['', ...variants]"), 'variant All is untouched');
});

test('level 1/2/3: breadcrumb, brand cards with the official gray logos, model pills', () => {
  assert.match(posJs, /class="pos-crumbs" id="crumbs"/);
  assert.match(posJs, /const drawCrumbs = \(\) => \{/);
  assert.match(posJs, /'All categories'/);
  // The official logos, copied from the website selector: gray #8a8a8a
  // fills, one entry per brand the site knows.
  assert.match(posJs, /const BRAND_LOGOS = \{/);
  for (const key of ['apple:', 'samsung:', 'google:', 'motorola:', 'sony:', 'nintendo:', 'microsoft:']) {
    assert.ok(posJs.includes(key), `BRAND_LOGOS missing ${key}`);
  }
  assert.ok((posJs.match(/fill="#8a8a8a"/g) || []).length >= 7, 'brand logos keep the website gray #8a8a8a');
  // A brand with no logo falls back to its name in clean text.
  assert.match(posJs, /`<span class="pos-wordmark">\$\{esc\(name\)\}<\/span>`/);
  assert.match(posJs, /class="pos-pills"/);
});

test('design CSS: white cards, #0071e3 selection, picker on the page background', () => {
  assert.match(css, /\.pos-picker \{ background: var\(--bg\); \}/);
  assert.match(css, /\.pos-cat-card \{[^}]*border-radius: 16px;/);
  assert.match(css, /\.pos-cat-card\.sel \{ border-color: #0071e3;/);
  assert.match(css, /\.pos-brand-card\.sel \{ border-color: #0071e3;/);
  assert.match(css, /\.pos-pill\.sel \{ background: #0071e3; border-color: #0071e3; color: #fff; \}/);
  assert.match(css, /\.pos-crumb\.here \{ background: #0071e3;/);
  // The whole app accent is the same Apple blue (owner, 2026-12-15):
  // the old theme green is gone from both themes.
  assert.match(css, /--brand: #0071e3; --brand-ink: #ffffff; --brand-soft: #e8f2fe;/);
  assert.ok(!/#0f766e|#2db3a5|#d92b26/.test(css), 'no old theme green or picker red left in the stylesheet');
});

test('picker runs at its first size (owner: the 2/3 scale-down is undone)', () => {
  // Grid columns, gaps, paddings, radii, icon and logo boxes and text
  // are the first-deployed dimensions again — the brief 2/3 scale
  // (and the doubled model pills that followed it) are gone, at the
  // owner's word. These assertions pin the original values.
  assert.match(css, /\.pos-cats \{[^}]*minmax\(128px, 1fr\)[^}]*gap: 12px;/);
  assert.match(css, /\.pos-cat-card \{[^}]*border-radius: 16px; padding: 16px 9px 12px;/);
  assert.match(css, /\.pos-cat-icon \{ height: 54px;/);
  assert.match(css, /\.pos-cat-icon svg \{ width: 46px; height: 46px; \}/);
  assert.match(css, /\.pos-cat-name \{[^}]*font-size: 15px;/);
  assert.match(css, /\.pos-cat-count \{[^}]*font-size: 12px;/);
  assert.match(css, /\.pos-brands \{[^}]*minmax\(128px, 1fr\)[^}]*gap: 12px;/);
  assert.match(css, /\.pos-brand-card \{[^}]*border-radius: 16px; padding: 14px 9px 12px;/);
  assert.match(css, /\.pos-brand-logo \{ height: 52px;/);
  assert.match(css, /\.pos-wordmark \{ font-size: 20px;/);
  assert.match(css, /\.pos-brand-count \{[^}]*font-size: 12px;/);
  assert.match(css, /\.pos-pills \{[^}]*gap: 9px;/);
  assert.match(css, /\.pos-pill \{[^}]*padding: 8px 16px;[^}]*font-size: 14px;/);
  // The brand logos' width caps in the markup are the originals too.
  assert.ok(posJs.includes('width:min(44px,30%)'), 'Apple logo cap at its first size');
  assert.ok(posJs.includes('width:min(150px,82%)'), 'Samsung logo cap at its first size');
  assert.ok(posJs.includes('width:min(132px,76%)'), 'Google/Sony logo caps at their first size');
  assert.ok(posJs.includes('width:min(158px,84%)'), 'Motorola logo cap at its first size');
  assert.ok(posJs.includes('width:min(146px,80%)'), 'Nintendo/Microsoft logo caps at their first size');
  assert.ok(!posJs.includes('width:min(29px,30%)'), 'the 2/3 logo caps are gone');
});

test('sidebar logo: the official logo as a small optimized WebP, favicon untouched', () => {
  assert.match(js, /<div class="logo"><img src="\/celltop-logo\.webp" alt="\$\{esc\(S\.store_name\)\}"><\/div>/);
  assert.match(js, /function refreshLogo\(\) \{[^}]*celltop-logo\.webp/);
  assert.match(css, /\.logo img \{ height: 30px;/);
  const logoPath = path.join(__dirname, '..', 'public', 'celltop-logo.webp');
  assert.ok(fs.existsSync(logoPath), 'public/celltop-logo.webp must exist');
  const size = fs.statSync(logoPath).size;
  assert.ok(size > 0 && size < 50 * 1024, `logo must stay under 50 KB, got ${size}`);
  // RIFF/WEBP magic bytes: it really is the optimized WebP, not the PNG.
  const head = fs.readFileSync(logoPath).subarray(0, 12).toString('latin1');
  assert.ok(head.startsWith('RIFF') && head.slice(8) === 'WEBP', 'logo file is a WebP');
  // The favicon is not part of this change.
  assert.ok(indexHtml.includes("href=\"data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'"), 'favicon unchanged');
});

// ------------------------------------------------------------------ HTTP
// Parts left the till, not the shop: a Parts item must still be found
// by the ticket flow and attach to a repair ticket (reserving stock),
// exactly as before. Runs on its own throwaway server/database.
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-poscards-test-'));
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

test('a Parts item still attaches to a repair ticket and reserves stock', async () => {
  const part = (await call('POST', '/api/items', { name: 'PosCards Screen iPhone 13', category: 'Parts', subcategory: 'Apple', kind: 'part', price: 120, cost: 50, stock: 3 })).body;
  assert.equal(part.category, 'Parts');
  // The unfiltered item list (what Inventory and the ticket picker load)
  // still carries the part.
  const list = (await call('GET', '/api/items?q=PosCards%20Screen')).body;
  assert.ok(list.some((i) => i.id === part.id), 'part is findable outside the till');
  const cust = (await call('POST', '/api/customers', { first_name: 'PosCards', phone: '514-555-0100' })).body;
  const tk = (await call('POST', '/api/tickets', { customer_id: cust.id, brand: 'Apple', model: 'iPhone 13', issue: 'cracked screen' })).body;
  const added = await call('POST', `/api/tickets/${tk.id}/items`, { item_id: part.id });
  assert.equal(added.status, 200, JSON.stringify(added.body));
  const after = (await call('GET', `/api/items/${part.id}`)).body;
  assert.equal(after.stock, 2, 'attaching the part to the ticket reserves one unit');
});
