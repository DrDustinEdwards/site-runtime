---
"@dustinedwards/site-runtime": minor
---

Carrel holds scheduled posts and sends each at its time, so no site keeps one and these go: `carrelSchedulesJob` (use `siteApiMaintenanceJob`), `schedulePurgeHook` (a Carrel write is purged by `purgeAfterWrite`), and `publicPageHeaders`'s `until` and `now` options, which kept a page fresh only until the next scheduled post.
