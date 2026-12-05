# @dustinedwards/site-runtime

The shared runtime code for the portfolio's sites (ruling capsid/rulings/shared-homes-2026-10-06.md): the security headers
(the root export and `./headers`, `./csp`, `./csp-report`, `./check`, `./owasp`), the rate limiter (`./rate-limit`,
`./rate-limit/durable-object`), the members model (`./members`), the Access for SaaS sign-in (`./access-login`), the MCP
servers' consent and sign-in handler (`./mcp-login`), tool-call log (`./audit-log`), server scaffold (`./mcp-server`), the admin MCP Worker built from them (`./admin-mcp`) and named agent keys (`./agent-keys`), the Access request-token check
(`./access`), the check that an Access application lets in exactly the site's admins (`./access-drift`, `site-runtime-access-drift`), the capped body reader (`./body`), one HTML escape (`./html`), one constant-time secret compare (`./compare`), the one mail send (`./email`), the /health response (`./health`), the security.txt file (`./security-txt`), responsive images and their edits (`./image`), link prefetch (`./prefetch`), preloads and Early Hints (`./preload`), the Worker in front of a static site (`./static-site`), the edge page cache (`./edge-cache`), the Server-Timing header (`./server-timing`), the share-card image (`./share-card`), one set of byte encodings (`./encoding`), the signed token behind emailed links (`./signed-token`), where a site's Anthropic calls go
starting a Claude Code routine (`./routine`), the check on AI-written prose with the measure of an author's voice (`./prose`), the one sign-in every site
offers (`./sign-in`, `./sign-in-client`, `./apple-secret`), INP attribution in the browser (`./vitals-client`), the page's Trusted Types default policy (`./trusted-types`), the one call every client entry makes first (`./page-client`), hydrate on intent (`./deferred-scripts`, `./hydrate-on-intent`), the Cloudflare Turnstile widget and its server check (`./turnstile`), the same-origin check for
resource routes (`./origin`), the trailing-slash redirect, the gone list and the slug-rename redirect (`./url`), one structured log line and its scrubbers (`./log`, with the `handleError` that leaves a route 404 unlogged), the 404 counter, the redirect table
(`./not-found`), scheduled jobs with their record, their run-now tool, `run_job`, and the Worker's `scheduled` body (`./cron`), the Worker glue for a site's security headers (`./page-headers`: set, nonce, policy, Report-Only companion, report endpoint, edge-cache nonce renewal) and the per-request bindings and nonce on React Router's context (`./context`). `./body` also reads a form or JSON to a ceiling and throws the 413.

One dependency, Google's `web-vitals` (pinned, no dependencies of its own), which only `./vitals-client` imports, so a Worker bundle never carries it (`./sign-in` uses the site's own `better-auth` and
`@better-auth/passkey`, 1.7.17 or later (the security fixes of 2026-11-03 and 04), which a site that imports it installs itself; they are not declared as peers,
because npm checks an optional peer's version even in a site that never imports `./sign-in`), plain ES modules with JSDoc types, Web Crypto only: it runs unchanged in a Worker and in Node 24. Installed by
tag (merging a version bump to `main` is the release, made on its own with `npx changeset version` (`.changeset/README.md`): `.github/workflows/release.yml` tags it and starts the consumer bumps): `"@dustinedwards/site-runtime": "github:DrDustinEdwards/site-runtime#<newest tag>"`. `npm test` runs every test in `test/`. `npm run typecheck` checks the modules and bins (strict, `checkJs`, Workers and Node
types; `tsconfig.json`) and the browser modules, `./turnstile`, `./sign-in-client`, `./vitals-client`, `./trusted-types`, `./page-client`, `./hydrate-on-intent` and `./deferred-scripts` (DOM types; `tsconfig.browser.json`), against
their JSDoc, the one type source: the release builds `dist/*.d.mts` from it (`npm run prepare`, `tsconfig.build.json`) and tags a commit that holds them; `better-auth`, `@better-auth/passkey` and `@cloudflare/workers-oauth-provider` are dev
dependencies only so it can read their types. `test/` is not checked yet. `npm run lint` is Oxlint with the network's shared
config (devkit's `./oxlint`, in `oxlint.config.ts`), type-aware through the same tsconfigs (`test/` through TypeScript's defaults).

## Security headers

OWASP's defaults for every header that is the same everywhere, a Content-Security-Policy built from a short per-site list
of what the site loads, and the check that proves a site's responses carry them. Every site adopts it.

## Source

<!-- owasp:begin -->

The defaults are read from the OWASP Secure Headers Project, not typed here: page https://owasp.org/www-project-secure-headers/, data https://github.com/OWASP/www-project-secure-headers/tree/master/ci
(`headers_add.json`, `headers_remove.json`, last updated by OWASP 2026-10-18 07:04:36 UTC), read on
**2026-10-30**. Refresh with `node update-owasp.mjs`.
<!-- owasp:end -->

Nothing in the defaults is typed from memory. `owasp-headers.mjs` is generated by that script and is the only copy of
OSHP's values in the repository.

## Access sync

`@dustinedwards/site-runtime/access-sync`: `postAccessSync({ key, namespace, members, removed })` posts an app's whole allow list to Capsid's `POST /ops/access-sync` with the app's own agent key, and Capsid makes the Access group it pinned for the namespace hold exactly those people (Capsid alone holds the Cloudflare token). It returns `{ ok: true, added, dropped }` or `{ ok: false, refusal }` and never throws; `removed` frees the seats of people this change took out, and anyone still in `members` is left out of it. Which people are on the list, where the outcome is kept and what the page says stay the app's own.

## The defaults, and what is not in them

`STANDARD_SECURITY_HEADERS` is OSHP's recommended set, in OSHP's words, minus four it recommends and this package does not
put on every response (`OWASP_SKIPPED` carries each reason in code):

| Skipped                                      | Why                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Cache-Control: no-store, max-age=0`         | Sent on every response it makes nothing cacheable, edge caches included. A site sets caching per route.                                                                                                                                                                                                                                                                                           |
| `Clear-Site-Data`                            | Sent on every response it wipes the reader's cookies, storage and cache at each page load. It belongs on the logout response only: a site's sign-out sends `LOGOUT_HEADERS` (the sign-in's sign-out hook does).                                                                                                                                                                                   |
| `Cross-Origin-Embedder-Policy: require-corp` | It refuses every cross-origin subresource that does not opt in with CORP or CORS, which breaks images, fonts and scripts a normal site loads elsewhere. Every registry site declares `coep` in its entry (`{ value: "credentialless", reportOnly: true }` to start), and `buildSecurityHeaders` writes it with `report-to="csp-endpoint"`, so what it refuses, or would refuse, reaches the sink. |
| `Content-Security-Policy`                    | A policy names what a site loads, so it is not one string for every site. It is built per site (below).                                                                                                                                                                                                                                                                                           |

A site that must differ on another header says so in `overrides`, each with a reason in the same place:

```js
const SECURITY_HEADERS = buildSecurityHeaders({
  overrides: {
    "Cross-Origin-Resource-Policy": {
      value: "cross-origin",
      reason: "og:image previews load this site's images from other origins",
    },
  },
});
```

`buildSecurityHeaders` refuses an override with no reason, an empty value, one that restates the standard, and the removal of
a header the standard does not send, so the list stays the list of real deviations.

**Cookies.** `hostCookie(name, value, { maxAge, sameSite, httpOnly })` writes a `__Host-` cookie: `Path=/`, `Secure`,
`HttpOnly` unless `httpOnly: false`, and `SameSite=Lax` or `Strict`. It refuses a name that already has a prefix, a name or
value a cookie cannot carry, and `SameSite=None`. The check fails a cookie without a prefix unless the entry declares it
(`deviations: { K1: { reason, value: [names] } }`), and a response that sets one must be `no-store` or `private` (X1).

**Uploads.** `UPLOAD_HEADERS` is the pair every uploaded file carries: `nosniff` and a policy with `sandbox` and
`default-src 'none'`, so an SVG or HTML file opened on its own runs no script. `./image` sends it on every file it serves.

## The site registry

`./sites` holds one entry per live site with only its declared deviations, each with the reason the site's code gives:
header `overrides` in the shape above, and the policy opt-ins the check must accept (`cloudflareWebAnalytics`,
`inlineScripts`, `inlineStyles`, `formTargets`, `framedBySameOrigin`, `baseUriSelf`, `embeds` (Post embeds, below), and
`passkey`, which applies `PASSKEY_OVERRIDES`). Every registry site is graded on five items whether it opts in or not: Integrity-Policy (S2), a
strict script policy (C3: `'strict-dynamic'` beside a nonce or hash, or no script at all), Trusted Types (C7),
`default-src 'none'` (C9) and COEP (I3). A site meets each, stages it, or declines it in `deviations` with the reason its
code gives, so the registry is the whole list of what each site skips. The opt-ins that meet or stage them are promises
the check holds the site to: `strictDynamic`, `trustedTypes` (`true` or `"report-only"`), `denyUnlisted` (`true` or
`"report-only"`), `integrityPolicy` (`"enforce"` or `"report-only"`, which `buildSecurityHeaders` writes) and `coep`
(which it writes too); a `"report-only"` `trustedTypes` or `denyUnlisted` is met by the Report-Only policy
(`buildStagedPolicy`). `uploads` is a path prefix the live check samples for A3. `deviations` names a checklist item the
site does not meet, with its reason (`{ reason, value? }`); the check and the live check then warn instead of failing.
`oldSite` is the real domain while it still serves the live old site the Worker replaces: a site served from workers.dev
is noindexed there while, and only while, it has one (A6). `assets` says how the static files get their headers (below). `FAMILY_DEVIATIONS` are the ones true of every site (no OpenPGP key to sign
security.txt, HSTS on the http hop, no session for R4), printed as notices, which count as nothing. The
builder and the check read the same entry, so a site cannot build one set and be graded against another. Each entry is
its own export, so a Worker imports its entry by name and bundles that entry, not the registry. `./sites` serves the values alone (`sites-values.mjs`), with no `reason` and no `deviations`; the deviations, the only reasons anything prints, are `sites-deviations.mjs`, which only the check imports and joins back by id, so a Worker that runs the check bundles each value once and one that does not bundles none of the prose. The other reasons are for whoever reads `sites.mjs`. Both files are written from it by `node update-sites-values.mjs` (the registry test fails while they differ):

```js
import { mySite } from "@dustinedwards/site-runtime/sites"; // the site's own entry, by its export name
const SECURITY_HEADERS = buildSecurityHeaders({ site: mySite }); // the standard with the site's declared deviations
checkSecurityHeaders(response.headers, { site: "my-site" }); // graded against exactly that, opt-ins included
```

A deviation an audit marked as a gap is left out of the registry on purpose, so the check fails it until the site is
fixed: dustinedwards.info's nine-feature Permissions-Policy and one-year HSTS, germomics' Permissions-Policy allowances and
wildcard script hosts, and `Cross-Origin-Resource-Policy: cross-origin` on every response. `overrides` still works for a
site that has not moved to its entry; `site` and `overrides` together are refused. COEP is in each entry, not the standard.

**CORP per response kind.** `headersFile(set, { charset: true })` writes it for static files, so a site needs no rule of
its own. `corpFor(contentType)` (`./headers`) is `cross-origin` for public media other origins load (an
image, a font, a stylesheet or script, an RSS, Atom or JSON feed) and `same-origin` for everything else, so a site marks
those responses and not every response. A stylesheet must be `cross-origin` for a sandboxed frame (an opaque origin,
such as Carrel's preview) to load it. The check accepts `cross-origin` on those kinds only.

## Post embeds

`./embeds` is the security side of Prelum's `::embed`: `EMBED_FRAME_SOURCES`, the players' origins (YouTube's no-cookie
host, TikTok, Spotify, SoundCloud, Apple Podcasts, Amazon Music on amazon.com, Google Maps, X, Bluesky and
Instagram, Dustin's list of 2026-10-31), and `EMBED_FEATURES`, what a player's iframe asks for (autoplay,
encrypted-media, fullscreen, picture-in-picture). A site whose posts embed them declares the `embeds` opt-in in its entry:

- `buildSecurityHeaders({ site })` allows the four features for the page and the players' origins (`permissionsAllowingEmbeds`),
  where OSHP denies them. Each player's iframe `allow` picks from that set (MDN, W3C Permissions Policy), so the header is
  a second lock behind `frame-src`. It stays under Cloudflare's 2,000-character `_headers` line because Amazon Music is
  `music.amazon.com` only, ten origins in all.
- `buildContentSecurityPolicy({ embeds: true })` adds the players to `frame-src`; a static site's page policy does it
  from the entry. The check holds a site that declares `embeds` to every player in its frame-src (C16).
- No player sends Cross-Origin-Embedder-Policy, so an enforced COEP refuses each one: an entry with `embeds` and an
  enforced `coep` is refused, and it keeps `coep` Report-Only.

Prelum's test holds that every player its renderer builds is on this list, so a new service is added here first.

```js
const csp = buildContentSecurityPolicy({ ...mySitePolicy, embeds: true }); // frame-src 'self' + the players
```

## The policy, from a list of what the site loads

```js
const { name, value } = buildContentSecurityPolicy({
  sources: { img: ["data:"], media: ["https://media.example.com"] },
  scriptHashes: [await scriptHash(inlineLoaderText)], // an edge-cached page: hashes, never a nonce
  nonce, // a page that is never shared-cached: generateNonce()
  styleAttributesInline: true, // style="" attributes, which a nonce cannot cover
  cloudflareWebAnalytics: true, // the beacon, once, here
  reportOnly: false, // true ships the policy as Content-Security-Policy-Report-Only
});
headers.set(name, value);
headers.set(
  "Reporting-Endpoints",
  reportingEndpoints(CSP_REPORT_GROUP, new URL(CSP_REPORT_PATH, url.origin)),
);
```

Every site reports to `CSP_REPORT_PATH` (`/csp-report`) under the group `CSP_REPORT_GROUP` (`csp-endpoint`): the
builder's `reportUri` and `reportTo` unless given (a page that reports to another host names the full URL), the group
COEP and Integrity-Policy report to, and what the check expects of a registry site (C14).

`reportingEndpoints(group, url)` writes the header that defines the `reportTo` group. The URL must be absolute and
[potentially trustworthy](https://w3c.github.io/webappsec-secure-contexts/#is-origin-trustworthy): https, or http on a loopback
host (`127.0.0.0/8`, `[::1]`, `localhost`, `*.localhost`), so a local dev server needs no special case. A browser skips any
other endpoint, and the group's reports then go nowhere, so the function refuses it.

The fixed parts are the same for every site: `default-src 'self'`, `object-src 'none'`, `base-uri 'none'`,
`form-action 'self'`, `frame-ancestors 'none'` (`framedBySameOrigin: true` makes it `'self'`, for a site that frames its own
pages, such as Capsomer's specimens; pair it with an `X-Frame-Options: sameorigin` override). Two make it stricter:
`denyUnlisted: true` writes `default-src 'none'`, so a kind the policy does not name (media, frames, workers, the manifest)
is refused rather than allowed from the site, and `noForms: true` writes `form-action 'none'`, for a site with no forms.
`formTargets` adds https origins to `form-action 'self'` for a form whose POST redirects off the site (Stripe Checkout,
Connect OAuth): browsers apply form-action to every redirect hop of a native submission, so `'self'` alone refuses one
made before hydration or with no JS. Each is one bare https origin (no wildcard, path or `http:`), and none goes with
`noForms`; declare the same list in the site's registry entry.
`baseUriSelf: true` writes `base-uri 'self'`, for a page that sets a same-origin `<base>` (Foxing's EPUB reader). Scripts are `'self'`, the
site's hashes or nonce, its listed hosts and, on request, the Cloudflare Web Analytics beacon. In every kind, a source of
`*` (or `https://*` and the like), a wildcard subdomain (`https://*.example.com`) or a bare network scheme (`https:`) is
refused, and so are `data:` and `blob:` where script runs; `broadSource(source, directive)` is that one rule, shared with
the check. `'unsafe-inline'` or `'unsafe-eval'` as a script source, in any case, is refused, and a policy always has both
report sinks: `reportUri` for browsers without the Reporting API and `reportTo` for the rest. `'unsafe-inline'` reaches script-src only through the named opt-in below. `extraDirectives` adds a
kind the builder leaves out (`worker-src`, `manifest-src`, `upgrade-insecure-requests`). One the builder writes is refused,
since a browser silently ignores a second directive of the same name: `default-src`, `script-src`, `style-src`, `font-src`,
`img-src`, `media-src`, `connect-src`, `frame-src`, the fixed ones and the sinks, and with them the `-elem` and `-attr`
variants of `script-src` and `style-src`, which would reopen scripts or styles past the nonce. Frames and media go in
`sources.frame` and `sources.media`; without them, `default-src` covers the site's own.

