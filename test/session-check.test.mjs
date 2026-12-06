import assert from "node:assert/strict";
import test from "node:test";

import { directSessionReads } from "../session-check.mjs";

test("directSessionReads flags a getSession call written by hand and passes sessionLookup and comments", () => {
  const source = [
    "const ok = await auth.api.getSession(sessionLookup(request));", // 1
    "const bad = await (await getAuth(env)).api.getSession({ headers: request.headers, request });", // 2
    "// auth.api.getSession({ headers }) in a comment", // 3
    'fetch("https://example.com/x"); const also = await auth.api', // 4
    "  .getSession({", // 5
    "    headers,", // 6
    "  });", // 7
    "/* api.getSession({ headers }) */ const client = await authClient.getSession();", // 8
    'const run_worker_first = ["/*"];', // 9
    "await auth.api.getSession({ headers });", // 10
    "/** a later doc block */", // 11
  ].join("\n");
  assert.deepEqual(directSessionReads(source), [2, 4, 10]);
});

test("directSessionReads also flags the bracket and optional-chain spellings", () => {
  const source = [
    'await auth.api["getSession"]({ headers });', // 1
    "await auth?.api?.getSession({ headers });", // 2
    'await auth.api["getSession"](sessionLookup(request));', // 3
  ].join("\n");
  assert.deepEqual(directSessionReads(source), [1, 2]);
});

test("the check passes its own source: a quote inside its regex does not hide a comment from it", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../session-check.mjs", import.meta.url), "utf8");
  assert.deepEqual(directSessionReads(source), []);
});
