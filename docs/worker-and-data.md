# The Worker, data and helpers

_Part of the [site-runtime reference](../README.md). The Worker entry and its glue, D1 and Drizzle helpers, CSV, signed links, logging, the 404 counter, scheduled jobs, mail, and the small shared helpers._

## Byte encodings

`./encoding` is the one set of byte encodings, Web APIs only (no Buffer, no `jose`): `toHex`/`fromHex`,
`toBase64`/`fromBase64` (whitespace ignored, as GitHub wraps it), `base64url`/`fromBase64url` (no padding),
`fromBase64Text`/`fromBase64urlText` (decoded to UTF-8 text) and `sha256`/`sha256Hex`, `hmacSha256`/`hmacSha256Hex(secret, payload)` (bytes or lowercase hex), `concatBytes(...parts)` (one array of the parts in order), `crc32(bytes)` (the IEEE check PNG and ZIP use, unsigned), `canonicalJson(value)` (keys sorted at every depth, undefined dropped: the input to a hash of a value, as `toolListHash` uses) and `fnv1a32` (a short fingerprint, never a security boundary). `pageCursor(scope, position)` is a list's opaque next-page cursor (base64url JSON of the tool or route it came from and a page or offset), and `readPageCursor(scope, cursor)` gives its position back, or null for a cursor another list issued. Every
encoder takes bytes or a string, which is encoded as UTF-8.

## The server entry

`./react-entry` is every React site's `app/entry.server.tsx`:

```ts
export { default, handleError, streamTimeout } from "@dustinedwards/site-runtime/react-entry";
```

A HEAD gets its status and headers with no render. The page streams to people; a crawler (`isbot`) and an SPA-mode
render wait for the whole document. The request's nonce (`./context`) goes on React's scripts, on ServerRouter and into
`./nonce`'s `NonceContext` (read it with `useNonce()` for an inline script a component writes). The render stops at
`streamTimeout` plus a second or when the reader leaves. An error after the shell is one `render_failed` line and a
500; `handleError` is `./log`'s handleServerError, which cuts a preview link's token from the path; a site with token
routes of its own exports `serverErrorHandler({ tokenPath: tokenPattern(["u", "e/c"]) })` as `handleError` instead.
`reactEntry({ nonce })` builds the same entry with another nonce reader, for a renderer that stores pages under a
placeholder nonce.

## Hydrate on intent

