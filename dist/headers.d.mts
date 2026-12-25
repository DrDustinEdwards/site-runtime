/**
 * OSHP's Permissions-Policy with each named feature allowed for the site's own pages. Edits the parsed list, not the
 * string, so a change in OSHP's spelling cannot leave a feature denied silently.
 * @param {...string} features
 */
export function permissionsAllowingSelf(...features: string[]): string;
/**
 * Cross-Origin-Resource-Policy per response kind. Pages, APIs and anything behind a sign-in keep `same-origin`;
 * public media and subresources other origins load (an og:image, a feed, a stylesheet, script or font for a
 * sandboxed preview frame with an opaque origin) are `cross-origin`. The check accepts `cross-origin` only on these.
 * @param {string | null | undefined} contentType the response's Content-Type
 * @returns {"cross-origin" | "same-origin"}
 */
export function corpFor(contentType: string | null | undefined): "cross-origin" | "same-origin";
/**
 * @typedef {{ value: string | null, reason: string }} HeaderOverride
 *   A header a site sends differently from the standard: its own value, or null to send none, and why. The reason is
 *   required, so a deviation is a written decision.
 */
/**
 * The header overrides a registry entry declares: PASSKEY_OVERRIDES when it opts into passkey, then its own. Its own
 * Permissions-Policy must still allow the passkey.
 * @param {import("./sites.mjs").ServedSiteEntry} entry
 * @returns {Record<string, HeaderOverride>}
 */
export function entryOverrides({ id, headers, optIns }: import("./sites.mjs").ServedSiteEntry): Record<string, HeaderOverride>;
/**
 * The set a site sends: the standard with the site's overrides applied. An override must carry a reason and change
 * something; one that restates the standard is refused.
 *
 * `site` is a registry entry imported by name, whose declared overrides are used (a Worker bundles only that entry).
 * `overrides` is the older form, for a site not built from the registry. Not both.
 *
 * `coep` turns on Cross-Origin-Embedder-Policy, which the standard leaves out (OWASP_SKIPPED): `credentialless` loads a
 * cross-origin subresource without its cookies, `require-corp` refuses one that does not opt in. `reportOnly: true`
 * sends the Report-Only header instead. Either names the report group (`report-to="csp-endpoint"`, ./csp-report). A
 * registry entry declares it as its `coep` opt-in; passed here it is for a site not built from the registry. An
 * entry's `embeds` opt-in refuses an enforced coep, and its `integrityPolicy` opt-in adds Integrity-Policy (or its
 * Report-Only form) reporting to the same group.
 * @param {{ site?: import("./sites.mjs").ServedSiteEntry, overrides?: Readonly<Record<string, HeaderOverride>>, coep?: Coep }} [options]
 */
export function buildSecurityHeaders({ site, overrides, coep }?: {
    site?: import("./sites.mjs").ServedSiteEntry;
    overrides?: Readonly<Record<string, HeaderOverride>>;
    coep?: Coep;
}): Record<string, string>;
/** @typedef {{ value: "credentialless" | "require-corp", reportOnly?: boolean }} Coep */
/**
 * A Set-Cookie value for a cookie that holds a sign-in or anything script must never read (ASVS 3.3.1 to 3.3.4):
 * named `__Host-<name>` (the browser refuses it unless Secure, host-only and on `/`), HttpOnly, SameSite Lax (or
 * Strict). `maxAge: 0` with an empty value ends it. A name or value a cookie cannot carry is refused, never encoded.
 * A `path` other than `/` cannot be `__Host-`, so it is `__Secure-<name>` with the same attributes and no Domain.
 * Read either back with readCookie.
 * @param {string} name the name without its prefix
 * @param {string} value
 * @param {{ maxAge?: number, sameSite?: "Lax" | "Strict", httpOnly?: boolean, path?: string }} [options]
 *   `httpOnly: false` only for a cookie script must read, which is never a session
 */
export function hostCookie(name: string, value: string, { maxAge, sameSite, httpOnly, path }?: {
    maxAge?: number;
    sameSite?: "Lax" | "Strict";
    httpOnly?: boolean;
    path?: string;
}): string;
/**
 * Every cookie the request carries, as [name, value] in the order sent, both trimmed. A part with no "=" is a value
 * with an empty name (RFC 6265bis 5.6): it never matches a name and still counts.
 * @param {Request} request
 */
export function cookiePairs(request: Request): [string, string][];
/**
 * The value of a cookie hostCookie wrote, by its name without the prefix: `__Host-<name>`, else `__Secure-<name>`.
 * A bare `<name>` is never read, since a sibling subdomain or plaintext page could have set it. The first of a
 * repeated name wins, as browsers send the most specific path first (RFC 6265 5.4). Null when there is none.
 * @param {Request} request
 * @param {string} name
 */
