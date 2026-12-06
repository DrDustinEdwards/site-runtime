import assert from "node:assert/strict";
import { test } from "node:test";
import { withBase } from "../print-pdf.mjs";

test("withBase puts the <base> in a <head> with or without attributes, and refuses a non-https origin", () => {
  const base = '<base href="https://example.com/" />';
  assert.equal(
    withBase("<html><head><title>x</title></head></html>", "https://example.com"),
    `<html><head>\n${base}<title>x</title></head></html>`,
  );
  assert.equal(
    withBase('<html><HEAD lang="en"><title>x</title></HEAD></html>', "https://example.com/path"),
    `<html><HEAD lang="en">\n${base}<title>x</title></HEAD></html>`,
  );
  assert.throws(() => withBase("<head></head>", "http://example.com"), /must be https/);
});
