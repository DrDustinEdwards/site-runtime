/**
 * Run `fn` holding the lease named `name`, or answer CRON_SKIPPED when another run holds it.
 * @template T
 * @param {import("../cron.mjs").CronLockNamespace} ns
 * @param {string} name
 * @param {number} leaseMs
 * @param {() => Promise<T>} fn
 * @returns {Promise<T | typeof CRON_SKIPPED>}
 */
export function withLease<T>(ns: import("../cron.mjs").CronLockNamespace, name: string, leaseMs: number, fn: () => Promise<T>): Promise<T | typeof CRON_SKIPPED>;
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
export function missedJobs(db: import("../cron.mjs").D1Like, lists: Record<string, CronJob[] | undefined>, now?: number): Promise<CronJob[]>;
/**
 * Set the ticker's alarm only if none is set; true when it set one. Only if none: a caller on every queue batch that
 * always reset it would keep pushing the next tick away.
 * @param {{ getAlarm(): Promise<number | null>, setAlarm(at: number): Promise<void> }} storage
 * @param {number} [intervalMs]
 * @param {number} [now]
 */
export function armIfIdle(storage: {
    getAlarm(): Promise<number | null>;
    setAlarm(at: number): Promise<void>;
}, intervalMs?: number, now?: number): Promise<boolean>;
/**
 * The ticker's alarm: re-arm first, then run. Re-arming first keeps the chain alive when the run throws or is cut off;
 * the run's throw is swallowed (and logged), since an alarm that throws is retried, which would run the jobs again.
 * @param {{ setAlarm(at: number): Promise<void> }} storage
 * @param {() => Promise<unknown>} run
 * @param {number} [intervalMs]
 * @param {number} [now]
 */
export function tick(storage: {
    setAlarm(at: number): Promise<void>;
}, run: () => Promise<unknown>, intervalMs?: number, now?: number): Promise<void>;
/**
 * Ask the ticker named `name` to make sure its alarm is set. Never throws: a failed arm must not stop the cron or fail
 * a queue batch, and the next caller tries again.
 * @param {{ idFromName(name: string): DurableObjectId, get(id: DurableObjectId): { ensureArmed(): Promise<boolean> } } | undefined} ns
 * @param {string} name
 */
export function ensureTickerArmed(ns: {
    idFromName(name: string): DurableObjectId;
    get(id: DurableObjectId): {
        ensureArmed(): Promise<boolean>;
    };
} | undefined, name: string): Promise<void>;
/** @typedef {import("./core.mjs").LockRecord} LockRecord */
/**
 * @typedef {{ granted: false } | { granted: true; record: LockRecord }} AcquireDecision
 
 */
export const TICKER_INTERVAL_MS: number;
/** The one ticker instance's name: siteWorker arms it, and a site with its own scheduled() arms it by this name. */
export const TICKER_NAME: "ticker";
export type Namespace<T> = {
    idFromName(name: string): DurableObjectId;
    get(id: DurableObjectId): T;
};
export type LockRecord = import("./core.mjs").LockRecord;
export type AcquireDecision = {
    granted: false;
} | {
    granted: true;
    record: LockRecord;
};
import { CRON_SKIPPED } from "../cron.mjs";
import type { CronJob } from "../cron.mjs";
export { decideAcquire, decideRelease, lockHealth } from "./core.mjs";
