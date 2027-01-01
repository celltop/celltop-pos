'use strict';
// POS model families in Case/Temper only, Phones flat (owner,
// 2026-12-15): in the merged case category, the model level shows
// the families (generations) first, and only a family that really
// has variants opens a variant level (13 → 13, 13 Mini, 13 Pro,
// 13 Pro Max). A family with a single variant goes straight to the
// products. Family membership comes from the real model values of
// the subcategory, the same way posModels derives the models — but
// the VARIANTS are read off the product NAMES (itemFamilyVariant):
// in Case/Temper the model field holds only the generation, so
// "Case iphone 13 pro" (model "13") is the 13 Pro variant of the
// 13 family. A name with no readable suffix for the clicked
// generation falls back to the base variant, so every item of a
// family stays reachable under exactly one variant. Phones does
// NOT group: selling a phone, he wants the full model names flat
// after the brand — iPhone 15 next to iPhone 15 Pro Max — and a
// click goes straight to that model's products.
// All the picker pills run at their first size again (a 2/3
// scale-down and a double-up of the model pills both came and went).
//
// The same file pins the sold-device rule for the navigation: models,
// families and variants are derived from the sellable items only, so
// a sold device (stock 0) creates none of them — the owner saw a
// "17 Pro Max" button in Phones → Apple with none in stock, from a
// sold device whose product tile was already hidden. A product at
// stock 0 still creates its model (it can be reordered).
//
// The e line (owner, 2026-12-15, after lot 42): a name segment that
// glues the letter "e" to its generation ("16e", "17e") is that
// family's e variant — its tile reads "16e" and sits right after
// the base variant, before Mini/Pro.
//
// The field layer (owner, 2026-12-31): when an item's model field
// names complete variants of one family ("17, 17 Pro"), the item
// belongs under EVERY one of them (itemFamilyVariants) — the
// grouped glass of item 2 was invisible under the plain 17 because
// the name reading alone parked it under "17 Pro". A field naming
// only the bare generation keeps the one-variant name reading.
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

