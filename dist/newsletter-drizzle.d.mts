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
export function drizzleSubscriberStore(db: any, subscribers: SubscribersTable, { confirmed }?: {
    confirmed?: Array<"confirmedAt" | "consentedAt">;
}): import("./newsletter.mjs").SubscriberStore;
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
export function unsubscribeFlow(db: any, subscribers: SubscribersTable, store: import("./newsletter.mjs").SubscriberStore): {
    check: (token: string | null) => Promise<Unsubscribe>;
    /** @param {string | null} token @param {Date} [now] @returns {Promise<Unsubscribe>} */
    unsubscribe(token: string | null, now?: Date): Promise<Unsubscribe>;
};
export type SubscribersTable = {
    email: any;
    unsubscribeToken: any;
    unsubscribedAt: any;
    confirmSentAt: any;
    confirmedAt?: any;
    consentedAt?: any;
};
export type Unsubscribe = {
    status: "confirm" | "done" | "already" | "invalid";
    email?: string;
    token?: string;
};
