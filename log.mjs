/**
 * One structured log line per event, and the scrubbers that keep a person's data out of it. A line is one JSON
 * object with an `event` key first, so Workers Logs and a tail can filter on the event's name.
 *
 * Cut from every string field before the line is written (./sentry cuts the same from every error report):
 * - email addresses, to `[email]`;
 * - a URL's query string and fragment, in free text and in a field whose name holds `url` or `path` (a query can
 *   carry a magic-link token, a reset code or an unsubscribe token);
 * - Stripe secret, restricted and webhook-signing keys, Anthropic keys, GitHub tokens, JWTs and Bearer values, to `[key]`;
 * - the bound parameters of a failed Drizzle query (`params: ...`, which can hold a whole Stripe event);
 * - with `tokenPath`, the last segment of a site's own token routes (Foxhound's `/u/<token>`), to `/<route>/[token]`.
 * Fields whose name holds `header`, `cookie`, `query` or `arguments` are dropped whole.
 *
 * Never put a token, a code or a secret in a field on purpose; the scrubbers are the net, not the rule.
 */

import { SECRET_SHAPES } from "./redact.mjs";

// Global, for `.replace` and `.match`: `.test` or `.exec` on a global regex keeps `lastIndex` between calls, so a caller
// that tests uses `new RegExp(EMAIL_PATTERN.source)`.
export const EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** Stripe secret, restricted and webhook-signing keys (redact.mjs SECRET_SHAPES.stripeKey). */
export const STRIPE_KEY_PATTERN = SECRET_SHAPES.stripeKey;
/**
 * Other credentials a failed call can echo (ASVS 16.2.5 and 14.2.4): an Anthropic key, a GitHub token, a signed JWT,
 * a Bearer value, a PEM or PGP private key block (to the end of the text when cut off), a Slack token or webhook URL
 * and an AWS access key id. redact.mjs is the stricter reader for text relayed from outside.
 */
export const CREDENTIAL_PATTERN = /* @__PURE__ */ (() =>
  new RegExp(
    [
      SECRET_SHAPES.anthropicKey,
      /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/,
      /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/,
      /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/,
      // The private key's backreferences are \1 and \2: nothing before it may capture.
      SECRET_SHAPES.privateKey,
      SECRET_SHAPES.slackToken,
      SECRET_SHAPES.slackWebhook,
      SECRET_SHAPES.awsAccessKeyId,
    ]
      .map((pattern) => pattern.source)
      .join("|"),
    "g",
  ))();
// DrizzleQueryError's message is "Failed query: <sql>\nparams: <values>".
const DRIZZLE_PARAMS = /\nparams: [\s\S]*$/;
// The query string or fragment of a full URL inside free text.
const TEXT_URL_QUERY = /(https?:\/\/[^\s?#'"]*)[?#][^\s'"]*/g;
// The query string or fragment of a field that holds only a URL or path.
const URL_QUERY = /[?#]\S*/g;
/** Field names dropped whole: request headers, cookies, query strings and raw console arguments. */
export const DROPPED_FIELD = /query|header|cookie|arguments/i;

/**
 * @typedef {{ tokenPath?: RegExp }} ScrubOptions
 *   `tokenPath`: a global pattern for the site's token routes with the route in its first group, such as
 *   `/\/(u|p|invite)\/[^/?#\s'"]+/g`; each match becomes `/<group 1>/[token]`.
 */

/**
 * `text` with emails, URL queries, keys, Drizzle parameters and (with `tokenPath`) route tokens cut out.
 * @param {string} text
 * @param {ScrubOptions} [options]
 * @returns {string}
 */
export function scrubText(text, { tokenPath } = {}) {
  const cut = String(text)
    .replace(DRIZZLE_PARAMS, "\nparams: [redacted]")
    .replace(TEXT_URL_QUERY, "$1")
    .replace(STRIPE_KEY_PATTERN, "[key]")
    .replace(CREDENTIAL_PATTERN, "[key]")
    .replace(EMAIL_PATTERN, "[email]");
  return tokenPath ? cut.replace(tokenPath, "/$1/[token]") : cut;
}

/**
 * A field that holds only a URL or a path: its query and fragment dropped, then scrubbed as text.
 * @param {string} url
 * @param {ScrubOptions} [options]
 * @returns {string}
 */
export function scrubUrl(url, options) {
  return scrubText(String(url).replace(URL_QUERY, ""), options);
}

/**
 * A copy of `fields` with every string scrubbed (as a URL when the key names a url or path), nested values walked,
 * Errors turned into their name and message, and the DROPPED_FIELD keys left out.
 * @param {Record<string, unknown>} fields
 * @param {ScrubOptions} [options]
 * @returns {Record<string, unknown>}
 */
export function scrubFields(fields, options) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [key, value] of Object.entries(fields ?? {})) {
    if (DROPPED_FIELD.test(key)) continue;
    out[key] = scrubValue(key, value, options, 0);
  }
  return out;
}

/**
 * @param {string} key
 * @param {unknown} value
 * @param {ScrubOptions | undefined} options
 * @param {number} depth
 * @returns {unknown}
 */
function scrubValue(key, value, options, depth) {
  if (typeof value === "string")
    return /url|path/i.test(key) ? scrubUrl(value, options) : scrubText(value, options);
  if (value instanceof Error) return scrubText(`${value.name}: ${value.message}`, options);
  if (value === null || typeof value !== "object") return value;
  // Past the depth that is scrubbed, nothing unscrubbed is passed on.
  if (depth > 4) return "[truncated]";
  if (Array.isArray(value)) return value.map((item) => scrubValue(key, item, options, depth + 1));
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (!DROPPED_FIELD.test(k)) out[k] = scrubValue(k, v, options, depth + 1);
  }
  return out;
}

