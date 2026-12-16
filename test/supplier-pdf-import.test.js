'use strict';
// Supplier order PDF import (lot 6, 2026-12-09). Malek sends the order PDF
// the supplier itself provides — a MobileSentrix order PDF or an MK Mobile
// invoice PDF — instead of a CSV, and the stock of the products already in
// the inventory goes up by itself. A line whose supplier SKU matches a
// product adds its quantity to stock (reason Received, ref MS-<order> or
// MK-<invoice>); a new product is skipped and listed so the shop creates it
// by hand first. Cost and price are never changed by a receipt, and devices
// (one serial, stock of 1) never take received stock. The MobileSentrix
// order CSV still works as a fallback and shares the same service.
// These tests fail without the change: there is no /items/import-order
// route and no parser.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-supplier-pdf-test-'));
const app = process.env.TEST_URL ? null : require('../server');
const { parseSupplierPdfText } = require('../public/supplier-pdf.js');

let base; let server; let cookie = '';
const EMAIL = 'o@x.com'; const PASSWORD = 'password123'; // same as app.test.js
const call = async (method, url, body, headers = {}, _retried = false) => {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const res = { status: r.status, body: await r.json() };
  // Another test file signs the shared owner out mid-run (app.test.js
  // calls POST /logout, which bumps session_version and kills every
  // session of that user): sign in again and retry the call once.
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

test('supplier order import receives stock by supplier SKU, skips the rest', async () => {
  let r = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
  if (r.status !== 200) r = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  // Unique SKUs/serials per run: on the shared Cloudflare test instance a
  // previous run may have left items behind, and the stock assertions below
  // need the items this run creates.
  const uniq = Date.now().toString(36);
  const msSku = `107082104304-${uniq}`;
  const mkSku = `LTSAM-10195-${uniq}`;
  const devSku = `PH-IPH8-${uniq}`;
  const serial = `${String(Date.now()).slice(-12)}${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`; // 15 digits, unique per run
  const screen = (await call('POST', '/api/items', { name: 'Pixel 6 Screen', kind: 'part', category: 'PARTS', supplier: 'MobileSentrix', supplier_sku: msSku, cost: 46.97, price: 156, stock: 2 })).body;
  const digitizer = (await call('POST', '/api/items', { name: 'Tab E Lite Digitizer', kind: 'part', category: 'PARTS', supplier: 'MK Mobile', sku: mkSku, cost: 8, price: 60, stock: 1 })).body;
  const phone = (await call('POST', '/api/items', { kind: 'device', brand: 'Apple', model: 'iPhone 8', serial, grade: 'A', supplier_sku: devSku, cost: 280, price: 350 })).body;
  assert.equal(phone.stock, 1);
  const before = (await call('GET', '/api/items')).body.length;

  r = await call('POST', '/api/items/import-order', {
    order_number: '401706284',
    lines: [
      { name: 'OLED Assembly With Frame (Without Fingerprint Sensor) For Google Pixel 6 (Aftermarket Plus) (All Colors)', sku: msSku, unit_price: 46.97, qty: 2 },
      { name: 'iPhone 8 Phone (Grade AAA)', sku: devSku, unit_price: 280, qty: 3 },
      { name: 'Something brand new', sku: '999999999999', unit_price: 10, qty: 1 },
      { name: '', sku: '', unit_price: 0, qty: 0 },
    ],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.order_number, '401706284');
  assert.equal(r.body.received.length, 1);
  assert.equal(r.body.received[0].item_id, screen.id);
  assert.equal(r.body.received[0].qty, 2);
  assert.equal(r.body.received[0].stock_after, 4);
  assert.deepEqual(r.body.skipped.map((s) => s.sku), [devSku, '999999999999']);
  // No duplicate and no new item was created, and the device kept its stock.
  assert.equal((await call('GET', '/api/items')).body.length, before);
  const after = (await call('GET', `/api/items/${screen.id}`)).body;
  assert.equal(after.stock, 4);
  assert.equal(after.cost, 46.97);
  assert.equal(after.price, 156);
  assert.equal(after.moves[0].reason, 'Received');
  assert.equal(after.moves[0].ref, 'MS-401706284');
  assert.equal((await call('GET', `/api/items/${phone.id}`)).body.stock, 1);

  // Matching by the POS sku works too, and an MK invoice uses the MK ref.
  r = await call('POST', '/api/items/import-order', {
    order_number: '223684', supplier: 'mk-mobile',
    lines: [{ name: 'Samsung Galaxy Tab E Lite 7.0" (T113) Digitizer – White (OEM)', sku: mkSku, unit_price: 8, qty: 2 }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.received[0].stock_after, 3);
  const dig = (await call('GET', `/api/items/${digitizer.id}`)).body;
  assert.equal(dig.stock, 3);
  assert.equal(dig.moves[0].ref, 'MK-223684');
});

test('a numbered order can never be received twice; unnumbered and all-skipped orders are not blocked', async () => {
  // Regression test for the 2026-12-15 incident: order MS-401714141 was
  // imported twice a minute apart (the result screen left the Import
  // button live and its skipped list said "import the order again"), so
  // every matched line was received twice. The server now refuses a
  // second receipt of a numbered order that already put stock in.
  const uniq = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const sku = `107082104304-G${uniq}`;
  const ord = `88${uniq}`;
  const part = (await call('POST', '/api/items', { name: 'Guard Test Part', kind: 'part', category: 'PARTS', supplier: 'MobileSentrix', supplier_sku: sku, cost: 10, price: 40, stock: 1 })).body;
  const line = { name: 'Guard Test Part', sku, unit_price: 10, qty: 2 };

  // First receipt goes in.
  let r = await call('POST', '/api/items/import-order', { order_number: ord, lines: [line] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.received.length, 1);
  assert.equal(r.body.received[0].stock_after, 3);

  // Second receipt of the same order number is refused, stock untouched.
  r = await call('POST', '/api/items/import-order', { order_number: ord, lines: [line] });
  assert.equal(r.status, 400, JSON.stringify(r.body));
  assert.match(r.body.error || r.body.message || '', /already received/);
  assert.match(r.body.error || r.body.message || '', /1 line received/);
  assert.equal((await call('GET', `/api/items/${part.id}`)).body.stock, 3);

  // A different order number for the same part is a new receipt.
  r = await call('POST', '/api/items/import-order', { order_number: `99${uniq}`, lines: [line] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.received[0].stock_after, 5);

  // No order number: the generic ref is shared by every unnumbered
  // import, so the guard must not block them.
  r = await call('POST', '/api/items/import-order', { lines: [line] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  r = await call('POST', '/api/items/import-order', { lines: [line] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await call('GET', `/api/items/${part.id}`)).body.stock, 9);

  // An order whose lines are all skipped received nothing, so importing
  // it again after the product is created must still work.
  const lateSku = `107082104304-L${uniq}`;
  const lateOrd = `77${uniq}`;
  const lateLine = { name: 'Late Product', sku: lateSku, unit_price: 5, qty: 4 };
  r = await call('POST', '/api/items/import-order', { order_number: lateOrd, lines: [lateLine] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.received.length, 0);
  assert.equal(r.body.skipped.length, 1);
  const late = (await call('POST', '/api/items', { name: 'Late Product', kind: 'part', category: 'PARTS', supplier: 'MobileSentrix', supplier_sku: lateSku, cost: 5, price: 20, stock: 0 })).body;
  r = await call('POST', '/api/items/import-order', { order_number: lateOrd, lines: [lateLine] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.received.length, 1);
  assert.equal(r.body.received[0].stock_after, 4);
  assert.equal((await call('GET', `/api/items/${late.id}`)).body.moves[0].ref, `MS-${lateOrd}`);
});

// --- The PDF text parser (pure function, no pdf.js needed) ----------------
// Items are built like pdf.js returns them: one item per word or fragment,
// with x/y coordinates and a width in the same units as x.
function words(y, text, x0 = 30) {
  const out = []; let x = x0;
  for (const w of text.split(' ')) {
    const width = Math.max(4, w.length * 6);
    out.push({ str: w, x, y, width });
    x += width + 7;
  }
  return out;
}
const MS_HEADER = 'Product Description SKU MPN Unit Price Quantity Ordered Subtotal';

test('parser reads a MobileSentrix order PDF: wrapped descriptions, totals ignored', () => {
  const items = [
    ...words(1000, 'Order Number', 700), ...words(985, '401706284', 700),
    ...words(900, MS_HEADER), ...words(885, 'Ordered'),
    ...words(860, 'OLED Assembly With Frame (Without Fingerprint'),
    ...words(845, 'Sensor) For Google Pixel 6 (Aftermarket Plus) (All 107082104304 CA$46.97 2 CA$93.94'),
    ...words(830, 'Colors)'),
    ...words(790, 'Charging Port Flex Cable For iPhone 14 (Premium) 107082129129 CA$14.78 1 CA$14.78'),
    ...words(775, '(Purple)'),
    ...words(740, 'Total 9'),
    ...words(700, 'Subtotal: CA$371.15'),
  ];
  const out = parseSupplierPdfText(items);
  assert.equal(out.supplier, 'mobilesentrix');
  assert.equal(out.order_number, '401706284');
  assert.deepEqual(out.lines, [
    { name: 'OLED Assembly With Frame (Without Fingerprint Sensor) For Google Pixel 6 (Aftermarket Plus) (All Colors)', sku: '107082104304', unit_price: 46.97, qty: 2 },
    { name: 'Charging Port Flex Cable For iPhone 14 (Premium) (Purple)', sku: '107082129129', unit_price: 14.78, qty: 1 },
  ]);
});

test('parser reads an MK Mobile invoice PDF: wrapped SKUs, IMEI lines and account summary ignored', () => {
  const items = [
    ...words(1000, 'INVOICE Nº 223684', 600),
    ...words(900, 'DATE SOMMAIRE DU COMPTE MONTANT'),
    ...words(885, '25/09/2020 Autres factures à partir de cette date 944.00'),
    ...words(860, 'ACTIVITÉ UGS DESCRIPTION QTÉ TAUX MONTANT'),
    ...words(845, 'PH-IPH8 PH-IPH8 iPhone 8 Phone (Grade AAA) 3 280.00 840.00'),
    ...words(830, '356759080248942'),
    ...words(815, '356759082935272'),
    ...words(790, 'LTSAM- LTSAM- Samsung Galaxy Tab E Lite 7.0" (T113) Digitizer – 2 8.00 16.00'),
    ...words(775, '10195 10195 White (OEM)'),
    ...words(750, 'BATSAM- BATSAM- Samsung Galaxy S5 (i9600) Battery (OEM) 1 9.00 9.00'),
    ...words(730, '20093 20093'),
    ...words(700, "LCD's are warranted for 90 days."),
    ...words(650, 'TOTAL PARTIEL 1,681.00'),
    ...words(635, 'TOTAL 1,932.73'),
  ];
  const out = parseSupplierPdfText(items);
  assert.equal(out.supplier, 'mk-mobile');
  assert.equal(out.order_number, '223684');
  assert.deepEqual(out.lines, [
    { name: 'iPhone 8 Phone (Grade AAA)', sku: 'PH-IPH8', unit_price: 280, qty: 3 },
    { name: 'Samsung Galaxy Tab E Lite 7.0" (T113) Digitizer – White (OEM)', sku: 'LTSAM-10195', unit_price: 8, qty: 2 },
    { name: 'Samsung Galaxy S5 (i9600) Battery (OEM)', sku: 'BATSAM-20093', unit_price: 9, qty: 1 },
  ]);
});

test('parser rejects an unknown PDF, a scanned PDF and an empty one', () => {
  assert.throws(() => parseSupplierPdfText(words(900, 'Hello world, this is a random document')), /not a MobileSentrix order or an MK Mobile invoice/);
  assert.throws(() => parseSupplierPdfText([]), /not a MobileSentrix order or an MK Mobile invoice/);
  assert.throws(() => parseSupplierPdfText(words(900, MS_HEADER)), /No order lines found/);
  assert.throws(() => parseSupplierPdfText(words(900, 'ACTIVITÉ UGS DESCRIPTION QTÉ TAUX MONTANT')), /No invoice lines found/);
});

test('front wires the PDF import: vendored reader, parser script, modal accepts PDFs', () => {
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'vendor', 'pdf.min.js')), 'vendored pdf.js missing');
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'vendor', 'pdf.worker.min.js')), 'vendored pdf.js worker missing');
  const vendor = fs.readFileSync(path.join(__dirname, '..', 'public', 'vendor', 'pdf.min.js'), 'utf8');
  assert.match(vendor, /pdfjsLib/);
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  assert.match(html, /<script src="\/supplier-pdf\.js"><\/script>/);
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  assert.match(js, /accept="\.csv,text\/csv,\.pdf,application\/pdf"/);
  assert.match(js, /\/vendor\/pdf\.min\.js/);
  assert.match(js, /\/vendor\/pdf\.worker\.min\.js/);
  assert.match(js, /parseSupplierPdfText\(items\)/);
  assert.match(js, /POST\('\/items\/import-order', order\)/);
  assert.doesNotMatch(js, /cdn\.|jsdelivr\.net|unpkg\.com/i); // no third-party script source
});
