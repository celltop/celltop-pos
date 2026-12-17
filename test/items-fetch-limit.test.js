'use strict';
// The 200-item trap (bug found live 2026-12-17). The items API defaults
// to a 200-row page (searchItems in src/services.js). The inventory
// page already asks for limit=5000, but the till and four other screens
// fetched a bare GET('/items') — so the day the inventory crossed 200
// items, the newest ones (a Galaxy S24 added that morning, two
// MacBooks, a laptop sleeve) silently vanished from the Point of Sale
// while staying perfectly visible in Inventory. Malek reported "je
// trouve pas" for the S24. Every items fetch in app.js must carry the
// wide limit. This test fails without the fix: bare GET('/items')
// calls are present in app.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

test('no bare GET(\'/items\') fetch remains in app.js', () => {
  assert.ok(!appJs.includes("GET('/items')"), 'every items fetch asks for limit=5000');
  assert.ok(appJs.includes("GET('/items?limit=5000')"), 'the wide fetch is in use');
});

test('the till itself fetches the wide list', () => {
  const start = appJs.indexOf('async function pagePOS');
  const end = appJs.indexOf('async function', start + 10);
  const body = appJs.slice(start, end > start ? end : undefined);
  assert.match(body, /GET\('\/items\?limit=5000'\)/, 'pagePOS loads all items');
});

// The same trap in the three remaining screens (found right after the
// till fix, deployed as lot 50): the Inventory list itself, the Add
// item picker on tickets, and the linked-part picker in Repair
// Prices. Every '/items' fetch in app.js must carry the wide limit.
test('every items fetch carries the wide limit — inventory list, pickers included', () => {
  const fetches = appJs.match(/GET\('\/items(\?[^']*)?'\)/g) || [];
  assert.ok(fetches.length >= 7, 'the items fetches are found');
  for (const f of fetches) assert.ok(f.includes('limit=5000'), `fetch without the wide limit: ${f}`);
  assert.match(appJs, /limit: '5000'/, 'the inventory list passes the limit in its query params');
  assert.match(appJs, /GET\('\/items\?limit=5000&q=' \+ encodeURIComponent/, 'the Add item picker searches the wide list');
});
