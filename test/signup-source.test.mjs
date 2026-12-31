import assert from "node:assert/strict";
import { test } from "node:test";

import { signupVia } from "../signup-source.mjs";

const via = signupVia({ zapier: "Zapier", slack: "Slack" }, "from");
const get = (path, init) => new Request(`https://example.com${path}`, init);
const page = () => new Response("page", { headers: { "Cache-Control": "public, max-age=60" } });

test("a page read naming a listed source sets its cookie on an uncached answer", async () => {
  const response = via.remember(get("/?via=zapier"), page());
  assert.match(response.headers.get("Set-Cookie") ?? "", /^__Host-from=zapier; .*Max-Age=2592000/);
  assert.match(response.headers.get("Cache-Control") ?? "", /no-store.*no-transform/);
  assert.equal(await response.text(), "page");
});

test("nothing is set for an unlisted source, a write, or a browser that holds one", () => {
  for (const request of [
    get("/"),
    get("/?via=toString"),
    get("/?via=zapier", { method: "POST" }),
    get("/?via=zapier", { headers: { Cookie: "__Host-from=slack" } }),
  ]) {
    const response = page();
    assert.equal(via.remember(request, response), response);
  }
});

test("only a __Host- cookie holding a listed source is read", () => {
  const held = (cookie) => via.held(get("/", { headers: { Cookie: cookie } }));
  assert.equal(held("__Host-from=slack"), "slack");
  assert.equal(held("from=slack"), null);
  assert.equal(held("__Secure-from=slack"), null);
  assert.equal(held("__Host-from=nope"), null);
  assert.equal(via.named(URL.parse("https://example.com/?via=slack")), "slack");
  assert.equal(via.named(null), null);
});
