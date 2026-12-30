/**
 * The one Worker every React Router site runs: the gateway, the Renderer the Workers cache stores pages from, the
 * request log around them and the cron handler. A site names what is its own (steps, header set, preloads).
 *
 * Gateway steps, in order: canonical address first (./url), so an http request never gets a policy whose report
 * endpoint is http; maintenance; security.txt; the standard files; speculation rules; CSP reports (limited per caller
 * by CSP_REPORT_RATE_LIMIT, else dropped with 204); the operator API; a cross-site write refusal (./origin) on every
 * path but `crossSiteExempt`, before the site's `steps`, so an app's cookie-authenticated API gets the check too; the
 * `steps` (first answer wins and gets the security set); then the page.
 *
 * The page: a read with no cookie but `publicCookies`, not refused by `cacheable`, goes to the Renderer through the
 * Workers cache, keyed on the path, the query without tracking parameters, the host and each public cookie's value.
 * Everything else renders live with its own nonce and leaves private, no-store unless the route said otherwise. A live
 * write on a `purgeAfter` path purges the stored pages.
 *
 * Every render gets a nonce (./react-entry), renewed per reader (./csp renewNonce). A 304 from the cache leaves out the
 * policy: RFC 9111 4.3.4 has the browser update its stored headers from a 304, and a new nonce would not match.
 *
 * The request log wraps the gateway; the route is named from the React Router build, loaded and awaited inside the
 * request, since a promise left from a finished request can stay unsettled in workerd. A page a route marks shared
 * (`public, max-age=0`) with no edge lifetime is stored for publicPageHeaders' day, so a purge has something to reach.
 *
 * Cron: `cron(env, date, ctx)[controller.cron]` runs through ./cron runJobs, each job under its lease when CRON_LOCK is
 * bound; a trigger with no list warns `cron_unknown`.
 *
 * Needs `react-router` (not declared, as for ./context).
 */
import { withAdminIdle } from "./access.mjs";
import { CSP_REPORT_PATH, generateNonce, renewNonce } from "./csp.mjs";
import { receiveCspReport } from "./csp-report.mjs";
import { runJobs } from "./cron.mjs";
import { withNearestReads } from "./d1-session.mjs";
import { ensureTickerArmed, TICKER_NAME } from "./cron-lock/index.mjs";
import {
  cacheKey,
  compressUntransformed,
  untransformedPage,
  forReader,
  forRenderer,
  purgeAfterWrite,
} from "./edge-cache.mjs";
import { clientIp, isWrite, textResponse } from "./http.mjs";
import {
  DATABASE_DOWN_RETRY_AFTER,
  isDatabaseDown,
  logEvent,
  scrubFields,
  tokenPattern,
  withRequestLog,
} from "./log.mjs";
import { maintenanceOn, maintenanceResponse } from "./maintenance.mjs";
import { countNotFound } from "./not-found.mjs";
import { operatorResponse } from "./operator.mjs";
import { refuseCrossSite } from "./origin.mjs";
import { SPECULATION_RULES_PATH, speculationRulesResponse } from "./prefetch.mjs";
import { securityTxtResponse } from "./security-txt.mjs";
import { canonicalRedirect } from "./url.mjs";
import { deployedSha } from "./deploy.mjs";
import { withSiteSentry } from "./sentry.mjs";
import { SECURITY_TXT_PATH, answeredFiles } from "./worker-site.mjs";
import {
  forOneReader,
  pageNonce,
  publicCookieValues,
  withSpeculationRules,
} from "./worker-response.mjs";

export { defineSite, siteRenderer } from "./worker-site.mjs";
export { SECURITY_TXT_PATH };

/** @import { RouterContextProvider, ServerBuild } from "react-router" */
/** @import { CronJob } from "./cron.mjs" */
/** @import { OperatorTool } from "./operator.mjs" */
/** @import { Preconnect, Preload } from "./preload.mjs" */
/** @import { AccessSecrets, AdminSettings } from "./access.mjs" */

