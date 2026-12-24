import assert from "node:assert/strict";
import { test } from "node:test";
import { pagedPdf, withBase } from "../print-pdf.mjs";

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

test("pagedPdf opens the page at the site's own address and answers only that request with the markup", async () => {
  const calls = [];
  const request = (url, navigation) => ({
    url: () => url,
    isNavigationRequest: () => navigation,
    respond: async (response) => calls.push(["respond", url, response]),
    continue: async () => calls.push(["continue", url]),
  });
  let onRequest;
  const page = {
    setRequestInterception: async (on) => calls.push(["intercept", on]),
    on: (event, handler) => {
      assert.equal(event, "request");
      onRequest = handler;
    },
    goto: async (url, options) => {
      calls.push(["goto", url, options.waitUntil]);
      await onRequest(request(url, true));
      await onRequest(request("https://example.com/pagedjs/p.js", false));
      await onRequest(request(url, true));
    },
    evaluate: async () => {},
    waitForFunction: async () => {},
    pdf: async () => new TextEncoder().encode(`%PDF-${" ".repeat(1024)}`),
  };
  const puppeteer = { launch: async () => ({ newPage: async () => page, close: async () => {} }) };
  await pagedPdf(puppeteer, {}, "<html><head></head><body>x</body></html>", {
    origin: "https://example.com/some/path",
  });
  assert.deepEqual(
    calls.map(([name, value]) => [name, value]),
    [
      ["intercept", true],
      ["goto", "https://example.com/"],
      ["respond", "https://example.com/"],
      ["continue", "https://example.com/pagedjs/p.js"],
      // Only the first navigation is the page: a later one goes to the site.
      ["continue", "https://example.com/"],
    ],
  );
  assert.equal(calls[1][2], "networkidle0");
  const { contentType, body } = calls[2][2];
  assert.equal(contentType, "text/html; charset=utf-8");
  assert.equal(body, withBase("<html><head></head><body>x</body></html>", "https://example.com"));
});