const { posModels, posFamilies, posFamilyItems, itemFamilyVariant, itemFamilyVariants, filterPosItems, FAMILY_CATS, familyNav } = new Function(`
  ${extractStatement(posJs, 'itemModels')}
  ${extractStatement(posJs, 'genValue')}
  ${extractStatement(posJs, 'modelCompare')}
  ${extractStatement(posJs, 'posModels')}
  ${extractBlock(posJs, 'modelFamily')}
  ${extractBlock(posJs, 'familyGen')}
  ${extractStatement(posJs, 'nameTokens')}
  ${extractStatement(posJs, 'SUFFIX_WORDS')}
  ${extractBlock(posJs, 'suffixAfter')}
  ${extractStatement(posJs, 'suffixAttached')}
  ${extractBlock(posJs, 'itemFamilyVariant')}
  ${extractBlock(posJs, 'itemFamilyVariants')}
  ${extractStatement(posJs, 'VARIANT_ORDER')}
  ${extractBlock(posJs, 'variantRank')}
  ${extractStatement(posJs, 'posFamilyItems')}
  ${extractBlock(posJs, 'posFamilies')}
  ${extractStatement(posJs, 'FAMILY_CATS')}
  ${extractStatement(posJs, 'familyNav')}
  ${extractBlock(posJs, 'filterPosItems')}
  return { posModels, posFamilies, posFamilyItems, itemFamilyVariant, itemFamilyVariants, filterPosItems, FAMILY_CATS, familyNav };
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
  // Case/Temper → Apple stores only the generation in the model field.
  // The fixture names here are the helper's plain "category + model"
  // strings, which carry no variant suffix, so every family still has
  // one variant and goes straight to the products — newest first,
  // X line after 11, SE last. (With the shop's real product names the
  // variant level opens: see the production-names test below.)
  const appleModels = ['11', '11,XR', '11,XS,X', '12', '13', '14,13', '15,14,13', '16', '17', '18,17', '5', '8,7,6', '8,7,SE', 'XR'];
  const appleItems = appleModels.map((m) => item('Case/Temper', 'Apple', m));
  const appleFamilies = posFamilies(appleItems, 'Case/Temper', 'Apple');
  assert.deepEqual(appleFamilies.map((f) => f.label), ['18', '17', '16', '15', '14', '13', '12', '11', 'X', 'XR', 'XS', '8', '7', '6', '5', 'SE']);
  assert.ok(appleFamilies.every((f) => f.variants.length === 1), 'no variant level when the names carry no suffix');
  // Case/Temper → Samsung has real variant families. Variant tiles
  // run in shelf order — base, Mini, Pro, Pro Max, Plus, Ultra, FE —
  // so the S21 family lists S21+ before S21 Ultra.
  const samsungModels = ['A13', 'A15', 'A16/A17', 'A33', 'A52', 'A53', 'A56/A36', 'A57', 'Note 20', 'Note 20 Ultra', 'S20', 'S21 Ultra', 'S21+', 'S22 Ultra', 'S26', 'S26 Ultra'];
  const samsungItems = samsungModels.map((m) => item('Case/Temper', 'Samsung', m));
  const samsung = byLabel(posFamilies(samsungItems, 'Case/Temper', 'Samsung'));
  assert.deepEqual(samsung['S21'], ['S21+', 'S21 Ultra']);
  assert.deepEqual(samsung['Note 20'], ['Note 20', 'Note 20 Ultra']);
  assert.deepEqual(samsung['S26'], ['S26', 'S26 Ultra']);
  // Combined values name several models in one string: they stay
  // their own family rather than being split on a guess.
  assert.deepEqual(samsung['A16/A17'], ['A16/A17']);
  assert.deepEqual(samsung['A56/A36'], ['A56/A36']);
  assert.deepEqual(samsung['S22 Ultra'], ['S22 Ultra']);
});

// The shop's real Case/Temper items (production API pull, 2026-12-15):
// [name, model field, subcategory]. The model field holds only the
// generation — the variants live in the names.
const REAL_CT = [
  ['Case  iPhone 16e / iPhone 17e', '17,16', 'Apple'],
  ['Case iphone 11 pro /X/XS', '11', 'Apple'],
  ['Case iphone 11 pro Max', '11', 'Apple'],
  ['Case iphone 12 / 12 pro', '12', 'Apple'],
  ['Case iphone 12 pro Max', '12', 'Apple'],
  ['Case iphone 13 pro', '13', 'Apple'],
  ['Case iphone 13 pro Max', '13', 'Apple'],
  ['Case iphone 13/14/15', '15,14,13', 'Apple'],
  ['Case iphone 14 pro', '14', 'Apple'],
  ['Case iphone 14 pro Max', '14', 'Apple'],
  ['Case iphone 14+/15+', '15,14', 'Apple'],
  ['Case iphone 15 pro', '15', 'Apple'],
  ['Case iphone 15 pro Max', '15', 'Apple'],
  ['Case iphone 16 ', '16', 'Apple'],
  ['Case iphone 16 +', '16', 'Apple'],
  ['Case iphone 16 pro', '16', 'Apple'],
  ['Case iphone 16 pro Max', '16', 'Apple'],
  ['Case iphone 17', '17', 'Apple'],
  ['Case iphone 17 air', '17', 'Apple'],
  ['Case iphone 17 pro / 18 pro', '18,17', 'Apple'],
  ['Case iphone 17 pro max  / 18 pro max ', '18,17', 'Apple'],
  ['Case iphone 18 duo ', '18', 'Apple'],
  ['Case iphone 7/8/SE', '8,7,SE', 'Apple'],
  ['Case iphone XR', 'XR', 'Apple'],
  ['Case iphone XR / 11 ', '11', 'Apple'],
  ['OTTER Symmetry 12 pro max ', '12', 'Apple'],
  ['OTTER Symmetry 13 pro max ', '13', 'Apple'],
  ['OTTER Symmetry 14+ /  15+', '15,14', 'Apple'],
  ['OTTER Symmetry XR', 'XR', 'Apple'],
  ['OTTER defender 12 / 12PRO', '12', 'Apple'],
  ['OTTER defender 12 pro max ', '12', 'Apple'],
  ['OTTER defender 13 pro max ', '13', 'Apple'],
  ['OTTER defender 13/14/15', '15,14,13', 'Apple'],
  ['OTTER defender 14 PRO', '14', 'Apple'],
  ['iPhone 11 Pro Max Tempered Glass', '11', 'Apple'],
  ['iPhone 12 / 12 pro Tempered Glass', '12', 'Apple'],
  ['iPhone 12 mini Tempered Glass', '12', 'Apple'],
  ['iPhone 12 pro Max Tempered Glass', '12', 'Apple'],
  ['iPhone 13 pro max / 14+ Tempered Glass', '14,13', 'Apple'],
  ['iPhone 13/13p/14/16e/17e  Tempered Glass', '17,16,14,13', 'Apple'],
  ['iPhone 14 pro Tempered Glass', '14', 'Apple'],
  ['iPhone 15/15 pro 16/ Tempered Glass', '16,15', 'Apple'],
  ['iPhone 17 / 18 pro max  Tempered Glass', '18,17', 'Apple'],
  ['iPhone 18 Pro / 17 Pro / 17 / 16 Pro Tempered Glass', '18,17,16', 'Apple'],
  ['iPhone 5s Tempered Glass', '5', 'Apple'],
  ['iPhone 6+/7+8+ Tempered Glass', '8,7,6', 'Apple'],
  ['iPhone 7/8/SE Tempered Glass', '8,7,SE', 'Apple'],
  ['iPhone X/XS/11pro Tempered Glass', '11,XS,X', 'Apple'],
  ['iPhone XR/11 Tempered Glass', '11,XR', 'Apple'],
  ['Case pixel 9a', '9a', 'Google'],
  ['Google Pixel 6 Tempered Glass', '6', 'Google'],
  ['Google Pixel 9 Pro XL / 10 Pro XL / 11 Pro XL Tempered Glas', 'Google Pixel 9 Pro XL / 10 Pro XL / 11 Pro XL ', 'Google'],
  ['A16 Tempered Glass', 'A16/A17', 'Samsung'],
  ['Case A15', 'A15', 'Samsung'],
  ['Case A16/A17', 'A16/A17', 'Samsung'],
  ['Case A33', 'A33', 'Samsung'],
  ['Case A52 ', 'A52', 'Samsung'],
  ['Case A53 ', 'A53', 'Samsung'],
  ['Case A56/A36', 'A56/A36', 'Samsung'],
  ['Case A57', 'A57', 'Samsung'],
  ['Case Note 20', 'Note 20', 'Samsung'],
  ['Case Note 20 Ultra', 'Note 20 Ultra', 'Samsung'],
  ['Case S21 Ultra', 'S21 Ultra', 'Samsung'],
  ['Case S21+', 'S21+', 'Samsung'],
  ['Case S22 Ultra', 'S22 Ultra', 'Samsung'],
  ['Case S26', 'S26', 'Samsung'],
  ['Case S26 Ultra', 'S26 Ultra', 'Samsung'],
  ['case A13', 'A13', 'Samsung'],
  ['case s20', 'S20', 'Samsung'],
].map(([name, model, subcategory], i) => ({ id: i + 1, name, model, subcategory, category: 'Case/Temper', kind: 'product', stock: 3 }));
const underVariant = (items, sub, famKey, variant) => {
  const fam = posFamilies(items, 'Case/Temper', sub).find((f) => f.key === famKey);
  return posFamilyItems(items, 'Case/Temper', sub, fam).filter((i) => itemFamilyVariant(i, fam) === variant).map((i) => i.name);
};
// The till's real membership since 2026-12-31: an item shows under
// a variant when itemFamilyVariants lists it (the model field can
// put one grouped item under several variants of a family).
const underVariants = (items, sub, famKey, variant) => {
  const fam = posFamilies(items, 'Case/Temper', sub).find((f) => f.key === famKey);
  return posFamilyItems(items, 'Case/Temper', sub, fam).filter((i) => itemFamilyVariants(i, fam).includes(variant)).map((i) => i.name);
};

test('variants from real names: family 13 opens 13 / 13 Pro / 13 Pro Max', () => {
  // The owner's exact ask: Case/Temper → Apple → 13 must show the
  // variants before the items. There is no 13 Mini product in the
  // shop, so no 13 Mini tile — only the variants that really have
  // an item.
  const f13 = posFamilies(REAL_CT, 'Case/Temper', 'Apple').find((f) => f.key === '13');
  assert.deepEqual(f13.variants, ['13', '13 Pro', '13 Pro Max']);
  assert.deepEqual(underVariant(REAL_CT, 'Apple', '13', '13 Pro'), ['Case iphone 13 pro']);
  assert.deepEqual(underVariant(REAL_CT, 'Apple', '13', '13 Pro Max'), [
    'Case iphone 13 pro Max', 'OTTER Symmetry 13 pro max ', 'OTTER defender 13 pro max ', 'iPhone 13 pro max / 14+ Tempered Glass',
  ]);
  // The multi-generation names carry no 13 suffix on their 13
  // segment, so they sit under the base variant.
  assert.deepEqual(underVariant(REAL_CT, 'Apple', '13', '13'), [
    'Case iphone 13/14/15', 'OTTER defender 13/14/15', 'iPhone 13/13p/14/16e/17e  Tempered Glass',
  ]);
});

test('variants from real names: the e line — 16e under 16, 17e under 17, right after the base', () => {
  // The owner's catch (2026-12-15, after lot 42): Case/Temper →
  // Apple → 16 showed 16 / 16 Pro / 16 Pro Max / 16 Plus but no
  // 16e, and family 17 had no 17e either — the parser did not know
  // the "e" glued to the generation in the names ("Case iPhone 16e
  // / iPhone 17e", the shared tempered glass). The e variant sits
  // right after the base tile, before Mini/Pro.
  const apple = posFamilies(REAL_CT, 'Case/Temper', 'Apple');
  assert.deepEqual(apple.find((f) => f.key === '16').variants, ['16', '16e', '16 Pro', '16 Pro Max', '16 Plus']);
  assert.deepEqual(apple.find((f) => f.key === '17').variants, ['17', '17e', '17 Pro', '17 Pro Max', '17 Air']);
  // The two real items that carry the e models: each sits under the
  // e variant of BOTH families its name covers (one variant per
  // family, like every grouped name).
  assert.deepEqual(underVariant(REAL_CT, 'Apple', '16', '16e'), [
    'Case  iPhone 16e / iPhone 17e', 'iPhone 13/13p/14/16e/17e  Tempered Glass',
  ]);
  assert.deepEqual(underVariant(REAL_CT, 'Apple', '17', '17e'), [
    'Case  iPhone 16e / iPhone 17e', 'iPhone 13/13p/14/16e/17e  Tempered Glass',
  ]);
  // The shared glass keeps its old homes in its other families: its
  // 13 and 14 segments carry no readable suffix, so base as before.
  assert.ok(underVariant(REAL_CT, 'Apple', '13', '13').includes('iPhone 13/13p/14/16e/17e  Tempered Glass'));
  assert.ok(underVariant(REAL_CT, 'Apple', '14', '14').includes('iPhone 13/13p/14/16e/17e  Tempered Glass'));
});

test('variants from real names: Samsung S21 and Note 20, shelf order', () => {
  const samsung = posFamilies(REAL_CT, 'Case/Temper', 'Samsung');
  assert.deepEqual(samsung.find((f) => f.key === 's21').variants, ['S21+', 'S21 Ultra']);
  assert.deepEqual(samsung.find((f) => f.key === 'note 20').variants, ['Note 20', 'Note 20 Ultra']);
  assert.deepEqual(underVariant(REAL_CT, 'Samsung', 's21', 'S21+'), ['Case S21+']);
  assert.deepEqual(underVariant(REAL_CT, 'Samsung', 's21', 'S21 Ultra'), ['Case S21 Ultra']);
});

test('variants from real names: a grouped name gives each family its own segment', () => {
  // "Case iphone 17 pro / 18 pro" is filed under both generations;
  // each family reads the variant from its own segment of the name.
  assert.deepEqual(underVariant(REAL_CT, 'Apple', '17', '17 Pro'), [
    'Case iphone 17 pro / 18 pro', 'iPhone 18 Pro / 17 Pro / 17 / 16 Pro Tempered Glass',
  ]);
  assert.deepEqual(underVariant(REAL_CT, 'Apple', '18', '18 Pro'), [
    'Case iphone 17 pro / 18 pro', 'iPhone 18 Pro / 17 Pro / 17 / 16 Pro Tempered Glass',
  ]);
  assert.deepEqual(underVariant(REAL_CT, 'Apple', '18', '18 Pro Max'), [
    'Case iphone 17 pro max  / 18 pro max ', 'iPhone 17 / 18 pro max  Tempered Glass',
  ]);
  // "… / 14+" reads as the Plus variant of family 14 (Apple spells
  // it out; only the Samsung S line keeps the "+").
  assert.deepEqual(underVariant(REAL_CT, 'Apple', '14', '14 Plus'), [
    'Case iphone 14+/15+', 'OTTER Symmetry 14+ /  15+', 'iPhone 13 pro max / 14+ Tempered Glass',
  ]);
});

test('variants: the model field wins when it names one complete variant (the TGP-170 glass)', () => {
  // The owner's case (2026-12-21): item 109 is filed '17 Pro Max' in
  // its models, but its name spells '18' right after the '17', so the
  // name reading alone parks it under the plain 17 and he could not
  // find it under 17 Pro Max. The model field is the truth.
  const glass = { id: 9001, name: 'iPhone 17 18 max Tempered Glass', model: '17 Pro Max', subcategory: 'Apple', category: 'Case/Temper', kind: 'product', stock: 7 };
  const items = [...REAL_CT, glass];
  const f17 = posFamilies(items, 'Case/Temper', 'Apple').find((f) => f.key === '17');
  assert.ok(f17.variants.includes('17 Pro Max'));
  assert.equal(itemFamilyVariant(glass, f17), '17 Pro Max');
  assert.deepEqual(underVariant(items, 'Apple', '17', '17 Pro Max').filter((n) => n === glass.name), [glass.name]);
  assert.ok(!underVariant(items, 'Apple', '17', '17').includes(glass.name), 'the glass must not sit under the plain 17 any more');
});

test('variants: a grouped item is filed under every variant its model field names in the family', () => {
  // The shop's item 2: one glass for 18 Pro / 17 Pro / 17 / 16 Pro.
  // Its model field names two values inside family 17 ('17' and
  // '17 Pro') and two inside family 16 ('16' and '16 Pro'): the
  // field is the truth, so the glass belongs under BOTH tiles of
  // each family (owner, 2026-12-31 — the name reading alone parked
  // it under '17 Pro' and it was invisible under the plain 17).
  // Family 18 names only the bare generation in the field, so it
  // keeps the name reading: '18 Pro', from its own segment.
  const grouped = { id: 9002, name: 'iPhone 18 Pro / 17 Pro / 17 / 16 Pro Tempered Glass', model: '18,17,16,16 Pro,17 Pro', subcategory: 'Apple', category: 'Case/Temper', kind: 'product', stock: 16 };
  const items = [...REAL_CT, grouped];
  const fam = (k) => posFamilies(items, 'Case/Temper', 'Apple').find((f) => f.key === k);
  assert.deepEqual(itemFamilyVariants(grouped, fam('17')), ['17', '17 Pro']);
  assert.deepEqual(itemFamilyVariants(grouped, fam('16')), ['16', '16 Pro']);
  assert.deepEqual(itemFamilyVariants(grouped, fam('18')), ['18 Pro']);
  // The single-variant helper is unchanged: it still reads the name.
  assert.equal(itemFamilyVariant(grouped, fam('17')), '17 Pro');
  // And the till's own membership: the glass shows under both 17 tiles.
  assert.ok(underVariants(items, 'Apple', '17', '17').includes(grouped.name));
  assert.ok(underVariants(items, 'Apple', '17', '17 Pro').includes(grouped.name));
});

test('variants: the plain 17 tile shows the grouped glass, not only the case (owner screenshot, 2026-12-31)', () => {
  // The owner's screenshot: Case/Temper → Apple → 17 → 17 showed
  // only "Case iphone 17" — the grouped tempered glass (live item 2,
  // model field as pulled that night) was missing even though its
  // field names the plain 17.
  const items = [
    { id: 1, name: 'Case iphone 17', model: '17', subcategory: 'Apple', category: 'Case/Temper', kind: 'product', stock: 21 },
    { id: 2, name: 'iPhone 18 Pro / 17 Pro / 17 / 16 Pro Tempered Glass', model: '17,16,16 Pro,17 Pro', subcategory: 'Apple', category: 'Case/Temper', kind: 'product', stock: 10 },
  ];
  assert.deepEqual(underVariants(items, 'Apple', '17', '17'), ['Case iphone 17', 'iPhone 18 Pro / 17 Pro / 17 / 16 Pro Tempered Glass']);
  assert.deepEqual(underVariants(items, 'Apple', '17', '17 Pro'), ['iPhone 18 Pro / 17 Pro / 17 / 16 Pro Tempered Glass']);
  assert.deepEqual(underVariants(items, 'Apple', '16', '16'), ['iPhone 18 Pro / 17 Pro / 17 / 16 Pro Tempered Glass']);
  assert.deepEqual(underVariants(items, 'Apple', '16', '16 Pro'), ['iPhone 18 Pro / 17 Pro / 17 / 16 Pro Tempered Glass']);
});

test('variants from real names: single-variant families stay direct', () => {
  const apple = posFamilies(REAL_CT, 'Case/Temper', 'Apple');
  // XR: every name is the plain model — one variant, labelled by it.
  const xr = apple.find((f) => f.key === 'xr');
  assert.deepEqual(xr.variants, ['XR']);
  assert.equal(xr.label, 'XR');
  // "iPhone 5s" never spells a bare "5": the item falls back to the
  // base variant instead of getting lost.
  const f5 = apple.find((f) => f.key === '5');
  assert.deepEqual(f5.variants, ['5']);
  // Combined model values stay their own family with no variant
  // level, exactly as before.
  const samsung = posFamilies(REAL_CT, 'Case/Temper', 'Samsung');
  assert.deepEqual(samsung.find((f) => f.key === 'a16/a17').variants, ['A16/A17']);
  const google = posFamilies(REAL_CT, 'Case/Temper', 'Google');
  const xl = google.find((f) => f.key.startsWith('google pixel 9'));
  assert.equal(xl.variants.length, 1);
});

test('variants from real names: every item is reachable under exactly one variant per family', () => {
  for (const sub of ['Apple', 'Samsung', 'Google']) {
    for (const fam of posFamilies(REAL_CT, 'Case/Temper', sub)) {
      const famItems = posFamilyItems(REAL_CT, 'Case/Temper', sub, fam);
      const seen = new Map();
      for (const v of fam.variants) {
        for (const i of famItems.filter((x) => itemFamilyVariant(x, fam) === v)) {
          assert.ok(!seen.has(i.id), `${i.name} appears under two variants of ${fam.label}`);
          seen.set(i.id, v);
        }
      }
      assert.equal(seen.size, famItems.length, `family ${fam.label}: some item is under no variant`);
    }
  }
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
