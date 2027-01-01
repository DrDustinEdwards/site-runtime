# @dustinedwards/site-runtime

## 1.7.2

### Patch Changes

- The images audit reads an image inside a popover as hidden, as it does one in a closed dialog.

## 1.7.1

### Patch Changes

- The images audit no longer asks a repeated, already-fetched image below the fold to be lazy.

## 1.7.0

### Minor Changes

- `./signup-source`: `signupVia(sources, cookie)` remembers which listing sent a sign-up (`?via=`), which Foxing and Foxhound each wrote themselves.

## 1.6.2

### Patch Changes

- More small fixes from the code audit.
  - Cron: a job that resolves `refused` or `skipped` is treated so without history too. The ticker reads any number of jobs with one bound parameter.
  - /health: the backup warning in the body is scrubbed and cut like a check's detail.
  - Images: an edge cache that throws no longer fails the request, and a failed transform logs the path, not the whole URL.
  - Cache purge: a failed purge keeps its tags, and a success clears only the tags it purged.
  - Audit log: credentials in a client's id or name are cut.
  - Agent keys: a key two secrets share is now refused, since it cannot say which agent called.
  - Access drift: an exclude rule it cannot read is reported, a body that is not JSON is an error, lists without a page count are followed, and calls time out after 15 s.
  - MCP sign-in: a callback with no code writes a sign-in row.
  - Passkeys: a failed last-use read no longer breaks the account page.
  - security.txt check: an empty field no longer takes the next line as its value.
  - `site-runtime-security`: an address it cannot read no longer crashes it, and checks with nothing to try say so.
  - `site-runtime-ai-audit`: `--from` rewrites only URLs on the origin itself, and the conformance proxy sends the grant to `/mcp` alone.
  - `site-runtime-images`: an original that cannot be fetched or read is reported as unmeasured.
  - `site-runtime-headers`: a `--header` with a bad name or a line break is refused.
- Small fixes from the code audit.
  - Web push: `sendPush` answers `gone` only when the push service says so (404 or 410). A subscription it cannot use or a
    payload it cannot encrypt is `status: 0`, never gone, so a site no longer drops a device over a local error.
  - MCP: a tool that throws has its error scrubbed of credentials and addresses before it is logged, like any other
    result. `outsideResult` keeps its own `notice` when the data has a field of that name.
  - 404 counter: `countNotFound` takes the site's token pattern, and the Worker passes it, so a token route is counted as
    `/<route>/[token]`.
  - Owner page: when the tool-call log cannot be read the page says so and still lists the grants with their Revoke
    buttons.
  - Redirects: `addRedirect` refuses a loop whose target carries a query.
- Small fixes from the code audit. `redeemConfirm` refuses an empty `expect`. `runsSucceeded` is false for an answer with no runs or a run with no status. `rowsPerInsert` throws for a row wider than D1's bound-parameter limit. An alert health check with no level is a warning. The audit log stores no email address in a client's id or name. A purge of more than 100 tags goes out in requests of 100. `keyring` refuses two old keys with one id. `rateLimitAllow` drops the report when its binding throws, and `trimReportUrl` cuts the query from a value that is not a URL. An original sent because the Images binding is missing is cached for five minutes, not a year. `priceOf` no longer answers for an inherited property name, and the doc room takes `deletesAny` only when it is exactly true.
- Edge cache fixes from the code audit.
  - A page a route marks shared (`public, max-age=0`) with no `Cache-Tag` is stored under the pages tag, so a purge
    reaches it. Before, it was stored for a day with no tag and no purge could drop it.
  - A public cookie sent twice (two `theme` values) is rendered live, never stored. Public cookies sent in another order
    share one stored page.
  - Only a GET or a HEAD goes through the cache; an OPTIONS request is rendered live.
  - A `publicPages` lookup that throws or rejects leaves the page unstored and logs `public_pages_failed`; the page is
    no longer a 500.
  - A throw in the admin idle check or in `wrap` gets the gateway's 500 (or 503) with the security headers and a
    `gateway_error` line.
  - `withAdminIdle` times a page's `.data` request like the page, so `/admin.data` signs an idle admin out too.
- The image route's redirect from an AVIF to its WebP carries only the inputs the route checked, so one caller's extra query names can no longer be cached into a redirect that fails for everyone. The doc room asks for every open connection's access again when a change is stored or the comments go out, so a removed person who only listens is disconnected too.
- Sign-in: a typed code now keeps the browser's device cookie and Cloudflare's place for the request, so a repeat sign-in
  by code is no longer told as a new device, and its session records where it was made. A sign-in's event and notices
  name the person who just signed in.

## 1.6.1

### Patch Changes

- site-runtime-ai-audit no longer reports a missing rate limit when its burst ran into the next minute.
- site-runtime-images no longer reads a picture as a few pixels wide when earlier blocks of the same kind hold only icons.

## 1.6.0

### Minor Changes

- `./time` adds `addDays(day, days)` and `./d1` adds `runBatch(db, statements)`, each of which two sites had written for themselves.
- The registry gains a `home` entry, now that home.dustinedwards.info has a public front page.

### Patch Changes

- The registry's `foxing` entry allows `clipboard-write` for its own origin (the join link's Copy button and the chapter link), so the live security check accepts the header the site sends.

## 1.5.0

### Minor Changes

- `./business` exports `BUSINESS_PHONE` and `BUSINESS_PHONE_HREF`, the business phone number.

### Patch Changes

- `mountTurnstile` draws the widget light or dark as the page is (its computed `color-scheme`), not as the device is set. No change to a call.

## 1.4.1

### Patch Changes

- `defineImages`'s type takes `sizes`. 1.4.0's `serve` and `respond` accepted it, but the type written out beside them did not, so a TypeScript site could not pass it. Both now share one `RespondOptions` and `ServeOptions`.

## 1.4.0

### Minor Changes

- `defineImages`'s `serve` and `respond` take `sizes`, an R2 bucket to keep each finished size in (under `sizes/`), read before any transform. The edge cache is per data center and forgets, so every size was transformed and billed again each month; foxing.app used up the account's 5,000 free transforms (error 9422) and its covers fell back to the full originals. A site that passes no `sizes` behaves as before.
- `MODEL_IDS.deep` is now `claude-opus-5-6` (was `claude-opus-5-5`), at the same prices. `MODELS` and `PRICES` gain its row, checked against Anthropic's pricing, deprecations and prompt-caching pages on 2026-12-25. `thinking: { type: "disabled" }` is a 400 on this model, and it needs 30-day data retention: an organization on zero data retention gets a 400.

## 1.3.2

### Patch Changes

- `logEvent` writes an error line whose `error` is D1 or R2 down for a moment (`isDatabaseDown`) as a warning, so a page that caught one dropped read and carried on no longer reports to Sentry. The callers that made this choice themselves no longer do. `gateway_error` now carries the thrown error itself rather than only its message, so its causes are read and a Sentry report has its stack.
- The gateway no longer forwards `Cloudflare-Workers-Version-Key` to the Renderer. Workers Cache keys on that header, so on a zone whose rule sets it to the visitor's address (txasm.org, foxing.app) every visitor got a private copy of each public page: half the requests missed and each copy had its own ETag.

