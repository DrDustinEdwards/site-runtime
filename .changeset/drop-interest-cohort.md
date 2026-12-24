---
"@dustinedwards/site-runtime": patch
---

The standard Permissions-Policy no longer lists `interest-cohort`, which Chromium answers with an "Unrecognized feature" console warning (FLoC, what it opted out of, is gone). A site that writes a `_headers` file regenerates it.
