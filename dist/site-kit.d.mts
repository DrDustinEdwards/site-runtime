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
export function standardCron<E>({ db, backup, maintenance, nightly, files }: StandardCronOptions<E>): {
    cronJobs: (env: E, scheduledTime: Date) => Record<string, import("./cron.mjs").CronJob[]>;
    allCronJobs: (env: E) => import("./cron.mjs").CronJob[];
    operator: (env: E) => {
        backup_status: import("./operator.mjs").OperatorTool;
        run_job: import("./operator.mjs").OperatorTool;
    };
};
/**
 * `pageSecurity` for a site whose pictures are its own plus Capsomer Picture's `data:` placeholders (which also set style
 * attributes), whose one inline script is `themeScript` (trusted by hash), with Web Analytics, unlisted fetches denied,
 * a manifest, Trusted Types enforced and CORP following the content type.
 * @param {{ set: Readonly<Record<string, string>>, themeScript: string, sources?: Readonly<Record<string, readonly string[]>> }} options
 *   `set` is the site's header set; `sources` adds hosts to the policy's source lists (`script` and `frame` for
 *   Turnstile's `TURNSTILE_ORIGIN`), each list after the ones the policy already has.
 */
export function themedPageSecurity({ set, themeScript, sources }: {
    set: Readonly<Record<string, string>>;
    themeScript: string;
    sources?: Readonly<Record<string, readonly string[]>>;
}): Promise<import("./page-headers.mjs").PageSecurity<unknown>>;
/**
 * The gateway step that answers `/media/...` with `serve`, each size cached at the edge, and passes every other path on.
 * @template E
 * @param {(request: Request, env: E, cache: Cache) => Promise<Response>} serve
 * @returns {(request: Request, env: E, ctx: unknown, kit: { url: URL }) => Promise<Response> | undefined}
 */
export function mediaStep<E>(serve: (request: Request, env: E, cache: Cache) => Promise<Response>): (request: Request, env: E, ctx: unknown, kit: {
    url: URL;
}) => Promise<Response> | undefined;
export type StandardCronOptions<E> = {
    /**
     * The site's D1 binding.
     */
    db: (env: E) => any;
    /**
     * The site's d1-dump backup.
     */
    backup: {
        runBackup(env: E): Promise<unknown>;
        runFilesBackup(env: E): Promise<unknown>;
        status(env: E): Promise<unknown>;
    };
    /**
     * Runs site-api's `runMaintenance`.
     */
    maintenance: (env: E, scheduledTime: Date) => Promise<unknown>;
    /**
     * Jobs of the site's own, after the standard nightly ones.
     */
    nightly?: ((env: E) => import("./cron.mjs").CronJob[]) | undefined;
    /**
     * The file buckets the operator's backup read names. Default `["media"]`.
     */
    files?: string[] | undefined;
};
