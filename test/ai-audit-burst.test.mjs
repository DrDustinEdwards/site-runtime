import assert from "node:assert/strict";
import { test } from "node:test";

import { burst } from "../bin/ai-audit-tools.mjs";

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
