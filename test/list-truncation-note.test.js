'use strict';
// Browsing caps on the big lists (audit 2026-12-17, right after the
// 200-item trap): tickets browse at 200 of 4,076, customers at 50 of
// 3,391, invoices at 200. Unlike items (205 rows, 94 Ko), loading
// these whole would ship megabytes and thousands of DOM rows, so the
// cap stays — search runs server-side before the limit and finds
// everything. What must not stay is the silence: each list asks for
// one extra row and says when it is showing a truncated page.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

test('tickets list detects truncation and says so', () => {
  assert.match(appJs, /limit: '201'/);
  assert.match(appJs, /Showing the first 200 — search or filter to find the rest\./);
});

test('customers page detects truncation and says so', () => {
  assert.match(appJs, /GET\('\/customers\?limit=51&q='/);
  assert.match(appJs, /Showing 50 — search by name or phone to find anyone\./);
});

test('invoices list detects truncation and says so', () => {
  assert.match(appJs, /to: \$\('#to'\)\.value, limit: '201'/);
  assert.match(appJs, /Showing the first 200 — search or pick dates to find the rest\./);
});
