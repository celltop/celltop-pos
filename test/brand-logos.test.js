'use strict';
// Laptop brand logos at the till (2026-12-17). The till's brand cards
// show the official gray brand logos (BRAND_LOGOS in app.js, copied
// from Wikimedia Commons, never redrawn). Apple was already there from
// the phone brands; the Laptop category brought Acer, HP and ASUS,
// which fell back to plain text. These tests fail without the change:
// BRAND_LOGOS has no acer, hp or asus key.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

function loadBrandLogo() {
  const start = appJs.indexOf('const BRAND_CATS');
  const end = appJs.indexOf('// Text search, category, subcategory and model filters');
  assert.ok(start >= 0 && end > start, 'BRAND_LOGOS block exists in app.js');
  const esc = (s) => String(s ?? '');
  return new Function('esc', `${appJs.slice(start, end)}\nreturn { BRAND_LOGOS, brandLogo, BRAND_CATS };`)(esc);
}

test('the laptop brands have logos, like the phone brands', () => {
  const { BRAND_LOGOS, brandLogo } = loadBrandLogo();
  for (const key of ['acer', 'hp', 'asus', 'apple', 'lenovo']) {
    assert.ok(BRAND_LOGOS[key], `BRAND_LOGOS.${key} exists`);
    assert.match(BRAND_LOGOS[key], /<svg/, `${key} is an SVG logo`);
    assert.match(BRAND_LOGOS[key], /#8a8a8a/, `${key} uses the house gray`);
  }
  assert.match(brandLogo('Lenovo'), /<svg/);
  assert.match(brandLogo('Acer'), /<svg/);
  assert.match(brandLogo('HP'), /<svg/);
  assert.match(brandLogo('ASUS'), /<svg/);
  assert.match(brandLogo('Apple'), /<svg/);
});

test('Laptop is a brand-led category, so its brands render as logo cards like Phones', () => {
  const { BRAND_CATS } = loadBrandLogo();
  assert.ok(BRAND_CATS.includes('Laptop'), 'BRAND_CATS includes Laptop');
  assert.ok(BRAND_CATS.includes('Phones'), 'BRAND_CATS still includes Phones');
});

test('a brand without a logo still falls back to its name in text', () => {
  const { brandLogo } = loadBrandLogo();
  assert.match(brandLogo('Marque Inconnue'), /pos-wordmark/);
  assert.match(brandLogo('Marque Inconnue'), /Marque Inconnue/);
});
