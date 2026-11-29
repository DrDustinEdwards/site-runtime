---
"@dustinedwards/site-runtime": minor
---

Look-alike code folded onto one copy each, and comments trimmed to what the code can't say.

- `./access-login` `remoteKeys(url, { strict })` is the one JWKS key source: `./access` `accessKeys` is it with `strict` (a key set that can't be fetched throws), and every key source now waits `REFETCH_COOLDOWN_MS` before refetching for an unknown kid. `REFETCH_COOLDOWN_MS` moved from `./access` to `./access-login`.
- `./http` `probeFetch` is the live checks' one request (never followed, timed, never throws); the sign-in, speed and AI audits use it, and every live-check bin prints findings and exits the same way.
- Refusals in `./mcp-server`, `./mcp-probe`, `./mcp-registration`, `./origin`, `./access-drift` and `./signed-in-crawl` are `textResponse`/`jsonResponse`, so they carry `Cache-Control: private, no-store`.
