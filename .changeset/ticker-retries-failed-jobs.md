---
"@dustinedwards/site-runtime": minor
---

The ticker (`missedJobs`) also retries a periodic job whose last run failed, once an hour, until it succeeds or two of its periods have passed since its last success. A nightly backup that stalls at 03:00 is tried again that morning instead of waiting a day (txasm's 12-18 backup, page-dates and prune-auth-events all timed out at 03:00 and the dump stayed a day old).
