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
    'MacBook Air 13 M5', 'MacBook Air 15 M5', 'MacBook Air 13 M4', 'MacBook Air 15 M4',
    'MacBook Air 13 M3', 'MacBook Air 15 M3', 'MacBook Air 13 M2', 'MacBook Air 15 M2',
    'MacBook Air 13 M1', 'MacBook Air 13 2020 Intel', 'MacBook Air 13 2019', 'MacBook Air 13 2018',
    'MacBook Air 13 2017', 'MacBook Air 11 2015', 'MacBook Air 13 2015', 'MacBook Air 11 2014',
    'MacBook Air 13 2014', 'MacBook Air 11 2013', 'MacBook Air 13 2013', 'MacBook Air 11 2012',
    'MacBook Air 13 2012', 'MacBook Air 11 2011', 'MacBook Air 13 2011', 'MacBook Pro 14 M6',
    'MacBook Pro 14 PROLED XDR', 'MacBook Pro 16 PROLED XDR', 'MacBook Pro 14 M5', 'MacBook Pro 14 M5 Pro',
    'MacBook Pro 16 M5 Pro', 'MacBook Pro 14 M4', 'MacBook Pro 16 M4', 'MacBook Pro 14 M3',
    'MacBook Pro 16 M3', 'MacBook Pro 13 M2', 'MacBook Pro 14 M2 Pro', 'MacBook Pro 16 M2 Pro',
    'MacBook Pro 13 M1', 'MacBook Pro 14 M1 Pro', 'MacBook Pro 16 M1 Pro', 'MacBook Pro 13 2019',
    'MacBook Pro 15 2019', 'MacBook Pro 16 2019', 'MacBook Pro 13 2020 Intel', 'MacBook Pro 13 2018',
    'MacBook Pro 15 2018', 'MacBook Pro 13 2017', 'MacBook Pro 15 2017', 'MacBook Pro 13 2016',
    'MacBook Pro 15 2016', 'MacBook Pro 13 2015', 'MacBook Pro 15 2015', 'MacBook Pro 13 2014',
    'MacBook Pro 15 2014', 'MacBook Pro 13 2013', 'MacBook Pro 15 2013', 'MacBook Pro 13 Retina 2012',
    'MacBook Pro 13 2012', 'MacBook Pro 15 Retina 2012', 'MacBook Pro 15 2012', 'MacBook Pro 13 2011',
    'MacBook Pro 15 2011', 'MacBook Pro 17 2011', 'MacBook Neo 13', 'MacBook 12 (2015-2017)',
    'iPad 10', 'iPad 2025', 'iPad 5',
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

