import assert from "node:assert/strict";
import { test } from "node:test";

import {
  PRIVATE_PAGE_HEADERS,
  cacheKey,
  compressUntransformed,
  forReader,
  forRenderer,
  privateRender,
  publicPageHeaders,
  purgeCoalesced,
  purgeTags,
  recordPurge,
  settleCacheHeaders,
  stampValidator,
  withPurgePages,
} from "../edge-cache.mjs";
import { healthResponse, purgeCheck } from "../health.mjs";

/** KV over a Map. */
const mapKv = (/** @type {Map<string, string>} */ store) => ({
  get: async (/** @type {string} */ k) => store.get(k) ?? null,
  put: async (/** @type {string} */ k, /** @type {string} */ v) => void store.set(k, v),
  delete: async (/** @type {string} */ k) => void store.delete(k),
});

/** A Renderer whose purge succeeds, recording in `kv`. */
function purgingRenderer(/** @type {ReturnType<typeof mapKv>} */ kv) {
  globalThis.scheduler ??= { wait: (ms) => new Promise((done) => setTimeout(done, ms)) };
  return withPurgePages(
    class {
      ctx = { cache: { purge: async () => ({ success: true }) } };
      env = { KV: kv };
    },
    { kv: (env) => env.KV },
  );
}

// A stored page is handed to everyone: an error page, or one with no Cache-Control, must never be kept.
test("only a shared 200 keeps its edge header, and a reader with a cookie is told no-store", () => {
  const shared = () => new Headers(publicPageHeaders());
  const kept = settleCacheHeaders(new Response("ok", { headers: shared() }));
  assert.equal(kept.headers.get("Cache-Control"), "public, max-age=0");
  assert.equal(
    kept.headers.get("Cloudflare-CDN-Cache-Control"),
    "max-age=86400, stale-while-revalidate=604800",
  );
  assert.equal(kept.headers.get("Cache-Tag"), "pages");

  const failed = settleCacheHeaders(new Response("boom", { status: 500, headers: shared() }));
  assert.equal(failed.headers.get("Cache-Control"), "private, no-store");
  assert.equal(failed.headers.get("Cloudflare-CDN-Cache-Control"), "no-store");

  // A route's own lifetime (a feed's hour) is the browser's; the edge, which no purge would reach, keeps none of it.
  const own = settleCacheHeaders(
    new Response("ok", {
      headers: {
        "Cache-Control": "public, max-age=3600",
        "Cloudflare-CDN-Cache-Control": "max-age=60",
      },
    }),
  );
  assert.equal(own.headers.get("Cache-Control"), "public, max-age=3600");
  assert.equal(own.headers.get("Cloudflare-CDN-Cache-Control"), "no-store");

  const withCookie = new Request("https://example.com/", { headers: { Cookie: "a=b" } });
  assert.equal(forReader(kept, withCookie).headers.get("Cache-Control"), "private, no-store");
  assert.equal(forReader(kept, new Request("https://example.com/")), kept);
  assert.throws(() => publicPageHeaders({ tags: ["a,b"] }), /tag/);

  // A page that sets a cookie, or was rendered for a request with one, is one reader's.
  const cookieSet = settleCacheHeaders(
    new Response("ok", { headers: { ...publicPageHeaders(), "Set-Cookie": "s=1" } }),
  );
  assert.equal(cookieSet.headers.get("Cache-Control"), "private, no-store");
  assert.equal(cookieSet.headers.get("Cache-Tag"), null);
  const forOne = settleCacheHeaders(new Response("ok", { headers: shared() }), withCookie);
  assert.equal(forOne.headers.get("Cache-Control"), "private, no-store");

  // A cookie the key already holds changes nothing private, so the browser may keep the page (back/forward cache).
  const themed = new Request("https://example.com/", { headers: { Cookie: "theme=dark" } });
  assert.equal(forReader(kept, themed, { publicCookies: ["theme"] }), kept);
  const themedAndSession = new Request("https://example.com/", {
    headers: { Cookie: "theme=dark; session=x" },
  });
  assert.equal(
    forReader(kept, themedAndSession, { publicCookies: ["theme"] }).headers.get("Cache-Control"),
    "private, no-store",
  );
});

