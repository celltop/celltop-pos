# OpenRepairPOS — product truth

The single source of truth for what OpenRepairPOS is and does. The website, guides, FAQ, social posts and anything an AI says about the product must agree with this file. If a feature isn't listed under "What it does today", don't claim it.

- **Version described:** 0.5.0
- **Last checked against the code:** 2026-12-07
- **Website:** https://openrepairpos.com
- **Source code:** https://github.com/turkert/openrepairpos
- **License:** MIT (free to use, change and share, including commercially)
- **Made by:** OpenRepairPOS, an independent open-source project (MIT), maintained by its contributors. The app includes a built-in Parts4Cells reorder integration; in the CellTop fork it is switched off (owner decision 2026-12-21), so no Parts4Cells supplier default, reorder links or cards appear. Upstream, the maintainers have a working relationship with Parts4Cells, which is disclosed on the website's disclosure page.

---

## In one sentence

OpenRepairPOS is free, open-source software for running a repair shop (tickets, point of sale, inventory, invoices and reports), which each shop runs in its own free Cloudflare account and can control from Claude or ChatGPT.

## Who it's for

- **Main audience:** independent phone, tablet and computer repair shops, from one technician to a small team.
- **Also fits:** other repair shops that check in an item, fix it and invoice for it (watches, cameras, consoles, small electronics). Shops can add their own ticket fields, such as VIN or mileage.
- **Not built for:** multi-location chains, franchise management, mail-in repair depots or warranty centers. Those features don't exist yet.

## What it costs

