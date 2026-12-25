/**
 * @typedef {{
 *   site?: string | CheckedSiteEntry,
 *   standard?: Readonly<Record<string, string>>,
 *   csp?: boolean,
 *   cloudflareWebAnalytics?: boolean | "manual",
 *   inlineScripts?: "unsafe-inline",
 *   formTargets?: readonly string[],
 *   framedBySameOrigin?: boolean,
 *   baseUriSelf?: boolean,
 *   inlineStyles?: boolean,
 *   strictDynamic?: boolean,
 *   trustedTypes?: true | "report-only",
 *   denyUnlisted?: boolean | "report-only",
 *   integrityPolicy?: "enforce" | "report-only",
 *   upload?: boolean,
 * }} CheckOptions
 *   `site`: an id in the registry (./sites); the floor is the set buildSecurityHeaders({ site }) builds, and the opt-ins
 *   `site`: an id in the registry (./sites); the floor is the set buildSecurityHeaders({ site }) builds and the opt-ins
 *   below come from its entry, so a site is graded against what it declared. Each option may still be passed.
 *   `standard`: the floor without a registry entry. `csp`: false for a response that carries no policy by design (a
 *   feed, an image). `cloudflareWebAnalytics`: the policy must let the injected beacon run and report; `"manual"`: the
 *   site carries the beacon tag itself, so script-src names the bare file and connect-src https://cloudflareinsights.com.
 *   `inlineScripts`: `'unsafe-inline'` is accepted on script-src alone; script-src-elem, script-src-attr and worker-src
 *   are still refused it. `formTargets`: off-site form targets accepted after 'self' on form-action.
 *   `framedBySameOrigin` / `baseUriSelf`: true accepts 'self' beside 'none' on frame-ancestors and base-uri; false
 *   accepts 'none' alone; left out (and no `site`), either is accepted. `inlineStyles`: `'unsafe-inline'` is accepted on
 *   style-src (C11); style-src-attr's always is, since attributes run no code.
 *   Every registry site is graded on Integrity-Policy (S2), a strict script policy (C3), Trusted Types (C7),
 *   default-src 'none' (C9), COEP (I3) and the report sink (C14): a miss fails unless the entry declares a deviation,
 *   which makes it a warning. Without an entry only what the options declare is graded. `strictDynamic`,
 *   `trustedTypes`, `denyUnlisted` ("report-only" reads the Report-Only policy) and `integrityPolicy` are what a site
 *   promised: declared, the item is held to that form and no deviation can excuse it. `upload`: an uploaded file, held
 *   to A3 (nosniff, and a sandboxed policy or an attachment).
 */
/**
 * @param {Headers} headers a real response's headers
 * @param {CheckOptions} [options]
 */
export function checkSecurityHeaders(headers: Headers, options?: CheckOptions): CheckResult[];
export { checkSecurityTxt } from "./check-security-txt.mjs";
export function failures(results: CheckResult[]): CheckResult[];
/**
 * `site`: an id in the registry (./sites); the floor is the set buildSecurityHeaders({ site }) builds, and the opt-ins
 * `site`: an id in the registry (./sites); the floor is the set buildSecurityHeaders({ site }) builds and the opt-ins
 * below come from its entry, so a site is graded against what it declared. Each option may still be passed.
 * `standard`: the floor without a registry entry. `csp`: false for a response that carries no policy by design (a
 * feed, an image). `cloudflareWebAnalytics`: the policy must let the injected beacon run and report; `"manual"`: the
 * site carries the beacon tag itself, so script-src names the bare file and connect-src https://cloudflareinsights.com.
 * `inlineScripts`: `'unsafe-inline'` is accepted on script-src alone; script-src-elem, script-src-attr and worker-src
 * are still refused it. `formTargets`: off-site form targets accepted after 'self' on form-action.
 * `framedBySameOrigin` / `baseUriSelf`: true accepts 'self' beside 'none' on frame-ancestors and base-uri; false
 * accepts 'none' alone; left out (and no `site`), either is accepted. `inlineStyles`: `'unsafe-inline'` is accepted on
 * style-src (C11); style-src-attr's always is, since attributes run no code.
 * Every registry site is graded on Integrity-Policy (S2), a strict script policy (C3), Trusted Types (C7),
 * default-src 'none' (C9), COEP (I3) and the report sink (C14): a miss fails unless the entry declares a deviation,
 * which makes it a warning. Without an entry only what the options declare is graded. `strictDynamic`,
 * `trustedTypes`, `denyUnlisted` ("report-only" reads the Report-Only policy) and `integrityPolicy` are what a site
 * promised: declared, the item is held to that form and no deviation can excuse it. `upload`: an uploaded file, held
 * to A3 (nosniff, and a sandboxed policy or an attachment).
 */
export type CheckOptions = {
    site?: string | CheckedSiteEntry;
    standard?: Readonly<Record<string, string>>;
    csp?: boolean;
    cloudflareWebAnalytics?: boolean | "manual";
    inlineScripts?: "unsafe-inline";
    formTargets?: readonly string[];
    framedBySameOrigin?: boolean;
    baseUriSelf?: boolean;
    inlineStyles?: boolean;
    strictDynamic?: boolean;
    trustedTypes?: true | "report-only";
    denyUnlisted?: boolean | "report-only";
    integrityPolicy?: "enforce" | "report-only";
    upload?: boolean;
};
/**
 * `warn`: advice, or an item the site declared a deviation for; `notice`: an item no family site can meet
 * (FAMILY_DEVIATIONS). Neither fails anything.
 */
export type CheckResult = {
    id: string;
    name: string;
    pass: boolean;
    detail: string;
    warn?: boolean;
    notice?: boolean;
};
export type CheckedSiteEntry = import("./check-core.mjs").CheckedSiteEntry;
export { declined, parsePolicy } from "./check-core.mjs";
