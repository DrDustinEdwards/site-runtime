/**
 * One stored R2 object as an HTTP answer, the way a static file server answers: HEAD without the body, byte ranges
 * (206, a suffix range too, 416 for one past the end), If-None-Match (304), the ETag, Accept-Ranges and
 * Content-Length, and nosniff, so a stored file is never read as another type. For a file a site keeps in R2 and
 * serves whole (a CV's PDF, a book's download); pictures go through `./image`, which adds the sizes.
 *
 * `disposition` and `filename` write Content-Disposition by RFC 6266: an ASCII `filename` for every client and
 * `filename*` (RFC 8187, UTF-8) when the name holds anything else.
 */

import { textResponse } from "./http.mjs";
import { isDatabaseDown } from "./log.mjs";

/**
 * One stored R2 object as an HTTP answer.
 * @typedef {{ size: number; httpEtag: string; writeHttpMetadata(headers: Headers): void; }} R2ObjectHeadLike
 */

/**
 * @typedef {R2ObjectHeadLike & { body: ReadableStream | null; range?: unknown; }} R2ObjectBodyLike
 */

/**
 * @typedef {{ head(key: string): Promise<R2ObjectHeadLike | null>; get(key: string, options?: { range?: Headers }): Promise<R2ObjectBodyLike | null>; }} R2BucketLike
 */

/**
 * @typedef {object} R2FileOptions
 * @property {string} [cacheControl]
 * @property {string} [contentType] Overrides the stored Content-Type (a PDF stored without one); application/octet-stream when neither has one.
 * @property {"inline" | "attachment"} [disposition] Writes Content-Disposition (with `filename`, RFC 6266 and RFC 8187).
 * @property {string} [filename]
 * @property {boolean} [noindex] X-Robots-Tag: noindex, for a copy of a page's text.
 * @property {string[]} [tags] Cache-Tag, for a purge by tag.
 * @property {string} [notFound] The 404's text.
 */

/**
 * Runs an R2 read again, once after 300 ms, when R2 answers its transient 10001 or 10043 (its docs: retry); any other
 * error, and a second failure, is thrown.
 * @template T
 * @param {() => Promise<T>} read
 * @returns {Promise<T>}
 */
export async function retryR2Read(read) {
  try {
    return await read();
  } catch (error) {
    if (!isDatabaseDown(error)) throw error;
    // Workers' scheduler.wait; csv-client brings this file into the browser check, whose DOM Scheduler has none.
    await /** @type {{ wait(ms: number): Promise<void> }} */ (
      /** @type {unknown} */ (scheduler)
    ).wait(300);
    return read();
  }
}

/**
 * The Content-Disposition value for `disposition` ("inline" or "attachment") and a file name. Quotes, backslashes and
 * control characters are dropped; a name outside printable ASCII also gets `filename*` in UTF-8.
 * @param {"inline" | "attachment"} disposition
 * @param {string} [filename]
 * @returns {string}
 */