| | Cost |
|---|---|
| The software | Free. No subscription, no per-user or per-ticket fees. |
| Hosting on Cloudflare | Free on the Cloudflare Workers Free plan for a typical shop. Cloudflare's limits apply, e.g. 100,000 requests a day. |
| Optional extras the shop pays for directly | SMS (Twilio), email (Resend or the shop's own email server), its own domain name. |
| Claude or ChatGPT | The shop's own plan. See "AI assistants" for which plans work. |

The project doesn't host shops, store their data or charge for anything.

---

## How a shop gets it

### Option 1: One-click on Cloudflare (recommended)
1. Click **Deploy to Cloudflare** on openrepairpos.com or the GitHub page.
2. Sign in to (or create) a free **Cloudflare** account and a free **GitHub** account. Both are required: Cloudflare copies the code into the shop's GitHub, then builds and runs it.
3. Click **Deploy**. Cloudflare creates the app and its database. It takes about two minutes.
4. Open the new address (e.g. `openrepairpos.<name>.workers.dev`) and create the owner account. Tick "Add sample data" to try it with sample data first.
5. Optional: connect the shop's own domain in Cloudflare (e.g. `repairs.myshop.com`).

**Important:** whoever opens a fresh install first becomes its owner, so the shop should create its account right after deploying. Shops that want extra safety can add a `SETUP_CODE` variable in Cloudflare before opening the address.

### Option 2: Run it on your own computer or server
Docker (`docker compose up -d`) or Node.js 22.5+ (`npm start`). Data is a single SQLite file in the `data/` folder. Claude and ChatGPT can only reach it if the shop also puts it online over HTTPS. This option is for technical users.

### Updates
A Cloudflare install is a copy in the shop's GitHub account. It does **not** update automatically when a new version is released. *(An update notice and one-click update are planned.)*

---

## What it does today

### Repair tickets
- Check in a device: customer, device type, brand, model, IMEI/serial, passcode, problem, priority, due date.
- Repair types (editable list): a ticket can carry several at once — tick all that apply, e.g. screen + battery — shown as pills on the ticket, the ticket list and the board, and searchable. Only types from the list can be put on a ticket; a type already on an old ticket stays shown and keepable even if it is later removed from the list. Plus up to 30 shop-defined extra fields (e.g. VIN, mileage, color).
- Quick pick from the shop's repair price list, which fills in device, price and warranty, and reserves the linked part. The Repair Prices page drills down by buttons — brand, then model, then the model's services — and every service line has its own Create ticket button that opens the check-in form already filled from that price; a search box covers the whole list at once, and the check-in quick pick is a search too, not one long dropdown. Under Apple, the families come in a fixed order — iPhone first, then iPad, then MacBook — and the iPhone models are grouped one row per series, newest series first, with the top trim first inside a row (Pro Max, Pro, base, Plus, Mini, e); iPad models form one row per line, newest first; MacBook models group by family (Air, then Pro, then Neo, then the 12-inch) and, inside Air and Pro, one row per generation, newest first — chip generations ahead of the Intel years — labelled "MacBook Air · Série M5" for chips and "MacBook Air · 2015" for years, with the PROLED XDR Pros on their own row, sizes ascending inside a row, Retina before non-Retina at the same size and the base variant before its "Pro" variant. Under Samsung, the first separation is Phone, then Tab (shown only when Tab prices exist), then Série A, Série S and Note, with one row per model inside a series, newest first — except Série A, whose models group one row per last digit (A07, A17, A57 on one row; A05, A15, A25, A35, A55 on the next), newest digit row first. Under Google, Pixel models group one row per generation, newest first, Pro XL, Pro Fold, Pro, base, then the a model inside a row. Generation rows are labelled "Série NN" for iPhone, Pixel and Samsung S alike; Samsung S models group one row per generation with that label (Ultra, Plus, base, then Edge, FE, 5G, e inside a row).
- Pre-repair and post-repair checklists (editable list).
- Custom statuses in the shop's own order. Default: New → Diagnosing → Waiting for approval → Waiting for parts → In repair → Ready for pickup → Completed / Cancelled.
- List view and drag-and-drop board view. Overdue tickets are highlighted. Filter by status, technician and text.
- Assign a technician. Internal notes (staff only) and diagnostic notes (shown to the customer).
- Parts and labor lines. Parts come out of stock when added and go back when removed. Cancelling a ticket that was never invoiced gives everything back too: every stocked line on it — the repair's part, a tempered glass or accessory sold with the repair, a reserved device with its serial — returns to stock (reason "Ticket cancelled" in the item's history, plus a system note on the ticket), and the lines are cleared, so a reopened ticket starts clean and cancelling twice cannot restock twice. An invoiced ticket restores nothing on cancel — void its invoice first, like for changing parts or customer. Completing a ticket restores nothing: the parts were really used. The price of a part or labor line can be changed when adding it or later on the ticket, before invoicing — a part sold below its catalog price, a labor discount. The block ends with Subtotal, each sales tax and a Total that includes the taxes — the amount the customer will pay, computed exactly like the invoice for the same lines (a line whose TTC box is ticked already carries its taxes).
- **Deposits** taken at check-in or later. They're applied to the invoice automatically. Any excess becomes store credit.
- **Job timer:** start/stop per technician, plus manual time entries.
- Warranty days per ticket.
- Printable bench label and repair receipt (A4 and 80 mm thermal), with a QR code for the tracking link. The receipt shows the price estimate but no promised date, and no customer line at all when the ticket is a walk-in (never "Client de passage"). The due date still shows on the staff ticket page, lists, board and bench label.
- Once a ticket is invoiced, its parts and labor are locked. Voiding the invoice unlocks them.
- A ticket's customer can be corrected from the ticket's Edit window (prepared 2026-12-15, in the next batch — not deployed yet): the current customer starts selected, Change opens the same search-as-you-type picker as check-in (server-capped results, first 8 shown, so it stays fast with thousands of customers), and Cancel changes nothing. The move leaves a system note on the ticket (old customer → new customer), deposits on the ticket follow it, and the next invoice bills the new customer. An invoiced ticket keeps its customer — the invoice, its payments and any store credit belong to that customer — so void the invoice first, exactly like changing parts or labor; saving Edit with the customer untouched still works on an invoiced ticket.
- A ticket with no parts or labor bills its estimate when invoiced, even with retail products added.
- The ticket closes automatically (Completed) once its invoice is paid in full. A deposit that covers the bill closes it at invoicing.

### Customer updates
- Each ticket has a private tracking link. It shows status, progress, estimate, due date and technician updates, with no login. Internal notes and passcodes are never shown. The page carries no "Powered by" branding.
- Automatic email and/or SMS when a ticket reaches chosen statuses. Default: Waiting for approval, Waiting for parts, Ready for pickup. Email needs Resend or SMTP; SMS needs Twilio. Either can also go to a webhook.

