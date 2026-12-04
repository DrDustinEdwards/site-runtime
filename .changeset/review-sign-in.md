---
"@dustinedwards/site-runtime": minor
---

Sign-in: a store reviewer's fixed code. With `REVIEW_SIGN_IN_EMAIL`, `REVIEW_SIGN_IN_CODE` (a secret) and `REVIEW_SIGN_IN_UNTIL` (at most 30 days ahead) all set, that one address signs in with the fixed six-digit code and is mailed nothing; every other address is unchanged, and the code keeps the browser binding, the three tries and the per-address limits. Off when unset, closed after the date, and off with a `review_sign_in_off` warning when a value is unusable.
