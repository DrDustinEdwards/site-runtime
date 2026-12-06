/** @returns {string} a fresh nonce, 24 base64 characters */
export function generateNonce(): string;
/**
 * @param {string} text an inline script's exact text, as the page renders it
 * @returns {Promise<string>} `sha256-<base64>`, without the quotes the policy puts round it
 */
export function scriptHash(text: string): Promise<string>;
/**
 * The `integrity` attribute value (`sha384-<base64>`) for a file a static build writes a tag for. A classic script
 * needs `crossorigin` too, since Integrity-Policy refuses a no-cors script request whatever its integrity.
 * @param {string | ArrayBuffer | ArrayBufferView} content
 */
export function integrityHash(content: string | ArrayBuffer | ArrayBufferView): Promise<string>;
/**
 * The policy string from directives in the order given. Order is kept, so a gate comparing strings sees exactly what
 * the site wrote.
 *
 * @param {readonly string[]} directives
 */
export function buildPolicy(directives: readonly string[]): string;
/**
 * The attributes of the manual-setup beacon tag, as Cloudflare documents it, to spread onto a `<script>`. The token
 * is the public site tag, not a secret.
 * @param {string} token the Web Analytics site token
 * @returns {{ type: "module", defer: true, src: string, "data-cf-beacon": string }}
 */
export function cloudflareBeaconAttributes(token: string): {
    type: "module";
    defer: true;
    src: string;
    "data-cf-beacon": string;
};
/**
 * The beacon tag for a proxied site that sends its pages `no-transform` (./worker `untransformedPages`), where the edge
 * injects nothing: the pinned release with its integrity, as React props. Give the script the page's nonce as well.
 * @param {string} token the Web Analytics site token
 * @returns {{ type: "module", src: string, integrity: string, crossOrigin: "anonymous", "data-cf-beacon": string }}
 */
export function cloudflareBeaconPinned(token: string): {
    type: "module";
    src: string;
    integrity: string;
    crossOrigin: "anonymous";
    "data-cf-beacon": string;
};
/**
 * The `<meta>` lines Cloudflare's Search for Agents adds to a page's head, for a site that sends its pages
 * `no-transform` and so writes them itself (developers.cloudflare.com/ai-search/how-to/search-for-agents). The search
 * endpoint at /.well-known/search is the zone's and answers either way.
 * @param {string} origin the site's origin, no trailing slash
 * @returns {{ name: string, content: string }[]}
 */
export function searchForAgentsMeta(origin: string): {
    name: string;
    content: string;
}[];
/**
 * Why a source lets in hosts nobody named, or "" when it names its hosts: `*` or a host-source whose host is `*`, a
 * wildcard subdomain (any may serve JSONP or a script library), or a bare network scheme (`https:`). data: and blob:
 * are broad only where they run as script (script-src and its -elem and -attr), and data: in worker-src and
 * child-src. The one rule the builder refuses and the check fails.
 * @param {string} source a source expression as a policy writes it
 * @param {string} [directive] the directive it is in (default script-src); give default-src as script-src when it
 *   governs scripts, that is when the policy has no script-src
 */
