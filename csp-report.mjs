/**
 * The one receiver for the reports a site's headers ask for, at /csp-report (CSP_REPORT_PATH, ./csp): CSP violations,
 * Integrity-Policy's `integrity-violation` (S2), COEP's `coep` (I3) and the page's own `web-vital` INP beacon.
 *
 * - A POST always gets 204, even when too large, unreadable or rate-limited: an error status makes browsers resend.
 * - The body is read up to 16 KB, whatever Content-Length claims; a real report is well under 2 kB.
 * - At most 10 violations are logged per request, one JSON line each, with every URL cut to origin and path, so no
 *   query string reaches the log, and no address, user agent or cookie is ever logged.
 * - The site's limiter, when it passes one, is asked first, so nobody can fill the logs. A receiver with no `allow`
 *   still works but logs `csp_report_unlimited` once per isolate as a warning.
 * - A violation whose blocked URL or source file is a browser extension's or the browser's own (chrome-extension:,
 *   moz-extension:, safari-extension:, safari-web-extension:, ms-browser-extension:, resource:, file:, jar:, about:)
 *   is dropped: the site can do nothing about it (Dropbox, "On CSP reporting and filtering").
 * - The first time an isolate sees a (directive, blocked origin) pair it logs `csp_new_blocked` as a warning.
 * - Nothing is stored: a store the internet can write to is a storage-exhaustion primitive.
 *
 * Both wire formats are read: report-uri's `{"csp-report": {...}}` and the Reporting API's array of `{type, body}`;
 * any other type (deprecation, intervention) is dropped.
 *
 * A Trusted Types violation also logs the sink (the part of the sample before "|", such as "Element innerHTML") and
 * the column. The text after "|" can be the page's own words and is never logged.
 *
 * `web-vital` (sent by `reportInp`, ./vitals-client): the slowest interaction's INP, its subparts and the longest
 * script the Long Animation Frames API saw. Logged as `web_vital` with numbers rounded to the millisecond, page and
 * script cut to origin and path, and the target as a CSS selector: nothing a visitor typed.
 */

import { clientIp } from "./http.mjs";
import { readCapped } from "./body.mjs";
import { logEvent } from "./log.mjs";

let warnedUnlimited = false;

const NOISE =
  /^(chrome-extension|moz-extension|safari-extension|safari-web-extension|ms-browser-extension|resource|file|jar|about):/i;

/** The (directive, blocked origin) pairs this isolate has seen, capped so a flood cannot grow it without end. */
const seen = new Set();
const MAX_SEEN = 1000;

/** The largest body read; the rest is never read. */
export const MAX_REPORT_BYTES = 16_384;

export const MAX_REPORTS = 10;

/** @param {unknown} v @returns {v is Record<string, unknown>} */
const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * A URL cut to its origin and path. A keyword such as "inline", "eval" or "data" is kept, to 64 characters.
 * @param {unknown} value
 */
