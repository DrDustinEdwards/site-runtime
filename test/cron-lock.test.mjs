import assert from "node:assert/strict";
import { test } from "node:test";

import { CRON_SKIPPED, CRON_SQL, runJobs } from "../cron.mjs";
import { decideAcquire, decideRelease, missedJobs, tick, withLease } from "../cron-lock/index.mjs";
import { d1 } from "./sqlite-d1.mjs";

const MINUTE = 60_000;

/** The Durable Object's read, decide, write, over a plain record. */
function lockStub() {
  /** @type {{ heldUntil: number, token: string } | null} */
  let record = null;
  let clock = 0;
  let n = 0;
  const lock = {
    at: (/** @type {number} */ t) => (clock = t),
    held: () => record !== null,
    async acquire(/** @type {number} */ leaseMs) {
      const decision = decideAcquire(record, clock, leaseMs, `t${++n}`);
      if (!decision.granted) return null;
      record = decision.record;
      return record.token;
    },
    async release(/** @type {string} */ token) {
      if (decideRelease(record, token)) record = null;
    },
  };
  return { lock, ns: { idFromName: (/** @type {string} */ name) => name, get: () => lock } };
}

test("an overrunning run's late release does not free the next run's lease", async () => {
  const { lock } = lockStub();
  const a = await lock.acquire(16 * MINUTE);
  lock.at(16 * MINUTE);
  assert.ok(await lock.acquire(16 * MINUTE));
  lock.at(17 * MINUTE);
  await lock.release(/** @type {string} */ (a));
  assert.equal(lock.held(), true);
  assert.equal(await lock.acquire(16 * MINUTE), null);
});

test("withLease skips a held job without running it, and releases after a throw", async () => {
  const { lock, ns } = lockStub();
  await lock.acquire(MINUTE);
  let ran = 0;
  assert.equal(await withLease(ns, "job", MINUTE, async () => ran++), CRON_SKIPPED);
  assert.equal(ran, 0);
  lock.at(2 * MINUTE);
  await assert.rejects(
    withLease(ns, "job", MINUTE, async () => Promise.reject(new Error("boom"))),
    /boom/,
  );
  assert.equal(lock.held(), false);
});

test("two overlapping runs of one job: one runs, the other skips, and the lease frees after", async () => {
  const { lock, ns } = lockStub();
  const store = d1(CRON_SQL);
  /** @type {() => void} */
  let finish = () => {};
  const gate = new Promise((resolve) => (finish = () => resolve(undefined)));
  let ran = 0;
  const job = {
    name: "job",
    everyMinutes: 5,
    run: async () => {
      ran++;
      await gate;
    },
  };
  const options = { lock: /** @type {any} */ (ns) };
  const first = runJobs(store, [job], options);
  const second = await runJobs(store, [job], options);
  assert.equal(second[0]?.status, "skipped");
  finish();
  const [outcome] = await first;
  assert.equal(outcome?.status, "ok");
  assert.equal(ran, 1);
  assert.equal(lock.held(), false);
});

test("the ticker re-arms before it runs, so a throwing run leaves the chain alive", async () => {
  /** @type {number[]} */
  const alarms = [];
  await tick(
    { setAlarm: async (at) => void alarms.push(at) },
    () => Promise.reject(new Error("boom")),
    300_000,
    1000,
  );
  assert.deepEqual(alarms, [301_000]);
});

test("runJobs with a lock skips a job another run holds, recording no success", async () => {
  const { lock, ns } = lockStub();
  const store = d1(CRON_SQL);
  await lock.acquire(MINUTE);
  let ran = 0;
  const [outcome] = await runJobs(
    store,
    [{ name: "job", everyMinutes: 5, run: async () => ran++ }],
    {
      lock: /** @type {any} */ (ns),
    },
  );
  assert.equal(outcome?.status, "skipped");
  assert.equal(ran, 0);
  assert.equal(store.db.prepare("SELECT last_ok_at FROM cron_runs").get()?.last_ok_at, null);
});

test("the ticker runs sub-hourly jobs whose trigger missed a run and retries a failed daily job hourly", async () => {
  const store = d1(CRON_SQL);
  const DAY = 1440 * MINUTE;
  const now = 5 * DAY;
  store.db
    .prepare(
      "INSERT INTO cron_runs (name, every_minutes, last_started_at) VALUES (?, 5, ?), (?, 5, ?)",
    )
    .run("on-time", now - 4 * MINUTE, "missed", now - 7 * MINUTE);
  // A daily job: failed an hour ago after a success a day before, again 30 minutes ago, started again 5 minutes ago
  // without recording an end, after a success since, or after a success three days ago.
  const daily = store.db.prepare(
    "INSERT INTO cron_runs (name, every_minutes, last_started_at, last_ok_at, last_failed_at) VALUES (?, 1440, ?, ?, ?)",
  );
  daily.run("retry", now - 70 * MINUTE, now - DAY, now - 70 * MINUTE);
  daily.run("fresh", now - 30 * MINUTE, now - DAY, now - 30 * MINUTE);
  daily.run("cut-off", now - 5 * MINUTE, now - DAY, now - 70 * MINUTE);
  daily.run("healed", now - 70 * MINUTE, now - 10 * MINUTE, now - 70 * MINUTE);
  daily.run("given-up", now - 70 * MINUTE, now - 3 * DAY, now - 70 * MINUTE);
  const job = (/** @type {string} */ name, /** @type {number} */ everyMinutes) => ({
    name,
    everyMinutes,
    run: async () => undefined,
  });
  const due = await missedJobs(
    store,
    {
      "*/5 * * * *": [job("on-time", 5), job("missed", 5), job("never", 5)],
      "0 3 * * *": ["retry", "fresh", "cut-off", "healed", "given-up", "quiet"].map((n) =>
        job(n, 1440),
      ),
    },
    now,
  );
  assert.deepEqual(
    due.map((j) => j.name),
    ["missed", "never", "retry"],
  );
});

test("the ticker reads any number of jobs with one bound parameter, D1's limit being 100", async () => {
  const store = d1(CRON_SQL);
  /** @type {number[]} */
  const bound = [];
  const db = {
    prepare: (/** @type {string} */ sql) => ({
      bind: (/** @type {unknown[]} */ ...values) => {
        bound.push(values.length);
        return store.prepare(sql).bind(...values);
      },
    }),
  };
  const jobs = Array.from({ length: 150 }, (_, i) => ({
    name: `job-${i}`,
    everyMinutes: 5,
    run: async () => undefined,
  }));
  assert.equal((await missedJobs(db, { "*/5 * * * *": jobs }, 10 * MINUTE)).length, 150);
  assert.deepEqual(bound, [1]);
});
