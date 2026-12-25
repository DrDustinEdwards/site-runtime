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
export function scrubText(text: string, { tokenPath }?: ScrubOptions): string;
/**
 * A field that holds only a URL or a path: its query and fragment dropped, then scrubbed as text.
 * @param {string} url
 * @param {ScrubOptions} [options]
 * @returns {string}
 */
export function scrubUrl(url: string, options?: ScrubOptions): string;
/**
 * A copy of `fields` with every string scrubbed (as a URL when the key names a url or path), nested values walked,
 * Errors turned into their name and message, and the DROPPED_FIELD keys left out.
 * @param {Record<string, unknown>} fields
 * @param {ScrubOptions} [options]
 * @returns {Record<string, unknown>}
 */
export function scrubFields(fields: Record<string, unknown>, options?: ScrubOptions): Record<string, unknown>;
/**
 * Whether an error (or a cause) is the database, or R2 (whose transient errors 10001 and 10043 its docs say to
 * retry), being down for a moment.
 * @param {unknown} error
 * @returns {boolean}
 */
export function isDatabaseDown(error: unknown): boolean;
/**
 * The message of a thrown value.
 * @param {unknown} error
 * @returns {string}
 */
export function errorMessage(error: unknown): string;
/**
 * Writes one JSON line, `{ event, ...fields }` scrubbed, to the console (`console.error` for `level: "error"`,
 * `console.warn` for "warn", else `console.log`). An error line is also a Sentry report once ./sentry is loaded.
 * An error line whose `error` is D1 or R2 down for a moment (isDatabaseDown) is written as a warning instead: the
 * health check, not Sentry, watches for a database that stays down.
 * @param {string} event
 * @param {Record<string, unknown>} [fields]
 * @param {ScrubOptions & { level?: "log" | "warn" | "error", report?: boolean }} [options]
 */
export function logEvent(event: string, fields?: Record<string, unknown>, { level, report: reported, ...scrub }?: ScrubOptions & {
    level?: "log" | "warn" | "error";
    report?: boolean;
}): void;
/**
 * Sets what an error line also does beyond the console. ./sentry sets its report here, so ./log never loads the SDK
 * (a Worker that never imports ./sentry or ./worker needs no AsyncLocalStorage).
 * @param {(event: string, error: unknown, fields: Record<string, unknown>) => void} reporter
 */
export function reportErrorLines(reporter: (event: string, error: unknown, fields: Record<string, unknown>) => void): void;
/**
 * The pattern for a site's token routes beside the preview link: each match becomes `/<route>/[token]` in a log line.
 * @param {readonly string[]} [routes] path prefixes without slashes, such as "u" or "e/c"
 * @returns {RegExp}
 */
export function tokenPattern(routes?: readonly string[]): RegExp;
/**
 * React Router's `handleError` export for entry.server. A 404 and any route error response under 500 (RR's 405 for a
 * scanner's POST) are not failures and are not logged; RR's refusal of a cross-origin action (ACTION_REFUSED) is one
 * warn line, `action_refused`; any other error is one scrubbed `server_error` line with the request's fields and a
 * token route's token cut (`tokenPath`; the preview link's by default).
 * @param {ScrubOptions} [options]
 * @returns {(error: unknown, args: { request: Request }) => void}
 */
export function serverErrorHandler({ tokenPath }?: ScrubOptions): (error: unknown, args: {
    request: Request;
}) => void;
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
export function databaseDownStatus(request: Request, status: number, headers: Headers): number;
/**
 * The fields that tie a log line to its request: `request_id` (the `cf-ray` header, empty when none), `method`,
 * `path` (scrubbed, never the query) and, when given, `status` and the deployed `sha`.
 * @param {Request} request
 * @param {{ sha?: string, status?: number } & ScrubOptions} [options]
 * @returns {{ request_id: string, method: string, path: string, status?: number, sha?: string }}
 */
export function requestFields(request: Request, { sha, status, ...scrub }?: {
    sha?: string;
    status?: number;
} & ScrubOptions): {
    request_id: string;
    method: string;
    path: string;
    status?: number;
    sha?: string;
};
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
export function withRequestLog<A extends unknown[]>(handler: (request: Request, ...rest: A) => Response | Promise<Response>, { sha, route, inputValidation, ...scrub }?: {
    sha?: string | ((...rest: A) => string | undefined);
    route?: (request: Request) => string | undefined;
    inputValidation?: boolean;
} & ScrubOptions): (request: Request, ...rest: A) => Promise<Response>;
/**
 * A `route` namer for withRequestLog from a React Router build's route table (`build.routes`): the full pattern of
 * the most specific matching route, such as `/blog/:slug`, so a log groups a route's hits whatever the slug. A
 * `.data` suffix is read as its page. Static segments outrank params, and params a splat. Undefined when nothing matches.
 * @param {Readonly<Record<string, { path?: string, parentId?: string, index?: boolean } | undefined>>} routes
 * @returns {(request: Request) => string | undefined}
 */
export function routeNamer(routes: Readonly<Record<string, {
    path?: string;
    parentId?: string;
    index?: boolean;
} | undefined>>): (request: Request) => string | undefined;
export const EMAIL_PATTERN: RegExp;
/** Stripe secret, restricted and webhook-signing keys (redact.mjs SECRET_SHAPES.stripeKey). */
export const STRIPE_KEY_PATTERN: RegExp;
/**
 * Other credentials a failed call can echo (ASVS 16.2.5 and 14.2.4): an Anthropic key, a GitHub token, a signed JWT,
 * a Bearer value, a PEM or PGP private key block (to the end of the text when cut off), a Slack token or webhook URL
 * and an AWS access key id. redact.mjs is the stricter reader for text relayed from outside.
 */
export const CREDENTIAL_PATTERN: RegExp;
/** Field names dropped whole: request headers, cookies, query strings and raw console arguments. */
export const DROPPED_FIELD: RegExp;
/** A preview link's token (Carrel's /preview/<token>), cut from a logged path. */
export const PREVIEW_TOKEN: RegExp;
/** Seconds a reader or crawler is told to wait while D1 is down (`Retry-After`). */
export const DATABASE_DOWN_RETRY_AFTER: 60;
export const handleServerError: (error: unknown, args: {
    request: Request;
}) => void;
/**
 * Event names from the OWASP Logging Vocabulary
 * (https://cheatsheetseries.owasp.org/cheatsheets/Logging_Vocabulary_Cheat_Sheet.html).
 */
export const OWASP_EVENTS: Readonly<{
    signInSuccess: "authn_login_success";
    signInFailure: "authn_login_fail";
    authorizationFailure: "authz_fail";
    inputValidationFailure: "input_validation_fail";
    rateLimitExceeded: "excess_rate_limit_exceeded";
    signInLinkSent: "authn_token_created";
    signOut: "session_logout";
    sessionExpired: "session_expired";
    userUpdated: "user_updated";
    userDeleted: "user_deleted";
}>;
/**
 * `tokenPath`: a global pattern for the site's token routes with the route in its first group, such as
 * `/\/(u|p|invite)\/[^/?#\s'"]+/g`; each match becomes `/<group 1>/[token]`.
 */
export type ScrubOptions = {
    tokenPath?: RegExp;
};