/**
 * The secrets and dashboard vars site-runtime reads, which `wrangler types` cannot see; a site's env.d.ts extends it
 * (`interface Env extends SiteSecrets {}`). Each is optional where the code that reads it fails closed when unset.
 *
 * - `OPERATOR_TOKEN`: The bearer for /api/operator, 32 characters or more; unset or short: 503.
 * - `CARREL_SITE_KEY`: Carrel's key for site-api's /api/carrel/v1, 32 characters or more; unset or short: refused.
 * - `TURNSTILE_SITE_KEY`: on the sign-in email link only when both keys are set.
 * - `REVIEW_SIGN_IN_EMAIL`, `REVIEW_SIGN_IN_CODE`, `REVIEW_SIGN_IN_UNTIL`: a store reviewer's fixed sign-in code
 *   (./sign-in-review.mjs), all three set as secrets so a deploy keeps them; off unless all three are set and usable.
 * @typedef {AdminSettings & Partial<AccessSecrets> & { MAINTENANCE?: string; ADMIN_IDLE_SECRET: string; OPERATOR_TOKEN?: string; CARREL_SITE_KEY?: string; ANTHROPIC_API_KEY?: string; TURNSTILE_SITE_KEY?: string; TURNSTILE_SECRET_KEY?: string; REVIEW_SIGN_IN_EMAIL?: string; REVIEW_SIGN_IN_CODE?: string; REVIEW_SIGN_IN_UNTIL?: string; }} SiteSecrets
 */

/**
 * What a site step gets beside the request.
 *
 * - `render`: The page's route rendered in-process (a Carrel preview), with `nonce` and any extra context `set`.
 * - `stylesheets`: The page stylesheet hrefs (the root's and `stylesheetRoutes`'), for a preview drawn outside React Router.
 * - `purgeAfterWrite`: Purges the stored pages once a write it accepted has answered 2xx.
 * - `secure`: The site's security set on `response`.
 * @typedef {{ url: URL; render(request: Request, extra?: RenderExtra): Promise<Response>; stylesheets(): Promise<string[]>; purgeAfterWrite(request: Request, response: Response, why: string): void; secure(response: Response, request?: Request, nonce?: string): Response; }} GatewayKit
 */

/** @typedef {{ nonce?: string; set?: (context: RouterContextProvider) => void }} RenderExtra `set` sets the site's own context keys for one render (a preview's page). */

/**
 * A site step: answers the request, or undefined to pass it on.
 * @template E
 * @typedef {(
 * request: Request,
 * env: E,
 * ctx: ExecutionContext,
 * kit: GatewayKit,
 * ) => Response | undefined | null | Promise<Response | undefined | null>} GatewayStep
 */

/** @template E @typedef {(request: Request, env: E, ctx: ExecutionContext) => Promise<Response>} FetchHandler */

