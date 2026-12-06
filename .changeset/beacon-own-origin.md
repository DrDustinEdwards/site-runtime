---
"@dustinedwards/site-runtime": patch
---

`cloudflareBeaconPinned` writes the settings Cloudflare's own tag carries (`version`, `r: 1`, `spa: 2`), so the beacon reports to the site's own `/cdn-cgi/rum`. With the token alone it reported to cloudflareinsights.com, which answers 404 for a zone whose beacon Cloudflare manages, and nothing was counted.