// Session response cache (owner, 2026-12-15): every screen used to
// refetch everything on every visit, and each call takes a second
// or more, so moving between screens felt like starting over. GET
// responses are kept in memory for the session and reused when a
// screen is revisited; any write (POST/PUT/DELETE) clears the whole
// cache, so after one of the user's own actions the next screen
// always loads fresh data — the cache can only ever serve what the
// user's last action left behind. Nothing is stored on disk: a full
// page reload starts empty, exactly like before. Callers get a
// copy, so a page that sorts or edits its list cannot poison what
// the next screen reuses.
const apiCache = new Map();
async function api(method, url, body) {
  if (method === 'GET' && apiCache.has(url)) return structuredClone(apiCache.get(url));
  const r = await fetch('/api' + url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && !url.startsWith('/login') && !url.startsWith('/setup')) { ME = null; boot(); throw new Error('Signed out'); }
  if (!r.ok) throw new Error(data.error || `Request failed (${r.status})`);
  if (method === 'GET') { apiCache.set(url, data); return structuredClone(data); }
  apiCache.clear();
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
// Display order for a day's payments by method (the Daily's order):
// Cash, Credit, Debit first, anything else after.
const payOrder = (m) => { const i = ['cash', 'credit', 'debit'].indexOf(m); return i < 0 ? 99 : i; };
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

// 40 x 30 mm price label for a laptop for sale (lot 47, 2026-12-17).
// Laptops carry no IMEI or serial number (Malek's rule), so the label
// is built from the product name: the first "·" segment is the title,
// the rest is the specs line he wants on the shelf label (e.g.
// "i5 10th · 256 SSD · 8GB RAM"), and the barcode is the item's own
// barcode or SKU, which scans at the register to add the laptop to
// the cart.
function laptopLabelParts(i) {
  const segs = String(i.name || '').split('·').map((s) => s.trim()).filter(Boolean);
  // Apple names stand alone on the label (Malek, 2026-12-17): the
  // title is "MacBook Air 13 (2018)", never "Apple MacBook Air 13
  // (2018)" — nobody says "Apple MacBook", and the shorter title
  // also fits the 40x30 label.
  const title = (String(i.brand || '').trim().toLowerCase() === 'apple' && i.model
    ? String(i.model).trim()
    : [i.brand, i.model].filter(Boolean).join(' ').trim()) || segs[0] || i.name || '';
  const specs = segs.slice(1).join(' · ');
  const code = i.barcode || i.sku || '';
  return { title, specs, code };
}

function laptopLabel(i) {
  const { title, specs, code } = laptopLabelParts(i);
  const titleSize = title.length > 18 ? 9 : title.length > 15 ? 10.5 : title.length > 12 ? 12.5 : 15;
  const specsSize = specs.length > 24 ? 8 : specs.length > 18 ? 9.5 : 12;
  let barcode = '';
  if (code && typeof code128SVG === 'function') {
    try { barcode = code128SVG(code); } catch { barcode = ''; }
  }
  return `<div class="devlabel">
    <div class="dl-model" style="font-size:${titleSize}pt">${esc(title)}</div>
    ${specs ? `<div class="dl-sub" style="font-size:${specsSize}pt">${esc(specs)}</div>` : ''}
    ${code ? `${barcode ? `<div class="dl-bar">${barcode}</div>` : ''}<div class="dl-serial">${esc(code)}</div>` : ''}
    <div class="dl-price">${money(i.price)}</div>
  </div>`;
}

// Same PNG route as the device label: 40 x 30 mm at 800 x 600 px to
// drop into the SUPVAN editor. The specs line shrinks until it fits
// the label width instead of overflowing.
function downloadLaptopLabel(i) {
  const { title, specs, code } = laptopLabelParts(i);
  const c = document.createElement('canvas'); c.width = 800; c.height = 600;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 800, 600);
  x.fillStyle = '#000'; x.textAlign = 'center';
  // Start from the length step, then shrink until the title truly
  // fits the label width — the steps alone let a long title run off
  // the edge ("Apple MacBook Air 13 (2018)" measured 849px on an
  // 800px label). Same treatment the specs line already had.
  let tSize = title.length > 18 ? 62 : title.length > 14 ? 76 : 92;
  x.font = `bold ${tSize}px Arial`;
  while (tSize > 24 && x.measureText(title).width > 760) { tSize -= 4; x.font = `bold ${tSize}px Arial`; }
  x.fillText(title, 400, 105);
  let y = 105;
  if (specs) {
    let size = 64;
    x.font = `bold ${size}px Arial`;
    while (size > 24 && x.measureText(specs).width > 760) { size -= 4; x.font = `bold ${size}px Arial`; }
    y += 80; x.fillText(specs, 400, y);
  }
  if (code && typeof encode128 === 'function' && typeof CODE128_PATTERNS !== 'undefined') {
    try {
      const values = encode128(code);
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
      x.font = '50px Arial'; x.fillText(code, 400, by + 215);
    } catch { x.font = '44px Arial'; x.fillText(code, 400, y + 90); }
  }
  x.font = 'bold 100px Arial'; x.fillText(money(i.price), 400, 548);
  const a = document.createElement('a');
  a.href = c.toDataURL('image/png');
  a.download = `${(i.name || 'label').replace(/[\\/:*?"<>|]/g, '').trim() || 'label'}.png`;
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
  ['#/dashboard', 'Dashboard', 'tech'], ['#/tickets', 'Tickets', 'tech'], ['#/pos', 'Point of Sale', 'tech'], ['#/customers', 'Customers', 'tech'],
  ['#/invoices', 'Invoices', 'tech'], ['#/appointments', 'Appointments', 'tech'], ['#/inventory', 'Inventory', 'tech'],
  ['#/prices', 'Repair Prices', 'tech'], ['#/purchase-orders', 'Purchase Orders', 'manager'], ['#/phone-orders', 'Phone Orders', 'admin'], ['#/reports', 'Reports', 'manager'], ['#/daily', 'Daily', 'manager'], ['#/settings', 'Settings', 'admin'],
];
const ROUTES = [
  // The Point of Sale is the home screen (owner, 2026-12-15): the
  // app opens — and lands after sign-in — on the till, ready for the
  // next customer. The Dashboard keeps its own address in the menu.
  [/^\/$/, pagePOS], [/^\/dashboard$/, pageDashboard], [/^\/tickets$/, pageTickets], [/^\/tickets\/new$/, pageNewTicket], [/^\/tickets\/(\d+)$/, pageTicket],
  [/^\/customers$/, pageCustomers], [/^\/customers\/(\d+)$/, pageCustomer], [/^\/inventory$/, pageInventory], [/^\/inventory\/(\d+)$/, pageItem],
  [/^\/supplier-orders$/, pageSupplierOrders], [/^\/supplier-orders\/reception$/, pageReception],
  [/^\/prices$/, pagePrices], [/^\/pos$/, pagePOS], [/^\/invoices$/, pageInvoices], [/^\/invoices\/(\d+)$/, pageInvoice],
  [/^\/phone-orders$/, pagePhoneOrders],
  [/^\/purchase-orders$/, pagePOs], [/^\/purchase-orders\/(\d+)$/, pagePO], [/^\/appointments$/, pageAppointments],
  [/^\/reports$/, pageReports], [/^\/daily$/, pageDaily], [/^\/settings(?:\/(\w+))?$/, pageSettings],
];
window.addEventListener('hashchange', () => ME && route());
function shell() {
  if ($('#main')) return $('#main');
  $('#app').innerHTML = `<div class="shell">
    <aside class="side" id="side"><div class="logo"><img src="/celltop-logo.webp" alt="${esc(S.store_name)}"></div>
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
function refreshLogo() { const l = $('.logo'); if (l) l.innerHTML = `<img src="/celltop-logo.webp" alt="${esc(S.store_name)}">`; document.title = `${S.store_name} · OpenRepairPOS`; }
function drawTimerBadge() {
  let b = $('#timer-badge');
  if (!b) { b = document.createElement('a'); b.id = 'timer-badge'; b.className = 'pill ok'; b.style.cssText = 'display:block;margin:10px 10px 0;text-align:center'; $('.side nav')?.after(b); }
  const r = ME.running_timer;
  b.hidden = !r;
  if (r) { b.href = '#/tickets/' + r.ticket_id; b.textContent = `⏱ Timer running · ${r.number}`; }
}
async function route() {
  const path = location.hash.replace(/^#/, '').split('?')[0] || '/';
  // The after-print return to the till is armed only for the invoice
  // a sale just created; going anywhere else first disarms it.
  if (!/^\/invoices\/\d+$/.test(path)) posReturnAfterPrint = false;
  const need = [[/^\/settings/, 'admin'], [/^\/phone-orders/, 'admin'], [/^\/reports/, 'manager'], [/^\/daily/, 'manager'], [/^\/purchase-orders/, 'manager']].find(([re]) => re.test(path))?.[1];
  const main = shell();
  $('#side').classList.remove('open');
  $$('.side nav a').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + (path === '/' ? '/pos' : (path.match(/^\/[\w-]*/)?.[0] || '/'))));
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
    <div class="grid">
      <div class="card"><h2>Today</h2>
        ${x.today_entries.length ? `<div class="table-wrap"><table class="today-detail"><tr><th>Time</th><th>Description</th><th class="right">Amount</th><th class="right">Total</th></tr>${x.today_entries.map((e) => e.type === 'deposit'
          ? `<tr><td>${esc(e.time)}</td><td>Deposit${e.ticket_number ? ` — ${esc(e.ticket_number)}` : ''}</td><td class="right">—</td><td class="right">${money(e.total)}</td></tr>`
          : e.type === 'balance'
          ? `<tr><td>${esc(e.time)}</td><td>Balance${e.invoice_number ? ` — ${esc(e.invoice_number)}` : ''}</td><td class="right">—</td><td class="right">${money(e.total)}</td></tr>`
          : `<tr><td>${esc(e.time)}</td><td>${esc(e.description)}${e.qty > 1 ? ` <span class="muted">× ${esc(String(e.qty))}</span>` : ''}</td><td class="right">${money(e.amount)}</td><td class="right">${money(e.total)}</td></tr>`).join('')}</table></div>` : '<div class="muted">Nothing sold yet today.</div>'}
      </div>
      <div class="card"><h2>Open repairs</h2>${ticketTable(x.recent)}<div style="margin-top:8px"><a href="#/tickets">All tickets →</a></div></div>
    </div>
    <div class="grid">
      <div class="card"><h2>Payments by method</h2>
        ${x.today_payments.length ? [...x.today_payments].sort((a, b) => payOrder(a.method) - payOrder(b.method)).map((p) => `<div class="row" style="justify-content:space-between"><span>${esc(payLabel(p.method))}</span><b>${money(p.amount)}</b></div>`).join('') : '<div class="muted">No money in yet today.</div>'}
      </div>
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
    const qs = new URLSearchParams({ q: f.q, status: f.status, open: f.open ? '1' : '', limit: '201' });
    if (f.assigned_to) qs.set('assigned_to', f.assigned_to);
    const fetched = await GET('/tickets?' + qs);
    const rows = fetched.slice(0, 200);
    const note = fetched.length > 200 ? '<div class="small muted" style="margin-bottom:8px">Showing the first 200 — search or filter to find the rest.</div>' : '';
    const v = localStorage.getItem('orp_ticket_view') || 'list';
    $('#res').innerHTML = note + (v === 'kanban' ? kanban(rows) : `<div class="card">${ticketTable(rows)}</div>`);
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

// Totals for a ticket's parts & labor lines, mirroring the server's
// calcTotals() with no discount: the ticket's Total line shows the
// tax-inclusive amount the customer will pay, exactly like the invoice
// for the same lines (display only — invoicing is unchanged).
function ticketTotals(items) {
  const list = [
    { name: (S.tax1_name || '').trim() || 'Tax', rate: Number(S.tax1_rate) || 0 },
    { name: (S.tax2_name || '').trim() || 'Tax', rate: Number(S.tax2_rate) || 0 },
  ].filter((t) => t.rate > 0);
  const taxes = list.length ? list
    : ((Number(S.tax_rate) || 0) > 0 ? [{ name: 'Tax', rate: Number(S.tax_rate) }] : []);
  const r2 = (n) => Math.round(n * 100) / 100;
  const taxesOn = (base) => taxes.map((t) => ({ ...t, amount: r2(base * (t.rate / 100)) })).filter((t) => t.amount > 0);
  const gross = items.reduce((a, l) => a + l.qty * l.unit_price, 0);
  if (!items.some((l) => l.tax_inclusive)) {
    const taxBase = items.reduce((a, l) => a + (l.taxable ? l.qty * l.unit_price : 0), 0);
    const txs = taxesOn(taxBase);
    const tax = r2(txs.reduce((a, t) => a + t.amount, 0));
    return { sub: r2(gross), taxes: txs, tax, total: r2(gross + tax) };
  }
  const rateSum = taxes.reduce((a, t) => a + t.rate / 100, 0);
  let sub = 0; let taxableBase = 0; let exclusiveBase = 0; let netSum = 0;
  for (const l of items) {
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
  const txs = taxesOn(r2(taxableBase));
  const tax = r2(txs.reduce((a, t) => a + t.amount, 0));
  const exclTax = r2(taxes.reduce((a, t) => a + r2(exclusiveBase * (t.rate / 100)), 0));
  return { sub, taxes: txs, tax, total: r2(netSum + exclTax) };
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
        ${(() => { const tt = ticketTotals(t.items); return `<tr><td colspan="2">Subtotal</td><td class="right">${money(tt.sub)}</td><td></td><td></td></tr>${tt.taxes.map((x) => `<tr><td colspan="2">${esc(x.name)} (${esc(x.rate)}%)</td><td class="right">${money(x.amount)}</td><td></td><td></td></tr>`).join('')}<tr><td colspan="2"><b>Total</b></td><td class="right"><b>${money(tt.total)}</b></td><td></td><td></td></tr>`; })()}</table>` : `<div class="muted">No parts or labor yet.</div>`}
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
    <p>${(t.customer_name || t.customer_phone) ? `<b>Client :</b> ${esc(t.customer_name || '')}${t.customer_phone ? ` · ${esc(t.customer_phone)}` : ''}<br>` : ''}<b>Appareil :</b> ${esc(t.brand)} ${esc(t.model)} · ${esc(t.serial)}<br><b>Problème :</b> ${esc(t.issue)}<br><b>Estimation :</b> ${money(t.estimate)} + tx${t.deposit_total ? ` · <b>Dépôt payé :</b> ${money(t.deposit_total)}` : ''}${Object.entries(t.custom || {}).map(([k, v]) => `<br><b>${esc(k)}:</b> ${esc(v)}`).join('')}</p>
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
    const rows = (await GET('/items?limit=5000&q=' + encodeURIComponent($('#iq', m).value))).filter((i) => services || i.kind !== 'service');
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
    const fetched = await GET('/customers?limit=51&q=' + encodeURIComponent($('#q').value));
    const rows = fetched.slice(0, 50);
    const note = fetched.length > 50 ? '<div class="small muted" style="margin-bottom:8px">Showing 50 — search by name or phone to find anyone.</div>' : '';
    $('#res').innerHTML = rows.length ? note + `<div class="table-wrap"><table><tr><th>Name</th><th>Phone</th><th>Email</th><th>Company</th><th class="right">Tickets</th></tr>${rows.map((c) => `<tr class="click" data-href="#/customers/${c.id}"><td>${esc(c.first_name)} ${esc(c.last_name)}</td><td>${esc(c.phone)}</td><td>${esc(c.email)}</td><td>${esc(c.company)}</td><td class="right">${c.ticket_count}</td></tr>`).join('')}</table></div>` : '<div class="empty">No customers yet.</div>';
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
  el.innerHTML = pageTop('Inventory', `${isRole('manager') ? '<button class="btn" id="imp">Import CSV</button><button class="btn" id="count">Stock count</button><button class="btn" id="tocreate">Items to create<span id="tocreate-n" class="tocreate-badge"></span></button>' : ''}<button class="btn" id="orders">Supplier orders</button>${isRole('manager') ? '<button class="btn" id="newdev">+ New device</button><button class="btn primary" id="new">+ New item</button>' : ''}`) + `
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
    const qs = new URLSearchParams({ q: $('#q').value, kind: $('[name=kind]', el).value, category: catSel.value, supplier: supSel.value, low: lowMode ? '1' : '', limit: '5000' });
    const rows = await GET('/items?' + qs);
    // In the Low stock view, managers get the per-item order toggle
    // (the shop's own labels, kept in French on purpose): off is
    // "En attente de commande", on is "Commandé". It marks an item as
    // already ordered so it is not ordered twice; the flag clears
    // itself server-side when the stock comes back in.
    const showOrder = lowMode && isRole('manager');
    const cols = (showOrder ? 1 : 0) + 6;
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
  // Supplier orders is a page of its own now, open to every role —
  // receiving a delivery is counter work, not a manager screen.
  $('#orders').onclick = () => (location.hash = '#/supplier-orders');
  if ($('#new')) {
    $('#new').onclick = () => editItem(null, (i) => (location.hash = '#/inventory/' + i.id));
    $('#newdev').onclick = () => newDevice((i) => (location.hash = '#/inventory/' + i.id));
    $('#imp').onclick = importItems(load);
    $('#count').onclick = stockCount;
    $('#tocreate').onclick = () => itemsToCreate(load);
    // The badge counts the products a supplier order named that are not
    // in the inventory yet; it refreshes with the page.
    GET('/items-to-create').then((rows) => { const b = $('#tocreate-n'); if (b && rows.length) b.textContent = rows.length; }).catch(() => {});
  }
  load();
}
async function editItem(i, done, opts) {
  const items = await GET('/items?limit=5000');
  // The shop's own models, added from this very form and kept on the
  // server (the built-in catalog cannot know next year's phones).
  let customModels = await GET('/custom-models').catch(() => []);
  // A caller (Items to create) can route the save elsewhere than the
  // plain POST /items: creating the item then also receives the stock
  // the supplier order brought in for it.
  const customSubmit = opts && opts.submit ? opts.submit : null;
  // Category, Subcategory and Supplier are closed dropdowns (owner,
  // 2026-12-21): the existing values, plus one "＋ Add new…" entry —
  // no more free-text inputs with suggestions, where a slip like
  // 'APPLE' filed a second brand next to 'Apple'. Adding goes through
  // a prompt, and the server still reuses an existing spelling when
  // only the case differs, so no near-duplicates come back.
  // Categories: the shop's cleaned set first, in the fixed order the till
  // shows (CATEGORY_ORDER), then any other category already in use.
  // Subcategories: only the chosen category's own list — its guided
  // values (brands for Case/Temper / Phones / Parts, types
  // for Accessories, carriers for Lucky/Chatr) plus the subcategories
  // already used inside that category — never every subcategory mixed
  // together.
  // Models come from the catalog for the chosen brand plus the shop's
  // own custom models, in the form the category files them in — full
  // names for Phones / Parts, short forms ("15", "S24") for Case/Temper
  // (the merged Cases + Tempered Glass, whose pre-merge names keep the
  // same short-form treatment). A model already on the item stays
  // shown (and checked) even when neither list has it, so editing an
  // item never loses its models.
  const CATEGORY_ORDER = ['Case/Temper', 'Cases', 'Tempered Glass', 'Accessories', 'Phones', 'Parts', 'Lucky/Chatr', 'Recharge', 'Services'];
  const ITEM_SUBCATEGORIES = { 'Case/Temper': ['Apple', 'Samsung', 'Google', 'Motorola', 'Autres'], Cases: ['Apple', 'Samsung', 'Google', 'Motorola', 'Autres'], 'Tempered Glass': ['Apple', 'Samsung', 'Google', 'Motorola', 'Autres'], Phones: ['Apple', 'Samsung', 'Google', 'Motorola', 'Autres'], Parts: ['Apple', 'Samsung', 'Google', 'Motorola', 'Dell', 'Autres'], Accessories: ['Cables', 'Chargers', 'Audio', 'Power Banks', 'Car Mounts', 'Misc'], 'Lucky/Chatr': ['Lucky Mobile', 'Chatr'], Recharge: ['Lucky Mobile', 'Chatr'], Services: [] };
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
  const itemSuppliers = (list) => {
    const found = [...new Set(list.map((x) => (x.supplier || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    return S.p4c_enabled && !found.some((s) => s.toLowerCase() === 'parts4cells') ? ['Parts4Cells', ...found] : found;
  };
  const itemModels = (category, subcategory, custom = []) => {
    const brand = Object.keys(MODEL_CATALOG).find((b) => b.toLowerCase() === String(subcategory || '').trim().toLowerCase());
    if (!brand) return [];
    const short = category === 'Case/Temper' || category === 'Cases' || category === 'Tempered Glass';
    const names = [...MODEL_CATALOG[brand], ...custom.filter((r) => String(r.brand || '').trim().toLowerCase() === brand.toLowerCase()).map((r) => String(r.name || '').trim()).filter(Boolean)];
    let out = [...new Set(names.map((n) => (short ? modelShortForm(brand, n) : n)))];
    // No cases or tempered glass are sold for MacBooks (owner,
    // 2026-12-21): their models stay out of the case category, where
    // they only cluttered the list.
    if (short && brand === 'Apple') out = out.filter((n) => !n.startsWith('MacBook'));
    return out;
  };
  // The catalog brand a subcategory names ('apple' → 'Apple'), or null
  // when the subcategory is no catalog brand and has no model list.
  const catalogBrand = (subcategory) => Object.keys(MODEL_CATALOG).find((b) => b.toLowerCase() === String(subcategory || '').trim().toLowerCase()) || null;
  // Options of a closed dropdown: an empty "—" first, the values (the
  // current one is added when the list lacks it, and matched ignoring
  // case so the existing spelling is what shows as chosen), and the
  // "＋ Add new…" entry last.
  const NEW_VALUE = '__new__';
  const optionsHtml = (values, current) => {
    const cur = String(current ?? '').trim();
    const vals = [...values];
    const hit = vals.find((v) => v.toLowerCase() === cur.toLowerCase());
    if (cur && !hit) vals.push(cur);
    const chosen = hit || cur;
    return `<option value="">—</option>` + vals.map((v) => `<option value="${esc(v)}"${v === chosen ? ' selected' : ''}>${esc(v)}</option>`).join('') + `<option value="${NEW_VALUE}">＋ Add new…</option>`;
  };
  const m = modal(`<h2>${i && i.id ? 'Edit' : 'New'} item</h2><form id="itf"><p class="small muted" style="margin-top:0">Pick the Category, Subcategory and Supplier from their lists — use “＋ Add new…” in a list to create a new one. Models are added from the list for the chosen brand.</p><div class="grid g2">
    ${field('Name', inp('name', i?.name, 'required autofocus'))}${field('Type', sel('kind', [['part', 'Part'], ['product', 'Retail product'], ['device', 'Device (unique, serialized)'], ['service', 'Service / labor']], i?.kind || 'part'))}
    ${field('SKU (blank = auto)', inp('sku', i?.sku))}${field('Barcode', inp('barcode', i?.barcode))}
    ${field('Category', `<select name="category">${optionsHtml(itemCategories(items), i?.category)}</select>`)}${field('Subcategory', `<select name="subcategory">${optionsHtml(itemSubcategories(items, (i?.category || '').trim()), i?.subcategory)}</select>`)}<div class="field" style="grid-column:1/-1"><label>Models — add every model this item fits</label><input type="hidden" name="model" value="${esc(i?.model || '')}"><select id="modeladd" style="width:100%"></select><div class="row" id="modelchips" style="flex-wrap:wrap;margin-top:6px"></div></div>${field('Supplier', `<select name="supplier">${optionsHtml(itemSuppliers(items), i?.supplier ?? (S.p4c_enabled ? 'Parts4Cells' : ''))}</select>`)}
    ${field('Supplier SKU', inp('supplier_sku', i?.supplier_sku))}${field('Low-stock level', inp('min_stock', i?.min_stock ?? 2, 'type="number" step="1"' + (i?.no_low_stock_alert ? ' disabled' : '')))}
    <div class="field"><label>&nbsp;</label><label class="check"><input type="checkbox" name="no_low_stock_alert" ${i?.no_low_stock_alert ? 'checked' : ''}> Don't alert when low on stock</label></div><div class="field"><label>&nbsp;</label><div class="small muted">For products you won't reorder: no low-stock alert, whatever the stock.</div></div>
    ${field('Cost', inp('cost', i?.cost ?? '', 'type="number" step="0.01"'))}${field('Price', inp('price', i?.price ?? '', 'type="number" step="0.01"'))}
    ${i && i.id ? '' : field('Opening stock', inp('stock', 0, 'type="number"'))}<div class="field"><label>&nbsp;</label><label class="check"><input type="checkbox" name="taxable" ${i?.taxable === 0 ? '' : 'checked'}> Taxable</label></div>
    <div id="devfields" style="grid-column:1/-1;${(i?.kind || 'part') === 'device' ? '' : 'display:none'}"><div class="grid g2">
    ${field('Brand', inp('brand', i?.brand))}${field('Battery %', inp('battery_pct', i?.battery_pct ?? '', 'type="number" min="0" max="100" step="1"'))}
    ${field('Grade', sel('grade', [['', '—'], ['A', 'A — excellent'], ['B', 'B — good'], ['C', 'C — acceptable']], i?.grade || ''))}${field('Color', inp('color', i?.color))}
    ${field('Storage', inp('storage', i?.storage))}
    </div></div>
    </div><button class="btn primary">Save</button></form>`);
  const cat = $('[name=category]', m);
  const sub = $('[name=subcategory]', m);
  const sup = $('[name=supplier]', m);
  // Model picker: a dropdown adds a model, the checked models sit
  // under it as chips, and a click on a chip takes the model back off.
  // No commas to type — the hidden field keeps the comma list the POS
  // splits on. Models already on the item stay checked even when
  // neither the catalog nor the custom list has them, so editing an
  // item never loses its models.
  const modelField = $('[name=model]', m);
  const modelAdd = $('#modeladd', m);
  let checkedModels = String(i?.model || '').split(',').map((v) => v.trim()).filter(Boolean);
  const drawModels = () => {
    const avail = itemModels(cat.value.trim(), sub.value.trim(), customModels);
    const genVal = (g) => (/^x[rs]?$/i.test(g) ? 10 : /^se$/i.test(g) ? 0 : Number(g) || Number((String(g).match(/\d+/) || [0])[0]) || 0);
    const rest = avail.filter((v) => !checkedModels.includes(v)).sort((a, b) => genVal(b) - genVal(a) || a.localeCompare(b));
    modelAdd.innerHTML = `<option value="">${avail.length || checkedModels.length ? 'Add a model…' : 'Pick a Subcategory (brand) first'}</option>` + rest.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('') + (catalogBrand(sub.value) ? `<option value="${NEW_VALUE}">＋ Add new model…</option>` : '');
    $('#modelchips', m).innerHTML = checkedModels.map((v) => `<button type="button" class="btn sm primary" data-chip="${esc(v)}" title="Remove this model">${esc(v)} ✕</button>`).join('');
    $$('[data-chip]', m).forEach((b) => (b.onclick = () => {
      checkedModels = checkedModels.filter((x) => x !== b.dataset.chip);
      modelField.value = checkedModels.join(',');
      drawModels();
    }));
  };
  modelAdd.onchange = async () => {
    const v = modelAdd.value;
    if (!v) return;
    if (v === NEW_VALUE) {
      // A model the catalog does not know yet: it is saved on the
      // server under its brand, so it joins the list for every item
      // from then on; then it is checked for this item in the form
      // the category files it in (short form for Case/Temper).
      const brand = catalogBrand(sub.value);
      const name = (prompt('New model — full name, e.g. iPhone 18 Pro Max') || '').trim();
      if (brand && name) {
        try {
          const saved = await POST('/custom-models', { brand, name });
          customModels = [...customModels.filter((r) => !(String(r.brand || '').toLowerCase() === saved.brand.toLowerCase() && String(r.name || '').toLowerCase() === saved.name.toLowerCase())), saved];
          const short = ['Case/Temper', 'Cases', 'Tempered Glass'].includes(cat.value.trim());
          const filed = short ? modelShortForm(brand, saved.name) : saved.name;
          if (!checkedModels.includes(filed)) { checkedModels = [...checkedModels, filed]; modelField.value = checkedModels.join(','); }
        } catch (e) { alert(e.message); }
      }
    } else if (!checkedModels.includes(v)) {
      checkedModels = [...checkedModels, v];
      modelField.value = checkedModels.join(',');
    }
    drawModels();
  };
  // A closed dropdown that can still grow: choosing "＋ Add new…"
  // asks for the value and adds it as an option; cancelling (or an
  // empty answer) restores the previous choice, and a value that only
  // differs by case selects the existing option instead of doubling
  // it. `after` runs once the choice settles.
  const growSelect = (el, label, after) => {
    let prev = el.value;
    el.onchange = () => {
      if (el.value === NEW_VALUE) {
        const typed = (prompt(label) || '').trim();
        const values = [...el.options].map((o) => o.value).filter((x) => x && x !== NEW_VALUE);
        if (typed) el.innerHTML = optionsHtml(values, typed);
        else el.value = prev;
      }
      prev = el.value;
      if (after) after();
    };
  };
  // Picking a category rebuilds the subcategory dropdown with that
  // category's own list (keeping the current subcategory when the new
  // category has it too) and redraws the model picker; picking a
  // subcategory redraws the model picker with that brand's models.
  growSelect(cat, 'New category', () => {
    const subs = itemSubcategories(items, cat.value.trim());
    sub.innerHTML = optionsHtml(subs, subs.some((s) => s.toLowerCase() === sub.value.trim().toLowerCase()) ? sub.value : '');
    drawModels();
  });
  growSelect(sub, 'New subcategory (brand)', drawModels);
  growSelect(sup, 'New supplier');
  drawModels();
  // Device fields only apply to unique, serialized devices.
  const kindSel = $('[name=kind]', m);
  kindSel.onchange = () => { $('#devfields', m).style.display = kindSel.value === 'device' ? '' : 'none'; };
  // "Don't alert when low" makes the low-stock level meaningless: grey
  // it out while checked (its value is still saved, so unchecking
  // later restores the level that was there).
  const noAlert = $('[name=no_low_stock_alert]', m);
  noAlert.onchange = () => { $('[name=min_stock]', m).disabled = noAlert.checked; };
  $('#itf', m).onsubmit = act(async (e) => { const f = form(e.target); const r = customSubmit ? await customSubmit(f) : i ? await PUT('/items/' + i.id, f) : await POST('/items', f); closeModal(); done(r); });
}
// One unique device (phone, laptop): brand, model, serial, battery,
// grade, color, storage. The server composes the name ("Apple iPhone 13
// · 128 Go · Noir"), files it under Devices → brand → model so the till
// finds it like any item, sets stock to 1 and records the serial.
async function newDevice(done, opts) {
  const items = await GET('/items?limit=5000');
  const brands = [...new Set(items.map((x) => (x.brand || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const models = [...new Set(items.map((x) => (x.model || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  // Category (owner, 2026-12-17): devices used to land in 'Phones'
  // unconditionally — the form never asked and the server defaulted.
  // Laptops for resale get their own 'Laptop' category, so the form
  // asks, defaulting to 'Phones'; any existing category can be picked
  // or a new one typed, like everywhere else in the app.
  const cats = [...new Set(['Phones', 'Laptop', ...items.map((x) => (x.category || '').trim()).filter(Boolean)])].sort((a, b) => a.localeCompare(b));
  const m = modal(`<h2>New device</h2><p class="small muted" style="margin-top:0">One phone or computer, one serial number, stock of 1. The serial is marked sold at the till and prints on the invoice with the battery and grade.</p><form id="dvf"><div class="grid g2">
    ${field('Brand', inp('brand', '', 'required autofocus list="devbrands"'))}${field('Model', inp('model', '', 'required list="devmodels"'))}
    ${field('Category', inp('category', 'Phones', 'list="devcats"'))}
    ${field('Serial / IMEI', inp('serial', '', 'required placeholder="e.g. 352..."'))}${field('Grade', sel('grade', [['A', 'A — excellent'], ['B', 'B — good'], ['C', 'C — acceptable']], 'A'))}
    ${field('Battery %', inp('battery_pct', '', 'type="number" min="0" max="100" step="1" placeholder="e.g. 85"'))}${field('Storage', inp('storage', '', 'placeholder="e.g. 128 Go"'))}
    ${field('Color', inp('color', '', 'placeholder="e.g. Noir"'))}${field('Price', inp('price', '', 'type="number" step="0.01" required'))}
    ${field('Cost (optional)', inp('cost', '', 'type="number" step="0.01"'))}${opts && opts.supplier !== undefined ? field('Supplier', inp('supplier', opts.supplier)) : ''}
    </div><datalist id="devbrands">${brands.map((b) => `<option value="${esc(b)}">`).join('')}</datalist><datalist id="devmodels">${models.map((b) => `<option value="${esc(b)}">`).join('')}</datalist><datalist id="devcats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist><button class="btn primary">Save device</button></form>`);
  // A caller inside another flow (the Reception page) can route the
  // creation through its own endpoint and prefill the supplier; the
  // plain Inventory use posts to /items as always.
  $('#dvf', m).onsubmit = act(async (e) => { const f = form(e.target); const body = { ...f, kind: 'device' }; const r = opts && opts.submit ? await opts.submit(body) : await POST('/items', body); closeModal(); done(r); });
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
    `<p class="small"><b>${r.received.length} item${r.received.length === 1 ? '' : 's'} received into stock.</b></p>` +
    (r.received.length ? `<p class="small">Added to stock:</p><ul>${r.received.map((x) => `<li>${esc(x.name)} — +${esc(x.qty)} (now ${esc(x.stock_after)})</li>`).join('')}</ul>` : `<p class="small">Nothing was added to stock.</p>`) +
    (r.skipped.length ? `<p class="small">New products — not received. They are waiting under “Items to create” in Inventory: create a product from that list and its quantity is received automatically.</p><ul>${r.skipped.map((x) => `<li>${esc(x.name)} <span class="mono">${esc(x.sku)}</span> × ${esc(x.qty)}</li>`).join('')}</ul>` : '') +
    `<button class="btn" data-action="close-modal">Close</button>`;
}
const importItems = (reload) => () => {
  const m = modal(`<h2>Import items</h2><p class="small muted">A supplier order PDF (MobileSentrix order or MK Mobile invoice) adds the ordered quantities to the stock of the products already in the inventory. A generic CSV creates new items — columns (header row required): name, sku, category, subcategory, model, kind, cost, price, stock, min_stock, no_low_stock_alert, supplier, supplier_sku, barcode. A supplier order CSV works too.</p><input type="file" id="file" accept=".csv,text/csv,.pdf,application/pdf"><div id="prev" class="small muted" style="margin:8px 0"></div><div id="result"></div><button class="btn primary" id="go" disabled>Import</button>`);
  let mode = 'generic'; let items = []; let order = null; let done = false;
  $('#file', m).onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    done = false;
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
    if (done) return; // this file was already imported — pick the file again to import anything else
    $('#go', m).disabled = true; // stays disabled while the import runs (act does this too, belt and braces)
    if (mode === 'order') {
      const r = await POST('/items/import-order', order);
      showOrderResult(m, r);
      // The parsed lines are spent: clear them and the file input so the
      // same content cannot be imported a second time from this screen
      // (2026-12-15 double receipt). act() re-enables the clicked button
      // when this handler returns, so disable it again on the next tick.
      done = true; order = null; items = [];
      $('#file', m).value = '';
      $('#prev', m).textContent = '';
      $('#go', m).disabled = true;
      setTimeout(() => { const g = $('#go', m); if (g && done) g.disabled = true; }, 0);
      toast(`Received ${r.received.length} item${r.received.length === 1 ? '' : 's'} into stock`);
      reload();
      return;
    }
    const r = await POST('/items/import', { items }); closeModal(); toast(`Imported ${r.length} items`); reload();
  });
};
// Supplier orders: an import leaves no order document behind — the
// order is its received stock moves (one per line, sharing the order
// ref) plus any lines still waiting in "Items to create". This page
// groups them back into orders, searchable by the supplier's order
// number, and the same detail opens from the ref in a product's stock
// history. Costs are the ones recorded when the stock was received;
// older receipts never recorded one and show "—", never a guess.
// A just-received invoice asks the list page to open its detail.
let pendingOrderRef = null;
async function pageSupplierOrders(el) {
  el.innerHTML = pageTop('Supplier orders', '<a class="btn" href="#/inventory">Inventory</a><a class="btn primary" href="#/supplier-orders/reception">New reception</a>') + `
  <div class="card"><p class="small muted" style="margin-top:0">Every supplier order received into stock, newest first. Search by the supplier's order number (for example 401717726) or by supplier. “New reception” receives a delivery by hand — supplier, invoice number, then scan, search or browse the products.</p><input type="search" id="oq" placeholder="Search an order number…" style="width:100%;margin:6px 0 10px"><div id="olist"></div></div>`;
  const draw = async () => {
    const rows = await GET('/items/orders?q=' + encodeURIComponent($('#oq', el).value.trim()));
    $('#olist', el).innerHTML = rows.length ? `<table><tr><th>Order</th><th>Supplier</th><th>Date</th><th class="right">Lines</th><th class="right">Total</th></tr>${rows.map((o) => `<tr><td><button class="ordlink mono" data-order="${esc(o.ref)}">${esc(o.ref)}</button></td><td>${esc(o.supplier)}</td><td>${o.date ? dt(o.date) : '—'}</td><td class="right">${esc(o.lines_received)} received${o.lines_pending ? ` · ${esc(o.lines_pending)} to create` : ''}</td><td class="right">${o.total_cost === null || o.total_cost === undefined ? '—' : money(o.total_cost)}</td></tr>`).join('')}</table>` : '<div class="empty">No supplier order found.</div>';
    el.querySelectorAll('[data-order]').forEach((b) => (b.onclick = () => supplierOrderDetail(b.dataset.order)));
  };
  let t; $('#oq', el).oninput = () => { clearTimeout(t); t = setTimeout(draw, 200); };
  await draw();
  if (pendingOrderRef) { const ref = pendingOrderRef; pendingOrderRef = null; supplierOrderDetail(ref); }
}
// Tracking numbers arrive comma-separated (one order can ship in
// several parcels — six Purolator numbers on one Best Buy order).
// Show them stacked, one per line: side by side they stretch the
// row off the screen. A number links to its carrier's tracker when
// its format says who carries it — 12 digits starting with 5 is a
// Purolator PIN, 16 digits is Canada Post — and anything else (a
// seller's own shipment number, say) stays plain text rather than
// a link that points at the wrong carrier.
function trackingLinks(tracking, pickId) {
  const pins = String(tracking || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!pins.length) return '—';
  return pins.map((pin) => {
    let link;
    if (/^5\d{11}$/.test(pin)) link = `<a class="track-link" href="https://www.purolator.com/en/shipping/tracker?pins=${encodeURIComponent(pin)}" target="_blank" rel="noopener">${esc(pin)}</a>`;
    else if (/^\d{16}$/.test(pin)) link = `<a class="track-link" href="https://www.canadapost-postescanada.ca/track-reperage/en#/search?searchFor=${encodeURIComponent(pin)}" target="_blank" rel="noopener">${esc(pin)}</a>`;
    else link = `<span class="track-link">${esc(pin)}</span>`;
    // With several candidate numbers on the row, each one also gets
    // a ✓ button (owner, 2026-12-30): clicking it — not the number,
    // which stays a link to the carrier — makes that number the
    // row's only tracking and takes it off the order's other rows.
    if (pickId && pins.length > 1) return `<span class="track-row">${link} <button class="btn sm" data-picktrack="${pickId}" data-pin="${esc(pin)}" title="This is the right tracking for this unit">✓</button></span>`;
    return link;
  }).join('');
}
// Refurb part picker (owner, 2026-12-25): a part for a resale unit,
// picked from inventory like the ticket picker. `post(part_item_id,
// qty)` does the attach; the part leaves stock at once and its cost
// joins the unit's cost. `onDone` re-renders the caller's page.
function addPartModal(post, onDone) {
  let selected = null;
  const m = modal(`<h2>Add part</h2><p class="small muted" style="margin-top:0">The part leaves inventory right away, and its cost is added to this unit's cost.</p><div class="row"><input class="grow" id="apq" placeholder="Search parts by name, SKU, barcode…" autofocus><input id="apqty" type="number" value="1" min="1" style="width:80px"><button class="btn primary" id="apadd">Add part</button></div><div id="apr" style="margin-top:8px"></div>`, { wide: true });
  const load = async () => {
    const rows = (await GET('/items?limit=5000&q=' + encodeURIComponent($('#apq', m).value))).filter((i) => i.kind !== 'device' && i.kind !== 'service');
    $('#apr', m).innerHTML = rows.length ? `<table>${rows.slice(0, 30).map((i) => `<tr class="click" data-id="${i.id}"><td>${esc(i.name)}<div class="small muted mono">${esc(i.sku)}</div></td><td class="right">${i.stock} in stock</td><td class="right">cost ${money(i.cost)}</td></tr>`).join('')}</table>` : '<div class="empty">No parts match.</div>';
    $$('tr[data-id]', m).forEach((tr) => (tr.onclick = () => { selected = rows.find((i) => i.id == tr.dataset.id); $$('tr[data-id]', m).forEach((x) => x.classList.toggle('sel', x === tr)); }));
  };
  $('#apadd', m).onclick = act(async () => { if (!selected) throw new Error('Pick a part first'); await post(selected.id, Number($('#apqty', m).value) || 1); closeModal(); toast('Part added — ' + selected.name); onDone(); });
  let t; $('#apq', m).oninput = () => { clearTimeout(t); t = setTimeout(load, 150); }; load();
}
// The Remove buttons on attached-parts lists (Phone Orders and the
// item page share them): the part goes back into stock and the
// unit's cost drops by its cost, after a confirmation.
function bindDetachParts(scope, onDone) {
  scope.querySelectorAll('[data-unpart]').forEach((b) => (b.onclick = act(async () => {
    if (!confirm('Remove this part? It goes back into stock and the unit cost drops by its cost.')) return;
    await DEL('/attached-parts/' + b.dataset.unpart); toast('Part removed'); onDone();
  })));
}
// Phone orders (admin only, owner 2026-12-24): phones, laptops and
// watches bought online (Best Buy, 2nd Turn), one row per unit. The
// POS cannot read those accounts itself — the rows are fed through
// the import API — so this page is where an order is followed until
// the unit is in hand, and "Add to stock" is the stock-in: for a
// phone or a watch the owner types the IMEI and battery off the unit
// itself (they are on no invoice), for a laptop there is nothing to
// type — laptops never carry a serial here. The created device or
// product carries the order's before-tax price as its cost.
// Phone Orders supplier codes (owner, 2026-12-30): the page never
// names where the shop buys — each source shows as a code, so an
// employee looking at the screen cannot tell. The search still
// matches the real names and the codes: the page is the owner's
// alone.
const PO_SOURCE_LABELS = { bestbuy: 'BB', toc: 'TOC', toh: 'TOH', '2ndturn': 'TR2', mobilesentrix: 'MS', autre: 'Autres' };
const PO_SOURCE_NAMES = { bestbuy: 'best buy', toc: 'tech outlet center', toh: 'tech outlet hub', '2ndturn': '2nd turn', mobilesentrix: 'mobilesentrix', autre: 'autres' };
function poSourceLabel(source) { return PO_SOURCE_LABELS[source] || source; }
// Phone Orders search (owner, 2026-12-30): the till's word rule —
// the whole phrase against one field, or every word somewhere
// across the row's fields: model, storage, colour, order number,
// tracking numbers, note and the supplier (code or real name).
function phoneOrderMatches(o, q) {
  const query = String(q || '').trim().toLowerCase();
  if (!query) return true;
  const fields = [o.model, o.storage, o.color, o.order_ref, o.tracking, o.note, poSourceLabel(o.source), PO_SOURCE_NAMES[o.source] || ''].map((v) => String(v || '').toLowerCase());
  if (fields.some((f) => f.includes(query))) return true;
  const all = fields.join(' ');
  return query.split(/\s+/).every((w) => all.includes(w));
}
async function pagePhoneOrders(el) {
  const rows = await GET('/phone-orders');
  const transit = rows.filter((o) => o.status !== 'en_stock').length;
  el.innerHTML = pageTop('Phone Orders') + `
  <div class="card"><p class="small muted" style="margin-top:0">Phones, laptops and watches ordered online — one row per unit, newest purchase first. Suppliers show as codes, never by name. ${transit} in transit · ${rows.length - transit} in stock. Prices are before tax. When a unit arrives, “Add to stock” creates it in Inventory at that cost — you set its sale price as you stock it in. If a unit needs a battery or a screen before it can be sold, “Add part” takes the part out of inventory and adds its cost to the unit. When a row carries several tracking numbers and the parcel arrives, click ✓ next to the right one: the row keeps only that number, and it comes off the other rows of the order.</p>
  ${rows.length ? `<div class="row" style="margin-bottom:10px"><input class="grow" id="poq" placeholder="Search model, tracking, order, supplier, colour…"><label class="check"><input type="checkbox" id="ponotstock"> Not in stock yet only</label></div><div class="table-wrap"><table><tr><th>Model</th><th>Purchase date</th><th>Tracking</th><th class="right">Price before tax</th><th>Received date</th><th>Storage</th><th>Color</th><th></th></tr>
  ${rows.map((o) => `<tr data-porow="${o.id}">
    <td><b>${esc(o.model)}</b><div class="small muted">${poSourceLabel(o.source)} · Order ${esc(o.order_ref)}</div>${o.note ? `<div class="small">${esc(o.note)}</div>` : ''}${o.parts && o.parts.length ? `<div class="small" style="margin-top:4px">Parts added:${o.parts.map((p) => `<div>· ${esc(p.part_name)} ×${esc(p.qty)} — ${money(p.line_total)} <button class="btn sm danger" data-unpart="${p.id}">Remove</button></div>`).join('')}<div><b>Total cost ${money(o.total_cost)}</b> <span class="muted">(price ${money(o.price_before_tax)} + parts ${money(o.parts_total)})</span></div></div>` : ''}</td>
    <td>${o.purchase_date ? d(o.purchase_date) : '—'}</td>
    <td class="mono small">${trackingLinks(o.tracking, o.id)}</td>
    <td class="right">${money(o.price_before_tax)}</td>
    <td><input type="date" data-recv="${o.id}" value="${esc(o.received_date || '')}" aria-label="Received date"></td>
    <td>${esc(o.storage || '—')}</td>
    <td>${esc(o.color || '—')}</td>
    <td class="right">${o.status === 'en_stock' ? `<span class="pill ok">In stock</span>${o.item_id ? ` <a href="#/inventory/${o.item_id}">Item</a>` : ''}` : `<button class="btn sm primary" data-stock="${o.id}">Add to stock</button>`} <button class="btn sm" data-addpart="${o.id}">Add part</button></td>
  </tr>`).join('')}</table></div><div class="empty" id="pomatch" style="display:none">No phone orders match.</div>` : '<div class="empty">No phone orders yet.</div>'}
  </div>`;
  el.querySelectorAll('[data-recv]').forEach((inp) => (inp.onchange = act(async () => { await PUT('/phone-orders/' + inp.dataset.recv, { received_date: inp.value || null }); toast('Received date saved'); })));
  el.querySelectorAll('[data-picktrack]').forEach((b) => (b.onclick = act(async () => {
    const o = rows.find((x) => x.id === Number(b.dataset.picktrack));
    const pin = b.dataset.pin;
    if (!confirm(`Make ${pin} the tracking for this ${o ? o.model : 'unit'}?\nThe other numbers come off this row, and ${pin} comes off the other rows of order ${o ? o.order_ref : ''}.`)) return;
    await POST(`/phone-orders/${b.dataset.picktrack}/confirm-tracking`, { tracking: pin });
    toast('Tracking confirmed — ' + pin);
    pagePhoneOrders(el);
  })));
  el.querySelectorAll('[data-stock]').forEach((b) => (b.onclick = () => phoneOrderStockModal(el, rows.find((o) => o.id === Number(b.dataset.stock)))));
  el.querySelectorAll('[data-addpart]').forEach((b) => (b.onclick = () => addPartModal((part_item_id, qty) => POST(`/phone-orders/${b.dataset.addpart}/parts`, { part_item_id, qty }), () => pagePhoneOrders(el))));
  bindDetachParts(el, () => pagePhoneOrders(el));
  // Search + "Not in stock yet only" (owner, 2026-12-30, his design
  // over a forced sort): the date order never changes — the two
  // controls just hide rows, like "Low stock only" in Inventory.
  const applyPoFilter = () => {
    const q = $('#poq', el) ? $('#poq', el).value : '';
    const notOnly = $('#ponotstock', el) ? $('#ponotstock', el).checked : false;
    let visible = 0;
    rows.forEach((o) => {
      const tr = el.querySelector(`[data-porow="${o.id}"]`);
      if (!tr) return;
      const show = (!notOnly || o.status !== 'en_stock') && phoneOrderMatches(o, q);
      tr.style.display = show ? '' : 'none';
      if (show) visible++;
    });
    const none = $('#pomatch', el); if (none) none.style.display = visible ? 'none' : '';
  };
  if ($('#poq', el)) $('#poq', el).oninput = applyPoFilter;
  if ($('#ponotstock', el)) $('#ponotstock', el).onchange = applyPoFilter;
}
function phoneOrderStockModal(el, o) {
  if (!o) return;
  const head = `<h2>Add to stock</h2><p class="small muted" style="margin-top:0">${esc(o.model)}${o.storage ? ` · ${esc(o.storage)}` : ''}${o.color ? ` · ${esc(o.color)}` : ''}<br>Cost ${money(o.total_cost ?? o.price_before_tax)} — the price before tax from order ${esc(o.order_ref)}${o.parts_total ? `, plus ${money(o.parts_total)} of parts added` : ''}.</p>`;
  if (o.category === 'laptop') {
    const m = modal(head + `<form id="pof"><p class="small">A laptop is filed as a regular product — no serial, like every laptop in this shop.</p><div class="grid g2">
    ${field('Sale price', inp('price', o.suggested_price ?? '', 'type="number" min="0.01" step="0.01" required placeholder="e.g. 899"'))}
    </div><p class="small muted">The sale price is required — a unit never goes into stock at $0. It is pre-filled when an identical unit is already in stock.</p><div class="row"><button class="btn primary">Create in stock</button><button class="btn" type="button" data-action="close-modal">Cancel</button></div></form>`);
    $('#pof', m).onsubmit = act(async (e) => { const f = form(e.target); const r = await POST(`/phone-orders/${o.id}/add-to-stock`, { price: f.price }); closeModal(); toast('In stock — ' + r.item.name); pagePhoneOrders(el); });
    return;
  }
  const m = modal(head + `<form id="pof"><div class="grid g2">
    ${field('IMEI', inp('imei', '', 'required autofocus placeholder="e.g. 352..."'))}
    ${field('Battery %', inp('battery_pct', '', 'type="number" min="0" max="100" step="1" placeholder="e.g. 95"'))}
    ${field('Grade', sel('grade', [['A', 'A — excellent'], ['B', 'B — good'], ['C', 'C — acceptable']], 'A'))}
    ${field('Sale price', inp('price', o.suggested_price ?? '', 'type="number" min="0.01" step="0.01" required placeholder="e.g. 1800"'))}
    </div><p class="small muted">Type the IMEI and the battery from the unit in your hand — they are on no invoice. The sale price is required too — a unit never goes into stock at $0 — and it is pre-filled when an identical unit is already in stock.</p><button class="btn primary">Create in stock</button></form>`);
  $('#pof', m).onsubmit = act(async (e) => { const f = form(e.target); const r = await POST(`/phone-orders/${o.id}/add-to-stock`, { imei: f.imei, battery_pct: f.battery_pct, grade: f.grade, price: f.price }); closeModal(); toast('In stock — ' + r.item.name); pagePhoneOrders(el); });
}
// Reception (manual receiving): a full page, not a modal, because
// receiving a delivery can pause midway — a product the inventory
// does not know yet opens the item form over the page, and the draft
// must still be there when the form closes. The draft also lives in
// localStorage (like the till keeps its cart), so a refresh or a trip
// to another page never loses a half-received invoice; it clears on
// a successful receive or an explicit cancel. Recording itself is one
// server call at the end (POST /items/receive-invoice) — nothing
// touches stock while the invoice is being built.
const RECEIVE_DRAFT_KEY = 'orp_receive_draft';
let receiveDraft = null;
function loadReceiveDraft() {
  try { const d = JSON.parse(localStorage.getItem(RECEIVE_DRAFT_KEY)); if (d && Array.isArray(d.lines)) return d; } catch {}
  return null;
}
function saveReceiveDraft() {
  if (receiveDraft && (receiveDraft.lines.length || receiveDraft.supplier || receiveDraft.invoice)) localStorage.setItem(RECEIVE_DRAFT_KEY, JSON.stringify(receiveDraft));
  else localStorage.removeItem(RECEIVE_DRAFT_KEY);
}
function clearReceiveDraft() { receiveDraft = null; localStorage.removeItem(RECEIVE_DRAFT_KEY); }
async function pageReception(el) {
  if (!receiveDraft) receiveDraft = loadReceiveDraft() || { supplier: '', invoice: '', lines: [] };
  const draft = receiveDraft;
  const items = await GET('/items?limit=5000');
  // The supplier list is the item form's closed list: the suppliers
  // already in use (plus Parts4Cells when it is on), the draft's own
  // value when the list lacks it, and a "＋ Add new…" entry.
  const NEW_VALUE = '__new__';
  const supplierValues = () => {
    const found = [...new Set(items.map((x) => (x.supplier || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    if (S.p4c_enabled && !found.some((s) => s.toLowerCase() === 'parts4cells')) found.unshift('Parts4Cells');
    return found;
  };
  const supplierOptions = (current) => {
    const cur = String(current || '').trim();
    const vals = supplierValues();
    const hit = vals.find((v) => v.toLowerCase() === cur.toLowerCase());
    if (cur && !hit) vals.push(cur);
    return `<option value="">—</option>` + vals.map((v) => `<option value="${esc(v)}"${v === (hit || cur) ? ' selected' : ''}>${esc(v)}</option>`).join('') + `<option value="${NEW_VALUE}">＋ Add new…</option>`;
  };
  el.innerHTML = pageTop('Reception', '<a class="btn" href="#/supplier-orders">Supplier orders</a>') + `
  <div class="card">
    <div class="grid g2">
      <div class="field"><label>Supplier</label><select id="rsup">${supplierOptions(draft.supplier)}</select></div>
      <div class="field"><label>Invoice number</label><input id="rinv" value="${esc(draft.invoice)}" placeholder="The number on the supplier's invoice"></div>
    </div>
    <div class="row" style="margin-top:10px"><button class="btn sm" id="rmode-scan" type="button">Scan / search</button><button class="btn sm" id="rmode-browse" type="button">Browse</button><button class="btn sm" id="rmode-device" type="button">Add device</button></div>
    <div id="rscanbox">
    <div class="field" style="margin-top:10px"><label>Scan or search a product</label><div class="row"><input class="grow" id="rscan" placeholder="Scan a barcode, or type a SKU, a supplier SKU or a name — then Enter" autofocus><button class="btn primary" id="rsearch" type="button">Search</button></div></div>
    <div id="rres"></div>
    </div>
    <div id="rbrowse" hidden>
      <div class="pos-crumbs" id="rc-crumbs"></div><div class="pos-cats" id="rc-cats"></div><div id="rc-subcats"></div><div id="rc-models"></div><div id="rc-variants"></div><div class="tiles" id="rc-tiles" style="margin-top:10px"></div>
    </div>
    <div id="rlines" style="margin-top:12px"></div>
    <div class="row" style="margin-top:14px"><button class="btn primary" id="rgo">Save reception</button><button class="btn" id="rcancel">Cancel</button></div>
  </div>`;
  const supSel = $('#rsup', el); const invInp = $('#rinv', el); const scan = $('#rscan', el); const res = $('#rres', el);
  // Closed dropdown that can still grow, same behaviour as the item
  // form: "＋ Add new…" asks for the value, a case-only difference
  // selects the existing spelling, cancelling restores the old pick.
  let supPrev = supSel.value;
  supSel.onchange = () => {
    if (supSel.value === NEW_VALUE) {
      const typed = (prompt('New supplier') || '').trim();
      if (typed) { supSel.innerHTML = supplierOptions(typed); }
      else supSel.value = supPrev;
    }
    supPrev = supSel.value;
    draft.supplier = supSel.value;
    saveReceiveDraft();
  };
  invInp.oninput = () => { draft.invoice = invInp.value; saveReceiveDraft(); };
  const lineTotal = (l) => (Number(l.qty) || 0) * (Number(l.cost) || 0);
  // A device line is one unit by construction — its quantity is not
  // an editable number, just the fixed 1 it was created with.
  const qtyCell = (l, idx) => (l.device
    ? '<input type="number" value="1" disabled style="width:90px">'
    : `<input type="number" min="1" step="1" value="${esc(l.qty)}" data-lq="${idx}" style="width:90px">`);
  // Stock as it stands now → as it will stand once this reception is
  // saved. The "before" is the item's current stock from the list
  // this page loaded (nothing is received until Save); the "after"
  // adds the line's quantity. Display only.
  const stockCell = (l) => {
    const it = items.find((x) => x.id === l.item_id);
    if (!it) return '—';
    const before = Number(it.stock) || 0;
    return `${before} → ${before + (Number(l.qty) || 0)}`;
  };
  const drawLines = () => {
    const wrap = $('#rlines', el);
    if (!draft.lines.length) { wrap.innerHTML = '<div class="empty">Nothing yet — scan or search a product to start the invoice.</div>'; return; }
    const total = draft.lines.reduce((s, l) => s + lineTotal(l), 0);
    wrap.innerHTML = `<table><tr><th>Product</th><th class="right" style="width:110px">Qty</th><th class="right" style="width:110px">Stock</th><th class="right" style="width:140px">Unit cost</th><th class="right" style="width:130px">Line total</th><th style="width:44px"></th></tr>${draft.lines.map((l, idx) => `<tr><td>${esc(l.name)}<div class="small muted mono">${esc(l.supplier_sku || l.sku || '')}</div></td><td>${qtyCell(l, idx)}</td><td class="right" data-ls="${idx}">${esc(stockCell(l))}</td><td><input type="number" min="0" step="0.01" value="${esc(l.cost)}" data-lc="${idx}" style="width:120px"></td><td class="right" data-lt="${idx}">${money(lineTotal(l))}</td><td><button class="btn sm danger" data-lx="${idx}" aria-label="Remove">✕</button></td></tr>`).join('')}<tr><td colspan="4" class="right"><b>Total</b></td><td class="right"><b id="rtotal">${money(total)}</b></td><td></td></tr></table>`;
    // Keystrokes update the draft and the totals in place — a full
    // redraw per keystroke would lose the input's focus.
    $$('[data-lq]', wrap).forEach((x) => (x.oninput = () => { const l = draft.lines[Number(x.dataset.lq)]; l.qty = x.value; $(`[data-lt="${x.dataset.lq}"]`, wrap).textContent = money(lineTotal(l)); const sc = $(`[data-ls="${x.dataset.lq}"]`, wrap); if (sc) sc.textContent = stockCell(l); $('#rtotal', wrap).textContent = money(draft.lines.reduce((s, y) => s + lineTotal(y), 0)); saveReceiveDraft(); }));
    $$('[data-lc]', wrap).forEach((x) => (x.oninput = () => { const l = draft.lines[Number(x.dataset.lc)]; l.cost = x.value; $(`[data-lt="${x.dataset.lc}"]`, wrap).textContent = money(lineTotal(l)); $('#rtotal', wrap).textContent = money(draft.lines.reduce((s, y) => s + lineTotal(y), 0)); saveReceiveDraft(); }));
    $$('[data-lx]', wrap).forEach((b) => (b.onclick = () => { draft.lines.splice(Number(b.dataset.lx), 1); saveReceiveDraft(); drawLines(); scan.focus(); }));
  };
  const addLine = (item) => {
    // An existing device is never scanned, searched or browsed onto a
    // reception: a delivered phone comes in through “Add device”,
    // created for this invoice. The server refuses it too.
    if (item.kind === 'device') { toast(`“${item.name}” is a device — devices are received with “Add device”`, true); return; }
    if (item.kind === 'service') { toast(`“${item.name}” is a service — services are not received on a reception`, true); return; }
    const ex = draft.lines.find((l) => l.item_id === item.id);
    if (ex) ex.qty = (Number(ex.qty) || 0) + 1;
    else draft.lines.push({ item_id: item.id, name: item.name, sku: item.sku || '', supplier_sku: item.supplier_sku || '', qty: 1, cost: item.cost ?? '' });
    saveReceiveDraft();
    drawLines();
  };
  // A device created through “Add device” joins the invoice as a
  // fixed line of one unit at the cost typed in the form; the line
  // can never merge or grow — one device, one serial, one unit.
  const addDeviceLine = (item) => {
    if (draft.lines.some((l) => l.item_id === item.id)) { toast('That device is already on this invoice', true); return; }
    draft.lines.push({ item_id: item.id, name: item.name, sku: item.sku || '', supplier_sku: item.supplier_sku || '', qty: 1, cost: item.cost || '', device: true });
    saveReceiveDraft();
    drawLines();
  };
  // An unknown product: the usual item form opens over this page and
  // the draft waits untouched underneath; the saved product joins the
  // invoice as a line and receiving goes on. Creation goes through
  // the create-only receiving route, so a tech can create here
  // without ever editing an existing item.
  const openCreate = (code) => {
    editItem({ name: '', kind: 'part', supplier: draft.supplier, barcode: code, supplier_sku: code, cost: '' }, (r) => {
      const at = items.findIndex((x) => x.id === r.id);
      if (at >= 0) items[at] = r; else items.push(r);
      addLine(r);
      toast(`Created ${r.name} — added to the invoice`);
      res.innerHTML = '';
      scan.value = '';
      scan.focus();
    }, { submit: (f) => POST('/items/receive-create', f) });
  };
  // Scanners type the code and press Enter themselves: an exact
  // barcode, SKU or supplier SKU adds the product at once (scanning
  // it again raises its quantity). Anything else falls back to the
  // word-by-word name search and offers the matches to pick from —
  // and no match at all offers to create the product.
  // The lookup runs from three triggers, because a phone's on-screen
  // keyboard does not reliably deliver an Enter keydown: the Enter
  // key (scanners, desktop keyboards), the Search button beside the
  // field, and the field's change event — what iOS fires when the
  // keyboard is dismissed. `lastLookup` keeps the change trigger
  // from re-running a value the lookup already processed (after
  // Enter in the no-match branch the field keeps its text, so the
  // same "No product matches" would just be drawn again); typing a
  // different value re-arms it.
  let lastLookup = null;
  const runScan = async () => {
    const code = scan.value.trim();
    if (!code) return;
    lastLookup = code;
    const low = code.toLowerCase();
    const eq = (v) => String(v || '').trim() !== '' && String(v).trim().toLowerCase() === low;
    const hit = items.find((i) => eq(i.barcode)) || items.find((i) => eq(i.sku)) || items.find((i) => eq(i.supplier_sku));
    if (hit) { addLine(hit); scan.value = ''; res.innerHTML = ''; scan.focus(); return; }
    const found = await GET('/items?q=' + encodeURIComponent(code) + '&limit=50');
    if (found.length) {
      res.innerHTML = `<table>${found.map((i) => `<tr><td>${esc(i.name)}<div class="small muted mono">${esc(i.supplier_sku || i.sku || '')}</div></td><td class="right muted">${i.kind === 'service' ? '' : esc(i.stock) + ' in stock'}</td><td class="right" style="width:90px"><button class="btn sm primary" data-add="${i.id}">Add</button></td></tr>`).join('')}</table>`;
      $$('[data-add]', res).forEach((b) => (b.onclick = () => { const it = found.find((x) => x.id === Number(b.dataset.add)); if (it) addLine(it); scan.value = ''; res.innerHTML = ''; scan.focus(); }));
    } else {
      res.innerHTML = `<div class="empty">No product matches “${esc(code)}”.</div><div style="margin-top:8px"><button class="btn primary" id="rcreate">Create this item</button></div>`;
      $('#rcreate', res).onclick = () => openCreate(code);
    }
  };
  scan.onkeydown = (e) => { if (e.key !== 'Enter') return; e.preventDefault(); runScan(); };
  $('#rsearch', el).onclick = () => runScan();
  scan.oninput = () => { if (scan.value.trim() !== lastLookup) lastLookup = null; };
  scan.onchange = () => { const code = scan.value.trim(); if (code && code !== lastLookup) runScan(); };
  // Browse mode: many products carry no barcode or SKU at all (Wplus
  // cases…), so beside the scanner there is the till's own picker —
  // same shared helpers, same rules: categories → brands →
  // families/variants, one level at a time, Phones flat, Parts
  // excluded. A tile tap lands on the same addLine as a scan.
  const rq = (sel) => $(sel, el);
  const browseItems = () => items.filter((i) => i.category !== 'Parts');
  let bCategory = null, bSubcategory = null, bFamily = null, bModel = null;
  const bSyncNav = () => {
    const list = browseItems();
    const subs = bCategory ? posSubcategories(list, bCategory) : [];
    const models = bSubcategory ? posModels(list, bCategory, bSubcategory) : [];
    const fam = bFamily ? posFamilies(list, bCategory, bSubcategory).find((f) => f.key === bFamily) : null;
    const shown = navShown(bCategory, bSubcategory, bFamily, bModel, subs.length, models.length, fam ? fam.variants.length : 0, !familyNav(bCategory));
    rq('#rc-cats').style.display = shown.cats ? '' : 'none';
    rq('#rc-subcats').style.display = shown.subcats ? '' : 'none';
    rq('#rc-models').style.display = shown.models ? '' : 'none';
    rq('#rc-variants').style.display = shown.variants ? '' : 'none';
  };
  const bDrawCrumbs = () => {
    const row = rq('#rc-crumbs'); if (!row) return;
    const list = browseItems();
    const fam = bFamily ? posFamilies(list, bCategory, bSubcategory).find((f) => f.key === bFamily) : null;
    const parts = [{ label: 'All categories', level: 0 }];
    if (bCategory !== null) parts.push({ label: bCategory || 'All', level: 1 });
    if (bCategory !== null && bSubcategory !== null) parts.push({ label: bSubcategory || 'All', level: 2 });
    if (bSubcategory !== null && bFamily !== null) parts.push({ label: bFamily === '' ? 'All' : (fam ? fam.label : bFamily), level: 3 });
    if (fam && fam.variants.length > 1 && bModel !== null) parts.push({ label: bModel || 'All', level: 4 });
    else if (!familyNav(bCategory) && bSubcategory !== null && bModel !== null) parts.push({ label: bModel || 'All', level: 3 });
    row.innerHTML = parts.map((p, i) => `${i ? '<span class="pos-crumb-sep">›</span>' : ''}<button class="pos-crumb${i === parts.length - 1 ? ' here' : ''}" data-bcrumb="${p.level}">${esc(p.label)}</button>`).join('');
    $$('#rc-crumbs [data-bcrumb]', el).forEach((b) => (b.onclick = () => {
      const level = Number(b.dataset.bcrumb);
      if (level === parts.length - 1) return;
      if (level === 0) { bCategory = null; bSubcategory = null; bFamily = null; bModel = null; bDrawCats(); bDrawSubcats(); bTiles(); }
      else if (level === 1) { bSubcategory = null; bFamily = null; bModel = null; bDrawSubcats(); bTiles(); }
      else if (level === 2) { bFamily = null; bModel = null; bDrawFamilies(); bTiles(); }
      else if (level === 3) {
        if (!familyNav(bCategory)) { bModel = null; bDrawFamilies(); bTiles(); }
        else if (fam && fam.variants.length > 1) { bModel = null; bDrawVariants(); bTiles(); }
        else { bFamily = null; bModel = null; bDrawFamilies(); bTiles(); }
      }
    }));
    bSyncNav();
  };
  const bDrawCats = () => {
    const list = browseItems();
    rq('#rc-cats').innerHTML = posCategories(list).map((c) => `<button class="pos-cat-card${c === bCategory ? ' sel' : ''}" data-bcat="${esc(c)}"><span class="pos-cat-icon">${catIcon(c)}</span><span class="pos-cat-name">${esc(c)}</span><span class="pos-cat-count">${list.filter((i) => (i.category || '').trim() === c).length} items</span></button>`).join('');
    $$('#rc-cats [data-bcat]', el).forEach((b) => (b.onclick = () => { bCategory = b.dataset.bcat; bSubcategory = null; bDrawCats(); bDrawSubcats(); bTiles(); }));
    bDrawCrumbs();
  };
  const bSubCount = (s) => {
    const list = browseItems();
    if (!s) { const n = list.filter((i) => !(i.kind === 'device' && i.stock <= 0) && (i.category || '').trim() === bCategory).length; return `${n} item${n === 1 ? '' : 's'}`; }
    const models = posModels(list, bCategory, s).length;
    if (models) return `${models} model${models === 1 ? '' : 's'}`;
    const n = list.filter((i) => !(i.kind === 'device' && i.stock <= 0) && (i.category || '').trim() === bCategory && (i.subcategory || '').trim() === s).length;
    return `${n} item${n === 1 ? '' : 's'}`;
  };
  const bDrawSubcats = () => {
    bFamily = null; bModel = null;
    const row = rq('#rc-subcats'); if (!row) return;
    const list = browseItems();
    const subs = bCategory ? posSubcategories(list, bCategory) : [];
    if (!subs.length) row.innerHTML = '';
    else if (BRAND_CATS.includes(bCategory)) {
      row.innerHTML = `<div class="pos-brands">${['', ...subs].map((s) => `<button class="pos-brand-card${s === bSubcategory ? ' sel' : ''}" data-bsub="${esc(s)}"><span class="pos-brand-logo">${s ? brandLogo(s) : '<span class="pos-wordmark">All</span>'}</span><span class="pos-brand-count">${bSubCount(s)}</span></button>`).join('')}</div>`;
    } else {
      row.innerHTML = `<div class="pos-pills">${['', ...subs].map((s) => `<button class="pos-pill${s === bSubcategory ? ' sel' : ''}" data-bsub="${esc(s)}">${s ? esc(s) : 'All'}</button>`).join('')}</div>`;
    }
    $$('#rc-subcats [data-bsub]', el).forEach((b) => (b.onclick = () => { bSubcategory = b.dataset.bsub; bDrawSubcats(); bTiles(); }));
    bDrawFamilies();
  };
  const bDrawFamilies = () => {
    const row = rq('#rc-models'); if (!row) return;
    const list = browseItems();
    if (!familyNav(bCategory)) {
      const models = bSubcategory ? posModels(list, bCategory, bSubcategory) : [];
      row.innerHTML = models.length ? `<div class="pos-pills">${['', ...models].map((s) => `<button class="pos-pill${s === bModel ? ' sel' : ''}" data-bmodel="${esc(s)}">${s ? esc(s) : 'All'}</button>`).join('')}</div>` : '';
      $$('#rc-models [data-bmodel]', el).forEach((b) => (b.onclick = () => { bModel = b.dataset.bmodel; bDrawFamilies(); bTiles(); }));
      bDrawVariants();
      return;
    }
    const families = bSubcategory ? posFamilies(list, bCategory, bSubcategory) : [];
    const pills = [['', 'All'], ...families.map((f) => [f.key, f.label])];
    row.innerHTML = families.length ? `<div class="pos-pills">${pills.map(([k, label]) => `<button class="pos-pill${k === bFamily ? ' sel' : ''}" data-bfamily="${esc(k)}">${esc(label)}</button>`).join('')}</div>` : '';
    $$('#rc-models [data-bfamily]', el).forEach((b) => (b.onclick = () => {
      bFamily = b.dataset.bfamily;
      if (!bFamily) bModel = '';
      else { const fam = families.find((f) => f.key === bFamily); bModel = fam && fam.variants.length === 1 ? fam.variants[0] : null; }
      bDrawFamilies(); bTiles();
    }));
    bDrawVariants();
  };
  const bDrawVariants = () => {
    const row = rq('#rc-variants'); if (!row) return;
    const list = browseItems();
    const fam = bFamily ? posFamilies(list, bCategory, bSubcategory).find((f) => f.key === bFamily) : null;
    const variants = fam && fam.variants.length > 1 ? fam.variants : [];
    row.innerHTML = variants.length ? `<div class="pos-pills">${['', ...variants].map((s) => `<button class="pos-pill${s === bModel ? ' sel' : ''}" data-bmodel="${esc(s)}">${s ? esc(s) : 'All'}</button>`).join('')}</div>` : '';
    $$('#rc-variants [data-bmodel]', el).forEach((b) => (b.onclick = () => { bModel = b.dataset.bmodel; bDrawVariants(); bTiles(); }));
    bDrawCrumbs();
  };
  const bTiles = () => {
    const list = browseItems();
    const subs = bCategory ? posSubcategories(list, bCategory) : [];
    const hasModels = bSubcategory && posModels(list, bCategory, bSubcategory).length;
    const prompt = bCategory === null ? 'Pick a category above to start.'
      : subs.length && bSubcategory === null ? 'Pick a brand above.'
      : hasModels && bModel === null ? 'Pick a model above to see the products.' : '';
    if (prompt) { rq('#rc-tiles').innerHTML = `<div class="muted">${prompt}</div>`; bDrawCrumbs(); return; }
    const famNow = bFamily ? posFamilies(list, bCategory, bSubcategory).find((f) => f.key === bFamily) : null;
    const modelArg = familyNav(bCategory) ? '' : (bModel || '');
    let shown = filterPosItems(list, '', bCategory || '', bSubcategory || '', modelArg);
    if (famNow && bModel !== null) {
      const inFamily = new Set(posFamilyItems(list, bCategory, bSubcategory, famNow).map((i) => i.id));
      shown = shown.filter((i) => inFamily.has(i.id));
      if (bModel) shown = shown.filter((i) => itemFamilyVariants(i, famNow).includes(bModel));
    }
    shown = posTileOrder(shown, bCategory);
    shown = shown.slice(0, 60);
    rq('#rc-tiles').innerHTML = shown.map((i) => `<button class="tile" data-badd="${i.id}"><b>${esc(i.name)}</b><span class="muted small">${money(i.price)}${i.kind !== 'service' ? ` · ${i.stock} left` : ''}</span></button>`).join('') || '<div class="muted">No match</div>';
    $$('#rc-tiles [data-badd]', el).forEach((b) => (b.onclick = () => { const it = items.find((i) => i.id === Number(b.dataset.badd)); if (it) addLine(it); }));
    bDrawCrumbs();
  };
  let browseInit = false;
  const setMode = (m) => {
    rq('#rscanbox').hidden = m !== 'scan';
    rq('#rbrowse').hidden = m !== 'browse';
    rq('#rmode-scan').classList.toggle('primary', m === 'scan');
    rq('#rmode-browse').classList.toggle('primary', m === 'browse');
    if (m === 'browse' && !browseInit) { browseInit = true; bDrawCats(); bDrawSubcats(); bTiles(); }
  };
  rq('#rmode-scan').onclick = () => setMode('scan');
  rq('#rmode-browse').onclick = () => setMode('browse');
  // “Add device”: a delivered phone is not scanned or browsed onto
  // the invoice — it is created, serial and all, through the usual
  // New device form, on the create-only route like any product
  // created here, prefilled with the reception's supplier. The
  // server holds the new device at stock 0 until this reception is
  // saved, so saving is the device's one stock-in.
  rq('#rmode-device').onclick = () => {
    newDevice((r) => {
      const at = items.findIndex((x) => x.id === r.id);
      if (at >= 0) items[at] = r; else items.push(r);
      addDeviceLine(r);
      toast(`Created ${r.name} — added to the invoice`);
    }, { supplier: draft.supplier, submit: (f) => POST('/items/receive-create', f) });
  };
  setMode('scan');
  drawLines();
  $('#rgo', el).onclick = act(async () => {
    const supplier = supSel.value.trim();
    const invoice = invInp.value.trim();
    if (!supplier) throw new Error('Pick the supplier first');
    if (!invoice) throw new Error('Enter the invoice number');
    const lines = draft.lines.filter((l) => Number(l.qty) > 0).map((l) => ({ item_id: l.item_id, qty: Number(l.qty), cost: l.cost === '' || l.cost === null ? null : Number(l.cost) }));
    if (!lines.length) throw new Error('Add at least one product to the reception');
    draft.supplier = supplier; draft.invoice = invoice; saveReceiveDraft();
    const r = await POST('/items/receive-invoice', { supplier, invoice_number: invoice, lines });
    clearReceiveDraft();
    toast(`Reception ${r.ref} saved — ${r.received.length} line${r.received.length === 1 ? '' : 's'} into stock`);
    pendingOrderRef = r.ref;
    location.hash = '#/supplier-orders';
  });
  $('#rcancel', el).onclick = () => {
    if ((draft.lines.length || draft.invoice) && !confirm('Discard this reception? Nothing will be received.')) return;
    clearReceiveDraft();
    location.hash = '#/supplier-orders';
  };
}
async function supplierOrderDetail(ref) {
  const o = await GET('/items/orders/detail?ref=' + encodeURIComponent(ref));
  const lineTotal = (l) => (l.cost === null || l.cost === undefined ? '—' : money(l.cost * l.qty));
  const m = modal(`<h2>Order <span class="mono">${esc(o.ref)}</span></h2><p class="small muted">${esc(o.supplier)}${o.date ? ' · received ' + dt(o.date) : ''}</p>
  ${o.received.length ? `<table><tr><th>Product</th><th class="right">Qty</th><th class="right">Unit cost</th><th class="right">Line total</th></tr>${o.received.map((l) => `<tr><td><button class="ordlink" data-item="${l.item_id}">${esc(l.item_name)}</button><div class="small muted mono">${esc(l.item_supplier_sku || l.item_sku || '')}</div></td><td class="right">${esc(l.qty)}</td><td class="right">${l.cost === null || l.cost === undefined ? '—' : money(l.cost)}</td><td class="right">${lineTotal(l)}</td></tr>`).join('')}<tr><td colspan="3" class="right"><b>Total</b></td><td class="right"><b>${o.total_cost === null ? '—' : money(o.total_cost)}</b></td></tr></table>${o.cost_complete ? '' : '<p class="small muted">Some lines of this order were received before unit costs were recorded, so the total covers only the lines with a known cost.</p>'}` : ''}
  ${o.pending.length ? `<h3 style="margin-top:14px">Waiting in Items to create</h3><table><tr><th>Product</th><th class="right">Qty</th><th class="right">Unit cost</th></tr>${o.pending.map((p) => `<tr><td>${esc(p.name)}<div class="small muted mono">${esc(p.sku)}</div></td><td class="right">${esc(p.qty)}</td><td class="right">${p.cost === null || p.cost === undefined ? '—' : money(p.cost)}</td></tr>`).join('')}</table>` : ''}`, { wide: true });
  m.querySelectorAll('[data-item]').forEach((b) => (b.onclick = () => { closeModal(); location.hash = '#/inventory/' + b.dataset.item; }));
}
// "Items to create": the supplier order lines that matched no product.
// They wait server-side (pending_items), so the list survives closing the
// import screen; creating a product from the list pre-fills the usual
// item form with what the order knows (name, supplier SKU, cost when the
// file carried one, supplier) and, on save, the ordered quantity is
// received into stock under the original order ref and the row clears.
// Dismissing a row (✕) just takes it off the list — nothing is created.
async function itemsToCreate(reload) {
  const rows = await GET('/items-to-create');
  const m = modal(`<h2>Items to create</h2><p class="small muted">Products a supplier order named that are not in the inventory yet. Create one and its ordered quantity is received into stock under that order's reference.</p><div id="tclist">${rows.length ? `<table><tr><th>Product</th><th>Supplier</th><th>Order</th><th class="right">Qty</th><th class="right">Cost</th><th></th></tr>${rows.map((p) => `<tr><td>${esc(p.name)}<div class="small muted mono">${esc(p.sku)}</div></td><td>${esc(p.supplier)}</td><td class="mono">${esc(p.ref)}</td><td class="right">${esc(p.qty)}</td><td class="right">${p.cost === null || p.cost === undefined ? '—' : money(p.cost)}</td><td class="right" style="white-space:nowrap"><button class="btn sm primary" data-create="${p.id}">Create</button> <button class="btn sm" data-dismiss="${p.id}" title="Take off this list — creates nothing">✕</button></td></tr>`).join('')}</table>` : '<div class="empty">Nothing waiting — every ordered product is in the inventory.</div>'}</div>`, { wide: true });
  $$('[data-create]', m).forEach((b) => (b.onclick = () => {
    const p = rows.find((x) => x.id === Number(b.dataset.create));
    if (!p) return;
    closeModal();
    editItem({ name: p.name, kind: 'part', supplier: p.supplier, sku: p.sku, supplier_sku: p.sku, cost: p.cost ?? '' }, (r) => {
      toast(r.received_qty ? `Created ${r.item.name} — ${r.received_qty} received into stock (${r.order_ref})` : `Created ${r.item.name}`);
      if (reload) reload();
      location.hash = '#/inventory/' + r.item.id;
    }, { submit: (f) => POST(`/items-to-create/${p.id}/create`, f) });
  }));
  $$('[data-dismiss]', m).forEach((b) => (b.onclick = act(async () => { await DEL(`/items-to-create/${b.dataset.dismiss}`); closeModal(); if (reload) reload(); itemsToCreate(reload); })));
}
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
  const items = (await GET('/items?limit=5000')).filter((i) => i.kind !== 'service');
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
  el.innerHTML = pageTop(esc(i.name), `${i.kind !== 'service' ? `<span class="supfind"><button class="btn" id="supfind">Find on supplier ▾</button><span class="supmenu" id="supmenu" hidden>${SUPPLIER_SEARCH.map((s) => `<a target="_blank" rel="noopener" href="${esc(supplierSearchUrl(i, s))}">${esc(s.name)} ↗</a>`).join('')}</span></span>` : ''}${i.kind === 'device' || i.category === 'Laptop' ? `<button class="btn" id="dlabel">Print label</button><button class="btn" id="dllabel">Download label</button>` : ''}${isRole('manager') && (i.kind === 'device' || i.phone_order_id) ? `<button class="btn" id="addpart">Add part</button>` : ''}${isRole('manager') ? `<button class="btn" id="adj">Adjust stock</button><button class="btn" id="ser">Add serials</button><button class="btn" id="edit">Edit</button><button class="btn danger" id="del">Archive</button>` : ''}`) + `
  <div class="grid g4"><div class="card stat"><div class="n">${i.kind === 'service' ? '—' : i.stock}</div><div class="l">In stock${i.kind === 'device' || i.kind === 'service' ? '' : i.no_low_stock_alert ? ' (no low-stock alert)' : ` (alert at ${i.min_stock})`}</div></div>
    <div class="card stat"><div class="n">${money(i.price)}</div><div class="l">Price</div></div><div class="card stat"><div class="n">${money(i.cost)}</div><div class="l">Cost</div></div>
    <div class="card stat"><div class="n">${i.price ? Math.round(((i.price - i.cost) / i.price) * 100) : 0}%</div><div class="l">Margin</div></div></div>
  ${i.kind === 'device' || i.phone_order_id || i.attached_parts.length ? `<div class="card" style="margin-top:14px"><h2>Parts added (refurb)</h2>
  ${i.attached_parts.length ? `<table><tr><th>Part</th><th>Qty</th><th class="right">Unit cost</th><th class="right">Total</th><th>Added</th><th></th></tr>${i.attached_parts.map((p) => `<tr><td>${esc(p.part_name)}</td><td>${esc(p.qty)}</td><td class="right">${money(p.unit_cost)}</td><td class="right">${money(p.line_total)}</td><td class="small muted">${dt(p.created_at)}${p.user_name ? ' · ' + esc(p.user_name) : ''}</td><td class="right">${isRole('manager') ? `<button class="btn sm danger" data-unpart="${p.id}">Remove</button>` : ''}</td></tr>`).join('')}</table>
  <table style="margin-top:8px"><tr><td class="muted">Purchase cost</td><td class="right">${money(i.cost - i.parts_total)}</td></tr><tr><td class="muted">Parts added</td><td class="right">${money(i.parts_total)}</td></tr><tr><td><b>Total cost</b></td><td class="right"><b>${money(i.cost)}</b></td></tr></table>` : '<div class="muted">No parts added yet. “Add part” takes a part out of inventory and adds its cost to this unit.</div>'}</div>` : ''}
  <div class="grid g2" style="margin-top:14px"><div class="card"><h2>Stock history</h2>${i.moves.length ? `<table>${i.moves.map((m) => `<tr><td>${dt(m.created_at)}</td><td>${esc(m.reason)} ${m.ref ? (m.reason === 'Received' ? `<button class="ordlink mono" data-order="${esc(m.ref)}" title="Open this supplier order">${esc(m.ref)}</button>` : m.invoice_id ? `<a class="ordlink mono" href="#/invoices/${m.invoice_id}" title="Open this invoice">${esc(m.ref)}</a>` : m.ticket_id ? `<a class="ordlink mono" href="#/tickets/${m.ticket_id}" title="Open this repair ticket">${esc(m.ref)}</a>` : `<span class="muted mono">${esc(m.ref)}</span>`) : ''}</td><td class="right"><b>${m.qty > 0 ? '+' : ''}${esc(m.qty)}</b></td></tr>`).join('')}</table>` : '<div class="muted">No movements.</div>'}</div>
  <div class="card"><h2>Details</h2><table><tr><td class="muted">SKU</td><td class="mono">${esc(i.sku)}</td></tr><tr><td class="muted">Barcode</td><td class="mono">${esc(i.barcode)}</td></tr><tr><td class="muted">Category</td><td>${esc(i.category)}</td></tr><tr><td class="muted">Subcategory</td><td>${esc(i.subcategory)}</td></tr><tr><td class="muted">Model</td><td>${esc(i.model)}</td></tr>${i.kind === 'device' ? `<tr><td class="muted">Brand</td><td>${esc(i.brand || '')}</td></tr><tr><td class="muted">Battery</td><td>${i.battery_pct === null || i.battery_pct === undefined ? '—' : esc(i.battery_pct) + '%'}</td></tr><tr><td class="muted">Grade</td><td>${esc(i.grade || '—')}</td></tr><tr><td class="muted">Color</td><td>${esc(i.color || '—')}</td></tr><tr><td class="muted">Storage</td><td>${esc(i.storage || '—')}</td></tr>` : ''}<tr><td class="muted">Supplier</td><td>${esc(i.supplier)} <span class="mono">${esc(i.supplier_sku)}</span></td></tr><tr><td class="muted">Taxable</td><td>${i.taxable ? 'Yes' : 'No'}</td></tr></table>
    ${i.serials.length ? `<h3 style="margin-top:12px">Serials / IMEIs</h3>${i.serials.map((s) => `<span class="pill mono${s.status === 'sold' ? ' bad' : ''}">${esc(s.serial)}${s.status === 'sold' ? ' · sold' : ''}</span>${isRole('manager') && s.status !== 'sold' ? ` <button class="btn sm" data-fixserial="${s.id}">Correct</button>` : ''}`).join(' ')}` : ''}</div></div>`;
  if ($('#dlabel')) $('#dlabel').onclick = () => printHTML(i.kind === 'device' ? deviceLabel(i) : laptopLabel(i), 'devlabel-print');
  if ($('#dllabel')) $('#dllabel').onclick = () => (i.kind === 'device' ? downloadLabel(i) : downloadLaptopLabel(i));
  if ($('#supfind')) {
    const menu = $('#supmenu');
    const close = () => { menu.hidden = true; document.removeEventListener('click', close); };
    $('#supfind').onclick = (e) => {
      e.stopPropagation();
      if (menu.hidden) { menu.hidden = false; document.addEventListener('click', close); } else close();
    };
  }
  el.querySelectorAll('[data-order]').forEach((b) => (b.onclick = () => supplierOrderDetail(b.dataset.order)));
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
  // Correcting a serial typed wrong at stock-in (owner, 2026-12-31):
  // the button only sits next to in-stock serials — a sold one is on
  // the customer's invoice and the server refuses it anyway.
  el.querySelectorAll('[data-fixserial]').forEach((b) => (b.onclick = act(async () => {
    const s = i.serials.find((x) => x.id === Number(b.dataset.fixserial));
    const next = (prompt('Correct serial / IMEI', s ? s.serial : '') || '').trim();
    if (!s || !next || next === s.serial) return;
    await PUT(`/items/${id}/serials/${s.id}`, { serial: next });
    pageItem(el, id);
  })));
  if ($('#addpart')) $('#addpart').onclick = () => addPartModal((part_item_id, qty) => POST(`/items/${id}/parts`, { part_item_id, qty }), () => pageItem(el, id));
  bindDetachParts(el, () => pageItem(el, id));
}

// ------------------------------------------------------------------ repair price list
// Repair Prices ordering (owner, 2026-12-18): under Apple the families
// come iPhone first, then iPad, instead of alphabetical. Under iPhone
// the models are grouped one row per series, newest series first, and
// inside a row the top trim comes first (Pro Max, Pro, base, Plus,
// Mini, e). iPad models form one row per line (Mini), newest first.
// MacBook follows iPad (owner, 2026-12-19): its models group by family
// (Air, Pro, Neo, 12-inch), one row per generation inside Air and Pro.
// Other brands keep the flat alphabetical model list.
function priceFamilyOrder(brand, names) {
  const pref = brand === 'Apple' ? ['iPhone', 'iPad', 'MacBook'] : [];
  const rank = (n) => { const i = pref.indexOf(n); return i === -1 ? 99 : i; };
  return [...names].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

function priceModelGroups(brand, sub, models) {
  if (brand !== 'Apple') return null;
  if (sub === 'iPhone') {
    const trimRank = { 'Pro Max': 0, 'S Max': 0, 'S Plus': 0, 'Pro': 1, 'S': 1, 'R': 1.5, 'Air': 1.8, '': 2, 'Plus': 3, 'Mini': 4, 'e': 5, 'C': 6 };
    const keyOf = (model) => {
      const rest = model.replace(/^iPhone\s+/, '');
      if (/^SE\b/.test(rest)) {
        const year = /20\d{2}/.exec(rest);
        return { series: 'SE', seriesRank: -9.5, trim: '', year: year ? Number(year[0]) : 0 };
      }
      const m = /^(\d+|X)\s*(.*)$/.exec(rest);
      if (!m) return { series: rest, seriesRank: 0, trim: '', year: 0 };
      const gen = m[1] === 'X' ? 10 : parseInt(m[1], 10);
      return { series: m[1], seriesRank: -gen, trim: m[2].trim(), year: 0 };
    };
    const groups = new Map();
    for (const model of models) {
      const k = keyOf(model);
      if (!groups.has(k.series)) groups.set(k.series, { label: 'Série ' + k.series, seriesRank: k.seriesRank, items: [] });
      groups.get(k.series).items.push({ model, k });
    }
    return [...groups.values()]
      .sort((a, b) => a.seriesRank - b.seriesRank)
      .map((g) => ({
        label: g.label,
        models: g.items
          .sort((a, b) => (b.k.year - a.k.year) || ((trimRank[a.k.trim] ?? 2.5) - (trimRank[b.k.trim] ?? 2.5)) || a.model.localeCompare(b.model, undefined, { numeric: true }))
          .map((x) => x.model),
      }));
  }
  if (sub === 'iPad') {
    const groups = new Map();
    for (const model of models) {
      const m = /^(.*?)\s*(\d+)$/.exec(model.replace(/^iPad\s+/, ''));
      const line = m ? m[1] : model.replace(/^iPad\s+/, '');
      const num = m ? Number(m[2]) : 0;
      if (!groups.has(line)) groups.set(line, { label: 'iPad ' + line, items: [] });
      groups.get(line).items.push({ model, num });
    }
    return [...groups.values()].map((g) => ({ label: g.label, models: g.items.sort((a, b) => b.num - a.num).map((x) => x.model) }));
  }
  if (sub === 'MacBook') {
    // MacBook (owner, 2026-12-19, 64 models back to 2011): families in
    // the order Air, Pro, Neo, then the 12-inch. Inside Air and Pro the
    // models group one row per generation, newest first — chip
    // generations ahead of the Intel years — with the PROLED XDR Pros
    // on their own row between M6 and M5 (rank 5.5). Chip rows are
    // labelled "MacBook Air · Série M5", year rows "MacBook Air · 2015"
    // (no "Série"); Neo and the 12-inch stand alone, one group under
    // the family name. Inside a row: sizes ascending, Retina before
    // non-Retina at the same size (2012), and the base variant before
    // its "Pro" variant (14 M5 before 14 M5 Pro).
    const famOf = (model) => {
      if (model.startsWith('MacBook Air')) return { fam: 'MacBook Air', famRank: 0 };
      if (model.startsWith('MacBook Pro')) return { fam: 'MacBook Pro', famRank: 1 };
      if (model.startsWith('MacBook Neo')) return { fam: 'MacBook Neo', famRank: 2 };
      return { fam: 'MacBook 12', famRank: 3 };
    };
    const keyOf = (model) => {
      const f = famOf(model);
      const rest = model.slice(f.fam.length).trim();
      const size = parseInt(rest, 10) || 0;
      const tail = rest.replace(/^\d+\s*/, '');
      let gen = ''; let genRank = -9999;
      const chip = /^M(\d+)/.exec(tail);
      if (tail.startsWith('PROLED')) { gen = 'PROLED XDR'; genRank = 5.5; } else if (chip) { gen = 'M' + chip[1]; genRank = Number(chip[1]); } else {
        const year = /(\d{4})/.exec(tail) || /(\d{4})/.exec(model);
        if (year) { gen = year[1]; genRank = Number(year[1]) - 3000; }
      }
      return { ...f, size, gen, genRank, retina: tail.includes('Retina') ? 0 : 1, variant: / Pro$/.test(model) ? 1 : 0 };
    };
    const groups = new Map();
    for (const model of models) {
      const k = keyOf(model);
      const solo = k.famRank >= 2;
      const gk = solo ? k.fam : k.fam + '|' + k.gen;
      if (!groups.has(gk)) {
        const label = solo ? k.fam : k.fam + ' · ' + (k.gen === 'PROLED XDR' ? 'PROLED XDR' : /^\d{4}$/.test(k.gen) ? k.gen : 'Série ' + k.gen);
        groups.set(gk, { label, famRank: k.famRank, genRank: k.genRank, items: [] });
      }
      groups.get(gk).items.push({ model, k });
    }
    return [...groups.values()]
      .sort((a, b) => (a.famRank - b.famRank) || (b.genRank - a.genRank))
      .map((g) => ({
        label: g.label,
        models: g.items
          .sort((a, b) => (a.k.size - b.k.size) || (a.k.retina - b.k.retina) || (a.k.variant - b.k.variant) || a.model.localeCompare(b.model, undefined, { numeric: true }))
          .map((x) => x.model),
      }));
  }
  return null;
}

// Samsung ordering (owner, 2026-12-18): the first separation is Phone,
// then Tab; the second is Série A, Série S, Note. Inside a series the
// models show one per row, newest first, top trim first (Ultra, Plus,
// base, FE, e). No Tab prices exist yet, so Tab appears only when a Tab
// model is added to the list.
function samsungFamily(model) {
  return model.includes('Galaxy Tab') ? 'Tab' : 'Phone';
}

function samsungSeries(model) {
  if (samsungFamily(model) === 'Tab') {
    const m = /Tab\s+([A-Z])/.exec(model);
    return m ? m[1] : 'Autres';
  }
  const rest = model.replace(/^Galaxy\s+/, '');
  if (/^Note/.test(rest)) return 'Note';
  const m = /^([A-Z])/.exec(rest);
  return m ? m[1] : 'Autres';
}

function samsungSeriesList(fam, keys) {
  const order = fam === 'Tab' ? ['S', 'A', 'Autres'] : ['A', 'S', 'Note', 'Z', 'Autres'];
  return order.filter((k) => keys.includes(k));
}

function samsungSeriesLabel(fam, key) {
  if (fam === 'Tab') return key === 'Autres' ? 'Autres' : 'Tab ' + key;
  return { A: 'Série A', S: 'Série S', Note: 'Note', Z: 'Série Z', Autres: 'Autres' }[key] || key;
}

// Inside Série A the models group by their last digit (owner,
// 2026-12-18): A07, A17, A57 share a row, A05, A15, A25, A35, A55 the
// next one. Newest digit row first, ascending inside a row, variants
// right after their base model.
function samsungAGroups(models) {
  const variant = { '': 0, '5G': 1, 's': 2, 'e': 3, 'Core': 4 };
  const rows = new Map();
  for (const model of models) {
    const m = /^A(\d+)\s*(.*)$/.exec(model.replace(/^Galaxy\s+/, ''));
    if (!m) continue;
    const num = Number(m[1]);
    const digit = num % 10;
    if (!rows.has(digit)) rows.set(digit, []);
    rows.get(digit).push({ model, num, v: variant[m[2].trim()] ?? 5 });
  }
  return [...rows.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([, items]) => items.sort((a, b) => (a.num - b.num) || (a.v - b.v)).map((x) => x.model));
}

// Google gets the same treatment (owner, 2026-12-18): Pixel models
// group one row per generation, newest generation first; inside a
// row Pro XL, then Pro Fold, then Pro, then the base model, then
// the a model.
function googleModelGroups(models) {
  const rank = (name) => {
    if (/Pro XL/.test(name)) return 0;
    if (/Pro Fold/.test(name)) return 1;
    if (/Pro/.test(name)) return 2;
    if (/a$/.test(name)) return 4;
    return 3;
  };
  const byGen = new Map();
  for (const model of models) {
    const m = /^Pixel (\d+)/.exec(model);
    if (!m) continue;
    const gen = Number(m[1]);
    if (!byGen.has(gen)) byGen.set(gen, []);
    byGen.get(gen).push(model);
  }
  return [...byGen.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([gen, items]) => ({ label: 'Série ' + gen, models: items.sort((a, b) => rank(a) - rank(b)) }));
}

// Samsung S joins the generation rows (owner, 2026-12-18): one row
// per generation labelled "Série NN", like iPhone and Pixel. Inside
// a row: Ultra, Plus, base, then Edge, FE, 5G and e variants.
function samsungSGroups(models) {
  const rank = (suffix) => {
    if (suffix === 'Ultra') return 0;
    if (suffix === 'Plus') return 1;
    if (suffix === '') return 2;
    if (suffix === 'Edge') return 3;
    if (suffix.startsWith('FE')) return 4;
    if (suffix === '5G') return 5;
    return 6;
  };
  const byGen = new Map();
  for (const model of models) {
    const m = /^S(\d+)\s*(.*)$/.exec(model.replace(/^Galaxy\s+/, ''));
    if (!m) continue;
    const gen = Number(m[1]);
    if (!byGen.has(gen)) byGen.set(gen, []);
    byGen.get(gen).push({ model, r: rank(m[2].trim()) });
  }
  return [...byGen.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([gen, items]) => ({
      label: 'Série ' + gen,
      models: items.sort((a, b) => (a.r - b.r) || a.model.localeCompare(b.model, undefined, { numeric: true })).map((x) => x.model),
    }));
}

function samsungModelSort(models) {
  const keyOf = (model) => {
    const rest = model.replace(/^Galaxy\s+/, '');
    let m = /^A(\d+)\s*(.*)$/.exec(rest);
    if (m) return { gen: Number(m[1]), trim: { '5G': 0, 's': 1, '': 2, 'e': 3, 'Core': 4 }[m[2].trim()] ?? 2.5 };
    m = /^S(\d+)\s*(.*)$/.exec(rest);
    if (m) return { gen: Number(m[1]), trim: { 'Ultra': 0, '5G': 0.5, 'Plus': 1, 'Edge': 1.4, '': 2, 'FE': 3, 'FE 5G': 3, 'e': 4 }[m[2].trim()] ?? 2.5 };
    m = /^Note\s*(\d+)\s*(.*)$/.exec(rest);
    if (m) return { gen: Number(m[1]), trim: { 'Ultra': 0, 'Plus': 1, '': 2 }[m[2].trim()] ?? 2.5 };
    return { gen: 0, trim: 9 };
  };
  return [...models].sort((a, b) => {
    const ka = keyOf(a); const kb = keyOf(b);
    return (kb.gen - ka.gen) || (ka.trim - kb.trim) || a.localeCompare(b, undefined, { numeric: true });
  });
}

async function pagePrices(el) {
  const rows = await GET('/prices');
  // Drill-down by buttons, same as the register: brand, then model, then
  // the model's services, each with its own Create ticket button. When a
  // brand's models fall into families (Apple: iPhone, iPad), a subcategory
  // level appears between brand and model. The filter box still searches
  // everything at once when something is typed.
  let brand = null, fam = null, sub = null, model = null;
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
  const subcats = () => {
    if (brand === 'Samsung' && fam) {
      return samsungSeriesList(fam, [...new Set(rows.filter((p) => p.brand === brand && samsungFamily(p.model) === fam).map((p) => samsungSeries(p.model)))]);
    }
    return priceFamilyOrder(brand, [...new Set(rows.filter((p) => p.brand === brand).map((p) => p.model.split(' ')[0]))]);
  };
  const subLabel = () => (brand === 'Samsung' && sub ? samsungSeriesLabel(fam, sub) : sub);
  const draw = () => {
    const q = $('#q').value.toLowerCase().trim();
    if (q) {
      const words = q.split(/\s+/);
      $('#res').innerHTML = serviceRows(rows.filter((p) => words.every((w) => `${p.brand} ${p.model} ${p.repair}`.toLowerCase().includes(w))), true);
    } else if (!brand) {
      const brands = [...new Set(rows.map((p) => p.brand))].sort((a, b) => a.localeCompare(b));
      $('#res').innerHTML = brands.length ? tiles(brands, 'data-brand') : '<div class="empty">No prices yet.</div>';
    } else if (brand === 'Samsung' && !fam) {
      const fams = ['Phone', 'Tab'].filter((f) => rows.some((p) => p.brand === brand && samsungFamily(p.model) === f));
      $('#res').innerHTML = `<div class="row" style="margin-bottom:10px"><button class="btn sm" id="back">← All brands</button><b>${esc(brand)}</b></div>` + tiles(fams, 'data-fam');
    } else if (!sub && subcats().length > 1) {
      const subTiles = brand === 'Samsung'
        ? `<div class="tiles">${subcats().map((n) => `<button class="tile" data-sub="${esc(n)}"><b>${esc(samsungSeriesLabel(fam, n))}</b></button>`).join('')}</div>`
        : tiles(subcats(), 'data-sub');
      $('#res').innerHTML = `<div class="row" style="margin-bottom:10px"><button class="btn sm" id="back">← ${esc(fam || 'All brands')}</button><b>${esc(brand)}${fam ? ' ' + esc(fam) : ''}</b></div>` + subTiles;
    } else if (!model) {
      const scoped = brand === 'Samsung'
        ? rows.filter((p) => p.brand === brand && samsungFamily(p.model) === fam && (!sub || samsungSeries(p.model) === sub))
        : rows.filter((p) => p.brand === brand && (!sub || p.model.startsWith(sub + ' ') || p.model === sub));
      const models = [...new Set(scoped.map((p) => p.model))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      let listing;
      if (brand === 'Samsung' && sub === 'A') {
        listing = samsungAGroups(models).map((row) => `<div style="margin-bottom:8px">${tiles(row, 'data-model')}</div>`).join('');
      } else if (brand === 'Samsung' && sub === 'S') {
        listing = samsungSGroups(models).map((g) => `<div style="margin-bottom:12px"><div class="muted small" style="margin-bottom:6px"><b>${esc(g.label)}</b></div>${tiles(g.models, 'data-model')}</div>`).join('');
      } else if (brand === 'Samsung') {
        listing = `<div class="tiles rows">${samsungModelSort(models).map((n) => `<button class="tile" data-model="${esc(n)}"><b>${esc(n)}</b></button>`).join('')}</div>`;
      } else if (brand === 'Google') {
        listing = googleModelGroups(models).map((g) => `<div style="margin-bottom:12px"><div class="muted small" style="margin-bottom:6px"><b>${esc(g.label)}</b></div>${tiles(g.models, 'data-model')}</div>`).join('');
      } else {
        const groups = priceModelGroups(brand, sub, models);
        listing = groups
          ? groups.map((g) => `<div style="margin-bottom:12px"><div class="muted small" style="margin-bottom:6px"><b>${esc(g.label)}</b></div>${tiles(g.models, 'data-model')}</div>`).join('')
          : tiles(models, 'data-model');
      }
      $('#res').innerHTML = `<div class="row" style="margin-bottom:10px"><button class="btn sm" id="back">← ${esc(subLabel() || fam || brand)}</button><b>${esc(brand)}${fam ? ' ' + esc(fam) : ''}${sub ? ' · ' + esc(subLabel()) : ''}</b></div>` + listing;
    } else {
      const list = rows.filter((p) => p.brand === brand && p.model === model);
      $('#res').innerHTML = `<div class="row" style="margin-bottom:10px"><button class="btn sm" id="back">← ${esc(subLabel() || brand)} models</button><b>${esc(brand)} ${esc(model)}</b></div>` + serviceRows(list, false);
    }
    $$('[data-brand]', el).forEach((b) => (b.onclick = () => { brand = b.dataset.brand; fam = null; sub = null; model = null; draw(); }));
    $$('[data-fam]', el).forEach((b) => (b.onclick = () => { fam = b.dataset.fam; sub = null; model = null; draw(); }));
    $$('[data-sub]', el).forEach((b) => (b.onclick = () => { sub = b.dataset.sub; model = null; draw(); }));
    $$('[data-model]', el).forEach((b) => (b.onclick = () => { model = b.dataset.model; draw(); }));
    if ($('#back')) $('#back').onclick = () => { if (model) model = null; else if (sub) sub = null; else if (fam) fam = null; else brand = null; draw(); };
    $$('[data-e]', el).forEach((b) => (b.onclick = () => editPrice(rows.find((p) => p.id == b.dataset.e))));
    $$('[data-d]', el).forEach((b) => (b.onclick = act(async () => { await DEL('/prices/' + b.dataset.d); pagePrices(el); })));
  };
  const editPrice = async (p) => {
    const items = (await GET('/items?kind=part&limit=5000'));
    const m = modal(`<h2>${p ? 'Edit' : 'Add'} repair price</h2><form id="pf"><div class="grid g2">${field('Brand', inp('brand', p?.brand, 'required autofocus'))}${field('Model', inp('model', p?.model, 'required'))}${field('Repair', inp('repair', p?.repair, 'required placeholder="Screen replacement"'))}${field('Price', inp('price', p?.price, 'type="number" step="0.01" required'))}${field('Minutes', inp('minutes', p?.minutes ?? 60, 'type="number"'))}${field('Warranty days', inp('warranty_days', p?.warranty_days ?? S.default_warranty_days, 'type="number"'))}</div>${field('Linked part (reserved at check-in)', sel('item_id', [['', '— none —'], ...items.map((i) => [i.id, i.name])], p?.item_id || ''))}<button class="btn primary">Save</button></form>`);
    $('#pf', m).onsubmit = act(async (e) => { const f = form(e.target); p ? await PUT('/prices/' + p.id, f) : await POST('/prices', f); closeModal(); pagePrices(el); });
  };
  $('#q').oninput = draw; if ($('#new')) $('#new').onclick = () => editPrice(null); draw();
}

// ------------------------------------------------------------------ point of sale
// The till's session state (owner, 2026-12-15): the current cart,
// its customer and the held carts live outside pagePOS, so leaving
// the Point of Sale for another screen and coming back restores the
// sale exactly as it was. The current cart empties only the ways it
// always did — a completed sale or an explicit Clear — and a full
// page reload starts over, like the response cache above. A held
// cart is a sale parked on purpose ("Hold sale") to serve another
// customer first; resuming one never overwrites a cart in progress.
let posCart = [];
let posCustomer = null;
let posHeld = [];
// Armed by the till when a sale completes and sends the user to the
// new invoice: that invoice's first print then returns to the Point
// of Sale by itself once the print window closes.
let posReturnAfterPrint = false;
async function pagePOS(el) {
  // The cart and its customer are the session's (see above): this
  // page works on them directly, so navigation loses nothing.
  const cart = posCart; let customer = posCustomer;
  // Parts never reach the till (owner, 2026-12-15): parts are used on
  // repair tickets, not sold at the counter, so the whole page works on
  // a list without them — no Parts card, and a part found by search or
  // scan cannot be added either. The Inventory page and the ticket
  // part picker load their own unfiltered lists.
  const items = (await GET('/items?limit=5000')).filter((i) => (i.category || '').trim() !== 'Parts');
  const catCount = (c) => { const n = items.filter((i) => (i.category || '').trim() === c).length; return `${n} item${n === 1 ? '' : 's'}`; };
  // null = nothing pressed yet at that level: no button looks selected
  // and no products show until he chooses. Level 1 has no "All" card
  // (owner, 2026-12-15: he never clicked it) — the level starts straight
  // at the category cards, and the search box still covers the whole
  // sellable inventory. ('' = "All" pressed survives at levels 2 and 3.)
  let activeCategory = null;
  let activeSubcategory = null;
  // null = no family pressed yet: the model level shows the families.
  // '' = "All" families pressed. A family with one variant sets the
  // model itself and goes straight to the products; a family with
  // several leaves the model null until a variant is pressed.
  let activeFamily = null;
  // null = no model pressed yet: products stay hidden until a model (or
  // "All") is chosen, so the screen is never a wall of tiles to scan.
  // '' = "All" pressed. A search query always shows its matches.
  let activeModel = null;
  const categories = posCategories(items);
  el.innerHTML = pageTop('Point of sale') + `<div class="pos"><div class="card pos-picker">
      <input id="q" placeholder="Scan barcode / IMEI or search products…" autofocus><div class="pos-crumbs" id="crumbs"></div><div class="pos-cats" id="cats">${categories.map((c) => `<button class="pos-cat-card${c === activeCategory ? ' sel' : ''}" data-cat="${esc(c)}"><span class="pos-cat-icon">${catIcon(c)}</span><span class="pos-cat-name">${esc(c)}</span><span class="pos-cat-count">${catCount(c)}</span></button>`).join('')}</div><div id="subcats"></div><div id="models"></div><div id="variants"></div><div class="tiles" id="tiles" style="margin-top:10px"></div></div>
    <div class="card"><h2>Sale</h2><div id="cust"></div><div id="held"></div><div class="hr"></div><div id="cart"></div></div></div>`;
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
    // The model filter. Flat categories filter on the pressed model
    // value itself. In the family category the pressed state is a
    // family plus a variant read off the product names — not a model
    // value — so the model argument stays empty there and the
    // family/variant narrowing happens on the filtered list below:
    // a pressed variant keeps only its own items, "All" at the
    // variant level keeps the whole family, and no variant pressed
    // yet filters nothing (the prompt above has already hidden the
    // products, and a search still shows its matches across the
    // subcategory).
    const famNow = activeFamily ? posFamilies(items, activeCategory, activeSubcategory).find((f) => f.key === activeFamily) : null;
    const modelArg = familyNav(activeCategory) ? '' : (activeModel || '');
    let list = filterPosItems(items, $('#q').value, activeCategory || '', activeSubcategory || '', modelArg);
    if (famNow && activeModel !== null) {
      const inFamily = new Set(posFamilyItems(items, activeCategory, activeSubcategory, famNow).map((i) => i.id));
      list = list.filter((i) => inFamily.has(i.id));
      if (activeModel) list = list.filter((i) => itemFamilyVariants(i, famNow).includes(activeModel));
    }
    list = posTileOrder(list, activeCategory);
    list = list.slice(0, 60);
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
  // Totals for a set of lines — the current cart by default, or a
  // held cart when the held list shows what it is worth.
  const totals = (lines = cart) => {
    const gross = lines.reduce((a, l) => a + l.qty * l.unit_price, 0);
    const taxBaseGross = lines.reduce((a, l) => a + (l.taxable ? l.qty * l.unit_price : 0), 0);
    const r2 = (n) => Math.round(n * 100) / 100;
    const taxesOn = (base) => taxList().map((t) => ({ ...t, amount: r2(base * (t.rate / 100)) })).filter((t) => t.amount > 0);
    if (!lines.some((l) => l.tax_inclusive)) {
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
    for (const l of lines) {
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
      // The sale is done: the session cart starts over, and printing
      // this invoice's receipt will return here by itself.
      cart.length = 0; customer = null; posCustomer = null; posReturnAfterPrint = true;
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
        cart.length = 0; customer = null; posCustomer = null; posReturnAfterPrint = true;
        closeModal(); toast('Sale ' + inv.number + ' saved'); location.hash = '#/invoices/' + inv.id;
      });
    };
    drawHeld();
  };
  const showCust = (c) => { customer = c; posCustomer = c; $('#cust').innerHTML = c ? `<div class="row" style="justify-content:space-between"><span><b>${esc(c.first_name)} ${esc(c.last_name)}</b> <span class="muted">${esc(c.phone)}</span></span><button class="btn sm" id="rmc">✕</button></div>` : '<button class="btn sm" id="addc">+ Attach customer</button>';
    if ($('#rmc')) $('#rmc').onclick = () => showCust(null);
    if ($('#addc')) $('#addc').onclick = () => { const m = modal('<h2>Customer</h2><div id="pk"></div>'); customerPicker($('#pk', m), (c2) => { closeModal(); showCust(c2); }); };
  };
  // Held sales (owner, 2026-12-15): "Hold sale" parks the current
  // cart — lines, quantities, edited prices and its customer — in
  // the session's held list and opens a fresh cart for the next
  // customer. The held list is one button with its count, always
  // visible while it is non-empty; each entry names its customer,
  // or the time it was held, with its item count and total.
  // Resuming restores the sale exactly; deleting asks first.
  const heldLabel = (h) => (h.customer ? `${h.customer.first_name || ''} ${h.customer.last_name || ''}`.trim() : '') || new Date(h.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const drawHeld = () => {
    const box = $('#held'); if (!box) return;
    const parts = [];
    if (cart.length) parts.push('<button class="btn" id="hold">Hold sale</button>');
    if (posHeld.length) parts.push(`<button class="btn" id="heldlist">Held sales (${posHeld.length})</button>`);
    box.innerHTML = parts.length ? `<div class="row" style="margin-top:8px">${parts.join('')}</div>` : '';
    if ($('#hold')) $('#hold').onclick = () => {
      posHeld.push({ at: Date.now(), customer, lines: cart.splice(0, cart.length) });
      showCust(null); draw();
      toast('Sale held');
    };
    if ($('#heldlist')) $('#heldlist').onclick = () => {
      const m = modal(`<h2>Held sales</h2>${posHeld.map((h, i) => `<div class="row" style="justify-content:space-between;margin:6px 0"><span><b>${esc(heldLabel(h))}</b> <span class="muted">${h.lines.reduce((a, l) => a + l.qty, 0)} item(s) · ${money(totals(h.lines).total)}</span></span><span class="row"><button class="btn sm primary" data-resume="${i}">Resume</button><button class="btn sm danger" data-drop="${i}">Delete</button></span></div>`).join('')}`);
      $$('[data-resume]', m).forEach((b) => (b.onclick = () => resumeHeld(Number(b.dataset.resume))));
      $$('[data-drop]', m).forEach((b) => (b.onclick = () => { if (!confirm('Delete this held sale?')) return; posHeld.splice(Number(b.dataset.drop), 1); closeModal(); draw(); }));
    };
  };
  // Resuming a held sale restores it as the current cart. A cart
  // already in progress is never overwritten silently: it must be
  // held first (one explicit click in the dialog) or the resume is
  // cancelled.
  const resumeHeld = (i) => {
    const take = () => {
      const h = posHeld.splice(i, 1)[0];
      cart.splice(0, cart.length, ...h.lines);
      closeModal(); showCust(h.customer); draw();
      toast('Sale resumed');
    };
    if (!cart.length) return take();
    const m = modal(`<h2>Cart not empty</h2><p class="small muted">The current cart has ${cart.length} line(s). Hold it and resume the held sale, or cancel — the current cart is never replaced without asking.</p><div class="row"><button class="btn primary" id="holdresume">Hold current & resume</button><button class="btn" id="cancelresume">Cancel</button></div>`);
    $('#cancelresume', m).onclick = () => closeModal();
    $('#holdresume', m).onclick = () => {
      posHeld.push({ at: Date.now(), customer, lines: cart.splice(0, cart.length) });
      showCust(null);
      take();
    };
  };
  const syncNav = () => {
    const subs = activeCategory ? posSubcategories(items, activeCategory) : [];
    const models = activeSubcategory ? posModels(items, activeCategory, activeSubcategory) : [];
    const fam = activeFamily ? posFamilies(items, activeCategory, activeSubcategory).find((f) => f.key === activeFamily) : null;
    const shown = navShown(activeCategory, activeSubcategory, activeFamily, activeModel, subs.length, models.length, fam ? fam.variants.length : 0, !familyNav(activeCategory));
    const catsRow = $('#cats'); if (catsRow) catsRow.style.display = shown.cats ? '' : 'none';
    const subRow = $('#subcats'); if (subRow) subRow.style.display = shown.subcats ? '' : 'none';
    const modelRow = $('#models'); if (modelRow) modelRow.style.display = shown.models ? '' : 'none';
    const variantRow = $('#variants'); if (variantRow) variantRow.style.display = shown.variants ? '' : 'none';
  };
  // Breadcrumb over the levels (like the shop's website flow):
  // clicking a crumb jumps back to that level; the last crumb is the
  // current level and does nothing. It stays on screen at every level —
  // now that only one level shows at a time, it is the way back. A
  // family with a single variant is its own last crumb (its tile went
  // straight to the products); a family with several gets a variant
  // crumb after it.
  const drawCrumbs = () => {
    const row = $('#crumbs'); if (!row) return;
    const fam = activeFamily ? posFamilies(items, activeCategory, activeSubcategory).find((f) => f.key === activeFamily) : null;
    const parts = [{ label: 'All categories', level: 0 }];
    if (activeCategory !== null) parts.push({ label: activeCategory || 'All', level: 1 });
    if (activeCategory !== null && activeSubcategory !== null) parts.push({ label: activeSubcategory || 'All', level: 2 });
    if (activeSubcategory !== null && activeFamily !== null) parts.push({ label: activeFamily === '' ? 'All' : (fam ? fam.label : activeFamily), level: 3 });
    if (fam && fam.variants.length > 1 && activeModel !== null) parts.push({ label: activeModel || 'All', level: 4 });
    // Flat categories (Phones) have no family crumb: the picked model
    // itself is the level-3 crumb, so the trail reads category →
    // brand → model, the path he actually walked.
    else if (!familyNav(activeCategory) && activeSubcategory !== null && activeModel !== null) parts.push({ label: activeModel || 'All', level: 3 });
    row.innerHTML = parts.map((p, i) => `${i ? '<span class="pos-crumb-sep">›</span>' : ''}<button class="pos-crumb${i === parts.length - 1 ? ' here' : ''}" data-crumb="${p.level}">${esc(p.label)}</button>`).join('');
    $$('[data-crumb]', el).forEach((b) => (b.onclick = () => {
      const level = Number(b.dataset.crumb);
      if (level === parts.length - 1) return;
      if (level === 0) { activeCategory = null; activeSubcategory = null; activeFamily = null; activeModel = null; drawCats(); drawSubcats(); tiles(); }
      else if (level === 1) { activeSubcategory = null; activeFamily = null; activeModel = null; drawSubcats(); tiles(); }
      else if (level === 2) { activeFamily = null; activeModel = null; drawFamilies(); tiles(); }
      else if (level === 3) {
        if (!familyNav(activeCategory)) { activeModel = null; drawFamilies(); tiles(); }
        else if (fam && fam.variants.length > 1) { activeModel = null; drawVariants(); tiles(); }
        else { activeFamily = null; activeModel = null; drawFamilies(); tiles(); }
      }
    }));
    syncNav();
  };
  const drawCats = () => { $$('[data-cat]', el).forEach((b) => b.classList.toggle('sel', b.dataset.cat === activeCategory)); drawCrumbs(); };
  // Subcategory level, rebuilt while a category is selected: the
  // subcategories of that category, plus "All" (syncNav decides whether
  // the row is the one on screen). Switching category resets the
  // subcategory; switching subcategory re-renders the tiles only.
  // The family row hangs off the subcategory: redrawing the subcategory
  // row resets the family and model selections and rebuilds the family
  // row, so a model from the old brand can never stay selected.
  // What a brand card counts: its models when it has any, else its items.
  const subCount = (s) => {
    // The counts follow the same sellable-only rule as the models:
    // a sold device counts for nothing at the till.
    if (!s) { const n = items.filter((i) => !(i.kind === 'device' && i.stock <= 0) && (i.category || '').trim() === activeCategory).length; return `${n} item${n === 1 ? '' : 's'}`; }
    const models = posModels(items, activeCategory, s).length;
    if (models) return `${models} model${models === 1 ? '' : 's'}`;
    const n = items.filter((i) => !(i.kind === 'device' && i.stock <= 0) && (i.category || '').trim() === activeCategory && (i.subcategory || '').trim() === s).length;
    return `${n} item${n === 1 ? '' : 's'}`;
  };
  const drawSubcats = () => {
    activeFamily = null;
    activeModel = null;
    const row = $('#subcats'); if (!row) return;
    const subs = activeCategory ? posSubcategories(items, activeCategory) : [];
    if (!subs.length) row.innerHTML = '';
    else if (BRAND_CATS.includes(activeCategory)) {
      row.innerHTML = `<div class="pos-brands">${['', ...subs].map((s) => `<button class="pos-brand-card${s === activeSubcategory ? ' sel' : ''}" data-sub="${esc(s)}"><span class="pos-brand-logo">${s ? brandLogo(s) : '<span class="pos-wordmark">All</span>'}</span><span class="pos-brand-count">${subCount(s)}</span></button>`).join('')}</div>`;
    } else {
      row.innerHTML = `<div class="pos-pills">${['', ...subs].map((s) => `<button class="pos-pill${s === activeSubcategory ? ' sel' : ''}" data-sub="${esc(s)}">${s ? esc(s) : 'All'}</button>`).join('')}</div>`;
    }
    $$('[data-sub]', el).forEach((b) => (b.onclick = () => { activeSubcategory = b.dataset.sub; drawSubcats(); tiles(); }));
    drawFamilies();
  };
  // Model row, only while a subcategory is selected. In the family
  // categories (Case/Temper) it shows one pill per family, newest
  // first, plus "All": a grouped item appears under each of its
  // models, so it counts in every family it fits; pressing a family
  // with a single variant presses that model too — straight to the
  // products; a family with several opens the variant row below.
  // Everywhere else (Phones above all) there is no family level: the
  // row lists the full model names flat, one pill per model, and a
  // press goes to that model's products. Products appear only after
  // a model (or "All") is pressed.
  const drawFamilies = () => {
    const row = $('#models'); if (!row) return;
    if (!familyNav(activeCategory)) {
      const models = activeSubcategory ? posModels(items, activeCategory, activeSubcategory) : [];
      row.innerHTML = models.length ? `<div class="pos-pills">${['', ...models].map((s) => `<button class="pos-pill${s === activeModel ? ' sel' : ''}" data-model="${esc(s)}">${s ? esc(s) : 'All'}</button>`).join('')}</div>` : '';
      $$('[data-model]', el).forEach((b) => (b.onclick = () => { activeModel = b.dataset.model; drawFamilies(); tiles(); }));
      drawVariants();
      return;
    }
    const families = activeSubcategory ? posFamilies(items, activeCategory, activeSubcategory) : [];
    const pills = [['', 'All'], ...families.map((f) => [f.key, f.label])];
    row.innerHTML = families.length ? `<div class="pos-pills">${pills.map(([k, label]) => `<button class="pos-pill${k === activeFamily ? ' sel' : ''}" data-family="${esc(k)}">${esc(label)}</button>`).join('')}</div>` : '';
    $$('[data-family]', el).forEach((b) => (b.onclick = () => {
      activeFamily = b.dataset.family;
      if (!activeFamily) activeModel = '';
      else {
        const fam = families.find((f) => f.key === activeFamily);
        activeModel = fam && fam.variants.length === 1 ? fam.variants[0] : null;
      }
      drawFamilies(); tiles();
    }));
    drawVariants();
  };
  // Variant row, only while a family with several variants is
  // selected: one pill per variant (read off the product names),
  // base first, plus "All" (the whole family). Pressing one leaves
  // the products alone on screen. Flat categories never fill it
  // (no family is ever picked).
  const drawVariants = () => {
    const row = $('#variants'); if (!row) return;
    const fam = activeFamily ? posFamilies(items, activeCategory, activeSubcategory).find((f) => f.key === activeFamily) : null;
    const variants = fam && fam.variants.length > 1 ? fam.variants : [];
    row.innerHTML = variants.length ? `<div class="pos-pills">${['', ...variants].map((s) => `<button class="pos-pill${s === activeModel ? ' sel' : ''}" data-model="${esc(s)}">${s ? esc(s) : 'All'}</button>`).join('')}</div>` : '';
    $$('[data-model]', el).forEach((b) => (b.onclick = () => { activeModel = b.dataset.model; drawVariants(); tiles(); }));
    drawCrumbs();
  };
  $$('[data-cat]', el).forEach((b) => (b.onclick = () => { activeCategory = b.dataset.cat; activeSubcategory = null; drawCats(); drawSubcats(); tiles(); }));
  $('#q').oninput = tiles;
  $('#q').onkeydown = (e) => { if (e.key === 'Enter') { const code = e.target.value.trim(); const hit = items.find((i) => i.barcode === code || i.sku === code || (i.serials || []).includes(code)); if (hit) { add(hit); e.target.value = ''; tiles(); } } };
  showCust(customer); drawSubcats(); tiles(); draw();
}

// ------------------------------------------------------------------ shared till picker helpers
// Pure category/family/variant logic for the item picker, shared by the
// till (pagePOS, above) and the Reception page’s Browse mode. Kept between
// pagePOS and the invoices section: the POS source tests read them from
// that slice of app.js.
// Categories come only from the items' existing `category` field — no
// category table or setting: unique non-empty values, shown in the
// shop's fixed order first (the cleaned set, in the order the owner
// validated); a category created later simply appends at the end.
// 'Recharge' is the pre-rename spelling of 'Lucky/Chatr' and keeps
// the same slot, so an item still carrying it never jumps the queue.
// 'Cases' and 'Tempered Glass' are the pre-merge spellings of
// 'Case/Temper' and keep the slots right behind it for the same reason.
const CATEGORY_ORDER = ['Case/Temper', 'Cases', 'Tempered Glass', 'Accessories', 'Phones', 'Lucky/Chatr', 'Recharge', 'Services'];
const posCategories = (list) => {
  const found = [...new Set(list.map((i) => (i.category || '').trim()).filter(Boolean))];
  return [...CATEGORY_ORDER.filter((c) => found.includes(c)), ...found.filter((c) => !CATEGORY_ORDER.includes(c)).sort((a, b) => a.localeCompare(b))];
};
// Subcategories live inside one category (Case/Temper → Apple,
// Samsung): same free-text derivation, scoped to that category.
const posSubcategories = (list, category) => [...new Set(list.filter((i) => (i.category || '').trim() === category).map((i) => (i.subcategory || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
// Models live inside one subcategory (Case/Temper → Apple → iPhone 12,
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
// The models are derived from the sellable items only: a sold
// device (stock 0 — one unit, one serial, gone for good) must not
// create a model button, a family or a variant at the till, even
// though the device itself stays in the Inventory. Other kinds
// keep showing at stock 0: their stock can be replenished.
const posModels = (list, category, subcategory) => (!category || !subcategory ? [] : [...new Set(list.filter((i) => !(i.kind === 'device' && i.stock <= 0) && (i.category || '').trim() === category && (i.subcategory || '').trim() === subcategory).flatMap(itemModels))].sort(modelCompare));
// Models group into families (owner, 2026-12-15): after the brand he
// wants the generations first — 7, 8, X, 12, 13 — and only a family
// that really has variants opens one more level with them (13 → 13,
// 13 Mini, 13 Pro, 13 Pro Max). The family of a model is its base:
// the generation token, with the brand word in front for the full
// names (iPhone 13 Pro Max → iPhone 13, Galaxy S21 Ultra → Galaxy
// S21, S21+ → S21, Note 20 Ultra → Note 20, XS Max → XS). Anything
// the base cannot be read from stays its own family rather than
// being grouped on a guess: combined values that name several
// models in one string ("A16/A17", the Pixel 9/10/11 Pro XL glass),
// and names with no generation token ("edge 5g", "hoco").
const modelFamily = (model) => {
  const m = String(model || '').trim();
  if (!m || m.includes('/')) return { key: m.toLowerCase(), label: m };
  const t = m.split(/\s+/);
  const head = t[0].toLowerCase();
  let gen = null;
  if (head === 'iphone' || head === 'galaxy' || head === 'pixel' || head === 'note') gen = t[1] || null;
  else if (/^s\d+$/.test(head.replace(/\+$/, '')) || /^a\d+$/.test(head) || /^\d+[a-z]?$/.test(head) || /^(x|xr|xs|se)$/.test(head)) gen = t[0];
  if (!gen) return { key: m.toLowerCase(), label: m };
  const branded = head === 'iphone' || head === 'galaxy' || head === 'pixel' || head === 'note';
  const label = branded ? `${t[0]} ${gen}` : gen.replace(/\+$/, '');
  return { key: label.toLowerCase(), label };
};
// The generation token a family's variants are read against: the
// last word of the family label ("13", "S21", "Note 20" → "20").
// A combined label ("A16/A17", the Pixel Pro XL glass) names
// several generations at once, so no single token can be read
// from a product name for it — it gets no variant level.
const familyGen = (label) => {
  const m = String(label || '').trim();
  if (!m || m.includes('/')) return null;
  const t = m.split(/\s+/);
  return t[t.length - 1].toLowerCase();
};
// A product name as lowercase tokens, with the spellings the till
// meets normalised first: "iphone13" → "iphone 13" (a brand word
// stuck to its generation), "16 +" → "16+" (a spaced plus belongs
// to the generation before it).
const nameTokens = (name) => String(name || '').toLowerCase()
  .replace(/(iphone|galaxy|pixel|note)(\d)/g, '$1 $2')
  .replace(/(\d)\s*\+/g, '$1+')
  .split(/[^a-z0-9+]+/)
  .filter(Boolean);
// The variant suffixes a name can carry after its generation, in
// the canonical spelling the variant tiles show. "PLUS" is a
// placeholder: the tile spells it "+" on the Samsung S line
// ("S21+") and "Plus" everywhere else ("14 Plus").
const SUFFIX_WORDS = { pro: 'Pro', mini: 'Mini', plus: 'PLUS', max: 'Max', ultra: 'Ultra', fe: 'FE', xl: 'XL', air: 'Air' };
// The suffix right after the generation token at tokens[i], if the
// name segment there carries one ("13 pro max" → "Pro Max").
const suffixAfter = (tokens, i) => {
  if (tokens[i + 1] === 'pro' && tokens[i + 2] === 'max') return 'Pro Max';
  return SUFFIX_WORDS[tokens[i + 1]] || null;
};
// The suffix stuck to the generation inside one token, if any
// ("11pro" → "Pro", "13p" → "Pro", "14+" → "PLUS"). The "e" of the
// iPhone e line ("16e", "17e") is no word suffix either: the tile
// keeps the letter glued to the generation, so it comes back as
// the marker "E" and itemFamilyVariant spells it onto the base.
// A remainder that is no suffix ("5s") means the token names
// another model, not this generation with a variant.
const suffixAttached = (rest) => (rest === 'promax' ? 'Pro Max' : rest === 'p' ? 'Pro' : rest === '+' ? 'PLUS' : rest === 'e' ? 'E' : SUFFIX_WORDS[rest] || null);
// The variant of one item inside one family, read off the item's
// NAME (owner, 2026-12-15): in Case/Temper the model field holds
// only the generation, so the variant lives in the product name —
// "Case iphone 13 pro" is the 13 Pro variant of family 13. The
// name segment for the clicked generation decides: a grouped name
// ("Case iphone 17 pro / 18 pro") gives each family the variant
// its own segment names. A name whose segment for this generation
// carries no readable suffix — or never mentions the generation
// at all — falls back to the base variant, so every item of the
// family stays reachable under exactly one variant.
const itemFamilyVariant = (item, family) => {
  const base = family.base;
  // The model field wins when it names exactly one complete variant
  // of this family (owner, 2026-12-21): an item whose models say
  // '17 Pro Max' is the 17 Pro Max variant even when its name does
  // not spell the suffix right after the generation ("iPhone 17 18
  // max Tempered Glass" reads as plain 17 by name). Only the bare
  // generation — or nothing of this family — keeps the name reading
  // below; when the field names complete variants of the family,
  // itemFamilyVariants files the item under every one of them.
  const own = [...new Set(itemModels(item).filter((mv) => modelFamily(mv).key === family.key))];
  if (own.length === 1 && own[0] !== base) return own[0];
  if (!family.gen) return base;
  const tokens = nameTokens(item.name);
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    let suffix = null;
    if (t === family.gen) suffix = suffixAfter(tokens, k);
    else if (t.length > family.gen.length && t.startsWith(family.gen)) {
      suffix = suffixAttached(t.slice(family.gen.length));
      if (!suffix) continue; // "5s": another model, keep looking
    } else continue;
    if (!suffix) return base;
    if (suffix === 'E') return `${base}e`;
    if (suffix === 'PLUS') return family.gen.startsWith('s') ? `${base}+` : `${base} Plus`;
    return `${base} ${suffix}`;
  }
  return base;
};
// Every variant of one family an item belongs under (owner,
// 2026-12-31). The model field is the variant source of truth when
// it names at least one complete variant of the family: a grouped
// glass whose models say "17, 17 Pro" fits both phones, so it shows
// under BOTH tiles — the single-variant reading above parked it
// under "17 Pro" only and the glass was invisible under the plain
// 17. A field that names only the bare generation (or nothing of
// this family) cannot say which variant, so the name reading
// decides, exactly as before.
const itemFamilyVariants = (item, family) => {
  const own = [...new Set(itemModels(item).filter((mv) => modelFamily(mv).key === family.key))];
  if (own.some((v) => v !== family.base)) return own;
  return [itemFamilyVariant(item, family)];
};
// Variant tiles in shelf order: the base first, then the e model
// (its label is the base with "e" glued on, so the suffix read
// off it is "e"), Mini, Pro, Pro Max, Plus, Ultra, FE (Air, XL
// and Max after those).
const VARIANT_ORDER = ['e', 'Mini', 'Pro', 'Pro Max', 'Plus', 'Ultra', 'FE', 'Air', 'XL', 'Max'];
const variantRank = (label, base) => {
  if (label === base) return 0;
  const s = label.slice(base.length).trim();
  const i = VARIANT_ORDER.indexOf(s === '+' ? 'Plus' : s);
  return i < 0 ? VARIANT_ORDER.length + 1 : i + 1;
};
// The sellable items of one family (an item belongs to every
// family its model field names), in list order.
const posFamilyItems = (list, category, subcategory, family) => list.filter((i) => !(i.kind === 'device' && i.stock <= 0) && (i.category || '').trim() === category && (i.subcategory || '').trim() === subcategory && itemModels(i).some((m) => modelFamily(m).key === family.key));
// The families of one subcategory, newest first. Membership still
// comes from the model field (posModels), but the variants come
// from itemFamilyVariants: the model field when it names complete
// variants of the family, the product names otherwise — in
// Case/Temper most items share a generation-only model value, so
// the field alone could never open a variant level there. A
// family with a single variant is labelled by that variant
// itself: its tile goes straight to the products, no empty
// variant level in between.
const posFamilies = (list, category, subcategory) => {
  const byKey = new Map();
  for (const m of posModels(list, category, subcategory)) {
    const f = modelFamily(m);
    if (!byKey.has(f.key)) byKey.set(f.key, { key: f.key, label: f.label, base: f.label, gen: familyGen(f.label), variants: [] });
  }
  for (const i of list) {
    if ((i.kind === 'device' && i.stock <= 0) || (i.category || '').trim() !== category || (i.subcategory || '').trim() !== subcategory) continue;
    for (const m of itemModels(i)) {
      const fam = byKey.get(modelFamily(m).key);
      if (!fam) continue;
      for (const v of itemFamilyVariants(i, fam)) if (!fam.variants.includes(v)) fam.variants.push(v);
    }
  }
  const families = [...byKey.values()];
  for (const f of families) {
    f.variants.sort((a, b) => variantRank(a, f.base) - variantRank(b, f.base) || a.localeCompare(b));
    if (f.variants.length === 1) f.label = f.variants[0];
  }
  return families.sort((a, b) => modelCompare(a.label, b.label));
};
// The family level belongs to the merged case category only
// (owner, 2026-12-15): its model values are short generation forms
// (13, 13 Pro…), where grouping by generation is the whole point.
// Selling a phone is different — in Phones he wants the full model
// names flat after the brand, iPhone 15 next to iPhone 15 Pro Max,
// with no generation click in between. The old "Cases"/"Tempered
// Glass" values are the same merged category (the server files new
// items under "Case/Temper"), so they group too.
const FAMILY_CATS = ['Case/Temper', 'Cases', 'Tempered Glass'];
const familyNav = (category) => FAMILY_CATS.includes(category);
// Category card icons: the line icons from the shop's validated
// preview (drawn in-house, no external image). A category created
// later falls back to the tag icon.
const CAT_ICONS = {
  'Case/Temper': '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="15" y="6" width="18" height="36" rx="4"/><rect x="19" y="10" width="6" height="8" rx="2"/><path d="M22 36 L30 24" opacity=".45"/></svg>',
  Cases: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="15" y="6" width="18" height="36" rx="4"/><rect x="19" y="10" width="6" height="8" rx="2"/></svg>',
  'Tempered Glass': '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="15" y="6" width="18" height="36" rx="4"/><path d="M20 34 L29 15"/><path d="M24 38 L32 21" opacity=".45"/></svg>',
  Accessories: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M24 6 v10"/><path d="M18 16 h12 v6 a6 6 0 0 1 -12 0 z"/><path d="M24 28 v4 a6 6 0 0 0 6 6 h8"/><circle cx="41" cy="38" r="2.4"/></svg>',
  Phones: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="15" y="5" width="18" height="38" rx="4"/><path d="M21 39 h6"/></svg>',
  'Lucky/Chatr': '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 6 h13 l7 7 v29 a2 2 0 0 1 -2 2 H16 a2 2 0 0 1 -2 -2 V8 a2 2 0 0 1 2 -2 z"/><rect x="19" y="20" width="10" height="9" rx="1.5"/><path d="M24 20 v-4 M24 29 v5 M19 24.5 h-3 M29 24.5 h3"/></svg>',
  Recharge: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 6 h13 l7 7 v29 a2 2 0 0 1 -2 2 H16 a2 2 0 0 1 -2 -2 V8 a2 2 0 0 1 2 -2 z"/><rect x="19" y="20" width="10" height="9" rx="1.5"/><path d="M24 20 v-4 M24 29 v5 M19 24.5 h-3 M29 24.5 h3"/></svg>',
  Services: '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M30 8 a8.5 8.5 0 1 0 8 12.5 L40 18 l-2.5-2.5 2-2 -3.5-3.5 -2 2 -2.6-2.4 A8.5 8.5 0 0 0 30 8 z" transform="translate(-4 2) scale(.92)"/><path d="M14 34 L30 18"/></svg>',
};
const catIcon = (c) => CAT_ICONS[c] || '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 10h18l10 10-18 18-10-10z"/><circle cx="17" cy="17" r="2.6"/></svg>';

// Brand cards (level 2) for the brand-led categories; every other
// category shows its subcategories as simple pills instead.
const BRAND_CATS = ['Case/Temper', 'Cases', 'Tempered Glass', 'Phones', 'Parts', 'Laptop'];
// Official brand logos (Wikimedia Commons SVG paths, gray #8a8a8a) —
// the very same logos the shop's website selector shows, copied here
// so the till displays the real marks, never redrawn, no external
// image. A brand with no logo falls back to its name in clean text.
const BRAND_LOGOS = {
  apple: `<svg viewBox="0 0 814 1000" style="width:min(44px,30%)" role="img" aria-label="Apple"><path fill="#8a8a8a" d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76.5 0-103.7 40.8-165.9 40.8s-105.6-57-155.5-127C46.7 790.7 0 663 0 541.8c0-194.4 126.4-297.5 250.8-297.5 66.1 0 121.2 43.4 162.7 43.4 39.5 0 101.1-46 176.3-46 28.5 0 130.9 2.6 198.3 99.2zm-234-181.5c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z"/></svg>`,
  samsung: `<svg viewBox="0 10.05 24 3.85" style="width:min(150px,82%)" role="img" aria-label="Samsung"><path fill="#8a8a8a" d="M0.912,11.156c-0.017-0.069-0.013-0.142-0.003-0.18c0.023-0.109,0.098-0.231,0.314-0.231c0.201,0,0.319,0.125,0.319,0.312  c0,0.063,0,0.212,0,0.212h0.856v-0.241c0-0.746-0.673-0.865-1.158-0.865c-0.609,0-1.107,0.202-1.199,0.763  c-0.025,0.154-0.029,0.289,0.007,0.462c0.149,0.701,1.368,0.904,1.545,1.348c0.033,0.083,0.023,0.188,0.007,0.253  c-0.028,0.115-0.106,0.232-0.335,0.232c-0.214,0-0.343-0.125-0.343-0.312l-0.001-0.33H0v0.262c0,0.767,0.602,0.998,1.247,0.998  c0.62,0,1.129-0.211,1.212-0.785c0.041-0.296,0.01-0.489-0.004-0.562C2.311,11.771,1.01,11.557,0.912,11.156z M12.07,11.164  c-0.015-0.068-0.011-0.14-0.003-0.177c0.025-0.11,0.098-0.23,0.311-0.23c0.198,0,0.314,0.124,0.314,0.309c0,0.063,0,0.21,0,0.21  h0.846v-0.239c0-0.739-0.663-0.855-1.143-0.855c-0.604,0-1.098,0.199-1.188,0.755c-0.024,0.151-0.03,0.286,0.008,0.457  c0.147,0.694,1.354,0.895,1.53,1.333c0.031,0.083,0.022,0.189,0.006,0.251c-0.026,0.114-0.103,0.229-0.331,0.229  c-0.214,0-0.342-0.123-0.342-0.308l0-0.329h-0.91v0.262c0,0.758,0.594,0.987,1.234,0.987c0.613,0,1.119-0.209,1.2-0.777  c0.039-0.293,0.01-0.484-0.006-0.556C13.455,11.775,12.168,11.561,12.07,11.164z M19.861,13.034l-0.808-2.762H17.78v3.395h0.842  l-0.049-2.851l0.868,2.851h1.221v-3.395h-0.848L19.861,13.034z M3.673,10.271l-0.636,3.431h0.927l0.479-3.176l0.467,3.176h0.92  l-0.633-3.431H3.673z M8.856,10.271l-0.433,2.682L7.99,10.271h-1.4l-0.074,3.431h0.858l0.023-3.176l0.59,3.176h0.87l0.591-3.176  l0.023,3.176h0.86l-0.077-3.431H8.856z M16.828,10.271h-0.868v2.538c0.001,0.044,0,0.094-0.008,0.13  c-0.018,0.085-0.09,0.249-0.33,0.249c-0.236,0-0.31-0.164-0.327-0.249c-0.009-0.036-0.01-0.086-0.009-0.13v-2.538H14.42v2.459  c-0.001,0.063,0.004,0.193,0.008,0.227c0.06,0.641,0.565,0.849,1.196,0.849c0.632,0,1.137-0.208,1.198-0.849  c0.005-0.034,0.011-0.163,0.007-0.227V10.271z M22.786,11.777v0.5h0.352v0.496c0.001,0.044-0.001,0.092-0.009,0.13  c-0.014,0.093-0.102,0.25-0.352,0.25c-0.248,0-0.335-0.158-0.35-0.25c-0.006-0.038-0.009-0.086-0.009-0.13v-1.568  c0-0.055,0.004-0.116,0.016-0.162c0.017-0.084,0.091-0.248,0.341-0.248c0.262,0,0.328,0.174,0.343,0.248  c0.01,0.049,0.01,0.132,0.01,0.132v0.19h0.864v-0.113c0,0,0.004-0.117-0.007-0.227c-0.065-0.644-0.595-0.847-1.203-0.847  c-0.609,0-1.129,0.206-1.204,0.847c-0.007,0.059-0.017,0.164-0.017,0.227v1.442c0,0.063,0.002,0.111,0.014,0.226  c0.056,0.626,0.599,0.848,1.206,0.848c0.611,0,1.149-0.222,1.207-0.848c0.01-0.115,0.011-0.163,0.013-0.226v-0.919H22.786z"/></svg>`,
  google: `<svg viewBox="0 0 272 92" style="width:min(132px,76%)" role="img" aria-label="Google"><path fill="#8a8a8a" d="M115.75 47.18c0 12.77-9.99 22.18-22.25 22.18s-22.25-9.41-22.25-22.18C71.25 34.32 81.24 25 93.5 25s22.25 9.32 22.25 22.18zm-9.74 0c0-7.98-5.79-13.44-12.51-13.44S80.99 39.2 80.99 47.18c0 7.9 5.79 13.44 12.51 13.44s12.51-5.55 12.51-13.44z"/><path fill="#8a8a8a" d="M163.75 47.18c0 12.77-9.99 22.18-22.25 22.18s-22.25-9.41-22.25-22.18c0-12.85 9.99-22.18 22.25-22.18s22.25 9.32 22.25 22.18zm-9.74 0c0-7.98-5.79-13.44-12.51-13.44s-12.51 5.46-12.51 13.44c0 7.9 5.79 13.44 12.51 13.44s12.51-5.55 12.51-13.44z"/><path fill="#8a8a8a" d="M209.75 26.34v39.82c0 16.38-9.66 23.07-21.08 23.07-10.75 0-17.22-7.19-19.66-13.07l8.48-3.53c1.51 3.61 5.21 7.87 11.17 7.87 7.31 0 11.84-4.51 11.84-13v-3.19h-.34c-2.18 2.69-6.38 5.04-11.68 5.04-11.09 0-21.25-9.66-21.25-22.09 0-12.52 10.16-22.26 21.25-22.26 5.29 0 9.49 2.35 11.68 4.96h.34v-3.61h9.25zm-8.56 20.92c0-7.81-5.21-13.52-11.84-13.52-6.72 0-12.35 5.71-12.35 13.52 0 7.73 5.63 13.36 12.35 13.36 6.63 0 11.84-5.63 11.84-13.36z"/><path fill="#8a8a8a" d="M225 3v65h-9.5V3h9.5z"/><path fill="#8a8a8a" d="M262.02 54.48l7.56 5.04c-2.44 3.61-8.32 9.83-18.48 9.83-12.6 0-22.01-9.74-22.01-22.18 0-13.19 9.49-22.18 20.92-22.18 11.51 0 17.14 9.16 18.98 14.11l1.01 2.52-29.65 12.28c2.27 4.45 5.8 6.72 10.75 6.72 4.96 0 8.4-2.44 10.92-6.14zm-23.27-7.98l19.82-8.23c-1.09-2.77-4.37-4.7-8.23-4.7-4.95 0-11.84 4.37-11.59 12.93z"/><path fill="#8a8a8a" d="M35.29 41.41V32H67c.31 1.64.47 3.58.47 5.68 0 7.06-1.93 15.79-8.15 22.01-6.05 6.3-13.78 9.66-24.02 9.66C16.32 69.35.36 53.89.36 34.91.36 15.93 16.32.47 35.3.47c10.5 0 17.98 4.12 23.6 9.49l-6.64 6.64c-4.03-3.78-9.49-6.72-16.97-6.72-13.86 0-24.7 11.17-24.7 25.03 0 13.86 10.84 25.03 24.7 25.03 8.99 0 14.11-3.61 17.39-6.89 2.66-2.66 4.41-6.46 5.1-11.65l-22.49.01z"/></svg>`,
  motorola: `<svg viewBox="0 0 262 52" style="width:min(158px,84%)" role="img" aria-label="Motorola"><g transform="translate(-25.8 0) scale(0.416)"><g transform="matrix(0.7082153,0,0,0.7082153,-157.68837,-199.6756)"><g transform="matrix(1.6651243,0,0,1.6651243,310.26398,281.94007)"><path fill="#8a8a8a" d="M 106.29837,53.150625 C 106.29837,82.504125 82.502875,106.3 53.149875,106.3 23.795875,106.3 0,82.504125 0,53.150625 c 0,-29.354 23.795875,-53.1495 53.149875,-53.1495 29.353,0 53.148495,23.7955 53.148495,53.1495"/><path fill="#fff" d="m 87.2065,78.126125 -19.15425,-63.17675 -14.7705,49.32475 -0.13425,0.11575 -0.123125,-0.11575 -14.791,-49.32475 -19.150875,63.17675 3.5855,0 c 0,0 2.42675,-10.98925 6.36175,-17.55175 2.129375,-3.561 5.441875,-6.48575 9.849625,-6.40475 3.078125,0.07225 5.76325,1.785625 9.133375,6.495625 2.014625,2.829125 5.1215,10.0225 5.1215,10.0225 0,0 3.126,-7.193375 5.140125,-10.0225 3.381375,-4.71 6.044,-6.423375 9.155375,-6.495625 4.3945,-0.081 7.705,2.84375 9.812,6.40475 3.9355,6.5625 6.3745,17.55175 6.3745,17.55175 l 3.59025,0 z"/></g></g></g><g transform="translate(74.9 -96) scale(0.74)"><g transform="matrix(0.7082153,0,0,0.7082153,-157.68837,-199.6756)"><g transform="matrix(1.9694539,0,0,1.9694539,-32.474465,418.06008)"><path fill="#8a8a8a" d="m 300.815,42.753125 -7.33,0 0,2.9805 7.18,0 c 3.425,0 4.67375,1.2285 4.7175,4.692875 l -7.96375,0 c -4.90375,0.366125 -7.8325,3.13475 -7.8325,7.420875 0,4.44575 3.46,7.795375 8.05625,7.795375 4.81625,0 6.9725,-2.534625 7.74,-3.607375 l 0,2.99025 3.39875,0 0,-14.3775 c 0,-4.944375 -2.97375,-7.895 -7.96625,-7.895 m -2.545,19.90375 c -3.70375,0 -5.35875,-2.392 -5.35875,-4.75825 0,-2.918875 1.7775,-4.335875 5.45125,-4.335875 l 7.02,0 0,1.348625 c 0,3.9375 -3.1225,7.7455 -7.1125,7.7455"/><path fill="#8a8a8a" d="m 177.60125,42.20525 c -6.55125,0 -11.495,5.05075 -11.495,11.74075 0,6.667 4.94375,11.692375 11.495,11.692375 6.58125,0 11.54,-5.025375 11.54,-11.692375 0,-6.69 -4.95875,-11.74075 -11.54,-11.74075 m 0,20.42925 c -4.65625,0 -8.0425,-3.652375 -8.0425,-8.6885 0,-5.03325 3.38625,-8.684125 8.0425,-8.684125 4.68875,0 8.0875,3.650875 8.0875,8.684125 0,5.036125 -3.39875,8.6885 -8.0875,8.6885"/><path fill="#8a8a8a" d="m 219.16375,42.20525 c -6.55375,0 -11.48875,5.05075 -11.48875,11.74075 0,6.667 4.935,11.692375 11.48875,11.692375 6.58625,0 11.54,-5.025375 11.54,-11.692375 0,-6.69 -4.95375,-11.74075 -11.54,-11.74075 m 0,20.42925 c -4.65625,0 -8.0325,-3.652375 -8.0325,-8.6885 0,-5.03325 3.37625,-8.684125 8.0325,-8.684125 4.69375,0 8.09,3.650875 8.09,8.684125 0,5.036125 -3.39625,8.6885 -8.09,8.6885"/><path fill="#8a8a8a" d="m 264.32125,42.20525 c -6.55125,0 -11.49375,5.05075 -11.49375,11.74075 0,6.667 4.9425,11.692375 11.49375,11.692375 6.58125,0 11.54625,-5.025375 11.54625,-11.692375 0,-6.69 -4.965,-11.74075 -11.54625,-11.74075 m 0,20.42925 c -4.65375,0 -8.04125,-3.652375 -8.04125,-8.6885 0,-5.03325 3.3875,-8.684125 8.04125,-8.684125 4.6875,0 8.09375,3.650875 8.09375,8.684125 0,5.036125 -3.40625,8.6885 -8.09375,8.6885"/><path fill="#8a8a8a" d="m 281.20375,65.043125 3.39404,0 0,-31.438 -3.39404,0 0,31.438 z"/><path fill="#8a8a8a" d="M 250.28125,43.240375 C 249.87875,43.05 248.47125,42.41575 247.1075,42.4055 l -0.13375,-0.0025 c -3.41125,0 -5.84375,1.131375 -7.25375,3.369125 l 0,-2.96775 -3.40875,0 0,22.23875 3.40875,0 0,-14.183125 c 0.7125,-3.38125 4.27375,-5.087875 6.3675,-5.087875 0.0575,0 0.10875,0 0.1675,0.0025 1.32875,0.02875 2.2775,0.295375 2.8425,0.515625 l 0.17875,0.06788 1.15875,-3.04 -0.15375,-0.07775"/><path fill="#8a8a8a" d="m 203.49375,45.70475 0,-2.90275 -4.1625,0 0,-9.225125 -3.3975,0 0,9.225125 -3.6875,0 0,2.90275 3.6875,0 0,14.6865 c 0,3.266625 1.7125,4.84875 5.24375,4.84875 0.65625,0 1.55875,-0.024 2.14125,-0.066 l 0.175,-0.0098 0,-2.90625 -0.19875,0.0087 c -0.2375,0.01025 -0.7375,0.01912 -1.025,0.01912 -1.7725,0 -2.93875,-0.13575 -2.93875,-1.943375 l 0,-14.63775 4.1625,0"/><path fill="#8a8a8a" d="m 152.9625,42.177875 c -2.815,0 -5.1425,1.15 -7.2925,3.563 -1.19625,-2.29825 -3.47,-3.563 -6.61375,-3.563 -2.315,0 -4.29,0.76325 -6.1075,2.364375 l 0,-1.74025 -3.405,0 0,22.241125 3.405,0 0,-16.835875 c 1.825,-1.8995 3.705,-2.827625 5.72375,-2.827625 2.91,0 4.64875,1.869125 4.64875,5.001875 l 0,14.627 3.34375,0.0097 0,-14.715375 c 0,-0.617625 -0.0462,-1.199625 -0.11875,-1.745125 1.92625,-2.13025 3.90375,-3.178125 6.03625,-3.178125 2.9175,0 4.65375,1.869125 4.65375,5.001875 l 0,14.627 3.3375,0.0097 0,-14.715375 c 0,-5.161125 -2.7725,-8.125 -7.61125,-8.125"/></g></g></g></svg>`,
  sony: `<svg viewBox="0 0 1280 225.28" style="width:min(132px,76%)" role="img" aria-label="Sony"><path fill="#8a8a8a" d="m 456.0129,225.27997 c -46.41279,0 -89.42079,-13.82399 -118.09279,-39.60319 A 96.895989,96.895989 0 0 1 305.79212,112.48639 98.329588,98.329588 0 0 1 337.92011,39.551995 C 364.54411,15.359998 411.64811,0 456.0129,0 c 49.07519,0 88.37119,12.364799 118.39999,39.603195 a 97.407989,97.407989 0 0 1 31.69279,72.883195 101.52959,101.52959 0 0 1 -31.69279,73.19039 c -27.9808,25.9328 -71.9104,39.60319 -118.39999,39.60319 v -29.64479 c 24.6016,0 47.43679,-8.4992 63.38559,-24.3712 15.9488,-15.872 23.1936,-35.1232 23.1936,-58.87999 0,-22.681601 -7.9616,-43.878398 -23.1936,-58.879996 -15.744,-15.487998 -39.11679,-24.217597 -63.38559,-24.217597 -24.2688,0 -47.74399,8.652799 -63.48799,24.217597 -15.1808,15.027198 -23.04,36.300795 -23.04,58.879996 a 82.35519,82.35519 0 0 0 23.04,58.87999 c 15.744,15.6928 39.06559,24.3712 63.48799,24.3712 z M 117.12014,0 C 92.313748,0 64.128151,4.6591995 40.320154,15.359998 18.099355,25.292797 1.5754749e-4,41.241595 1.5754749e-4,67.686392 A 54.220794,54.220794 0 0 0 14.720156,104.95999 c 6.425599,5.9392 16.793599,16.0256 43.878396,21.9648 12.108798,2.55999 37.990395,6.68159 63.769588,9.39519 25.7792,2.7136 50.7648,5.12 61.0048,7.8592 8.1408,2.0736 21.83679,4.8896 21.83679,20.2496 0,15.36 -14.41279,19.968 -16.92159,20.9664 -2.5088,0.9984 -19.8144,8.9344 -50.8928,8.9344 a 216.42237,216.42237 0 0 1 -60.59519,-10.4192 c -11.596799,-4.1472 -23.756797,-9.6 -35.097596,-23.4496 a 40.268795,40.268795 0 0 1 -7.295999,-22.2208 H 6.2465567 v 78.84799 H 37.529754 v -10.67519 a 4.4543995,4.4543995 0 0 1 6.7584,-3.84 246.42557,246.42557 0 0 0 45.772794,14.79679 c 16.435202,3.4304 27.059192,5.9136 47.487992,5.9136 a 202.62398,202.62398 0 0 0 63.6416,-8.9856 111.07839,111.07839 0 0 0 37.81119,-18.66239 51.814394,51.814394 0 0 0 20.24959,-41.4976 58.060793,58.060793 0 0 0 -16.35839,-40.80639 72.012792,72.012792 0 0 0 -20.1728,-13.798402 148.60798,148.60798 0 0 0 -24.88319,-8.678399 c -16.2304,-3.967999 -52.6848,-8.934399 -70.1184,-10.675198 -18.27839,-1.8944 -49.99679,-4.5312 -62.668789,-8.447999 -3.839999,-1.2032 -11.673599,-4.9152 -11.673599,-14.003199 0,-6.476799 3.584,-11.955198 10.649599,-16.383998 C 75.26415,34.303996 97.945747,29.926396 121.60014,29.926396 a 166.98878,166.98878 0 0 1 66.7136,13.030399 72.857591,72.857591 0 0 1 15.87199,9.471999 47.718394,47.718394 0 0 1 15.6416,26.163197 h 25.2672 V 9.9583988 h -28.16 v 7.9615992 c 0,2.56 -2.56,5.939199 -7.68,3.1488 C 196.55694,14.463998 160.87054,0.17919998 117.12014,0 Z m 618.21433,12.595199 137.62558,124.185581 -1.408,-83.609586 c -0.1536,-10.982399 -2.1504,-15.564798 -14.0288,-15.564798 H 831.66726 V 12.595199 h 117.75998 v 25.011197 h -25.26719 c -12.0832,0 -12.8,3.891199 -13.0048,15.564798 l 2.1248,159.769586 h -40.32 L 714.41927,71.475192 V 171.85278 c 0.128,10.9312 0.64,16.0768 11.8784,16.0768 h 28.16 v 25.0112 H 639.02728 v -25.0112 h 27.0336 c 10.08639,0 9.67679,-9.6256 9.67679,-16.64 V 54.118394 c 0,-7.679999 -1.0752,-16.486398 -16.89599,-16.486398 h -21.9136 V 12.595199 Z M 1083.776,187.87838 a 55.859193,55.859193 0 0 0 6.9632,-0.4352 8.627199,8.627199 0 0 0 5.4272,-4.8128 28.006397,28.006397 0 0 0 0.5376,-5.4016 v -39.552 c 0,-1.3312 0,-1.3568 -1.6896,-3.456 -1.6896,-2.0992 -72.0896,-81.919986 -75.2896,-85.503986 -3.9936,-4.351999 -11.008,-11.084798 -21.68316,-11.084798 h -24.448 V 12.595199 h 137.98396 v 24.985597 h -16.64 c -3.84,0 -6.4,3.660799 -3.1232,7.679999 0,0 46.4384,55.551995 46.8736,56.140795 0.4352,0.5888 0.8192,0.7168 1.408,0.1792 0.5888,-0.5376 47.5904,-55.807995 47.9488,-56.319995 a 4.7871994,4.7871994 0 0 0 -4.096,-7.679999 h -17.0752 V 12.595199 H 1280 v 25.036797 h -25.2672 c -9.1648,0 -12.8,1.689599 -19.7888,9.471998 l -76.16,86.886386 a 5.3759994,5.3759994 0 0 0 -0.9216,3.6864 v 39.5264 a 28.159997,28.159997 0 0 0 0.5632,5.4016 8.524799,8.524799 0 0 0 5.4016,4.8128 50.611194,50.611194 0 0 0 6.912,0.4352 h 25.8304 v 25.0368 h -137.2672 v -25.0368 z"/></svg>`,
  playstation: `<svg viewBox="0 0 1280 225.28" style="width:min(132px,76%)" role="img" aria-label="Sony"><path fill="#8a8a8a" d="m 456.0129,225.27997 c -46.41279,0 -89.42079,-13.82399 -118.09279,-39.60319 A 96.895989,96.895989 0 0 1 305.79212,112.48639 98.329588,98.329588 0 0 1 337.92011,39.551995 C 364.54411,15.359998 411.64811,0 456.0129,0 c 49.07519,0 88.37119,12.364799 118.39999,39.603195 a 97.407989,97.407989 0 0 1 31.69279,72.883195 101.52959,101.52959 0 0 1 -31.69279,73.19039 c -27.9808,25.9328 -71.9104,39.60319 -118.39999,39.60319 v -29.64479 c 24.6016,0 47.43679,-8.4992 63.38559,-24.3712 15.9488,-15.872 23.1936,-35.1232 23.1936,-58.87999 0,-22.681601 -7.9616,-43.878398 -23.1936,-58.879996 -15.744,-15.487998 -39.11679,-24.217597 -63.38559,-24.217597 -24.2688,0 -47.74399,8.652799 -63.48799,24.217597 -15.1808,15.027198 -23.04,36.300795 -23.04,58.879996 a 82.35519,82.35519 0 0 0 23.04,58.87999 c 15.744,15.6928 39.06559,24.3712 63.48799,24.3712 z M 117.12014,0 C 92.313748,0 64.128151,4.6591995 40.320154,15.359998 18.099355,25.292797 1.5754749e-4,41.241595 1.5754749e-4,67.686392 A 54.220794,54.220794 0 0 0 14.720156,104.95999 c 6.425599,5.9392 16.793599,16.0256 43.878396,21.9648 12.108798,2.55999 37.990395,6.68159 63.769588,9.39519 25.7792,2.7136 50.7648,5.12 61.0048,7.8592 8.1408,2.0736 21.83679,4.8896 21.83679,20.2496 0,15.36 -14.41279,19.968 -16.92159,20.9664 -2.5088,0.9984 -19.8144,8.9344 -50.8928,8.9344 a 216.42237,216.42237 0 0 1 -60.59519,-10.4192 c -11.596799,-4.1472 -23.756797,-9.6 -35.097596,-23.4496 a 40.268795,40.268795 0 0 1 -7.295999,-22.2208 H 6.2465567 v 78.84799 H 37.529754 v -10.67519 a 4.4543995,4.4543995 0 0 1 6.7584,-3.84 246.42557,246.42557 0 0 0 45.772794,14.79679 c 16.435202,3.4304 27.059192,5.9136 47.487992,5.9136 a 202.62398,202.62398 0 0 0 63.6416,-8.9856 111.07839,111.07839 0 0 0 37.81119,-18.66239 51.814394,51.814394 0 0 0 20.24959,-41.4976 58.060793,58.060793 0 0 0 -16.35839,-40.80639 72.012792,72.012792 0 0 0 -20.1728,-13.798402 148.60798,148.60798 0 0 0 -24.88319,-8.678399 c -16.2304,-3.967999 -52.6848,-8.934399 -70.1184,-10.675198 -18.27839,-1.8944 -49.99679,-4.5312 -62.668789,-8.447999 -3.839999,-1.2032 -11.673599,-4.9152 -11.673599,-14.003199 0,-6.476799 3.584,-11.955198 10.649599,-16.383998 C 75.26415,34.303996 97.945747,29.926396 121.60014,29.926396 a 166.98878,166.98878 0 0 1 66.7136,13.030399 72.857591,72.857591 0 0 1 15.87199,9.471999 47.718394,47.718394 0 0 1 15.6416,26.163197 h 25.2672 V 9.9583988 h -28.16 v 7.9615992 c 0,2.56 -2.56,5.939199 -7.68,3.1488 C 196.55694,14.463998 160.87054,0.17919998 117.12014,0 Z m 618.21433,12.595199 137.62558,124.185581 -1.408,-83.609586 c -0.1536,-10.982399 -2.1504,-15.564798 -14.0288,-15.564798 H 831.66726 V 12.595199 h 117.75998 v 25.011197 h -25.26719 c -12.0832,0 -12.8,3.891199 -13.0048,15.564798 l 2.1248,159.769586 h -40.32 L 714.41927,71.475192 V 171.85278 c 0.128,10.9312 0.64,16.0768 11.8784,16.0768 h 28.16 v 25.0112 H 639.02728 v -25.0112 h 27.0336 c 10.08639,0 9.67679,-9.6256 9.67679,-16.64 V 54.118394 c 0,-7.679999 -1.0752,-16.486398 -16.89599,-16.486398 h -21.9136 V 12.595199 Z M 1083.776,187.87838 a 55.859193,55.859193 0 0 0 6.9632,-0.4352 8.627199,8.627199 0 0 0 5.4272,-4.8128 28.006397,28.006397 0 0 0 0.5376,-5.4016 v -39.552 c 0,-1.3312 0,-1.3568 -1.6896,-3.456 -1.6896,-2.0992 -72.0896,-81.919986 -75.2896,-85.503986 -3.9936,-4.351999 -11.008,-11.084798 -21.68316,-11.084798 h -24.448 V 12.595199 h 137.98396 v 24.985597 h -16.64 c -3.84,0 -6.4,3.660799 -3.1232,7.679999 0,0 46.4384,55.551995 46.8736,56.140795 0.4352,0.5888 0.8192,0.7168 1.408,0.1792 0.5888,-0.5376 47.5904,-55.807995 47.9488,-56.319995 a 4.7871994,4.7871994 0 0 0 -4.096,-7.679999 h -17.0752 V 12.595199 H 1280 v 25.036797 h -25.2672 c -9.1648,0 -12.8,1.689599 -19.7888,9.471998 l -76.16,86.886386 a 5.3759994,5.3759994 0 0 0 -0.9216,3.6864 v 39.5264 a 28.159997,28.159997 0 0 0 0.5632,5.4016 8.524799,8.524799 0 0 0 5.4016,4.8128 50.611194,50.611194 0 0 0 6.912,0.4352 h 25.8304 v 25.0368 h -137.2672 v -25.0368 z"/></svg>`,
  nintendo: `<svg viewBox="0 0 406 100" style="width:min(146px,80%)" role="img" aria-label="Nintendo"><path fill="#8a8a8a" d="M 53.126562,99.999974 C 21.30485,99.985561 0.0303,77.442175 0.0303,50.083 0.0303,22.73825 21.348112,-0.0862875 53.0833,2.25e-4 l 299.84787,0 c 31.72078,-0.0865 53.03859,22.738025 53.03859,50.082775 0,27.359175 -21.26735,49.902555 -53.08905,49.916974 l -299.754148,0 z"/><path fill="#fff" d="m 53.220275,12.292025 c -25.2036,0.04325 -40.660262,16.898525 -40.660262,37.7261 0,20.834779 15.377362,37.805396 40.660262,37.718885 l 299.552305,0 c 25.30452,0.08651 40.66747,-16.884106 40.66747,-37.718885 0,-20.827575 -15.46388,-37.68285 -40.66747,-37.7261 l -299.552305,0 z"/><path fill="#8a8a8a" d="m 40.294063,26.371725 14.678075,0 20.294087,32.831 -0.0075,-32.831 14.5483,0 0,47.083725 -14.533887,0 -20.395013,-32.831 0,32.831 -14.58435,0 0,-47.083725 z"/><path fill="#8a8a8a" d="m 168.92903,31.21635 14.17342,0 0,6.33695 7.66345,0 0,4.657187 -7.66345,0 0.0144,31.244963 -14.18784,0 0.007,-31.244963 -7.69229,0 0,-4.642775 7.69229,-0.01438 -0.007,-6.336949 z"/><path fill="#8a8a8a" d="m 97.910538,42.1456 14.159002,0 0,31.317059 -14.159002,0 0,-31.317059 z"/><path fill="#8a8a8a" d="m 97.874487,26.3573 14.195053,0 0,9.631587 -14.195053,0 0,-9.631587 z"/><path fill="#8a8a8a" d="m 346.00306,40.018862 c -11.42668,0 -20.6906,7.8581 -20.6906,17.568988 0,9.703676 9.26392,17.576196 20.6906,17.576196 11.4339,0 20.6834,-7.87252 20.6834,-17.576196 0,-9.710888 -9.2495,-17.568988 -20.6834,-17.568988 m 5.68812,17.525738 c 0,0 -0.0144,4.729275 -0.0144,6.632525 0,4.98881 -2.94139,7.043451 -5.78905,7.043451 -2.84045,0 -5.80345,-2.054641 -5.80345,-7.043451 0,-1.90325 0.007,-6.755087 0.007,-6.755087 0,0 0.008,-4.621138 0.008,-6.517176 0,-4.974399 2.97742,-7.014625 5.78904,-7.014625 2.82604,0 5.78905,2.040226 5.78905,7.014625 0,1.896038 -0.007,5.40695 0.0144,6.65415 l 0,-0.01438 z"/><path fill="#8a8a8a" d="m 306.8279,57.645525 0,-5.6016 c 0,-4.844625 -3.3451,-6.0702 -5.54393,-6.0702 -2.2565,0 -5.55113,1.225575 -5.55113,6.0702 l 0,5.572762 0,5.572763 c 0,4.85184 3.29464,6.099042 5.55113,6.099042 2.19883,0 5.54393,-1.247202 5.54393,-6.099042 l 0,-5.543925 z m -0.0937,-31.2738 13.96435,0 0,47.076515 -13.99319,0 c 0,0 -0.007,-1.521155 -0.007,-1.802316 -5.41416,3.388356 -11.52761,3.388356 -16.30015,1.18232 -1.27605,-0.605579 -9.67484,-4.63556 -9.67484,-15.535969 0,-8.261825 7.786,-17.287825 17.99433,-16.386675 3.35953,0.295588 5.74579,1.521163 8.01671,2.804413 l 0,-17.338288 z"/><path fill="#8a8a8a" d="m 145.21054,40.70375 c 5.29881,-0.1514 16.0262,3.30905 15.95411,15.701788 -0.0144,2.213237 -0.007,17.042702 -0.007,17.042702 l -14.05808,0 0,-20.560827 c 0,-2.732313 -2.60975,-5.760213 -6.47392,-5.760213 -3.85695,0 -6.71904,3.0279 -6.71904,5.760213 0,1.333712 0.0144,20.560827 0.0144,20.560827 l -14.05086,0 -0.0144,-31.30264 14.06529,-0.01438 c 0,0 -0.0144,2.516037 0,3.294638 2.71069,-2.580913 6.61811,-4.5923 11.28971,-4.722063"/><path fill="#8a8a8a" d="m 260.25604,40.70375 c 5.2916,-0.1514 16.03341,3.30905 15.96131,15.701788 -0.0144,2.213237 0,17.042702 0,17.042702 l -14.07249,0 0,-20.560827 c 0,-2.732313 -2.60975,-5.760213 -6.47392,-5.760213 -3.85695,0 -6.71183,3.0279 -6.71183,5.760213 0,1.333712 0.0144,20.560827 0.0144,20.560827 l -14.05087,0 0,-31.30264 14.05087,-0.01438 c 0,0 -0.0144,2.516037 0,3.294638 2.70347,-2.580913 6.6037,-4.5923 11.28251,-4.722063"/><path fill="#8a8a8a" d="m 215.71717,62.497362 c 0,0 0.007,0.144188 0.007,1.90325 0,5.724155 -3.76323,7.000197 -5.85392,7.000197 -2.08348,0 -5.92603,-1.276042 -5.92603,-7.000197 0,-1.715812 0.0144,-6.459512 0.0144,-6.459512 0,0 26.66709,0.01438 26.66709,-0.01438 0,-9.703675 -9.37205,-17.742012 -20.88525,-17.742012 -11.5132,0 -20.842,7.8581 -20.842,17.5762 0,9.718091 9.3288,17.568985 20.842,17.568985 9.55227,0 17.62665,-5.450208 20.08501,-12.846911 l -14.10854,0.01438 z m -11.75831,-9.444137 c -0.0289,-2.739525 0.0289,-4.570675 0.93,-6.135088 1.10301,-1.932087 3.13603,-2.847662 4.9816,-2.862087 1.83836,0.01438 3.87138,0.93 4.96719,2.862087 0.90115,1.564413 0.95162,3.395563 0.92999,6.135088 l -11.80878,0 z"/><path fill="#8a8a8a" d="m 369.60621,31.540762 c 1.37697,0 2.60975,-0.0865 2.60975,-1.744637 0,-1.326513 -1.20395,-1.564413 -2.3358,-1.564413 l -2.20604,0 0,3.30905 1.93209,0 z m -1.93208,6.02695 -1.62209,0 0,-10.712975 4.06602,0 c 2.53767,0 3.79208,0.93 3.79208,3.049525 0,1.917663 -1.20394,2.746725 -2.77556,2.948588 l 3.04231,4.714862 -1.81674,0 -2.83324,-4.649975 -1.85279,0 0,4.649975 z"/><path fill="#8a8a8a" d="m 369.62784,39.961188 c 4.21021,0 7.52647,-3.294638 7.52647,-7.771588 0,-4.404863 -3.31626,-7.713912 -7.52647,-7.713912 -4.24627,0 -7.56973,3.30905 -7.56973,7.713912 0,4.47695 3.32346,7.771588 7.56973,7.771588 M 360.19811,32.1896 c 0,-5.334862 4.31835,-9.263912 9.42973,-9.263912 5.06811,0 9.39367,3.929049 9.39367,9.263912 0,5.378113 -4.32556,9.321588 -9.39367,9.321588 -5.11138,0 -9.42973,-3.943476 -9.42973,-9.321588"/></svg>`,
  microsoft: `<svg viewBox="0 0 337.6 72" style="width:min(146px,80%)" role="img" aria-label="Microsoft"><path fill="#8a8a8a" d="M140.4,14.4v43.2h-7.5V23.7h-0.1l-13.4,33.9h-5l-13.7-33.9h-0.1v33.9h-6.9V14.4h10.8l12.4,32h0.2l13.1-32H140.4 z M146.6,17.7c0-1.2,0.4-2.2,1.3-3c0.9-0.8,1.9-1.2,3.1-1.2c1.3,0,2.4,0.4,3.2,1.2s1.3,1.8,1.3,3c0,1.2-0.4,2.2-1.3,3 c-0.9,0.8-1.9,1.2-3.2,1.2s-2.3-0.4-3.1-1.2C147.1,19.8,146.6,18.8,146.6,17.7z M154.7,26.6v31h-7.3v-31H154.7z M176.8,52.3 c1.1,0,2.3-0.2,3.6-0.8c1.3-0.5,2.5-1.2,3.6-2v6.8c-1.2,0.7-2.5,1.2-4,1.5c-1.5,0.3-3.1,0.5-4.9,0.5c-4.6,0-8.3-1.4-11.1-4.3 c-2.9-2.9-4.3-6.6-4.3-11c0-5,1.5-9.1,4.4-12.3c2.9-3.2,7-4.8,12.4-4.8c1.4,0,2.8,0.2,4.1,0.5c1.4,0.3,2.5,0.8,3.3,1.2v7 c-1.1-0.8-2.3-1.5-3.4-1.9c-1.2-0.4-2.4-0.7-3.6-0.7c-2.9,0-5.2,0.9-7,2.8s-2.6,4.4-2.6,7.6c0,3.1,0.9,5.6,2.6,7.3 C171.6,51.4,173.9,52.3,176.8,52.3z M204.7,26.1c0.6,0,1.1,0,1.6,0.1s0.9,0.2,1.2,0.3v7.4c-0.4-0.3-0.9-0.6-1.7-0.8 s-1.6-0.4-2.7-0.4c-1.8,0-3.3,0.8-4.5,2.3s-1.9,3.8-1.9,7v15.6h-7.3v-31h7.3v4.9h0.1c0.7-1.7,1.7-3,3-4 C201.2,26.6,202.8,26.1,204.7,26.1z M207.9,42.6c0-5.1,1.5-9.2,4.3-12.2c2.9-3,6.9-4.5,12-4.5c4.8,0,8.6,1.4,11.3,4.3 s4.1,6.8,4.1,11.7c0,5-1.5,9-4.3,12c-2.9,3-6.8,4.5-11.8,4.5c-4.8,0-8.6-1.4-11.4-4.2C209.3,51.3,207.9,47.4,207.9,42.6z M215.5,42.3c0,3.2,0.7,5.7,2.2,7.4s3.6,2.6,6.3,2.6c2.6,0,4.7-0.8,6.1-2.6c1.4-1.7,2.1-4.2,2.1-7.6c0-3.3-0.7-5.8-2.1-7.6 c-1.4-1.7-3.5-2.6-6-2.6c-2.7,0-4.7,0.9-6.2,2.7C216.2,36.5,215.5,39,215.5,42.3z M250.5,34.8c0,1,0.3,1.9,1,2.5 c0.7,0.6,2.1,1.3,4.4,2.2c2.9,1.2,5,2.5,6.1,3.9c1.2,1.5,1.8,3.2,1.8,5.3c0,2.9-1.1,5.2-3.4,7c-2.2,1.8-5.3,2.6-9.1,2.6 c-1.3,0-2.7-0.2-4.3-0.5c-1.6-0.3-2.9-0.7-4-1.2v-7.2c1.3,0.9,2.8,1.7,4.3,2.2c1.5,0.5,2.9,0.8,4.2,0.8c1.6,0,2.9-0.2,3.6-0.7 c0.8-0.5,1.2-1.2,1.2-2.3c0-1-0.4-1.8-1.2-2.6c-0.8-0.7-2.4-1.5-4.6-2.4c-2.7-1.1-4.6-2.4-5.7-3.8s-1.7-3.2-1.7-5.4 c0-2.8,1.1-5.1,3.3-6.9c2.2-1.8,5.1-2.7,8.6-2.7c1.1,0,2.3,0.1,3.6,0.4s2.5,0.6,3.4,0.9V34c-1-0.6-2.1-1.2-3.4-1.7 c-1.3-0.5-2.6-0.7-3.8-0.7c-1.4,0-2.5,0.3-3.2,0.8C250.9,33.1,250.5,33.8,250.5,34.8z M266.9,42.6c0-5.1,1.5-9.2,4.3-12.2 c2.9-3,6.9-4.5,12-4.5c4.8,0,8.6,1.4,11.3,4.3s4.1,6.8,4.1,11.7c0,5-1.5,9-4.3,12c-2.9,3-6.8,4.5-11.8,4.5c-4.8,0-8.6-1.4-11.4-4.2 C268.4,51.3,266.9,47.4,266.9,42.6z M274.5,42.3c0,3.2,0.7,5.7,2.2,7.4s3.6,2.6,6.3,2.6c2.6,0,4.7-0.8,6.1-2.6 c1.4-1.7,2.1-4.2,2.1-7.6c0-3.3-0.7-5.8-2.1-7.6c-1.4-1.7-3.5-2.6-6-2.6c-2.7,0-4.7,0.9-6.2,2.7C275.3,36.5,274.5,39,274.5,42.3z M322.9,32.6h-10.9v25h-7.4v-25h-5.2v-6h5.2v-4.3c0-3.2,1.1-5.9,3.2-8s4.8-3.1,8.1-3.1c0.9,0,1.7,0.1,2.4,0.1s1.3,0.2,1.8,0.4v6.3 c-0.2-0.1-0.7-0.3-1.3-0.5c-0.6-0.2-1.3-0.3-2.1-0.3c-1.5,0-2.7,0.5-3.5,1.4c-0.8,0.9-1.2,2.4-1.2,4.2v3.7h10.9v-7l7.3-2.2v9.2h7.4 v6h-7.4v14.5c0,1.9,0.4,3.2,1,4c0.7,0.8,1.8,1.2,3.3,1.2c0.4,0,0.9-0.1,1.5-0.3c0.6-0.2,1.1-0.4,1.5-0.7v6c-0.5,0.3-1.2,0.5-2.3,0.7 c-1.1,0.2-2.1,0.3-3.2,0.3c-3.1,0-5.4-0.8-6.9-2.4c-1.5-1.6-2.3-4.1-2.3-7.4L322.9,32.6L322.9,32.6z"/><rect fill="#8a8a8a" x="None" y="None" width="34.2" height="34.2"/><rect fill="#8a8a8a" x="37.8" y="None" width="34.2" height="34.2"/><rect fill="#8a8a8a" x="None" y="37.8" width="34.2" height="34.2"/><rect fill="#8a8a8a" x="37.8" y="37.8" width="34.2" height="34.2"/></svg>`,
  xbox: `<svg viewBox="0 0 337.6 72" style="width:min(146px,80%)" role="img" aria-label="Microsoft"><path fill="#8a8a8a" d="M140.4,14.4v43.2h-7.5V23.7h-0.1l-13.4,33.9h-5l-13.7-33.9h-0.1v33.9h-6.9V14.4h10.8l12.4,32h0.2l13.1-32H140.4 z M146.6,17.7c0-1.2,0.4-2.2,1.3-3c0.9-0.8,1.9-1.2,3.1-1.2c1.3,0,2.4,0.4,3.2,1.2s1.3,1.8,1.3,3c0,1.2-0.4,2.2-1.3,3 c-0.9,0.8-1.9,1.2-3.2,1.2s-2.3-0.4-3.1-1.2C147.1,19.8,146.6,18.8,146.6,17.7z M154.7,26.6v31h-7.3v-31H154.7z M176.8,52.3 c1.1,0,2.3-0.2,3.6-0.8c1.3-0.5,2.5-1.2,3.6-2v6.8c-1.2,0.7-2.5,1.2-4,1.5c-1.5,0.3-3.1,0.5-4.9,0.5c-4.6,0-8.3-1.4-11.1-4.3 c-2.9-2.9-4.3-6.6-4.3-11c0-5,1.5-9.1,4.4-12.3c2.9-3.2,7-4.8,12.4-4.8c1.4,0,2.8,0.2,4.1,0.5c1.4,0.3,2.5,0.8,3.3,1.2v7 c-1.1-0.8-2.3-1.5-3.4-1.9c-1.2-0.4-2.4-0.7-3.6-0.7c-2.9,0-5.2,0.9-7,2.8s-2.6,4.4-2.6,7.6c0,3.1,0.9,5.6,2.6,7.3 C171.6,51.4,173.9,52.3,176.8,52.3z M204.7,26.1c0.6,0,1.1,0,1.6,0.1s0.9,0.2,1.2,0.3v7.4c-0.4-0.3-0.9-0.6-1.7-0.8 s-1.6-0.4-2.7-0.4c-1.8,0-3.3,0.8-4.5,2.3s-1.9,3.8-1.9,7v15.6h-7.3v-31h7.3v4.9h0.1c0.7-1.7,1.7-3,3-4 C201.2,26.6,202.8,26.1,204.7,26.1z M207.9,42.6c0-5.1,1.5-9.2,4.3-12.2c2.9-3,6.9-4.5,12-4.5c4.8,0,8.6,1.4,11.3,4.3 s4.1,6.8,4.1,11.7c0,5-1.5,9-4.3,12c-2.9,3-6.8,4.5-11.8,4.5c-4.8,0-8.6-1.4-11.4-4.2C209.3,51.3,207.9,47.4,207.9,42.6z M215.5,42.3c0,3.2,0.7,5.7,2.2,7.4s3.6,2.6,6.3,2.6c2.6,0,4.7-0.8,6.1-2.6c1.4-1.7,2.1-4.2,2.1-7.6c0-3.3-0.7-5.8-2.1-7.6 c-1.4-1.7-3.5-2.6-6-2.6c-2.7,0-4.7,0.9-6.2,2.7C216.2,36.5,215.5,39,215.5,42.3z M250.5,34.8c0,1,0.3,1.9,1,2.5 c0.7,0.6,2.1,1.3,4.4,2.2c2.9,1.2,5,2.5,6.1,3.9c1.2,1.5,1.8,3.2,1.8,5.3c0,2.9-1.1,5.2-3.4,7c-2.2,1.8-5.3,2.6-9.1,2.6 c-1.3,0-2.7-0.2-4.3-0.5c-1.6-0.3-2.9-0.7-4-1.2v-7.2c1.3,0.9,2.8,1.7,4.3,2.2c1.5,0.5,2.9,0.8,4.2,0.8c1.6,0,2.9-0.2,3.6-0.7 c0.8-0.5,1.2-1.2,1.2-2.3c0-1-0.4-1.8-1.2-2.6c-0.8-0.7-2.4-1.5-4.6-2.4c-2.7-1.1-4.6-2.4-5.7-3.8s-1.7-3.2-1.7-5.4 c0-2.8,1.1-5.1,3.3-6.9c2.2-1.8,5.1-2.7,8.6-2.7c1.1,0,2.3,0.1,3.6,0.4s2.5,0.6,3.4,0.9V34c-1-0.6-2.1-1.2-3.4-1.7 c-1.3-0.5-2.6-0.7-3.8-0.7c-1.4,0-2.5,0.3-3.2,0.8C250.9,33.1,250.5,33.8,250.5,34.8z M266.9,42.6c0-5.1,1.5-9.2,4.3-12.2 c2.9-3,6.9-4.5,12-4.5c4.8,0,8.6,1.4,11.3,4.3s4.1,6.8,4.1,11.7c0,5-1.5,9-4.3,12c-2.9,3-6.8,4.5-11.8,4.5c-4.8,0-8.6-1.4-11.4-4.2 C268.4,51.3,266.9,47.4,266.9,42.6z M274.5,42.3c0,3.2,0.7,5.7,2.2,7.4s3.6,2.6,6.3,2.6c2.6,0,4.7-0.8,6.1-2.6 c1.4-1.7,2.1-4.2,2.1-7.6c0-3.3-0.7-5.8-2.1-7.6c-1.4-1.7-3.5-2.6-6-2.6c-2.7,0-4.7,0.9-6.2,2.7C275.3,36.5,274.5,39,274.5,42.3z M322.9,32.6h-10.9v25h-7.4v-25h-5.2v-6h5.2v-4.3c0-3.2,1.1-5.9,3.2-8s4.8-3.1,8.1-3.1c0.9,0,1.7,0.1,2.4,0.1s1.3,0.2,1.8,0.4v6.3 c-0.2-0.1-0.7-0.3-1.3-0.5c-0.6-0.2-1.3-0.3-2.1-0.3c-1.5,0-2.7,0.5-3.5,1.4c-0.8,0.9-1.2,2.4-1.2,4.2v3.7h10.9v-7l7.3-2.2v9.2h7.4 v6h-7.4v14.5c0,1.9,0.4,3.2,1,4c0.7,0.8,1.8,1.2,3.3,1.2c0.4,0,0.9-0.1,1.5-0.3c0.6-0.2,1.1-0.4,1.5-0.7v6c-0.5,0.3-1.2,0.5-2.3,0.7 c-1.1,0.2-2.1,0.3-3.2,0.3c-3.1,0-5.4-0.8-6.9-2.4c-1.5-1.6-2.3-4.1-2.3-7.4L322.9,32.6L322.9,32.6z"/><rect fill="#8a8a8a" x="None" y="None" width="34.2" height="34.2"/><rect fill="#8a8a8a" x="37.8" y="None" width="34.2" height="34.2"/><rect fill="#8a8a8a" x="None" y="37.8" width="34.2" height="34.2"/><rect fill="#8a8a8a" x="37.8" y="37.8" width="34.2" height="34.2"/></svg>`,
  lenovo: `<svg viewBox="0 0 24 24" style="width:min(140px,80%)" role="img" aria-label="Lenovo"><path fill="#8a8a8a" d="M21.044 12.288c0 .5-.343.867-.815.867-.464 0-.827-.38-.827-.867 0-.51.343-.868.815-.868.464 0 .827.381.827.868zm-14.305-.92a.787.787 0 0 0-.651.307.991.991 0 0 0-.172.738l1.479-.614a.708.708 0 0 0-.656-.43zm6.963.052c-.472 0-.816.358-.816.868 0 .486.364.867.828.867.472 0 .815-.368.815-.867 0-.487-.363-.868-.827-.868zM24 7.997v8.006H0V7.997h24zM5.01 13.05H3.088V9.825H2.23v4.003h2.78v-.777zm1.137-.094l2.163-.897a1.667 1.667 0 0 0-.37-.86c-.284-.33-.704-.505-1.216-.505-.931 0-1.633.686-1.633 1.593 0 .93.704 1.593 1.726 1.593.572 0 1.158-.272 1.432-.589l-.535-.411c-.357.264-.56.326-.885.326-.292 0-.52-.09-.682-.25zm5.57-1.039c0-.709-.507-1.223-1.252-1.223a1.28 1.28 0 0 0-1.005.494v-.442h-.846v3.081h.846v-1.753c0-.316.245-.651.698-.651.35 0 .712.243.712.651v1.753h.847v-1.91zm3.647.37c0-.904-.725-1.593-1.65-1.593-.933 0-1.663.7-1.663 1.593 0 .903.726 1.592 1.651 1.592.932 0 1.662-.7 1.662-1.592zm2.066 1.54l1.268-3.081h-.967l-.765 2.099-.765-2.1h-.966l1.268 3.081h.927zm4.449-1.54c0-.904-.725-1.593-1.65-1.593-.932 0-1.662.7-1.662 1.593 0 .903.725 1.592 1.65 1.592.932 0 1.662-.7 1.662-1.592z"/></svg>`,
  acer: `<svg viewBox=\"0 0 688.78 177.89\" style=\"width:min(140px,80%)\" role=\"img\" aria-label=\"Acer\"><g
     id=\"layer1\"
     transform=\"translate(-44.18025,-491.8767)\">
    <path
       id=\"path7092\"
       class=\"ps01\"
       d=\"M 643.78173,530.54739 L 650.73908,498.65183 L 598.51361,499.28433 L 591.46589,524.7646 C 583.24355,481.48435 475.53974,478.23148 421.3264,531.17982 C 367.2035,584.03779 389.70201,628.67341 389.70201,628.67341 C 276.30586,658.58111 286.8774,587.83278 287.5099,583.40536 C 305.40032,503.07925 398.37613,532.44482 398.37613,532.44482 C 398.37613,532.44482 411.83913,506.33205 413.73655,501.18183 C 282.45005,471.27414 243.59714,554.0398 240.34435,557.92509 C 247.39206,533.70982 234.65193,520.33718 231.4895,517.80726 C 197.69652,475.70156 82.945074,505.69962 82.945074,505.69962 L 75.987654,536.23974 C 75.987654,536.23974 190.01631,503.07925 191.9138,544.55245 C 192.63667,548.34738 190.64881,561.72001 190.64881,561.72001 L 130.74312,562.98501 C 130.74312,562.98501 57.464802,566.2378 46.622164,603.82571 C 46.622164,603.82571 44.272902,610.24093 44.182535,619.72827 C 44.092167,629.21554 46.712459,638.88362 46.712459,638.88362 C 65.235384,670.14661 97.673003,664.36389 97.673003,664.36389 L 214.86408,661.1111 L 234.65193,585.30279 L 235.28443,586.56779 C 234.01943,695.53651 386.35886,659.39434 386.35886,659.39434 L 392.05128,634.99833 C 453.85439,706.37915 545.11351,647.91913 548.90843,634.4562 C 552.61298,630.57091 551.98049,620.9932 543.66777,627.40848 C 525.86779,650.99126 498.49002,653.52118 476.17224,654.78618 C 403.52641,651.62376 425.21169,580.87536 435.4219,580.24286 L 515.65758,574.46015 C 568.60591,573.19515 585.14097,545.81745 585.14097,545.81745 L 554.51048,660.4786 L 611.25374,661.4725 C 611.25374,661.4725 625.8913,604.45814 628.5116,594.248 C 643.78173,519.70468 722.7524,534.97474 722.7524,534.97474 C 722.7524,534.97474 732.96261,501.18183 732.96261,497.38691 C 679.47214,484.64677 643.78173,530.54739 643.78173,530.54739 z M 161.64471,631.83591 C 142.12789,638.43186 96.950136,649.36486 89.812054,618.91504 C 86.92066,603.19321 102.64256,582.23073 184.95638,584.67029 C 184.95638,584.67029 181.16146,625.14959 161.64471,631.83591 z M 556.58864,539.9443 C 537.07182,567.05096 480.87069,567.05096 432.34977,571.38802 C 432.34977,571.38802 456.65542,503.80212 527.49418,499.91683 C 527.49418,499.91683 580.80392,505.15749 556.58864,539.9443\"
       style=\"fill:#8a8a8a;fill-rule:nonzero;stroke:none\" />
    <path
       id=\"path7094\"
       class=\"ps02 ps10\"
       d=\"M 643.78173,530.54739 L 650.73908,498.65183 L 598.51361,499.28433 L 591.46589,524.7646 C 583.24355,481.48435 475.53974,478.23148 421.3264,531.17982 C 367.2035,584.03779 389.70201,628.67341 389.70201,628.67341 C 276.30586,658.58111 286.8774,587.83278 287.5099,583.40536 C 305.40032,503.07925 398.37613,532.44482 398.37613,532.44482 C 398.37613,532.44482 411.83913,506.33205 413.73655,501.18183 C 282.45005,471.27414 243.59714,554.0398 240.34435,557.92509 C 247.39206,533.70982 234.65193,520.33718 231.4895,517.80726 C 197.69652,475.70156 82.945074,505.69962 82.945074,505.69962 L 75.987654,536.23974 C 75.987654,536.23974 190.01631,503.07925 191.9138,544.55245 C 192.63667,548.34738 190.64881,561.72001 190.64881,561.72001 L 130.74312,562.98501 C 130.74312,562.98501 57.464802,566.2378 46.622164,603.82571 C 46.622164,603.82571 44.272902,610.24093 44.182535,619.72827 C 44.092167,629.21554 46.712459,638.88362 46.712459,638.88362 C 65.235384,670.14661 97.673003,664.36389 97.673003,664.36389 L 214.86408,661.1111 L 234.65193,585.30279 L 235.28443,586.56779 C 234.01943,695.53651 386.35886,659.39434 386.35886,659.39434 L 392.05128,634.99833 C 453.85439,706.37915 545.11351,647.91913 548.90843,634.4562 C 552.61298,630.57091 551.98049,620.9932 543.66777,627.40848 C 525.86779,650.99126 498.49002,653.52118 476.17224,654.78618 C 403.52641,651.62376 425.21169,580.87536 435.4219,580.24286 L 515.65758,574.46015 C 568.60591,573.19515 585.14097,545.81745 585.14097,545.81745 L 554.51048,660.4786 L 611.25374,661.4725 C 611.25374,661.4725 625.8913,604.45814 628.5116,594.248 C 643.78173,519.70468 722.7524,534.97474 722.7524,534.97474 C 722.7524,534.97474 732.96261,501.18183 732.96261,497.38691 C 679.47214,484.64677 643.78173,530.54739 643.78173,530.54739 z M 161.64471,631.83591 C 142.12789,638.43186 96.950136,649.36486 89.812054,618.91504 C 86.92066,603.19321 102.64256,582.23073 184.95638,584.67029 C 184.95638,584.67029 181.16146,625.14959 161.64471,631.83591 z M 556.58864,539.9443 C 537.07182,567.05096 480.87069,567.05096 432.34977,571.38802 C 432.34977,571.38802 456.65542,503.80212 527.49418,499.91683 C 527.49418,499.91683 580.80392,505.15749 556.58864,539.9443 z \"
       style=\"fill:none;stroke:#8a8a8a;stroke-width:0.42467088;stroke-linecap:butt;stroke-linejoin:miter;stroke-miterlimit:4;stroke-dasharray:none\" />
  </g></svg>`,
  hp: `<svg viewBox=\"0 0 100 100\" style=\"width:min(52px,34%)\" role=\"img\" aria-label=\"HP\"><g
     id=\"g3017\"
     transform=\"matrix(1.25,0,0,-1.25,-67.822513,702.43127)\"><g
       id=\"g3061\"
       style=\"fill:#8a8a8a;fill-opacity:1\"
       transform=\"matrix(1.5180439,0,0,1.5180439,-28.149474,-249.71011)\"><g
         transform=\"translate(106.93201,508.32201)\"
         id=\"g3021\"
         style=\"fill:#8a8a8a;fill-opacity:1\"><path
           id=\"path3023\"
           style=\"fill:#8a8a8a;fill-opacity:1;fill-rule:nonzero;stroke:none\"
           d=\"m 0,0 c 0,14.524 -11.773,26.297 -26.297,26.297 -0.396,0 -0.79,-0.01 -1.182,-0.028 l -5.379,-14.784 4.685,0 c 2.787,0 4.289,-2.146 3.335,-4.767 l -6.635,-18.234 -5.571,10e-4 7.12,19.544 -4.189,0 -7.12,-19.544 -5.573,0 8.372,23 10e-4,0 5.036,13.841 C -44.471,22.228 -52.594,12.063 -52.594,0 c 0,-12.421 8.613,-22.83 20.192,-25.583 l 4.88,13.411 0.004,0 8.609,23.657 10.261,0 c 2.79,0 4.291,-2.146 3.337,-4.767 l -5.83,-16.015 c -0.444,-1.22 -1.869,-2.218 -3.167,-2.218 l -7.396,0 -5.374,-14.77 c 0.259,-0.007 0.52,-0.012 0.781,-0.012 C -11.773,-26.297 0,-14.523 0,0\" /></g><g
         transform=\"translate(96.546997,516.36501)\"
         id=\"g3025\"
         style=\"fill:#8a8a8a;fill-opacity:1\"><path
           id=\"path3027\"
           style=\"fill:#8a8a8a;fill-opacity:1;fill-rule:nonzero;stroke:none\"
           d=\"m 0,0 -4.187,0 -5.864,-16.089 4.187,0 L 0,0\" /></g></g></g></svg>`,
  asus: `<svg viewBox=\"0 0 2373 479\" style=\"width:min(140px,80%)\" role=\"img\" aria-label=\"ASUS\"><path fill=\"#8a8a8a\" d=\" M 679.09 10.75 C 685.69 10.14 692.32 10.28 698.95 10.27 C 831.79 10.26 964.64 10.28 1097.49 10.26 C 1097.53 52.39 1097.48 94.52 1097.51 136.65 C 811.42 136.63 525.34 136.58 239.25 136.59 C 266.88 94.69 294.49 52.77 322.13 10.86 C 403.17 10.87 484.21 10.86 565.26 10.87 C 565.36 43.18 565.07 75.49 565.40 107.79 C 572.66 77.91 591.40 51.13 616.56 33.55 C 634.90 20.60 656.72 12.64 679.09 10.75 Z  M 1755.90 11.22 C 1765.54 9.96 1775.28 10.32 1784.98 10.27 C 1925.48 10.28 2065.98 10.24 2206.47 10.29 C 2206.45 52.41 2206.46 94.53 2206.47 136.65 C 2018.58 136.68 1830.70 136.61 1642.81 136.55 C 1643.35 102.56 1658.16 69.17 1682.88 45.87 C 1702.68 26.90 1728.66 14.47 1755.90 11.22 Z  M 1117.69 10.87 C 1160.02 10.87 1202.35 10.86 1244.68 10.87 C 1244.68 52.78 1244.68 94.69 1244.68 136.60 C 1202.35 136.59 1160.01 136.62 1117.68 136.58 C 1117.69 94.68 1117.67 52.77 1117.69 10.87 Z  M 1514.49 136.60 C 1514.52 94.68 1514.42 52.76 1514.53 10.85 C 1556.84 10.90 1599.16 10.85 1641.47 10.87 C 1641.48 52.78 1641.47 94.68 1641.48 136.59 C 1599.15 136.61 1556.82 136.60 1514.49 136.60 Z  M 2285.53 15.77 C 2303.04 11.80 2322.25 17.43 2335.21 29.76 C 2347.78 42.09 2353.94 60.72 2350.95 78.11 C 2348.24 94.16 2338.38 109.18 2323.84 116.85 C 2307.52 126.13 2286.47 126.07 2270.17 116.78 C 2255.03 108.74 2244.89 92.77 2242.78 75.92 C 2240.89 61.71 2245.18 47.00 2253.73 35.58 C 2261.41 25.35 2273.12 18.53 2285.53 15.77 M 2287.47 24.60 C 2273.28 27.63 2260.65 37.56 2255.20 51.14 C 2246.72 69.71 2253.05 93.48 2269.46 105.54 C 2282.69 115.55 2301.40 117.66 2316.40 110.43 C 2329.84 104.54 2339.37 91.44 2341.89 77.11 C 2344.46 63.11 2339.87 48.14 2330.23 37.74 C 2319.48 26.50 2302.71 21.14 2287.47 24.60 Z  M 2273.09 40.60 C 2284.00 40.90 2295.04 39.82 2305.87 41.56 C 2313.81 42.80 2319.65 51.09 2318.23 58.99 C 2317.17 67.01 2309.49 72.76 2301.67 73.12 C 2306.36 74.87 2309.28 79.10 2312.07 83.00 C 2315.74 88.34 2319.03 93.92 2322.49 99.40 C 2318.61 99.40 2314.75 99.40 2310.90 99.40 C 2306.55 92.08 2302.97 84.14 2297.19 77.79 C 2293.53 73.63 2287.51 74.47 2282.57 74.41 C 2282.56 82.74 2282.58 91.08 2282.56 99.41 C 2279.38 99.40 2276.23 99.40 2273.09 99.40 C 2273.08 79.80 2273.08 60.20 2273.09 40.60 M 2282.57 48.54 C 2282.56 54.47 2282.56 60.40 2282.58 66.33 C 2288.75 66.18 2295.02 66.80 2301.14 65.62 C 2304.51 65.05 2307.64 62.54 2308.21 59.04 C 2309.20 54.75 2306.19 50.23 2301.95 49.29 C 2295.57 48.05 2289.02 48.70 2282.57 48.54 Z  M 1117.68 142.00 C 1160.02 144.16 1202.36 146.31 1244.69 148.55 C 1244.71 200.38 1244.70 252.22 1244.69 304.05 C 1244.41 311.28 1245.40 318.70 1248.87 325.14 C 1255.05 337.32 1268.36 345.40 1282.03 345.19 C 1342.34 345.21 1402.66 345.20 1462.97 345.20 C 1469.71 345.03 1476.50 345.62 1483.20 344.72 C 1495.42 342.88 1506.35 334.43 1511.28 323.11 C 1513.72 317.74 1514.62 311.80 1514.50 305.94 C 1514.49 258.12 1514.51 210.30 1514.49 162.47 C 1556.83 164.59 1599.15 166.81 1641.48 169.00 C 1641.50 225.78 1641.47 282.56 1641.50 339.34 C 1781.67 339.33 1921.85 339.34 2062.03 339.33 C 2067.00 339.33 2072.20 339.71 2076.88 337.63 C 2085.08 334.36 2090.80 325.81 2090.65 316.96 C 2090.66 308.14 2084.85 299.68 2076.61 296.53 C 2072.94 294.95 2068.90 294.95 2065.01 294.72 C 1972.04 288.95 1879.06 283.32 1786.08 277.60 C 1751.05 276.56 1715.96 264.48 1688.84 242.02 C 1666.61 223.62 1650.67 197.60 1645.13 169.21 C 1792.43 176.64 1939.72 184.27 2087.07 190.53 C 2119.08 192.70 2149.92 207.63 2171.71 231.14 C 2189.44 250.04 2201.32 274.37 2205.05 300.02 C 2207.05 312.92 2206.38 326.00 2206.43 339.00 C 2206.09 370.82 2193.18 402.19 2171.28 425.23 C 2147.68 450.47 2113.62 465.60 2079.02 465.72 C 1932.49 465.76 1785.95 465.71 1639.41 465.75 C 1639.33 431.70 1639.49 397.66 1639.33 363.62 C 1633.21 395.59 1614.23 424.84 1587.43 443.34 C 1565.86 458.53 1539.36 466.40 1513.00 465.74 C 1428.32 465.73 1343.64 465.73 1258.97 465.73 C 1246.95 465.66 1234.84 466.23 1222.95 464.13 C 1192.17 459.23 1163.67 442.15 1144.52 417.62 C 1131.74 401.39 1123.05 381.97 1119.54 361.62 C 1113.08 394.81 1092.93 424.98 1064.85 443.79 C 1049.33 454.29 1031.48 461.35 1012.95 464.20 C 1003.40 465.79 993.71 465.82 984.06 465.73 C 800.67 465.73 617.29 465.73 433.90 465.73 C 433.88 362.44 433.89 259.14 433.89 155.85 C 620.26 167.93 806.61 180.23 992.97 192.37 C 1021.55 192.35 1050.14 201.71 1072.76 219.27 C 1094.57 235.98 1110.79 259.98 1117.69 286.61 C 1117.67 238.41 1117.69 190.20 1117.68 142.00 M 565.28 339.34 C 704.84 339.31 844.41 339.35 983.98 339.32 C 994.34 339.46 1003.97 331.35 1005.69 321.15 C 1007.61 311.67 1002.39 301.42 993.70 297.26 C 988.56 294.51 982.58 295.00 976.96 294.51 C 881.63 288.52 786.28 282.69 690.94 276.75 C 663.85 273.36 637.22 263.97 615.02 247.87 C 590.89 230.53 572.49 204.83 565.39 175.84 C 565.11 230.34 565.32 284.84 565.28 339.34 Z  M 22.30 465.72 C 92.93 358.59 163.55 251.45 234.17 144.30 C 282.86 147.05 331.54 149.87 380.23 152.72 C 313.34 257.08 246.35 361.37 179.44 465.72 C 127.06 465.75 74.68 465.74 22.30 465.72 Z\"/></svg>`,
};
const brandLogo = (name) => {
  const b = String(name || '').toLowerCase();
  const key = Object.keys(BRAND_LOGOS).find((k) => b.includes(k));
  return key ? BRAND_LOGOS[key] : `<span class="pos-wordmark">${esc(name)}</span>`;
};

// Text search, category, subcategory and model filters apply together;
// an item with no category (or no subcategory, or no model) only
// matches "All" at that level.
const filterPosItems = (list, query, category, subcategory, model) => {
  const q = (query || '').toLowerCase().trim();
  const words = q.split(/\s+/).filter(Boolean);
  // A sold device never shows on the till: one unit, one serial — once
  // it is sold (stock 0) there is nothing left to sell, so it is hidden
  // here instead of shown as a disabled "Sold" tile. The Inventory page
  // still lists it, and other out-of-stock items still show (their
  // stock can be replenished). Scanning a sold IMEI still reaches add(),
  // which refuses it with a toast.
  // The model filter is one model name, or a list of model names
  // (the item then matches if it fits any of them). The family
  // category does not filter here: its variants are read off the
  // product names, so tiles() narrows the family itself.
  // Search, same rule as the server (lot 55): the whole phrase
  // against name/SKU/barcode/category/serials, OR — with two or
  // more words — every word in the item's name, brand, model, color
  // or storage, so "lcd 15" finds "LCD iPhone 15" at the till too.
  // Category and SKU stay out of the word matching, exactly as
  // server-side, so "temper 15" cannot pull in cases or SKU digits.
  return list.filter((i) => !(i.kind === 'device' && i.stock <= 0) && (!category || (i.category || '').trim() === category) && (!subcategory || (i.subcategory || '').trim() === subcategory) && (!model || (Array.isArray(model) ? itemModels(i).some((m) => model.includes(m)) : itemModels(i).includes(model))) && (!q || `${i.name} ${i.sku} ${i.barcode} ${i.category} ${(i.serials || []).join(' ')}`.toLowerCase().includes(q) || (words.length > 1 && words.every((w) => `${i.name} ${i.brand || ''} ${i.model || ''} ${i.color || ''} ${i.storage || ''}`.toLowerCase().includes(w)))));
};

// Till order for the recharge shelf (owner, 2026-12-30): inside
// Lucky/Chatr the SIM card goes first, then the top-ups from the
// lowest price up. The plain list order is alphabetical by name,
// which put the 100 $ card second and the SIM last — backwards at
// the counter. Every other category keeps the list order untouched.
// 'Recharge' is the pre-rename spelling of the same category.
const RECHARGE_CATS = ['Lucky/Chatr', 'Recharge'];
const posTileOrder = (list, category) => {
  if (!RECHARGE_CATS.includes((category || '').trim())) return list;
  const simRank = (i) => (/^sim\b/i.test((i.name || '').trim()) ? 0 : 1);
  return [...list].sort((a, b) => (simRank(a) - simRank(b)) || (a.price - b.price) || a.name.localeCompare(b.name));
};

// One level at a time (owner, 2026-12-15): the picker shows only the
// level he is choosing at — picking a category hides the category
// cards so the subcategories get the whole view, picking a
// subcategory hides that row so the families do, picking a family
// with variants hides that row for the variants, and picking a
// variant leaves the products alone on screen. Which rows show is a
// pure function of the selections, so the tests can pin it: cats
// until a category is picked, subcats until a subcategory is picked
// (only when the category has any), families until a family is
// picked (only when the subcategory has models), variants until a
// variant is picked (only when the family has several). "All" at a
// level counts as picked — it goes straight to the products, like a
// category with no subcategories, or a family with one variant, does.
// In a flat category (Phones: no family level) the same model row
// shows the full model names instead, and stays until a model is
// picked — the `flat` flag says which of the two the row is.
const navShown = (category, subcategory, family, model, nSubs, nModels, nVariants, flat) => ({
  cats: category === null,
  subcats: category !== null && subcategory === null && nSubs > 0,
  models: !!subcategory && nModels > 0 && (flat ? model === null : family === null),
  variants: !!subcategory && !!family && nVariants > 1 && model === null,
});

// ------------------------------------------------------------------ invoices
async function pageInvoices(el) {
  el.innerHTML = pageTop('Invoices', '<a class="btn primary" href="#/pos">New sale</a>') + `<div class="card"><div class="row"><input class="grow" id="q" placeholder="Search number or customer…">${sel('status', [['', 'All'], 'unpaid', 'partial', 'paid', 'void'], '')}<input type="date" id="from"><input type="date" id="to"></div><div id="res" style="margin-top:10px"></div></div>`;
  const load = async () => {
    const qs = new URLSearchParams({ q: $('#q').value, status: $('[name=status]', el).value, from: $('#from').value, to: $('#to').value, limit: '201' });
    const fetched = await GET('/invoices?' + qs);
    const rows = fetched.slice(0, 200);
    const note = fetched.length > 200 ? '<div class="small muted" style="margin-bottom:8px">Showing the first 200 — search or pick dates to find the rest.</div>' : '';
    $('#res').innerHTML = rows.length ? note + `<div class="table-wrap"><table><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Status</th><th class="right">Total</th><th class="right">Balance</th></tr>${rows.map((i) => `<tr class="click" data-href="#/invoices/${i.id}"><td class="mono">${esc(i.number)}</td><td>${esc(i.customer_name || 'Walk-in')}</td><td>${dt(i.created_at)}</td><td>${statusPill(i.status)}</td><td class="right">${money(i.total)}</td><td class="right">${i.status === 'void' ? '—' : money(i.total - i.paid)}</td></tr>`).join('')}</table></div>` : '<div class="empty">No invoices.</div>';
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
    <div><b>Estimation :</b> ${money(t.estimate)} + tx</div>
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
  // Header layout (Malek, 2026-12-17): Void sits completely on the
  // LEFT, far from the other actions so it is never tapped by mistake,
  // and the far RIGHT ends with an ✕ that closes the invoice view.
  el.innerHTML = `<div class="top"><div class="row">${isRole('manager') && i.status !== 'void' ? '<button class="btn danger" id="void">Void</button>' : ''}<button class="btn sm menu-btn" data-action="menu" aria-label="Menu">☰</button><h1>Invoice <span class="mono">${esc(i.number)}</span> ${statusPill(i.status)}</h1></div><div class="actions"><button class="btn" id="printdoc">Print</button><button class="btn" id="print80">Print 80mm receipt</button>${i.balance > 0 && i.status !== 'void' ? '<button class="btn primary" id="pay">Take payment</button>' : ''}${isRole('manager') && i.status !== 'void' ? '<button class="btn" id="invdate">Change date</button>' : ''}<button class="btn" id="closeinv" aria-label="Close">✕</button></div></div>` + `<div class="card">${doc()}</div>`;
  // After a till sale, printing this invoice sends the till back to
  // the Point of Sale by itself once the print window closes — the
  // browser's afterprint event, no timer — with the fresh cart the
  // completed sale left behind. An invoice reached any other way
  // (an old one reprinted from the list) stays on screen.
  const printAndReturn = (html, cls) => {
    printHTML(html, cls);
    if (!posReturnAfterPrint) return;
    posReturnAfterPrint = false;
    window.addEventListener('afterprint', () => { location.hash = '#/pos'; }, { once: true });
  };
  $('#printdoc').onclick = () => printAndReturn(doc());
  $('#print80').onclick = () => printAndReturn(receipt80(i), 'receipt80');
  if ($('#void')) $('#void').onclick = act(async () => { if (!confirm('Void this invoice? Stock from retail lines is returned.')) return; await POST(`/invoices/${i.id}/void`); pageInvoice(el, id); });
  // The ✕ closes the invoice: back to wherever the cashier came from
  // (the till, right after a sale), or the till directly when there
  // is no history to go back to.
  $('#closeinv').onclick = () => { if (window.history.length > 1) history.back(); else location.hash = '#/pos'; };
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
    const all = (await GET('/items?limit=5000')).filter((i) => i.kind !== 'service');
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
  el.innerHTML = pageTop('Appointments', '<button class="btn primary" id="new">+ Book appointment</button>') + `<div class="grid g2">${days.map((day) => { const list = rows.filter((a) => a.starts_at.slice(0, 10) === day); return `<div class="card"><h3>${new Date(day + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</h3>${list.map((a) => `<div class="note row" style="justify-content:space-between;${a.status === 'done' ? 'opacity:.55' : ''}"><div>${a.status === 'done' ? '<span class="pill ok">done</span> ' : ''}<b>${esc(a.starts_at.slice(11, 16))}</b> ${esc(a.title)} ${a.source === 'ai' ? '<span class="pill brand">AI</span>' : ''}<div class="small muted">${esc(a.customer_name || '')} ${esc(a.customer_phone || '')} ${esc(a.notes)}</div></div><div class="row">${a.ticket_id ? `<a class="mono" href="#/tickets/${a.ticket_id}">${esc(a.ticket_number || '')}</a>` : `<button class="btn sm" data-ct="${a.id}">Create ticket</button>`}<button class="btn sm danger" data-cx="${a.id}">✕</button></div></div>`).join('') || '<div class="muted small">—</div>'}</div>`; }).join('')}</div>`;
  $$('[data-ct]', el).forEach((b) => (b.onclick = act(async () => { const r = await POST('/appointments/' + b.dataset.ct + '/create-ticket'); toast(`Ticket ${r.ticket_number} created`); pageAppointments(el); })));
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
// total split by sale type. Manager and up, like Reports — the owner's numbers.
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
      <p class="small muted">Roles: <b>tech</b> – tickets, customers, POS · <b>manager</b> – plus inventory, purchasing, voids, reports, Daily · <b>admin</b> – plus settings, users, API keys. No per-seat limits.</p></div>`;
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
      ${keys.length ? `<table><tr><th>Name</th><th>Key</th><th>Role</th><th>Last used</th><th></th></tr>${keys.map((k) => `<tr><td>${esc(k.name)}</td><td class="mono">${esc(k.prefix)}…</td><td><select data-krole="${k.id}">${['tech', 'manager', 'admin'].map((r) => `<option value="${r}"${(k.role || 'manager') === r ? ' selected' : ''}>${r}</option>`).join('')}</select></td><td>${k.last_used_at ? dt(k.last_used_at) : 'never'}</td><td class="right"><button class="btn sm danger" data-k="${k.id}">Revoke</button></td></tr>`).join('')}</table>` : '<div class="muted">No keys yet.</div>'}
      <p class="small muted">A key acts with its role — manager by default. Set a key to admin only for an assistant you trust with the whole shop (it opens the admin-only pages, like Phone Orders). The same keys work for the REST API: <span class="mono">Authorization: Bearer orp_…</span> on any <span class="mono">/api/…</span> endpoint.</p></div></div>`;
    $('#nk').onclick = act(async () => { const name = prompt('Name this key (e.g. "Claude", "ChatGPT", "Zapier")', 'Claude'); if (!name) return; const k = await POST('/api-keys', { name }); await pageSettings(el, 'ai'); $('#newkey').innerHTML = `<div class="card p4c" style="margin:10px 0"><b>Copy now — it won't be shown again.</b><div class="code" style="margin-top:6px">MCP URL: ${esc(base)}/mcp/${esc(k.key)}\nKey: ${esc(k.key)}</div><p class="small muted" style="margin:6px 0">Prefer the header form (Authorization: Bearer …) where your AI client supports it — URLs can end up in logs.</p><button class="btn sm" id="cp">Copy MCP URL</button></div>`; $('#cp').onclick = () => navigator.clipboard.writeText(`${base}/mcp/${k.key}`).then(() => toast('Copied')); });
    $$('[data-k]', t).forEach((b) => (b.onclick = act(async () => { if (!confirm('Revoke this key? Connected assistants will stop working.')) return; await DEL('/api-keys/' + b.dataset.k); pageSettings(el, 'ai'); })));
    $$('[data-krole]', t).forEach((s) => (s.onchange = act(async () => { await PUT('/api-keys/' + s.dataset.krole, { role: s.value }); toast('Key role saved'); pageSettings(el, 'ai'); })));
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
