import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import { newsletter } from "../newsletter.mjs";
import { drizzleSubscriberStore, unsubscribeFlow } from "../newsletter-drizzle.mjs";

const subscribers = sqliteTable("subscribers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  email: text("email").notNull().unique(),
  unsubscribeToken: text("unsubscribe_token").unique(),
  unsubscribedAt: text("unsubscribed_at"),
  confirmedAt: text("confirmed_at"),
  consentedAt: text("consented_at"),
  confirmSentAt: text("confirm_sent_at"),
});

function setup(options) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`CREATE TABLE subscribers (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE,
    unsubscribe_token TEXT UNIQUE, unsubscribed_at TEXT, confirmed_at TEXT, consented_at TEXT, confirm_sent_at TEXT)`);
  // Drizzle's sqlite-proxy driver over node:sqlite: each statement answers its rows as arrays.
  const db = drizzle(async (sql, params, method) => {
    const statement = sqlite.prepare(sql);
    statement.setReturnArrays(true);
    if (method === "run") return (statement.run(...params), { rows: [] });
    const rows = statement.all(...params);
    return { rows: method === "get" ? (rows[0] ?? []) : rows };
  });
  const store = drizzleSubscriberStore(db, subscribers, options);
  const mailed = [];
  const list = newsletter({
    store,
    keys: ["00".repeat(32)],
    origin: "https://example.com",
    send: async (mail) => (mailed.push(mail), true),
  });
  return { sqlite, db, store, list, mailed, flow: unsubscribeFlow(db, subscribers, store) };
}

const row = (sqlite) => sqlite.prepare("SELECT * FROM subscribers").get();

test("a signup is pending until the mailed link is confirmed, which sets both confirmation columns", async () => {
  const { sqlite, list, mailed } = setup();
  const now = new Date("2026-01-01T00:00:00Z");
  assert.equal(await list.request("a@example.com", now), "sent");
  assert.equal(row(sqlite).confirmed_at, null);
  const token = new URL(mailed[0].url).searchParams.get("token");
  assert.equal((await list.check(token, now)).status, "confirm");
  assert.equal((await list.confirm(token, now)).status, "done");
  assert.equal(row(sqlite).confirmed_at, now.toISOString());
  assert.equal(row(sqlite).consented_at, now.toISOString());
  assert.equal((await list.confirm(token, now)).status, "done");
});

test("a site with one confirmation column sets only it", async () => {
  const { sqlite, list, mailed } = setup({ confirmed: ["consentedAt"] });
  const now = new Date("2026-01-01T00:00:00Z");
  await list.request("a@example.com", now);
  await list.confirm(new URL(mailed[0].url).searchParams.get("token"), now);
  assert.equal(row(sqlite).confirmed_at, null);
  assert.equal(row(sqlite).consented_at, now.toISOString());
  assert.equal(await list.request("a@example.com", now), "sent");
});

test("the unsubscribe page reads first, then the POST unsubscribes and repeating changes nothing more", async () => {
  const { sqlite, list, flow } = setup();
  const now = new Date("2026-01-01T00:00:00Z");
  await list.request("a@example.com", now);
  const token = row(sqlite).unsubscribe_token;
  assert.deepEqual(await flow.check(token), { status: "confirm", email: "a@example.com", token });
  assert.equal(row(sqlite).unsubscribed_at, null);
  assert.deepEqual(await flow.unsubscribe(token, now), { status: "done", email: "a@example.com" });
  assert.equal(row(sqlite).unsubscribed_at, now.toISOString());
  assert.equal((await flow.unsubscribe(token, new Date("2027-01-01"))).status, "already");
  assert.equal(row(sqlite).unsubscribed_at, now.toISOString());
  assert.equal((await flow.check("nope")).status, "invalid");
  assert.equal((await flow.check(null)).status, "invalid");
});

test("the subpath a site imports is exported", async () => {
  const pkg = await import("../package.json", { with: { type: "json" } });
  assert.deepEqual(pkg.default.exports["./newsletter-drizzle"], {
    types: "./dist/newsletter-drizzle.d.mts",
    default: "./newsletter-drizzle.mjs",
  });
});