A page that needs React for one thing only (germomics' player) can send no React until the reader reaches for that thing.
`./deferred-scripts` is the React half, `./hydrate-on-intent` the browser half:

```tsx
// app/root.tsx, Layout: decide once per document, then keep it for the client-side navigations that follow.
const deferred = !routeHydrates(useMatches()); // a route opts into hydrating on load with handle = { hydrate: true }
<head>… <StreamBuffer deferred={deferred} /> …</head>
<body>{children}<HydrationScripts deferred={deferred} /></body>
```

```ts
// The page's own script, after startPage():
hydrateOnIntent({ selector: "[data-play-intent]", press: playNow, warm });
```

`HydrationScripts` is React Router's `<ScrollRestoration />` and `<Scripts />` on any other page. On a deferred page it
writes React Router's boot as a `<script type="application/json">`, which a browser never runs: the server handoff, each
match's route modules, the manifest (or the partial one, with lazy route discovery), the client entry and the module
preloads with their integrity. The import map that subresource integrity needs stays in the page; it loads nothing.
`StreamBuffer` is an inline stand-in, under the page's nonce, that keeps the loader data React Router streams after the
document until the boot runs. `hydrateNow()` runs the boot: it adds the module preloads as `<link>` elements, makes React
Router's context and stream (handing over what was buffered), loads the route modules and the client entry with
`import()`, and the entry hydrates. `hydrateOnIntent` calls it on the first press, hover or focus of a matching control; its
`press` runs inside the press for what cannot wait (Safari refuses a later `play()`), and the press is handed to the
control (found again by position, focus restored) once `HydrationScripts` marks the page live (`data-hydrated` on `<html>`,
the `site-runtime:hydrated` event, `isHydrated()`).

Trusted Types: nothing here writes markup or script text, so the page needs no policy beyond the network's default, and
no new CSP source (`import()` is governed by script-src, as for any same-origin module). It replaces a design that held
React Router's scripts as text in a `<noscript>` and re-ran them, which needed innerHTML and a script-text policy.
Checked in Playwright's Chromium with `require-trusted-types-for 'script'` enforced (germomics, 2026-11-11): a deferred
page loads no module until a play button is focused, then hydrates, hands on the press and navigates client-side, with no
violation; a page that hydrates on load is unchanged. The JSON mirrors React Router 8.5's `<Scripts>`; a React Router
upgrade checks it against that component.

## The Worker

`./worker` is every React Router site's `workers/app.ts`: the gateway, the Renderer the Workers cache stores pages
from, the request log and the cron handler. A site names what is its own and nothing else:

```ts
import { WorkerEntrypoint } from "cloudflare:workers";
import { defineSite, siteRenderer, siteWorker } from "@dustinedwards/site-runtime/worker";

const site = defineSite<Env>({
  name: "Sample",
  serverBuild: () => import("virtual:react-router/server-build"),
  mode: import.meta.env.MODE,
  withSecurityHeaders, // pageSecurity's
  canonical: { host: "example.com" },
  files: standardFiles({ origin: SITE_URL, manifest }), // Prelum ./files
  speculationExclude: ["/admin"],
  operator: (env) => ({ backup_status: { description: "...", run: () => backupStatus(env) } }),
  steps: [mediaStep, carrelStep], // (request, env, ctx, kit) => Response | undefined
  preloads: FONT_PRELOADS,
  wrap: (handler) => markdownCopies(handler, { origin: SITE_URL, siteMarkdown: false }),
  cron: cronJobs,
});
export class Renderer extends siteRenderer(WorkerEntrypoint, site) {}
export default siteWorker(site, { queue }); // a site's queue consumer, or a scheduled of its own, goes here
```

The gateway runs, in order: the canonical move (first, with the set built for where it points; `canonical.before` is
a site's own earlier move and `canonical.keep(url)` keeps an address's slash), maintenance,
`/.well-known/security.txt`, the standard files, the speculation rules file, CSP reports (per `clientIp` through
`CSP_REPORT_RATE_LIMIT`; no binding drops them), the operator API, the cross-site write refusal (all
but `crossSiteExempt`, default `/api/auth/`; a step's write is checked too), the site's steps, then the page. A read with no cookie but `publicCookies` that `cacheable` does not
refuse goes to the Renderer, which the edge keeps only when it is shared (anything else carries an edge `no-store`), keyed on path, query (tracking
parameters dropped), host and each public cookie; every other request is rendered live with its own nonce and leaves
`private, no-store` unless its route set a policy of its own. A route marks its page shared (`publicPageHeaders`); a site whose routes name
no Cache-Control passes `publicPages(url, env)` instead, and the Renderer stores each such 200 under the tags it
returns; a page marked shared with no edge lifetime of its own is stored for publicPageHeaders' day. A step's answer, like a
live page, leaves `private, no-store` unless it set a policy of its own; no site hook rewrites Cache-Control, and a step's WebSocket upgrade (101) is returned as it is, since rebuilding it would drop the socket. Each render sets `serverTimingContext` (./context;
`timed(getTimings(context), name, fn)` in a loader adds a mark to the page's Server-Timing). Every render gets a nonce; a policy that names it is renewed
per reader; a 304 leaves out the policy (RFC 9111 4.3.4: the browser updates its stored headers from a 304). Every HTML
answer carries the Speculation-Rules header; a 404 goes through `onNotFound` (site-api's tombstones) and is counted
unless under `/api/` or `/preview/`; a gateway that throws is a plain 500 with the set and a `gateway_error` line. Around
it: the request log (DEPLOY_SHA, the route named from the build, loaded inside the request), `wrap`,
then each of `adminIdle`. `cron(env, scheduledTime, ctx)` names the job lists by expression (a promise is fine, so the jobs can be imported when
the cron fires); an unknown cron warns `cron_unknown` and runs nothing; a known one is awaited through `runJobs`.

A preview link's token is cut from the request log, a `gateway_error` line and every CSP report line (a report names
the page it came from), as `/preview/[token]`; `tokenRoutes` (`["u", "e/c"]`) adds the site's own token routes, cut
the same way (`tokenPattern(routes)` in ./log is the pattern; a route error's `server_error` line is entry.server's
`handleError`, under Server entry).

## Error reports (Sentry)

One Sentry project per site; a site turns its reports on by setting the `SENTRY_DSN` secret on its Worker, and with
none nothing is sent. `siteWorker` (with the handlers passed to it) wraps itself with `withSiteSentry` (`./sentry`),
and the Renderer runs each fetch in `withSentryRequest`, which keeps a site's subclass (its `purgePages`) intact; a Worker built without them wraps its default export:
`export default withSiteSentry({ fetch, scheduled }, { tokenPath })`. Under it, a throw that leaves a handler and every
`logEvent` line at level `"error"` (`gateway_error`, `server_error`, a failed cron job, a site's own) is one report: the
Error with its stack, else the event's name, tagged `event`, with the line's scrubbed fields; `report: false` keeps an
error line out (withRequestLog's 5xx `request` line, since what failed is reported where it failed). Errors only:
`tracesSampleRate` is 0 and nothing runs in the browser. `sentryOptions` cuts each report as ./log cuts a line (emails,
queries, keys, Drizzle params, the token routes) and drops the request's headers, cookies, query and body and the user;
a scrubber that throws drops the report. ./log never loads the SDK itself: ./sentry hands it the report
(`reportErrorLines`) when loaded, so only a Worker that imports ./sentry or ./worker needs `AsyncLocalStorage`
(`nodejs_compat` or `nodejs_als`).

## KV read-through

`./kv-cache`'s `kvCached(kv, key, { ttl, valid, keep, refresh }, read)` keeps a rarely changing read in a KV namespace: a hit
is a kept value `valid` accepts (default anything but null); a miss runs `read` and keeps what it returns for `ttl`
seconds (at least KV's 60) unless `keep` refuses it; `refresh: true` skips the lookup and still keeps the new value (a "fresh" request). A KV fault on either side never fails the read; a `read` that
throws keeps nothing and throws on. With no namespace it reads straight through. KV is eventually consistent, so drop
an entry a write made stale with `kv.delete(key)`, and never use it for what a person just wrote and expects to see.

## Request helpers

`./http`: `clientIp(request)` (the rate-limit key: `cf-connecting-ip` as IPv4 or its IPv6 /64, else the one shared key "unknown"), `ipBucket(ip)`, `isWrite(request)`,
`textResponse`, `jsonResponse` and `redirectResponse(location, status?, headers?)` (`private, no-store`), `mediaType(contentType)` (before the `;`, trimmed, lowercased), `retryAfterSeconds(headers)` (delta or HTTP date, else null), `timedFetch` (a 20 s timeout unless the caller passes a
signal) and `fetchUntil(signal)` (also stops when a reader or tool call is canceled), `isWorkerPreview(env)` and
`publicOrigin(env, canonical)` (`PUBLIC_ORIGIN` before a cutover, else the canonical origin). `./log` has
`errorMessage(error)`; `./url` has `redirectStatus(method)` (301, or 308 for a form), `isSameOriginPath(path)` and `isHttpUrl(value)` (an entered link: absolute http or https with a host, so no `javascript:` href);
`./headers` has `hostCookie(name, value, { path })` (`__Secure-` on a path other than `/`) and `readCookie(request,
name)`, which reads only the prefixed names.

## D1 statement limits

`./d1`: D1 refuses a statement with more than 100 bound parameters ([limits](https://developers.cloudflare.com/d1/platform/limits/)),
so an IN list or a multi-row insert built from data goes through here. `inList(column, values)` and
`notInList(column, values)` bind the whole list as one JSON parameter (`IN (SELECT value FROM json_each(?))`,
[JSON functions](https://developers.cloudflare.com/d1/sql-api/query-json/)): any length, one statement, so an UPDATE
or DELETE stays atomic; an empty list matches nothing (inList) or everything (notInList). For inserts and loops: `chunked(items, size = IN_LIST_CHUNK)` (90,
room for the statement's other parameters), and `rowsPerInsert(columns)`. A LIKE pattern from what someone typed goes through
`likeContains(column, text)` or `likeStartsWith(column, text)` (Drizzle SQL ending `ESCAPE '\'`), or `escapeLike(text)`
for hand-written SQL, so `%` and `_` match themselves. A write that may lose a race to a unique index is caught with `isUniqueViolation(error)`, which reads D1's message from the error or its cause. A newest-first page goes by `encodeCursor(at, id)`, `decodeCursor(text)` and
`olderThan(atColumn, idColumn, at, id)` (order by both, descending): a time alone skips the rows that share the last
row's millisecond. Sites with Drizzle only: it imports `drizzle-orm`.

## D1 reads near the reader

`./d1-session`: the Renderer and the cron read D1 through `withNearestReads(env)`, which gives `env.DB` a
[Sessions API](https://developers.cloudflare.com/d1/best-practices/read-replication/) session opened on first use, as
`"first-primary"` (`D1_SESSION_START`). Both run far from the database: placement moves only the gateway's fetch
handler, so the Renderer the Workers cache calls runs in the reader's city, and a cron runs wherever Cloudflare has
room. With read replication on for the database, a session's first query is the primary's and every later read comes
from the nearest copy at least that new, so a page drawn after a purge never shows older data; writes go to the
primary. With replication off, every query goes to the primary as before. `nearestReads(db)` wraps one binding:
`prepare` and `batch` go through the session, `exec` and `dump` stay the binding's.

## Drizzle mirrors

`./drizzle`: the tables site-runtime creates with its own SQL, as Drizzle tables, for a site whose schema drizzle-kit
reads: `cronRuns` (CRON_SQL), `cronRunLog` (CRON_LOG_SQL), `page404Daily` (NOT_FOUND_SQL), `alertsSent` (ALERTS_SQL) and `authEvents`
(AUTH_EVENTS_SQL with AUTH_EVENTS_DEVICE_SQL). The site's schema re-exports them (`export { cronRuns } from
"@dustinedwards/site-runtime/drizzle"`) instead of keeping its own copy, so drizzle-kit knows each table and never
writes a migration that drops or reshapes it. Time columns are epoch ms numbers, as the SQL writes them. The test
holds each mirror to its SQL column for column. Sites with Drizzle only: it imports `drizzle-orm`.

`./drizzle-check`: `assertMirror(table, sql)` is that test's check, for any package that ships Drizzle mirrors of its
own SQL (site-api's `./drizzle` uses it): it runs `sql` in an in-memory SQLite and throws an AssertionError naming the
difference unless the Drizzle table of the same name has the same columns, types, NOT NULL, defaults (a JSON column's
default as its JSON text), primary key, AUTOINCREMENT and indexes. Node only (`node:sqlite`), so it is a test-time
entry of its own and never reaches a Worker bundle.

## Small modules

`./deploy`: `deployedSha(env, { fallback? })` is the deployed commit from the DEPLOY_SHA var devkit's worker-deploy
sets (trimmed, lowercased, 7 to 40 hex, else `fallback`, undefined by default), and `deployedAt(env)` is when this
version was deployed, from the CF_VERSION_METADATA binding (cronCheck's `deployedAt`). The
shared Worker's request log, the MCP doors and the static site read the sha through it.

`./health-read`: reading another Worker's /health answer, the same way everywhere. `parseHealth(text)` and
`healthOf(value)` give `{ status: "ok" | "degraded" | "down" | null, sha, problem }`, taking the family format, the
older `ok` + `backup.warning` bodies and Capsid's own; a 200 that admits a problem reads as degraded.
`failingCheckNames(checks)` names the warn and fail checks. `healthChecks(body)` gives the rows fail closed (no status
the format names is a fail), with a drift check's "present of expected" counts.

`./render-html`: `renderHtml(site, request, env)` is a page's HTML as the site's Renderer would render it with no request context (a cron job reading its own pages), or null when it is not an OK HTML page.

`./inbox-report`: `reportInbox({ namespace, items, key, origin?, fetcher? })` sends an app's present state to Capsid's
inbox (POST /ops/inbox/report, the app's own agent key as the bearer). A report replaces the last one whole and expires
after 6 hours, so a cron sends it every run, with no items when nothing waits. Items are cut to the receiver's limits
(`MAX_REPORT_ITEMS`, `MAX_REPORT_TITLE`). Skipped without a key; a failure is logged and returned, never thrown.
`capsidOrigin(env)` reads the CAPSID_ORIGIN var.

`./jwt`: `signJwt({ alg: "RS256" | "ES256", key, claims, header, ttlSeconds, now })` is the one JWT signer, on
WebCrypto with no dependency. `key` is a PEM (PKCS#8, or PKCS#1 as GitHub hands out App keys, wrapped by
`pkcs8FromPem`; literal "\n" sequences read as newlines), a private JWK or a CryptoKey. `githubAppJwt(appId, key)` is
the App's token request JWT (issued a minute back, nine minutes long). Sign in with Apple's client secret
(`./apple-secret`) signs through it.

`./github`: the GitHub REST pieces every repo shares. `githubHeaders(token, userAgent)`; `installationToken({ appId,
privateKey, userAgent, owner, repo | installationId, repositories, permissions, fetcher })` mints an App installation
token (looked up from the repo when no id is given; narrowed to `repositories` and `permissions`) and returns
`{ token, expiresAt, installationId }`, leaving the cache to the caller. The rest take `call(path, init)`, the caller's
own fetch of `https://api.github.com${path}`: `readAllPages(call, path, { maxPages, perPage, rowsOf })` reads a list by
Link `rel="next"` and says in `problem` when it was not read whole; `githubJson(call, path)` throws "GitHub answered
<status> for <path>"; `canDispatch(call, owner, repo, workflow)` proves Actions: Write without starting a run (a dispatch
on a ref that cannot exist answers 422). `PR_URL_SOURCE` and `parsePrUrl(url)` read a pull request URL.

`./time`: `parseSqlTime(value)` is epoch milliseconds of a stored time: D1's zoneless "YYYY-MM-DD HH:MM:SS" read as
UTC, an ISO time with its zone kept, a bare day as its UTC midnight, and null for nothing or nonsense. `toDate(ms)` and
`toMs(date)` convert Drizzle's nullable timestamps, keeping null as null. `toSqlTime(date)` is D1's "YYYY-MM-DD HH:MM:SS" in UTC, the inverse of `parseSqlTime`. `monthKey(date)` is its UTC month as "YYYY-MM" and `dayKey(at, zone?)` the calendar day of a Date, epoch milliseconds or stored time as "YYYY-MM-DD" in an IANA zone (the runtime's without one, so a UTC key says "UTC"). `withTimeout(promise, ms, message?, onTimeout?)` is the one timeout race (cron jobs, health checks, the ask guard, PDF renders).

`./google-service-account`: `parseServiceAccountKey(raw, name)` checks a pasted key file (JSON, a service account,
a PKCS#8 key, Google's own token_uri) and gives `{ ok: true, key }` or `{ ok: false, state, detail }`;
`serviceAccountToken(key, scopes, { fetcher })` exchanges a signed RS256 assertion for an access token and keeps it per
isolate until five minutes before it expires. The caller keeps its own allowlist of what the account may ask Google.

`./r2-object`: `r2ObjectResponse(request, bucket, key, { cacheControl, contentType, disposition, filename, noindex,
tags })` answers with one stored file the way a static file server does: HEAD from `bucket.head`, byte ranges (206,
suffix ranges too; 416 with the size for one past the end), If-None-Match (304, keeping Cache-Control and Cache-Tag),
ETag, Accept-Ranges, Content-Length and nosniff. For a file a site serves whole from R2: a CV's PDF, a book's download,
game assets, an EPUB's parts (`noindex` for a copy of a page's text). `contentDisposition(disposition, filename)`
writes RFC 6266's `filename`, plus RFC 8187's `filename*` when the name is not plain ASCII; `attachmentResponse(body,
{ filename, type })` is a generated export as a download (no-store). Pictures go through `./image`'s `serve`.
`retryR2Read(() => bucket.get(key))` asks again once, after 300 ms, when R2 answers its transient 10001 or 10043
(Cloudflare's R2 error codes: retry); `r2ObjectResponse` and `serve` use it, and a route with its own read
wraps it. What still fails reaches `handleServerError` as a warning-level `server_error` line, and the answer is a 503
with `Retry-After` (`isDatabaseDown` and `databaseDownStatus` now cover R2 as well as D1).

`./redact`: `redact(text)` gives `{ text, redactions }` with every secret-shaped value replaced by `[REDACTED:<kind>]`
(private keys, Anthropic and Stripe keys, JWTs, GitHub and Slack tokens, AWS key ids, Authorization values,
secret-named assignments and long random runs after a secret word); `redactText(text)` the text alone. For text a
Worker relays from outside (a CI log handed to an agent). It over-redacts on purpose; a site's own log lines go through
`./log`'s scrubText, whose credential pattern now also covers private key blocks, Slack tokens and AWS key ids.

`./confirm`: `confirmationSatisfied(form, word?)` and `confirmationRequired()`, the server half of a destructive action's confirmation. The page asks (Capsomer's confirm dialog or confirm page) and posts `confirmed=1`, plus the typed word as `confirm` where it asks for one; the action refuses what is not confirmed with a 400. devkit-destructive finds the call by name inside each destructive intent's branch.

## CSV

`./csv`: `toCsv(header, rows)`, `recordsCsv(records, columns?)`, `csvRow(cells)` and `csvCell(value)` write RFC 4180
(CRLF after every record, a field quoted when it holds a comma, quote or line break; a list joined with "; "). A text cell
starting `=`, `+`, `-`, `@`, a tab, CR or LF, or the full-width ＝ ＋ － ＠, gets an apostrophe first, so a spreadsheet opens
it as text ([OWASP CSV Injection](https://owasp.org/www-community/attacks/CSV_Injection)); a number, a date, or text
that is only a number stays as it is. `parseCsv(text)` reads it back (BOM, CRLF, LF or CR, quoted fields).
`csvResponse(csv, filename, init?)` is the download answer (./r2-object `attachmentResponse` with `CSV_CONTENT_TYPE`: nosniff and no-store unless `init` says otherwise), and
`./csv-client` `downloadCsv(filename, csv)` saves one in the browser.

## Signed links

`./signed-token` is the one stateless token behind links a site emails (unsubscribe, card update, an open pixel):
`base64url(JSON payload).base64url(HMAC-SHA-256)`. It proves integrity, not secrecy, so a payload carries ids, never
anything private, and each caller checks its own payload's fields.

```js
import { readSignedToken, signToken } from "@dustinedwards/site-runtime/signed-token";
const keys = [env.EMAIL_TOKEN_KEY, env.EMAIL_TOKEN_KEY_PREVIOUS]; // hex, newest first
const token = await signToken(keys, { a: accountId, k: "unsub" });
const payload = await readSignedToken(keys, token); // null on any tamper or format failure
```

The first present key signs and every key verifies, so a key rotates without breaking links already in inboxes: put the
new key first, keep the old one after it until the longest-lived link has aged out, then drop it. Empty entries are
skipped. Give links their own key, never one that also encrypts data at rest. No key at all throws: that is a
configuration error, not a bad link.

## One log line

`./log` writes one JSON line per event, `event` first, so Workers Logs and a tail filter on its name:

```js
import { logEvent } from "@dustinedwards/site-runtime/log";
logEvent(
  "checkout_failed",
  { path: url.pathname, error },
  { level: "error", tokenPath: /\/(u|p|invite)\/[^/?#\s'"]+/g },
);
// {"event":"checkout_failed","path":"/u/[token]","error":"Error: ..."}
```

Every string field is scrubbed first, with the scrubbers Foxhound's Sentry options used, exported (`scrubText`,
`scrubUrl`, `scrubFields`, `EMAIL_PATTERN`, `STRIPE_KEY_PATTERN`) so a site's error reports cut the same things: email
addresses, a URL's query and fragment (in text, and the whole of a field named for a url or path), Stripe keys, a failed
Drizzle query's bound parameters, and with `tokenPath` the token segment of the site's own routes. Fields named for
headers, cookies, queries or console arguments are dropped; an Error becomes its name and message. The scrubbers are
the net, not the rule: never log a token, a code or a secret on purpose. The package's own lines (`share_card_failed`,
`not_found_count_failed`, `access_keys_unreachable`, `csp_report_unlimited`, `health_check_failed`, the cron lines) go
through it.

`requestFields(request, { sha, status })` is `{ request_id, method, path, status, sha }` to spread into a request's
lines: `request_id` is the `cf-ray` header, so a line matches the request in Cloudflare's logs, and `path` is scrubbed,
never the query.

`withRequestLog(handler, { sha, route })` wraps a fetch handler so every request writes one `request` line: those
fields with the response's status, `route` when `route(request)` names one (the matched pattern, so `/posts/:slug`
groups its hits), and `ms`. A 5xx is logged at error, a 4xx at warn; a throw is logged as 500 and rethrown. A 400 or
422, input the site refused, also writes one `input_validation_fail` line (OWASP's name) with the same fields and route,
so a site's refusals are counted in one place; `inputValidation: false` turns that off. `sha` is a string or a function
of the handler's other arguments:

```js
import { withRequestLog } from "@dustinedwards/site-runtime/log";
export default { fetch: withRequestLog(handler, { sha: (env) => env.DEPLOY_SHA }) };
```

`routeNamer(build.routes)` is that `route` for a React Router site: the full pattern of the most specific route in the
build's route table that matches the path (static segments before params, params before a splat; a single-fetch
`.data` request is named as its page). The build is a module the Worker imports, so the namer is made once:

```js
import * as build from "virtual:react-router/server-build";
const route = routeNamer(build.routes);
export default { fetch: withRequestLog(handler, { sha: (env) => env.DEPLOY_SHA, route }) };
```

`OWASP_EVENTS` holds the [OWASP Logging Vocabulary](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Vocabulary_Cheat_Sheet.html)
names for a site's security events: `authn_login_success`, `authn_login_fail`, `authn_token_created`, `session_logout`,
`session_expired`, `user_updated`, `user_deleted`, `authz_fail`, `input_validation_fail` and
`excess_rate_limit_exceeded`. `./sign-in` writes its own events with them (Sign-in, Account security).

## The 404 counter

`./not-found` counts the 404s a site serves, per path, referring host and UTC day, in its D1, so a broken link or a
moved page shows up with where the link to it is: Rank Math's 404 Monitor without its personal data. The table is
`page_404_daily` (`id` a random UUID, `day` UTC midnight in epoch milliseconds, `path`, `referrer_host`, `kind`,
`hit_count`, unique on day, path and referrer host). A new site adds `NOT_FOUND_SQL` as its next migration; a site
with the first shape (no referrer or kind, unique index `page_404_daily_day_path_uq`) adds `NOT_FOUND_UPGRADE_SQL` with
the version that brings it, since the new upsert needs the new key.

```js
import { countNotFound } from "@dustinedwards/site-runtime/not-found";
const response = await handler(request, env, ctx);
countNotFound(env.DB, request, response, ctx); // a 404 to a GET, written in ctx.waitUntil
return response;
```

- Only the pathname, cut to 512 characters (`NOT_FOUND_PATH_MAX`), never the query (it can carry a token). Of the
  Referer only the host of an http or https URL (`referrerHost`), never its path or query; no user agent or address.
  `notFoundKey(url, now)` is the row's `{ day, path, kind }`.
- `kind` is "probe" for a path an exploit scanner guesses, else "page". `NOT_FOUND_PROBE` holds Capsid's traffic
  report's list too: any `/wp-` (`/wp-admin`, `/wp-content`), server scripts (`.php`, `.asp`, `.jsp`, `.cgi`,
  `/cgi-bin/`, `/xmlrpc`), dumps and config (`.sql`, `.bak`, `.env`, `.ini`, `.yml`, `.db`, `/config.json`,
  `/config/`, `env.js`), dotfiles but `/.well-known/`, phpMyAdmin and phpinfo, credential files (`credentials.json`,
  `aws-exports.js`, `appsettings.json`), AI-key paths (`/openai/`, `/anthropic/`, `/bedrock/`, `/llm/`), archives and
  leftovers (`.zip`, `.tar.gz`, `.tgz`, `.rar`, `.7z`, `.war`, `.log`, `.old`, `.swp`, `.pem`, `.key`), server pages
  (`/web.config`, `/server-status`, `/server-info`, `/actuator`) and framework debug paths (`/vendor/phpunit`,
  `/_profiler`, `/telescope`, `/solr/`, `/owa/`, `/ecp/`, `/boaform`, `/hnap1`). A slug that only contains a word like
  "secret" or "zip" stays a page; only a file name with an extension is a probe.
- GET only. React Router's data request (`/x.data`, `/_.data` for the home page) counts as its page, so a client
  navigation and a document load of the same missing page add to one row.
- One upsert, so two 404s at once cannot both insert or lose a hit. Written in `ctx.waitUntil`, so it never holds or
  fails the response; a failed write is logged (`not_found_count_failed`). `db` may be a function, called inside the
  background write, so a missing binding is logged too. `recordNotFound(db, url, now, referer)` is the awaited write.
- `notFoundReport(db, { days = 30, limit = 50, includeProbes = false })` is the admin screen's list:
  `[{ path, kind, hits, referrers: [{ host, hits }] }]`, most hits first, "" the host for no referrer, probes left out
  unless asked for. `pruneNotFound(db, { days = 90 })` deletes older rows; a site runs it from its cron.

**The redirect table.** A 404 the report shows is fixed with one row, not a deploy. A site adds `REDIRECTS_SQL` as its
next migration (`redirects`: `from_path` the key, `to_path` a path on the site or an https URL, `status` 301, 302, 307 or
308, `created_at`), asks the table before it answers 404, and gives its admin's 404 list an "Add a 301" action that calls
`addRedirect`:

```js
import { addRedirect, d1Redirects, tableRedirect } from "@dustinedwards/site-runtime/not-found";
const moved = await tableRedirect(request, d1Redirects(env.DB)); // before the 404
if (moved) return moved;
// the admin's one step, on a 404 row:
await addRedirect(env.DB, { from: "/old-post", to: "/blog/new-post" });
```

- `tableRedirect(request, table)` takes the table's lookup or a plain list of `{ from, to, status? }` (a site whose
  redirects are a file). A chain is followed to its end, so the reader takes one hop, and a loop throws; the query is
  kept unless the target names one; a 301 or 302 to a method other than GET and HEAD becomes 308 or 307. A path target
  stays on the request's own origin. Sent `private, no-store`, so a removed row is not held in a browser.
- `addRedirect(db, { from, to, status })` checks the entry (`redirectEntry`: `from` a path with no query, `to` a path or
  an https URL, never `//host`), refuses one that would loop, replaces an earlier row for the path and points every row
  that led to `from` straight at the new target, so chains never grow. `removeRedirect(db, from)` and
  `listRedirects(db)` are the rest of the admin screen. A trailing slash is ignored on both sides.

**The database down.** `databaseDown(error)` (`./health`) turns D1's documented transient errors (overloaded, reset,
storage timeout, lost connection, an import holding the database; `isDatabaseDown`, also in `./log`) into a 503 `Response` with statusText `Database unavailable` and
`Retry-After: 60`, and returns any other error unchanged, so a loader writes `catch (error) { throw databaseDown(error); }`.
A thrown Response reaches the error boundary intact on the client too, where Capsomer's `ErrorPage` reads the statusText
and says the site's data is briefly unavailable instead of "Something went wrong". For every loader at once,
`databaseDownStatus(request, status, headers)` (`./log`) gives the request handler's answer 503 with `Retry-After` and
`no-store` when `handleServerError` saw that request's route fail on a database-down error; any other failure keeps its
status. `./worker`'s render applies it to every answer, a page, a `.data` request and a resource route (whose error
React Router turns into a plain 500 with no hook after it), so a site on `siteWorker` writes nothing; a site with its
own Worker sets it where it calls React Router's request handler:
`new Response(page.body, { status: databaseDownStatus(request, page.status, page.headers), headers: page.headers })`.

**Tests.** `test/log.test.mjs`, `test/url.test.mjs` (a `//` path stays on the site, the gone list, a rename chain) and `test/not-found.test.mjs` (on
an in-memory SQLite with `NOT_FOUND_SQL`, and with a first-shape table upgraded by `NOT_FOUND_UPGRADE_SQL`; the probe
list; the redirect table's one step, chain and loop).

## Scheduled jobs

`./cron` runs a site's scheduled jobs so that one failure never stops the next, and keeps each job's last start,
success and failure in its D1, so /health can say when a cron failed or stopped. A site adds `CRON_SQL` (`cron_runs`:
name, every_minutes, and the first start, last start, last success, last failure and last error, in epoch
milliseconds) as its next migration.

```js
import { runJobs } from "@dustinedwards/site-runtime/cron";
import { pruneNotFound } from "@dustinedwards/site-runtime/not-found";
async scheduled(controller, env, ctx) {
  await runJobs(env.DB, [
    { name: "backup", everyMinutes: 1440, run: () => runBackup(env) },
    { name: "prune-404", everyMinutes: 1440, run: () => pruneNotFound(env.DB) },
  ]);
}
```

- Each job runs in turn; a throw is logged (`cron_job_failed`, with its name and ms) and stored scrubbed and cut to
  500 characters, and the next job runs.
- Each job has a timeout: its own `timeoutMs`, else `runJobs(db, jobs, { timeoutMs })`, five minutes by default
  (`CRON_TIMEOUT_MS`). A job past it is recorded failed ("timed out after N ms") and the next job starts, so one hung
  job never holds up the rest of its trigger. `run(signal)` gets an AbortSignal that is aborted then, for a job that can
  stop its own work; the runner cannot cancel a promise. A success logs `cron_job_ok`. A failed write to `cron_runs` is logged
  (`cron_run_write_failed`) and the job still runs. After the last job, if any failed, `runJobs` throws one Error
  naming them, so Cloudflare marks the invocation failed. `db` may be a function, like `countNotFound`'s.
- A job holding a lock or moving money sets `holdOnTimeout: true`: past its timeout it is still recorded failed and its
  signal aborted, but the runner waits for it to end before the next job starts (logging `cron_job_overran` then), and
  its late end records no success. Without it, the next job would start beside it and the invocation could end under it.
- A job with a gate of its own (switched off, not due, a lock another run holds) resolves to `CRON_SKIPPED`: it is
  logged `cron_job_skipped` and no success is recorded.
- `cronCheck(db, { jobs, deployedAt, graceMinutes })` is the /health check (name `cron`, level warn): it fails, naming
  the jobs, when a job's last run failed, its last success is older than its own interval plus the grace, or it never
  succeeded and was first started longer ago than that. The grace is `graceMinutes` when given, else the larger of
  10 minutes and a tenth of the interval: 11 minutes for a minutely job, about 26 hours for a daily one. That is how an
  outside probe of /health notices a cron that stopped.
- Pass `jobs` (the same list runJobs gets; `run` is not called) and the check reads only those, with their own
  intervals: a removed job's old row is ignored, and a job with no row at all fails as "never ran" (a trigger that never
  fires it, a misspelt cron key). `deployedAt` (such as `new Date(env.CF_VERSION_METADATA.timestamp)`) holds that back
  until the job's window has passed since the deploy (`deployedAt(env)` from `./deploy` reads it); without it a job that has not run yet warns at once. Without
  `jobs`, a removed job keeps its row, which goes stale: delete the row with the job.
- `cronFindings(db, options)` is the same judgment as data, `[{ name, reason, lastOkAt }]` with reason `failed`,
  `stale`, `never succeeded` or `never ran`, for a site that mails its own alert from it (Foxhound's stale-cron email).
- The jobs every site runs have one name and one shape each, so Capsid Admin's `run_job` and the job table read them
  the same everywhere: `siteApiMaintenanceJob(run)` ("site-api-maintenance", every minute, 50 s: site-api's `runMaintenance`), `backupJob(run, { name,
  timeoutMs })` (the nightly "backup", or a files pass such as "media-backup", marked `backup`, 5 minutes by default),
  `pruneNotFoundJob(db, { days })` ("prune-404", `./not-found`) and `pruneAuthEventsJob(db)` ("prune-auth-events",
  `./sign-in`). `DAILY_MINUTES` is 1440.
- `operatorJobTools({ db, jobs, backupStatus, files })` is the operator's two job tools: `backup_status`
  (`backupStatusTool(status, { files })`, the backup read now, uncached, its description naming the files passes) and
  `run_job`.
- `describeRuns(what, call)` and `runsSucceeded(call)` read a `run_job` answer from the caller's side (a
  `callOperator` result): one line naming each run's job, status, time and error ("run_job ran: backup ok in 812 ms"),
  or "answered 200 without its runs, so nothing was proven"; and whether no run failed.

**Tests.** `test/cron.test.mjs` (on an in-memory SQLite with `CRON_SQL`) and `test/health.test.mjs`.

### A job under a lease, and the alarm ticker

`./cron-lock` keeps two firings of one job from running at once. The Worker exports `CronLock`
(`./cron-lock/durable-object`, a SQLite-backed Durable Object) and binds it as `CRON_LOCK`; siteWorker's triggers then run
each job under its own lease, and a site passes `lock: env.CRON_LOCK` to `runJobs`, `runJobTool` or `operatorJobTools`
where it calls them itself, so a run now never runs beside its trigger. A held lease is a skip (`CRON_SKIPPED`). The lease
is twice the job's timeout, or 16 minutes (`CRON_LEASE_MS`) for a `holdOnTimeout` job, and fenced: an overrunning run's
late release cannot free the next run's lease. `withLease(ns, name, leaseMs, fn)` is the same lease around any work.
`lockHealth(heldUntil, now)` says idle, running or not-released for an operations page.

Cloudflare stopped firing Foxhound's `*/5` trigger on 2026-10-23 while it still listed it. The ticker is the fallback:
`export class CronTicker extends tickerFor((env, ctx) => lists) {}` (`./cron-lock/durable-object`, `lists` the site's
job lists by cron expression), bound as `CRON_TICKER`. siteWorker arms it on every trigger; a site with its own
`scheduled()` calls `ensureTickerArmed(env.CRON_TICKER, TICKER_NAME)`. Every five minutes its alarm runs the sub-hourly
jobs whose trigger missed a run (`missedJobs`: last start in `cron_runs` older than the interval and a minute), so while
the trigger fires it runs nothing. The alarm re-arms before it runs, so a run that throws or is cut off leaves the chain
alive. A site with its own ticker extends `CronTicker` with `run()`.

### A history, event jobs and a daily mail

`runJobs(db, jobs, { history, rethrow })` is opt-in and changes nothing without it. A site adds `CRON_LOG_SQL`
(`cron_run_log`: name, started, finished, outcome, reason, in epoch milliseconds) as a migration, and each run that came
to something is appended to it, the newest `keep` per job (5) and none older than `retentionDays` (14). A job may then
resolve `{ outcome: "ok" | "refused" | "skipped", reason }`: `ok` keeps the reason ("swept 3, found none" says what a
sweep that found nothing did, which "ok" alone cannot), `refused` records the run failed (in `cron_runs` too, so
/health warns) without throwing, and `skipped` records nothing, as `CRON_SKIPPED` does. `rethrow: false` is for a step in
a larger run: its failures are in the outcomes and the record and do not throw. `everyMinutes: null` is an event job, one
whose runs come and go with the work: it has no stale window and is flagged only by a failure inside the last day
(`CRON_EVENT_WINDOW_MS`). A job's `run(signal, { startedAt })` gets its run's start: with the name, the key of its
`cron_run_log` row, so a send or a write the run makes can name the run that made it.

`readCronRuns(db, names, per)` reads the newest runs back in one query, and `cronStates(jobs, runs, now)` says which job
is `failing` (its newest run failed or was refused), `quiet` (a periodic job with no run for two of its periods: one missed
run is normal) or `never` (a notice, not a fault), for a page that lists them. From Capsid's task ledger and Foxhound's
old `cron_run_history`, which kept a second ledger beside `cron_runs`.

`./cron-alert` mails what `cronFindings` names. `cronAlert({ db, mail, from, to, site, jobs, deployedAt, now })` sends
one message for the jobs that are new today, and an `alerts_sent` row per key, kind (`failure` or `stale`) and UTC day
(`ALERTS_SQL`) is both the record and the dedupe, claimed before the mail so two invocations cannot both send. A mail
that fails gives its claims back; the alert never throws, so it cannot take down the cron it watches. A site with its
own mail templates passes `send(alerts)` instead of `mail`, and `each: true` to send one alert per call; `graceMinutes`
may be a function of the interval (`(every) => every` lets a job miss one whole period).

`alertOnce({ db, key, kind, detail, send })` is the same claim, send and give-back for any other alert a site raises at
most once a day: a job's failure the moment it happens, a dead-letter queue that filled. It answers `{ sent: true }`,
`{ sent: false, reason: "deduped" }` or `{ sent: false, reason: "send_failed", error }`, and never throws. Foxhound keeps
its enable switch and admin page.

## Sending mail

`./email` is the one call that hands a mail to Cloudflare Email Service's `send_email` binding
([Workers API](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/)): a site's sign-in mail, its
notices and the owner's alerts.

```js
import { sendEmail } from "@dustinedwards/site-runtime/email";
const outcome = await sendEmail(
  env.EMAIL,
  { from: { email: env.EMAIL_FROM, name: "Example Co" }, to, ...rendered },
  { secrets: [url, code] },
);
if (!outcome.sent) throw new Error(`Email not sent (${outcome.code}).`);
```

- It never throws. `{ sent: true, messageId }`, or `{ sent: false, code, error }`: `code` is the binding's own
  (`E_SENDER_NOT_VERIFIED`, `E_RATE_LIMIT_EXCEEDED`, ...), `not_configured` for a missing binding, sender or recipient,
  `header_line_break`, or `unknown`.
- A from, to or reply-to holding a line break is refused before the binding is called, since it would start a header of
  the sender's choosing; a subject's line breaks fold to one space, and a display name loses its quotes.
- Each of `secrets` and every recipient is cut out of `error`, so a provider that echoes the message cannot put a sign-in
  link in a log or a database row. `redact(text, secrets)` is the same cut for an error from elsewhere.
- A failure writes one `email_send_failed` line (`./log`) with the code and the cut error, never the body: a warning for
  `not_configured` and for `RECIPIENT_SUPPRESSED` (`E_RECIPIENT_SUPPRESSED`: the address is on the account's suppression
  list after a hard bounce, a spam complaint or a manual entry, and Email Service refuses it before any delivery
  attempt; developers.cloudflare.com/email-service/concepts/suppressions/), an error for anything else.
- A caller that must fail when a mail is not sent throws `new EmailNotSent(outcome.code)`: its message holds only the
  code. `isRecipientSuppressed(error)` tells a suppressed recipient from an outage. `./sign-in` turns one on the sign-in
  link or the app's code into a 422 `UNDELIVERABLE_EMAIL` (`undeliverable_email`), which `requestSignInLink` answers as
  `"undeliverable"` and `SIGN_IN_WORDS.link.undeliverable` puts in words, and the account page's email change into
  `ACCOUNT_WORDS.emailUndeliverable`, so the person learns no mail reaches that address instead of waiting for one.

The `emailCheck` in `./health` checks the binding is present without sending.

`isEmail(value)` is the one check on a typed address before a site stores or mails it: the HTML Standard's
[valid email address](https://html.spec.whatwg.org/multipage/input.html#valid-e-mail-address) (the rule a browser
already applies to an email field), a dotted domain and at most 254 characters (RFC 5321). Trim the value first.

## A secret at rest

`./secret-box` seals a secret (an OAuth token, a webhook URL) with AES-256-GCM under a keyring that rotates.
`keyringFromEnv(env)` reads `ENCRYPTION_KEY` (64 hex digits, or base64 of 32 bytes), `ENCRYPTION_KEY_ID` (default `k1`)
and decrypt-only `ENCRYPTION_KEYS_OLD` (`id:key,id:key`); other names can be passed. `seal(ring, text)` writes
`v1:<keyId>:<ivHex>:<cipherHex>`, `open(ring, sealed)` reads it, `keyIdOf(sealed)` names its key, and `reseal(ring,
sealed)` moves a value onto the active key or answers null when it is already there. To rotate: move the active key
into the old list, set the new key and id, deploy, reseal every stored value, then drop the old list. Every failure
throws with a message that names the fix and never the plaintext.

## Web Push

`./web-push` sends one payload to one browser subscription from the Worker: RFC 8291 encryption (aes128gcm) and an RFC
8292 VAPID signature, on WebCrypto. `readVapidKey(secret)` reads a P-256 private JWK (or says why it cannot),
`subscriptionProblem(sub)` refuses an endpoint that is not https on a known push service, and `sendPush(vapid, subject,
sub, payload, now)` answers `{ status, gone }`, `gone` meaning stop sending to it (404 or 410).

## PDFs

`./print-pdf` turns HTML into a PDF with Browser Rendering. `quickPdf(env.BROWSER, html, { pdfOptions })` uses the quick
action, for a page that is ready on load. `pagedPdf(puppeteer, env.BROWSER, html, { origin })` drives a full browser
through the site's own `@cloudflare/puppeteer` for a page Paged.js lays out after load: it waits for the fonts and
Paged.js's completion mark, then prints at the page's `@page` size. `pagedScripts({ path, integrity })` writes the
config and the self-hosted polyfill's tag. The config also installs the page's Trusted Types default policy, which
passes only Paged.js 0.4.3's page frame (`PAGED_JS_PAGE_TEMPLATE`) and the empty string; wrap the content in
`pagedContent(html)` so Paged.js never copies the body through innerHTML, and list `PAGED_JS_TRUSTED_TYPES` in the page's
`trustedTypes` to enforce `require-trusted-types-for 'script'`. Both check that the answer is a PDF. `./health` adds `browserCheck(name,
env.BROWSER)`, which opens no browser.

## API errors

`./http-errors` is the one error answer every site's JSON API gives: RFC 9457 problem details
(`application/problem+json`), `{ type, title, status, detail, code, ...extensions }`, `code` being the stable name a
client branches on and `detail` the sentence it shows. `type` is `about:blank` (and `title` the status phrase) unless a
site passes `typeBase`, a page that explains each code. A route throws `new AppError(status, code, message,
extensions)` or one of `errors.*` (`unauthorized`, `forbidden`, `notFound`, `conflict`, `tooLarge`, `unsupportedType`,
`validation(issues)`, `rateLimited`, `serviceUnavailable` and the rest), and `errorResponse(error, { requestId })`
answers anything thrown: an error with a numeric `status` and string `code` as it says, a schema error with `issues`
(zod, Valibot) as 422 `validation` with `errors: [{ path, message }]`, a thrown Response as it is, and the rest logged as
`api_unhandled` and answered 500 `internal`. `honoErrorHandler()` is the same for Hono's `app.onError`, and
`readProblem(body, fallback)` is the client's side. `./body` adds `readJsonWith(request, schema, { max, typed, empty })`,
which throws these errors (413, 415, 422) for a body over its ceiling, of the wrong type or failing the schema.

## Confirmation tokens

`./confirm-token` is the preview-then-perform step. `mintConfirm({ keys, claims, ttlSeconds })` signs any claims (who
acts, on what, the arguments) with ./signed-token's rotating hex keys, with an expiry (default ten minutes) and a
one-time id. `redeemConfirm({ keys, token, expect, kv })` checks the signature, that every `expect` member equals the
signed claim (as canonical JSON), and the expiry, and with `kv` spends the token on its first redeem. It answers `{ ok:
true, claims }` or `{ ok: false, status, reason }`: 403 malformed, unverified or issued for another action, 409 already
used, 410 expired. Claims are readable by whoever holds the token, so they carry ids, never a secret.

## Hono doors

`./hono` has the middleware a Hono API shares, with no Hono import. `operatorBearer({ token, actorHeader, resolveActor,
onActor })` is the operator door: a request with no Authorization header passes, a bearer is held to ./operator's
rules (`operatorBearerProblem`: a token under MIN_TOKEN_LENGTH closes the door 503, constant-time compare), the acting admin named in `actorHeader` is read by the site and set by `onActor`, and every refusal is logged under
OWASP's names and never with the token. `honoRateLimit({ limiter, bucket, rules, who, onUnavailable })` counts on the
RateLimiter Durable Object per user (`who`) or edge address. Both throw ./http-errors' AppError.

## Newsletter

`./newsletter` is a double opt-in list, from Germomics. `newsletter({ store, keys, send, origin })` answers `request(email)`
(mails a link; an address already on the list, or one mailed in the last ten minutes, gets the same "sent", so the form
reveals nothing), `check(token)` (read only, for the page's GET, because mail scanners open every link), `confirm(token)`
(the POST) and `unsubscribe(token)`. The link is a signed token over the address and the row's `confirm_sent_at`, so it
works once, a newer link voids an older, and a used link cannot undo a later unsubscribe. A signup never resubscribes an
unsubscribed address without the confirmation. The site writes the four store functions over `SUBSCRIBERS_SQL`'s table and
renders the mail in its own words.

Over a Drizzle `subscribers` table, `./newsletter-drizzle` has `drizzleSubscriberStore(db, subscribers, { confirmed })`, the store `newsletter` takes (`confirmed` names the columns a confirmation sets to the time; the first is read as confirmed, both `confirmedAt` and `consentedAt` by default), and `unsubscribeFlow(db, subscribers, store)`, the unsubscribe page's `check` (a read: `confirm`, `already` or `invalid`) and `unsubscribe` (the POST, repeatable).

## A constant-time secret compare

`./compare` is the one comparison of a presented secret with the expected one.

```js
import { safeEqual } from "@dustinedwards/site-runtime/compare";
if (!(await safeEqual(presentedToken, env.OPERATOR_TOKEN)))
  return new Response("unauthorized", { status: 401 });
```

- Both sides are hashed with SHA-256 and the 32-byte digests compared, so neither string's length reaches the compare (the
  hash's own time follows the input's length, which only tells a caller the length of what they sent).
- The digests are compared by `crypto.subtle.timingSafeEqual` where the runtime has it (workerd), and by an XOR over all 32
  bytes where it does not (Node).
- It is async, since WebCrypto's digest is. A side that is not a string, or is empty, matches nothing, so an unset secret
  never admits an absent credential.

## Business address

`./business` exports `BUSINESS_NAME`, the legal name, and `BUSINESS_ADDRESS`, the mailing address: public pages and the footer of every email read them from here, so one edit reaches every site.

## The privacy page

`./privacy` is the one privacy page every site shows, so a person finds the same headings and the same wording everywhere and only each site's own facts change. `privacyPolicy({ site, host, email, updated, traces, ... })` returns `{ title, updated, sections }`; each section is `{ id, title, blocks, html }`, and a site renders them with Capsomer's `LegalDoc` (`body` is `<RichText html={section.html} />`).

- Written once from the code that does it, on by default: Workers Logs at Cloudflare for 7 days (`traces` is the share of requests the site's wrangler config traces: 0, 1 or one in two to ten), Cloudflare Web Analytics (`analytics: false` for a site without it, `analytics: { except }` to name pages it is off on), Sentry's scrubbed error reports (`errorReports: false` to turn off), the 404 count (`missingPages: { days }`, 90 by default, the site's prune window; `false` for none) and the browser's CSP and slow-click reports (`browserReports: false`). A site that turns one off says so by the option, never by editing the wording.
- The site's own facts: `features` (a section each: mailing list, accounts, payments, contact form), `storage` (each cookie and local-storage value, with what it is for and how long it lasts), `recipients` (everyone besides Cloudflare and Sentry, with their own privacy policy), `retention` and `choices` (one line each).
- `operator` and `address` are optional: a site that does not say who runs it leaves them out. `BUSINESS_NAME` and `BUSINESS_ADDRESS` (`PRIVACY_BUSINESS`) are for the sites that Foxing LLC runs.
- A string is a paragraph and an array of strings a list. The only markup is a link, `[words](https://...)`, `[words](/path)` or `[words](mailto:...)`; everything else is escaped.
- The sections follow what the law and real privacy pages ask for: who runs the site and how to ask, what is collected and why, who receives it, how long it is kept, the person's choices, how Do Not Track is answered and how a change is announced (Tex. Bus. & Com. Code 541.102, GDPR art. 13, Cal. Bus. & Prof. Code 22575). Say only what the site does: the FTC treats a privacy promise the site does not keep as deception, so a fact goes in `features` only when the code does it.

## The Carrel site kit

`./site-kit` is what julieedwards.info and indgamers.com repeated, so a site writes only what differs. `standardCron({ db, backup, maintenance, nightly?, files? })` returns `cronJobs` (the Worker's `cron`: site-api's maintenance every minute; the D1 dump, the files dump and the 404 prune at 03:37 UTC, then the site's own `nightly(env)` jobs), `allCronJobs` (for /health) and `operator` (the operator API's job tools). `themedPageSecurity({ set, themeScript })` is `pageSecurity` for a site whose one inline script is the theme script, trusted by hash; `await` it at the top of `workers/security-headers`. `mediaStep(serve)` is the gateway step that serves `/media/` through the edge cache.

## Money

`./money` is the one money formatter, for display and for form inputs, on the server and in the browser. Amounts are
stored as integers and only become a currency string for display.

```js
import {
  formatMoney,
  formatMoneyShort,
  moneyInputValue,
  parseMoneyInput,
} from "@dustinedwards/site-runtime/money";
formatMoney(4500, "usd"); // "$45.00"
formatMoney(5000, "jpy"); // "¥5,000": JPY's minor unit is the yen
formatMoneyShort(1060, "usd"); // "$11", for stat tiles and dense lists
formatMoney(2_500_000, "usd", { scale: 6 }); // "$2.50" from micros
moneyInputValue(4500, "usd"); // "45.00", an input's defaultValue
parseMoneyInput("1,250.50", "usd"); // 125050, or null when blank, negative or not a plain figure
```

- The stored unit is the currency's minor unit as Stripe sends it (https://docs.stripe.com/currencies): a hundredth for
  most, the whole unit for the zero-decimal currencies (JPY, KRW and the rest), a thousandth for BHD, JOD, KWD, OMR and
  TND. ISK and UGX are sent as hundredths and shown with no decimals. `currencyExponent` is that table, and
  `toMajorUnits`/`fromMajorUnits` convert for charts and exports.
- `scale` names another stored unit, as a power of ten: 3 for mills, 6 for micros, 0 for whole units.
- `digits` sets the places shown. Text is `Intl.NumberFormat` in en-US, one formatter per currency and digit count. A
  code Intl refuses prints as "50.00 XYZ" and never throws.

## Rate limiter

One exact rate limiter for the sites. A SQLite-backed Durable Object counts fixed windows in synchronous
SQL, so the count cannot race. Each call site says what a failing counter means; the module has no default for it.

Not the Workers Rate Limiting binding (Cloudflare documents it as "permissive, eventually consistent, and intentionally designed to
not be used as an accurate accounting system") and not KV (read-modify-write races).

```js
import { limit, limitedResponse, mustStop, ipKey } from "@dustinedwards/site-runtime/rate-limit";
import { RateLimiter } from "@dustinedwards/site-runtime/rate-limit/durable-object";

export { RateLimiter }; // the Worker exports the class and binds it in wrangler.jsonc

const { key } = ipKey("ask", request); // an IPv6 address counts by its /64: ask:2001-db8-0-1/64
const verdict = await limit(
  env.RATE_LIMITER,
  key,
  [
    { limit: 300, windowSeconds: 3600 },
    { limit: 1000, windowSeconds: 86400 },
  ],
  {
    onUnavailable: "refuse", // or "allow": required
  },
);
if (mustStop(verdict, "refuse")) return limitedResponse(verdict);
```

- `verdict.status` is `"ok"`, `"limited"` or `"unavailable"`.
- `limitedResponse` is a 429 with `Retry-After` set to the seconds left in the window, or a 503 with `Retry-After: 60` when the
  counter is unavailable and the site refuses. Never a success code.
- `"allow"` still returns `status: "unavailable"` and logs one structured line (the key's bucket, never the address or account).
- All rules for a key are checked first; if one is spent none is counted, and a refused request writes nothing.
- `limit(..., { onUnavailable, peek: true })` counts nothing and only says whether the rules are spent (the Durable
  Object's `peek`), for a limit on failures: peek before the attempt, `limit` after a failed one.
- An alarm clears an idle instance's rows after its longest window.
- `emailKey(prefix, email)` is `prefix:` and the SHA-256 of the address trimmed and lower-cased (null for an empty one),
  for a limit per address that never names it; `./sign-in`'s per-address limits use it.
- `matchRule(request, rules)` matches `{ path, prefix?, methods? }` after percent-decoding, collapsing slashes, dropping a trailing
  slash and lower-casing, so `/LOGIN`, `/login///` and `/%4cogin` all match `/login`.

A Worker that already has a Durable Object class it cannot rename (a rename needs a migration) can `extend RateLimiter`; the
counting is in its own `rate_window` table, so the class's other storage is untouched.

**Cost.** Per million allowed requests, one window costs about $1.15 on a Durable Object (one request, one row read, one
row written) against $5.50 on KV; a refused request costs a request and a row read, no write.

**Tests.** `npm test` runs `test/rate-limit.test.mjs`: window edges, a spent rule counting nothing, Retry-After, the fail-closed
and fail-open paths, and the path matcher on an in-memory SQLite (`node:sqlite`).

## Co-editing rooms

`./doc-room`: the server half of live co-editing, one Durable Object per file on Cloudflare's y-partyserver over Yjs.
It pairs with Capsomer's collab editor (`capsomer/collab-editor` and `capsomer/react/collab-editor`), whose messages and
`RoomViewer` it speaks. No locks: the room is the shared working copy, and a save stays the app's, through its own version
check. Moved from Carrel (the 2026-11-11 shared-code audit, item 31).

```ts
import { DocRoom as Room, type CommentStore } from "@dustinedwards/site-runtime/doc-room";
import {
  anchorAt,
  isSeeded,
  loadMarkdown,
  markSaved,
  readMeta,
  roomJson,
  roomMarkdown,
  roomSchema,
  settle,
  suggestions,
} from "capsomer/collab-editor";

const schema = roomSchema();
const model = {
  metaKey: "carrel", // the Y.Map the editor keeps the version and saved text in
  isSeeded,
  readMeta,
  markSaved,
  load: loadMarkdown,
  markdown: roomMarkdown,
  json: roomJson,
  settle: (json) => settle(schema, json),
  suggestions: (json) => suggestions(schema, json),
  anchor: anchorAt,
};

export class DocRoom extends Room<Env> {
  get model() {
    return model;
  }
  async access(viewer) {
    /* the person's access now, from the app's own roles; null to close them out */
  }
  get comments(): CommentStore {
    /* list, find, add, edit, resolve, remove on the app's table for this.name */
  }
  async mirror({ markdown, version, saved }) {
    /* the app's backup copy */
  }
}
```

- The door (the app's route behind its sign-in) checks the person, then forwards the WebSocket to the room's stub with
  `viewerRequest(request, { id, name, access, deletesAny? })`, which sets `DOC_ROOM_VIEWER_HEADER`. The room trusts only
  that header (`readViewer` refuses anything not shaped like a viewer) and closes any connection without one (4403).
- `access: "edit"` changes anything. `"suggest"` has each change tried on a copy first (`suggestOnly`): it is taken only
  when, with every suggestion rejected, the text is the same, the `metaKey` map is untouched and everyone else's
  suggestions (`model.suggestions`) are exactly as they were. Otherwise the editor is sent `refused` and loads the room again.
- While a connection is open, `access(viewer)` is asked again at most every `ROLE_RECHECK_MS` (10 seconds), before the next
  message: null closes it (4403), a throw closes it to reconnect through the door (1011), a lower access applies at once.
  One socket's messages are chained, so a check waiting on D1 cannot reorder them.
- A suggester's message is capped at `MAX_SUGGESTION` (256 KiB), an editor's at `MAX_EDIT` (8 MiB, inside Cloudflare's
  32 MiB message limit); a larger one is refused, not closed, so the provider does not resend it.
- Comments (`applyComment`): everyone in the room comments; only the writer changes one; a thread is resolved by its starter
  or by someone who edits; a comment is deleted by its writer or by someone with `deletesAny`, and a thread's first
  comment takes its replies. Bodies are 1 to 10,000 characters, quotes 500, anchors 2,000.
- The working copy is stored in the object's SQLite after every change (debounced: a second after typing stops, at least
  every five seconds) and handed to `mirror`. Who changed it since the last save is kept, and `saved` gives them back for
  the app's authorship record.
- The door's calls (RPC on the stub): `status()`, `seed(input)` once, `replace(input)` with `expectedVersion` and
  `expectedMarkdown` guards, `json()` (the editor's JSON as text, suggestions and all), `snapshot()` before a save, `saved(input)`
  after one, and `rebase(input)` after a write that sent no text.
- Bringing a document in from elsewhere (Carrel's Google Docs round trip): `replace` takes `doc`, the editor's JSON with its
  pending suggestions, in place of the Markdown read, and `threads`, its comment threads (`{ from, to, quote, comments }`,
  positions in that document). Each thread is anchored with the model's `anchor` (Capsomer's `anchorAt`, given as
  `anchor: anchorAt` in the model) and stored through `comments.add`, its first comment the thread and the rest replies.
- An app keeps its Durable Object class name (a rename needs a migration), so open rooms keep their unsaved text.
- y-partyserver, partyserver, yjs and lib0 are the app's own dependencies.

**Tests.** `test/doc-room.test.mjs`: the suggest gate, the comment rules and the viewer header. The room end to end is
the app's integration test (Carrel's `test/coediting.test.ts`).
