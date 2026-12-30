/**
 * The route half of `defineImages`: one request answered from the closed sets, the original, or one transformed size.
 */

import { corpFor, UPLOAD_HEADERS } from "./headers.mjs";
import { mediaType } from "./http.mjs";
import {
  FOCUS_METADATA,
  IMAGE_FORMATS,
  cropHeight,
  focusOf,
  isRasterType,
  suffixed,
} from "./image-core.mjs";
import { errorMessage } from "./log.mjs";

/** @import { R2ObjectLike, RespondOptions } from "./image.mjs" */

const VERSION = /^[A-Za-z0-9_-]{1,40}$/;

/**
 * @param {R2ObjectLike} object
 * @param {string} cacheControl
 */
function objectHeaders(object, cacheControl) {
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", cacheControl);
  for (const [name, value] of Object.entries(UPLOAD_HEADERS)) headers.set(name, value);
  headers.set("cross-origin-resource-policy", corpFor(headers.get("content-type")));
  // An inline SVG is script running as the site; keyed on the stored type, so a file renamed to .png is caught.
  if ((headers.get("content-type") ?? "").toLowerCase().startsWith("image/svg+xml"))
    headers.set("content-disposition", "attachment");
  return headers;
}

/**
 * @param {Request} request
 * @param {R2ObjectLike | null} object
 * @param {string} cacheControl
 */
function original(request, object, cacheControl) {
  if (!object) return new Response("Not found", { status: 404 });
  if (request.headers.get("if-none-match") === object.httpEtag)
    return new Response(null, { status: 304, headers: { etag: object.httpEtag } });
  return new Response(object.body, { headers: objectHeaders(object, cacheControl) });
}

/**
 * The route: the original for a bare request, or one transformed size for `?w=`, kept in `sizes` when the site gives it.
 * @param {{ widths: Set<number>, ratios: Set<string>, formats: Set<string>, quality: number }} closed the site's closed sets
 * @param {Request} request
 * @param {RespondOptions} options
 */
