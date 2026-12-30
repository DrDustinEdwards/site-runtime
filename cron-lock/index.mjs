/**
 * A scheduled job under a lease (./cron-lock), and the five-minute ticker that runs sub-hourly jobs from a Durable
 * Object alarm (Cloudflare can stop firing a "*\/5" trigger while it still lists it). The Worker exports `CronLock` and
 * binds it as CRON_LOCK; runJobs' `lock` (or `withLease`) takes the job's lease, runs it, and releases only its own
 * token. A held lease resolves to CRON_SKIPPED, so runJobs logs it skipped and records no success.
 */

import { CRON_SKIPPED } from "../cron.mjs";
import { logEvent } from "../log.mjs";

/** @import { CronJob } from "../cron.mjs" */

/**
 * @template T
 * @typedef {{ idFromName(name: string): DurableObjectId; get(id: DurableObjectId): T; }} Namespace
 */

export { decideAcquire, decideRelease, lockHealth } from "./core.mjs";

/** @typedef {import("./core.mjs").LockRecord} LockRecord */
/**
 * @typedef {{ granted: false } | { granted: true; record: LockRecord }} AcquireDecision
 
 */

export const TICKER_INTERVAL_MS = 5 * 60_000;

/** The one ticker instance's name: siteWorker arms it, and a site with its own scheduled() arms it by this name. */
export const TICKER_NAME = "ticker";

/**
 * Run `fn` holding the lease named `name`, or answer CRON_SKIPPED when another run holds it.
 * @template T
 * @param {import("../cron.mjs").CronLockNamespace} ns
 * @param {string} name
 * @param {number} leaseMs
 * @param {() => Promise<T>} fn
 * @returns {Promise<T | typeof CRON_SKIPPED>}
 */
export async function withLease(ns, name, leaseMs, fn) {
  const lock = ns.get(ns.idFromName(name));
  const token = await lock.acquire(leaseMs);
  if (token === null) {
    logEvent("cron_job_locked", { name });
    return CRON_SKIPPED;
  }
  try {
    return await fn();
  } finally {
    await lock
      .release(token)
      .catch((error) => logEvent("cron_lock_release_failed", { name, error }, { level: "error" }));
  }
}

/** How long after a failed run the ticker tries the job again. */
const RETRY_AFTER_MS = 60 * 60_000;

/**
 * The ticker's jobs: a sub-hourly job (every under 60 minutes) whose trigger has missed a run, by its last start in
 * `cron_runs` older than its interval and a minute (while Cloudflare fires the trigger the ticker runs nothing; when it
 * stops, the ticker runs the job every TICKER_INTERVAL_MS), and any periodic job whose last run failed at least an hour
 * ago, retried hourly until it succeeds or two of its periods have passed since its last success, when its own next
 * trigger takes over (a night's stalled backup is tried again that morning, not the next night). A job named in two
 * lists is run once.
 * @param {import("../cron.mjs").D1Like} db
 * @param {Record<string, CronJob[] | undefined>} lists the site's job lists by cron expression
 * @param {number} [now]
 * @returns {Promise<CronJob[]>}
 */
export async function missedJobs(db, lists, now = Date.now()) {
  /** @type {Map<string, CronJob>} */
  const jobs = new Map();
  for (const job of Object.values(lists).flat())
    if (job && job.everyMinutes !== null) jobs.set(job.name, job);
  if (jobs.size === 0) return [];
  const names = [...jobs.keys()];
  const { results } = await db
    .prepare(
      // One bound parameter whatever the number of jobs: D1 takes at most 100 in a statement.
      "SELECT name, last_started_at, last_ok_at, last_failed_at FROM cron_runs WHERE name IN (SELECT value FROM json_each(?1))",
    )
    .bind(JSON.stringify(names))
    .all();
  const runs = new Map(
    /** @type {{ name: string, last_started_at: number | null, last_ok_at: number | null, last_failed_at: number | null }[]} */ (
      results
    ).map((r) => [r.name, r]),
  );
  return [...jobs.values()].filter((job) => {
    const every = /** @type {number} */ (job.everyMinutes) * 60_000;
    const run = runs.get(job.name);
    if (job.everyMinutes !== null && job.everyMinutes < 60)
      return now - (run?.last_started_at ?? 0) > every + 60_000;
    const { last_started_at: started, last_ok_at: ok, last_failed_at: failed } = run ?? {};
    // The last start, not only the last failure: a run cut off before it recorded a failure is not run again at once.
    return (
      failed != null &&
      ok != null &&
      failed > ok &&
      now - Math.max(failed, started ?? 0) >= RETRY_AFTER_MS &&
      now - ok < 2 * every
    );
  });
}

/**
 * Set the ticker's alarm only if none is set; true when it set one. Only if none: a caller on every queue batch that
 * always reset it would keep pushing the next tick away.
 * @param {{ getAlarm(): Promise<number | null>, setAlarm(at: number): Promise<void> }} storage
 * @param {number} [intervalMs]
 * @param {number} [now]
 */
export async function armIfIdle(storage, intervalMs = TICKER_INTERVAL_MS, now = Date.now()) {
  if ((await storage.getAlarm()) !== null) return false;
  await storage.setAlarm(now + intervalMs);
  return true;
}

/**
 * The ticker's alarm: re-arm first, then run. Re-arming first keeps the chain alive when the run throws or is cut off;
 * the run's throw is swallowed (and logged), since an alarm that throws is retried, which would run the jobs again.
 * @param {{ setAlarm(at: number): Promise<void> }} storage
 * @param {() => Promise<unknown>} run
 * @param {number} [intervalMs]
 * @param {number} [now]
 */
export async function tick(storage, run, intervalMs = TICKER_INTERVAL_MS, now = Date.now()) {
  await storage.setAlarm(now + intervalMs);
  await run().catch((error) => logEvent("cron_ticker_run_failed", { error }, { level: "error" }));
}

/**
 * Ask the ticker named `name` to make sure its alarm is set. Never throws: a failed arm must not stop the cron or fail
 * a queue batch, and the next caller tries again.
 * @param {{ idFromName(name: string): DurableObjectId, get(id: DurableObjectId): { ensureArmed(): Promise<boolean> } } | undefined} ns
 * @param {string} name
 */
export async function ensureTickerArmed(ns, name) {
  try {
    if (!ns) throw new Error("no ticker binding");
    await ns.get(ns.idFromName(name)).ensureArmed();
  } catch (error) {
    logEvent("cron_ticker_arm_failed", { name, error }, { level: "error" });
  }
}
