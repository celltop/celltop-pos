'use strict';
// Code 128 barcode encoder (subsets B and C), no dependencies — the POS
// prints device labels whose barcode is the IMEI, scanned back at the
// register to add the phone to the cart. Digit strings (IMEIs) encode
// in subset C, two digits per symbol; a leading digit goes in subset B
// first when the count is odd (a 15-digit IMEI), so the barcode always
// decodes to the exact serial. Anything else encodes in subset B.
// Loaded as a browser global (window.code128SVG) and required directly
// by the tests under Node.
(function (root) {
  // Bar/space widths per code value 0-106; every symbol is 11 modules
  // wide except Stop (106), which is 13.
  const PATTERNS = [
    '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
    '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
    '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
    '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
    '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
    '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
    '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
    '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
    '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
    '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
    '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
  ];
  const START_B = 104; const START_C = 105; const CODE_C = 99; const STOP = 106;

  function encode128(text) {
    const s = String(text);
    if (!s) throw new Error('Nothing to encode');
    const values = [];
    if (/^\d+$/.test(s) && s.length >= 2) {
      let rest = s;
      if (rest.length % 2 === 1) {
        values.push(START_B, rest.charCodeAt(0) - 32, CODE_C);
        rest = rest.slice(1);
      } else {
        values.push(START_C);
      }
      for (let i = 0; i < rest.length; i += 2) values.push(Number(rest.slice(i, i + 2)));
    } else {
      values.push(START_B);
      for (const ch of s) {
        const v = ch.charCodeAt(0) - 32;
        if (v < 0 || v > 94) throw new Error(`Character not in Code 128 B: ${ch}`);
        values.push(v);
      }
    }
    let sum = values[0];
    for (let i = 1; i < values.length; i++) sum += values[i] * i;
    values.push(sum % 103, STOP);
    return values;
  }

  // SVG with a 10-module quiet zone each side; CSS sets the printed
  // size, preserveAspectRatio="none" stretches bars uniformly.
  function code128SVG(text) {
    const values = encode128(text);
    let x = 10; let rects = '';
    for (const v of values) {
      const widths = PATTERNS[v];
      for (let i = 0; i < widths.length; i++) {
        const w = Number(widths[i]);
        if (i % 2 === 0) rects += `<rect x="${x}" y="0" width="${w}" height="40"/>`;
        x += w;
      }
    }
    const total = x + 10;
    const label = String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} 40" preserveAspectRatio="none" role="img" aria-label="${label}"><rect width="${total}" height="40" fill="#fff"/><g fill="#000">${rects}</g></svg>`;
  }

  root.code128SVG = code128SVG;
  root.encode128 = encode128;
  root.CODE128_PATTERNS = PATTERNS;
  if (typeof module !== 'undefined' && module.exports) module.exports = { code128SVG, encode128, PATTERNS };
})(typeof window !== 'undefined' ? window : globalThis);
