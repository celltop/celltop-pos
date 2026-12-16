'use strict';
// POS one level at a time (owner, 2026-12-15): the picker used to stack
// the levels — categories, subcategories, models — one under the
// other. The owner wants only the level he is choosing at on screen:
// picking a category hides the category cards so the subcategories get
// the whole view, picking a subcategory hides that row for the model
// families, picking a family with variants hides that row for the
// variants, and picking a variant leaves the products. The breadcrumb
// stays and is the way back. The visibility rule is a pure helper
// (navShown) inside pagePOS, extracted and run here like the other
// POS helper tests, and syncNav applies it to the rows after every
// redraw.
//
// The same file pins the brand-logo chain for Case/Temper: the owner
// reported seeing the official brand logos only under Phones. The
// helpers are extracted and RUN against the shop's real subcategory
// values (production, 2026-12-15: Case/Temper → Apple 49, Samsung 17,
// Google 3), so a category-value or matching slip that dropped
// Case/Temper back to text would fail here, not just look right in a
// static check.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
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

// Extract `const name = (...) => { ... };` or an object literal by brace counting.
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

// esc lives on one line of app.js; take the whole line (a naive
// semicolon cut would stop inside its '&amp;' replacement string).
const escLine = js.slice(js.indexOf('const esc = '), js.indexOf('\n', js.indexOf('const esc = ')));

const { BRAND_CATS, brandLogo, posSubcategories, navShown, familyNav } = new Function(`
  ${escLine}
  ${extractStatement(posJs, 'BRAND_CATS')}
  ${extractBlock(posJs, 'BRAND_LOGOS')}
  ${extractBlock(posJs, 'brandLogo')}
  ${extractStatement(posJs, 'posSubcategories')}
  ${extractStatement(posJs, 'navShown')}
  ${extractStatement(posJs, 'FAMILY_CATS')}
  ${extractStatement(posJs, 'familyNav')}
  return { BRAND_CATS, brandLogo, posSubcategories, navShown, familyNav };
`)();

test('one level at a time: navShown truth table over the selections', () => {
  // Nothing picked: the category cards alone.
  assert.deepEqual(navShown(null, null, null, null, 0, 0, 0), { cats: true, subcats: false, models: false, variants: false });
  // Category picked: its level disappears, the subcategories take the view.
  assert.deepEqual(navShown('Case/Temper', null, null, null, 3, 0, 0), { cats: false, subcats: true, models: false, variants: false });
  // Subcategory picked: that row disappears, the families take the view.
  assert.deepEqual(navShown('Case/Temper', 'Apple', null, null, 3, 16, 0), { cats: false, subcats: false, models: true, variants: false });
  // Family with variants picked: that row disappears, the variants take the view.
  assert.deepEqual(navShown('Case/Temper', 'Apple', '13', null, 3, 16, 4), { cats: false, subcats: false, models: false, variants: true });
  // Variant picked: every level is gone, the products are the view.
  assert.deepEqual(navShown('Case/Temper', 'Apple', '13', '13 Pro', 3, 16, 4), { cats: false, subcats: false, models: false, variants: false });
  // A family with a single variant sets the model itself — no variant level.
  assert.deepEqual(navShown('Case/Temper', 'Apple', '13', '13', 3, 16, 1), { cats: false, subcats: false, models: false, variants: false });
  // "All" counts as picked at every level — straight to the products.
  assert.deepEqual(navShown('Case/Temper', '', null, null, 3, 0, 0), { cats: false, subcats: false, models: false, variants: false });
  assert.deepEqual(navShown('Phones', 'Apple', '', '', 4, 6, 0), { cats: false, subcats: false, models: false, variants: false });
  assert.deepEqual(navShown('Phones', 'Apple', 'iphone 13', '', 4, 10, 4), { cats: false, subcats: false, models: false, variants: false });
  // A category with no subcategories goes straight to its products.
  assert.deepEqual(navShown('Services', null, null, null, 0, 0, 0), { cats: false, subcats: false, models: false, variants: false });
  // A subcategory with no models goes straight to its products too.
  assert.deepEqual(navShown('Accessories', 'Cables', null, null, 6, 0, 0), { cats: false, subcats: false, models: false, variants: false });
});

