/**
 * The Worker in front of a static site's assets, so each gets the same speed and caching headers as the rendered
 * sites: canonical redirect (`canonical`), CSP report endpoint (`reportPath`), `/health` with `sha` from `DEPLOY_SHA`,
 * the maintenance page while `MAINTENANCE` is "1" or "true" (every path but `/health`), prefetch rules and the
 * `Speculation-Rules` header (so Cloudflare's generic Speed Brain rules are not used), the preload `Link` header,
 * `Server-Timing`, charset=utf-8 and any header of `headers` the page's own `_headers` rules left out.
 *
 * A path with no file gets the 404 page with status 404, `private, no-store` and `X-Robots-Tag: noindex`, so no
 * browser or proxy keeps a "not found" after the page exists. A page answered to a request carrying a cookie is
 * `private, no-store` too; the 404 page's own address answers 404 as well, never a 200 a crawler could index as a
 * soft 404.
 *
 * Other files pass through untouched. In wrangler, `run_worker_first` sends the Worker every page and leaves hashed
 * files to the asset server, such as `["/*", "!/assets/*"]`.
 */

import {
  CSP_REPORT_GROUP,
  CSP_REPORT_PATH,
  buildContentSecurityPolicy,
  buildStagedPolicy,
  reportingEndpoints,
} from "./csp.mjs";
import { rateLimitAllow, receiveCspReport } from "./csp-report.mjs";
import { compressUntransformed, UNCACHED, untransformedPage } from "./edge-cache.mjs";
import { applyHeaderSet, buildSecurityHeaders, headersFile } from "./headers.mjs";
import { healthResponse } from "./health.mjs";
import { deployedSha } from "./deploy.mjs";
import { maintenanceOn, maintenanceResponse } from "./maintenance.mjs";
import {
  SPECULATION_RULES_HEADER,
  SPECULATION_RULES_PATH,
  speculationRulesResponse,
} from "./prefetch.mjs";
import { withPreloadHeader } from "./preload.mjs";
import { serverTiming } from "./server-timing.mjs";
import { canonicalRedirect } from "./url.mjs";

/** @import { speculationRules } from "./prefetch.mjs" */
/** @import { ServedSiteEntry } from "./sites.mjs" */

/**
 * @typedef {object} StaticSiteOptions
 * @property {ServedSiteEntry} [site] The site's registry entry, whose set (staticHeaders) its `_headers` file was written from.
 * @property {Readonly<Record<string, string>>} [headers] With `site`, what the site adds to that set; without it, the whole set.
 * @property {string} [preload] The `Link` header value, `preloads(...).header`, sent on a 200 page.
 * @property {string | null} [reportPath] Where Content-Security-Policy reports are received; null for none. Default /csp-report.
 * @property {Parameters<typeof speculationRules>[0] | false} [prefetch] The prefetch rules' options, or false to serve none and send no Speculation-Rules header.
 * @property {Parameters<typeof canonicalRedirect>[1] | false} [canonical] canonicalRedirect's options, or false to redirect nothing (a site whose files end in a slash).
 * @property {string} [notFound] The 404 page's path. Default /404.
 * @property {string} [siteName] The site's name on the maintenance page.
 * @property {string | false} [health] Where the /health response (./health, with `sha` from DEPLOY_SHA) is served, or false for none. Default /health.
 * @property {boolean} [untransformedPages] Every HTML page leaves with `no-transform`, compressed by the Worker, as ./worker's option of the same name: the edge's Web Analytics and Search for Agents edits drop a page's ETag. The site's build then writes the beacon and the search lines into its pages (./csp cloudflareBeaconPinned, searchForAgentsMeta).
 */

/**
 * @typedef {{
 *   ASSETS: { fetch(request: Request): Promise<Response> },
 *   CSP_REPORT_RATE_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> },
 *   DEPLOY_SHA?: string,
 *   MAINTENANCE?: string,
 * }} StaticSiteEnv
 */

/** The opt-ins that are the page policy's options too (buildContentSecurityPolicy). */
const POLICY_OPT_INS = /** @type {const} */ ([
  "cloudflareWebAnalytics",
  "inlineScripts",
  "strictDynamic",
  "framedBySameOrigin",
  "embeds",
  "baseUriSelf",
  "formTargets",
]);

/**
 * A site's headers from its registry entry: `set`, what every response carries (buildSecurityHeaders({ site }), then
 * `headers`), and `file`, the `_headers` text. A static site whose entry has `assets.policy` serves every page under
 * that one policy, reporting to /csp-report on its own origin or `assets.reportOrigin`; it is in `file` as a `/*` rule
 * of its own, since headersFile keeps a policy off the set's block. What the entry stages goes in a Report-Only policy
 * beside it. The site-runtime-headers bin writes `file`.
 * @param {import("./sites.mjs").ServedSiteEntry} entry
 * @param {{ headers?: Readonly<Record<string, string>> }} [options]
 * @returns {{ set: Record<string, string>, file: string }}
 */
