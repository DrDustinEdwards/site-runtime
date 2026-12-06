---
"@dustinedwards/site-runtime": patch
---

Fixes from a full review. A suggester's update that waits on history the room has not received is refused, so it cannot land later as accepted text. A value nested deeper than the log scrubber goes is cut instead of passed on unscrubbed. A push to a subscription with an off-curve key answers "gone" instead of throwing, which stopped every later push. The sign-in limit's `EMAIL_RATE_LIMITED` code now reads as a rate limit. `hydrateNow` no longer leaves a held press dead on a malformed boot holder. A member end date that is not a real day is refused. An inbox report cut to nothing is a failure, not an empty report. `@better-auth/core` is declared beside `better-auth`.
