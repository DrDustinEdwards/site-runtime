---
"@dustinedwards/site-runtime": patch
---

Edge cache fixes from the code audit.

- A page a route marks shared (`public, max-age=0`) with no `Cache-Tag` is stored under the pages tag, so a purge
  reaches it. Before, it was stored for a day with no tag and no purge could drop it.
- A public cookie sent twice (two `theme` values) is rendered live, never stored. Public cookies sent in another order
  share one stored page.
- Only a GET or a HEAD goes through the cache; an OPTIONS request is rendered live.
- A `publicPages` lookup that throws or rejects leaves the page unstored and logs `public_pages_failed`; the page is
  no longer a 500.
- A throw in the admin idle check or in `wrap` gets the gateway's 500 (or 503) with the security headers and a
  `gateway_error` line.
- `withAdminIdle` times a page's `.data` request like the page, so `/admin.data` signs an idle admin out too.
