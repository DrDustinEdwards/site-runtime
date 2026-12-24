---
"@dustinedwards/site-runtime": patch
---

`logEvent` writes an error line whose `error` is D1 or R2 down for a moment (`isDatabaseDown`) as a warning, so a page that caught one dropped read and carried on no longer reports to Sentry. The callers that made this choice themselves no longer do. `gateway_error` now carries the thrown error itself rather than only its message, so its causes are read and a Sentry report has its stack.