export function contentDisposition(disposition, filename) {
  if (!filename) return disposition;
  // oxlint-disable-next-line no-control-regex
  const clean = filename.replace(/[\u0000-\u001f\u007f"\\]/g, "").trim();
  if (!clean) return disposition;
  const ascii = clean.replace(/[^\x20-\x7e]/g, "_");
  return ascii === clean
    ? `${disposition}; filename="${ascii}"`
    : `${disposition}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`;
}

/**
 * A body the Worker made, as a download: its type, Content-Disposition (attachment by default), nosniff, no-store.
 * @param {BodyInit} body
 * @param {{ filename: string, type: string, disposition?: "inline" | "attachment", cacheControl?: string }} options
 * @returns {Response}
 */
export function attachmentResponse(
  body,
  { filename, type, disposition = "attachment", cacheControl = "no-store" },
) {
  return new Response(body, {
    headers: {
      "content-type": type,
      "content-disposition": contentDisposition(disposition, filename),
      "x-content-type-options": "nosniff",
      "cache-control": cacheControl,
    },
  });
}

/**
 * @param {{ writeHttpMetadata(headers: Headers): void, httpEtag: string }} object
 * @param {R2FileOptions} options
 */
function fileHeaders(object, { cacheControl, contentType, disposition, filename, noindex, tags }) {
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  if (contentType) headers.set("content-type", contentType);
  if (!headers.has("content-type")) headers.set("content-type", "application/octet-stream");
  headers.set("etag", object.httpEtag);
  headers.set("accept-ranges", "bytes");
  headers.set("x-content-type-options", "nosniff");
  if (cacheControl) headers.set("cache-control", cacheControl);
  if (disposition) headers.set("content-disposition", contentDisposition(disposition, filename));
  if (noindex) headers.set("x-robots-tag", "noindex");
  if (tags?.length) headers.set("cache-tag", tags.join(","));
  return headers;
}

/**
 * @param {string | null} header
 * @param {string} etag
 */
function matches(header, etag) {
  if (!header) return false;
  if (header.trim() === "*") return true;
  const bare = etag.replace(/^W\//, "");
  return header.split(",").some((tag) => tag.trim().replace(/^W\//, "") === bare);
}

/**
 * The 304 for an ETag the caller holds: the ETag, keeping Cache-Control and Cache-Tag.
 * @param {Headers} headers the headers the 200 would carry
 * @param {string} etag
 */
function notModified(headers, etag) {
  const kept = new Headers({ etag });
  for (const name of ["cache-control", "cache-tag"]) {
    const value = headers.get(name);
    if (value) kept.set(name, value);
  }
  return new Response(null, { status: 304, headers: kept });
}

/**
 * The object at `key` as the answer to `request`: 405 for a method other than GET and HEAD, 404 when absent, 304 when
 * If-None-Match names it, 206 for a byte range, 416 for a range past its end, else 200.
 * @param {Request} request
 * @param {R2BucketLike} bucket
 * @param {string} key
 * @param {R2FileOptions} [options]
 * @returns {Promise<Response>}
 */
export async function r2ObjectResponse(request, bucket, key, options = {}) {
  const notFound = () => textResponse(options.notFound ?? "Not found", 404);
  if (request.method !== "GET" && request.method !== "HEAD")
    return textResponse("Method not allowed", 405, { allow: "GET, HEAD" });

  if (request.method === "HEAD") {
    const head = await bucket.head(key);
    if (!head) return notFound();
    const headers = fileHeaders(head, options);
    // A HEAD answers what the GET would: a stored ETag the caller already holds is a 304.
    if (matches(request.headers.get("if-none-match"), head.httpEtag))
      return notModified(headers, head.httpEtag);
    headers.set("content-length", String(head.size));
    return new Response(null, { status: 200, headers });
  }

  const ranged = request.headers.has("range");
  let object;
  try {
    object = await retryR2Read(() =>
      bucket.get(key, ranged ? { range: request.headers } : undefined),
    );
  } catch (error) {
    // R2 refuses a range it cannot satisfy; the answer says how long the object is.
    if (!ranged || isDatabaseDown(error)) throw error;
    const head = await bucket.head(key);
    if (!head) return notFound();
    return new Response(null, {
      status: 416,
      headers: { "content-range": `bytes */${head.size}`, "cache-control": "no-store" },
    });
  }
  if (!object) return notFound();
  const headers = fileHeaders(object, options);
  if (!ranged && matches(request.headers.get("if-none-match"), object.httpEtag)) {
    void object.body?.cancel().catch(() => {});
    return notModified(headers, object.httpEtag);
  }
  const size = object.size;
  const range = /** @type {{ offset?: number, length?: number, suffix?: number } | undefined} */ (
    object.range
  );
  if (ranged && range) {
    const start =
      range.suffix !== undefined ? Math.max(0, size - range.suffix) : (range.offset ?? 0);
    const length =
      range.suffix !== undefined ? Math.min(range.suffix, size) : (range.length ?? size - start);
    headers.set("content-range", `bytes ${start}-${start + length - 1}/${size}`);
    headers.set("content-length", String(length));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set("content-length", String(size));
  return new Response(object.body, { status: 200, headers });
}
