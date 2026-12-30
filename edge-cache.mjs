/**
 * A public page stored at the edge by the Workers cache, and purged by tag when the site writes. The Worker's default
 * export is a gateway with cache disabled, which calls a cacheable entrypoint (`ctx.exports.Renderer`) with
 * `cf: { cacheKey: cacheKey(url) }`; the Renderer's responses are stored. wrangler config: `"cache": { "enabled": true }` and
 * `"exports": { "default": { "type": "worker", "cache": { "enabled": false } }, "Renderer": { "type": "worker", "cache": { "enabled": true } } }`.
 *
 * A stored page is the same for every reader: no shared nonce (hash the inline scripts, or `renewNonce` in ./csp), no
 * cookie, nothing signed in. Signed-in pages keep `private, no-store`.
 */

import { acceptedEncoding, mediaType } from "./http.mjs";
import { PAGES_CACHE_TAG } from "./edge-purge.mjs";

export * from "./edge-purge.mjs";

/**
 * @typedef {object} PurgeCache
 * @property {(options: { tags: string[] }) => Promise<{ success: boolean; errors?: unknown[] }>} [purge]
 */

/** Stored at the edge, never in a browser: a purge cannot reach a browser, so max-age stays 0. */
export const SHARED_CACHE_CONTROL = "public, max-age=0";

/**
 * The default for anything a route does not mark shared (omitting Cache-Control is not opting out: the platform
 * caches heuristically). A signed-in page keeps it on purpose despite the back/forward cache cost in Firefox and
 * Safari: it is private data (OWASP ASVS 5.0, 14.3.2). Public pages are never no-store: publicPageHeaders sends
 * `public, max-age=0`.
 */
export const UNCACHED = "private, no-store";

/**
 * The `headers` of every private page: UNCACHED plus `no-transform`, so the Web Analytics beacon never reaches it and
 * only public pages are counted. Cloudflare then compresses nothing, so the Worker does (`compressUntransformed`).
 * Pages only, never assets.
 */
export const PRIVATE_PAGE_HEADERS = /* @__PURE__ */ Object.freeze({
  "Cache-Control": `${UNCACHED}, no-transform`,
});

const NO_TRANSFORM = /(?:^|,)\s*no-transform\s*(?:,|$)/i;

/** What compressing pays for: text, JSON, JavaScript, XML and SVG. Images, fonts and media are compressed already. */
const COMPRESSIBLE =
  /^(?:text\/|application\/(?:json|javascript|xml|[\w.-]+\+(?:json|xml))$|image\/svg\+xml$)/;

/**
 * A `no-transform` answer, compressed by the Worker (Content-Encoding from ./http acceptedEncoding; Vary names
 * Accept-Encoding). An answer already encoded, with no body, or not worth compressing comes back as it was.
 * @param {Response} response
 * @param {Request} [request]
 */
