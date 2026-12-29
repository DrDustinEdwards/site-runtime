import assert from "node:assert/strict";
import { test } from "node:test";

import { descendants, parseTree, placeImages } from "../bin/images-layout.mjs";

const vp = { width: 1440, height: 900, dpr: 1 };

/** The estimated widths of a page's <img> elements. */
function imgWidths(body) {
  const root = parseTree(`<html><body><main>${body}</main></body></html>`);
  const { boxes } = placeImages(root, vp, () => undefined);
  return descendants(root)
    .filter((el) => el.tag === "img")
    .map((el) => boxes.get(el)?.width);
}

const icon = '<svg width="16" height="16"></svg>';
const feature = (inner) => `<div class="feature"><h2>Title</h2>${inner}</div>`;

test("alike blocks that hold only icons do not narrow the picture in a later one", () => {
  const widths = imgWidths(
    feature(icon) + feature(icon) + feature('<img src="/a.webp" width="1280" height="800">'),
  );
  assert.ok(widths[0] >= 600, `shown ${widths[0]} px`);
});

test("a card grid stops at the first alike block that holds a wide picture", () => {
  const widths = imgWidths(
    feature('<img src="/a.webp" width="200" height="200">') +
      feature('<img src="/b.webp" width="200" height="200">') +
      feature('<img src="/c.webp" width="1280" height="800">'),
  );
  assert.equal(widths[0], 200);
  assert.ok(widths[2] >= 600, `shown ${widths[2]} px`);
});
