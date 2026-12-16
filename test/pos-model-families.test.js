'use strict';
// POS model families in Case/Temper only, Phones flat (owner,
// 2026-12-15): in the merged case category, the model level shows
// the families (generations) first, and only a family that really
// has variants opens a variant level (13 → 13, 13 Mini, 13 Pro,
// 13 Pro Max). A family with a single variant goes straight to the
// products. Families and variants are derived from the real model
// values of the subcategory, the same way posModels derives the
// models. Phones does NOT group: selling a phone, he wants the full
// model names flat after the brand — iPhone 15 next to iPhone 15
// Pro Max — and a click goes straight to that model's products.
// All the picker pills run at their first size again (a 2/3
// scale-down and a double-up of the model pills both came and went).
//
// The same file pins the sold-device rule for the navigation: models,
// families and variants are derived from the sellable items only, so
// a sold device (stock 0) creates none of them — the owner saw a
// "17 Pro Max" button in Phones → Apple with none in stock, from a
// sold device whose product tile was already hidden. A product at
// stock 0 still creates its model (it can be reordered).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.css'), 'utf8');
const posJs = js.slice(js.indexOf('async function pagePOS'), js.indexOf('// ------------------------------------------------------------------ invoices'));
assert.ok(posJs.length > 1000, 'pagePOS slice found');

// Extract `const name = ...;` — a single statement ending at its semicolon.
function extractStatement(src, name) {
  const marker = 'const ' + name + ' = ';
  const start = src.indexOf(marker);
  assert.notEqual(start, -1, name + ' missing from public/app.js');
  const end = src.indexOf(';', start);
  assert.notEqual(end, -1, 'could not find the end of ' + name);
  return src.slice(start, end + 1);
}

// Extract `const name = (...) => { ... };` by brace counting.
function extractBlock(src, name) {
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
  return src.slice(start, end + 1);
}

const { posModels, posFamilies, filterPosItems, FAMILY_CATS, familyNav } = new Function(`
  ${extractStatement(posJs, 'itemModels')}
  ${extractStatement(posJs, 'genValue')}
  ${extractStatement(posJs, 'modelCompare')}
  ${extractStatement(posJs, 'posModels')}
  ${extractBlock(posJs, 'modelFamily')}
  ${extractBlock(posJs, 'posFamilies')}
  ${extractStatement(posJs, 'FAMILY_CATS')}
  ${extractStatement(posJs, 'familyNav')}
  ${extractBlock(posJs, 'filterPosItems')}
  return { posModels, posFamilies, filterPosItems, FAMILY_CATS, familyNav };
`)();

const item = (category, subcategory, model, extra = {}) => ({ name: `${category} ${model}`, category, subcategory, kind: 'product', stock: 3, model, ...extra });
const byLabel = (families) => Object.fromEntries(families.map((f) => [f.label, f.variants]));

test('families: the 13 family opens its four variants, base first (short forms)', () => {
  const items = ['13 Mini', '13', '13 Pro', '13 Pro Max', '14'].map((m) => item('Case/Temper', 'Apple', m));
  const families = posFamilies(items, 'Case/Temper', 'Apple');
  const f13 = families.find((f) => f.key === '13');
  assert.equal(f13.label, '13');
  assert.deepEqual(f13.variants, ['13', '13 Mini', '13 Pro', '13 Pro Max']);
  // The single-variant family is labelled by the model itself.
  assert.deepEqual(byLabel(families)['14'], ['14']);
});

