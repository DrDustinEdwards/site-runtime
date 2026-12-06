---
"@dustinedwards/site-runtime": patch
---

`noticeDetail` (`./sign-in-notice`) throws a TypeError naming a kind it does not know, instead of a destructure error. `./sign-in-form` reads the code path from `./sign-in-limits`, one constant. The docs: the AI page's stub section is folded into the prose and Anthropic caller sections, the small modules under `./worker-and-data` have their own heading ahead of CSV, `hostCookie` documents its `path` option in both places, and the README names `@better-auth/core` with the other peers a site installs. Tests: the Access tests mock the console per test (and carry a `sub`), the ask-box test runs in a third of a second, the admin MCP "keys off" test asserts its 401.