export function readCookie(request: Request, name: string): string | null;
/**
 * Stamps a header set onto `target`: a Headers in place, or a Response, which comes back rebuilt (so one with
 * immutable headers, such as Response.redirect's or the Cache API's, still takes it; its body streams through). A
 * WebSocket upgrade (101, or a Response carrying its `webSocket`) comes back as it is: rebuilding it would drop the
 * socket.
 *
 * `overwrite: true` (the default) makes the set authoritative; `false` keeps any value a route already chose. Pass the
 * Response, not immutable Headers, which throw on `set`. A text or XML Content-Type with no charset gains
 * `charset=utf-8` (ASVS 4.1.1).
 * @template {Headers | Response} T
 * @param {T} target
 * @param {Readonly<Record<string, string>>} [set]
 * @param {{ overwrite?: boolean }} [options]
 */
export function applyHeaderSet<T extends Headers | Response>(target: T, set?: Readonly<Record<string, string>>, { overwrite }?: {
    overwrite?: boolean;
}): T;
/**
 * A Cloudflare `_headers` file for the static assets, which the asset server answers without running the Worker.
 * `set` goes on `/*`, minus any Content-Security-Policy; `paths` adds or changes headers on a path pattern. Cloudflare
 * joins a header two matching rules set, so a path that changes a header of the set first detaches the `/*` value
 * with `! Name`, as does one that changes a header a `/*` rule of `paths` adds. `comment` lines lead the file as
 * `# ...`. `charset: true` adds a rule per static extension: `charset=utf-8` on each text type, and the CORP corpFor
 * gives its type (stylesheets, scripts, images and fonts `cross-origin`, nothing else). A `paths` entry for one of
 * those patterns is merged into its rule, its own values winning.
 * @param {Readonly<Record<string, string>>} set
 * @param {{ paths?: Readonly<Record<string, Readonly<Record<string, string>>>>, comment?: string | readonly string[], charset?: boolean }} [options]
 */
export function headersFile(set: Readonly<Record<string, string>>, { paths, comment, charset }?: {
    paths?: Readonly<Record<string, Readonly<Record<string, string>>>>;
    comment?: string | readonly string[];
    charset?: boolean;
}): string;
/**
 * The OSHP recommendations left out of the standard set, and why: each would break a normal site if sent on every
 * response, or is not one value for every site.
 * @type {Readonly<Record<string, string>>}
 */
export const OWASP_SKIPPED: Readonly<Record<string, string>>;
/**
 * Permissions-Policy features OSHP lists that a browser answers with a console warning ("Unrecognized feature"). Chromium
 * ships `web-share` on some platforms only, so every page load on the others warned. `interest-cohort` opted out of FLoC,
 * which Chrome removed (https://developer.chrome.com/blog/floc). Leaving one out costs nothing: an unknown feature is not
 * restricted anyway, and `web-share` already defaults to the page's own origin where it exists.
 */
export const PERMISSIONS_POLICY_UNRECOGNIZED: readonly string[];
/**
 * The standard set: OSHP's recommendations minus OWASP_SKIPPED, in OSHP's words, except the Permissions-Policy features
 * in PERMISSIONS_POLICY_UNRECOGNIZED.
 * @type {Readonly<Record<string, string>>}
 */
export const STANDARD_SECURITY_HEADERS: Readonly<Record<string, string>>;
/**
 * The headers OSHP recommends for a logout response only (Clear-Site-Data).
 * @type {Readonly<Record<string, string>>}
 */
export const LOGOUT_HEADERS: Readonly<Record<string, string>>;
/** The override for a site on the HSTS preload list (hstspreload.org wants a year or more, includeSubDomains, preload). */
export const HSTS_PRELOAD: Readonly<{
    value: "max-age=63072000; includeSubDomains; preload";
    reason: "The site is on the HSTS preload list.";
}>;
/** The override for a site offering passkey sign-in; OSHP's `publickey-credentials-get=()` refuses every passkey. */
export const PASSKEY_OVERRIDES: Readonly<{
    "Permissions-Policy": Readonly<{
        value: string;
        reason: "Passkey sign-in (./sign-in) calls navigator.credentials.get, which OSHP's publickey-credentials-get=() refuses; allowed for the site's own pages only.";
    }>;
}>;
/**
 * What an uploaded file is served with (ASVS 5.4.1): nosniff, and a sandboxed policy that runs no script and loads
 * nothing, so a file opened on its own (an SVG, an HTML file renamed to .png) is inert. Inline styles stay: an SVG
 * draws with them and they run no code.
 * @type {Readonly<Record<string, string>>}
 */
export const UPLOAD_HEADERS: Readonly<Record<string, string>>;
/**
 * A header a site sends differently from the standard: its own value, or null to send none, and why. The reason is
 * required, so a deviation is a written decision.
 */
export type HeaderOverride = {
    value: string | null;
    reason: string;
};
export type Coep = {
    value: "credentialless" | "require-corp";
    reportOnly?: boolean;
};
