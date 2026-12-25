---
"@dustinedwards/site-runtime": patch
---

The gateway no longer forwards `Cloudflare-Workers-Version-Key` to the Renderer. Workers Cache keys on that header, so on a zone whose rule sets it to the visitor's address (txasm.org, foxing.app) every visitor got a private copy of each public page: half the requests missed and each copy had its own ETag.