export function broadSource(source: string, directive?: string): string;
/**
 * @typedef {{
 *   script?: readonly string[],
 *   style?: readonly string[],
 *   img?: readonly string[],
 *   font?: readonly string[],
 *   connect?: readonly string[],
 *   frame?: readonly string[],
 *   media?: readonly string[],
 * }} CspSources
 *   The hosts (or schemes, such as `data:`) a site loads, per kind, beyond 'self'. A kind with nothing extra is
 *   omitted. A source is written as a policy writes it: `https://cdn.example.com`, `data:`.
 *
 * @typedef {{
 *   sources?: CspSources,
 *   scriptHashes?: readonly string[],
 *   styleHashes?: readonly string[],
 *   nonce?: string,
 *   nonceStyles?: boolean,
 *   inlineScripts?: "unsafe-inline",
 *   strictDynamic?: boolean,
 *   styleAttributesInline?: boolean,
 *   cloudflareWebAnalytics?: boolean | "manual",
 *   reportUri?: string,
 *   reportTo?: string,
 *   reportOnly?: boolean,
 *   framedBySameOrigin?: boolean,
 *   embeds?: boolean,
 *   baseUriSelf?: boolean,
 *   denyUnlisted?: boolean,
 *   noForms?: boolean,
 *   formTargets?: readonly string[],
 *   trustedTypes?: true | readonly string[],
 *   extraDirectives?: readonly string[],
 * }} SitePolicy
 *   `scriptHashes` / `styleHashes`: `sha256-...` values (scriptHash), for responses that may not carry a nonce.
 *   `nonce`: this request's nonce, for a response that is never shared-cached; on script-src and style-src.
 *   `nonceStyles: false`: the nonce on script-src only, for a page whose styles must run as 'unsafe-inline' (listed in
 *   `sources.style`), which a nonce on style-src would switch off.
 *   `inlineScripts: "unsafe-inline"`: the last-resort opt-in for inline scripts neither a nonce nor hashes can cover.
 *   Refused beside a nonce or hashes, since a browser ignores 'unsafe-inline' when either is present and the page's
 *   inline scripts would stop running.
 *   `strictDynamic`: `'strict-dynamic'` on script-src, so a trusted script may load others. A browser then ignores
 *   'self' and host sources, so it needs a nonce or script hashes and refuses the Cloudflare beacon, which the edge
 *   injects with no nonce. Refused as a raw script source.
 *   `styleAttributesInline`: `style-src-attr 'unsafe-inline'`, for pages that emit style attributes, which a nonce
 *   cannot cover; scoped to attributes, which run no code.
 *   `reportUri` / `reportTo`: where violations go, CSP_REPORT_PATH and CSP_REPORT_GROUP unless given. Both are always
 *   written: a policy with no sink hides the page it breaks; report-to reaches browsers with the Reporting API and
 *   report-uri the rest (CSP Evaluator, ASVS 3.4.7).
 *   `framedBySameOrigin`: `frame-ancestors 'self'` in place of 'none'. No other origin can be allowed to frame a site.
 *   `embeds`: the post players (EMBED_FRAME_SOURCES, ./embeds) added to frame-src.
 *   `denyUnlisted`: `default-src 'none'` in place of 'self', so a kind the policy does not name is refused.
 *   `noForms`: `form-action 'none'` in place of 'self'.
 *   `formTargets`: https origins added to `form-action 'self'`, for a form whose POST redirects off the site (Stripe
 *   Checkout or Connect OAuth): browsers apply form-action to every redirect hop of a native submission. Each is a
 *   bare https origin, never a wildcard or a path, and none goes with `noForms`.
 *   `baseUriSelf`: `base-uri 'self'` in place of 'none', for a page that writes a same-origin <base>.
 *   `trustedTypes`: `require-trusted-types-for 'script'`, so a string never reaches an injection sink (innerHTML,
 *   eval, a script's src) unless a Trusted Types policy made it; a list adds `trusted-types <names>`. Ship it
 *   Report-Only first (buildStagedPolicy), then enforce.
 */
/**
 * The Content-Security-Policy header a site sends, from what it loads. The fixed parts are the same everywhere
 * (`default-src 'self'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'none'`). A
 * source broadSource calls broad, or 'unsafe-inline' / 'unsafe-eval' as a script source, is refused here, so a site
 * cannot list its way to a policy the check would fail; 'unsafe-inline' comes only from the opt-in `inlineScripts`.
 *
 * @param {SitePolicy} site
 * @returns {{ name: "Content-Security-Policy" | "Content-Security-Policy-Report-Only", value: string }}
 */
export function buildContentSecurityPolicy(site: SitePolicy): {
    name: "Content-Security-Policy" | "Content-Security-Policy-Report-Only";
    value: string;
};
/** Where every site receives its reports (./csp-report): the default report-uri, and the path the check expects. */
export const CSP_REPORT_PATH: "/csp-report";
/** The report-to group every site names: the policy's, Integrity-Policy's endpoints and COEP's report-to. */
export const CSP_REPORT_GROUP: "csp-endpoint";
/**
 * Cloudflare Web Analytics, automatic setup. The edge injects the beacon from a VERSIONED path (/beacon.min.js/v31...,
 * measured in a browser) that the bare file URL does not match; a source ending in "/" is a path prefix, so the second
 * entry covers that one directory only. It reports to the site's own /cdn-cgi/rum, so connect-src needs 'self'. The
 * file is named, not hashed: its `integrity` changes whenever Cloudflare ships a new beacon, and a pinned hash would
 * block it within weeks.
 */