test('Phones has no family level: the full model names list flat after the brand', () => {
  // The gate itself: only the merged case category groups.
  assert.deepEqual(FAMILY_CATS, ['Case/Temper', 'Cases', 'Tempered Glass']);
  assert.equal(familyNav('Case/Temper'), true);
  assert.equal(familyNav('Phones'), false);
  assert.equal(familyNav('Accessories'), false);
  // The production model values (API pull, 2026-12-15), all devices
  // in stock: Phones → Apple shows them all, flat, newest first —
  // iPhone 15 directly next to iPhone 15 Pro Max, no "iPhone 15"
  // generation tile to click through first.
  const models = ['iPhone 11', 'iPhone 11 Pro', 'iPhone 11 Pro Max', 'iPhone 12', 'iPhone 13', 'iPhone 15', 'iPhone 15 Pro Max', 'iPhone 16', 'iPhone 16 Pro', 'iPhone 17 Pro', 'iPhone 17 Pro Max', 'iPhone 8 Plus', 'iPhone SE 3 2022', 'iPhone XR', 'iPhone XS'];
  const items = models.map((m) => item('Phones', 'Apple', m, { kind: 'device', stock: 1 }));
  assert.deepEqual(posModels(items, 'Phones', 'Apple'), [
    'iPhone 17 Pro', 'iPhone 17 Pro Max', 'iPhone 16', 'iPhone 16 Pro',
    'iPhone 15', 'iPhone 15 Pro Max', 'iPhone 13', 'iPhone 12',
    'iPhone 11', 'iPhone 11 Pro', 'iPhone 11 Pro Max', 'iPhone 8 Plus',
    'iPhone SE 3 2022', 'iPhone XR', 'iPhone XS',
  ]);
});

test('families: the shop\u2019s real Case/Temper models (generations, Samsung variants)', () => {
  // Case/Temper → Apple stores only the generation in the model field,
  // so every family there has one variant and goes straight to the
  // products — newest first, X line after 11, SE last.
  const appleModels = ['11', '11,XR', '11,XS,X', '12', '13', '14,13', '15,14,13', '16', '17', '18,17', '5', '8,7,6', '8,7,SE', 'XR'];
  const appleItems = appleModels.map((m) => item('Case/Temper', 'Apple', m));
  const appleFamilies = posFamilies(appleItems, 'Case/Temper', 'Apple');
  assert.deepEqual(appleFamilies.map((f) => f.label), ['18', '17', '16', '15', '14', '13', '12', '11', 'X', 'XR', 'XS', '8', '7', '6', '5', 'SE']);
  assert.ok(appleFamilies.every((f) => f.variants.length === 1), 'no variant level in Case/Temper → Apple today');
  // Case/Temper → Samsung has real variant families.
  const samsungModels = ['A13', 'A15', 'A16/A17', 'A33', 'A52', 'A53', 'A56/A36', 'A57', 'Note 20', 'Note 20 Ultra', 'S20', 'S21 Ultra', 'S21+', 'S22 Ultra', 'S26', 'S26 Ultra'];
  const samsungItems = samsungModels.map((m) => item('Case/Temper', 'Samsung', m));
  const samsung = byLabel(posFamilies(samsungItems, 'Case/Temper', 'Samsung'));
  assert.deepEqual(samsung['S21'], ['S21 Ultra', 'S21+']);
  assert.deepEqual(samsung['Note 20'], ['Note 20', 'Note 20 Ultra']);
  assert.deepEqual(samsung['S26'], ['S26', 'S26 Ultra']);
  // Combined values name several models in one string: they stay
  // their own family rather than being split on a guess.
  assert.deepEqual(samsung['A16/A17'], ['A16/A17']);
  assert.deepEqual(samsung['A56/A36'], ['A56/A36']);
  assert.deepEqual(samsung['S22 Ultra'], ['S22 Ultra']);
});

test('families: XS and XS Max group together, XR and X stand alone', () => {
  const items = ['XS', 'XS Max', 'XR', 'X'].map((m) => item('Case/Temper', 'Apple', m));
  const families = byLabel(posFamilies(items, 'Case/Temper', 'Apple'));
  assert.deepEqual(families['XS'], ['XS', 'XS Max']);
  assert.deepEqual(families['XR'], ['XR']);
  assert.deepEqual(families['X'], ['X']);
});

