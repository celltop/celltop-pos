/* OpenRepairPOS web app — plain JavaScript, no build step. Edit and reload. */
'use strict';

// ------------------------------------------------------------------ helpers
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let S = {}; // settings
let ME = null;
const money = (n) => new Intl.NumberFormat(undefined, { style: 'currency', currency: S.currency || 'USD' }).format(Number(n) || 0);
const dt = (s) => (s ? new Date(s.includes('T') || s.endsWith('Z') ? s : s.replace(' ', 'T') + 'Z').toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
const d = (s) => (s ? new Date(s.length === 10 ? s + 'T12:00' : s.replace(' ', 'T') + (s.includes('T') ? '' : 'Z')).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '');
// Local calendar date (YYYY-MM-DD) in the browser's time zone, optionally offset by days.
const localDate = (d = new Date(), addDays = 0) => { const x = new Date(d); x.setDate(x.getDate() + addDays); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const today = () => localDate();
const isRole = (r) => ({ tech: 1, manager: 2, admin: 3 }[ME?.role] >= { tech: 1, manager: 2, admin: 3 }[r]);

// Canonical model catalog for the item form's model chips, copied from
// the website plugin's model list (230 models, official names). The
// till does NOT use this list — it keeps deriving its buttons from the
// items themselves. Only the item form reads it, so a model is picked
// from the catalog instead of being typed freehand.
const MODEL_CATALOG = {
  Apple: [
    'MacBook Air 13 2020', 'MacBook Air 13 M3', 'MacBook Air 13 M4', 'MacBook Air 15 M3',
    'MacBook Air 15 M4', 'MacBook Air M1', 'MacBook Air M2', 'MacBook Pro 13 M1', 'MacBook Pro 13 M2',
    'MacBook Pro 14 M3', 'MacBook Pro 14 M4', 'MacBook Pro 16 M4', 'iPad 10', 'iPad 2025', 'iPad 5',
    'iPad 6', 'iPad 7', 'iPad 8', 'iPad 9', 'iPad Air 11 2024', 'iPad Air 3', 'iPad Air 4', 'iPad Air 5',
    'iPad Mini 1', 'iPad Mini 2', 'iPad Mini 2024', 'iPad Mini 3', 'iPad Mini 4', 'iPad Mini 5',
    'iPad Mini 6', 'iPad Pro 11 2024', 'iPad Pro 12.9 2022', 'iPhone 11', 'iPhone 11 Pro',
    'iPhone 11 Pro Max', 'iPhone 12', 'iPhone 12 Mini', 'iPhone 12 Pro', 'iPhone 12 Pro Max', 'iPhone 13',
    'iPhone 13 Mini', 'iPhone 13 Pro', 'iPhone 13 Pro Max', 'iPhone 14', 'iPhone 14 Plus', 'iPhone 14 Pro',
    'iPhone 14 Pro Max', 'iPhone 15', 'iPhone 15 Plus', 'iPhone 15 Pro', 'iPhone 15 Pro Max', 'iPhone 16',
    'iPhone 16 Plus', 'iPhone 16 Pro', 'iPhone 16 Pro Max', 'iPhone 16e', 'iPhone 17', 'iPhone 17 Pro',
    'iPhone 17 Pro Max', 'iPhone 5', 'iPhone 5C', 'iPhone 5S', 'iPhone 6', 'iPhone 6 Plus', 'iPhone 6S',
    'iPhone 6S Plus', 'iPhone 7', 'iPhone 7 Plus', 'iPhone 8', 'iPhone 8 Plus', 'iPhone Air', 'iPhone SE',
    'iPhone SE 2016', 'iPhone SE 2020', 'iPhone SE 3 2022', 'iPhone X', 'iPhone XR', 'iPhone XS',
    'iPhone XS Max',
  ],
  Samsung: [
    'Galaxy A03', 'Galaxy A03 Core', 'Galaxy A03s', 'Galaxy A04', 'Galaxy A04e', 'Galaxy A04s', 'Galaxy A06',
    'Galaxy A10', 'Galaxy A10e', 'Galaxy A10s', 'Galaxy A11', 'Galaxy A12', 'Galaxy A13', 'Galaxy A13 5G',
    'Galaxy A14 5G', 'Galaxy A15', 'Galaxy A16', 'Galaxy A20', 'Galaxy A21s', 'Galaxy A25', 'Galaxy A30',
    'Galaxy A32', 'Galaxy A33', 'Galaxy A34', 'Galaxy A35', 'Galaxy A50', 'Galaxy A51', 'Galaxy A52',
    'Galaxy A53', 'Galaxy A54', 'Galaxy A55', 'Galaxy A70', 'Galaxy A71', 'Galaxy A73', 'Galaxy M54',
    'Galaxy Note 10', 'Galaxy Note 10 Plus', 'Galaxy Note 20', 'Galaxy Note 20 Ultra', 'Galaxy Note 8',
    'Galaxy Note5', 'Galaxy Note9', 'Galaxy Note9 Plus', 'Galaxy S10', 'Galaxy S10 5G', 'Galaxy S10 Plus',
    'Galaxy S10e', 'Galaxy S20', 'Galaxy S20 FE', 'Galaxy S20 Plus', 'Galaxy S20 Ultra', 'Galaxy S21',
    'Galaxy S21 FE 5G', 'Galaxy S21 Plus', 'Galaxy S21 Ultra', 'Galaxy S22', 'Galaxy S22 Plus',
    'Galaxy S22 Ultra', 'Galaxy S23', 'Galaxy S23 FE', 'Galaxy S23 Plus', 'Galaxy S23 Ultra', 'Galaxy S24',
    'Galaxy S24 FE', 'Galaxy S24 Plus', 'Galaxy S24 Ultra', 'Galaxy S25', 'Galaxy S25 Edge',
    'Galaxy S25 Plus', 'Galaxy S25 Ultra', 'Galaxy S6', 'Galaxy S6 Edge', 'Galaxy S7', 'Galaxy S7 Edge',
    'Galaxy S8', 'Galaxy S8 Plus', 'Galaxy S9', 'Galaxy S9 Plus', 'Galaxy Tab A7', 'Galaxy Tab A8',
    'Galaxy Tab A9 Plus', 'Galaxy Tab S10 Plus', 'Galaxy Tab S5e', 'Galaxy Tab S6', 'Galaxy Tab S6 Lite',
    'Galaxy Tab S7', 'Galaxy Tab S7 Plus', 'Galaxy Tab S8', 'Galaxy Tab S9', 'Galaxy Z Flip4',
    'Galaxy Z Flip5', 'Galaxy Z Flip6', 'Galaxy Z Fold5', 'Galaxy Z Fold6',
  ],
  Google: [
    'Pixel 10', 'Pixel 10 Pro', 'Pixel 10 Pro XL', 'Pixel 10a', 'Pixel 11', 'Pixel 11 Pro',
    'Pixel 11 Pro XL', 'Pixel 2', 'Pixel 2 XL', 'Pixel 3', 'Pixel 3 XL', 'Pixel 3a', 'Pixel 3a XL',
    'Pixel 4', 'Pixel 4 XL', 'Pixel 4a', 'Pixel 6', 'Pixel 6 Pro', 'Pixel 6a', 'Pixel 7', 'Pixel 7 Pro',
    'Pixel 7a', 'Pixel 8', 'Pixel 8 Pro', 'Pixel 8a', 'Pixel 9', 'Pixel 9 Pro', 'Pixel 9 Pro XL', 'Pixel 9a',
    'Pixel Fold',
  ],
  Motorola: [
    'Moto Edge 2023', 'Moto Edge 2024', 'Moto G 5G 2023', 'Moto G 5G 2024', 'Moto G Play 2024',
    'Moto G Power 5G 2023', 'Moto G Power 5G 2024', 'Moto G Stylus 5G 2023', 'Moto G Stylus 5G 2024',
    'Moto G54', 'Moto G84',
  ],
};
// Short form of a model name, the way cases and tempered glass are filed
// at the till ("15" for the iPhone 15 case, "S24" for the Galaxy S24
// one): the brand word drops, the rest stays exactly as catalogued.
const modelShortForm = (brand, name) => {
  if (brand === 'Apple') return name.replace(/^iPhone /, '');
  if (brand === 'Samsung') return name.replace(/^Galaxy /, '');
  if (brand === 'Google') return name.replace(/^Pixel /, '');
  return name;
};

async function api(method, url, body) {
  const r = await fetch('/api' + url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.startsWith('/login') && !url.startsWith('/setup')) { ME = null; boot(); throw new Error('Signed out'); }
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  return data;
}
const GET = (u) => api('GET', u);
const POST = (u, b = {}) => api('POST', u, b);
const PUT = (u, b = {}) => api('PUT', u, b);
const DEL = (u) => api('DELETE', u);

function toast(msg, err) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'toast' + (err ? ' err' : ''); t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), err ? 5000 : 2200);
}
function form(el) {
  const o = {};
  for (const i of $$('[name]', el)) {
    if (i.type === 'checkbox') o[i.name] = i.checked;
    else if (i.type === 'number') o[i.name] = i.value === '' ? null : Number(i.value);
    else o[i.name] = i.value;
  }
  return o;
}
// Run an async action from a button/form with error toast.
const act = (fn) => async (e) => {
  e?.preventDefault?.();
  const b = e?.submitter || (e?.currentTarget?.tagName === 'BUTTON' ? e.currentTarget : null);
  if (b) b.disabled = true;
  try { await fn(e); } catch (err) { if (err.message !== 'Signed out') toast(err.message, true); } finally { if (b) b.disabled = false; }
};
function modal(html, { wide } = {}) {
  const m = $('#modal');
  m.innerHTML = `<div class="card ${wide ? 'wide' : ''}">${html}</div>`;
  m.hidden = false;
  m.onclick = (e) => { if (e.target === m) closeModal(); };
  $('[autofocus]', m)?.focus();
  return m.firstElementChild;
}
const closeModal = () => { $('#modal').hidden = true; $('#modal').innerHTML = ''; };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-action]');
  if (!a) return;
  if (a.dataset.action === 'close-modal') closeModal();
  if (a.dataset.action === 'menu') $('#side')?.classList.toggle('open');
});
const field = (label, input) => `<div class="field"><label>${esc(label)}</label>${input}</div>`;
const inp = (name, value = '', attrs = '') => `<input name="${name}" value="${esc(value)}" ${attrs}>`;
const sel = (name, opts, value) => `<select name="${name}">${opts.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
const dur = (min) => { const m = Math.round(min || 0); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };
// Repair types are multi-select (screen + battery on one ticket):
// checkboxes, not a dropdown. A type stored on the ticket but since
// removed from Settings still shows, checked, so editing keeps it.
const ticketRepairTypes = (t) => (Array.isArray(t?.repair_types) ? t.repair_types : t?.repair_type ? [t.repair_type] : []);
const repairTypeChecks = (selected = []) => {
  const opts = [...(S.repair_types || []), ...selected.filter((x) => !(S.repair_types || []).includes(x))];
  return opts.length
    ? `<div class="checks">${opts.map((x) => `<label class="check"><input type="checkbox" data-repair-type value="${esc(x)}" ${selected.includes(x) ? 'checked' : ''}> ${esc(x)}</label>`).join('')}</div>`
    : '<div class="muted small">No repair types configured (Settings → Tickets).</div>';
};
const readRepairTypes = (root) => $$('[data-repair-type]:checked', root).map((x) => x.value);
const repairTypePills = (t) => ticketRepairTypes(t).map((x) => `<span class="pill brand">${esc(x)}</span>`).join(' ');
const customInputs = (values = {}) => (S.ticket_custom_fields || []).map((k, i) => field(k, `<input data-custom="${esc(k)}" value="${esc(values[k] || '')}">`)).join('');
const readCustom = (root) => Object.fromEntries($$('[data-custom]', root).map((x) => [x.dataset.custom, x.value.trim()]).filter(([, v]) => v));
const PAY_METHODS = [['cash', 'Cash'], ['debit', 'Debit'], ['credit', 'Credit'], ['transfer', 'Bank transfer'], ['other', 'Other']];
// Every method a payment can carry, for the Take payment modal (deposits
// never use store credit, so PAY_METHODS above leaves it out).
const PAY_METHODS_FULL = [...PAY_METHODS.slice(0, 4), ['store_credit', 'Store credit'], ['other', 'Other']];
// Payment method labels, old and new: 'card' only survives on invoices paid
// before Debit/Credit replaced it at the till — it still renders as Card.
const PAY_LABELS = { cash: 'Cash', debit: 'Debit', credit: 'Credit', card: 'Card', transfer: 'Bank transfer', store_credit: 'Store credit', other: 'Other' };
const payLabel = (m) => PAY_LABELS[m] || (m ? m[0].toUpperCase() + m.slice(1) : '');
// Split payment at the till: the Cash + Debit + Credit amounts must add up
// to the sale total (within half a cent) or Confirm stays disabled.
const splitRemaining = (total, cash, debit, credit) => (Number(total) || 0) - (Number(cash) || 0) - (Number(debit) || 0) - (Number(credit) || 0);
function statusPill(s) {
  const map = { 'Ready for pickup': 'ok', Completed: 'ok', Cancelled: '', 'Waiting for parts': 'warn', 'Waiting for approval': 'warn', New: 'brand', paid: 'ok', partial: 'warn', unpaid: 'bad', void: '', draft: '', ordered: 'warn', received: 'ok' };
  return `<span class="pill ${map[s] ?? ''}">${esc(s)}</span>`;
}
function printHTML(html, cls = '') {
  let p = document.getElementById('print-area');
  if (!p) { p = document.createElement('div'); p.id = 'print-area'; document.body.appendChild(p); }
  p.className = cls; p.innerHTML = html;
  setTimeout(() => window.print(), 50);
}
// 40 x 30 mm price label for a device for sale, laid out like the shop's
// hand-made ones: model big, storage + battery, IMEI barcode (scannable
// at the register to add the phone to the cart), price big.
function deviceLabel(i) {
  const serials = i.serials || [];
  const serial = (serials.find((s) => s.status !== 'sold') || serials[0] || {}).serial || '';
  const model = i.model || i.name || '';
  const sub = [i.storage, i.battery_pct === null || i.battery_pct === undefined ? '' : `${i.battery_pct}%`].filter(Boolean).join('  ');
  const modelSize = model.length > 18 ? 9 : model.length > 15 ? 10.5 : model.length > 12 ? 12.5 : 15;
  // Never let a missing/failed barcode script kill the whole print:
  // a tab opened before code128.js existed would otherwise make the
  // Print label click do nothing at all. Label still prints, serial
  // number as text only.
  let barcode = '';
  if (serial && typeof code128SVG === 'function') {
    try { barcode = code128SVG(serial); } catch { barcode = ''; }
  }
  return `<div class="devlabel">
    <div class="dl-model" style="font-size:${modelSize}pt">${esc(model)}</div>
    ${sub ? `<div class="dl-sub">${esc(sub)}</div>` : ''}
    ${serial ? `${barcode ? `<div class="dl-bar">${barcode}</div>` : ''}<div class="dl-serial">${esc(serial)}</div>` : ''}
    <div class="dl-price">${money(i.price)}</div>
  </div>`;
}

// The shop's label printer (SUPVAN T50M Pro) has no Windows driver —
// it only prints from its own editor app, which imports images. So
// the label also downloads as a PNG (40 x 30 mm at 800 x 600 px) to
// drop into that editor instead of retyping the IMEI by hand.
function downloadLabel(i) {
  const serials = i.serials || [];
  const serial = (serials.find((s) => s.status !== 'sold') || serials[0] || {}).serial || '';
  const model = i.model || i.name || '';
  const sub = [i.storage, i.battery_pct === null || i.battery_pct === undefined ? '' : `${i.battery_pct}%`].filter(Boolean).join('  ');
  const c = document.createElement('canvas'); c.width = 800; c.height = 600;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 800, 600);
  x.fillStyle = '#000'; x.textAlign = 'center';
  x.font = `bold ${model.length > 18 ? 62 : model.length > 14 ? 76 : 92}px Arial`;
  x.fillText(model, 400, 105);
  let y = 105;
  if (sub) { x.font = 'bold 64px Arial'; y += 80; x.fillText(sub, 400, y); }
  if (serial && typeof encode128 === 'function' && typeof CODE128_PATTERNS !== 'undefined') {
    try {
      const values = encode128(serial);
      const modules = values.reduce((a, v) => a + CODE128_PATTERNS[v].split('').reduce((b, d) => b + Number(d), 0), 20);
      const unit = 740 / modules; let bx = (800 - modules * unit) / 2 + 10 * unit; const by = y + 30;
      for (const v of values) {
        const widths = CODE128_PATTERNS[v];
        for (let k = 0; k < widths.length; k++) {
          const w = Number(widths[k]) * unit;
          if (k % 2 === 0) x.fillRect(bx, by, w, 150);
          bx += w;
        }
      }
      x.font = '50px Arial'; x.fillText(serial, 400, by + 215);
    } catch { x.font = '44px Arial'; x.fillText(serial, 400, y + 90); }
  }
  x.font = 'bold 100px Arial'; x.fillText(money(i.price), 400, 548);
  const a = document.createElement('a');
  a.href = c.toDataURL('image/png');
  a.download = `${(model + (i.storage ? ' ' + i.storage : '')).replace(/[\\/:*?"<>|]/g, '').trim() || 'label'}.png`;
  a.click();
}

// ------------------------------------------------------------------ boot & auth
async function boot() {
  const st = await fetch('/api/status').then((r) => r.json());
  if (st.setup_required) return renderSetup(st);
  try { ME = await fetch('/api/me').then((r) => (r.ok ? r.json() : null)); } catch { ME = null; }
  if (!ME) return renderLogin(st.store_name);
  S = await GET('/settings');
  route();
}
function renderSetup(st = {}) {
  $('#app').innerHTML = `<div class="auth"><form class="card" id="f">
    <h1>Welcome to OpenRepairPOS</h1><p class="muted">Create the owner account for your shop.</p>
    ${field('Shop name', inp('store_name', '', 'required autofocus'))}
    ${field('Your name', inp('name', '', 'required'))}
    ${field('Email', inp('email', '', 'type="email" required'))}
    ${field('Password (8+ characters)', inp('password', '', 'type="password" minlength="8" required'))}
    ${st.setup_code_required ? field('Setup code (from your installer)', inp('setup_code', '', 'required autocomplete="off"')) : ''}
    <label class="check" style="margin-bottom:14px"><input type="checkbox" name="sample_data"> Add sample tickets, parts and prices so I can try it out</label>
    <button class="btn primary" style="width:100%;justify-content:center">Create my shop</button>
    <p class="small muted" style="margin-bottom:0">Next: set your taxes and store details in Settings. Everything else works right away.</p></form></div>`;
  $('#f').onsubmit = act(async (e) => { await POST('/setup', { ...form(e.target), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }); boot(); });
}
function renderLogin(name) {
  $('#app').innerHTML = `<div class="auth"><form class="card" id="f">
    <h1>${esc(name || 'OpenRepairPOS')}</h1><p class="muted">Sign in to continue.</p>
    ${field('Email', inp('email', '', 'type="email" required autofocus'))}
    ${field('Password', inp('password', '', 'type="password" required'))}
    <button class="btn primary">Sign in</button></form></div>`;
  $('#f').onsubmit = act(async (e) => { await POST('/login', form(e.target)); boot(); });
}

// ------------------------------------------------------------------ router & layout
const NAV = [
  ['#/', 'Dashboard', 'tech'], ['#/tickets', 'Tickets', 'tech'], ['#/pos', 'Point of Sale', 'tech'], ['#/customers', 'Customers', 'tech'],
  ['#/invoices', 'Invoices', 'tech'], ['#/appointments', 'Appointments', 'tech'], ['#/inventory', 'Inventory', 'tech'],
  ['#/prices', 'Repair Prices', 'tech'], ['#/purchase-orders', 'Purchase Orders', 'manager'], ['#/reports', 'Reports', 'admin'], ['#/daily', 'Daily', 'admin'], ['#/settings', 'Settings', 'admin'],
];
const ROUTES = [
  [/^\/$/, pageDashboard], [/^\/tickets$/, pageTickets], [/^\/tickets\/new$/, pageNewTicket], [/^\/tickets\/(\d+)$/, pageTicket],
  [/^\/customers$/, pageCustomers], [/^\/customers\/(\d+)$/, pageCustomer], [/^\/inventory$/, pageInventory], [/^\/inventory\/(\d+)$/, pageItem],
  [/^\/prices$/, pagePrices], [/^\/pos$/, pagePOS], [/^\/invoices$/, pageInvoices], [/^\/invoices\/(\d+)$/, pageInvoice],
  [/^\/purchase-orders$/, pagePOs], [/^\/purchase-orders\/(\d+)$/, pagePO], [/^\/appointments$/, pageAppointments],
  [/^\/reports$/, pageReports], [/^\/daily$/, pageDaily], [/^\/settings(?:\/(\w+))?$/, pageSettings],
];
window.addEventListener('hashchange', () => ME && route());
function shell() {
  if ($('#main')) return $('#main');
  $('#app').innerHTML = `<div class="shell">
    <aside class="side" id="side"><div class="logo"><i></i>${esc(S.store_name)}</div>
      <nav>${NAV.filter((n) => isRole(n[2])).map(([h, l]) => `<a href="${h}">${l}</a>`).join('')}</nav>
      <div class="foot"><div><b>${esc(ME.name)}</b> · ${esc(ME.role)}</div>
        <div class="row" style="margin-top:6px"><button class="btn sm" id="clock">${ME.clocked_in ? 'Clock out' : 'Clock in'}</button><a href="#" id="logout">Sign out</a></div>
        <div style="margin-top:10px"><a href="https://openrepairpos.com" target="_blank" rel="noopener">OpenRepairPOS</a> · free & open source${S.p4c_enabled ? '<br>Parts by <a href="https://parts4cells.com" target="_blank" rel="noopener">Parts4Cells</a>' : ''}</div></div>
    </aside><main id="main"></main></div>`;
  drawTimerBadge();
  $('#logout').onclick = act(async () => { await POST('/logout'); ME = null; boot(); });
  $('#clock').onclick = act(async (e) => { const r = await POST('/clock/' + (ME.clocked_in ? 'out' : 'in')); ME.clocked_in = r.clocked_in; $('#clock').textContent = r.clocked_in ? 'Clock out' : 'Clock in'; toast(r.clocked_in ? 'Clocked in' : 'Clocked out'); });
  return $('#main');
}
function refreshLogo() { const l = $('.logo'); if (l) l.innerHTML = `<i></i>${esc(S.store_name)}`; document.title = `${S.store_name} · OpenRepairPOS`; }
function drawTimerBadge() {
  let b = $('#timer-badge');
  if (!b) { b = document.createElement('a'); b.id = 'timer-badge'; b.className = 'pill ok'; b.style.cssText = 'display:block;margin:10px 10px 0;text-align:center'; $('.side nav')?.after(b); }
  const r = ME.running_timer;
  b.hidden = !r;
  if (r) { b.href = '#/tickets/' + r.ticket_id; b.textContent = `⏱ Timer running · ${r.number}`; }
}
async function route() {
  const path = location.hash.replace(/^#/, '').split('?')[0] || '/';
  const need = [[/^\/settings/, 'admin'], [/^\/reports/, 'admin'], [/^\/daily/, 'admin'], [/^\/purchase-orders/, 'manager']].find(([re]) => re.test(path))?.[1];
  const main = shell();
  $('#side').classList.remove('open');
  $$('.side nav a').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + (path.match(/^\/[\w-]*/)?.[0] || '/')));
  if (need && !isRole(need)) { main.innerHTML = pageTop('No access') + `<div class="card empty">This page needs the ${need} role. Ask your shop owner if you need access.</div>`; return; }
  for (const [re, fn] of ROUTES) {
    const m = path.match(re);
    if (m) {
      main.innerHTML = '<div class="muted">Loading…</div>';
      try { await fn(main, ...m.slice(1)); } catch (e) { if (e.message !== 'Signed out') main.innerHTML = `<div class="card empty">${esc(e.message)}</div>`; }
      return;
    }
  }
  main.innerHTML = '<div class="card empty">Page not found</div>';
}
const pageTop = (title, actions = '') => `<div class="top"><div class="row"><button class="btn sm menu-btn" data-action="menu" aria-label="Menu">☰</button><h1>${title}</h1></div><div class="actions">${actions}</div></div>`;

// ------------------------------------------------------------------ dashboard
async function pageDashboard(el) {
  const x = await GET('/dashboard');
  el.innerHTML = pageTop('Dashboard', `<a class="btn primary" href="#/tickets/new">+ New ticket</a><a class="btn" href="#/pos">New sale</a>`) + `
  <div class="grid g5">
    <div class="card stat"><div class="n">${x.open_tickets}</div><div class="l">Open tickets</div></div>
    <div class="card stat ${x.overdue ? 'alert' : ''}"><div class="n">${x.overdue}</div><div class="l">Overdue</div></div>
    <div class="card stat"><div class="n">${x.ready_for_pickup}</div><div class="l">Ready for pickup</div></div>
    <div class="card stat"><div class="n">${money(x.today_revenue)}</div><div class="l">Sales today</div></div>
    <div class="card stat"><div class="n">${money(x.today_received)}</div><div class="l">Received today</div></div>
  </div>
  <div class="split" style="margin-top:14px">
    <div class="card"><h2>Open repairs</h2>${ticketTable(x.recent)}<div style="margin-top:8px"><a href="#/tickets">All tickets →</a></div></div>
    <div class="grid">
      <div class="card"><h2>Today's appointments</h2>${x.today_appointments.length ? x.today_appointments.map((a) => `<div class="note"><b>${esc(a.starts_at.slice(11, 16))}</b> ${esc(a.title)}<div class="small muted">${esc(a.customer_name || '')} ${esc(a.customer_phone || '')}</div></div>`).join('') : '<div class="muted">None booked.</div>'}</div>
      <div class="card ${x.low_stock.length && S.p4c_enabled && isRole('manager') ? 'p4c' : ''}"><h2>Low stock (${x.low_stock.length})</h2>
        ${x.low_stock.slice(0, 6).map((i) => `<div class="row" style="justify-content:space-between"><span>${esc(i.name)}</span><span class="pill bad">${i.stock} left</span></div>`).join('') || '<div class="muted">All good.</div>'}
        ${x.low_stock.length && S.p4c_enabled && isRole('manager') ? `<div style="margin-top:10px"><a class="btn sm primary" href="#/purchase-orders">Reorder from Parts4Cells</a></div>` : ''}</div>
      <div class="card"><h2>By status</h2>${x.by_status.map((s) => `<div class="row" style="justify-content:space-between;margin:4px 0">${statusPill(s.status)}<b>${s.n}</b></div>`).join('') || '<div class="muted">No open tickets.</div>'}</div>
    </div>
  </div>`;
  bindRows(el);
}
function ticketTable(rows) {
  if (!rows.length) return '<div class="empty">No tickets.</div>';
  return `<div class="table-wrap"><table><tr><th>Ticket</th><th>Customer</th><th>Device</th><th>Status</th><th>Due</th><th>Tech</th></tr>
    ${rows.map((t) => `<tr class="click ${t.overdue ? 'overdue' : ''}" data-href="#/tickets/${t.id}"><td class="mono">${esc(t.number)}</td><td>${esc(t.customer_name)}<div class="small muted">${esc(t.customer_phone)}</div></td>
      <td>${esc([t.brand, t.model].join(' ').trim() || t.device_type)}<div class="small muted">${esc((t.issue || '').slice(0, 60))}</div>${ticketRepairTypes(t).length ? `<div>${repairTypePills(t)}</div>` : ''}</td><td>${statusPill(t.status)}</td>
      <td>${t.overdue ? `<span class="pill bad">${d(t.due_date)}</span>` : d(t.due_date)}</td><td>${esc(t.assigned_name || '')}</td></tr>`).join('')}</table></div>`;
}
const bindRows = (el) => $$('tr[data-href]', el).forEach((tr) => (tr.onclick = () => (location.hash = tr.dataset.href)));

// ------------------------------------------------------------------ tickets
async function pageTickets(el) {
  const view = localStorage.getItem('orp_ticket_view') || 'list';
  const users = await GET('/users');
  el.innerHTML = pageTop('Repair tickets', `<a class="btn primary" href="#/tickets/new">+ New ticket</a>`) + `
    <div class="card" style="margin-bottom:14px"><form class="row" id="flt">
      <input class="grow" name="q" placeholder="Search number, customer, phone, IMEI, device…" autofocus>
      ${sel('status', [['', 'All statuses'], ...S.ticket_statuses], '')}
      ${sel('assigned_to', [['', 'All techs'], ...users.map((u) => [u.id, u.name])], '')}
      <label class="check"><input type="checkbox" name="open" checked> Open only</label>
      <span class="row"><button type="button" class="btn sm ${view === 'list' ? 'primary' : ''}" data-v="list">List</button><button type="button" class="btn sm ${view === 'kanban' ? 'primary' : ''}" data-v="kanban">Board</button></span>
    </form></div><div id="res"></div>`;
  const load = async () => {
    const f = form($('#flt'));
    const qs = new URLSearchParams({ q: f.q, status: f.status, open: f.open ? '1' : '' });
    if (f.assigned_to) qs.set('assigned_to', f.assigned_to);
    const rows = await GET('/tickets?' + qs);
    const v = localStorage.getItem('orp_ticket_view') || 'list';
    $('#res').innerHTML = v === 'kanban' ? kanban(rows) : `<div class="card">${ticketTable(rows)}</div>`;
    bindRows(el);
    if (v === 'kanban') bindKanban(load);
  };
  let t; $('#flt').oninput = () => { clearTimeout(t); t = setTimeout(load, 200); };
  $('#flt').onsubmit = (e) => e.preventDefault();
  $$('[data-v]', el).forEach((b) => (b.onclick = () => { localStorage.setItem('orp_ticket_view', b.dataset.v); $$('[data-v]', el).forEach((x) => x.classList.toggle('primary', x === b)); load(); }));
  load();
}
function kanban(rows) {
  const statuses = S.ticket_statuses.filter((s) => !S.closed_statuses.includes(s) || rows.some((r) => r.status === s));
  return `<div class="kanban">${statuses.map((s) => { const list = rows.filter((r) => r.status === s); return `<div class="lane" data-status="${esc(s)}"><h3><span>${esc(s)}</span><span>${list.length}</span></h3>
    ${list.map((t) => `<div class="kcard ${t.overdue ? 'overdue' : ''}" draggable="true" data-id="${t.id}"><div class="row" style="justify-content:space-between"><a class="mono" href="#/tickets/${t.id}">${esc(t.number)}</a><span class="small muted">${d(t.due_date)}</span></div>
      <div><b>${esc([t.brand, t.model].join(' ').trim())}</b></div><div class="small muted">${esc(t.customer_name)} · ${esc((t.issue || '').slice(0, 40))}</div>${ticketRepairTypes(t).length ? `<div>${repairTypePills(t)}</div>` : ''}</div>`).join('')}</div>`; }).join('')}</div>`;
}
function bindKanban(reload) {
  $$('.kcard').forEach((c) => (c.ondragstart = (e) => e.dataTransfer.setData('text', c.dataset.id)));
  $$('.lane').forEach((l) => {
    l.ondragover = (e) => { e.preventDefault(); l.classList.add('drop'); };
    l.ondragleave = () => l.classList.remove('drop');
    l.ondrop = act(async (e) => { e.preventDefault(); l.classList.remove('drop'); await PUT('/tickets/' + e.dataTransfer.getData('text'), { status: l.dataset.status }); toast('Status updated'); reload(); });
  });
}

// Search-as-you-type customer picker: the server caps results (50) and
// only the first 8 show, so it stays fast with thousands of customers —
// never load the whole customer list into a dropdown. allowNew is off
// inside the ticket Edit modal, where the New-customer modal would
// replace (and lose) the Edit form; create the customer first there.
function customerPicker(container, onPick, { allowNew = true } = {}) {
  container.innerHTML = `<div class="row"><input class="grow" id="cq" placeholder="Search customer by name or phone…" autocomplete="off">${allowNew ? '<button type="button" class="btn" id="cnew">+ New customer</button>' : ''}</div><div id="cres"></div>`;
  let t;
  $('#cq', container).oninput = (e) => { clearTimeout(t); t = setTimeout(async () => {
    const q = e.target.value.trim(); if (!q) return ($('#cres', container).innerHTML = '');
    const rows = await GET('/customers?q=' + encodeURIComponent(q));
    $('#cres', container).innerHTML = rows.length ? `<table>${rows.slice(0, 8).map((c) => `<tr class="click" data-id="${c.id}"><td>${esc(c.first_name)} ${esc(c.last_name)}</td><td>${esc(c.phone)}</td><td class="muted">${esc(c.email)}</td></tr>`).join('')}</table>` : `<div class="muted small" style="padding:8px">No match${allowNew ? ' — create a new customer' : ' — create the customer first (Customers tab), then come back'}.</div>`;
    $$('tr[data-id]', container).forEach((tr) => (tr.onclick = () => onPick(rows.find((c) => c.id == tr.dataset.id))));
  }, 200); };
  if ($('#cnew', container)) $('#cnew', container).onclick = () => editCustomer(null, onPick, $('#cq', container).value);
}
function editCustomer(c, done, prefill = '') {
  const isPhone = /^[\d\s()+-]+$/.test(prefill);
  const m = modal(`<h2>${c ? 'Edit' : 'New'} customer</h2><form id="cf"><div class="grid g2">
    ${field('First name', inp('first_name', c?.first_name || (!isPhone ? prefill.split(' ')[0] : ''), 'required autofocus'))}${field('Last name', inp('last_name', c?.last_name || (!isPhone ? prefill.split(' ').slice(1).join(' ') : '')))}
    ${field('Phone', inp('phone', c?.phone || (isPhone ? prefill : ''), 'type="tel"'))}${field('Email', inp('email', c?.email, 'type="email"'))}
    ${field('Company', inp('company', c?.company))}${field('Address', inp('address', c?.address))}</div>
    ${field('Notes', `<textarea name="notes">${esc(c?.notes)}</textarea>`)}
    <div class="row"><button class="btn primary">Save</button><button type="button" class="btn" data-action="close-modal">Cancel</button></div></form>`);
  $('#cf', m).onsubmit = act(async (e) => { const r = c ? await PUT('/customers/' + c.id, form(e.target)) : await POST('/customers', form(e.target)); closeModal(); done(r); });
}

async function pageNewTicket(el) {
  const [users, prices] = await Promise.all([GET('/users'), GET('/prices')]);
  let customer = null;
  const pre = new URLSearchParams(location.hash.split('?')[1] || '');
  if (pre.get('customer')) customer = await GET('/customers/' + pre.get('customer'));
  el.innerHTML = pageTop('New repair ticket') + `<form id="tf"><div class="split"><div class="grid">
    <div class="card"><h2>Customer</h2><div id="cust"></div></div>
    <div class="card"><h2>Device</h2><div class="grid g3">
      ${field('Type', sel('device_type', ['Phone', 'Tablet', 'Laptop', 'Desktop', 'Watch', 'Console', 'Other'], 'Phone'))}
      ${field('Brand', inp('brand', '', 'list="brands" placeholder="Apple"'))}${field('Model', inp('model', '', 'placeholder="iPhone 13"'))}
      ${field('IMEI / Serial', inp('serial'))}${field('Passcode / pattern', inp('passcode'))}${field('Priority', sel('priority', ['low', 'normal', 'high', 'urgent'], 'normal'))}</div>
      <datalist id="brands">${['Apple', 'Samsung', 'Google', 'Motorola', 'OnePlus', 'LG', 'Huawei', 'Xiaomi', 'Dell', 'HP', 'Lenovo'].map((b) => `<option value="${b}">`).join('')}</datalist>
      ${(S.ticket_custom_fields || []).length ? `<div class="grid g3">${customInputs()}</div>` : ''}
      ${field('Problem described by customer', '<textarea name="issue" required></textarea>')}
      ${prices.length ? field('Quick pick from price list', '<input id="ppq" placeholder="Search prices… e.g. iPhone 13 screen" autocomplete="off"><div id="ppres"></div>') : ''}
    </div>
    <div class="card"><h2>Pre-repair checklist</h2><div class="checks">${S.checklist.map((c, i) => `<label class="check"><input type="checkbox" name="chk_${i}"> ${esc(c)}</label>`).join('')}</div></div>
  </div><div class="grid">
    <div class="card"><h2>Job</h2>
      ${field('Repair types (tick all that apply)', repairTypeChecks())}
      ${field('Estimate', inp('estimate', '', 'type="number" step="0.01" min="0"'))}
      <div class="grid g2">${field('Deposit taken', inp('deposit', '', 'type="number" step="0.01" min="0" placeholder="0.00"'))}${field('Paid by', sel('deposit_method', PAY_METHODS, 'cash'))}</div>
      ${field('Due date', inp('due_date', localDate(new Date(), 1), 'type="date"'))}
      ${field('Assign to', sel('assigned_to', [['', 'Unassigned'], ...users.filter((u) => u.active).map((u) => [u.id, u.name])], ''))}
      ${field('Warranty (days)', inp('warranty_days', S.default_warranty_days, 'type="number" min="0"'))}
      <button class="btn primary" style="width:100%;justify-content:center">Create ticket</button>
    </div></div></div></form>`;
  const showCustomer = (c) => {
    customer = c;
    $('#cust').innerHTML = `<div class="row" style="justify-content:space-between"><div><b>${esc(c.first_name)} ${esc(c.last_name)}</b><div class="muted small">${esc(c.phone)} ${esc(c.email)}</div></div><button type="button" class="btn sm" id="chg">Change</button></div>`;
    $('#chg').onclick = () => customerPicker($('#cust'), showCustomer);
  };
  customer ? showCustomer(customer) : customerPicker($('#cust'), showCustomer);
  // One place fills the form from a price-list entry: the quick-pick
  // search below and the Repair Prices "Create ticket" buttons
  // (#/tickets/new?price=ID) both land here.
  const applyPrice = (p) => {
    const f = $('#tf');
    if (!p) { delete f.dataset.price; delete f.dataset.priceItem; delete f.dataset.priceDesc; return; }
    f.brand.value = p.brand; f.model.value = p.model; f.estimate.value = p.price; f.warranty_days.value = p.warranty_days;
    const rt = (S.repair_types || []).find((x) => x.toLowerCase() === p.repair.toLowerCase()) || (S.repair_types || []).find((x) => p.repair.toLowerCase().includes(x.toLowerCase().split(' ')[0]));
    // Tick the quick-picked type without unticking any the shop already
    // chose (e.g. battery ticked by hand, then screen from the price list).
    if (rt) { const box = $$('[data-repair-type]', f).find((x) => x.value === rt); if (box) box.checked = true; }
    if (!f.issue.value) f.issue.value = p.repair; f.dataset.priceItem = p.item_id || ''; f.dataset.priceDesc = `${p.repair} – ${p.brand} ${p.model}`; f.dataset.price = p.price;
  };
  if ($('#ppq')) {
    // Search instead of one giant dropdown: with hundreds of prices the
    // select was unusable at the counter. Every typed word must match.
    $('#ppq').oninput = () => {
      const words = $('#ppq').value.toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.length) { $('#ppres').innerHTML = ''; return; }
      const hits = prices.filter((p) => words.every((w) => `${p.brand} ${p.model} ${p.repair}`.toLowerCase().includes(w))).slice(0, 12);
      $('#ppres').innerHTML = hits.length
        ? `<div class="ppmenu">${hits.map((p) => `<button type="button" class="ppopt" data-pp="${p.id}">${esc(p.brand)} ${esc(p.model)} – ${esc(p.repair)} <b>${money(p.price)}</b></button>`).join('')}</div>`
        : '<div class="muted small" style="margin-top:6px">No price matches.</div>';
      $$('[data-pp]', el).forEach((b) => (b.onclick = () => {
        const p = prices.find((x) => x.id == b.dataset.pp);
        applyPrice(p);
        $('#ppq').value = `${p.brand} ${p.model} – ${p.repair} (${money(p.price)})`;
        $('#ppres').innerHTML = '';
      }));
    };
  }
  if (pre.get('price')) applyPrice(prices.find((x) => x.id == pre.get('price')));
  $('#tf').onsubmit = act(async (e) => {
    if (!customer) throw new Error('Pick or create a customer first');
    const f = form(e.target);
    const pre_checklist = {}; S.checklist.forEach((c, i) => (pre_checklist[c] = !!f['chk_' + i]));
    const items = e.target.dataset.price ? [{ description: e.target.dataset.priceDesc, unit_price: Number(e.target.dataset.price), kind: 'labor' }] : [];
    // If the price-list entry is linked to a part, reserve it; the repair price covers part + labor.
    if (e.target.dataset.priceItem) items[0] = { item_id: Number(e.target.dataset.priceItem), description: e.target.dataset.priceDesc, unit_price: Number(e.target.dataset.price) };
    const t = await POST('/tickets', { customer_id: customer.id, device_type: f.device_type, brand: f.brand, model: f.model, serial: f.serial, passcode: f.passcode, priority: f.priority, issue: f.issue, estimate: f.estimate || 0, due_date: f.due_date, assigned_to: f.assigned_to ? Number(f.assigned_to) : null, warranty_days: f.warranty_days, pre_checklist, items, repair_types: readRepairTypes(e.target), custom: readCustom(e.target), deposit: f.deposit ? { amount: f.deposit, method: f.deposit_method } : null });
    toast('Ticket ' + t.number + ' created');
    location.hash = '#/tickets/' + t.id;
  });
}

