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

test("the ticker runs only sub-hourly jobs whose trigger missed a run", async () => {
  const store = d1(CRON_SQL);
  const now = 60 * MINUTE;
  store.db
    .prepare(
      "INSERT INTO cron_runs (name, every_minutes, last_started_at) VALUES (?, 5, ?), (?, 5, ?)",
    )
    .run("on-time", now - 4 * MINUTE, "missed", now - 7 * MINUTE);
  const job = (/** @type {string} */ name, /** @type {number} */ everyMinutes) => ({
    name,
    everyMinutes,
    run: async () => undefined,
  });
  const due = await missedJobs(
    store,
    {
      "*/5 * * * *": [job("on-time", 5), job("missed", 5), job("never", 5)],
      "0 3 * * *": [job("daily", 1440)],
    },
    now,
  );
  assert.deepEqual(
    due.map((j) => j.name),
    ["missed", "never"],
  );
});

test("the ticker retries a failed periodic job hourly until two of its periods pass", async () => {
  const store = d1(CRON_SQL);
  const DAY = 1440 * MINUTE;
  const now = 5 * DAY;
  const row = store.db.prepare(
    "INSERT INTO cron_runs (name, every_minutes, last_started_at, last_ok_at, last_failed_at) VALUES (?, 1440, ?, ?, ?)",
  );
  row.run("fresh", now - 30 * MINUTE, now - DAY, now - 30 * MINUTE);
  row.run("retry", now - 70 * MINUTE, now - DAY, now - 70 * MINUTE);
  row.run("healed", now - 70 * MINUTE, now - 10 * MINUTE, now - 70 * MINUTE);
  row.run("given-up", now - 70 * MINUTE, now - 3 * DAY, now - 70 * MINUTE);
  const job = (/** @type {string} */ name) => ({
    name,
    everyMinutes: 1440,
    run: async () => undefined,
  });
  const due = await missedJobs(
    store,
    { "0 3 * * *": ["fresh", "retry", "healed", "given-up", "quiet"].map(job) },
    now,
  );
  assert.deepEqual(
    due.map((j) => j.name),
    ["retry"],
  );
});
