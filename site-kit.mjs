/**
 * What every Carrel-edited Worker site (julieedwards.info, indgamers.com) repeats, so a site writes only what differs.
 *
 * - `standardCron`: the minute job that runs site-api's maintenance, the nightly D1 dump, the nightly files dump and
 *   the nightly 404 prune, with `cronJobs` (the Worker's `cron`), `allCronJobs` (for /health, which never calls `run`)
 *   and `operator` (the operator API's job tools, reading and running the backup).
 * - `themedPageSecurity`: `pageSecurity` for a site whose one inline script is its theme script, trusted by hash.
 * - `mediaStep`: the gateway step that serves `/media/<key>`.
 */
import { backupJob, operatorJobTools, siteApiMaintenanceJob } from "./cron.mjs";
import { scriptHash } from "./csp.mjs";
import { pruneNotFoundJob } from "./not-found.mjs";
import { pageSecurity } from "./page-headers.mjs";
import { TRUSTED_TYPES_NAMES } from "./trusted-types-names.mjs";

const MINUTE_CRON = "* * * * *";
const NIGHTLY_CRON = "37 3 * * *";
const MINUTE_MS = 60_000;

/**
 * @template E
 * @typedef {object} StandardCronOptions
 * @property {(env: E) => any} db The site's D1 binding.
 * @property {{ runBackup(env: E): Promise<unknown>, runFilesBackup(env: E): Promise<unknown>, status(env: E): Promise<unknown> }} backup The site's d1-dump backup.
 * @property {(env: E, scheduledTime: Date) => Promise<unknown>} maintenance Runs site-api's `runMaintenance`.
 * @property {(env: E) => import("./cron.mjs").CronJob[]} [nightly] Jobs of the site's own, after the standard nightly ones.
 * @property {string[]} [files] The file buckets the operator's backup read names. Default `["media"]`.
 */

/**
 * The standard jobs, keyed by the cron that fires them: every minute, and 03:37 UTC. The nightly ones take ten minutes in
 * all, inside a scheduled invocation's 15.
 * @template E
 * @param {StandardCronOptions<E>} options
 */
export function standardCron({ db, backup, maintenance, nightly = () => [], files = ["media"] }) {
  /**
   * @param {E} env
   * @param {Date} scheduledTime
   * @returns {Record<string, import("./cron.mjs").CronJob[]>}
   */
  const cronJobs = (env, scheduledTime) => ({
    [MINUTE_CRON]: [siteApiMaintenanceJob(() => maintenance(env, scheduledTime))],
    [NIGHTLY_CRON]: [
      backupJob(() => backup.runBackup(env)),
      backupJob(() => backup.runFilesBackup(env), {
        name: "media-backup",
        timeoutMs: 4 * MINUTE_MS,
      }),
      pruneNotFoundJob(db(env)),
      ...nightly(env),
    ],
  });
  /** Every job of every cron, for /health's cronCheck, which never calls `run`. @param {E} env */
  const allCronJobs = (env) => Object.values(cronJobs(env, new Date())).flat();
  /** @param {E} env */
  const operator = (env) =>
    operatorJobTools({
      db: db(env),
      jobs: () => allCronJobs(env),
      backupStatus: () => backup.status(env),
      files,
    });
  return { cronJobs, allCronJobs, operator };
}

/**
 * `pageSecurity` for a site whose pictures are its own plus Capsomer Picture's `data:` placeholders (which also set style
 * attributes), whose one inline script is `themeScript` (trusted by hash), with Web Analytics, unlisted fetches denied,
 * a manifest, Trusted Types enforced and CORP following the content type.
 * @param {{ set: Readonly<Record<string, string>>, themeScript: string, sources?: Readonly<Record<string, readonly string[]>> }} options
 *   `set` is the site's header set; `sources` adds hosts to the policy's source lists (`script` and `frame` for
 *   Turnstile's `TURNSTILE_ORIGIN`), each list after the ones the policy already has.
 */
export async function themedPageSecurity({ set, themeScript, sources = {} }) {
  const themeHash = await scriptHash(themeScript);
  return pageSecurity({
    set,
    policy: ({ nonce }) => ({
      nonce,
      sources: { ...sources, img: ["data:", ...(sources.img ?? [])] },
      scriptHashes: [themeHash],
      styleAttributesInline: true,
      cloudflareWebAnalytics: true,
      denyUnlisted: true,
      extraDirectives: ["manifest-src 'self'"],
      trustedTypes: TRUSTED_TYPES_NAMES,
    }),
    staged: false,
    corp: true,
  });
}

/**
 * The gateway step that answers `/media/...` with `serve`, each size cached at the edge, and passes every other path on.
 * @template E
 * @param {(request: Request, env: E, cache: Cache) => Promise<Response>} serve
 * @returns {(request: Request, env: E, ctx: unknown, kit: { url: URL }) => Promise<Response> | undefined}
 */
export function mediaStep(serve) {
  return (request, env, _ctx, { url }) =>
    url.pathname.startsWith("/media/")
      ? serve(request, env, /** @type {CacheStorage & { default: Cache }} */ (caches).default)
      : undefined;
}
