import assert from "node:assert/strict";
import { test } from "node:test";
import { mediaStep, standardCron, themedPageSecurity } from "../site-kit.mjs";

const backup = {
  runBackup: async () => "dump",
  runFilesBackup: async () => "files",
  status: async () => ({ ok: true }),
};
const db = () => ({ prepare: () => ({ bind: () => ({ run: async () => ({}) }) }) });

test("standardCron: the minute job, the three nightly ones, then the site's own", () => {
  const extra = { name: "own", everyMinutes: 1440, run: async () => {} };
  const { cronJobs, allCronJobs } = standardCron({
    db,
    backup,
    maintenance: async () => {},
    nightly: () => [extra],
  });
  const jobs = cronJobs({}, new Date());
  assert.deepEqual(Object.keys(jobs), ["* * * * *", "37 3 * * *"]);
  assert.deepEqual(
    jobs["* * * * *"].map((job) => job.name),
    ["site-api-maintenance"],
  );
  assert.deepEqual(
    jobs["37 3 * * *"].map((job) => job.name),
    ["backup", "media-backup", jobs["37 3 * * *"][2].name, "own"],
  );
  assert.equal(allCronJobs({}).length, 5);
  assert.equal(jobs["37 3 * * *"][0].backup, true);
});

test("standardCron: the jobs run the site's own functions with its env", async () => {
  const seen = [];
  const { cronJobs } = standardCron({
    db,
    backup: {
      ...backup,
      runBackup: async (env) => seen.push(["dump", env.id]),
    },
    maintenance: async (env, at) => seen.push(["maintenance", env.id, at.getTime()]),
  });
  const at = new Date(5000);
  const jobs = cronJobs({ id: "e" }, at);
  await jobs["* * * * *"][0].run(new AbortController().signal);
  await jobs["37 3 * * *"][0].run(new AbortController().signal);
  assert.deepEqual(seen, [
    ["maintenance", "e", 5000],
    ["dump", "e"],
  ]);
});

test("mediaStep: serves /media/ with the edge cache, passes every other path on", async () => {
  const seen = [];
  globalThis.caches = { default: { name: "edge" } };
  const step = mediaStep(async (request, env, cache) => {
    seen.push([env, cache.name]);
    return new Response("picture");
  });
  const hit = await step(new Request("https://x.test/media/a.png"), "env", null, {
    url: new URL("https://x.test/media/a.png"),
  });
  assert.equal(await hit.text(), "picture");
  assert.deepEqual(seen, [["env", "edge"]]);
  assert.equal(
    step(new Request("https://x.test/"), "env", null, { url: new URL("https://x.test/") }),
    undefined,
  );
});

test("themedPageSecurity: trusts the theme script by hash and nothing else inline", async () => {
  const { withSecurityHeaders } = await themedPageSecurity({
    set: { "X-Content-Type-Options": "nosniff" },
    themeScript: "document.documentElement.dataset.theme='dark'",
  });
  const response = withSecurityHeaders(
    new Response("<p>hi</p>", { headers: { "Content-Type": "text/html" } }),
    new Request("https://x.test/"),
  );
  const csp = response.headers.get("Content-Security-Policy") ?? "";
  assert.match(csp, /script-src[^;]*'sha256-/);
  assert.match(csp, /img-src[^;]*data:/);
  assert.match(csp, /manifest-src 'self'/);
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
});

test("themedPageSecurity: adds the sources a site asks for", async () => {
  const { withSecurityHeaders } = await themedPageSecurity({
    set: {},
    themeScript: "x",
    sources: {
      script: ["https://challenges.cloudflare.com"],
      frame: ["https://challenges.cloudflare.com"],
    },
  });
  const csp =
    withSecurityHeaders(
      new Response("<p>hi</p>", { headers: { "Content-Type": "text/html" } }),
      new Request("https://x.test/"),
    ).headers.get("Content-Security-Policy") ?? "";
  assert.match(csp, /script-src[^;]*https:\/\/challenges\.cloudflare\.com/);
  assert.match(csp, /frame-src[^;]*https:\/\/challenges\.cloudflare\.com/);
  assert.match(csp, /img-src[^;]*data:/);
});
