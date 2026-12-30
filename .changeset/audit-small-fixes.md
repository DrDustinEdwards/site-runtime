---
"@dustinedwards/site-runtime": patch
---

Small fixes from the code audit. `redeemConfirm` refuses an empty `expect`. `runsSucceeded` is false for an answer with no runs or a run with no status. `rowsPerInsert` throws for a row wider than D1's bound-parameter limit. An alert health check with no level is a warning. The audit log stores no email address in a client's id or name. A purge of more than 100 tags goes out in requests of 100. `keyring` refuses two old keys with one id. `rateLimitAllow` drops the report when its binding throws, and `trimReportUrl` cuts the query from a value that is not a URL. An original sent because the Images binding is missing is cached for five minutes, not a year. `priceOf` no longer answers for an inherited property name, and the doc room takes `deletesAny` only when it is exactly true.
