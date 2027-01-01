/**
 * A `no-transform` answer, compressed by the Worker (Content-Encoding from ./http acceptedEncoding; Vary names
 * Accept-Encoding). An answer already encoded, with no body, or not worth compressing comes back as it was.
 * @param {Response} response
 * @param {Request} [request]
 */
export function compressUntransformed(response: Response, request?: Request): Response;
/**
 * An HTML page with `no-transform` added to its Cache-Control, so the edge rewrites nothing in it and its ETag reaches
 * the reader. Run at the gateway's exit, after the cache has answered: a stored page keeps SHARED_CACHE_CONTROL exactly.
 * Anything but HTML, a page with no Cache-Control and one already marked come back as they were.
 * @param {Response} response
 */
export function untransformedPage(response: Response): Response;
/**
 * The headers a route returns to have its page stored. A day fresh, a week served stale while it re-renders: safe
 * because every write purges and every deploy starts cold (the Worker version is in the key unless
 * `cross_version_cache` is on). Sent as `Cloudflare-CDN-Cache-Control`, never `s-maxage`, which implies
 * proxy-revalidate and refuses stale.
 * @param {{ tags?: string[], freshSeconds?: number, staleSeconds?: number }} [options]
 */
export function publicPageHeaders({ tags, freshSeconds, staleSeconds, }?: {
    tags?: string[];
    freshSeconds?: number;
    staleSeconds?: number;
}): {
    "Cache-Control": string;
    "Cloudflare-CDN-Cache-Control": string;
    "Cache-Tag": string;
    Vary: string;
};
/**
 * The Renderer's cache key: the path, then the query without `TRACKING_PARAMS`, sorted so `?a&b` and `?b&a` share one
 * entry. A custom `cf.cacheKey` replaces the platform's own. `dimensions` are what else the page varies by (a theme
 * cookie), each added as `;name=value` after the query, sorted by name so the order a browser sends its cookies in makes no second entry.
 * @param {URL | string} url
 * @param {{ dimensions?: Record<string, string | undefined> }} [options]
 */
export function cacheKey(url: URL | string, { dimensions }?: {
    dimensions?: Record<string, string | undefined>;
}): string;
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
export function settleCacheHeaders(response: Response, request?: Request, { publicCookies }?: {
    publicCookies?: readonly string[];
}): Response;
/**
 * A shared page's ETag, from its body, so every stored copy carries the same validator (a render-time `Last-Modified`
 * differs between copies, so a conditional request got 200 from another copy). Run in the Renderer before
 * `settleCacheHeaders`. A page that is not shared, has a cookie to set, or names its own ETag comes back as it was.
 * Weak, since the edge compresses the body.
 * @param {Response} response
 * @returns {Promise<Response>}
 */
export function stampValidator(response: Response): Promise<Response>;
/**
 * The request the gateway sends the Renderer: a HEAD goes as a GET, so what the cache stores is always the whole page.
 * `forReader` then sends a HEAD reader the headers only.
 *
 * `Cloudflare-Workers-Version-Key` is left behind. Workers Cache puts that header's value in its key, and a zone
 * that pins each visitor to a Worker version sets it to the visitor's address, so with it every visitor had a
 * private copy of every page. The gateway has already been routed by it; the deployed version is in the key anyway.
 * @param {Request} request
 */
export function forRenderer(request: Request): Request<any, CfProperties<any>>;
/**
 * Run in the gateway on what the Renderer returns: a stored page answered to a request that carries a cookie is told
 * `no-store` for the browser, failing closed, so a personalized page never sits in a browser or proxy cache.
 * `publicCookies` are cookies that change nothing private: a request carrying only those keeps the shared header. A
 * reader who already holds the page (If-None-Match, If-Modified-Since) gets a 304 with no body.
 * @param {Response} response
 * @param {Request} request
 * @param {{ publicCookies?: readonly string[] }} [options]
 */
export function forReader(response: Response, request: Request, { publicCookies }?: {
    publicCookies?: readonly string[];
}): Response;
/**
 * A page rendered for one reader, on a path that never reaches the Renderer: it leaves `private, no-store` with no edge
 * header and no tag. A WebSocket upgrade (101, or a Response carrying its `webSocket`) is the socket itself and comes
 * back as it is: rebuilding it would drop the socket (the same rule as ./headers applyHeaderSet).
 * @param {Response} response
 */
export function privateRender(response: Response): Response;
export * from "./edge-purge.mjs";
/**
 * @typedef {object} PurgeCache
 * @property {(options: { tags: string[] }) => Promise<{ success: boolean; errors?: unknown[] }>} [purge]
 */
/** Stored at the edge, never in a browser: a purge cannot reach a browser, so max-age stays 0. */
export const SHARED_CACHE_CONTROL: "public, max-age=0";
/**
 * The default for anything a route does not mark shared (omitting Cache-Control is not opting out: the platform
 * caches heuristically). A signed-in page keeps it on purpose despite the back/forward cache cost in Firefox and
 * Safari: it is private data (OWASP ASVS 5.0, 14.3.2). Public pages are never no-store: publicPageHeaders sends
 * `public, max-age=0`.
 */
export const UNCACHED: "private, no-store";
/**
 * The `headers` of every private page: UNCACHED plus `no-transform`, so the Web Analytics beacon never reaches it and
 * only public pages are counted. Cloudflare then compresses nothing, so the Worker does (`compressUntransformed`).
 * Pages only, never assets.
 */
export const PRIVATE_PAGE_HEADERS: Readonly<{
    "Cache-Control": "private, no-store, no-transform";
}>;
/** Outranks Cache-Control at Cloudflare's edge, so it goes only on a response marked shared. */
export const EDGE_CACHE_HEADER: "Cloudflare-CDN-Cache-Control";
/**
 * Query parameters that only say where a reader came from (click ids, campaign tags). The page is the same with or
 * without them, so they are left out of the key; the Renderer still gets the full URL. `utm_` is a prefix.
 */
export const TRACKING_PARAMS: string[];
export type PurgeCache = {
    purge?: ((options: {
        tags: string[];
    }) => Promise<{
        success: boolean;
        errors?: unknown[];
    }>) | undefined;
};
