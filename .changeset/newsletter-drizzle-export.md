---
"@dustinedwards/site-runtime": patch
---

`./newsletter-drizzle` is now in `exports`; it was added to the published files without its export, so no site could import it.