export function trimReportUrl(value) {
  if (typeof value !== "string" || value === "") return undefined;
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    // Not a URL the parser takes, but it may still carry a query: the part before it is all that is kept.
    return value.split(/[?#]/, 1)[0]?.slice(0, 64);
  }
}

const KEPT = new Set(["csp-violation", "integrity-violation", "coep", "web-vital"]);

const ms = (/** @type {unknown} */ v) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 600_000 ? Math.round(v) : undefined;
const short = (/** @type {unknown} */ v, /** @type {number} */ max) =>
  typeof v === "string" && v !== "" ? v.slice(0, max) : undefined;

/**
 * The `web-vital` entry as the line the receiver logs: INP only (Cloudflare Web Analytics already reports LCP and
 * CLS), its subparts, the longest script and the style and layout work. Anything else is null.
 * @param {Record<string, unknown>} body
 * @returns {{ event: "web_vital"; name: "INP"; value: number | undefined; rating: string | undefined; page: string | undefined; target: string | undefined; input_delay: number | undefined; processing: number | undefined; presentation: number | undefined; script: string | undefined; script_function: string | undefined; script_char: number | undefined; invoker: string | undefined; script_subpart: string | undefined; script_overlap: number | undefined; forced_style_layout: number | undefined; style_layout: number | undefined } | null}
 */
export function summarizeVital(body) {
  if (body.name !== "INP" || ms(body.value) === undefined) return null;
  const rating = ["good", "needs-improvement", "poor"].includes(String(body.rating))
    ? String(body.rating)
    : undefined;
  return {
    event: "web_vital",
    name: "INP",
    value: ms(body.value),
    rating,
    page: trimReportUrl(body.page),
    target: short(body.target, 160),
    input_delay: ms(body.inputDelay),
    processing: ms(body.processingDuration),
    presentation: ms(body.presentationDelay),
    script: trimReportUrl(body.sourceURL),
    script_function: short(body.sourceFunctionName, 80),
    script_char: ms(body.sourceCharPosition),
    invoker: short(body.invokerType, 32),
    script_subpart: short(body.subpart, 32),
    script_overlap: ms(body.intersectingDuration),
    forced_style_layout: ms(body.forcedStyleAndLayoutDuration),
    style_layout: ms(body.totalStyleAndLayoutDuration),
  };
}

/**
 * The reports in a parsed body, in either format, each with its type. Anything else is no reports.
 * @param {unknown} parsed
 * @returns {{ type: string, body: Record<string, unknown> }[]}
 */
export function reportBodies(parsed) {
  if (Array.isArray(parsed)) {
    return parsed
      .filter(
        (r) => isObject(r) && typeof r.type === "string" && KEPT.has(r.type) && isObject(r.body),
      )
      .map((r) => ({
        type: /** @type {string} */ (r.type),
        body: /** @type {Record<string, unknown>} */ (r.body),
      }));
  }
  if (isObject(parsed) && isObject(parsed["csp-report"]))
    return [
      {
        type: "csp-violation",
        body: /** @type {Record<string, unknown>} */ (parsed["csp-report"]),
      },
    ];
  return [];
}

/**
 * One report as the line the receiver logs: what refused it, what was blocked, the page, the script and line, the
 * request's destination, and whether it was enforced or only reported. Each field is read under the Reporting API's
 * name or report-uri's.
 * @param {Record<string, unknown>} body
 * @param {string} [type] the report's type (default csp-violation)
 * @returns {{ event: string; directive: string | undefined; blocked: string | undefined; page: string | undefined; source: string | undefined; line: number | undefined; column?: number; sink?: string; destination?: string; disposition: "enforce" | "report" | undefined }}
 */
export function summarizeReport(body, type = "csp-violation") {
  const field = (/** @type {string[]} */ ...names) =>
    names.map((n) => body[n]).find((v) => v !== undefined);
  const line = field("lineNumber", "line-number");
  const disposition = field("disposition");
  const refusedBy =
    type === "integrity-violation"
      ? "blocked-destinations"
      : type === "coep"
        ? field("type")
        : field(
            "effectiveDirective",
            "effective-directive",
            "violatedDirective",
            "violated-directive",
          );
  const destination = field("destination");
  const column = field("columnNumber", "column-number");
  const sample = field("sample", "script-sample");
  const sink =
    String(refusedBy ?? "").includes("trusted-types") && typeof sample === "string"
      ? sample.split("|")[0].trim().slice(0, 48) || undefined
      : undefined;
  return {
    event: type,
    directive: String(refusedBy ?? "").slice(0, 64) || undefined,
    blocked: trimReportUrl(field("blockedURL", "blocked-uri")),
    page: trimReportUrl(field("documentURL", "document-uri")),
    source: trimReportUrl(field("sourceFile", "source-file")),
    line: typeof line === "number" ? line : undefined,
    ...(typeof column === "number" ? { column } : {}),
    ...(sink ? { sink } : {}),
    ...(typeof destination === "string" ? { destination: destination.slice(0, 32) } : {}),
    disposition:
      disposition === "enforce" || body.reportOnly === false
        ? "enforce"
        : disposition === "report" || disposition === "reporting" || body.reportOnly === true
          ? "report"
          : undefined,
  };
}

/**
 * The origin of a blocked URL for the new-host line, or the keyword as written. A report is untrusted input: a value
 * that starts with "https:" but is no URL ("https://") must not throw out of the receiver (ASVS 16.5.4).
 * @param {string | undefined} blocked
 */
function blockedOrigin(blocked) {
  if (!blocked || !/^https?:/.test(blocked)) return blocked;
  try {
    return new URL(blocked).origin;
  } catch {
    return blocked.slice(0, 64);
  }
}

/**
 * The body as text, at most `max` bytes; null when it is longer or unreadable (dropped, never retried).
 * @param {Request} request @param {number} max
 */
async function readReport(request, max) {
  try {
    return await readCapped(request, max);
  } catch {
    return null;
  }
}

/**
 * @typedef {{
 *   allow?: (request: Request) => boolean | Promise<boolean>,
 *   allowOrigin?: string,
 *   headers?: Readonly<Record<string, string>>,
 *   log?: (line: Record<string, unknown>) => void,
 * }} ReceiveOptions
 *   `allow`: the site's rate limiter; false drops the report, still with 204. `allowOrigin`: the one origin whose
 *   pages report here from another host (Carrel's pages report to its AI door); it gets the Reporting API's CORS
 *   preflight. `headers`: the site's security set, put on every response. `log`: where lines go (console.log).
 */

/**
 * The `allow` for a Workers Rate Limiting binding, keyed on the edge-set client address, which is counted and never
 * logged. A missing binding, or one that throws, drops the report (still 204) rather than leaving the sink open.
 * @param {{ limit(options: { key: string }): Promise<{ success: boolean }> } | undefined} binding
 * @returns {(request: Request) => Promise<boolean>}
 */
export function rateLimitAllow(binding) {
  return async (request) => {
    try {
      return binding !== undefined && (await binding.limit({ key: clientIp(request) })).success;
    } catch {
      return false;
    }
  };
}

/**
 * Receives one report request and answers it. POST is 204, OPTIONS is the preflight (204, CORS only for
 * `allowOrigin`), anything else is 405.
 * @param {Request} request
 * @param {ReceiveOptions} [options]
 */
export async function receiveCspReport(
  request,
  { allow, allowOrigin, headers = {}, log = (line) => console.log(JSON.stringify(line)) } = {},
) {
  /** @type {Record<string, string>} */
  const cors =
    allowOrigin && request.headers.get("Origin") === allowOrigin
      ? {
          "Access-Control-Allow-Origin": allowOrigin,
          "Access-Control-Allow-Methods": "POST",
          "Access-Control-Allow-Headers": "Content-Type",
          Vary: "Origin",
        }
      : {};
  const answer = (/** @type {number} */ status, /** @type {Record<string, string>} */ extra = {}) =>
    new Response(null, {
      status,
      headers: { ...headers, ...cors, "Cache-Control": "no-store", ...extra },
    });

  if (request.method === "OPTIONS") return answer(204);
  if (request.method !== "POST") return answer(405, { Allow: "POST, OPTIONS" });
  const declared = Number(request.headers.get("Content-Length") ?? 0);
  if (Number.isFinite(declared) && declared > MAX_REPORT_BYTES) return answer(204);
  if (allow && !(await allow(request))) return answer(204);
  if (!allow && !warnedUnlimited) {
    warnedUnlimited = true;
    logEvent(
      "csp_report_unlimited",
      { note: "receiveCspReport has no allow: pass the site's rate limiter" },
      { level: "warn" },
    );
  }
  const text = await readReport(request, MAX_REPORT_BYTES);
  if (text === null) return answer(204);
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return answer(204);
  }
  for (const { type, body } of reportBodies(parsed).slice(0, MAX_REPORTS)) {
    const raw = ["blockedURL", "blocked-uri", "sourceFile", "source-file"].map((n) => body[n]);
    if (raw.some((v) => typeof v === "string" && NOISE.test(v))) continue;
    if (type === "web-vital") {
      const vital = summarizeVital(body);
      if (vital) log(vital);
      continue;
    }
    const line = summarizeReport(body, type);
    log(line);
    const blocked = blockedOrigin(line.blocked);
    const key = `${line.directive} ${blocked}`;
    if (!seen.has(key) && seen.size < MAX_SEEN) {
      seen.add(key);
      logEvent("csp_new_blocked", { directive: line.directive, blocked }, { level: "warn" });
    }
  }
  return answer(204);
}
