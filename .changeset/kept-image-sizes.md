---
"@dustinedwards/site-runtime": minor
---

`defineImages`'s `serve` and `respond` take `sizes`, an R2 bucket to keep each finished size in (under `sizes/`), read before any transform. The edge cache is per data center and forgets, so every size was transformed and billed again each month; foxing.app used up the account's 5,000 free transforms (error 9422) and its covers fell back to the full originals. A site that passes no `sizes` behaves as before.
