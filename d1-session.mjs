/**
 * Read replication (https://developers.cloudflare.com/d1/best-practices/read-replication/): D1 serves a read from the
 * copy nearest the Worker only inside a session; a query made without one goes to the primary. A page the Workers
 * cache stores is drawn in the reader's city, and a cron runs wherever Cloudflare has room, so their reads crossed the
 * country, or an ocean, to the primary every time.
 *
 * The session starts "first-primary": its first query is answered by the primary, and every later one by a copy at
 * least that new (D1's sessions are sequentially consistent). So a page drawn right after an admin write and its purge
 * can never show the older data, and the edge never keeps a stale page for its day. Writes still go to the primary.
 * With read replication off, every query goes to the primary as before: the Sessions API is safe either way.
 */
export const D1_SESSION_START = "first-primary";

/**
 * A D1 binding whose reads and batches run in one session, opened on first use: `prepare` and `batch` go through the
 * session; everything else (`exec`, `dump`, `withSession`) is the binding's own. A binding without `withSession` (a
 * test double, an older runtime) is returned as it is.
 * @template D
 * @param {D} db
 * @returns {D}
 */
export function nearestReads(db) {
  const binding = /** @type {any} */ (db);
  if (typeof binding?.withSession !== "function") return db;
  /** @type {any} */
  let session;
  const open = () => (session ??= binding.withSession(D1_SESSION_START));
  return new Proxy(binding, {
    get(target, key) {
      if (key === "prepare") return (/** @type {string} */ query) => open().prepare(query);
      if (key === "batch") return (/** @type {unknown[]} */ statements) => open().batch(statements);
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

/** The D1 bindings a site's env holds by default: `DB`. */
export const D1_BINDINGS = /** @type {const} */ (["DB"]);

/**
 * The env with each named D1 binding read through nearestReads. A new object: the Worker's own env is untouched.
 * @template E
 * @param {E} env
 * @param {readonly string[]} [names]
 * @returns {E}
 */
export function withNearestReads(env, names = D1_BINDINGS) {
  const bound = /** @type {Record<string, unknown>} */ (env);
  if (!names.some((name) => typeof (/** @type {any} */ (bound[name])?.withSession) === "function"))
    return env;
  const out = /** @type {Record<string, unknown>} */ ({ ...bound });
  for (const name of names) if (bound[name] !== undefined) out[name] = nearestReads(bound[name]);
  return /** @type {E} */ (out);
}
