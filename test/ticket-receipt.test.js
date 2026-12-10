'use strict';
// Repair receipt: no signature anywhere, an 80 mm version for the
// thermal printer, and the tracking link as a QR code (A4 and 80 mm).
// The ticket page lost its whole signature UI ("Terms & signature"
// card, "Collect signature", signaturePad), the printed receipts lost
// the signature block, and the tax numbers never appear on a ticket
// receipt (invoices only). The QR is generated locally by the vendored
// qrcode-generator (public/qrcode.js, MIT) — no CDN, no third party.
// Tests fail if any signature element, the 80 mm button, the QR, or a
// tax number on a ticket receipt comes back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const qrcode = require('../public/qrcode.js');

const escStub = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const moneyStub = (n) => `$${(Number(n) || 0).toFixed(2)}`;
const dtStub = (s) => s || '';
const dStub = (s) => (s || '').slice(0, 10);
// Tax numbers ARE filled in here, on purpose: the ticket receipts
// must hide them even then. (Fictitious numbers.)
const SStub = { store_name: 'CellTop', store_address: '1134-A Mont-Royal E', store_phone: '514-523-2008', store_email: '', terms: 'No refunds on parts.', tax1_number: '999999999RT0001', tax2_number: '9999999999TQ0001' };
const TRACK_URL = 'https://celltop-pos.celltopmtl.workers.dev/track/a1b2c3d4';

// Extract a top-level `function name(...) { ... }` by brace counting,
// starting at the body's opening brace (the parameter list may itself
// contain braces).
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, name + ' missing from public/app.js');
  let parens = 0; let body = -1;
  for (let k = src.indexOf('(', start); k < src.length; k++) {
    if (src[k] === '(') parens++;
    if (src[k] === ')') { parens--; if (parens === 0) { body = src.indexOf('{', k); break; } }
  }
  assert.notEqual(body, -1, 'could not find the body of ' + name);
  let depth = 0; let end = -1;
  for (let k = body; k < src.length; k++) {
    if (src[k] === '{') depth++;
    if (src[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end);
}

// Extract a one-statement onclick handler: from `marker` to the first
// occurrence of `endMarker` after it.
function extractStatement(src, marker, endMarker) {
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, marker + ' missing from public/app.js');
  const end = src.indexOf(endMarker, start);
  assert.notEqual(end, -1, 'could not find the end of ' + marker);
  return src.slice(start, end + endMarker.length);
}

function loadQrSvg() {
  return new Function('qrcode', 'esc', extractFunction(js, 'qrSvg') + '; return qrSvg;')(qrcode, escStub);
}
function loadDocHead() {
  return new Function('esc', 'dt', 'S', extractFunction(js, 'docHead') + '; return docHead;')(escStub, dtStub, SStub);
}
function loadTicketReceipt80() {
  const qrSvg = loadQrSvg();
  return new Function('esc', 'money', 'dt', 'd', 'S', 'qrSvg', extractFunction(js, 'ticketReceipt80') + '; return ticketReceipt80;')(escStub, moneyStub, dtStub, dStub, SStub, qrSvg);
}

const ticket = {
  number: 'T-1001', created_at: '2026-12-08 10:00:00', due_date: '2026-12-09',
  customer_name: 'Ana', customer_phone: '514-555-0100', customer_email: '',
  brand: 'Apple', model: 'iPhone 14 Pro Max', serial: 'F17ABC123', device_type: 'Phone',
  issue: 'cracked screen', estimate: 149.99, deposit_total: 50,
  custom: { 'Couleur': 'Noir' },
};

test('ticket page has no signature UI left', () => {
  const page = extractFunction(js, 'pageTicket');
  for (const gone of ['Terms & signature', 'Collect signature', '#sign', 'signaturePad', 'Signature', 'sig-img', 't.signature', 'terms_accepted_at']) {
    assert.ok(!page.includes(gone), 'ticket page still contains signature UI: ' + gone);
  }
  // The function itself is gone, not just uncalled.
  assert.ok(!js.includes('function signaturePad'), 'signaturePad is still defined');
  // The Settings label no longer mentions a signature either.
  assert.ok(!js.includes('shown at signature'), 'settings still mentions signature');
  assert.match(js, /Terms & conditions \(shown on receipts\)/);
});

