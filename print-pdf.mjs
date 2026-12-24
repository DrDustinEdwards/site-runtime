/**
 * HTML to PDF with Browser Rendering.
 *
 * - quickPdf: the REST quick action, for a page that is ready on load (the CV).
 * - pagedPdf: a full browser through @cloudflare/puppeteer (the site's own dependency), for a page laid out by Paged.js
 *   after load (the book): it opens the page at the site's own address, then waits for the fonts and Paged.js's
 *   completion mark before printing.
 * Both check that what came back is a PDF, so a 200 that is not one never replaces one that is.
 */

import { escapeHtml } from "./html.mjs";
import { withTimeout } from "./time.mjs";

/** The attribute Paged.js's `after` hook sets on <html> when it has laid out every page. */
export const PAGED_DONE_ATTRIBUTE = "data-pagedjs-done";

/**
 * Paged.js 0.4.3's page frame, exactly as the polyfill assigns it to a <template>'s innerHTML for every page. The one
 * markup string the book's Trusted Types policy lets through; another Paged.js version may write another, so a site
 * that ships the polyfill checks its copy still contains this text.
 */
export const PAGED_JS_PAGE_TEMPLATE =
  '\n<div class="pagedjs_page">\n\t<div class="pagedjs_sheet">\n\t\t<div class="pagedjs_bleed pagedjs_bleed-top">\n\t\t\t<div class="pagedjs_marks-crop"></div>\n\t\t\t<div class="pagedjs_marks-middle">\n\t\t\t\t<div class="pagedjs_marks-cross"></div>\n\t\t\t</div>\n\t\t\t<div class="pagedjs_marks-crop"></div>\n\t\t</div>\n\t\t<div class="pagedjs_bleed pagedjs_bleed-bottom">\n\t\t\t<div class="pagedjs_marks-crop"></div>\n\t\t\t<div class="pagedjs_marks-middle">\n\t\t\t\t<div class="pagedjs_marks-cross"></div>\n\t\t\t</div>\t\t<div class="pagedjs_marks-crop"></div>\n\t\t</div>\n\t\t<div class="pagedjs_bleed pagedjs_bleed-left">\n\t\t\t<div class="pagedjs_marks-crop"></div>\n\t\t\t<div class="pagedjs_marks-middle">\n\t\t\t\t<div class="pagedjs_marks-cross"></div>\n\t\t\t</div>\t\t<div class="pagedjs_marks-crop"></div>\n\t\t</div>\n\t\t<div class="pagedjs_bleed pagedjs_bleed-right">\n\t\t\t<div class="pagedjs_marks-crop"></div>\n\t\t\t<div class="pagedjs_marks-middle">\n\t\t\t\t<div class="pagedjs_marks-cross"></div>\n\t\t\t</div>\n\t\t\t<div class="pagedjs_marks-crop"></div>\n\t\t</div>\n\t\t<div class="pagedjs_pagebox">\n\t\t\t<div class="pagedjs_margin-top-left-corner-holder">\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-top-left-corner"><div class="pagedjs_margin-content"></div></div>\n\t\t\t</div>\n\t\t\t<div class="pagedjs_margin-top">\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-top-left"><div class="pagedjs_margin-content"></div></div>\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-top-center"><div class="pagedjs_margin-content"></div></div>\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-top-right"><div class="pagedjs_margin-content"></div></div>\n\t\t\t</div>\n\t\t\t<div class="pagedjs_margin-top-right-corner-holder">\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-top-right-corner"><div class="pagedjs_margin-content"></div></div>\n\t\t\t</div>\n\t\t\t<div class="pagedjs_margin-right">\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-right-top"><div class="pagedjs_margin-content"></div></div>\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-right-middle"><div class="pagedjs_margin-content"></div></div>\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-right-bottom"><div class="pagedjs_margin-content"></div></div>\n\t\t\t</div>\n\t\t\t<div class="pagedjs_margin-left">\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-left-top"><div class="pagedjs_margin-content"></div></div>\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-left-middle"><div class="pagedjs_margin-content"></div></div>\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-left-bottom"><div class="pagedjs_margin-content"></div></div>\n\t\t\t</div>\n\t\t\t<div class="pagedjs_margin-bottom-left-corner-holder">\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-bottom-left-corner"><div class="pagedjs_margin-content"></div></div>\n\t\t\t</div>\n\t\t\t<div class="pagedjs_margin-bottom">\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-bottom-left"><div class="pagedjs_margin-content"></div></div>\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-bottom-center"><div class="pagedjs_margin-content"></div></div>\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-bottom-right"><div class="pagedjs_margin-content"></div></div>\n\t\t\t</div>\n\t\t\t<div class="pagedjs_margin-bottom-right-corner-holder">\n\t\t\t\t<div class="pagedjs_margin pagedjs_margin-bottom-right-corner"><div class="pagedjs_margin-content"></div></div>\n\t\t\t</div>\n\t\t\t<div class="pagedjs_area">\n\t\t\t\t<div class="pagedjs_page_content"></div>\n\t\t\t\t<div class="pagedjs_footnote_area">\n\t\t\t\t\t<div class="pagedjs_footnote_content pagedjs_footnote_empty">\n\t\t\t\t\t\t<div class="pagedjs_footnote_inner_content"></div>\n\t\t\t\t\t</div>\n\t\t\t\t</div>\n\t\t\t</div>\n\t\t</div>\n\t</div>\n</div>';