**Strict dynamic.** `strictDynamic: true` puts `'strict-dynamic'` on script-src, so the scripts the nonce or hashes trust may
load others (a bundler's route chunks) without listing them. A browser then ignores `'self'` and every host source, so the
builder refuses it without a nonce or script hashes (nothing would run) and beside `cloudflareWebAnalytics: true` (the edge
injects the beacon with no nonce, so it would be blocked). `'strict-dynamic'` as a raw script source is refused: the option
is the one way to write it.

**The beacon.** Cloudflare's edge injects `/beacon.min.js/v31...` into a proxied site's pages, so the script source is the
host with a path prefix, not the bare file: `https://static.cloudflareinsights.com/beacon.min.js` and the same followed by `/`
(`CLOUDFLARE_WEB_ANALYTICS.script`). It reports to the site's own `/cdn-cgi/rum`, so `connect-src` always carries `'self'`.
The file is named and not hashed because its `integrity` changes whenever Cloudflare ships a new beacon.

**The beacon, manual setup.** A site Cloudflare does not proxy (a workers.dev address) gets no injection, so its page
carries the tag itself and `cloudflareWebAnalytics: "manual"` opens the policy for it (Cloudflare's Web Analytics docs,
"Sites not proxied through Cloudflare" and the FAQ's CSP entry): `script-src` names the bare
`https://static.cloudflareinsights.com/beacon.min.js` and `connect-src` adds `https://cloudflareinsights.com`, since a
manual beacon reports there and not to `/cdn-cgi/rum`. `cloudflareBeaconAttributes(token)` returns the tag's attributes
(`type="module"`, `defer`, `src`, `data-cf-beacon='{"token":...}'`) for the page to spread onto its `<script>`; the token
is the public site tag. A registry entry declares it as `cloudflareWebAnalytics: { value: "manual" }` and the check grades
C15 against the manual sources. Unlike the automatic beacon it is compatible with `strictDynamic`, since the page controls
the tag and can give it the nonce.

**Nonce or hash.** A response that is never shared-cached may carry a per-request nonce (`generateNonce`).
An edge-cached response must not send its stored nonce again: every reader would share one for the cache lifetime. Either
its inline scripts are trusted by hash (`scriptHash`), or it keeps the nonce and `renewNonce(response)` gives every response
a fresh one, in the policy header and in every `nonce="…"` attribute that carried the rendered one (an element injected
without it gains none). Call it on every response the cache answers. It swaps the value in the byte stream rather than
re-serializing tags, so a stored page and a fresh render differ by their nonce alone; Foxing's edge cache works this way.

**Trusted Types and staged rollout.** `trustedTypes: true` writes `require-trusted-types-for 'script'`; a list of names adds
`trusted-types <names>`. Ship it Report-Only first: `buildStagedPolicy(site, { trustedTypes: ["default"] })` returns the
site's own policy with the staged part added as `Content-Security-Policy-Report-Only`, sent beside the enforced one until
the reports are quiet, when the staged part moves into the enforced policy.

**Integrity-Policy.** `integrityPolicy({ endpoint, reportOnly })` (also on the root export) returns `Integrity-Policy` (or `-Report-Only`) with
`blocked-destinations=(script)` and `endpoints=(<group>)` (`csp-endpoint` unless given), so a script without an `integrity`
attribute, or fetched no-cors, is refused. Every bundle, dynamically imported chunks included, needs build-time integrity
first, so start Report-Only. A site declares `integrityPolicy` in its entry and `buildSecurityHeaders` writes the header.
React Router writes the integrity with `subResourceIntegrity: true` in `react-router.config.ts` (stable in 8.5): an
import map with every chunk's hash and `integrity` on each modulepreload. The import map is an inline `<script>` that
carries the page's nonce, so `renewNonce` renews it with the rest; a page trusted by hashes instead needs the import map's
hash. A static build writing its own tags gives each `integrity` from `integrityHash(bytes)` (sha384) and `crossorigin`,
which a classic script needs, since Integrity-Policy refuses a no-cors script whatever its integrity. A Vite build (Capsomer's site, the Capsid
Portal) writes neither: `subresourceIntegrity()` (`./sri`) is the plugin that gives every `<script src>` and
modulepreload the build wrote for its own files their sha384 and `crossorigin` once the build is written, and
`writeIntegrity(dir, { base })` the same pass over any built folder (the Capsid explorer's). A module script's static
imports, transitively, get a modulepreload with their integrity when the page has none for them, since an import map
would be an inline script. A module loaded with `import()` gets no integrity from either (only an import map gives it
one), so it shows in the reports before enforcing. The live check warns
on any off-site script or stylesheet the home page loads without `integrity` (S1).

**Inline scripts, the last resort.** `inlineScripts: "unsafe-inline"` puts `'unsafe-inline'` on script-src. Use it only when
neither a nonce (with `renewNonce` on a cached page) nor hashes can work. A nonce is preferred, then hashes. The builder refuses
it beside a nonce or script hashes, because a browser then ignores `'unsafe-inline'` and the page's inline scripts stop
running. The check fails such a policy unless the site's registry entry declares the same opt-in, which accepts it on script-src
alone. Inline `<style>` elements, when a site has them
and no nonce, are a style source like any other: `sources: { style: ["'unsafe-inline'"] }`. A page with a nonce whose
styles must stay inline (a browser ignores `'unsafe-inline'` beside a nonce) passes `nonceStyles: false`, which keeps the
nonce on script-src only.

A policy for one kind of document rather than a page (a sandboxed image route, an SVG opened on its own, a preview, an OAuth
consent page) is written with `buildPolicy`; the page builder does not take options for those.

## The report sink

Every policy needs both sinks, and every site receives its reports with the same function (`./csp-report`), not its own,
at `/csp-report`. It keeps the three kinds a site's headers ask for: CSP violations, Integrity-Policy's
`integrity-violation` and COEP's `coep`; other Reporting API types (deprecation, intervention) are dropped. A Trusted
Types violation's line also names the sink (`sink`, such as `Element innerHTML`: the sample's part before `|`; its text,
which can be the page's own words, is never logged) and the `column`, so a one-line bundle still names the place.

It also takes the page's own INP report. `reportInp()` from `./vitals-client`, called once in the site's client entry,
measures the slowest interaction with web-vitals' attribution build and sends it with `navigator.sendBeacon` to
`/csp-report` as a `web-vital` entry: the value and rating, the three subparts (input delay, processing, presentation
delay), the longest script the Long Animation Frames API saw (address, function, invoker) and the style and layout time
(web.dev, "Find slow interactions in the field"; Chrome's Modern Web Guidance, `identify-inp-causes`). The receiver logs
it as `web_vital`, every number rounded to the millisecond, the page and script cut to origin and path, and the target a
CSS selector of the site's own markup. It goes to the site's own origin (`connect-src 'self'`), never to a third party.

A site starts it with `startPage()` (`./page-client`, below), not by calling `reportInp` itself. `startPage()` loads it as its own chunk once the page has loaded (web-vitals reads buffered entries, and its README asks for it to be deferred), so it stays out of every page's first download.

### Trusted Types: the default policy

Every site enforces `require-trusted-types-for 'script'` (W3C Trusted Types; web.dev, "Prevent DOM-based cross-site
scripting vulnerabilities with Trusted Types"). Our own code never hands a sink a plain string: markup goes through a
named policy (Capsomer's `markup()` and `trustedHtml()`, Enarratio's parser, the Turnstile loader in `./turnstile`) or is
built as DOM. `installTrustedTypes()` from `./trusted-types`, called first in the client entry, makes the page's
`default` policy, the narrow gate for what a library does that we cannot change:

- HTML: `<script></script>` passes as written (React 19 makes a client-rendered script element that way), and so
  does a string with no `<`, which can make only text (React Router's JSON-LD on a client navigation). Anything else is escaped, so it shows as text and runs nothing, and is sent to `/csp-report` once per sink and
  script as a `trusted-types-default-policy` report, so the place can be fixed.
- Script URLs: same-origin only. Script text (eval, `new Function`, a script's text): always refused. The browser
  reports both itself.
- Whole-document parses (DOMParser's `parseFromString`): escaped like other HTML, unless the page holds
  `allowDocumentParsing()`. A parsed document is inert (its scripts never run and it loads nothing), so a page whose
  library must parse markup it fetched, such as Foxing's EPUB reader building each chapter's frame, holds it while that
  library runs and calls the function it returned to let go.
- A same-origin frame the page builds (blob: or about:blank) inherits the page's Content-Security-Policy but not its
  policies: `installTrustedTypes({ target: frame.contentWindow })` gives it the same default policy. `allowHtml`, a
  check matching a library's exact markup, lets that one string through where the site cannot change the library.

The policy names a site's `trusted-types` directive lists are `TRUSTED_TYPES_NAMES` (`default`, `capsomer`,
`enarratio`, `turnstile`), plus `dompurify` where a site sanitizes untrusted HTML with DOMPurify's
`RETURN_TRUSTED_TYPE`.

A client entry does not call it, or `reportInp`, by itself: `startPage()` from `./page-client` is the first line of
every client entry (a React Router `entry.client`, a plain site script, each island) and does both. It also sets Zod's
`jitless` flag (the config `z.config()` writes), so a site's client Zod never probes `new Function`, which every site's
policy refuses and reports. Zod makes the probe when a schema is created, so a module that builds a schema at load and
can run before `startPage()` (an island chunk) imports `@dustinedwards/site-runtime/zod-jitless` first; the import
sets the same flag. A page with several
entries calls it in each; only the first does anything.

```js
import { startPage } from "@dustinedwards/site-runtime/page-client";
startPage();
```

```js
import { receiveCspReport } from "@dustinedwards/site-runtime/csp-report";
if (url.pathname === "/csp-report")
  return receiveCspReport(request, { headers: SECURITY_HEADERS, allow: (r) => myLimiter(r) });
```

A POST always gets 204 (an error status makes browsers send the report again). The body is read to 16 KB and no further;
at most 10 reports are logged, one JSON line each (`event` is the report's type; `directive` the CSP directive,
`blocked-destinations` or the COEP check), with every URL cut to its origin and path, and no address, user agent or cookie. `allow` is the site's rate limiter, asked before the body is read; `allowOrigin` names the one origin
that may report from another host (the CORS preflight). Nothing is stored.

A violation whose blocked URL or source file is an extension's or the browser's own (`chrome-extension:`, `moz-extension:`,
`safari-extension:`, `safari-web-extension:`, `ms-browser-extension:`, `resource:`, `file:`, `jar:`, `about:`) is dropped:
the site can do nothing about it ([Dropbox](https://dropbox.tech/security/on-csp-reporting-and-filtering)). The first time an
isolate sees a (directive, blocked origin) pair it logs `csp_new_blocked` as a warning, the event a log alert watches for a
newly blocked host.

Pass `allow`. A receiver without it still works, since Capsomer calls it that way today and refusing would end its reports
in silence, but it logs `csp_report_unlimited` once per isolate as a warning, so the gap shows in the site's logs.

## A request body, read to a ceiling

`./body` reads a body to a byte ceiling, counting the chunks as they arrive. Content-Length can be missing or wrong,
and `request.text()` holds the whole body before any check runs, so neither is a cap.

```js
import { readCapped } from "@dustinedwards/site-runtime/body";
const text = await readCapped(request, 64 * 1024);
if (text === null) return new Response("too large", { status: 413 });
```

`null` means over the ceiling (never a truncated body); "" means no body; a stream that fails mid-read throws.
`readCappedBytes` returns the bytes instead. The report sink above reads with it.

`requireJson(request)` is `null` for an `application/json` (or `+json`) body and otherwise a 415, `no-store`, so a JSON
route never parses a form a cross-site page could post without a preflight.

`readMultipart(request, max)` reads a multipart/form-data upload one part at a time as it arrives, so a large file goes on
to R2 without the whole body in memory (`readForm` and `request.formData()` buffer it). Each part is `{ name, filename,
type, chunks() }`; read a part's `chunks()` before asking for the next, and what is left unread is skipped. Over `max`
in all it throws the 413; a body that is not multipart or does not parse throws a 400. `partText(part, max?)` reads a
text field (64 KiB by default). `multipartBoundary(contentType)` is the boundary or null.

## HTML escaping

`./html` is the one `escapeHtml`, and its reading counterparts: `unescapeHtml(text)` (decimal, hex and the named references mail and CMS markup carry: the markup five, Latin-1, typographic quotes, dashes, spaces and arrows, case-sensitive, in one pass), `htmlAttributes(tagText)` (a tag's attributes by lowercased name, values unescaped, the first of a repeated name winning) and `sitemapLocs(xml)` (the `<loc>` addresses of a sitemap or index).

```js
import { escapeHtml } from "@dustinedwards/site-runtime/html";
const html = `<a title="${escapeHtml(title)}">${escapeHtml(label)}</a>`;
```

It replaces `& < > " '` with `&amp; &lt; &gt; &quot; &#39;` and nothing else, so its output is safe as element content and
inside a single- or double-quoted attribute. A non-string is passed through `String()` first, as a template literal would.
It is not an encoder for unquoted attributes, `javascript:` URLs, or the inside of `<script>` and `<style>`.

## AI-written prose and the author's voice

`./prose` is for every app that has a model write text a person will read (Carrel's drafts, Foxhound's emails). It flags;
the caller decides what a flag means.

```js
import {
  checkProse,
  profileOf,
  nearestPassages,
  distanceFrom,
  thresholdFor,
  copiedRuns,
  WRITING_RULES,
} from "@dustinedwards/site-runtime/prose";

const issues = checkProse(body, { phrases: authorList, allow, dashes: "flag", firstLine, model });
const profile = profileOf(publishedPosts); // null under ~900 words
const examples = profile ? nearestPassages(profile, publishedPosts, 5) : [];
const unlike = profile && (distanceFrom(profile, draft)?.distance ?? 0) > thresholdFor(profile);
const copied = copiedRuns(draft, examples); // runs of 8+ words lifted from the excerpts
```

- `checkProse` flags `TELLS` (phrases current models still write, each with what to do instead) and `OUT_OF_PLACE`
  (their blurb and email words), the caller's own `phrases`, the "not X, it's Y" construction across two sentences, a
  paragraph closing on a list of three and each dash on its line (an unspaced en dash is a range and passes). Each issue
  has `check`, `message`, `excerpt`, `line`, `severity` and `sign`, the section of Wikipedia's "Signs of AI writing" it
  falls under (`SIGNS`). `allow` takes a word back out of every list.
- `PATTERNS` are errors whoever wrote the rest, so they are high: a refusal or knowledge-cutoff note, an unfilled blank
  (`[Your Name]`, `2025-XX-XX`) and chatbot markup (`oaicite`, `utm_source=chatgpt.com`). Code is skipped. `slopScan`
  reports them as `filler`.
- The lists hold only what current Claude models were seen to write, with no style rules, on 2026-10-25: blurbs, bios,
  a companion's replies, UI copy, newsletters, failed-payment and win-back emails, a dispute statement and dashboard
  summaries (Capsid `foxing/ai-writing-tells.md`). The older lists ("delve", "tapestry", "I hope this email finds you
  well") and the avoid-ai-writing engine are gone: those models no longer write them, and a list that flags nothing a
  model writes only flags people. Re-run the sample when the models change.
- `profileOf`, `distanceFrom`, `describeFeature` and `VOICE_THRESHOLD` measure a text against the author's own passages in
  the manner of Burrows' Delta: sentence length, punctuation, contractions and 48 function words. `thresholdFor` widens
  `VOICE_THRESHOLD` to the author's own spread, so an author whose posts vary a lot is not flagged for being themselves.
- `copiedRuns` finds a draft's word runs copied from the examples: the model should borrow the voice, not the facts.
- `nearestPassages` picks one excerpt per post, the passages that read most like the author's usual style. Those, `WRITING_RULES` and the
  author's own guide are what a model reads before it writes: real examples copy a voice better than a description of it
  (Wang et al., Findings of EMNLP 2025).

`slopScan(draft, excerpts, { firstLine, sources })` is the scan after a draft. It measures the
author's sentence lengths from their own excerpts (`sentenceSpread`: 10th percentile, median, 90th, longest) and returns
at most twelve findings, each `{ kind, excerpt, line, say }`, plus one `instruction` a session can apply in place:

- `length`: a sentence eight or more words past the author's long ones and past their longest; four or more sentences in
  a row within two words of each other, when the author's own run at least ten words apart (a run of fragments at or
  under their short length is a device and passes);
- `filler`: a phrase in `TELLS`, with what to do instead;
- `word`: an `OUT_OF_PLACE` word, flagged only when the excerpts never use it;
- `shape`: a joiner dash, "not X, it's Y" and "a gift, not a waste", a paragraph ending on three padded words, a paragraph
  ending on a stinger of two to five words, a sentence opened with "So", "And" or "But", a bold lead-in ("**You can't skim
  out loud.**"), and a question put to the reader, each only when the excerpts do not write that way themselves (a dash
  between numbers is a range); and, in every draft whatever the excerpts do, a first sentence that is a definition, a last
  sentence that sums up ("This is one reason that") or asks the reader something ("Want to look at it together?"), and the
  passive voice;
- `detail`: a paragraph of 25 words or more with under half the specifics (numbers, names, places) of the excerpts'
  plainer paragraphs (their 10th percentile); DNA, RNA, PCR and the like are kinds of thing, not specifics;
- `source`: with `sources` (the text of the papers and pages the draft drew on), each sentence holding a name or number
  found in neither the sources nor the excerpts, since a claim nobody can check is the one a reader cannot trust; with
  `sources` empty, one finding asking for them. Without `sources` the check is off.

Pass every passage of the author's own writing as `excerpts` when there is more than a model reads: the measures are
steadier on more of it, and a long sentence of theirs that the chosen excerpts leave out is still theirs.

`voiceExcerpts(passages, count)` picks the excerpts a model writes from: one per passage, one holding a long sentence of
the author's and one a short one, the rest the newest. The excerpts nearest the average show a model one length.

Nothing here scores text against an AI detector or aims to pass one.

## The /health response

`./health` is the uptime probe's answer, in the IETF health check draft's shape (draft-inadarei-api-health-check-06,
`application/health+json`): `healthResponse({ ping, backup, sha, checks, backupTtlMs, checkTimeoutMs, now })`, every
field optional, with `{ status, ok, alerts, db, backup, sha, time, checks: [{ name, status, detail, alert }] }`,
`no-store` and `noindex`.

```js
import { deployedSha, healthResponse, r2Check } from "@dustinedwards/site-runtime/health";
import { cronCheck } from "@dustinedwards/site-runtime/cron";
return healthResponse({
  ping: () => env.DB.prepare("SELECT 1").first(),
  backup: () => backupHealth(env.BACKUPS),
  sha: deployedSha(env),
  checks: [
    r2Check("media", env.MEDIA),
    cronCheck(env.DB),
    { name: "drift", level: "warn", run: contentDrift },
  ],
});
```

- `siteHealthResponse(env, { backup, checks, jobs })` is that call for a site with a D1 `env.DB`: `ping` on it, `sha` from
  DEPLOY_SHA, your `checks`, then the cron check over `jobs` since the deploy. `jobs` may be a function (sync or async)
  for jobs your database can switch off.
- A check is `{ name, level, alert, run }`, `level` "fail" by default or "warn". It fails when `run` throws, rejects, resolves
  `false` or resolves `{ ok: false, detail }`, or does not answer within `checkTimeoutMs` (3000 by default), so /health
  never hangs on a binding. A thrown error's text is the detail, scrubbed by `./log` and cut to 200 characters; a failed
  "fail" check is logged as `health_check_failed`.
- `ping` is check `db` (level fail) and the body's `db: "up" | "down"`; a site with no database leaves it out. The
  backup is check `backup` (level warn), failed when its status carries a `warning`.
- `status` is fail when a fail check failed, else warn when a warn check failed, else pass. 503 only for fail: a stale
  backup, a stopped cron or content drift is warn and 200, because the site is up. `ok` is `status !== "fail"`, so a
  keyword monitor on `"ok":true` pages only when the site is down; a warning is in `status` and the checks.
- An alert (`alert: true` on the check) is a failure someone must hear of now while the site is up. It keeps its
  level, warn, so the response stays 200 and `ok` true and devkit's worker-deploy, which rolls back when /health is not
  ok, never rolls a deploy back for it; its result carries `alert: true`, `alerts` names it, and it is logged as
  `health_alert`. A watcher (Capsid's) keys on `alerts` to raise a finding and mail a person.
- `r2Check(name, bucket)` and `kvCheck(name, kv)` are the binding checks: a `head` or `get` of a fixed key, where no
  object is fine and a throw fails. `purgeCheck(kv)` is the "cache-purge" warn check: a failed cache purge (kept in KV by
  `withPurgePages`'s `kv` option, see Purging) shows until a later purge succeeds; its detail names only the time.
- `aiOutcomeCheck(feature, kv)` is the `ai-<feature>` warn check, fed by `recordAiOutcome(kv, feature, result)` after each
  real call (a `./anthropic` `onResult` record, or `{ ok, kind }` from any other model). A feature that fails every
  call (a spend cap, a revoked key, a removed model) shows here while its bindings, which `aiCheck` proves, still look
  fine. A failure is kept for a day or until a call succeeds; the detail names the kind and time, never the
  provider's message. It runs no model.
- `imagesCheck(name, env.IMAGES)` asks the Images binding for `info` on a 1 x 1 GIF (it reads the header and
  transforms nothing). `durableObjectCheck(name, env.ROOM)` proves the namespace is bound and mints an id with
  `idFromName`; it sends no request, which would wake an object and bill it. `queueCheck(name, env.QUEUE)`,
  `emailCheck(name, env.SEND_EMAIL)` and `aiCheck(name, env.AI)` prove the binding is there and send or run nothing (a probe
  message would reach the consumer, a probe mail would reach a person, and every AI call is billed); name the Send Email
  check `email` and devkit-ops-audit (H5) counts the binding as probed. All five are level warn; spread one with `level: "fail"` to make it take the site down.
- `authSpikeCheck(env.DB, { windowMinutes: 60, failures: 50, mails: 50 })` is the sign-in spike alert (F3), level
  warn and an alert: it fails when failed sign-ins (`authn_login_fail`) or sign-in mails (`authn_token_created`) in the
  window pass their ceiling, read from `./sign-in`'s `auth_events` table (`eventsDb`), with the counts as its detail.
  /health names it in `alerts`, and the watcher mails on it.
- `sha` is the deployed commit, when the site knows it. The backup read is held per isolate for `backupTtlMs` (five
  minutes by default; 0 reads every time), because listing the R2 bucket is a billed Class A operation and the route is
  public.

### The health tile and the change mail

`./health-snapshot` keeps /health's verdict in KV for a page to show without running the checks. The site's scheduled
job calls `storeHealthSnapshot({ kv, answer })` and is the only writer, so the snapshot's age is that job's liveness.
`readHealthTile({ kv })` answers fresh, stale (after three intervals), missing or unreadable.

`./health-alert` mails a person once when a check changes state: `notifyOnChange({ db, results, send, site })` compares
the results with D1 `health_state` (`HEALTH_STATE_SQL`), mails when a check flipped (a new one only when failing), and
records the new states only after the mail went, so a failed mail is tried again.

## Responsive images

`./image` is a site's images end to end: the attributes a page writes and the route that serves each size from the one
original in R2 through the Images binding. One `defineImages` call names each way the site shows images, so the page
never asks for a size the route would refuse:

```js
import { defineImages, originalKey, pictureHtml } from "@dustinedwards/site-runtime/image";

export const images = defineImages({
  uses: {
    content: { layout: "constrained", width: 704 }, // the prose column
    cover: { layout: "full-width", ratio: "16x9" }, // cut around the file's focal point
    tile: { layout: "fixed", width: 160, ratio: "1x1" },
  },
});

// The page: srcset, sizes, width, height, and AVIF then WebP sources for a <picture>.
const attrs = images.attributes(
  { src: "/media/photo.jpg", width: 2400, height: 1600, focus: "0.4x0.3" },
  "content",
);
const html = pictureHtml(attrs, { alt: "The lab bench", priority: true }, escapeHtml);

// The route, /media/*: the original, or one size for ?w=.
return images.serve(request, {
  read: (key) => env.MEDIA.get(key),
  images: env.IMAGES,
  cache: caches.default,
  within: "uploads/",
});
```

`serve` is the whole route around `respond`, the same on every site: GET and HEAD only (405), the key from the path after
`prefix` ("/media/" by default; a size URL's suffix cut by `originalKey`, `keyPrefix` put before it for a site that
stores under a folder the address leaves out), 404 unless every segment is safe and the key starts with `within`
(`mediaKey`), the file read with `read(key)` and reread for a transform, and every answer, refusals too, under
UPLOAD_HEADERS. `read` picks the bucket, so a site with several (covers and journal pictures, brand photos from ASSETS)
routes by key there; `assetsObject(env.ASSETS, key)` reads a file the Worker's static assets hold (bsw's brand photos). `cacheControl` is a string or a function of `{ request, url, key, object }` (async, for a version
checked against a database row); the default, `versionedCache()`, is `IMMUTABLE_CACHE` for an address with `v` and a
day for one without (an address a person copied), so a replaced file shows through within a day. A site that needs
`respond` alone still has it.

`keyOfAddress(address, { origins, prefix, keyPrefix, within })` reads the stored key back out of an address a page
holds (`/media/<key>` or the site's own absolute URL to it, a size's suffix and the query cut, segments decoded, checked
as `mediaKey`), and `keysAtAddresses(text, options)` collects every key a markdown, HTML or JSON text names that way:
the media library's "used by" and a renderer's `keyOf` both read keys this way, so they agree with the route.

The widths and the three layouts are Astro's (MIT, credited in `image.mjs`): `constrained` offers the use's width, twice
it and every screen width between (`SCREEN_WIDTHS`), `fixed` offers 1x and 2x, `full-width` every screen width, and none is
ever wider than the original. `sizes` follows the layout.

`breakpoints` replaces `SCREEN_WIDTHS` for every use. A site moving here with widths already in pages, feeds or caches
passes them, so those URLs stay inside the closed set: dustinedwards.info's `?w=1024` links keep working with
`breakpoints: [640, 1024, 1408]` (its 704 content use then serves 640, 704, 1024 and 1408). A width dropped from the set
is a `400` for every page that still links it.

Every set is closed. The binding bills each unique source and parameter set once a month (5,000 free, then $0.50 per
1,000), so a width, format, crop or focal point outside the site's own set is a `400`, never a transform. Format and
quality are not counted, so the AVIF and WebP of one size bill once. The format is in the URL (`f=avif`), never read from
`Accept`, because the edge cache is keyed by URL alone. A crop's URL carries the file's focal point (`fp=`, from the R2
object's `focus` custom metadata), and the route refuses one that is not the file's own, so a moved focal point is a new
URL rather than a stale crop. The edge cache key also carries the original's etag, so a file replaced under the same key (site-api's `PUT
/media/:id/file`) is a new key for every size and nothing cached from the old bytes is served again.

A browser holding a size under `immutable` keeps it for a year, so the page's URL must change too. A `StoredImage`'s
`version` (the media row's `sha256`, or its updated time) goes into every size URL as `v=` (`imageVersion` gives the
form: a hash's first 12 characters, a time in base 36), so a replaced, turned or cropped file is a new URL everywhere
it is shown. `images.url(src, { version })` with no width is the original's versioned link. `v` is checked for shape
and left out of the edge cache key, so it mints no transform, and an old version's URL keeps answering with the
current picture. Each size URL ends in its format's extension (`/media/photo.jpg.webp?w=640`, `.avif` for AVIF), so a
saved or indexed size is never a WebP named .jpg; the route reads the format from it, and `originalKey(key, request)`
gives back the stored key (`photo.jpg`). A URL from before (`photo.jpg?w=640&f=avif`) still answers, from the same edge
cache entry as its suffixed twin. Every file the route serves sends `Cross-Origin-Resource-Policy: cross-origin` when
it is a picture (`corpFor`), so a link preview or a feed reader on another origin can show it. Quality 85 is always passed; without it the binding writes lossless WebP, larger than the
original. An SVG is only ever served as an attachment. Without the binding (a checkout with no `images` in its
`wrangler.jsonc`) the route serves the original and says so in `x-image`; a failed transform serves the original for five
minutes and logs `image-transform-failed`.

A page that renders JSX takes the same picture as props: `pictureProps(attrs, { alt, priority, className, focus })` returns
`{ sources: [{ type, srcSet, sizes, media }], img: { src, srcSet, sizes, width, height, alt, className, loading,
fetchPriority, decoding, style } }`, plain objects with no React import, and `pictureHtml` is those props written out, so the
two never differ. An unset prop is `undefined`, which JSX leaves out; with no `sources` the page writes the `<img>`
alone (germomics' `Picture` falling back to the original). `focus`, the file's focal point, sets `img.style`'s
`objectPosition` (`object-position` in `pictureHtml`), so a box that crops the picture with object-fit: cover keeps its
subject; `focalPosition(focus)` is the same value alone ("37.5% 60%", undefined for no focal point). A site adds its own
props beside them:

```jsx
const { sources, img } = pictureProps(images.attributes(photo, "content"), {
  alt: photo.alt,
  focus: photo.focus,
});
<picture>
  {sources.map((s) => (
    <source key={s.type + (s.media ?? "")} {...s} />
  ))}
  <img {...img} />
</picture>;
```

The stored placeholder shows while the picture loads. Pass the media row's `placeholder` and `color` (site-api's
upload makes both) in the `StoredImage`, and `attributes` gives a `background`: the blurred placeholder over the main
color, at the focal point, covering the box. `pictureProps` puts it in `img.style`, `pictureHtml` in a `style`
attribute. The loaded picture paints over it, so it is gone once loaded with no script and no shift. Only a JPEG,
WebP or AVIF gets one: a PNG or GIF is often clear in places, where the placeholder would stay visible. A value
outside site-api's contract is dropped. The page's CSP needs `styleAttributesInline` and `data:` in `img`.

The page's largest image is preloaded as the set it shows, not one file: `preloads([imagePreload(attrs)])` names the
AVIF source's `imagesrcset`, `imagesizes` and `type`, and `fetchpriority=high`, in the `<link>` and the Early Hints
header alike.

`shareImages: true` adds the share crop and the Article image set to the closed sets: `images.shareImage(photo)` is
`{ url, width: 1200, height: 630, type: "image/jpeg" }`, cut 1.91:1 around the focal point (the og:image and
twitter:image, with og:image:type from `type`), and `images.articleImages(photo)` is the 16:9, 4:3 and 1:1 set at 1200
wide (WebP) for Article or BlogPosting `image`. Both are sizes of the stored original through the binding, so they add
nothing to a Worker's bundle; a page with no picture uses a `./share-card`. Null and `[]` for an image with no known
size or that is not a raster.

A GIF stays animated. The binding keeps every frame unless `output()` is given `anim: false`, and writes them as
animated WebP; Cloudflare's formats list (Images, Limits) gives animation for WebP and GIF output and not for AVIF, so a
GIF is offered no animated AVIF. For WCAG 2.2.2 and Lighthouse's "use video formats for animated content", a GIF's
`sources` lead with its first frame under `media="(prefers-reduced-motion: reduce)"` (AVIF then WebP, `still=1` in the
URL, which the route writes with `anim: false`), then the animated WebP. `still=1` is in the closed set for a GIF only:
it is a second billed transform of each size, so the route refuses it, and any other value, for every other file. An
animation over 50 megapixels in all its frames is served by Cloudflare untransformed. A long animation is still better
as a `<video>`.

`editImage(images, input, { rotate, flip, maxEdge, format, quality })` is the one edit a site writes back: a turn (`rotate`
90, 180 or 270, clockwise), a mirror (`flip` `"h"`, `"v"` or `"hv"`, which Cloudflare applies before the turn), or a
shrink (`maxEdge`, the longest edge, never enlarged), encoded as `format` at quality 85 unless said; a `format` alone
re-encodes the picture as it is (site-api's upload turning HEIC into JPEG). `input` is a stream or bytes; the answer is
the binding's `Response`. It is for writes a person asked for (an editor's turn, an upload shrunk or converted before it
is stored, a small copy shown to a model), each a billed transform; serving sizes stays with `respond` and its closed
sets. A bad option throws before the binding is called.

```js
const turned = await editImage(env.IMAGES, object.body, {
  rotate: 90,
  format: "image/jpeg",
  quality: 92,
});
const shrunk = await editImage(env.IMAGES, bytes, { maxEdge: 4096, format: "image/webp" });
const jpeg = await editImage(env.IMAGES, heicBytes, { format: "image/jpeg" });
```

## Link prefetch

`./prefetch` starts loading the next page while the reader's pointer rests on its link, as Astro's `prefetch` does,
with no script: Chrome and Edge read speculation rules from a file the `Speculation-Rules` header names, and other
browsers ignore it. The header needs no CSP allowance (an inline rule set would need one on every page).

```js
import {
  SPECULATION_RULES_HEADER,
  SPECULATION_RULES_PATH,
  speculationRulesResponse,
} from "@dustinedwards/site-runtime/prefetch";

if (url.pathname === SPECULATION_RULES_PATH)
  return speculationRulesResponse({ exclude: ["/drafts"] }, request);
// On every HTML response, beside the security headers:
headers.set(SPECULATION_RULES_HEADER.name, SPECULATION_RULES_HEADER.value);
```

The rules cover same-origin links except `NEVER_PREFETCH` (`/admin`, `/api`, `/auth`, `/logout`, `/sign-out`,
`/cdn-cgi`), the site's own `exclude` prefixes, links to files (`FILE_EXTENSIONS`: feeds, data, documents, archives
and media such as `.md`, `.xml`, `.json`, `.txt`, `.rss`, `.pdf`, `.zip` and `.png`, lower case only), links with a query
string (`excludeQueries: false` lets them through), downloads, links with a `target`, `rel=nofollow` and anything inside
`data-no-prefetch`. A prefetch is a real GET, so a link that acts on a GET must be excluded. `eagerness` is `moderate` by
default; `prerender: true` also prerenders on press, off by default because a prerendered page runs its scripts and
analytics before the reader arrives. Checked in Playwright's Chromium under a strict CSP (2026-10-29): a page link is
prefetched; `.md`, `.xml` and `?q=` links are not. The query rule is a URLPattern object naming the pathname and the
search; the glob spellings `/*?*` and `/*\?*` match every link, so excluding them stops all prefetch.

## Preloads and Early Hints

`./preload` takes a site's preloads once and gives both the React Router `links` entries and the `Link` response header
built from the same list. The header is what Cloudflare Early Hints reads: with the zone's Early Hints on (Speed >
Settings > Content Optimization), a 200, 301 or 302 response for a path with no extension (or .html, .htm, .php) that
carries `Link` with rel=preload or rel=preconnect is answered first with a 103 naming them, so the font or image starts
while the Worker still renders. The hints are cached per URI, ignoring the query, and may not be sent for a response
already in cache ([Cloudflare](https://developers.cloudflare.com/cache/advanced-configuration/early-hints/)).

```js
// app/preloads.ts, imported by root.tsx and workers/app.ts
import { preloads } from "@dustinedwards/site-runtime/preload";
import fontUrl from "./fonts/ui.woff2?url";

export const PRELOADS = preloads([{ href: fontUrl, as: "font", type: "font/woff2" }]);

// root.tsx
export const links: Route.LinksFunction = () => [/* the rest */, ...PRELOADS.links];
// workers/app.ts, in the Renderer: appended to HTML only, after any Link a route already sends.
return withPreloadHeader(page, PRELOADS.header, preloads(rootStylesheets(await serverBuild())).header);
```

`rootStylesheets(build)` is the root route's CSS in a React Router server build as preload entries, the stylesheet every
page blocks on. `pageStylesheets(build, routes)` adds the CSS of each route id in `routes` after the root's, each
href once: a layout every public page renders inside (germomics' `routes/_site`). `./worker`'s `stylesheetRoutes` option
passes those ids, so the Early Hints header and the stylesheets a Carrel preview draws with name the layout's CSS too. `withPreloadHeader(response, ...headers)` appends each non-empty value to an HTML response's `Link`.

A font is always fetched in anonymous CORS mode, so a font preload without `crossorigin` is a second request for the
same file. Every `as: "font"` entry gets `crossorigin=anonymous` (in the tag and the header) unless it names
`use-credentials`. `{ rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" }` adds a
preconnect. An href must be a path or an https URL, ASCII only (percent-encode the rest), with no `<`, `>` or `"`.
An image entry may carry `imageSrcSet`, `imageSizes` and `fetchPriority` (`imagePreload` in `./image` builds them).

## Edge page cache

`./edge-cache` stores a site's public pages at the edge through the Workers cache and drops them by tag when the site
writes: the scheme dustinedwards.info runs. A stored page is handed to every reader, so only a page that is the same
for all of them may be stored: its CSP trusts inline scripts by hash, not a per-request nonce, it sets no cookie and
it shows nothing signed in. Everything else stays `private, no-store`.

**No analytics on private pages.** Cloudflare's Web Analytics injects its beacon into every HTML page of a zone with
the automatic setup, and only public pages are counted. Every private page (admin pages, every signed-in page, the
sign-in, sign-up and mailed-link confirm pages, account pages, and any page drawn for one reader) exports `headers = () => PRIVATE_PAGE_HEADERS` (`private, no-store, no-transform`), most
simply once on the layout its routes sit under: Cloudflare changes nothing in a `no-transform` answer, so it injects no
beacon. It compresses nothing there either, so the gateway runs `compressUntransformed` on every answer: a
`no-transform` page (or data, script or SVG) with no Content-Encoding gets the coding its reader takes (br, else gzip,
from `request.cf.clientAcceptEncoding`, since Cloudflare rewrites the Accept-Encoding a Worker sees; `./http`
`acceptedEncoding`) and the runtime encodes the body. `settleCacheHeaders` keeps `no-transform` on a private route's
error page and on a render for a cookie. A Worker that is not `./worker` (Carrel, the Capsid Portal, the MCP consent
page) sets the same header and runs `compressUntransformed` itself. A child route that exports `headers` of its own
replaces its layout's, so it returns `PRIVATE_PAGE_HEADERS` too. The signed-in crawl (`./signed-in-crawl`) fails a page it reads
without `no-transform`, and the live sign-in check (`./sign-in-live`) fails a sign-in or confirm page without it.

```jsonc
// wrangler.jsonc: the gateway runs on every request; the Renderer's responses are stored. No `cross_version_cache`,
// so the Worker version stays in the key and every deploy starts cold.
"cache": { "enabled": true },
"exports": {
  "default": { "type": "worker", "cache": { "enabled": false } },
  "Renderer": { "type": "worker", "cache": { "enabled": true } }
}
```

```js
import { WorkerEntrypoint } from "cloudflare:workers";
import {
  cacheKey,
  forReader,
  forRenderer,
  publicPageHeaders,
  purgeTags,
  settleCacheHeaders,
} from "@dustinedwards/site-runtime/edge-cache";

// A public route: stored a day, served stale a week while it re-renders, tagged "pages", Vary: Cookie.
export const headers = () => publicPageHeaders();

export class Renderer extends WorkerEntrypoint {
  async fetch(request) {
    const response = await requestHandler(request, context); // then the security headers and the Link header
    return settleCacheHeaders(response, request); // last: anything but a shared 200 leaves private, no-store
  }

  // A purge reaches only the cache of the entrypoint that calls it, so the Renderer purges its own; RPC methods
  // bypass the cache. Never throws; `false` is logged.
  async purgePages(why) {
    await purgeTags(this.ctx.cache, ["pages"], why);
  }
}

export default {
  async fetch(request, env, ctx) {
    // Signed-in paths, APIs and writes answer here, before the Renderer.
    const page = await ctx.exports.Renderer.fetch(forRenderer(request), {
      cf: { cacheKey: cacheKey(request.url) },
    });
    return forReader(page, request); // a request with a cookie is told no-store for the browser
  },
};

// In the gateway, after a write that changes a public page. A purge from the gateway itself would clear nothing.
ctx.waitUntil(ctx.exports.Renderer.purgePages("save page /about"));
```

Fresh and stale lifetimes go in `Cloudflare-CDN-Cache-Control`, never `s-maxage`, which implies proxy-revalidate and
stops Cloudflare serving stale. The browser's `max-age` stays 0, because a purge cannot reach a browser. When a
re-render fails, the Workers cache serves the stored page (`Cf-Cache-Status: STALE`) with no `stale-if-error` needed,
as long as nothing sends `must-revalidate`, `proxy-revalidate` or `s-maxage`
([Workers cache](https://developers.cloudflare.com/workers/cache/configuration/)).
`test/edge-cache.test.mjs` holds this for a database outage: with the page stored and D1 down, the re-render's 500
is not stored, and a model of that rule serves the stored page `STALE` until the stale window ends. The error page
readers see after that is Capsomer's `ErrorPage`, not this package's.

What else the scheme does, and the helpers that do it:

- **The key.** `cacheKey(url, { dimensions })` drops `TRACKING_PARAMS` (`utm_*`, `gclid`, `fbclid`, `msclkid` and the
  other click ids and campaign tags) and sorts the rest, so a campaign link gets the stored page. `dimensions` is what
  else a page varies by, such as a theme read from a cookie: `cacheKey(url, { dimensions: { theme } })`.
- **Whole pages only.** `forRenderer(request)` sends a HEAD to the Renderer as a GET, and `forReader` answers it with
  the headers alone. A HEAD that reached a render would give an empty body, and a stored one would serve that blank
  page to every reader (germomics' own cache did, refreshing a stale page with a HEAD). `settleCacheHeaders` refuses to
  store a HEAD's answer as well.
- **Nothing personal.** `settleCacheHeaders(response, request, { publicCookies })` also refuses to store a response with
  `Set-Cookie`, and one rendered for a request with a cookie other than `publicCookies`. `privateRender(response)` is the same for a page
  the gateway renders itself for one reader.
- **Returning readers.** `stampValidator` gives a shared page a weak `ETag` from its body, the same on every copy the
  edge's servers store and after every purge that renders the same page, so `forReader` answers a reader who already
  holds it (`If-None-Match`) with a 304 and no body. A page with a validator of its own keeps it; one with none still
  gets `Last-Modified` from `settleCacheHeaders` (`If-Modified-Since`).
- **Cookies that change nothing private.** `forReader(page, request, { publicCookies: ["theme"] })` keeps the shared
  header for a request carrying only those, so the browser may keep the page in its back/forward cache.
- **Pages that change on a schedule.** `publicPageHeaders({ until: nextPublishAt })` keeps a page that lists posts fresh
  no later than the next scheduled one (a minute at least): it goes live with no write to purge on.
- **Purging.** `class Renderer extends withPurgePages(WorkerEntrypoint)` gives the Renderer its `purgePages(why, tags?)`
  RPC method. Purges asked within 250 ms of each other go out as one request with every tag (`purgeCoalesced`): the account's purge requests are rationed, and Workers Caching is always on the Free limits (5 a minute, a bucket of 25). A caller that awaits it waits for that window and any rate-limit retries (up to 15 s), so a write starts it in `waitUntil`. In the gateway, `purgeAfterWrite(request, response, ctx, why)` asks for it after an accepted write.
  From a cron or a queue, which have no Renderer of their own, `purgeViaRenderer(why)` asks over `exports` from
  "cloudflare:workers". `withPurgePages(Base, { kv: (env) => env.APP_KV })` also records each outcome in KV
  (`recordPurge`: a failed purge is kept, with no TTL, until one succeeds), and `purgeCheck(env.APP_KV)` in /health's
  checks shows it, so a write whose pages stayed stale is seen by Capsid's watcher and not only in a log line. `schedulePurgeHook()` is a site-api publish hook that does that after a schedule changes a page.

```js
class Renderer extends withPurgePages(WorkerEntrypoint) {
  async fetch(request) {
    return settleCacheHeaders(await timedRender(() => render(request)), request);
  }
}
// gateway
const redirect = canonicalRedirect(request, { host: "example.com" });
if (redirect) return redirect;
if (isWrite) {
  const response = await carrel.handle(request, ctx);
  purgeAfterWrite(request, response, ctx, `carrel ${request.method} ${url.pathname}`);
  return response;
}
const page = await ctx.exports.Renderer.fetch(forRenderer(request), {
  cf: { cacheKey: cacheKey(url, { dimensions: { theme } }) },
});
return forReader(page, request, { publicCookies: ["theme"] });
// site-api
createSiteApi({ adapter, key, hooks: [indexNow, schedulePurgeHook()] });
```

## Server-Timing

`./server-timing` puts how long the Worker spent on a response in `Server-Timing`, which DevTools shows and field
monitoring reads. `timedRender(async (marks) => render())` adds a `render` mark; `timed(marks, "d1", fn)` adds one for
a wait inside it. In a Worker the clock moves only across I/O, so the marks measure the waits (D1, R2, fetch), which is
what makes a render slow. A stored page keeps the marks of the render that stored it.

## The images audit

`site-runtime-images --origin <origin> [--from <host>]` checks a live site's images and media as served, with plain fetch and
no browser: the home page and up to 24 sitemap pages, every original each page shows or links (2 MB of each) and 6 size URLs
a page. Each finding is a GitHub annotation, `::error title=<item>::<proof URL> <detail>` or `::warning ...`, the contract
devkit-live runs every area's check by; it exits 0 with no errors, 1 with errors, 3 when nothing failed but something
could not be measured, and 2 when it could not run (a bad origin, or a home page that does not answer 200). A request that
got no answer, and a page that did not answer or answered a server error, is not measured, never a pass or a failure:
`::notice title=<item>::<url> could not measure: <reason>`. `--from` fetches from where the site is served now and judges every URL
as the origin, for a site not yet on its domain. A site whose home page sends a stranger to another host (a sign-in, as
the Capsid Portal and Carrel Desk do) is one C1 error, since a shared link shows that host's card, and nothing behind it is
read.

Where each image sits on a 390 px phone (DPR 3) and a 1440 px desktop (DPR 1) is estimated from the HTML: a fixed bar for a
site header or nav, prose as lines at a 720 px measure, each image at its `sizes` (else its width attribute, capped by its
column) and its height-to-width ratio, and a run of alike siblings that hold narrow images laid out as a grid. Only an image
clearly above the fold (its top under 0.8 of the screen at either width) or clearly below it (over 1.1 at both) is judged.

| Item   | Finds                                                                                                                                                                                                                                                        |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A2     | a raster `<img>` wider than 300 px (its width attribute, else the file) with no `srcset` and `sizes` (a `<picture>` source's counts)                                                                                                                         |
| A3     | a `/media` size URL whose AVIF (its `.avif` name, or `f=avif` on a site still on the older URLs) does not answer `image/avif` (not a GIF's: it has none)                                                                                                     |
| A4     | an `<img>` without `width` and `height`                                                                                                                                                                                                                      |
| A5     | more than one `fetchpriority="high"` image on a page, or a lazy one; the largest image above the fold at either width, when its visible area beats every paragraph, heading and list item there, that is lazy or not high                                    |
| A6     | an image below the fold that is not `loading="lazy"` and `decoding="async"`, or is high; a lazy image above the fold; an image preload (in the page or the `Link` header) of an image below the fold                                                         |
| A7     | a file more than 1.5 times its shown width times the DPR: the candidate a browser picks from the `<picture>` source or `srcset` for the `sizes` slot (the width from its `w` descriptor, `?w=` or the file), or the src                                      |
| A12    | a size URL without `immutable`, or not a `cf-cache-status: HIT` when asked a second time; an original with no ETag, or that does not answer 304 to `If-None-Match` with it                                                                                   |
| B1, B2 | an `<img>` with no alt; an alt that is the file name, "image", "photo" or a URL                                                                                                                                                                              |
| C1     | og:image missing, not absolute https, not 200 or not an image                                                                                                                                                                                                |
| C2     | og:image not 1200 by 630 (a warning when at least 1200 wide); og:image:width, height, type or alt missing or not the file's                                                                                                                                  |
| C3     | twitter:card not `summary_large_image`; no twitter:image:alt or one over 420 characters; og:image:type not the Content-Type served to a crawler (`Accept: */*`) and to a browser (AVIF and WebP accepted); a Content-Type that is not what the bytes are     |
| C8     | a sitemap page with content images (raster, not decorative, in `<main>`) and no `image:image` entry                                                                                                                                                          |
| C9     | an indexed page with no `max-image-preview:large` in a robots meta tag or `X-Robots-Tag`                                                                                                                                                                     |
| C11    | a share card, size URL or original without `Cross-Origin-Resource-Policy: cross-origin`; an image the page's CSP `img-src` (header or meta) refuses                                                                                                          |
| D2     | an original on the site (its host or a subdomain) the page shows or links (`img` src and srcset, `<source>`, `a href`) whose EXIF (JPEG, PNG, WebP, AVIF) or XMP holds GPS, a serial number, an owner name or a MakerNote                                    |
| E1     | a youtube.com (not youtube-nocookie.com) or Vimeo player in the page with no facade; an iframe with no title                                                                                                                                                 |
| E2     | a `<video>` without a poster, controls or a captions track, or with `preload="auto"`                                                                                                                                                                         |
| E3     | an `<audio>` without controls (its own, or a player's buttons around it), without `preload="none"`, or, when it has a source (`src` or a `<source>`), on a page with no transcript link; a sourceless `<audio>` is a player that plays what the reader picks |

It reads the HTML the server sends, so an image a script adds later is not seen, and it reads no CSS: an image a class sizes
(say, a logo set to 36 px tall) counts at its attributes, an image a stylesheet sets as a background is not a candidate for
the largest paint, and where a grid or a hero really falls is the estimate above. It cannot test that replacing an
original changes its size URLs (A12), which needs an upload. `auditImages` and `readImage` are exported from the bin for
its test.

## Share cards

`./share-card` draws a site's own card HTML to the PNG a link preview shows. Takumi (WASM) draws it:
`drawShareCard` from `./share-card-draw` is passed in (a Worker bundle imports its `.wasm`; Node cannot): `renderShareCard(drawShareCard, html, { fonts, width, height, headers })` removes the
whitespace between tags (it can become a flex child), draws the card inside a box of its size (so a root at
`width:100%` fills the card rather than shrinking to its text), so a failed render is `null` (logged as
`share_card_failed`) rather than an empty image, and answers `image/png` (`SHARE_CARD_TYPE`, the page's og:image:type)
cached a week at the edge with `Cross-Origin-Resource-Policy: cross-origin`, and `headers` added. `cardText(value)` leaves `&` as is and turns `<` and `>` into
‹ and ›: entities show literally, so `escapeHtml` would put "&amp;" or "&lt;" on the card. `googleFont(family, weight, { cache, cacheOrigin })`
fetches one static weight as TTF (the file Google serves to an ancient User-Agent, every glyph in one file) and keeps it a year in
`cache`. The design, colors and fonts are each site's own. 1200 by 630 is `SHARE_CARD_WIDTH` by `SHARE_CARD_HEIGHT`.

`shareCardResponse(drawShareCard, { html, fonts, cacheKey, cache, ctx, width, height, headers })` is the whole card route:

```js
import { googleFont, shareCardResponse } from "@dustinedwards/site-runtime/share-card";
import { drawShareCard } from "@dustinedwards/site-runtime/share-card-draw";

return shareCardResponse(drawShareCard, {
  cacheKey: `https://og.example.com/book/${book.slug}?v=${book.updatedAt}`, // whatever changes the card
  html: () => cardHtml(book), // called on a miss only
  fonts: async () => [
    {
      name: "DM Sans",
      data: await googleFont("DM Sans", 500, { cache: caches.default }),
      weight: 500,
      style: "normal",
    },
  ],
  ctx, // the cache write goes in ctx.waitUntil
});
```

It answers from `cache` (the Workers zone cache unless given) when `cacheKey` is there, else renders with
`Cross-Origin-Resource-Policy: cross-origin` (`SHARE_CARD_HEADERS`: other sites' previews load the card, and the family's
default is same-origin), keeps the PNG under `cacheKey`, and answers a failed render with a 503 (`Retry-After: 300`,
`no-store`), never an empty image. `html` and `fonts` may be values or functions, so a cache hit builds no HTML and
fetches no font. A route that wants another fallback (Foxing redirects to the book's cover) keeps `renderShareCard`.

`cardLayout({ brand, title, description, kicker, footer, mark, colors, fontFamily })` is the card most sites want, so a
site passes its tokens and a mark (html it wrote: a logo, an svg) and not a layout of its own: the kicker and mark
above, the title in the largest of three sizes it fits (72, 54 or 42 px by length: `CARD_TITLE_SIZES`, `titleFontSize`),
a two-line description and a band at the foot. `clampTitle(text, max)` cuts at a word, because a line clamp does
nothing; `cardLayout` applies it (150 and 132 characters), and `titleFontSize` throws for a title past the last rung
rather than fall back. `cardKey({ slug, parts, version, prefix })` is `og/<slug>-<hash>.png` over what the card draws, for
a cache key or a stored object that changes when the picture would; bump `version` when the template changes. All from
dustinedwards.info's build-time cards. A bespoke card still passes its own html.

## Maintenance page

`./maintenance` is the one maintenance page: a 503 with `Retry-After` (an hour unless given), `Cache-Control: private,
no-store` and noindex, so a crawler comes back and nothing keeps the notice after the site returns (MDN, 503 Service
Unavailable). It is self-contained (no database, loader or stylesheet), so it renders with the app down.
`maintenanceOn(env)` is true when the `MAINTENANCE` var is "1" or "true". `staticSite` answers it for every path but
`/health` (`siteName` names the site); a rendered site calls it first in its Worker entry:

```js
import { maintenanceOn, maintenanceResponse } from "@dustinedwards/site-runtime/maintenance";
if (maintenanceOn(env) && new URL(request.url).pathname !== "/health")
  return maintenanceResponse({ siteName: "Foxing" });
```

`staticSite` also answers its 404 page's own address (`/404`) with status 404, never a 200.

## security.txt

`./security-txt` writes `/.well-known/security.txt` (RFC 9116), so every site tells a finder where to report a
vulnerability.

```js
import { securityTxtResponse } from "@dustinedwards/site-runtime/security-txt";
return securityTxtResponse({ origin: "https://example.com" });
```

`securityTxt(fields)` is the text: Contact (an address becomes a `mailto:` URI), Expires, Policy when given,
Preferred-Languages (`en` unless given) and Canonical. `securityTxtResponse(fields, headers)` serves it as text/plain,
cached for an hour, always as `text/plain; charset=utf-8` (it refuses a Content-Type in `headers`); `headers` adds to or
replaces the rest. `contact` and `expires` default to the network's (`SECURITY_CONTACT`, `SECURITY_TXT_EXPIRES`), so
every site lists the same address and moves the date in one place; a site passes its own only when it has one (`siteWorker` takes it as `securityContact` in `defineSite`; a site outside the network sets it). Prefer a
fixed date with a test that fails a month before it lapses, the prompt to confirm the address still works.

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
for hand-written SQL, so `%` and `_` match themselves. A newest-first page goes by `encodeCursor(at, id)`, `decodeCursor(text)` and
`olderThan(atColumn, idColumn, at, id)` (order by both, descending): a time alone skips the rows that share the last
row's millisecond. Sites with Drizzle only: it imports `drizzle-orm`.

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

## CSV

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

## Where a site's model calls go

Claude calls go straight to Anthropic (`./anthropic`), paid from the Anthropic account's credits.

`model` is the id of the model that wrote the text (default Claude). `TELLS` and `OUT_OF_PLACE` were seen in Claude's
output only, so for any other model (a Llama on Workers AI, as the suggester's alt text) they are left out and only what
is wrong in any text is flagged: `PATTERNS`, the caller's phrases, and the general signs (the "not X, it's Y"
construction, dashes, a closing list of three). A list for another model goes in only once it is seen in that model's
fresh output.

## The Anthropic caller

`./anthropic` is the family's one Messages caller, raw fetch to Anthropic, so a site writes its prompt and
nothing else.

```js
import { messages, stream, structured, untrusted, UNTRUSTED_DATA_RULE } from "@dustinedwards/site-runtime/anthropic";
const answer = await messages(env, "example", { model, max_tokens: 800, system, messages: [...] }, { feature: "summary" });
if (!answer.ok) return fallback(answer.kind); // FAILURE_TEXT[answer.kind] is safe to show a reader
const parsed = await structured(env, "example", request, schema, { feature: "recommendations" });
for await (const event of stream(env, "example", request)) { /* { type: "text", delta } ..., then { type: "done", result } */ }
const prompt = `${UNTRUSTED_DATA_RULE}\n${untrusted("email", customerText)}`;
```

- One deadline per call (`timeoutMs`, default 60 s), retries and their waits inside it. One retry layer, here: 429 with
  `retry-after`, 500, 504, 529 and network errors, with backoff, at most 3 attempts. A spend-cap 429, a 429 without
  `retry-after`, the spend-limit 400 and every other 4xx are never retried.
- A stop that is not an answer is a typed failure, never text: `max_tokens` (`truncated`), `refusal`,
  `model_context_window_exceeded`, an unknown stop; `pause_turn` is resent up to `maxPauses`. `max_tokens` is required, and
  `temperature`, `top_p` and `top_k` throw: `anthropic-version` is `2026-10-21`, which refuses them.
- Prompt caching is on by default once the prompt it would cache (system, tools and messages together) reaches the
  model's minimum, so a long chat on a short system prompt is cached too (`cache: false` turns it off), unless a block
  already carries its own `cache_control`: the caller's breakpoints are then sent as written. The proof is the log
  line's `cacheRead`, above 0 on a repeat call.
- One `anthropic_call` log line per call through `./log`: model, stop reason, request id, tokens and
  duration, never the prompt or the answer. `onResult(record)` hands the same record to a site's meter, for a stream
  the reader left early (`aborted`) and a `structured` reply that did not parse (`invalid_output`) too.
- `MODEL_IDS` is the one place a site takes its model from, by role: `fast`, `standard`, `deep`
  (`messages(env, app, { model: MODEL_IDS.standard, ... })`), so a model change is one edit and a release. `MODELS` holds
  each model the family uses with its retirement date from Anthropic's deprecations page, and `modelStatus(id)` answers
  `ok`, `retiring` (within 60 days), `retired` or `unknown`. `parseDeprecations(markdown)` reads the page's table
  (`DEPRECATIONS_URL`, its Markdown) and `deprecationProblems(ids, table)` names a model that is deprecated, retiring
  within 60 days, missing, or described otherwise in `MODELS`; the daily check runs it over `MODEL_IDS` (`--models`).
- `untrusted(label, text)` wraps outside text as `<data label>` with `&`, `<` and `>` escaped, so it cannot close its tag.

## Sign-in

`./sign-in` is the one way a person signs in to any family site, chosen 2026-10-24 from current practice: a passkey
first, an emailed link before a passkey exists, Google and Apple only on a consumer app. Admins are not here; they come
through Cloudflare Access (`./access`).

```js
import { signInOptions, signInMethods } from "@dustinedwards/site-runtime/sign-in";
const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "sqlite", schema }),
  ...(await signInOptions(env, {
    siteName: "Example Co",
    sendMagicLink,
    social: true,
    emailLimiter: env.AUTH_RATE_LIMITER,
    eventsDb: env.DB,
  })),
});
// the confirm page's action (CONFIRM_PATH, /sign-in/confirm): return confirmSignInLink(auth, request)
// the confirm page's loader: signInLinkProblem(request.url, { signedIn }) -> null | "used" | "expired" | ... (SIGN_IN_LINK_WORDS)
// the email-change mails: url: emailConfirmURL(url) (EMAIL_CONFIRM_PATH, /email/confirm); its action: confirmEmailLink(auth, request)
// the email-change page: emailLinkResult(request.url) -> { done, problem }
// where and when each session was last used: signInOptions(env, { ..., sessionDetails: true }) with SESSION_DETAILS_SQL
// the sign-in page's loader: signInMethods(env, { social: true }) -> { google, apple, turnstileSiteKey }
// the browser: createAuthClient({ plugins: signInClientPlugins() }) from "@dustinedwards/site-runtime/sign-in-client"
// a stale session in the browser (SESSION_NOT_FRESH): if (signInAgainIfStale(error, (next) => `/login?next=${encodeURIComponent(next)}`)) return
// sendMagicLink({ email, url, token, code }) mails the link and the code together
// a phone app: signInOptions(env, { ..., appCode: true, sendSignInCode: ({ email, code }) => mailCode(email, code) })
// a site's own export or delete route: await requireFreshSession(auth, request) (throws SESSION_NOT_FRESH when stale)
// a person's security history: await securityHistory(env.DB, user.id)
// the account page's passkeys: await accountPasskeys(auth, request, env.DB) -> [{ id, name, provider, createdAt, lastUsedAt }]
// after a sign-in by link, code or Google: await shouldOfferPasskey(env.DB, user.id, passkeys), and canOfferPasskey() in the browser
```

- Passkey: its relying party is the host of `BETTER_AUTH_URL`, so a passkey made on the live site works there only. The
  site needs the plugin's `passkey` table, and the `passkey` opt-in in its registry entry (`buildSecurityHeaders({ site: entry })`, which applies `PASSKEY_OVERRIDES`):
  OSHP's Permissions-Policy turns passkey sign-in off (`publickey-credentials-get=()`). A new passkey is made with
  `authenticatorSelection: { residentKey: "required", userVerification: "preferred" }` (the passkey plugin's option,
  spread over its defaults `preferred`/`preferred`), so it is discoverable: it signs in from the browser's list with no
  email typed. Attestation stays `none` and the person's existing passkeys are excluded, as the plugin does.
- Email link and code: one mail, sent by the site's `sendMagicLink({ email, url, token, code })`, carries Better
  Auth's magic link and a six-digit code (its email OTP). The link signs in the browser that opens it, often the mail
  app's rather than the tab that asked (a private window, a phone); the code, posted as `{ email, otp }` to
  `SIGN_IN_CODE_PATH` (`/sign-in/email-otp`), signs in the tab that asked, and only that browser: the request that
  mails a code sets a signed `CODE_COOKIE` whose value's SHA-256 is stored beside it, and a code from any other browser
  is refused (400 `CODE_OTHER_BROWSER`) before it is read, spending no tries (Dustin's yes, 2026-11-18; NIST SP
  800-63B-4 3.2.5, a typed code is not otherwise bound to its session). The newest request moves the binding, as it
  replaces the code; the link is not bound. Both work once and last
  `SIGN_IN_EXPIRES_IN_SECONDS` (10 minutes, NIST SP 800-63B-4's limit for an out-of-band sign-in;
  `SIGN_IN_EXPIRES_IN_WORDS` for the mail; Better Auth's default 5 ran out in Foxhound's live test). The link's token and the code are stored hashed (the magic link's `storeToken: "hashed"`,
  SHA-256; the email OTP's `storeOTP: "hashed"`), so a read of the `verification` table signs nobody in. Three wrong
  tries spend a code, and the wrong ones also count against the address across links (`CODE_EMAIL_RULES`, below), so
  a new link brings a new code but no fresh tries. Only the link request mails: the email OTP's own endpoints are in `disabledPaths`, so Turnstile
  and the link's limit cover every sign-in mail. Capsomer 0.40.0's `magicLink` template takes the `code`. Passwords
  are off.
- The link opens a page; only its button signs in. Better Auth's link is `GET /api/auth/magic-link/verify`, which signs
  in on the GET, so a mail scanner that opens every link (Microsoft Defender's Safe Links, Mimecast, Proofpoint) spends
  it or signs itself in. The mailed `url` is instead the site's own page, `confirmPath` (default `CONFIRM_PATH`,
  `/sign-in/confirm`), with the link's `token` and `callbackURL` (and `newUserCallbackURL`, `errorCallbackURL` when set)
  in its query. A site adds that one route: a page with one POST button and an action that returns
  `confirmSignInLink(auth, request)`. The helper runs Better Auth's verify through `auth.handler`, so its limits run (the
  magic link's five a minute per IP, keyed on `cf-connecting-ip`, which it passes on), and returns Better Auth's answer
  untouched: a 302 to `callbackURL` with the session's `Set-Cookie`, a 302 to `errorCallbackURL` (else `callbackURL`)
  with `?error=INVALID_TOKEN` for a spent, expired or unknown token, or 429. It reads the parameters from the POST's
  URL (a form with no `action` posts to the page's own URL, query and all), else from the form's fields; anything but a
  POST is 405, and no token is 400. With no `callbackURL` it sends `/`, since Better Auth answers a verify without one
  with the session token as JSON. The page sends `Cache-Control: no-store` and `noindex`, loads nothing from another
  origin (its URL holds the token; a sign-in site's `Referrer-Policy: strict-origin-when-cross-origin`, in `./sites`,
  gives another origin the origin alone, while OSHP's `no-referrer` would make the button post `Origin: null`, which
  React Router and Better Auth refuse with a 400), and says
  what pressing does: "Sign in to {site}". Better Auth's GET endpoint stays as it is (`confirmSignInLink` calls it), but
  no mail carries it.
- What the confirm page says when the link failed (E6): Better Auth answers `?error=INVALID_TOKEN` for a used link and an
  expired one alike, so the mailed URL carries `sent`, the time it was mailed (`confirmLinkURL`), and
  `confirmSignInLink` carries it to `errorCallbackURL` (the confirm page itself when the site names none), txasm's way.
  The page's loader calls `signInLinkProblem(request.url, { signedIn })`: null (show the button), `"used"` (within
  `SIGN_IN_EXPIRES_IN_SECONDS` of the mail), `"expired"` (after), `"invalid"` (no send time: a link cut or edited, or
  mailed before 0.59.0), `"missing"` (no token: cut short when copied), `"disposable"` (a new account at a disposable address), `"failed"` (any other error), or `"signed-in"`
  (this browser is signed in, so nothing more to do). `SIGN_IN_LINK_WORDS[problem]` is `{ title, text? }` (no text where the title says it) in the
  network's words; a site may use its own.
- The email change's links open a page too (E1). Better Auth's `/verify-email` link acts on a GET (it approves the
  change from the current address, and makes it from the new one), so both mails carry the site's own page instead:
  `emailConfirmURL(url, confirmPath = EMAIL_CONFIRM_PATH)` in `user.changeEmail.sendChangeEmailConfirmation` and in
  `emailVerification.sendVerificationEmail`, from the `url` Better Auth hands each (only the token is carried). The page
  shows one button; its action returns `confirmEmailLink(auth, request, { callbackURL })`, which runs `/verify-email`
  through `auth.handler` and answers with Better Auth's redirect to `callbackURL` (the page itself by default) with
  `done=approved` (the current address approved; the new one is mailed), `done=changed` (the change is made, with the
  session cookie for a browser that was signed out) or `error=`. GET is 405, no token 400. The page's loader reads
  `emailLinkResult(request.url)`: `{ done }`, or `{ problem }` (`"expired"`, `"done"` for a change made already,
  `"other-account"` when this browser is signed in to another account, `"invalid"`, `"failed"`, `"missing"`).

  ```tsx
  // app/routes/email.confirm.tsx (React Router): one route for both links.
  export const headers = () => ({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
  export const loader = ({ request }: Route.LoaderArgs) => emailLinkResult(request.url);
  export async function action({ request, context }: Route.ActionArgs) {
    return confirmEmailLink(await getAuth(context.cloudflare.env), request);
  }
  // sendChangeEmailConfirmation: ({ user, newEmail, url }) => mail(user.email, emailConfirmURL(url))
  // sendVerificationEmail: ({ user, url }) => mail(user.email, emailConfirmURL(url))
  ```

  ```tsx
  // app/routes/sign-in.confirm.tsx (React Router). The page shows a button; a GET never signs in.
  import { confirmSignInLink } from "@dustinedwards/site-runtime/sign-in";
  export const headers = () => ({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
  export async function action({ request, context }: Route.ActionArgs) {
    return confirmSignInLink(await getAuth(context.cloudflare.env), request);
  }
  export default function Confirm() {
    return (
      <Form method="post">
        <button type="submit">Sign in to Example Co</button>
      </Form>
    );
  }
  ```

- Per address, as well as per IP: with `emailLimiter` (the site's `RateLimiter` Durable Object namespace,
  `./rate-limit`), each address gets five sign-in mails an hour (`LINK_EMAIL_RULES`: the link request, and with
  `appCode` the app's code request); three wrong codes an hour and ten a day, counted across links
  (`CODE_EMAIL_RULES`: `SIGN_IN_CODE_PATH`); and ten failed passkey or social sign-ins an hour (`SIGN_IN_FAILURE_RULES`:
  the passkey's owner, the address in an app's ID token, or for a web Google or Apple sign-in the address the provider
  answered the callback with (F1): the providers' `mapProfileToUser` notes it, a failed callback counts against it, and
  once it is spent the next callback goes back to the sign-in's error page with `?error=EMAIL_RATE_LIMITED` before any
  account is read; before the provider answers, only the per-IP limit holds a callback). Each passkey gets 100 failed sign-ins in 30 days (`PASSKEY_FAILURE_RULES`, by credential id; NIST
  SP 800-63B-4's cap per authenticator). The per-IP limits do nothing against someone spread over many addresses
  aiming at one inbox, to bomb it with mail or to guess its code: three wrong tries spend a code, and a new link brings
  a new code but no fresh tries. Mails are counted when asked for; codes, passkeys and social sign-ins are checked
  before (a peek that counts nothing, `./rate-limit`) and counted only when they fail, so signing in right costs
  nothing. These are a plugin's before and after hooks, so a POST straight to `/api/auth` and a form's `auth.api` call
  spend the same budget; on a request to `/api/auth` they run after Turnstile and Better Auth's per-IP limit (both run
  on the request, before any hook), so a request without a Turnstile pass spends nothing. The keys are
  `emailKey("link-email" | "code-email" | "sign-in-fail" | "passkey-fail", ...)` (`./rate-limit`): a SHA-256 of the
  address trimmed and lower-cased (or of the credential id), so the counter never holds the address; the first two are
  Foxhound's, so its counts carry over. A refusal is Better Auth's error shape, 429 with `Retry-After` and `code:
  "EMAIL_RATE_LIMITED"`. A failing counter lets a mail, a passkey or a social sign-in through (`onUnavailable:
  "allow"`, logged as one line naming the bucket only), as Foxhound's did: a Durable Object hiccup must never lock a
  person out. A typed code fails closed: with the counter down, or with no `emailLimiter` at all, `SIGN_IN_CODE_PATH`
  answers 503 `RATE_LIMIT_UNAVAILABLE`, because the code is the one thing a guesser can try a million of; the link in
  the same mail still works.
- Session length: `session.expiresIn` is `SESSION_SECONDS` (30 days, NIST SP 800-63B-4's overall timeout at AAL1)
  with `disableSessionRefresh`, so a session ends 30 days after its sign-in however often it is used (Better Auth's
  default is 7 days sliding forward with each use, which never ends a session in use). A session unused for
  `SESSION_IDLE_SECONDS` (7 days) ends too (ASVS 5 v7.3.1): `updatedAt` moves on a read through /get-session, and any
  request with an idle session's cookie deletes it (/get-session answers null, other routes 401 `SESSION_IDLE`).
  Admin pages are behind Cloudflare Access, whose session (24 hours by default) is the admin's limit.
- Fresh sign-in (A7, D6): `session.freshAge` is `FRESH_SECONDS` (10 minutes; Better Auth's default is a day). Better
  Auth 1.7.25 then answers 403 `SESSION_NOT_FRESH` unless the session was made in the last 10 minutes on: adding a
  passkey (`/passkey/generate-register-options`, `/passkey/verify-registration`), unlinking Google or Apple
  (`/unlink-account`) and listing sessions (`/list-sessions`), all through its `freshSessionMiddleware`; and deleting the
  account (`/delete-user`, its own check, 400 `SESSION_EXPIRED`, when no deletion mail is set). Better Auth leaves
  removing a passkey (`/passkey/delete-passkey`) and changing the email (`/change-email`) out, so the account plugin's
  before hook holds them to the same rule with the same answer, 403 `SESSION_NOT_FRESH` (logged as `authz_fail`).
  Renaming a passkey and revoking sessions stay open. A site's own risky routes, such as exporting or deleting an
  account outside Better Auth, call `requireFreshSession(auth, request)`: the session when it is fresh, null when
  nobody is signed in, and a throw of `SessionNotFresh` (403, `body.code: "SESSION_NOT_FRESH"`, Better Auth's shape)
  when it is older. A page that gets `SESSION_NOT_FRESH` asks for a new sign-in. A site that sets its own
  `session` options keeps this one: `session: { ...signIn.session, expiresIn, updateAge }`. Session lengths are the
  site's for now.
- Session details (D5, E4), when the site passes `sessionDetails: true`. Each session keeps its coarse place
  (`coarseLocation` of `request.cf`, "Austin, Texas, United States") and a device id: a random value in a signed cookie
  (`DEVICE_COOKIE`, `__Secure-better-auth.device` on https, HttpOnly, SameSite=Lax), set at each sign-in and kept 400
  days, stored on the session row and, with `eventsDb`, on each sign-in's `auth_events` row. Both are written when the
  session is made (a database hook). When the session is read through `/get-session` (the browser's `useSession`, or
  the site's `auth.api.getSession`), its `updatedAt` moves, and its place fills in or follows the person, at most every
  `SESSION_TOUCH_SECONDS` (five minutes; `sessionTouch`, txasm's touch), after the answer through
  `runInBackgroundOrAwait`. So `lastActiveAt` in the sessions list is when it was last used, not when it signed in
  (refresh is off, so nothing else moves `updatedAt`; freshness counts from `createdAt`, so a touch never makes a
  sign-in fresh). The place comes from the request's `cf`, so a site's own server-side read passes the request too,
  through `auth.api.getSession(sessionLookup(request))`: the request on a GET, never on a POST, and always
  `asResponse: false`, without which Better Auth answers a call that carries a request with a Response, no `user`
  in it, and every signed-in page reads the person as signed out (Foxing #169). Each site's CI runs
  `site-runtime-session-check [dir ...]` (default `app`), which fails on any `api.getSession(` whose argument is not
  `sessionLookup(...)`, one `::error file=...,line=...` annotation each (comments, node_modules, build output and test
  files are skipped). A failed write is logged
  (`session_touch_failed`) and never fails the read. The site adds `SESSION_DETAILS_SQL` (`ALTER TABLE session ADD
  COLUMN location TEXT; ... device_id TEXT`, leaving out a column it has) and, with `eventsDb`, `AUTH_EVENTS_DEVICE_SQL`;
  in a Drizzle schema the session table gains `location: text("location")` and `deviceId: text("device_id")`. The
  device id is never sent to a browser (`returned: false`). A site that kept its own touch or place hook drops it.
- Sign-out clears the browser: Better Auth's `/sign-out` (which deletes the session row and its cookie) answers with
  `LOGOUT_HEADERS` (`./headers`: `Clear-Site-Data: "cache","cookies","storage"`). It is a plugin's after hook, not the
  options' `hooks.after`, so a site with an after hook of its own keeps both with nothing to merge. Browsers apply
  `"cookies"` to the whole registrable domain, so signing out of a site on a subdomain of dustinedwards.info clears the
  cookies of its sibling subdomains too.
- What the mail must carry: `sendMagicLink({ email, url, token, code })` gets the confirm page's link (`url`, which
  holds `token`) and the six-digit `code`. The mail carries both, the link untouched and the code as text, and says they
  last `SIGN_IN_EXPIRES_IN_WORDS`. A mail without the code leaves the tab that asked with nothing to type. Neither is ever
  logged: each signs in, so a send error has `url`, `token` and `code` cut out (Foxhound's `send-auth-email.ts`).
- A phone app's code: `appCode: true` with `sendSignInCode({ email, code })`. An app cannot open the link (it opens in
  the phone's browser) or show the Turnstile widget, so it asks for a code alone at `APP_CODE_PATH`
  (`/email-otp/send-verification-otp`) and signs in at `SIGN_IN_CODE_PATH`. That one path comes off `disabledPaths`;
  the rest stay off. It is the same plugin's code (sign-in only, hashed, three tries, `SIGN_IN_EXPIRES_IN_SECONDS`), and
  only a sign-in code is mailed: a request for any other kind mails nothing. With no Turnstile in front of it, it is
  held to three a minute (`APP_CODE_RATE_LIMIT`, in `rateLimit.customRules`). A site that spreads its own `rateLimit`
  keeps `...signIn.rateLimit`. This replaces a second `emailOTP` plugin beside the shared one (Foxing's), which does
  not work: the shared `disabledPaths` turn its send path off (404), and Better Auth 1.7.25 logs an endpoint conflict.
- A store reviewer's code (`./sign-in-review.mjs`): app stores and marketplaces (Stripe App Marketplace, Google Play,
  the App Store) need a login a reviewer can reuse, and a reviewer can't read a mailed code or take over a passkey.
  Set `REVIEW_SIGN_IN_EMAIL`, `REVIEW_SIGN_IN_CODE` (six digits, not one digit repeated or a run) and
  `REVIEW_SIGN_IN_UNTIL` (`YYYY-MM-DD`, through the end of that day UTC, at most `REVIEW_MAX_DAYS`, 30, ahead).
  The address is a dedicated review account the site owns, never a person's: its code works for anyone who has it
  until the date, so it is a standing credential for that one account. While all three hold, that one address's
  sign-in code (link page or `appCode`) is the fixed one and no mail is sent; each code issued logs
  `review_sign_in_code_issued`, and each sign-in the usual sign-in event. The code is still stored hashed, expires after
  `SIGN_IN_EXPIRES_IN_SECONDS` and works only in the asking browser. Its three tries reset with each code issued, so the
  brake on guessing is the per-address limit (three wrong codes an hour, ten a day): at most 300 guesses in a
  30-day window at one million codes. Every other address is unchanged. Unset is off; after the date it is off without
  a line; a set but unusable value is off with a `review_sign_in_off` warning naming the reason. Neither the address
  nor the code is logged. All three are secrets (`SiteSecrets`), so a deploy keeps them; delete them when the review
  is done.
- No OAuth tokens: with `social: true` the options carry `databaseHooks.account`, which blank Google's and Apple's
  access, refresh and ID tokens on every account write Better Auth makes (createOAuthUser, linkAccount, updateAccount).
  Nothing in sign-in reads them, so none are stored. A site with hooks of its own merges them:
  `databaseHooks: { ...signIn.databaseHooks, user: { ... } }`.
- Turnstile checks the email link when `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are both set, and refuses a token whose hostname is not the host of `BETTER_AUTH_URL` (or the site's `turnstileHostnames`). Without both,
  it fails closed: `/sign-in/magic-link` (the one request that mails the link and its code) answers 503
  `TURNSTILE_NOT_SET` and logs `turnstile_not_set`. A site whose keys are not made yet passes
  `turnstile: "off-until-keys"` (`TURNSTILE_OFF_UNTIL_KEYS`), which lets the request through unchecked and logs
  `turnstile_off_until_keys` (warn) on every one, so the gap shows in the logs until the keys are set and the option
  comes out. It must be written on purpose: any other value throws. The app's code request (`appCode`) has no widget
  and stays outside Turnstile, held to three a minute.
- An email change or a recovery ends every other session (D7): after a verified change of address, and after a
  recovery (below), every session of that person but the one that made it is deleted (`session_expired`, `reason:
  "email_changed"` or `"recovered"`, `scope: "others"`). Deleting the account deletes them all (Better Auth).
- Google (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) and Apple (`APPLE_CLIENT_ID`, the Services ID; `APPLE_TEAM_ID`,
  `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, the .p8 text) when the site passes `social: true` and has the settings.
  `./apple-secret` signs Apple's client secret, a JWT Apple refuses after six months, fresh from the key in each isolate.
- Accounts are joined only by a signed-in person (`linkSocial`), never by a matching email at sign-in.
- Rate limited in the database, keyed on `cf-connecting-ip`, in every environment. Sessions and the counts live in the
  site's D1 (`session`, `rateLimit`), never KV, which is eventually consistent.
- Async, because Apple's secret is signed with WebCrypto: a site keeps the promise per isolate.

### Account security: the event log, notices, sessions and passkeys

`sign-in-account.mjs`, re-exported by `./sign-in` and run from a plugin's hooks, so a site gets the log with no code of
its own and the notices by passing one function.

- The auth event log (F2): one `./log` line per event, named from the OWASP Logging Vocabulary (`OWASP_EVENTS`).

  | Event                                                                                         | Line                                                                                                                              |
  | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
  | sign-in, by `via`: `link`, `code`, `passkey`, `google`, `apple`                               | `authn_login_success` (`user_id`), `authn_login_fail` (`code`, such as `INVALID_TOKEN`, `INVALID_OTP`, `PASSKEY_NOT_FOUND`)       |
  | a sign-in link or the app's code mailed                                                       | `authn_token_created` (`via`)                                                                                                     |
  | a per-address limit hit (`emailLimiter`)                                                      | `excess_rate_limit_exceeded` (`endpoint`, `bucket`)                                                                               |
  | sign-out                                                                                      | `session_logout`                                                                                                                  |
  | a session ended from the sessions list                                                        | `session_expired` (`reason: "revoked"`, `scope`: `one`, `others`, `all`)                                                          |
  | a passkey added or removed, Google or Apple linked or unlinked, the email changed, a recovery | `user_updated` (`change`: `passkey_added`, `passkey_removed`, `sign_in_linked`, `sign_in_unlinked`, `email_changed`, `recovered`) |
  | the other sessions ended after an email change or a recovery                                  | `session_expired` (`reason`: `email_changed`, `recovered`; `scope: "others"`)                                                     |
  | the account deleted                                                                           | `user_deleted`                                                                                                                    |
  | refused for want of a fresh sign-in                                                           | `authz_fail` (`reason`: `SESSION_NOT_FRESH`, or `/delete-user`'s `SESSION_EXPIRED`; `endpoint`)                                   |

  A line carries `user_id` once there is a user, and before that the address hashed as `emailKey` hashes it
  (`email_key: "email:<sha-256>"`); never the address, a token, a code or a session id. Better Auth's own per-IP limits
  answer 429 before any hook runs (its router's `onRequest`), so those refusals are not in the log; Workers Logs shows
  them as 429s on `/api/auth`.

- Security notices (A8, E1; NIST SP 800-63B-4 4.1.2.1 and 4.6): `signInOptions(env, { ...,
  sendSecurityNotice })` calls `sendSecurityNotice(kind, { user, request, detail })` for `passkey-added`,
  `passkey-removed`, `sign-in-linked`, `sign-in-unlinked`, `email-changed` (twice, once to each address, the old one
  told to get in touch), `sessions-revoked` (every session, or every other one: `detail.scope`), `account-deleted`,
  `new-device` (E3: a sign-in from a device the person has not signed in from, among their other sessions and, with
  `eventsDb`, their history; a first sign-in is not one. With `sessionDetails`, a device is its device id, so a second
  Mac running Chrome is new, and so is a browser that signed out or cleared its cookies, since Clear-Site-Data removes
  the cookie; until a person has a device id on record, and without `sessionDetails`, a device is its `deviceName`) and `recovery` (E4: a sign-in by link or
  code with no passkey left, by someone whose history shows a passkey added, so it needs `eventsDb`; the notice says
  every other device was signed out and to add a passkey, which the page then offers) (`SECURITY_NOTICE_KINDS`). `user.email` is where it goes. `detail` is the words: `title` (the subject), `what`,
  `when` (UTC, in words) and `at`, `device` ("Safari on iPhone") and `location` ("Portland, Oregon, United States", from
  `request.cf`; null for a request a site built itself, as `confirmSignInLink` and `auth.api` calls are), and `secure`,
  what to do if it was not them. Capsomer's `securityNotice` mail takes it as it is:

  ```js
  sendSecurityNotice: async (kind, { user, detail }) => {
    const { subject, html, text } = renderEmail(securityNotice, { brand, to: user.email, ...detail, url: `${origin}/account` });
    await sendMail({ to: user.email, subject, html, text }); // the site's own sender
  },
  ```

  A send that throws is logged (`security_notice_failed`, the kind and the error with any address cut out) and the
  change stands; a recipient on Email Service's suppression list (the sender threw `./email` EmailNotSent with
  RECIPIENT_SUPPRESSED) is the warning `security_notice_undeliverable` instead, since nothing of the site's failed: every hook catches its own error (`auth_event_failed`), because a throw from an after hook would turn
  a change already made into an error answer. The send goes through Better Auth's `runInBackgroundOrAwait`, so with
  `advanced: { ...signIn.advanced, backgroundTasks: { handler: (p) => ctx.waitUntil(p) } }` the answer does not wait
  for the mail. A linked or unlinked provider, the two addresses of an email change and a deleted user's address come
  from database hooks (the plugin's own, beside the site's `databaseHooks`); the email change is caught on both of
  Better Auth's paths, `/change-email` for an unconfirmed address and `/verify-email` for a confirmed one.

- Security history (E5): with `eventsDb` (the site's D1, with `AUTH_EVENTS_SQL` as its next migration), every line
  above is also a row in `auth_events`: the time, the OWASP event, its `change` or `scope`, the way in, the user's id
  when there is one, and the device and coarse place; never an address, token or code. `securityHistory(db, userId,
  limit = 50)` gives a person's own sign-ins, passkey and sign-in method changes, email changes and recoveries, newest
  first, as `{ kind, via, at, device, location }` for a page to show. Deleting the account deletes that person's rows.
  `pruneAuthEvents(db)` is a daily job (`./cron`): rows with no user go after 30 days, the rest after a year. The same job (`pruneAuthEventsJob`) runs
  `pruneExpiredAuth(db)`, which deletes Better Auth's expired `session` and `verification` rows, since Better Auth
  never deletes an expired session. A failed
  write is logged (`auth_event_write_failed`) and never stops a sign-in. `./health`'s `authSpikeCheck` reads the same
  table.
- Sessions list (D5): `await accountSessions(auth, request)` gives `{ id, device, signedInAt, lastActiveAt, current,
  location }` rows (`sessionRows` over Better Auth's `listSessions`), the current session first, or null when
  `/list-sessions` wants a fresh sign-in (SESSION_NOT_FRESH), so the page offers "sign in again" instead of failing.
  `device` is `deviceName(userAgent)`, a small parser of the browser and system (Edge, Opera, Samsung Internet,
  Firefox, Chrome, Safari; iPhone, iPad, Android, ChromeOS, Windows, Mac, Linux), null when the agent names neither.
  `lastActiveAt` is `updatedAt`: with `sessionDetails`, when the session was last used (within five minutes); without
  it, the sign-in time, since refresh is off. Better Auth stores the address and the user agent, not a place, so
  `location` is null unless `sessionDetails` (or the site) keeps one on the session. A row carries no token: the rows go into the page, and another device's token there would
  let a script on the page take over that session. Ending one is the page's own action calling
  `revokeSessionById(auth, request, id)` (Better Auth's `/revoke-session`, server-side; false when the id is not the
  asker's); every other is `/revoke-other-sessions`; all, `/revoke-sessions`.
- Passkey names (A5): a passkey registered with no name is stored with its provider's, from its AAGUID
  (`knownProvider`: the passkey-authenticator-aaguids list trimmed to the password managers people use, by that list's
  names: "Apple Passwords", "Google Password Manager", "Windows Hello", "1Password" and so on, plus the retail YubiKey 5
  models from the FIDO Metadata Service; names only). Apple's own passkeys report the all-zero AAGUID when no
  attestation is asked for, so a zero from an iPhone, iPad or Mac reads as Apple Passwords. It is the passkey plugin's
  `registration.afterVerification`, whose name a name the page sends overrides; an unknown provider leaves the name
  blank. `passkeyProvider(aaguid)` is the same for a page, "Passkey" when unknown, and `passkeyLabel(passkey)` is what
  a list shows: the name, else the provider.
- The passkey list (A5): `await accountPasskeys(auth, request, env.DB)` gives the asker's passkeys, oldest first, as `{
  id, credentialId, name, provider, createdAt, lastUsedAt }` (`passkeyRows` over Better Auth's `listPasskeys`; the
  public credential id for the Signal API, no public key), or null when nobody is signed in. Better Auth 1.7.25 keeps no last-used time, so with `eventsDb` each
  passkey sign-in's `auth_events` row carries the passkey's id in `change`, and `passkeyLastUsed(db, userId)` reads the
  newest per passkey: no migration beyond `AUTH_EVENTS_SQL`. Rows go after a year, so a passkey unused that long shows
  no date, and passkeys used before this version show none until their next sign-in. Rename is Better Auth's own
  `authClient.passkey.updatePasskey({ id, name })`; adding another is `authClient.passkey.addPasskey()`; delete is
  `authClient.passkey.deletePasskey({ id })`. Listing and renaming need no fresh sign-in; adding and deleting do
  (FRESH_SECONDS), so the page offers "sign in again" on SESSION_NOT_FRESH.
- The passkey offer (A3): after a sign-in by link, code, Google or Apple, the page the sign-in lands on asks
  `await shouldOfferPasskey(env.DB, user.id, passkeys)`: true when the person has no passkey and has not said "Not
  now" in the last `PASSKEY_OFFER_DAYS` (30). If so it shows one screen offering a passkey, and in the browser skips
  it when `await canOfferPasskey()` (`./sign-in-client`, the platform authenticator check) is false. "Not now" posts
  to the page's own action, which calls `dismissPasskeyOffer(env.DB, user.id, { request })`. The dismissal is an
  `auth_events` row (`passkey_offer_dismissed`), so it belongs to the person rather than one browser, needs no other
  table, and is not in the security history; it needs `eventsDb`.
- Two ways in (A9): `needsSecondPasskey(rows)` is true with exactly one passkey; the account page then suggests adding
  another on a second device.
- The WebAuthn Signal API (A6), in `./sign-in-client`. Each call runs only where the browser has it (Chrome 132,
  Safari 26) and swallows a refusal; `rpId` defaults to the page's host. When a site calls each:

  | Call                                                         | When                                                                                                                                                                                                                                                                               |
  | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `signInWithPasskey(authClient, { autoFill })`                | every passkey button and autofill, in place of `authClient.signIn.passkey(...)`: on `PASSKEY_NOT_FOUND` (deleted elsewhere) it signals that credential unknown, and on success it keeps the passkey's user handle with its account (`passkeyUserHandle(user)`) for the calls below |
  | `signalPasskeys({ user, credentialIds, name, displayName })` | after a passkey sign-in lands, and each time the account page's passkey list loads, with the signed-in account's id as `user` (required; only that account's kept handle is used), the rows' `credentialId`s and the account's address as `name`                                   |
  | `signalCurrentUserDetails({ user, name, displayName })`      | after the email change is made (on the page `emailLinkResult` says `done: "changed"`, `name` the new address) and after the person renames themselves                                                                                                                              |
  | `signalAllAcceptedCredentials({ credentialIds })`            | inside `signalPasskeys`; alone where only the list matters                                                                                                                                                                                                                         |
  | `signalUnknownCredential({ credentialId })`                  | after the person deletes a passkey on the site, with that row's `credentialId`                                                                                                                                                                                                     |

  `userId` is a passkey's user handle, and @better-auth/passkey 1.7.25 makes a new random handle for every passkey and
  stores none (`generate-register-options`), so the one handle a page can know is that of the passkey that signed in
  on this browser (`webauthn.response.response.userHandle`), which `signInWithPasskey` keeps in localStorage per relying
  party; a page may pass `userId` itself. Without one the calls do nothing, and they reach that passkey alone. A
  deleted passkey is therefore signaled by its id, with `signalUnknownCredential`.

**Tests.** `test/apple-secret.test.mjs` (a key made in the test, the signature verified), `test/sign-in-link.test.mjs`
(the mailed URL; only a POST reaches Better Auth's verify, with the client address passed on; a failed link read as
used, expired, invalid or missing; the email-change page) and
`test/sign-in-account.test.mjs` (user agents, which event a request was, a notice that fails to send, the security
history and new-device decision, by device id and by name, the session touch, the spike check, `requireFreshSession`,
the passkey list's last-used dates and the offer's 30 days). The confirm step
and the account security live in `sign-in-link.mjs` and `sign-in-account.mjs`, re-exported by `./sign-in`, so they are
tested without Better Auth installed. The rest is Better Auth's own plugins, set up; each site's tests sign in through
it.

### The sign-in page's server side

`./sign-in-form` is what a site's sign-in route action does, the same on every site, for Capsomer's sign-in screen
(`capsomer/react/sign-in`). `./sign-in-words` is its words, with no dependency, so the screen reads them in the browser. `./sign-in-passkey` is the
browser's passkey calls (`signInWithPasskey`, the `signal*` calls, `canOfferPasskey`, and `passkeySignIn`, which signs
in and then signals the account's passkeys), also with no dependency; `./sign-in-client` re-exports them.

```ts
import {
  authHandler,
  safeNextPath,
  signInErrorWords,
  signInFormAction,
  startSocialSignIn,
} from "@dustinedwards/site-runtime/sign-in-form";

export async function action({ request, context }: Route.ActionArgs) {
  const result = await signInFormAction(auth, request, await readForm(request, FORM_LIMIT), {
    landing: (next) => `/passkey?next=${encodeURIComponent(next)}`,
    errorLanding: CONFIRM_PATH,
    next: { fallback: "/console" },
  });
  if ("location" in result) throw redirect(result.location, { headers: result.headers });
  return data(result.state, { status: result.status, headers: result.headers });
}
```

- `signInFormAction(auth, request, form, site)`: a post with `intent=code` signs in with the typed code
  (`signInWithCode`); any other asks for the mail (`requestSignInLink`). Both go through `auth.handler`, never
  `auth.api`, because only the handler runs Better Auth's limiter and the Turnstile check (Grok audit TX-4). The handler
  gets the origin, `cf-connecting-ip` and the user agent, and with a typed code the one `CODE_COOKIE`, nothing else of
  the browser's; a signed-in code answers only the session's `Set-Cookie`. A link request says "sent" for every
  address. The answer is `{ state: { sent, error, codeError }, status, headers? }` for the page, or `{ location,
  headers }` for the redirect. A sent mail's `headers` carry the cookie that ties the code to this browser: the page
  must send them, or its code is refused (`other-browser`). `requestSignInLink` answers `{ status: "sent", headers }` or
  `{ status }` the same way.
- `SIGN_IN_WORDS` (`./sign-in-words`): one sentence per answer (link, code and passkey refusals), and
  `signInErrorWords(code, { siteName, settings })` for a page's `?error=`, `passkeyErrorWords(error)` for a passkey that did not sign in (null when the person canceled), and
  `emailLinkWords({ siteName, settings })` for the email-change page.
- `safeNextPath(raw, { fallback, within })`: where a sign-in may land. A path on this site only, every check anchored
  at the start (an OAuth `next` legitimately carries `https://` in its query); absolute, `//host`, `/\host` and any
  character outside printable ASCII fall back. `within` limits it to those paths and below, after dot segments resolve.
- `startSocialSignIn(auth, request, { provider, callbackURL, errorCallbackURL })`: the Google or Apple start from the
  page's form POST (`/auth/google`, `/auth/apple`), so the landing is decided on the server. Answers the provider's URL
  and Better Auth's state cookie, or null.
- `authHandler(auth, request)`: the `/api/auth/*` route. Better Auth's answer, `no-store` when it says nothing.
- `accountOptions({ confirmPath, sendEmailChange, beforeDelete, afterDelete })`: spread beside `signInOptions`. The email change
  takes two links, the current address first, each opening the site's confirm page (`confirmEmailLink`), each lasting
  EMAIL_CHANGE_EXPIRES_IN_WORDS (1 hour); `sendEmailChange({ to, link, token, step, newEmail, expiresIn })` mails
  both. Deletion runs only from the site's own route (`/delete-user` and its callback are off) after `beforeDelete`;
  `afterDelete`, when given, runs once Better Auth has removed the account (clean-up outside the database). A
  disposable new address is refused on Better Auth's own `/change-email` too (`signInOptions`' plugin). Spread its
  `disabledPaths` with the sign-in's.
- `accountFormAction(auth, request, form, { deletedLanding, beforeDelete })`: the account page's three posts, for
  Capsomer's account settings (`capsomer/react/sign-in-settings`): `intent=change-email` (`newEmail`; refused when
  malformed, unchanged, disposable or on an address never confirmed, then Better Auth's two-link change),
  `intent=sign-out-device` (`session`, an id, so no token reaches the page) and `intent=delete-account` (`confirm`, the
  ticked box; the site's `beforeDelete(user, form)` runs first and a string it returns is the refusal, then
  `auth.api.deleteUser` and `{ location: deletedLanding, headers }` with the cleared cookies). Each needs a sign-in from
  the last FRESH_SECONDS; without one the state says `stale`. Any other intent answers null, for the site's own posts.
  The words are `ACCOUNT_WORDS`.
- Disposable addresses: `signInOptions` refuses a new account at a disposable domain or a subdomain of one
  (`isDisposableEmail`, `disposable_email`), from the CC0 list at disposable-email-domains, in
  `disposable-domains.mjs`, plus `NETWORK_EXTRA` (domains a site blocked before that the source lacks). `node update-disposable.mjs` refreshes it; never edit it by hand.

**Tests.** `test/sign-in-form.test.mjs`: the next-path escapes, a disposable subdomain, the headers and token the link
request carries, each refusal's words, a code's cookie-only redirect, no-store, both email-change links, the
disposable refusal on the real Better Auth beside a site's own user hook, and the account page's posts on the real
Better Auth (the email change's refusals and its first link, the delete's box and the site's refusal, a stale sign-in,
and the delete clearing the cookies).

## The live sign-in check

`site-runtime-sign-in --origin https://example.com [--from https://example.workers.dev]` (`bin/sign-in.mjs`, logic in
`sign-in-live.mjs`) is the daily live check for sign-in and access (devkit `live/areas.json`, area 3). It sees what an
outside request can: it sends no mail, makes no account and holds no token, and each part runs only when the site has it.

- Sign-in page (`SIGN_IN_PATH`, `/login`, the same on every site; `./sign-in-path` holds it and `CONFIRM_PATH` with no Better Auth import, for pages and links): `no-store` and `noindex` (D10), an email field whose autocomplete has
  `webauthn` (A2; a warning when it does not start with `username`), Turnstile on the page and allowed by the CSP (B5).
- Better Auth (`/api/auth/ok`): the passkey's `rpId` is the site's host, not a workers.dev one (A1); sign-out sends
  `Clear-Site-Data` (D4); a sign-out from another origin with a cookie is 403 (D8); every cookie set is `__Secure-` or
  `__Host-`, HttpOnly, Secure and SameSite (D1); each answer is `no-store` (D10). The confirm page with a made-up token
  must never set a session cookie (B7): the site's own path, the first that answers among `/confirm` beside each sign-in
  page found and `/sign-in/confirm`. A missing confirm page is a warning
  until every site has the route.
- Admin (`/admin`, and the pages the site's registry entry names in `signIn.admin`, `./sites`: dustinedwards.info's
  `/lab-bench`, txasm's `/admin/access`, all of Desk and the Portal): a request with no sign-in gets a redirect to
  `*.cloudflareaccess.com` or a 401/403, never the page (G1; another redirect is a warning), with `no-store` and, on
  anything but a redirect, `noindex` (D10). A declared page that answers 404 or 5xx is an error, not skipped.
- MCP (`/mcp`, and the servers the entry names in `signIn.mcp`, such as Foxhound's merchant and admin servers): the
  401 names its `resource_metadata` and that metadata names the
  server and its authorization server (H1, RFC 9728); the authorization server offers PKCE `S256` only (H2) and Client
  ID Metadata Documents (H4), per the MCP authorization spec of 2025-11-25.

Findings print as `::error title=<item>::<url> <detail>` (cookie names, never values); exit 0 clean, 1 on an error, 2
when the site does not answer. `test/sign-in-live.test.mjs` plants each gap in a fake site.

## The Turnstile widget

`./turnstile` loads Cloudflare Turnstile, the bot check on a public form that sends email, so no site keeps its own copy.

```js
import { TURNSTILE_ORIGIN, mountTurnstile } from "@dustinedwards/site-runtime/turnstile";
// The CSP sources: { script: [TURNSTILE_ORIGIN], frame: [TURNSTILE_ORIGIN] }
useEffect(() => mountTurnstile(ref.current, siteKey), [siteKey]);
```

- The script loads once per page (`render=explicit`, so it never renders a widget of its own), and a load that fails is
  tried again on the next mount. The returned function removes the widget; called before the script loads, nothing renders.
- The widget is Cloudflare's flexible size: it fills the element's width (300px at least), so it lines up with the form's
  inputs and buttons.
- The widget leaves its token in a hidden `cf-turnstile-response` input inside the element, so the form sends it with its
  fields. `{ onToken }` is for a form that sends it another way, such as Better Auth's `x-captcha-response` header.
- Browser only. The token is checked on the server, by `./sign-in`'s captcha plugin, or for any other form by
  `verifyTurnstile`.

```js
import { verifyTurnstile } from "@dustinedwards/site-runtime/turnstile";
const check = await verifyTurnstile(form.get("cf-turnstile-response"), env.TURNSTILE_SECRET_KEY, {
  remoteIp: request.headers.get("cf-connecting-ip"),
  hostname: url.hostname, // optional: the widget ran on this site
  action: "estimate", // optional: the widget's data-action
});
if (!check.ok) return refuse(check.errors);
```

`verifyTurnstile(token, secret, { remoteIp, hostname, action, timeoutMs })` fails closed and never throws. Only
Cloudflare's `success: true` (with the expected `hostname` and `action`, when given) is `ok: true`. No secret, no token or
one over 2048 characters, siteverify unreachable, slow past `timeoutMs` (10 seconds) or answering an error status or
something that is not JSON: each is `ok: false`, with `errors` holding Cloudflare's codes or one of `missing-secret`,
`missing-input-response`, `siteverify-unreachable`, `not-success`, `hostname-mismatch`, `action-mismatch`. Never wrap it
in a catch that returns a pass.

**Tests.** `test/turnstile.test.mjs`, against a fake document and a fake siteverify.

## Starting a Claude Code routine

`./routine` is how a site starts work on Dustin's Claude subscription: a POST to a routine's API trigger. Anthropic allows
subscription sign-in only in Claude Code and its own apps, so a site that wants model work without an API key starts a
routine, which does the work in Claude Code and hands the result back to the site.

```js
import { fireRoutine, routineConfig } from "@dustinedwards/site-runtime/routine";
const config = routineConfig(env.AI_ROUTINE_URL, env.AI_ROUTINE_TOKEN);
if ("missing" in config) return config.missing;
const fired = await fireRoutine(config, "job: ...");
```

- The URL must be `https://api.anthropic.com/v1/claude_code/routines/trig_.../fire`, so the token only goes to Anthropic.
  The token comes from the routine's API trigger at claude.ai/code/routines and is a Worker secret.
- `fireRoutine` never throws. Its `outcome` is `started` (with `sessionId` and `sessionUrl`), `rate_limited` (429, with
  `retryAfter`), `unavailable` (5xx, retry later), `refused` (4xx, do not retry), `unreachable` (no connection was made)
  or `unknown` (a timeout or dropped answer: the session may exist, so it is never retried).
- Each fire is a new session and the endpoint has no idempotency key, so `fireOnce(store, jobKey, config, text)` records
  each job before it fires and refuses a second fire for the same key unless `force` is set or the record is older than
  `refireAfterMs`. The store needs an atomic `add`, so it is D1 or a Durable Object, never KV (eventually consistent:
  two fires from two locations both read nothing). A reservation older than 10 minutes, left by a worker that died
  mid-fire, is reported as `unknown`: check whether a session started, then `force`.

```js
import { d1FireStore, fireOnce, ROUTINE_FIRES_SQL } from "@dustinedwards/site-runtime/routine";
// A migration: ROUTINE_FIRES_SQL, `routine_fires (key TEXT PRIMARY KEY, value TEXT NOT NULL)`.
const fired = await fireOnce(d1FireStore(env.DB), `newsletter:${issueId}`, config, "job: ...");
```

- No caller-side throttle, on purpose. The limits (30 fires an hour per routine, 100 per account) are counted across
  every caller of one routine and one account, which no single caller can see, so a local count would refuse fires
  Anthropic allows or allow ones it refuses. Its 429 is cheap, starts no session and carries `retryAfter`, and
  `fireOnce` frees the job key on it, so the job waits for the next tick.

## Choosing subscription or API for AI work

`./ai-engine` decides which engine does a job: Dustin's Claude subscription (a routine, `./routine`, async) or the Anthropic
API (`./anthropic`, sync). The site keeps the settings; this module normalizes them and runs the job.

```js
import { normalizeSettings, runAi, costMicros } from "@dustinedwards/site-runtime/ai-engine";
const run = await runAi({
  settings: normalizeSettings(stored), // { master, features, apiCapMicros }
  feature: "seo",
  spentMicros, // the API spend this month
  routine: () => fireOnce(d1FireStore(env.DB), jobKey, config, prompt),
  api: () => structured(env, "carrel", request, schema, { feature: "seo" }),
});
```

- Settings: `override` ({ engine, until }) beats everything until its date. `master` is `subscription`, `api` or `auto` (default `auto`); `features` overrides it per feature; `apiCapMicros`
  is the month's API spend (millionths of a dollar) at which the API closes, 0 for no cap.
- `subscription` only fires the routine. `api` only calls the API. `auto` fires the routine and, when it certainly started
  nothing (`rate_limited`, `unavailable`, `unreachable`, `refused`), calls the API; the result's `fellBack` says why. An
  `unknown` fire never falls back, since a session may exist.
- At the cap, `api` uses the routine and `auto` stops falling back.
- Subscription usage cannot be read (claude.ai/settings/usage is the only meter), so `auto` reacts to a refusal and cannot
  see remaining quota.
- `costMicros(model, usage)` prices a call from `PRICES` (list prices read 2026-11-11): `cacheWrite` is five-minute cache
  writes, `cacheWrite1h` one-hour ones (2x input), and Haiku 5.5's `long` price applies to each request whose prompt
  (input, cache reads and both cache writes) is over 100,000 tokens. `./anthropic` splits the response's
  `cache_creation` by TTL and keeps the over-the-line requests in `usage.long`, so its `usage` goes straight in; a usage
  without `long` is priced as one request. `priceOf(model)` finds a price with or without the id's -YYYYMMDD date. This is the network's one price table:
  a site prices its calls here, never in a copy. Every active model in `./anthropic` `MODELS` has a price (a test checks).

**Tests.** `test/ai-engine.test.mjs`.

## The operator API

`./operator` is the door Capsid reaches a site's operations through (Capsid's `src/site-operator.ts`): `POST {tool, args}`
with `Authorization: Bearer <token>` runs one of the site's named tools, and `GET` with the same bearer lists them.
Capsid Admin's backups (check, and back up now) call `backup_status` and `backup_media` on every site through it.

```js
import { operatorResponse } from "@dustinedwards/site-runtime/operator";
return operatorResponse(request, {
  token: env.OPERATOR_TOKEN,
  limiter: env.RATE_LIMITER,
  tools: {
    backup_status: { description: "Reads the backup state now.", run: () => backupStatus(env) },
    backup_media: {
      description: "Runs the files backup now.",
      run: async () => ({ files: await backupFilesNow(env) }),
    },
  },
});
```

- The bearer is the whole boundary: compared in constant time (`./compare`), never echoed or logged. Unset or under
  `MIN_TOKEN_LENGTH` (32) closes the route with a 503; a wrong or missing one is a 401 and an `authn_login_fail` line.
- Authentication comes before the rate limit (`OPERATOR_RULES`, 30 a minute, refused when the counter is unavailable),
  so an anonymous flood never spends the operator's allowance.
- The body is read to `OPERATOR_BODY_MAX` (4 KiB). An unknown tool is a 400 naming the tools there are; a tool that
  throws `OperatorError` is a 400 with its message; any other throw is a 500 saying only `The tool failed (ref xxxxxxxx)`
  with the error in the `operator_tool_failed` line under that ref (ASVS 16.5.1). A tool's return is sent as `{ok: true, data}`.
- Every answer is JSON, `no-store` and `noindex`. The route is not under `/admin`, so Access does not cover it.
- `callOperator(url, token, tool, { args, fetch, timeoutMs, signal, userAgent })` is the caller's side (Capsid's
  `src/site-operator.ts` wraps it with its allowlist): `POST {tool, args}` with the bearer, `redirect: "manual"`, five
  minutes by default (`OPERATOR_CALL_TIMEOUT_MS`). It never throws and answers `{ ok, status, data, error }`, `error` one
  line ("backup_status answered 401: ...", "... did not complete: ...") with the token blanked.

## The cross-site check

`./origin` refuses a cross-site request that changes something, on the routes no framework check covers. React
Router checks the Origin of a document's action, but a resource route (no default export: an API endpoint, a form post
answered with a redirect, an admin JSON route) never reaches that check, and a Worker route outside React Router has
none (dustinedwards.info's admin middleware and theme route).

```js
import { refuseCrossSite } from "@dustinedwards/site-runtime/origin";
const refused = refuseCrossSite(request, SECURITY_HEADERS); // null for GET, HEAD, OPTIONS and a same-origin request
if (refused) return refused;
```

- `refuseCrossSite(request, headers?, { sameSite? })` reads Fetch Metadata first (OWASP CSRF Prevention Cheat Sheet): a
  non-safe method goes on when `Sec-Fetch-Site` is `same-origin` or `none`, or `same-site` with `sameSite: true` (a
  sibling subdomain the site trusts), and is refused for `cross-site`, `same-site` otherwise and any other value. With no
  `Sec-Fetch-Site` (an older browser) it falls back to `originVerdict`.
- `isolationVerdict(request)` is the opt-in resource isolation policy ([web.dev](https://web.dev/articles/fetch-metadata))
  for signed-in routes: `{ ok, reason }`, allowing no Fetch Metadata, `same-origin`, `same-site`, `none`, and a GET
  navigation that is not into an `<object>` or `<embed>`; a cross-site image, script or post is refused. Log what it
  would refuse first, then return `originRefusal` on `!ok`.

- `originVerdict(origin, requestUrl)` is `{ ok, reason }`: an absent Origin passes (`absent`; only non-browser clients
  and a no-script form post omit it, and a hostile page cannot make a browser leave it out), the request's own origin
  passes (`same-origin`), and anything else is refused (`cross-origin`), the string `"null"` of a sandboxed frame
  included. The request's own origin, not a configured one, so the check holds on workers.dev, a preview and the live
  domain alike.
- `originRefusal(headers)` is the 403: `ORIGIN_REFUSAL` as plain text, `no-store`, saying nothing about the route.

## Who may see a draft

`draftGate(row, canSeeDrafts, { isDraft? })` (`./draft-gate`) is the one check a loader makes before it renders a row
that may not be public yet. A missing row and a draft the viewer may not see are the same 404 (a thrown `Response`,
`no-store`), so a visitor cannot tell a draft from nothing. `canSeeDrafts` (the site's admin check) runs only for a
draft, so a public page never verifies an Access token. A draft is `status === "draft"` unless `isDraft` says otherwise.

```js
import { draftGate, draftRobots } from "@dustinedwards/site-runtime/draft-gate";
const { row: page, draft } = await draftGate(await getPage(db, slug), () =>
  isAdminViewer(env, request),
);
// render <DraftNotice show={draft} /> (capsomer/react/draft-notice); meta: [...draftRobots(draft)]
```

`draftRobots(draft)` is the `noindex` robots meta a draft page carries, or nothing.

## One address per page

`slashRedirect(request, { except })` (`./url`) sends `/x/` to `/x` with its query, so a page is not indexed, cached and
counted twice: 301 for GET and HEAD, 308 otherwise (a form body survives). "/" is never redirected, nor a path in
`except` (exact, or a prefix written with a trailing `*`). The Location is absolute on the request's own origin, so
`//attacker.example/` cannot become a protocol-relative redirect off the site. Null when there is nothing to redirect.

```js
import { slashRedirect } from "@dustinedwards/site-runtime/url";
const redirect = slashRedirect(request, { except: ["/api/*"] });
if (redirect) return redirect;
```

`canonicalRedirect(request, { host, except })` is the whole canonical address in one hop: plaintext to https (not on
localhost), `www.<host>` to `host` when `host` is given, and the trailing slash, so `http://www.example.com/x/` is one
redirect to `https://example.com/x`, never a chain. Sent `private, no-store`: the edge key holds no scheme, so a stored
redirect would loop. Use it first in the gateway in place of separate https, www and slash redirects.

**Pages removed on purpose.** `goneResponse(request, gone)` answers 410 Gone for a path on the site's list, so a
crawler drops it sooner than a 404 and a reader is told it was not a typo. An entry is an exact path, a prefix written
with a trailing `*`, or a RegExp; a trailing slash is ignored. The body is Capsomer's error-page sentence in plain text
unless `body` is given. A site that renders its own 410 page (Capsomer's `ErrorPage` does) tests `pathListed(path, gone)`
in its loader and throws its own 410 instead. Null when the path is not on the list.

```js
import { goneResponse } from "@dustinedwards/site-runtime/url";
const GONE = ["/blog/withdrawn-post", "/old-shop/*", /^\/wp-content\/uploads\/2017\//];
const gone = goneResponse(request, GONE);
if (gone) return gone;
```

**Renamed slugs.** `renameRedirect(request, { prefix, renames })` sends a renamed slug to its new one in one 301 (308
for other methods), keeping what follows the slug and the query: `/blog/old/comments?page=2` to
`/blog/new/comments?page=2`. `renames` is the site's table (old slug to new) or a lookup, sync or async, that returns
null for a slug never renamed, such as a query on a `post_redirects` table. A chain (a to b, b to c) is followed to its
end, so the reader takes one hop, and a loop throws. Sent `private, no-store`, so a rename that is undone is not held in
a browser. It resolves to null when nothing matches; it does not answer React Router's `.data` requests, so a loader
that serves a renamed slug calls it too.

```js
const moved = await renameRedirect(request, {
  prefix: "/blog/",
  renames: { "spring-update": "spring-update-2026" },
});
if (moved) return moved;
```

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
  the same everywhere: `siteApiMaintenanceJob(run)` ("site-api-maintenance", every minute, 50 s: site-api's `runMaintenance`; `carrelSchedulesJob`, which it replaces, goes once no site calls it), `backupJob(run, { name,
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

## AI caps

`./ai-caps` keeps an AI feature's bill bounded, split by where the count lives. The exact cap is a Durable Object:
`DailyBudget` (`./ai-caps/durable-object`) counts one site-wide window and refuses the use past `limit`. `consume(limit,
"day" | "month")` and `peek()` are synchronous SQL inside, so a race cannot over-spend (not the `ratelimit` binding, which
is eventually consistent, or KV, which races). A Worker that already has a class, as dustinedwards.info's extends the
rate limiter, calls the same functions (`consume(sql, windowKey("day", now), limit)`) from its own methods. A cap that
is only a courtesy is `kvCounter(kv, "ai:cap:", cap, { window })`: `exceeded()` before the call, `record()` after, a
documented soft cap whose read-modify-write can lose one use. `reserveSettle({ reserve, settle })` is for a cost only
known when the call ends (Foxing's companion, per reader per day): it reserves the worst case in one atomic statement,
runs, and settles to the real cost; a call that throws keeps its reservation, since the model may have been billed.
`pacedAllowance(dailyLimit, burst, now)` turns a flat daily ceiling into a share of the day, so a flood is refused for
minutes and not until midnight, and `secondsPerPacedUnit` is its honest Retry-After. Prices are not here: `PRICES` and
`costMicros` in `./ai-engine` are the one table, so a site stops copying its own.

## An ask box

`./ai-ask` is what sits between the model and the reader of a public ask box, from dustinedwards.info's Ask.
`takeSseFrames(buffer)` splits an event stream into parsed frames and the unfinished rest, with `answerDelta` and
`finishReason` reading a completion frame (OpenAI's shape, which AI Search streams). `answerKey(question)` is the cache key
of an answer, the SHA-256 of the lowercased, whitespace-collapsed question with no stemming, so differently worded
questions never share one. `guardAnswerStream(upstream, { resolveVisible, citedSlugs, noAnswerText })` shows the answer a
paragraph at a time, each checked whole with `checkProse` first. An empty, unreadable or missing `chunks` frame, or one
citing what a reader may not see, refuses the whole answer, and so does a paragraph with a high-severity finding; an answer
the model did not finish is shown as far as it got, then a `cut` event. `onRefused` and `onCut` say which answers must
not be cached. The site keeps its prompt, its retrieval, and what a citation means.

## Newsletter

`./newsletter` is a double opt-in list, from Germomics. `newsletter({ store, keys, send, origin })` answers `request(email)`
(mails a link; an address already on the list, or one mailed in the last ten minutes, gets the same "sent", so the form
reveals nothing), `check(token)` (read only, for the page's GET, because mail scanners open every link), `confirm(token)`
(the POST) and `unsubscribe(token)`. The link is a signed token over the address and the row's `confirm_sent_at`, so it
works once, a newer link voids an older, and a used link cannot undo a later unsubscribe. A signup never resubscribes an
unsubscribed address without the confirmation. The site writes the four store functions over `SUBSCRIBERS_SQL`'s table and
renders the mail in its own words.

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

## The Access request check

`./access` checks the token Cloudflare Access signs for each request it lets through. It verifies with `./access-login`'s
WebCrypto JWT check (`verifyJwt`, which `verifyIdToken` wraps), so there is no JWT library.

```js
import { verifyAccessRequest } from "@dustinedwards/site-runtime/access";
const verdict = await verifyAccessRequest(request, {
  teamDomain: env.ACCESS_TEAM_DOMAIN,
  audience: env.ACCESS_AUD,
  cookie: true,
});
if (!verdict.ok) return refuse(verdict.reason);
const email = typeof verdict.claims.email === "string" ? verdict.claims.email : null; // a person
const service = typeof verdict.claims.common_name === "string" ? verdict.claims.common_name : null; // a service token
```

- The token is the `Cf-Access-Jwt-Assertion` header, or with `cookie: true` the `CF_Authorization` cookie when there is no
  header (the cookie rides on every path of the host; the header only on paths the application covers).
- RS256 is pinned. The issuer must be `https://<team domain>` exactly, with no trailing slash; the team domain may be kept with
  or without the scheme and a trailing slash. The audience is the application's tag. Expiry and not-before allow 60 seconds
  of skew.
- A refusal names its reason: `not-configured`, `no-token`, `malformed`, `algorithm`, `unknown-key`, `signature`, `issuer`,
  `audience`, `expired`, `not-yet-valid`. A pass returns the token's claims.
- The keys come from `https://<team domain>/cdn-cgi/access/certs`, cached per isolate. A kid not in the cache refetches, at
  most once every 30 seconds, so a forged kid cannot hammer the endpoint. A key set that cannot be fetched **throws**: an
  outage is not a refusal.
- What a refusal shows stays with each site.

`accessAdmin` is the admin check txasm, Foxing, Foxhound and Germomics had each copied:

```js
import { accessAdmin, accessSignInUrl, safeAdminNext } from "@dustinedwards/site-runtime/access";
const admin = await accessAdmin(request, env); // ADMIN_EMAIL (main admin) and CO_OWNER_EMAILS
const same = await accessAdmin(request, env, { admins: [session.user.email] }); // Access must name this signed-in user
if (!admin) return redirect(accessSignInUrl(request)); // /admin/access?next=<this page>
```

- `accessAdmin(request, env, { admins })` is `{ email }` or null and never throws. The token is the header or the
  `CF_Authorization` cookie; its email, trimmed and lower-cased, must be in `admins` (a list or a comma-separated
  string, compared in lower case; default `adminEmails(env)`). An empty list admits nobody. Keys that cannot be fetched
  are null, logged as `access_keys_unreachable`.
- Local development: `ACCESS_DEV_BYPASS="1"` passes the first admin with no token, and only on a `localhost` URL, so a
  stray copy of the setting in production does nothing.
- The network's one admin model: `ADMIN_EMAIL` is the main admin, the only address that may change who is admin, and
  `CO_OWNER_EMAILS` (comma-separated) are co-owners, who have full use and no say over admins. `adminRoster(env)` is
  `{ admin, coOwners, all }`, trimmed and lower-cased; `adminEmails(env)` is `all`; `isAdminEmail(env, email)` is
  admin-or-co-owner and `isMainAdmin(env, email)` is the main admin only (gate anything that changes admins with it).
  An unset `ADMIN_EMAIL` admits nobody, co-owners included. There is no other setting name: `ADMIN_EMAILS` is not read.
  Both are Worker secrets set in Cloudflare.
- `AccessSecrets` is the type a site's `Env` extends: `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `ACCESS_DEV_BYPASS?`.
- For a site whose Access application covers one path (txasm: `/admin/access`, which sets the domain-wide cookie and
  comes back), `accessSignInUrl(request, { path })` is that path with the current page as `next`, and
  `safeAdminNext(next, { prefix, path })` is where to land after it: `next` when it is under `prefix` (`/admin`) and not
  the Access path, else `prefix`.
- Admin idle limit: `adminIdle(request, { idleSeconds })` ends an admin's Access session after `ADMIN_IDLE_SECONDS`
  (an hour) without a request, NIST SP 800-63B-4's inactivity timeout at AAL2; Access itself has session lengths but
  no idle timeout, and its 24 hours stays the overall limit. A site calls it in its Worker's fetch for admin paths,
  before the app: `{ idle: true, response }` is a redirect to Access's logout (`ACCESS_LOGOUT_PATH`, which revokes the
  session everywhere), to return as is; `{ idle: false, cookie }` is the Set-Cookie (`__Host-admin-seen`) recording
  this request, to append to the app's response. The last request is that cookie's time when its HMAC, of the Access
  session (the token's `sub` and `iat`) and the time under `secret`, matches; otherwise the token's `iat`. A request
  with no Access token is `{ idle: false }`. Pass `secret`, a Worker secret only the server holds
  (`withAdminIdle(request, handle, { secret: env.ADMIN_IDLE_SECRET })`): `sub` and `iat` are in the token the browser
  carries, so without it whoever holds the token can sign a seen cookie with any time and never go idle. It is
  required, at least 32 characters: with a session to time and no secret, `adminIdle` throws, so a Worker missing its
  key fails on its admin paths rather than timing its admins with a cookie they could write. devkit's worker-deploy
  mints it (`generated-secrets: ADMIN_IDLE_SECRET`); a request with no Access token and no `session` needs none.

  A host whose own sign-in is not an Access token on each request (the Capsid Portal, on Access for SaaS with its own
  signed cookie) passes `session: { id, signedInAt }` in its place: `signedInAt` the sign-in time in epoch
  milliseconds, `id` an opaque value only the server can make (an HMAC of the session under a server secret), since the
  seen cookie is keyed by it. A cookie recorded for another session is ignored.

  Background requests do not keep an admin awake. A request with `X-Background: 1` (`BACKGROUND_HEADER`), which the page
  sets on its polling and refresh fetches, or with `Sec-Purpose: prefetch` (a speculative load the browser made, as from
  `./prefetch`'s rules) is checked like any other, so an idle session still ends on it, but it records nothing: an
  hour of a page polling with nobody at it is an idle hour. Only the fetches the page makes on its own carry the
  header; one a person's click starts does not. `Sec-Fetch-Mode` is no help here, since a poll and a click's fetch
  both send `cors`.

  `withAdminIdle(request, handle, { prefixes })` does both around the site's handler for paths under `prefixes`
  (default `/admin`; `["/"]` for a site that is all admin, as Carrel's Desk):

```js
return withAdminIdle(request, () => app.fetch(request, env, ctx), { prefixes: ["/admin"] });
```

A site with two Access apps (two tokens, as dustinedwards.info's `/admin` and `/lab`) runs one check per app, each
with its own `cookieName`, so moving between them never reads the other app's cookie as the last request. The default
stays `__Host-admin-seen`:

```js
const site = () => app.fetch(request, env, ctx);
const lab = () =>
  withAdminIdle(request, site, { prefixes: ["/lab"], cookieName: "__Host-lab-seen" });
return withAdminIdle(request, lab, { prefixes: ["/admin"] });
```

**Tests.** `test/html.test.mjs`, `test/compare.test.mjs` (both the XOR path and a stubbed `crypto.subtle.timingSafeEqual`)
and `test/access.test.mjs` (a key pair made in the test and a fake certs endpoint; `accessAdmin`'s case folding, its
localhost-only bypass, its refusal when the keys cannot be fetched, and `adminIdle`'s timing). Each PLANT test fails when the guard it
names is removed.

## Access drift

`site-runtime-access-drift` (`bin/access-drift.mjs`, logic in `./access-drift`) is the check for I2: it reads a
Cloudflare Access application's policies through the Cloudflare API and compares who they let in with the site's own
admin list, so a person removed from one and not the other is found.

```sh
CLOUDFLARE_API_TOKEN=... ACCESS_CLIENT_ID=... ACCESS_CLIENT_SECRET=... \
  npx site-runtime-access-drift --account <account id> --app "<application name>" --admins-url https://example.com/admin/access-drift
```

- The token needs Access: Apps and Policies Read on the account (and Zero Trust Read when a policy uses an email
  list). It goes to api.cloudflare.com in the Authorization header only and is never printed. `--account` may be left
  to `CLOUDFLARE_ACCOUNT_ID`. The application is found by its exact name.
- Who an Allow policy lets in: its include rules less its exclude rules. An `email` rule is one address, an
  `email_list` rule the addresses on that Zero Trust list, a `group` rule that Access group's include less its
  exclude, read the same way. A reusable policy listed without its rules is read on its own. Any other include rule
  (an email domain, everyone, an identity provider's group) and any Bypass policy lets in people no list can name, so
  it is reported and counts as drift. Require rules only narrow and are not read; Service Auth policies are not people.
- The site's list comes from the site, so no copy of it is kept in GitHub. The site serves it at a path its Access
  application covers (`ADMIN_LIST_PATH`, `/admin/access-drift`, or its own) with `adminListResponse(request, env, {
  admins: adminEmails(env) })`: a GET that Access let through with a service token (a verified Access token for the
  application, `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`, naming a `common_name` and no person; with `clientId`, that token
  alone) gets `{ salt, hashes }`, a fresh random salt and the SHA-256 of `salt:address` for each admin (`adminHash`).
  Anything else is 404. The job reads it with `--admins-url` and the service token's `ACCESS_CLIENT_ID` and
  `ACCESS_CLIENT_SECRET` (sent as `CF-Access-Client-Id` and `-Secret`; a redirect means Access refused it), hashes each
  address Access lets in with the same salt and compares (`fetchAdminList`, `accessDriftHashed`). The service token is
  let in by a Service Auth policy on the application, which the check does not read as people. On your own machine,
  `ADMIN_EMAIL` with `CO_OWNER_EMAILS`, or `--admins-file` (one address per line or comma-separated, `#` comments) stand in for the site.
  Addresses compare in lower case.
- Each difference prints as `::error title=I2 access drift::<address or rule> ...`, the address masked
  (`d***@example.com`) because a public repo's Actions logs are public; `--show-addresses` prints it whole on your own
  machine. The difference is one of: let in by Access but not an admin, an admin Access does not let in (from the
  site's hashes only a count: "1 of the app's 3 admins is not let in by Access"), or an open rule. Exit 0 when they
  match, 1 on drift, 2 when it cannot run (no token, no service token, no such application, an API refusal, an empty
  list).

A site runs it daily through devkit's reusable `access-drift.yml`, which fails while a secret or input is missing (no
skip-and-pass), with a caller of a few lines (devkit `examples/access-drift-caller.yml`):

```yaml
name: access-drift
on: { schedule: [{ cron: "17 6 * * *" }], workflow_dispatch: {} }
jobs:
  drift:
    uses: DrDustinEdwards/devkit/.github/workflows/access-drift.yml@<full sha> # vX.Y.Z
    with:
      {
        app: example-login,
        admins-url: "https://example.com/admin/access-drift",
        account: "${{ vars.CLOUDFLARE_ACCOUNT_ID }}",
        site-runtime-ref: v0.59.0,
      }
    secrets:
      {
        ACCESS_READ_TOKEN: "${{ secrets.ACCESS_READ_TOKEN }}",
        ACCESS_CLIENT_ID: "${{ secrets.ACCESS_CLIENT_ID }}",
        ACCESS_CLIENT_SECRET: "${{ secrets.ACCESS_CLIENT_SECRET }}",
      }
```

A failed run is the alert. `test/access-drift.test.mjs` runs it against a fake API: direct addresses, a group with its
own exclude, an email list, a reusable policy, a domain rule and a Bypass policy; and the site's hashed list, served to
a service token only and compared by hash.

## What the check requires

`checkSecurityHeaders(headers, { site })` grades a real response against the site's registry entry: the set
`buildSecurityHeaders({ site: entry })` builds, and the opt-ins it declares. Without `site`, `standard` is the floor (default
`STANDARD_SECURITY_HEADERS`) and each opt-in may be passed by name. Each result names the checklist item it proves (`id`:
T2, H1, C4 ...); a `warn` result fails nothing, and `failures` leaves it out.

- Every header in the set, at least as strict: HSTS at least the set's age (and `includeSubDomains` when the set has it),
  framing refused, every feature the set denies denied, and every other header, Referrer-Policy included, exactly the
  set's value. COOP and COEP only on HTML, the kinds they govern; CORP may be `cross-origin` on the kinds `corpFor` names.
- A charset on a text or XML Content-Type; no header from OSHP's remove list (`Server: cloudflare` aside, which
  Cloudflare adds); no deprecated header (`X-XSS-Protection`, `Expect-CT`, `Feature-Policy`).
- Every Set-Cookie `Secure` and with `SameSite` (Strict or Lax, or None with Secure); `HttpOnly` on one whose name says
  session, auth, token, sid, login, csrf or state; a `__Host-` or `__Secure-` prefix unless the entry declines it by
  name; and a response that sets one is `no-store` or `private`. With `upload: true`, the file is `nosniff` and inert (A3).
- An **enforced** Content-Security-Policy, sent once (two headers arrive joined by a comma) with no directive written
  twice. A Report-Only policy alone fails: it blocks nothing.
- A script source list with no `'unsafe-inline'` (unless the site declares `inlineScripts`) or `'unsafe-eval'` in any
  case and no known allowlist-bypass host; `script-src-elem`, `script-src-attr` and `worker-src`, when present, too.
- No `broadSource` in any fetch directive (C5), and no effective `'unsafe-inline'` on style-src unless the site declares
  `inlineStyles` (C11).
- On a registry site, S2 (Integrity-Policy or its Report-Only form, blocking scripts), C3 (`'strict-dynamic'` beside a
  nonce or hash, or `script-src 'none'`), C7 (`require-trusted-types-for 'script'`), C9 (`default-src 'none'`) and I3
  (COEP or its Report-Only form): an error unless met or declined in `deviations` (a warning). A declared opt-in is held
  to its form (a `"report-only"` one read from the Report-Only policy or header) and no deviation excuses it.
- `object-src 'none'`; `base-uri` and `frame-ancestors` `'none'`, or also `'self'` when the site declares `baseUriSelf` or
  `framedBySameOrigin` (with no `site`, either); `form-action` `'self'` or `'none'` when set (an OAuth consent page leaves
  it out on purpose; `'self'` may be followed by the declared `formTargets`); both report sinks, on a registry site
  `/csp-report` and the group `csp-endpoint` (C14); and a `Reporting-Endpoints` that names, with an https URL, every
  group a header reports to: the policy's `report-to`, COEP's `report-to` and Integrity-Policy's `endpoints` (M1).

`checkSecurityTxt({ url, origin, status, headers, body })` grades `/.well-known/security.txt` the same way (D1-D4).

`style-src-attr 'unsafe-inline'` is allowed: several sites emit inline style attributes, and styles cannot run code.

## The speed check

`npx site-runtime-speed --origin https://example.com [--from <host>] [--max-pages 40] [--kind site]` fetches a sample of
the sitemap's pages and checks caching, compression, redirects and Server-Timing, and reads PageSpeed Insights for the
home page. `PSI_API_KEY`, when set, is the PageSpeed Insights key; without one Google's shared quota may refuse. The
header of `bin/speed.mjs` lists the items and the exit codes.

## The live check

`site-runtime-security --origin <origin> [--from <origin>]` (the package's bin) checks one deployed site against its
registry entry, the contract devkit-live runs: `--origin` is the site's address and `--from` where it is served now
(a site before its domain cutover: `--origin https://example.com --from https://example.workers.dev`). Each finding is a line
`::error title=<item>::<proof URL> <detail>` (or `::warning`), the item a checklist id; exit 0 means no errors, 1 errors,
anything else that it could not run.

It makes about 25 requests, one at a time, never following a redirect: `/` (graded with its policy, and fetched twice when
it carries a nonce, which must differ and be on every nonced element; an off-site script or stylesheet without
`integrity` is a warning), a page from `/sitemap.xml` and its trailing-slash twin (the redirect hop must carry HSTS), the
`www.` host for a bare domain, a hashed asset and one other static file the home page names, the asset's `.map` (404), a
missing path, a file under the entry's `uploads` prefix (A3), a cacheable-looking path under `/account/` (X3: not a
cached 200), `http://` (a same-host 301 or 308 to https, workers.dev included),
`/.well-known/security.txt` (`checkSecurityTxt`), HEAD and OPTIONS on `/`, TRACE (405 or 501), an unknown method (400,
405 or 501), GET and OPTIONS with a foreign Origin (R5: no echoed or `null` Allow-Origin, no `*` with credentials), and
`/.git/HEAD` (404), `/.env`, `/.dev.vars` and `/wrangler.jsonc` (never 200). A `::notice` line is a family deviation and
counts as nothing. A redirect to Cloudflare Access is a warning that the page is behind Access, and on that host
Access's own 4xx answers (its no-cache pair, none of the site's set) and its sign-in redirect's echoed Origin are not
graded as the site's; security.txt behind it is an error. A workers.dev host follows one rule (A6): it is noindexed
while, and only while, the entry's `oldSite` still serves the live old site (bsw: biosciencewriters.com), and a
workers.dev copy of a site whose origin is elsewhere is always noindexed. An origin not in the registry is graded
against the bare standard, with a warning.

## The signed-in crawl

The live check sees only the sign-in redirect of an app behind a sign-in. `./signed-in-crawl` lets the app grade the pages
behind it itself, where its credential already lives, and publish the result as a report devkit's scoreboard reads (the
reported check `signed-in-security`, devkit `live/areas.json`); GitHub never holds the credential. Capsid's Portal and
Carrel's Desk run it on a schedule.

```js
import {
  crawlApp,
  guardedCrawl,
  signedInReport,
  signedInReportResponse,
  SIGNED_IN_MISSING_PATH,
  SIGNED_IN_REPORT_PATH,
} from "@dustinedwards/site-runtime/signed-in-crawl";

const result = await guardedCrawl(() =>
  crawlApp({
    origin,
    fetch: ownHandler,
    headers: { Cookie: session },
    pages: ["/", SIGNED_IN_MISSING_PATH],
    json: ["/api/x"],
    actions: ["/api/act"],
  }),
);
const report = signedInReport({ [origin]: result }, { at: new Date(), ref: "app abc123" }); // store it; serve it with signedInReportResponse(body)
```

`crawlApp` sends GETs with navigation Fetch Metadata to each page and grades the response with `checkSecurityHeaders`
against the app's registry entry (the policy on HTML), then grades the first same-origin script a page names and each
`json` read. Each `actions` path gets a `text/plain` and a form POST, which must be 415 (R4, `requireJson`). Each
cross-origin subresource a page names is a warning (I3: what COEP or `default-src 'none'` must allow). A redirect, 401 or
403 on the first page makes the result `error`, never a pass, as does a throw inside `guardedCrawl`. Findings name a URL,
a status and an item, never a body, a cookie or a token.

## Static assets: the `_headers` file

Cloudflare's asset server answers a static file without running the Worker, so the Worker's header set never reaches
it. `headersFile(set, { paths, comment })` (`./headers`) writes the `_headers` file that carries the same set to those
files: `set` on `/*` minus any Content-Security-Policy (a page's policy names what that page loads and may carry a
nonce), then each entry of `paths`, a path pattern and the headers it adds or changes. Cloudflare joins a header that
two matching rules set, so a path that changes a header of the set first detaches the `/*` value with `! Name`.
`comment` lines lead the file as `# ...`. `charset: true` adds a `/*.css`-style rule per static extension giving its
Content-Type `charset=utf-8` on text, which the asset server leaves out, and `Cross-Origin-Resource-Policy: cross-origin` on
stylesheets, scripts, fonts and images (PNG, JPEG, WebP, AVIF, GIF, ICO and SVG; `corpFor`), so another origin or a
sandboxed frame may load them, and a link preview elsewhere may load a share card; a `paths` entry with
the same pattern is merged into that rule.

```js
import { headersFile } from "@dustinedwards/site-runtime/headers";
writeFileSync(
  "public/_headers",
  headersFile(SECURITY_HEADERS, {
    comment: "GENERATED by scripts/gen-headers.mjs. Do not edit.",
    paths: {
      "/assets/*": { "Cache-Control": "public, max-age=31536000, immutable" },
    },
    charset: true,
  }),
);
```

Every site writes it with the one bin, from its registry entry:

```sh
site-runtime-headers --site prelum --out specimen/dist/_headers --header "tdm-reservation: 1"
```

The file is `staticHeaders(entry, { headers }).file` (`./static-site`): `buildSecurityHeaders({ site })`, each `--header`
the site adds on top (Prelum's TDMRep header), `charset: true`, and the entry's `assets`: `paths`, the headers a pattern
adds (the build's content-hashed `/assets/*` immutable, CORP on shared images), and for a static site `policy`, its one
page policy built with its policy opt-ins, which goes on a `/*` rule of its own with its Reporting-Endpoints (to
`reportOrigin` when it reports elsewhere) and, beside it, the Report-Only policy carrying what the entry stages. A path
rule that sets its own policy (Prelum's diagrams) detaches the page's. `assets.skipWorker` records the patterns
`run_worker_first` leaves to the asset server, which get the set from this file alone: Capsomer `/assets/*`, Prelum
`/fonts/* /katex/* /images/* /diagrams/*`, Enarratio and Carrel's public page `/fonts/*`, and every file of the Capsid
explorer.

## The Worker in front of a static site

`staticSite(options)` (`./static-site`) is the whole Worker for a site served from Workers static assets (Capsomer,
Prelum's specimen, Carrel's public page, Enarratio's gallery, the Capsid explorer), so each gets what the rendered sites
get. In order: one hop to the canonical address (`canonicalRedirect`, with `canonical` as its options, or `false` for a
site whose pages end in a slash); Content-Security-Policy reports at `reportPath` (default `/csp-report`, limited by a
`CSP_REPORT_RATE_LIMIT` binding when there is one); `/health` (`health`, or `false` for none), `healthResponse` with
`sha` from the `DEPLOY_SHA` var that devkit's shared deploy sets (`sha-var: DEPLOY_SHA`), so its live gate sees the new
deploy serving before it checks the site; the prefetch rules at `/speculation-rules.json` (`prefetch` is
`speculationRules`' options, or `false`). Then the asset. A page gets the `Speculation-Rules` header, so Cloudflare's
generic rules are not the ones used; `Server-Timing` for the asset read; charset=utf-8 and any header of `headers` its
own `_headers` rules left out; and, on a 200, the `preload` Link header, which Early Hints answers with a 103. A path
with no file gets the 404 page (`notFound`, default `/404`) with status 404 and `private, no-store`, so no browser or
proxy keeps a "not found" after the page exists; a page answered to a request with a cookie is `private, no-store` too.
Every other file passes through untouched.

```js
// worker.mjs: the set its _headers file was written from (staticHeaders), with what the site adds on top
import { staticSite } from "@dustinedwards/site-runtime/static-site";
import { prelum } from "@dustinedwards/site-runtime/sites";
import { TDM_RESERVATION_HEADERS } from "@drdustinedwards/site-helpers/robots";
import { PAGE_PRELOADS } from "./headers.mjs";
export default staticSite({
  site: prelum,
  headers: TDM_RESERVATION_HEADERS,
  preload: PAGE_PRELOADS.header,
});
```

In wrangler, `run_worker_first` sends the Worker every page and leaves the hashed files to the asset server (for
example `["/*", "!/assets/*"]`); `not_found_handling` may be `"none"` or `"404-page"`.

## Adopting it

1. Add the site's entry to `sites.mjs`, build the set with `buildSecurityHeaders({ site: entry })` and apply it with
   `applyHeaderSet` on every response, redirects included (`applyHeaderSet(response, set)` rebuilds one whose headers are
   immutable and passes a WebSocket upgrade through), and write `_headers` for static assets with `site-runtime-headers`.
2. Build the policy with `buildContentSecurityPolicy` from the site's own list.
3. In CI, run `checkSecurityHeaders(headers, { site })` on rendered responses (see `test/worker/public-csp.test.ts` in
   dustinedwards-info).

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

## Members

The rules every app with staff shares (capsid docs/design/design-identity-roles.md). Each app keeps its own `members` and `member_audit` tables and its own titles; this module
holds the rules, with no I/O and no dependencies, so they are tested once.

Code checks permissions, never titles. A title is a named bundle of permissions on a layer:

| Layer | Title                        | Set by                                                       |
| ----- | ---------------------------- | ------------------------------------------------------------ |
| 0     | `primary_owner`, Dustin only | `PRIMARY_OWNER_EMAIL`, deployment configuration; never a row |
| 1     | `owner`                      | the Primary Owner, on the members page                       |
| 2     | the app's leads              | layers 0 and 1                                               |
| 3     | the app's members            | layers 0 to 2                                                |

```js
import {
  defineTitles,
  resolveActor,
  can,
  checkChange,
  defaultEndDate,
  auditRow,
  allowList,
} from "@dustinedwards/site-runtime/members";

const catalog = defineTitles({
  permissions: [
    "read",
    "use_lot",
    "record_run",
    "read_all_runs",
    "edit_inventory",
    "draft_procedure",
  ],
  titles: [
    {
      id: "lab_manager",
      label: "Lab manager",
      layer: 2,
      expires: true,
      permissions: [
        "read",
        "use_lot",
        "record_run",
        "read_all_runs",
        "edit_inventory",
        "draft_procedure",
        "manage_members",
      ],
    },
    {
      id: "lab_worker",
      label: "Lab worker",
      layer: 3,
      expires: true,
      permissions: ["read", "use_lot", "record_run"],
    },
  ],
});
const actor = resolveActor(accessEmail, rowFromD1, {
  catalog,
  primaryOwnerEmail: env.PRIMARY_OWNER_EMAIL,
  nowMs: Date.now(),
});
if (!can(actor, "edit_inventory")) return notFound();
```

- `resolveActor` reads the person's row, which the app loads uncached on every request, so a removal or an expiry takes effect
  on the next click. No row, a removed or expired row, or an unknown title returns null. The Primary Owner needs no row, and a
  row cannot lower them.
- `checkChange(actor, change, context)` is the one place the two rules live: **you manage only people below your own layer**,
  and **you grant nothing you do not hold**. It also refuses any change aimed at the Primary Owner's email, a title change
  without a one-line reason, and an end date past the title's default (shortening is allowed). Owners and the Primary Owner
  hold every permission the app defines and never expire.
- `defaultEndDate` is the first of the app's term end dates after today (after the current end date, to renew). It refuses when
  the Owner has not entered a future date yet, rather than inventing one. A row is valid through the whole of its end date in
  UTC; `reviewOpen` is true from three weeks before it.
- `auditRow` is the `member_audit` row, written in the same batch as the change, with `cloudflare: "pending"` until the sync
  answers. `allowList(rows, nowMs, catalog)` is the email list the app's Access group should hold; the sync itself is Capsid's (ruling 1:
  Capsid is the only holder of the Cloudflare token).

**Tests.** `test/members.test.mjs`. Each rule was planted broken once and seen to fail a test: a lead granting their own layer,
a bundle wider than the granter's, an Owner removing or demoting the Primary Owner (by an `owner` row and by a stray row under
his email), a peer managed, a removed or expired row admitted, the expiry boundary moved a day, an end date lengthened, a
two-line reason.

## The Access sign-in

Every MCP server in the family signs a person in through Cloudflare Access for SaaS (OIDC), one login for all of them, with
`./access-login`:

```js
import {
  accessSaas,
  newSignIn,
  authorizationUrl,
  finishSignIn,
} from "@dustinedwards/site-runtime/access-login";

// After consent: the verifier and nonce go in the provider's upstream state, server-side.
const signIn = newSignIn();
const { state, headers } = await env.OAUTH_PROVIDER.beginUpstream(approved.request, {
  data: signIn,
  headers: approved.headers,
});
return redirect(
  await authorizationUrl(saas, { redirectUri: `${origin}/callback`, state, ...signIn }),
  headers,
);
// On /callback:
const { request: original, data } = await env.OAUTH_PROVIDER.finishUpstream(request);
const signedIn = await finishSignIn(saas, {
  code,
  redirectUri: `${origin}/callback`,
  verifier: data.verifier,
  nonce: data.nonce,
});
if (!signedIn.ok || !isAdministrator(signedIn.email)) return refuse(original);
```

- The state of a sign-in in flight is not kept here: `@cloudflare/workers-oauth-provider`'s `beginUpstream` and
  `finishUpstream` hold it server-side, bind it to the browser and spend it once. Never put the verifier or the nonce
  in a cookie.
- Every endpoint derives from `ACCESS_TEAM_DOMAIN` (`https://<team>.cloudflareaccess.com`) and the SaaS app's client id.
  A missing setting makes `accessSaas` null, and the door stays shut.
- PKCE (S256) and an OIDC nonce on every sign-in. The code exchange gives up after 15 seconds
  (`token-exchange-unanswered`), so a hung Access does not hold the sign-in.
- The ID token is checked with WebCrypto against the SaaS app's keys, with no JWT library. It must be RS256, from the
  right issuer, for this audience, and within expiry and not-before (60 seconds of skew allowed). The nonce must match,
  `email_verified` must not be false, and an email must be present. An unknown kid refetches once, so a key rotation
  does not lock the door.
- Who may sign in is the caller's to decide; the module admits nobody by itself.

**Tests.** `test/access-login.test.mjs` runs against a key pair made in the test and a fake token endpoint. Each of these
checks was removed once and seen to fail a test: the signature, issuer, expiry, algorithm, nonce and `email_verified`
checks.

## The MCP login and the tool-call log

The MCP servers (Dustin Edwards Admin, Foxing Admin, Foxhound Admin, and Carrel with several people) sit behind `@cloudflare/workers-oauth-provider`
and share everything else in front of it: the consent page, the Access round trip, the administrator check, the
registration allowlist and the tool-call log. Each server passes what is its own:

```js
import { isAdminUser, loginHandler, registrationRefusal } from "@dustinedwards/site-runtime/mcp-login";

export const defaultHandler = loginHandler({
  name: "Sample Admin",
  scopes: { read: "sample.read", write: "sample.write" },
  about: "<p>Sample Admin runs sample.example.com. It will always be able to read. Changes need the box below.</p>",
  admit: isAdminUser,
});
// In the provider's options:
clientRegistrationCallback: ({ clientMetadata }) => {
  const why = registrationRefusal(env.DCR_REDIRECT_URIS, clientMetadata);
  return why ? { code: "invalid_redirect_uri", description: why } : undefined;
},
```

- `loginHandler` is the provider's `defaultHandler`: `/health`, the consent page and its form on `/authorize`, and
  `/callback`. The callback address is `PUBLIC_ORIGIN` (or the request's origin) plus `/callback`. A missing Access setting
  answers 503: not configured means not open.
- Least scope first: every grant holds the read scope, and the write scope only when the administrator ticks the box
  (it starts ticked only when the client asked for it). The grant's props are `{ email, scopes, client, clientId }`,
  `client` being the name the consent page showed, for the server's own log. The page says who publishes a CIMD client
  (its metadata URL's host) and that a registered client's name is its own claim.
- `admit` decides who is let in; `isAdminUser` is `isAdminEmail` (`ADMIN_EMAIL` or a `CO_OWNER_EMAILS` entry, without case), and an unset `ADMIN_EMAIL` admits nobody.
  A server with several people returns an object instead of `true` (Carrel's `{ personId }`): it admits, and its fields
  join the grant's props for the server to check again on every request. `admits: { refusal }` then says who
  is refused, in the redirect's error (default: the configured administrator). `wantsWrite(requested)`
  decides whether the write box starts ticked (default: the client asked for the write scope), and `health(env)` answers
  `/health` (default: `healthResponse({ sha: env.DEPLOY_SHA })` from `./health`, so an MCP Worker's /health is
  `application/health+json`, no-store and noindex, with the deployed commit when `DEPLOY_SHA` is set). `revokeExistingGrants: false` keeps the user's earlier grants for the same client (the
  provider's default revokes them), for a server whose two connectors share one client id.
- The consent POST must be `application/x-www-form-urlencoded` (else 415) and at most 64 KiB (else 413), read to the
  ceiling before it is parsed.
- The page is Capsomer's consent screen as HTML (its `cap-consent` classes: the card, the write grant's box, Allow and
  Deny side by side), so it looks like every other site's consent screen. site-runtime cannot depend on Capsomer, so
  `CONSENT_STYLE` is a minimal copy of that look. The page's one inline style is `CONSENT_STYLE`, rendered exactly, so the server's Content-Security-Policy trusts it by
  `scriptHash(CONSENT_STYLE)`. Give the page no `form-action`: the approve POST redirects through Access to whatever
  redirect URI the client named. A loopback callback or an app's own scheme (an app on the person's computer) gets a
  line saying so. `describeRedirect(uri)` is that check for a server with its own consent page: `{ host, local,
  warning }`, `host` the redirect's host (the scheme, as `cursor://`, for an app's scheme) and `warning` the line to
  show when `local`, else null.
- `loginHandler` refuses an authorization request with no PKCE `code_challenge` (400, before the consent page), whatever the client
  registered as: the provider requires it only of a public client, and OAuth 2.1 and MCP authorization require it of all.
- A refused registration says what the request named (its redirect URIs and `token_endpoint_auth_method`), so the server log shows the real payload.
- `registrationRefusal` allows a dynamic client registration only when it names one to five redirect URIs, each in the
  list exactly; the list is separated by commas or spaces and keeps only https callbacks, and an empty one refuses all. `DCR_CALLBACKS` holds the callbacks that are the same for every user (Grok, Grok
  Bot's Cursor-hosted one, ChatGPT's fixed one, Gemini Enterprise), for a server that registers them: pass
  `[...DCR_CALLBACKS, env.DCR_REDIRECT_URIS].join(",")`. `registrationLimited(request, env.OAUTH_KV)` counts each
  `/register` in KV (five an hour per address, thirty a day in all) and answers the 429; call it before the provider.
- `./audit-log` is the append-only tool-call log: export `ToolCallLog` as the Durable Object bound to `TOOL_CALL_LOG`,
  then `appendAudit(env, row)` before (`started`) and after (`finished`) each call, or once for a `refused` one, with
  `loggedArgs` and `loggedResult`. A string argument over 200 characters, or a structure over 1,000 characters of JSON, is stored as its length and a SHA-256 prefix, and credentials (Stripe, Anthropic, GitHub, JWT, Bearer) are cut from the arguments and the result (ASVS 5 v16.2.5).
  A row also carries the server's name and version, the OAuth client id and its name (`client_name`, the consent label such as "Grok Bot", from the grant's `props.client` or a person's `clientName`; the hash covers it only when it is set, so rows from before it still verify) and a correlation id (`correlationId(meta)`, the
  trace id of a `_meta.traceparent` when the client sent one), and a signed hash chain over the rows. Besides the call
  phases, `recordAudit` writes `sign-in`, `scope-challenge` and `rate-limited` rows; `loginHandler({ audit: { name,
  version } })` writes one per sign-in.
- **The chain and its key** (the design follows AWS CloudTrail's log file validation: a keyless chain, signatures that
  name their key, old public keys kept for checking). Each row's `hash` is SHA-256 of the row before's hash and this
  row's values; `sig` is an Ed25519 signature of it (RFC 8032) under a key derived (HKDF-SHA-256, RFC 5869) from the
  Worker secret `AUDIT_SIGNING_KEY`, and `key_id` names the key (`auditChainKey(secret)` gives its `id` and `publicKey`).
  The secret is required (at least 32 characters): without it nothing is written, every tool call is refused and
  `auditLogCheck` fails. Mint it in the deploy, `generated-secrets: AUDIT_SIGNING_KEY` (devkit worker-deploy); nobody
  ever sees it, and only its public key leaves the Worker. It has a new name so a site can mint it before it moves to
  0.85 (0.84 and earlier never read it); the earlier HMAC secret `AUDIT_CHAIN_KEY` is no longer read, so delete it.
  - **Re-anchoring.** When the log starts under a key that did not sign its newest row (its first key, or a new one),
    it first writes a `chain-key` row signed by the new key, `{ from, fromPublicKey, to, publicKey }`, whose hash covers
    everything before it. The chain never breaks, and the new key vouches for the old one. `from: null` is the move
    from the unsigned rows of 0.84 and earlier.
  - **Rotating** (a suspected leak, or a scheduled change): replace the secret with a fresh value nobody sees, then let
    the Worker start; the next start anchors. One command, from the Worker's directory:
    `node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64url'))" | npx wrangler secret put AUDIT_SIGNING_KEY --name <worker>`.
    Rows signed before stay checkable through the anchor and through each copy's `keys`.
  - **Checking.** `verifyAuditChain(rows, { keys, previous })` checks every hash and, given trusted public keys
    (base64url), every signature, and names the first row that fails with a `reason` (`hash`, `unsigned`, `unknown
    key`, `signature`, `key change`). A key is trusted when it is given or when an anchor signed by a trusted key names
    it; the key changes only at an anchor; an unsigned row passes only before a `from: null` anchor, so stripping the
    signatures and recomputing the hashes fails. Nobody without the secret can forge a row; code deployed to the Worker
    could, and the locked copies bound that to rows not yet copied. Nothing catches rows cut off the end.
- The log leaves the Worker and does not grow for ever: `exportAuditLog(env, env.AUDIT_BUCKET, { prefix, keepDays })`,
  run from the cron (`./cron`'s `runJobs`), checks each batch with the secret's public key and the keys its anchors
  vouch for, copies it to R2 as `tool-calls/<first>-<last>.json` (`{ previous, keys, verified, rows }`;
  `verifyAuditChain(rows, { keys, previous })` checks a copy on its own), and only then marks the rows copied and
  deletes the copied rows older than `keepDays` (`AUDIT_KEEP_DAYS`, 90). A batch that fails its check is still copied,
  as evidence, and logged. A row never copied is never deleted, and the newest row always stays, since the next one
  chains to it. Put a bucket lock rule on the prefix, as the backups have, so a copy cannot be changed or removed
  inside its period.
- `auditLogCheck(env)` goes in `/health`'s checks (`healthResponse({ checks: [auditLogCheck(env)] })`): level warn and
  alert, it fails when a call's `finished` row is 15 minutes late (the log stopped hearing of a call), when calls in
  the last hour pass `spikePerHour` (600), when rows have waited two days for a copy, when the last copy's chain check
  failed, or when `AUDIT_SIGNING_KEY` is missing or short. The daily check reads it (L8).

- **The owner page** (`./owner-page`, checklist A15 and L9). `loginHandler` serves `/owner` on every server it fronts
  (`owner: false` turns it off): the admitted person signs in through the same Access round trip and `/callback` (its
  state starts `owner.`, and a cookie binds it to the browser that started it), then sees their grants with a Revoke
  button for each, the agent keys the Worker holds (names only; a key is revoked by deleting its secret) and the
  tool-call log, 50 rows a page, newest first (a server with several people passes `owner: { readsLog(env, email) }`, so
  only its owner reads everyone's calls). The session is a random id in a `__Host-` cookie, kept hashed in
  `OAUTH_KV` for 30 minutes; a revoke or sign-out is a POST that must come from the page's own origin with the
  session's CSRF token, and a revoke writes a `revoked` row. Its one inline style is `OWNER_STYLE`, which
  `withMcpHeaders` trusts by hash beside `CONSENT_STYLE`. A server with its own pages (Capsid's Portal, Carrel's Desk)
  reads the same data with `listOwnerGrants(env.OAUTH_PROVIDER, userId)`, `revokeOwnerGrant(env, oauth, { userId,
  grantId, caller, server })`, `readAuditLog(env, { before, limit })` and `agentKeyNames(env)` from `./agent-keys`.

**Tests.** `test/mcp-login.test.mjs` runs the handler against a fake provider and a fake Access. The scope from the box,
the administrator check, the exact registration match and the registration limit were each removed once and seen to fail a
test. `test/owner-page.test.mjs` runs the owner page through `loginHandler`; the browser binding of its sign-in and the
same-origin check on a revoke were each removed once and seen to fail it.

## The AI and MCP live check

`site-runtime-ai-audit --origin <origin> [--from <host>] [--kind worker|site|static]` is area 11's check in devkit's daily
run (one areas.json entry per kind, with `--kind` in its `args`). An origin that publishes OAuth protected-resource metadata
is probed as an MCP server, without a token: its resource and authorization-server metadata (A1, A4), the 401 challenge
(A2), `no-store` on `/authorize` (A8), a foreign `Origin` (P10), GET on the endpoint (P5), `/health` (S8) and its
`tool-call-log` check (L8), and the official conformance suite's authorization-server scenario. A `worker`
that publishes none is an A1 error. With no `--kind`, a metadata path that answers anything but 404 or a JSON object is
an A1 error, so a server whose metadata broke never passes as a site.

With a test grant, a bearer read from the environment (`--grant-env NAME`, default `MCP_TEST_GRANT_<HOST>`, the host
upper-cased with every other character `_`) and never printed, sent to the resource endpoint or to `--grant-path /PATH`
on the origin (a server whose agent keys have their own door, as Capsid's `/ops/mcp` does), it also runs: `tools/list` judged by `toolListProblems`
(T1-T4, T9), two lists identical and no tool without `readOnlyHint` (T7: make it a read-only grant, an agent key outside
`AGENT_WRITE`), the list's `toolListHash` against `--tools-hash` (T12; without one, a warning gives the hash to pin),
the conformance server scenarios `server-stateless`, `http-header-validation` and `caching` (P3, P4, P7) through a local
proxy that adds the grant, so the suite never sees it, and last a burst of 35 concurrent requests that must meet a 429
(S1: a minute of refusals for the test grant only). Each conformance scenario and the burst wait 61 s first, so none
runs into the last one's window. The suite runs with `--verbose`, and two kinds of failure are left out of the count with
a warning naming them, since they say nothing about the server: a check the suite marks untestable (it needs the suite's
own diagnostic tools, such as `test_logging_tool`, which a production server does not ship), and a caching check on a
prompts or resources list the server answers -32601 for while its `server/discover` declares no such capability. A
scenario must pass every other check unless `--conformance-baseline scenario=passed/total` records its known count
(fewer is an error, more a warning to tighten it). The suite is
`@modelcontextprotocol/conformance@0.2.0-alpha.10`, through npx; `--no-conformance` skips it. Without a grant, all of
this is reported not measured, naming the variable. What the audit could not measure (no grant, a conformance scenario
that could not run, an unreadable model table, an audit that stopped part way) is a
`::notice title=<item>::<url> could not measure: <reason>`, never a warning that passes, and the exit is 3 when nothing
failed: devkit-live's contract.

Any origin: `--prose /path` (repeatable) runs `checkProse` over a public page that carries AI text, as written by
`--prose-model` (default Claude): a chatbot's leftovers, blanks and markup are W3 errors, another high finding a W1
warning. `--models` fails on any `MODEL_IDS` model the deprecations page calls deprecated or retiring within 60 days
(C8). A site with none of these has nothing more for this check.
Findings print as `::error title=<item>::<url> <detail>`, with `%`, CR and LF escaped as GitHub requires; it exits 0
clean, 1 on an error, 2 when the origin does not answer. A check that throws ends the run with an `audit` error naming
where it stopped, printed after the findings gathered so far, so a crash never reads as "fail, 0 errors".

## The MCP server scaffold

`./mcp-server` is the rest of what the admin MCP servers (and Carrel's AI door, for the era router) had each copied. No
dependency: the caller hands in the SDK's two functions.

```js
import {
  authorizeCall,
  callApi,
  checkRateLimit,
  mcpScopes,
  refuse,
  routeMcpEra,
} from "@dustinedwards/site-runtime/mcp-server";
import { isLegacyRequest } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";

export const SCOPES = mcpScopes("sample"); // { read: "sample.read", write: "sample.write", all }
return routeMcpEra(request, env, ctx, {
  factory,
  options: { route: "/mcp" },
  createMcpHandler,
  isLegacyRequest,
});
const limit = await checkRateLimit(env.MCP_RATE_LIMIT, `admin:${email}`); // { allowed, retryAfter }
const answer = await callApi(
  env,
  { binding: "SITE", token: "OPERATOR_TOKEN", api: "The operator API", userAgent },
  "/api/operator",
  { json: { tool, args } },
);
const refusal = authorizeCall(env, caller, SCOPES.write, {
  site: "sample.example.com",
  scopes: SCOPES,
});
```

- `routeMcpEra` sends a request the SDK's `isLegacyRequest` calls legacy (2025-11-25, `initialize`) to a
  `legacy: "stateless"` handler and everything else to `legacy: "reject"`, the stateless 2026-07-28 server. Its removal
  condition is in its header: stop passing `isLegacyRequest` when the probe shows the target clients opening with
  `server/discover`; the router is then modern-only.
- `callApi` is the API leg's transport over a service binding to `SITE_ORIGIN + path`. It throws `ApiLegError` (`kind`
  `unconfigured`, `unreachable` or `malformed`) for a missing binding, origin, token under 32 characters or `require`d
  var, a failed fetch or a body that is not JSON (its `status` then the HTTP status), and returns `{ status, ok, body }` otherwise, so a refusal by the API is
  an answer the server relays verbatim. `anonymous: true` sends no bearer (a public health read).
- `checkRateLimit` is 300 requests a minute per identity on the family's limiter. A lower `perMinute` (registration's 5)
  is honored and a higher one is not; a missing or failing binding refuses, with `retryAfter` 60. `refuse` is the
  plain-text, `no-store`, `noindex` answer to go with it.
- `authorizeCall` is the per-call check (rule 12.1): a caller, the administrator (`isAdminUser`) or a well-formed agent
  principal, and the scope the tool needs. A server with several people, whose door already verified the person, passes
  `{ kind: "person", email, clientId, clientName, scopes }`, and only the grant's scopes decide. `callerName` is its audit name
  (`access:<email>` for an admin or a person, `agent:<name>`).
- Each tool declares `scope: "read" | "write"` (or a function of its arguments); `toolScope` reads it and never the
  `readOnlyHint` annotation, and a tool with none is refused. `toolsForGrant` drops what a grant cannot call.
  `toolScopeChallenge(env, server, tool)`, passed as `registerTool`'s `scopeChallenge`, makes the SDK answer a write call
  on a read grant with 403 `insufficient_scope` naming every scope it needs, so the client re-authorizes.
- `invokeTool(env, server, { caller, tool, args, meta, signal, run })` is the whole call: the scope check, a `refused`
  row, or a `started` row (the call is refused if it cannot be written), the run, and a `finished` row, written as an
  error before a throwing handler's exception goes on. `signal` is the request's (`ctx.mcpReq.signal`): a call whose
  client left before it starts does not run, `run(signal)` passes it on (`callApi(env, leg, path, { signal })` then
  throws `ApiLegError` `canceled` and sends nothing more; a tool with two writes checks it between them), and a call the
  client left is logged `canceled` (P11).
- `registerTools(mcp, TOOLS, { env, server: SERVER, caller, icons: SERVER_INFO.icons })` replaces each server's
  registration loop: it registers only what the caller's grant can call (`toolsForGrant`, so a read grant lists no write
  tool and the order is the array's, T7), stamps the server's icon on a tool with none (T9), and wires the step-up and
  `invokeTool` with `_meta` and the signal. `config(tool)` (default `tool.config`) and `run(tool, args, signal)` (default
  `tool.handler(env, args, signal)`) fit a server whose tools are shaped otherwise. A read grant calling a write tool by
  name gets "unknown tool" rather than the step-up; a tool whose action decides its scope stays listed and steps up.
- `outsideResult(label, value)` is a result whose text came from outside (a page, a mention, a repo file, an email):
  `OUTSIDE_DATA_NOTICE`, then the value inside `untrusted`'s `<data label>` delimiters, and an object as
  `structuredContent` with a `notice` field (S2).
- `toolListProblems(tools)` judges a `tools/list` result (T1 names, titles and descriptions, T2 the four hints, T3 an
  object outputSchema, T4 a closed 2020-12 inputSchema with local `$ref`s and constrained strings, T9 icons), and
  `toolListHash(tools)` is its pin (T12): put both in the server's test over its listed tools, so CI fails on an
  unreviewed change, and give the daily check the read grant's hash.
- `audienceRefusal(auth, resource, scope)` answers 401 `invalid_token` to a token minted for another server (the
  provider checks this too), `unauthorized` builds a 401 with `resource_metadata` and `scope` for a door the provider
  does not guard, `mcpOriginRefusal(request, allowed)` answers 403 to a foreign `Origin` (a missing one passes), and
  `mcpCacheHints({ ttlMs, shared })` is the `ttlMs` and `cacheScope` for list results, `private` unless listed.

- `withMcpHeaders(handler, { site, securityTxt, reportPath, allowReport })` wraps the door's whole fetch handler: every
  response, a 404 or a library's redirect included, carries the entry's full set, `noindex`, `no-store`, the consent page's
  hashed-style policy (no `form-action`, since approving posts into a redirect chain) or `default-src 'none'` for the rest,
  both report sinks and `Reporting-Endpoints`. It also answers `/.well-known/security.txt` and the report path, so a door
  needs no copy of its own. A 101 upgrade passes as it is.

**Tests.** `test/mcp-server.test.mjs`, once; the servers' own copies of these tests go when they adopt it.

## The admin MCP Worker

`./admin-mcp` is the whole Worker of a site's admin MCP server (Dustin Edwards Admin, Foxing Admin,
Foxhound Admin): the door, the OAuth provider, the sign-in, `/health` and the tool-call log's cron. A server keeps only
what is its own: its tools, its MCP handler and its API leg.

```js
import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { adminMcpWorker } from "@dustinedwards/site-runtime/admin-mcp";
export { RateLimiter as McpRateLimit } from "@dustinedwards/site-runtime/rate-limit/durable-object";
export { ToolCallLog } from "@dustinedwards/site-runtime/audit-log";

export default adminMcpWorker({
  name: "Sample Admin",
  server: SERVER, // { site, scopes: mcpScopes("sample"), name, version }
  site: sampleMcp, // the door's ./sites entry
  securityTxt: { contact: "security@example.com", expires: "2027-09-28T00:00:00Z" },
  about:
    "<p>Sample Admin runs sample.example.com. It will always be able to read. Changes need the box below.</p>",
  api: { binding: "SITE", name: "sample" },
  OAuthProvider,
  serve: (request, env, ctx, caller) => handleMcp(request, env, ctx, caller),
});
```

- Every request gets the `request` log line, `withMcpHeaders`' set, security.txt and report sink, and a throw becomes a
  logged 500 that still carries the set. With `PUBLIC_ORIGIN` unset every route is 503.
- `/mcp`: a present Origin other than the server's own or `ADMIN_MCP_ORIGINS` (claude.ai) is 403, and so is a Host
  other than `PUBLIC_ORIGIN`'s, both before the token is read. Then the list-only test key (`probeDoor`), then an agent
  key where `agentKeys: true` (dustinedwards-info's Grok; an admin server is otherwise only its administrator's), then
  the provider. Behind it the door checks the token's audience again, asks `admit` again (default `isAdminUser`), refuses
  a grant with no scope list, and rate limits by email on `MCP_RATE_LIMIT` (300 a minute, fails closed, a `rate-limited`
  row). `serve` gets `{ kind: "admin", props, scopes, auth }` (the provider's `ctx.auth`, for a server that hands the
  SDK its `authInfo`), `{ kind: "agent", principal, scopes }` or the probe caller.
- The provider is bound to `PUBLIC_ORIGIN` + `/mcp` (RFC 8707) with `requiredScopes` both scopes, CIMD on, and DCR
  allowing only `DCR_CALLBACKS` and `DCR_REDIRECT_URIS` exactly, after `registrationLimited`. `/authorize`, `/callback`,
  `/owner` and `/health` are `loginHandler`'s.
- `/health`: `oauth-kv`, the site binding (`api.name`, by presence), `mcp-rate-limit` and `tool-call-log-binding` fail;
  `audit-bucket` warns; `<api.name>-reach`, a request over the binding to `https://<api.name>.invalid/` that the site
  answers without its API, warns when the answer is a 5xx, so every server shows a site that is down; `checks(env)` adds
  a binding only that server has (dustinedwards-info's `probe-kv`); then `auditLogCheck`.
- `scheduled` copies the tool-call log to `AUDIT_BUCKET` and prunes it (`exportAuditLog`), and throws without the bucket.
- `routes(request, env, ctx)` answers a server's own paths first (dustinedwards-info's `/probe`); null goes on.

**Tests.** `test/admin-mcp.test.mjs` runs the door against a fake provider. The Host check, the scope-list check, the
second `admit` and the `agentKeys` switch were each removed once and seen to fail it.

## Named agent keys

`./agent-keys` is the one door for an AI agent that cannot finish OAuth (Carrel's and dustinedwards-info's copies go
when they adopt it). One Worker secret per agent: `AGENT_KEY_GROK` is the key of the agent `grok`, so the name comes
from which secret matched, never from the request.

```js
import { agentCaller } from "@dustinedwards/site-runtime/agent-keys";
const caller = await agentCaller(env, request.headers.get("Authorization"), SCOPES); // { kind: "agent", principal, scopes } | null
```

- `agentPrincipal(env, authorization)` compares the bearer with every `AGENT_KEY_*` secret through `safeEqual`, with no
  early exit; a blank secret or one whose name is not `[a-z0-9][a-z0-9_-]{0,31}` is skipped, so it cannot become a
  master key. Null means "go on to OAuth".
- `agentScopes(env, principal, scopes)` is read, and write when `AGENT_WRITE` (comma-separated) names the agent.
  `bearerToken(header)` is the token alone. Capsid's minted agents (a D1 row per key) are a different model and stay
  Capsid's.

### The list-only test key

A server too sensitive for an agent key (an admin server, a money app) can still let the daily live check in. The
Worker secret `MCP_PROBE_KEY` is a key that connects and lists tools and runs none: a token's privileges "restricted to
the minimum required" (RFC 9700, section 2.3), and the live check only lists tools.

```js
import { probeDoor } from "@dustinedwards/site-runtime/mcp-server";
// On /mcp, before the OAuth provider. Null means the request carries no test key: go on to OAuth.
const probed = await probeDoor(request, env, {
  server: SERVER,
  limiter: env.MCP_RATE_LIMIT,
  serve: (req, caller) => handleMcp(req, env, ctx, caller),
});
if (probed) return probed;
```

`probeDoor` is `isProbeKey`, the limiter keyed on the key, `probeRefusal` (a logged refusal for anything but the
handshake, ping, a list, `subscriptions/listen` or `tools/call`) and then `serve` with `probeCaller()`, whom
`registerTools` lists only the tools whose declared scope is read (not one whose action decides) and `authorizeCall`
refuses on every call.

- `isProbeKey` compares in constant time; no secret, a blank one or one under 32 characters admits nothing.
- `probeRefusal` is an allowlist (`PROBE_METHODS`: initialize, ping, server/discover, the four lists,
  subscriptions/listen, tools/call and two notifications), so a method the protocol adds later is refused until it is
  named. A refused request is answered 404 with -32601, what the protocol answers for a method the server does not have
  (SEP-2575), and a refused notification 403. Each is a `refused` row under `probe:live-check`.
- `tools/call` goes on, so the SDK's own checks answer first: a `Mcp-Method` or `Mcp-Name` header that does not match the
  body is its 400 (-32020, SEP-2243). Then the tool's `invokeTool` refuses the probe caller before `run`, in words, with
  a `refused` row, as it refuses an agent key outside its scope. A door that refused the call itself answered 403 where
  the protocol says 400 or 404 (conformance P3 and P4 on 2026-11-01).
- `probeCaller()` holds no scope, so any scope check refuses it. The owner page says whether the key is set.
