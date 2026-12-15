---
"@dustinedwards/site-runtime": patch
---

`turnstileSiteKey(env)` lives in `./turnstile`, which needs no `better-auth`, so a site with a Turnstile form but no sign-in imports it from there. `./sign-in` still exports it.
