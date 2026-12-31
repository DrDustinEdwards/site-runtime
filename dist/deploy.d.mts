/**
 * The deployed commit, from the DEPLOY_SHA var devkit's worker-deploy.yml sets; its live gate polls /health until it
 * reports that commit. Trimmed and lowercased; anything that is not 7 to 40 hex characters reads as absent. A manual
 * deploy has none: `fallback` is reported then ("unknown" reads as not yet this run's commit).
 * @template {string | undefined} [F=undefined]
 * @param {unknown} env the Worker's env
 * @param {{ fallback?: F }} [options]
 * @returns {string | F}
 */
export function deployedSha<F extends string | undefined = undefined>(env: unknown, { fallback }?: {
    fallback?: F;
}): string | F;
/**
 * When this version was deployed, from the CF_VERSION_METADATA binding's `timestamp`; undefined when there is no such
 * binding or the time does not parse. cronCheck's `deployedAt` takes it, so a job is "never ran" only once its window
 * has passed since the deploy.
 * @param {unknown} env the Worker's env
 * @returns {Date | undefined}
 */
export function deployedAt(env: unknown): Date | undefined;
