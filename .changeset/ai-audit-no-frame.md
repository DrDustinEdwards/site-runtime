---
"@dustinedwards/site-runtime": patch
---

The AI audit no longer fails a server on a conformance diagnostic-tool check that saw no reply at all. The suite reads a short stream for 500 ms and then aborts, so a Worker placed far from the runner (Capsid, placed at aws:us-east-1, answered a runner in Chicago or Des Moines about 300 ms slower than one in Virginia) made `sep-2575-server-no-log-without-loglevel` fail with "dropped or failed to yield frame structures" though the server sent nothing. That check, and the independent-requests one, are left out of the count with the usual warning when they got no frame; a reply that carried a log message still fails.
