'use strict';
// Laptop price label (lot 47, 2026-12-17). Malek's rule: laptops for
// sale never carry an IMEI or serial number in the POS, so they are
// ordinary products and the device label (built around the serial)
// cannot serve them. The laptop label takes its title from brand +
// model, its specs line from the product name's segments after the
// first ("ASUS VivoBook X515 · i5 10th · 256 SSD · 8GB RAM"), and its
// barcode from the item's barcode or SKU so the shelf label scans at
// the register. These tests fail without the change: laptopLabel and
// friends do not exist and the item page shows label buttons only on
// devices.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { code128SVG } = require('../public/code128');

const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

function loadLabels() {
  const start = appJs.indexOf('function laptopLabelParts');
  const end = appJs.indexOf('// ------------------------------------------------------------------ boot & auth');
  assert.ok(start >= 0 && end > start, 'laptop label block exists in app.js');
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const money = (n) => `${Number(n).toFixed(2).replace('.', ',')} $`;
  return new Function('esc', 'money', 'code128SVG',
    `${appJs.slice(start, end)}\nreturn { laptopLabelParts, laptopLabel, downloadLaptopLabel };`)(esc, money, code128SVG);
}

const asus = {
  kind: 'product', category: 'Laptop', brand: 'ASUS', model: 'VivoBook X515',
  name: 'ASUS VivoBook X515 · i5 10th · 256 SSD · 8GB RAM',
  sku: 'SKUMXRSO5E2133B', barcode: '', price: 450,
};

test('parts: title from brand + model, specs from the name, code from the SKU', () => {
  const { laptopLabelParts } = loadLabels();
  const p = laptopLabelParts(asus);
  assert.equal(p.title, 'ASUS VivoBook X515');
  assert.equal(p.specs, 'i5 10th · 256 SSD · 8GB RAM');
  assert.equal(p.code, 'SKUMXRSO5E2133B');
});

test('parts: a real barcode wins over the SKU, a name without segments gives no specs', () => {
  const { laptopLabelParts } = loadLabels();
  assert.equal(laptopLabelParts({ ...asus, barcode: '123456789012' }).code, '123456789012');
  const plain = laptopLabelParts({ brand: '', model: '', name: 'Laptop usagé', sku: 'SKU1', barcode: '' });
  assert.equal(plain.title, 'Laptop usagé');
  assert.equal(plain.specs, '');
});

test('parts: an Apple laptop drops the brand on the label — "MacBook Air 13 (2018)", never "Apple MacBook…"', () => {
  const { laptopLabelParts } = loadLabels();
  const mac = laptopLabelParts({
    kind: 'product', category: 'Laptop', brand: 'Apple', model: 'MacBook Air 13 (2018)',
    name: 'MacBook Air 2018 · i5 256 SSD · 8GB RAM', sku: 'SKU1', barcode: '', price: 369.99,
  });
  assert.equal(mac.title, 'MacBook Air 13 (2018)');
  assert.equal(mac.specs, 'i5 256 SSD · 8GB RAM');
});

test('the downloaded PNG shrinks the title until it fits the label', () => {
  const start = appJs.indexOf('function downloadLaptopLabel');
  const end = appJs.indexOf('// ------------------------------------------------------------------ boot & auth', start);
  const body = appJs.slice(start, end > start ? end : undefined);
  assert.match(body, /measureText\(title\)\.width > 760/, 'the title is measured and shrunk like the specs line');
});

test('label HTML shows model, specs, SKU barcode and price — and no serial line', () => {
  const { laptopLabel } = loadLabels();
  const html = laptopLabel({ ...asus, serials: [{ serial: 'NE- JAMAIS', status: 'in_stock' }] });
  assert.match(html, /ASUS VivoBook X515/);
  assert.match(html, /i5 10th · 256 SSD · 8GB RAM/);
  assert.match(html, /SKUMXRSO5E2133B/);
  assert.match(html, /450,00 \$/);
  assert.match(html, /<svg/, 'barcode is drawn');
  assert.doesNotMatch(html, /NE- JAMAIS/, 'no serial is printed on a laptop label');
});

test('item page offers the label buttons on Laptop items and routes them to the laptop label', () => {
  assert.match(appJs, /i\.kind === 'device' \|\| i\.category === 'Laptop'/, 'buttons render for the Laptop category');
  assert.match(appJs, /i\.kind === 'device' \? deviceLabel\(i\) : laptopLabel\(i\)/, 'print branches by kind');
  assert.match(appJs, /i\.kind === 'device' \? downloadLabel\(i\) : downloadLaptopLabel\(i\)/, 'download branches by kind');
});
