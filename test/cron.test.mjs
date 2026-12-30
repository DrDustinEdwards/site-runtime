// The job runner and its /health check against cron_runs in an in-memory SQLite.
import assert from "node:assert/strict";
import { d1 } from "./sqlite-d1.mjs";
import { test } from "node:test";

import {
  CRON_LOG_SQL,
  CRON_SKIPPED,
  CRON_SQL,
  cronCheck,
  cronFindings,
  readCronRuns,
  runJobTool,
  runJobs,
  runsSucceeded,
  siteApiMaintenanceJob,
} from "../cron.mjs";

test("a failed job does not stop the next, the run throws naming it, and the check sees failed and stale jobs", async () => {
  const store = d1(CRON_SQL);
  const t0 = Date.UTC(2026, 9, 30);
  const ran = [];
  const jobs = [
    {
      name: "backup",
      everyMinutes: 60,
      run: async () => {
        throw new Error("R2 down for x@example.com");
      },
    },
    { name: "publish", everyMinutes: 1, run: async () => void ran.push("publish") },
  ];
  await assert.rejects(runJobs(store, jobs, { now: () => t0 }), /cron jobs failed: backup/);
  assert.deepEqual(ran, ["publish"]);
  assert.equal(
    store.db.prepare("SELECT last_error FROM cron_runs WHERE name = 'backup'").get()?.last_error,
    "Error: R2 down for [email]",
  );

  const at = (/** @type {number} */ minutes) => ({ now: new Date(t0 + minutes * 60_000) });
  assert.deepEqual(await cronCheck(store, at(5)).run(), { ok: false, detail: "backup failed" });
  await runJobs(store, [{ ...jobs[0], run: async () => {} }], { now: () => t0 + 60_000 });
  assert.equal(await cronCheck(store, at(11)).run(), true);
  assert.deepEqual(await cronCheck(store, at(12)).run(), { ok: false, detail: "publish stale" });
});

test("with history a job learns its run's start, the key of its cron_run_log row with its reason", async () => {
  const store = d1(CRON_SQL);
  store.db.exec(CRON_LOG_SQL);
  const t0 = Date.UTC(2026, 10, 12);
  let clock = t0;
  /** @type {number[]} */
  const seen = [];
  const job = {
    name: "sweep",
    everyMinutes: 5,
    run: async (/** @type {AbortSignal} */ _signal, /** @type {{ startedAt: number }} */ run) => {
      seen.push(run.startedAt);
      clock += 40;
      return { outcome: "ok", reason: "swept 3" };
    },
  };
  await runJobs(store, [job], { now: () => clock, history: true });
  const [row] = (await readCronRuns(store, ["sweep"])).get("sweep") ?? [];
  assert.deepEqual(seen, [t0]);
  assert.deepEqual(row, { startedAt: t0, finishedAt: t0 + 40, outcome: "ok", reason: "swept 3" });
});

test("a hung job times out as failed and the next still runs; a daily job warns past about 26 hours; a job that never ran warns", async () => {
  const store = d1(CRON_SQL);
  const t0 = Date.UTC(2026, 9, 30);
  const ran = [];
  /** @type {AbortSignal | undefined} */
  let seen;
  const jobs = [
    {
      name: "hung",
      everyMinutes: 1440,
      timeoutMs: 20,
      run: (/** @type {AbortSignal} */ signal) =>
        ((seen = signal), new Promise(() => {})),
    },
    { name: "backup", everyMinutes: 1440, run: async () => void ran.push("backup") },
  ];
  await assert.rejects(
    runJobs(store, jobs, { now: () => t0, timeoutMs: 60_000 }),
    /cron jobs failed: hung$/,
  );
  assert.deepEqual(ran, ["backup"]);
  assert.equal(seen?.aborted, true);
  assert.equal(
    store.db.prepare("SELECT last_error FROM cron_runs WHERE name = 'hung'").get()?.last_error,
    "Error: timed out after 20 ms",
  );

  const registered = [jobs[1], { name: "prune", everyMinutes: 1440 }];
  const at = (/** @type {number} */ minutes) => new Date(t0 + minutes * 60_000);
  assert.equal(
    await cronCheck(store, { jobs: registered, deployedAt: at(0), now: at(1584) }).run(),
    true,
  );
  assert.deepEqual(
    await cronCheck(store, { jobs: registered, deployedAt: at(0), now: at(1585) }).run(),
    { ok: false, detail: "backup stale, prune never ran" },
  );
});

test("a job held on timeout is recorded failed and waited for before the next starts; a skip records no success", async () => {
  const store = d1(CRON_SQL);
  const t0 = Date.UTC(2026, 9, 30);
  const order = [];
  const jobs = [
    {
      name: "money",
      everyMinutes: 5,
      timeoutMs: 10,
      holdOnTimeout: true,
      run: () => new Promise((done) => setTimeout(() => done(order.push("money ended")), 40)),
    },
    { name: "next", everyMinutes: 5, run: async () => void order.push("next") },
    { name: "gated", everyMinutes: 5, run: async () => CRON_SKIPPED },
  ];
  await assert.rejects(runJobs(store, jobs, { now: () => t0 }), /cron jobs failed: money$/);
  assert.deepEqual(order, ["money ended", "next"]);
  const row = (/** @type {string} */ name) =>
    store.db.prepare("SELECT last_ok_at, last_failed_at FROM cron_runs WHERE name = ?").get(name);
  assert.deepEqual({ ...row("money") }, { last_ok_at: null, last_failed_at: t0 });
  assert.equal(row("gated")?.last_ok_at, null);
  assert.deepEqual(
    await cronFindings(store, { jobs: [{ name: "money", everyMinutes: 5 }], now: new Date(t0) }),
    [{ name: "money", reason: "failed", lastOkAt: null }],
  );
});