// A HEAD that refreshed a stale page was answered by React Router with an empty 200, and the cache served that blank
// page to every reader. The Renderer only ever sees a GET, and a HEAD's answer is never stored.
test("a HEAD never renders or stores a page: the Renderer gets a GET, the reader the headers alone", async () => {
  const head = new Request("https://example.com/a?b=1", {
    method: "HEAD",
    headers: { Accept: "text/html" },
  });
  const sent = forRenderer(head);
  assert.equal(sent.method, "GET");
  assert.equal(sent.url, head.url);
  assert.equal(sent.headers.get("Accept"), "text/html");
  const get = new Request("https://example.com/");
  assert.equal(forRenderer(get), get);

  // The version key a zone rule sets per visitor is part of the Workers Cache key: it must not reach the Renderer.
  const pinned = new Request("https://example.com/history", {
    headers: { "Cloudflare-Workers-Version-Key": "203.0.113.7", Accept: "text/html" },
  });
  const shared = forRenderer(pinned);
  assert.equal(shared.headers.get("Cloudflare-Workers-Version-Key"), null);
  assert.equal(shared.headers.get("Accept"), "text/html");
  assert.equal(shared.method, "GET");
  assert.equal(pinned.headers.get("Cloudflare-Workers-Version-Key"), "203.0.113.7");
  const pinnedHead = forRenderer(new Request(pinned, { method: "HEAD" }));
  assert.equal(pinnedHead.method, "GET");
  assert.equal(pinnedHead.headers.get("Cloudflare-Workers-Version-Key"), null);

  const stored = settleCacheHeaders(
    new Response("<p>page</p>", { headers: publicPageHeaders() }),
    sent,
  );
  assert.equal(stored.headers.get("Cache-Tag"), "pages");
  const answered = forReader(stored, head);
  assert.equal(answered.status, 200);
  assert.equal(answered.body, null);
  assert.equal(answered.headers.get("Cache-Control"), "public, max-age=0");

  const fromHead = settleCacheHeaders(new Response(null, { headers: publicPageHeaders() }), head);
  assert.equal(fromHead.headers.get("Cache-Control"), "private, no-store");
  assert.equal(fromHead.headers.get("Cache-Tag"), null);
  const themed = new Request("https://example.com/", { headers: { Cookie: "theme=dark" } });
  assert.equal(
    settleCacheHeaders(new Response("ok", { headers: publicPageHeaders() }), themed, {
      publicCookies: ["theme"],
    }).headers.get("Cache-Tag"),
    "pages",
  );
});

// A returning reader who holds the stored page gets 304; a page rendered after their copy does not.
test("a stored page carries the time it was rendered, and a reader holding it gets 304", () => {
  const stored = settleCacheHeaders(new Response("<p>", { headers: publicPageHeaders() }));
  const lastModified = stored.headers.get("Last-Modified");
  assert.ok(lastModified);
  const again = (headers) =>
    forReader(stored.clone(), new Request("https://example.com/", { headers }));
  assert.equal(again({ "If-Modified-Since": lastModified }).status, 304);
  assert.equal(
    again({ "If-Modified-Since": new Date(Date.parse(lastModified) - 60_000).toUTCString() })
      .status,
    200,
  );
  const tagged = new Response("<p>", { headers: { ...publicPageHeaders(), ETag: '"a"' } });
  assert.equal(
    forReader(
      tagged,
      new Request("https://example.com/", { headers: { "If-None-Match": 'W/"a"' } }),
    ).status,
    304,
  );
});

// A campaign link must hit the stored page; a real query must not.
test("the key drops tracking parameters, sorts the rest and adds the page's dimensions", () => {
  assert.equal(cacheKey("https://example.com/a?utm_source=x&gclid=1&fbclid=2&_ga=3"), "/a");
  assert.equal(cacheKey("https://example.com/a?page=2&q=b&utm_medium=x"), "/a?page=2&q=b");
  assert.equal(cacheKey("https://example.com/a?q=b&page=2"), "/a?page=2&q=b");
  assert.equal(cacheKey("https://example.com/a?utm=1"), "/a?utm=1");
  assert.equal(
    cacheKey("https://example.com/a?q=1", { dimensions: { theme: "dark", none: undefined } }),
    "/a?q=1;theme=dark",
  );
  assert.equal(
    cacheKey("https://example.com/a", { dimensions: { theme: "dark", host: "example.com" } }),
    "/a;host=example.com;theme=dark",
  );
});

