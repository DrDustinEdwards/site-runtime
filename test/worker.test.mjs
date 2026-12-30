import assert from "node:assert/strict";
import { test } from "node:test";
import { defineSite, siteRenderer, siteWorker } from "../worker.mjs";

const build = { routes: { root: { path: "" } }, assets: { routes: { root: { css: [] } } } };

function harness(options = {}) {
  /** @type {{ request: Request, key: string }[]} */
  const stored = [];
  const site = defineSite({
    name: "Sample",
    serverBuild: async () => /** @type {any} */ (build),
    withSecurityHeaders: (response) => {
      const out = new Response(response.body, response);
      out.headers.set("X-Set", "1");
      return out;
    },
    publicCookies: ["theme"],
    ...options,
  });
  const worker = siteWorker(site);
  const ctx = /** @type {any} */ ({
    waitUntil() {},
    exports: {
      Renderer: {
        async fetch(/** @type {Request} */ request, /** @type {any} */ init) {
          stored.push({ request, key: init.cf.cacheKey });
          return new Response("<p>page</p>", {
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Cache-Control": "public, max-age=0",
              "Content-Security-Policy": "default-src 'self'",
              ETag: '"v1"',
            },
          });
        },
      },
    },
  });
  const env = /** @type {any} */ ({});
  return { worker, stored, fetch: (/** @type {Request} */ r) => worker.fetch(r, env, ctx), env };
}

/** A D1 stand-in that keeps the arguments of every write (the 404 counter's). */
function countingDb() {
  /** @type {unknown[][]} */
  const counted = [];
  const db = {
    prepare: () => ({
      bind: (/** @type {unknown[]} */ ...args) => ({ run: async () => void counted.push(args) }),
    }),
  };
  return { counted, db };
}

test("a cookieless or theme-only read goes to the Renderer, keyed on host and theme; a 304 has no policy", async () => {
  const { fetch, stored } = harness();
  const page = await fetch(new Request("https://example.com/about"));
  assert.equal(page.status, 200);
  assert.equal(page.headers.get("Speculation-Rules"), '"/speculation-rules.json"');
  await fetch(new Request("https://example.com/about", { headers: { Cookie: "theme=dark" } }));
  assert.deepEqual(
    stored.map((s) => s.key),
    ["/about;host=example.com", "/about;host=example.com;theme=dark"],
  );
  const reply = await fetch(
    new Request("https://example.com/about", { headers: { "If-None-Match": '"v1"' } }),
  );
  assert.equal(reply.status, 304);
  assert.equal(reply.headers.get("Content-Security-Policy"), null);
});

test("any other cookie, a write or a refused path never reaches the Renderer", async () => {
  const { fetch, stored } = harness({
    cacheable: (_r, url) => !url.pathname.startsWith("/account"),
  });
  const signedIn = await fetch(
    new Request("https://example.com/about", { headers: { Cookie: "session=x" } }),
  );
  assert.equal(signedIn.status, 500);
  assert.equal(signedIn.headers.get("X-Set"), "1");
  await fetch(new Request("https://example.com/account"));
  await fetch(new Request("https://example.com/about", { method: "POST" }));
  await fetch(new Request("https://example.com/about", { method: "OPTIONS" }));
  // A cookie sent twice has no one value to key the stored page on.
  await fetch(
    new Request("https://example.com/about", { headers: { Cookie: "theme=dark; theme=light" } }),
  );
  assert.equal(stored.length, 0);
});

test("public cookies sent in another order share one stored page", async () => {
  const { fetch, stored } = harness({ publicCookies: ["theme", "size"] });
  for (const Cookie of ["theme=dark; size=l", "size=l; theme=dark"])
    await fetch(new Request("https://example.com/about", { headers: { Cookie } }));
  assert.deepEqual(
    stored.map((s) => s.key),
    Array(2).fill("/about;host=example.com;size=l;theme=dark"),
  );
});

test("a throw in `wrap`, outside the gateway, is the same 500 with the security set", async () => {
  const error = console.error;
  /** @type {string[]} */
  const lines = [];
  console.error = (/** @type {string} */ line) => void lines.push(String(line));
  try {
    const { fetch } = harness({
      wrap: () => () => {
        throw new Error("wrap failed");
      },
    });
    const answer = await fetch(new Request("https://example.com/about"));
    assert.equal(answer.status, 500);
    assert.equal(answer.headers.get("X-Set"), "1");
    assert.ok(lines.some((line) => line.includes("gateway_error")));
  } finally {
    console.error = error;
  }
});

/** The Renderer over a site whose every page is `page()`. */
function renderer(/** @type {() => Response} */ page, options = {}) {
  const site = defineSite({
    name: "Sample",
    serverBuild: async () => /** @type {any} */ (build),
    withSecurityHeaders: (response) => response,
    ...options,
  });
  site.render = async () => page();
  class Base {
    /** @param {any} ctx @param {any} env */
    constructor(ctx, env) {
      this.ctx = ctx;
      this.env = env;
    }
  }
  const Renderer = /** @type {any} */ (siteRenderer(/** @type {any} */ (Base), site));
  return () => new Renderer({ waitUntil() {} }, {}).fetch(new Request("https://example.com/a.md"));
}

