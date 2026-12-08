---
"@dustinedwards/site-runtime": patch
---

Sentry 11 again, now that the Worker size limit is gone. The reports carry the same fields as before: `dataCollection` turns off user info, cookies, headers, bodies and query strings, `traceLifecycle: "static"` keeps the transaction scrub running, and the Renderer's per-request wrap goes through `withSentry`.
