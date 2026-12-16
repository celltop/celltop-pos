'use strict';
// Till session behaviour (owner, 2026-12-15), four requests in one
// sitting:
//  1. The Point of Sale is the home screen — the app opens and lands
//     after sign-in on the till; the Dashboard keeps its own menu
//     address (#/dashboard).
//  2. A session response cache: screens used to refetch everything
//     on every visit (each call a second or more). GET responses are
//     reused while revisiting screens, and any write clears the
//     cache, so the user's own actions never leave stale data
//     behind. A full reload starts empty.
//  3. The cart in progress (and its customer) survives navigation
//     between screens: it lives in session state outside pagePOS
//     and empties only on a completed sale or an explicit Clear.
//  4. Held sales: "Hold sale" parks the current cart in a held list
//     (customer name, or the time held, with item count and total);
//     resuming restores it exactly and never overwrites a cart in
//     progress without asking; deleting a held sale asks first.
//  5. After a till sale, the invoice's first print returns to the
//     Point of Sale by itself when the print window closes
//     (afterprint, no timer).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const posJs = js.slice(js.indexOf('async function pagePOS'), js.indexOf('// ------------------------------------------------------------------ invoices'));

// Extract `const name = ...;` — a single statement ending at its semicolon.
function extractStatement(src, name) {
  const marker = 'const ' + name + ' = ';
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, name + ' missing from public/app.js');
  const end = src.indexOf(';', start);
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end + 1);
}