test("a failed purge is kept until one succeeds, and /health warns with only its time", async () => {
  const store = new Map();
  const kv = mapKv(store);
  const status = async () => await (await healthResponse({ checks: [purgeCheck(kv)] })).json();
  assert.equal((await status()).status, "pass");
  await recordPurge(kv, "save draft secret-title", false);
  const warned = await status();
  assert.equal(warned.status, "warn");
  assert.doesNotMatch(warned.checks[0].detail, /secret-title/);
  await recordPurge(kv, "again", null);
  assert.equal((await status()).status, "warn");
  const Renderer = purgingRenderer(kv);
  assert.equal(await new Renderer().purgePages("write"), true);
  assert.equal((await status()).status, "pass");
  const limited = { success: false, errors: [{ code: 1134 }] };
  const answers = [limited, limited, { success: true }];
  const pauses = [];
  const pause = async (ms) => void pauses.push(ms);
  assert.equal(
    await purgeTags({ purge: async () => answers.shift() }, ["posts"], "w", () => {}, pause),
    true,
  );
  assert.deepEqual(pauses, [1000, 2000]);
  const refused = { purge: async () => ({ success: false, errors: [{ code: 1000 }] }) };
  assert.equal(await purgeTags(refused, ["posts"], "w", () => {}, pause), false);
  assert.equal(pauses.length, 2);

  // Purges asked close together go out as one request with every tag, and the next batch starts fresh.
  {
    const calls = [];
    const cache = {
      purge: async ({ tags }) => {
        calls.push(tags);
        return { success: true };
      },
    };
    const noPause = async () => {};
    const recorded = [];
    const record = async (purged, why) => void recorded.push([purged, why]);
    const first = purgeCoalesced(cache, ["post:a", "posts"], "delete a", record, noPause);
    const second = purgeCoalesced(cache, ["posts", "post:b"], "save b", record, noPause);
    assert.deepEqual(await Promise.all([first, second]), [true, true]);
    assert.deepEqual(calls, [["post:a", "posts", "post:b"]]);
    assert.deepEqual(recorded, [[true, "delete a; save b"]]);
    await purgeCoalesced(cache, ["posts"], "later", record, noPause);
    assert.equal(calls.length, 2);
    // One caller with more tags than a request takes: two requests, none over the limit.
    const many = Array.from({ length: 150 }, (_, i) => `post:${i}`);
    assert.equal(await purgeCoalesced(cache, many, "import", record, noPause), true);
    assert.deepEqual(
      calls.slice(2).map((tags) => tags.length),
      [100, 50],
    );
  }
});

// A private page is kept out of Web Analytics by no-transform, which also stops the edge compressing it: the Worker
// names the coding the reader takes (its own header, not the one Cloudflare rewrites) and keeps no-transform on an
// error page or a cookie's render, where the beacon would otherwise get in.
test("a WebSocket upgrade is not a page: privateRender returns it with its socket, a page it rebuilds as private", () => {
  const upgrade = Object.assign(new Response(null), { webSocket: {} });
  assert.equal(privateRender(upgrade), upgrade);
  const page = new Response("ok", { headers: { "Cache-Control": "public, max-age=0" } });
  assert.notEqual(privateRender(page), page);
  assert.equal(privateRender(page).headers.get("Cache-Control"), "private, no-store");
});

test("a private page keeps no-transform and is compressed for the coding its reader takes", () => {
  const page = (/** @type {Record<string, string>} */ extra = {}) =>
    new Response("<p>mine</p>", {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Length": "11",
        ...PRIVATE_PAGE_HEADERS,
        ...extra,
      },
    });
  const reader = (/** @type {string} */ accept, /** @type {string} */ client = accept) =>
    Object.assign(new Request("https://example.com/", { headers: { "Accept-Encoding": accept } }), {
      cf: { clientAcceptEncoding: client },
    });

  const br = compressUntransformed(page(), reader("gzip, br"));
  assert.equal(br.headers.get("Content-Encoding"), "br");
  assert.equal(br.headers.get("Content-Length"), null);
  assert.equal(br.headers.get("Vary"), "Accept-Encoding");
  assert.equal(
    compressUntransformed(page(), reader("br, gzip", "gzip")).headers.get("Content-Encoding"),
    "gzip",
  );
  assert.equal(
    compressUntransformed(page(), reader("br;q=0, gzip;q=0.5")).headers.get("Content-Encoding"),
    "gzip",
  );
  assert.equal(
    compressUntransformed(page(), reader("*;q=0.1")).headers.get("Content-Encoding"),
    "br",
  );
  const none = compressUntransformed(page(), reader("identity"));
  assert.equal(none.headers.get("Content-Encoding"), null);
  assert.equal(none.headers.get("Vary"), "Accept-Encoding");

  const shared = new Response("<p>all</p>", {
    headers: { "Content-Type": "text/html", ...publicPageHeaders() },
  });
  assert.equal(compressUntransformed(shared, reader("br")), shared);
  const image = new Response("x", {
    headers: { "Content-Type": "image/png", ...PRIVATE_PAGE_HEADERS },
  });
  assert.equal(compressUntransformed(image, reader("br")), image);

  const failed = settleCacheHeaders(
    new Response("boom", { status: 500, headers: PRIVATE_PAGE_HEADERS }),
  );
  assert.equal(failed.headers.get("Cache-Control"), "private, no-store, no-transform");
  const signedIn = new Request("https://example.com/", { headers: { Cookie: "session=x" } });
  assert.equal(
    settleCacheHeaders(page(), signedIn).headers.get("Cache-Control"),
    "private, no-store, no-transform",
  );
});