test('one level at a time: Phones is flat — the model row stays until a model is picked', () => {
  // The gate: Phones never groups, Case/Temper does.
  assert.equal(familyNav('Phones'), false);
  assert.equal(familyNav('Case/Temper'), true);
  // Brand picked in Phones: the full model names take the view (the
  // flat flag keeps the model row up while no model is picked).
  assert.deepEqual(navShown('Phones', 'Apple', null, null, 4, 10, 0, true), { cats: false, subcats: false, models: true, variants: false });
  // Model picked: the row disappears, the products are the view.
  assert.deepEqual(navShown('Phones', 'Apple', null, 'iPhone 15', 4, 10, 0, true), { cats: false, subcats: false, models: false, variants: false });
  // "All" models counts as picked too — straight to the products.
  assert.deepEqual(navShown('Phones', 'Apple', null, '', 4, 10, 0, true), { cats: false, subcats: false, models: false, variants: false });
  // syncNav feeds navShown the flat flag from the active category.
  assert.ok(posJs.includes('!familyNav(activeCategory)'), 'syncNav derives the flat flag from familyNav');
});

test('one level at a time: syncNav drives the rows and runs on every redraw', () => {
  assert.match(posJs, /const syncNav = \(\) => \{/);
  assert.match(posJs, /catsRow\.style\.display = shown\.cats \? '' : 'none'/);
  assert.match(posJs, /subRow\.style\.display = shown\.subcats \? '' : 'none'/);
  assert.match(posJs, /modelRow\.style\.display = shown\.models \? '' : 'none'/);
  assert.match(posJs, /variantRow\.style\.display = shown\.variants \? '' : 'none'/);
  // drawCrumbs is called by drawCats and drawVariants (and drawSubcats
  // ends in drawFamilies, which ends in drawVariants), so ending
  // drawCrumbs with syncNav re-applies the visibility after every
  // click and every crumb jump.
  const crumbs = extractBlock(posJs, 'drawCrumbs');
  assert.ok(crumbs.includes('syncNav();'), 'drawCrumbs re-applies the level visibility');
  // The breadcrumb itself is never hidden — it is the way back.
  assert.ok(!/crumbs.*style\.display/.test(posJs), 'breadcrumb row is never display-toggled');
});

test('Case/Temper level 2: brand cards carry the official SVG logos, not the text fallback', () => {
  // Fixture shaped like the shop's real inventory (production counts in
  // the header comment): the merged category's subcategories are brands.
  const items = [
    { category: 'Case/Temper', subcategory: 'Apple', model: '15' },
    { category: 'Case/Temper', subcategory: 'Apple', model: '13' },
    { category: 'Case/Temper', subcategory: 'Samsung', model: 'S24' },
    { category: 'Case/Temper', subcategory: 'Google', model: '9a' },
    { category: 'Phones', subcategory: 'Apple', model: 'iPhone 15' },
    { category: 'Phones', subcategory: 'Motorola', model: 'Edge 2024' },
    { category: 'Accessories', subcategory: 'Cables', model: '' },
  ];
  assert.deepEqual(posSubcategories(items, 'Case/Temper'), ['Apple', 'Google', 'Samsung']);
  // The category value itself takes the brand-card branch…
  assert.ok(BRAND_CATS.includes('Case/Temper'), 'Case/Temper renders brand cards');
  assert.ok(BRAND_CATS.includes('Phones'), 'Phones renders brand cards');
  // …while the type-led categories stay on pills, by design.
  for (const c of ['Accessories', 'Lucky/Chatr', 'Services']) {
    assert.ok(!BRAND_CATS.includes(c), `${c} stays on subcategory pills`);
  }
  // …and each of its real subcategories resolves to its official logo.
  for (const brand of ['Apple', 'Samsung', 'Google', 'Motorola']) {
    const html = brandLogo(brand);
    assert.ok(html.startsWith('<svg'), `${brand} renders its SVG logo`);
    assert.ok(html.includes('fill="#8a8a8a"'), `${brand} logo keeps the website gray`);
    assert.ok(html.includes(`aria-label="${brand}"`), `${brand} logo is the ${brand} mark`);
    assert.ok(!html.includes('pos-wordmark'), `${brand} must not fall back to the text wordmark`);
  }
  // The text fallback still exists — for a brand the site has no logo for.
  const fallback = brandLogo('LG');
  assert.ok(fallback.includes('pos-wordmark') && fallback.includes('>LG<'), 'unknown brand falls back to its name');
  // And drawSubcats really feeds those subcategories through brandLogo
  // on pos-brand-card buttons when the branch is taken.
  const drawSubcats = extractBlock(posJs, 'drawSubcats');
  assert.ok(drawSubcats.includes('BRAND_CATS.includes(activeCategory)'), 'drawSubcats branches on BRAND_CATS');
  assert.ok(drawSubcats.includes('pos-brand-card') && drawSubcats.includes('brandLogo(s)'), 'brand branch renders cards with brandLogo(s)');
});
