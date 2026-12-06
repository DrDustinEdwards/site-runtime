/**
 * The small request and response helpers every site's Worker needs, once: who is asking, whether it writes, the plain
 * answers that are never cached, the outbound fetch that cannot hang, and whether this is a Worker Preview.
 */

/** How long an outbound call may take before timedFetch aborts it (ms). */
export const OUTBOUND_TIMEOUT_MS = 20_000;

/**
 * The caller as a rate-limit key: Cloudflare's edge address (`cf-connecting-ip`, never taken from the client), an IPv4
 * address as it is and an IPv6 one by its /64 (`2001-db8-0-1/64`), since one host is handed a whole /64. Without the
 * header every caller shares the key "unknown", so a request with no address fails closed into one bucket. Not for
 * Turnstile's `remoteip` or anything that needs the address itself.
 * @param {Request} request
 * @returns {string}
 */
export function clientIp(request) {
  const ip = request.headers.get("cf-connecting-ip")?.trim();
  return ip ? ipBucket(ip) : "unknown";
}

/**
 * An IPv4 address as it is; an IPv6 one as its first four groups (`::` expanded, leading zeros dropped) and `/64`,
 * and an IPv4-mapped one (`::ffff:192.0.2.1`, or in hex pairs `::ffff:c000:201`) as its IPv4 address. Written with `-`, so a log scrubber that drops
 * `prefix:ip` drops all of it.
 * @param {string} ip
 * @returns {string}
 */
export function ipBucket(ip) {
  const address = ip.toLowerCase().split("%")[0] ?? "";
  if (!address.includes(":")) return address;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(address);
  if (mapped) return /** @type {string} */ (mapped[1]);
  // The same address in hex pairs (`::ffff:c000:201`), which would otherwise pool with `::1` and `::`.
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(address);
  if (hex) {
    const [high, low] = [Number.parseInt(hex[1] ?? "0", 16), Number.parseInt(hex[2] ?? "0", 16)];
    return `${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`;
  }
  const [head = "", tail] = address.split("::");
  const front = head ? head.split(":") : [];
  const back = tail ? tail.split(":") : [];
  const groups =
    tail === undefined
      ? front
      : [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill("0"), ...back];
  return `${groups
    .slice(0, 4)
    .map((g) => (Number.parseInt(g, 16) || 0).toString(16))
    .join("-")}/64`;
}

/**
 * Whether the request can change something: any method but GET, HEAD and OPTIONS.
 * @param {Request} request
 */
export function isWrite(request) {
  return !["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase());
}

/**
 * A plain-text answer, `private, no-store`. `headers` adds or overrides.
 * @param {string} text
 * @param {number} [status]
 * @param {HeadersInit} [headers]
 */
export function textResponse(text, status = 200, headers) {
  return neverCached(text, status, "text/plain; charset=utf-8", headers);
}

/**
 * A JSON answer, `private, no-store`. `headers` adds or overrides.
 * @param {unknown} body
 * @param {number} [status]
 * @param {HeadersInit} [headers]
 */
export function jsonResponse(body, status = 200, headers) {
  return neverCached(JSON.stringify(body), status, "application/json; charset=utf-8", headers);
}

/**
 * A redirect, `private, no-store` so a move that is undone is not held in a browser. `headers` adds or overrides.
 * @param {string | URL} location
 * @param {number} [status]
 * @param {HeadersInit} [headers]
 */
export function redirectResponse(location, status = 302, headers) {
  const out = new Headers(headers);
  if (!out.has("Cache-Control")) out.set("Cache-Control", "private, no-store");
  out.set("Location", String(location));
  return new Response(null, { status, headers: out });
}

/**
 * A response's Retry-After as whole seconds (RFC 9110, 10.2.3): delta-seconds or an HTTP date, never negative; null when
 * the header is absent or unreadable.
 * @param {Headers} headers
 * @returns {number | null}
 */
export function retryAfterSeconds(headers) {
  const raw = headers.get("Retry-After")?.trim() ?? "";
  if (/^\d{1,9}$/.test(raw)) return Number(raw);
  const date = raw ? Date.parse(raw) : Number.NaN;
  return Number.isFinite(date) ? Math.max(0, Math.ceil((date - Date.now()) / 1000)) : null;
}

/**
 * The media type of a Content-Type value: what is before the first `;`, trimmed and lowercased; "" for none.
 * @param {string | null | undefined} value
 * @returns {string}
 */
export function mediaType(value) {
  return (value ?? "").split(";")[0].trim().toLowerCase();
}

/**
 * The coding to compress an answer with for this reader: br, else gzip, else null (RFC 9110 12.5.3; a q of 0 refuses,
 * `*` stands for any coding not named). The reader's own header is `request.cf.clientAcceptEncoding`: Cloudflare
 * rewrites the Accept-Encoding a Worker sees (developers.cloudflare.com/workers/runtime-apis/request/), so read alone
 * it hands br to a reader who takes only gzip.
 * @param {Request | undefined} request
 * @returns {"br" | "gzip" | null}
 */
export function acceptedEncoding(request) {
  const cf = /** @type {{ clientAcceptEncoding?: string } | undefined} */ (
    /** @type {any} */ (request)?.cf
  );
  const header = cf?.clientAcceptEncoding ?? request?.headers.get("Accept-Encoding") ?? "";
  /** @type {Map<string, number>} */
  const weights = new Map();
  for (const part of header.toLowerCase().split(",")) {
    const [name, ...params] = part.split(";").map((piece) => piece.trim());
    if (!name) continue;
    const q = params.find((param) => param.startsWith("q="));
    weights.set(name, q ? Number(q.slice(2)) : 1);
  }
  const takes = (/** @type {string} */ coding) =>
    (weights.get(coding) ?? weights.get("*") ?? 0) > 0;
  return takes("br") ? "br" : takes("gzip") ? "gzip" : null;
}

/**
 * @param {string} body
 * @param {number} status
 * @param {string} type
 * @param {HeadersInit | undefined} extra
 */
function neverCached(body, status, type, extra) {
  const headers = new Headers({ "Content-Type": type, "Cache-Control": "private, no-store" });
  for (const [name, value] of new Headers(extra)) headers.set(name, value);
  return new Response(body, { status, headers });
}

/**
 * fetch with a timeout: a hung upstream would otherwise hold the request until the runtime cuts it off. A caller's own
 * signal wins.
 * @type {typeof fetch}
 */
export const timedFetch = (input, init) =>
  fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(OUTBOUND_TIMEOUT_MS) });

