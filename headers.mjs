/**
 * The standard response header set every site sends, and one way to apply a set.
 *
 * Values are the OWASP Secure Headers Project's (OSHP), read by update-owasp.mjs. A site that must differ says so,
 * with a reason, in `overrides`, and the check holds it to the set it declared.
 */

import { CSP_REPORT_GROUP, integrityPolicy } from "./csp.mjs";
import { permissionsAllowingEmbeds } from "./embeds.mjs";
import { OWASP_RECOMMENDED } from "./owasp-headers.mjs";

/**
 * The OSHP recommendations left out of the standard set, and why: each would break a normal site if sent on every
 * response, or is not one value for every site.
 * @type {Readonly<Record<string, string>>}
 */
export const OWASP_SKIPPED = /* @__PURE__ */ Object.freeze({
  "Cache-Control":
    "OSHP's `no-store, max-age=0` on every response makes nothing cacheable, edge caches included; a site sets caching per route.",
  "Clear-Site-Data":
    "On every response it wipes the reader's cookies, storage and cache at each page load, which logs everyone out of everything; OSHP's own suite tests it on the logout page only, so it is exported as LOGOUT_HEADERS for a site's logout response.",
  "Cross-Origin-Embedder-Policy":
    "`require-corp` refuses every cross-origin subresource that does not opt in with Cross-Origin-Resource-Policy or CORS, which breaks images, fonts and scripts a normal site loads from elsewhere; a site turns it on only when it needs cross-origin isolation.",
  "Content-Security-Policy":
    "A policy is not one string for every site: it names what that site loads, so the package builds it from the site's own list (buildContentSecurityPolicy) instead of sharing OSHP's `default-src 'self'` example.",
});

/**
 * Permissions-Policy features OSHP lists that a browser answers with a console warning ("Unrecognized feature"). Chromium
 * ships `web-share` on some platforms only, so every page load on the others warned. `interest-cohort` opted out of FLoC,
 * which Chrome removed (https://developer.chrome.com/blog/floc). Leaving one out costs nothing: an unknown feature is not
 * restricted anyway, and `web-share` already defaults to the page's own origin where it exists.
 */
export const PERMISSIONS_POLICY_UNRECOGNIZED = /* @__PURE__ */ Object.freeze([
  "web-share",
  "interest-cohort",
]);

/** A Permissions-Policy value without the features in PERMISSIONS_POLICY_UNRECOGNIZED. @param {string} value */
function withoutUnrecognized(value) {
  return value
    .split(",")
    .map((d) => d.trim())
    .filter((d) => d && !PERMISSIONS_POLICY_UNRECOGNIZED.includes(d.split("=")[0] ?? ""))
    .join(", ");
}

/**
 * The standard set: OSHP's recommendations minus OWASP_SKIPPED, in OSHP's words, except the Permissions-Policy features
 * in PERMISSIONS_POLICY_UNRECOGNIZED.
 * @type {Readonly<Record<string, string>>}
 */
export const STANDARD_SECURITY_HEADERS = /* @__PURE__ */ (() =>
  Object.freeze(
    Object.fromEntries(
      Object.entries(OWASP_RECOMMENDED)
        .filter(([name]) => !(name in OWASP_SKIPPED))
        .map(([name, value]) => [
          name,
          name === "Permissions-Policy" ? withoutUnrecognized(value) : value,
        ]),
    ),
  ))();

/**
 * The headers OSHP recommends for a logout response only (Clear-Site-Data).
 * @type {Readonly<Record<string, string>>}
 */
export const LOGOUT_HEADERS = /* @__PURE__ */ (() =>
  Object.freeze({ "Clear-Site-Data": OWASP_RECOMMENDED["Clear-Site-Data"] ?? "" }))();

/**
 * OSHP's Permissions-Policy with each named feature allowed for the site's own pages. Edits the parsed list, not the
 * string, so a change in OSHP's spelling cannot leave a feature denied silently.
 * @param {...string} features
 */
export function permissionsAllowingSelf(...features) {
  const directives = (STANDARD_SECURITY_HEADERS["Permissions-Policy"] ?? "")
    .split(",")
    .map((d) => d.trim())
    .filter(Boolean);
  const kept = directives.filter((d) => !features.includes(d.split("=")[0] ?? ""));
  return [...kept, ...features.map((f) => `${f}=(self)`)].join(", ");
}

/** The override for a site on the HSTS preload list (hstspreload.org wants a year or more, includeSubDomains, preload). */
export const HSTS_PRELOAD = /* @__PURE__ */ Object.freeze({
  value: "max-age=63072000; includeSubDomains; preload",
  reason: "The site is on the HSTS preload list.",
});

