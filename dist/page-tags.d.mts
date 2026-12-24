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
 * injects nothing: the pinned release with its integrity, as React props, and the settings the edge's own tag carries.
 * `r: 1` sends each report to the site's own /cdn-cgi/rum; cloudflareinsights.com answers 404 for a zone whose beacon
 * Cloudflare manages, so a tag with the token alone counts nothing. Give the script the page's nonce as well. The
 * policy is `cloudflareWebAnalytics: true`: its script source covers this path, and connect-src 'self' the report.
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
 * Both, as the HTML a static site's build puts in each page's `<head>`: the four search lines, then the beacon tag.
 * @param {{ token: string, origin: string }} site the Web Analytics site token and the site's origin, no trailing slash
 */
export function pageTagsHtml({ token, origin }: {
    token: string;
    origin: string;
}): string;
/**
 * The two things Cloudflare adds to a page at the edge, for a site that writes them itself: the Web Analytics beacon
 * and the Search for Agents lines. Apart from ./csp so a page component that needs only the tags (root.tsx, which is in
 * the browser's bundle on a hydrating page) does not bring the policy builder with it. ./csp exports these too.
 */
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
