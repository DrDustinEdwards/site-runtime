---
"@dustinedwards/site-runtime": minor
---

`./sign-in-path` exports `signInHref(next)`, the sign-in address that comes back to a page, and `./d1` exports `isUniqueViolation(error)`, which reads D1's unique-index failure from an error or its cause. Foxing and txasm each had their own copy of both.
