'use strict';
// Device price label (lot 16, 2026-12-12). Malek bought a SUPVAN T50M
// Pro label printer (40 x 30 mm labels, Windows driver over USB) and
// wants the phone labels printed from the POS device inventory, laid
// out like his hand-made ones: model big, storage + battery, IMEI
// barcode, price big. The barcode is Code 128 (public/code128.js, no
// dependency): digit strings encode in subset C, an odd leading digit
// (15-digit IMEI) goes in subset B first, so it decodes to the exact
// serial and scans back at the register. This test fails without the
// change: code128.js does not exist.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { encode128, code128SVG, PATTERNS } = require('../public/code128');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-label-test-'));
const app = process.env.TEST_URL ? null : require('../server');
let base; let server;
test.before(async () => {
  if (!app) { base = process.env.TEST_URL.replace(/\/$/, ''); return; }
  server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server?.close());

// Decode Code 128 values (subsets B and C) back to text, verifying the
// checksum on the way.
function decode128(values) {
  assert.equal(values[values.length - 1], 106, 'ends with Stop');
  let sum = values[0];
  for (let i = 1; i < values.length - 2; i++) sum += values[i] * i;
  assert.equal(values[values.length - 2], sum % 103, 'checksum');
  let subset = values[0] === 105 ? 'C' : 'B';
  let out = '';
  for (let i = 1; i < values.length - 2; i++) {
    const v = values[i];
    if (subset === 'B' && v === 99) { subset = 'C'; continue; }
    if (subset === 'C' && v === 100) { subset = 'B'; continue; }
    out += subset === 'C' ? String(v).padStart(2, '0') : String.fromCharCode(v + 32);
  }
  return out;
}

test('pattern table is well-formed', () => {
  assert.equal(PATTERNS.length, 107);
  PATTERNS.forEach((p, v) => {
    const sum = [...p].reduce((a, d) => a + Number(d), 0);
    assert.equal(sum, v === 106 ? 13 : 11, `value ${v} is ${v === 106 ? 13 : 11} modules`);
    assert.match(p, /^[1-4]+$/, `value ${v} widths are 1-4`);
  });
  assert.equal(PATTERNS[104], '211214', 'Start B');
  assert.equal(PATTERNS[105], '211232', 'Start C');
  assert.equal(PATTERNS[106], '2331112', 'Stop');
});

test('known encodings', () => {
  assert.deepEqual(encode128('123456'), [105, 12, 34, 56, 44, 106]);
  assert.deepEqual(encode128('ABC'), [104, 33, 34, 35, 1, 106]);
  // 15-digit IMEI: leading digit in B, then subset C pairs.
  assert.deepEqual(encode128('350793226000921'), [104, 19, 99, 50, 79, 32, 26, 0, 9, 21, 25, 106]);
});

test('round-trips serials exactly', () => {
  for (const s of ['350793226000921', '356789104567890', 'C02XL0ABJ1H0', 'RF8M33ABCDE', '12345', 'A1']) {
    assert.equal(decode128(encode128(s)), s, s);
  }
});

test('SVG carries quiet zones and bars', () => {
  const svg = code128SVG('350793226000921');
  const values = encode128('350793226000921');
  const modules = 20 + 11 * (values.length - 1) + 13;
  assert.ok(svg.includes(`viewBox="0 0 ${modules} 40"`), 'viewBox spans quiet zones + symbols');
  assert.ok((svg.match(/<rect/g) || []).length > 20, 'bars are drawn');
});

test('label printing is wired into the app', async () => {
  const js = await (await fetch(base + '/code128.js')).text();
  assert.ok(js.includes('code128SVG'), 'code128.js is served');
  const html = await (await fetch(base + '/')).text();
  assert.ok(html.includes('/code128.js'), 'index loads code128.js');
  const appJs = await (await fetch(base + '/app.js')).text();
  assert.ok(appJs.includes('Print label'), 'device page has a Print label button');
  assert.ok(appJs.includes('deviceLabel'), 'label builder exists');
  // A tab opened before code128.js existed must not make Print label a
  // silent no-op: the barcode is guarded, the label still prints.
  assert.ok(appJs.includes("typeof code128SVG === 'function'"), 'barcode script is guarded');
  const css = await (await fetch(base + '/app.css')).text();
  assert.ok(css.includes('@page devlabel'), '40x30 page size is set for print');
});
