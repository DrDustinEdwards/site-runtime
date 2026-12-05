---
"@dustinedwards/site-runtime": minor
---

`siteApiMaintenanceJob(run)` is the every-minute "site-api-maintenance" job (site-api's `runMaintenance`): Carrel holds scheduled posts, so no site applies schedules. `carrelSchedulesJob` stays until no site calls it.
