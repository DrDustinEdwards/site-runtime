---
"@dustinedwards/site-runtime": patch
---

Small fixes from the code audit.

- Web push: `sendPush` answers `gone` only when the push service says so (404 or 410). A subscription it cannot use or a
  payload it cannot encrypt is `status: 0`, never gone, so a site no longer drops a device over a local error.
- MCP: a tool that throws has its error scrubbed of credentials and addresses before it is logged, like any other
  result. `outsideResult` keeps its own `notice` when the data has a field of that name.
- 404 counter: `countNotFound` takes the site's token pattern, and the Worker passes it, so a token route is counted as
  `/<route>/[token]`.
- Owner page: when the tool-call log cannot be read the page says so and still lists the grants with their Revoke
  buttons.
- Redirects: `addRedirect` refuses a loop whose target carries a query.
