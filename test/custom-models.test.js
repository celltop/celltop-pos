'use strict';
// Custom models (owner, 2026-12-21): the built-in catalog in the web
// app stops at the models known when it shipped, so the item form can
// add a model the catalog does not know yet. The model is saved on
// the server, per brand, and offered in the form from then on, on
// every device. Saving the same model again — in any case — returns
// the row already there instead of doubling it. These tests pin the
// route roles, the migration and the HTTP behaviour.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('routes: custom models are read at tech level, written at manager level, like items', () => {
  const api = fs.readFileSync(path.join(__dirname, '..', 'src', 'api.js'), 'utf8');
  assert.match(api, /add\('GET', '\/custom-models', 'tech', \(c\) => S\.listCustomModels\(\)\);/);
  assert.match(api, /add\('POST', '\/custom-models', 'manager', \(c\) => S\.saveCustomModel\(c\.body\)\);/);
  const services = fs.readFileSync(path.join(__dirname, '..', 'src', 'services.js'), 'utf8');
  assert.match(services, /function listCustomModels\(\)/);
  assert.match(services, /function saveCustomModel\(/);
});

test('migration appends the custom_models table at the end', () => {
  const db = fs.readFileSync(path.join(__dirname, '..', 'src', 'db.js'), 'utf8');
  assert.match(db, /CREATE TABLE custom_models/);
  // Appended after the stock_moves cost migration, never inserted
  // before an older one.
  assert.ok(db.indexOf('CREATE TABLE custom_models') > db.indexOf('ALTER TABLE stock_moves ADD COLUMN cost'), 'custom_models migration must be appended after the stock_moves cost one');
});

// ------------------------------------------------------------------ HTTP
// Runs against a fresh Node server by default, or against any running
// instance with TEST_URL (e.g. `npx wrangler dev` then
// `TEST_URL=http://localhost:8787 npm test`).
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'orp-custom-models-test-'));
const app = process.env.TEST_URL ? null : require('../server');

let base; let server; let cookie = '';
const call = async (method, url, body, headers = {}, _retried = false) => {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const res = { status: r.status, body: await r.json() };
  // Another test file signs the shared owner out mid-run (app.test.js
  // calls POST /logout, which bumps session_version and kills every
  // session of that user): sign in again and retry the call once.
  if (res.status === 401 && !_retried && !url.endsWith('/api/login') && !url.endsWith('/api/setup')) {
    const l = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD }, {}, true);
    if (l.status === 200) return call(method, url, body, headers, true);
  }
  return res;
};

const EMAIL = 'o@x.com'; const PASSWORD = 'password123'; // same as app.test.js

test.before(async () => {
  if (!app) { base = process.env.TEST_URL.replace(/\/$/, ''); return; }
  server = app.listen(0); await new Promise((r) => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server?.close());

let loggedIn = false;
async function login() {
  if (loggedIn) return; // setup can only happen once; call() re-logs on 401
  loggedIn = true;
  if (app) {
    const s = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
    assert.equal(s.status, 200, JSON.stringify(s.body));
  } else {
    // Shared instance: another test file may still be setting it up, so
    // wait for setup to finish instead of racing it — and never attempt
    // a second setup while the other file asserts its own succeeds.
    for (let i = 0; i < 120; i++) {
      const st = await call('GET', '/api/status');
      if (st.body.setup_required === false) break;
      if (i === 119) {
        const s = await call('POST', '/api/setup', { name: 'Owner', email: EMAIL, password: PASSWORD, store_name: 'Test Shop' });
        assert.equal(s.status, 200, JSON.stringify(s.body));
        break;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  const r = await call('POST', '/api/login', { email: EMAIL, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.body));
}

test('a custom model is saved, listed, and never doubled', async () => {
  await login();
  const created = await call('POST', '/api/custom-models', { brand: 'Apple', name: 'iPhone 18 Pro Max' });
  assert.equal(created.status, 200, JSON.stringify(created.body));
  assert.equal(created.body.brand, 'Apple');
  assert.equal(created.body.name, 'iPhone 18 Pro Max');
  assert.ok(created.body.id > 0);
  // Same model, shouted in another case, under the brand in another
  // case: the existing row comes back, spelling and all.
  const again = await call('POST', '/api/custom-models', { brand: 'apple', name: 'IPHONE 18 PRO MAX' });
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.equal(again.body.id, created.body.id);
  assert.equal(again.body.brand, 'Apple');
  assert.equal(again.body.name, 'iPhone 18 Pro Max');
  // The list holds it exactly once, and a model of another brand is
  // its own row even with a lookalike name.
  const other = await call('POST', '/api/custom-models', { brand: 'Samsung', name: 'Galaxy S27 Ultra' });
  assert.equal(other.status, 200, JSON.stringify(other.body));
  const list = (await call('GET', '/api/custom-models')).body;
  assert.equal(list.filter((r) => r.brand === 'Apple' && r.name === 'iPhone 18 Pro Max').length, 1);
  assert.ok(list.some((r) => r.brand === 'Samsung' && r.name === 'Galaxy S27 Ultra'));
});

test('a custom model needs a brand and a non-empty name', async () => {
  await login();
  assert.equal((await call('POST', '/api/custom-models', { brand: 'Apple', name: '   ' })).status, 400);
  assert.equal((await call('POST', '/api/custom-models', { brand: 'Apple' })).status, 400);
  assert.equal((await call('POST', '/api/custom-models', { name: 'iPhone 18' })).status, 400);
  assert.equal((await call('POST', '/api/custom-models', {})).status, 400);
});