/** The override for a site offering passkey sign-in; OSHP's `publickey-credentials-get=()` refuses every passkey. */
export const PASSKEY_OVERRIDES = /* @__PURE__ */ Object.freeze({
  "Permissions-Policy": /* @__PURE__ */ Object.freeze({
    value: /* @__PURE__ */ permissionsAllowingSelf("publickey-credentials-get"),
    reason:
      "Passkey sign-in (./sign-in) calls navigator.credentials.get, which OSHP's publickey-credentials-get=() refuses; allowed for the site's own pages only.",
  }),
});

/**
 * Cross-Origin-Resource-Policy per response kind. Pages, APIs and anything behind a sign-in keep `same-origin`;
 * public media and subresources other origins load (an og:image, a feed, a stylesheet, script or font for a
 * sandboxed preview frame with an opaque origin) are `cross-origin`. The check accepts `cross-origin` only on these.
 * @param {string | null | undefined} contentType the response's Content-Type
 * @returns {"cross-origin" | "same-origin"}
 */
export function corpFor(contentType) {
  return /^\s*(image\/|font\/|text\/css|(text|application)\/javascript|application\/(rss|atom)\+xml|application\/feed\+json)/i.test(
    contentType ?? "",
  )
    ? "cross-origin"
    : "same-origin";
}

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
export function entryOverrides({ id, headers = {}, optIns = {} }) {
  const merged = { ...(optIns.passkey?.value ? PASSKEY_OVERRIDES : {}), ...headers };
  if (
    optIns.passkey?.value &&
    !/publickey-credentials-get=\(self\)/.test(merged["Permissions-Policy"]?.value ?? "")
  ) {
    throw new Error(
      `${id} opts into passkey but its Permissions-Policy refuses publickey-credentials-get`,
    );
  }
  return merged;
}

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
export function buildSecurityHeaders({ site, overrides, coep } = {}) {
  if (site !== undefined && overrides !== undefined)
    throw new Error(
      "pass site or overrides, not both: a site's deviations live in its registry entry",
    );
  if (typeof site === "string")
    throw new Error(
      `pass the registry entry, not its id: import { ... } from "@dustinedwards/site-runtime/sites" (${site})`,
    );
  overrides = site === undefined ? (overrides ?? {}) : entryOverrides(site);
  /** @type {Record<string, string>} */
  const set = { ...STANDARD_SECURITY_HEADERS };
  for (const [name, { value, reason }] of Object.entries(overrides)) {
    // A registry entry's reasons are kept out of a Worker's bundle (sites-deviations.mjs); the registry's test holds them.
    if (site === undefined && (typeof reason !== "string" || reason.trim().length < 12))
      throw new Error(`the override of ${name} gives no reason`);
    if (value === (STANDARD_SECURITY_HEADERS[name] ?? undefined))
      throw new Error(`the override of ${name} says what the standard already says`);
    if (value !== null && typeof value !== "string")
      throw new Error(`the override of ${name} is neither a value nor null`);
    if (value === null) {
      if (!(name in set))
        throw new Error(`the override of ${name} removes a header the standard does not send`);
      delete set[name];
    } else if (value.trim() === "") {
      throw new Error(`the override of ${name} is empty; use null to send none`);
    } else {
      set[name] = value;
    }
  }
  // A post's players (./embeds): their features in the Permissions-Policy, and no enforced COEP (no player sends one).
  if (site?.optIns?.embeds?.value) {
    set["Permissions-Policy"] = permissionsAllowingEmbeds(set["Permissions-Policy"] ?? "");
    if (site.optIns.coep && !site.optIns.coep.reportOnly)
      throw new Error(
        `${site.id} embeds players, which send no Cross-Origin-Embedder-Policy, so an enforced coep refuses them; keep it reportOnly`,
      );
  }
  const embedder = coep ?? site?.optIns?.coep;
  if (embedder) {
    if (embedder.value !== "credentialless" && embedder.value !== "require-corp")
      throw new Error(
        `coep is "credentialless" or "require-corp", not ${JSON.stringify(embedder.value)}`,
      );
    set[
      embedder.reportOnly
        ? "Cross-Origin-Embedder-Policy-Report-Only"
        : "Cross-Origin-Embedder-Policy"
    ] = `${embedder.value}; report-to="${CSP_REPORT_GROUP}"`;
  }
  const integrity = site?.optIns?.integrityPolicy?.value;
  if (integrity) {
    if (integrity !== "enforce" && integrity !== "report-only")
      throw new Error(
        `integrityPolicy is "enforce" or "report-only", not ${JSON.stringify(integrity)}`,
      );
    const { name, value } = integrityPolicy({ reportOnly: integrity === "report-only" });
    set[name] = value;
  }
  return set;
}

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
export function hostCookie(
  name,
  value,
  { maxAge, sameSite = "Lax", httpOnly = true, path = "/" } = {},
) {
  if (!/^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/.test(name) || /^__(host|secure)-/i.test(name))
    throw new Error(`${JSON.stringify(name)} is not a cookie name (give it without its prefix)`);
  if (!/^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*$/.test(value))
    throw new Error(`the value of cookie ${name} holds a character a cookie cannot carry`);
  if (sameSite !== "Lax" && sameSite !== "Strict")
    throw new Error(`SameSite is Lax or Strict, not ${JSON.stringify(sameSite)}`);
  if (maxAge !== undefined && !(Number.isInteger(maxAge) && maxAge >= 0))
    throw new Error(`maxAge is whole seconds, got ${maxAge}`);
  if (!/^\/[\x21-\x3A\x3C-\x7E]*$/.test(path))
    throw new Error(`a cookie path starts with / and holds no ; or space, got ${path}`);
  return [
    `${cookiePrefix(path)}${name}=${value}`,
    `Path=${path}`,
    "Secure",
    ...(httpOnly ? ["HttpOnly"] : []),
    `SameSite=${sameSite}`,
    ...(maxAge === undefined ? [] : [`Max-Age=${maxAge}`]),
  ].join("; ");
}

