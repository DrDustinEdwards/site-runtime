---
"@dustinedwards/site-runtime": minor
---

`site-runtime-access-drift --roster-gated` for an application the site's own roster guards (Carrel's Desk, the lab). Access only proves who is asking and is meant to admit everyone with a login, so no list of addresses is compared; the check fails on a Bypass policy, a rule that is neither a list nor `everyone`, or an application with no `everyone` Allow policy. `rosterGatedFindings` is exported for the same check.
