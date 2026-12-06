// The live speed check: a site that does everything right has no errors, and each planted gap fails its own item.
import assert from "node:assert/strict";
import { test } from "node:test";

import { speedFindings } from "../speed.mjs";

const page = (url, headers = {}) => ({
  url,
  status: 200,
  ttfb: 50,
  body: "<p>",
  headers: {
    "content-type": "text/html; charset=utf-8",
    "cf-cache-status": "HIT",
    "cache-control": "public, max-age=0",
    "content-encoding": "zstd",
    "last-modified": "Fri, 30 Oct 2026 00:00:00 GMT",
    "server-timing": "render;dur=12.0",
    link: "</a.woff2>; rel=preload; as=font",
    "speculation-rules": '"/speculation-rules.json"',
    "alt-svc": 'h3=":443"',
    ...headers,
  },
});
const clean = () => ({
  origin: "https://example.com",
  base: "https://example.com",
  kind: "site",
  first: [page("https://example.com/")],
  second: [page("https://example.com/"), page("https://example.com/about")],
  conditional: [{ ...page("https://example.com/"), status: 304 }],
  files: [
    {
      url: "https://example.com/assets/app-AbCdEf12.js",
      status: 200,
      ttfb: 10,
      body: "",
      headers: { "cache-control": "public, max-age=31536000, immutable", "content-encoding": "br" },
    },
  ],
  misses: [{ ...page("https://example.com/?speedcheck=a"), ttfb: 300 }],
  hits: [page("https://example.com/")],
  withCookie: page("https://example.com/", { "cache-control": "private, no-store" }),
  missing: [
    {
      url: "https://example.com/x",
      status: 404,
      ttfb: 10,
      body: "",
      headers: { "cf-cache-status": "MISS" },
    },
  ],
  campaign: page("https://example.com/?utm_source=a"),
  redirects: {
    http: [
      { url: "http://example.com/", status: 301 },
      { url: "https://example.com/", status: 200 },
    ],
  },
  earlyHints: [103],
  pagespeed: {},
});
const items = (findings) =>
  findings
    .filter((f) => f.severity === "error")
    .map((f) => f.item)
    .sort();

test("a site that does everything right has no errors; what could not be read is not measured, never a pass or a failure", () => {
  assert.deepEqual(items(speedFindings(clean())), []);
  const o = clean();
  o.earlyHints = { error: "the proxy answered 403 to CONNECT" };
  o.pagespeed = { mobile: { error: "PageSpeed Insights answered 429 after 4 tries" } };
  const findings = speedFindings(o);
  assert.deepEqual(items(findings), []);
  assert.deepEqual(
    findings
      .filter((f) => f.severity === "unmeasured")
      .map((f) => f.item)
      .sort(),
    ["A3", "D1"],
  );
});

test("PLANT: each gap fails its own item", () => {
  const o = clean();
  o.second[1] = page("https://example.com/about", {
    "cf-cache-status": "MISS",
    "last-modified": "",
    "server-timing": "",
  });
  o.campaign = page("https://example.com/?utm_source=a", { "cf-cache-status": "MISS" });
  o.withCookie = page("https://example.com/");
  o.files[0].headers["cache-control"] = "public, max-age=0";
  o.redirects.http.splice(1, 0, { url: "https://www.example.com/", status: 301 });
  o.earlyHints = [];
  delete o.hits[0].headers["speculation-rules"];
  o.second[0].headers["speculation-rules"] = '"/cdn-cgi/speculation"';
  o.second[0].headers["cache-control"] = "public, max-age=3600";
  assert.deepEqual(items(speedFindings(o)), [
    "B1",
    "B4",
    "B5",
    "B7",
    "C1",
    "C2",
    "C5",
    "D1",
    "E1",
    "F3",
  ]);
});

test("B1 and B7 across a deploy are not measured, never a failure", () => {
  const during = () => {
    const o = clean();
    o.second[1] = page("https://example.com/about", { "cf-cache-status": "MISS" });
    o.conditional = [{ ...page("https://example.com/"), status: 200 }];
    return o;
  };
  const severities = (o) =>
    speedFindings(o)
      .filter((f) => f.item === "B1" || f.item === "B7")
      .map((f) => `${f.item} ${f.severity}`);
  assert.deepEqual(severities(during()), ["B1 error", "B7 error"]);
  assert.deepEqual(severities({ ...during(), deploying: "the site was deploying throughout" }), [
    "B1 unmeasured",
    "B7 unmeasured",
  ]);
});

