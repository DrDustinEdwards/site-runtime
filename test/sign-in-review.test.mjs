import assert from "node:assert/strict";
import { test } from "node:test";

import { REVIEW_MAX_DAYS, reviewCodeFor, reviewSignIn } from "../sign-in-review.mjs";
import { cookieHeader as cookieOf, realSignIn } from "./sign-in-auth.mjs";

const NOW = Date.parse("2026-12-04T12:00:00Z");
const open = {
  REVIEW_SIGN_IN_EMAIL: "Review@Example.com",
  REVIEW_SIGN_IN_CODE: "482915",
  REVIEW_SIGN_IN_UNTIL: "2026-12-20",
};

/** Runs `fn` with console.warn captured, so a refusal's line can be checked. */
function warnings(fn) {
  const lines = [];
  const warn = console.warn;
  console.warn = (line) => void lines.push(JSON.parse(line));
  try {
    return { value: fn(), lines };
  } finally {
    console.warn = warn;
  }
}

test("the reviewer address and code while the window is open, the address compared without case", () => {
  assert.deepEqual(reviewSignIn(open, NOW), { email: "review@example.com", code: "482915" });
  assert.equal(reviewSignIn({}, NOW), null, "off when nothing is set");
});

test("a set but unusable value turns it off with a line naming the reason, never the address or code", () => {
  const cases = [
    [{ ...open, REVIEW_SIGN_IN_CODE: "" }, "incomplete"],
    [{ ...open, REVIEW_SIGN_IN_EMAIL: "review" }, "bad_email"],
    [{ ...open, REVIEW_SIGN_IN_CODE: "48291" }, "weak_code"],
    [{ ...open, REVIEW_SIGN_IN_CODE: "777777" }, "weak_code"],
    [{ ...open, REVIEW_SIGN_IN_CODE: "123456" }, "weak_code"],
    [{ ...open, REVIEW_SIGN_IN_CODE: "098765" }, "weak_code"],
    [{ ...open, REVIEW_SIGN_IN_UNTIL: "12/20/2026" }, "bad_date"],
    [{ ...open, REVIEW_SIGN_IN_UNTIL: "2026-13-40" }, "bad_date"],
    [{ ...open, REVIEW_SIGN_IN_UNTIL: "2027-06-01" }, "too_long"],
  ];
  for (const [env, reason] of cases) {
    const { value, lines } = warnings(() => reviewSignIn(env, NOW));
    assert.equal(value, null, reason);
    assert.deepEqual(lines, [{ event: "review_sign_in_off", reason }], reason);
    assert.ok(!JSON.stringify(lines).includes("482915"));
  }
});

test("the window runs through the end of its last day (UTC) and closes quietly", () => {
  const lastMinute = Date.parse("2026-12-20T23:59:00Z");
  assert.ok(reviewSignIn(open, lastMinute));
  const { value, lines } = warnings(() => reviewSignIn(open, Date.parse("2026-12-21T00:00:00Z")));
  assert.equal(value, null);
  assert.deepEqual(lines, [], "a closed window is the normal end, not a fault");
  const day = (n) => new Date(NOW + n * 86_400_000).toISOString().slice(0, 10);
  assert.ok(reviewSignIn({ ...open, REVIEW_SIGN_IN_UNTIL: day(REVIEW_MAX_DAYS - 1) }, NOW));
  const { value: over } = warnings(() =>
    reviewSignIn({ ...open, REVIEW_SIGN_IN_UNTIL: day(REVIEW_MAX_DAYS) }, NOW),
  );
  assert.equal(over, null, "no further ahead than REVIEW_MAX_DAYS");
});

test("only the reviewer address's sign-in code is fixed", () => {
  const env = {
    ...open,
    REVIEW_SIGN_IN_UNTIL: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
  };
  assert.equal(reviewCodeFor(env, " REVIEW@example.com"), "482915");
  assert.equal(reviewCodeFor(env, "someone@example.com"), undefined);
  assert.equal(reviewCodeFor(env, "review@example.com", "email-verification"), undefined);
  assert.equal(reviewCodeFor({}, "review@example.com"), undefined);
});

test("PLANT: on the real Better Auth the reviewer signs in with the fixed code, unmailed, in the asking browser only", async () => {
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const { mails, mem, post } = await realSignIn(
    {
      REVIEW_SIGN_IN_EMAIL: "review@example.com",
      REVIEW_SIGN_IN_CODE: "482915",
      REVIEW_SIGN_IN_UNTIL: tomorrow,
    },
    { appCode: true },
  );
  const lines = [];
  const log = console.log;
  console.log = (line) => void lines.push(line);
  let asked;
  try {
    asked = await post("/sign-in/magic-link", { email: "Review@Example.com", callbackURL: "/" });
  } finally {
    console.log = log;
  }
  assert.equal(asked.status, 200);
  assert.equal(mails.length, 0, "nothing is mailed to the reviewer address");
  assert.ok(lines.some((l) => l.includes("review_sign_in_code_issued")));
  assert.ok(!lines.join("\n").includes("482915"), "the code is never logged");
  assert.ok(
    !mem.verification.some((row) => String(row.value).startsWith("482915")),
    "stored hashed",
  );

  const other = await post("/sign-in/email-otp", { email: "review@example.com", otp: "482915" });
  assert.equal((await other.json()).code, "CODE_OTHER_BROWSER", "another browser is refused");
  const wrong = await post(
    "/sign-in/email-otp",
    { email: "review@example.com", otp: "111222" },
    cookieOf(asked),
  );
  assert.equal(wrong.status, 400, "a wrong code is wrong");
  const signedIn = await post(
    "/sign-in/email-otp",
    { email: "review@example.com", otp: "482915" },
    cookieOf(asked),
  );
  assert.equal(signedIn.status, 200);
  assert.deepEqual(
    mem.user.map((u) => u.email),
    ["review@example.com"],
  );

  // Anyone else is mailed a random code, and the fixed one does not sign them in.
  const someone = await post("/sign-in/magic-link", { email: "a@example.com", callbackURL: "/" });
  assert.equal(mails.length, 1);
  assert.notEqual(mails[0].code, "482915");
  const refused = await post(
    "/sign-in/email-otp",
    { email: "a@example.com", otp: "482915" },
    cookieOf(someone),
  );
  assert.equal(refused.status, 400);

  // The phone app's code request: the same fixed code, unmailed.
  const app = await post("/email-otp/send-verification-otp", {
    email: "review@example.com",
    type: "sign-in",
  });
  assert.equal(app.status, 200);
  assert.equal(mails.length, 1);
  assert.equal(
    (
      await post(
        "/sign-in/email-otp",
        { email: "review@example.com", otp: "482915" },
        cookieOf(app),
      )
    ).status,
    200,
  );
});

test("PLANT: after the window closes the reviewer address is mailed a random code like anyone", async () => {
  const { mails, post } = await realSignIn({
    REVIEW_SIGN_IN_EMAIL: "review@example.com",
    REVIEW_SIGN_IN_CODE: "482915",
    REVIEW_SIGN_IN_UNTIL: "2020-01-01",
  });
  const res = await post("/sign-in/magic-link", { email: "review@example.com", callbackURL: "/" });
  assert.equal(res.status, 200);
  assert.equal(mails.length, 1);
  assert.notEqual(mails[0].code, "482915");
});