export function compressUntransformed(response, request) {
  if (
    !response.body ||
    response.headers.has("Content-Encoding") ||
    !NO_TRANSFORM.test(response.headers.get("Cache-Control") ?? "") ||
    !COMPRESSIBLE.test(mediaType(response.headers.get("Content-Type")))
  )
    return response;
  const headers = new Headers(response.headers);
  if (!/(?:^|,)\s*accept-encoding\s*(?:,|$)/i.test(headers.get("Vary") ?? ""))
    headers.append("Vary", "Accept-Encoding");
  const coding = acceptedEncoding(request);
  if (coding) {
    headers.set("Content-Encoding", coding);
    headers.delete("Content-Length");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * An HTML page with `no-transform` added to its Cache-Control, so the edge rewrites nothing in it and its ETag reaches
 * the reader. Run at the gateway's exit, after the cache has answered: a stored page keeps SHARED_CACHE_CONTROL exactly.
 * Anything but HTML, a page with no Cache-Control and one already marked come back as they were.
 * @param {Response} response
 */
export function untransformedPage(response) {
  const cacheControl = response.headers.get("Cache-Control");
  if (
    !cacheControl ||
    NO_TRANSFORM.test(cacheControl) ||
    mediaType(response.headers.get("Content-Type")) !== "text/html"
  )
    return response;
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", `${cacheControl}, no-transform`);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** Outranks Cache-Control at Cloudflare's edge, so it goes only on a response marked shared. */
export const EDGE_CACHE_HEADER = "Cloudflare-CDN-Cache-Control";

/**
 * The headers a route returns to have its page stored. A day fresh, a week served stale while it re-renders: safe
 * because every write purges and every deploy starts cold (the Worker version is in the key unless
 * `cross_version_cache` is on). Sent as `Cloudflare-CDN-Cache-Control`, never `s-maxage`, which implies
 * proxy-revalidate and refuses stale.
 * @param {{ tags?: string[], freshSeconds?: number, staleSeconds?: number }} [options]
 */
export function publicPageHeaders({
  tags = [PAGES_CACHE_TAG],
  freshSeconds = 86_400,
  staleSeconds = 604_800,
} = {}) {
  if (
    !Number.isInteger(freshSeconds) ||
    freshSeconds < 0 ||
    !Number.isInteger(staleSeconds) ||
    staleSeconds < 0
  ) {
    throw new Error("publicPageHeaders: freshSeconds and staleSeconds are whole seconds.");
  }
  for (const tag of tags) {
    if (!/^[\x21-\x2b\x2d-\x7e]+$/.test(tag))
      throw new Error(
        `publicPageHeaders: tag "${tag}" holds a comma, a space or a non-ASCII character.`,
      );
  }
  return {
    "Cache-Control": SHARED_CACHE_CONTROL,
    [EDGE_CACHE_HEADER]: `max-age=${freshSeconds}, stale-while-revalidate=${staleSeconds}`,
    "Cache-Tag": tags.join(","),
    // The gateway draws a request carrying any cookie but a public one live, for that reader, so a shared page differs
    // by Cookie (RFC 9110 12.5.5): a cache between the reader and the edge keys a signed-in copy apart from this one.
    Vary: "Cookie",
  };
}

/**
 * Query parameters that only say where a reader came from (click ids, campaign tags). The page is the same with or
 * without them, so they are left out of the key; the Renderer still gets the full URL. `utm_` is a prefix.
 */
export const TRACKING_PARAMS = [
  "utm_",
  "gclid",
  "gbraid",
  "wbraid",
  "dclid",
  "gad_source",
  "fbclid",
  "msclkid",
  "twclid",
  "ttclid",
  "li_fat_id",
  "igshid",
  "yclid",
  "mc_cid",
  "mc_eid",
  "_ga",
  "_gl",
  "_hsenc",
  "_hsmi",
  "mkt_tok",
  "srsltid",
];

const tracking = (/** @type {string} */ name) =>
  TRACKING_PARAMS.some((t) => (t.endsWith("_") ? name.startsWith(t) : name === t));

/**
 * The Renderer's cache key: the path, then the query without `TRACKING_PARAMS`, sorted so `?a&b` and `?b&a` share one
 * entry. A custom `cf.cacheKey` replaces the platform's own. `dimensions` are what else the page varies by (a theme
 * cookie), each added as `;name=value` after the query, sorted by name so the order a browser sends its cookies in makes no second entry.
 * @param {URL | string} url
 * @param {{ dimensions?: Record<string, string | undefined> }} [options]
 */
export function cacheKey(url, { dimensions = {} } = {}) {
  const u = typeof url === "string" ? new URL(url) : url;
  const params = [...u.searchParams].filter(([name]) => !tracking(name));
  params.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const search = params.length ? `?${new URLSearchParams(params)}` : "";
  const extra = Object.entries(dimensions)
    .filter(([, value]) => value !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, value]) => `;${name}=${encodeURIComponent(/** @type {string} */ (value))}`)
    .join("");
  return `${u.pathname}${search}${extra}`;
}

const cookieNames = (/** @type {Request} */ request) =>
  (request.headers.get("Cookie") ?? "")
    .split(";")
    .map((pair) => pair.split("=")[0].trim())
    .filter(Boolean);

/**
 * Run in the Renderer on every response, last. Anything not marked shared, anything but a 200 and anything setting a
 * cookie is sent `private, no-store` (keeping `no-transform`) with an edge `no-store` and no tag, so the edge stores
 * only what a purge reaches. Pass the request: a page rendered for a cookie (other than `publicCookies`) is never
 * stored, nor is the answer to a HEAD. A stored page with no `Last-Modified` gets one, even with an ETag: the edge drops the ETag from some pages (a Cloudflare
 * feature rewrites them), and `Last-Modified` is what then lets `forReader` answer a returning reader 304.
 * @param {Response} response
 * @param {Request} [request]
 * @param {{ publicCookies?: readonly string[] }} [options]
 */
export function settleCacheHeaders(response, request, { publicCookies = [] } = {}) {
  const personal =
    response.headers.has("Set-Cookie") ||
    request?.method === "HEAD" ||
    Boolean(request && !cookieNames(request).every((name) => publicCookies.includes(name)));
  const apply = (/** @type {Headers} */ headers) => {
    if (!headers.has("Cache-Control") || response.status !== 200 || personal)
      headers.set(
        "Cache-Control",
        NO_TRANSFORM.test(headers.get("Cache-Control") ?? "")
          ? PRIVATE_PAGE_HEADERS["Cache-Control"]
          : UNCACHED,
      );
    if (headers.get("Cache-Control") !== SHARED_CACHE_CONTROL) {
      // Only a shared page is purged on a write, so nothing else is kept at the edge: a route's own lifetime (a feed's
      // hour) stays the browser's, and the Workers cache, which reads this header first (RFC 9213), stores none of it.
      headers.set(EDGE_CACHE_HEADER, "no-store");
      headers.delete("Cache-Tag");
    } else if (!headers.has("Last-Modified")) {
      headers.set("Last-Modified", new Date().toUTCString());
    }
  };
  try {
    apply(response.headers);
    return response;
  } catch {
    const headers = new Headers(response.headers);
    apply(headers);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
}

/**
 * A shared page's ETag, from its body, so every stored copy carries the same validator (a render-time `Last-Modified`
 * differs between copies, so a conditional request got 200 from another copy). Run in the Renderer before
 * `settleCacheHeaders`. A page that is not shared, has a cookie to set, or names its own ETag comes back as it was.
 * Weak, since the edge compresses the body.
 * @param {Response} response
 * @returns {Promise<Response>}
 */
export async function stampValidator(response) {
  const h = response.headers;
  if (
    response.status !== 200 ||
    h.get("Cache-Control") !== SHARED_CACHE_CONTROL ||
    h.has("Set-Cookie") ||
    h.has("ETag")
  )
    return response;
  const body = await response.arrayBuffer();
  const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", body));
  const out = new Response(body, response);
  out.headers.set("ETag", `W/"${btoa(String.fromCharCode(...sum))}"`);
  return out;
}

/**
 * The request the gateway sends the Renderer: a HEAD goes as a GET, so what the cache stores is always the whole page.
 * `forReader` then sends a HEAD reader the headers only.
 *
 * `Cloudflare-Workers-Version-Key` is left behind. Workers Cache puts that header's value in its key, and a zone
 * that pins each visitor to a Worker version sets it to the visitor's address, so with it every visitor had a
 * private copy of every page. The gateway has already been routed by it; the deployed version is in the key anyway.
 * @param {Request} request
 */
export function forRenderer(request) {
  const head = request.method === "HEAD";
  if (!head && !request.headers.has(VERSION_KEY_HEADER)) return request;
  const sent = new Request(request, head ? { method: "GET" } : undefined);
  sent.headers.delete(VERSION_KEY_HEADER);
  return sent;
}

const VERSION_KEY_HEADER = "Cloudflare-Workers-Version-Key";

/**
 * Run in the gateway on what the Renderer returns: a stored page answered to a request that carries a cookie is told
 * `no-store` for the browser, failing closed, so a personalized page never sits in a browser or proxy cache.
 * `publicCookies` are cookies that change nothing private: a request carrying only those keeps the shared header. A
 * reader who already holds the page (If-None-Match, If-Modified-Since) gets a 304 with no body.
 * @param {Response} response
 * @param {Request} request
 * @param {{ publicCookies?: readonly string[] }} [options]
 */
export function forReader(response, request, { publicCookies = [] } = {}) {
  if (request.method === "HEAD" && response.body) {
    response = new Response(null, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  }
  if (response.headers.get("Cache-Control") !== SHARED_CACHE_CONTROL) return response;
  if (!cookieNames(request).every((name) => publicCookies.includes(name)))
    return privateRender(response);
  return notModified(response, request) ?? response;
}

/**
 * The 304 for a reader who already holds this page: its ETag in If-None-Match, or (with no If-None-Match) a
 * Last-Modified no later than If-Modified-Since. Null when the page must be sent. RFC 9110 section 13.
 * @param {Response} response
 * @param {Request} request
 */
function notModified(response, request) {
  if (response.status !== 200 || (request.method !== "GET" && request.method !== "HEAD"))
    return null;
  const etag = response.headers.get("ETag");
  const ifNoneMatch = request.headers.get("If-None-Match");
  const weak = (/** @type {string} */ tag) => tag.trim().replace(/^W\//, "");
  let fresh = false;
  if (ifNoneMatch)
    fresh =
      !!etag &&
      (ifNoneMatch.trim() === "*" ||
        ifNoneMatch.split(",").some((tag) => weak(tag) === weak(etag)));
  else {
    const since = Date.parse(request.headers.get("If-Modified-Since") ?? "");
    const modified = Date.parse(response.headers.get("Last-Modified") ?? "");
    fresh = !Number.isNaN(since) && !Number.isNaN(modified) && modified <= since;
  }
  if (!fresh) return null;
  const headers = new Headers(response.headers);
  for (const name of ["Content-Length", "Content-Encoding", "Content-Type"]) headers.delete(name);
  // The 304 carries no body, so the stored one is dropped; a cancel that fails changes nothing the reader gets.
  response.body?.cancel().catch(() => {});
  return new Response(null, { status: 304, headers });
}

/**
 * A page rendered for one reader, on a path that never reaches the Renderer: it leaves `private, no-store` with no edge
 * header and no tag. A WebSocket upgrade (101, or a Response carrying its `webSocket`) is the socket itself and comes
 * back as it is: rebuilding it would drop the socket (the same rule as ./headers applyHeaderSet).
 * @param {Response} response
 */
export function privateRender(response) {
  if (
    response.status === 101 ||
    /** @type {Response & { webSocket?: unknown }} */ (response).webSocket
  )
    return response;
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", UNCACHED);
  headers.delete(EDGE_CACHE_HEADER);
  headers.delete("Cache-Tag");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
