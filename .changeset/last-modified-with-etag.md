---
"@dustinedwards/site-runtime": patch
---

A stored page keeps a Last-Modified beside its ETag, so a repeat visit still gets a 304 when the edge drops the ETag from the page.
