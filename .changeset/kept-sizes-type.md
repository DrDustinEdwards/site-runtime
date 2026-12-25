---
"@dustinedwards/site-runtime": patch
---

`defineImages`'s type takes `sizes`. 1.4.0's `serve` and `respond` accepted it, but the type written out beside them did not, so a TypeScript site could not pass it. Both now share one `RespondOptions` and `ServeOptions`.