/**
 * The config script a Paged.js page runs before the polyfill: auto layout, the completion mark the render waits on, and
 * the page's Trusted Types "default" policy. Paged.js writes two strings to injection sinks: its page frame and "" to
 * clear a running element. The policy passes exactly those, so a page can enforce `require-trusted-types-for
 * 'script'` with `trusted-types default`. Its text is fixed so a page's CSP can trust it by hash.
 */
export const PAGED_JS_CONFIG = `
  window.PagedConfig = {
    auto: true,
    after: () => {
      document.documentElement.setAttribute("${PAGED_DONE_ATTRIBUTE}", "true");
    },
  };
  if (window.trustedTypes && !window.trustedTypes.defaultPolicy) {
    const frame = ${JSON.stringify(PAGED_JS_PAGE_TEMPLATE)};
    window.trustedTypes.createPolicy("default", {
      createHTML: (html) => (html === frame || html === "" ? html : null),
      createScript: () => null,
      createScriptURL: () => null,
    });
  }
`;

/** The Trusted Types policy names a Paged.js page's Content-Security-Policy lists: only the config's default. */
export const PAGED_JS_TRUSTED_TYPES = Object.freeze(["default"]);

/**
 * A Paged.js page's content, wrapped in the template Paged.js reads it from, so the polyfill never copies the body
 * through innerHTML. Put it first in the body, before `pagedScripts`.
 * @param {string} html the page's content markup
 */
export function pagedContent(html) {
  return `<template data-ref="pagedjs-content">${html}</template>`;
}

/**
 * The closing scripts of a Paged.js page: the config, then the self-hosted polyfill with its integrity hash (a page
 * previewed with a signed-in session must not run a changed file).
 * @param {{ path: string, integrity: string }} polyfill
 */
export function pagedScripts({ path, integrity }) {
  return `<script>${PAGED_JS_CONFIG}</script>
<script src="${path}" integrity="${integrity}" crossorigin="anonymous"></script>`;
}

/**
 * Throws unless `bytes` is a PDF (at least 1 KiB and starting %PDF-).
 * @param {Uint8Array} bytes
 * @param {string} what names the document in the error
 */
function assertPdf(bytes, what) {
  if (bytes.length < 1024 || String.fromCharCode(...bytes.subarray(0, 5)) !== "%PDF-")
    throw new Error(
      `Browser Rendering answered with ${bytes.length} bytes for ${what} that are not a PDF.`,
    );
}

/**
 * A PDF through the quick action. Throws, naming what failed: no binding, a refusal, or bytes that are not a PDF.
 * @param {{ quickAction(action: "pdf", options: Record<string, unknown>): Promise<Response> } | undefined} browser
 * @param {string} html
 * @param {{ what?: string, pdfOptions?: Record<string, unknown>, gotoOptions?: Record<string, unknown> }} [options]
 * @returns {Promise<Uint8Array<ArrayBuffer>>}
 */
export async function quickPdf(
  browser,
  html,
  { what = "the PDF", pdfOptions = {}, gotoOptions = { waitUntil: "load" } } = {},
) {
  if (typeof browser?.quickAction !== "function")
    throw new Error(
      `The BROWSER binding is not configured on this Worker, so ${what} cannot be rendered.`,
    );
  const response = await browser.quickAction("pdf", { html, pdfOptions, gotoOptions });
  if (!response.ok)
    throw new Error(
      `Browser Rendering answered ${response.status} for ${what}: ${(await response.text()).slice(0, 300)}`,
    );
  const bytes = new Uint8Array(await response.arrayBuffer());
  assertPdf(bytes, what);
  return bytes;
}

