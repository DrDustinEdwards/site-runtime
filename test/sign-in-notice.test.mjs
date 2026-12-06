import assert from "node:assert/strict";
import { test } from "node:test";
import { SECURITY_NOTICE_KINDS, noticeDetail } from "../sign-in-notice.mjs";

test("noticeDetail words every kind, and names a kind it does not know instead of failing on a destructure", () => {
  for (const kind of SECURITY_NOTICE_KINDS) {
    const detail = noticeDetail(kind, { siteName: "Example" });
    assert.ok(detail.title, kind);
  }
  assert.throws(
    () => noticeDetail(/** @type {any} */ ("nope"), { siteName: "Example" }),
    /not a security notice kind: nope/,
  );
  assert.throws(
    () => noticeDetail(/** @type {any} */ ("toString"), { siteName: "Example" }),
    /not a security notice kind: toString/,
  );
});
