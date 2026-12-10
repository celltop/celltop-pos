'use strict';
// Cash at the till: the amount due is a NUMBER, never a formatted string.
// money() returns a string ("CA$11.50") and has no .toFixed() —
// 2026-12-08 the deployed till crashed on every cash sale with
// "due.toFixed is not a function" because due was money(...).
// Regression test for that exact case: one ordinary product in the
// cart, no ticket, Cash. Extracts the cash branch out of pagePOS
// (same approach as the receipt tests in french-customer-text.test.js)
// and runs it with stubbed prompt/alert.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// The cash branch, from `if (method === 'cash')` to the credit branch
// (Debit has no prompt; Credit asks for the card reference, like the old
// Card button did before Debit/Credit replaced it at the till, lot 7).
function extractCashBranch(src) {
  const start = src.indexOf("if (method === 'cash')");
  assert.notEqual(start, -1, 'cash branch missing from pagePOS in public/app.js');
  const end = src.indexOf("if (method === 'credit')", start);
  assert.notEqual(end, -1, 'credit branch missing after the cash branch');
  return src.slice(start, end);
}

// Like the real money() in public/app.js: a formatted STRING, not a number.
const moneyStub = (n) => `$${(Number(n) || 0).toFixed(2)}`;

// One ordinary product at 10.00 $, taxes excluded:
// 10.00 + TPS 5 % (0.50) + TVQ 9.975 % (1.00) = 11.50 $ due.
const TOTAL = 11.5;

function runCashBranch(given) {
  let promptDefault;
  let alerted = null;
  const prompt = (_text, def) => { promptDefault = def; return given; };
  const alert = (msg) => { alerted = msg; };
  const branch = extractCashBranch(js);
  const run = new Function('method', 'total', 'money', 'prompt', 'alert', branch);
  run('cash', TOTAL, moneyStub, prompt, alert);
  return { promptDefault, alerted };
}

test('cash sale: due is a number, prompt default and change are correct', () => {
  const { promptDefault, alerted } = runCashBranch('20.00');
  assert.equal(promptDefault, '11.50', 'prompt default must be total.toFixed(2)');
  assert.equal(alerted, 'Change due: $8.50');
});

test('cash sale: exact amount shows no change', () => {
  const { alerted } = runCashBranch('11.50');
  assert.equal(alerted, null);
});

test('cash sale: less than the total is refused, not a crash', () => {
  assert.throws(
    () => runCashBranch('5'),
    /Cash received is less than the total/,
  );
});

test('cash sale: cancelling the prompt aborts without a crash', () => {
  const { promptDefault, alerted } = runCashBranch(null);
  assert.equal(promptDefault, '11.50');
  assert.equal(alerted, null);
});

test('POS has no trace of the ticket-sale code that wrapped due in money()', () => {
  const posStart = js.indexOf('async function pagePOS');
  assert.notEqual(posStart, -1, 'pagePOS missing from public/app.js');
  const posEnd = js.indexOf('async function pageTicket', posStart);
  const pos = js.slice(posStart, posEnd === -1 ? undefined : posEnd);
  for (const gone of ['ticketDeposit', 'saleTicketId', 'ticketBillable', 'ticketSaleError', 'addTicket', 'clearTicket', 'ticket_tax_inclusive', 'id="tq"', 'Add ticket', 'due = money(']) {
    assert.ok(!pos.includes(gone), 'POS still contains ticket-sale code: ' + gone);
  }
  // The cash prompt defaults to a number's toFixed, never money()'s.
  assert.ok(pos.includes('total.toFixed(2)'), 'cash prompt must default to total.toFixed(2)');
  assert.ok(!/money\([^;]{0,60}\)\s*\.\s*toFixed/.test(pos), 'a money() result is .toFixed() in the POS');
});