## 1.3.1

### Patch Changes

- The standard Permissions-Policy no longer lists `interest-cohort`, which Chromium answers with an "Unrecognized feature" console warning (FLoC, what it opted out of, is gone). A site that writes a `_headers` file regenerates it.
- Fix `pagedPdf` (`./print-pdf`): the page is now opened at the site's own address (the browser's request for it is answered with the markup) instead of loaded on about:blank, where a Paged.js document never finished: its `crossorigin` script was refused without Access-Control-Allow-Origin, Paged.js threw "Invalid URL" on a relative `url()`, and self-hosted fonts silently fell back. No change for the caller.
- The `txasm` registry entry allows the camera for the site's own pages (`camera=(self)`), which its check-in desk scanner needs; `camera=()` stopped it from ever starting. No other site changes. txasm regenerates its `_headers` file.

## 1.3.0

### Minor Changes

- `MODEL_IDS.standard` is now `claude-sonnet-5-6` (was `claude-sonnet-5-5`), at the same prices. `MODELS` and `PRICES` gain its row, checked against Anthropic's pricing, deprecations and prompt-caching pages on 2026-12-22. A request that sets no `output_config.effort` now runs at `medium` (Sonnet 5.5's default was `high`), and `thinking: { type: "disabled" }` or `"between_tools"` is a 400 on this model. `structured` parses the answer's last text block, as the migration guide says to. `MODEL_IDS.deep` stays `claude-opus-5-5`: Opus 5.6 needs 30-day data retention.

## 1.2.0

### Minor Changes

- The ticker (`missedJobs`) also retries a periodic job whose last run failed, once an hour, until it succeeds or two of its periods have passed since its last success. A nightly backup that stalls at 03:00 is tried again that morning instead of waiting a day (txasm's 12-18 backup, page-dates and prune-auth-events all timed out at 03:00 and the dump stayed a day old).

### Patch Changes

- `mountTurnstile` measures its element without the widget's own 300px minimum stretching it, and draws the widget again at the other size when the window is resized across 300px, so a form never scrolls sideways at 320px (it did when the page was loaded wider and then narrowed).

## 1.1.2

### Patch Changes

- `mountTurnstile` renders Cloudflare's compact widget in an element narrower than 300px, so a form on a 320px phone no longer scrolls sideways.

## 1.1.1

### Patch Changes

- `turnstileSiteKey(env)` lives in `./turnstile`, which needs no `better-auth`, so a site with a Turnstile form but no sign-in imports it from there. `./sign-in` still exports it.

## 1.1.0

### Minor Changes

- `themedPageSecurity` takes `sources`, hosts added to the policy's source lists (`TURNSTILE_ORIGIN` under `script` and `frame` for a Turnstile form). Ind[ie] Gamers' registry entry moves to a Report-Only Integrity-Policy and COEP, as the other sites with a Turnstile form have.

### Patch Changes

- An AVIF size the Images binding fails to encode (it does so for some images at some widths, e.g. germomics' Poe portrait at 750) now answers a five-minute 302 to that size's WebP twin instead of the original under an `.avif` name. The page gets the right size from the permanent WebP, and live check A3 and A12 no longer grade a WebP held at an `.avif` URL, short-lived and uncached, red.
- Germomics' Integrity-Policy is Report-Only, like the other sites with a Turnstile form: its newsletter signup loads Cloudflare's unpinned Turnstile script, which an enforced policy blocks.

## 1.0.1

### Patch Changes

- Foxhound's declared form targets (`stripeForms`, check C8) also name `https://marketplace.stripe.com` and `https://dashboard.stripe.com`. The Stripe App's install link and its return to the Dashboard are redirect hops of native POSTs on /connect, /stripe-app/authorize and /stripe-app/installed, and Chromium canceled the approve page's POST until the Dashboard was in form-action (foxhound #1085), so the live check graded the fix red.

## 1.0.0

### Major Changes

- First stable release, 1.0.0. The public API is now stable: breaking changes from here on need a new major version. No code, token or class changes in this release.

### Minor Changes

- The admin MCP servers' tool kit is one module (`./admin-mcp-kit`). Foxing Admin and TXASM Admin each held a copy of the same result shapes (`toolResults`: ok, said, inputError, refusal, wrapperFailure), the confirm step (`adminConfirm`, `confirmLine`, `STALE_CONFIRM`), the shared schemas (`adminSchemas`: the confirm token, the preview fields, the paging cursor), offset paging (`encodeOffsetCursor`, `decodeOffsetCursor`, `offsetOf`, `pageOf`), the tool-definition types and the server builder (`adminMcpHandler`: a stateless server per request, its tools registered by grant, the era router in front). A site passes in what is its own: the API's name, its token label, its zod and its MCP SDK.
- The newsletter's two link pages share their loaders and actions (`newsletterPages` in `./newsletter`: `confirmLoader`, `confirmAction`, `unsubscribeLoader`, `unsubscribeAction`). Germomics and Ind[ie] Gamers each held a copy of the same wrappers, the token read from a form and the RFC 8058 one-click rule; a site now writes only its list, its unsubscribe flow and the pages' look.

### Patch Changes

- The AI audit's response reader is `objectBody` (was `jsonOf`), so it no longer shares a name with devkit's `jsonOf`, which reads the first JSON value in a command's output. They do different jobs.

## 0.197.0

### Minor Changes

- The Renderer and the cron read D1 through a session that starts at the primary (`./d1-session`: `nearestReads`, `withNearestReads`). Cloudflare's logs showed both run far from the database: the Renderer in the reader's city (placement moves only the gateway), and the cron wherever Cloudflare has room (Lisbon, Tokyo, Singapore). With D1 read replication on, every read after a session's first is answered by the nearest copy, never older than the primary was at the first, so a page drawn after a purge never shows older data. With it off, nothing changes: every query still goes to the primary.

## 0.196.3

### Patch Changes

- A page the gateway cannot answer because D1 or R2 is down for a moment is logged as a warning and answered 503 with `Retry-After` and `no-store`, as React Router's own error path already does, not logged as an error and answered 500.

## 0.196.2

### Patch Changes

- The registry names `https://txasm.org` as txasm's origin, with `https://www.txasm.org` as its alias: the site moved off its workers.dev address on 2026-12-10, and that address no longer answers.

## 0.196.1

### Patch Changes

- The txasm entry declares PayPal's checkout as its `formTargets` (the registration page's Pay form redirects there), so check C8 accepts its form-action.

## 0.196.0

### Minor Changes

- `./sign-in-path` exports `signInHref(next)`, the sign-in address that comes back to a page, and `./d1` exports `isUniqueViolation(error)`, which reads D1's unique-index failure from an error or its cause. Foxing and txasm each had their own copy of both.

### Patch Changes

- Sentry 11 again, now that the Worker size limit is gone. The reports carry the same fields as before: `dataCollection` turns off user info, cookies, headers, bodies and query strings, `traceLifecycle: "static"` keeps the transaction scrub running, and the Renderer's per-request wrap goes through `withSentry`.
- A test covers the Renderer's per-request Sentry wrap: its reports carry the same scrubbed fields as `withSiteSentry`'s.

## 0.195.1

### Patch Changes

- The Trusted Types default policy lets the pinned Web Analytics beacon's script URL through. A page that hydrates and shows the beacon only on some routes (Foxing's private pages carry none) made React set that cross-origin `src` on a client navigation, the policy refused it, and the page fell to its error screen.