test("C5: a same-host http to https upgrade first is not counted (hstspreload's rule), any other extra hop is", () => {
  const run = (chain) => {
    const o = clean();
    o.redirects = { chain: chain.map(([url, status]) => ({ url, status })) };
    return items(speedFindings(o));
  };
  assert.deepEqual(
    run([
      ["http://www.example.com/", 301],
      ["https://www.example.com/", 301],
      ["https://example.com/", 200],
    ]),
    [],
  );
  assert.deepEqual(
    run([
      ["http://example.com/about/", 301],
      ["https://example.com/about/", 301],
      ["https://example.com/about", 200],
    ]),
    [],
  );
  assert.deepEqual(
    run([
      ["https://www.example.com/about/", 301],
      ["https://www.example.com/about", 301],
      ["https://example.com/about", 200],
    ]),
    ["C5"],
  );
  assert.deepEqual(
    run([
      ["http://www.example.com/", 301],
      ["https://www.example.com/", 301],
      ["https://example.com/x", 301],
      ["https://example.com/", 200],
    ]),
    ["C5"],
  );
});

test("a 404 is judged by its cache-control: static assets' HIT without an Age passes, a storable 404 fails", () => {
  const missing = (headers) => ({
    url: "https://example.com/x",
    status: 404,
    ttfb: 10,
    body: "",
    headers,
  });
  const run = (headers) => {
    const o = clean();
    o.missing = [missing(headers), missing(headers)];
    return items(speedFindings(o));
  };
  assert.deepEqual(run({ "cf-cache-status": "HIT", "cache-control": "private, no-store" }), []);
  assert.deepEqual(
    run({ "cf-cache-status": "HIT", "cache-control": "private, no-store", age: "40" }),
    ["B4"],
  );
  assert.deepEqual(run({ "cf-cache-status": "MISS", "cache-control": "public, max-age=300" }), [
    "B4",
  ]);
  assert.deepEqual(run({ "cf-cache-status": "HIT" }), ["B4"]);
});

test("only a hash-like token makes a file immutable: apple-touch-icon.png revalidates, a bundler hash does not", () => {
  const file = (name, cc) => ({
    url: `https://example.com${name}`,
    status: 200,
    ttfb: 10,
    body: "",
    headers: {
      "cache-control": cc,
      "content-encoding": "br",
      "last-modified": "Fri, 30 Oct 2026 00:00:00 GMT",
    },
  });
  const run = (...files) => {
    const o = clean();
    o.files = files;
    return items(speedFindings(o));
  };
  const revalidate = "public, max-age=0, must-revalidate";
  assert.deepEqual(
    run(file("/apple-touch-icon.png", revalidate), file("/icon-1024x1024.png", revalidate)),
    [],
  );
  assert.deepEqual(
    run(
      file("/root-DYYv4ssa.css", revalidate),
      file("/inter-latin-opsz-normal-BwkfbSeq.woff2", revalidate),
    ),
    ["C1", "C1"],
  );
  assert.deepEqual(
    run(
      file("/assets/root-Coj2Oi-v.css", revalidate),
      file("/assets/lib--DwWN2sy.js", revalidate),
      file("/assets/site-header-BJVw-j5Y.js", revalidate),
    ),
    ["C1", "C1", "C1"],
  );
  assert.deepEqual(
    run(file("/assets/app.js", revalidate), file("/assets/style.css", revalidate)),
    [],
  );
  assert.deepEqual(run(file("/assets/app-DYYv4ssa.js", revalidate)), ["C1"]);
  assert.deepEqual(
    run(
      file("/assets/app.js", "public, max-age=3600"),
      file("/site.css", "public, max-age=300, must-revalidate"),
    ),
    ["C2"],
  );
});

test("D4: unused CSS and JavaScript are estimates and warn; a render-blocking resource still fails", () => {
  const o = clean();
  const audit = (score) => ({ score, displayValue: "Est savings of 15 KiB", title: "x" });
  o.pagespeed = {
    mobile: {
      lighthouseResult: {
        categories: { performance: { score: 1 } },
        audits: {
          "unused-css-rules": audit(0.5),
          "unused-javascript": audit(0.5),
          "render-blocking-resources": audit(0.5),
        },
      },
    },
  };
  const found = speedFindings(o).filter((f) => f.item === "D4");
  assert.deepEqual(found.map((f) => `${f.severity}: ${f.detail.split(":")[0]}`).sort(), [
    "error: mobile Lighthouse render-blocking-resources",
    "warning: mobile Lighthouse unused-css-rules",
    "warning: mobile Lighthouse unused-javascript",
  ]);
});

test("A3: a lab score within the run-to-run noise of its bar warns; further under fails", () => {
  const o = clean();
  const run = (score) => ({
    lighthouseResult: { categories: { performance: { score } }, audits: {} },
  });
  o.pagespeed = { mobile: run(0.92), desktop: run(0.99) };
  const a3 = (found) =>
    found.filter((f) => f.item === "A3").map((f) => `${f.severity}: ${f.detail}`);
  assert.deepEqual(a3(speedFindings(o)), [
    "warning: mobile Lighthouse performance 92 (bar 95)",
    "warning: desktop Lighthouse performance 99 (bar 100)",
  ]);
  o.pagespeed = { mobile: run(0.89), desktop: run(0.9) };
  assert.deepEqual(a3(speedFindings(o)), [
    "error: mobile Lighthouse performance 89 (bar 95)",
    "error: desktop Lighthouse performance 90 (bar 100)",
  ]);
});
