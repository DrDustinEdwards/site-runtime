---
"@dustinedwards/site-runtime": patch
---

Fix `pagedPdf` (`./print-pdf`): the page is now opened at the site's own address (the browser's request for it is answered with the markup) instead of loaded on about:blank, where a Paged.js document never finished: its `crossorigin` script was refused without Access-Control-Allow-Origin, Paged.js threw "Invalid URL" on a relative `url()`, and self-hosted fonts silently fell back. No change for the caller.
