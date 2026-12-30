/**
 * The /health response for uptime monitors and the Capsid console, in the shape of draft-inadarei-api-health-check-06:
 * `application/health+json` with `status` "pass", "warn" or "fail". Unauthenticated, so the body carries only each
 * check's name, status and a short scrubbed detail, the backup's status, the deployed commit and the time. Never
 * cached, never indexed.
 *
 * A failed "fail" check (the database `ping`, by default any site check) makes the status fail and the response 503;
 * a failed "warn" check makes it warn and leaves it 200. `ok` is `status !== "fail"`.
 *
 * An alert check (`alert: true`) is level warn unless it names another, so devkit's worker-deploy does not roll a
 * deploy back for it, but its
 * result carries `alert: true`, which a watcher keys on to mail a person; `alerts` names the failing ones.
 *
 * Each check is raced against `checkTimeoutMs`. The backup read is kept for `backupTtlMs` (an hour by default) in the
 * data center's Cache API, not module state (isolates are many and short-lived:
 * developers.cloudflare.com/workers/best-practices/workers-best-practices/). The Cache API is per data center
 * (developers.cloudflare.com/workers/runtime-apis/cache/), so the read itself must be cheap: backupHealth reads a
 * pointer object with two gets (R2 Class B) instead of listing the bucket (Class A,
 * developers.cloudflare.com/r2/pricing/). Where `caches` does not exist (Node tests, workers.dev) or `backupTtlMs` is
 * 0, every request reads.
 */

import { cronCheck } from "./cron.mjs";
import { deployedAt, deployedSha } from "./deploy.mjs";
import { PURGE_FAILED_KEY } from "./edge-cache.mjs";
import {
  DATABASE_DOWN_RETRY_AFTER,
  errorMessage,
  isDatabaseDown,
  logEvent,
  scrubText,
} from "./log.mjs";
import { authEventCounts } from "./sign-in-account.mjs";
import { withTimeout } from "./time.mjs";

/** The longest `detail` a check reports. */
export const CHECK_DETAIL_MAX = 200;

const PROBE_KEY = "health-check";

// A cache key must be a URL; nothing is fetched from it. The deployed commit is part of it: Workers on one zone or one
// workers.dev account share a data center's cache.
const backupCacheKey = (/** @type {string} */ sha) =>
  `https://health.site-runtime.invalid/backup/${encodeURIComponent(sha)}`;
const DEFAULT_BACKUP_TTL_MS = 60 * 60_000;

/**
 * The kept backup status, or the result of `read`, which is then kept for `ttlMs`. A cache that is missing or throws
 * is a miss. Without a `sha` it is read every time.
 * @param {() => Promise<unknown>} read
 * @param {number} ttlMs
 * @param {string | undefined} sha
 * @param {{ match(key: string): Promise<Response | undefined>, put(key: string, response: Response): Promise<void> } | undefined} cache
 */
async function keptBackup(read, ttlMs, sha, cache) {
  if (!cache || ttlMs < 1000 || !sha) return read();
  const key = backupCacheKey(sha);
  try {
    const hit = await cache.match(key);
    if (hit) return await hit.json();
  } catch {}
  const value = await read();
  try {
    await cache.put(
      key,
      new Response(JSON.stringify(value), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": `public, max-age=${Math.floor(ttlMs / 1000)}`,
        },
      }),
    );
  } catch {}
  return value;
}

/** The backup status as /health answers it: its warning scrubbed and cut like a check's detail. */
function scrubbedWarning(/** @type {unknown} */ status) {
  const { warning } = /** @type {{ warning?: unknown }} */ (status ?? {});
  if (!warning) return status;
  const cut = scrubText(String(warning)).slice(0, CHECK_DETAIL_MAX);
  return { .../** @type {object} */ (status), warning: cut };
}

/**
 * @typedef {{ name: string, level?: "fail" | "warn", alert?: boolean, run: () => Promise<unknown> }} HealthCheck
 * @typedef {Array<{ name: string, everyMinutes: number | null }>} CronJobs
 * @typedef {{ name: string, status: "pass" | "warn" | "fail", detail?: string, alert?: true }} CheckResult
 */

/**
 * @param {{ ping?: () => Promise<unknown>, backup?: () => Promise<unknown>, sha?: string, checks?: HealthCheck[], backupTtlMs?: number, checkTimeoutMs?: number, now?: Date, cache?: { match(key: string): Promise<Response | undefined>, put(key: string, response: Response): Promise<void> } }} probe
 * @returns {Promise<Response>}
 */
