// The link pages' loaders and actions every list shares: reads change nothing, the POST changes, the token comes from the query or the form.
import assert from "node:assert/strict";
import test from "node:test";

import { newsletterPages } from "../newsletter.mjs";

function pages() {
  const calls = [];
  const list = {
    check: async (token) => {
      calls.push(["check", token]);
      return token === "good"
        ? { status: "confirm", email: "a@example.com" }
        : { status: "invalid" };
    },
    confirm: async (token) => {
      calls.push(["confirm", token]);
      return { status: "done", email: "a@example.com" };
    },
  };
  const flow = {
    check: async (token) => {
      calls.push(["unsubscribe check", token]);
      return { status: "confirm", email: "a@example.com", token };
    },
    unsubscribe: async (token) => {
      calls.push(["unsubscribe", token]);
      return { status: "done", email: "a@example.com" };
    },
  };
  return {
    calls,
    ...newsletterPages({ list: () => list, unsubscribing: () => flow, formBytes: 1024 }),
  };
}

const post = (url, token) =>
  new Request(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: token ? `token=${token}` : "",
  });

test("the confirm page reads on GET and hands its token to the button only for a live link", async () => {
  const { confirmLoader, calls } = pages();
  assert.deepEqual(
    await confirmLoader({}, new Request("https://x.test/subscribe/confirm?token=good")),
    {
      status: "confirm",
      email: "a@example.com",
      token: "good",
    },
  );
  assert.deepEqual(
    await confirmLoader({}, new Request("https://x.test/subscribe/confirm?token=bad")),
    {
      status: "invalid",
    },
  );
  assert.deepEqual(calls, [
    ["check", "good"],
    ["check", "bad"],
  ]);
});

test("the confirm button's POST takes the token from the form and nothing from the query", async () => {
  const { confirmAction, calls } = pages();
  await confirmAction({}, post("https://x.test/subscribe/confirm?token=query", "form"));
  await confirmAction({}, post("https://x.test/subscribe/confirm", ""));
  assert.deepEqual(calls, [
    ["confirm", "form"],
    ["confirm", null],
  ]);
});

test("unsubscribe reads on GET; its POST takes a one-click query token first, then the form's", async () => {
  const { unsubscribeLoader, unsubscribeAction, calls } = pages();
  await unsubscribeLoader({}, new Request("https://x.test/unsubscribe?token=abc"));
  await unsubscribeAction({}, post("https://x.test/unsubscribe?token=one-click", "form"));
  await unsubscribeAction({}, post("https://x.test/unsubscribe", "form"));
  assert.deepEqual(calls, [
    ["unsubscribe check", "abc"],
    ["unsubscribe", "one-click"],
    ["unsubscribe", "form"],
  ]);
});
