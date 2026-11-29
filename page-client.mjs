/**
 * The one call every client entry makes first, so every page starts the same way: the Trusted Types default policy
 * (./trusted-types) and INP attribution (./vitals-client). A site with several entries on one page calls it in each;
 * the second call does nothing.
 *
 * It also tells Zod never to try compiling code. Zod 4 probes whether it may compile its parsers with a caught
 * `new Function("")`, and skips the probe when its global config says `jitless` (zod v4/core/util.js, allowsEval;
 * the config lives at globalThis.__zod_globalConfig, which `z.config()` writes). Every site's policy refuses script
 * text, so the probe can only fail, and each try is a Content-Security-Policy report. Either load order works: Zod
 * runs the probe only at its first parse, after startPage().
 */

import "./zod-jitless.mjs";
import { installTrustedTypes } from "./trusted-types.mjs";

const STARTED = Symbol.for("@dustinedwards/site-runtime/page-client");

/**
 * Starts the page: the default policy now, INP reporting once the page has loaded. False when already started.
 * @param {{ endpoint?: string }} [options] the report receiver: CSP_REPORT_PATH (/csp-report) unless the site's is elsewhere
 */
export function startPage(options = {}) {
  const g = /** @type {Record<symbol, unknown>} */ (/** @type {unknown} */ (globalThis));
  if (g[STARTED]) return false;
  g[STARTED] = true;
  installTrustedTypes(options);
  // INP reporting loads after the page has: web-vitals "should be deferred until after other user-impacting code has
  // loaded" (web-vitals README, "Overview"). As its own chunk it stays out of every page's first download. A chunk
  // that fails to load costs only the report.
  const inp = () => {
    import("./vitals-client.mjs").then(
      ({ reportInp }) => reportInp(options),
      () => {},
    );
  };
  if (document.readyState === "complete") inp();
  else addEventListener("load", inp, { once: true });
  return true;
}
