import assert from "node:assert/strict";
import { test } from "node:test";
import { SQLiteSyncDialect, sqliteTable, text } from "drizzle-orm/sqlite-core";
import {
  runBatch,
  chunked,
  decodeCursor,
  encodeCursor,
  escapeLike,
  inList,
  isUniqueViolation,
  likeContains,
  rowsPerInsert,
} from "../d1.mjs";
import { signInHref } from "../sign-in-path.mjs";

test("chunked keeps D1 under 100 bound parameters", () => {
  assert.deepEqual(chunked([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(
    chunked(Array.from({ length: 200 }, (_, i) => i)).map((part) => part.length),
    [90, 90, 20],
  );
  assert.equal(rowsPerInsert(7), 14);
  // A row wider than the limit fits in no insert, so it is refused rather than sent one at a time to fail in D1.
  assert.throws(() => rowsPerInsert(101), /bound parameters/);
});

test("likeContains matches %, _ and \\ as typed", () => {
  assert.equal(escapeLike("50%_a\\b"), "50\\%\\_a\\\\b");
  const t = sqliteTable("t", { name: text("name") });
  const q = new SQLiteSyncDialect().sqlToQuery(likeContains(t.name, "a_b%"));
  assert.equal(q.sql, `"t"."name" LIKE ? ESCAPE '\\'`);
  assert.deepEqual(q.params, ["%a\\_b\\%%"]);
});

test("inList binds any number of values as one parameter", () => {
  const t = sqliteTable("t", { id: text("id") });
  const ids = Array.from({ length: 500 }, (_, i) => `id${i}`);
  const q = new SQLiteSyncDialect().sqlToQuery(inList(t.id, ids));
  assert.equal(q.sql, `"t"."id" IN (SELECT value FROM json_each(?))`);
  assert.deepEqual(q.params, [JSON.stringify(ids)]);
});

test("a cursor keeps its id, so rows of one millisecond are not skipped; a bad one is the first page", () => {
  assert.deepEqual(decodeCursor(encodeCursor(1731300000123, "ab.c_d")), {
    at: 1731300000123,
    id: "ab.c_d",
  });
  assert.equal(decodeCursor("1731300000123"), null);
  assert.equal(decodeCursor("x.y"), null);
  assert.equal(decodeCursor(null), null);
});

test("isUniqueViolation reads D1's message on the error or its cause, and nothing else", () => {
  const d1 = new Error("D1_ERROR: UNIQUE constraint failed: user.email: SQLITE_CONSTRAINT");
  assert.equal(isUniqueViolation(d1), true);
  assert.equal(isUniqueViolation(new Error("Failed query", { cause: d1 })), true);
  assert.equal(isUniqueViolation(new Error("FOREIGN KEY constraint failed")), false);
  assert.equal(isUniqueViolation("UNIQUE constraint failed"), false);
});

test("signInHref names the sign-in page and the page to come back to", () => {
  assert.equal(signInHref(), "/login");
  assert.equal(signInHref("/my/abstracts?page=2"), "/login?next=%2Fmy%2Fabstracts%3Fpage%3D2");
});

test("runBatch hands the list to one batch, and an empty list to none", async () => {
  const calls = [];
  const db = { batch: async (statements) => calls.push(statements) };
  await runBatch(db, []);
  await runBatch(db, ["a", "b"]);
  assert.deepEqual(calls, [["a", "b"]]);
});