export function staticHeaders(entry, { headers = {} } = {}) {
  const { policy, reportOrigin = entry.origin, paths = {} } = entry.assets ?? {};
  /** @type {Record<string, string>} */
  const set = { ...buildSecurityHeaders({ site: entry }), ...headers };
  /** @type {Record<string, Record<string, string>>} */
  const rules = {};
  if (policy) {
    const optIns = Object.fromEntries(
      POLICY_OPT_INS.flatMap((key) =>
        entry.optIns?.[key] ? [[key, entry.optIns[key].value]] : [],
      ),
    );
    const remote = new URL(reportOrigin).origin !== entry.origin;
    const types = entry.optIns?.trustedTypes?.value;
    const unlisted = entry.optIns?.denyUnlisted?.value;
    /** @type {import("./csp.mjs").SitePolicy} */
    const options = {
      ...optIns,
      denyUnlisted: unlisted === true,
      ...(types === true ? { trustedTypes: true } : {}),
      ...policy,
      reportUri: remote ? new URL(CSP_REPORT_PATH, reportOrigin).href : CSP_REPORT_PATH,
    };
    const csp = buildContentSecurityPolicy(options);
    set[csp.name] = csp.value;
    rules["/*"] = { [csp.name]: csp.value };
    // What the entry stages (a "report-only" trustedTypes or denyUnlisted) rides in the Report-Only policy beside it.
    const staged = {
      ...(types === "report-only" ? { trustedTypes: /** @type {const} */ (true) } : {}),
      ...(unlisted === "report-only" ? { denyUnlisted: true } : {}),
    };
    if (Object.keys(staged).length > 0) {
      const companion = buildStagedPolicy(options, staged);
      set[companion.name] = companion.value;
      rules["/*"][companion.name] = companion.value;
    }
    set["Reporting-Endpoints"] = reportingEndpoints(
      CSP_REPORT_GROUP,
      new URL(CSP_REPORT_PATH, reportOrigin),
    );
  }
  for (const [pattern, added] of Object.entries(paths))
    rules[pattern] = { ...rules[pattern], ...added };
  const file = headersFile(set, {
    charset: true,
    comment: `Written by site-runtime-headers from the site registry (@dustinedwards/site-runtime/sites, ${entry.id}). Do not edit.`,
    paths: rules,
  });
  return { set, file };
}

/**
 * The fetch handler for a static site. `site` is its registry entry, with `headers` added to its set; without `site`,
 * `headers` is the whole set.
 * @param {{
 *   site?: import("./sites.mjs").ServedSiteEntry,
 *   headers?: Readonly<Record<string, string>>,
 *   preload?: string,
 *   reportPath?: string | null,
 *   prefetch?: Parameters<typeof speculationRulesResponse>[0] | false,
 *   canonical?: Parameters<typeof canonicalRedirect>[1] | false,
 *   notFound?: string,
 *   siteName?: string,
 *   health?: string | false,
 *   untransformedPages?: boolean,
 * }} [options]
 */
export function staticSite({
  site,
  headers: extra = {},
  preload = "",
  reportPath = CSP_REPORT_PATH,
  prefetch = {},
  canonical = {},
  notFound = "/404",
  siteName,
  health = "/health",
  untransformedPages = false,
} = {}) {
  const headers = site ? staticHeaders(site, { headers: extra }).set : extra;
  return {
    /** @param {Request} request @param {StaticSiteEnv} env */
    async fetch(request, env) {
      const url = new URL(request.url);
      const redirect = canonical === false ? null : canonicalRedirect(request, canonical);
      if (redirect) return applyHeaderSet(redirect, headers);
      if (reportPath && url.pathname === reportPath) {
        const limiter = env.CSP_REPORT_RATE_LIMIT;
        const allow = limiter ? rateLimitAllow(limiter) : undefined;
        return receiveCspReport(request, { headers, allow });
      }
      if (health !== false && url.pathname === health)
        return applyHeaderSet(await healthResponse({ sha: deployedSha(env) }), headers);
      if (maintenanceOn(env)) return applyHeaderSet(maintenanceResponse({ siteName }), headers);
      if (prefetch !== false && url.pathname === SPECULATION_RULES_PATH)
        return applyHeaderSet(speculationRulesResponse(prefetch, request), headers);

      const start = performance.now();
      let response = await env.ASSETS.fetch(request);
      const missing =
        (request.method === "GET" || request.method === "HEAD") && response.status === 404;
      if (missing) {
        // The 404 page through the asset server, so its own `_headers` rules (its policy) come with it.
        const page = await env.ASSETS.fetch(new Request(new URL(notFound, url)));
        if (page.ok) {
          await response.body?.cancel();
          response = new Response(request.method === "HEAD" ? null : page.body, {
            status: 404,
            headers: page.headers,
          });
        }
      } else if (
        url.pathname === notFound &&
        response.status === 200 &&
        (request.method === "GET" || request.method === "HEAD")
      )
        response = new Response(response.body, { status: 404, headers: response.headers });
      const ms = performance.now() - start;
      if (!(response.headers.get("Content-Type") ?? "").startsWith("text/html")) return response;

      const out = new Headers(response.headers);
      applyHeaderSet(out, headers, { overwrite: false });
      if (prefetch !== false)
        out.set(SPECULATION_RULES_HEADER.name, SPECULATION_RULES_HEADER.value);
      out.append("Server-Timing", serverTiming([{ name: "asset", ms }]));
      if (response.status >= 400 || request.headers.has("Cookie"))
        out.set("Cache-Control", UNCACHED);
      // An error page is never a result, as the rendered sites' 404s say in their robots meta.
      if (response.status >= 400) out.set("X-Robots-Tag", "noindex");
      const page = new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: out,
      });
      const sent = response.status === 200 ? withPreloadHeader(page, preload) : page;
      return untransformedPages ? untransformed(sent, request) : sent;
    },
  };
}

/**
 * A page with `no-transform`, compressed here. The asset server's ETag is strong and names the stored bytes, so once
 * the body is encoded it is sent weak: the same page, other bytes.
 * @param {Response} page
 * @param {Request} request
 */
function untransformed(page, request) {
  const sent = compressUntransformed(untransformedPage(page), request);
  const etag = sent.headers.get("ETag");
  if (etag && !etag.startsWith("W/") && sent.headers.has("Content-Encoding"))
    sent.headers.set("ETag", `W/${etag}`);
  return sent;
}
