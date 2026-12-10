// Parses the text of a supplier order/invoice PDF into order lines.
//
// Supported formats (both are the files the suppliers themselves provide
// from an order/invoice page — no conversion step for the shop):
//   - MobileSentrix order PDF: header "Product Description | SKU | MPN |
//     Unit Price | Quantity Ordered | Subtotal"; SKU is a 12-digit number;
//     prices look like CA$46.97; the order number follows "Order Number".
//   - MK Mobile invoice PDF: table headed "ACTIVITÉ | UGS | DESCRIPTION |
//     QTÉ | TAUX | MONTANT"; SKU is the UGS value (e.g. LTSAM-10195);
//     prices are plain numbers; the invoice number follows "INVOICE Nº".
//     The 15-digit IMEI lines printed under the phone rows are not items
//     and neither is the "SOMMAIRE DU COMPTE" section above the table.
//
// Input: text items as pdf.js returns them, [{ str, x, y }] where x/y are
// the PDF coordinates of the item (y grows upward; items from different
// pages must already carry a page offset so no two pages share a y range).
// Output: { supplier: 'mobilesentrix' | 'mk-mobile', order_number, lines }
// with lines as [{ name, sku, unit_price, qty }].
// Throws an Error with a plain message when the format is unknown or no
// order line can be read — the caller shows it and imports nothing.
//
// Kept free of any browser or pdf.js dependency on purpose: the shop's
// tests run this file in Node with synthetic items, and the browser loads
// it as a plain <script> before app.js.
function parseSupplierPdfText(items) {
  const lines = groupTextLines(items);
  const msHeader = lines.findIndex((l) => /product description/i.test(l.text) && /\bsku\b/i.test(l.text));
  const mkHeader = lines.findIndex((l) => /activit/i.test(l.text) && /\bugs\b/i.test(l.text));
  if (msHeader !== -1) return parseMsLines(lines, msHeader);
  if (mkHeader !== -1) return parseMkLines(lines, mkHeader);
  throw new Error('This PDF is not a MobileSentrix order or an MK Mobile invoice. Download the order PDF from its Order View page (MobileSentrix) or the invoice PDF (MK Mobile).');
}

// Chrome's print-to-PDF (which produced the MobileSentrix order PDF) draws
// some punctuation with glyphs pdf.js cannot map to Unicode: they arrive
// as private-use characters. In these suppliers' PDFs they are always the
// same glyphs, so they are mapped back; anything else in the private-use
// range is dropped rather than left as garbage in a product name.
const PUA_MAP = { '\uE081': '(', '\uE082': ')', '\uE088': '-', '\uE092': ':', '\uE09D': '+' };
function cleanStr(s) {
  return String(s).replace(/[\uE000-\uF8FF]/g, (c) => PUA_MAP[c] || '').replace(/\s+/g, ' ').trim();
}

// Group raw text items into visual lines, top to bottom. pdf.js can split
// one word into single letters, so items on a line are joined by their
// positions, not with a blind space: an item that starts where the previous
// one ends continues the same word, a real gap starts a new word. Items
// carry pdf.js's `width` (same units as x); without it, items are simply
// concatenated.
function groupTextLines(items) {
  const clean = (items || []).map((it) => ({
    str: typeof it.str === 'string' ? cleanStr(it.str) : '',
    x: Number(it.x) || 0, y: Number(it.y) || 0, width: Number(it.width) || 0,
  })).filter((it) => it.str !== '');
  clean.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of clean) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(it.y - last.y) <= 2) last.items.push(it);
    else lines.push({ y: it.y, items: [it] });
  }
  return lines.map((l) => {
    const sorted = l.items.sort((a, b) => a.x - b.x);
    let text = '';
    for (let k = 0; k < sorted.length; k++) {
      if (k > 0) {
        const prev = sorted[k - 1];
        if (sorted[k].x - (prev.x + prev.width) > 1.5) text += ' ';
      }
      text += sorted[k].str;
    }
    return { y: l.y, text: text.replace(/\s+/g, ' ').trim() };
  }).filter((l) => l.text !== '');
}

function parseMoney(s) { return Number(String(s).replace(/,/g, '')) || 0; }

