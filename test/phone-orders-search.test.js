'use strict';
// Phone Orders search + "Not in stock yet only" (owner, 2026-12-30):
// the page keeps its purchase-date order; a search box (model,
// tracking, order number, supplier, colour, storage, note — the
// till's word rule) and a toggle that hides the units already in
// stock filter the rows in place, like "Low stock only" in
// Inventory. Client-side only, so these tests pull the matcher out
// of public/app.js and run it, and check the controls are wired.
// They fail without the change: no matcher, no controls.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

function extractFn(name, src) {
  const start = src.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} missing from public/app.js`);
  let depth = 0; let end = -1;
  for (let k = start; k < src.length; k++) {
    if (src[k] === '{') depth++;
    if (src[k] === '}') { depth--; if (depth === 0) { end = k + 1; break; } }
  }
  assert.notEqual(end, -1, `could not find the end of ${name}`);
  return src.slice(start, end);
}

test('phoneOrderMatches: by model, tracking fragment, order, supplier — whole phrase or every word', () => {
  // The matcher reads the supplier through the code maps, so the
  // extraction carries them along.
  const constOf = (name) => { const s = js.indexOf(`const ${name} = `); assert.notEqual(s, -1, `${name} missing`); return js.slice(s, js.indexOf('};', s) + 2); };
  const snippet = [constOf('PO_SOURCE_LABELS'), constOf('PO_SOURCE_NAMES'), extractFn('poSourceLabel', js), extractFn('phoneOrderMatches', js)].join('\n');
  const phoneOrderMatches = new Function(snippet + '; return phoneOrderMatches;')();
  const s24 = { source: 'bestbuy', order_ref: '1033120800', model: 'Galaxy S24', storage: '128 Go', color: 'Noir fantôme', tracking: '520999209783,520999209809', note: '' };
  const fe = { source: 'bestbuy', order_ref: '1033120800', model: 'Galaxy S23 FE', storage: '128 Go', color: 'Menthe', tracking: '520999209783,520999209817', note: '' };
  const tt = { source: '2ndturn', order_ref: 'TT-991', model: 'iPhone 15 Pro Max', storage: '512 Go', color: 'Titane', tracking: '520993538286', note: ' Jamais expédié' };

  assert.equal(phoneOrderMatches(s24, ''), true, 'empty query shows everything');
  assert.equal(phoneOrderMatches(s24, 's24'), true, 'model fragment');
  assert.equal(phoneOrderMatches(s24, '209809'), true, 'tracking fragment');
  assert.equal(phoneOrderMatches(fe, '209809'), false, 'a number the row does not carry does not match');
  assert.equal(phoneOrderMatches(s24, '1033120800'), true, 'order number');
  assert.equal(phoneOrderMatches(s24, 'best buy'), true, 'supplier name');
  assert.equal(phoneOrderMatches(tt, 'best buy'), false, 'the other supplier does not match');
  assert.equal(phoneOrderMatches(tt, '2nd turn'), true, '2nd Turn by its name');
  assert.equal(phoneOrderMatches(tt, '2ndturn'), false, 'the raw source code is not the searchable name');
  assert.equal(phoneOrderMatches(s24, 's24 noir'), true, 'every word, across fields');
  assert.equal(phoneOrderMatches(s24, 'noir s24'), true, 'word order does not matter');
  assert.equal(phoneOrderMatches(fe, 's24 noir'), false, 'one missing word kills the match');
  assert.equal(phoneOrderMatches(s24, 'S24 NOIR'), true, 'case does not matter');
  assert.equal(phoneOrderMatches(tt, 'expédié'), true, 'the note is searchable');
});

test('the Phone Orders page wires the search box and the not-in-stock toggle to its rows', () => {
  assert.ok(js.includes('id="poq"'), 'search input on the page');
  assert.ok(js.includes('id="ponotstock"'), 'toggle on the page');
  assert.ok(js.includes('Not in stock yet only'), 'toggle label, mirroring Low stock only');
  assert.ok(js.includes('data-porow="${o.id}"'), 'each row is addressable by the filter');
  assert.ok(js.includes("(!notOnly || o.status !== 'en_stock') && phoneOrderMatches(o, q)"), 'the toggle hides stocked rows and the query matches the rest');
  assert.ok(js.includes('id="pomatch"'), 'an empty state shows when nothing matches');
});
