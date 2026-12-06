import assert from "node:assert/strict";
import { test } from "node:test";
import { crawlApp } from "../signed-in-crawl.mjs";

// The crawl's verdicts on a fake app: one that never got past the sign-in is "error", never a pass; a JSON action that
// reads a text/plain or form body (R4) and a page Web Analytics would count are errors, while a cross-origin load is a
// warning only.

const ORIGIN = "https://portal.dustinedwards.info";
const page = (/** @type {string} */ html) =>
  new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } });

test("PLANT: a sign-in redirect is an error; an action that is not 415 to a form body fails R4; a cross-origin script warns", async () => {
  const redirected = await crawlApp({
    origin: ORIGIN,
    fetch: async () =>
      new Response(null, {
        status: 302,
        headers: { Location: "https://team.cloudflareaccess.com/cdn-cgi/access/login" },
      }),
    headers: {},
    pages: ["/"],
  });
  assert.equal(redirected.status, "error");
  assert.match(redirected.findings[0]?.detail ?? "", /did not reach the signed-in pages/);

  /** @type {string[]} */
  const methods = [];
  const result = await crawlApp({
    origin: ORIGIN,
    fetch: async (request) => {
      methods.push(`${request.method} ${request.headers.get("Content-Type") ?? ""}`.trim());
      if (request.method === "POST")
        return new Response("csrf", {
          status: request.headers.get("Content-Type") === "text/plain" ? 415 : 403,
        });
      return page(
        '<script src="https://cdn.example.com/x.js"></script><script src="/assets/app.js"></script>',
      );
    },
    headers: {},
    pages: ["/"],
    actions: ["/api/actions/preview"],
  });
  assert.equal(result.status, "fail");
  const r4 = result.findings.filter((f) => f.check === "R4");
  assert.equal(r4.length, 1);
  assert.match(r4[0]?.detail ?? "", /application\/x-www-form-urlencoded/);
  assert.ok(
    result.findings.some(
      (f) =>
        f.check === "I3" &&
        f.severity === "warning" &&
        f.detail.includes("https://cdn.example.com"),
    ),
  );
  // The page went out without no-transform, so Cloudflare would count it in Web Analytics.
  assert.ok(result.findings.some((f) => f.check === "analytics" && f.severity === "error"));
  // The page, its first same-origin script, then the two probes: nothing else is sent.
  assert.deepEqual(methods, [
    "GET",
    "GET",
    "POST text/plain",
    "POST application/x-www-form-urlencoded",
  ]);
});

test("PLANT: a later page that lost the session fails the crawl, and a stylesheet with rel after href is a cross-origin load", async () => {
  const lost = await crawlApp({
    origin: ORIGIN,
    fetch: async (request) =>
      new URL(request.url).pathname === "/second"
        ? new Response(null, { status: 302, headers: { Location: "/sign-in" } })
        : page("<p>ok</p>"),
    headers: {},
    pages: ["/", "/second"],
  });
  assert.equal(lost.status, "error");
  assert.deepEqual(
    lost.findings.map((f) => f.check),
    ["session"],
  );
  assert.match(lost.findings[0]?.detail ?? "", /\/second answered 302/);

  const sheet = await crawlApp({
    origin: ORIGIN,
    fetch: async () => page('<link href="https://fonts.example.com/a.css" rel="stylesheet">'),
    headers: {},
    pages: ["/"],
  });
  assert.ok(
    sheet.findings.some((f) => f.check === "I3" && f.detail.includes("https://fonts.example.com")),
  );
});