## 0.195.0

### Minor Changes

- New `./newsletter-drizzle`: `drizzleSubscriberStore(db, subscribers, { confirmed })`, the `SubscriberStore` over a Drizzle `subscribers` table, and `unsubscribeFlow(db, subscribers, store)`, the unsubscribe page's read and POST. germomics.com and indgamers.com each wrote them.
- New `./site-kit`: the cron jobs, page security and media step that julieedwards.info and indgamers.com each repeated. `standardCron` returns `cronJobs`, `allCronJobs` and the operator's job tools; `themedPageSecurity` is `pageSecurity` for a site whose one inline script is its theme script; `mediaStep` serves `/media/` through the edge cache.
- `standardHealth(env, { backup, jobs })` in `./health`: /health with the media bucket, Images and rate limiter checks beside the cron check, for the Carrel-edited Worker sites. A site that imports `./health` is what the network's features check looks for.

### Patch Changes

- `./newsletter-drizzle` is now in `exports`; it was added to the published files without its export, so no site could import it.

## 0.194.0

### Minor Changes

- The site registry gains `indgamers` (https://indgamers.com, the Ind[ie] Gamers studio site): `./sites` exports it, and `site-runtime-headers --site indgamers` writes its `_headers`. Its header set is julieedwards.info's: the pinned Web Analytics beacon, unlisted fetches denied, COEP credentialless, the integrity policy and Trusted Types enforced.

### Patch Changes

- indgamers sends `Referrer-Policy: strict-origin-when-cross-origin`, so its mailing list form posts with the site's origin and React Router accepts it.
- The packages only some subpaths import are now declared as optional peer dependencies (`peerDependencies` with `peerDependenciesMeta` `optional: true`): `better-auth`, `@better-auth/core` and `@better-auth/passkey` (1.7.17 or later), `react`, `react-dom` and `react-router`, `drizzle-orm`, `@cloudflare/workers-oauth-provider`, `yjs`, `lib0`, `partyserver` and `y-partyserver`. A site that uses a subpath keeps installing what it needs, as before, and now gets npm's version check and a stated range; a site that does not is asked for nothing. A test fails when a published module imports a package that is neither a dependency nor a declared optional peer.
- The standard Permissions-Policy no longer lists `web-share`, which Chromium answers with an "Unrecognized feature" console warning on every page where it does not ship the feature (`PERMISSIONS_POLICY_UNRECOGNIZED` in `./headers` names what is left out; `permissionsAllowingSelf` leaves it out too, so Germomics' list loses its `web-share=(self)`). `web-share` already defaults to the page's own origin. A test now also pins that a 404 under `/api/` or `/preview/` is not counted in the 404 report.
- `site-runtime-speed` no longer reads a deploy as a caching defect: it measures the pages between two readings of `/health`'s commit, measures once more when the commit moved or a validator was refused, and reports B1 and B7 as not measured when the site was still deploying.

## 0.193.0

### Minor Changes

- `site-runtime-access-drift --roster-gated` for an application the site's own roster guards (Carrel's Desk, the lab). Access only proves who is asking and is meant to admit everyone with a login, so no list of addresses is compared; the check fails on a Bypass policy, a rule that is neither a list nor `everyone`, or an application with no `everyone` Allow policy. `rosterGatedFindings` is exported for the same check.

### Patch Changes

- `pageTagsHtml({ token, origin })` (`./page-tags`, `./csp`): the Search for Agents lines and the pinned Web Analytics beacon as the HTML a static site's build writes into each page's head.
- `noticeDetail` (`./sign-in-notice`) throws a TypeError naming a kind it does not know, instead of a destructure error. `./sign-in-form` reads the code path from `./sign-in-limits`, one constant. The docs: the AI page's stub section is folded into the prose and Anthropic caller sections, the small modules under `./worker-and-data` have their own heading ahead of CSV, `hostCookie` documents its `path` option in both places, and the README names `@better-auth/core` with the other peers a site installs. Tests: the Access tests mock the console per test (and carry a `sub`), the ask-box test runs in a third of a second, the admin MCP "keys off" test asserts its 401.
- Review fixes. `parseMoneyInput` shifts the decimal point on the digits (`"1.005"` is 101, not 100) and answers null past the safe integers. `ipBucket` unmaps an IPv4-mapped address written in hex pairs (`::ffff:c000:201`). `installationToken` refuses an `installationId` that is not digits, and `parsePrUrl` a number over 15 digits. The signed-in crawl treats a redirect, 401 or 403 on any page as a lost session (not only the first), and reads a `<link>` whole, so a `rel` after the `href` is seen. `exportAuditLog` creates each R2 copy only if absent, so a run that died before marking rows copied no longer overwrites a locked object on the next run. `renewNonce` drops Content-Length when it rewrites the body. `r2ObjectResponse` answers a HEAD with a matching If-None-Match as 304. `withBase` (`./print-pdf`) finds a `<head>` that carries attributes. `buildSecurityHeaders` names an override whose value is neither a string nor null, and `sendEmail` refuses a mail with no string subject instead of throwing. The session check also sees `api["getSession"](` and `api?.getSession(`.

## 0.192.0

### Minor Changes

- Breaking: `./access-sync` (`postAccessSync`) is removed. Capsid dropped `POST /ops/access-sync` and its Cloudflare token on 2026-10-31 and nothing replaced it, so every call could only be refused; an app that imports it (Carrel, dustinedwards.info) must drop the call before it bumps. The tool-call log keeps no email now: a signed-in caller is stored as a stable principal id (`access:p_<id>`, an HMAC of the address under `AUDIT_PRINCIPAL_KEY` or `AUDIT_SIGNING_KEY`; `principalId(env, email)` maps an address to its id, and the owner page names the admins), and an address in arguments or a result is stored as `[email]`, so none reaches the object-locked copies. Rows already written are unchanged (README, The MCP login and the tool-call log). The registration limit's log line no longer carries the client address: it is one scrubbed `registration_limited` event naming the counter that stopped it. `engines.node` is `>=24` and `.nvmrc` is 26.13.1, and `@types/node` is 26.6.11.
- `staticSite` takes `untransformedPages`, as the gateway does: every HTML page leaves with `no-transform` and is compressed by the Worker, so the edge's Web Analytics and Search for Agents edits no longer drop its ETag. The asset server's strong ETag is sent weak once the body is encoded. The beacon and search-line helpers also live in the new `./page-tags`, which a page component can import without bringing the policy builder into the browser's bundle; `./csp` still exports them.

### Patch Changes

- `cloudflareBeaconPinned` writes the settings Cloudflare's own tag carries (`version`, `r: 1`, `spa: 2`), so the beacon reports to the site's own `/cdn-cgi/rum`. With the token alone it reported to cloudflareinsights.com, which answers 404 for a zone whose beacon Cloudflare manages, and nothing was counted.
- The README is now an index and the reference is split by topic into `docs/`; one comment in `./audit-log` points at the new file.
- `respondImage` builds its edge-cache key from the validated inputs only (`w`, `f`, `r`, `fp`, `still`, plus the server's own quality, etag and Cache-Control). Before, any other query name or a repeated `w` made a new key for the same transform, so a caller could fill the cache and run the Images binding once per value.
- Licensed under MIT, like every other public repository in the network: a LICENSE file and `"license": "MIT"` in place of `UNLICENSED`. Public repositories that depend on this package (capsid among them) were MIT on top of an unlicensed dependency.
- The registry moves dustinedwards.info, foxhoundapp.com, foxing.app and julieedwards.info to the pinned Web Analytics beacon as germomics.com: each sends its pages `no-transform` and writes the beacon and the Search for Agents lines itself, so a page keeps its ETag. The registry value for a pinned site is `true`, not `"manual"`: the automatic-setup policy already names the pinned release's path, and the report goes to the site itself.
- Fixes from a full review. A suggester's update that waits on history the room has not received is refused, so it cannot land later as accepted text. A value nested deeper than the log scrubber goes is cut instead of passed on unscrubbed. A push to a subscription with an off-curve key answers "gone" instead of throwing, which stopped every later push. The sign-in limit's `EMAIL_RATE_LIMITED` code now reads as a rate limit. `hydrateNow` no longer leaves a held press dead on a malformed boot holder. A member end date that is not a real day is refused. An inbox report cut to nothing is a failure, not an empty report. `@better-auth/core` is declared beside `better-auth`.

## 0.191.0

### Minor Changes

- `untransformedPages` (./worker) sends every HTML page with `no-transform`, compressed by the Worker, so Cloudflare's Web Analytics and Search for Agents edits no longer drop the page's ETag. `cloudflareBeaconPinned` and `searchForAgentsMeta` (./csp) are the beacon tag and search lines the site then writes itself. germomics moves to this first.

### Patch Changes

- A stored page keeps a Last-Modified beside its ETag, so a repeat visit still gets a 304 when the edge drops the ETag from the page.

## 0.190.0

### Minor Changes

- Carrel holds scheduled posts and sends each at its time, so no site keeps one and these go: `carrelSchedulesJob` (use `siteApiMaintenanceJob`), `schedulePurgeHook` (a Carrel write is purged by `purgeAfterWrite`), and `publicPageHeaders`'s `until` and `now` options, which kept a page fresh only until the next scheduled post.

### Patch Changes

- The speed check's D4 now warns, and no longer fails, on Lighthouse's unused-css-rules and unused-javascript: they estimate bytes a page does not run, and a site's shared stylesheet and script always leave some on any one page, so the daily scoreboard stayed red on them for a week. Render-blocking resources and third-party cost still fail.
- The speed check's A3 now warns, and no longer fails, when a lab score is within 5 points of its bar (95 on a phone, 100 on a desktop): one PageSpeed lab run varies by that much on the same page, so Enarratio, Prelum and Foxhound took turns at 92 to 99 and kept the daily scoreboard red. A score further under still fails.

## 0.189.0

### Minor Changes

- `siteApiMaintenanceJob(run)` is the every-minute "site-api-maintenance" job (site-api's `runMaintenance`): Carrel holds scheduled posts, so no site applies schedules. `carrelSchedulesJob` stays until no site calls it.

## 0.188.0

### Minor Changes

- Sign-in: a store reviewer's fixed code. With `REVIEW_SIGN_IN_EMAIL`, `REVIEW_SIGN_IN_CODE` and `REVIEW_SIGN_IN_UNTIL` (at most 30 days ahead) all set as secrets, that one address signs in with the fixed six-digit code and is mailed nothing; every other address is unchanged, and the code keeps the browser binding, the three tries and the per-address limits. Off when unset, closed after the date, and off with a `review_sign_in_off` warning when a value is unusable.

## 0.187.0

### Minor Changes

- Add `BUSINESS_NAME` ("Foxing LLC") to `./business`, the one legal name for every site's public pages and email footers.

## 0.186.0

### Minor Changes

- Add `./business` with `BUSINESS_ADDRESS`, the one business mailing address for every site's public pages and email footers.

## 0.185.0

### Minor Changes

- Look-alike code folded onto one copy each, and comments trimmed to what the code can't say.
  - `./access-login` `remoteKeys(url, { strict })` is the one JWKS key source: `./access` `accessKeys` is it with `strict` (a key set that can't be fetched throws), and every key source now waits `REFETCH_COOLDOWN_MS` before refetching for an unknown kid. `REFETCH_COOLDOWN_MS` moved from `./access` to `./access-login`.
  - `./http` `probeFetch` is the live checks' one request (never followed, timed, never throws); the sign-in, speed and AI audits use it, and every live-check bin prints findings and exits the same way.
  - Refusals in `./mcp-server`, `./mcp-probe`, `./mcp-registration`, `./origin`, `./access-drift` and `./signed-in-crawl` are `textResponse`/`jsonResponse`, so they carry `Cache-Control: private, no-store`.

### Patch Changes

- siteWorker counts a 404 on the answer the visitor got, outside `wrap`, so the `.md` request Prelum's markdownCopies asks the site first, then fills in with a copy, is no longer counted. A site can drop `siteMarkdown: false` and let its own Markdown twins answer.

## 0.184.0

### Minor Changes

- Scheduled jobs run under a lease wherever CRON_LOCK is bound: siteWorker's triggers pass it to runJobs, and runJobs, runJobNow, runJobTool and operatorJobTools take `lock`. New: tickerFor, a CronTicker that runs only the sub-hourly jobs whose trigger missed a run (missedJobs), armed by siteWorker on every trigger when CRON_TICKER is bound, and TICKER_NAME.

## 0.183.4

### Patch Changes

- Foxhound's Strict-Transport-Security adds `preload`, the last requirement for the HSTS preload list.

## 0.183.3

### Patch Changes

- The MCP door allows 300 requests a minute per caller, up from 30. One login is shared by every thread working at once, and 30 refused ordinary parallel work. 300 still stops a runaway loop or a leaked sign-in.

## 0.183.2

### Patch Changes

- An error line that repeats (a cron failing every five minutes, a scanner hitting one broken query) is one Sentry report an hour in an isolate, with the number left out on the next. Sentry counts every error, an ignored issue's included, against the monthly quota.

## 0.183.1

### Patch Changes

- A job with `runJobs` history on and a period under an hour trims its history about once an hour instead of after every run. The trim read every kept row each time: Foxhound's five-minute jobs, which keep 1,500 rows, read about 3,000 rows per run, about 12 million a day.

## 0.183.0

### Minor Changes

- `defineSite` takes `securityContact`, the Contact in the Worker's `/.well-known/security.txt`. A site outside the network names its own address; every other site keeps security@dustinedwards.info.

## 0.182.4

### Patch Changes

- The tool-call log indexes its rows by call id, so the health check's orphan count no longer times out on a large log.

## 0.182.3

### Patch Changes

- Declared return types are back where 0.182.0 let them become inferred: `defineImages` returns `Images<U>` again (so `attributes().sources` keeps `media?`), `healthTile` and `readHealthTile` return `HealthTile`, and `accessAllowed`, `accessDrift`, `corpFor`, `entryOverrides`, `healthChecks`, `healthOf`, `parseHealth`, `keysAtAddresses`, `pageSecurity`, `snapshotFromBody` and `drawShareCard` have their `@returns`. `AddressOptions` is exported from `./image` again, and `redeemConfirm`'s `expect` is optional again.
- `SecurityHistoryEntry` has its fields again (`kind`, `via`, `at`, `device`, `location`); 0.182.1 and 0.182.2 emitted it as an empty `object`.
- `@takumi-rs/wasm` and `takumi-js` are back at 2.20.0: 2.22 makes the Wasm binary 219 KB larger, which put Foxhound, Foxing and julieedwards.info over their Worker size budgets. Renovate holds them there.

## 0.182.2

### Patch Changes

- `sentry.mjs` is the Sentry 10 code again (`sendDefaultPii: false` and `wrapRequestHandler`), matching the 10.78.0 SDK 0.182.1 returned to. 0.182.1 kept the Sentry 11 options, which 10.78.0 does not read.

## 0.182.1

### Patch Changes

- The types a function returns are exported from the entry point that exports the function: `ImagesLike`, `ImagesOutput` and `R2ObjectLike` from `./image`; `CheckResult` from `./check`; `ChainKey` and `ChainCheck` from `./audit-log`; `CronRun` from `./cron`; `AcquireDecision` from `./cron-lock`; `CacheableMethod` and `ToolListProblem` from `./mcp-server`; `Hit` and `Verdict` from `./rate-limit`; `PatternRule`, `ProseIssue`, `VoiceReading`, `Profile`, `Spread` and `SlopFinding` from `./prose`; `AccountFormState` from `./sign-in-form`; `AccountPasskey`, `NoticeDetail`, `SecurityHistoryEntry`, `SessionLookup` and `AuthEvent` from `./sign-in-account`. They lived in modules the package does not export, so a project with a composite tsconfig failed to typecheck (TS2883) when it kept the result.
- `@sentry/cloudflare` is back at 10.78.0. Version 11.16.0 (in 0.182.0) added about 20 KiB raw and 8 KiB gzip to every Worker that wraps its handler, and over 240 KiB where the bundler keeps `@sentry/conventions` whole, which put Foxhound, Foxing and julieedwards.info over their size budgets. Renovate holds it below 11.

## 0.182.0

### Minor Changes

- `redeemConfirm` requires `expect` and throws without it, so a token no longer passes with no claims compared. `safeAdminNext` takes only a clean same-origin path that stays under the prefix (no dot segments or control characters). The GitHub API paths encode the owner and repo and refuse `.` and `..`, and `parsePrUrl` returns null for them. `postAccessSync` and the share-card font fetch do not follow redirects, and the font URL must be on fonts.gstatic.com. `pagedPdf` takes an https origin and escapes it in the base tag. The maintenance page has no default second sentence, and the consent page and the owner page lose two lines that restated their labels.
- Sentry 11. The reports carry the same fields as before: `sendDefaultPii` is gone from the SDK, so `dataCollection` turns off user info, cookies, headers, bodies and query strings, and `traceLifecycle: "static"` keeps the transaction scrub running. The Renderer's per-request wrap goes through `withSentry`, since the SDK no longer exports `wrapRequestHandler`.

### Patch Changes

- Tidy-up with no change to what any export does. The model registry now lives in `anthropic-models.mjs`, the tool list's rules and cache hints in `mcp-tool-list.mjs` and the list-only key's door in `mcp-probe.mjs`; `./anthropic` and `./mcp-server` re-export every name.
- Tidy-up with no change to what any export does. `./prose`'s voice measure now lives in its own module, `prose-voice.mjs`, which `./prose` re-exports. The registry lookups `siteEntry`, `siteForOrigin` and `siteOverrides` are gone from the unexported sites.mjs (the `./sites` export keeps them). The image audit's file reader moved to bin/image-file.mjs. History notes are cut from comments.
- Removed four exports no consumer imports (checked in every site's source at v0.181.2): `verifyAccessToken` (./access, a one-line wrapper of `verifyJwt`), `NOT_FOUND_TABLE` (./not-found), `MODELS_CHECKED` (./anthropic) and `PRICES_CHECKED` (./ai-engine), two date stamps nothing read.
- Tidy-up with no change to what any export does. `./cron`'s history reading (`cronFindings`, `cronCheck`, `readCronRuns`, `cronStates`) now lives in `cron-status.mjs` and the policy's delivery (`reportingEndpoints`, `buildStagedPolicy`, `integrityPolicy`, `renewNonce`) in `csp-delivery.mjs`; `./cron` and `./csp` re-export every name.
- Rename two exports that shared a name with a different function in another package: `bytesOf` in `doc-room` is now `messageBytes`, and the image audit's `textOf` is now `layoutText`.

## 0.181.2

### Patch Changes

- A cron job whose error carries a database outage as its cause (site-api's "schedule(s) failed") no longer fails the scheduled invocation: runJobs read the stored text, which had lost the cause.

## 0.181.1

### Patch Changes

- Publishes `sign-in-prune.mjs`, which 0.181.0's `./sign-in` imports but left out of the package, so installs of 0.181.0 fail to build.

## 0.181.0

### Minor Changes

- `pruneExpiredAuth` also deletes Better Auth's sign-in rate-limit rows a day after their last request, on sites that have the table. txasm's own job for it goes.

## 0.180.0

### Minor Changes

- `./sign-in-client` exports `signInAgainIfStale(error, signInHref)`, the browser step Foxing and Foxhound each wrote: on Better Auth's SESSION_NOT_FRESH it sends the person to sign in again and back to the page.

## 0.179.0

### Minor Changes

- Removes `./ai-gateway` (`anthropicRoute`): no site or package calls it, and `./anthropic` has always called Anthropic directly. The 1.7.12 comments on Better Auth's behavior now name 1.7.25, which the dist and a run confirm.

## 0.178.0

### Minor Changes

- Fixes from the 2026-11-23 code review. `parseMoneyInput` accepts a comma only as a thousands group, so "12,50" is no longer read as 1250.00. `startSocialSignIn` goes through Better Auth's handler, so its per-address limiter counts a social start; it takes the handler's `auth`, not `auth.api`. `fireOnce` takes over a stale record with a compare-and-set, so a custom store needs `replace(key, expected, value)` beside `add` (`d1FireStore` has it). `/register` reads at most 8 KiB before it counts, the CSP report sinks key their limiter on `clientIp`, a modified click no longer waits for the app in `hydrateOnIntent`, a renewal grants no permission the actor lacks, a truncated private key in a tool argument no longer throws in the call log, and a provider id in a failed sign-in is logged only when it is one of ours.

## 0.177.0

### Minor Changes

- `siteHealthResponse`'s `jobs` may be a function (sync or async), for a site whose registered cron jobs depend on its database, such as jobs its settings switch off. Foxhound's /health had its own copy of the D1 ping, the deployed commit and the cron check for that.

## 0.176.3

### Patch Changes

- `render-html.mjs` is in the package's `files`, so `./render-html` resolves in an installed copy.

## 0.176.2

### Patch Changes

- A consumer's inferred types compile again: `doc-room` names `RoomViewer` and `ServerMessage` through its entry, and `./sign-in-link` and `./sign-in-account` are entries so their types can be named.

## 0.176.1

### Patch Changes

- Make the /health response smaller: the backup warning and the optional fields are read and left out in fewer lines, with the same JSON body.

## 0.176.0

### Minor Changes

- `renderHtml(site, request, env)` is its own module, `./render-html`, not a method on the site (0.174.0 added `site.renderHtml`, which every Worker carried whether it called it or not). Nothing used the method yet.

## 0.175.0

### Minor Changes

- The JSDoc in each module is now the one type source. The 115 hand-written `.d.mts` files are gone; the release builds
  `dist/*.d.mts` from the JSDoc and every export's `types` points there. No module's API changes.

## 0.174.0

### Minor Changes

- `site.renderHtml(request, env)` renders a page's HTML through the site's own handler with no request context, for a cron job that reads its own pages (germomics and txasm's page-dates job each had this copy).
- ./health adds `siteHealthResponse(env, { backup, checks, jobs })`: healthResponse with the D1 ping, the deployed commit and the cron check that every site with a database repeated.

## 0.173.13

### Patch Changes

- Shrink the merged-purge code (the Worker bundle is about 0.04 KiB smaller), so sites near their size budget fit 0.173.12.

## 0.173.12

### Patch Changes

- `purgePages` merges purges asked within 250 ms into one request with every tag, so a write that purges several times, or several writes close together, no longer empty the account's purge bucket (Free: 5 requests a minute, the limit Workers Caching always uses). Exports `purgeCoalesced`.

## 0.173.11

### Patch Changes

- Smaller Worker code: `stampValidator` copies the response with `new Response(body, response)` and tags the page with the full SHA-256 (43 characters), and `isDatabaseDown` matches the D1, Durable Object and R2 messages with shorter patterns.

## 0.173.10

### Patch Changes

- R2's transient errors (10001, 10043) are matched with D1's by `isDatabaseDown`, so the one retry (after 300 ms) and the 503 share one test. A `server_error` line for D1 or R2 being down for a moment is a warning, not an error, so Sentry does not report it. A "fail" health check that timed out or threw logs the warning `health_check_unavailable`; one that measured a failure is still an error.
  The waits in the R2 retry, the purge retry and the Anthropic retry use `scheduler.wait` (Workers) instead of a `setTimeout` promise, which takes less code.

## 0.173.9

### Patch Changes

- A "fail" health check that timed out or hit D1 being down is logged as the warning `health_check_unavailable`, not the error `health_check_failed` that Sentry reports (Foxing's db check timed out after 3000 ms five times in five days). `/health` still answers 503, and a check that threw any other error is still an error.
- Trim the R2 retry (one cause walk for D1 and R2 errors, one log call) so a Worker close to its size budget takes it without going over.

## 0.173.8

### Patch Changes

- An R2 read that fails with R2's transient error (10001 or 10043) is asked again after 200 ms and 600 ms (`retryR2Read` in `./r2-object`, used by `r2ObjectResponse` and `./image`'s `serve`). A request that still fails on it is one `storage_unavailable` warning and answers 503 with `Retry-After` (`databaseDownStatus` now covers R2 as well as D1), not a `server_error` that Sentry reports.

## 0.173.7

### Patch Changes

- Trim `stampValidator` (the body ETag of a shared page) so a Worker close to its size budget takes 0.173.6 without going over.

## 0.173.6

### Patch Changes

- Give a shared page a weak ETag from its body, so every stored copy and every render of it agree and a returning reader gets 304 whichever copy answers. Render-time Last-Modified differed per copy and after each purge.

## 0.173.5

### Patch Changes

- Match React Router's cross-origin action refusal by its closing sentence alone, which every Worker that bundles `./log` carries about 150 bytes lighter.

## 0.173.4

### Patch Changes

- A cache purge Cloudflare refuses for its rate (code 1134, a burst of publishes) is asked again after a pause, up to four times, so pages do not stay stale and /health does not warn. React Router's refusal of a cross-origin action (a wrong or forged `origin` header) is one `action_refused` warn line, not a `server_error` report.

## 0.173.3

### Patch Changes

- The registry marks julieedwards.info's root `/site-<hash>.js` as immutable for a year, as it does for the other sites, so the speed check's C1 passes there.

## 0.173.2

### Patch Changes

- The registry marks devkit siteScript's root `/site-<hash>.js` as immutable for a year, as it does `/assets/*` and `/islands/*`, and the speed check's missing 103 Early Hints is a warning on a workers.dev address, which can never send one.

## 0.173.1

### Patch Changes

- `site-runtime-speed` no longer ends with an unhandled HTTP/2 "Protocol error" after its Early Hints probe. It drops the probe's connection with `destroy` instead of a graceful `close`, so the check finishes and reports its findings.

## 0.173.0

### Minor Changes

- Integrity-Policy is enforced on the Capsomer site, the Capsid Portal and Desk, whose builds give every script an integrity; only bsw stays Report-Only (its Web Analytics beacon cannot carry one), with Foxhound, Foxing and txasm, whose Turnstile script cannot either.

### Patch Changes

- `./sri` finds an `import()` whose specifier is a template literal, as Vite's minifier writes it, so those chunks get their modulepreload with integrity too. Before, Capsomer's site-header-search chunk had none and Integrity-Policy would have blocked it.

## 0.172.1

### Patch Changes

- Foxhound, Foxing and txasm send Integrity-Policy Report-Only again: the enforced header blocked Cloudflare's Turnstile script, which cannot carry integrity, so their sign-in and sign-up forms could not load the widget.

## 0.172.0

### Minor Changes

- `./sri` also gives each module a page reaches through `import()` a low-priority modulepreload with its integrity, so a build with lazy chunks (Capsomer's site, the Capsid Portal) can enforce Integrity-Policy.

### Patch Changes

- sign-in check: a passkey rpId that follows a stand-in origin (--from) is a warning, not an error, until the real host serves the site.
- ai-audit treats the resources/read caching-hints check as not applicable when the list-only test key is refused with -32601.

## 0.171.0

### Minor Changes

- Integrity-Policy is enforced on dustinedwards.info, Foxhound, Foxing, Germomics, julieedwards.info and txasm, whose build gives every script an integrity; the other sites stay Report-Only.

## 0.170.0

### Minor Changes

- `./context` exports `previewContext<T>()`, the null-default context a Carrel preview's draft (a post or a page) is set on for the in-process render, which germomics, txasm and dustinedwards.info each declared by hand.

### Patch Changes

- Foxing's and txasm's registry reasons now say what the coep reports showed refused (Turnstile's frame, the PDF.js worker), so Report-Only stays on evidence.

## 0.169.4

### Patch Changes

- The Capsid Portal now sends an enforced Cross-Origin-Embedder-Policy (`credentialless`) instead of the Report-Only form: its coep reports showed no refusal.
- /health keeps its backup read in the data center cache under a key that includes the deployed commit. Workers on one zone or workers.dev account shared one key, so bsw reported txasm's backup. Without a `sha` the backup is read every time.
- `/media` returns a cache hit as a new Response, so the headers the Renderer sets on it no longer throw "Can't modify immutable headers" (Sentry DUSTINEDWARDS-C).

## 0.169.3

### Patch Changes

- D1 trouble stops reaching Sentry as a site error. `isDatabaseDown` now knows the account-wide back-off ("Your account is generating too much load on D1 DBs"), D1's "internal error; reference" and a Durable Object that restarted under a call. `runJobs` records a job that failed that way but no longer fails the whole invocation. The 404 counter keeps at most 8 writes waiting per isolate, so a scanner's burst of 404s cannot overload the site's database, and logs a database-down failure as a warning.

## 0.169.2

### Patch Changes

- `recordAiOutcome` accepts any store with `get`, `put` and `delete` whose writes resolve to anything, so a site without a KV namespace can keep the outcome in D1 through `d1FireStore` (./routine). No token or class changed.
- `readForm` answers a body whose Content-Type is not a form type with a 415 and a form body that does not parse with a 400, both thrown as Responses like the 413, so a stray POST is a refusal and no longer a reported error.

## 0.169.1

### Patch Changes

- `recordAiOutcome` ignores an `aborted` result, so a reader who leaves a streamed answer early no longer turns the `ai-<feature>` health check to warn.

## 0.169.0

### Minor Changes

- `SIGN_IN_PATH` and `CONFIRM_PATH` are in their own module, `./sign-in-path`, with no Better Auth import, so a page or link can name them without adding the sign-in client to its bundle (Foxing's `diary-new` route grew 4.7 KB gzip when it imported them from `./sign-in-client`). `./sign-in-client` no longer re-exports them (new in 0.168.0, so no one else uses that); `./sign-in` still does.

## 0.168.0

### Minor Changes

- `./health` gains `recordAiOutcome(kv, feature, result)` and `aiOutcomeCheck(feature, kv)`: the `ai-<feature>` warn check shows an AI feature whose last real call failed (a spend cap, a revoked key, a removed model) until a call succeeds or a day passes, while `aiCheck` still only proves the binding. It runs no model.
- `SIGN_IN_PATH` ("/login", with `CONFIRM_PATH` in the browser module, exported from `./sign-in` and, for browser code, `./sign-in-client`) is where every site's sign-in page lives. The daily live sign-in check now probes only that path (it tried `/login`, `/signin` and `/sign-in`) and the confirm page beside it or at `CONFIRM_PATH`.

## 0.167.0

### Minor Changes

- Less filler in the pages the runtime renders (Dustin, 2026-11-18: let the layout explain). The owner page loses the sentences under "Your grants" and "Agent keys" and the longer empty-state lines ("No grants.", "No agent keys.", "No tool-call log."); the consent page loses "Next you sign in with Cloudflare Access." and the maintenance page's second sentence. Errors, the revoke instructions for keys, the local-redirect warning and the consent's provenance lines stay.
  - Breaking: `loginHandler`'s `admits` is `{ refusal }`; `consent` is gone (it only fed the removed line).
  - Breaking: `text` is optional in `SIGN_IN_LINK_WORDS` and `emailLinkWords`: the "signed-in", "confirm", "changed" and "verified" words are a title only. A page that shows `words.text` shows nothing there.
  - The "used" sign-in link's text is shorter: "A sign-in link works once. Send yourself a new one."

## 0.166.0

### Minor Changes

- `./doc-room`: the suggest gate (`suggestOnly`) now refuses a suggester's change to anyone else's suggestions, not only one that makes them more. Before, a hand-built update could reword another person's pending insertion at the same length, and that person could then accept words they never wrote.
  - Breaking: the room's `DocModel` takes `suggestions(json)`, each person's suggested content by id (compared as JSON), in place of `suggestionCounts(json)`. Pass Capsomer collab-editor's per-person suggestions (insertions and deletions with their text) once it exports them.

## 0.165.0

### Minor Changes

- The six-digit sign-in code works only in the browser that asked for it (the security review's finding 2, Dustin's yes 2026-11-18). The request that mails a code sets a signed `code_browser` cookie, and a code typed in any other browser is refused with `CODE_OTHER_BROWSER` before it is read, so it spends none of the code's tries. A guesser must now ask for every code it tries, which needs a Turnstile pass, spends the address's five mails an hour and sends the person a mail. The emailed link still works in any browser.
  Breaking for a site whose server posts the form:
  - `signInFormAction` answers a sent mail with `headers`; send them with the page (`data(result.state, { status: result.status, headers: result.headers })`).
  - `requestSignInLink` answers `{ status: "sent", headers }` or `{ status }`, like `signInWithCode`; `LinkResult` is now `LinkRefusal`.
  - `CodeRefusal` has `"other-browser"`, with its words in `SIGN_IN_WORDS.code`.
    A site whose browser calls Better Auth itself (Foxing's web page and app) needs no change.
- Four small sign-in fixes from the security review.
  - An `AGENT_KEY_*` secret under 32 characters is no longer a key, as for `MCP_PROBE_KEY` and the operator token.
  - The owner page asks `admit` and `readsLog` on every request, so an admin taken off ADMIN_EMAIL or CO_OWNER_EMAILS loses it at once instead of after up to 30 minutes.
  - `remoteKeys` (the MCP sign-in's Access keys) refetches after an hour, like `./access`. `KEYS_MAX_AGE_MS` now lives in `./access-login` (moved from `./access`).
  - Breaking: `registrationLimited(request, kv, configured, now?)` takes the registration allowlist. Every registration still counts toward five an hour per address, but only an allowed one counts toward the thirty a day, so junk cannot close registration for everyone. Pass the same allowlist the provider's callback checks.

### Patch Changes

- A failed sign-in counts against an address only when the request proved something about it. A Google or Apple ID token that does not check out no longer counts against the address it names, and a wrong six-digit code counts against the address only while a code for it is live. Before this, anyone could lock a known person out of passkey, Google, Apple and code sign-in by naming them. Unproven failures are held by the per-IP limit.

## 0.164.1

### Patch Changes

- `googleFont` fetches TTF, not WOFF. Takumi, which draws the share cards since 0.164.0, rejects the WOFF Google serves to an old Internet Explorer User-Agent ("Unsupported font format"); the "Mozilla/4.0" User-Agent gets one TTF with every glyph. The cached copy is keyed `<family>-<weight>.ttf`, so a WOFF kept under the old `.font` key is never read.

## 0.164.0

### Minor Changes

- Share cards no longer use workers-og. workers-og pins satori 0.15.2 and bundles its own copy, which carries GHSA-wx4j-mvgx-mqwp (fixed in satori 0.33.5), so a lockfile bump changed nothing, and satori 0.33.5 and later cannot run on Workers (their harfbuzz WASM is compiled from bytes, which Workers refuse). `./share-card-draw` now exports `drawShareCard`, Takumi's WebAssembly renderer (takumi-js 2.20.0), which reads the card's HTML itself. `renderShareCard` and `shareCardResponse` take it as their first argument in place of workers-og's `ImageResponse` class: a site imports `drawShareCard` from `@dustinedwards/site-runtime/share-card-draw`, passes it, and drops workers-og from its dependencies. Needs a bundler that compiles a `.wasm` import (wrangler and the Cloudflare Vite plugin do). Takumi decodes entities, so "&amp;" in card text now draws as "&".

## 0.163.1

### Patch Changes

- handleServerError no longer logs or reports a route error response under 500. React Router's 405 for a POST to a route with no action (a scanner's POST /index.php) was an error line and a Sentry report.

## 0.163.0

### Minor Changes

- A suppressed recipient is a known state, not a fault. `./email` exports `RECIPIENT_SUPPRESSED`, `EmailNotSent` (what a
  site's sender throws, with the code and none of the provider's words) and `isRecipientSuppressed`, and logs
  `email_send_failed` for a suppressed address as a warning. `./sign-in` answers a sign-in link or app code for a
  suppressed address with 422 `UNDELIVERABLE_EMAIL`, `requestSignInLink` returns `"undeliverable"` with
  `SIGN_IN_WORDS.link.undeliverable`, the account page's email change says `ACCOUNT_WORDS.emailUndeliverable`, and a
  security notice to a suppressed address is the warning `security_notice_undeliverable` instead of the error
  `security_notice_failed`.

### Patch Changes

- `./health`: an alert check (`alert: true`, such as `authSpikeCheck`) that throws or times out no longer raises `health_alert` or carries `alert: true`, since it measured nothing. It reports its level with the detail `could not run: ...` and logs the warning `health_check_unavailable`. On foxing.app a D1 stall timed the auth-spike check out and paged a person (FOXING-3) while the db check already reported the outage. A check that runs and measures a spike still alerts as before.
- `isDatabaseDown` also reads D1's "Currently processing a long-running import." as the database down for a moment, so `databaseDown` answers 503 for it. It now lives in `./log` and `./health` re-exports it. A cron record write or job that fails because D1 is down logs `cron_run_write_failed` or `cron_job_failed` at warn instead of error, so it is no longer a Sentry report. The run is still recorded as failed, and a database that stays down still fails the cron and database health checks.
  New in `./log`: `databaseDownStatus(request, status, headers)`. It gives a React Router answer whose route failed on a database-down error (as `handleServerError` saw it) a 503 with `Retry-After: 60` and `no-store` instead of 500. `./worker`'s render applies it to every answer, a page, a `.data` request and a resource route alike (React Router turns a resource route's thrown error into a plain-text 500 with no hook after it), so a site on `siteWorker` changes nothing; a site with its own Worker applies it to its request handler's answer (README, "The database down").

## 0.162.0

### Minor Changes

- `./doc-room`: `replace` takes `doc`, the editor's JSON with its pending suggestions, in place of the Markdown read, and `threads`, the comment threads that came with it, each anchored with the model's new optional `anchor` (Capsomer collab-editor's `anchorAt`) and stored through the app's comment store. For bringing a Google Doc into a Carrel book file (the Docs plan, slice 8). The room's new `json()` gives its working copy as the editor's JSON text, suggestions and all, for sending it back.

## 0.161.1

### Patch Changes

- withRequestLog's 5xx `request` line is no longer a Sentry report: what failed is reported where it failed, and an intended 501 or 503 is not a fault. `logEvent` takes `report: false` to keep an error line out of the reports.

## 0.161.0

### Minor Changes

- Error reports to Sentry, one project per site, on when the Worker has a `SENTRY_DSN` secret. New `./sentry` (`sentryOptions`, `withSiteSentry`, `withSentryRequest`), moved from Foxhound's own setup: errors only (`tracesSampleRate` 0), every report scrubbed as a log line is (emails, queries, keys, Drizzle params, token routes; headers, cookies, body and user dropped). `siteWorker` wraps itself with it and the Renderer runs each fetch under its own client, and `siteWorker(site, handlers)` takes a site's `queue`, `scheduled` or `email` so they are wrapped too. Every `logEvent` line at level `"error"` is also one report once ./sentry is loaded (./log's new `reportErrorLines`; ./log never loads the SDK). Adds the `@sentry/cloudflare` dependency; a Worker that uses ./worker or ./sentry without `nodejs_compat` needs the `nodejs_als` compatibility flag.

## 0.160.0

### Minor Changes

- `scriptJson` (JSON safe inside a `<script>`: no `<`, `>` or `&`, and U+2028 and U+2029 escaped) moves from `./deferred-scripts` to `./html`, which needs no React, so a site or Prelum can use the one copy. It is no longer exported from `./deferred-scripts`; import it from `@dustinedwards/site-runtime/html`.

## 0.159.0

### Minor Changes

- `staticSite` sends `X-Robots-Tag: noindex` on its 404 page and every other error response, as the rendered sites' 404s already say in their robots meta (the Prelum specimen's 404 had neither).

## 0.158.0

### Minor Changes

- CSP: connect-src names only what each site reaches. Capsomer drops raw.githubusercontent.com's results.json (nothing reads it since the docs-site rebuild) and Enarratio drops cloudflareinsights.com (its beacon is the automatic one, which reports to the gallery's own /cdn-cgi/rum); both are `connect-src 'self'` now. buildContentSecurityPolicy refuses cloudflareinsights.com in `sources.connect`: the builder adds it for `cloudflareWebAnalytics: "manual"`, and the automatic beacon does not need it.

## 0.157.0

### Minor Changes

- `MODEL_IDS.standard` is now `claude-sonnet-5-5` (was `claude-sonnet-5`): same $2 input and $10 output per MTok, cache reads half the price ($0.10). `MODELS` gains `claude-sonnet-5-5` (active, not retired before 2027-09-28, 512-token cache minimum) and `PRICES` its row, both checked against Anthropic's deprecations, prompt-caching and pricing pages on 2026-11-13.
