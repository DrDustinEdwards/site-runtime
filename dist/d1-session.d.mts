/**
 * A D1 binding whose reads and batches run in one session, opened on first use: `prepare` and `batch` go through the
 * session; everything else (`exec`, `dump`, `withSession`) is the binding's own. A binding without `withSession` (a
 * test double, an older runtime) is returned as it is.
 * @template D
 * @param {D} db
 * @returns {D}
 */
export function nearestReads<D>(db: D): D;
/**
 * The env with each named D1 binding read through nearestReads. A new object: the Worker's own env is untouched.
 * @template E
 * @param {E} env
 * @param {readonly string[]} [names]
 * @returns {E}
 */
export function withNearestReads<E>(env: E, names?: readonly string[]): E;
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
export const D1_SESSION_START: "first-primary";
/** The D1 bindings a site's env holds by default: `DB`. */
export const D1_BINDINGS: readonly ["DB"];
