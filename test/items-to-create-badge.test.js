'use strict';
// "Items to create" button: the pending count is an app-icon style
// notification badge (2026-12-16) — a bright red circle with the count
// in bold white, overlapping the button's top-right corner, instead of
// a plain " (n)" appended to the label. At 0 the badge is absent (the
// span stays empty and CSS hides it). These tests fail without the
// change: the count is back inside the label text, or the badge CSS is
// missing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const appCss = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.css'), 'utf8');

test('Items to create button carries an empty badge span, label stays clean', () => {
  assert.ok(appJs.includes('id="tocreate">Items to create<span id="tocreate-n" class="tocreate-badge"></span>'), 'button must hold the badge span after the label');
  assert.ok(!appJs.includes('` (${rows.length})`'), 'the count must no longer be appended to the label');
  assert.ok(appJs.includes('b.textContent = rows.length'), 'the count fills the badge span with the bare number');
});

test('Badge is a red notification circle overlapping the button corner (CSS)', () => {
  assert.match(appCss, /#tocreate \{ position: relative; \}/, 'button must anchor the badge');
  const badge = appCss.match(/\.tocreate-badge \{([^}]*)\}/);
  assert.ok(badge, 'badge rule must exist');
  assert.match(badge[1], /position: absolute/, 'badge overlaps the button');
  assert.match(badge[1], /top: -8px; right: -8px/, 'badge sits on the top-right corner');
  assert.match(badge[1], /border-radius: 999px/, 'badge is a circle/pill');
  assert.match(badge[1], /background: #fa3e3e/, 'badge is bright notification red');
  assert.match(badge[1], /color: #fff/, 'count is white');
  assert.match(badge[1], /font-weight: 700/, 'count is bold');
  assert.match(badge[1], /text-align: center/, 'count is centred');
  assert.match(appCss, /\.tocreate-badge:empty \{ display: none; \}/, 'no badge when the count is 0');
});