test("a shared page that names no tag is stored under the pages tag, so a purge reaches it; its own tag is kept", async () => {
  const shared = (/** @type {Record<string, string>} */ more = {}) =>
    renderer(
      () => new Response("# a", { headers: { "Cache-Control": "public, max-age=0", ...more } }),
    )();
  const bare = await shared();
  assert.match(bare.headers.get("Cloudflare-CDN-Cache-Control") ?? "", /^max-age=86400/);
  assert.equal(bare.headers.get("Cache-Tag"), "pages");
  assert.equal((await shared({ "Cache-Tag": "post:a" })).headers.get("Cache-Tag"), "post:a");
  const live = await renderer(
    () => new Response("x", { headers: { "Cache-Control": "no-store" } }),
  )();
  assert.equal(live.headers.get("Cache-Tag"), null);
});

test("a publicPages lookup that throws or rejects leaves the page unstored, not a 500", async () => {
  const warn = console.warn;
  /** @type {string[]} */
  const lines = [];
  console.warn = (/** @type {string} */ line) => void lines.push(String(line));
  try {
    for (const publicPages of [
      () => {
        throw new Error("lookup failed");
      },
      async () => {
        throw new Error("lookup failed");
      },
    ]) {
      const page = await renderer(() => new Response("<p>page</p>"), { publicPages })();
      assert.equal(page.status, 200);
      assert.equal(page.headers.get("Cache-Control"), "private, no-store");
      assert.equal(page.headers.get("Cloudflare-CDN-Cache-Control"), "no-store");
    }
    assert.equal(lines.filter((line) => line.includes("public_pages_failed")).length, 2);
  } finally {
    console.warn = warn;
  }
});

test("the canonical move and security.txt are answered before the page", async () => {
  const { fetch, stored } = harness({
    canonical: { host: "example.com", keep: (/** @type {URL} */ url) => url.pathname === "/old/" },
  });
  const moved = await fetch(new Request("http://www.example.com/a/"));
  assert.equal(moved.status, 301);
  assert.equal(moved.headers.get("Location"), "https://example.com/a");
  assert.equal(moved.headers.get("X-Set"), "1");
  const kept = await fetch(new Request("http://example.com/old/"));
  assert.equal(kept.headers.get("Location"), "https://example.com/old/");
  const txt = await fetch(new Request("https://example.com/.well-known/security.txt"));
  assert.match(await txt.text(), /^Contact: /m);
  assert.equal(stored.length, 0);
});

test("security.txt names the site's own contact when it sets one, the network's otherwise", async () => {
  const url = "https://example.com/.well-known/security.txt";
  const own = await harness({ securityContact: "support@example.com" }).fetch(new Request(url));
  assert.match(await own.text(), /^Contact: mailto:support@example\.com$/m);
  const network = await harness({}).fetch(new Request(url));
  assert.match(await network.text(), /^Contact: mailto:security@dustinedwards\.info$/m);
});

test("a cross-site write is refused before a site step sees it; a bearer caller with no Origin passes", async () => {
  /** @type {string[]} */
  const reached = [];
  const { fetch } = harness({
    steps: [
      (/** @type {Request} */ r) =>
        (reached.push(r.method), new Response("ok")),
    ],
  });
  const refused = await fetch(
    new Request("https://example.com/api/app/save", {
      method: "POST",
      headers: { "Sec-Fetch-Site": "cross-site", Origin: "https://evil.example" },
    }),
  );
  assert.equal(refused.status, 403);
  assert.deepEqual(reached, []);
  const bearer = await fetch(
    new Request("https://example.com/api/app/save", {
      method: "POST",
      headers: { Authorization: "Bearer x" },
    }),
  );
  assert.equal(await bearer.text(), "ok");
});

test("a site step answers first with the set, private unless it says otherwise; a 404 is counted as the visitor got it; a cron's lists may be a promise", async () => {
  /** @type {unknown[]} */
  const crons = [];
  const { counted, db } = countingDb();
  const { fetch, worker, env } = harness({
    steps: [
      (r) =>
        new URL(r.url).pathname === "/media/x"
          ? new Response("img")
          : new Response("Not found", { status: 404 }),
    ],
    notFoundDb: () => db,
    // Prelum's markdownCopies' shape: the site is asked for the `.md` first and its 404 is filled in.
    wrap:
      (/** @type {any} */ handler) =>
      async (/** @type {Request} */ request, /** @type {any} */ env, /** @type {any} */ ctx) => {
        const own = await handler(request, env, ctx);
        return request.url.endsWith(".md") ? new Response("# copy") : own;
      },
    cron: async (_env, _at, /** @type {any} */ ctx) => {
      crons.push(ctx.tag);
      return {};
    },
  });
  const media = await fetch(new Request("https://example.com/media/x"));
  assert.equal(await media.text(), "img");
  assert.equal(media.headers.get("X-Set"), "1");
  assert.equal(media.headers.get("Cache-Control"), "private, no-store");
  assert.equal((await fetch(new Request("https://example.com/page.md"))).status, 200);
  assert.equal((await fetch(new Request("https://example.com/gone"))).status, 404);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(
    counted.map((args) => args[2]),
    ["/gone"],
  );
  const ctx = /** @type {any} */ ({ tag: "ctx", waitUntil() {} });
  await worker.scheduled(/** @type {any} */ ({ cron: "1 2 * * *", scheduledTime: 0 }), env, ctx);
  assert.deepEqual(crons, ["ctx"]);
});

