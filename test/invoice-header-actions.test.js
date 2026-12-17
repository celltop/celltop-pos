// Invoice page header layout (Malek, 2026-12-17): after a sale, the
// Void button sits completely on the LEFT of the header bar — far from
// the other actions, so it is never tapped by mistake — and the far
// RIGHT carries an ✕ that closes the invoice view. Before this, Void
// was the last button of the right-hand action group.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const appJs = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const start = appJs.indexOf('async function pageInvoice(');
const end = appJs.indexOf('async function', start + 10);
const body = appJs.slice(start, end > start ? end : undefined);

test('the invoice header puts Void in the left group, before the actions', () => {
  const voidAt = body.indexOf('id="void"');
  const actionsAt = body.indexOf('class="actions"');
  assert.ok(voidAt > -1, 'the Void button exists');
  assert.ok(actionsAt > -1, 'the actions group exists');
  assert.ok(voidAt < actionsAt, 'Void comes before the right-hand actions');
});

test('the invoice header ends with an ✕ close button that leaves the page', () => {
  assert.match(body, /id="closeinv"[^>]*>✕<\/button>/, 'an ✕ close button is rendered');
  assert.match(body, /\$\('#closeinv'\)\.onclick/, 'the close button is wired');
  assert.match(body, /history\.back\(\)/, 'closing goes back to where the cashier came from');
});
