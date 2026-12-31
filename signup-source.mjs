// Which listing or integration sent a sign-up. A link there carries ?via=<source>; the first one a browser follows is kept
// in a __Host- cookie for thirty days, for the site to write on the account it makes. Each site keeps its own list.

import { privateRender } from "./edge-cache.mjs";
import { cookiePairs, hostCookie } from "./headers.mjs";

const MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

/**
 * @template {string} S
 * @param {Readonly<Record<S, string>>} sources every source a link may name, with the words for it
 * @param {string} cookie the cookie's name, without its __Host- prefix
 */
export function signupVia(sources, cookie) {
  /**
   * @param {unknown} value
   * @returns {value is S}
   */
  const isSource = (value) => typeof value === "string" && Object.hasOwn(sources, value);
  /** @param {unknown} value */
  const asSource = (value) => (isSource(value) ? value : null);
  /**
   * The source this address names.
   * @param {URL | null} url
   */
  const named = (url) => asSource(url?.searchParams.get("via"));
  /**
   * The source this browser holds, from the __Host- cookie only.
   * @param {Request} request
   */
  const held = (request) =>
    asSource(cookiePairs(request).find(([name]) => name === `__Host-${cookie}`)?.[1]);
  /**
   * The response with the cookie set, when this is a page read naming a source and the browser holds none yet.
   * @param {Request} request
   * @param {Response} response
   */
  const remember = (request, response) => {
    if (request.method !== "GET") return response;
    const via = named(new URL(request.url));
    if (!via || held(request)) return response;
    const tagged = privateRender(response);
    tagged.headers.append("Set-Cookie", hostCookie(cookie, via, { maxAge: MAX_AGE_SECONDS }));
    tagged.headers.append("Cache-Control", "no-transform");
    return tagged;
  };
  return { isSource, named, held, remember };
}