test("a CSP report and the request log cut a token route's token, the preview link's included", async () => {
  const lines = [];
  const { log, warn, error } = console;
  console.log =
    console.warn =
    console.error =
      (/** @type {string} */ line) => void lines.push(line);
  try {
    const { worker } = harness({ tokenRoutes: ["u", "e/c"] });
    const env = /** @type {any} */ ({
      CSP_REPORT_RATE_LIMIT: { limit: async () => ({ success: true }) },
    });
    const report = {
      "csp-report": {
        "document-uri": "https://example.com/u/secret-one?x=1",
        "blocked-uri": "https://example.com/e/c/secret-two",
        "violated-directive": "img-src",
      },
    };
    const ctx = /** @type {any} */ ({ waitUntil() {} });
    await worker.fetch(
      new Request("https://example.com/csp-report", {
        method: "POST",
        headers: { "Content-Type": "application/csp-report" },
        body: JSON.stringify(report),
      }),
      env,
      ctx,
    );
    await worker.fetch(new Request("https://example.com/preview/secret-three"), env, ctx);
  } finally {
    Object.assign(console, { log, warn, error });
  }
  const all = lines.join("\n");
  assert.doesNotMatch(all, /secret-/);
  assert.match(all, /\/u\/\[token\]/);
  assert.match(all, /\/e\/c\/\[token\]/);
  assert.match(all, /\/preview\/\[token\]/);
});

test("a 404 under /api/ or /preview/ is not counted in the 404 report; a page's 404 is", async () => {
  const { counted, db } = countingDb();
  const { fetch } = harness({
    steps: [() => new Response("Not found", { status: 404 })],
    notFoundDb: () => db,
  });
  for (const path of ["/api/carrel/meta", "/api/carrel/v2/meta", "/preview/token", "/gone"])
    assert.equal((await fetch(new Request(`https://example.com${path}`))).status, 404);
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(
    counted.map((args) => args[2]),
    ["/gone"],
  );
});

test("a resource route that fails on D1 down answers 503 with Retry-After, not React Router's 500", async () => {
  const { handleServerError } = await import("../log.mjs");
  const importing = () => {
    throw new Error("Failed query: select 1", {
      cause: new Error("D1_ERROR: Currently processing a long-running import."),
    });
  };
  const routerBuild = {
    entry: {
      module: { default: async () => new Response("page"), handleError: handleServerError },
    },
    routes: {
      root: { id: "root", path: "", module: { default: () => null } },
      "routes/charts": {
        id: "routes/charts",
        parentId: "root",
        path: "charts.json",
        module: { loader: importing },
      },
    },
    assets: {
      routes: { root: { css: [] } },
      url: "/m.js",
      version: "1",
      entry: { module: "/e.js", imports: [] },
    },
    publicPath: "/",
    future: {},
    ssr: true,
    prerender: [],
    routeDiscovery: { mode: "lazy", manifestPath: "/__manifest" },
    basename: "/",
  };
  const { fetch } = harness({
    serverBuild: async () => /** @type {any} */ (routerBuild),
    mode: "production",
  });
  const answer = await fetch(
    new Request("https://example.com/charts.json", { headers: { Cookie: "session=x" } }),
  );
  assert.deepEqual(
    [answer.status, answer.headers.get("Retry-After"), answer.headers.get("Cache-Control")],
    [503, "60", "no-store"],
  );
});

test("a page the gateway cannot answer because D1 is down is 503 with Retry-After and a warning, not a 500 error", async () => {
  const lines = [];
  const warn = console.warn;
  const error = console.error;
  console.warn = (/** @type {string} */ line) => void lines.push(["warn", line]);
  console.error = (/** @type {string} */ line) => void lines.push(["error", line]);
  try {
    const { fetch } = harness({
      serverBuild: async () => {
        throw new Error("Failed query: select 1", {
          cause: new Error("D1_ERROR: Network connection lost."),
        });
      },
    });
    const down = await fetch(
      new Request("https://example.com/about", { headers: { Cookie: "session=x" } }),
    );
    assert.equal(down.status, 503);
    assert.equal(down.headers.get("Retry-After"), "60");
    assert.equal(down.headers.get("Cache-Control"), "no-store");
    const gateway = lines.filter(([, line]) => String(line).includes("gateway_error"));
    assert.deepEqual(
      gateway.map(([level]) => level),
      ["warn"],
    );
  } finally {
    console.warn = warn;
    console.error = error;
  }
});
