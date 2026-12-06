---
"@dustinedwards/site-runtime": patch
---

`site-runtime-speed` no longer reads a deploy as a caching defect: it measures the pages between two readings of `/health`'s commit, measures once more when the commit moved or a validator was refused, and reports B1 and B7 as not measured when the site was still deploying.
