// Business logic shared by the web API and the MCP server.
// Every function takes plain objects and returns plain objects, so both front doors behave identically.
const crypto = require('node:crypto');
const { tx, all, get, run } = require('./db');
const notify = require('./notify');

// Database constraint errors become clear messages instead of "Server error".
function friendlyError(e) {
  if (e instanceof AppError) return e;
  const m = String(e?.message || '');
  if (/UNIQUE constraint failed: items\.sku/i.test(m)) return new AppError('An item with that SKU already exists');
  if (/UNIQUE constraint failed: items\.barcode/i.test(m)) return new AppError('An item with that barcode already exists');
  if (/UNIQUE constraint failed: users\.email/i.test(m)) return new AppError('A user with that email already exists');
  if (/UNIQUE constraint failed/i.test(m)) return new AppError('That record already exists');
  if (/FOREIGN KEY constraint failed/i.test(m)) return new AppError('This refers to a customer, item or record that does not exist');
  if (/NOT NULL constraint failed|CHECK constraint failed|datatype mismatch/i.test(m)) return new AppError('Some required information is missing or invalid');
  return null;
}
class AppError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
const notFound = (what) => new AppError(`${what} not found`, 404);
const money = (n) => Math.round((Number(n) || 0) * 100) / 100;
// Coerce untrusted input to a number (never store text in numeric columns).
const num = (v, def = 0) => { const n = Number(v); return Number.isFinite(n) ? n : def; };
const int = (v, def = 0) => Math.trunc(num(v, def));
const lim = (v, def) => Math.min(Math.max(int(v, def), 1), 5000);
const posQty = (v) => { const n = num(v, 1); if (!(n > 0)) throw new AppError('Quantity must be greater than zero'); return n; };
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const dateOnly = (v) => (v ? String(v).slice(0, 10) : '');
// The shop's local time. Timestamps are stored in UTC; reports and "today" use the shop's time zone.
const tzFormatters = new Map();
function tzOffsetMinutes(tz, d = new Date()) {
  try {
    let f = tzFormatters.get(tz);
    if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); tzFormatters.set(tz, f); }
    const parts = Object.fromEntries(f.formatToParts(d).map((p) => [p.type, p.value]));
    const local = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    return Math.round((local - Math.floor(d.getTime() / 60000) * 60000) / 60000);
  } catch { return 0; }
}
// Offset changes (daylight saving) for the shop's zone, so a sale is counted on the local day it happened, in any season.
const tzRuleCache = new Map();
function tzRules(tz) {
  const year = new Date().getUTCFullYear();
  const key = `${tz}|${year}`;
  if (tzRuleCache.has(key)) return tzRuleCache.get(key);
  const DAY = 864e5, Q = 9e5;
  let t = Date.UTC(2015, 0, 1);
  const end = Date.UTC(year + 2, 0, 1);
  const rules = { first: tzOffsetMinutes(tz, new Date(t)), changes: [] }; // changes: [utcIso, offsetFromThen]
  let prev = rules.first;
  for (; t < end; t += DAY) {
    const o = tzOffsetMinutes(tz, new Date(t + DAY));
    if (o === prev) continue;
    let u = t; // find the exact quarter hour the change happened
    while (u < t + DAY && tzOffsetMinutes(tz, new Date(u)) === prev) u += Q;
    rules.changes.push([new Date(u).toISOString().slice(0, 19).replace('T', ' '), o]);
    prev = o;
  }
  tzRuleCache.set(key, rules);
  return rules;
}
// SQL expression for the shop-local calendar day of a UTC timestamp column (all values are generated here, safe to inline).
function localDay(col) {
  const { first, changes } = tzRules(getSettings().timezone);
  if (!changes.length) return `date(${col}, '${first} minutes')`;
  let expr = 'CASE';
  let cur = first;
  for (const [at, o] of changes) { expr += ` WHEN datetime(${col}) < '${at}' THEN '${cur} minutes'`; cur = o; }
  return `date(${col}, ${expr} ELSE '${cur} minutes' END)`;
}
const localToday = () => new Date(Date.now() + tzOffsetMinutes(getSettings().timezone) * 60000).toISOString().slice(0, 10);
const now = () => new Date().toISOString();
const isManager = (actor) => ['manager', 'admin'].includes(actor?.role);
// Invoice dates: a sale redone after midnight (void + reissue) would land
// on the wrong day in the daily reports, which count revenue by invoice
// date and money received by payment date. A manager may therefore set
// an invoice's date to a past shop-local day; invoice and its payments
// move together so both totals land on that day.
function validateInvoiceDate(date, actor) {
  const d = dateOnly(date);
  if (!isDate(d)) throw new AppError('date must be YYYY-MM-DD');
  const [y, m, day] = d.split('-').map(Number);
  const rt = new Date(Date.UTC(y, m - 1, day));
  if (rt.getUTCFullYear() !== y || rt.getUTCMonth() !== m - 1 || rt.getUTCDate() !== day) throw new AppError('date is not a real calendar date');
  if (d > localToday()) throw new AppError('Invoice date cannot be in the future');
  if (d !== localToday() && !isManager(actor)) throw new AppError('Only a manager can set an invoice date other than today', 403);
  return d;
}
// UTC timestamp ('YYYY-MM-DD HH:MM:SS', like CURRENT_TIMESTAMP) for the
// current shop-local time of day on the given shop-local date.
function timestampForLocalDate(d) {
  const tz = getSettings().timezone;
  const localNow = new Date(Date.now() + tzOffsetMinutes(tz) * 60000);
  const [y, m, day] = d.split('-').map(Number);
  const offset = tzOffsetMinutes(tz, new Date(Date.UTC(y, m - 1, day, 12)));
  const utc = Date.UTC(y, m - 1, day, localNow.getUTCHours(), localNow.getUTCMinutes(), localNow.getUTCSeconds()) - offset * 60000;
  return new Date(utc).toISOString().slice(0, 19).replace('T', ' ');
}
const parseTs = (ts) => Date.parse(String(ts).includes('T') ? ts : String(ts).replace(' ', 'T') + 'Z');
function localDayOfTs(ts) {
  const t = parseTs(ts);
  return new Date(t + tzOffsetMinutes(getSettings().timezone, new Date(t)) * 60000).toISOString().slice(0, 10);
}
const shiftTsDays = (ts, days) => new Date(parseTs(ts) + days * 864e5).toISOString().slice(0, 19).replace('T', ' ');

// ---------------------------------------------------------------- settings
const DEFAULT_SETTINGS = {
  store_name: 'My Repair Shop',
  store_phone: '',
  store_email: '',
  store_address: '',
  store_hours: 'Mon–Sat 10:00–19:00',
  currency: 'USD',
  timezone: 'America/Chicago',
  tax_rate: 8.25, // legacy single rate: only used when both tax1_rate and tax2_rate are 0
  tax1_name: 'TPS',
  tax1_rate: 5,
  tax1_number: '', // TPS registration number, shown on invoices/receipts when set
  tax2_name: 'TVQ',
  tax2_rate: 9.975,
  tax2_number: '', // TVQ registration number, shown on invoices/receipts when set
  ticket_prefix: 'T-',
  invoice_prefix: 'INV-',
  po_prefix: 'PO-',
  default_warranty_days: 90,
  diagnostic_fee: 30,
  ticket_statuses: [
    'New', 'Diagnosing', 'Waiting for approval', 'Waiting for parts',
    'In repair', 'Ready for pickup', 'Completed', 'Cancelled',
  ],
  closed_statuses: ['Completed', 'Cancelled'],
  notify_statuses: ['Waiting for approval', 'Waiting for parts', 'Ready for pickup'],
  checklist: ['Powers on', 'Screen / touch', 'Cameras', 'Speakers / mic', 'Charging port', 'Buttons', 'Face ID / Touch ID', 'Wi‑Fi / cellular', 'Water damage indicator'],
  terms: 'We are not responsible for data loss. Devices not collected within 60 days may be recycled. Repairs carry a warranty on parts and labor for the stated period; physical or liquid damage voids warranty.',
  public_url: '',
  p4c_enabled: false, // off in the CellTop fork (owner decision, 2026-12-21): no Parts4Cells defaults, links or cards
  // The utm_* tag only names the source of the visit (OpenRepairPOS). It carries nothing about the shop.
  p4c_search_url: 'https://parts4cells.com/catalogsearch/result/?q={query}&utm_source=openrepairpos&utm_medium=referral&utm_campaign=app_parts_links',
  p4c_account_email: '',
  repair_types: ['Screen replacement', 'Battery replacement', 'Charging port', 'Back glass', 'Camera', 'Water damage', 'Diagnostics', 'Data recovery', 'Software', 'Other'],
  ticket_custom_fields: [],      // extra fields on every ticket, e.g. ["VIN", "Mileage", "Color"]
  commission_basis: 'profit',    // 'profit' (revenue − parts cost) or 'revenue' (before tax)
  webhooks: [],                  // [{ url, events: ['*'] | ['ticket.created', ...] }]
};
const WEBHOOK_EVENTS = ['ticket.created', 'ticket.status_changed', 'ticket.deposit', 'invoice.created', 'invoice.paid', 'invoice.voided', 'customer.created', 'appointment.booked', 'stock.low'];

// Fire webhooks for an event. Never blocks or fails the action that caused it.
function emit(event, data) {
  const hooks = (getSettings().webhooks || []).filter((h) => h?.url && (event === 'test' || !h.events?.length || h.events.includes('*') || h.events.includes(event)));
  for (const h of hooks) notify.webhook(h.url, { event, at: now(), data });
}

// Settings shops cannot change from the settings screen: the
// Parts4Cells switch stays whatever the default above says (off in
// this fork), so it cannot be flipped back on by accident.
const FIXED_SETTINGS = ['p4c_enabled', 'p4c_search_url'];
function getSettings() {
  const s = { ...DEFAULT_SETTINGS };
  for (const r of all('SELECT key, value FROM settings')) {
    if (FIXED_SETTINGS.includes(r.key)) continue;
    try { s[r.key] = JSON.parse(r.value); } catch { s[r.key] = r.value; }
  }
  return s;
}
function updateSettings(patch) {
  if ('webhooks' in patch) {
    if (!Array.isArray(patch.webhooks)) throw new AppError('webhooks must be a list');
    patch.webhooks = patch.webhooks.filter((h) => h && h.url).map((h) => {
      if (!/^https:\/\//i.test(h.url)) throw new AppError(`Webhook URL must start with https:// (${h.url})`);
      const events = (h.events || ['*']).filter((e) => e === '*' || WEBHOOK_EVENTS.includes(e));
      return { url: String(h.url).trim(), events: events.length ? events : ['*'] };
    });
  }
  if ('commission_basis' in patch && !['profit', 'revenue'].includes(patch.commission_basis)) throw new AppError('commission_basis must be profit or revenue');
  const LISTS = ['ticket_statuses', 'closed_statuses', 'notify_statuses', 'checklist', 'repair_types', 'ticket_custom_fields'];
  for (const k of LISTS) {
    if (!(k in patch)) continue;
    if (!Array.isArray(patch[k])) throw new AppError(`${k} must be a list`);
    patch[k] = [...new Set(patch[k].map((x) => String(x).trim()).filter(Boolean))];
  }
  const cur = getSettings();
  const statuses = patch.ticket_statuses || cur.ticket_statuses;
  if (!statuses.length) throw new AppError('You need at least one ticket status');
  for (const k of ['closed_statuses', 'notify_statuses']) {
    const bad = (patch[k] || cur[k]).filter((x) => !statuses.includes(x));
    if (bad.length && k in patch) throw new AppError(`${k} contains unknown statuses: ${bad.join(', ')}`);
    if (bad.length) patch[k] = cur[k].filter((x) => statuses.includes(x));
  }
  for (const k of ['tax_rate', 'tax1_rate', 'tax2_rate', 'default_warranty_days', 'diagnostic_fee']) if (k in patch) { patch[k] = num(patch[k]); if (patch[k] < 0) throw new AppError(`${k} cannot be negative`); }
  for (const k of ['tax1_name', 'tax2_name', 'tax1_number', 'tax2_number']) if (k in patch) { patch[k] = String(patch[k] ?? '').trim().slice(0, 40); }
  if ('timezone' in patch) { try { new Intl.DateTimeFormat('en-US', { timeZone: patch.timezone }); } catch { throw new AppError('Unknown time zone'); } }
  if ('currency' in patch) { patch.currency = String(patch.currency).trim().toUpperCase(); if (!/^[A-Z]{3}$/.test(patch.currency)) throw new AppError('Currency must be a 3-letter code like USD'); }
  if ('public_url' in patch && patch.public_url && !/^https?:\/\/[^\s"'<>]+$/i.test(patch.public_url)) throw new AppError('Public URL must start with https://');
  tx(() => {
    for (const [k, v] of Object.entries(patch)) {
      if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, k) || FIXED_SETTINGS.includes(k)) continue;
      run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, JSON.stringify(v));
    }
  });
  return getSettings();
}

// The shop's sales taxes: each one applies to the same pre-tax subtotal
// (e.g. Quebec TPS 5% + TVQ 9.975% — the TVQ is NOT charged on the TPS).
// A rate of 0 disables that tax; with both at 0 the legacy single tax_rate
// applies, so a shop that never touched the new settings keeps its old tax.
function getTaxes(s = getSettings()) {
  const list = [
    { name: String(s.tax1_name || '').trim() || 'Tax', rate: num(s.tax1_rate) },
    { name: String(s.tax2_name || '').trim() || 'Tax', rate: num(s.tax2_rate) },
  ].filter((t) => t.rate > 0);
  if (list.length) return list;
  const legacy = num(s.tax_rate);
  return legacy > 0 ? [{ name: 'Tax', rate: legacy }] : [];
}

function nextNumber(table, prefix) {
  const r = get(`SELECT COUNT(*) AS c FROM ${table}`);
  let n = r.c + 1001;
  while (get(`SELECT 1 FROM ${table} WHERE number = ?`, prefix + n)) n++;
  return prefix + n;
}

function audit(actor, action, detail = '') {
  run('INSERT INTO audit_log (actor, action, detail) VALUES (?, ?, ?)', actor || 'system', action, typeof detail === 'string' ? detail : JSON.stringify(detail));
}

