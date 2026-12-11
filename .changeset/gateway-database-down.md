---
"@dustinedwards/site-runtime": patch
---

A page the gateway cannot answer because D1 or R2 is down for a moment is logged as a warning and answered 503 with `Retry-After` and `no-store`, as React Router's own error path already does, not logged as an error and answered 500.
