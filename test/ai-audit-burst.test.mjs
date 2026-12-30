import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";

import { grantProxy } from "../bin/ai-audit-conformance.mjs";
import { burst } from "../bin/ai-audit-tools.mjs";
import { rebased } from "../bin/ai-audit-wire.mjs";

/** A limiter of 300 per calendar minute, with a clock that turns over after `before` requests. */
async function audit(t, before) {
  let sent = 0;
  let now = 59_000;
  const windows = new Map();
  t.mock.method(Date, "now", () => now);
  const findings = [];
  await burst(
    {
      get: async () => {
        if (sent++ === before) now = 60_000;
        const minute = Math.floor(now / 60_000);
        windows.set(minute, (windows.get(minute) ?? 0) + 1);
        const status = windows.get(minute) > 300 ? 429 : 200;
        return { res: new Response(null, { status, headers: { "retry-after": "1" } }) };
      },
      report: (...finding) => findings.push(finding),
    },
    "https://mcp.example.com/mcp",
    "grant",
  );
  return { sent, findings };
}

test("a burst split between two minutes is sent again, not reported", async (t) => {
  assert.deepEqual(await audit(t, 29), { sent: 610, findings: [] });
});

test("a burst inside one minute is sent once", async (t) => {
  assert.deepEqual(await audit(t, 1000), { sent: 305, findings: [] });
});

test("--from takes a URL on the origin itself, never a longer host that starts with it", () => {
  const move = (/** @type {string} */ url) =>
    rebased(url, "https://example.com", "https://preview.test");
  assert.equal(move("https://example.com/mcp"), "https://preview.test/mcp");
  assert.equal(move("https://example.com"), "https://preview.test");
  assert.equal(move("https://example.com.evil.test/mcp"), "https://example.com.evil.test/mcp");
});

test("the conformance proxy sends the grant to /mcp alone", async () => {
  /** @type {string[]} */
  const seen = [];
  const upstream = createServer((req, res) => {
    seen.push(String(req.headers.authorization));
    res.end("ok");
  });
  await new Promise((resolve) => upstream.listen(0, "127.0.0.1", () => resolve(undefined)));
  const { port } = /** @type {import("node:net").AddressInfo} */ (upstream.address());
  const proxy = await grantProxy(`http://127.0.0.1:${port}/mcp`, "grant");
  try {
    assert.equal((await fetch(new URL("/other", proxy.url))).status, 404);
    assert.equal((await fetch(proxy.url)).status, 200);
    assert.deepEqual(seen, ["Bearer grant"]);
  } finally {
    proxy.close();
    upstream.close();
  }
});
