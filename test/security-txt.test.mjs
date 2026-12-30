import assert from "node:assert/strict";
import { test } from "node:test";

import { checkSecurityTxt } from "../check.mjs";
import { securityTxt } from "../security-txt.mjs";

test("the RFC 9116 fields, an address made a mailto: URI, and no Expires is refused", () => {
  assert.equal(
    securityTxt({
      origin: "https://example.com/",
      contact: "security@example.com",
      expires: "2027-09-28T00:00:00.000Z",
      policy: "https://example.com/security",
    }),
    "Contact: mailto:security@example.com\nExpires: 2027-09-28T00:00:00Z\nPolicy: https://example.com/security\nPreferred-Languages: en\nCanonical: https://example.com/.well-known/security.txt\n",
  );
  assert.throws(() =>
    securityTxt({
      origin: "https://example.com",
      contact: "https://example.com/report",
      expires: "",
    }),
  );
});

test("an empty field does not take the next line as its value", () => {
  const url = "https://example.com/.well-known/security.txt";
  const failed = checkSecurityTxt({
    url,
    status: 200,
    headers: new Headers({ "Content-Type": "text/plain; charset=utf-8" }),
    body: `Contact:\nExpires: 2027-06-01T00:00:00Z\nCanonical: ${url}\n`,
    now: Date.parse("2026-10-31T00:00:00Z"),
  }).filter((r) => !r.pass && !r.notice);
  assert.deepEqual(
    failed.map((r) => r.name),
    ["security.txt has a Contact"],
  );
});
