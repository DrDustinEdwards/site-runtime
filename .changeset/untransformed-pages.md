---
"@dustinedwards/site-runtime": minor
---

`untransformedPages` (./worker) sends every HTML page with `no-transform`, compressed by the Worker, so Cloudflare's Web Analytics and Search for Agents edits no longer drop the page's ETag. `cloudflareBeaconPinned` and `searchForAgentsMeta` (./csp) are the beacon tag and search lines the site then writes itself. germomics moves to this first.
