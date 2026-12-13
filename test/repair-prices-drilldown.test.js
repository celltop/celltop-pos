'use strict';
// Repair Prices drill-down (lot 19, 2026-12-13). Malek's design: brand
// buttons, then model buttons, then the model's services, each line with
// its own Create ticket button. Create ticket opens the new-ticket form
// prefilled from that price (#/tickets/new?price=ID). The quick pick on
// the new-ticket form became a search box instead of one dropdown holding
// every price (598 entries after the Amelia import). This test fails
// without the change: none of these markers exist in app.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const appCss = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.css'), 'utf8');

test('prices page drills down brand, then model, then services', () => {
  assert.ok(appJs.includes('data-brand'), 'brand tiles exist');
  assert.ok(appJs.includes('data-model'), 'model tiles exist');
  assert.ok(appJs.includes('← All brands'), 'back to brands exists');
});

test('Apple gets iPhone and iPad subcategories', () => {
  assert.ok(appJs.includes('data-sub'), 'subcategory tiles exist');
  assert.ok(appJs.includes('const subcats'), 'families derived from model names');
});

test('each service line shows a stock box for its linked part', () => {
  assert.ok(appJs.includes('Stock : ${p.part_stock}'), 'stock count box exists');
  assert.ok(appJs.includes('<th>Stock</th>'), 'stock column exists');
});

test('each service line has its own Create ticket button', () => {
  assert.ok(appJs.includes('href="#/tickets/new?price=${p.id}">Create ticket</a>'));
});

test('new ticket form applies the price from the URL', () => {
  assert.ok(appJs.includes("if (pre.get('price')) applyPrice("));
});

test('quick pick is a search box, not a giant dropdown', () => {
  assert.ok(appJs.includes('id="ppq"'), 'search input exists');
  assert.ok(!appJs.includes('<select id="pp">'), 'old dropdown is gone');
  assert.ok(appCss.includes('.ppmenu'), 'results menu is styled');
});
