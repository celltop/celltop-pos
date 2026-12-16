'use strict';
// POS one level at a time (owner, 2026-12-15): the picker used to stack
// the three levels — categories, subcategories, models — one under the
// other. The owner wants only the level he is choosing at on screen:
// picking a category hides the category cards so the subcategories get
// the whole view, picking a subcategory hides that row for the models,
// and picking a model leaves the products. The breadcrumb stays and is
// the way back. The visibility rule is a pure helper (navShown) inside
// pagePOS, extracted and run here like the other POS helper tests, and
// syncNav applies it to the three rows after every redraw.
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

const { BRAND_CATS, brandLogo, posSubcategories, navShown } = new Function(`
  ${escLine}
  ${extractStatement(posJs, 'BRAND_CATS')}
  ${extractBlock(posJs, 'BRAND_LOGOS')}
  ${extractBlock(posJs, 'brandLogo')}
  ${extractStatement(posJs, 'posSubcategories')}
  ${extractStatement(posJs, 'navShown')}
  return { BRAND_CATS, brandLogo, posSubcategories, navShown };
`)();

test('one level at a time: navShown truth table over the three selections', () => {
  // Nothing picked: the category cards alone.
  assert.deepEqual(navShown(null, null, null, 0, 0), { cats: true, subcats: false, models: false });
  // Category picked: its level disappears, the subcategories take the view.
  assert.deepEqual(navShown('Case/Temper', null, null, 3, 0), { cats: false, subcats: true, models: false });
  // Subcategory picked: that row disappears, the models take the view.
  assert.deepEqual(navShown('Case/Temper', 'Apple', null, 3, 5), { cats: false, subcats: false, models: true });
  // Model picked: every level is gone, the products are the view.
  assert.deepEqual(navShown('Case/Temper', 'Apple', '15', 3, 5), { cats: false, subcats: false, models: false });
  // "All" counts as picked at both levels — straight to the products.
  assert.deepEqual(navShown('Case/Temper', '', null, 3, 0), { cats: false, subcats: false, models: false });
  assert.deepEqual(navShown('Phones', 'Apple', '', 4, 6), { cats: false, subcats: false, models: false });
  // A category with no subcategories goes straight to its products.
  assert.deepEqual(navShown('Services', null, null, 0, 0), { cats: false, subcats: false, models: false });
  // A subcategory with no models goes straight to its products too.
  assert.deepEqual(navShown('Accessories', 'Cables', null, 6, 0), { cats: false, subcats: false, models: false });
});

test('one level at a time: syncNav drives the three rows and runs on every redraw', () => {
  assert.match(posJs, /const syncNav = \(\) => \{/);
  assert.match(posJs, /catsRow\.style\.display = shown\.cats \? '' : 'none'/);
  assert.match(posJs, /subRow\.style\.display = shown\.subcats \? '' : 'none'/);
  assert.match(posJs, /modelRow\.style\.display = shown\.models \? '' : 'none'/);
  // drawCrumbs is called by drawCats and drawModels (and drawSubcats
  // ends in drawModels), so ending drawCrumbs with syncNav re-applies
  // the visibility after every click and every crumb jump.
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
