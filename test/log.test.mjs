// The log line and its scrubbers: what a person's data looks like after them, and the line's shape.
import assert from "node:assert/strict";
import { test } from "node:test";

import {
  databaseDownStatus,
  handleServerError,
  logEvent,
  reportErrorLines,
  routeNamer,
  scrubFields,
  scrubText,
  scrubUrl,
  withRequestLog,
} from "../log.mjs";

test("emails, URL queries, Stripe keys, Drizzle parameters and route tokens are cut", () => {
  assert.equal(
    scrubText(
      "mail a.b+c@example.com via https://example.com/verify?token=abc#x key sk_live_123 and whsec_9",
    ),
    "mail [email] via https://example.com/verify key [key] and [key]",
  );
  const jwt = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.c2lnbmF0dXJlLWJ5dGVz";
  assert.equal(
    scrubText(
      `401 for sk-ant-api03-abcdefghijklmnop1234 and ghp_${"a".repeat(36)} with Bearer abcdef0123456789abcdef and ${jwt}`,
    ),
    "401 for [key] and [key] with [key] and [key]",
  );
  const plain = "no Bearer here, and a short sk-ant-x stays";
  assert.equal(scrubText(plain), plain);
  assert.equal(
    scrubText("Failed query: insert into t values (?)\nparams: x@example.com,Ann"),
    "Failed query: insert into t values (?)\nparams: [redacted]",
  );
  const tokenPath = /\/(u|e\/[och])\/[^/?#\s'"]+/g;
  assert.equal(scrubUrl("/e/o/tok123?next=/me", { tokenPath }), "/e/o/[token]");
  assert.equal(
    scrubText("GET /u/abc then /u/def", { tokenPath }),
    "GET /u/[token] then /u/[token]",
  );
  assert.deepEqual(
    scrubFields({
      path: "/a?code=1",
      headers: { cookie: "s" },
      nested: { email: "x@example.com" },
      n: 3,
    }),
    {
      path: "/a",
      nested: { email: "[email]" },
      n: 3,
    },
  );
});

test("a line is one JSON object with the event first, and a field cannot rename it", () => {
  const lines = [];
  const original = console.log;
  console.log = (/** @type {string} */ line) => lines.push(line);
  try {
    logEvent("signed_in", { event: "other", error: new Error("for x@example.com") });
  } finally {
    console.log = original;
  }
  assert.equal(lines[0], '{"event":"signed_in","error":"Error: for [email]"}');
});

test("an error line for a database down for a moment is a warning, whoever writes it", () => {
  const out = { error: 0, warn: 0 };
  const { error, warn } = console;
  console.error = () => {
    out.error++;
  };
  console.warn = () => {
    out.warn++;
  };
  const reported = [];
  reportErrorLines((event) => reported.push(event));
  try {
    const lost = new Error("Failed query: select 1", {
      cause: new Error("D1_ERROR: Network connection lost"),
    });
    logEvent("book_chapters_failed", { error: lost }, { level: "error" });
    assert.deepEqual(out, { error: 0, warn: 1 });
    assert.deepEqual(reported, []);
    logEvent("book_chapters_failed", { error: new Error("no such table: x") }, { level: "error" });
    assert.deepEqual(reported, ["book_chapters_failed"]);
    assert.deepEqual(out, { error: 1, warn: 1 });
  } finally {
    reportErrorLines(() => {});
    Object.assign(console, { error, warn });
  }
});

test("routeNamer names the most specific React Router pattern, a .data fetch as its page", () => {
  const name = routeNamer({
    root: { path: "" },
    "routes/home": { parentId: "root", index: true },
    "routes/blog": { parentId: "root", path: "blog" },
    "routes/blog.$slug": { parentId: "routes/blog", path: ":slug" },
    "routes/blog.new": { parentId: "routes/blog", path: "new" },
    "routes/$lang?.about": { parentId: "root", path: ":lang?/about" },
    "routes/$": { parentId: "root", path: "*" },
  });
  const at = (/** @type {string} */ path) => name(new Request(`https://example.com${path}`));
  assert.equal(at("/blog/new"), "/blog/new");
  assert.equal(at("/blog/a-post"), "/blog/:slug");
  assert.equal(at("/blog/a-post.data"), "/blog/:slug");
  assert.equal(at("/about"), "/:lang?/about");
  assert.equal(at("/no/such/page"), "/*");
  assert.equal(at("/"), "/");
});

test("withRequestLog names the route and a refused input also writes input_validation_fail; handleServerError skips a route 404", async (t) => {
  /** @type {Record<string, unknown>[]} */
  const lines = [];
  for (const level of ["log", "warn", "error"])
    t.mock.method(console, level, (/** @type {string} */ line) => lines.push(JSON.parse(line)));
  const fetch = withRequestLog(
    async (request) =>
      new Response(null, { status: new URL(request.url).pathname === "/form" ? 422 : 200 }),
    {
      route: (request) => new URL(request.url).pathname,
    },
  );
  await fetch(new Request("https://example.com/form?email=a@example.com", { method: "POST" }));
  await fetch(new Request("https://example.com/ok"));
  assert.deepEqual(
    lines.map(({ event, route, status }) => ({ event, route, status })),
    [
      { event: "request", route: "/form", status: 422 },
      { event: "input_validation_fail", route: "/form", status: 422 },
      { event: "request", route: "/ok", status: 200 },
    ],
  );

  lines.length = 0;
  const request = new Request("https://example.com/blog/robots.txt?token=abc");
  handleServerError({ status: 404, error: new Error("No route matches URL") }, { request });
  handleServerError({ status: 405, error: new Error("You made a POST request") }, { request });
  assert.equal(lines.length, 0);
  handleServerError(
    new Error(
      "The `request.url` origin does not match `origin` header from a forwarded action request. Aborting the action.",
    ),
    { request },
  );
  assert.deepEqual(
    lines.map(({ event, path }) => ({ event, path })),
    [{ event: "action_refused", path: "/blog/robots.txt" }],
  );
  lines.length = 0;
  handleServerError(new Error("boom"), { request });
  assert.deepEqual(
    lines.map(({ event, path, error }) => ({ event, path, error })),
    [{ event: "server_error", path: "/blog/robots.txt", error: "Error: boom" }],
  );

  const headers = new Headers();
  assert.equal(databaseDownStatus(request, 500, headers), 500);
  const importing = new Request("https://example.com/teaching");
  handleServerError(
    new Error("Failed query: select 1", {
      cause: new Error("D1_ERROR: Currently processing a long-running import."),
    }),
    { request: importing },
  );
  assert.equal(databaseDownStatus(importing, 500, headers), 503);
  assert.equal(headers.get("Retry-After"), "60");
  assert.equal(headers.get("Cache-Control"), "no-store");

  const media = new Request("https://example.com/media/x.jpg");
  lines.length = 0;
  const warned = /** @type {any} */ (console.warn).mock.callCount();
  handleServerError(new Error("get: We encountered an internal error. Please try again. (10001)"), {
    request: media,
  });
  assert.deepEqual(
    lines.map(({ event }) => event),
    ["server_error"],
  );
  assert.equal(/** @type {any} */ (console.warn).mock.callCount(), warned + 1);
  assert.equal(databaseDownStatus(media, 500, new Headers()), 503);
});

test("a value nested deeper than the scrubber goes is cut, never passed on with its email and token", () => {
  const deep = {
    a: { b: { c: { d: { e: { f: { email: "x@y.com", token: "sk_live_abcdefghijklmnop" } } } } } },
  };
  const out = JSON.stringify(scrubFields(deep));
  assert.ok(!out.includes("x@y.com"));
  assert.ok(!out.includes("sk_live_abcdefghijklmnop"));
});