export const CLOUDFLARE_WEB_ANALYTICS: Readonly<{
    script: readonly string[];
    /**
     * Manual setup, for a site Cloudflare does not proxy (a workers.dev address): the beacon loads from the bare file
     * URL and reports to cloudflareinsights.com, so connect-src names that origin
     * (developers.cloudflare.com/web-analytics/faq, "What do I need to add to my Content Security Policy").
     */
    manual: Readonly<{
        script: readonly string[];
        connect: readonly string[];
        /**
         * One release of the beacon (2026.10.1), at the versioned URL the edge itself injects, with that file's hash:
         * a versioned URL keeps serving its own file after later releases (a 2024 one still answers), so the hash holds
         * and an enforced Integrity-Policy lets the tag run. To move to a newer release, copy the src and integrity the
         * edge injects on a page sent without `no-transform`.
         */
        pinned: Readonly<{
            src: "https://static.cloudflareinsights.com/beacon.min.js/vce701823e78c4301a35b7e07294d87301792088814092";
            integrity: "sha512-UKNk8GbxkABxKcXYuLkO16EleLGUkcvJWtpSNmExE0Too3ZaFAxTscNWEc1OdAv5/BikHawapSCaiD2XCmp+Bw==";
        }>;
    }>;
}>;
/**
 * The hosts (or schemes, such as `data:`) a site loads, per kind, beyond 'self'. A kind with nothing extra is
 * omitted. A source is written as a policy writes it: `https://cdn.example.com`, `data:`.
 */
export type CspSources = {
    script?: readonly string[];
    style?: readonly string[];
    img?: readonly string[];
    font?: readonly string[];
    connect?: readonly string[];
    frame?: readonly string[];
    media?: readonly string[];
};
/**
 * `scriptHashes` / `styleHashes`: `sha256-...` values (scriptHash), for responses that may not carry a nonce.
 * `nonce`: this request's nonce, for a response that is never shared-cached; on script-src and style-src.
 * `nonceStyles: false`: the nonce on script-src only, for a page whose styles must run as 'unsafe-inline' (listed in
 * `sources.style`), which a nonce on style-src would switch off.
 * `inlineScripts: "unsafe-inline"`: the last-resort opt-in for inline scripts neither a nonce nor hashes can cover.
 * Refused beside a nonce or hashes, since a browser ignores 'unsafe-inline' when either is present and the page's
 * inline scripts would stop running.
 * `strictDynamic`: `'strict-dynamic'` on script-src, so a trusted script may load others. A browser then ignores
 * 'self' and host sources, so it needs a nonce or script hashes and refuses the Cloudflare beacon, which the edge
 * injects with no nonce. Refused as a raw script source.
 * `styleAttributesInline`: `style-src-attr 'unsafe-inline'`, for pages that emit style attributes, which a nonce
 * cannot cover; scoped to attributes, which run no code.
 * `reportUri` / `reportTo`: where violations go, CSP_REPORT_PATH and CSP_REPORT_GROUP unless given. Both are always
 * written: a policy with no sink hides the page it breaks; report-to reaches browsers with the Reporting API and
 * report-uri the rest (CSP Evaluator, ASVS 3.4.7).
 * `framedBySameOrigin`: `frame-ancestors 'self'` in place of 'none'. No other origin can be allowed to frame a site.
 * `embeds`: the post players (EMBED_FRAME_SOURCES, ./embeds) added to frame-src.
 * `denyUnlisted`: `default-src 'none'` in place of 'self', so a kind the policy does not name is refused.
 * `noForms`: `form-action 'none'` in place of 'self'.
 * `formTargets`: https origins added to `form-action 'self'`, for a form whose POST redirects off the site (Stripe
 * Checkout or Connect OAuth): browsers apply form-action to every redirect hop of a native submission. Each is a
 * bare https origin, never a wildcard or a path, and none goes with `noForms`.
 * `baseUriSelf`: `base-uri 'self'` in place of 'none', for a page that writes a same-origin <base>.
 * `trustedTypes`: `require-trusted-types-for 'script'`, so a string never reaches an injection sink (innerHTML,
 * eval, a script's src) unless a Trusted Types policy made it; a list adds `trusted-types <names>`. Ship it
 * Report-Only first (buildStagedPolicy), then enforce.
 */
export type SitePolicy = {
    sources?: CspSources;
    scriptHashes?: readonly string[];
    styleHashes?: readonly string[];
    nonce?: string;
    nonceStyles?: boolean;
    inlineScripts?: "unsafe-inline";
    strictDynamic?: boolean;
    styleAttributesInline?: boolean;
    cloudflareWebAnalytics?: boolean | "manual";
    reportUri?: string;
    reportTo?: string;
    reportOnly?: boolean;
    framedBySameOrigin?: boolean;
    embeds?: boolean;
    baseUriSelf?: boolean;
    denyUnlisted?: boolean;
    noForms?: boolean;
    formTargets?: readonly string[];
    trustedTypes?: true | readonly string[];
    extraDirectives?: readonly string[];
};
export { buildStagedPolicy, integrityPolicy, renewNonce, reportingEndpoints } from "./csp-delivery.mjs";
