import assert from "node:assert/strict";
import { test } from "node:test";
import { D1_SESSION_START, nearestReads, withNearestReads } from "../d1-session.mjs";
import { defineSite, siteRenderer, siteWorker } from "../worker.mjs";

/** A D1 stand-in with the Sessions API: records which path each query took. */
function sessionDb() {
  /** @type {string[]} */
  const calls = [];
  /** @type {string[]} */
  const opened = [];
  const statement = (/** @type {string} */ via, /** @type {string} */ sql) => ({
    bind: () => statement(via, sql),
    all: async () => (calls.push(`${via}:${sql}`), { results: [] }),
    run: async () => (calls.push(`${via}:${sql}`), { meta: {} }),
    first: async () => (calls.push(`${via}:${sql}`), null),
    raw: async () => (calls.push(`${via}:${sql}`), []),
  });
  const db = {
    prepare: (/** @type {string} */ sql) => statement("primary", sql),
    batch: async (/** @type {unknown[]} */ s) =>
      (calls.push(`primary:batch ${s.length}`), []),
    exec: async (/** @type {string} */ sql) =>
      (calls.push(`exec:${sql}`), { count: 1 }),
    withSession(/** @type {string} */ start) {
      opened.push(start);
      return {
        prepare: (/** @type {string} */ sql) => statement("session", sql),
        batch: async (/** @type {unknown[]} */ s) =>
          (calls.push(`session:batch ${s.length}`), []),
        getBookmark: () => "b1",
      };
    },
  };
  return { db, calls, opened };
}

test("reads and batches go through one session that starts at the primary; exec stays the binding's", async () => {
  const { db, calls, opened } = sessionDb();
  const near = nearestReads(db);
  assert.equal(opened.length, 0, "no session until the first query");
  await near.prepare("SELECT 1").bind().all();
  await near.prepare("UPDATE t SET a = 1").run();
  await near.batch([near.prepare("SELECT 2"), near.prepare("SELECT 3")]);
  await near.exec("PRAGMA x");
  assert.deepEqual(opened, [D1_SESSION_START]);
  assert.equal(D1_SESSION_START, "first-primary");
  assert.deepEqual(calls, [
    "session:SELECT 1",
    "session:UPDATE t SET a = 1",
    "session:batch 2",
    "exec:PRAGMA x",
  ]);
});

test("a binding without sessions, or an env without one, is left as it is", () => {
  const plain = { prepare() {} };
  assert.equal(nearestReads(plain), plain);
  const env = { DB: plain, NAME: "x" };
  assert.equal(withNearestReads(env), env);
  const { db } = sessionDb();
  const own = { DB: db, NAME: "x" };
  const near = withNearestReads(own);
  assert.notEqual(near, own);
  assert.equal(own.DB, db, "the Worker's own env is untouched");
  assert.equal(near.NAME, "x");
});

test("the Renderer draws a page and the cron runs its jobs with D1 read through a session", async () => {
  /** @type {unknown[]} */
  const seen = [];
  const site = defineSite({
    name: "Sample",
    serverBuild: async () =>
      /** @type {any} */ ({
        routes: { root: { path: "" } },
        assets: { routes: { root: { css: [] } } },
      }),
    withSecurityHeaders: (response) => response,
    cron: (env) => ({
      "* * * * *": [
        {
          name: "job",
          everyMinutes: 1,
          run: async () => void seen.push(/** @type {any} */ (env).DB),
        },
      ],
    }),
  });
  const { db, calls, opened } = sessionDb();
  const env = /** @type {any} */ ({ DB: db });
  await siteWorker(site).scheduled(
    /** @type {any} */ ({ cron: "* * * * *", scheduledTime: Date.now() }),
    env,
    /** @type {any} */ ({ waitUntil() {} }),
  );
  assert.equal(seen.length, 1);
  assert.notEqual(seen[0], db, "the job's env holds the session binding");
  assert.deepEqual(opened, [D1_SESSION_START]);
  assert.ok(calls.length > 0 && calls.every((c) => c.startsWith("session:")), calls.join());

  /** @type {unknown[]} */
  const rendered = [];
  site.render = async (_request, renderEnv) => {
    rendered.push(/** @type {any} */ (renderEnv).DB);
    return new Response("<p>page</p>", { headers: { "Content-Type": "text/html" } });
  };
  class Base {
    /** @param {any} ctx @param {any} env */
    constructor(ctx, env) {
      this.ctx = ctx;
      this.env = env;
    }
  }
  const Renderer = siteRenderer(/** @type {any} */ (Base), site);
  const renderer = new /** @type {any} */ (Renderer)({ waitUntil() {} }, env);
  await renderer.fetch(new Request("https://example.com/"));
  assert.equal(rendered.length, 1);
  assert.notEqual(rendered[0], db);
  assert.equal(env.DB, db);
});
