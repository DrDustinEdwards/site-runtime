/**
 * Tells Zod never to try compiling code. Zod 4 probes whether it may with a caught `new Function("")` when a schema
 * is created, and skips the probe when its global config says `jitless` (zod v4/core/util.js, allowsEval; the config
 * is at globalThis.__zod_globalConfig). A site's policy refuses script text, so the probe can only fail, and each try
 * is a Content-Security-Policy report.
 *
 * Importing this module sets the flag: import it before any module that builds a Zod schema when that module can run
 * ahead of `startPage()` (which imports it too).
 */
(/** @type {{ __zod_globalConfig?: Record<string, unknown> }} */ (
  /** @type {unknown} */ (globalThis)
).__zod_globalConfig ??= {}).jitless = true;

export {};
