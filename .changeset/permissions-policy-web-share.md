---
"@dustinedwards/site-runtime": patch
---

The standard Permissions-Policy no longer lists `web-share`, which Chromium answers with an "Unrecognized feature" console warning on every page where it does not ship the feature (`PERMISSIONS_POLICY_UNRECOGNIZED` in `./headers` names what is left out; `permissionsAllowingSelf` leaves it out too, so Germomics' list loses its `web-share=(self)`). `web-share` already defaults to the page's own origin. A test now also pins that a 404 under `/api/` or `/preview/` is not counted in the 404 report.