/**
 * @template E
 * @typedef {object} SiteOptions
 * @property {string} name The site's name on the maintenance page.
 * @property {() => Promise<ServerBuild>} serverBuild `() => import("virtual:react-router/server-build")`.
 * @property {string} [mode] `import.meta.env.MODE`.
 * @property {(response: Response, request: Request, nonce?: string, env?: E) => Response} withSecurityHeaders The site's security set: pageSecurity's withSecurityHeaders.
 * @property {| false | { host?: string; except?: string[]; before?: ( request: Request, env: E, ) => Response | null | undefined | Promise<Response | null | undefined>; keep?: (url: URL) => boolean; }} [canonical] canonicalRedirect's options (`host`, `except`), plus `before`, a site's own earlier move, and `keep`, a test for an address whose slash stays; false for none.
 * @property {(request: Request, env: E) => Promise<Response | null> | Response | null} [files] Prelum's standardFiles handler (robots.txt, ai.txt, site.webmanifest, IndexNow key, ownership files).
 * @property {string} [securityContact] The Contact in /.well-known/security.txt: an address or a URL; default the network's (SECURITY_CONTACT). A site that is not part of the network names its own.
 * @property {string[]} [speculationExclude] Paths the hover prefetch never fetches, beyond NEVER_PREFETCH.
 * @property {(env: E, ctx: ExecutionContext) => Record<string, OperatorTool>} [operator] The operator API's tools, served at /api/operator behind OPERATOR_TOKEN and RATE_LIMITER.
 * @property {GatewayStep<E>[]} [steps] The site's own steps, in order, after the cross-site check and before the page.
 * @property {string[]} [crossSiteExempt] Path prefixes a cross-site write may reach (default ["/api/auth/"]).
 * @property {string[]} [purgeAfter] Path prefixes whose accepted live writes purge the stored pages (default ["/admin"]).
 * @property {string[]} [publicCookies] Cookies that change nothing private; their values join the cache key (a theme).
 * @property {(request: Request, url: URL, env: E) => boolean} [cacheable] False keeps a read from the Renderer (a private path, a signed-in-only area); the standard rule applies first.
 * @property {( url: URL, env: E, ) => Promise<Parameters<typeof import("./edge-cache.mjs").publicPageHeaders>[0]>} [publicPages] For a site whose routes name no Cache-Control: a 200 the Renderer draws without one is stored, under these tags (publicPageHeaders' options: `tags`, `until`). A route's own Cache-Control is left alone.
 * @property {(Preload | Preconnect)[]} [preloads] Preloads beyond the page stylesheets, for the Early Hints header (fonts).
 * @property {readonly string[]} [stylesheetRoutes] Route ids beyond the root whose stylesheets every page loads, such as a layout's ("routes/_site"): they join the root's in the Early Hints header and in `stylesheets()`, which a preview drawn outside React Router reads.
 * @property {(context: RouterContextProvider, env: E, ctx: ExecutionContext) => void} [context] Sets the site's own context keys on every render. cloudflareContext and cspNonceContext are set already.
 * @property {(env: E) => Parameters<typeof import("./edge-cache.mjs").recordPurge>[0]} [purgeKv] The KV that keeps the last failed purge, for purgeCheck.
 * @property {(response: Response, request: Request, env: E) => Response | Promise<Response>} [onNotFound] A 404's last word: site-api's tombstoned, a 410 for a path Carrel removed.
 * @property {( env: E, ) => Parameters<typeof import("./not-found.mjs").countNotFound>[0] | undefined} [notFoundDb] Where 404s are counted; default env.DB.
 * @property {boolean} [untransformedPages] Every HTML page leaves with `no-transform`, compressed by the Worker. Cloudflare's Web Analytics and Search for Agents each rewrite a page at the edge and drop its ETag, so a repeat visit downloads it again; `no-transform` stops both. The site then writes the beacon (./csp cloudflareBeaconPinned, `cloudflareWebAnalytics: "manual"`) and the search lines (searchForAgentsMeta) itself.
 * @property {(handler: FetchHandler<E>) => FetchHandler<E>} [wrap] Wraps the gateway inside the request log: Prelum's markdownCopies.
 * @property {{ prefixes?: string[]; cookieName?: string; secret: (env: E) => string }[]} [adminIdle] Admin idle sign-outs (./access withAdminIdle), outermost first.
 * @property {( env: E, scheduledTime: Date, ctx: ExecutionContext, ) => Record<string, CronJob[] | undefined> | Promise<Record<string, CronJob[] | undefined>>} [cron] The job lists by cron expression, for the firing at `scheduledTime`.
 * @property {(env: E) => string | undefined} [sha] The deployed commit; default env.DEPLOY_SHA.
 * @property {readonly string[]} [tokenRoutes] The site's token routes beside /preview/, as path prefixes without slashes ("u", "e/c"): the token after one is cut from the request log and from CSP reports (a report names the page it came from).
 * @property {(path: string) => string | undefined} [routeName] Log route names for paths a site step answers.
 */

/**
 * @template E
 * @typedef {object} Site
 * @property {SiteOptions<E>} options
 * @property {(request: Request, env: E, ctx: ExecutionContext, extra?: RenderExtra) => Promise<Response>} render
 * @property {() => Promise<string[]>} stylesheets
 * @property {(page: Response) => Promise<Response>} earlyHints
 * @property {() => Promise<void>} routesReady
 * @property {(request: Request) => string | undefined} routeName
 */

/** @template E @typedef {Pick<ExportedHandler<E, any>, "queue" | "scheduled" | "email">} SiteHandlers A queue consumer, or a scheduled of its own in place of `cron`. */

/**
 * The Worker's default export: `{ fetch, scheduled }` and the site's own `handlers` (a `queue`, or a `scheduled` of its
 * own), all under Sentry (./sentry).
 * @template E
 * @template {SiteHandlers<E>} [H={}]
 * @param {Site<E>} site
 * @param {H} [handlers]
 * @returns {{ fetch: FetchHandler<E>, scheduled(controller: ScheduledController, env: E, ctx: ExecutionContext): Promise<void> } & H}
 */