export async function respondImage(
  { widths, ratios, formats, quality },
  request,
  { object, images, cache, sizes, cacheControl = "public, max-age=31536000, immutable", reread },
) {
  const query = new URL(request.url).searchParams;
  const requested = query.get("w");
  if (requested === null) return original(request, object, cacheControl);

  const width = Number(requested);
  const suffix = suffixed(new URL(request.url).pathname);
  const named = query.get("f");
  if (suffix && named !== null && named !== suffix.format)
    return new Response("Unsupported format", { status: 400 });
  const format = suffix?.format ?? named ?? "webp";
  const version = query.get("v");
  const ratio = query.get("r");
  const fp = query.get("fp");
  const still = query.get("still");
  if (!widths.has(width)) return new Response("Unsupported width", { status: 400 });
  if (!formats.has(format)) return new Response("Unsupported format", { status: 400 });
  if (version !== null && !VERSION.test(version))
    return new Response("Unsupported version", { status: 400 });
  if (ratio !== null && !ratios.has(ratio))
    return new Response("Unsupported crop", { status: 400 });
  if (fp !== null && (ratio === null || focusOf(fp) !== fp))
    return new Response("Unsupported focal point", { status: 400 });
  if (still !== null && still !== "1") return new Response("Unsupported still", { status: 400 });
  if (!object) return new Response("Not found", { status: 404 });
  // The focal point in the URL must be the file's own, or any caller could mint crops.
  const stored = focusOf(object.customMetadata?.[FOCUS_METADATA]);
  if (fp !== null && fp !== stored) return new Response("Stale focal point", { status: 400 });
  // A still is a second billed transform, so only a GIF has one.
  if (still !== null && mediaType(object.httpMetadata?.contentType) !== "image/gif")
    return new Response("Unsupported still", { status: 400 });
  if (!isRasterType(object.httpMetadata?.contentType))
    return original(request, object, cacheControl);

  // TRAP: the edge cache is keyed by URL alone and has no purge, so every input to the body goes into the key: the
  // encoder's quality and the original's etag (a file replaced under the same key is a new key for every size). The
  // key is built from the validated inputs only. Any other query name or repeated `w` would otherwise be a key of its own
  // for the same transform, and a caller could fill the cache and run the Images binding once per value. The page's `v`
  // is left out for the same reason. The format goes in as `f`, so a URL from before suffixes and its suffixed twin are
  // one entry.
  const keyUrl = new URL(request.url);
  keyUrl.search = "";
  keyUrl.searchParams.set("w", String(width));
  if (ratio !== null) keyUrl.searchParams.set("r", ratio);
  if (fp !== null) keyUrl.searchParams.set("fp", fp);
  if (still !== null) keyUrl.searchParams.set("still", still);
  if (suffix) {
    keyUrl.pathname = suffix.stored;
    if (format !== "webp") keyUrl.searchParams.set("f", format);
  } else if (named !== null) {
    keyUrl.searchParams.set("f", named);
  }
  keyUrl.searchParams.set("__q", String(quality));
  keyUrl.searchParams.set("__v", object.httpEtag);
  // The kept size is the same bytes under any Cache-Control, so its key is taken before that goes in.
  const sizeKey = `sizes${keyUrl.pathname}${keyUrl.search}`;
  // The Cache-Control goes in too: a size stored under one policy must not answer under another.
  keyUrl.searchParams.set("__cc", cacheControl);
  const cacheKey = new Request(keyUrl.toString(), { method: "GET" });
  // An edge cache that fails costs a transform, never the picture.
  const cacheFailed = (/** @type {unknown} */ error) => {
    console.error(
      JSON.stringify({ alert: "image-cache-failed", key: sizeKey, detail: errorMessage(error) }),
    );
    return undefined;
  };
  const hit = cache ? await cache.match(cacheKey).catch(cacheFailed) : undefined;
  // A cached Response has immutable headers.
  if (hit) return new Response(hit.body, hit);

  // The WebP of this size, for an AVIF that cannot be made. Built from the validated inputs like the key: the answer
  // is cached for every caller, so the first caller's other query names (a repeated `f=avif` on a suffixed URL, which
  // the WebP URL refuses) must not ride along.
  const webpTwin = () => {
    const twin = new URL(request.url);
    twin.search = "";
    if (suffix) twin.pathname = twin.pathname.replace(/\.avif$/i, ".webp");
    if (version !== null) twin.searchParams.set("v", version);
    twin.searchParams.set("w", String(width));
    if (ratio !== null) twin.searchParams.set("r", ratio);
    if (fp !== null) twin.searchParams.set("fp", fp);
    if (still !== null) twin.searchParams.set("still", still);
    return `${twin.pathname}${twin.search}`;
  };

  /** @param {BodyInit | null} body @param {Headers} headers */
  const finished = async (body, headers) => {
    for (const [name, value] of Object.entries(UPLOAD_HEADERS)) headers.set(name, value);
    headers.set("cross-origin-resource-policy", "cross-origin");
    headers.set("cache-control", cacheControl);
    headers.set(
      "x-image",
      `w=${width}${ratio ? ` r=${ratio}` : ""}${still ? " still" : ""} ${format}`,
    );
    const out = new Response(body, { headers });
    if (cache) await cache.put(cacheKey, out.clone()).catch(cacheFailed);
    return out;
  };
  // A store that fails costs a transform, never the picture.
  const storeFailed = (/** @type {unknown} */ error) => {
    console.error(
      JSON.stringify({
        alert: "image-size-store-failed",
        key: sizeKey,
        detail: errorMessage(error),
      }),
    );
    return null;
  };
  const kept = sizes ? await sizes.get(sizeKey).catch(storeFailed) : null;
  if (kept) return finished(kept.body, new Headers({ "content-type": `image/${format}` }));

  if (!images) {
    // The binding is in an untracked wrangler.jsonc, so a checkout can lack it; a header says so.
    // Short-lived: the original stands in for a size only until the binding is there.
    const headers = objectHeaders(object, "public, max-age=300");
    headers.set("x-image", "unavailable-no-images-binding");
    return new Response(object.body, { headers });
  }

  const transform = ratio
    ? { width, height: cropHeight(width, ratio), fit: "cover", gravity: fp ?? "auto" }
    : { width, fit: "scale-down" };
  let response;
  /** @type {ArrayBuffer | undefined} */
  let bytes;
  try {
    const output = { format: `image/${format}`, quality, ...(still ? { anim: false } : {}) };
    const result = await images.input(object.body).transform(transform).output(output);
    response = result.response();
    // R2 takes only a body of known length; read here, so a body that breaks off is a failed transform.
    if (sizes) bytes = await response.arrayBuffer();
  } catch (error) {
    console.error(
      JSON.stringify({
        alert: "image-transform-failed",
        url: new URL(request.url).pathname,
        detail: errorMessage(error),
      }),
    );
    // An AVIF the encoder cannot make (it fails on some images at some sizes) goes to that size's WebP, which the
    // route makes and caches for good, so no .avif URL holds a WebP and the page still gets its right size. The
    // redirect is short-lived and not kept at the edge: the failure may be the encoder's, not the image's.
    if (format === "avif") {
      return new Response(null, {
        status: 302,
        headers: {
          location: webpTwin(),
          "cache-control": "public, max-age=300",
          "cross-origin-resource-policy": "cross-origin",
          "x-image": `w=${width} avif-failed webp`,
        },
      });
    }
    // The body is spent, so the original is read again, short-lived.
    const again = reread ? await reread() : null;
    if (!again)
      return new Response("Image unavailable", { status: 503, headers: { "retry-after": "60" } });
    const headers = objectHeaders(again, "public, max-age=300");
    headers.set("x-image", "original-fallback");
    return new Response(again.body, { headers });
  }
  const headers = new Headers(response.headers);
  // Over the AVIF limit the binding writes WebP: answer with the WebP's own URL, permanent and cached.
  if (format === "avif" && mediaType(headers.get("content-type")) === IMAGE_FORMATS.webp) {
    if (!bytes) await response.body?.cancel();
    const moved = new Response(null, {
      status: 301,
      headers: {
        location: webpTwin(),
        "cache-control": cacheControl,
        "cross-origin-resource-policy": "cross-origin",
        "x-image": `w=${width} avif-over-limit webp`,
      },
    });
    if (cache) await cache.put(cacheKey, moved.clone()).catch(cacheFailed);
    return moved;
  }
  if (!sizes || !bytes) return finished(response.body, headers);
  await sizes
    .put(sizeKey, bytes, { httpMetadata: { contentType: `image/${format}` } })
    .catch(storeFailed);
  return finished(bytes, headers);
}