// ---------------------------------------------------------------- customers
function searchCustomers({ q = '', limit = 50 } = {}) {
  const like = `%${q.trim()}%`;
  const digits = q.replace(/\D/g, '');
  return all(
    `SELECT c.*, (SELECT COUNT(*) FROM tickets t WHERE t.customer_id = c.id) AS ticket_count
     FROM customers c
     WHERE ? = '' OR (c.first_name || ' ' || c.last_name) LIKE ? OR c.email LIKE ? OR c.company LIKE ?
        OR (? <> '' AND replace(replace(replace(replace(c.phone,'-',''),' ',''),'(',''),')','') LIKE ?)
     ORDER BY c.id DESC LIMIT ?`,
    q.trim(), like, like, like, digits, `%${digits}%`, lim(limit, 50),
  );
}
function getCustomer(id) {
  const c = get('SELECT * FROM customers WHERE id = ?', id);
  if (!c) throw notFound('Customer');
  c.tickets = all('SELECT id, number, status, brand, model, issue, created_at FROM tickets WHERE customer_id = ? ORDER BY id DESC', id);
  c.invoices = all('SELECT id, number, status, total, paid, created_at FROM invoices WHERE customer_id = ? ORDER BY id DESC', id);
  return c;
}
function saveCustomer(data, id = null) {
  const f = ['first_name', 'last_name', 'phone', 'email', 'company', 'address', 'notes'];
  if (!id && !data.first_name) throw new AppError('first_name is required');
  if (id) {
    if (!get('SELECT 1 FROM customers WHERE id = ?', id)) throw notFound('Customer');
    const sets = f.filter((k) => k in data);
    if (sets.length) run(`UPDATE customers SET ${sets.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...sets.map((k) => String(data[k] ?? '')), id);
    return getCustomer(id);
  }
  const r = run(`INSERT INTO customers (${f.join(',')}) VALUES (${f.map(() => '?').join(',')})`, ...f.map((k) => String(data[k] ?? '')));
  const c = getCustomer(Number(r.lastInsertRowid));
  emit('customer.created', { id: c.id, first_name: c.first_name, last_name: c.last_name, phone: c.phone, email: c.email });
  return c;
}

// ---------------------------------------------------------------- inventory
function searchItems({ q = '', kind = '', category = '', supplier = '', low = false, limit = 200 } = {}) {
  const like = `%${q.trim()}%`;
  // Word-by-word matching (Malek, 2026-12-17): with two or more words,
  // an item also matches when EVERY word appears somewhere in its
  // descriptive fields (name, brand, model, color, storage), in any
  // order, partial words included — "lcd 15" finds "Écran LCD iPhone
  // 15", "temper 15" finds the 15's Tempered Glass. Category and SKU
  // stay out of the word matching on purpose: "temper" must not pull
  // in every Case/Temper case, nor "15" an item whose random SKU
  // contains those digits. The whole-phrase match below is untouched,
  // so full SKUs, barcodes and serials keep working as before.
  const tokens = q.trim().split(/\s+/).filter(Boolean);
  const tokenFields = ['name', 'brand', 'model', 'color', 'storage'];
  const tokenClause = tokens.length > 1
    ? ' OR (' + tokens.map(() => '(' + tokenFields.map((f) => `${f} LIKE ?`).join(' OR ') + ')').join(' AND ') + ')'
    : '';
  const tokenParams = tokens.length > 1 ? tokens.flatMap((t) => tokenFields.map(() => `%${t}%`)) : [];
  // Category filter: exact match on the trimmed free-text category, like
  // the kind filter. The list is grouped by category (empty category
  // first), alphabetical by name inside each group — the Inventory tab
  // renders a header row per group, so the list reads category by
  // category instead of one long alphabetical list.
  const cat = String(category || '').trim();
  // Supplier filter: same exact match on the free-text supplier, so the
  // shop can list one supplier's low stock and place that order.
  const sup = String(supplier || '').trim();
  // Low stock excludes services (nothing to reorder), devices (each
  // one is unique by IMEI — a sold device is gone, not low stock, and
  // can never be reordered) and items flagged no_low_stock_alert (the
  // shop will not reorder them, so alerting is pure noise). This one
  // query feeds the dashboard card, the Inventory "Low stock only"
  // filter (with the supplier filter), the reorder list/report and
  // the MCP low-stock tools, so the opt-out applies to all of them.
  const rows = all(
    `SELECT * FROM items WHERE active = 1
       AND (? = '' OR name LIKE ? OR sku LIKE ? OR barcode = ? OR category LIKE ? OR supplier_sku LIKE ?
            OR brand LIKE ? OR model LIKE ? OR color LIKE ? OR storage LIKE ?
            OR EXISTS (SELECT 1 FROM serials s WHERE s.item_id = items.id AND s.serial LIKE ?)${tokenClause})
       AND (? = '' OR kind = ?)
       AND (? = '' OR TRIM(category) = ?)
       AND (? = '' OR TRIM(supplier) = ?)
       AND (? = 0 OR (kind NOT IN ('service', 'device') AND no_low_stock_alert = 0 AND stock <= min_stock))
     ORDER BY category, name LIMIT ?`,
    q.trim(), like, like, q.trim(), like, like, like, like, like, like, like, ...tokenParams, kind, kind, cat, cat, sup, sup, low ? 1 : 0, lim(limit, 200),
  );
  // Serials ride with the list so the till can find a device by IMEI:
  // scanning types the serial into the search box, and the lookup runs
  // against this list — exactly like a barcode today. Devices are few,
  // so one extra query for the whole list is cheap.
  // The serials lookup is chunked: one IN (...) per 50 ids. A single
  // list-wide IN breaks once the shop holds just over a hundred items —
  // Cloudflare's SQLite caps bound variables well below the list size,
  // and the whole GET /items (till + Inventory) 500s. Chunking keeps
  // every statement small no matter how large the catalogue grows.
  if (rows.length) {
    const byId = {};
    for (let i = 0; i < rows.length; i += 50) {
      const chunk = rows.slice(i, i + 50);
      all(`SELECT item_id, serial FROM serials WHERE item_id IN (${chunk.map(() => '?').join(',')})`, ...chunk.map((r) => r.id))
        .forEach((s) => (byId[s.item_id] = byId[s.item_id] || []).push(s.serial));
    }
    rows.forEach((r) => { if (byId[r.id]) r.serials = byId[r.id]; });
  }
  return rows;
}
function getItem(id) {
  const i = get('SELECT * FROM items WHERE id = ?', id);
  if (!i) throw notFound('Item');
  i.moves = all(`SELECT sm.*, inv.id AS invoice_id, tk.id AS ticket_id FROM stock_moves sm
    LEFT JOIN invoices inv ON inv.number = sm.ref AND sm.reason IN ('Sale', 'Void')
    LEFT JOIN tickets tk ON tk.number = sm.ref AND sm.reason = 'Used in repair'
    WHERE sm.item_id = ? ORDER BY sm.id DESC LIMIT 50`, id);
  i.serials = all("SELECT * FROM serials WHERE item_id = ? ORDER BY id DESC LIMIT 200", id);
  // Refurb detail: the parts put into this unit for resale. Their
  // cost is already inside i.cost; parts_total splits it back out
  // so the fiche can show purchase + parts = total cost.
  i.attached_parts = attachedPartsFor({ item_id: id });
  i.parts_total = attachedPartsTotal(i.attached_parts);
  i.phone_order_id = get('SELECT id FROM phone_orders WHERE item_id = ?', id)?.id || null;
  return i;
}
// Unique devices: one unit, one serial. Grade is A (excellent), B (good)
// or C (acceptable); battery is a 0–100 % health reading, empty when the
// device has nothing to report (e.g. a desktop computer).
function checkDeviceFields(data) {
  if (data.grade !== undefined && data.grade !== null && String(data.grade) !== '' && !['A', 'B', 'C'].includes(String(data.grade).toUpperCase())) throw new AppError('Grade must be A, B or C');
  if (data.battery_pct !== undefined && data.battery_pct !== null && data.battery_pct !== '') {
    const b = Number(data.battery_pct);
    if (!Number.isFinite(b) || b < 0 || b > 100) throw new AppError('Battery must be between 0 and 100');
  }
}
function serialTaken(serial) {
  return !!get('SELECT 1 FROM serials WHERE serial = ?', String(serial).trim());
}
function deviceName(data) {
  const base = [String(data.brand || '').trim(), String(data.model || '').trim()].filter(Boolean).join(' ');
  const extra = [String(data.storage || '').trim(), String(data.color || '').trim()].filter(Boolean).join(' · ');
  return extra ? `${base} · ${extra}` : base;
}
function saveItem(data, id = null, actor, opts = {}) {
  const f = ['sku', 'name', 'category', 'subcategory', 'model', 'brand', 'battery_pct', 'grade', 'color', 'storage', 'kind', 'cost', 'price', 'min_stock', 'no_low_stock_alert', 'on_order', 'supplier', 'supplier_sku', 'barcode', 'taxable'];
  const val = (k) => {
    if (['cost', 'price', 'min_stock'].includes(k)) return Number(data[k]) || 0;
    if (k === 'taxable') return (data[k] === false || data[k] === 0 ? 0 : 1);
    // Boolean-ish, but default off (unlike taxable): the editor checkbox
    // sends true/false, the API may send 1/0, and a CSV import sends the
    // strings '1'/'true'/'yes'. Anything else means alert as usual.
    if (k === 'no_low_stock_alert' || k === 'on_order') return (data[k] === true || data[k] === 1 || ['1', 'true', 'yes'].includes(String(data[k]).trim().toLowerCase()) ? 1 : 0);
    if (k === 'sku') return (data[k] ? String(data[k]) : null);
    if (k === 'battery_pct') return (data[k] === '' || data[k] == null ? null : Math.round(Number(data[k]) || 0));
    if (k === 'grade') return String(data[k] || '').toUpperCase();
    // Filing fields are stored trimmed (the model as a clean comma
    // list) — whitespace only, never a spelling change.
    if (['category', 'subcategory', 'supplier'].includes(k)) return String(data[k] ?? '').trim();
    if (k === 'model') return String(data[k] ?? '').split(',').map((t) => t.trim()).filter(Boolean).join(',');
    return String(data[k] ?? '');
  };
  // No spelling guard (removed 2026-12-21, owner): the item form's
  // Category, Subcategory, Supplier and Models are closed dropdowns
  // now, so values are picked, not typed, and the server stores what
  // it is sent. The old case-canonicalization only got in the way —
  // it froze the messiest existing spelling in place and blocked
  // deliberate cleanups of the supplier list.
  return tx(() => {
    if (id) {
      if (!get('SELECT 1 FROM items WHERE id = ?', id)) throw notFound('Item');
      const sets = f.filter((k) => k in data);
      if (sets.length) run(`UPDATE items SET ${sets.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...sets.map(val), id);
      const after = getItem(id);
      if (after.kind === 'device') {
        checkDeviceFields(data);
        if (!after.brand || !after.model) throw new AppError('A device needs a brand and a model');
        if (!get('SELECT 1 FROM serials WHERE item_id = ?', id)) throw new AppError('A device needs a serial number');
      }
      return after;
    }
    if (data.kind === 'device') {
      checkDeviceFields(data);
      if (!String(data.brand || '').trim() || !String(data.model || '').trim()) throw new AppError('A device needs a brand and a model');
      if (!['A', 'B', 'C'].includes(String(data.grade || '').toUpperCase())) throw new AppError('Grade must be A, B or C');
      const serial = String(data.serial || '').trim();
      if (!serial) throw new AppError('Serial / IMEI is required for a device');
      if (serialTaken(serial)) throw new AppError('Serial already exists');
      if (!data.name) data.name = deviceName(data);
      if (!data.category) data.category = 'Phones';
      if (!data.subcategory) data.subcategory = String(data.brand).trim();
      data.min_stock = 0;
    }
    if (!data.name) throw new AppError('name is required');
    if (!data.kind) data.kind = 'part';
    if (!data.sku) data.sku = 'SKU' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase();
    // Merged categories (owner, 2026-12-15): 'Cases' and 'Tempered Glass'
    // became the single 'Case/Temper'. An item created under either old
    // name is filed under the merged one, so the split categories can
    // never grow back from a typed value. Creation only.
    const CATEGORY_ALIASES = { cases: 'Case/Temper', 'tempered glass': 'Case/Temper' };
    if ('category' in data) {
      data.category = CATEGORY_ALIASES[String(data.category || '').trim().toLowerCase()] || data.category;
    }
    const r = run(`INSERT INTO items (${f.join(',')}) VALUES (${f.map(() => '?').join(',')})`, ...f.map(val));
    const newId = Number(r.lastInsertRowid);
    if (data.kind === 'device') {
      // One unit, one serial: stock is 1 by construction, and the serial
      // is the thing that can only sell once (see takeSerial). A device
      // created for a reception (opts.deferStock, set by the service
      // layer only — never from client input) is the one exception: it
      // waits at stock 0 with no move, because recording the reception
      // is its stock-in — a single 'Received' move under the invoice
      // ref at the received cost, instead of an opening-stock move
      // that would double the unit and lose the cost.
      if (!opts.deferStock) adjustStock({ item_id: newId, qty: 1, reason: 'Opening stock' }, actor);
      run('INSERT INTO serials (item_id, serial) VALUES (?, ?)', newId, String(data.serial).trim());
    } else if (Number(data.stock)) adjustStock({ item_id: newId, qty: Number(data.stock), reason: 'Opening stock' }, actor);
    return getItem(newId);
  });
}
function deleteItem(id) {
  run('UPDATE items SET active = 0 WHERE id = ?', id);
  return { ok: true };
}
// Models the shop adds itself from the item form, next to the built-in
// catalog (owner, 2026-12-21): the catalog cannot know next year's
// phones, so a model typed once is kept per brand and offered from
// then on. Saving the same model twice — in any case — returns the
// row already there instead of doubling it.
function listCustomModels() {
  return all('SELECT * FROM custom_models ORDER BY brand COLLATE NOCASE, name COLLATE NOCASE');
}
function saveCustomModel({ brand, name } = {}) {
  const b = String(brand || '').trim();
  const n = String(name || '').trim();
  if (!b) throw new AppError('brand is required');
  if (!n) throw new AppError('name is required');
  const hit = all('SELECT * FROM custom_models WHERE LOWER(brand) = LOWER(?)', b)
    .find((r) => String(r.name || '').trim().toLowerCase() === n.toLowerCase());
  if (hit) return hit;
  const r = run('INSERT INTO custom_models (brand, name) VALUES (?, ?)', b, n);
  return get('SELECT * FROM custom_models WHERE id = ?', Number(r.lastInsertRowid));
}
function adjustStock({ item_id, qty, reason = 'Adjustment', ref = '', cost = null }, actor) {
  qty = num(qty, NaN);
  if (!Number.isFinite(qty) || qty === 0) throw new AppError('Quantity must be a non-zero number');
  const item = get('SELECT * FROM items WHERE id = ?', item_id);
  if (!item) throw notFound('Item');
  if (item.kind === 'service') return item;
  // A receipt can carry the unit cost the line was bought at; it is
  // stored on the move so the supplier order can be rebuilt later.
  // Anything else (adjustments, counts, sales) leaves it NULL.
  const moveCost = cost === null || cost === undefined ? null : (Number.isFinite(num(cost, NaN)) && num(cost) > 0 ? money(num(cost)) : null);
  run('UPDATE items SET stock = stock + ? WHERE id = ?', qty, item_id);
  run('INSERT INTO stock_moves (item_id, qty, reason, ref, user_id, cost) VALUES (?, ?, ?, ?, ?, ?)', item_id, qty, reason, ref, actor?.id || null, moveCost);
  const after = get('SELECT * FROM items WHERE id = ?', item_id);
  // Stock back above the alert level ends the order cycle: the "on
  // order" flag clears itself, whichever path received the stock
  // (manual adjustment, supplier order import, stock count, a voided
  // sale putting units back). The next time the item runs low it
  // starts as not ordered again.
  if (after.on_order && after.stock > after.min_stock) {
    run('UPDATE items SET on_order = 0 WHERE id = ?', item_id);
    after.on_order = 0;
  }
  // Devices never alert: each one is unique (its own IMEI), so a sold
  // device can never be reordered — it is not low stock, it is gone.
  // Neither do items the shop flagged "don't alert when low".
  if (qty < 0 && item.kind !== 'device' && !item.no_low_stock_alert && item.stock > item.min_stock && after.stock <= after.min_stock) emit('stock.low', { id: after.id, name: after.name, sku: after.sku, supplier_sku: after.supplier_sku, stock: after.stock, min_stock: after.min_stock });
  return after;
}
// The Low stock list's order toggle: the shop marks a low item as
// ordered so nobody orders it a second time while it ships. Only the
// flag changes here — stock moves stay in adjustStock.
function setItemOnOrder({ item_id, on_order } = {}, actor) {
  const item = get('SELECT * FROM items WHERE id = ?', item_id);
  if (!item) throw notFound('Item');
  const on = (on_order === true || on_order === 1 || ['1', 'true', 'yes'].includes(String(on_order).trim().toLowerCase())) ? 1 : 0;
  run('UPDATE items SET on_order = ? WHERE id = ?', on, item.id);
  return get('SELECT * FROM items WHERE id = ?', item.id);
}
// CSV import: all rows or none, with the failing row named.
function importItems(items, actor) {
  if (!Array.isArray(items)) throw new AppError('items must be a list');
  return tx(() => items.map((it, i) => {
    try { return saveItem(it, null, actor); } catch (e) { const f = friendlyError(e); if (!f) throw e; throw new AppError(`Row ${i + 1}: ${f.message}. Nothing was imported.`); }
  }));
}
// The unit cost a parsed order line carries, when it carries one: the PDF
// parsers fill unit_price; the supplier order CSV has no cost column, so
// its lines leave this empty and nothing is invented for them.
function lineCost(line) {
  const c = num(line.unit_price ?? line.cost, NaN);
  return Number.isFinite(c) && c > 0 ? money(c) : null;
}
// The new MobileSentrix order page prints the line's fulfillment status
// and the shipment weight inside the product description cell, and the
// PDF text layer glues them onto the product name ("... (Black) Order
// fulfilled 0.30 lbs"). They are not part of the product name, so a name
// on its way into "Items to create" is stripped of them here — the one
// place pending names are written. A name that is already clean comes
// out untouched; if stripping would leave nothing, the original is
// kept: a waiting row with an ugly name beats one with no name at all.
// Grams need care: a bare "150 g" is a weight, but "5G" is a product
// feature, so grams only strip with a space before the unit or a
// decimal number attached to it.
function cleanPendingName(name) {
  const original = String(name || '').replace(/\s+/g, ' ').trim();
  if (!original) return original;
  const s = original
    .replace(/\border\s+fulfilled\b/gi, ' ')
    .replace(/\bfulfilled\b/gi, ' ')
    .replace(/\bweight\s*[:\-]?\s*\d+(?:[.,]\d+)?\s*(?:lbs?|oz|kg|g)\b/gi, ' ')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:lbs?|oz|kg)\b/gi, ' ')
    .replace(/\b\d+(?:[.,]\d+)?\s+g\b/g, ' ')
    .replace(/\b\d+[.,]\d+\s*g\b/g, ' ')
    .replace(/\(\s*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s*([\-–—,;|])\s*([\-–—,;|])\s*/g, ' $1 ')
    .replace(/^[\s\-–—,;|:]+/, '')
    .replace(/[\s\-–—,;|:]+$/, '')
    .trim();
  return s || original;
}
// A skipped order line waits in pending_items ("Items to create"), one row
// per supplier + supplier SKU: the same new product named by a later order
// refreshes the row (name, order ref, quantity, cost when known) instead
// of piling up a duplicate waiting row.
function rememberPendingItem({ supplier, ref, name, sku, qty, cost }) {
  const clean = cleanPendingName(name);
  const ex = get('SELECT * FROM pending_items WHERE supplier = ? AND sku = ?', supplier, sku);
  if (ex) {
    run('UPDATE pending_items SET name = ?, ref = ?, qty = ?, cost = COALESCE(?, cost), updated_at = CURRENT_TIMESTAMP WHERE id = ?', clean, ref, qty, cost, ex.id);
    return get('SELECT * FROM pending_items WHERE id = ?', ex.id);
  }
  const r = run('INSERT INTO pending_items (supplier, ref, name, sku, qty, cost) VALUES (?, ?, ?, ?, ?, ?)', supplier, ref, clean, sku, qty, cost);
  return get('SELECT * FROM pending_items WHERE id = ?', Number(r.lastInsertRowid));
}
function listPendingItems() {
  const rows = all('SELECT * FROM pending_items ORDER BY updated_at DESC, id DESC');
  // Rows stored before the name cleanup existed still carry the glued-on
  // status/weight text: repair their names in place (names only) the
  // first time the list is read, so the waiting list and the pre-filled
  // creation form show the product name alone.
  for (const row of rows) {
    const clean = cleanPendingName(row.name);
    if (clean !== row.name) { run('UPDATE pending_items SET name = ? WHERE id = ?', clean, row.id); row.name = clean; }
  }
  return rows;
}
function dismissPendingItem(id) {
  if (!get('SELECT 1 FROM pending_items WHERE id = ?', id)) throw notFound('Pending item');
  run('DELETE FROM pending_items WHERE id = ?', id);
  return { ok: true };
}
// Creating the product a supplier order named, from the waiting list: the
// item is saved like any other, then the quantity that order brought in
// is received under the order's own ref — the receipt the import could
// not do at the time — and the waiting row goes away. Cancelling the
// creation form never reaches here, so the row simply stays. Devices and
// services take no received stock (a device is one serialized unit, a
// service has no stock), so for those kinds the row just clears.
function createItemFromPending(data, actor) {
  const { pending_id, ...fields } = data || {};
  return tx(() => {
    const p = get('SELECT * FROM pending_items WHERE id = ?', pending_id);
    if (!p) throw notFound('Pending item');
    // The order's SKU is the code on the product's box: when the creation
    // form leaves the item's own SKU blank, it takes the pending row's
    // SKU (which also stays as the supplier SKU).
    if (!String(fields.sku || '').trim() && p.sku) fields.sku = String(p.sku).trim();
    const created = saveItem(fields, null, actor);
    let stockAfter = null;
    if (created.kind !== 'device' && created.kind !== 'service' && p.qty > 0) {
      stockAfter = adjustStock({ item_id: created.id, qty: p.qty, reason: 'Received', ref: p.ref, cost: p.cost }, actor).stock;
    }
    run('DELETE FROM pending_items WHERE id = ?', p.id);
    // Re-read: the saved item predates the receipt, so its stock is stale.
    return { item: getItem(created.id), received_qty: stockAfter === null ? 0 : p.qty, stock_after: stockAfter, order_ref: p.ref };
  });
}
// Supplier order import (e.g. a MobileSentrix order PDF or an MK Mobile
// invoice PDF): match each line to a product already in the inventory by
// supplier SKU and add the received quantity to its stock. New products are
// NOT created — they are listed as skipped so the shop creates them by hand
// first, and each skipped line waits in "Items to create" (pending_items)
// until it does. Cost and price are never changed by a receipt.
function importSupplierOrder({ order_number = '', supplier = '', lines } = {}, actor) {
  if (!Array.isArray(lines)) throw new AppError('lines must be a list');
  const n = String(order_number || '').trim();
  const tag = supplier === 'mk-mobile' ? 'MK' : 'MS';
  const ref = n ? `${tag}-${n}` : (supplier === 'mk-mobile' ? 'MK Mobile invoice' : 'MobileSentrix order');
  return tx(() => {
    // Double-receipt guard: a numbered order that already put stock in must
    // never be received twice (2026-12-15: order MS-401714141 was imported
    // twice a minute apart because the result screen left the Import button
    // live). Skipped lines leave no stock move, so an order whose lines were
    // all skipped can still be imported again once the products exist.
    if (n) {
      const prior = get(`SELECT COUNT(*) AS lines_received, MIN(created_at) AS first_received FROM stock_moves WHERE reason = 'Received' AND ref = ?`, ref);
      if (prior && prior.lines_received > 0) {
        throw new AppError(`Order ${ref} was already received on ${prior.first_received} (${prior.lines_received} line${prior.lines_received === 1 ? '' : 's'} received). Import refused — nothing was added to stock.`);
      }
    }
    const supplierLabel = supplier === 'mk-mobile' ? 'MK Mobile' : 'MobileSentrix';
    const received = []; const skipped = [];
    for (const line of lines) {
      const sku = String(line.sku || '').trim();
      const qty = num(line.qty);
      if (!sku || !(qty > 0)) continue; // footer/total rows and blank lines
      const name = String(line.name || '').trim();
      // Unique devices (stock of 1, one serial) and services never take
      // received stock: only stockable parts and products can match.
      const item = get(`SELECT * FROM items WHERE active = 1 AND kind <> 'device' AND kind <> 'service' AND supplier_sku <> '' AND supplier_sku = ?`, sku)
        || get(`SELECT * FROM items WHERE active = 1 AND kind <> 'device' AND kind <> 'service' AND sku = ?`, sku);
      if (!item) {
        skipped.push({ name, sku, qty });
        rememberPendingItem({ supplier: supplierLabel, ref, name, sku, qty, cost: lineCost(line) });
        continue;
      }
      const after = adjustStock({ item_id: item.id, qty, reason: 'Received', ref, cost: lineCost(line) }, actor);
      received.push({ item_id: item.id, name: item.name, sku, qty, stock_after: after.stock });
    }
    return { order_number: String(order_number || '').trim(), received, skipped };
  });
}
// The ref a manually received invoice files under: the same shape the
// PDF import uses (MS-<number> / MK-<number>) for the two suppliers it
// knows, the supplier's own name for everyone else (Wplus-<number>).
// One shape for both paths is what lets the double-receipt guard and
// the order list treat a hand-received invoice and an imported order
// as the same order.
function invoiceRef(supplier, invoiceNumber) {
  const s = String(supplier || '').trim();
  const low = s.toLowerCase();
  const tag = low === 'mobilesentrix' ? 'MS' : (low === 'mk' || low === 'mk mobile') ? 'MK' : s;
  return `${tag}-${invoiceNumber}`;
}
// Manual receiving (the "Reception" page off the Supplier orders
// page): the shop picks the supplier, types the invoice number, then
// scans or searches each product on the delivery and sets the quantity
// and the unit cost it was bought at. Recording is the import's own
// path — one 'Received' stock move per line under the order ref, the
// line's cost on the move — so a hand-received invoice is
// indistinguishable from an imported order in the Supplier orders
// list, and the import's double-receipt guard covers both paths: a
// supplier + invoice number that already received stock is refused,
// whichever way it came in. Unlike the import, every line names its
// product by id — an unknown product is created first (the window
// does that), never skipped or parked in "Items to create".
// Creating a product from inside a reception (the create-only route):
// a regular product is a plain creation, but a device is created
// WITHOUT its usual opening stock — the reception that records it is
// its stock-in, so the device lands at exactly one unit with a single
// 'Received' move under the invoice ref (see receiveSupplierInvoice).
// Creation only: this function takes no item id, so it can never edit.
function saveReceptionItem(data, actor) {
  if (data && data.kind === 'device') return saveItem(data, null, actor, { deferStock: true });
  return saveItem(data, null, actor);
}
function receiveSupplierInvoice({ supplier = '', invoice_number = '', lines } = {}, actor) {
  const sup = String(supplier || '').trim();
  if (!sup) throw new AppError('Supplier is required');
  const n = String(invoice_number || '').trim();
  if (!n) throw new AppError('Invoice number is required');
  if (!Array.isArray(lines) || !lines.length) throw new AppError('Add at least one product to the invoice');
  const ref = invoiceRef(sup, n);
  return tx(() => {
    // Same guard as the PDF import, keyed on the same ref: a numbered
    // invoice that already put stock in must never be received twice.
    const prior = get(`SELECT COUNT(*) AS lines_received, MIN(created_at) AS first_received FROM stock_moves WHERE reason = 'Received' AND ref = ?`, ref);
    if (prior && prior.lines_received > 0) {
      throw new AppError(`Invoice ${ref} was already received on ${prior.first_received} (${prior.lines_received} line${prior.lines_received === 1 ? '' : 's'} received). Receive refused — nothing was added to stock.`);
    }
    const received = [];
    let total = 0; let costKnown = true;
    for (const line of lines) {
      const item = get('SELECT * FROM items WHERE id = ?', Number(line.item_id));
      if (!item || !item.active) throw new AppError('A product on this invoice no longer exists — take its line off and try again');
      if (item.kind === 'service') throw new AppError(`"${item.name}" is a service — services never take received stock`);
      if (item.kind === 'device') {
        // The only device a reception may take is one created a moment
        // ago through its "Add device" button: deferStock left it at
        // stock 0 with no stock move, and receiving it here — one
        // unit, this ref, the line's cost — is its one stock-in. Any
        // other device already has a stock history (in stock, or
        // sold), so it did not arrive on this invoice.
        const moves = get('SELECT COUNT(*) AS n FROM stock_moves WHERE item_id = ?', item.id);
        if (Number(line.qty) !== 1 || item.stock !== 0 || (moves && moves.n > 0)) {
          throw new AppError(`"${item.name}" is a device — devices are received with “Add device”, not as a line`);
        }
      }
      const qty = posQty(line.qty);
      const cost = lineCost(line);
      if (cost === null) costKnown = false; else total += qty * cost;
      const after = adjustStock({ item_id: item.id, qty, reason: 'Received', ref, cost }, actor);
      received.push({ item_id: item.id, name: item.name, qty, stock_after: after.stock });
    }
    return { ref, supplier: supplierOfRef(ref) || sup, invoice_number: n, received, total_cost: costKnown ? money(total) : null };
  });
}
// Supplier orders, rebuilt from what an import leaves behind: every
// received line is a 'Received' stock move sharing the order ref
// (MS-<number> / MK-<number>), and every line that matched no product
// waits in pending_items under the same ref. There is no separate
// orders table — grouping those rows by ref IS the order, so an order
// can be listed, searched by its number and opened long after the
// import screen closed. Costs are the ones recorded at receipt time;
// moves received before costs were kept (or without one) stay NULL
// and are reported as unknown, never filled in after the fact.
function supplierOfRef(ref) {
  if (/^MS-/.test(ref) || ref === 'MobileSentrix order') return 'MobileSentrix';
  if (/^MK-/.test(ref) || ref === 'MK Mobile invoice') return 'MK Mobile';
  // A manually received invoice files under its supplier's own name
  // (Wplus-<number>, Amazon-<number>): the name before the first dash
  // is the supplier. A ref starting with a digit is a bare number or
  // a date someone typed as a reference — not a supplier.
  const m = /^([A-Za-z][^-]*)-/.exec(ref);
  return m ? m[1].trim() : '';
}
function listSupplierOrders({ q = '' } = {}) {
  const needle = String(q || '').trim().toLowerCase();
  const received = all(`SELECT ref, COUNT(*) AS lines_received, MAX(created_at) AS last_at,
      SUM(qty * cost) AS total_cost, SUM(cost IS NULL) AS lines_without_cost
    FROM stock_moves WHERE reason = 'Received' AND ref <> '' GROUP BY ref`);
  const pending = all(`SELECT ref, COUNT(*) AS lines_pending, MAX(updated_at) AS last_at,
      MAX(supplier) AS supplier_label, SUM(qty * cost) AS pending_cost
    FROM pending_items WHERE ref <> '' GROUP BY ref`);
  const byRef = new Map();
  for (const r of received) {
    byRef.set(r.ref, {
      ref: r.ref, supplier: supplierOfRef(r.ref), date: r.last_at,
      lines_received: r.lines_received, lines_pending: 0,
      total_cost: r.total_cost, lines_without_cost: r.lines_without_cost, pending_cost: null,
    });
  }
  for (const p of pending) {
    const o = byRef.get(p.ref) || {
      ref: p.ref, supplier: supplierOfRef(p.ref), date: p.last_at,
      lines_received: 0, lines_pending: 0, total_cost: null, lines_without_cost: 0, pending_cost: null,
    };
    o.lines_pending = p.lines_pending;
    o.pending_cost = p.pending_cost;
    if (!o.supplier) o.supplier = p.supplier_label || '';
    if (String(p.last_at) > String(o.date || '')) o.date = p.last_at;
    byRef.set(p.ref, o);
  }
  let orders = [...byRef.values()].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  if (needle) orders = orders.filter((o) => o.ref.toLowerCase().includes(needle) || o.supplier.toLowerCase().includes(needle));
  return orders.slice(0, 500);
}
function getSupplierOrder(ref) {
  ref = String(ref || '').trim();
  if (!ref) throw new AppError('Order reference is required');
  const received = all(`SELECT m.id, m.item_id, m.qty, m.cost, m.created_at, i.name AS item_name, i.sku AS item_sku, i.supplier_sku AS item_supplier_sku
    FROM stock_moves m JOIN items i ON i.id = m.item_id
    WHERE m.reason = 'Received' AND m.ref = ? ORDER BY m.id`, ref);
  const pending = all(`SELECT id, name, sku, qty, cost, supplier FROM pending_items WHERE ref = ? ORDER BY id`, ref);
  if (!received.length && !pending.length) throw notFound('Supplier order');
  const known = received.filter((l) => l.cost !== null && l.cost !== undefined);
  return {
    ref, supplier: supplierOfRef(ref) || (pending[0] && pending[0].supplier) || '',
    date: received.length ? received.map((l) => l.created_at).sort().slice(-1)[0] : null,
    received, pending,
    total_cost: known.length ? money(known.reduce((s, l) => s + l.qty * l.cost, 0)) : null,
    cost_complete: received.length > 0 && known.length === received.length,
  };
}
// Phone orders (owner, 2026-12-24): phones, laptops and watches bought
// online (Best Buy, 2nd Turn), one row per physical unit, from purchase
// to stock-in. The POS cannot read Best Buy or Gmail itself, so rows
// arrive through the import API (manager: the shop's assistant feeds
// it) and wait here as 'en_route'. The page itself is admin-only.
// An import row that names a unit (unit_seq) and sets status,
// received_date or item_id updates that unit's row — the facts the
// sellers never send, supplied after the fact.
// Only phones, laptops and watches belong here — games, accessories
// and everything else are filtered out at import, never stored.
// "Add to stock" turns a row into the real thing in Inventory: a phone
// or watch becomes a device (IMEI/serial typed from the unit in hand,
// battery %, the order's before-tax price as cost, exactly one stock
// movement through the usual device creation); a laptop becomes an
// ordinary product — laptops never carry a serial in this shop.
const PHONE_ORDER_SOURCES = ['bestbuy', '2ndturn', 'toc', 'toh', 'mobilesentrix', 'autre'];
// Supplier codes (owner, 2026-12-30): what the shop's screens show
// is never the supplier's name — an employee looking at the till
// cannot tell where the shop buys. His Best Buy orders split
// between two marketplace sellers (Tech Outlet Center and Tech
// Outlet Hub), hence their own sources beside the platform's;
// "autre" takes any future supplier without another code change.
const PHONE_ORDER_SOURCE_LABELS = { bestbuy: 'BB', toc: 'TOC', toh: 'TOH', '2ndturn': 'TR2', mobilesentrix: 'MS', autre: 'Autres' };
function phoneOrderSourceLabel(source) { return PHONE_ORDER_SOURCE_LABELS[source] || source; }
const PHONE_ORDER_CATEGORIES = ['phone', 'laptop', 'watch'];
function listPhoneOrders() {
  const rows = all('SELECT * FROM phone_orders ORDER BY purchase_date DESC, id');
  // The sale price an identical unit already in inventory sells
  // for, so stocking in a second unit of the same phone does not
  // start from a blank price (the first 18 Pro Max sells at
  // $1,800 — the second one should open pre-filled at $1,800).
  // Devices are filed by model + storage + colour; a laptop
  // carries its specs in the product name instead, so the name
  // is what gets matched there.
  const norm = (v) => String(v || '').trim().toLowerCase();
  const priced = all('SELECT id, kind, category, name, model, storage, color, price FROM items WHERE active = 1 AND price > 0 ORDER BY id');
  for (const row of rows) {
    row.suggested_price = null;
    if (row.status === 'en_stock') continue;
    const twin = priced.filter((i) => {
      if (norm(i.model) !== norm(row.model)) return false;
      if (row.category === 'laptop') return i.category === 'Laptop' && (!row.storage || norm(i.name).includes(norm(row.storage)));
      return i.kind === 'device' && norm(i.storage) === norm(row.storage) && norm(i.color) === norm(row.color);
    }).pop();
    if (twin) row.suggested_price = twin.price;
  }
  // The refurb detail: parts already put into the unit, their total,
  // and the unit's true cost (purchase price + parts).
  for (const row of rows) {
    row.parts = attachedPartsFor({ phone_order_id: row.id });
    row.parts_total = attachedPartsTotal(row.parts);
    row.total_cost = money(row.price_before_tax + row.parts_total);
  }
  return rows;
}
function importPhoneOrders({ rows } = {}, actor) {
  if (!Array.isArray(rows) || !rows.length) throw new AppError('rows must be a non-empty list');
  let inserted = 0; let updated = 0; let skipped = 0; let filtered = 0;
  tx(() => {
    for (const row of rows) {
      const source = String(row.source || '').trim().toLowerCase();
      if (!PHONE_ORDER_SOURCES.includes(source)) throw new AppError(`Unknown phone order source "${row.source}" — use one of: ${PHONE_ORDER_SOURCES.join(', ')}`);
      const category = String(row.category || 'phone').trim().toLowerCase();
      // The filter: phones, laptops and watches only. A game, a case
      // or any other extra on the same order never becomes a row.
      if (!PHONE_ORDER_CATEGORIES.includes(category)) { filtered++; continue; }
      const order_ref = String(row.order_ref || '').trim();
      const model = String(row.model || '').trim();
      if (!order_ref || !model) throw new AppError('Each phone order row needs an order reference and a model');
      const storage = String(row.storage || '').trim();
      const color = String(row.color || '').trim();
      const units = Math.max(1, Math.min(int(row.units, 1), 100));
      // A row may also carry the follow-up facts the sellers never
      // send — status, received_date, item_id — for ONE unit, named
      // by unit_seq (a unit stocked in by hand before its order row
      // was followed up, for example). Tracking and the note join
      // them, with a twist: every ordinary row carries a tracking
      // and a note value for the insert, so those two only count
      // as an update when unit_seq names the unit (a seller
      // shipment number first taken for the carrier's tracking,
      // corrected once the real one is known; a note written when
      // a dispute was still unclear, corrected once the facts
      // are). When present they are applied to that unit's row;
      // without them a re-import stays a pure no-op, exactly as
      // before.
      const hasUpdate = ['status', 'received_date', 'item_id'].some((k) => k in row)
        || (('tracking' in row || 'note' in row) && row.unit_seq !== undefined && row.unit_seq !== null);
      let updateSeq = null;
      if (hasUpdate) {
        updateSeq = int(row.unit_seq, 0);
        if (!updateSeq || updateSeq > units) throw new AppError('unit_seq must name one of the row\'s units when an import row sets status, received_date, item_id, tracking or note');
        if ('status' in row && !['en_route', 'en_stock'].includes(String(row.status).trim().toLowerCase())) throw new AppError('status must be "en_route" or "en_stock"');
        if ('received_date' in row && row.received_date && !isDate(dateOnly(row.received_date))) throw new AppError('Received date must be a date (YYYY-MM-DD)');
        if ('item_id' in row && row.item_id !== null && !int(row.item_id, 0)) throw new AppError('item_id must be an item id or null');
      }
      for (let seq = 1; seq <= units; seq++) {
        const r = run(`INSERT OR IGNORE INTO phone_orders (source, order_ref, category, model, storage, color, purchase_date, tracking, price_before_tax, note, unit_seq) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          source, order_ref, category, model, storage, color,
          dateOnly(row.purchase_date), String(row.tracking || '').trim(), money(num(row.price_before_tax)),
          row.note ? String(row.note) : null, seq);
        if (r.changes) inserted++; else skipped++;
        if (updateSeq === seq) {
          const sets = []; const vals = [];
          if ('status' in row) { sets.push('status = ?'); vals.push(String(row.status).trim().toLowerCase()); }
          if ('received_date' in row) { sets.push('received_date = ?'); vals.push(row.received_date ? dateOnly(row.received_date) : null); }
          if ('item_id' in row) { sets.push('item_id = ?'); vals.push(row.item_id === null ? null : int(row.item_id, 0)); }
          if ('tracking' in row) { sets.push('tracking = ?'); vals.push(String(row.tracking || '').trim()); }
          if ('note' in row) { sets.push('note = ?'); vals.push(row.note ? String(row.note) : null); }
          const u = run(`UPDATE phone_orders SET ${sets.join(', ')} WHERE source = ? AND order_ref = ? AND model = ? AND storage = ? AND color = ? AND unit_seq = ?`,
            ...vals, source, order_ref, model, storage, color, seq);
          if (!r.changes && u.changes) updated++;
        }
      }
    }
  });
  audit(actor?.name, 'phone_orders.import', `${inserted} added, ${updated} updated, ${skipped} already there, ${filtered} filtered out`);
  return { inserted, updated, skipped, filtered };
}
// Reclassing an order's source (owner, 2026-12-30): an order first
// filed under the platform ("bestbuy") really came from one of its
// marketplace sellers (TOC or TOH) — this moves every row of the
// order to the right source in one call, so the codes on the page
// tell the truth. Manager-level, like the import: the shop's
// assistant does the filing through its API key.
function reclassPhoneOrderSource({ order_ref, from_source, to_source } = {}, actor) {
  const ref = String(order_ref || '').trim();
  const from = String(from_source || '').trim().toLowerCase();
  const to = String(to_source || '').trim().toLowerCase();
  if (!ref) throw new AppError('order_ref is required');
  if (!PHONE_ORDER_SOURCES.includes(from)) throw new AppError(`Unknown phone order source "${from_source}"`);
  if (!PHONE_ORDER_SOURCES.includes(to)) throw new AppError(`Unknown phone order source "${to_source}"`);
  if (from === to) throw new AppError('from_source and to_source are the same');
  let updated = 0;
  tx(() => {
    updated = run('UPDATE phone_orders SET source = ? WHERE source = ? AND order_ref = ?', to, from, ref).changes;
    if (!updated) throw new AppError(`No phone order rows for order ${ref} under source "${from}"`);
    audit(actor?.name, 'phone_orders.reclass_source', `order ${ref}: ${from} -> ${to} (${updated} row(s))`);
  });
  return { order_ref: ref, from_source: from, to_source: to, updated };
}
// The brand a device is filed under, from the order's model name —
// the same filing the New device form produces ("Apple iPhone 13",
// "Samsung Galaxy S23", "Google Pixel 8", "Apple Watch Series 10").
function phoneOrderBrand(model) {
  const m = String(model || '').trim();
  if (/^iphone/i.test(m)) return { brand: 'Apple', model: m };
  if (/^galaxy/i.test(m)) return { brand: 'Samsung', model: m };
  if (/^pixel/i.test(m)) return { brand: 'Google', model: m };
  if (/^watch/i.test(m)) return { brand: 'Apple', model: m };
  return { brand: m.split(/\s+/)[0] || '', model: m };
}
function addPhoneOrderToStock(id, { imei = '', battery_pct = null, grade = 'A', price = null } = {}, actor) {
  const row = get('SELECT * FROM phone_orders WHERE id = ?', id);
  if (!row) throw notFound('Phone order');
  if (row.status === 'en_stock') throw new AppError('This unit is already in stock');
  // A unit never goes into stock at $0: the sale price is set at
  // stock-in, by hand, like the IMEI — it is on no invoice either.
  // Without this the created device sat in inventory priced 0.
  const salePrice = money(num(price));
  if (!(salePrice > 0)) throw new AppError('Enter the sale price — a unit cannot go into stock at $0');
  const supplier = phoneOrderSourceLabel(row.source);
  return tx(() => {
    // Parts attached before stock-in are part of the unit's cost:
    // the device is created at purchase price + parts, and the
    // attached-parts rows link to it so the list follows the unit.
    const parts = attachedPartsFor({ phone_order_id: row.id });
    const cost = money(row.price_before_tax + attachedPartsTotal(parts));
    let item;
    if (row.category === 'laptop') {
      // Laptops are ordinary products in this shop: specs in the
      // name, no serial, no low-stock alert. One unit, cost from the
      // order, stock-in through the usual creation (one move).
      const name = [row.model, row.storage].filter(Boolean).join(' · ');
      item = saveItem({ kind: 'part', name, category: 'Laptop', model: row.model, cost, price: salePrice, supplier, no_low_stock_alert: 1, stock: 1 }, null, actor);
    } else {
      const serial = String(imei || '').trim();
      if (!serial) throw new AppError('IMEI is required');
      const { brand, model } = phoneOrderBrand(row.model);
      item = saveItem({
        kind: 'device', brand, model, category: 'Phones', serial,
        grade: String(grade || 'A').toUpperCase(),
        battery_pct: (battery_pct === '' || battery_pct === null || battery_pct === undefined) ? null : battery_pct,
        storage: row.storage, color: row.color, cost, price: salePrice, supplier,
      }, null, actor);
    }
    if (parts.length) run('UPDATE attached_parts SET item_id = ? WHERE phone_order_id = ?', item.id, row.id);
    run('UPDATE phone_orders SET status = ?, item_id = ?, received_date = ? WHERE id = ?', 'en_stock', item.id, localToday(), id);
    audit(actor?.name, 'phone_orders.to_stock', `${row.model} (order ${row.order_ref}) → item ${item.id}`);
    return { ...get('SELECT * FROM phone_orders WHERE id = ?', id), item };
  });
}
function updatePhoneOrder(id, data = {}) {
  const row = get('SELECT * FROM phone_orders WHERE id = ?', id);
  if (!row) throw notFound('Phone order');
  const sets = [];
  const vals = [];
  if ('received_date' in data) {
    const v = data.received_date ? dateOnly(data.received_date) : null;
    if (v && !isDate(v)) throw new AppError('Received date must be a date (YYYY-MM-DD)');
    sets.push('received_date = ?'); vals.push(v);
  }
  if ('note' in data) { sets.push('note = ?'); vals.push(data.note ? String(data.note) : null); }
  if (sets.length) run(`UPDATE phone_orders SET ${sets.join(', ')} WHERE id = ?`, ...vals, id);
  return get('SELECT * FROM phone_orders WHERE id = ?', id);
}
// Confirming a unit's real tracking number (owner, 2026-12-30): a
// multi-parcel order starts with every parcel number stacked on
// every row, because the seller never says which phone is in which
// parcel. As each parcel arrives the owner picks the right number
// on that unit's row: the row keeps only that number, and the same
// number comes off every other row of the order — a parcel belongs
// to exactly one phone, so the lists shrink until each row carries
// its own single number.
function confirmPhoneOrderTracking(id, data = {}, actor) {
  const row = get('SELECT * FROM phone_orders WHERE id = ?', id);
  if (!row) throw notFound('Phone order');
  const pin = String(data.tracking || '').trim();
  const pins = String(row.tracking || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!pin || !pins.includes(pin)) throw new AppError('That tracking number is not on this row');
  return tx(() => {
    run('UPDATE phone_orders SET tracking = ? WHERE id = ?', pin, id);
    const sibs = all('SELECT id, tracking FROM phone_orders WHERE source = ? AND order_ref = ? AND id != ?', row.source, row.order_ref, id);
    let removed = 0;
    for (const s of sibs) {
      const list = String(s.tracking || '').split(',').map((x) => x.trim()).filter(Boolean);
      if (!list.includes(pin)) continue;
      run('UPDATE phone_orders SET tracking = ? WHERE id = ?', list.filter((x) => x !== pin).join(','), s.id);
      removed++;
    }
    audit(actor?.name, 'phone_orders.confirm_tracking', `${row.model} (order ${row.order_ref}) -> ${pin}; removed from ${removed} other row(s)`);
    return get('SELECT * FROM phone_orders WHERE id = ?', id);
  });
}
// Parts attached to a resale unit (owner, 2026-12-25 — the
// refurbishment flow he knew from RepairDesk): a phone bought for
// resale often needs a battery or a screen before it can be sold.
// Attaching a part takes it out of inventory at once (a stock move
// on the part, its ref naming the unit it went into) and freezes
// the part's unit cost on the attached-parts row; the unit's total
// cost is then purchase price + parts. Before stock-in the rows
// hang on the phone order; "Add to stock" creates the device at
// that total cost and links the rows to it, and from then on each
// attach or removal moves the stocked item's cost directly. The
// part is never an invoice line: at sale time the device line's
// cost is snapshotted from the item, parts included, so Reports
// and Daily profit come out right with no double counting.
function attachedPartsFor({ phone_order_id = null, item_id = null } = {}) {
  const byOrder = phone_order_id !== null && phone_order_id !== undefined;
  const rows = all(`SELECT ap.*, u.name AS user_name FROM attached_parts ap
    LEFT JOIN users u ON u.id = ap.user_id
    WHERE ${byOrder ? 'ap.phone_order_id = ?' : 'ap.item_id = ?'} ORDER BY ap.id`, byOrder ? phone_order_id : item_id);
  return rows.map((p) => ({ ...p, line_total: money(p.qty * p.unit_cost) }));
}
const attachedPartsTotal = (list) => money((list || []).reduce((s, p) => s + p.qty * p.unit_cost, 0));
// The ref a refurb stock move carries: the unit the part went into,
// named by its serial when it has one (a device), else by its order.
function refurbRef(order, item) {
  if (item && item.kind === 'device') {
    const s = get('SELECT serial FROM serials WHERE item_id = ? ORDER BY id LIMIT 1', item.id);
    if (s && s.serial) return s.serial;
  }
  if (order) return `${order.model} (${phoneOrderSourceLabel(order.source)} order ${order.order_ref})`;
  return item ? item.name : '';
}
// A sold unit is closed: no part goes in (its cost is already frozen
// on the sale invoice) and none comes back out either.
function assertUnitNotSold(item) {
  if (!item) return;
  if (item.kind === 'device') {
    const s = get('SELECT status FROM serials WHERE item_id = ? ORDER BY id LIMIT 1', item.id);
    if (s && s.status !== 'in_stock') throw new AppError('This device is already sold');
  } else if (!(item.stock > 0)) {
    // A phone-order laptop is a one-unit product: no stock left means it sold.
    throw new AppError('This unit is already sold');
  }
}
function attachPart({ phone_order_id = null, item_id = null, part_item_id, qty = 1 } = {}, actor) {
  return tx(() => {
    let order = null;
    if (phone_order_id !== null && phone_order_id !== undefined) {
      order = get('SELECT * FROM phone_orders WHERE id = ?', phone_order_id);
      if (!order) throw notFound('Phone order');
      if (item_id === null || item_id === undefined) item_id = order.item_id;
    }
    let item = null;
    if (item_id !== null && item_id !== undefined) {
      item = get('SELECT * FROM items WHERE id = ?', item_id);
      if (!item || !item.active) throw notFound('Item');
      if (!order) order = get('SELECT * FROM phone_orders WHERE item_id = ?', item.id) || null;
    }
    if (!order && !item) throw new AppError('Say which unit the part goes into');
    // The unit must be a resale unit: a device, or the item a phone
    // order created (a laptop is an ordinary product, but it is one
    // physical unit all the same).
    if (item && item.kind !== 'device' && !order) throw new AppError('Parts can only be added to a device or a phone order unit');
    assertUnitNotSold(item);
    const part = get('SELECT * FROM items WHERE id = ?', part_item_id);
    if (!part || !part.active) throw notFound('Part');
    if (item && part.id === item.id) throw new AppError('A unit cannot be its own part');
    if (part.kind === 'device' || part.kind === 'service') throw new AppError('Pick a part from inventory — a device or a service cannot be used as a part');
    const q = posQty(qty);
    if (part.stock < q) throw new AppError(`Not enough stock for ${part.name} — ${part.stock} on hand`);
    const unit_cost = money(part.cost); // frozen here: a later cost edit on the part never rewrites this unit's cost
    const ref = refurbRef(order, item);
    adjustStock({ item_id: part.id, qty: -q, reason: 'Used in refurb', ref }, actor);
    const r = run('INSERT INTO attached_parts (phone_order_id, item_id, part_item_id, part_name, qty, unit_cost, user_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      order ? order.id : null, item ? item.id : null, part.id, part.name, q, unit_cost, actor?.id || null);
    if (item) run('UPDATE items SET cost = ? WHERE id = ?', money(item.cost + q * unit_cost), item.id);
    audit(actor?.name, 'refurb.attach', `${part.name} ×${q} @ ${unit_cost} → ${ref}`);
    const row = get('SELECT * FROM attached_parts WHERE id = ?', Number(r.lastInsertRowid));
    return { ...row, line_total: money(row.qty * row.unit_cost) };
  });
}
function detachPart(id, actor) {
  return tx(() => {
    const row = get('SELECT * FROM attached_parts WHERE id = ?', id);
    if (!row) throw notFound('Attached part');
    const order = row.phone_order_id ? get('SELECT * FROM phone_orders WHERE id = ?', row.phone_order_id) : null;
    const itemId = row.item_id || (order && order.item_id) || null;
    const item = itemId ? get('SELECT * FROM items WHERE id = ?', itemId) : null;
    assertUnitNotSold(item);
    const ref = refurbRef(order, item);
    adjustStock({ item_id: row.part_item_id, qty: row.qty, reason: 'Refurb return', ref }, actor);
    if (item) run('UPDATE items SET cost = ? WHERE id = ?', Math.max(0, money(item.cost - row.qty * row.unit_cost)), item.id);
    run('DELETE FROM attached_parts WHERE id = ?', row.id);
    audit(actor?.name, 'refurb.detach', `${row.part_name} ×${row.qty} @ ${row.unit_cost} ← ${ref}`);
    return { ok: true };
  });
}
function stockCount({ counts } = {}, actor) {
  if (!Array.isArray(counts)) throw new AppError('counts must be a list of { item_id, counted }');
  // counts: [{item_id, counted}] — sets stock to the physical count and logs the difference
  return tx(() => counts.filter((c) => c.counted !== '' && c.counted !== null && Number.isFinite(Number(c.counted))).map(({ item_id, counted }) => {
    const item = get('SELECT stock FROM items WHERE id = ?', item_id);
    if (!item) throw notFound('Item');
    const diff = Number(counted) - item.stock;
    return diff ? adjustStock({ item_id, qty: diff, reason: 'Stock count' }, actor) : get('SELECT * FROM items WHERE id = ?', item_id);
  }));
}
function addSerials({ item_id, serials }, actor) {
  return tx(() => {
    const item = get('SELECT * FROM items WHERE id = ?', item_id);
    if (!item) throw notFound('Item');
    // A device has exactly one serial, set when it was added.
    if (item.kind === 'device') throw new AppError('A device has a single serial, set when it was added');
    for (const s of serials.filter(Boolean)) {
      const serial = s.trim();
      if (serialTaken(serial)) throw new AppError(`Serial already exists: ${serial}`);
      run('INSERT INTO serials (item_id, serial) VALUES (?, ?)', item_id, serial);
    }
    return getItem(item_id);
  });
}
// Correcting a serial (owner, 2026-12-31): a serial is typed by hand at
// stock-in, so a typo — or two numbers typed into the one field — needs
// a way back. Only an in-stock serial can be corrected: once a unit is
// sold, its serial sits on the customer's invoice and is history. The
// corrected value must not already belong to another item.
function updateSerial({ item_id, serial_id, serial }, actor) {
  return tx(() => {
    const row = get('SELECT * FROM serials WHERE id = ? AND item_id = ?', serial_id, item_id);
    if (!row) throw notFound('Serial');
    if (row.status === 'sold') throw new AppError('A sold serial cannot be changed');
    const next = String(serial || '').trim();
    if (!next) throw new AppError('Serial / IMEI is required');
    if (next !== row.serial) {
      if (get('SELECT 1 FROM serials WHERE serial = ? AND id != ?', next, row.id)) throw new AppError('Serial already exists');
      run('UPDATE serials SET serial = ? WHERE id = ?', next, row.id);
    }
    return getItem(item_id);
  });
}
// A device's serial is the thing that can only sell once: in_stock until
// it is sold at the till or attached to a repair. The ref names the sale
// document, so voiding a retail sale can put it back in stock.
function takeSerial(item_id, ref) {
  const s = get(`SELECT * FROM serials WHERE item_id = ? AND status = 'in_stock' ORDER BY id LIMIT 1`, item_id);
  if (!s) throw new AppError('This device is already sold');
  run(`UPDATE serials SET status = 'sold', ref = ? WHERE id = ?`, ref, s.id);
  return s;
}
function returnSerial(item_id, ref) {
  run(`UPDATE serials SET status = 'in_stock', ref = '' WHERE item_id = ? AND status = 'sold' AND ref = ?`, item_id, ref);
}

// ---------------------------------------------------------------- price list (repair quotes)
function listPrices({ q = '' } = {}) {
  const like = `%${q}%`;
  return all(
    `SELECT p.*, i.name AS part_name, i.stock AS part_stock FROM price_list p LEFT JOIN items i ON i.id = p.item_id
     WHERE ? = '' OR (p.brand || ' ' || p.model || ' ' || p.repair) LIKE ? ORDER BY p.brand, p.model, p.repair`,
    q, like,
  );
}
function savePrice(data, id = null) {
  const f = ['brand', 'model', 'repair', 'price', 'item_id', 'minutes', 'warranty_days'];
  const v = (k) => (k === 'item_id' ? (data[k] ? Number(data[k]) : null) : ['price', 'minutes', 'warranty_days'].includes(k) ? Number(data[k]) || 0 : String(data[k] ?? ''));
  if (id) {
    const sets = f.filter((k) => k in data);
    run(`UPDATE price_list SET ${sets.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...sets.map(v), id);
    return get('SELECT * FROM price_list WHERE id = ?', id);
  }
  const r = run(`INSERT INTO price_list (${f.join(',')}) VALUES (${f.map(() => '?').join(',')})`, ...f.map(v));
  return get('SELECT * FROM price_list WHERE id = ?', Number(r.lastInsertRowid));
}
function deletePrice(id) { run('DELETE FROM price_list WHERE id = ?', id); return { ok: true }; }

function quoteRepair({ device = '', repair = '' }) {
  // Fuzzy match: every word the caller gave must appear somewhere in brand/model/repair.
  const words = `${device} ${repair}`.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  const rows = listPrices().filter((p) => {
    const hay = `${p.brand} ${p.model} ${p.repair}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const s = getSettings();
  return {
    matches: rows.slice(0, 10).map((p) => ({
      device: `${p.brand} ${p.model}`, repair: p.repair, price: p.price, currency: s.currency,
      est_minutes: p.minutes, warranty_days: p.warranty_days,
      part_in_stock: p.item_id ? (p.part_stock || 0) > 0 : null,
    })),
    note: rows.length ? undefined : `No exact price on file. Diagnostic fee is ${s.diagnostic_fee} ${s.currency}; the device needs to be inspected in store for a quote.`,
  };
}

// ---------------------------------------------------------------- tickets
// A ticket can carry several repair types at once (screen + battery).
// They are stored as a JSON array in the existing repair_type text
// column — no migration, and legacy rows holding one plain value
// (every ticket created before this) parse as a single type. The API
// exposes repair_types (array) and keeps repair_type as the joined
// string older readers expect.
function parseRepairTypes(value) {
  if (Array.isArray(value)) return [...new Set(value.map((x) => String(x).trim()).filter(Boolean))];
  const s = String(value || '').trim();
  if (!s) return [];
  if (s.startsWith('[')) {
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) return parseRepairTypes(parsed);
    } catch { /* not JSON: a legacy plain value that starts with [ */ }
  }
  return [s];
}
// Accepts repair_types (array) and/or the legacy repair_type string
// (one type, a JSON array, or several joined with ", "), validates
// against the configured list, and rewrites data.repair_type to the
// stored form. Types already stored on the ticket (existing) stay
// allowed even if the shop has since removed them from Settings, so
// editing an old ticket never forces dropping its type. An empty
// selection is allowed, as before.
function normalizeRepairTypes(data, existing = []) {
  if (!('repair_types' in data) && !('repair_type' in data)) return;
  const allowed = new Set([...(getSettings().repair_types || []), ...existing]);
  const fromString = (value) => {
    const s = String(value || '').trim();
    if (!s) return [];
    if (s.startsWith('[')) { const parsed = parseRepairTypes(s); if (parsed.length !== 1 || parsed[0] !== s) return parsed; }
    if (allowed.has(s)) return [s];
    return s.split(',').map((x) => x.trim()).filter(Boolean);
  };
  const list = [];
  if (Array.isArray(data.repair_types)) list.push(...data.repair_types.map((x) => String(x).trim()).filter(Boolean));
  else if (data.repair_types != null) list.push(...fromString(data.repair_types));
  if (data.repair_type != null) list.push(...fromString(data.repair_type));
  const types = [...new Set(list)];
  const bad = types.filter((x) => !allowed.has(x));
  if (bad.length) throw new AppError(`Unknown repair type: ${bad.join(', ')}. Valid: ${[...allowed].join(', ') || '(none configured)'}`);
  data.repair_type = types.length ? JSON.stringify(types) : '';
  delete data.repair_types;
}
function parseTicket(t) {
  if (!t) return t;
  for (const k of ['pre_checklist', 'post_checklist', 'custom']) { try { t[k] = JSON.parse(t[k] || '{}'); } catch { t[k] = {}; } }
  t.repair_types = parseRepairTypes(t.repair_type);
  t.repair_type = t.repair_types.join(', ');
  return t;
}
function listTickets({ q = '', status = '', open = false, assigned_to = null, customer_id = null, limit = 200 } = {}) {
  const s = getSettings();
  const like = `%${q.trim()}%`;
  const closed = s.closed_statuses;
  const rows = all(
    `SELECT t.id, t.number, t.status, t.priority, t.due_date, t.device_type, t.brand, t.model, t.serial, t.issue,
            t.estimate, t.created_at, t.updated_at, t.tracking_code, t.invoice_id, t.customer_id, t.repair_type,
            c.first_name || ' ' || c.last_name AS customer_name, c.phone AS customer_phone,
            u.name AS assigned_name, t.assigned_to
     FROM tickets t JOIN customers c ON c.id = t.customer_id LEFT JOIN users u ON u.id = t.assigned_to
     WHERE (? = '' OR t.number LIKE ? OR t.serial LIKE ? OR t.brand || ' ' || t.model LIKE ?
            OR c.first_name || ' ' || c.last_name LIKE ? OR c.phone LIKE ? OR t.issue LIKE ? OR t.repair_type LIKE ?)
       AND (? = '' OR t.status = ?)
       AND (? IS NULL OR t.assigned_to = ?)
       AND (? IS NULL OR t.customer_id = ?)
       AND (? = 0 OR t.status NOT IN (SELECT value FROM json_each(?)))
     ORDER BY CASE WHEN t.due_date IS NULL OR t.due_date = '' THEN 1 ELSE 0 END, t.due_date, t.id DESC
     LIMIT ?`,
    q.trim(), like, like, like, like, like, like, like, status, status,
    assigned_to, assigned_to, customer_id, customer_id, open ? 1 : 0, JSON.stringify(closed),
    lim(limit, 200),
  );
  const today = localToday();
  return rows
    .map((t) => {
      const repair_types = parseRepairTypes(t.repair_type);
      return { ...t, repair_types, repair_type: repair_types.join(', '), overdue: !!t.due_date && t.due_date < today && !closed.includes(t.status) };
    });
}
function getTicket(idOrNumber) {
  const t = parseTicket(get(
    `SELECT t.*, c.first_name || ' ' || c.last_name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
            u.name AS assigned_name
     FROM tickets t JOIN customers c ON c.id = t.customer_id LEFT JOIN users u ON u.id = t.assigned_to
     WHERE t.id = ? OR t.number = ?`, Number(idOrNumber) || -1, String(idOrNumber)));
  if (!t) throw notFound('Ticket');
  t.notes = all('SELECT n.*, u.name AS user_name FROM ticket_notes n LEFT JOIN users u ON u.id = n.user_id WHERE ticket_id = ? ORDER BY n.id DESC', t.id);
  t.items = all('SELECT * FROM ticket_items WHERE ticket_id = ? ORDER BY id', t.id);
  t.items_total = money(t.items.reduce((a, i) => a + i.qty * i.unit_price, 0));
  t.deposits = all('SELECT d.*, u.name AS user_name FROM ticket_deposits d LEFT JOIN users u ON u.id = d.user_id WHERE ticket_id = ? ORDER BY d.id', t.id);
  t.deposit_total = money(t.deposits.filter((d) => !d.invoice_id).reduce((a, d) => a + d.amount, 0));
  t.time = all('SELECT tt.*, u.name AS user_name FROM ticket_time tt JOIN users u ON u.id = tt.user_id WHERE ticket_id = ? ORDER BY tt.id DESC', t.id);
  t.minutes_total = Math.round(t.time.reduce((a, x) => a + (x.stopped_at ? x.minutes : (Date.now() - Date.parse(x.started_at)) / 60000), 0));
  return t;
}
function createTicket(data, actor) {
  const s = getSettings();
  return tx(() => {
    let customerId = data.customer_id;
    if (!customerId && data.customer) customerId = saveCustomer(data.customer).id;
    if (!customerId || !get('SELECT 1 FROM customers WHERE id = ?', customerId)) throw new AppError('A valid customer_id (or a new customer) is required');
    if (data.status && !s.ticket_statuses.includes(data.status)) throw new AppError(`Unknown status. Valid: ${s.ticket_statuses.join(', ')}`);
    checkTicketFields(data);
    const number = nextNumber('tickets', s.ticket_prefix);
    const tracking = crypto.randomBytes(6).toString('hex');
    const r = run(
      `INSERT INTO tickets (number, customer_id, status, priority, assigned_to, due_date, device_type, brand, model, serial,
                            passcode, issue, pre_checklist, estimate, warranty_days, tracking_code, created_by, repair_type, custom)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      number, customerId, data.status || s.ticket_statuses[0], data.priority || 'normal', data.assigned_to || null,
      data.due_date || null, String(data.device_type || ''), String(data.brand || ''), String(data.model || ''), String(data.serial || ''),
      String(data.passcode || ''), String(data.issue || ''), JSON.stringify(data.pre_checklist || {}), money(data.estimate),
      int(data.warranty_days ?? s.default_warranty_days, s.default_warranty_days), tracking, actor?.id || null, String(data.repair_type || ''), JSON.stringify(cleanCustom(data.custom)),
    );
    const id = Number(r.lastInsertRowid);
    addNote({ ticket_id: id, type: 'system', body: `Ticket created by ${actor?.name || 'system'}` }, actor);
    for (const it of data.items || []) addTicketItem({ ticket_id: id, ...it }, actor);
    if (Number(data.deposit?.amount) > 0) addDeposit({ ticket_id: id, ...data.deposit }, actor);
    audit(actor?.name, 'ticket.create', number);
    const full = getTicket(id);
    emit('ticket.created', { id: full.id, number: full.number, status: full.status, device: [full.brand, full.model].filter(Boolean).join(' '), repair_type: full.repair_type, repair_types: full.repair_types, issue: full.issue, estimate: full.estimate, due_date: full.due_date, tracking_code: full.tracking_code, customer: { id: full.customer_id, name: full.customer_name, phone: full.customer_phone, email: full.customer_email } });
    return full;
  });
}
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
function cleanCustom(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return {};
  return Object.fromEntries(Object.entries(c).slice(0, 30).map(([k, v]) => [String(k).slice(0, 60), String(v ?? '').slice(0, 500)]));
}
// Validates and normalises editable ticket fields in place.
// existingRepairTypes: types already stored on the ticket being edited
// (kept valid even if removed from Settings since).
function checkTicketFields(data, existingRepairTypes = []) {
  if ('priority' in data && data.priority && !PRIORITIES.includes(data.priority)) throw new AppError(`priority must be one of ${PRIORITIES.join(', ')}`);
  if ('assigned_to' in data) {
    data.assigned_to = data.assigned_to ? int(data.assigned_to) : null;
    if (data.assigned_to && !get('SELECT 1 FROM users WHERE id = ?', data.assigned_to)) throw new AppError('Unknown technician');
  }
  if ('due_date' in data) { data.due_date = data.due_date ? dateOnly(data.due_date) : null; if (data.due_date && !isDate(data.due_date)) throw new AppError('due_date must be YYYY-MM-DD'); }
  if ('estimate' in data) data.estimate = money(data.estimate);
  if ('warranty_days' in data) data.warranty_days = Math.max(0, int(data.warranty_days));
  if ('custom' in data) data.custom = cleanCustom(data.custom);
  for (const k of ['device_type', 'brand', 'model', 'serial', 'passcode', 'issue']) if (k in data && data[k] != null) data[k] = String(data[k]);
  normalizeRepairTypes(data, existingRepairTypes);
  if ('signature' in data && data.signature && !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(data.signature)) throw new AppError('Invalid signature image');
}
function updateTicket(id, data, actor) {
  const t = getTicket(id);
  const s = getSettings();
  const f = ['customer_id', 'priority', 'assigned_to', 'due_date', 'device_type', 'brand', 'model', 'serial', 'passcode', 'issue', 'estimate', 'warranty_days', 'pre_checklist', 'post_checklist', 'signature', 'repair_type', 'custom'];
  checkTicketFields(data, t.repair_types);
  // Moving a ticket to another customer (e.g. it was checked in under a
  // catch-all import customer): the new customer must exist, and an
  // invoiced ticket keeps its customer — the invoice, its payments and
  // any store credit already granted or spent belong to that customer,
  // so changing only the ticket would split the money from the repair.
  // Void the invoice first, exactly like changing parts or labor; the
  // deposits then return to the ticket and follow it to the new
  // customer. Sending the current customer_id is always a no-op, so
  // saving the Edit form on an invoiced ticket still works.
  let newCustomer = null;
  if ('customer_id' in data) {
    const cid = Number(data.customer_id);
    if (!Number.isInteger(cid) || cid <= 0) throw new AppError('A valid customer_id is required');
    data.customer_id = cid;
    if (cid !== t.customer_id) {
      newCustomer = get('SELECT id, first_name, last_name FROM customers WHERE id = ?', cid);
      if (!newCustomer) throw notFound('Customer');
      if (t.invoice_id) throw new AppError('Ticket is already invoiced — void the invoice first to change the customer');
    }
  }
  return tx(() => {
    const sets = f.filter((k) => k in data);
    if (sets.length) {
      run(`UPDATE tickets SET ${sets.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`,
        ...sets.map((k) => (k.endsWith('checklist') || k === 'custom' ? JSON.stringify(data[k] || {}) : data[k] ?? null)), now(), t.id);
    }
    if ('signature' in data && data.signature) run('UPDATE tickets SET terms_accepted_at = ? WHERE id = ?', now(), t.id);
    if ('assigned_to' in data && data.assigned_to !== t.assigned_to) {
      const u = data.assigned_to ? get('SELECT name FROM users WHERE id = ?', data.assigned_to) : null;
      addNote({ ticket_id: t.id, type: 'system', body: `Assigned to ${u?.name || 'nobody'}` }, actor);
    }
    if (newCustomer) {
      const from = String(t.customer_name || '').trim() || `#${t.customer_id}`;
      const to = `${newCustomer.first_name} ${newCustomer.last_name}`.trim() || `#${newCustomer.id}`;
      addNote({ ticket_id: t.id, type: 'system', body: `Customer changed: ${from} → ${to}` }, actor);
      audit(actor?.name, 'ticket.customer', { ticket: t.number, from: t.customer_id, to: newCustomer.id });
    }
    if (data.status && data.status !== t.status) setTicketStatus({ ticket_id: t.id, status: data.status }, actor);
    return getTicket(t.id);
  });
}
function setTicketStatus({ ticket_id, status, notify_customer = true }, actor) {
  const s = getSettings();
  if (!s.ticket_statuses.includes(status)) throw new AppError(`Unknown status. Valid: ${s.ticket_statuses.join(', ')}`);
  const t = getTicket(ticket_id);
  if (t.status === status) return t;
  const closed = s.closed_statuses.includes(status);
  // Cancelling a repair that was never invoiced gives its stock back:
  // every line attached to the ticket (the repair's part, but also a
  // tempered glass or accessory sold with it) left stock the moment it
  // was attached (addTicketItem), and removing lines by hand was the
  // only path that ever restored them — so a cancelled ticket quietly
  // ate one unit of everything on it. Restore each stocked line,
  // return device serials, then drop the lines: a reopened ticket
  // starts clean and a second cancel cannot restore the same stock
  // twice. An invoiced ticket is skipped — void its invoice first,
  // exactly like changing its parts or its customer.
  if (status === 'Cancelled' && !t.invoice_id && t.items.length) {
    tx(() => {
      let restored = 0;
      for (const line of t.items) {
        if (line.item_id && get("SELECT 1 FROM items WHERE id = ? AND kind <> 'service'", line.item_id)) { adjustStock({ item_id: line.item_id, qty: line.qty, reason: 'Ticket cancelled', ref: t.number }, actor); restored++; }
        if (line.item_id && get("SELECT 1 FROM items WHERE id = ? AND kind = 'device'", line.item_id)) returnSerial(line.item_id, t.number);
      }
      run('DELETE FROM ticket_items WHERE ticket_id = ?', t.id);
      if (restored) addNote({ ticket_id: t.id, type: 'system', body: `Stock restored for ${restored} line(s) — ticket cancelled` }, actor);
    });
  }
  run('UPDATE tickets SET status = ?, updated_at = ?, closed_at = ? WHERE id = ?', status, now(), closed ? now() : null, t.id);
  addNote({ ticket_id: t.id, type: 'system', body: `Status: ${t.status} → ${status}` }, actor);
  // Closing a ticket stops any running job timers.
  if (closed) for (const x of all('SELECT id FROM ticket_time WHERE ticket_id = ? AND stopped_at IS NULL', t.id)) stopTimerRow(x.id);
  emit('ticket.status_changed', { number: t.number, id: t.id, from: t.status, to: status, tracking_code: t.tracking_code, customer: { name: t.customer_name, phone: t.customer_phone, email: t.customer_email } });
  if (notify_customer && s.notify_statuses.includes(status)) {
    const fresh = getTicket(t.id);
    notify.background(notify.ticketStatus(fresh, s).then((sent) => {
      if (sent.length) addNote({ ticket_id: t.id, type: 'system', body: `Customer notified (${sent.join(', ')}): ${status}` });
    }).catch((e) => addNote({ ticket_id: t.id, type: 'system', body: `Notification failed: ${e.message}` })));
  }
  return getTicket(t.id);
}
function addNote({ ticket_id, type = 'internal', body }, actor) {
  if (!body) throw new AppError('body is required');
  if (!['internal', 'diagnostic', 'system'].includes(type)) throw new AppError('type must be internal or diagnostic');
  run('INSERT INTO ticket_notes (ticket_id, user_id, type, body) VALUES (?, ?, ?, ?)', ticket_id, actor?.id || null, type, body);
  run('UPDATE tickets SET updated_at = ? WHERE id = ?', now(), ticket_id);
  return { ok: true };
}
function addTicketItem({ ticket_id, item_id = null, description, qty = 1, unit_price, kind, tax_inclusive }, actor) {
  return tx(() => {
    const t = get('SELECT id, number, invoice_id FROM tickets WHERE id = ?', ticket_id);
    if (!t) throw notFound('Ticket');
    if (t.invoice_id) throw new AppError('Ticket is already invoiced — void the invoice first to change parts or labor');
    qty = posQty(qty);
    let item = null;
    if (item_id) { item = get('SELECT * FROM items WHERE id = ?', item_id); if (!item) throw notFound('Item'); }
    if (item && item.kind === 'device') {
      if (qty !== 1) throw new AppError('A device is added one at a time');
      // Reserve the unit now: its serial is marked sold with the ticket
      // number, so the till cannot sell the same device while it is on
      // a repair. Removing the line puts it back (removeTicketItem).
      takeSerial(item.id, t.number);
    }
    run('INSERT INTO ticket_items (ticket_id, item_id, description, qty, unit_price, unit_cost, kind, taxable, tax_inclusive) VALUES (?,?,?,?,?,?,?,?,?)',
      ticket_id, item_id, String(description || item?.name || 'Labor'), qty,
      Math.max(0, money(unit_price ?? item?.price ?? 0)), item?.cost ?? 0, kind || (item ? (item.kind === 'service' ? 'labor' : 'part') : 'labor'), item ? item.taxable : 1, tax_inclusive ? 1 : 0);
    // Parts are reserved from stock the moment they are attached to a repair.
    if (item && item.kind !== 'service') adjustStock({ item_id, qty: -qty, reason: 'Used in repair', ref: t.number }, actor);
    return getTicket(ticket_id);
  });
}
// Flip the per-line "taxes incluses" flag — and change a line's price —
// on a repair line, before the ticket is invoiced. The price itself is
// the shop's call (a part taken below catalog price, a labor discount):
// it never changes once the ticket is invoiced.
function updateTicketItem({ ticket_id, line_id, tax_inclusive, unit_price }, actor) {
  return tx(() => {
    const line = get('SELECT * FROM ticket_items WHERE id = ? AND ticket_id = ?', line_id, ticket_id);
    if (!line) throw notFound('Line');
    const t = get('SELECT id, invoice_id FROM tickets WHERE id = ?', ticket_id);
    if (!t) throw notFound('Ticket');
    if (t.invoice_id) throw new AppError('Ticket is already invoiced — void the invoice first to change parts or labor');
    const sets = []; const vals = [];
    if (tax_inclusive !== undefined && tax_inclusive !== null) { sets.push('tax_inclusive = ?'); vals.push(tax_inclusive ? 1 : 0); }
    if (unit_price !== undefined && unit_price !== null) { sets.push('unit_price = ?'); vals.push(Math.max(0, money(unit_price))); }
    if (!sets.length) return getTicket(ticket_id);
    run(`UPDATE ticket_items SET ${sets.join(', ')} WHERE id = ?`, ...vals, line_id);
    return getTicket(ticket_id);
  });
}
function removeTicketItem({ ticket_id, line_id }, actor) {
  return tx(() => {
    const line = get('SELECT * FROM ticket_items WHERE id = ? AND ticket_id = ?', line_id, ticket_id);
    if (!line) throw notFound('Line');
    const t = get('SELECT number, invoice_id FROM tickets WHERE id = ?', ticket_id);
    if (t.invoice_id) throw new AppError('Ticket is already invoiced — void the invoice first to change parts or labor');
    if (line.item_id && get("SELECT 1 FROM items WHERE id = ? AND kind <> 'service'", line.item_id)) adjustStock({ item_id: line.item_id, qty: line.qty, reason: 'Removed from repair', ref: t.number }, actor);
    // A device taken off a repair goes back in stock with its serial.
    if (line.item_id && get("SELECT 1 FROM items WHERE id = ? AND kind = 'device'", line.item_id)) returnSerial(line.item_id, t.number);
    run('DELETE FROM ticket_items WHERE id = ?', line_id);
    return getTicket(ticket_id);
  });
}
// ---------------------------------------------------------------- deposits (money taken before the invoice exists)
function addDeposit({ ticket_id, amount, method = 'cash', reference = '' }, actor) {
  const t = get('SELECT id, number, invoice_id FROM tickets WHERE id = ?', ticket_id);
  if (!t) throw notFound('Ticket');
  if (t.invoice_id) throw new AppError('Ticket is already invoiced — take the payment on the invoice instead');
  const amt = money(amount);
  if (!(amt > 0)) throw new AppError('Deposit amount must be greater than zero');
  if (method === 'store_credit') throw new AppError('Use store credit when paying the invoice');
  run('INSERT INTO ticket_deposits (ticket_id, method, amount, reference, user_id) VALUES (?,?,?,?,?)', t.id, method, amt, reference, actor?.id || null);
  addNote({ ticket_id: t.id, type: 'system', body: `Deposit ${amt.toFixed(2)} (${method}) received` }, actor);
  emit('ticket.deposit', { ticket: t.number, amount: amt, method });
  return getTicket(t.id);
}
function removeDeposit({ ticket_id, deposit_id }, actor) {
  const d = get('SELECT * FROM ticket_deposits WHERE id = ? AND ticket_id = ?', deposit_id, ticket_id);
  if (!d) throw notFound('Deposit');
  if (d.invoice_id) throw new AppError('Deposit is already applied to an invoice');
  run('DELETE FROM ticket_deposits WHERE id = ?', d.id);
  addNote({ ticket_id, type: 'system', body: `Deposit ${d.amount.toFixed(2)} (${d.method}) refunded/removed` }, actor);
  return getTicket(ticket_id);
}

// ---------------------------------------------------------------- job timer (time spent per ticket per technician)
function stopTimerRow(id) {
  const x = get('SELECT * FROM ticket_time WHERE id = ?', id);
  if (!x || x.stopped_at) return;
  const end = now();
  run('UPDATE ticket_time SET stopped_at = ?, minutes = ? WHERE id = ?', end, Math.max(0, (Date.parse(end) - Date.parse(x.started_at)) / 60000), id);
}
function ticketTimer({ ticket_id, action }, actor) {
  if (!actor?.id) throw new AppError('Timers need a signed-in user');
  if (!get('SELECT 1 FROM tickets WHERE id = ?', ticket_id)) throw notFound('Ticket');
  return tx(() => {
    const running = get('SELECT * FROM ticket_time WHERE user_id = ? AND stopped_at IS NULL', actor.id);
    if (action === 'start') {
      // One running timer per person: starting a new job pauses the previous one.
      if (running && running.ticket_id === Number(ticket_id)) return getTicket(ticket_id);
      if (running) stopTimerRow(running.id);
      run('INSERT INTO ticket_time (ticket_id, user_id, started_at) VALUES (?,?,?)', ticket_id, actor.id, now());
    } else if (running && running.ticket_id === Number(ticket_id)) stopTimerRow(running.id);
    return getTicket(ticket_id);
  });
}
function addManualTime({ ticket_id, minutes, user_id }, actor) {
  const m = Number(minutes);
  if (!(m > 0)) throw new AppError('minutes must be greater than zero');
  const uid = int(user_id) || actor?.id;
  if (!uid) throw new AppError('user_id is required');
  if (!get('SELECT 1 FROM tickets WHERE id = ?', ticket_id)) throw notFound('Ticket');
  if (!get('SELECT 1 FROM users WHERE id = ?', uid)) throw new AppError('Unknown technician');
  if (m > 24 * 60) throw new AppError('That is more than 24 hours — split it into separate entries');
  const end = now();
  run('INSERT INTO ticket_time (ticket_id, user_id, started_at, stopped_at, minutes) VALUES (?,?,?,?,?)', ticket_id, uid, new Date(Date.parse(end) - m * 60000).toISOString(), end, m);
  return getTicket(ticket_id);
}
function runningTimer(user) {
  if (!user?.id) return null;
  return get('SELECT tt.ticket_id, tt.started_at, t.number FROM ticket_time tt JOIN tickets t ON t.id = tt.ticket_id WHERE tt.user_id = ? AND tt.stopped_at IS NULL', user.id) || null;
}

function publicTicket(code) {
  const t = get('SELECT id FROM tickets WHERE tracking_code = ?', String(code || ''));
  if (!t) throw notFound('Ticket');
  const full = getTicket(t.id);
  const s = getSettings();
  return {
    number: full.number, status: full.status, statuses: s.ticket_statuses.filter((x) => x !== 'Cancelled'),
    device: [full.brand, full.model].filter(Boolean).join(' ') || full.device_type, issue: full.issue,
    estimate: full.estimate, due_date: full.due_date, created_at: full.created_at, updated_at: full.updated_at,
    updates: full.notes.filter((n) => n.type === 'diagnostic').map((n) => ({ body: n.body, at: n.created_at })),
    currency: s.currency,
    store: { name: s.store_name, phone: s.store_phone, address: s.store_address, hours: s.store_hours },
  };
}

// ---------------------------------------------------------------- invoices / POS
// Each tax applies to the same taxable base, rounded to the cent separately.
// A line is tax-inclusive when its own tax_inclusive flag is set (or when
// opts.tax_inclusive is set, the legacy whole-invoice flag: every line is
// then inclusive). An inclusive line's price already includes the taxes:
// its base is extracted per line (price ÷ (1 + sum of active rates)).
// The discount is shared pro-rata between lines by gross amount and
// applies before extraction on inclusive lines, exactly like the old
// whole-invoice logic but per line. Non-taxable lines keep their price
// as-is. The total stays the price the customer pays: inclusive lines
// pay their net amount, exclusive lines pay net + tax on their base.
function calcTotals(lines, discount, taxes, opts = {}) {
  const list = Array.isArray(taxes) ? taxes : [];
  const rateSum = list.reduce((a, t) => a + (Number(t.rate) || 0) / 100, 0);
  const gross = money(lines.reduce((a, l) => a + l.qty * l.unit_price, 0));
  const d = Math.min(Math.max(0, money(discount)), gross);
  const breakdownFor = (taxable) => list.map((t) => ({ name: t.name, rate: t.rate, amount: money(taxable * (t.rate / 100)) })).filter((t) => t.amount > 0);
  const isInclusive = (l) => (opts.tax_inclusive || l.tax_inclusive) ? 1 : 0;
  if (!lines.some(isInclusive)) {
    // No inclusive line: the original tax-exclusive path, unchanged.
    const grossTaxable = lines.reduce((a, l) => a + (l.taxable ? l.qty * l.unit_price : 0), 0);
    const subtotal = gross;
    const taxable = Math.max(0, grossTaxable - (subtotal ? d * (grossTaxable / subtotal) : 0));
    const breakdown = breakdownFor(taxable);
    const tax = money(breakdown.reduce((a, t) => a + t.amount, 0));
    return { subtotal, discount: d, taxes: breakdown, tax, total: money(subtotal - d + tax) };
  }
  let subtotal = 0; let taxableBase = 0; let exclusiveBase = 0; let netSum = 0;
  for (const l of lines) {
    const g = l.qty * l.unit_price;
    const net = g - (gross ? d * (g / gross) : 0);
    netSum += net;
    if (l.taxable && isInclusive(l)) {
      const base = money(net / (1 + rateSum));
      subtotal += base; taxableBase += base;
    } else {
      subtotal += net;
      if (l.taxable) { taxableBase += net; exclusiveBase += net; }
    }
  }
  subtotal = money(subtotal);
  const breakdown = breakdownFor(money(taxableBase));
  const tax = money(breakdown.reduce((a, t) => a + t.amount, 0));
  // Tax on the exclusive lines only: inclusive lines already carry theirs.
  const exclTax = money(list.reduce((a, t) => a + money(exclusiveBase * (t.rate / 100)), 0));
  return { subtotal, discount: d, taxes: breakdown, tax, total: money(netSum + exclTax) };
}
function createInvoice({ customer_id = null, ticket_id = null, lines = [], discount = 0, notes = '', payments = [], tax_inclusive = false, ticket_tax_inclusive, date = null }, actor) {
  // Optional backdating (manager only, never future): the invoice and the
  // payments taken with it are stamped on that shop-local day.
  const vDate = date ? validateInvoiceDate(date, actor) : null;
  const invoiceTs = vDate && vDate !== localToday() ? timestampForLocalDate(vDate) : null;
  const s = getSettings();
  // The POS sells a ticket as one cart line: its TTC box overrides the
  // ticket lines' own flags for this invoice, so the till total and the
  // invoice total agree. Undefined keeps the ticket lines' own flags
  // (ticket-page invoices and MCP).
  const ticketTaxIncl = ticket_tax_inclusive === undefined || ticket_tax_inclusive === null ? undefined : !!ticket_tax_inclusive;
  return tx(() => {
    if (!Array.isArray(lines)) throw new AppError('lines must be a list');
    if (!Array.isArray(payments)) throw new AppError('payments must be a list');
    // Lines sent by a client are always retail lines: only the ticket's own parts may skip the stock deduction.
    const clientLines = lines.map((l) => ({ ...(l && typeof l === 'object' ? l : {}), from_ticket: false }));
    let finalLines = clientLines;
    let ticketNo = '';
    if (ticket_id) {
      const t = getTicket(ticket_id);
      if (t.invoice_id) throw new AppError(`Ticket already invoiced (${get('SELECT number FROM invoices WHERE id = ?', t.invoice_id)?.number})`);
      ticket_id = t.id;
      ticketNo = t.number;
      customer_id = t.customer_id; // a ticket is always invoiced to its own customer (deposits and credit follow it)
      finalLines = [...t.items.map((i) => ({ item_id: i.item_id, description: i.description, qty: i.qty, unit_price: i.unit_price, unit_cost: i.unit_cost, taxable: i.taxable, tax_inclusive: i.tax_inclusive, from_ticket: true })), ...clientLines];
      // A ticket with no parts or labor bills its estimate — even when
      // retail lines are added. The old "only when nothing else" rule
      // silently dropped the repair (estimate 149,99 $ + a 20 $ screen
      // protector invoiced 20 $).
      if (!t.items.length && t.estimate) finalLines = [{ description: `Repair ${t.number}: ${t.brand} ${t.model} – ${t.issue}`, qty: 1, unit_price: t.estimate, taxable: 1, from_ticket: true }, ...finalLines];
    } else if (customer_id != null && customer_id !== '') {
      if (!get('SELECT 1 FROM customers WHERE id = ?', int(customer_id, -1))) throw notFound('Customer');
      customer_id = int(customer_id);
    } else customer_id = null;
    if (!finalLines.length) throw new AppError('Invoice needs at least one line');
    // A device claimed twice on one invoice (two cart lines, or the till
    // plus a ticket line) must fail: both lines would otherwise find the
    // same in-stock serial.
    const claimedSerials = new Set();
    const norm = finalLines.map((l) => {
      const item = l.item_id ? get('SELECT * FROM items WHERE id = ?', l.item_id) : null;
      if (l.item_id && !item) throw notFound('Item');
      const qty = l.from_ticket ? num(l.qty, 1) : posQty(l.qty ?? 1);
      let description = String(l.description || item?.name || 'Item');
      let device_serial_id = null;
      if (item?.kind === 'device') {
        if (qty !== 1) throw new AppError('A device sells one at a time');
        let s;
        if (l.from_ticket) {
          // Attached to the repair earlier: its serial was marked sold
          // with the ticket number, so the till could not sell it meanwhile.
          s = get(`SELECT * FROM serials WHERE item_id = ? AND status = 'sold' AND ref = ? ORDER BY id LIMIT 1`, item.id, ticketNo);
          if (!s) throw new AppError(`${item.name} is no longer on this ticket`);
        } else {
          s = get(`SELECT * FROM serials WHERE item_id = ? AND status = 'in_stock' ORDER BY id LIMIT 1`, item.id);
          if (!s || claimedSerials.has(s.id)) throw new AppError(`${item.name} is already sold`);
          claimedSerials.add(s.id);
          device_serial_id = s.id;
        }
        // The facts are appended server-side, after whatever the cashier
        // typed in the description box — the serial can never be erased
        // at the till, and it prints on the invoice and the 80 mm receipt.
        const facts = [`IMEI ${s.serial}`];
        if (item.battery_pct !== null && item.battery_pct !== undefined && item.battery_pct !== '') facts.push(`Batterie ${item.battery_pct}%`);
        if (item.grade) facts.push(`Grade ${item.grade}`);
        description = `${description} — ${facts.join(' · ')}`;
      }
      return {
        item_id: item?.id || null, description, qty,
        unit_price: Math.max(0, money(l.unit_price ?? item?.price ?? 0)), unit_cost: Math.max(0, num(l.unit_cost ?? item?.cost ?? 0)),
        taxable: l.taxable ?? item?.taxable ?? 1 ? 1 : 0, from_ticket: !!l.from_ticket, device_serial_id,
        // Per line (the whole-invoice flag marks every line). A POS ticket
        // sale overrides the ticket lines' own flags with the cart line's
        // TTC box, so the till total and the invoice total agree.
        tax_inclusive: (l.from_ticket && ticketTaxIncl !== undefined ? ticketTaxIncl : (tax_inclusive || l.tax_inclusive)) ? 1 : 0,
      };
    });
    const totals = calcTotals(norm, discount, getTaxes(s), { tax_inclusive });
    const number = nextNumber('invoices', s.invoice_prefix);
    // The invoice flag records that at least one line is tax-inclusive,
    // so the note reprints; old invoices keep the flag they were saved with.
    const anyInclusive = norm.some((l) => l.tax_inclusive) ? 1 : 0;
    const r = invoiceTs
      ? run('INSERT INTO invoices (number, customer_id, ticket_id, subtotal, discount, tax, taxes, total, notes, created_by, tax_inclusive, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        number, customer_id, ticket_id, totals.subtotal, totals.discount, totals.tax, JSON.stringify(totals.taxes), totals.total, notes, actor?.id || null, anyInclusive, invoiceTs)
      : run('INSERT INTO invoices (number, customer_id, ticket_id, subtotal, discount, tax, taxes, total, notes, created_by, tax_inclusive) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        number, customer_id, ticket_id, totals.subtotal, totals.discount, totals.tax, JSON.stringify(totals.taxes), totals.total, notes, actor?.id || null, anyInclusive);
    const id = Number(r.lastInsertRowid);
    for (const l of norm) {
      run('INSERT INTO invoice_lines (invoice_id, item_id, description, qty, unit_price, unit_cost, taxable, from_ticket, tax_inclusive) VALUES (?,?,?,?,?,?,?,?,?)',
        id, l.item_id, l.description, l.qty, l.unit_price, l.unit_cost, l.taxable, l.from_ticket ? 1 : 0, l.tax_inclusive);
      // Retail sales take stock now; ticket parts were already taken when attached to the repair.
      if (l.item_id && !l.from_ticket && get("SELECT 1 FROM items WHERE id = ? AND kind <> 'service'", l.item_id)) adjustStock({ item_id: l.item_id, qty: -l.qty, reason: 'Sale', ref: number }, actor);
      // The device is sold now: its serial leaves stock with this invoice
      // as ref, so voiding the sale can put it back.
      if (l.device_serial_id) run(`UPDATE serials SET status = 'sold', ref = ? WHERE id = ?`, number, l.device_serial_id);
    }
    if (ticket_id) {
      run('UPDATE tickets SET invoice_id = ? WHERE id = ?', id, ticket_id);
      addNote({ ticket_id, type: 'system', body: `Invoice ${number} created (${totals.total.toFixed(2)})` }, actor);
    }
    if (ticket_id) {
      // Deposits taken at check-in become payments on the invoice.
      for (const d of all('SELECT * FROM ticket_deposits WHERE ticket_id = ? AND invoice_id IS NULL', ticket_id)) {
        run('INSERT INTO payments (invoice_id, method, amount, reference, user_id, created_at, deposit_id) VALUES (?,?,?,?,?,?,?)', id, d.method, d.amount, `Deposit${d.reference ? ' – ' + d.reference : ''}`, d.user_id, d.created_at, d.id);
        run('UPDATE ticket_deposits SET invoice_id = ? WHERE id = ?', id, d.id);
      }
      syncPaid(id);
      // A deposit bigger than the bill: the difference goes to the customer's store credit.
      const over = money(get('SELECT paid - total AS o FROM invoices WHERE id = ?', id).o);
      if (over > 0 && customer_id) {
        run('UPDATE customers SET store_credit = store_credit + ? WHERE id = ?', over, customer_id);
        addNote({ ticket_id, type: 'system', body: `Deposit exceeded the invoice by ${over.toFixed(2)} — added to the customer's store credit` }, actor);
        audit(actor?.name, 'store_credit', { customer_id, amount: over, reason: `Excess deposit ${number}` });
      }
    }
    for (const p of payments) {
      const bal = money(get('SELECT total - paid AS b FROM invoices WHERE id = ?', id).b);
      if (bal <= 0 && p.amount == null) continue; // already covered (e.g. by a deposit)
      recordPayment({ invoice_id: id, ...p, created_at: invoiceTs || undefined }, actor);
    }
    audit(actor?.name, 'invoice.create', number);
    const inv = getInvoice(id);
    emit('invoice.created', inv);
    return inv;
  });
}
function getInvoice(idOrNumber) {
  const inv = get(`SELECT i.*, c.first_name || ' ' || c.last_name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
                          c.address AS customer_address, t.number AS ticket_number, t.warranty_days
                   FROM invoices i LEFT JOIN customers c ON c.id = i.customer_id LEFT JOIN tickets t ON t.id = i.ticket_id
                   WHERE i.id = ? OR i.number = ?`, Number(idOrNumber) || -1, String(idOrNumber));
  if (!inv) throw notFound('Invoice');
  try { inv.taxes = JSON.parse(inv.taxes || '[]'); } catch { inv.taxes = []; }
  // Invoices written before the taxes column existed only carry the total.
  if (!inv.taxes.length && inv.tax > 0) inv.taxes = [{ name: 'Tax', rate: null, amount: inv.tax }];
  inv.lines = all('SELECT * FROM invoice_lines WHERE invoice_id = ?', inv.id);
  inv.payments = all('SELECT * FROM payments WHERE invoice_id = ? ORDER BY id', inv.id);
  inv.balance = Math.max(0, money(inv.total - inv.paid));
  inv.overpaid = Math.max(0, money(inv.paid - inv.total));
  return inv;
}
function listInvoices({ q = '', status = '', from = '', to = '', limit = 200 } = {}) {
  const like = `%${q}%`;
  from = isDate(dateOnly(from)) ? dateOnly(from) : ''; to = isDate(dateOnly(to)) ? dateOnly(to) : '';
  return all(`SELECT i.id, i.number, i.status, i.total, i.paid, i.created_at, i.ticket_id,
                     c.first_name || ' ' || c.last_name AS customer_name
              FROM invoices i LEFT JOIN customers c ON c.id = i.customer_id
              WHERE (? = '' OR i.number LIKE ? OR c.first_name || ' ' || c.last_name LIKE ?)
                AND (? = '' OR i.status = ?) AND (? = '' OR ${localDay('i.created_at')} >= ?) AND (? = '' OR ${localDay('i.created_at')} <= ?)
              ORDER BY i.id DESC LIMIT ?`, q, like, like, status, status, from, from, to, to, lim(limit, 200));
}
function syncPaid(invoiceId) {
  const inv = get('SELECT total FROM invoices WHERE id = ?', invoiceId);
  const paid = money(get('SELECT COALESCE(SUM(amount),0) AS p FROM payments WHERE invoice_id = ?', invoiceId).p);
  run("UPDATE invoices SET paid = ?, status = CASE WHEN status = 'void' THEN 'void' WHEN ? >= total THEN 'paid' WHEN ? > 0 THEN 'partial' ELSE 'unpaid' END WHERE id = ?", paid, paid, paid, invoiceId);
  const after = get('SELECT status, ticket_id FROM invoices WHERE id = ?', invoiceId);
  if (after.status === 'paid' && after.ticket_id) maybeCompleteTicket(after.ticket_id);
  return inv;
}
// A repair is closed the moment its invoice is paid in full — whether the
// payment lands at invoicing (till, or a deposit that covers the bill) or
// later, on the invoice. Every path that pays an invoice goes through
// syncPaid, so this is the one place that closes tickets. Voiding never
// completes: syncPaid keeps a void invoice void.
function maybeCompleteTicket(ticketId) {
  const t = get('SELECT id, status FROM tickets WHERE id = ?', ticketId);
  if (!t) return;
  if (getSettings().closed_statuses.includes(t.status)) return; // already Completed/Cancelled
  setTicketStatus({ ticket_id: t.id, status: 'Completed', notify_customer: false }, null);
}
function recordPayment({ invoice_id, method = 'cash', amount, reference = '', created_at = null }, actor) {
  // A backdated payment stamp only ever comes from a manager backdating
  // the whole invoice; never accept one from a plain payment request.
  if (created_at && !isManager(actor)) throw new AppError('Only a manager can backdate a payment', 403);
  return tx(() => {
    const inv = getInvoice(invoice_id);
    if (inv.status === 'void') throw new AppError('Invoice is void');
    // 'debit' and 'credit' replaced 'card' at the till (lot 7): a card sale is
    // now recorded as the debit or credit it really was. 'card' stays valid
    // for invoices paid before that change, and for the seed data.
    if (!['cash', 'debit', 'credit', 'card', 'transfer', 'store_credit', 'other'].includes(method)) throw new AppError('method must be cash, debit, credit, card, transfer, store_credit or other');
    const amt = money(amount ?? inv.balance);
    if (!(amt > 0)) throw new AppError('Payment amount must be greater than zero');
    if (amt > inv.balance + 0.004) throw new AppError(`Amount is more than the balance due (${inv.balance.toFixed(2)})`);
    if (method === 'store_credit') {
      if (!inv.customer_id) throw new AppError('Attach a customer to use store credit');
      const c = get('SELECT store_credit FROM customers WHERE id = ?', inv.customer_id);
      if (!c || c.store_credit < amt - 0.004) throw new AppError('Not enough store credit');
      run('UPDATE customers SET store_credit = store_credit - ? WHERE id = ?', amt, inv.customer_id);
    }
    if (created_at) run('INSERT INTO payments (invoice_id, method, amount, reference, user_id, created_at) VALUES (?,?,?,?,?,?)', inv.id, method, amt, String(reference || ''), actor?.id || null, created_at);
    else run('INSERT INTO payments (invoice_id, method, amount, reference, user_id) VALUES (?,?,?,?,?)', inv.id, method, amt, String(reference || ''), actor?.id || null);
    syncPaid(inv.id);
    const after = getInvoice(inv.id);
    if (after.status === 'paid') emit('invoice.paid', { number: after.number, total: after.total, customer: after.customer_name });
    return after;
  });
}
function voidInvoice(id, actor) {
  return tx(() => {
    const inv = getInvoice(id);
    if (inv.status === 'void') return inv;
    // If an excess deposit became store credit and the customer has already spent it, voiding would hand the credit out twice.
    if (inv.ticket_id && inv.customer_id && inv.payments.some((p) => p.deposit_id)) {
      const deposits = money(inv.payments.filter((p) => p.deposit_id).reduce((a, p) => a + p.amount, 0));
      const granted = money(deposits - inv.total);
      const bal = get('SELECT store_credit FROM customers WHERE id = ?', inv.customer_id)?.store_credit || 0;
      if (granted > 0 && bal < granted - 0.004) throw new AppError(`Can't void: ${granted.toFixed(2)} of this ticket's deposit became store credit and the customer has already used ${money(granted - bal).toFixed(2)} of it. Void the invoice that used the credit first, or adjust the customer's store credit.`);
    }
    // Return stock for retail lines (parts copied from a ticket stay on the ticket).
    for (const l of inv.lines) {
      if (!l.item_id || l.from_ticket) continue;
      const kind = get('SELECT kind FROM items WHERE id = ?', l.item_id)?.kind;
      if (kind && kind !== 'service') adjustStock({ item_id: l.item_id, qty: l.qty, reason: 'Void', ref: inv.number }, actor);
      // Undoing a device sale puts its serial back in stock.
      if (kind === 'device') returnSerial(l.item_id, inv.number);
    }
    // Store credit spent on this invoice goes back to the customer.
    const credit = money(inv.payments.filter((p) => p.method === 'store_credit').reduce((a, p) => a + p.amount, 0));
    if (credit > 0 && inv.customer_id) run('UPDATE customers SET store_credit = store_credit + ? WHERE id = ?', credit, inv.customer_id);
    run("UPDATE invoices SET status = 'void' WHERE id = ?", inv.id);
    if (inv.ticket_id) {
      run('UPDATE tickets SET invoice_id = NULL WHERE id = ?', inv.ticket_id);
      // Deposits go back onto the ticket so they apply to the replacement invoice.
      run('DELETE FROM payments WHERE invoice_id = ? AND deposit_id IS NOT NULL', inv.id);
      run('UPDATE ticket_deposits SET invoice_id = NULL WHERE invoice_id = ?', inv.id);
      // Excess deposit that became store credit is taken back, since the deposit returns to the ticket.
      const excess = money(get('SELECT COALESCE(SUM(amount),0) AS a FROM ticket_deposits WHERE ticket_id = ? AND invoice_id IS NULL', inv.ticket_id).a - inv.total);
      if (excess > 0 && inv.customer_id && inv.payments.some((p) => p.deposit_id)) run('UPDATE customers SET store_credit = MAX(0, store_credit - ?) WHERE id = ?', excess, inv.customer_id);
      syncPaid(inv.id);
    }
    const refundDue = money(inv.payments.filter((p) => !p.deposit_id && p.method !== 'store_credit').reduce((a, p) => a + p.amount, 0));
    if (refundDue > 0) audit(actor?.name, 'invoice.void.refund_due', { invoice: inv.number, amount: refundDue });
    if (inv.ticket_id) addNote({ ticket_id: inv.ticket_id, type: 'system', body: `Invoice ${inv.number} voided${credit ? `; ${credit.toFixed(2)} store credit returned` : ''}${refundDue ? `; ${refundDue.toFixed(2)} paid by cash/card — refund the customer or take it on the new invoice` : ''}` }, actor);
    emit('invoice.voided', { number: inv.number });
    audit(actor?.name, 'invoice.void', inv.number);
    return getInvoice(inv.id);
  });
}
// Move an invoice to another shop-local day (manager only). The invoice
// and its payments shift by the same whole days, keeping their times, so
// revenue (by invoice date) and money received (by payment date) both
// land on the chosen day. Deposit payments keep their original date:
// that money really was received the day the deposit was taken.
function setInvoiceDate(id, date, actor) {
  if (!isManager(actor)) throw new AppError('Only a manager can change an invoice date', 403);
  const target = validateInvoiceDate(date, actor);
  return tx(() => {
    const inv = getInvoice(id);
    if (inv.status === 'void') throw new AppError('Invoice is void');
    const current = localDayOfTs(inv.created_at);
    const delta = Math.round((Date.parse(target) - Date.parse(current)) / 864e5);
    if (!delta) return inv;
    run('UPDATE invoices SET created_at = ? WHERE id = ?', shiftTsDays(inv.created_at, delta), inv.id);
    for (const p of inv.payments) {
      if (p.deposit_id) continue;
      run('UPDATE payments SET created_at = ? WHERE id = ?', shiftTsDays(p.created_at, delta), p.id);
    }
    audit(actor?.name, 'invoice.date', { invoice: inv.number, from: current, to: target });
    if (inv.ticket_id) addNote({ ticket_id: inv.ticket_id, type: 'system', body: `Invoice ${inv.number} date changed from ${current} to ${target}` }, actor);
    return getInvoice(inv.id);
  });
}
// Correct the cost recorded on one line of an issued invoice. The line
// carries a snapshot of the item's cost from the moment of the sale and
// the profit reports (Reports, Daily) read that snapshot, so an item
// entered in inventory with its purchase cost missing (0) reports its
// whole sale price as profit, with no way to repair the record: ticket
// lines lock at invoicing and invoice lines were frozen entirely. Only
// the cost moves — never the price, the taxes or the payments — and a
// void invoice's lines stay frozen with it.
function setInvoiceLineCost({ invoice_id, line_id, unit_cost }, actor) {
  if (!isManager(actor)) throw new AppError('Only a manager can correct an invoice line cost', 403);
  if (unit_cost === undefined || unit_cost === null || unit_cost === '') throw new AppError('unit_cost is required');
  if (!Number.isFinite(Number(unit_cost))) throw new AppError('unit_cost must be a number');
  const cost = money(unit_cost);
  if (!(cost >= 0)) throw new AppError('Cost cannot be negative');
  return tx(() => {
    const inv = getInvoice(invoice_id);
    if (inv.status === 'void') throw new AppError('Invoice is void — its lines can no longer be changed');
    const line = inv.lines.find((l) => l.id === Number(line_id));
    if (!line) throw notFound('Line');
    if (line.unit_cost === cost) return inv;
    run('UPDATE invoice_lines SET unit_cost = ? WHERE id = ?', cost, line.id);
    audit(actor?.name, 'invoice.line_cost', { invoice: inv.number, line: line.id, from: line.unit_cost, to: cost });
    if (inv.ticket_id) addNote({ ticket_id: inv.ticket_id, type: 'system', body: `Invoice ${inv.number}: cost of "${line.description}" corrected from ${line.unit_cost} to ${cost}` }, actor);
    return getInvoice(inv.id);
  });
}
function addStoreCredit({ customer_id, amount, reason = '' }, actor) {
  const amt = money(amount);
  if (!amt) throw new AppError('Amount must be a non-zero number');
  const c = get('SELECT store_credit FROM customers WHERE id = ?', customer_id);
  if (!c) throw notFound('Customer');
  if (c.store_credit + amt < -0.004) throw new AppError('Store credit cannot go below zero');
  run('UPDATE customers SET store_credit = store_credit + ? WHERE id = ?', amt, customer_id);
  audit(actor?.name, 'store_credit', { customer_id, amount: amt, reason });
  return getCustomer(customer_id);
}

// ---------------------------------------------------------------- purchase orders
function listPOs() {
  return all(`SELECT p.*, (SELECT SUM(qty * unit_cost) FROM po_lines WHERE po_id = p.id) AS total,
                     (SELECT COUNT(*) FROM po_lines WHERE po_id = p.id) AS line_count
              FROM purchase_orders p ORDER BY id DESC`);
}
function getPO(id) {
  const po = get('SELECT * FROM purchase_orders WHERE id = ?', id);
  if (!po) throw notFound('Purchase order');
  po.lines = all(`SELECT l.*, i.name, i.sku, i.supplier_sku, i.stock FROM po_lines l JOIN items i ON i.id = l.item_id WHERE po_id = ?`, id);
  po.total = money(po.lines.reduce((a, l) => a + l.qty * l.unit_cost, 0));
  return po;
}
function createPO({ supplier, notes = '', lines = [] }) {
  supplier = supplier ?? defaultSupplier();
  const s = getSettings();
  return tx(() => {
    const r = run('INSERT INTO purchase_orders (number, supplier, notes) VALUES (?, ?, ?)', nextNumber('purchase_orders', s.po_prefix), supplier, notes);
    const id = Number(r.lastInsertRowid);
    for (const l of lines) {
      const item = get('SELECT cost FROM items WHERE id = ?', l.item_id);
      if (!item) throw notFound('Item');
      run('INSERT INTO po_lines (po_id, item_id, qty, unit_cost) VALUES (?,?,?,?)', id, l.item_id, posQty(l.qty ?? 1), Math.max(0, num(l.unit_cost ?? item.cost)));
    }
    return getPO(id);
  });
}
function setPOStatus(id, status) {
  if (!['draft', 'ordered', 'cancelled'].includes(status)) throw new AppError('Use receivePO to receive');
  const po = getPO(id);
  if (['received', 'partial'].includes(po.status)) throw new AppError('This purchase order has already been (partly) received');
  run('UPDATE purchase_orders SET status = ? WHERE id = ?', status, id);
  return getPO(id);
}
function receivePO({ po_id, lines }, actor) {
  // lines: [{line_id, qty}] — omitted means "receive everything outstanding" (GRN)
  return tx(() => {
    const po = getPO(po_id);
    if (po.status === 'cancelled') throw new AppError('This purchase order is cancelled');
    if (po.status === 'received') throw new AppError('This purchase order is already fully received');
    const todo = lines?.length ? lines : po.lines.map((l) => ({ line_id: l.id, qty: l.qty - l.received_qty }));
    for (const { line_id, qty: rawQty } of todo) {
      const l = po.lines.find((x) => x.id === Number(line_id));
      if (!l) throw new AppError(`Line ${line_id} is not on this purchase order`);
      const qty = num(rawQty);
      if (qty === 0) continue;
      if (qty < 0) throw new AppError('Received quantity cannot be negative');
      run('UPDATE po_lines SET received_qty = received_qty + ? WHERE id = ?', qty, line_id);
      adjustStock({ item_id: l.item_id, qty, reason: 'PO received', ref: po.number }, actor);
      if (l.unit_cost) run('UPDATE items SET cost = ? WHERE id = ?', l.unit_cost, l.item_id);
    }
    const after = getPO(po_id);
    const full = after.lines.every((l) => l.received_qty >= l.qty);
    run('UPDATE purchase_orders SET status = ?, received_at = ? WHERE id = ?', full ? 'received' : 'partial', full ? now() : null, po_id);
    return getPO(po_id);
  });
}

// ---------------------------------------------------------------- reorder helper (Parts4Cells links only when enabled)
const defaultSupplier = () => (getSettings().p4c_enabled ? 'Parts4Cells' : '');
function partsOrderList() {
  const s = getSettings();
  const low = searchItems({ low: true, limit: 500 });
  const tpl = s.p4c_enabled ? (s.p4c_search_url || DEFAULT_SETTINGS.p4c_search_url) : '';
  return low.map((i) => {
    const qty = Math.max(1, Math.ceil((i.min_stock || 1) * 2 - i.stock));
    const query = i.supplier_sku || i.name;
    return {
      item_id: i.id, name: i.name, sku: i.sku, supplier_sku: i.supplier_sku, stock: i.stock, min_stock: i.min_stock,
      suggested_qty: qty, supplier: i.supplier || '', ...(tpl ? { parts4cells_url: tpl.replace('{query}', encodeURIComponent(query)) } : {}),
    };
  });
}

// ---------------------------------------------------------------- appointments
function listAppointments({ from = '', to = '' } = {}) {
  return all(`SELECT a.*, t.number AS ticket_number, COALESCE(c.first_name || ' ' || c.last_name, a.name) AS customer_name, COALESCE(c.phone, a.phone) AS customer_phone
              FROM appointments a LEFT JOIN customers c ON c.id = a.customer_id
              LEFT JOIN tickets t ON t.id = a.ticket_id
              WHERE (? = '' OR date(a.starts_at) >= ?) AND (? = '' OR date(a.starts_at) <= ?) AND a.status <> 'cancelled'
              ORDER BY a.starts_at`, dateOnly(from), dateOnly(from), dateOnly(to), dateOnly(to));
}
function bookAppointment({ customer_id = null, name = '', phone = '', starts_at, minutes = 30, title = '', notes = '', source = 'staff' }, actor) {
  if (!starts_at || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(starts_at)) throw new AppError('starts_at is required as local date-time, e.g. 2026-11-05T14:30');
  starts_at = String(starts_at).slice(0, 16);
  minutes = Math.max(5, int(minutes, 30));
  if (!customer_id && phone) customer_id = get("SELECT id FROM customers WHERE replace(phone,'-','') = replace(?,'-','')", phone)?.id || null;
  const r = run('INSERT INTO appointments (customer_id, name, phone, starts_at, minutes, title, notes, source) VALUES (?,?,?,?,?,?,?,?)',
    customer_id, name, phone, starts_at, minutes, title, notes, source);
  audit(actor?.name, 'appointment.book', starts_at);
  const appt = get('SELECT * FROM appointments WHERE id = ?', Number(r.lastInsertRowid));
  emit('appointment.booked', appt);
  return appt;
}
function updateAppointment(id, data) {
  if ('status' in data && !['booked', 'done', 'cancelled', 'no_show'].includes(data.status)) throw new AppError('status must be booked, done, cancelled or no_show');
  if ('starts_at' in data && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(data.starts_at)) throw new AppError('starts_at must look like 2026-11-05T14:30');
  if ('minutes' in data) data.minutes = Math.max(5, int(data.minutes, 30));
  if (!get('SELECT 1 FROM appointments WHERE id = ?', id)) throw notFound('Appointment');
  const f = ['starts_at', 'minutes', 'title', 'notes', 'status'].filter((k) => k in data);
  if (f.length) run(`UPDATE appointments SET ${f.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...f.map((k) => data[k]), id);
  return get('SELECT * FROM appointments WHERE id = ?', id);
}
// An Amelia title is "<service> <model>" ("Screen Repair Econo
// Pixel 8"). The model is the price list's own model name sitting at
// the end of the title, so the ticket can also be pre-filled with the
// brand, model, repair type and estimate of the matching price line
// instead of leaving the owner to fill them in at the counter.
// Matching is strict — longest model name that ends the title, the
// service's own tier word for screens — and anything that does not
// match stays empty: a price is never guessed.
const normTitleText = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
// The repair family a booked service belongs to, from its wording.
// `type` is the ticket repair-type label it ticks. Screen services
// also carry a tier: Amelia still says "Econo" for what the price
// list calls Standard since the 2026-12-23 rename.
function appointmentServiceFamily(service) {
  const s = normTitleText(service);
  if (/screen|ecran/.test(s)) {
    const tier = /econo/.test(s) ? 'Standard' : /premium/.test(s) ? 'Premium' : /genuine/.test(s) ? 'Genuine' : null;
    return { key: 'screen', type: 'Screen replacement', tier };
  }
  if (/batter/.test(s)) return { key: 'battery', type: 'Battery replacement' };
  if (/back glass|vitre/.test(s)) return { key: 'backglass', type: 'Back glass' };
  if (/charg/.test(s)) return { key: 'charging', type: 'Charging port' };
  if (/camera/.test(s)) {
    const sub = /front/.test(s) ? 'front' : /rear|back/.test(s) ? 'rear' : '';
    return { key: 'camera', type: 'Camera', sub };
  }
  if (/water|eau/.test(s)) return { key: 'water', type: 'Water damage' };
  if (/data|donnee/.test(s)) return { key: 'data', type: 'Data recovery' };
  if (/diagnos|evaluat/.test(s)) return { key: 'diagnostics', type: 'Diagnostics' };
  if (/software|logiciel/.test(s)) return { key: 'software', type: 'Software' };
  if (/audio/.test(s)) return { key: 'audio', type: 'Other' }; // no Audio checkbox on tickets
  return { key: 'other', type: 'Other' };
}
// The price line for one device that a family points at, or null.
// Candidate names are the price list's own repair names. For screens
// the tier decides exactly: a model can carry a legacy untiered
// "Screen replacement" line next to its tiered ones (old iPhones),
// so an untiered line is only used when it is the model's only
// screen line — never as a stand-in for a named tier.
function appointmentPriceLine(lines, fam) {
  const byRepair = new Map(lines.map((l) => [l.repair, l]));
  const pick = (...names) => { for (const n of names) if (byRepair.has(n)) return byRepair.get(n); return null; };
  switch (fam.key) {
    case 'screen': {
      if (fam.tier) return pick(`Screen replacement ${fam.tier}`);
      const screens = lines.filter((l) => l.repair.startsWith('Screen replacement'));
      return screens.length === 1 ? screens[0] : null;
    }
    case 'battery': return pick('Battery replacement');
    case 'charging': return pick('Charging port repair', 'Charging port');
    case 'backglass': return pick('Back glass replacement', 'Back glass');
    case 'camera': {
      if (fam.sub === 'front') return pick('Front camera', 'Camera repair');
      if (fam.sub === 'rear') return pick('Rear camera', 'Camera repair');
      const direct = pick('Camera repair');
      if (direct) return direct;
      const cams = lines.filter((l) => l.repair === 'Front camera' || l.repair === 'Rear camera');
      return cams.length === 1 ? cams[0] : null;
    }
    case 'water': return pick('Water damage repair', 'Water damage');
    case 'data': return pick('Data recovery');
    case 'diagnostics': return pick('Evaluation', 'Diagnostics', 'Diagnostic');
    case 'audio': return pick('Audio repair');
    case 'other': return pick('Other repair');
    default: return null; // software: the price list has no such lines
  }
}
// { brand, model, repairType, line } for an appointment title, or
// null when no price-list model ends the title.
function appointmentTicketPrefill(title) {
  const t = normTitleText(title);
  if (!t) return null;
  let best = null;
  for (const p of all('SELECT DISTINCT brand, model FROM price_list ORDER BY brand, model')) {
    const m = normTitleText(p.model);
    if (!m || !t.endsWith(m)) continue;
    const cut = t.length - m.length;
    if (cut <= 0 || t[cut - 1] !== ' ') continue; // whole word, with a service before it
    if (!best || m.length > best.len) best = { brand: p.brand, model: p.model, len: m.length, service: t.slice(0, cut).trim() };
  }
  if (!best) return null;
  const fam = appointmentServiceFamily(best.service);
  const lines = all('SELECT * FROM price_list WHERE brand = ? AND model = ?', best.brand, best.model);
  return { brand: best.brand, model: best.model, repairType: fam.type, line: appointmentPriceLine(lines, fam) };
}

// "Create ticket" on the Appointments page: the appointment already
// carries what the ticket needs — the customer, and the problem: its
// title IS the service booked (an Amelia booking's title is e.g.
// "Battery Replacement iPhone 13 Pro"), so the owner never retypes
// it. The ticket is created pre-filled and the appointment is marked
// done in the same step; ticket_id on the appointment is the guard,
// so one appointment can only ever produce one ticket.
function createTicketFromAppointment(id, actor) {
  const appt = get('SELECT * FROM appointments WHERE id = ?', id);
  if (!appt) throw notFound('Appointment');
  if (appt.ticket_id) throw new AppError('A ticket was already created for this appointment');
  return tx(() => {
    let customerId = appt.customer_id;
    if (!customerId && appt.phone) {
      customerId = get("SELECT id FROM customers WHERE replace(phone,'-','') = replace(?,'-','')", appt.phone)?.id || null;
    }
    if (!customerId) {
      const name = String(appt.name || '').trim();
      if (!name) throw new AppError('This appointment has no customer name — add one before creating the ticket');
      const parts = name.split(/\s+/);
      // Amelia puts the customer's email in the appointment notes;
      // keep it on the new customer record when it is there.
      const email = (String(appt.notes || '').match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/) || [''])[0];
      customerId = saveCustomer({ first_name: parts[0], last_name: parts.slice(1).join(' '), phone: appt.phone || '', email }).id;
    }
    // Pre-fill brand, model, repair type and estimate from the price
    // list when the title names a device it knows (see
    // appointmentTicketPrefill). No match: exactly the old behaviour.
    const prefill = appointmentTicketPrefill(appt.title);
    const ticketData = { customer_id: customerId, issue: appt.title || '' };
    if (prefill) {
      ticketData.brand = prefill.brand;
      ticketData.model = prefill.model;
      ticketData.repair_types = [prefill.repairType];
      if (prefill.line) {
        ticketData.estimate = prefill.line.price;
        ticketData.warranty_days = prefill.line.warranty_days;
      }
    }
    const ticket = createTicket(ticketData, actor);
    if (String(appt.notes || '').trim()) addNote({ ticket_id: ticket.id, type: 'internal', body: `From the appointment notes: ${appt.notes}` }, actor);
    run("UPDATE appointments SET status = 'done', ticket_id = ? WHERE id = ?", ticket.id, id);
    audit(actor?.name, 'appointment.create_ticket', `${ticket.number} from appointment ${id}`);
    return { ...get('SELECT * FROM appointments WHERE id = ?', id), ticket_number: ticket.number };
  });
}

// ---------------------------------------------------------------- time clock
function clock(user, action) {
  const open = get('SELECT * FROM time_clock WHERE user_id = ? AND clock_out IS NULL', user.id);
  if (action === 'in') { if (!open) run('INSERT INTO time_clock (user_id, clock_in) VALUES (?, ?)', user.id, now()); }
  else if (open) run('UPDATE time_clock SET clock_out = ? WHERE id = ?', now(), open.id);
  return clockStatus(user);
}
function clockStatus(user) {
  return { clocked_in: !!get('SELECT 1 FROM time_clock WHERE user_id = ? AND clock_out IS NULL', user.id), running_timer: runningTimer(user) };
}

// Money actually received in a period: invoice payments plus ticket
// deposits not yet applied to an invoice (once applied, the deposit is
// represented by the invoice payment, so the union never double-counts).
// Revenue counts invoice totals by creation date; a deposit is not a
// sale until the repair is invoiced, so received and revenue differ on
// any day a deposit is taken — the shop reads its day by money in.
const RECEIVED_SQL = `SELECT p.method, p.amount, p.created_at FROM payments p JOIN invoices i ON i.id = p.invoice_id WHERE i.status <> 'void'
        UNION ALL SELECT method, amount, created_at FROM ticket_deposits WHERE invoice_id IS NULL`;
function receivedBetween(f, t) {
  return money(get(`SELECT COALESCE(SUM(amount),0) AS v FROM (${RECEIVED_SQL}) WHERE ${localDay('created_at')} BETWEEN ? AND ?`, f, t).v);
}

// ---------------------------------------------------------------- reports
// All dates are the shop's local calendar days (Settings → Store → Time zone).
function report({ from, to } = {}) {
  const s = getSettings();
  const today = localToday();
  let f = dateOnly(from); let t = dateOnly(to);
  if (!isDate(t)) t = today;
  // Default range is a single day (today): the owner checks the day's
  // numbers first; wider ranges stay one date-picker change away.
  if (!isDate(f)) f = t;
  if (f > t) [f, t] = [t, f];
  const day = localDay;
  const inv = `status <> 'void' AND ${day('created_at')} BETWEEN ? AND ?`;
  const sales = get(`SELECT COUNT(*) AS invoices, COALESCE(SUM(total),0) AS revenue, COALESCE(SUM(tax),0) AS tax,
                            COALESCE(SUM(MAX(total - paid, 0)),0) AS outstanding FROM invoices WHERE ${inv}`, f, t);
  // Tax totals per tax name (TPS, TVQ, ...), from each invoice's breakdown.
  // Legacy invoices only carry a total, so they land under "Tax".
  const taxByName = new Map();
  for (const row of all(`SELECT tax, taxes FROM invoices WHERE ${inv}`, f, t)) {
    let list = [];
    try { list = JSON.parse(row.taxes || '[]'); } catch { list = []; }
    if (!list.length && row.tax > 0) list = [{ name: 'Tax', amount: row.tax }];
    for (const t of list) taxByName.set(t.name, money((taxByName.get(t.name) || 0) + (t.amount || 0)));
  }
  const taxes = [...taxByName.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount);
  const cogs = get(`SELECT COALESCE(SUM(l.qty * l.unit_cost),0) AS cogs FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id
                    WHERE i.status <> 'void' AND ${day('i.created_at')} BETWEEN ? AND ?`, f, t).cogs;
  // Gross profit only: on cash sales the shop often does not collect the
  // tax from the customer, so subtracting it would understate the real
  // profit. The cash share of each invoice's tax (cash paid / invoice
  // total, capped at the full tax; unpaid counts as non-cash) stays in
  // gross profit. Split payments prorate. Revenue and the tax totals
  // above are untouched — this changes gross_profit and nothing else.
  const cashTaxKept = get(`SELECT COALESCE(SUM(i.tax * MIN(COALESCE(p.cash, 0), i.total) / i.total), 0) AS v
                    FROM invoices i LEFT JOIN (SELECT invoice_id, SUM(amount) AS cash FROM payments WHERE method = 'cash' GROUP BY invoice_id) p ON p.invoice_id = i.id
                    WHERE i.status <> 'void' AND i.total > 0 AND ${day('i.created_at')} BETWEEN ? AND ?`, f, t).v;
  return {
    from: f, to: t, currency: s.currency, timezone: s.timezone,
    sales: { ...sales, revenue: money(sales.revenue), received: receivedBetween(f, t), tax: money(sales.tax), taxes, outstanding: money(sales.outstanding), cogs: money(cogs), gross_profit: money(sales.revenue - sales.tax + cashTaxKept - cogs) },
    daily: all(`SELECT ${day('created_at')} AS day, ROUND(SUM(total),2) AS revenue, COUNT(*) AS invoices FROM invoices WHERE ${inv} GROUP BY day ORDER BY day`, f, t),
    payments_by_method: all(`SELECT method, ROUND(SUM(amount),2) AS amount FROM (${RECEIVED_SQL})
      WHERE ${day('created_at')} BETWEEN ? AND ? GROUP BY method`, f, t),
    deposits_held: money(get('SELECT COALESCE(SUM(amount),0) AS v FROM ticket_deposits WHERE invoice_id IS NULL').v),
    tickets_created: get(`SELECT COUNT(*) AS n FROM tickets WHERE ${day('created_at')} BETWEEN ? AND ?`, f, t).n,
    tickets_closed: get(`SELECT COUNT(*) AS n FROM tickets WHERE closed_at IS NOT NULL AND ${day('closed_at')} BETWEEN ? AND ?`, f, t).n,
    tickets_by_status: all(`SELECT status, COUNT(*) AS n FROM tickets GROUP BY status`),
    top_repairs: all(`SELECT TRIM(brand || ' ' || model) AS device, COUNT(*) AS n FROM tickets WHERE ${day('created_at')} BETWEEN ? AND ? AND model <> '' GROUP BY device ORDER BY n DESC LIMIT 10`, f, t),
    top_items: all(`SELECT COALESCE(it.name, l.description) AS description, SUM(l.qty) AS qty, ROUND(SUM(l.qty*l.unit_price),2) AS revenue
                    FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id LEFT JOIN items it ON it.id = l.item_id
                    WHERE i.status <> 'void' AND ${day('i.created_at')} BETWEEN ? AND ?
                    GROUP BY COALESCE('item:' || l.item_id, 'text:' || l.description) ORDER BY revenue DESC LIMIT 10`, f, t),
    by_repair_type: byRepairType(f, t),
    by_technician: byTechnician(f, t, s),
    low_stock: searchItems({ low: true, limit: 20 }).length,
    inventory_value: money(get("SELECT COALESCE(SUM(MAX(stock,0) * cost),0) AS v FROM items WHERE active = 1 AND kind <> 'service'").v),
  };
}

// Daily table: the owner's month sheet, one row per day. Money columns
// count what was RECEIVED that day by method (same union as the reports:
// invoice payments on non-void invoices plus ticket deposits not yet
// applied, by local payment day). The sale-type columns split each
// payment across its invoice's lines by line value, so Repair +
// Accessories + Phones + Recharge adds back up to the day's Total (tax
// and discount ride along proportionally). The owner's buckets: Phones
// (devices sold) and Recharge (top-up cards) stand alone, Repair is
// only what came off a repair ticket (its parts and labor, plus
// deposits not yet applied), and Accessories is everything else —
// cases, tempered glass, a part sold on its own, misc services,
// uncategorized lines. Each bucket also carries its profit, on the
// same basis as the Reports gross profit: the received amount split
// across the lines, minus the lines' cost (unit_cost as entered, no
// tax added on top), minus tax only on the non-cash share (cash keeps
// its tax, split payments prorate). Cost and tax ride on the payment
// as a share of the invoice total, so a fully-paid invoice's four
// profits add back up to that invoice's Reports gross profit. An
// unapplied deposit counts in Repair sales but earns no profit yet —
// it is not a sale until invoiced; once applied, its payment keeps
// the deposit's date and the profit lands then. Card fees are the
// owner's "Refund/Achat" column: 2.3% of credit taken that day plus
// $0.10 per debit transaction (his terminal's in-person rates: credit
// is a %, Interac debit is a flat 10 cents a transaction).
function dailyBucket(line) {
  const cat = String(line.category || '').trim().toLowerCase();
  // Category names were cleaned up on 2026-12-15 ('Devices' → 'Phones',
  // 'Carte de recharge' → 'Recharge', then 'Recharge' → 'Lucky/Chatr'):
  // accept every spelling so invoices sold under an old name keep
  // landing in the same buckets. The 'recharge' substring check matches
  // both older top-up names; 'Lucky/Chatr' is matched explicitly.
  // 'Cases' and 'Tempered Glass' were merged into 'Case/Temper' the same
  // evening: all three spellings fall through to Accessories here, so
  // the merge moves nothing between the Daily columns either.
  if (line.kind === 'device' || cat === 'devices' || cat === 'phones') return 'phones';
  if (cat.includes('recharge') || cat === 'lucky/chatr' || /recharge/i.test(line.description || '')) return 'recharge';
  if (line.from_ticket) return 'repair';
  return 'accessories'; // everything that is not a phone, a top-up or a ticket repair
}
const DAILY_BUCKETS = ['repair', 'accessories', 'phones', 'recharge'];
function dailyTable({ month } = {}) {
  const s = getSettings();
  const today = localToday();
  const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || '')) ? String(month) : today.slice(0, 7);
  const [y, mo] = m.split('-').map(Number);
  const nDays = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const from = `${m}-01`; const to = `${m}-${String(nDays).padStart(2, '0')}`;
  const blank = () => ({ cash: 0, debit: 0, credit: 0, other: 0, debit_tx: 0, repair: 0, accessories: 0, phones: 0, recharge: 0, repair_profit: 0, accessories_profit: 0, phones_profit: 0, recharge_profit: 0 });
  const rows = new Map();
  for (let dnum = 1; dnum <= nDays; dnum++) {
    const date = `${m}-${String(dnum).padStart(2, '0')}`;
    rows.set(date, { date, weekday: new Date(Date.UTC(y, mo - 1, dnum)).getUTCDay(), ...blank() });
  }
  const received = all(`SELECT method, amount, invoice_id, ${localDay('created_at')} AS day FROM (
      SELECT p.method, p.amount, p.created_at, p.invoice_id FROM payments p JOIN invoices i ON i.id = p.invoice_id WHERE i.status <> 'void'
      UNION ALL SELECT method, amount, created_at, NULL AS invoice_id FROM ticket_deposits WHERE invoice_id IS NULL)
    WHERE ${localDay('created_at')} BETWEEN ? AND ?`, from, to);
  // Line shares per invoice, fetched once for the invoices paid this month.
  const invIds = [...new Set(received.map((r) => r.invoice_id).filter(Boolean))];
  const shares = new Map();
  for (let i = 0; i < invIds.length; i += 50) {
    const chunk = invIds.slice(i, i + 50);
    const lines = all(`SELECT l.invoice_id, l.description, l.from_ticket, l.qty * l.unit_price AS value,
        l.qty * l.unit_cost AS cost, i.total AS inv_total, i.tax AS inv_tax, it.category, it.kind
      FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id LEFT JOIN items it ON it.id = l.item_id
      WHERE l.invoice_id IN (${chunk.map(() => '?').join(',')})`, ...chunk);
    for (const l of lines) {
      if (!shares.has(l.invoice_id)) shares.set(l.invoice_id, { gross: 0, total: l.inv_total, tax: l.inv_tax, buckets: blank(), costs: blank() });
      const sh = shares.get(l.invoice_id);
      const b = dailyBucket(l);
      sh.gross += l.value; sh.buckets[b] += l.value; sh.costs[b] += l.cost;
    }
  }
  for (const r of received) {
    const row = rows.get(r.day); if (!row) continue;
    // Legacy 'card' payments predate the debit/credit split; they count
    // as credit (and carry the credit fee) rather than vanishing.
    const method = r.method === 'cash' ? 'cash' : r.method === 'debit' ? 'debit'
      : ['credit', 'card'].includes(r.method) ? 'credit' : 'other';
    row[method] += r.amount;
    if (method === 'debit') row.debit_tx += 1; // flat 10-cent Interac fee per transaction
    const sh = r.invoice_id ? shares.get(r.invoice_id) : null;
    if (sh && sh.gross > 0) {
      // This payment's share of the invoice: cost and (non-cash) tax
      // follow it, so the four bucket profits reconcile with the
      // Reports gross profit once the invoice is paid in full.
      const paidShare = sh.total > 0 ? r.amount / sh.total : 0;
      for (const b of DAILY_BUCKETS) {
        const share = sh.buckets[b] / sh.gross;
        row[b] += r.amount * share;
        row[`${b}_profit`] += r.amount * share - sh.costs[b] * paidShare
          - (method === 'cash' ? 0 : sh.tax * share * paidShare);
      }
    } else row.repair += r.amount; // unapplied deposit: a repair sale, no profit until invoiced
  }
  const finish = (row) => ({
    ...row,
    cash: money(row.cash), debit: money(row.debit), credit: money(row.credit), other: money(row.other),
    card: money(row.debit + row.credit),
    total: money(row.cash + row.debit + row.credit + row.other),
    card_fees: money(row.credit * 0.023 + row.debit_tx * 0.10),
    repair: money(row.repair), accessories: money(row.accessories),
    phones: money(row.phones), recharge: money(row.recharge),
    repair_profit: money(row.repair_profit), accessories_profit: money(row.accessories_profit),
    phones_profit: money(row.phones_profit), recharge_profit: money(row.recharge_profit),
    total_profit: money(row.repair_profit + row.accessories_profit + row.phones_profit + row.recharge_profit),
  });
  const days = [...rows.values()].map(finish);
  const totals = finish(days.reduce((a, r) => {
    for (const k of Object.keys(blank())) a[k] += r[k];
    return a;
  }, blank()));
  const prev = new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7);
  const next = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
  return { month: m, prev, next, today, currency: s.currency, timezone: s.timezone, days, totals };
}

// Revenue/cost per invoiced repair. Revenue is before tax, after discount.
const repairRows = () => `SELECT t.id AS ticket_id, t.repair_type, t.assigned_to, i.subtotal - i.discount AS revenue,
       (SELECT COALESCE(SUM(qty * unit_cost),0) FROM invoice_lines WHERE invoice_id = i.id) AS cost
  FROM invoices i JOIN tickets t ON t.id = i.ticket_id
  WHERE i.status <> 'void' AND ${localDay('i.created_at')} BETWEEN ? AND ?`;
// A job with several repair types (screen + battery) splits its
// revenue and parts cost evenly between them — leftover cents go to
// the first types — so the rows add back up to the job total instead
// of counting the same profit once per type. Jobs still counts 1 for
// each type the job involved, so the jobs column can add up to more
// than the number of tickets.
function byRepairType(f, t) {
  const splitCents = (amount, n) => {
    const cents = Math.round((Number(amount) || 0) * 100);
    const base = Math.trunc(cents / n);
    const rest = cents - base * n;
    return Array.from({ length: n }, (_, i) => (base + (i < Math.abs(rest) ? Math.sign(rest) : 0)) / 100);
  };
  const byType = new Map();
  for (const row of all(repairRows(), f, t)) {
    const types = parseRepairTypes(row.repair_type);
    const list = types.length ? types : ['Unspecified'];
    const revenues = splitCents(row.revenue, list.length);
    const costs = splitCents(row.cost, list.length);
    list.forEach((type, i) => {
      const agg = byType.get(type) || { repair_type: type, jobs: 0, revenue: 0, cost: 0 };
      agg.jobs += 1;
      agg.revenue = money(agg.revenue + revenues[i]);
      agg.cost = money(agg.cost + costs[i]);
      byType.set(type, agg);
    });
  }
  return [...byType.values()]
    .map((x) => {
      const profit = money(x.revenue - x.cost);
      return {
        ...x, profit,
        profit_per_job: x.jobs ? money(profit / x.jobs) : 0,
        margin_pct: x.revenue > 0 ? Math.round((1000 * profit) / x.revenue) / 10 : 0,
      };
    })
    .sort((a, b) => b.profit - a.profit);
}
function byTechnician(f, t, s) {
  const basis = s.commission_basis === 'revenue' ? 'revenue' : 'profit';
  return all(`SELECT u.id, u.name AS tech, u.commission_rate,
        (SELECT COUNT(*) FROM tickets x WHERE x.assigned_to = u.id AND x.closed_at IS NOT NULL AND ${localDay('x.closed_at')} BETWEEN ? AND ?) AS closed,
        (SELECT ROUND(COALESCE(SUM(minutes),0)/60.0, 1) FROM ticket_time tt WHERE tt.user_id = u.id AND tt.stopped_at IS NOT NULL AND ${localDay('tt.started_at')} BETWEEN ? AND ?) AS hours,
        COALESCE(r.jobs,0) AS invoiced_jobs, ROUND(COALESCE(r.revenue,0),2) AS revenue, ROUND(COALESCE(r.profit,0),2) AS profit
      FROM users u LEFT JOIN (SELECT assigned_to, COUNT(*) AS jobs, SUM(revenue) AS revenue, SUM(revenue - cost) AS profit FROM (${repairRows()}) GROUP BY assigned_to) r ON r.assigned_to = u.id
      WHERE u.active = 1 ORDER BY revenue DESC, closed DESC`, f, t, f, t, f, t)
    .map((x) => ({ ...x, commission_basis: basis, commission: money((Math.max(0, x[basis]) * (x.commission_rate || 0)) / 100) }));
}

// Local HH:MM of a stored UTC timestamp, for the dashboard's today list.
function localTimeOfTs(ts) {
  const t = parseTs(ts);
  return new Date(t + tzOffsetMinutes(getSettings().timezone, new Date(t)) * 60000).toISOString().slice(11, 16);
}

// One dashboard row per invoice line: the line's amount before tax and
// its total with tax. The invoice's own stored tax is prorated across
// its taxable lines, by each line's share of the taxable base after the
// discount is spread the way calcTotals spreads it (proportionally to
// the line amounts), so an invoice's rows add back up to its total. A
// tax-inclusive line already carries its tax inside its price: its
// with-tax total is the price less its discount share, and its
// before-tax amount is that total minus its share of the tax.
// Non-taxable lines carry no tax. No cost figures: this feeds the
// dashboard card every viewer sees, techs included.
function invoiceLineEntries(inv, lines) {
  let breakdown = [];
  try { breakdown = JSON.parse(inv.taxes || '[]'); } catch { breakdown = []; }
  const rateSum = breakdown.reduce((a, t) => a + (Number(t.rate) || 0) / 100, 0);
  const gross = lines.map((l) => l.qty * l.unit_price);
  const G = gross.reduce((a, g) => a + g, 0);
  const net = lines.map((l, i) => {
    const afterDisc = gross[i] - (G > 0 ? (inv.discount || 0) * (gross[i] / G) : 0);
    return l.tax_inclusive && rateSum > 0 ? afterDisc / (1 + rateSum) : afterDisc;
  });
  const base = lines.map((l, i) => (l.taxable ? net[i] : 0));
  const exclBase = lines.reduce((a, l, i) => a + (l.tax_inclusive ? 0 : base[i]), 0);
  const inclBase = lines.reduce((a, l, i) => a + (l.tax_inclusive ? base[i] : 0), 0);
  const totBase = exclBase + inclBase;
  const exclTax = totBase > 0 ? (inv.tax || 0) * (exclBase / totBase) : 0;
  const inclTax = (inv.tax || 0) - exclTax;
  const share = (pool, groupBase, i, inclusive) => {
    if (!lines[i].taxable || groupBase <= 0 || !!lines[i].tax_inclusive !== inclusive) return 0;
    return pool * (base[i] / groupBase);
  };
  const rows = lines.map((l, i) => {
    let amount; let total;
    if (l.tax_inclusive) {
      total = gross[i] - (G > 0 ? (inv.discount || 0) * (gross[i] / G) : 0);
      amount = total - share(inclTax, inclBase, i, true);
    } else {
      amount = net[i];
      total = amount + share(exclTax, exclBase, i, false);
    }
    return { amount: money(amount), total: money(total), weight: Math.abs(total) };
  });
  // Rounding fix: the with-tax rows must add back up to the invoice
  // total; the residual cent(s) land on the biggest row, on both of its
  // figures so the row's own tax share stays intact.
  const diff = money(inv.total - rows.reduce((a, r) => a + r.total, 0));
  if (diff !== 0 && rows.length) {
    let big = 0;
    rows.forEach((r, i) => { if (r.weight > rows[big].weight) big = i; });
    rows[big].amount = money(rows[big].amount + diff);
    rows[big].total = money(rows[big].total + diff);
  }
  return lines.map((l, i) => ({
    type: 'line', at: inv.created_at, time: localTimeOfTs(inv.created_at),
    description: l.description, qty: l.qty, amount: rows[i].amount, total: rows[i].total,
  }));
}

// The day's money for the dashboard's main card: the same figures the
// Reports show (payments by method over the received union, tax
// collected from the day's invoices split by tax name), plus the detail
// of what was sold — every line of the day's non-void invoices, the
// day's deposits not yet applied and the day's balance payments on
// older invoices, in time order. Deliberately no cost of goods, no
// outstanding balances and no profit: the Daily keeps those, admin
// only.
function todayMoneyDetail(today) {
  const day = localDay;
  const payments_by_method = all(`SELECT method, ROUND(SUM(amount),2) AS amount FROM (${RECEIVED_SQL})
    WHERE ${day('created_at')} = ? GROUP BY method`, today)
    .map((r) => ({ method: r.method, amount: money(r.amount) }));
  const invs = all(`SELECT id, discount, tax, taxes, total, created_at FROM invoices
    WHERE status <> 'void' AND ${day('created_at')} = ? ORDER BY created_at, id`, today);
  const taxByName = new Map();
  for (const row of invs) {
    let list = [];
    try { list = JSON.parse(row.taxes || '[]'); } catch { list = []; }
    if (!list.length && row.tax > 0) list = [{ name: 'Tax', amount: row.tax }];
    for (const t of list) taxByName.set(t.name, money((taxByName.get(t.name) || 0) + (t.amount || 0)));
  }
  const lines = all(`SELECT l.invoice_id, l.description, l.qty, l.unit_price, l.taxable, l.tax_inclusive
    FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id
    WHERE i.status <> 'void' AND ${day('i.created_at')} = ? ORDER BY i.created_at, i.id, l.id`, today);
  const byInvoice = new Map();
  for (const l of lines) {
    if (!byInvoice.has(l.invoice_id)) byInvoice.set(l.invoice_id, []);
    byInvoice.get(l.invoice_id).push(l);
  }
  const entries = [];
  for (const inv of invs) entries.push(...invoiceLineEntries(inv, byInvoice.get(inv.id) || []));
  const deposits = all(`SELECT d.amount, d.created_at, t.number AS ticket_number FROM ticket_deposits d
    JOIN tickets t ON t.id = d.ticket_id
    WHERE d.invoice_id IS NULL AND ${day('d.created_at')} = ? ORDER BY d.created_at, d.id`, today);
  for (const d of deposits) {
    entries.push({
      type: 'deposit', at: d.created_at, time: localTimeOfTs(d.created_at), description: 'Deposit',
      ticket_number: d.ticket_number, qty: 1, amount: money(d.amount), total: money(d.amount),
    });
  }
  // Balance payments taken today on an invoice from an earlier day: the
  // money counts in today's payments by method, but the invoice's lines
  // belong to its own day — without a row of its own the payment is
  // invisible in the detail and reads as lost (owner, 2026-12-22, the
  // $50 balance on INV-1068). Deposit-backed payments are excluded:
  // they keep the deposit's date and already surface as Deposit rows.
  const balances = all(`SELECT p.amount, p.created_at, i.number AS invoice_number FROM payments p
    JOIN invoices i ON i.id = p.invoice_id
    WHERE i.status <> 'void' AND p.deposit_id IS NULL AND ${day('p.created_at')} = ? AND ${day('i.created_at')} <> ?
    ORDER BY p.created_at, p.id`, today, today);
  for (const b of balances) {
    entries.push({
      type: 'balance', at: b.created_at, time: localTimeOfTs(b.created_at), description: 'Balance',
      invoice_number: b.invoice_number, qty: 1, amount: money(b.amount), total: money(b.amount),
    });
  }
  return {
    today_payments: payments_by_method,
    today_taxes: [...taxByName.entries()].map(([name, amount]) => ({ name, amount })).sort((a, b) => b.amount - a.amount),
    today_tax_total: money(invs.reduce((a, r) => a + (r.tax || 0), 0)),
    today_entries: entries
      .map((e, i) => ({ e, i }))
      .sort((a, b) => (a.e.at < b.e.at ? -1 : a.e.at > b.e.at ? 1 : a.i - b.i))
      .map(({ e }) => { const { at, ...rest } = e; return rest; }),
  };
}

function dashboard() {
  const s = getSettings();
  const today = localToday();
  const open = listTickets({ open: true, limit: 1000 });
  return {
    today,
    open_tickets: open.length,
    overdue: open.filter((t) => t.overdue).length,
    ready_for_pickup: open.filter((t) => t.status === 'Ready for pickup').length,
    today_revenue: money(get(`SELECT COALESCE(SUM(total),0) AS v FROM invoices WHERE status <> 'void' AND ${localDay('created_at')} = ?`, today).v),
    today_received: receivedBetween(today, today),
    ...todayMoneyDetail(today),
    today_appointments: listAppointments({ from: today, to: today }),
    low_stock: searchItems({ low: true, limit: 50 }),
    by_status: s.ticket_statuses.map((st) => ({ status: st, n: open.filter((t) => t.status === st).length })).filter((x) => x.n),
    recent: open.slice(0, 8),
  };
}

module.exports = {
  friendlyError, importItems, importSupplierOrder, receiveSupplierInvoice, saveReceptionItem, listSupplierOrders, getSupplierOrder, listPendingItems, dismissPendingItem, createItemFromPending, cleanPendingName,
  listPhoneOrders, importPhoneOrders, reclassPhoneOrderSource, addPhoneOrderToStock, updatePhoneOrder, confirmPhoneOrderTracking, attachPart, detachPart,
  AppError, getSettings, updateSettings, getTaxes, DEFAULT_SETTINGS, audit,
  searchCustomers, getCustomer, saveCustomer, addStoreCredit,
  searchItems, getItem, saveItem, deleteItem, adjustStock, setItemOnOrder, stockCount, addSerials, updateSerial,
  listCustomModels, saveCustomModel,
  listPrices, savePrice, deletePrice, quoteRepair,
  listTickets, getTicket, createTicket, updateTicket, setTicketStatus, addNote, addTicketItem, updateTicketItem, removeTicketItem, publicTicket,
  addDeposit, removeDeposit, ticketTimer, addManualTime, runningTimer, emit, WEBHOOK_EVENTS,
  createInvoice, getInvoice, listInvoices, recordPayment, voidInvoice, setInvoiceDate, setInvoiceLineCost, calcTotals,
  listPOs, getPO, createPO, setPOStatus, receivePO, partsOrderList,
  listAppointments, bookAppointment, updateAppointment, createTicketFromAppointment, clock, clockStatus,
  report, dailyTable, dashboard, localToday, defaultSupplier,
};