### Point of sale and invoices
- The sidebar carries the shop's official CellTop logo — an optimized WebP (under 20 KB) of the same logo file the website header uses, shown 30 px tall — instead of a text wordmark.
- Product tiles, search and barcode scanning (any USB/Bluetooth scanner that types). Scanning a device's IMEI in the search box and pressing Enter adds that phone or computer to the cart, exactly like scanning a barcode — the search box says "Scan barcode / IMEI", and typing an IMEI also filters the tiles. A sold device cannot be added, and a device already in the cart is not added twice. Category cards above the tiles filter by the items' category (from the item's Category field): a grid of visual cards (line icon, name, item count) in the shop's fixed order — Case/Temper, Accessories, Phones, Lucky/Chatr, Services — with any other category in use appended after, alphabetical. There is no "All" category card — the level starts straight at the categories, and the search box still finds anything sellable. The category cards, brand cards and model pills run at their first-deployed size. Parts items never reach the till at all (they are used on repair tickets, not sold at the counter, so they are filtered out of the Point of Sale list, search and scan included). Only one level shows at a time: picking a category hides the category cards so the subcategories get the whole view, picking a subcategory hides that row for the models, picking a family with variants hides that row for the variants, and picking a model or variant leaves the products; a breadcrumb over the levels stays visible above and jumps back to any level. When a category is selected, its subcategories appear (from the item's Subcategory field — a brand inside the category, e.g. Case/Temper → Apple, Samsung): brand cards carrying the official brand logos in gray — the same SVG logos the shop's website shows, with the brand name in plain text as the fallback for a brand that has no logo — for the brand-led categories (Case/Temper, Phones, Parts, Laptop), and simple pills for the others (Accessories types, Lucky/Chatr carriers, Services). When a subcategory is selected, a third row of model pills appears (from the item's Model field). In Case/Temper only, the models are grouped by generation into families (e.g. Case/Temper → Apple → 13, 15); picking a family with several variants opens a fourth row with the variants themselves (13 → 13, 13 Pro, 13 Pro Max), while a family with a single variant goes straight to the products. Family membership comes from the Model field, which in Case/Temper usually holds only the generation. When an item's Model field names exactly one complete variant of the family (e.g. "17 Pro Max"), that is its variant; otherwise the variants are read off the product names ("Case iphone 13 pro" is the 13 Pro variant of the 13 family), because that is where the shop's data carries them — an item with several model values inside one family, or only the bare generation, keeps the name reading. A letter glued to the generation in the name is that generation's own variant, tiled right after the base variant ("16e" is the e variant of the 16 family, "17e" of the 17 family). A grouped name gives each of its families the variant its own segment names, and a name with no readable suffix for the clicked generation falls back to the base variant, so every item of a family stays reachable under exactly one variant. Everywhere else — Phones above all — there is no family level: the row lists the full model names flat (e.g. Phones → Apple → iPhone 15 next to iPhone 15 Pro Max) and picking one goes straight to its products. The models, families and variants are derived from the sellable items only: a sold device (stock 0) creates none of them — the device itself stays in the Inventory — and the brand-card counts follow the same rule; other items at stock 0 still create their model, since they can be reordered. "All" at any level resets that level, and items with no subcategory or no model only show under "All" at that level. The selected card or pill is marked in Apple blue (#0071e3). The Point of Sale is the app's home screen: opening the app (or signing in) lands on the till, and the Dashboard keeps its own address in the menu. API responses are cached in memory for the session and reused when a screen is revisited, instead of refetching everything on every visit; any write clears the cache, so a screen never shows data older than the user's own last action, and a full page reload starts empty. The cart in progress and its attached customer live in session state too, so leaving the Point of Sale for another screen and coming back restores the sale exactly as it was; the cart empties only on a completed sale or an explicit Clear. "Hold sale" parks the current cart in a held list — each entry shows its customer, or the time it was held, with its item count and total — and opens a fresh cart; resuming a held sale restores it exactly, never overwrites a cart in progress without asking (hold it first, or cancel), and deleting a held sale asks for confirmation. When a till sale completes, printing the new invoice's receipt returns to the Point of Sale by itself once the print window closes (the browser's afterprint event, no timer), ready for the next customer; printing an invoice reached any other way does not move.
- Edit quantity, price and description, two configurable sales taxes (name + rate each, both on the pre-tax subtotal, with per-item taxable/non-taxable). Each cart line shows the description on its own line (remove button at its end), then price, quantity and the tax-inclusive box on a second line, each labelled (Prix, Qty, Tx in) so a new employee can tell the boxes apart. The description is stored on the invoice line and prints on the invoice and the 80 mm receipt. There is no discount box at the till: to give a lower price, edit the price on the line. Each tax shows as its own line on the invoice; set a rate to 0 to disable that tax. The shop's tax registration numbers (Settings → Store) print on the invoice (A4 and 80 mm) when filled in — never on ticket receipts or purchase orders.
- **Tax-inclusive sales:** tick the "Tx in" box on a POS cart line when that item's price already includes the taxes. The invoice then works out that line's pre-tax subtotal (price ÷ (1 + sum of the tax rates)) and shows each tax separately, with the printed line price itself shown before taxes (an 80,00 $ TTC battery prints 69,58 $); other lines keep the normal tax-added math, so one invoice can mix both. There is no "(TTC)" mark and no "Prix taxes incluses" note on the printed invoice, the 80 mm receipt or the till totals — the taxes are already itemised underneath. The total stays the price the customer pays. Each line remembers its own choice, so a reprint shows the same prices. Invoices saved before per-line flags keep their whole-invoice flag and reprint as before. The same per-line TTC box exists on repair tickets (parts and labor): tick it when a part or labor price already includes the taxes, or flip it later on the ticket before invoicing; the repair invoice mixes TTC and taxed lines the same way.
- Payment methods: cash (with change calculation), debit, credit (asks for the card reference / last 4), bank transfer, store credit, other. Invoices paid with the old 'card' method before this change still show as Card.
- **Split payment at the till:** the Split button opens Cash, Debit and Credit amounts that must add up to the sale total; Confirm creates the invoice already paid, with one payment per method (e.g. $20 cash + $100 debit on a $120 sale). A split that does not add up is refused at the till; partial payments are still possible on the invoice's Take payment. **Split payment on the invoice:** Take payment also has a Split button, with the same Cash, Debit and Credit amounts against the invoice balance; each part is recorded as its own payment, so a repair invoice can be paid $20 cash + $100 debit in one step instead of two Take payment steps.
- **Debit/credit payments by design:** cards run on the shop's own terminal, so the shop keeps its processor and rates, and card numbers never enter OpenRepairPOS (no card data to protect, no processor lock-in). The payment is then recorded here. Public wording: present this as a benefit, not as a missing feature (owner decision 2026-11-04).
- Partial payments and unpaid invoices. One-click invoice from a ticket.
- A manager can correct the cost recorded on a single line of an issued invoice (API: `PUT /invoices/:id/lines/:line`). Invoice lines snapshot the item's cost at sale time and the profit reports read that snapshot, so when an item was entered in inventory with its purchase cost missing, the correction repairs the reported profit. Only the cost changes — never the price, taxes or payments — and a void invoice's lines cannot be corrected.
- Print or save as PDF through the browser. Invoices also print as an 80 mm thermal receipt (stacked rows, no wide table) from the "Print 80mm receipt" button on the invoice page — set the printer's paper size to 80 mm in the print dialog.
- The invoice page header keeps the destructive action apart: "Void" sits completely on the left of the bar, and the right-hand actions end with an ✕ that closes the invoice and returns to where the cashier came from (the till, after a sale).
- Void an invoice: retail stock returns, store credit is refunded, deposits go back to the ticket. Cash, debit and credit refunds are flagged for the shop to handle.
- Change an invoice's date (manager only, "Change date" on the invoice page): for a sale voided and redone after midnight, so it counts on the right day. The invoice and its payments move together to the chosen past day (future dates refused), so daily revenue and money received both follow; deposit payments keep the date the deposit was taken. An invoice can also be created with a past date through the API (`date` on create, manager only).

### Customers
- Search by name, phone, email or company. Each customer shows their tickets and invoices.
- Store credit balance (managers can adjust it).

### Inventory and purchasing
- Parts, retail products and services. SKU, barcode, category, subcategory, model, cost, price, supplier, supplier SKU, low-stock level (or no low-stock alert at all, per item). Category, Subcategory and Supplier are closed dropdowns: the values already in use, plus one "＋ Add new…" entry that asks for the new value — nothing can be typed into the fields themselves, so a slip like "APPLE" cannot file a second value next to "Apple". The category list shows the shop's cleaned set first in its fixed order, then any other category in use; the subcategory list shows only the chosen category's own values — its guided list (brands for Case/Temper / Phones / Parts, types for Accessories, carriers for Lucky/Chatr) plus the subcategories already used inside that category; the supplier list shows the suppliers in use. On creation and on edit the server reuses an existing spelling when a category, subcategory or supplier differs only by case or surrounding spaces, so near-duplicates are never filed (on an edit, only spellings another item already uses are reused, so a value only this item carries is never rewritten under it); on creation the same reuse applies to each model. Cases and Tempered Glass were merged into the single category Case/Temper: on creation, an item filed under either old name is stored under Case/Temper instead, so the split categories cannot come back. Models are not typed either: a dropdown adds them one at a time from the canonical catalog models for the chosen brand plus the shop's own custom models, as full names for Phones / Parts and as short forms ("15", "S24") for Case/Temper, the added ones sit under the dropdown as chips that a click removes, and a model already on the item stays checked even when neither list knows it. A model the catalog does not know yet is added through the dropdown's "＋ Add new model…" entry: it is saved on the server under its brand and offered for every item from then on. MacBook models are not offered in Case/Temper — no cases or tempered glass are sold for them. The inventory list is grouped by category (alphabetical by name inside each group, items with no category first) with a header row per group, and can be filtered by category, kind, supplier or low stock (the supplier filter pairs with low stock to list one supplier's reorder). Item search matches the typed text as a whole phrase, and — with two or more words — also word by word: every word must appear in the item's name, brand, model, color or storage, in any order, partial words included ("lcd 15" finds "Écran LCD iPhone 15", "temper 15" finds its Tempered Glass). Category and SKU stay out of the word matching, so a word cannot pull in a whole category or an item whose SKU happens to contain it; full SKUs, barcodes and serials still match as before.
- Low-stock alerts and full stock history with reasons, including returns to supplier (RMA). Unique devices never trigger a low-stock alert: each one is sold once by IMEI and cannot be reordered, so a sold device is not low stock. Any other item can opt out with "Don't alert when low on stock" in its editor (for products the shop won't reorder): it then stays out of the dashboard low-stock card, the Inventory "Low stock only" filter, the reorder list, the low-stock count in reports and the `stock.low` webhook, and its stock pill no longer turns red. Items that used the old workaround of a negative low-stock level were converted to this opt-out automatically, with their level reset to 2.
- In the Inventory "Low stock only" view, each item carries an order toggle (manager and up): off reads "En attente de commande", on reads "Commandé", so an item already ordered is not ordered twice while the delivery is in transit. The flag is stored per item and clears itself as soon as the stock comes back above the item's low-stock level, whichever way the stock came in (adjustment, supplier order import, stock count, a voided sale) — the next low cycle starts un-ordered.
- Serial/IMEI numbers per item.
- **Unique devices (phones, computers):** "New device" in Inventory, next to "New item", adds one unit with a serial / IMEI (required, unique), brand, model, battery %, grade (A excellent, B good, C acceptable), color, storage and price. A device has stock of 1 and files under its category → brand → model, so the till finds it like any item: the form asks for the category (Phones by default; a laptop for resale files under Laptop). At the till its serial is marked sold and the invoice line prints the IMEI, battery and grade (added by the server, so the cashier cannot erase them); a sold device no longer appears on the till tiles at all (it is still listed in Inventory, and scanning its IMEI still refuses it with a message), so it cannot be added to a cart or sold a second time, and voiding its sale puts the serial back in stock. Attaching a device to a repair reserves it the same way until the line is removed. "Print label" on a device prints a 40 x 30 mm price label (model, storage + battery, Code 128 barcode of the IMEI, price) on any label printer installed on the computer; the barcode scans back at the till like the IMEI itself. Items in the Laptop category get the same two label buttons with a laptop layout — brand + model (Apple laptops show the model alone: "MacBook Air 13 (2018)", never "Apple MacBook…"), the specs written in the product name after the first "·" (e.g. "i5 10th · 256 SSD · 8GB RAM"), a Code 128 barcode of the item's barcode or SKU, and the price — because laptops for resale carry no serial number here, so they are ordinary products, not devices. On the downloaded PNG the title shrinks until it fits the label width, so a long model name never runs off the edge.
- Stock count screen. CSV import (generic CSV creates new items; a supplier order CSV adds the ordered quantities to the stock of the products already in the inventory — see below).
- **Supplier order import:** Inventory → Import accepts the order PDF the supplier itself provides — a MobileSentrix order PDF (Download → Download PDF on the order page) or an MK Mobile invoice PDF. The file is read in the browser with a bundled PDF reader (vendored under `public/vendor/`, no CDN, no outbound call). Each line is matched to a product already in the inventory by supplier SKU (supplier SKU first, then the shop's own SKU) and its quantity is added to stock (reason Received, ref `MS-<order number>` or `MK-<invoice number>`); cost and price are never changed. A line whose product is not in the inventory yet is skipped and listed, and it also waits under the Inventory "Items to create" button (with a count badge): the skipped lines are stored server-side, one row per supplier + supplier SKU, so the list survives closing the import screen, and a later order naming the same new product refreshes its row instead of duplicating it. Clicking a row opens the usual New item form pre-filled with what the order knows — name, supplier SKU (also filled in as the item's own SKU, which the shop can overwrite; a blank SKU field takes the order's SKU on save), the unit cost when the file carried one (the PDF parsers read it; the supplier order CSV has no cost column, so nothing is invented there) and the supplier — while category, model and selling price stay the shop's to pick. The waiting name is the product name alone: the fulfillment status and shipment weight the supplier page prints inside the description ("Order fulfilled", "0.30 lbs") are stripped on the way in, and rows stored earlier are repaired in place when the list is read; inventory item names are never changed by this. Saving creates the item and receives the ordered quantity into stock under the original order ref, then clears the row; cancelling leaves the row waiting, and a row can be dismissed without creating anything. A numbered order that already put stock in can never be imported again — the import is refused with the date and line count of the first receipt — so a receipt cannot be doubled by mistake; an order whose lines were all skipped received nothing and can still be imported once the products exist. After a successful import the Import button stays disabled and the parsed lines are cleared, so the same file must be picked again to import anything else. Devices (one serial, stock of 1) and services never take received stock. A scanned PDF with no text layer is rejected with a clear error, and so is any other file. A MobileSentrix order CSV works the same way as a fallback.
- **Supplier orders:** Inventory → "Supplier orders" lists every supplier order received into stock, newest first, searchable by the supplier's order number or by supplier. An order is rebuilt from what the import left behind — one Received stock move per received line, all sharing the order ref, plus any lines still waiting in "Items to create" — so there is no separate order document to keep. Opening an order shows its received lines (product, quantity, unit cost, line total) and its waiting lines, with the order total; the unit cost recorded on each stock move at receipt time is what the lines and total are built from. Receipts recorded before unit costs were kept on moves — and receipts that carried no cost — show "—" for the cost and are left out of the total, which is then marked partial; no cost is ever filled in after the fact. The order ref in a product's stock history is a link that opens the same order.
- Purchase orders: create, mark ordered, receive in full or in part. Receiving updates stock and cost.
- **Find on supplier:** on an item page, a menu with the shop's own suppliers (MobileSentrix, MK Mobile, Wplus). Each opens that supplier's search in a new tab, by supplier SKU (then shop SKU, item name only as a last resort). Links only — the app sends nothing.
- **Reorder list:** low-stock items with suggested quantities, a downloadable order list, and one click to turn them into a purchase order. In the CellTop fork the Parts4Cells integration is switched off, so the list carries no "Find on Parts4Cells" links and suggests no supplier by itself.

### Appointments
- Two-week planner. Book, mark done, cancel. Bookings can also come from an AI assistant.
- **Amelia sync (included script, `scripts/amelia-sync.js`):** reads the shop's Amelia booking notification emails from Gmail and creates the matching appointment in the POS (`POST /appointments`, source `amelia`). One-way only (website → POS); it skips duplicates and only syncs approved bookings. Needs a POS API key in `POS_API_KEY`; run it on a schedule (e.g. every 30 minutes) — it does not run inside the app.

### Reports
- **Admin only** — the owner's numbers; managers and techs get no menu entry, the page refuses them, and the API (which also feeds the CSV export) returns 403.
- Revenue, money received (invoice payments plus ticket deposits not yet applied — a deposit is not revenue until the repair is invoiced, so the two differ on any day a deposit is taken; the dashboard shows both for today), gross profit, tax collected, cost of goods, outstanding balances, deposits held, inventory value. Gross profit is revenue minus tax minus cost of goods, except that the cash-paid share of an invoice's tax is not subtracted (cash sales often don't collect the tax from the customer); split payments prorate, unpaid invoices subtract the full tax. Revenue and tax-collected figures are unaffected.
- Daily sales, payments by method, top devices, top sellers.
- **Profit by repair type:** jobs, revenue, parts cost, profit, profit per job, margin. A ticket with several repair types splits its revenue, parts cost and profit evenly between them (leftover cents to the first types), so the rows add up to the real total instead of counting the same profit once per type; it still counts as one job under each type, so the jobs column can total more than the number of tickets. Tickets with no type land under "Unspecified".
- **Technicians:** tickets closed, hours logged, revenue, profit, revenue per hour, commission.
- Any date range, in the shop's time zone; opens on today only by default. CSV export.
- **Daily page** (admin only — the owner's own sheet; managers and techs get no menu entry and the API refuses them): the month sheet, one row per day of the month with prev/next month navigation and a month-total row. Columns, in the owner's order: date, weekday, Cash, Card (debit + credit subtotal), Total, Total profit, then Repair, Phones, Accessories and Recharge each followed by its own profit column, and far right the Debit, Credit, Other (bank transfer / store credit / other, shown only when the month has any) and Card fees detail (the month-total row carries every column). Each column group is tinted (cash pink, card turquoise, total green, a soft hue per sale type) in both light and dark themes, and a day's Total and Total profit cells turn green when the day's profit reaches $300, red below it (future and no-sale days and the month-total row stay neutral). Money columns count what was received that day by method (invoice payments on non-void invoices plus ticket deposits not yet applied, by local payment day — the same "received" logic as Reports); legacy `card` payments count as credit. Card fees are 2.3% of the day's credit plus $0.10 per debit transaction received that day (the terminal's in-person rates: credit is a %, Interac debit is a flat 10 cents a transaction; a split payment with a debit part counts as one debit transaction). The sale-type columns split each payment across its invoice's lines by line value, so they add back up to the day's Total: Phones = devices sold (`kind = device` / category Phones — the pre-rename "Devices" is still accepted), Recharge = top-up cards (category Lucky/Chatr — the pre-rename "Recharge" and "Carte de recharge" still match), Repair = lines that came off a repair ticket (its parts and labor) plus deposits not yet applied, Accessories = everything else (cases, tempered glass, a part sold on its own, misc services, uncategorized lines). Each profit column is that category's share of what was received, minus its lines' cost (unit cost as entered, no tax added on top), minus tax only on the non-cash share — the same basis as the Reports gross profit, split payments prorated — so Total profit reconciles with the Reports gross profit for the day once its invoices are paid in full. A deposit not yet applied counts in Repair sales but earns no profit until the repair is invoiced. The table scrolls inside its own box, both ways, with the header row pinned so the column names stay visible.

### Team
- Unlimited users. Roles:
  - **tech:** tickets, customers, POS, appointments.
  - **manager:** adds inventory, purchasing, voids, store credit.
  - **admin:** adds reports, the Daily page, settings, users, API keys, webhooks.
- Commission % per technician, based on profit or on revenue.
- Clock in / clock out.

### AI assistants (Claude and ChatGPT)
OpenRepairPOS includes an MCP server, the standard way AI assistants connect to apps. Once connected, the shop can work by chat, e.g.:
- "What's waiting for parts?"
- "Check in an iPhone 13 screen for Maria, 713-555-0142, deposit $50 cash"
- "Mark T-1004 ready for pickup"
- "Book Kevin tomorrow at 3pm"
- "What's low on stock? Make a Parts4Cells purchase order"
- "Profit by repair type this month?"

**Tools available to the AI:** search, fetch, find/get/create customer, list/get/create ticket, change status, add note, add part or labor, record deposit, log repair time, quote repair (from the price list), search inventory, adjust stock, Parts4Cells reorder list, create purchase order, create/get invoice, record payment, list/book appointments, shop report, shop info.

**How to connect:**
1. In OpenRepairPOS: Settings → AI & API → Create key. Copy the MCP link.
2. **Claude:** Customize → Connectors → + Add → Add custom connector → paste the link. Works on all Claude plans; the Free plan allows one custom connector. Once added, it also works in the Claude mobile apps.
3. **ChatGPT:** turn on Developer mode, then add the link as an app. This is a beta and needs a paid plan. *Plan details vary by source; verify on OpenAI's help center before publishing a specific plan list.*

**Limits:**
- The shop must be online over HTTPS. Cloudflare installs are.
- API keys act with **manager** rights. Shops should create one key per assistant and revoke unused keys. Keys are created and listed by admins only, so the MCP `shop_report` tool (revenue/profit) is reachable only with a key the owner issued — managers and techs cannot get one on their own, even though the Reports page itself is admin-only.
- Assistants ask for confirmation before making changes.
- Device passcodes are never sent to the AI assistant. Internal notes are (they're staff data, and the assistant acts as staff).

### Integrations
- **Webhooks:** send events to Zapier, Make, n8n or custom code. Events: ticket created, status changed, deposit, invoice created/paid/voided, customer created, appointment booked, stock low. Optional HMAC signature.
- **REST API:** everything the app does, with an API key.

### Security and data
- Each shop's data is in its own Cloudflare account (or on its own server). Nobody else, including the project, has access.
- Passwords are hashed (PBKDF2). Sessions end on sign-out or password/role change. Logins are rate-limited.
- Strict browser security policy, checks against requests from other sites, role checks on every action.
- Reviewed before release for business-logic, security and usability bugs, plus a final independent launch review (2026-11-03). All confirmed issues were fixed and are covered by automated tests.

### Runs on
Any modern browser on a PC, Mac, tablet or phone. There's no app to install. The layout works down to phone width. The staff interface is in English; everything the customer sees — invoices, 80 mm receipts, repair receipts, ticket labels and the public tracking page — is in French (Québec French).

---

## What we're working on (not available yet)

Don't claim these as available. Public wording: **"We're working on it."** Never give dates.
- Loyalty points and gift cards.
- Online booking widget or repair-quote widget for the shop's website.
- Self check-in kiosk or a separate customer-facing display.
- Device buyback / trade-in.
- Multiple locations, stock transfers, franchise tools.
- QuickBooks / Xero sync, Shopify / WooCommerce sync.
- Email/SMS marketing campaigns, Google review requests.
- AI phone receptionist.
- Offline mode, native mobile apps.
- Automatic updates for Cloudflare installs.

## Roadmap (planned, not promised)

1. Update notice and one-click update for Cloudflare installs.
2. Online booking and repair-quote widget.
3. Loyalty points and gift cards.
4. Kiosk / self check-in.
5. Buyback / trade-in.
6. Multi-location.
7. QuickBooks / Xero export.

## Wording rules for marketing

- Say **"free forever"** and **"free and open source"** (owner decision 2026-11-06): OpenRepairPOS is MIT-licensed, has no paid version, and the copy a shop installs is theirs to use at no cost, permanently. Cloudflare's free plan hosts it in the shop's own account.
- Say **"runs in your own free Cloudflare account"**. Mention that a GitHub account is also needed.
- Say **"works with Claude and ChatGPT"** with the plan notes above. Don't claim support for other assistants unless tested.
- **Competitors:** openrepairpos.com may name competitors anywhere on the site, including the blog (owner decision 2026-11-06). Say nothing promotional about them, compare on criteria where OpenRepairPOS truly wins, take every competitor price or limit from the vendor's own page with the date checked (evidence in `operations/research/`), never state anything false or misleading, and list what OpenRepairPOS doesn't have yet plainly.
- Don't use competitors' logos, screenshots or wording.
- **Independent project:** don't present OpenRepairPOS as a Parts4Cells product or say it is sponsored by Parts4Cells. Do keep the disclosure: the app has built-in Parts4Cells reorder links (switched off in the CellTop fork; buying through them is optional, any supplier can be used) and the maintainers have a working relationship with Parts4Cells.
- **Zero data collection:** the app sends no analytics, usage data, owner emails or shop data to the project or anyone else (owner decision 2026-11-03). Never add telemetry without changing this file and the website first. The fixed utm tag on Parts4Cells links is not telemetry: the app sends nothing; it only labels the link the shop chooses to click.
- Missing features: say **"We're working on it"**, never a date.