// --- MobileSentrix -------------------------------------------------------
// A product description can wrap over several lines and the SKU sits on a
// middle line, so a block of lines (separated from the next block by a
// blank line) is one item: the lines before the SKU line start the
// description, the lines after it finish it.
function parseMsLines(lines, headerIdx) {
  const gaps = [];
  for (let i = headerIdx + 2; i < lines.length; i++) gaps.push(lines[i - 1].y - lines[i].y);
  const small = gaps.filter((g) => g > 0 && g <= 500).sort((a, b) => a - b);
  const median = small.length ? small[Math.floor(small.length / 2)] : 14;
  const blockGap = Math.max(18, median * 1.5);
  let orderNumber = '';
  for (let i = 0; i < lines.length; i++) {
    if (/^order number$/i.test(lines[i].text)) {
      const next = lines[i + 1];
      if (next && /^\d+$/.test(next.text)) { orderNumber = next.text; break; }
    }
  }
  if (!orderNumber) {
    const lone = lines.find((l) => /^\d{9}$/.test(l.text));
    if (lone) orderNumber = lone.text;
  }
  const out = [];
  let current = null; let pending = [];
  const finish = () => { if (current) { current.name = current.name.replace(/\s+/g, ' ').trim(); out.push(current); current = null; } };
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^total\b/i.test(line.text)) break;
    // The header itself wraps: "Quantity Ordered" can put "Ordered" alone
    // on the line right under the header — it is not a product.
    if (i === headerIdx + 1 && /^ordered$/i.test(line.text)) continue;
    const prev = lines[i - 1];
    const newBlock = prev && (prev.y - line.y) > blockGap;
    const skuAt = line.text.search(/\b\d{12}\b/);
    if (skuAt !== -1) {
      finish();
      const after = line.text.slice(skuAt);
      const amounts = [...after.matchAll(/CA\$\s*([\d,]+\.\d{2})/g)].map((m) => m[1]);
      if (amounts.length < 1) continue;
      const tokens = after.split(/\s+/);
      const firstAmt = tokens.findIndex((t) => t.startsWith('CA$'));
      const lastAmt = tokens.map((t) => t.startsWith('CA$')).lastIndexOf(true);
      const qtyTok = tokens.slice(firstAmt + 1, lastAmt).find((t) => /^\d+$/.test(t));
      const qty = qtyTok ? Number(qtyTok) : 0;
      if (!(qty > 0)) continue;
      const before = line.text.slice(0, skuAt).trim();
      current = { name: [...pending, before].join(' ').trim(), sku: line.text.slice(skuAt, skuAt + 12), unit_price: parseMoney(amounts[0]), qty };
      pending = [];
      continue;
    }
    if (/CA\$/.test(line.text)) continue; // money without a SKU is not an item
    if (current && !newBlock) current.name += ' ' + line.text; // continuation of this item
    else pending.push(line.text); // start of the next item's description
  }
  finish();
  if (!out.length) throw new Error('No order lines found in this PDF. Check that it is the order PDF downloaded from the order page, not a scanned copy.');
  return { supplier: 'mobilesentrix', order_number: orderNumber, lines: out };
}

// --- MK Mobile -----------------------------------------------------------
// Every row carries its quantity, rate and amount at the end of the line,
// which is what anchors a row. The SKU is printed twice (ACTIVITÉ and UGS
// columns) and can wrap across two lines ("LTSAM-" / "10195"); the
// description can wrap too. IMEI lines (a lone 15-digit number) are ignored.
function parseMkLines(lines, headerIdx) {
  let invoice = '';
  for (const l of lines) {
    const m = l.text.match(/invoice[^0-9]*(\d{5,})/i);
    if (m) { invoice = m[1]; break; }
  }
  const out = [];
  let current = null; let pendingSku = false;
  const finish = () => { if (current) { current.name = current.name.replace(/\s+/g, ' ').trim(); out.push(current); current = null; } };
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    const low = line.text.toLowerCase();
    if (/^total\b/.test(low) || low.startsWith('sommaire de la taxe') || low.startsWith('solde à payer') || /^lcd['’]s are warranted/.test(low)) break;
    const tail = line.text.match(/(\d+)\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s*$/);
    if (tail) {
      finish();
      const rest = line.text.slice(0, tail.index).trim();
      const tokens = rest.split(/\s+/);
      let removed = 0;
      while (tokens.length && removed < 2 && /^[A-Za-z]{2,}-[A-Za-z0-9]*$/.test(tokens[0])) { tokens.shift(); removed++; }
      if (!removed) continue; // a totals line that happens to end in numbers
      const firstSku = line.text.split(/\s+/)[0];
      pendingSku = /-$/.test(firstSku);
      current = { name: tokens.join(' '), sku: firstSku, unit_price: parseMoney(tail[2]), qty: Number(tail[1]) };
      continue;
    }
    if (/^\d{15}$/.test(line.text)) continue; // IMEI printed under a phone row
    if (!current) continue;
    const tokens = line.text.split(/\s+/);
    if (pendingSku) {
      current.sku += tokens[0]; tokens.shift();
      if (tokens[0] === current.sku.slice(current.sku.indexOf('-') + 1)) tokens.shift(); // UGS copy of the wrapped part
      pendingSku = false;
    } else if (tokens[0] === current.sku.slice(current.sku.lastIndexOf('-') + 1)) {
      tokens.shift(); // UGS copy of the wrapped part, e.g. "iPH8P"
    }
    const rest = tokens.join(' ').trim();
    if (/^\d{15}$/.test(rest) || rest === '') continue; // IMEI on the same line as a SKU fragment
    current.name += ' ' + rest;
  }
  finish();
  if (!out.length) throw new Error('No invoice lines found in this PDF. Check that it is the MK Mobile invoice PDF, not a scanned copy.');
  return { supplier: 'mk-mobile', order_number: invoice, lines: out };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { parseSupplierPdfText };
if (typeof window !== 'undefined') window.parseSupplierPdfText = parseSupplierPdfText;