test("run_job runs a job by name into cron_runs with its result, a failure as an outcome, and the backup jobs together", async () => {
  const store = d1(CRON_SQL);
  const jobs = [
    { name: "copy", everyMinutes: 1440, run: async () => ({ verified: { ok: true } }) },
    { name: "dump", everyMinutes: 1440, backup: true, run: async () => {} },
    {
      name: "files",
      everyMinutes: 1440,
      backup: true,
      run: async () => {
        throw new Error("bucket gone");
      },
    },
  ];
  const tool = runJobTool(store, () => jobs, { now: () => 1000 });
  assert.deepEqual(await tool.run({ job: "copy" }), {
    runs: [{ job: "copy", status: "ok", ms: 0, result: { verified: { ok: true } } }],
  });
  assert.equal(
    store.db.prepare("SELECT last_ok_at FROM cron_runs WHERE name = 'copy'").get()?.last_ok_at,
    1000,
  );
  const backup = /** @type {{ runs: Array<{ job: string, status: string }> }} */ (
    await tool.run({ backup: true })
  );
  assert.deepEqual(
    backup.runs.map((r) => [r.job, r.status]),
    [
      ["dump", "ok"],
      ["files", "failed"],
    ],
  );
  await assert.rejects(Promise.resolve(tool.run({ job: "nope" })), /Jobs: copy, dump, files/);
});

test("a refused run is not a success", () => {
  const call = (/** @type {string} */ status) => ({ ok: true, data: { runs: [{ status }] } });
  assert.equal(runsSucceeded(call("ok")), true);
  assert.equal(runsSucceeded(call("skipped")), true);
  assert.equal(runsSucceeded(call("refused")), false);
  // An answer that ran nothing, or a run with no status, shows no success.
  assert.equal(runsSucceeded({ ok: true, data: { runs: [] } }), false);
  assert.equal(runsSucceeded({ ok: true, data: { runs: [null] } }), false);
});

test("a job that failed because D1 was down, or whose error wraps that as its cause, is recorded failed but does not fail the invocation", async () => {
  const store = d1(CRON_SQL);
  const down = new Error(
    "D1_ERROR: Your account is generating too much load on D1 DBs. Please back off.",
  );
  const wrapped = new Error("1 site API schedule(s) failed", {
    cause: new Error("D1_ERROR: internal error; reference = abc"),
  });
  const outcomes = await runJobs(
    store,
    [
      { name: "sweep", everyMinutes: 1, run: async () => Promise.reject(down) },
      { name: "wrapped", everyMinutes: 1, run: () => Promise.reject(wrapped) },
    ],
    { now: () => Date.UTC(2026, 10, 20) },
  );
  assert.deepEqual(
    outcomes.map((o) => o.status),
    ["failed", "failed"],
  );
  assert.match(
    String(
      store.db.prepare("SELECT last_error FROM cron_runs WHERE name = 'sweep'").get()?.last_error,
    ),
    /too much load/,
  );
});

test("history trims a frequent job about once an hour, not after every run, and keeps the table bounded", async () => {
  const store = d1(CRON_SQL);
  store.db.exec(CRON_LOG_SQL);
  /** @type {string[]} */
  const prunes = [];
  const counting = {
    prepare: (/** @type {string} */ sql) => {
      if (sql.startsWith("DELETE FROM cron_run_log")) prunes.push(sql);
      return store.prepare(sql);
    },
  };
  const t0 = Date.UTC(2026, 10, 12);
  const job = { name: "tick", everyMinutes: 5, run: async () => {} };
  for (let i = 0; i < 288; i++)
    await runJobs(counting, [job], { now: () => t0 + i * 5 * 60_000, history: { keep: 10 } });
  assert.ok(prunes.length <= 24, `${prunes.length} trims in a day`);
  assert.ok(prunes.length >= 23, `${prunes.length} trims in a day`);
  const [{ n }] = store.db.prepare("SELECT COUNT(*) AS n FROM cron_run_log").all();
  assert.ok(n <= 10 + 12, `${n} rows kept`);
  assert.equal((await readCronRuns(store, ["tick"])).get("tick")?.length, 5);
});

test("site-api's maintenance has one name and shape on every site", async () => {
  const run = async () => "ran";
  assert.deepEqual(siteApiMaintenanceJob(run), {
    name: "site-api-maintenance",
    everyMinutes: 1,
    timeoutMs: 50_000,
    run,
  });
  assert.equal(siteApiMaintenanceJob(run, { timeoutMs: 20_000 }).timeoutMs, 20_000);
});

test("a job that says it was refused is recorded failed with history off too", async () => {
  const store = d1(CRON_SQL);
  const job = {
    name: "charge",
    everyMinutes: 60,
    run: async () => ({ outcome: "refused", reason: "switched off" }),
  };
  const [outcome] = await runJobs(store, [job]);
  assert.equal(outcome.status, "refused");
  const row = store.db.prepare("SELECT last_ok_at, last_error FROM cron_runs").get();
  assert.deepEqual({ ...row }, { last_ok_at: null, last_error: "switched off" });
});