export function siteWorker(site, handlers = /** @type {H} */ ({})) {
  const { options } = site;
  const secure = options.withSecurityHeaders;
  const exempt = options.crossSiteExempt ?? ["/api/auth/"];
  const purgeAfter = options.purgeAfter ?? ["/admin"];
  const publicCookies = options.publicCookies ?? [];
  const siteName = options.name;
  const tokenPath = tokenPattern(options.tokenRoutes);
  const logReport = (/** @type {Record<string, unknown>} */ line) =>
    console.log(JSON.stringify(scrubFields(line, { tokenPath })));

  /**
   * @param {Request} request
   * @param {E} env
   * @param {ExecutionContext & { exports?: any }} ctx
   */
  async function gateway(request, env, ctx) {
    const url = new URL(request.url);
    const canonical = options.canonical === false ? null : (options.canonical ?? {});
    const moved =
      canonical &&
      ((await canonical.before?.(request, env)) ??
        canonicalRedirect(
          request,
          canonical.keep?.(url)
            ? { ...canonical, except: [...(canonical.except ?? []), url.pathname] }
            : canonical,
        ));
    if (moved)
      return secure(
        moved,
        new Request(moved.headers.get("Location") ?? request.url),
        undefined,
        env,
      );

    if (maintenanceOn(/** @type {any} */ (env)) && url.pathname !== "/health")
      return secure(maintenanceResponse({ siteName }), request, undefined, env);
    if (url.pathname === SECURITY_TXT_PATH)
      return secure(
        securityTxtResponse({ origin: url.origin, contact: options.securityContact }),
        request,
        undefined,
        env,
      );

    const file = await options.files?.(request, env);
    if (file) {
      answeredFiles.set(request, url.pathname);
      return secure(file, request, undefined, env);
    }

    if (url.pathname === SPECULATION_RULES_PATH)
      return secure(
        speculationRulesResponse({ exclude: options.speculationExclude ?? [] }, request),
        request,
        undefined,
        env,
      );

    if (url.pathname === CSP_REPORT_PATH) {
      const binding = /** @type {any} */ (env).CSP_REPORT_RATE_LIMIT;
      const allow = async (/** @type {Request} */ r) =>
        binding !== undefined && (await binding.limit({ key: clientIp(r) })).success;
      return secure(
        await receiveCspReport(request, { allow, log: logReport }),
        request,
        undefined,
        env,
      );
    }

    if (options.operator && url.pathname === "/api/operator") {
      const e = /** @type {any} */ (env);
      return secure(
        await operatorResponse(request, {
          token: e.OPERATOR_TOKEN,
          limiter: e.RATE_LIMITER,
          tools: options.operator(env, ctx),
        }),
        request,
        undefined,
        env,
      );
    }

    if (!exempt.some((prefix) => url.pathname.startsWith(prefix))) {
      const refused = refuseCrossSite(request);
      if (refused) return secure(refused, request, undefined, env);
    }

    /** @type {GatewayKit} */
    const kit = {
      url,
      render: (r, extra) => site.render(r, env, ctx, extra),
      stylesheets: () => site.stylesheets(),
      purgeAfterWrite: (r, response, why) => purgeAfterWrite(r, response, ctx, why),
      secure: (response, r = request, nonce) => secure(response, r, nonce, env),
    };
    for (const step of options.steps ?? []) {
      const answer = await step(request, env, ctx, kit);
      if (answer) return forOneReader(secure(answer, request, undefined, env));
    }

    const cookies = publicCookieValues(request, publicCookies);
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      cookies &&
      url.pathname !== "/health" &&
      (options.cacheable?.(request, url, env) ?? true)
    ) {
      const stored = await ctx.exports.Renderer.fetch(forRenderer(request), {
        cf: { cacheKey: cacheKey(url, { dimensions: { host: url.host, ...cookies } }) },
      });
      const reader = forReader(renewNonce(stored), request, { publicCookies });
      if (reader.status !== 304) return reader;
      const headers = new Headers(reader.headers);
      headers.delete("Content-Security-Policy");
      headers.delete("Content-Security-Policy-Report-Only");
      return new Response(null, { status: 304, headers });
    }

    const nonce = generateNonce();
    const response = await site.render(request, env, ctx, { nonce });
    if (isWrite(request) && purgeAfter.some((prefix) => url.pathname.startsWith(prefix)))
      purgeAfterWrite(request, response, ctx, `${request.method} ${url.pathname}`);
    return forOneReader(
      await site.earlyHints(secure(response, request, pageNonce(response, nonce), env)),
    );
  }

  /**
   * The answer when the gateway, or the idle check or `wrap` around it, throws.
   * @param {unknown} error
   * @param {Request} request
   * @param {E} env
   */
  function failed(error, request, env) {
    // D1 or R2 down for a moment is a 503 the reader or crawler retries (log.mjs databaseDownStatus), not a 500.
    const down = isDatabaseDown(error);
    const path = new URL(request.url).pathname;
    logEvent("gateway_error", { path, error }, { level: "error", tokenPath });
    const answer = secure(
      textResponse("Something went wrong on our side. Please try again.", down ? 503 : 500),
      request,
      undefined,
      env,
    );
    if (down) {
      answer.headers.set("Retry-After", String(DATABASE_DOWN_RETRY_AFTER));
      answer.headers.set("Cache-Control", "no-store");
    }
    return answer;
  }

  /**
   * @param {Request} request
   * @param {E} env
   * @param {ExecutionContext} ctx
   */
  async function guarded(request, env, ctx) {
    let response;
    try {
      response = await gateway(request, env, ctx);
    } catch (error) {
      return failed(error, request, env);
    }
    if (response.status === 404 && options.onNotFound)
      response = await options.onNotFound(response, request, env);
    response = withSpeculationRules(response);
    return compressUntransformed(
      options.untransformedPages ? untransformedPage(response) : response,
      request,
    );
  }

  /**
   * @param {Request} request
   * @param {E} env
   * @param {ExecutionContext} ctx
   */
  const idled = (request, env, ctx) => {
    /** @type {() => Promise<Response>} */
    let handle = () => guarded(request, env, ctx);
    // Innermost first.
    for (const idle of [...(options.adminIdle ?? [])].reverse()) {
      const inner = handle;
      handle = () =>
        withAdminIdle(request, inner, {
          prefixes: idle.prefixes,
          cookieName: idle.cookieName,
          secret: idle.secret(env),
        });
    }
    return handle();
  };

  const wrapped = options.wrap ? options.wrap(idled) : idled;

  const fetch = withRequestLog(
    async (
      /** @type {Request} */ request,
      /** @type {E} */ env,
      /** @type {ExecutionContext} */ ctx,
    ) => {
      // After the answer: two imports of the build at once on an isolate's first request make vitest's mocker answer
      // with the unmocked module.
      // The idle check and `wrap` run outside the gateway: what they throw gets the same answer and report.
      const response = await (async () => wrapped(request, env, ctx))().catch((error) =>
        failed(error, request, env),
      );
      // The answer the visitor got, not one `wrap` asked for inside it: Prelum's markdownCopies asks the site for a
      // `.md` path first and fills in a 404 with a copy.
      const path = new URL(request.url).pathname;
      if (!path.startsWith("/api/") && !path.startsWith("/preview/")) {
        const db = options.notFoundDb?.(env) ?? /** @type {any} */ (env).DB;
        if (db) countNotFound(db, request, response, ctx, tokenPath);
      }
      await site.routesReady();
      return response;
    },
    {
      sha: (env) => options.sha?.(env) ?? deployedSha(env),
      tokenPath,
      route: (request) => site.routeName(request),
    },
  );

  return withSiteSentry(
    {
      fetch,
      /**
       * @param {ScheduledController} controller
       * @param {E} workerEnv
       * @param {ExecutionContext} ctx
       */
      async scheduled(controller, workerEnv, ctx) {
        // A cron runs wherever Cloudflare has room, often an ocean from D1: its reads go to the nearest copy when
        // read replication is on (./d1-session).
        const env = withNearestReads(workerEnv);
        const bound = /** @type {any} */ (env);
        if (bound.CRON_TICKER) await ensureTickerArmed(bound.CRON_TICKER, TICKER_NAME);
        const lists = await options.cron?.(env, new Date(controller.scheduledTime), ctx);
        const jobs = lists?.[controller.cron];
        if (!jobs) {
          logEvent("cron_unknown", { cron: controller.cron }, { level: "warn" });
          return;
        }
        await runJobs(bound.DB, jobs, { lock: bound.CRON_LOCK });
      },
      ...handlers,
    },
    { tokenPath },
  );
}
