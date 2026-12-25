# Pages, images and the edge

_Part of the [site-runtime reference](../README.md). What a page is served with: health, responsive images, prefetch, preloads, the edge cache, share cards, security.txt, and the Worker in front of a static site._

## The /health response

`./health` is the uptime probe's answer, in the IETF health check draft's shape (draft-inadarei-api-health-check-06,
`application/health+json`): `healthResponse({ ping, backup, sha, checks, backupTtlMs, checkTimeoutMs, now })`, every
field optional, with `{ status, ok, alerts, db, backup, sha, time, checks: [{ name, status, detail, alert }] }`,
`no-store` and `noindex`.

`standardHealth(env, { backup, jobs })` is the whole /health of a Carrel-edited Worker site (`env` holds `DB`, `MEDIA`, `IMAGES` and `RATE_LIMITER`): `siteHealthResponse` with the media bucket (warn), the Images binding and the rate limiter beside the cron check.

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

The edge cache is per data center and forgets, so without more a size is transformed, and billed, again each month.
Pass `sizes`, an R2 bucket (`sizes: env.MEDIA`), and each finished size is kept in it under `sizes/` and read back before
any transform, so one size of one file is transformed once. The key holds the original's etag and the quality; a size of
replaced bytes is never read again and stays until it is deleted, and any size may be deleted, since the route makes it again.
The route must not read originals from `sizes/` (`within`, or the site's own `read`). Keep `sizes/` out of the site's backup, and out of any bucket a public address serves whole.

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
`wrangler.jsonc`) the route serves the original and says so in `x-image`; a failed WebP transform serves the original for five
minutes and logs `image-transform-failed`; a failed AVIF answers a five-minute 302 to that size's WebP instead.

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
- **Purging.** `class Renderer extends withPurgePages(WorkerEntrypoint)` gives the Renderer its `purgePages(why, tags?)`
  RPC method. Purges asked within 250 ms of each other go out as one request with every tag (`purgeCoalesced`): the account's purge requests are rationed, and Workers Caching is always on the Free limits (5 a minute, a bucket of 25). A caller that awaits it waits for that window and any rate-limit retries (up to 15 s), so a write starts it in `waitUntil`. In the gateway, `purgeAfterWrite(request, response, ctx, why)` asks for it after an accepted write.
  From a cron or a queue, which have no Renderer of their own, `purgeViaRenderer(why)` asks over `exports` from
  "cloudflare:workers". `withPurgePages(Base, { kv: (env) => env.APP_KV })` also records each outcome in KV
  (`recordPurge`: a failed purge is kept, with no TTL, until one succeeds), and `purgeCheck(env.APP_KV)` in /health's
  checks shows it, so a write whose pages stayed stale is seen by Capsid's watcher and not only in a log line.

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
createSiteApi({ adapter, key, hooks: [indexNow] });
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
