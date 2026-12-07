/**
 * The mailing list's store and unsubscribe page over a Drizzle `subscribers` table (./newsletter's SubscriberStore), so
 * a site writes only its mail and its pages. The table has `email` (unique), `unsubscribeToken` (unique),
 * `unsubscribedAt`, `confirmSentAt` and the confirmation columns `confirmed` names.
 */
import { and, eq, isNull } from "drizzle-orm";

/**
 * @typedef {object} SubscribersTable
 * @property {any} email
 * @property {any} unsubscribeToken
 * @property {any} unsubscribedAt
 * @property {any} confirmSentAt
 * @property {any} [confirmedAt]
 * @property {any} [consentedAt]
 */

/**
 * @param {any} db The site's Drizzle database.
 * @param {SubscribersTable} subscribers
 * @param {{ confirmed?: Array<"confirmedAt" | "consentedAt"> }} [options] The columns a confirmation sets to the time, the first read as "confirmed". Default both; a site with one says which.
 * @returns {import("./newsletter.mjs").SubscriberStore}
 */
export function drizzleSubscriberStore(
  db,
  subscribers,
  { confirmed = ["confirmedAt", "consentedAt"] } = {},
) {
  return {
    async find(email) {
      const [row] = await db
        .select({
          confirmedAt: subscribers[confirmed[0]],
          unsubscribedAt: subscribers.unsubscribedAt,
          confirmSentAt: subscribers.confirmSentAt,
        })
        .from(subscribers)
        .where(eq(subscribers.email, email))
        .limit(1);
      return row ?? null;
    },
    async upsertPending(email, confirmSentAt) {
      // Only confirm_sent_at changes: a pending row stays pending and an unsubscribed one stays unsubscribed until the new link is confirmed.
      await db
        .insert(subscribers)
        .values({ email, unsubscribeToken: crypto.randomUUID(), confirmSentAt })
        .onConflictDoUpdate({ target: subscribers.email, set: { confirmSentAt } });
    },
    async confirm(email, confirmSentAt, at) {
      const updated = await db
        .update(subscribers)
        .set({
          ...Object.fromEntries(confirmed.map((column) => [column, at])),
          unsubscribedAt: null,
          confirmSentAt: null,
        })
        .where(and(eq(subscribers.email, email), eq(subscribers.confirmSentAt, confirmSentAt)))
        .returning({ email: subscribers.email });
      return updated.length > 0;
    },
    async unsubscribe(token, at) {
      const updated = await db
        .update(subscribers)
        .set({ unsubscribedAt: at })
        .where(and(eq(subscribers.unsubscribeToken, token), isNull(subscribers.unsubscribedAt)))
        .returning({ email: subscribers.email });
      return updated.length > 0;
    },
  };
}

/**
 * @typedef {{ status: "confirm" | "done" | "already" | "invalid", email?: string, token?: string }} Unsubscribe
 */

/**
 * The unsubscribe page's two steps. `check` only reads (mail scanners open every link): the page asks "confirm" for a
 * live token, says "already" for one used, "invalid" for none. `unsubscribe` is the button's POST and is repeatable.
 * @param {any} db
 * @param {SubscribersTable} subscribers
 * @param {import("./newsletter.mjs").SubscriberStore} store
 */
export function unsubscribeFlow(db, subscribers, store) {
  /** @param {string | null} token @returns {Promise<Unsubscribe>} */
  async function check(token) {
    if (!token) return { status: "invalid" };
    const [row] = await db
      .select({ email: subscribers.email, unsubscribedAt: subscribers.unsubscribedAt })
      .from(subscribers)
      .where(eq(subscribers.unsubscribeToken, token))
      .limit(1);
    if (!row) return { status: "invalid" };
    if (row.unsubscribedAt) return { status: "already", email: row.email };
    return { status: "confirm", email: row.email, token };
  }
  return {
    check,
    /** @param {string | null} token @param {Date} [now] @returns {Promise<Unsubscribe>} */
    async unsubscribe(token, now = new Date()) {
      const found = await check(token);
      if (found.status !== "confirm" || !token) return found;
      await store.unsubscribe(token, now.toISOString());
      return { status: "done", email: found.email };
    },
  };
}