// Extract a top-level `function name(...) { ... }` by brace counting.
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, name + ' missing from public/app.js');
  let depth = 0; let end = -1;
  for (let k = start; k < src.length; k++) {
    if (src[k] === '{') depth++;
    if (src[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end);
}

// Extract `const name = (...) => { ... };` by brace counting.
function extractBlock(src, name) {
  const marker = 'const ' + name + ' = ';
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, name + ' missing from public/app.js');
  const open = src.indexOf('{', start);
  assert.notEqual(open, -1, 'could not find the body of ' + name);
  let depth = 0; let end = -1;
  for (let k = open; k < src.length; k++) {
    if (src[k] === '{') depth++;
    if (src[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end + 1);
}

test('home screen: the app opens on the Point of Sale, the Dashboard keeps its own address', () => {
  // The root route renders the till; the dashboard moved to
  // #/dashboard and the menu points there.
  assert.match(js, /\[\/\^\\\/\$\/, pagePOS\], \[\/\^\\\/dashboard\$\/, pageDashboard\]/);
  assert.ok(js.includes("['#/dashboard', 'Dashboard', 'tech']"), 'menu Dashboard entry points at #/dashboard');
  assert.ok(!js.includes("['#/', 'Dashboard'"), 'no menu entry sends the root to the Dashboard any more');
  // The sidebar highlight treats the root as the Point of Sale.
  assert.ok(js.includes("path === '/' ? '/pos'"), 'the root highlights the Point of Sale in the menu');
});

test('session cache: a revisited screen is served without a new fetch, a write invalidates', async () => {
  const calls = [];
  const fakeFetch = async (url, opts = {}) => {
    calls.push((opts.method || 'GET') + ' ' + url);
    return { status: 200, ok: true, json: async () => ({ rows: [1, 2] }) };
  };
  const { api, apiCache } = new Function('fetch', `
    let ME = null;
    const boot = () => {};
    ${extractStatement(js, 'apiCache')}
    ${extractFunction(js, 'api').replace('function api(', 'async function api(')}
    return { api, apiCache };
  `)(fakeFetch);
  const count = (s) => calls.filter((c) => c === s).length;

  // First visit loads; coming back reuses the response — no refetch.
  const first = await api('GET', '/items');
  const back = await api('GET', '/items');
  assert.equal(count('GET /api/items'), 1, 'the second read of /items must not hit the network');
  assert.deepEqual(back, first);
  // A page mutating its copy cannot poison what the next screen gets.
  first.rows.push(99);
  assert.deepEqual((await api('GET', '/items')).rows, [1, 2], 'callers receive a copy, not the cached object');
  assert.equal(count('GET /api/items'), 1);
  // Another already-viewed page is cached under its own URL.
  await api('GET', '/tickets?status=New');
  await api('GET', '/tickets?status=New');
  assert.equal(count('GET /api/tickets?status=New'), 1, 'a viewed ticket page is reused too');
  assert.ok(apiCache.size >= 2);
  // A write clears everything: the next read of anything refetches,
  // so no screen can show data older than the user's own action.
  await api('POST', '/invoices', { lines: [] });
  await api('GET', '/items');
  assert.equal(count('GET /api/items'), 2, 'after a sale the items are loaded fresh');
  await api('PUT', '/items/1', { price: 3 });
  await api('GET', '/tickets?status=New');
  assert.equal(count('GET /api/tickets?status=New'), 2, 'after an edit the ticket page is loaded fresh');
});

test('cart persistence: the cart and its customer live in session state outside pagePOS', () => {
  assert.match(js, /let posCart = \[\];/);
  assert.match(js, /let posCustomer = null;/);
  // pagePOS works on the session's own array and customer…
  assert.ok(posJs.includes('const cart = posCart; let customer = posCustomer;'), 'pagePOS binds the session cart');
  // …every customer change is written back to the session…
  assert.ok(posJs.includes('const showCust = (c) => { customer = c; posCustomer = c;'), 'showCust persists the customer');
  // …and opening the page restores the customer instead of wiping it.
  assert.match(posJs, /showCust\(customer\); drawSubcats\(\); tiles\(\); draw\(\);/);
  // A completed sale (both payment paths) is what empties the cart,
  // together with the explicit Clear button — nothing else does.
  assert.equal(posJs.split('cart.length = 0; customer = null; posCustomer = null; posReturnAfterPrint = true;').length - 1, 2, 'pay and split both clear the session cart on completion');
  assert.ok(posJs.includes("if ($('#clear')) $('#clear').onclick = () => { cart.length = 0; draw(); };"), 'Clear still empties the cart explicitly');
});

test('totals: a held cart totals exactly like the current cart', () => {
  const { totals } = new Function(`
    const S = {};
    const cart = [{ item_id: 1, qty: 3, unit_price: 7.5, taxable: false, tax_inclusive: false, kind: 'product' }];
    ${extractBlock(posJs, 'taxList')}
    ${extractBlock(posJs, 'totals')}
    return { totals };
  `)();
  const held = [{ item_id: 2, qty: 3, unit_price: 7.5, taxable: false, tax_inclusive: false, kind: 'product' }];
  assert.equal(totals().total, 22.5);
  assert.equal(totals(held).total, totals().total, 'totals(lines) prices a held cart with the same rules');
  assert.equal(totals([]).total, 0);
});

test('held sales: hold, list with count, resume without overwriting, delete with confirm', () => {
  assert.match(js, /let posHeld = \[\];/);
  // The Sale card carries the held area above the cart.
  assert.ok(posJs.includes('<div id="held"></div>'), 'the Sale card has a held-sales area');
  assert.ok(posJs.includes("if (cart.length) parts.push('<button class=\"btn\" id=\"hold\">Hold sale</button>');"), 'Hold sale shows while the cart has lines');
  assert.ok(posJs.includes('Held sales (${posHeld.length})'), 'the held access shows its count');
  // Holding moves the very lines (and the customer) into the list.
  assert.ok(posJs.includes('posHeld.push({ at: Date.now(), customer, lines: cart.splice(0, cart.length) });'), 'hold parks the current lines and customer');
  // Each entry identifies itself: customer name, or the time held,
  // with the item count and the total.
  assert.ok(posJs.includes('const heldLabel = (h) =>'), 'held entries get a label');
  assert.ok(posJs.includes('h.customer.first_name'), 'the label prefers the customer name');
  assert.ok(posJs.includes('toLocaleTimeString'), 'without a customer the label is the time held');
  assert.ok(posJs.includes('h.lines.reduce((a, l) => a + l.qty, 0)'), 'the list shows the item count');
  assert.ok(posJs.includes('totals(h.lines).total'), 'the list shows the held total');
  // Resume restores the lines as the current cart…
  assert.ok(posJs.includes('cart.splice(0, cart.length, ...h.lines);'), 'resume restores the held lines');
  assert.ok(posJs.includes('showCust(h.customer);'), 'resume restores the held customer');
  // …and a cart in progress is never overwritten silently.
  assert.ok(posJs.includes('Cart not empty'), 'resuming over a live cart asks first');
  assert.ok(posJs.includes('Hold current & resume'), 'the dialog offers to hold the current cart first');
  assert.ok(posJs.includes('if (!cart.length) return take();'), 'an empty cart resumes directly');
  // Deleting a held sale is explicit and confirmed.
  assert.ok(posJs.includes("if (!confirm('Delete this held sale?')) return;"), 'delete asks for confirmation');
  assert.ok(posJs.includes('data-drop="${i}"'), 'each held entry has its own delete');
});

test('afterprint: a till sale\u2019s first invoice print returns to the Point of Sale by itself', () => {
  // Both till payment paths arm the return before going to the invoice.
  assert.equal(posJs.split('posReturnAfterPrint = true;').length - 1, 2, 'pay and split both arm the after-print return');
  // The invoice page prints through the guarded helper: afterprint
  // (the print window closing) navigates, once, no timer involved.
  const invJs = js.slice(js.indexOf('async function pageInvoice'), js.indexOf('// ------------------------------------------------------------------ purchase orders'));
  assert.ok(invJs.includes("window.addEventListener('afterprint', () => { location.hash = '#/pos'; }, { once: true });"), 'afterprint returns to the till');
  assert.ok(invJs.includes("$('#printdoc').onclick = () => printAndReturn(doc());"), 'the A4 print is guarded');
  assert.ok(invJs.includes("$('#print80').onclick = () => printAndReturn(receipt80(i), 'receipt80');"), 'the 80 mm print is guarded');
  assert.ok(invJs.includes('if (!posReturnAfterPrint) return;'), 'an invoice reached any other way does not bounce');
  // Going anywhere but that invoice first disarms the return.
  assert.ok(js.includes("if (!/^\\/invoices\\/\\d+$/.test(path)) posReturnAfterPrint = false;"), 'route() disarms the return off the invoice page');
});
