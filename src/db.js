// Database layer. The app talks to SQLite through a tiny "driver" so the same code runs:
//   • on Node.js (self-hosting / Docker)  → src/drivers/node.js  (node:sqlite)
//   • on Cloudflare (one-click deploy)    → src/worker.js        (Durable Object SQLite)
// A driver provides: all(sql, params), get(sql, params), run(sql, params) → {lastInsertRowid, changes},
// exec(sql) for multi-statement scripts, and transaction(fn).
let driver = null;
function setDriver(d) { driver = d; }
function need() { if (!driver) throw new Error('Database driver not set'); return driver; }

// SQLite can't bind undefined or booleans; normalise once here for every driver.
const norm = (p) => p.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
const all = (sql, ...p) => need().all(sql, norm(p));
const get = (sql, ...p) => need().get(sql, norm(p));
const run = (sql, ...p) => need().run(sql, norm(p));
const tx = (fn) => need().transaction(fn);

// Each migration runs once, in order. Add new ones at the end; never edit old ones.
const MIGRATIONS = [
  `
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE users (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'tech', active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE api_keys (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, prefix TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, last_used_at TEXT);
  CREATE TABLE customers (
    id INTEGER PRIMARY KEY, first_name TEXT NOT NULL, last_name TEXT DEFAULT '', phone TEXT DEFAULT '',
    email TEXT DEFAULT '', company TEXT DEFAULT '', address TEXT DEFAULT '', notes TEXT DEFAULT '',
    store_credit REAL NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE items (
    id INTEGER PRIMARY KEY, sku TEXT UNIQUE, name TEXT NOT NULL, category TEXT DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'part', cost REAL NOT NULL DEFAULT 0, price REAL NOT NULL DEFAULT 0,
    stock REAL NOT NULL DEFAULT 0, min_stock REAL NOT NULL DEFAULT 0, supplier TEXT DEFAULT '',
    supplier_sku TEXT DEFAULT '', barcode TEXT DEFAULT '', taxable INTEGER NOT NULL DEFAULT 1,
    active INTEGER NOT NULL DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE serials (
    id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES items(id), serial TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'in_stock', ref TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE stock_moves (
    id INTEGER PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES items(id), qty REAL NOT NULL,
    reason TEXT NOT NULL, ref TEXT DEFAULT '', user_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE price_list (
    id INTEGER PRIMARY KEY, brand TEXT NOT NULL, model TEXT NOT NULL, repair TEXT NOT NULL,
    price REAL NOT NULL DEFAULT 0, item_id INTEGER REFERENCES items(id), minutes INTEGER DEFAULT 60,
    warranty_days INTEGER DEFAULT 90);
  CREATE TABLE tickets (
    id INTEGER PRIMARY KEY, number TEXT UNIQUE NOT NULL, customer_id INTEGER NOT NULL REFERENCES customers(id),
    status TEXT NOT NULL, priority TEXT NOT NULL DEFAULT 'normal', assigned_to INTEGER REFERENCES users(id),
    due_date TEXT, device_type TEXT DEFAULT '', brand TEXT DEFAULT '', model TEXT DEFAULT '',
    serial TEXT DEFAULT '', passcode TEXT DEFAULT '', issue TEXT DEFAULT '',
    pre_checklist TEXT DEFAULT '{}', post_checklist TEXT DEFAULT '{}', estimate REAL DEFAULT 0,
    warranty_days INTEGER DEFAULT 90, signature TEXT DEFAULT '', terms_accepted_at TEXT,
    tracking_code TEXT UNIQUE NOT NULL, invoice_id INTEGER, created_by INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP, closed_at TEXT);
  CREATE TABLE ticket_notes (
    id INTEGER PRIMARY KEY, ticket_id INTEGER NOT NULL REFERENCES tickets(id), user_id INTEGER,
    type TEXT NOT NULL DEFAULT 'internal', body TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE ticket_items (
    id INTEGER PRIMARY KEY, ticket_id INTEGER NOT NULL REFERENCES tickets(id), item_id INTEGER REFERENCES items(id),
    description TEXT NOT NULL, qty REAL NOT NULL DEFAULT 1, unit_price REAL NOT NULL DEFAULT 0,
    unit_cost REAL NOT NULL DEFAULT 0, kind TEXT NOT NULL DEFAULT 'part', taxable INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE invoices (
    id INTEGER PRIMARY KEY, number TEXT UNIQUE NOT NULL, customer_id INTEGER REFERENCES customers(id),
    ticket_id INTEGER REFERENCES tickets(id), status TEXT NOT NULL DEFAULT 'unpaid',
    subtotal REAL NOT NULL DEFAULT 0, discount REAL NOT NULL DEFAULT 0, tax REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0, paid REAL NOT NULL DEFAULT 0, notes TEXT DEFAULT '',
    created_by INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE invoice_lines (
    id INTEGER PRIMARY KEY, invoice_id INTEGER NOT NULL REFERENCES invoices(id), item_id INTEGER,
    description TEXT NOT NULL, qty REAL NOT NULL, unit_price REAL NOT NULL, unit_cost REAL NOT NULL DEFAULT 0,
    taxable INTEGER NOT NULL DEFAULT 1);
  CREATE TABLE payments (
    id INTEGER PRIMARY KEY, invoice_id INTEGER NOT NULL REFERENCES invoices(id), method TEXT NOT NULL,
    amount REAL NOT NULL, reference TEXT DEFAULT '', user_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE purchase_orders (
    id INTEGER PRIMARY KEY, number TEXT UNIQUE NOT NULL, supplier TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft', notes TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    received_at TEXT);
  CREATE TABLE po_lines (
    id INTEGER PRIMARY KEY, po_id INTEGER NOT NULL REFERENCES purchase_orders(id), item_id INTEGER NOT NULL REFERENCES items(id),
    qty REAL NOT NULL, received_qty REAL NOT NULL DEFAULT 0, unit_cost REAL NOT NULL DEFAULT 0);
  CREATE TABLE appointments (
    id INTEGER PRIMARY KEY, customer_id INTEGER REFERENCES customers(id), name TEXT DEFAULT '', phone TEXT DEFAULT '',
    starts_at TEXT NOT NULL, minutes INTEGER NOT NULL DEFAULT 30, title TEXT NOT NULL DEFAULT '',
    notes TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'booked', source TEXT DEFAULT 'staff',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE time_clock (
    id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), clock_in TEXT NOT NULL, clock_out TEXT);
  CREATE TABLE audit_log (
    id INTEGER PRIMARY KEY, actor TEXT, action TEXT NOT NULL, detail TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE INDEX idx_tickets_status ON tickets(status);
  CREATE INDEX idx_tickets_customer ON tickets(customer_id);
  CREATE INDEX idx_invoices_created ON invoices(created_at);
  CREATE INDEX idx_customers_phone ON customers(phone);
  `,
  `
  CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `,
  `
  ALTER TABLE tickets ADD COLUMN repair_type TEXT NOT NULL DEFAULT '';
  ALTER TABLE tickets ADD COLUMN custom TEXT NOT NULL DEFAULT '{}';
  ALTER TABLE users ADD COLUMN commission_rate REAL NOT NULL DEFAULT 0;
  CREATE TABLE ticket_deposits (
    id INTEGER PRIMARY KEY, ticket_id INTEGER NOT NULL REFERENCES tickets(id), method TEXT NOT NULL, amount REAL NOT NULL,
    reference TEXT DEFAULT '', user_id INTEGER, invoice_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE ticket_time (
    id INTEGER PRIMARY KEY, ticket_id INTEGER NOT NULL REFERENCES tickets(id), user_id INTEGER NOT NULL REFERENCES users(id),
    started_at TEXT NOT NULL, stopped_at TEXT, minutes REAL NOT NULL DEFAULT 0);
  CREATE INDEX idx_ticket_time_user ON ticket_time(user_id, stopped_at);
  CREATE INDEX idx_deposits_ticket ON ticket_deposits(ticket_id);
  `,
  `
  ALTER TABLE invoice_lines ADD COLUMN from_ticket INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE payments ADD COLUMN deposit_id INTEGER;
  ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0;
  UPDATE invoice_lines SET from_ticket = 1 WHERE invoice_id IN (SELECT id FROM invoices WHERE ticket_id IS NOT NULL) AND description LIKE '%(' || (SELECT number FROM tickets WHERE tickets.id = (SELECT ticket_id FROM invoices WHERE invoices.id = invoice_lines.invoice_id)) || ')';
  UPDATE payments SET deposit_id = (SELECT d.id FROM ticket_deposits d WHERE d.invoice_id = payments.invoice_id AND d.amount = payments.amount AND d.method = payments.method LIMIT 1) WHERE reference LIKE 'Deposit%';
  `,
  // Two configurable sales taxes (e.g. Quebec TPS + TVQ): per-invoice breakdown
  // plus a one-time carry-over of a saved legacy single tax_rate into tax 1,
  // so an existing shop keeps exactly its old single tax.
  `
  ALTER TABLE invoices ADD COLUMN taxes TEXT NOT NULL DEFAULT '[]';
  INSERT INTO settings (key, value) SELECT 'tax1_name', '"Tax"' WHERE EXISTS (SELECT 1 FROM settings WHERE key='tax_rate') AND NOT EXISTS (SELECT 1 FROM settings WHERE key='tax1_name');
  INSERT INTO settings (key, value) SELECT 'tax1_rate', value FROM settings WHERE key='tax_rate' AND NOT EXISTS (SELECT 1 FROM settings WHERE key='tax1_rate');
  INSERT INTO settings (key, value) SELECT 'tax2_name', '""' WHERE EXISTS (SELECT 1 FROM settings WHERE key='tax_rate') AND NOT EXISTS (SELECT 1 FROM settings WHERE key='tax2_name');
  INSERT INTO settings (key, value) SELECT 'tax2_rate', '0' WHERE EXISTS (SELECT 1 FROM settings WHERE key='tax_rate') AND NOT EXISTS (SELECT 1 FROM settings WHERE key='tax2_rate');
  `,
  // Tax-inclusive sales: the flag on the invoice records that its line
  // prices already included the taxes, so a saved invoice reprints with
  // the "taxes incluses" note. Old invoices default to 0 (tax-exclusive).
  `
  ALTER TABLE invoices ADD COLUMN tax_inclusive INTEGER NOT NULL DEFAULT 0;
  `,
  // Tax-inclusive sales per line: each invoice line records whether its
  // own price already included the taxes, so a mixed invoice (some lines
  // taxes incluses, some not) reprints correctly. Old lines default to 0
  // (tax-exclusive); the invoice-level flag above still drives the note
  // for invoices saved before per-line flags existed.
  `
  ALTER TABLE invoice_lines ADD COLUMN tax_inclusive INTEGER NOT NULL DEFAULT 0;
  `,
  // Same per-line flag on repair lines: a part or labor line on a ticket
  // can already include the taxes, and the repair invoice then extracts
  // them for that line only. Old lines default to 0 (tax-exclusive).
  `
  ALTER TABLE ticket_items ADD COLUMN tax_inclusive INTEGER NOT NULL DEFAULT 0;
  `,
  // Subcategory inside a category (e.g. Tempered Glass → Apple, Samsung):
  // free text on the item, like `category`; the POS derives its
  // subcategory buttons from it. Old items default to '' (no subcategory).
  `
  ALTER TABLE items ADD COLUMN subcategory TEXT DEFAULT '';
  `,
  // Model inside a subcategory (e.g. Cases → Apple → iPhone 12, iPhone 15):
  // free text on the item, like `category` and `subcategory`; the POS
  // derives its model buttons from it. Old items default to '' (no model).
  `
  ALTER TABLE items ADD COLUMN model TEXT DEFAULT '';
  `,
  // Unique devices (phones, laptops — one unit, one serial): brand and
  // condition fields on the item, the serial itself lives in `serials`
  // (one row per device, status in_stock → sold). No UNIQUE index on
  // serials.serial: older shops may already hold duplicate serials, and
  // a failing index would block the whole migration — uniqueness is
  // enforced in code (saveItem / addSerials) instead.
  `
  ALTER TABLE items ADD COLUMN brand TEXT DEFAULT '';
  ALTER TABLE items ADD COLUMN battery_pct INTEGER;
  ALTER TABLE items ADD COLUMN grade TEXT DEFAULT '';
  ALTER TABLE items ADD COLUMN color TEXT DEFAULT '';
  ALTER TABLE items ADD COLUMN storage TEXT DEFAULT '';
  `,
  // Per-item low-stock opt-out: some products will not be reordered, so
  // they must never show in low-stock alerts. Before this flag, the
  // workaround was a negative low-stock level (min_stock = -1, which
  // stock can never reach in normal use): those rows convert to the
  // flag, and their level resets to 2 — the editor's default for a new
  // item — so unchecking the box later restores a normal alert instead
  // of silently keeping the -1 trick.
  `
  ALTER TABLE items ADD COLUMN no_low_stock_alert INTEGER NOT NULL DEFAULT 0;
  UPDATE items SET no_low_stock_alert = 1, min_stock = 2 WHERE min_stock < 0;
  `,
  // Per-item "on order" flag for the Low stock list: the shop flips it
  // once the low item has been ordered, so it is not ordered twice while
  // the delivery is in transit. It clears itself in adjustStock when
  // the stock comes back above the low-stock level — the next low cycle
  // starts un-ordered again.
  `
  ALTER TABLE items ADD COLUMN on_order INTEGER NOT NULL DEFAULT 0;
  `,
  // Supplier order lines that matched no product ("Items to create"):
  // they wait here instead of being lost when the import result screen
  // closes, so the shop can create the product later from the list and
  // have the ordered quantity received at that moment, under the
  // original order ref. One row per (supplier, supplier SKU): a later
  // order naming the same new product refreshes the row (quantity,
  // order ref, cost) instead of piling up duplicates.
  `
  CREATE TABLE pending_items (
    id INTEGER PRIMARY KEY, supplier TEXT NOT NULL DEFAULT '', ref TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL DEFAULT '', sku TEXT NOT NULL DEFAULT '', qty REAL NOT NULL DEFAULT 0,
    cost REAL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE UNIQUE INDEX idx_pending_items_supplier_sku ON pending_items(supplier, sku);
  `,
  // The unit cost a supplier order line was received at, kept on the
  // stock move itself so a received order can be rebuilt later (lines
  // and total) from its moves. Moves recorded before this column
  // existed — and receipts that carry no cost — keep NULL: no cost is
  // ever invented for them.
  `ALTER TABLE stock_moves ADD COLUMN cost REAL;`,
  // Models the shop adds itself from the item form (owner, 2026-12-21):
  // the built-in catalog in the web app cannot know next year's phones,
  // so a model typed once in the form is kept here — one row per brand
  // and model name — and offered next to the catalog models from then
  // on, on every device.
  `
  CREATE TABLE custom_models (
    id INTEGER PRIMARY KEY, brand TEXT NOT NULL, name TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  `,
  // Phone orders (owner, 2026-12-24): phones bought online (Best Buy,
  // 2nd Turn) tracked from purchase to stock-in, one row per physical
  // unit. The POS cannot read Best Buy or Gmail itself, so rows land
  // here through the import API; "Add to stock" on the page turns a
  // row into a real device (IMEI typed from the phone in hand) and
  // links it back through item_id. The unique key is the dedup guard:
  // re-importing the same order inserts nothing twice. unit_seq
  // distinguishes the units of a multi-unit order line.
  `
  CREATE TABLE phone_orders (
    id INTEGER PRIMARY KEY, source TEXT NOT NULL DEFAULT '', order_ref TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'phone',
    model TEXT NOT NULL DEFAULT '', storage TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '',
    purchase_date TEXT DEFAULT '', tracking TEXT NOT NULL DEFAULT '', price_before_tax REAL NOT NULL DEFAULT 0,
    received_date TEXT, status TEXT NOT NULL DEFAULT 'en_route', item_id INTEGER, note TEXT,
    unit_seq INTEGER NOT NULL DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE UNIQUE INDEX idx_phone_orders_unit ON phone_orders(source, order_ref, model, storage, color, unit_seq);
  `,
  // Parts attached to a resale unit (owner, 2026-12-25 — the
  // RepairDesk refurbishment flow he used before): a battery or a
  // screen taken from inventory and put into a phone bought for
  // resale. The part leaves stock at attach time (a stock move on
  // the part), its unit cost is frozen on this row, and the unit's
  // total cost becomes purchase price + attached parts — so the
  // profit at sale time comes out of the device line alone, the
  // part itself is never sold. A row is born on a phone order
  // (phone_order_id) or straight on the stocked item (item_id);
  // stock-in fills item_id on the order's rows so the list follows
  // the device. Removing a row puts the part back in stock and
  // takes its cost off the unit again.
  `
  CREATE TABLE attached_parts (
    id INTEGER PRIMARY KEY,
    phone_order_id INTEGER REFERENCES phone_orders(id),
    item_id INTEGER REFERENCES items(id),
    part_item_id INTEGER NOT NULL REFERENCES items(id),
    part_name TEXT NOT NULL DEFAULT '',
    qty REAL NOT NULL DEFAULT 1,
    unit_cost REAL NOT NULL DEFAULT 0,
    user_id INTEGER,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP);
  CREATE INDEX idx_attached_parts_order ON attached_parts(phone_order_id);
  CREATE INDEX idx_attached_parts_item ON attached_parts(item_id);
  `,
  // "Create ticket" on the Appointments page turns an appointment
  // into its repair ticket; the ticket created from it is remembered
  // here so the page can link to it and a second click can never
  // create a duplicate.
  `
  ALTER TABLE appointments ADD COLUMN ticket_id INTEGER REFERENCES tickets(id);
  `,
  // API keys carry their own role (owner, 2026-12-30): until now every
  // key acted as manager no matter what, so admin-only pages (Phone
  // Orders) were unreachable for the shop's own assistant. Existing
  // keys keep manager; an admin can raise a key in Settings → AI.
  `
  ALTER TABLE api_keys ADD COLUMN role TEXT NOT NULL DEFAULT 'manager';
  `,
];

function migrate() {
  const d = need();
  d.exec('CREATE TABLE IF NOT EXISTS _migrations (id INTEGER PRIMARY KEY)');
  const done = new Set(all('SELECT id FROM _migrations').map((r) => r.id));
  MIGRATIONS.forEach((sql, i) => {
    if (done.has(i + 1)) return;
    tx(() => {
      d.exec(sql);
      run('INSERT INTO _migrations (id) VALUES (?)', i + 1);
    });
  });
}

// Small key/value store for internal values that must never be exposed through settings.
function kvGet(key) { return get('SELECT value FROM kv WHERE key = ?', key)?.value; }
function kvSet(key, value) { run('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value); }

module.exports = { setDriver, migrate, tx, all, get, run, kvGet, kvSet };