test('sold devices create no model, family or variant at the till', () => {
  // The owner's bug: item 175, an iPhone 17 Pro Max device, is sold
  // (stock 0) — its tile was already hidden, but the model still
  // showed in the navigation.
  const sold = [
    item('Phones', 'Apple', 'iPhone 17 Pro Max', { kind: 'device', stock: 0 }),
    item('Phones', 'Apple', 'iPhone 17 Pro', { kind: 'device', stock: 1 }),
  ];
  assert.deepEqual(posModels(sold, 'Phones', 'Apple'), ['iPhone 17 Pro']);
  // Families derive from the same sellable-only model list, so the
  // sold model is absent from Case/Temper's levels too.
  const families = posFamilies(sold, 'Phones', 'Apple');
  assert.ok(!JSON.stringify(families).includes('17 Pro Max'), 'the sold model appears nowhere in the navigation');
  // The same model back in stock: it returns to the flat list.
  const restocked = [
    item('Phones', 'Apple', 'iPhone 17 Pro Max', { kind: 'device', stock: 1 }),
    item('Phones', 'Apple', 'iPhone 17 Pro', { kind: 'device', stock: 1 }),
  ];
  assert.deepEqual(posModels(restocked, 'Phones', 'Apple'), ['iPhone 17 Pro', 'iPhone 17 Pro Max']);
  // A product at stock 0 keeps its model: it can be reordered.
  const productOut = [item('Case/Temper', 'Apple', '13', { kind: 'product', stock: 0 })];
  assert.deepEqual(posModels(productOut, 'Case/Temper', 'Apple'), ['13']);
});

test('filterPosItems: a family list matches any of its variants', () => {
  const items = [
    { name: 'Case 13', category: 'Case/Temper', subcategory: 'Apple', kind: 'product', stock: 1, model: '13' },
    { name: 'Case 13 Pro', category: 'Case/Temper', subcategory: 'Apple', kind: 'product', stock: 1, model: '13 Pro' },
    { name: 'Case 14', category: 'Case/Temper', subcategory: 'Apple', kind: 'product', stock: 1, model: '14' },
    { name: 'Glass 13/14', category: 'Case/Temper', subcategory: 'Apple', kind: 'product', stock: 1, model: '13,14' },
  ];
  // "All" at the variant level passes the family's whole variant list.
  assert.deepEqual(filterPosItems(items, '', 'Case/Temper', 'Apple', ['13', '13 Pro']).map((i) => i.name), ['Case 13', 'Case 13 Pro', 'Glass 13/14']);
  // A single model name still filters exactly as before.
  assert.deepEqual(filterPosItems(items, '', 'Case/Temper', 'Apple', '13').map((i) => i.name), ['Case 13', 'Glass 13/14']);
});

test('markup: family and variant rows for Case/Temper, flat model pills for Phones', () => {
  assert.match(posJs, /<div id="models"><\/div><div id="variants"><\/div>/);
  assert.match(posJs, /const drawFamilies = \(\) => \{/);
  assert.match(posJs, /const drawVariants = \(\) => \{/);
  assert.match(posJs, /data-family="\$\{esc\(k\)\}"/);
  assert.match(posJs, /activeModel = fam && fam\.variants\.length === 1 \? fam\.variants\[0\] : null;/);
  // The flat branch: outside the family categories the model row is
  // one pill per full model name, straight from posModels.
  const drawFamilies = extractBlock(posJs, 'drawFamilies');
  assert.ok(drawFamilies.includes('if (!familyNav(activeCategory))'), 'drawFamilies branches on familyNav');
  assert.ok(drawFamilies.includes('posModels(items, activeCategory, activeSubcategory)'), 'the flat branch lists posModels');
  assert.ok(drawFamilies.includes('data-model="${esc(s)}"'), 'the flat branch renders model pills');
  // The breadcrumb walks category → brand → family → variant in the
  // family categories, and category → brand → model in the flat ones.
  const crumbs = extractBlock(posJs, 'drawCrumbs');
  assert.ok(crumbs.includes('level: 3') && crumbs.includes('level: 4'), 'crumbs reach the family and variant levels');
  assert.ok(crumbs.includes('activeFamily = null; activeModel = null;'), 'a crumb jump clears the family with the model');
  assert.ok(crumbs.includes('!familyNav(activeCategory)'), 'flat categories get their model crumb at level 3');
});

test('model pills are back at the original size — no double-size class anywhere', () => {
  assert.match(css, /\.pos-pill \{[^}]*padding: 8px 16px;[^}]*font-size: 14px;/);
  assert.ok(!css.includes('pos-pill-lg') && !css.includes('pos-pills-lg'), 'the doubled pill classes are gone from the CSS');
  assert.ok(!posJs.includes('pos-pill-lg') && !posJs.includes('pos-pills-lg'), 'the doubled pill classes are gone from the markup');
  // The category and brand cards are back at their first size too.
  assert.match(css, /\.pos-cats \{[^}]*minmax\(128px, 1fr\)/);
  assert.match(css, /\.pos-brand-logo \{ height: 52px;/);
});