/**
 * One request of a live check: never followed, under a timeout that covers the body too, with `userAgent` unless
 * `init` names one. Never throws: a request that fails is `res: null` and `why`, one line.
 * @param {string} url
 * @param {RequestInit} init
 * @param {{ userAgent: string, timeoutMs: number }} options
 * @returns {Promise<{ res: Response, why: "" } | { res: null, why: string }>}
 */
export async function probeFetch(url, init, { userAgent, timeoutMs }) {
  // Headers, not a spread: init.headers may be a Headers object, whose entries a spread drops.
  const headers = new Headers(init.headers);
  if (!headers.has("user-agent")) headers.set("user-agent", userAgent);
  try {
    const res = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      ...init,
      headers,
    });
    return { res, why: "" };
  } catch (error) {
    const failure =
      /** @type {{ name?: string, message?: string, cause?: { code?: string } } | null} */ (error);
    if (failure?.name === "TimeoutError")
      return { res: null, why: `no answer in ${timeoutMs / 1000} s` };
    return { res: null, why: String(failure?.cause?.code ?? failure?.message ?? error) };
  }
}

/**
 * A fetch that also stops when `signal` aborts (a reader who closed the stream, an MCP call canceled), keeping
 * timedFetch's timeout. `fetcher` (default timedFetch) is the fetch underneath.
 * @param {AbortSignal | undefined} signal
 * @param {typeof fetch} [fetcher]
 * @returns {typeof fetch}
 */
export function fetchUntil(signal, fetcher = timedFetch) {
  if (!signal) return fetcher;
  return (input, init) =>
    fetcher(input, {
      ...init,
      signal: AbortSignal.any([init?.signal ?? AbortSignal.timeout(OUTBOUND_TIMEOUT_MS), signal]),
    });
}

/**
 * True on a Cloudflare Worker Preview, where wrangler's `previews.vars.PREVIEW` is "1". Production carries "" or no
 * value. (Not Carrel's /preview links, which share the word.)
 * @param {{ PREVIEW?: string }} env
 */
export function isWorkerPreview(env) {
  return env.PREVIEW === "1";
}

/**
 * The origin the site is served at today, for what tells another site about a page: the `PUBLIC_ORIGIN` var when set
 * (a site still on workers.dev), else `canonical`.
 * @param {{ PUBLIC_ORIGIN?: string }} env
 * @param {string} canonical
 */
export function publicOrigin(env, canonical) {
  return new URL(env.PUBLIC_ORIGIN || canonical).origin;
}
