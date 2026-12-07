/**
 * The stable id of a person: `p_` and 20 hex characters. The address is trimmed and lowercased first.
 * @param {{ AUDIT_PRINCIPAL_KEY?: string, AUDIT_SIGNING_KEY?: string }} env
 * @param {string} email
 * @returns {Promise<string>}
 */
export function principalId(env: {
    AUDIT_PRINCIPAL_KEY?: string;
    AUDIT_SIGNING_KEY?: string;
}, email: string): Promise<string>;
/**
 * `text` with every email address replaced by its principal id: a caller's audit name (`access:<email>`) becomes
 * `access:p_<id>`. A text with no address is returned as it is.
 * @param {{ AUDIT_PRINCIPAL_KEY?: string, AUDIT_SIGNING_KEY?: string }} env
 * @param {string} text
 * @returns {Promise<string>}
 */
export function withoutEmails(env: {
    AUDIT_PRINCIPAL_KEY?: string;
    AUDIT_SIGNING_KEY?: string;
}, text: string): Promise<string>;
/**
 * A log row's caller, with the address its principal id stands for when the page knows it (`access:p_<id>` and an admin).
 * @param {string} caller @param {Map<string, string>} people
 */
export function callerCell(caller: string, people: Map<string, string>): string;
/**
 * The principal ids of the admins and the signed-in person, so the page can name the people the log keeps only as ids.
 * @param {Partial<import("./audit-log.mjs").AuditEnv> & { ADMIN_EMAIL?: string, CO_OWNER_EMAILS?: string }} env @param {string} email
 */
export function knownPeople(env: Partial<import("./audit-log.mjs").AuditEnv> & {
    ADMIN_EMAIL?: string;
    CO_OWNER_EMAILS?: string;
}, email: string): Promise<Map<string, string>>;
export function scrubEmails(text: string): string;