async function pageTicket(el, id) {
  const [t, users] = await Promise.all([GET('/tickets/' + id), GET('/users')]);
  const trackUrl = `${S.public_url ? S.public_url.replace(/\/$/, '') : location.origin}/track/${t.tracking_code}`;
  const chk = (obj) => Object.keys(obj).length ? Object.entries(obj).map(([k, v]) => `<span class="pill ${v ? 'ok' : 'bad'}">${v ? '✓' : '✗'} ${esc(k)}</span>`).join(' ') : '<span class="muted">Not recorded</span>';
  el.innerHTML = pageTop(`Ticket <span class="mono">${esc(t.number)}</span> ${statusPill(t.status)}`, `
      <button class="btn" id="plabel">Print label</button><button class="btn" id="preceipt">Print receipt</button><button class="btn" id="preceipt80">Print 80mm receipt</button>
      ${t.invoice_id ? `<a class="btn primary" href="#/invoices/${t.invoice_id}">View invoice</a>` : `<button class="btn primary" id="inv">Create invoice</button>`}`) + `
  <div class="split"><div class="grid">
    <div class="card"><div class="row" style="justify-content:space-between;align-items:flex-start"><div>
      <h2>${esc([t.brand, t.model].join(' ').trim() || t.device_type)}</h2><div class="muted">${esc(t.device_type)} · IMEI/Serial <span class="mono">${esc(t.serial || '—')}</span>${t.passcode ? ` · Passcode <span class="mono">${esc(t.passcode)}</span>` : ''}</div>
      <p>${esc(t.issue)}</p>
      ${repairTypePills(t)}${ticketRepairTypes(t).length ? ' ' : ''}${Object.entries(t.custom || {}).map(([k, v]) => `<span class="pill">${esc(k)}: ${esc(v)}</span>`).join(' ')}</div><button class="btn sm" id="edit">Edit</button></div>
      <h3>Pre-repair check</h3><div>${chk(t.pre_checklist)}</div>
      <h3 style="margin-top:10px">Post-repair check</h3><div>${chk(t.post_checklist)} <button class="btn sm" id="post">Record</button></div>
    </div>
    <div class="card"><div class="row" style="justify-content:space-between"><h2>Parts & labor</h2><div class="row"><button class="btn sm" id="addpart">+ Part</button><button class="btn sm" id="addlabor">+ Labor</button></div></div>
      ${t.items.length ? `<table><tr><th>Description</th><th class="right">Qty</th><th class="right">Price</th><th>TTC</th><th></th></tr>${t.items.map((i) => `<tr><td>${esc(i.description)} <span class="pill">${esc(i.kind)}</span></td><td class="right">${i.qty}</td><td class="right">${t.invoice_id ? money(i.qty * i.unit_price) : `<input type="number" min="0" step="0.01" value="${i.unit_price}" data-p="${i.id}" style="width:96px;text-align:right" aria-label="Price">${i.qty > 1 ? ` <span class="muted small">× ${i.qty} = ${money(i.qty * i.unit_price)}</span>` : ''}`}</td><td>${t.invoice_id ? (i.tax_inclusive ? '<span class="muted small">TTC</span>' : '') : `<label title="Prix taxes incluses"><input type="checkbox" data-ttc="${i.id}" ${i.tax_inclusive ? 'checked' : ''}> TTC</label>`}</td><td class="right">${t.invoice_id ? '' : `<button class="btn sm danger" data-rm="${i.id}">✕</button>`}</td></tr>`).join('')}
        <tr><td colspan="2"><b>Total</b></td><td class="right"><b>${money(t.items_total)}</b></td><td></td><td></td></tr></table>` : `<div class="muted">No parts or labor yet.</div>`}
      <div class="row" style="margin-top:10px;justify-content:space-between"><span class="muted">Estimate</span>${t.invoice_id ? `<b>${money(t.estimate)}</b>` : `<input type="number" min="0" step="0.01" value="${t.estimate}" id="est" style="width:110px;text-align:right" aria-label="Estimate">`}</div>
    </div>
    <div class="card"><h2>Notes</h2><form id="nf"><textarea name="body" placeholder="Add a note…" required></textarea>
      <div class="row" style="margin-top:6px">${sel('type', [['internal', 'Internal (staff only)'], ['diagnostic', 'Diagnostic (customer can see)']], 'internal')}<button class="btn primary">Add note</button></div></form>
      <div class="notes" style="margin-top:10px">${t.notes.map((n) => `<div class="note ${n.type === 'system' ? 'system' : ''}"><div class="meta">${dt(n.created_at)} · ${esc(n.user_name || 'System')} ${n.type === 'diagnostic' ? '<span class="pill brand">customer-visible</span>' : n.type === 'internal' ? '<span class="pill">internal</span>' : ''}</div>${esc(n.body)}</div>`).join('')}</div>
    </div>
  </div><div class="grid">
    <div class="card"><h2>Status</h2>${field('Status', sel('status', S.ticket_statuses, t.status))}
      ${field('Assigned to', sel('assigned_to', [['', 'Unassigned'], ...users.map((u) => [u.id, u.name])], t.assigned_to || ''))}
      ${field('Due date', inp('due_date', t.due_date || '', 'type="date"'))}
      <div class="small muted">Customers are notified on: ${esc(S.notify_statuses.join(', '))}</div></div>
    <div class="card"><div class="row" style="justify-content:space-between"><h2>Time on this job</h2><b>${dur(t.minutes_total)}</b></div>
      ${(() => { const mine = t.time.find((x) => !x.stopped_at && x.user_id === ME.id); return mine ? `<button class="btn danger" id="tstop" style="width:100%;justify-content:center">■ Stop timer (started ${new Date(mine.started_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})</button>` : `<button class="btn primary" id="tstart" style="width:100%;justify-content:center">▶ Start timer</button>`; })()}
      <div class="small" style="margin-top:8px">${t.time.slice(0, 6).map((x) => `<div class="row" style="justify-content:space-between"><span>${esc(x.user_name)} · ${d(x.started_at)}</span><span>${x.stopped_at ? dur(x.minutes) : '<span class="pill ok">running</span>'}</span></div>`).join('')}</div>
      <button class="btn sm" id="tadd" style="margin-top:6px">+ Add time manually</button></div>
    <div class="card"><div class="row" style="justify-content:space-between"><h2>Deposits</h2><b>${money(t.deposits.reduce((a, x) => a + x.amount, 0))}</b></div>
      ${t.deposits.length ? t.deposits.map((x) => `<div class="row small" style="justify-content:space-between"><span>${d(x.created_at)} · ${esc(payLabel(x.method))}${x.reference ? ' · ' + esc(x.reference) : ''}</span><span>${money(x.amount)} ${x.invoice_id ? '<span class="pill ok">applied</span>' : isRole('manager') ? `<button class="btn sm danger" data-dep="${x.id}">✕</button>` : ''}</span></div>`).join('') : '<div class="muted small">No deposit taken.</div>'}
      ${t.invoice_id ? '' : '<button class="btn sm" id="dadd" style="margin-top:8px">+ Take deposit</button>'}
      <div class="small muted" style="margin-top:6px">Deposits are applied automatically when you create the invoice.</div></div>
    <div class="card"><h2>Customer</h2><a href="#/customers/${t.customer_id}"><b>${esc(t.customer_name)}</b></a><div class="muted">${esc(t.customer_phone)}<br>${esc(t.customer_email)}</div>
      <div class="hr"></div><h3>Tracking link</h3><div class="code">${esc(trackUrl)}</div><div class="row" style="margin-top:6px"><button class="btn sm" id="copy">Copy</button><a class="btn sm" target="_blank" href="${esc(trackUrl)}">Open</a></div></div>
    <div class="card small muted">Created ${dt(t.created_at)}<br>Updated ${dt(t.updated_at)}<br>Warranty ${esc(t.warranty_days)} days</div>
  </div></div>`;
  const reload = () => pageTicket(el, id);
  const upd = (patch) => act(async () => { await PUT('/tickets/' + t.id, patch()); toast('Saved'); reload(); });
  $('[name=status]', el).onchange = (e) => upd(() => ({ status: e.target.value }))();
  $('[name=assigned_to]', el).onchange = (e) => upd(() => ({ assigned_to: e.target.value ? Number(e.target.value) : null }))();
  $('[name=due_date]', el).onchange = (e) => upd(() => ({ due_date: e.target.value }))();
  $('#nf').onsubmit = act(async (e) => { await POST(`/tickets/${t.id}/notes`, form(e.target)); reload(); });
  $('#copy').onclick = () => navigator.clipboard.writeText(trackUrl).then(() => toast('Copied'));
  $$('[data-rm]', el).forEach((b) => (b.onclick = act(async () => { await DEL(`/tickets/${t.id}/items/${b.dataset.rm}`); reload(); })));
  $$('[data-ttc]', el).forEach((x) => (x.onchange = act(async () => { await PUT(`/tickets/${t.id}/items/${x.dataset.ttc}`, { tax_inclusive: x.checked }); reload(); })));
  $$('[data-p]', el).forEach((x) => (x.onchange = act(async () => { await PUT(`/tickets/${t.id}/items/${x.dataset.p}`, { unit_price: Number(x.value) || 0 }); reload(); })));
  if ($('#est')) $('#est').onchange = act(async (e) => { await PUT('/tickets/' + t.id, { estimate: Number(e.target.value) || 0 }); toast('Estimate saved'); reload(); });
  if ($('#inv')) $('#inv').onclick = act(async () => { const inv = await POST(`/tickets/${t.id}/invoice`); toast('Invoice ' + inv.number); location.hash = '#/invoices/' + inv.id; });
  $('#addpart').onclick = () => pickItem(async (item, qty, ttc, unitPrice) => { await POST(`/tickets/${t.id}/items`, { item_id: item.id, qty, tax_inclusive: ttc, unit_price: unitPrice }); reload(); });
  $('#addlabor').onclick = () => {
    const m = modal(`<h2>Add labor</h2><form id="lf">${field('Description', inp('description', 'Labor', 'required autofocus'))}${field('Price', inp('unit_price', '', 'type="number" step="0.01" required'))}${field('Taxes incluses', '<label><input type="checkbox" name="tax_inclusive"> Prix TTC</label>')}<button class="btn primary">Add</button></form>`);
    $('#lf', m).onsubmit = act(async (e) => { await POST(`/tickets/${t.id}/items`, { ...form(e.target), kind: 'labor' }); closeModal(); reload(); });
  };
  $('#post').onclick = () => {
    const m = modal(`<h2>Post-repair check</h2><form id="pf"><div class="checks">${S.checklist.map((c, i) => `<label class="check"><input type="checkbox" name="c${i}" ${t.post_checklist[c] ? 'checked' : ''}> ${esc(c)}</label>`).join('')}</div><div style="margin-top:12px"><button class="btn primary">Save</button></div></form>`);
    $('#pf', m).onsubmit = act(async (e) => { const f = form(e.target); const post_checklist = {}; S.checklist.forEach((c, i) => (post_checklist[c] = f['c' + i])); await PUT('/tickets/' + t.id, { post_checklist }); closeModal(); reload(); });
  };
  $('#edit').onclick = () => {
    // The ticket's customer can be corrected here (checked in under the
    // wrong name, or under a catch-all import customer). Current
    // customer starts selected; Cancel sends nothing. An invoiced
    // ticket keeps its customer — the server refuses the change too —
    // so no Change button there, just the reason.
    let selectedCustomer = { id: t.customer_id, first_name: t.customer_name, last_name: '', phone: t.customer_phone, email: t.customer_email };
    const m = modal(`<h2>Edit ticket</h2><form id="ef">${field('Customer', '<div id="ecust"></div>')}<div class="grid g2">${field('Brand', inp('brand', t.brand))}${field('Model', inp('model', t.model))}${field('IMEI / Serial', inp('serial', t.serial))}${field('Passcode', inp('passcode', t.passcode))}${field('Estimate', inp('estimate', t.estimate, 'type="number" step="0.01"'))}${field('Priority', sel('priority', ['low', 'normal', 'high', 'urgent'], t.priority))}${customInputs(t.custom)}</div>${field('Repair types (tick all that apply)', repairTypeChecks(ticketRepairTypes(t)))}${field('Issue', `<textarea name="issue">${esc(t.issue)}</textarea>`)}<div class="row"><button class="btn primary">Save</button><button type="button" class="btn" data-action="close-modal">Cancel</button></div></form>`);
    const showEditCustomer = (c) => {
      selectedCustomer = c;
      $('#ecust', m).innerHTML = `<div class="row" style="justify-content:space-between"><div><b>${esc(c.first_name)} ${esc(c.last_name)}</b><div class="muted small">${esc(c.phone)} ${esc(c.email)}</div>${t.invoice_id ? '<div class="muted small">Ticket already invoiced — void the invoice first to change the customer.</div>' : ''}</div>${t.invoice_id ? '' : '<button type="button" class="btn sm" id="echg">Change</button>'}</div>`;
      if ($('#echg', m)) $('#echg', m).onclick = () => customerPicker($('#ecust', m), showEditCustomer, { allowNew: false });
    };
    showEditCustomer(selectedCustomer);
    $('#ef', m).onsubmit = act(async (e) => { const f = form(e.target); await PUT('/tickets/' + t.id, { ...f, customer_id: selectedCustomer.id, repair_types: readRepairTypes(e.target), custom: { ...(t.custom || {}), ...readCustom(e.target) } }); closeModal(); reload(); });
  };
  if ($('#tstart')) $('#tstart').onclick = act(async () => { await POST(`/tickets/${t.id}/timer/start`); ME.running_timer = { ticket_id: t.id, number: t.number }; drawTimerBadge(); reload(); });
  if ($('#tstop')) $('#tstop').onclick = act(async () => { await POST(`/tickets/${t.id}/timer/stop`); ME.running_timer = null; drawTimerBadge(); reload(); });
  $('#tadd').onclick = () => {
    const m = modal(`<h2>Add time</h2><form id="tf2">${field('Minutes', inp('minutes', '', 'type="number" min="1" required autofocus'))}${field('Technician', sel('user_id', users.filter((u) => u.active).map((u) => [u.id, u.name]), ME.id))}<button class="btn primary">Add</button></form>`);
    $('#tf2', m).onsubmit = act(async (e) => { const f = form(e.target); await POST(`/tickets/${t.id}/time`, { minutes: f.minutes, user_id: Number(f.user_id) }); closeModal(); reload(); });
  };
  if ($('#dadd')) $('#dadd').onclick = () => {
    const m = modal(`<h2>Take deposit</h2><form id="df">${field('Amount', inp('amount', '', 'type="number" step="0.01" min="0.01" required autofocus'))}${field('Method', sel('method', PAY_METHODS, 'cash'))}${field('Reference (optional)', inp('reference'))}<button class="btn primary">Record deposit</button></form>`);
    $('#df', m).onsubmit = act(async (e) => { await POST(`/tickets/${t.id}/deposits`, form(e.target)); closeModal(); toast('Deposit recorded'); reload(); });
  };
  $$('[data-dep]', el).forEach((b) => (b.onclick = act(async () => { if (!confirm('Remove this deposit? Only do this if you refunded it.')) return; await DEL(`/tickets/${t.id}/deposits/${b.dataset.dep}`); reload(); })));
  $('#plabel').onclick = () => printHTML(`<div style="font-family:monospace;padding:4mm"><div style="font-size:20px;font-weight:700">${esc(t.number)}</div><div>${esc(t.customer_name)} ${esc(t.customer_phone)}</div><div>${esc(t.brand)} ${esc(t.model)}</div><div>${esc((t.issue || '').slice(0, 60))}</div><div>Pour le ${d(t.due_date)}</div>${t.passcode ? `<div>Code : ${esc(t.passcode)}</div>` : ''}</div>`, 'label');
  $('#preceipt').onclick = () => printHTML(`<div class="doc">${docHead('Reçu de réparation', t.number, t.created_at)}
    <p>${(t.customer_name || t.customer_phone) ? `<b>Client :</b> ${esc(t.customer_name || '')}${t.customer_phone ? ` · ${esc(t.customer_phone)}` : ''}<br>` : ''}<b>Appareil :</b> ${esc(t.brand)} ${esc(t.model)} · ${esc(t.serial)}<br><b>Problème :</b> ${esc(t.issue)}<br><b>Estimation :</b> ${money(t.estimate)}${t.deposit_total ? ` · <b>Dépôt payé :</b> ${money(t.deposit_total)}` : ''}${Object.entries(t.custom || {}).map(([k, v]) => `<br><b>${esc(k)}:</b> ${esc(v)}`).join('')}</p>
    <p><b>Suivez votre réparation :</b></p>${qrSvg(trackUrl, 140)}<p class="small muted">${esc(trackUrl)}</p><p style="font-size:11px">${esc(S.terms)}</p></div>`);
  $('#preceipt80').onclick = () => printHTML(ticketReceipt80(t, trackUrl), 'receipt80');
}
function docHead(title, number, date, showTaxNumbers = false) {
  return `<div class="head"><div><div style="font-size:18px;font-weight:700">${esc(S.store_name)}</div><div>${esc(S.store_address)}</div><div>${esc(S.store_phone)} ${esc(S.store_email)}</div>${showTaxNumbers ? `${S.tax1_number ? `<div>N° TPS : ${esc(S.tax1_number)}</div>` : ''}${S.tax2_number ? `<div>N° TVQ : ${esc(S.tax2_number)}</div>` : ''}` : ''}</div>
    <div style="text-align:right"><div style="font-size:18px;font-weight:700">${esc(title)}</div><div>${esc(number)}</div><div>${dt(date)}</div></div></div>`;
}
function pickItem(onPick, { services = true } = {}) {
  // Pick a row first: its catalog price fills the Price field, which the
  // shop can change before adding (a part sold below catalog price, a
  // labor discount). An empty price means "catalog price".
  let selected = null;
  const m = modal(`<h2>Add item</h2><div class="row"><input class="grow" id="iq" placeholder="Search parts by name, SKU, barcode…" autofocus><input id="qty" type="number" value="1" min="1" style="width:80px"><label title="Prix taxes incluses"><input id="ttc" type="checkbox"> TTC</label></div><div class="row" style="margin-top:8px"><label for="price" style="margin:0">Price</label><input id="price" type="number" min="0" step="0.01" style="width:110px" placeholder="Catalog price"><button class="btn primary" id="add">Add</button></div><div id="ir" style="margin-top:8px"></div>`, { wide: true });
  const load = async () => {
    const rows = (await GET('/items?q=' + encodeURIComponent($('#iq', m).value))).filter((i) => services || i.kind !== 'service');
    $('#ir', m).innerHTML = `<table>${rows.slice(0, 30).map((i) => `<tr class="click" data-id="${i.id}"><td>${esc(i.name)}<div class="small muted mono">${esc(i.sku)}</div></td><td>${esc(i.kind)}</td><td class="right">${i.kind === 'service' ? '' : `${i.stock} in stock`}</td><td class="right">${money(i.price)}</td></tr>`).join('')}</table>`;
    $$('tr[data-id]', m).forEach((tr) => (tr.onclick = () => { selected = rows.find((i) => i.id == tr.dataset.id); $$('tr[data-id]', m).forEach((x) => x.classList.toggle('sel', x === tr)); $('#price', m).value = selected.price; }));
  };
  $('#add', m).onclick = act(async () => { if (!selected) throw new Error('Pick an item first'); const p = $('#price', m).value; await onPick(selected, Number($('#qty', m).value) || 1, $('#ttc', m).checked, p === '' ? undefined : Math.max(0, Number(p) || 0)); closeModal(); });
  let t; $('#iq', m).oninput = () => { clearTimeout(t); t = setTimeout(load, 150); }; load();
}

// ------------------------------------------------------------------ customers
async function pageCustomers(el) {
  el.innerHTML = pageTop('Customers', `<button class="btn primary" id="new">+ New customer</button>`) + `<div class="card"><input id="q" placeholder="Search name, phone, email, company…" autofocus><div id="res" style="margin-top:10px"></div></div>`;
  const load = async () => {
    const rows = await GET('/customers?q=' + encodeURIComponent($('#q').value));
    $('#res').innerHTML = rows.length ? `<div class="table-wrap"><table><tr><th>Name</th><th>Phone</th><th>Email</th><th>Company</th><th class="right">Tickets</th></tr>${rows.map((c) => `<tr class="click" data-href="#/customers/${c.id}"><td>${esc(c.first_name)} ${esc(c.last_name)}</td><td>${esc(c.phone)}</td><td>${esc(c.email)}</td><td>${esc(c.company)}</td><td class="right">${c.ticket_count}</td></tr>`).join('')}</table></div>` : '<div class="empty">No customers yet.</div>';
    bindRows(el);
  };
  let t; $('#q').oninput = () => { clearTimeout(t); t = setTimeout(load, 200); };
  $('#new').onclick = () => editCustomer(null, (c) => (location.hash = '#/customers/' + c.id));
  load();
}
async function pageCustomer(el, id) {
  const c = await GET('/customers/' + id);
  el.innerHTML = pageTop(`${esc(c.first_name)} ${esc(c.last_name)}`, `<button class="btn" id="edit">Edit</button>${isRole('manager') ? '<button class="btn" id="credit">Store credit</button>' : ''}<a class="btn primary" href="#/tickets/new?customer=${c.id}">+ New ticket</a>`) + `
  <div class="split"><div class="grid">
    <div class="card"><h2>Tickets</h2>${c.tickets.length ? `<table>${c.tickets.map((t) => `<tr class="click" data-href="#/tickets/${t.id}"><td class="mono">${esc(t.number)}</td><td>${esc(t.brand)} ${esc(t.model)}<div class="small muted">${esc(t.issue)}</div></td><td>${statusPill(t.status)}</td><td>${d(t.created_at)}</td></tr>`).join('')}</table>` : '<div class="muted">None</div>'}</div>
    <div class="card"><h2>Invoices</h2>${c.invoices.length ? `<table>${c.invoices.map((i) => `<tr class="click" data-href="#/invoices/${i.id}"><td class="mono">${esc(i.number)}</td><td>${statusPill(i.status)}</td><td class="right">${money(i.total)}</td><td>${d(i.created_at)}</td></tr>`).join('')}</table>` : '<div class="muted">None</div>'}</div>
  </div><div class="card"><h2>Contact</h2><div>${esc(c.phone)}</div><div>${esc(c.email)}</div><div>${esc(c.company)}</div><div>${esc(c.address)}</div>
    <div class="hr"></div><h3>Store credit</h3><div class="stat"><div class="n">${money(c.store_credit)}</div></div>
    ${c.notes ? `<div class="hr"></div><h3>Notes</h3><div>${esc(c.notes)}</div>` : ''}<div class="small muted" style="margin-top:10px">Customer since ${d(c.created_at)}</div></div></div>`;
  bindRows(el);
  $('#edit').onclick = () => editCustomer(c, () => pageCustomer(el, id));
  if ($('#credit')) $('#credit').onclick = () => {
    const m = modal(`<h2>Adjust store credit</h2><form id="sf">${field('Amount (negative to deduct)', inp('amount', '', 'type="number" step="0.01" required autofocus'))}${field('Reason', inp('reason'))}<button class="btn primary">Save</button></form>`);
    $('#sf', m).onsubmit = act(async (e) => { await POST(`/customers/${c.id}/store-credit`, form(e.target)); closeModal(); pageCustomer(el, id); });
  };
}

// ------------------------------------------------------------------ inventory
async function pageInventory(el) {
  el.innerHTML = pageTop('Inventory', `${isRole('manager') ? '<button class="btn" id="imp">Import CSV</button><button class="btn" id="count">Stock count</button><button class="btn" id="newdev">+ New device</button><button class="btn primary" id="new">+ New item</button>' : ''}`) + `
    <div class="card"><div class="row"><input class="grow" id="q" placeholder="Search name, SKU, barcode (scanners work here)…" autofocus>${sel('kind', [['', 'All types'], ['part', 'Parts'], ['product', 'Products'], ['device', 'Devices'], ['service', 'Services']], '')}${sel('category', [['', 'All categories']], '')}${sel('supplier', [['', 'All suppliers']], '')}<label class="check"><input type="checkbox" id="low"> Low stock only</label></div><div id="res" style="margin-top:10px"></div></div>`;
  // Categories and suppliers come from the items themselves (free-text
  // fields, like the till): the distinct non-empty values, sorted. The
  // list is fetched once so the dropdowns do not shrink when a filter is
  // applied. The supplier filter pairs with "Low stock only" so the shop
  // can list one supplier's low stock and place that order.
  const invValues = (list, key) => [...new Set(list.map((x) => (x[key] || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const catSel = $('[name=category]', el);
  const supSel = $('[name=supplier]', el);
  const all = await GET('/items?limit=5000');
  catSel.innerHTML = [['', 'All categories'], ...invValues(all, 'category').map((c) => [c, c])].map(([v, l]) => `<option value="${esc(v)}"${v === '' ? ' selected' : ''}>${esc(l)}</option>`).join('');
  supSel.innerHTML = [['', 'All suppliers'], ...invValues(all, 'supplier').map((s) => [s, s])].map(([v, l]) => `<option value="${esc(v)}"${v === '' ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const load = async () => {
    const lowMode = $('#low').checked;
    const qs = new URLSearchParams({ q: $('#q').value, kind: $('[name=kind]', el).value, category: catSel.value, supplier: supSel.value, low: lowMode ? '1' : '' });
    const rows = await GET('/items?' + qs);
    // In the Low stock view, managers get the per-item order toggle
    // (the shop's own labels, kept in French on purpose): off is
    // "En attente de commande", on is "Commandé". It marks an item as
    // already ordered so it is not ordered twice; the flag clears
    // itself server-side when the stock comes back in.
    const showOrder = lowMode && isRole('manager');
    const cols = showOrder ? 7 : 6;
    // Rows arrive grouped by category (server order): a header row opens
    // each group, and items with no category file under "Sans catégorie".
    let lastCat = null;
    const body = rows.map((i) => {
      const cat = (i.category || '').trim();
      const head = cat === lastCat ? '' : `<tr class="group"><td colspan="${cols}">${esc(cat || 'Sans catégorie')}</td></tr>`;
      lastCat = cat;
      const ord = showOrder ? `<td><span class="ord"><span class="ord-txt">${i.on_order ? 'Commandé' : 'En attente de commande'}</span><button type="button" class="ord-sw${i.on_order ? ' on' : ''}" data-ord="${i.id}" role="switch" aria-checked="${i.on_order ? 'true' : 'false'}" aria-label="Commandé"><span class="ord-knob"></span></button></span></td>` : '';
      return head + `<tr class="click" data-href="#/inventory/${i.id}"><td>${esc(i.name)}<div class="small muted mono">${esc(i.sku)}</div></td><td>${esc(i.category)}</td><td>${esc(i.supplier)}</td><td class="right">${money(i.cost)}</td><td class="right">${money(i.price)}</td>
      <td class="right">${i.kind === 'service' ? '—' : `<span class="pill ${i.kind !== 'device' && !i.no_low_stock_alert && i.stock <= i.min_stock ? 'bad' : 'ok'}">${i.stock}</span>`}</td>${ord}</tr>`;
    }).join('');
    $('#res').innerHTML = rows.length ? `<div class="table-wrap"><table><tr><th>Item</th><th>Category</th><th>Supplier</th><th class="right">Cost</th><th class="right">Price</th><th class="right">Stock</th>${showOrder ? '<th>Order</th>' : ''}</tr>
      ${body}</table></div>` : '<div class="empty">No items.</div>';
    bindRows(el);
    // The toggle lives inside a clickable row: stop the click so it
    // flips the order state instead of opening the item page.
    $$('.ord-sw', el).forEach((b) => {
      b.onclick = async (e) => {
        e.stopPropagation();
        const on = !b.classList.contains('on');
        b.disabled = true;
        try {
          await POST(`/items/${b.dataset.ord}/on-order`, { on_order: on });
          b.classList.toggle('on', on);
          b.setAttribute('aria-checked', String(on));
          const txt = b.closest('.ord')?.querySelector('.ord-txt');
          if (txt) txt.textContent = on ? 'Commandé' : 'En attente de commande';
        } catch (err) { toast(err.message || 'Could not save', true); }
        b.disabled = false;
      };
    });
  };
  let t; $('#q').oninput = () => { clearTimeout(t); t = setTimeout(load, 150); };
  $('[name=kind]', el).onchange = load; catSel.onchange = load; supSel.onchange = load; $('#low').onchange = load;
  if ($('#new')) {
    $('#new').onclick = () => editItem(null, (i) => (location.hash = '#/inventory/' + i.id));
    $('#newdev').onclick = () => newDevice((i) => (location.hash = '#/inventory/' + i.id));
    $('#imp').onclick = importItems(load);
    $('#count').onclick = stockCount;
  }
  load();
}
async function editItem(i, done) {
  const items = await GET('/items');
  // Category and Subcategory keep the pick-from-a-list gesture (datalist
  // inputs), but the lists are no longer whatever free text accumulated.
  // Categories: the shop's cleaned set first, in the fixed order the till
  // shows (CATEGORY_ORDER), then any other category already in use.
  // Subcategories: only the chosen category's own list — its guided
  // values (brands for Cases / Tempered Glass / Phones / Parts, types
  // for Accessories, carriers for Recharge) plus the subcategories
  // already used inside that category — never every subcategory mixed
  // together. Typing a new subcategory still creates it (it then joins
  // that category's list), and the server reuses an existing spelling
  // when only the case differs, so no near-duplicates come back.
  // Models no longer come from the items at all: the chips are the
  // canonical catalog models for the chosen brand, in the form the
  // category files them in — full names for Phones / Parts, short forms
  // ("15", "S24") for Cases and Tempered Glass. A model already on the
  // item stays shown (and checked) even when the catalog lacks it, so
  // editing an item never loses its models.
  const CATEGORY_ORDER = ['Cases', 'Tempered Glass', 'Accessories', 'Phones', 'Parts', 'Recharge', 'Services'];
  const ITEM_SUBCATEGORIES = { Cases: ['Apple', 'Samsung', 'Google', 'Motorola', 'Autres'], 'Tempered Glass': ['Apple', 'Samsung', 'Google', 'Motorola', 'Autres'], Phones: ['Apple', 'Samsung', 'Google', 'Motorola', 'Autres'], Parts: ['Apple', 'Samsung', 'Google', 'Motorola', 'Dell', 'Autres'], Accessories: ['Cables', 'Chargers', 'Audio', 'Power Banks', 'Car Mounts', 'Misc'], Recharge: ['Lucky Mobile', 'Chatr'], Services: [] };
  const itemCategories = (list) => {
    const found = [...new Set(list.map((x) => (x.category || '').trim()).filter(Boolean))];
    return [...CATEGORY_ORDER.filter((c) => found.includes(c)), ...found.filter((c) => !CATEGORY_ORDER.includes(c)).sort((a, b) => a.localeCompare(b))];
  };
  const itemSubcategories = (list, category) => {
    const out = [...(ITEM_SUBCATEGORIES[category] || [])];
    const existing = [...new Set(list.filter((x) => (x.category || '').trim() === category).map((x) => (x.subcategory || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    for (const s of existing) if (!out.some((g) => g.toLowerCase() === s.toLowerCase())) out.push(s);
    return out;
  };
  const itemModels = (category, subcategory) => {
    const brand = Object.keys(MODEL_CATALOG).find((b) => b.toLowerCase() === String(subcategory || '').trim().toLowerCase());
    if (!brand) return [];
    return [...new Set(MODEL_CATALOG[brand].map((n) => (category === 'Cases' || category === 'Tempered Glass' ? modelShortForm(brand, n) : n)))];
  };
  const m = modal(`<h2>${i ? 'Edit' : 'New'} item</h2><form id="itf"><p class="small muted" style="margin-top:0">Pick the Category and Subcategory from their lists — a new Subcategory can be typed in to create it. Models are picked from the catalog for the chosen brand.</p><div class="grid g2">
    ${field('Name', inp('name', i?.name, 'required autofocus'))}${field('Type', sel('kind', [['part', 'Part'], ['product', 'Retail product'], ['device', 'Device (unique, serialized)'], ['service', 'Service / labor']], i?.kind || 'part'))}
    ${field('SKU (blank = auto)', inp('sku', i?.sku))}${field('Barcode', inp('barcode', i?.barcode))}
    ${field('Category', inp('category', i?.category, 'list="itemcats"'))}${field('Subcategory', inp('subcategory', i?.subcategory, 'list="itemsubcats"'))}<div class="field" style="grid-column:1/-1"><label>Models — check every model this item fits</label><input type="hidden" name="model" value="${esc(i?.model || '')}"><div class="row" id="modelchips" style="flex-wrap:wrap"></div></div>${field('Supplier', inp('supplier', i?.supplier ?? (S.p4c_enabled ? 'Parts4Cells' : ''), 'list="sup"'))}
    ${field('Supplier SKU', inp('supplier_sku', i?.supplier_sku))}${field('Low-stock level', inp('min_stock', i?.min_stock ?? 2, 'type="number" step="1"' + (i?.no_low_stock_alert ? ' disabled' : '')))}
    <div class="field"><label>&nbsp;</label><label class="check"><input type="checkbox" name="no_low_stock_alert" ${i?.no_low_stock_alert ? 'checked' : ''}> Don't alert when low on stock</label></div><div class="field"><label>&nbsp;</label><div class="small muted">For products you won't reorder: no low-stock alert, whatever the stock.</div></div>
    ${field('Cost', inp('cost', i?.cost ?? '', 'type="number" step="0.01"'))}${field('Price', inp('price', i?.price ?? '', 'type="number" step="0.01"'))}
    ${i ? '' : field('Opening stock', inp('stock', 0, 'type="number"'))}<div class="field"><label>&nbsp;</label><label class="check"><input type="checkbox" name="taxable" ${i?.taxable === 0 ? '' : 'checked'}> Taxable</label></div>
    <div id="devfields" style="grid-column:1/-1;${(i?.kind || 'part') === 'device' ? '' : 'display:none'}"><div class="grid g2">
    ${field('Brand', inp('brand', i?.brand))}${field('Battery %', inp('battery_pct', i?.battery_pct ?? '', 'type="number" min="0" max="100" step="1"'))}
    ${field('Grade', sel('grade', [['', '—'], ['A', 'A — excellent'], ['B', 'B — good'], ['C', 'C — acceptable']], i?.grade || ''))}${field('Color', inp('color', i?.color))}
    ${field('Storage', inp('storage', i?.storage))}
    </div></div>
    </div><datalist id="sup">${S.p4c_enabled ? '<option value="Parts4Cells">' : ''}</datalist><datalist id="itemcats">${itemCategories(items).map((c) => `<option value="${esc(c)}">`).join('')}</datalist><datalist id="itemsubcats">${itemSubcategories(items, (i?.category || '').trim()).map((s) => `<option value="${esc(s)}">`).join('')}</datalist><button class="btn primary">Save</button></form>`);
  // Picking or typing a category refreshes the subcategory suggestions
  // to that category's own list and redraws the model chips; picking or
  // typing a subcategory redraws the chips with that brand's models.
  const cat = $('[name=category]', m);
  const sub = $('[name=subcategory]', m);
  // Model chips: the item fits every checked model, so it shows under
  // each of them at the till. No commas to type — the hidden field
  // keeps the comma list the POS splits on. The chips are the catalog
  // models for the chosen brand (see itemModels above); models already
  // on the item are always shown too, so an off-catalog model is kept,
  // never silently dropped, and there is no free-text way to add one.
  const modelField = $('[name=model]', m);
  let checkedModels = String(i?.model || '').split(',').map((v) => v.trim()).filter(Boolean);
  const drawChips = () => {
    const known = [...new Set([...itemModels(cat.value.trim(), sub.value.trim()), ...checkedModels])];
    const val = (g) => (/^x[rs]?$/i.test(g) ? 10 : /^se$/i.test(g) ? 0 : Number(g) || Number((String(g).match(/\d+/) || [0])[0]) || 0);
    known.sort((a, b) => val(b) - val(a) || a.localeCompare(b));
    $('#modelchips', m).innerHTML = known.map((v) => `<button type="button" class="btn sm${checkedModels.includes(v) ? ' primary' : ''}" data-chip="${esc(v)}">${checkedModels.includes(v) ? '✓ ' : ''}${esc(v)}</button>`).join('') || '<span class="small muted">Pick a Subcategory (brand) to see its catalog models.</span>';
    $$('[data-chip]', m).forEach((b) => (b.onclick = () => {
      const v = b.dataset.chip;
      checkedModels = checkedModels.includes(v) ? checkedModels.filter((x) => x !== v) : [...checkedModels, v];
      modelField.value = checkedModels.join(',');
      drawChips();
    }));
  };
  drawChips();
  cat.oninput = () => { $('#itemsubcats', m).innerHTML = itemSubcategories(items, cat.value.trim()).map((s) => `<option value="${esc(s)}">`).join(''); drawChips(); };
  sub.oninput = drawChips;
  // Device fields only apply to unique, serialized devices.
  const kindSel = $('[name=kind]', m);
  kindSel.onchange = () => { $('#devfields', m).style.display = kindSel.value === 'device' ? '' : 'none'; };
  // "Don't alert when low" makes the low-stock level meaningless: grey
  // it out while checked (its value is still saved, so unchecking
  // later restores the level that was there).
  const noAlert = $('[name=no_low_stock_alert]', m);
  noAlert.onchange = () => { $('[name=min_stock]', m).disabled = noAlert.checked; };
  $('#itf', m).onsubmit = act(async (e) => { const f = form(e.target); const r = i ? await PUT('/items/' + i.id, f) : await POST('/items', f); closeModal(); done(r); });
}
// One unique device (phone, laptop): brand, model, serial, battery,
// grade, color, storage. The server composes the name ("Apple iPhone 13
// · 128 Go · Noir"), files it under Devices → brand → model so the till
// finds it like any item, sets stock to 1 and records the serial.
async function newDevice(done) {
  const items = await GET('/items');
  const brands = [...new Set(items.map((x) => (x.brand || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const models = [...new Set(items.map((x) => (x.model || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const m = modal(`<h2>New device</h2><p class="small muted" style="margin-top:0">One phone or computer, one serial number, stock of 1. The serial is marked sold at the till and prints on the invoice with the battery and grade.</p><form id="dvf"><div class="grid g2">
    ${field('Brand', inp('brand', '', 'required autofocus list="devbrands"'))}${field('Model', inp('model', '', 'required list="devmodels"'))}
    ${field('Serial / IMEI', inp('serial', '', 'required placeholder="e.g. 352..."'))}${field('Grade', sel('grade', [['A', 'A — excellent'], ['B', 'B — good'], ['C', 'C — acceptable']], 'A'))}
    ${field('Battery %', inp('battery_pct', '', 'type="number" min="0" max="100" step="1" placeholder="e.g. 85"'))}${field('Storage', inp('storage', '', 'placeholder="e.g. 128 Go"'))}
    ${field('Color', inp('color', '', 'placeholder="e.g. Noir"'))}${field('Price', inp('price', '', 'type="number" step="0.01" required'))}
    ${field('Cost (optional)', inp('cost', '', 'type="number" step="0.01"'))}
    </div><datalist id="devbrands">${brands.map((b) => `<option value="${esc(b)}">`).join('')}</datalist><datalist id="devmodels">${models.map((b) => `<option value="${esc(b)}">`).join('')}</datalist><button class="btn primary">Save device</button></form>`);
  $('#dvf', m).onsubmit = act(async (e) => { const f = form(e.target); const r = await POST('/items', { ...f, kind: 'device' }); closeModal(); done(r); });
}
// A supplier order CSV (e.g. a MobileSentrix order download) has one line
// per product ordered; the orders-list export has one line per order and no
// product lines, so it can never become stock.
function detectImportFile(head) {
  const has = (h) => head.includes(h);
  if (has('product description') && has('sku') && has('quantity ordered')) return 'order';
  if (has('order number')) return 'orders-list';
  return 'generic';
}
function supplierOrderLines(head, rows) {
  const idx = (h) => head.indexOf(h);
  const orderNumber = rows.map((r) => (r[idx('order number')] || '').trim()).find(Boolean) || '';
  const lines = rows.map((r) => ({ name: r[idx('product description')] || '', sku: (r[idx('sku')] || '').trim(), qty: Number(r[idx('quantity ordered')]) })).filter((l) => l.sku && l.qty > 0);
  return { order_number: orderNumber, lines };
}
// The PDF reader (pdf.js) is vendored under /vendor so it loads from this
// shop only — no CDN, no outbound call. It is loaded on demand, only when
// a supplier order PDF is chosen, because it is far bigger than the app.
let pdfJsPromise = null;
function loadPdfJs() {
  if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
  if (pdfJsPromise) return pdfJsPromise;
  pdfJsPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '/vendor/pdf.min.js';
    s.onload = () => {
      try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.js'; resolve(window.pdfjsLib); }
      catch (e) { reject(e); }
    };
    s.onerror = () => reject(new Error('Could not load the PDF reader.'));
    document.head.appendChild(s);
  });
  return pdfJsPromise;
}
// Reads a supplier order/invoice PDF (MobileSentrix order PDF or MK Mobile
// invoice PDF) into { supplier, order_number, lines }. Text items carry a
// page offset so lines from different pages never share a y coordinate.
async function extractPdfOrder(file) {
  const pdfjsLib = await loadPdfJs();
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const items = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const tc = await (await pdf.getPage(p)).getTextContent();
    for (const it of tc.items) items.push({ str: it.str, x: it.transform[4], y: it.transform[5] + (pdf.numPages - p) * 100000, width: it.width });
  }
  return window.parseSupplierPdfText(items);
}
function showOrderResult(m, r) {
  $('#result', m).innerHTML = `<h3>Order ${esc(r.order_number || '')} received</h3>` +
    (r.received.length ? `<p class="small">Added to stock:</p><ul>${r.received.map((x) => `<li>${esc(x.name)} — +${esc(x.qty)} (now ${esc(x.stock_after)})</li>`).join('')}</ul>` : `<p class="small">Nothing was added to stock.</p>`) +
    (r.skipped.length ? `<p class="small">New products — create them in Inventory first, then import the order again:</p><ul>${r.skipped.map((x) => `<li>${esc(x.name)} <span class="mono">${esc(x.sku)}</span> × ${esc(x.qty)}</li>`).join('')}</ul>` : '') +
    `<button class="btn" data-action="close-modal">Close</button>`;
}
const importItems = (reload) => () => {
  const m = modal(`<h2>Import items</h2><p class="small muted">A supplier order PDF (MobileSentrix order or MK Mobile invoice) adds the ordered quantities to the stock of the products already in the inventory. A generic CSV creates new items — columns (header row required): name, sku, category, subcategory, model, kind, cost, price, stock, min_stock, no_low_stock_alert, supplier, supplier_sku, barcode. A supplier order CSV works too.</p><input type="file" id="file" accept=".csv,text/csv,.pdf,application/pdf"><div id="prev" class="small muted" style="margin:8px 0"></div><div id="result"></div><button class="btn primary" id="go" disabled>Import</button>`);
  let mode = 'generic'; let items = []; let order = null;
  $('#file', m).onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    $('#result', m).innerHTML = '';
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
      mode = 'order'; items = []; order = null;
      $('#prev', m).textContent = 'Reading the PDF…'; $('#go', m).disabled = true;
      try {
        order = await extractPdfOrder(file);
        $('#prev', m).textContent = order.lines.length ? `Order ${order.order_number || ''}: ${order.lines.length} line${order.lines.length === 1 ? '' : 's'} ready to receive into stock. Products not in the inventory yet are listed after import — create them first.` : `No order lines found in this file.`;
        $('#go', m).disabled = !order.lines.length;
      } catch (err) {
        $('#prev', m).textContent = err.message || 'Could not read this PDF.';
        $('#go', m).disabled = true; order = null;
      }
      return;
    }
    const text = await file.text();
    const rows = parseCSV(text); const head = rows.shift().map((h) => h.trim().toLowerCase());
    mode = detectImportFile(head);
    if (mode === 'orders-list') {
      $('#prev', m).textContent = `This file has no order lines. Download the order's CSV from its Order View page.`;
      $('#go', m).disabled = true; items = []; order = null; return;
    }
    if (mode === 'order') {
      order = supplierOrderLines(head, rows);
      $('#prev', m).textContent = order.lines.length ? `Order ${order.order_number || ''}: ${order.lines.length} line${order.lines.length === 1 ? '' : 's'} ready to receive into stock. Products not in the inventory yet are listed after import — create them first.` : `No order lines found in this file.`;
      $('#go', m).disabled = !order.lines.length; items = []; return;
    }
    items = rows.filter((r) => r.some(Boolean)).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
    $('#prev', m).textContent = `${items.length} items ready to import.`; $('#go', m).disabled = !items.length; order = null;
  };
  $('#go', m).onclick = act(async () => {
    if (mode === 'order') {
      const r = await POST('/items/import-order', order);
      showOrderResult(m, r);
      $('#prev', m).textContent = '';
      $('#go', m).disabled = true;
      toast(`Received ${r.received.length} item${r.received.length === 1 ? '' : 's'} into stock`);
      reload();
      return;
    }
    const r = await POST('/items/import', { items }); closeModal(); toast(`Imported ${r.length} items`); reload();
  });
};
function parseCSV(text) {
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
async function stockCount() {
  const items = (await GET('/items')).filter((i) => i.kind !== 'service');
  const m = modal(`<h2>Stock count</h2><p class="small muted">Enter what you physically counted. Only changed rows are adjusted.</p><form id="scf"><table>${items.map((i) => `<tr><td>${esc(i.name)}<div class="small muted">${esc(i.sku)}</div></td><td class="right muted">${i.stock}</td><td style="width:100px"><input type="number" data-id="${i.id}" data-was="${i.stock}" value="${i.stock}"></td></tr>`).join('')}</table><div style="margin-top:10px"><button class="btn primary">Save count</button></div></form>`, { wide: true });
  $('#scf', m).onsubmit = act(async (e) => {
    const counts = $$('input[data-id]', m).filter((x) => x.value !== x.dataset.was).map((x) => ({ item_id: Number(x.dataset.id), counted: Number(x.value) }));
    if (counts.length) await POST('/stock-count', { counts });
    closeModal(); toast(`${counts.length} items adjusted`); route();
  });
}
// "Find on supplier": search links to the shop's own suppliers on the
// item page (Malek had the Parts4Cells button removed from there; the
// Parts4Cells integration itself stays on elsewhere in the app). Malek wants the SKU searched
// at every supplier (supplier SKU first, then the shop SKU), with the
// item name only as a last resort. URL formats verified 2026-12-12
// (MobileSentrix and Wplus by live search, MK Mobile is WooCommerce).
const SUPPLIER_SEARCH = [
  { name: 'MobileSentrix', url: (q) => `https://www.mobilesentrix.ca/catalogsearch/result/?q=${encodeURIComponent(q)}` },
  { name: 'MK Mobile', url: (q) => `https://mkmobile.ca/?s=${encodeURIComponent(q)}&post_type=product` },
  { name: 'Wplus', url: (q) => {
    const f = { listBy: 'SEARCH', value: q, baseCategory: '5dbf78b6e9c1880007588d4f', categories: [], attributes: [], phoneBrands: [], products: [], page: 1, sortBy: 'Default', searchTerms: q.split(/\s+/).filter(Boolean), onlyNew: false, onlySale: false, productTags: [] };
    return `https://wplus.ca/products/search/?s=${encodeURIComponent(q).replace(/%20/g, '+')}&activeFilters=${encodeURIComponent(encodeURIComponent(JSON.stringify(f)))}`;
  } },
];
function supplierSearchUrl(item, supplier) {
  return supplier.url(item.supplier_sku || item.sku || item.name);
}
async function pageItem(el, id) {
  const i = await GET('/items/' + id);
  el.innerHTML = pageTop(esc(i.name), `${i.kind !== 'service' ? `<span class="supfind"><button class="btn" id="supfind">Find on supplier ▾</button><span class="supmenu" id="supmenu" hidden>${SUPPLIER_SEARCH.map((s) => `<a target="_blank" rel="noopener" href="${esc(supplierSearchUrl(i, s))}">${esc(s.name)} ↗</a>`).join('')}</span></span>` : ''}${i.kind === 'device' ? `<button class="btn" id="dlabel">Print label</button><button class="btn" id="dllabel">Download label</button>` : ''}${isRole('manager') ? `<button class="btn" id="adj">Adjust stock</button><button class="btn" id="ser">Add serials</button><button class="btn" id="edit">Edit</button><button class="btn danger" id="del">Archive</button>` : ''}`) + `
  <div class="grid g4"><div class="card stat"><div class="n">${i.kind === 'service' ? '—' : i.stock}</div><div class="l">In stock${i.kind === 'device' || i.kind === 'service' ? '' : i.no_low_stock_alert ? ' (no low-stock alert)' : ` (alert at ${i.min_stock})`}</div></div>
    <div class="card stat"><div class="n">${money(i.price)}</div><div class="l">Price</div></div><div class="card stat"><div class="n">${money(i.cost)}</div><div class="l">Cost</div></div>
    <div class="card stat"><div class="n">${i.price ? Math.round(((i.price - i.cost) / i.price) * 100) : 0}%</div><div class="l">Margin</div></div></div>
  <div class="grid g2" style="margin-top:14px"><div class="card"><h2>Stock history</h2>${i.moves.length ? `<table>${i.moves.map((m) => `<tr><td>${dt(m.created_at)}</td><td>${esc(m.reason)} <span class="muted mono">${esc(m.ref)}</span></td><td class="right"><b>${m.qty > 0 ? '+' : ''}${esc(m.qty)}</b></td></tr>`).join('')}</table>` : '<div class="muted">No movements.</div>'}</div>
  <div class="card"><h2>Details</h2><table><tr><td class="muted">SKU</td><td class="mono">${esc(i.sku)}</td></tr><tr><td class="muted">Barcode</td><td class="mono">${esc(i.barcode)}</td></tr><tr><td class="muted">Category</td><td>${esc(i.category)}</td></tr><tr><td class="muted">Subcategory</td><td>${esc(i.subcategory)}</td></tr><tr><td class="muted">Model</td><td>${esc(i.model)}</td></tr>${i.kind === 'device' ? `<tr><td class="muted">Brand</td><td>${esc(i.brand || '')}</td></tr><tr><td class="muted">Battery</td><td>${i.battery_pct === null || i.battery_pct === undefined ? '—' : esc(i.battery_pct) + '%'}</td></tr><tr><td class="muted">Grade</td><td>${esc(i.grade || '—')}</td></tr><tr><td class="muted">Color</td><td>${esc(i.color || '—')}</td></tr><tr><td class="muted">Storage</td><td>${esc(i.storage || '—')}</td></tr>` : ''}<tr><td class="muted">Supplier</td><td>${esc(i.supplier)} <span class="mono">${esc(i.supplier_sku)}</span></td></tr><tr><td class="muted">Taxable</td><td>${i.taxable ? 'Yes' : 'No'}</td></tr></table>
    ${i.serials.length ? `<h3 style="margin-top:12px">Serials / IMEIs</h3>${i.serials.map((s) => `<span class="pill mono${s.status === 'sold' ? ' bad' : ''}">${esc(s.serial)}${s.status === 'sold' ? ' · sold' : ''}</span>`).join(' ')}` : ''}</div></div>`;
  if ($('#dlabel')) $('#dlabel').onclick = () => printHTML(deviceLabel(i), 'devlabel-print');
  if ($('#dllabel')) $('#dllabel').onclick = () => downloadLabel(i);
  if ($('#supfind')) {
    const menu = $('#supmenu');
    const close = () => { menu.hidden = true; document.removeEventListener('click', close); };
    $('#supfind').onclick = (e) => {
      e.stopPropagation();
      if (menu.hidden) { menu.hidden = false; document.addEventListener('click', close); } else close();
    };
  }
  if (!$('#edit')) return;
  $('#edit').onclick = () => editItem(i, () => pageItem(el, id));
  $('#del').onclick = act(async () => { if (!confirm('Archive this item?')) return; await DEL('/items/' + id); location.hash = '#/inventory'; });
  $('#adj').onclick = () => {
    const m = modal(`<h2>Adjust stock</h2><form id="af">${field('Quantity (+ add / − remove)', inp('qty', '', 'type="number" required autofocus'))}${field('Reason', sel('reason', ['Received', 'Damaged', 'Returned to supplier (RMA)', 'Lost', 'Correction'], 'Received'))}${field('Reference', inp('ref'))}<button class="btn primary">Save</button></form>`);
    $('#af', m).onsubmit = act(async (e) => { await POST(`/items/${id}/adjust`, form(e.target)); closeModal(); pageItem(el, id); });
  };
  $('#ser').onclick = () => {
    const m = modal(`<h2>Add serial numbers / IMEIs</h2><form id="sf"><textarea name="s" placeholder="One per line" autofocus></textarea><button class="btn primary">Add</button></form>`);
    $('#sf', m).onsubmit = act(async (e) => { await POST(`/items/${id}/serials`, { serials: e.target.s.value.split('\n') }); closeModal(); pageItem(el, id); });
  };
}

// ------------------------------------------------------------------ repair price list
async function pagePrices(el) {
  const rows = await GET('/prices');
  // Drill-down by buttons, same as the register: brand, then model, then
  // the model's services, each with its own Create ticket button. When a
  // brand's models fall into families (Apple: iPhone, iPad), a subcategory
  // level appears between brand and model. The filter box still searches
  // everything at once when something is typed.
  let brand = null, sub = null, model = null;
  el.innerHTML = pageTop('Repair price list', isRole('manager') ? '<button class="btn primary" id="new">+ Add price</button>' : '') + `
    <div class="card"><p class="muted small" style="margin-top:0">Used for quick quotes at check-in and by AI assistants connected over MCP.</p><input id="q" placeholder="Search all prices…"><div id="res" style="margin-top:10px"></div></div>`;
  // Stock box on every line: green count when the linked part is on the
  // shelf, red 0 when it is linked but out, dash until the price is
  // linked to a part (links are set up once, after inventory is in).
  const stockBox = (p) => p.part_name
    ? `<span class="pill ${p.part_stock > 0 ? 'ok' : 'bad'}">Stock : ${p.part_stock}</span><div class="muted small">${esc(p.part_name)}</div>`
    : '<span class="muted">—</span>';
  const serviceRows = (list, showDevice) => list.length ? `<table><tr>${showDevice ? '<th>Device</th>' : ''}<th>Repair</th><th>Stock</th><th class="right">Price</th><th></th></tr>${list.map((p) => `<tr>${showDevice ? `<td>${esc(p.brand)} ${esc(p.model)}</td>` : ''}<td>${esc(p.repair)}${p.minutes ? ` <span class="muted small">${p.minutes} min</span>` : ''}</td><td>${stockBox(p)}</td><td class="right">${money(p.price)}</td><td class="right"><a class="btn sm primary" href="#/tickets/new?price=${p.id}">Create ticket</a>${isRole('manager') ? ` <button class="btn sm" data-e="${p.id}">Edit</button> <button class="btn sm danger" data-d="${p.id}">✕</button>` : ''}</td></tr>`).join('')}</table>` : '<div class="empty">No prices yet.</div>';
  const tiles = (names, attr) => `<div class="tiles">${names.map((n) => `<button class="tile" ${attr}="${esc(n)}"><b>${esc(n)}</b></button>`).join('')}</div>`;
  // Model families inside a brand, from the first word of the model name
  // (iPhone 13, iPad Mini 4). One family means no subcategory level.
  const subcats = () => [...new Set(rows.filter((p) => p.brand === brand).map((p) => p.model.split(' ')[0]))].sort((a, b) => a.localeCompare(b));
  const draw = () => {
    const q = $('#q').value.toLowerCase().trim();
    if (q) {
      const words = q.split(/\s+/);
      $('#res').innerHTML = serviceRows(rows.filter((p) => words.every((w) => `${p.brand} ${p.model} ${p.repair}`.toLowerCase().includes(w))), true);
    } else if (!brand) {
      const brands = [...new Set(rows.map((p) => p.brand))].sort((a, b) => a.localeCompare(b));
      $('#res').innerHTML = brands.length ? tiles(brands, 'data-brand') : '<div class="empty">No prices yet.</div>';
    } else if (!sub && subcats().length > 1) {
      $('#res').innerHTML = `<div class="row" style="margin-bottom:10px"><button class="btn sm" id="back">← All brands</button><b>${esc(brand)}</b></div>` + tiles(subcats(), 'data-sub');
    } else if (!model) {
      const models = [...new Set(rows.filter((p) => p.brand === brand && (!sub || p.model.startsWith(sub + ' ') || p.model === sub)).map((p) => p.model))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      $('#res').innerHTML = `<div class="row" style="margin-bottom:10px"><button class="btn sm" id="back">← ${esc(sub || brand)}</button><b>${esc(brand)}${sub ? ' ' + esc(sub) : ''}</b></div>` + tiles(models, 'data-model');
    } else {
      const list = rows.filter((p) => p.brand === brand && p.model === model);
      $('#res').innerHTML = `<div class="row" style="margin-bottom:10px"><button class="btn sm" id="back">← ${esc(sub || brand)} models</button><b>${esc(brand)} ${esc(model)}</b></div>` + serviceRows(list, false);
    }
    $$('[data-brand]', el).forEach((b) => (b.onclick = () => { brand = b.dataset.brand; sub = null; model = null; draw(); }));
    $$('[data-sub]', el).forEach((b) => (b.onclick = () => { sub = b.dataset.sub; model = null; draw(); }));
    $$('[data-model]', el).forEach((b) => (b.onclick = () => { model = b.dataset.model; draw(); }));
    if ($('#back')) $('#back').onclick = () => { if (model) model = null; else if (sub) sub = null; else brand = null; draw(); };
    $$('[data-e]', el).forEach((b) => (b.onclick = () => editPrice(rows.find((p) => p.id == b.dataset.e))));
    $$('[data-d]', el).forEach((b) => (b.onclick = act(async () => { await DEL('/prices/' + b.dataset.d); pagePrices(el); })));
  };
  const editPrice = async (p) => {
    const items = (await GET('/items?kind=part'));
    const m = modal(`<h2>${p ? 'Edit' : 'Add'} repair price</h2><form id="pf"><div class="grid g2">${field('Brand', inp('brand', p?.brand, 'required autofocus'))}${field('Model', inp('model', p?.model, 'required'))}${field('Repair', inp('repair', p?.repair, 'required placeholder="Screen replacement"'))}${field('Price', inp('price', p?.price, 'type="number" step="0.01" required'))}${field('Minutes', inp('minutes', p?.minutes ?? 60, 'type="number"'))}${field('Warranty days', inp('warranty_days', p?.warranty_days ?? S.default_warranty_days, 'type="number"'))}</div>${field('Linked part (reserved at check-in)', sel('item_id', [['', '— none —'], ...items.map((i) => [i.id, i.name])], p?.item_id || ''))}<button class="btn primary">Save</button></form>`);
    $('#pf', m).onsubmit = act(async (e) => { const f = form(e.target); p ? await PUT('/prices/' + p.id, f) : await POST('/prices', f); closeModal(); pagePrices(el); });
  };
  $('#q').oninput = draw; if ($('#new')) $('#new').onclick = () => editPrice(null); draw();
}

// ------------------------------------------------------------------ point of sale
async function pagePOS(el) {
  const cart = []; let customer = null;
  const items = await GET('/items');
  // Categories come only from the items' existing `category` field — no
  // category table or setting: unique non-empty values, shown in the
  // shop's fixed order first (the cleaned set, in the order the owner
  // validated); a category created later simply appends at the end.
  const CATEGORY_ORDER = ['Cases', 'Tempered Glass', 'Accessories', 'Phones', 'Parts', 'Recharge', 'Services'];
  const posCategories = (list) => {
    const found = [...new Set(list.map((i) => (i.category || '').trim()).filter(Boolean))];
    return [...CATEGORY_ORDER.filter((c) => found.includes(c)), ...found.filter((c) => !CATEGORY_ORDER.includes(c)).sort((a, b) => a.localeCompare(b))];
  };
  // Subcategories live inside one category (Tempered Glass → Apple,
  // Samsung): same free-text derivation, scoped to that category.
  const posSubcategories = (list, category) => [...new Set(list.filter((i) => (i.category || '').trim() === category).map((i) => (i.subcategory || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  // Models live inside one subcategory (Cases → Apple → iPhone 12,
  // iPhone 15): same free-text derivation, scoped to that subcategory.
  // No subcategory selected means no model row, like no category
  // selected means no subcategory row.
  // The model field holds every model an item fits, comma-separated
  // ("13,14,16,17" for a tempered glass that covers four generations,
  // "11,XR" for one that fits both). Each value becomes its own model
  // button and the item shows under every one of them; the item name
  // keeps the full compatibility text.
  const itemModels = (i) => String(i.model || '').split(',').map((m) => m.trim()).filter(Boolean);
  const genValue = (g) => (/^x[rs]?$/i.test(g) ? 10 : /^se$/i.test(g) ? 0 : Number(g) || Number((String(g).match(/\d+/) || [0])[0]) || 0);
  // Model buttons newest first: 17, 16, … 11, XR/XS/X, 8, 7, SE.
  const modelCompare = (a, b) => genValue(b) - genValue(a) || a.localeCompare(b);
  const posModels = (list, category, subcategory) => (!category || !subcategory ? [] : [...new Set(list.filter((i) => (i.category || '').trim() === category && (i.subcategory || '').trim() === subcategory).flatMap(itemModels))].sort(modelCompare));
  // Text search, category, subcategory and model filters apply together;
  // an item with no category (or no subcategory, or no model) only
  // matches "All" at that level.
  const filterPosItems = (list, query, category, subcategory, model) => {
    const q = (query || '').toLowerCase();
    // A sold device never shows on the till: one unit, one serial — once
    // it is sold (stock 0) there is nothing left to sell, so it is hidden
    // here instead of shown as a disabled "Sold" tile. The Inventory page
    // still lists it, and other out-of-stock items still show (their
    // stock can be replenished). Scanning a sold IMEI still reaches add(),
    // which refuses it with a toast.
    return list.filter((i) => !(i.kind === 'device' && i.stock <= 0) && (!category || (i.category || '').trim() === category) && (!subcategory || (i.subcategory || '').trim() === subcategory) && (!model || itemModels(i).includes(model)) && (!q || `${i.name} ${i.sku} ${i.barcode} ${i.category} ${(i.serials || []).join(' ')}`.toLowerCase().includes(q)));
  };
  // null = nothing pressed yet at that level ('' = "All" pressed):
  // no button looks selected and no products show until he chooses.
  let activeCategory = null;
  let activeSubcategory = null;
  // null = no model pressed yet: products stay hidden until a model (or
  // "All") is chosen, so the screen is never a wall of tiles to scan.
  // '' = "All" pressed. A search query always shows its matches.
  let activeModel = null;
  const categories = posCategories(items);
  el.innerHTML = pageTop('Point of sale') + `<div class="pos"><div class="card">
      <input id="q" placeholder="Scan barcode / IMEI or search products…" autofocus><div class="row" id="cats" style="margin-top:10px;flex-wrap:wrap">${['', ...categories].map((c) => `<button class="btn${c === activeCategory ? ' primary' : ''}" data-cat="${esc(c)}">${c ? esc(c) : 'All'}</button>`).join('')}</div><div class="row" id="subcats" style="margin-top:8px;flex-wrap:wrap"></div><div class="row" id="models" style="margin-top:8px;flex-wrap:wrap"></div><div class="tiles" id="tiles" style="margin-top:10px"></div></div>
    <div class="card"><h2>Sale</h2><div id="cust"></div><div class="hr"></div><div id="cart"></div></div></div>`;
  const tiles = () => {
    // No products before a model is pressed (when this subcategory has
    // models): generation and model buttons first, tiles after. Typing
    // in the search box overrides — a scan or a typed name shows its
    // matches right away.
    if (!$('#q').value.trim()) {
      const subs = activeCategory ? posSubcategories(items, activeCategory) : [];
      const hasModels = activeSubcategory && posModels(items, activeCategory, activeSubcategory).length;
      const prompt = activeCategory === null ? 'Pick a category above to start.'
        : subs.length && activeSubcategory === null ? 'Pick a brand above.'
        : hasModels && activeModel === null ? 'Pick a model above to see the products.' : '';
      if (prompt) { $('#tiles').innerHTML = `<div class="muted">${prompt}</div>`; return; }
    }
    const list = filterPosItems(items, $('#q').value, activeCategory || '', activeSubcategory || '', activeModel || '').slice(0, 60);
    // Sold devices never reach the tiles (filterPosItems hides them);
    // add() and the server still refuse one that is scanned in.
    $('#tiles').innerHTML = list.map((i) => `<button class="tile" data-id="${i.id}"><b>${esc(i.name)}</b><span class="muted small">${money(i.price)}${i.kind !== 'service' ? ` · ${i.stock} left` : ''}</span></button>`).join('') || '<div class="muted">No match</div>';
    $$('.tile', el).forEach((b) => (b.onclick = () => add(items.find((i) => i.id == b.dataset.id))));
  };
  const add = (i) => {
    if (i.kind === 'device') {
      if (i.stock <= 0) { toast(`${i.name} is already sold`); return; }
      if (cart.find((x) => x.item_id === i.id)) { toast(`${i.name} is already in the cart`); return; }
    }
    const l = cart.find((x) => x.item_id === i.id); l ? l.qty++ : cart.push({ item_id: i.id, description: i.name, qty: 1, unit_price: i.price, taxable: i.taxable, tax_inclusive: false, kind: i.kind }); draw();
  };
  // Mirrors the server's getTaxes(): each active tax applies to the same pre-tax base.
  const taxList = () => {
    const list = [
      { name: (S.tax1_name || '').trim() || 'Tax', rate: Number(S.tax1_rate) || 0 },
      { name: (S.tax2_name || '').trim() || 'Tax', rate: Number(S.tax2_rate) || 0 },
    ].filter((t) => t.rate > 0);
    if (list.length) return list;
    const legacy = Number(S.tax_rate) || 0;
    return legacy > 0 ? [{ name: 'Tax', rate: legacy }] : [];
  };
  const totals = () => {
    const gross = cart.reduce((a, l) => a + l.qty * l.unit_price, 0);
    const taxBaseGross = cart.reduce((a, l) => a + (l.taxable ? l.qty * l.unit_price : 0), 0);
    const r2 = (n) => Math.round(n * 100) / 100;
    const taxesOn = (base) => taxList().map((t) => ({ ...t, amount: r2(base * (t.rate / 100)) })).filter((t) => t.amount > 0);
    if (!cart.some((l) => l.tax_inclusive)) {
      const sub = gross;
      const taxes = taxesOn(taxBaseGross);
      const tax = r2(taxes.reduce((a, t) => a + t.amount, 0));
      return { sub, taxes, tax, total: r2(sub + tax) };
    }
    // At least one line is taxes incluses: each inclusive line extracts its
    // own pre-tax base (price ÷ (1 + sum of active rates)); exclusive lines
    // pay net + tax.
    const rateSum = taxList().reduce((a, t) => a + t.rate / 100, 0);
    let sub = 0; let taxableBase = 0; let exclusiveBase = 0; let netSum = 0;
    for (const l of cart) {
      const net = l.qty * l.unit_price;
      netSum += net;
      if (l.taxable && l.tax_inclusive) {
        const base = r2(net / (1 + rateSum));
        sub += base; taxableBase += base;
      } else {
        sub += net;
        if (l.taxable) { taxableBase += net; exclusiveBase += net; }
      }
    }
    sub = r2(sub);
    const taxes = taxesOn(r2(taxableBase));
    const tax = r2(taxes.reduce((a, t) => a + t.amount, 0));
    const exclTax = r2(taxList().reduce((a, t) => a + r2(exclusiveBase * (t.rate / 100)), 0));
    return { sub, taxes, tax, total: r2(netSum + exclTax) };
  };
  const drawTotals = () => {
    const t = totals();
    const box = $('#tot'); if (!box) return;
    box.innerHTML = `<tr><td>Subtotal</td><td class="right">${money(t.sub)}</td></tr>${t.taxes.map((x) => `<tr><td>${esc(x.name)} (${esc(x.rate)}%)</td><td class="right">${money(x.amount)}</td></tr>`).join('')}<tr class="grand"><td>Total</td><td class="right">${money(t.total)}</td></tr>`;
  };
  // Inputs update the cart and totals on every keystroke without rebuilding the buttons,
  // so a click on Cash/Card right after typing is never lost.
  const draw = () => {
    // One cart line = two lines: the description on its own line (with the
    // remove button at its end), then price, quantity and the tax-inclusive
    // box on a second line, each labelled (Prix, Qty, Tx in) so a new
    // employee can tell the boxes apart. There is no discount box: to give
    // a lower price, edit the price on the line.
    $('#cart').innerHTML = cart.length ? `${cart.map((l, i) => `<div class="cart-line"><div class="row"><input type="text" class="grow" value="${esc(l.description)}" data-d="${i}" aria-label="Description"><button class="btn sm danger" data-x="${i}" aria-label="Remove">✕</button></div><div class="row" style="margin-top:6px"><label class="fld"><span>Prix</span><input type="number" min="0" step="0.01" value="${esc(l.unit_price)}" data-p="${i}" aria-label="Price"></label><label class="fld"><span>Qty</span><input type="number" min="1" step="1" value="${esc(l.qty)}" data-q="${i}" aria-label="Quantity"${l.kind === 'device' ? ' disabled' : ''}></label><label class="txin" title="Prix taxes incluses"><input type="checkbox" data-t="${i}" ${l.tax_inclusive ? 'checked' : ''}> Tx in</label></div></div>`).join('')}
      <table class="totals" id="tot" style="margin-top:8px"></table>
      <div class="row" style="margin-top:10px">${[['cash', 'Cash'], ['debit', 'Debit'], ['credit', 'Credit']].map(([mth, lbl]) => `<button class="btn primary" data-pay="${mth}">${lbl}</button>`).join('')}<button class="btn primary" id="split">Split</button><button class="btn" data-pay="">Save unpaid</button><button class="btn danger" id="clear">Clear</button></div>`
      : '<div class="muted">Cart is empty. Tap a product or scan a barcode.</div>';
    drawTotals();
    $$('[data-q]', el).forEach((x) => (x.oninput = () => { const line = cart[x.dataset.q]; line.qty = line.kind === 'device' ? 1 : Math.max(0, Number(x.value) || 0); drawTotals(); }));
    $$('[data-p]', el).forEach((x) => (x.oninput = () => { cart[x.dataset.p].unit_price = Math.max(0, Number(x.value) || 0); drawTotals(); }));
    // Description edits only update the cart line (no redraw, so the
    // field keeps focus while typing); the line is sent as-is with the
    // sale and the server stores it on the invoice line.
    $$('[data-d]', el).forEach((x) => (x.oninput = () => { cart[x.dataset.d].description = x.value; }));
    $$('[data-x]', el).forEach((x) => (x.onclick = () => { cart.splice(Number(x.dataset.x), 1); draw(); }));
    $$('[data-t]', el).forEach((x) => (x.onchange = () => { cart[x.dataset.t].tax_inclusive = x.checked; drawTotals(); }));
    if ($('#clear')) $('#clear').onclick = () => { cart.length = 0; draw(); };
    $$('[data-pay]', el).forEach((b) => (b.onclick = act(async () => {
      const lines = cart.filter((l) => l.qty > 0);
      if (!lines.length) throw new Error('Cart is empty');
      const method = b.dataset.pay; let reference = '';
      const total = totals().total;
      if (method === 'cash') { const given = prompt(`Total ${money(total)} — cash received?`, total.toFixed(2)); if (given === null) return; if (Number(given) < total) throw new Error('Cash received is less than the total — use "Save unpaid" and take a partial payment on the invoice.'); const ch = Number(given) - total; if (ch > 0.004) alert(`Change due: ${money(ch)}`); }
      if (method === 'credit') { const ref = prompt('Card reference / last 4 (optional)'); if (ref === null) return; reference = ref; }
      // No discount is sent with the sale: the till has no discount box
      // (createInvoice defaults discount to 0), so a lower price is given
      // by editing the price on the line instead.
      const inv = await POST('/invoices', { customer_id: customer?.id || null, lines, payments: method ? [{ method, reference }] : [] });
      toast('Sale ' + inv.number + ' saved'); location.hash = '#/invoices/' + inv.id;
    })));
    // Split payment: one sale paid in up to three methods (Cash + Debit +
    // Credit). The amounts must add up to the total before Confirm unlocks;
    // the sale is then created already paid, with one payment per method.
    if ($('#split', el)) $('#split', el).onclick = () => {
      const total = totals().total;
      const m = modal(`<h2>Split payment</h2><p class="small muted">Total ${money(total)} — split it across Cash, Debit and Credit. The amounts must add up to the total.</p><form id="sf"><div class="grid g3">${field('Cash', inp('cash', '', 'type="number" min="0" step="0.01" placeholder="0.00"'))}${field('Debit', inp('debit', '', 'type="number" min="0" step="0.01" placeholder="0.00"'))}${field('Credit', inp('credit', '', 'type="number" min="0" step="0.01" placeholder="0.00"'))}</div><p class="small" id="srem">Remaining: ${money(total)}</p><button class="btn primary" id="sgo" disabled>Confirm split payment</button></form>`);
      const upd = () => {
        const vals = ['cash', 'debit', 'credit'].map((k) => Math.max(0, Number($(`#sf [name="${k}"]`, m).value) || 0));
        const rem = splitRemaining(total, vals[0], vals[1], vals[2]);
        $('#srem', m).textContent = `Remaining: ${money(Math.abs(rem) < 0.005 ? 0 : rem)}`;
        $('#sgo', m).disabled = Math.abs(rem) >= 0.005;
      };
      $$('#sf input', m).forEach((x) => (x.oninput = upd));
      $('#sf', m).onsubmit = act(async () => {
        const lines = cart.filter((l) => l.qty > 0);
        if (!lines.length) throw new Error('Cart is empty');
        const payments = ['cash', 'debit', 'credit'].map((k) => ({ method: k, amount: Math.max(0, Number($(`#sf [name="${k}"]`, m).value) || 0) })).filter((p) => p.amount > 0);
        if (!payments.length) throw new Error('Enter at least one payment');
        const inv = await POST('/invoices', { customer_id: customer?.id || null, lines, payments });
        closeModal(); toast('Sale ' + inv.number + ' saved'); location.hash = '#/invoices/' + inv.id;
      });
    };
  };
  const showCust = (c) => { customer = c; $('#cust').innerHTML = c ? `<div class="row" style="justify-content:space-between"><span><b>${esc(c.first_name)} ${esc(c.last_name)}</b> <span class="muted">${esc(c.phone)}</span></span><button class="btn sm" id="rmc">✕</button></div>` : '<button class="btn sm" id="addc">+ Attach customer</button>';
    if ($('#rmc')) $('#rmc').onclick = () => showCust(null);
    if ($('#addc')) $('#addc').onclick = () => { const m = modal('<h2>Customer</h2><div id="pk"></div>'); customerPicker($('#pk', m), (c2) => { closeModal(); showCust(c2); }); };
  };
  const drawCats = () => $$('[data-cat]', el).forEach((b) => b.classList.toggle('primary', b.dataset.cat === activeCategory));
  // Second button row, only while a category is selected: the
  // subcategories of that category, plus "All". Switching category resets
  // the subcategory; switching subcategory re-renders the tiles only.
  // The model row hangs off the subcategory: redrawing the subcategory
  // row resets the model selection and rebuilds the model row, so a
  // model from the old brand can never stay selected.
  const drawSubcats = () => {
    activeModel = null;
    const row = $('#subcats'); if (!row) return;
    const subs = activeCategory ? posSubcategories(items, activeCategory) : [];
    row.innerHTML = subs.length ? ['', ...subs].map((s) => `<button class="btn${s === activeSubcategory ? ' primary' : ''}" data-sub="${esc(s)}">${s ? esc(s) : 'All'}</button>`).join('') : '';
    $$('[data-sub]', el).forEach((b) => (b.onclick = () => { activeSubcategory = b.dataset.sub; drawSubcats(); tiles(); }));
    drawModels();
  };
  // Model row, only while a subcategory is selected: one button per
  // model value, newest first, plus "All". A grouped item appears
  // under each of its models. Products appear only after a model (or
  // "All") is pressed.
  const drawModels = () => {
    const row = $('#models'); if (!row) return;
    const models = activeSubcategory ? posModels(items, activeCategory, activeSubcategory) : [];
    row.innerHTML = models.length ? ['', ...models].map((s) => `<button class="btn${s === activeModel ? ' primary' : ''}" data-model="${esc(s)}">${s ? esc(s) : 'All'}</button>`).join('') : '';
    $$('[data-model]', el).forEach((b) => (b.onclick = () => { activeModel = b.dataset.model; drawModels(); tiles(); }));
  };
  $$('[data-cat]', el).forEach((b) => (b.onclick = () => { activeCategory = b.dataset.cat; activeSubcategory = null; drawCats(); drawSubcats(); tiles(); }));
  $('#q').oninput = tiles;
  $('#q').onkeydown = (e) => { if (e.key === 'Enter') { const code = e.target.value.trim(); const hit = items.find((i) => i.barcode === code || i.sku === code || (i.serials || []).includes(code)); if (hit) { add(hit); e.target.value = ''; tiles(); } } };
  showCust(null); drawSubcats(); tiles(); draw();
}

// ------------------------------------------------------------------ invoices
async function pageInvoices(el) {
  el.innerHTML = pageTop('Invoices', '<a class="btn primary" href="#/pos">New sale</a>') + `<div class="card"><div class="row"><input class="grow" id="q" placeholder="Search number or customer…">${sel('status', [['', 'All'], 'unpaid', 'partial', 'paid', 'void'], '')}<input type="date" id="from"><input type="date" id="to"></div><div id="res" style="margin-top:10px"></div></div>`;
  const load = async () => {
    const qs = new URLSearchParams({ q: $('#q').value, status: $('[name=status]', el).value, from: $('#from').value, to: $('#to').value });
    const rows = await GET('/invoices?' + qs);
    $('#res').innerHTML = rows.length ? `<div class="table-wrap"><table><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Status</th><th class="right">Total</th><th class="right">Balance</th></tr>${rows.map((i) => `<tr class="click" data-href="#/invoices/${i.id}"><td class="mono">${esc(i.number)}</td><td>${esc(i.customer_name || 'Walk-in')}</td><td>${dt(i.created_at)}</td><td>${statusPill(i.status)}</td><td class="right">${money(i.total)}</td><td class="right">${i.status === 'void' ? '—' : money(i.total - i.paid)}</td></tr>`).join('')}</table></div>` : '<div class="empty">No invoices.</div>';
    bindRows(el);
  };
  let t; $$('input,select', el).forEach((x) => (x.oninput = () => { clearTimeout(t); t = setTimeout(load, 200); })); load();
}
// 80 mm thermal receipt: the same invoice data as the A4 print, but stacked
// in narrow rows so it fits a receipt printer. No wide table: each line shows
// the description, then "qty × price" and the amount on the next row.
// Printed prices: a tax-inclusive line was entered with taxes included, so
// on paper it shows at its before-tax price — price ÷ (1 + sum of the
// invoice's own tax rates), the same extraction the server uses for the
// subtotal. Stored prices and all totals stay exactly as they are; only
// the printed price changes, and the "(TTC)" mark goes with it. A
// non-taxable inclusive line keeps its price, like the server's totals.
// The rates come from the invoice itself (the rates at invoicing time);
// legacy invoices with no usable rate fall back to the current settings.
const printRateSum = (i) => {
  const fromInvoice = (i.taxes || []).reduce((a, x) => a + (Number(x.rate) || 0) / 100, 0);
  if (fromInvoice > 0) return fromInvoice;
  const fromSettings = [S.tax1_rate, S.tax2_rate].reduce((a, r) => a + (Number(r) || 0) / 100, 0);
  if (fromSettings > 0) return fromSettings;
  return (Number(S.tax_rate) || 0) / 100;
};
const printUnitPrice = (i, l) => {
  if (!l.taxable || !(i.tax_inclusive || l.tax_inclusive)) return l.unit_price;
  const rs = printRateSum(i);
  return rs > 0 ? Math.round((l.unit_price / (1 + rs)) * 100) / 100 : l.unit_price;
};
function receipt80(i) {
  const row = (k, v) => `<div class="r80-row"><span>${esc(k)}</span><span>${esc(v)}</span></div>`;
  const taxes = i.taxes && i.taxes.length ? i.taxes : [{ name: 'Tax', rate: null, amount: i.tax }];
  return `<div class="receipt80">
    <div class="r80-head"><div class="r80-shop">${esc(S.store_name)}</div><div>${esc(S.store_address)}</div><div>${esc(S.store_phone)} ${esc(S.store_email)}</div>${S.tax1_number ? `<div>N° TPS : ${esc(S.tax1_number)}</div>` : ''}${S.tax2_number ? `<div>N° TVQ : ${esc(S.tax2_number)}</div>` : ''}</div>
    <div class="r80-title">${esc(i.status === 'paid' ? 'Reçu' : 'Facture')} ${esc(i.number)}</div>
    <div>${dt(i.created_at)}</div>
    <div>${esc(i.customer_name || 'Client de passage')}</div>
    ${i.customer_phone || i.customer_email ? `<div>${esc(i.customer_phone || '')} ${esc(i.customer_email || '')}</div>` : ''}
    ${i.ticket_number ? `<div>Ticket de réparation : ${esc(i.ticket_number)} · Garantie de ${esc(i.warranty_days)} jours</div>` : ''}
    <div class="r80-sep"></div>
    ${i.lines.map((l) => { const p = printUnitPrice(i, l); return `<div class="r80-line"><div>${esc(l.description)}</div><div class="r80-row"><span>${l.qty} × ${money(p)}</span><span>${money(l.qty * p)}</span></div></div>`; }).join('')}
    <div class="r80-sep"></div>
    ${row('Sous-total', money(i.subtotal))}
    ${i.discount ? row('Rabais', '−' + money(i.discount)) : ''}
    ${taxes.map((x) => row(`${x.name}${x.rate != null ? ` (${x.rate}%)` : ''}`, money(x.amount))).join('')}
    <div class="r80-row r80-grand"><span>Total</span><span>${money(i.total)}</span></div>
    ${row('Payé', money(i.paid))}
    <div class="r80-row"><span><b>Solde</b></span><span><b>${money(i.balance)}</b></span></div>
    ${i.overpaid ? `<div class="r80-note">Le dépôt a dépassé le total de ${money(i.overpaid)} — ajouté au crédit en boutique du client.</div>` : ''}
    ${i.payments.length ? `<div class="r80-sep"></div><div>Paiements : ${i.payments.map((p) => `${esc(payLabel(p.method))} ${money(p.amount)} (${dt(p.created_at)})`).join('; ')}</div>` : ''}
    <div class="r80-sep"></div>
    <div class="r80-terms">${esc(S.terms)}</div>
  </div>`;
}
// QR code for a tracking link, as inline SVG: vector, so it prints sharp
// at 80 mm and on A4. Local only: qrcode-generator is vendored in
// public/qrcode.js (MIT, Kazuhiko Arase, v2.0.4), nothing is sent
// anywhere. Type 0 picks the smallest version that fits the URL;
// the margin is 4 modules, the quiet zone a scanner needs on thermal
// paper. The URL is ASCII (origin + /track/ + code), which the
// library's default byte encoding handles. If it ever fails to load,
// the URL prints as plain text instead of breaking the receipt.
function qrSvg(url, size) {
  if (typeof qrcode === 'undefined') return `<div class="small muted">${esc(url)}</div>`;
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const cell = Math.max(1, Math.floor(size / (qr.getModuleCount() + 8)));
  return qr.createSvgTag(cell, cell * 4);
}
// 80 mm version of the repair receipt: the same details as the A4 receipt
// (shop, ticket, customer, device, issue, estimate, deposit, tracking QR,
// terms), stacked for a thermal printer. No tax numbers: they belong on
// invoices only.
function ticketReceipt80(t, trackUrl) {
  return `<div class="receipt80">
    <div class="r80-head"><div class="r80-shop">${esc(S.store_name)}</div><div>${esc(S.store_address)}</div><div>${esc(S.store_phone)} ${esc(S.store_email)}</div></div>
    <div class="r80-title">Reçu de réparation ${esc(t.number)}</div>
    <div>${dt(t.created_at)}</div>
    ${t.customer_name ? `<div>${esc(t.customer_name)}</div>` : ''}
    ${t.customer_phone || t.customer_email ? `<div>${esc(t.customer_phone || '')} ${esc(t.customer_email || '')}</div>` : ''}
    <div class="r80-sep"></div>
    <div><b>Appareil :</b> ${esc([t.brand, t.model].join(' ').trim() || t.device_type)} · ${esc(t.serial || '')}</div>
    <div><b>Problème :</b> ${esc(t.issue)}</div>
    <div><b>Estimation :</b> ${money(t.estimate)}</div>
    ${t.deposit_total ? `<div><b>Dépôt payé :</b> ${money(t.deposit_total)}</div>` : ''}
    <div class="r80-sep"></div>
    <div><b>Suivez votre réparation :</b></div>
    <div style="text-align:center;margin:6px 0">${qrSvg(trackUrl, 200)}</div>
    <div class="small muted" style="word-break:break-all">${esc(trackUrl)}</div>
    <div class="r80-sep"></div>
    <div class="r80-terms">${esc(S.terms)}</div>
  </div>`;
}
async function pageInvoice(el, id) {
  const i = await GET('/invoices/' + id);
  const doc = () => `<div class="doc">${docHead(i.status === 'paid' ? 'Reçu' : 'Facture', i.number, i.created_at, true)}
    <p><b>Facturer à :</b> ${esc(i.customer_name || 'Client de passage')}<br>${esc(i.customer_phone || '')} ${esc(i.customer_email || '')}${i.ticket_number ? `<br><b>Ticket de réparation :</b> ${esc(i.ticket_number)} · Garantie de ${esc(i.warranty_days)} jours` : ''}</p>
    <table><tr><th>Description</th><th style="text-align:right">Qté</th><th style="text-align:right">Prix</th><th style="text-align:right">Montant</th></tr>${i.lines.map((l) => { const p = printUnitPrice(i, l); return `<tr><td>${esc(l.description)}</td><td style="text-align:right">${l.qty}</td><td style="text-align:right">${money(p)}</td><td style="text-align:right">${money(l.qty * p)}</td></tr>`; }).join('')}</table>
    <table class="totals" style="width:280px;margin-left:auto;margin-top:8px"><tr><td>Sous-total</td><td class="right">${money(i.subtotal)}</td></tr>${i.discount ? `<tr><td>Rabais</td><td class="right">−${money(i.discount)}</td></tr>` : ''}${(i.taxes && i.taxes.length ? i.taxes : [{ name: 'Tax', rate: null, amount: i.tax }]).map((x) => `<tr><td>${esc(x.name)}${x.rate != null ? ` (${esc(x.rate)}%)` : ''}</td><td class="right">${money(x.amount)}</td></tr>`).join('')}<tr class="grand"><td>Total</td><td class="right">${money(i.total)}</td></tr><tr><td>Payé</td><td class="right">${money(i.paid)}</td></tr><tr><td><b>Solde</b></td><td class="right"><b>${money(i.balance)}</b></td></tr>${i.overpaid ? `<tr><td colspan="2" class="small">Le dépôt a dépassé le total de ${money(i.overpaid)} — ajouté au crédit en boutique du client.</td></tr>` : ''}</table>
    ${i.payments.length ? `<p class="small">Paiements : ${i.payments.map((p) => `${esc(payLabel(p.method))} ${money(p.amount)} (${dt(p.created_at)})`).join('; ')}</p>` : ''}<p class="small">${esc(S.terms)}</p></div>`;
  el.innerHTML = pageTop(`Invoice <span class="mono">${esc(i.number)}</span> ${statusPill(i.status)}`, `<button class="btn" id="printdoc">Print</button><button class="btn" id="print80">Print 80mm receipt</button>${i.balance > 0 && i.status !== 'void' ? '<button class="btn primary" id="pay">Take payment</button>' : ''}${isRole('manager') && i.status !== 'void' ? '<button class="btn" id="invdate">Change date</button><button class="btn danger" id="void">Void</button>' : ''}`) + `<div class="card">${doc()}</div>`;
  $('#printdoc').onclick = () => printHTML(doc());
  $('#print80').onclick = () => printHTML(receipt80(i), 'receipt80');
  if ($('#void')) $('#void').onclick = act(async () => { if (!confirm('Void this invoice? Stock from retail lines is returned.')) return; await POST(`/invoices/${i.id}/void`); pageInvoice(el, id); });
  // Change date: a sale voided and redone after midnight lands on the
  // wrong day. Moving the date moves the invoice and its payments
  // together, so daily revenue and money received follow.
  if ($('#invdate')) $('#invdate').onclick = () => {
    const cur = new Date(i.created_at.includes('T') ? i.created_at : i.created_at.replace(' ', 'T') + 'Z');
    const local = new Date(cur.getTime() - cur.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const m = modal(`<h2>Change invoice date</h2><p class="small muted">The invoice and its payments move to the chosen day in the daily reports. Deposits keep their original date. Future dates are not allowed.</p><form id="df">${field('Invoice date', inp('date', local, 'type="date" required autofocus'))}<div class="row"><button class="btn primary">Save date</button></div></form>`);
    $('#df', m).onsubmit = act(async (e) => { await POST(`/invoices/${i.id}/date`, form(e.target)); closeModal(); toast('Invoice date changed'); pageInvoice(el, id); });
  };
  if ($('#pay')) $('#pay').onclick = () => {
    const m = modal(`<h2>Take payment</h2><form id="pf">${field('Amount', inp('amount', i.balance, 'type="number" step="0.01" required autofocus'))}${field('Method', sel('method', PAY_METHODS_FULL, 'cash'))}${field('Reference', inp('reference'))}<div class="row"><button class="btn primary">Record payment</button><button class="btn" type="button" id="splitpay">Split</button></div></form>`);
    $('#pf', m).onsubmit = act(async (e) => { await POST(`/invoices/${i.id}/payments`, form(e.target)); closeModal(); toast('Payment recorded'); pageInvoice(el, id); });
    // Split payment on the invoice: the same Cash + Debit + Credit split
    // as the till, against the balance. Each non-zero part is recorded as
    // its own payment through the same endpoint as Take payment, so the
    // invoice ends paid with one payment per method (e.g. $20 cash +
    // $100 debit on a $120 repair). Debit/Credit are stored as the debit
    // or credit they really were, like at the till.
    $('#splitpay', m).onclick = () => {
      const total = i.balance;
      const m2 = modal(`<h2>Split payment</h2><p class="small muted">Balance ${money(total)} — split it across Cash, Debit and Credit. The amounts must add up to the balance.</p><form id="sf"><div class="grid g3">${field('Cash', inp('cash', '', 'type="number" min="0" step="0.01" placeholder="0.00"'))}${field('Debit', inp('debit', '', 'type="number" min="0" step="0.01" placeholder="0.00"'))}${field('Credit', inp('credit', '', 'type="number" min="0" step="0.01" placeholder="0.00"'))}</div><p class="small" id="srem">Remaining: ${money(total)}</p><button class="btn primary" id="sgo" disabled>Confirm split payment</button></form>`);
      const upd = () => {
        const vals = ['cash', 'debit', 'credit'].map((k) => Math.max(0, Number($(`#sf [name="${k}"]`, m2).value) || 0));
        const rem = splitRemaining(total, vals[0], vals[1], vals[2]);
        $('#srem', m2).textContent = `Remaining: ${money(Math.abs(rem) < 0.005 ? 0 : rem)}`;
        $('#sgo', m2).disabled = Math.abs(rem) >= 0.005;
      };
      $$('#sf input', m2).forEach((x) => (x.oninput = upd));
      $('#sf', m2).onsubmit = act(async () => {
        const payments = ['cash', 'debit', 'credit'].map((k) => ({ method: k, amount: Math.max(0, Number($(`#sf [name="${k}"]`, m2).value) || 0) })).filter((p) => p.amount > 0);
        if (!payments.length) throw new Error('Enter at least one payment');
        for (const p of payments) await POST(`/invoices/${i.id}/payments`, p);
        closeModal(); toast('Payment recorded'); pageInvoice(el, id);
      });
    };
  };
}

// ------------------------------------------------------------------ purchase orders + Parts4Cells
async function pagePOs(el) {
  const [pos, reorder] = await Promise.all([GET('/purchase-orders'), GET('/parts-order-list')]);
  el.innerHTML = pageTop('Purchase orders', '<button class="btn primary" id="new">+ New PO</button>') + `
  ${reorder.length || S.p4c_enabled ? `<div class="card ${S.p4c_enabled ? 'p4c' : ''}" style="margin-bottom:14px"><div class="row" style="justify-content:space-between"><div><h2 style="margin:0">${S.p4c_enabled ? 'Reorder from Parts4Cells' : 'Reorder low-stock parts'}</h2><div class="small muted">${reorder.length} item${reorder.length === 1 ? '' : 's'} at or below the low-stock level.${S.p4c_enabled ? ' Wholesale phone parts, shipped from Houston, TX.' : ''}</div></div>
    ${reorder.length ? '<div class="row"><button class="btn" id="csv">Download order list</button><button class="btn primary" id="mkpo">Create PO for all</button></div>' : ''}</div>
    ${reorder.length ? `<table style="margin-top:10px"><tr><th>Item</th><th class="right">Stock</th><th class="right">Suggested qty</th><th></th></tr>${reorder.map((r) => `<tr><td>${esc(r.name)}<div class="small muted mono">${esc(r.supplier_sku || r.sku)}</div></td><td class="right">${r.stock} / ${r.min_stock}</td><td class="right"><b>${r.suggested_qty}</b></td><td class="right">${r.parts4cells_url ? `<a class="btn sm" target="_blank" rel="noopener" href="${esc(r.parts4cells_url)}">Find on Parts4Cells ↗</a>` : esc(r.supplier || '')}</td></tr>`).join('')}</table>` : ''}</div>` : ''}
  <div class="card">${pos.length ? `<table><tr><th>PO</th><th>Supplier</th><th>Status</th><th>Created</th><th class="right">Lines</th><th class="right">Total</th></tr>${pos.map((p) => `<tr class="click" data-href="#/purchase-orders/${p.id}"><td class="mono">${esc(p.number)}</td><td>${esc(p.supplier)}</td><td>${statusPill(p.status)}</td><td>${d(p.created_at)}</td><td class="right">${p.line_count}</td><td class="right">${money(p.total)}</td></tr>`).join('')}</table>` : '<div class="empty">No purchase orders yet.</div>'}</div>`;
  bindRows(el);
  if ($('#csv')) $('#csv').onclick = () => {
    const csv = [`name,sku,supplier_sku,in_stock,order_qty${S.p4c_enabled ? ',parts4cells_link' : ''}`, ...reorder.map((r) => [r.name, r.sku, r.supplier_sku, r.stock, r.suggested_qty, ...(S.p4c_enabled ? [r.parts4cells_url] : [])].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `${S.p4c_enabled ? 'parts4cells-' : ''}order-${today()}.csv`; a.click();
  };
  if ($('#mkpo')) $('#mkpo').onclick = act(async () => { const po = await POST('/purchase-orders', { supplier: S.p4c_enabled ? 'Parts4Cells' : '', lines: reorder.map((r) => ({ item_id: r.item_id, qty: r.suggested_qty })) }); location.hash = '#/purchase-orders/' + po.id; });
  $('#new').onclick = async () => {
    const lines = [];
    const all = (await GET('/items')).filter((i) => i.kind !== 'service');
    const m = modal(`<h2>New purchase order</h2>${field('Supplier', inp('supplier', S.p4c_enabled ? 'Parts4Cells' : '', 'id="sup" list="sup2" placeholder="Supplier name"'))}<datalist id="sup2">${S.p4c_enabled ? '<option value="Parts4Cells">' : ''}</datalist>
      <div class="row"><input class="grow" id="iq" placeholder="Search parts to add…"></div><div id="ir"></div><div class="hr"></div><div id="ls"></div>
      <div class="row" style="margin-top:8px"><button class="btn primary" id="save">Create PO</button></div>`, { wide: true });
    const draw = () => {
      $('#ls', m).innerHTML = lines.length ? `<table>${lines.map((l, i) => `<tr><td>${esc(l.name)}</td><td style="width:80px"><input type="number" min="1" value="${l.qty}" data-q="${i}"></td><td style="width:100px"><input type="number" step="0.01" value="${l.unit_cost}" data-c="${i}"></td><td><button class="btn sm danger" data-r="${i}">✕</button></td></tr>`).join('')}</table>` : '<div class="muted small">No items yet.</div>';
      $$('[data-q]', m).forEach((x) => (x.onchange = () => (lines[x.dataset.q].qty = Number(x.value))));
      $$('[data-c]', m).forEach((x) => (x.onchange = () => (lines[x.dataset.c].unit_cost = Number(x.value))));
      $$('[data-r]', m).forEach((x) => (x.onclick = () => { lines.splice(x.dataset.r, 1); draw(); }));
    };
    $('#iq', m).oninput = (e) => {
      const q = e.target.value.toLowerCase();
      const hits = q ? all.filter((i) => `${i.name} ${i.sku} ${i.supplier_sku}`.toLowerCase().includes(q)).slice(0, 8) : [];
      $('#ir', m).innerHTML = hits.map((i) => `<div class="row" style="justify-content:space-between;padding:4px 0"><span>${esc(i.name)} <span class="muted small">${i.stock} in stock</span></span><button class="btn sm" data-a="${i.id}">Add</button></div>`).join('');
      $$('[data-a]', m).forEach((b) => (b.onclick = () => { const i = all.find((x) => x.id == b.dataset.a); lines.push({ item_id: i.id, name: i.name, qty: Math.max(1, i.min_stock * 2 - i.stock), unit_cost: i.cost }); draw(); }));
    };
    $('#save', m).onclick = act(async () => { if (!lines.length) throw new Error('Add at least one item'); const po = await POST('/purchase-orders', { supplier: $('#sup', m).value, lines }); closeModal(); location.hash = '#/purchase-orders/' + po.id; });
    draw();
  };
}
async function pagePO(el, id) {
  const p = await GET('/purchase-orders/' + id);
  el.innerHTML = pageTop(`PO <span class="mono">${esc(p.number)}</span> ${statusPill(p.status)}`, `${p.status === 'draft' ? '<button class="btn" id="ord">Mark ordered</button>' : ''}${['draft', 'ordered', 'partial'].includes(p.status) ? '<button class="btn primary" id="rcv">Receive</button>' : ''}<button class="btn" id="printdoc">Print</button>`) + `
    <div class="card"><div class="muted">Supplier: <b>${esc(p.supplier)}</b> · Created ${d(p.created_at)}</div>
    <table style="margin-top:10px"><tr><th>Item</th><th>Supplier SKU</th><th class="right">Ordered</th><th class="right">Received</th><th class="right">Unit cost</th><th class="right">Amount</th></tr>${p.lines.map((l) => `<tr><td>${esc(l.name)}</td><td class="mono">${esc(l.supplier_sku)}</td><td class="right">${l.qty}</td><td class="right">${l.received_qty}</td><td class="right">${money(l.unit_cost)}</td><td class="right">${money(l.qty * l.unit_cost)}</td></tr>`).join('')}
    <tr><td colspan="5"><b>Total</b></td><td class="right"><b>${money(p.total)}</b></td></tr></table></div>`;
  if ($('#ord')) $('#ord').onclick = act(async () => { await POST(`/purchase-orders/${id}/status`, { status: 'ordered' }); pagePO(el, id); });
  if ($('#rcv')) $('#rcv').onclick = () => {
    const m = modal(`<h2>Receive items</h2><form id="rf"><table>${p.lines.map((l) => `<tr><td>${esc(l.name)}</td><td class="muted right">${l.received_qty}/${l.qty}</td><td style="width:90px"><input type="number" data-l="${l.id}" value="${l.qty - l.received_qty}" min="0"></td></tr>`).join('')}</table><div style="margin-top:10px"><button class="btn primary">Receive into stock</button></div></form>`);
    $('#rf', m).onsubmit = act(async () => { await POST(`/purchase-orders/${id}/receive`, { lines: $$('[data-l]', m).map((x) => ({ line_id: Number(x.dataset.l), qty: Number(x.value) })).filter((x) => x.qty) }); closeModal(); toast('Stock updated'); pagePO(el, id); });
  };
  $('#printdoc').onclick = () => printHTML(`<div class="doc">${docHead('Purchase order', p.number, p.created_at)}<p><b>Supplier:</b> ${esc(p.supplier)}</p><table><tr><th>Item</th><th>Supplier SKU</th><th>Qty</th><th>Unit</th></tr>${p.lines.map((l) => `<tr><td>${esc(l.name)}</td><td>${esc(l.supplier_sku)}</td><td>${l.qty}</td><td>${money(l.unit_cost)}</td></tr>`).join('')}</table><p><b>Total ${money(p.total)}</b></p></div>`);
}

// ------------------------------------------------------------------ appointments
async function pageAppointments(el) {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const from = localDate(start);
  const to = localDate(start, 13);
  const rows = await GET(`/appointments?from=${from}&to=${to}`);
  const days = [...Array(14)].map((_, i) => localDate(start, i));
  el.innerHTML = pageTop('Appointments', '<button class="btn primary" id="new">+ Book appointment</button>') + `<div class="grid g2">${days.map((day) => { const list = rows.filter((a) => a.starts_at.slice(0, 10) === day); return `<div class="card"><h3>${new Date(day + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</h3>${list.map((a) => `<div class="note row" style="justify-content:space-between;${a.status === 'done' ? 'opacity:.55' : ''}"><div>${a.status === 'done' ? '<span class="pill ok">done</span> ' : ''}<b>${esc(a.starts_at.slice(11, 16))}</b> ${esc(a.title)} ${a.source === 'ai' ? '<span class="pill brand">AI</span>' : ''}<div class="small muted">${esc(a.customer_name || '')} ${esc(a.customer_phone || '')} ${esc(a.notes)}</div></div><div class="row">${a.status === 'done' ? '' : `<button class="btn sm" data-done="${a.id}">Done</button>`}<button class="btn sm danger" data-cx="${a.id}">✕</button></div></div>`).join('') || '<div class="muted small">—</div>'}</div>`; }).join('')}</div>`;
  $$('[data-done]', el).forEach((b) => (b.onclick = act(async () => { await PUT('/appointments/' + b.dataset.done, { status: 'done' }); toast('Marked done'); pageAppointments(el); })));
  $$('[data-cx]', el).forEach((b) => (b.onclick = act(async () => { await PUT('/appointments/' + b.dataset.cx, { status: 'cancelled' }); pageAppointments(el); })));
  $('#new').onclick = () => {
    const m = modal(`<h2>Book appointment</h2><form id="af"><div class="grid g2">${field('Date', inp('date', from, 'type="date" required'))}${field('Time', inp('time', '10:00', 'type="time" required'))}${field('Customer name', inp('name', '', 'required autofocus'))}${field('Phone', inp('phone', '', 'type="tel"'))}${field('Minutes', inp('minutes', 30, 'type="number"'))}${field('What for', inp('title', '', 'required placeholder="iPhone 13 screen"'))}</div>${field('Notes', '<textarea name="notes"></textarea>')}<button class="btn primary">Book</button></form>`);
    $('#af', m).onsubmit = act(async (e) => { const f = form(e.target); await POST('/appointments', { ...f, starts_at: `${f.date}T${f.time}` }); closeModal(); pageAppointments(el); });
  };
}

// ------------------------------------------------------------------ reports
async function pageReports(el) {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const r = await GET('/reports?' + q);
  const max = Math.max(1, ...r.daily.map((x) => x.revenue));
  el.innerHTML = pageTop('Reports', `<form class="row" id="rf"><input type="date" name="from" value="${esc(r.from)}"><input type="date" name="to" value="${esc(r.to)}"><button class="btn">Apply</button><button type="button" class="btn" id="csv">Export CSV</button></form>`) + `
  <div class="grid g4"><div class="card stat"><div class="n">${money(r.sales.revenue)}</div><div class="l">Revenue (incl. tax)</div></div><div class="card stat"><div class="n">${money(r.sales.gross_profit)}</div><div class="l">Gross profit</div></div>
    <div class="card stat"><div class="n">${r.tickets_closed}<span class="muted" style="font-size:14px"> / ${r.tickets_created}</span></div><div class="l">Tickets closed / created</div></div><div class="card stat"><div class="n">${money(r.inventory_value)}</div><div class="l">Inventory value (cost)</div></div></div>
  <div class="grid g2" style="margin-top:14px">
    <div class="card"><h2>Daily sales</h2>${r.daily.map((x) => `<div class="row small" style="margin:3px 0"><span style="width:84px">${d(x.day)}</span><div class="grow"><div class="bar" style="width:${(x.revenue / max) * 100}%"></div></div><span style="width:80px" class="right">${money(x.revenue)}</span></div>`).join('') || '<div class="muted">No sales in range.</div>'}</div>
    <div class="card"><h2>Payments by method</h2><table>${r.payments_by_method.map((p) => `<tr><td>${esc(payLabel(p.method))}</td><td class="right">${money(p.amount)}</td></tr>`).join('') || '<tr><td class="muted">None</td></tr>'}</table>
      <h2 style="margin-top:14px">Summary</h2><table><tr><td>Invoices</td><td class="right">${r.sales.invoices}</td></tr><tr><td>Money received</td><td class="right">${money(r.sales.received)}</td></tr><tr><td>Tax collected</td><td class="right">${money(r.sales.tax)}</td></tr>${(r.sales.taxes || []).map((x) => `<tr><td>&nbsp;&nbsp;${esc(x.name)}</td><td class="right">${money(x.amount)}</td></tr>`).join('')}<tr><td>Cost of goods</td><td class="right">${money(r.sales.cogs)}</td></tr><tr><td>Outstanding balances</td><td class="right">${money(r.sales.outstanding)}</td></tr></table></div>
    <div class="card"><h2>Top devices repaired</h2><table>${r.top_repairs.map((x) => `<tr><td>${esc(x.device)}</td><td class="right">${x.n}</td></tr>`).join('') || '<tr><td class="muted">—</td></tr>'}</table></div>
    <div class="card"><h2>Top sellers</h2><table>${r.top_items.map((x) => `<tr><td>${esc(x.description)}</td><td class="right">${x.qty}</td><td class="right">${money(x.revenue)}</td></tr>`).join('') || '<tr><td class="muted">—</td></tr>'}</table></div>
    <div class="card"><h2>Open tickets by status</h2><table>${r.tickets_by_status.filter((x) => !S.closed_statuses.includes(x.status)).map((x) => `<tr><td>${statusPill(x.status)}</td><td class="right">${x.n}</td></tr>`).join('')}</table>
      ${r.deposits_held ? `<p class="small muted" style="margin-bottom:0">Deposits held on open tickets: <b>${money(r.deposits_held)}</b></p>` : ''}</div>
  </div>
  <div class="card" style="margin-top:14px"><h2>Profit by repair type</h2>${r.by_repair_type.length ? `<div class="table-wrap"><table><tr><th>Repair type</th><th class="right">Jobs</th><th class="right">Revenue</th><th class="right">Parts cost</th><th class="right">Profit</th><th class="right">Per job</th><th class="right">Margin</th></tr>
    ${r.by_repair_type.map((x) => `<tr><td>${esc(x.repair_type)}</td><td class="right">${x.jobs}</td><td class="right">${money(x.revenue)}</td><td class="right">${money(x.cost)}</td><td class="right"><b>${money(x.profit)}</b></td><td class="right">${money(x.profit_per_job)}</td><td class="right">${x.margin_pct}%</td></tr>`).join('')}</table></div>` : '<div class="muted">No invoiced repairs in this range. Set a repair type on tickets to see this breakdown.</div>'}
    <p class="small muted" style="margin-bottom:0">Revenue is before tax and after discounts, from invoiced repair tickets. A ticket with several repair types (e.g. screen + battery) splits its revenue, parts cost and profit evenly between them, so the rows add up to the real total; it still counts as one job under each type.</p></div>
  <div class="card" style="margin-top:14px"><h2>Technicians</h2>${r.by_technician.length ? `<div class="table-wrap"><table><tr><th>Technician</th><th class="right">Closed</th><th class="right">Hours logged</th><th class="right">Revenue</th><th class="right">Profit</th><th class="right">Revenue / hour</th><th class="right">Commission</th></tr>
    ${r.by_technician.map((x) => `<tr><td>${esc(x.tech)}</td><td class="right">${x.closed}</td><td class="right">${x.hours}</td><td class="right">${money(x.revenue)}</td><td class="right">${money(x.profit)}</td><td class="right">${x.hours ? money(x.revenue / x.hours) : '—'}</td><td class="right">${x.commission_rate ? `<b>${money(x.commission)}</b> <span class="small muted">(${x.commission_rate}% of ${esc(x.commission_basis)})</span>` : '<span class="muted small">no rate set</span>'}</td></tr>`).join('')}</table></div>` : '<div class="muted">—</div>'}
    <p class="small muted" style="margin-bottom:0">Set commission rates in Settings → Users, and choose profit or revenue as the basis in Settings → Tickets.</p></div>`;
  $('#rf').onsubmit = (e) => { e.preventDefault(); location.hash = '#/reports?' + new URLSearchParams(form(e.target)); };
  $('#csv').onclick = () => { const q2 = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`; const csv = ['day,invoices,revenue', ...r.daily.map((x) => `${x.day},${x.invoices},${Number(x.revenue).toFixed(2)}`), '', 'repair_type,jobs,revenue,parts_cost,profit,margin_pct', ...r.by_repair_type.map((x) => [x.repair_type, x.jobs, x.revenue, x.cost, x.profit, x.margin_pct].map(q2).join(',')), '', 'technician,closed,hours,revenue,profit,commission', ...r.by_technician.map((x) => [x.tech, x.closed, x.hours, x.revenue, x.profit, x.commission].map(q2).join(','))].join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `sales-${r.from}-${r.to}.csv`; a.click(); };
}

// Daily: the owner's month sheet, filled in by the POS. One row per day:
// money received by method, card fees (2.3% of credit + 10c per debit), and the day's
// total split by sale type. Admin only, like Reports — the owner's numbers.
async function pageDaily(el) {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  const r = await GET('/daily?' + q);
  const monthName = new Date(r.month + '-15T12:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const dow = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const showOther = r.totals.other !== 0;
  const amt = (n) => (n ? money(n) : '<span class="muted">0.00</span>');
  // Owner's column order: the day's headline numbers first (cash, card,
  // total, total profit), then the sale-type split, and the debit/credit/
  // fees detail far right. Each group carries a tint class (see app.css).
  // A day over $300 profit paints its Total and Total profit cells green,
  // under $300 red — only those two cells. Future and no-sale days stay
  // neutral, and so does the month-total row (a month is not a day).
  const verdict = (x, day) => (!day || x.date > r.today || !x.total) ? '' : (x.total_profit >= 300 ? ' dc-good' : ' dc-bad');
  const cells = (x, day) => `<td class="right dc-cash">${amt(x.cash)}</td><td class="right dc-card">${amt(x.card)}</td><td class="right dc-total${verdict(x, day)}"><b>${amt(x.total)}</b></td><td class="right dc-tprofit${verdict(x, day)}"><b>${amt(x.total_profit)}</b></td><td class="right dc-repair">${amt(x.repair)}</td><td class="right dc-repair">${amt(x.repair_profit)}</td><td class="right dc-phones">${amt(x.phones)}</td><td class="right dc-phones">${amt(x.phones_profit)}</td><td class="right dc-acc">${amt(x.accessories)}</td><td class="right dc-acc">${amt(x.accessories_profit)}</td><td class="right dc-recharge">${amt(x.recharge)}</td><td class="right dc-recharge">${amt(x.recharge_profit)}</td><td class="right dc-detail">${amt(x.debit)}</td><td class="right dc-detail">${amt(x.credit)}</td>${showOther ? `<td class="right dc-detail">${amt(x.other)}</td>` : ''}<td class="right dc-detail">${amt(x.card_fees)}</td>`;
  el.innerHTML = pageTop('Daily', `<div class="row"><a class="btn" href="#/daily?month=${r.prev}">← Prev</a><b>${esc(monthName)}</b><a class="btn" href="#/daily?month=${r.next}">Next →</a></div>`) + `
  <div class="card"><div class="table-wrap daily-wrap"><table class="daily-table">
    <thead><tr><th>Date</th><th>Day</th><th class="right dc-cash">Cash</th><th class="right dc-card">Card</th><th class="right dc-total">Total</th><th class="right dc-tprofit">Total profit</th><th class="right dc-repair">Repair</th><th class="right dc-repair">Repair profit</th><th class="right dc-phones">Phones</th><th class="right dc-phones">Phones profit</th><th class="right dc-acc">Accessories</th><th class="right dc-acc">Accessories profit</th><th class="right dc-recharge">Recharge</th><th class="right dc-recharge">Recharge profit</th><th class="right dc-detail">Debit</th><th class="right dc-detail">Credit</th>${showOther ? '<th class="right dc-detail">Other</th>' : ''}<th class="right dc-detail">Card fees</th></tr></thead>
    <tbody>${r.days.map((x) => `<tr${x.date === r.today ? ' class="sel"' : ''}><td class="mono">${x.date.slice(8)}/${x.date.slice(5, 7)}/${x.date.slice(0, 4)}</td><td>${dow[x.weekday]}</td>${cells(x, true)}</tr>`).join('')}</tbody>
    <tfoot><tr class="group"><td colspan="2">Month total</td>${cells(r.totals)}</tr></tfoot>
  </table></div>
  <p class="small muted" style="margin-bottom:0">Money received each day by method (invoice payments plus deposits not yet applied). Card fees = 2.3% of credit + $0.10 per debit transaction. Repair is ticket work; Phones and Recharge stand alone; Accessories is everything else. The four split the day's total, and each profit column is that share minus its cost and, on non-cash sales, its tax — Total profit matches the Reports gross profit for the day.</p></div>`;
}

// ------------------------------------------------------------------ settings
async function pageSettings(el, tab = 'store') {
  const tabs = [['store', 'Store'], ['tickets', 'Tickets'], ['users', 'Users'], ['ai', 'AI & API'], ['integrations', 'Webhooks'], ['parts', 'Parts4Cells']];
  el.innerHTML = pageTop('Settings') + `<div class="tabs">${tabs.map(([k, l]) => `<a href="#/settings/${k}" class="${k === tab ? 'on' : ''}">${l}</a>`).join('')}</div><div id="tab"></div>`;
  const t = $('#tab');
  const saveForm = (f, fields) => act(async (e) => { const v = form(e.target); const patch = {}; for (const k of fields) patch[k] = v[k]; S = await PUT('/settings', patch); refreshLogo(); toast('Saved'); });
  if (tab === 'store') {
    t.innerHTML = `<form class="card" id="sf"><div class="grid g2">${field('Store name', inp('store_name', S.store_name))}${field('Phone', inp('store_phone', S.store_phone))}${field('Email', inp('store_email', S.store_email))}${field('Address', inp('store_address', S.store_address))}${field('Hours', inp('store_hours', S.store_hours))}${field('Currency (ISO code)', inp('currency', S.currency))}${field('Tax 1 name', inp('tax1_name', S.tax1_name))}${field('Tax 1 rate %', inp('tax1_rate', S.tax1_rate, 'type="number" step="0.001" min="0"'))}${field('N° TPS', inp('tax1_number', S.tax1_number))}${field('Tax 2 name', inp('tax2_name', S.tax2_name))}${field('Tax 2 rate % (0 to disable)', inp('tax2_rate', S.tax2_rate, 'type="number" step="0.001" min="0"'))}${field('N° TVQ', inp('tax2_number', S.tax2_number))}${field('Time zone (for reports and “today”)', inp('timezone', S.timezone, 'list="tzs" placeholder="America/Chicago"') + `<datalist id="tzs">${(Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : []).map((z) => `<option value="${z}">`).join('')}</datalist>`)}${field('Public URL (for tracking links)', inp('public_url', S.public_url, 'placeholder="https://repairs.myshop.com"'))}</div>
      ${field('Terms & conditions (shown on receipts)', `<textarea name="terms">${esc(S.terms)}</textarea>`)}<button class="btn primary">Save</button></form>`;
    $('#sf').onsubmit = saveForm($('#sf'), ['store_name', 'store_phone', 'store_email', 'store_address', 'store_hours', 'currency', 'tax1_name', 'tax1_rate', 'tax1_number', 'tax2_name', 'tax2_rate', 'tax2_number', 'timezone', 'public_url', 'terms']);
  }
  if (tab === 'tickets') {
    t.innerHTML = `<form class="card" id="sf"><div class="grid g2">${field('Ticket prefix', inp('ticket_prefix', S.ticket_prefix))}${field('Invoice prefix', inp('invoice_prefix', S.invoice_prefix))}${field('Default warranty (days)', inp('default_warranty_days', S.default_warranty_days, 'type="number"'))}${field('Diagnostic fee', inp('diagnostic_fee', S.diagnostic_fee, 'type="number" step="0.01"'))}</div>
      ${field('Statuses (one per line, in workflow order)', `<textarea name="ticket_statuses" rows="8">${esc(S.ticket_statuses.join('\n'))}</textarea>`)}
      ${field('Closed statuses (one per line)', `<textarea name="closed_statuses">${esc(S.closed_statuses.join('\n'))}</textarea>`)}
      ${field('Notify customer when status becomes (one per line)', `<textarea name="notify_statuses">${esc(S.notify_statuses.join('\n'))}</textarea>`)}
      ${field('Device checklist items (one per line)', `<textarea name="checklist" rows="8">${esc(S.checklist.join('\n'))}</textarea>`)}
      <div class="grid g2">${field('Repair types (one per line — a ticket can have several; used for profit reports)', `<textarea name="repair_types" rows="8">${esc((S.repair_types || []).join('\n'))}</textarea>`)}
      ${field('Extra ticket fields (one per line, e.g. VIN, Mileage, Color)', `<textarea name="ticket_custom_fields" rows="8" placeholder="VIN\nMileage\nColor">${esc((S.ticket_custom_fields || []).join('\n'))}</textarea>`)}</div>
      ${field('Technician commission is a % of', sel('commission_basis', [['profit', 'Profit (repair revenue − parts cost)'], ['revenue', 'Revenue (before tax)']], S.commission_basis))}
      <p class="small muted">Email/SMS notifications are sent when SMTP or Twilio settings are present in the server's environment (see README).</p><button class="btn primary">Save</button></form>`;
    $('#sf').onsubmit = act(async (e) => { const v = form(e.target); const lines = (k) => v[k].split('\n').map((x) => x.trim()).filter(Boolean); S = await PUT('/settings', { ticket_prefix: v.ticket_prefix, invoice_prefix: v.invoice_prefix, default_warranty_days: v.default_warranty_days, diagnostic_fee: v.diagnostic_fee, ticket_statuses: lines('ticket_statuses'), closed_statuses: lines('closed_statuses'), notify_statuses: lines('notify_statuses'), checklist: lines('checklist'), repair_types: lines('repair_types'), ticket_custom_fields: lines('ticket_custom_fields'), commission_basis: v.commission_basis }); toast('Saved'); });
  }
  if (tab === 'users') {
    const users = await GET('/users');
    t.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between"><h2>Team</h2><button class="btn primary" id="nu">+ Add user</button></div><table><tr><th>Name</th><th>Email</th><th>Role</th><th class="right">Commission</th><th>Status</th><th></th></tr>${users.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${esc(u.role)}</td><td class="right">${u.commission_rate ? u.commission_rate + '%' : '—'}</td><td>${u.active ? '<span class="pill ok">active</span>' : '<span class="pill">disabled</span>'}</td><td class="right"><button class="btn sm" data-u="${u.id}">Edit</button></td></tr>`).join('')}</table>
      <p class="small muted">Roles: <b>tech</b> – tickets, customers, POS · <b>manager</b> – plus inventory, purchasing, voids · <b>admin</b> – plus reports, Daily, settings, users, API keys. No per-seat limits.</p></div>`;
    const edit = (u) => { const m = modal(`<h2>${u ? 'Edit' : 'Add'} user</h2><form id="uf">${field('Name', inp('name', u?.name, 'required autofocus'))}${field('Email', inp('email', u?.email, 'type="email" required'))}${field('Role', sel('role', ['tech', 'manager', 'admin'], u?.role || 'tech'))}${field(`Commission % (of ${S.commission_basis === 'revenue' ? 'revenue' : 'profit'} on their repairs)`, inp('commission_rate', u?.commission_rate || 0, 'type="number" min="0" max="100" step="0.5"'))}${field(u ? 'New password (leave blank to keep)' : 'Password (8+ characters)', inp('password', '', `type="password" ${u ? '' : 'required minlength="8"'}`))}${u ? `<label class="check" style="margin-bottom:12px"><input type="checkbox" name="active" ${u.active ? 'checked' : ''}> Active</label>` : ''}<button class="btn primary">Save</button></form>`);
      $('#uf', m).onsubmit = act(async (e) => { const f = form(e.target); if (!f.password) delete f.password; u ? await PUT('/users/' + u.id, f) : await POST('/users', f); closeModal(); pageSettings(el, 'users'); }); };
    $('#nu').onclick = () => edit(null); $$('[data-u]', t).forEach((b) => (b.onclick = () => edit(users.find((u) => u.id == b.dataset.u))));
  }
  if (tab === 'ai') {
    const keys = await GET('/api-keys');
    const base = (S.public_url || location.origin).replace(/\/$/, '');
    t.innerHTML = `<div class="grid g2"><div class="card"><h2>Connect Claude or ChatGPT</h2>
      <p>OpenRepairPOS includes an <b>MCP server</b>, so AI assistants can look up tickets, quote repairs, book appointments, check stock and run reports for you.</p>
      <h3>1. Create a key</h3><p class="small">Create an API key below and copy it (it's shown once).</p>
      <h3>2. Add the connector</h3><div class="small"><b>Claude</b> (claude.ai or desktop): Settings → Connectors → Add custom connector → paste the URL below.<br><b>ChatGPT</b>: Settings → Apps & Connectors → Advanced → Developer mode → Create connector → paste the URL, authentication “No authentication”.<br><b>Claude Code</b>: <span class="mono">claude mcp add --transport http openrepairpos ${esc(base)}/mcp --header "Authorization: Bearer YOUR_KEY"</span></div>
      <div class="code" style="margin-top:8px">${esc(base)}/mcp/YOUR_KEY</div>
      <p class="small muted">Your server must be reachable from the internet over HTTPS for Claude.ai and ChatGPT to connect (see README → Deploy). Treat the URL like a password.</p></div>
      <div class="card"><div class="row" style="justify-content:space-between"><h2>API keys</h2><button class="btn primary" id="nk">+ Create key</button></div><div id="newkey"></div>
      ${keys.length ? `<table><tr><th>Name</th><th>Key</th><th>Last used</th><th></th></tr>${keys.map((k) => `<tr><td>${esc(k.name)}</td><td class="mono">${esc(k.prefix)}…</td><td>${k.last_used_at ? dt(k.last_used_at) : 'never'}</td><td class="right"><button class="btn sm danger" data-k="${k.id}">Revoke</button></td></tr>`).join('')}</table>` : '<div class="muted">No keys yet.</div>'}
      <p class="small muted">The same keys work for the REST API: <span class="mono">Authorization: Bearer orp_…</span> on any <span class="mono">/api/…</span> endpoint.</p></div></div>`;
    $('#nk').onclick = act(async () => { const name = prompt('Name this key (e.g. "Claude", "ChatGPT", "Zapier")', 'Claude'); if (!name) return; const k = await POST('/api-keys', { name }); await pageSettings(el, 'ai'); $('#newkey').innerHTML = `<div class="card p4c" style="margin:10px 0"><b>Copy now — it won't be shown again.</b><div class="code" style="margin-top:6px">MCP URL: ${esc(base)}/mcp/${esc(k.key)}\nKey: ${esc(k.key)}</div><p class="small muted" style="margin:6px 0">Prefer the header form (Authorization: Bearer …) where your AI client supports it — URLs can end up in logs.</p><button class="btn sm" id="cp">Copy MCP URL</button></div>`; $('#cp').onclick = () => navigator.clipboard.writeText(`${base}/mcp/${k.key}`).then(() => toast('Copied')); });
    $$('[data-k]', t).forEach((b) => (b.onclick = act(async () => { if (!confirm('Revoke this key? Connected assistants will stop working.')) return; await DEL('/api-keys/' + b.dataset.k); pageSettings(el, 'ai'); })));
  }
  if (tab === 'integrations') {
    const EVENTS = ['ticket.created', 'ticket.status_changed', 'ticket.deposit', 'invoice.created', 'invoice.paid', 'invoice.voided', 'customer.created', 'appointment.booked', 'stock.low'];
    const hooks = [...(S.webhooks || [])];
    const draw = () => {
      t.innerHTML = `<div class="card"><h2>Webhooks</h2><p>Send events to other apps — Zapier, Make, n8n, Google Sheets, your own scripts or a plugin. OpenRepairPOS POSTs JSON to each URL when the selected events happen.</p>
        ${hooks.map((h, i) => `<div class="card" style="margin-bottom:10px;box-shadow:none"><div class="row"><input class="grow" data-url="${i}" value="${esc(h.url)}" placeholder="https://hooks.zapier.com/…"><button class="btn sm danger" data-del="${i}">Remove</button></div>
          <div class="checks" style="margin-top:8px"><label class="check"><input type="checkbox" data-ev="${i}" value="*" ${(h.events || ['*']).includes('*') ? 'checked' : ''}> All events</label>${EVENTS.map((e) => `<label class="check"><input type="checkbox" data-ev="${i}" value="${e}" ${(h.events || []).includes(e) ? 'checked' : ''}> ${e}</label>`).join('')}</div></div>`).join('') || '<div class="muted" style="margin-bottom:10px">No webhooks yet.</div>'}
        <div class="row"><button class="btn" id="wadd">+ Add webhook</button><button class="btn primary" id="wsave">Save</button><button class="btn" id="wtest">Send test event</button></div>
        <p class="small muted">Each request has a JSON body <span class="mono">{ event, at, data }</span>. Set a <span class="mono">WEBHOOK_SECRET</span> environment variable to sign requests (header <span class="mono">X-OpenRepairPOS-Signature</span>, HMAC-SHA256). For deeper integrations use the REST API or MCP keys from the AI & API tab.</p></div>`;
      const collect = () => hooks.forEach((h, i) => { h.url = $(`[data-url="${i}"]`, t).value.trim(); const ev = $$(`[data-ev="${i}"]:checked`, t).map((x) => x.value); h.events = ev.includes('*') || !ev.length ? ['*'] : ev; });
      $('#wadd', t).onclick = () => { collect(); hooks.push({ url: '', events: ['*'] }); draw(); };
      $$('[data-del]', t).forEach((b) => (b.onclick = () => { collect(); hooks.splice(Number(b.dataset.del), 1); draw(); }));
      $('#wsave', t).onclick = act(async () => { collect(); S = await PUT('/settings', { webhooks: hooks.filter((h) => h.url) }); toast('Webhooks saved'); });
      $('#wtest', t).onclick = act(async () => { await POST('/webhooks/test'); toast('Test event sent to saved webhooks'); });
    };
    draw();
  }
  if (tab === 'parts') {
    t.innerHTML = `<form class="card p4c" id="sf"><h2>Parts4Cells</h2><p>OpenRepairPOS includes reorder links to Parts4Cells, a Houston, Texas wholesaler of phone and tablet replacement parts. Low-stock items get a "Find on Parts4Cells" link and purchase orders suggest Parts4Cells as the supplier. You can still buy from any supplier: just type its name on the purchase order or item.</p>
      ${field('Your Parts4Cells account email (optional, for your reference)', inp('p4c_account_email', S.p4c_account_email, 'type="email"'))}
      <div class="row"><button class="btn primary">Save</button><a class="btn" href="https://parts4cells.com" target="_blank" rel="noopener">Open Parts4Cells ↗</a></div>
      <p class="small muted">Tip: store the Parts4Cells SKU in each item's “Supplier SKU” field for exact matches. Nothing about your shop is sent to Parts4Cells. The links include a tag (utm_source=openrepairpos) so Parts4Cells can see a visit came from OpenRepairPOS; it doesn't identify your shop.</p></form>`;
    $('#sf').onsubmit = saveForm($('#sf'), ['p4c_account_email']);
  }

}

window.closeModal = closeModal;
boot();
