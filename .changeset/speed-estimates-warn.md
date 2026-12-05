---
"@dustinedwards/site-runtime": patch
---

The speed check's D4 now warns, and no longer fails, on Lighthouse's unused-css-rules and unused-javascript: they estimate bytes a page does not run, and a site's shared stylesheet and script always leave some on any one page, so the daily scoreboard stayed red on them for a week. Render-blocking resources and third-party cost still fail.
