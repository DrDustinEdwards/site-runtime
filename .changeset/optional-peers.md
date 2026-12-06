---
"@dustinedwards/site-runtime": patch
---

The packages only some subpaths import are now declared as optional peer dependencies (`peerDependencies` with `peerDependenciesMeta` `optional: true`): `better-auth`, `@better-auth/core` and `@better-auth/passkey` (1.7.17 or later), `react`, `react-dom` and `react-router`, `drizzle-orm`, `@cloudflare/workers-oauth-provider`, `yjs`, `lib0`, `partyserver` and `y-partyserver`. A site that uses a subpath keeps installing what it needs, as before, and now gets npm's version check and a stated range; a site that does not is asked for nothing. A test fails when a published module imports a package that is neither a dependency nor a declared optional peer.