test('ticket page has a Print 80mm receipt button next to Print receipt', () => {
  const page = extractFunction(js, 'pageTicket');
  assert.match(page, /id="preceipt80">Print 80mm receipt<\//);
  assert.match(page, /\$\('#preceipt80'\)\.onclick = \(\) => printHTML\(ticketReceipt80\(t, trackUrl\), 'receipt80'\);/);
});

test('A4 repair receipt: QR for the tracking link, no signature, no tax numbers', () => {
  const qrSvg = loadQrSvg();
  const docHead = loadDocHead();
  const el = {};
  let printed = null;
  const stmt = extractStatement(js, "$('#preceipt').onclick", '`);');
  const run = new Function('$', 'printHTML', 'docHead', 'esc', 'money', 'd', 'S', 'qrSvg', 't', 'trackUrl', stmt + '; return $("#preceipt").onclick;');
  const onclick = run(() => el, (html) => { printed = html; }, docHead, escStub, moneyStub, dStub, SStub, qrSvg, ticket, TRACK_URL);
  onclick();
  assert.ok(printed, 'printHTML was not called');
  for (const info of ['Reçu de réparation', 'T-1001', 'Ana', '514-555-0100', 'Apple iPhone 14 Pro Max', 'F17ABC123', 'cracked screen', '$149.99', '$50.00', 'Couleur', 'No refunds on parts.', TRACK_URL]) {
    assert.ok(printed.includes(info), 'A4 repair receipt is missing: ' + info);
  }
  assert.ok(printed.includes('<svg '), 'A4 repair receipt has no QR code');
  assert.ok(!printed.includes('Signature'), 'A4 repair receipt still has a signature block');
  assert.ok(!printed.includes('N° TPS'), 'A4 repair receipt shows the TPS number');
  assert.ok(!printed.includes('N° TVQ'), 'A4 repair receipt shows the TVQ number');
});

test('80mm repair receipt: same info + QR, no signature, no tax numbers', () => {
  const receipt80 = loadTicketReceipt80();
  const out = receipt80(ticket, TRACK_URL);
  for (const info of ['Reçu de réparation T-1001', 'Ana', '514-555-0100', 'Apple iPhone 14 Pro Max', 'F17ABC123', 'cracked screen', '$149.99', '$50.00', 'No refunds on parts.', TRACK_URL]) {
    assert.ok(out.includes(info), '80mm repair receipt is missing: ' + info);
  }
  assert.ok(out.includes('<svg '), '80mm repair receipt has no QR code');
  assert.ok(out.includes('class="receipt80"'), '80mm repair receipt is not using the receipt80 layout');
  assert.ok(!out.includes('Signature'), '80mm repair receipt has a signature block');
  assert.ok(!out.includes('N° TPS'), '80mm repair receipt shows the TPS number');
  assert.ok(!out.includes('N° TVQ'), '80mm repair receipt shows the TVQ number');
});

test('qrSvg: square SVG near the requested size, with a quiet zone', () => {
  const qrSvg = loadQrSvg();
  for (const size of [140, 200]) {
    const svg = qrSvg(TRACK_URL, size);
    assert.ok(svg.startsWith('<svg '), 'qrSvg did not return an SVG');
    const w = Number(/width="(\d+)px"/.exec(svg)[1]);
    const h = Number(/height="(\d+)px"/.exec(svg)[1]);
    assert.equal(w, h, 'QR SVG must be square');
    assert.ok(w <= size && w > size * 0.6, `QR SVG is ${w}px for a requested ${size}px`);
    assert.ok(/viewBox="0 0 \d+ \d+"/.test(svg), 'QR SVG has no viewBox');
    assert.ok(svg.includes('fill="white"'), 'QR SVG has no white background (quiet zone)');
    assert.ok(svg.includes('<path d="'), 'QR SVG has no modules path');
  }
  // Deterministic, and different URLs give different codes.
  assert.equal(qrSvg(TRACK_URL, 140), qrSvg(TRACK_URL, 140));
  assert.notEqual(qrSvg(TRACK_URL, 140), qrSvg('https://celltop-pos.celltopmtl.workers.dev/track/zzzzzzzz', 140));
  // The library is vendored locally: no CDN, no external call.
  assert.ok(!js.includes('qrcodegen'), 'app.js still references the unvendored qrcodegen');
  const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  assert.match(indexHtml, /<script src="\/qrcode\.js"><\/script>/, 'index.html does not load the vendored library');
});

test('qrSvg falls back to plain text if the library fails to load', () => {
  const fallback = new Function('esc', extractFunction(js, 'qrSvg').replace('typeof qrcode', 'typeof qrcode_missing') + '; return qrSvg;')(escStub);
  const out = fallback(TRACK_URL, 140);
  assert.ok(out.includes(TRACK_URL), 'fallback must still print the tracking URL');
  assert.ok(!out.includes('<svg'), 'fallback must not pretend to be a QR code');
});

// Repair receipt, walk-in ticket (2026-12-09): no customer on file, so
// the receipt must print no client line at all (never "Client de
// passage") and no promised date ("Pour le"). The price estimate stays.
// With a customer, the name and phone still print as before.
const walkIn = { ...ticket, customer_name: null, customer_phone: '', customer_email: '' };

test('A4 repair receipt, walk-in: no client line, no promised date', () => {
  const qrSvg = loadQrSvg();
  const docHead = loadDocHead();
  const el = {};
  let printed = null;
  const stmt = extractStatement(js, "$('#preceipt').onclick", '`);');
  const run = new Function('$', 'printHTML', 'docHead', 'esc', 'money', 'd', 'S', 'qrSvg', 't', 'trackUrl', stmt + '; return $("#preceipt").onclick;');
  const onclick = run(() => el, (html) => { printed = html; }, docHead, escStub, moneyStub, dStub, SStub, qrSvg, walkIn, TRACK_URL);
  onclick();
  assert.ok(printed, 'printHTML was not called');
  assert.ok(!printed.includes('Client de passage'), 'walk-in A4 receipt says Client de passage');
  assert.ok(!printed.includes('Client :'), 'walk-in A4 receipt prints an empty client line');
  assert.ok(!printed.includes('Pour le'), 'walk-in A4 receipt shows a promised date');
  assert.ok(!printed.includes('2026-12-09'), 'walk-in A4 receipt shows the due date');
  for (const info of ['Reçu de réparation', 'T-1001', 'Apple iPhone 14 Pro Max', 'cracked screen', '$149.99', TRACK_URL]) {
    assert.ok(printed.includes(info), 'walk-in A4 receipt is missing: ' + info);
  }
});

test('A4 repair receipt, named customer: client line still prints, no promised date', () => {
  const qrSvg = loadQrSvg();
  const docHead = loadDocHead();
  const el = {};
  let printed = null;
  const stmt = extractStatement(js, "$('#preceipt').onclick", '`);');
  const run = new Function('$', 'printHTML', 'docHead', 'esc', 'money', 'd', 'S', 'qrSvg', 't', 'trackUrl', stmt + '; return $("#preceipt").onclick;');
  const onclick = run(() => el, (html) => { printed = html; }, docHead, escStub, moneyStub, dStub, SStub, qrSvg, ticket, TRACK_URL);
  onclick();
  assert.ok(printed.includes('Client :'), 'named-customer A4 receipt lost the client line');
  assert.ok(printed.includes('Ana'), 'named-customer A4 receipt lost the name');
  assert.ok(!printed.includes('Pour le'), 'named-customer A4 receipt shows a promised date');
});

test('80mm repair receipt, walk-in: no Client de passage, no promised date', () => {
  const receipt80 = loadTicketReceipt80();
  const out = receipt80(walkIn, TRACK_URL);
  assert.ok(!out.includes('Client de passage'), 'walk-in 80mm receipt says Client de passage');
  assert.ok(!out.includes('Pour le'), 'walk-in 80mm receipt shows a promised date');
  assert.ok(!out.includes('2026-12-09'), 'walk-in 80mm receipt shows the due date');
  for (const info of ['Reçu de réparation T-1001', 'Apple iPhone 14 Pro Max', 'cracked screen', '$149.99', TRACK_URL]) {
    assert.ok(out.includes(info), 'walk-in 80mm receipt is missing: ' + info);
  }
});

test('80mm repair receipt, named customer: name still prints', () => {
  const receipt80 = loadTicketReceipt80();
  const out = receipt80(ticket, TRACK_URL);
  assert.ok(out.includes('Ana'), 'named-customer 80mm receipt lost the name');
  assert.ok(!out.includes('Pour le'), 'named-customer 80mm receipt shows a promised date');
});

test('staff device label still shows the due date', () => {
  assert.ok(js.includes('<div>Pour le ${d(t.due_date)}</div>'), 'device label lost the due date');
});
