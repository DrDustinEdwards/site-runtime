import assert from "node:assert/strict";
import { test } from "node:test";

import { readChecks } from "../bin/ai-audit-conformance.mjs";

const LOG = "sep-2575-server-no-log-without-loglevel";

test("a diagnostic-tool check that saw no frame in the suite's read window is left out, not failed", () => {
  const run = readChecks(
    [
      { id: "a", status: "SUCCESS" },
      {
        id: LOG,
        status: "FAILURE",
        errorMessage: "Logging target endpoint context dropped or failed to yield frame structures",
      },
    ],
    "",
    null,
  );
  assert.deepEqual(run.count, { passed: 1, total: 1 });
  assert.deepEqual(run.skipped, [LOG]);
  assert.deepEqual(run.failed, []);
});

test("the same check fails when the server did send a log message", () => {
  const run = readChecks(
    [
      { id: "a", status: "SUCCESS" },
      {
        id: LOG,
        status: "FAILURE",
        errorMessage:
          "Server dispatched a notifications/message payload chunk even though the client request did not authorize a log level context descriptor",
      },
    ],
    "",
    null,
  );
  assert.deepEqual(run.count, { passed: 1, total: 2 });
  assert.deepEqual(run.failed, [LOG]);
});

test("the no-frame message on any other check is still a failure", () => {
  const run = readChecks(
    [{ id: "other", status: "FAILURE", errorMessage: "dropped or failed to yield" }],
    "",
    null,
  );
  assert.deepEqual(run.failed, ["other"]);
});