// Two stored copies of one page (the edge's servers each keep their own) must agree, or a conditional request that
// reaches the other copy answers 200 for a page the reader holds.
test("a shared page's ETag comes from its body, so every copy and render of it agrees", async () => {
  const render = (body, headers = publicPageHeaders()) => new Response(body, { headers });
  const first = await stampValidator(render("<p>a</p>"));
  const second = await stampValidator(render("<p>a</p>"));
  const changed = await stampValidator(render("<p>b</p>"));
  assert.match(first.headers.get("ETag"), /^W\/"[\w+/]{43}="$/);
  assert.equal(await first.text(), "<p>a</p>");
  assert.equal(first.headers.get("ETag"), second.headers.get("ETag"));
  assert.notEqual(first.headers.get("ETag"), changed.headers.get("ETag"));
  const settled = settleCacheHeaders(second);
  // Kept beside the ETag: the edge may drop the ETag, and a page with neither is downloaded again.
  assert.ok(settled.headers.get("Last-Modified"));
  const held = first.headers.get("ETag");
  assert.equal(
    forReader(settled, new Request("https://example.com/", { headers: { "If-None-Match": held } }))
      .status,
    304,
  );
  const withCookie = await stampValidator(
    render("x", { ...publicPageHeaders(), "Set-Cookie": "a=b" }),
  );
  const priv = await stampValidator(render("x", { "Cache-Control": "private, no-store" }));
  const own = await stampValidator(render("x", { ...publicPageHeaders(), ETag: '"mine"' }));
  assert.equal(withCookie.headers.has("ETag"), false);
  assert.equal(priv.headers.has("ETag"), false);
  assert.equal(own.headers.get("ETag"), '"mine"');
});

// Cloudflare's Web Analytics and Search for Agents rewrite HTML at the edge and drop its ETag; no-transform stops both.
test("an HTML page leaves with no-transform, and nothing else is touched", async () => {
  const { untransformedPage } = await import("../edge-cache.mjs");
  const page = new Response("<p>", {
    headers: { "Content-Type": "text/html; charset=utf-8", ETag: 'W/"a"', ...publicPageHeaders() },
  });
  const out = untransformedPage(page);
  assert.equal(out.headers.get("Cache-Control"), "public, max-age=0, no-transform");
  assert.equal(out.headers.get("ETag"), 'W/"a"');
  assert.equal(await out.text(), "<p>");
  const marked = new Response("<p>", {
    headers: { "Content-Type": "text/html", ...PRIVATE_PAGE_HEADERS },
  });
  assert.equal(untransformedPage(marked), marked);
  const feed = new Response("<rss/>", {
    headers: { "Content-Type": "application/xml", ...publicPageHeaders() },
  });
  assert.equal(untransformedPage(feed), feed);
  const bare = new Response("<p>", { headers: { "Content-Type": "text/html" } });
  assert.equal(untransformedPage(bare), bare);
});

test("a purge of one tag that succeeds does not clear another tag's failure", async () => {
  const store = new Map();
  const kv = mapKv(store);
  const record = (/** @type {boolean} */ purged, /** @type {string[]} */ tags) =>
    recordPurge(kv, "write", purged, console.error, tags);
  const held = () => JSON.parse(store.get("purge:failed") ?? "null")?.tags;
  await record(false, ["post:a"]);
  await record(false, ["post:b"]);
  await record(true, ["post:c"]);
  assert.deepEqual(held(), ["post:a", "post:b"]);
  await record(true, ["post:a"]);
  assert.deepEqual(held(), ["post:b"]);
  await record(true, ["post:b"]);
  assert.equal(store.size, 0);

  const Renderer = purgingRenderer(kv);
  await record(false, ["post:a"]);
  await new Renderer().purgePages("write", ["post:z"]);
  assert.deepEqual(held(), ["post:a"]);

  // A batch that fails at its second request keeps only the tags of that one and after.
  const answers = [{ success: true }, { success: false }];
  const many = Array.from({ length: 150 }, (_, i) => `post:${i}`);
  await purgeCoalesced(
    { purge: async () => answers.shift() ?? { success: false } },
    many,
    "import",
    (purged, _why, tags) => record(/** @type {boolean} */ (purged), tags),
    async () => {},
  );
  assert.deepEqual(held(), ["post:a", ...many.slice(100)]);
});