/** @param {string} path */
const cookiePrefix = (path) => (path === "/" ? "__Host-" : "__Secure-");

/**
 * Every cookie the request carries, as [name, value] in the order sent, both trimmed. A part with no "=" is a value
 * with an empty name (RFC 6265bis 5.6): it never matches a name and still counts.
 * @param {Request} request
 */
export function cookiePairs(request) {
  /** @type {[string, string][]} */
  const pairs = [];
  for (const part of (request.headers.get("Cookie") ?? "").split(";")) {
    const pair = part.trim();
    if (!pair) continue;
    const eq = pair.indexOf("=");
    pairs.push(eq < 0 ? ["", pair] : [pair.slice(0, eq).trim(), pair.slice(eq + 1).trim()]);
  }
  return pairs;
}

/**
 * The value of a cookie hostCookie wrote, by its name without the prefix: `__Host-<name>`, else `__Secure-<name>`.
 * A bare `<name>` is never read, since a sibling subdomain or plaintext page could have set it. The first of a
 * repeated name wins, as browsers send the most specific path first (RFC 6265 5.4). Null when there is none.
 * @param {Request} request
 * @param {string} name
 */
export function readCookie(request, name) {
  /** @type {Map<string, string>} */
  const jar = new Map();
  for (const [key, value] of cookiePairs(request)) if (!jar.has(key)) jar.set(key, value);
  return jar.get(`__Host-${name}`) ?? jar.get(`__Secure-${name}`) ?? null;
}

/**
 * What an uploaded file is served with (ASVS 5.4.1): nosniff, and a sandboxed policy that runs no script and loads
 * nothing, so a file opened on its own (an SVG, an HTML file renamed to .png) is inert. Inline styles stay: an SVG
 * draws with them and they run no code.
 * @type {Readonly<Record<string, string>>}
 */
export const UPLOAD_HEADERS = /* @__PURE__ */ Object.freeze({
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
});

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
export function applyHeaderSet(target, set = STANDARD_SECURITY_HEADERS, { overwrite = true } = {}) {
  if (target instanceof Response) {
    if (
      target.status === 101 ||
      /** @type {Response & { webSocket?: unknown }} */ (target).webSocket
    )
      return target;
    const headers = new Headers(target.headers);
    applyHeaderSet(headers, set, { overwrite });
    return /** @type {T} */ (
      new Response(target.body, { status: target.status, statusText: target.statusText, headers })
    );
  }
  const headers = /** @type {Headers} */ (target);
  for (const [name, value] of Object.entries(set)) {
    if (overwrite || !headers.has(name)) headers.set(name, value);
  }
  const type = headers.get("Content-Type");
  if (type && /^\s*(text\/|[^;]*[/+]xml\s*$)/i.test(type) && !/;/.test(type))
    headers.set("Content-Type", `${type.trim()}; charset=utf-8`);
  return target;
}

/** The headers a static `_headers` file leaves out: a page's policy names what that page loads, and may carry a nonce. */
const POLICY_HEADERS = ["content-security-policy", "content-security-policy-report-only"];