/**
 * D1's messages for a database that is down or reset for a moment (Cloudflare's D1 docs, "Error list" and "Retry a
 * query"), the Workers runtime's lost connection, the refusal while an import holds the database, and three seen in
 * production that the docs do not list: the account-wide back-off ("too much load DBs"), a storage event
 * ("D1_ERROR: internal error...", Cloudflare's 7500) and a Durable Object that restarted under a call. A wrong query
 * (no such table, a constraint) is not one.
 */
const DATABASE_DOWN =
  /D1 DB (?:is overloaded|'s isolate|exceeded its CPU|storage operation|reset because)|Internal error .*D1 DB|resolve D1 DB|Network connection lost|long-running import|too much load|instance is no longer active|D1_ERROR:.*(?:internal error|reset|overloaded|unavailable|timed? ?out)|\(100(?:01|43)\)$/i;

/** React Router's refusal of a cross-origin action (a wrong or forged `origin` header): a plain Error, but the sender's fault. */
const ACTION_REFUSED = /Aborting the action\.$/;

/**
 * Whether an error (or a cause) is the database, or R2 (whose transient errors 10001 and 10043 its docs say to
 * retry), being down for a moment.
 * @param {unknown} error
 * @returns {boolean}
 */
export function isDatabaseDown(error) {
  for (let e = error, depth = 0; e && depth < 5; e = /** @type {any} */ (e).cause, depth++) {
    const message = e instanceof Error ? e.message : typeof e === "string" ? e : "";
    if (DATABASE_DOWN.test(message)) return true;
  }
  return false;
}

/**
 * The message of a thrown value.
 * @param {unknown} error
 * @returns {string}
 */
export function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Writes one JSON line, `{ event, ...fields }` scrubbed, to the console (`console.error` for `level: "error"`,
 * `console.warn` for "warn", else `console.log`). An error line is also a Sentry report once ./sentry is loaded.
 * An error line whose `error` is D1 or R2 down for a moment (isDatabaseDown) is written as a warning instead: the
 * health check, not Sentry, watches for a database that stays down.
 * @param {string} event
 * @param {Record<string, unknown>} [fields]
 * @param {ScrubOptions & { level?: "log" | "warn" | "error", report?: boolean }} [options]
 */
export function logEvent(
  event,
  fields = {},
  { level = "log", report: reported = true, ...scrub } = {},
) {
  const { event: _ignored, ...rest } = fields;
  const scrubbed = scrubFields(rest, scrub);
  const line = JSON.stringify({ event, ...scrubbed });
  if (level === "error" && !isDatabaseDown(rest.error)) {
    console.error(line);
    if (reported) report(event, rest.error, scrubbed);
  } else if (level !== "log") console.warn(line);
  else console.log(line);
}

/** @type {((event: string, error: unknown, fields: Record<string, unknown>) => void) | undefined} */
let errorReporter;

/**
 * Sets what an error line also does beyond the console. ./sentry sets its report here, so ./log never loads the SDK
 * (a Worker that never imports ./sentry or ./worker needs no AsyncLocalStorage).
 * @param {(event: string, error: unknown, fields: Record<string, unknown>) => void} reporter
 */
export function reportErrorLines(reporter) {
  errorReporter = reporter;
}

/**
 * @param {string} event
 * @param {unknown} error
 * @param {Record<string, unknown>} fields
 */
function report(event, error, fields) {
  try {
    errorReporter?.(event, error, fields);
  } catch {
    // The log line is written; a failed report is not a second failure.
  }
}

/** A preview link's token (Carrel's /preview/<token>), cut from a logged path. */
export const PREVIEW_TOKEN = /\/(preview)\/[^/?#\s'"]+/g;

/**
 * The pattern for a site's token routes beside the preview link: each match becomes `/<route>/[token]` in a log line.
 * @param {readonly string[]} [routes] path prefixes without slashes, such as "u" or "e/c"
 * @returns {RegExp}
 */
export function tokenPattern(routes = []) {
  if (routes.length === 0) return PREVIEW_TOKEN;
  const names = ["preview", ...routes].map((route) => route.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`\\/(${names.join("|")})\\/[^/?#\\s'"]+`, "g");
}

/**
 * React Router's `handleError` export for entry.server. A 404 and any route error response under 500 (RR's 405 for a
 * scanner's POST) are not failures and are not logged; RR's refusal of a cross-origin action (ACTION_REFUSED) is one
 * warn line, `action_refused`; any other error is one scrubbed `server_error` line with the request's fields and a
 * token route's token cut (`tokenPath`; the preview link's by default).
 * @param {ScrubOptions} [options]
 * @returns {(error: unknown, args: { request: Request }) => void}
 */
export function serverErrorHandler({ tokenPath = PREVIEW_TOKEN } = {}) {
  return (error, { request }) => {
    if (request.signal.aborted) return;
    const status = /** @type {{ status?: unknown } | null} */ (error)?.status;
    if (!(error instanceof Error) && typeof status === "number" && status < 500) return;
    const cause = /** @type {{ error?: unknown } | null} */ (error)?.error;
    if (error instanceof Error && ACTION_REFUSED.test(error.message)) {
      return logEvent("action_refused", requestFields(request, { tokenPath }), {
        level: "warn",
        tokenPath,
      });
    }
    // D1 or R2 down for a moment answers 503 (databaseDownStatus).
    if (isDatabaseDown(cause ?? error)) UNAVAILABLE_REQUESTS.add(request);
    logEvent(
      "server_error",
      { ...requestFields(request, { tokenPath }), error: cause ?? error },
      { level: "error", tokenPath },
    );
  };
}

const UNAVAILABLE_REQUESTS = new WeakSet();

/** Seconds a reader or crawler is told to wait while D1 is down (`Retry-After`). */
export const DATABASE_DOWN_RETRY_AFTER = 60;

/**
 * The status a React Router answer leaves with: 503, with `Retry-After` and `no-store` set on `headers`, when
 * serverErrorHandler saw this request's route fail because D1 or R2 was down, else `status` unchanged. Read here
 * because React Router replaces a production route error with a bare "Unexpected Server Error"
 * (reactrouter.com/how-to/resource-routes, "Error Handling") and handleError is the one place that sees it; keyed
 * on the request object handleError is given. A 503 tells a crawler to come back instead of recording a broken page
 * (MDN, 503 Service Unavailable). ./worker's render applies it to every answer of the request handler.
 * @param {Request} request
 * @param {number} status
 * @param {Headers} headers
 * @returns {number}
 */
export function databaseDownStatus(request, status, headers) {
  if (status < 500 || !UNAVAILABLE_REQUESTS.has(request)) return status;
  headers.set("Retry-After", String(DATABASE_DOWN_RETRY_AFTER));
  headers.set("Cache-Control", "no-store");
  return 503;
}

export const handleServerError = /* @__PURE__ */ serverErrorHandler();

/**
 * The fields that tie a log line to its request: `request_id` (the `cf-ray` header, empty when none), `method`,
 * `path` (scrubbed, never the query) and, when given, `status` and the deployed `sha`.
 * @param {Request} request
 * @param {{ sha?: string, status?: number } & ScrubOptions} [options]
 * @returns {{ request_id: string, method: string, path: string, status?: number, sha?: string }}
 */
export function requestFields(request, { sha, status, ...scrub } = {}) {
  return {
    request_id: request.headers.get("cf-ray") ?? "",
    method: request.method,
    path: scrubUrl(new URL(request.url).pathname, scrub),
    ...(status === undefined ? {} : { status }),
    ...(sha ? { sha } : {}),
  };
}

/**
 * Wraps a Worker's fetch handler so each request writes one `request` line: requestFields with the status, the route
 * (`route(request)` when given), the ms taken and the sha (a string or a function of the handler's arguments). A 5xx
 * or a throw is logged at error (a throw as status 500, then rethrown), a 4xx at warn, the rest at log. A 400 or 422
 * also writes one `input_validation_fail` line (OWASP_EVENTS) unless `inputValidation` is false.
 * @template {unknown[]} A
 * @param {(request: Request, ...rest: A) => Response | Promise<Response>} handler
 * @param {{ sha?: string | ((...rest: A) => string | undefined), route?: (request: Request) => string | undefined, inputValidation?: boolean } & ScrubOptions} [options]
 * @returns {(request: Request, ...rest: A) => Promise<Response>}
 */
export function withRequestLog(handler, { sha, route, inputValidation = true, ...scrub } = {}) {
  return async (request, ...rest) => {
    const started = Date.now();
    let status = 500;
    try {
      const response = await handler(request, ...rest);
      status = response.status;
      return response;
    } finally {
      const named = route?.(request);
      const fields = {
        ...requestFields(request, {
          sha: typeof sha === "function" ? sha(...rest) : sha,
          status,
          ...scrub,
        }),
        ...(named ? { route: named } : {}),
      };
      logEvent(
        "request",
        { ...fields, ms: Date.now() - started },
        // A 5xx is an error line but not an error report: what failed is reported where it failed, and a 501 or 503
        // a handler meant is no fault.
        {
          level: status >= 500 ? "error" : status >= 400 ? "warn" : "log",
          report: false,
          ...scrub,
        },
      );
      if (inputValidation && (status === 400 || status === 422))
        logEvent("input_validation_fail", fields, { level: "warn", ...scrub });
    }
  };
}

/**
 * A `route` namer for withRequestLog from a React Router build's route table (`build.routes`): the full pattern of
 * the most specific matching route, such as `/blog/:slug`, so a log groups a route's hits whatever the slug. A
 * `.data` suffix is read as its page. Static segments outrank params, and params a splat. Undefined when nothing matches.
 * @param {Readonly<Record<string, { path?: string, parentId?: string, index?: boolean } | undefined>>} routes
 * @returns {(request: Request) => string | undefined}
 */
export function routeNamer(routes) {
  /** @param {string | undefined} id @returns {string[]} */
  const segments = (id) => {
    const route = id ? routes[id] : undefined;
    if (!route) return [];
    return [...segments(route.parentId), ...(route.path ?? "").split("/").filter(Boolean)];
  };
  const patterns = [...new Set(Object.keys(routes).map((id) => segments(id).join("/")))]
    .map((pattern) => {
      if (pattern === "") return { name: "/", test: /^\/?$/, score: 10 };
      const parts = pattern.split("/");
      const source = parts
        .map((part) => {
          if (part === "*") return "(?:/.*)?";
          const optional = part.endsWith("?");
          const bare = optional ? part.slice(0, -1) : part;
          const one = bare.startsWith(":")
            ? "/[^/]+"
            : `/${bare.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`;
          return optional ? `(?:${one})?` : one;
        })
        .join("");
      const score = parts.reduce(
        (sum, part) =>
          sum + (part === "*" ? -2 : part.startsWith(":") ? 3 : part.endsWith("?") ? 1 : 10),
        0,
      );
      return { name: `/${pattern}`, test: new RegExp(`^${source}/?$`, "i"), score };
    })
    .sort((a, b) => b.score - a.score);
  return (request) => {
    let path = new URL(request.url).pathname;
    if (path.endsWith(".data")) path = path === "/_root.data" ? "/" : path.slice(0, -5);
    return patterns.find((pattern) => pattern.test.test(path))?.name;
  };
}

/**
 * Event names from the OWASP Logging Vocabulary
 * (https://cheatsheetseries.owasp.org/cheatsheets/Logging_Vocabulary_Cheat_Sheet.html).
 */
export const OWASP_EVENTS = /* @__PURE__ */ Object.freeze({
  signInSuccess: "authn_login_success",
  signInFailure: "authn_login_fail",
  authorizationFailure: "authz_fail",
  inputValidationFailure: "input_validation_fail",
  rateLimitExceeded: "excess_rate_limit_exceeded",
  signInLinkSent: "authn_token_created",
  signOut: "session_logout",
  sessionExpired: "session_expired",
  userUpdated: "user_updated",
  userDeleted: "user_deleted",
});
