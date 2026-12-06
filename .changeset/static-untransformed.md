---
"@dustinedwards/site-runtime": minor
---

`staticSite` takes `untransformedPages`, as the gateway does: every HTML page leaves with `no-transform` and is compressed by the Worker, so the edge's Web Analytics and Search for Agents edits no longer drop its ETag. The asset server's strong ETag is sent weak once the body is encoded. The beacon and search-line helpers also live in the new `./page-tags`, which a page component can import without bringing the policy builder into the browser's bundle; `./csp` still exports them.