export async function healthResponse({
  ping,
  backup,
  sha,
  checks = [],
  backupTtlMs = DEFAULT_BACKUP_TTL_MS,
  checkTimeoutMs = 3000,
  now = new Date(),
  cache = /** @type {any} */ (globalThis).caches?.default,
} = {}) {
  /** @type {unknown} */
  let backupStatus;
  /** @type {HealthCheck[]} */
  const all = [];
  if (ping) all.push({ name: "db", level: "fail", run: ping });
  if (backup) {
    all.push({
      name: "backup",
      level: "warn",
      run: async () => {
        backupStatus = await keptBackup(backup, backupTtlMs, sha, cache);
        const warning = /** @type {{ warning?: unknown } | null | undefined} */ (backupStatus)
          ?.warning;
        return warning ? { ok: false, detail: String(warning) } : true;
      },
    });
  }
  all.push(...checks);
  const results = await Promise.all(all.map((check) => runCheck(check, checkTimeoutMs)));
  const status = results.some((r) => r.status === "fail")
    ? "fail"
    : results.some((r) => r.status === "warn")
      ? "warn"
      : "pass";
  const alerts = results.filter((r) => r.alert).map((r) => r.name);
  const body = {
    status,
    ok: status !== "fail",
    alerts: alerts.length ? alerts : undefined,
    db: ping ? (results[0]?.status === "pass" ? "up" : "down") : undefined,
    backup: scrubbedWarning(backupStatus),
    sha: sha || undefined,
    time: now.toISOString(),
    checks: results,
  };
  return new Response(JSON.stringify(body), {
    status: status === "fail" ? 503 : 200,
    headers: {
      "Content-Type": "application/health+json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

/**
 * The /health every site with a D1 database answers: `healthResponse` with `ping` on `env.DB`, `sha` from DEPLOY_SHA,
 * and the "cron" check over `jobs` (which may be a function) after the site's own `checks`.
 * @param {{ DB: { prepare(sql: string): { first(): Promise<unknown> } } }} env
 * @param {{ backup?: () => Promise<unknown>, checks?: HealthCheck[], jobs: CronJobs | (() => CronJobs | Promise<CronJobs>) }} site
 * @returns {Promise<Response>}
 */
export function siteHealthResponse(env, { backup, checks = [], jobs }) {
  const db = /** @type {any} */ (env.DB);
  return healthResponse({
    ping: () => env.DB.prepare("select 1").first(),
    backup,
    sha: deployedSha(env),
    checks: [
      ...checks,
      {
        name: "cron",
        level: "warn",
        run: async () =>
          cronCheck(db, {
            jobs: typeof jobs === "function" ? await jobs() : jobs,
            deployedAt: deployedAt(env),
          }).run(),
      },
    ],
  });
}

/**
 * /health: 503 only when D1 does not answer, since no page renders without it; everything else warns. Not probed:
 * BACKUPS (a dead bucket shows as a stale backup) and CSP_REPORT_RATE_LIMIT (every read spends a request's count).
 * @param {{ DB: any, MEDIA: any, IMAGES: any, RATE_LIMITER: any }} env
 * @param {{ backup: () => Promise<unknown>, jobs: import("./cron.mjs").CronJob[] }} site
 */
export function standardHealth(env, { backup, jobs }) {
  return siteHealthResponse(env, {
    backup,
    jobs,
    checks: [
      { ...r2Check("media", env.MEDIA), level: "warn" },
      imagesCheck("images", env.IMAGES),
      durableObjectCheck("rate_limiter", env.RATE_LIMITER),
    ],
  });
}

/**
 * Runs one check against the timeout. It fails when `run` throws, rejects, times out, resolves `false` or resolves
 * `{ ok: false, detail? }`. An alert check raises its alert only when it measured a failure; one that threw or timed
 * out is a warning, `health_check_unavailable`.
 * @param {HealthCheck} check
 * @param {number} timeoutMs
 * @returns {Promise<CheckResult>}
 */
async function runCheck({ name, alert = false, level = alert ? "warn" : "fail", run }, timeoutMs) {
  /** @type {string | undefined} */
  let detail;
  let failed = false;
  // One that threw or timed out measured nothing, so it is a warning that it could not run, never an alert that pages
  // a person.
  let ran = true;
  try {
    const value = await withTimeout(Promise.resolve().then(run), timeoutMs);
    if (value === false) failed = true;
    else if (value && typeof value === "object" && "ok" in value && value.ok === false) {
      failed = true;
      if ("detail" in value && typeof value.detail === "string") detail = value.detail;
    }
  } catch (error) {
    failed = true;
    ran = false;
    detail = errorMessage(error);
  }
  if (!failed) return { name, status: "pass" };
  const raised = alert && ran;
  const cut =
    detail === undefined
      ? undefined
      : scrubText(alert && !ran ? `could not run: ${detail}` : detail).slice(0, CHECK_DETAIL_MAX);
  const reported = raised || (level === "fail" && ran);
  if (level === "fail" || alert)
    logEvent(
      raised ? "health_alert" : reported ? "health_check_failed" : "health_check_unavailable",
      { check: name, detail: cut },
      { level: reported ? "error" : "warn" },
    );
  return {
    name,
    status: level,
    ...(cut ? { detail: cut } : {}),
    ...(raised ? { alert: /** @type {const} */ (true) } : {}),
  };
}

/**
 * A check that an R2 bucket answers: a `head` of a fixed key, where null (no such object) passes and a throw fails.
 * @param {string} name
 * @param {{ head(key: string): Promise<unknown> }} bucket
 * @returns {HealthCheck}
 */
export function r2Check(name, bucket) {
  return { name, run: async () => (await bucket.head(PROBE_KEY), true) };
}

/**
 * A check that a KV namespace answers: a `get` of a fixed key, where null passes and a throw fails.
 * @param {string} name
 * @param {{ get(key: string): Promise<unknown> }} kv
 * @returns {HealthCheck}
 */
export function kvCheck(name, kv) {
  return { name, run: async () => (await kv.get(PROBE_KEY), true) };
}

/**
 * A check that no cache purge is outstanding: `recordPurge` keeps the last failed purge in KV until one succeeds.
 * Level warn. The detail names only the time, since the reason can name a draft.
 * @param {{ get(key: string): Promise<string | null> }} kv
 * @returns {HealthCheck}
 */
export function purgeCheck(kv) {
  return {
    name: "cache-purge",
    level: "warn",
    run: async () => {
      const raw = await kv.get(PURGE_FAILED_KEY);
      if (!raw) return true;
      const at = JSON.parse(raw)?.at;
      return {
        ok: false,
        detail: `a cache purge failed at ${at}; pages may be stale until the next purge`,
      };
    },
  };
}

/** The KV key holding an AI feature's last failed call; a success deletes it. */
const aiOutcomeKey = (/** @type {string} */ feature) => `ai-outcome:${feature}`;

/** A failure with no success after it stops showing after a day, so a feature nobody uses does not warn for ever. */
const AI_OUTCOME_TTL_SECONDS = 24 * 60 * 60;

/**
 * Keeps whether an AI feature's last real call worked, for `aiOutcomeCheck`. A failure is kept until a call succeeds,
 * except `aborted` (a reader leaving a stream); a success deletes it after a read, so a healthy feature costs no KV
 * writes. It never throws, so a broken KV cannot fail the answer a reader is waiting on. `result` is an `onResult`
 * record (`ok`, `kind`) or `{ ok, kind }`.
 * @param {{ get(key: string): Promise<string | null>, put(key: string, value: string, options?: { expirationTtl?: number }): Promise<unknown>, delete(key: string): Promise<unknown> } | undefined} kv
 * @param {string} feature "ask", "companion", "alt-text"
 * @param {{ ok: boolean, kind?: string | null }} result
 * @param {(line: string) => void} [log]
 */
export async function recordAiOutcome(kv, feature, result, log = console.error) {
  if (!kv) return;
  try {
    if (result.kind === "aborted") return;
    const key = aiOutcomeKey(feature);
    if (result.ok) {
      if (await kv.get(key)) await kv.delete(key);
      return;
    }
    const kind = String(result.kind ?? "unavailable")
      .replace(/[^a-z_]/g, "")
      .slice(0, 32);
    await kv.put(key, JSON.stringify({ kind, at: new Date().toISOString() }), {
      expirationTtl: AI_OUTCOME_TTL_SECONDS,
    });
  } catch (error) {
    log(JSON.stringify({ alert: "ai-outcome-record-failed", feature, detail: String(error) }));
  }
}

/**
 * A check that an AI feature's last real call worked, from the failure `recordAiOutcome` keeps. It runs no model:
 * every call is billed. Level warn. The detail names the kind and time only, never the provider's message.
 * @param {string} feature the name given to `recordAiOutcome`; the check is named `ai-<feature>`
 * @param {{ get(key: string): Promise<string | null> }} kv
 * @returns {HealthCheck}
 */
export function aiOutcomeCheck(feature, kv) {
  return {
    name: `ai-${feature}`,
    level: "warn",
    run: async () => {
      const raw = await kv.get(aiOutcomeKey(feature));
      if (!raw) return true;
      const { kind, at } = JSON.parse(raw);
      return {
        ok: false,
        detail: `${feature} failed (${kind}) at ${at}; no call has worked since`,
      };
    },
  };
}

/**
 * The sign-in spike alert: fails when, in the last `windowMinutes`, failed sign-ins or sign-in mails passed their
 * ceiling, read from the `auth_events` table (`eventsDb`). Level warn and an alert. The detail gives counts, never an
 * address.
 * @param {import("./sign-in-account.mjs").D1Like} db
 * @param {{ windowMinutes?: number, failures?: number, mails?: number, now?: () => number }} [limits]
 * @returns {HealthCheck}
 */
export function authSpikeCheck(
  db,
  { windowMinutes = 60, failures = 50, mails = 50, now = Date.now } = {},
) {
  return {
    name: "auth-spike",
    level: "warn",
    alert: true,
    run: async () => {
      const counts = await authEventCounts(db, now() - windowMinutes * 60_000);
      const over = [
        counts.failures > failures ? `${counts.failures} failed sign-ins` : "",
        counts.mails > mails ? `${counts.mails} sign-in mails` : "",
      ].filter(Boolean);
      return over.length
        ? { ok: false, detail: `${over.join(" and ")} in ${windowMinutes} minutes` }
        : true;
    },
  };
}

// The smallest GIF (1 x 1, transparent): what imagesCheck asks the Images binding to read.
const PROBE_GIF = /* @__PURE__ */ Uint8Array.from(
  /* @__PURE__ */ atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"),
  (c) => c.charCodeAt(0),
);

/**
 * A check that the Images binding answers: `info` on a 1 x 1 GIF, which transforms nothing. Level warn.
 * @param {string} name
 * @param {{ info(stream: ReadableStream<Uint8Array>): Promise<unknown> }} images
 * @returns {HealthCheck}
 */
export function imagesCheck(name, images) {
  return {
    name,
    level: "warn",
    run: async () => (await images.info(new Blob([PROBE_GIF]).stream()), true),
  };
}

/**
 * A check that a Durable Object namespace is bound and can mint an id (`idFromName`; a request would wake and bill an
 * object). Level warn.
 * @param {string} name
 * @param {{ idFromName(name: string): unknown } | undefined} namespace
 * @returns {HealthCheck}
 */
export function durableObjectCheck(name, namespace) {
  return {
    name,
    level: "warn",
    run: async () =>
      typeof namespace?.idFromName === "function"
        ? (namespace.idFromName(PROBE_KEY), true)
        : { ok: false, detail: "binding missing" },
  };
}

/**
 * A check that a Queue producer binding is present. It sends nothing: a probe message would reach the consumer. Level warn.
 * @param {string} name
 * @param {{ send(message: unknown): Promise<unknown> } | undefined} queue
 * @returns {HealthCheck}
 */
export function queueCheck(name, queue) {
  return bindingCheck(name, typeof queue?.send === "function");
}

/**
 * A check that the Workers AI binding is present. It runs no model: every call is billed. Level warn.
 * @param {string} name
 * @param {{ run(...args: never[]): Promise<unknown> } | undefined} ai
 * @returns {HealthCheck}
 */
export function aiCheck(name, ai) {
  return bindingCheck(name, typeof ai?.run === "function");
}

/**
 * A check that a Send Email binding (`send_email` in the wrangler config) is present. It sends nothing: a probe would mail
 * someone. Level warn.
 * @param {string} name
 * @param {{ send(message: unknown): Promise<unknown> } | undefined} email
 * @returns {HealthCheck}
 */
export function emailCheck(name, email) {
  return bindingCheck(name, typeof email?.send === "function");
}

/**
 * A check that a Browser Rendering binding is present. It opens no browser: a session is billed. Level warn.
 * @param {string} name
 * @param {{ fetch(...args: never[]): Promise<unknown> } | undefined} browser
 * @returns {HealthCheck}
 */
export function browserCheck(name, browser) {
  return bindingCheck(name, typeof browser?.fetch === "function");
}

/** @param {string} name @param {boolean} present @returns {HealthCheck} */
function bindingCheck(name, present) {
  return {
    name,
    level: "warn",
    run: async () => (present ? true : { ok: false, detail: "binding missing" }),
  };
}

export { isDatabaseDown };

/** The statusText Capsomer's ErrorPage reads to say the database is down. */
export const DATABASE_DOWN_STATUS_TEXT = "Database unavailable";

/**
 * Turns a database-down error into the 503 a React Router loader throws, with Retry-After 60. A thrown Response
 * reaches the client's error boundary intact, where a thrown Error is replaced by a generic one in production. Any
 * other error is returned unchanged.
 * @param {unknown} error
 * @returns {unknown}
 */
export function databaseDown(error) {
  if (!isDatabaseDown(error)) return error;
  logEvent("database_down", { error }, { level: "warn" });
  return new Response(null, {
    status: 503,
    statusText: DATABASE_DOWN_STATUS_TEXT,
    headers: { "Retry-After": String(DATABASE_DOWN_RETRY_AFTER), "Cache-Control": "no-store" },
  });
}