/** Static files whose headers the asset server gets wrong, by extension: text with no charset, fonts with same-origin CORP. */
const STATIC_TYPES = /* @__PURE__ */ Object.freeze({
  html: "text/html",
  css: "text/css",
  js: "text/javascript",
  mjs: "text/javascript",
  txt: "text/plain",
  xml: "application/xml",
  svg: "image/svg+xml",
  woff2: "font/woff2",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  avif: "image/avif",
  gif: "image/gif",
  ico: "image/x-icon",
});
/** The types the asset server sends without a charset that need one: text, and SVG, which is XML. */
const NEEDS_CHARSET = /^(text\/|application\/xml$|image\/svg\+xml$)/;

/** Cloudflare refuses a `_headers` line over this many characters (error 100324). */
const HEADERS_LINE_LIMIT = 2000;

/**
 * A value that would put its `_headers` line over Cloudflare's limit, cut at its top-level commas (not those inside
 * parentheses or quotes) into parts that each fit. Cloudflare joins a header on several lines with ", ", so the
 * reader gets the one value back. A value that fits, or has no comma to cut at, is left as it is (the latter throws).
 * @param {string} name
 * @param {string} value
 */
function splitLongValue(name, value) {
  const room = HEADERS_LINE_LIMIT - `  ${name}: `.length;
  if (value.length <= room) return [value];
  /** @type {string[]} */
  const items = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value[i];
    if (c === '"') quoted = !quoted;
    else if (!quoted && c === "(") depth++;
    else if (!quoted && c === ")") depth--;
    else if (!quoted && depth === 0 && c === ",") {
      items.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  items.push(value.slice(start).trim());
  /** @type {string[]} */
  const parts = [];
  for (const item of items) {
    if (item.length > room)
      throw new Error(
        `header ${JSON.stringify(name)} has an item of ${item.length} characters, over the ${HEADERS_LINE_LIMIT}-character line limit of a _headers file`,
      );
    const last = parts.length - 1;
    if (last >= 0 && /** @type {string} */ (parts[last]).length + 2 + item.length <= room)
      parts[last] += `, ${item}`;
    else parts.push(item);
  }
  return parts;
}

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
export function headersFile(set, { paths = {}, comment = [], charset = false } = {}) {
  const line = (/** @type {string} */ name, /** @type {string} */ value) => {
    if (/[\r\n:]/.test(name) || /[\r\n]/.test(value))
      throw new Error(`header ${JSON.stringify(name)} cannot be written on one line`);
    return splitLongValue(name, value)
      .map((part) => `  ${name}: ${part}`)
      .join("\n");
  };
  const base = Object.entries(set).filter(([name]) => !POLICY_HEADERS.includes(name.toLowerCase()));
  const baseNames = new Set(base.map(([name]) => name.toLowerCase()));
  const baseCorp = base.find(
    ([name]) => name.toLowerCase() === "cross-origin-resource-policy",
  )?.[1];
  const notes = (typeof comment === "string" ? comment.split("\n") : comment).map((text) =>
    text ? `# ${text}` : "#",
  );
  /** @type {Map<string, Record<string, string>>} */
  const rules = new Map();
  if (charset) {
    for (const [ext, type] of Object.entries(STATIC_TYPES)) {
      const corp = corpFor(type);
      rules.set(`/*.${ext}`, {
        ...(NEEDS_CHARSET.test(type) ? { "Content-Type": `${type}; charset=utf-8` } : {}),
        ...(baseCorp && corp !== baseCorp ? { "Cross-Origin-Resource-Policy": corp } : {}),
      });
    }
    // A folder's index page is answered at `/` or a path ending in `/`, with no extension for a `/*.html` rule to match.
    for (const pattern of ["/", "/*/"])
      rules.set(pattern, { "Content-Type": "text/html; charset=utf-8" });
  }
  for (const [pattern, headers] of Object.entries(paths))
    rules.set(pattern, { ...rules.get(pattern), ...headers });
  // A header a `/*` rule of `paths` adds (a static site's one page policy) is detached the same way on a path that sets its own.
  const starNames = new Set(Object.keys(paths["/*"] ?? {}).map((name) => name.toLowerCase()));
  const blocks = [["/*", ...base.map(([name, value]) => line(name, value))].join("\n")];
  for (const [pattern, headers] of rules) {
    if (!pattern.startsWith("/") || /\s/.test(pattern))
      throw new Error(`${JSON.stringify(pattern)} is not a path pattern`);
    const entries = Object.entries(headers);
    if (entries.length === 0) continue;
    const detach = entries
      .filter(
        ([name]) =>
          baseNames.has(name.toLowerCase()) ||
          (pattern !== "/*" && starNames.has(name.toLowerCase())),
      )
      .map(([name]) => `  ! ${name}`);
    blocks.push(
      [pattern, ...detach, ...entries.map(([name, value]) => line(name, value))].join("\n"),
    );
  }
  return `${notes.map((note) => `${note}\n`).join("")}${blocks.join("\n\n")}\n`;
}
