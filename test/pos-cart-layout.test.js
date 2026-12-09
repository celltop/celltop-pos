'use strict';
// POS cart: two lines per article, labelled boxes, no Discount box
// (2026-12-09). At the till, each cart line used to be a single row of
// bare inputs — an employee could not tell the price box from the
// quantity box, and the TTC checkbox was barely visible — plus a
// Discount box under the cart. Each line is now two lines: the
// description on its own line (remove button at its end), then price,
// quantity and the tax-inclusive box on a second line, each labelled
// (Prix, Qty, Tx in, with the checkbox big on purpose). The Discount
// box and its row in the totals are gone; to give a lower price, edit
// the price on the line. The sale is saved with discount 0 (the server
// already defaults it), so no server change was needed. These tests
// fail without the change: the cart is still one bare row, or the
// Discount box is still there.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-test-'));
const app = process.env.TEST_URL ? null : require('../server');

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

const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const appCss = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.css'), 'utf8');
const posStart = appJs.indexOf('async function pagePOS');
assert.notEqual(posStart, -1, 'pagePOS missing from public/app.js');
const posEnd = appJs.indexOf('async function pageInvoices', posStart);
const pos = appJs.slice(posStart, posEnd === -1 ? undefined : posEnd);

test('POS cart line is two lines: description alone, then Prix / Qty / Tx in', () => {
  assert.ok(pos.includes('class="cart-line"'), 'cart lines must use the .cart-line block');
  // Order on the page: description, then the remove button, then (second
  // line) price, quantity, tax-inclusive box.
  const d = pos.indexOf('data-d="${i}"');
  const x = pos.indexOf('data-x="${i}"');
  const p = pos.indexOf('data-p="${i}"');
  const q = pos.indexOf('data-q="${i}"');
  const t = pos.indexOf('data-t="${i}"');
  assert.ok(d !== -1 && x !== -1 && p !== -1 && q !== -1 && t !== -1, 'cart line must have description, remove, price, qty and Tx in inputs');
  assert.ok(d < x && x < p && p < q && q < t, 'description and ✕ on line 1, Prix then Qty then Tx in on line 2');
  // The labels are written out, so a new employee can tell the boxes apart.
  assert.ok(pos.includes('<span>Prix</span>'), 'price box must be labelled Prix');
  assert.ok(pos.includes('<span>Qty</span>'), 'quantity box must be labelled Qty');
  assert.ok(pos.includes('> Tx in</label>'), 'tax-inclusive box must be labelled Tx in');
  assert.ok(!pos.includes('> TTC</label>'), 'the old bare TTC label must be gone');
});

test('POS cart has no Discount box and totals show no Discount row', () => {
  assert.ok(!pos.includes('id="disc"'), 'Discount input must be gone');
  assert.ok(!pos.includes('let discount'), 'no discount variable in the till');
  assert.ok(!pos.includes(', discount,'), 'no discount is sent with the sale');
  assert.ok(!pos.includes('t.disc'), 'totals must not carry a discount');
  assert.ok(!pos.includes('<td>Discount</td>'), 'no Discount row in the totals');
  assert.ok(!pos.includes('>Discount</label>'), 'no Discount label under the cart');
  // The totals themselves stay: Subtotal, taxes, Total.
  assert.ok(pos.includes('Subtotal'), 'totals must still show Subtotal');
  assert.ok(pos.includes('<td>Total</td>'), 'totals must still show Total');
});

test('POS cart keeps its behaviours: live edits, device qty locked, Tx in toggle', () => {
  assert.ok(pos.includes('cart[x.dataset.d].description = x.value'), 'description edits must write back to the cart line');
  assert.ok(pos.includes('cart[x.dataset.p].unit_price'), 'price edits must update the line');
  assert.ok(pos.includes("line.qty = line.kind === 'device' ? 1"), 'quantity edits must keep a device at 1');
  assert.ok(pos.includes("l.kind === 'device' ? ' disabled' : ''"), 'device quantity input must stay disabled');
  assert.ok(pos.includes('cart[x.dataset.t].tax_inclusive = x.checked'), 'Tx in toggle must update the line');
  assert.ok(pos.includes('cart.splice(Number(x.dataset.x), 1)'), 'remove button must delete the line');
  // The quantity input keeps its standard up/down spinner arrows.
  assert.ok(pos.includes('type="number" min="1" step="1"'), 'quantity must stay a number input with spinners');
});

test('Tx in checkbox is big enough to see (CSS)', () => {
  assert.match(appCss, /\.cart-line \.txin input\[type=checkbox\] \{ width: 22px; height: 22px; \}/, 'Tx in checkbox must be 22px');
});

test('POS sale saved with no discount field: discount 0, taxes on the full base', async () => {
  let r = await call('POST', '/api/setup', { name: 'Owner', email: 'o@x.com', password: 'password123', store_name: 'Test Shop' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  cookie = '';
  r = await call('POST', '/api/login', { email: 'o@x.com', password: 'password123' });
  assert.equal(r.status, 200);
  // 100 $ before tax: TPS 5,00 $ + TVQ 9,98 $ = 114,98 $ (Quebec rule).
  const inv = (await call('POST', '/api/invoices', { lines: [{ description: 'Screen', unit_price: 100 }] })).body;
  assert.ok(inv.id, JSON.stringify(inv));
  assert.equal(inv.discount, 0);
  assert.equal(inv.subtotal, 100);
  assert.deepEqual(inv.taxes, [{ name: 'TPS', rate: 5, amount: 5 }, { name: 'TVQ', rate: 9.975, amount: 9.98 }]);
  assert.equal(inv.total, 114.98);
});