/**
 * The base href for a site's origin: parsed, https only, and escaped, so no origin can break out of the attribute.
 * @param {string} origin
 */
function baseHref(origin) {
  const url = new URL(origin);
  if (url.protocol !== "https:")
    throw new TypeError(`pagedPdf origin must be https, got ${origin}`);
  return escapeHtml(`${url.origin}/`);
}

/**
 * `html` with a <base> for the site's origin as the first thing in its <head>, which may carry attributes.
 * @param {string} html
 * @param {string} origin
 */
export function withBase(html, origin) {
  return html.replace(/<head(\s[^>]*)?>/i, (tag) => `${tag}\n<base href="${baseHref(origin)}" />`);
}

/**
 * Opens `html` in `page` at `url` without asking the site for it: the browser's request for that one address is answered
 * with the markup, and every other request (scripts, fonts, pictures) goes to the network. `page.setContent` would leave
 * the page on about:blank, an opaque origin: the site's own files are then cross-origin (a `crossorigin` script or a
 * font with no Access-Control-Allow-Origin is refused) and Paged.js throws on a relative url() in the page's CSS.
 * @param {any} page
 * @param {string} url
 * @param {string} html
 * @param {number} timeout
 */
async function openAt(page, url, html, timeout) {
  await page.setRequestInterception(true);
  let served = false;
  page.on("request", (/** @type {any} */ request) => {
    if (!served && request.isNavigationRequest() && request.url() === url) {
      served = true;
      return request.respond({ status: 200, contentType: "text/html; charset=utf-8", body: html });
    }
    return request.continue();
  });
  await page.goto(url, { waitUntil: "networkidle0", timeout });
}

/**
 * A PDF of a Paged.js page through a full browser. The page is opened at `origin`'s root (and takes it as its <base>),
 * since it names its scripts and fonts by path and they must be the site's own files, not another origin's. The markup
 * is handed to the browser, never fetched, so it needs no route and no sign-in, and the site's page headers (its CSP
 * among them) do not apply to it; the browser carries no cookie. Waits for the network, the fonts and Paged.js's
 * completion mark, then prints with the page's own @page size; the whole render is bounded by `timeoutMs`.
 * @param {{ launch(binding: never): Promise<any> }} puppeteer the site's `@cloudflare/puppeteer` default export
 * @param {unknown} browserBinding env.BROWSER
 * @param {string} html
 * @param {{ origin: string, what?: string, timeoutMs?: number, loadTimeoutMs?: number, pagedTimeoutMs?: number, pdfOptions?: Record<string, unknown> }} options
 * @returns {Promise<Uint8Array>}
 */
export async function pagedPdf(
  puppeteer,
  browserBinding,
  html,
  {
    origin,
    what = "the PDF",
    timeoutMs = 90_000,
    loadTimeoutMs = 60_000,
    pagedTimeoutMs = 60_000,
    pdfOptions = {},
  },
) {
  const based = withBase(html, origin);
  const address = `${new URL(origin).origin}/`;
  const browser = await puppeteer.launch(/** @type {never} */ (browserBinding));
  try {
    const render = async () => {
      const page = await browser.newPage();
      await openAt(page, address, based, loadTimeoutMs);
      // The real fonts before layout, so Paged.js never paginates against a fallback face.
      await page.evaluate("document.fonts.ready");
      await page.waitForFunction(
        `document.documentElement.getAttribute('${PAGED_DONE_ATTRIBUTE}') === 'true'`,
        {
          timeout: pagedTimeoutMs,
          polling: 200,
        },
      );
      // A short settle so the final layout paints before capture.
      await new Promise((resolve) => setTimeout(resolve, 300));
      /** @type {Uint8Array} */
      const bytes = await page.pdf({
        printBackground: true,
        format: "A4",
        preferCSSPageSize: true,
        ...pdfOptions,
      });
      assertPdf(bytes, what);
      return bytes;
    };
    return await withTimeout(
      render(),
      timeoutMs,
      `The render of ${what} timed out after ${timeoutMs} ms.`,
    );
  } finally {
    await browser.close();
  }
}
