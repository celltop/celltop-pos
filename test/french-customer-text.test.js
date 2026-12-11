'use strict';
// Customer-facing text is French (fr-CA); the staff interface stays in
// English. These tests pull the client-side builders out of public/app.js
// and run them with stubbed helpers (same approach as the 80 mm receipt
// test in app.test.js), plus static checks on the public tracking page.
// They fail if any customer-facing label is still in English.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const trackJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'track.js'), 'utf8');
const trackHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'track.html'), 'utf8');

// receipt80 and doc render payment methods through payLabel (lot 7):
// take the real definitions out of public/app.js so the extracted
// builders render exactly what the till renders.
const payLabelSrc = js.match(/const PAY_LABELS = \{[^}]+\};\s*const payLabel = \(m\) => [^;]+;/);
assert.ok(payLabelSrc, 'payLabel missing from public/app.js');
const payLabel = new Function(`${payLabelSrc[0]}; return payLabel;`)();

const escStub = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const moneyStub = (n) => `$${(Number(n) || 0).toFixed(2)}`;
const SStub = { store_name: 'CellTop', store_address: '1134-A Mont-Royal E', store_phone: '514-523-2008', store_email: '', terms: 'No refunds on parts.' };

// Extract a top-level `function name(...) { ... }` by brace counting.
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  assert.notEqual(start, -1, name + ' builder missing from public/app.js');
  let depth = 0; let end = -1;
  for (let k = start; k < src.length; k++) {
    if (src[k] === '{') depth++;
    if (src[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end);
}

// Extract `const name = (...) => { ... };` — a block-bodied arrow function.
function extractBlockArrow(src, name) {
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
  return src.slice(start, end + 1); // trailing ';'
}

// Extract the `const doc = () => `...`;` template inside pageInvoice.
// The template nests other templates and block-bodied arrows inside
// ${...}, so a regex for the first `;` would stop inside it: scan with
// a template/code stack instead, and return the outer template's body.
function extractDoc(src) {
  const prefix = 'const doc = () => `';
  const start = src.indexOf(prefix);
  assert.notEqual(start, -1, 'doc() builder missing from pageInvoice in public/app.js');
  let i = start + prefix.length;
  const stack = ['tpl'];
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') { i += 2; continue; }
    const top = stack[stack.length - 1];
    if (top === 'tpl') {
      if (c === '`') { stack.pop(); if (!stack.length) return src.slice(start + prefix.length, i); }
      else if (c === '$' && src[i + 1] === '{') { stack.push('code'); i += 2; continue; }
    } else if (c === '`') { stack.push('tpl'); }
    else if (c === "'" || c === '"') {
      // Skip a string literal inside ${...}: it may hold braces.
      const q = c; i++;
      while (i < src.length && src[i] !== q) { if (src[i] === '\\') i++; i++; }
    } else if (c === '{') { stack.push('code'); }
    else if (c === '}') { stack.pop(); }
    i++;
  }
  assert.fail('could not find the end of doc()');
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

const baseInv = {
  number: 'INV-1', status: 'paid', created_at: '2026-12-07 10:00:00', customer_name: 'Ana', customer_phone: '', customer_email: '',
  ticket_number: 'T-1', warranty_days: 30,
  lines: [{ description: 'iPhone 13 Screen Econo', qty: 1, unit_price: 100 }],
  subtotal: 100, discount: 0,
  taxes: [{ name: 'TPS', rate: 5, amount: 5 }, { name: 'TVQ', rate: 9.975, amount: 9.98 }],
  total: 114.98, paid: 114.98, balance: 0, overpaid: 0, payments: [{ method: 'cash', amount: 114.98, created_at: '2026-12-07 10:00:00' }],
};
// Unpaid invoice with a discount and an overpaid deposit, so the discount
// and overpayment lines are rendered too.
const unpaidInv = { ...baseInv, status: 'open', discount: 5, total: 109.98, paid: 119.98, balance: 0, overpaid: 10 };

// The renderers print tax-inclusive lines at their before-tax price, so
// they need the printUnitPrice helper (and printRateSum behind it).
const printHelpers = extractBlockArrow(js, 'printRateSum') + '\n' + extractBlockArrow(js, 'printUnitPrice') + '\n';

function loadReceipt80() {
  return new Function('esc', 'money', 'dt', 'S', 'payLabel', printHelpers + extractFunction(js, 'receipt80') + '; return receipt80;')(escStub, moneyStub, (s) => s || '', SStub, payLabel);
}

function loadDoc() {
  const docHeadStub = (title, number) => 'TITLE:' + title + ' ' + number;
  const build = new Function('docHead', 'esc', 'money', 'dt', 'S', 'i', 'payLabel', printHelpers + 'const doc = () => `' + extractDoc(js) + '`; return doc();');
  return (inv) => build(docHeadStub, escStub, moneyStub, (s) => s || '', SStub, inv, payLabel);
}

test('80mm receipt uses French customer-facing labels', () => {
  const receipt80 = loadReceipt80();
  const paid = receipt80(baseInv);
  assert.match(paid, /Reçu INV-1/);
  assert.match(paid, /Ana/);
  assert.match(paid, /Ticket de réparation : T-1 · Garantie de 30 jours/);
  assert.match(paid, /Sous-total/);
  assert.match(paid, /Payé/);
  assert.match(paid, /Solde/);
  assert.match(paid, /Paiements :/);
  assert.match(paid, /TPS \(5%\)/);
  assert.match(paid, /TVQ \(9\.975%\)/);
  assert.match(paid, /\$114\.98/); // total unchanged: 100 $ + TPS 5,00 $ + TVQ 9,98 $
  for (const en of ['Invoice', 'Receipt', 'Walk-in customer', 'Repair ticket', 'Warranty', 'Subtotal', 'Paid', 'Balance', 'Payments']) {
    assert.doesNotMatch(paid, new RegExp(en), 'English label still present in receipt80: ' + en);
  }
  // Walk-in invoice: no customer name, so the fallback label renders.
  const walkin = receipt80({ ...baseInv, customer_name: '' });
  assert.match(walkin, /Client de passage/);
  assert.doesNotMatch(walkin, /Walk-in customer/);
  const unpaid = receipt80(unpaidInv);
  assert.match(unpaid, /Facture INV-1/);
  assert.match(unpaid, /Rabais/);
  assert.match(unpaid, /Le dépôt a dépassé le total de \$10\.00/);
  for (const en of ['Discount', 'Deposit exceeded']) {
    assert.doesNotMatch(unpaid, new RegExp(en), 'English label still present in receipt80: ' + en);
  }
});

test('A4 invoice (doc) uses French customer-facing labels', () => {
  const doc = loadDoc();
  const paid = doc(baseInv);
  assert.match(paid, /TITLE:Reçu INV-1/);
  assert.match(paid, /Facturer à :/);
  assert.match(paid, /Ana/);
  assert.match(paid, /Ticket de réparation :<\/b> T-1 · Garantie de 30 jours/);
  assert.match(paid, /Description/);
  assert.match(paid, /Qté/);
  assert.match(paid, /Prix/);
  assert.match(paid, /Montant/);
  assert.match(paid, /Sous-total/);
  assert.match(paid, /Payé/);
  assert.match(paid, /Solde/);
  assert.match(paid, /Paiements :/);
  assert.match(paid, /TPS \(5%\)/);
  assert.match(paid, /TVQ \(9\.975%\)/);
  assert.match(paid, /\$114\.98/); // total unchanged: 100 $ + TPS 5,00 $ + TVQ 9,98 $
  for (const en of ['Invoice', 'Receipt', 'Bill to:', 'Walk-in customer', 'Repair ticket', 'Warranty', 'Qty', 'Price', 'Amount', 'Subtotal', 'Paid', 'Balance', 'Payments']) {
    assert.doesNotMatch(paid, new RegExp(en), 'English label still present in doc(): ' + en);
  }
  // Walk-in invoice: no customer name, so the fallback label renders.
  const walkin = doc({ ...baseInv, customer_name: '' });
  assert.match(walkin, /Client de passage/);
  assert.doesNotMatch(walkin, /Walk-in customer/);
  const unpaid = doc(unpaidInv);
  assert.match(unpaid, /TITLE:Facture INV-1/);
  assert.match(unpaid, /Rabais/);
  assert.match(unpaid, /Le dépôt a dépassé le total de \$10\.00/);
  for (const en of ['Discount', 'Deposit exceeded']) {
    assert.doesNotMatch(unpaid, new RegExp(en), 'English label still present in doc(): ' + en);
  }
});

test('repair receipt and ticket label use French labels', () => {
  const receipt = extractStatement(js, "$('#preceipt').onclick", '`);');
  for (const fr of ['Reçu de réparation', 'Client :', 'Appareil :', 'Problème :', 'Estimation :', 'Dépôt payé :', 'Suivez votre réparation :']) {
    assert.ok(receipt.includes(fr), 'missing French label in repair receipt: ' + fr);
  }
  // No promised date on the receipt since 2026-12-09: the "Pour le"
  // label was removed from what the client receives (the staff label
  // below still has it).
  assert.ok(!receipt.includes('Pour le'), 'repair receipt still shows a promised date');
  for (const en of ['Repair receipt', 'Customer:', 'Device:', 'Problem:', 'Estimate:', 'Due:', 'Deposit paid:', 'Track your repair:']) {
    assert.ok(!receipt.includes(en), 'English label still present in repair receipt: ' + en);
  }
  const label = extractStatement(js, "$('#plabel').onclick", "`, 'label');");
  assert.ok(label.includes('Pour le'), 'missing French label in ticket label: Pour le');
  assert.ok(label.includes('Code :'), 'missing French label in ticket label: Code :');
  assert.ok(!label.includes('Due '), 'English label still present in ticket label: Due');
  assert.ok(!label.includes('PW:'), 'English label still present in ticket label: PW:');
});

test('public tracking page is in French', () => {
  assert.match(trackHtml, /<html lang="fr">/);
  assert.match(trackHtml, /<title>État de la réparation<\/title>/);
  assert.doesNotMatch(trackHtml, /lang="en"/);
  assert.doesNotMatch(trackHtml, /Repair status/);
  for (const fr of ['Réparation ', 'État :', 'Prêt estimé :', 'Estimation :', 'Nouvelles du technicien', 'Des questions ?', 'pas trouvé cette réparation', 'Vérifiez le lien ou appelez la boutique']) {
    assert.ok(trackJs.includes(fr), 'missing French string in track.js: ' + fr);
  }
  for (const en of ['Repair ${', 'Status:', 'Estimated ready:', 'Estimate:', 'Updates from the technician', 'Questions?', 'We couldn']) {
    assert.ok(!trackJs.includes(en), 'English string still present in track.js: ' + en);
  }
});

test('staff-only documents stay in English', () => {
  // The purchase order is staff-facing: its title is not translated.
  assert.match(js, /docHead\('Purchase order'/);
});
