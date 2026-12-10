# Vendored PDF reader

`pdf.min.js` and `pdf.worker.min.js` are the legacy build of pdf.js
3.11.174 (Mozilla, Apache License 2.0 — see `pdf.js-LICENSE`), copied
from the `pdfjs-dist` npm package. They are served from this shop like
any other file in `public/` — no CDN, no outbound call — so the strict
Content-Security-Policy (`script-src 'self'`) still holds and the reader
works offline of any third party. `app.js` loads `pdf.min.js` on demand,
only when a supplier order PDF is chosen for import; the worker is then
pointed at the same-origin `pdf.worker.min.js`.

To upgrade: download the same two files from a newer `pdfjs-dist`
release (the legacy build was ESM-only from 4.x on, so a newer version
needs the import code in `app.js` changed too) and replace these files.
