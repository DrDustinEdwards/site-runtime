---
"@dustinedwards/site-runtime": minor
---

New `./site-kit`: the cron jobs, /health, page security and media step that julieedwards.info and indgamers.com each repeated. `standardCron` returns `cronJobs`, `allCronJobs` and the operator's job tools; `standardHealth` is /health with the media bucket, Images and rate limiter checks; `themedPageSecurity` is `pageSecurity` for a site whose one inline script is its theme script; `mediaStep` serves `/media/` through the edge cache.
