---
"@dustinedwards/site-runtime": minor
---

Scheduled jobs run under a lease wherever CRON_LOCK is bound: siteWorker's triggers pass it to runJobs, and runJobs, runJobNow, runJobTool and operatorJobTools take `lock`. withLease moves to ./cron (./cron-lock still exports it). New: tickerFor, a CronTicker that runs only the sub-hourly jobs whose trigger missed a run (missedJobs), armed by siteWorker on every trigger when CRON_TICKER is bound, and TICKER_NAME.
