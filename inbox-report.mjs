/**
 * What an app reports about itself to Capsid's inbox (POST /ops/inbox/report): the things that need Dustin that live
 * only in the app's own database, for the badge in the shared AdminShell. Capsid's receiver owns the contract: a report
 * replaces the last one whole and expires after 6 hours, so an app sends its present state every cron run and sends no
 * items when nothing waits, which clears the badge. The bearer is the app's own Capsid agent key (CAPSID_AGENT_KEY),
 * with the write grant on its namespace.
 *
 * Never on a page's path: a failure is logged and returned, never thrown. Items over the receiver's limits are cut here
 * (20 items, 200-character titles, 16 KiB in all), since the receiver refuses the whole report for one item outside
 * them.
 */

import { timedFetch } from "./http.mjs";
import { errorMessage, logEvent } from "./log.mjs";

/**
 * @typedef {object} InboxItem
 * @property {string} title The app's words; cut to 200 characters.
 * @property {string} [link] On the app's own origin; the receiver refuses any other.
 * @property {string} [since] ISO time the oldest waiting thing began.
 */

/**
 * @typedef {object} ReportResult
 * @property {"skipped" | "sent" | "failed"} state
 * @property {string} detail
 */

/** Where the report goes, on Capsid's origin. */
export const INBOX_REPORT_PATH = "/ops/inbox/report";
/** The receiver's limits: items per report, characters per title, bytes per body. */
export const MAX_REPORT_ITEMS = 20;
export const MAX_REPORT_TITLE = 200;
const MAX_REPORT_LINK = 500;
export const MAX_INBOX_REPORT_BYTES = 16384;
/** Where Capsid answers unless a site names another origin (a preview Capsid). */
const CAPSID_ORIGIN = "https://mcp.dustinedwards.info";
/** How long Capsid keeps a report: an app that stops reporting stops being counted. */
export const REPORT_TTL_SECONDS = 6 * 3600;

/**
 * Capsid's origin, from the var CAPSID_ORIGIN, trailing slashes cut; read loosely, for an older config without it.
 * @param {unknown} env
 * @returns {string}
 */
export function capsidOrigin(env) {
  const configured = /** @type {{ CAPSID_ORIGIN?: unknown } | null | undefined} */ (env)
    ?.CAPSID_ORIGIN;
  const origin = typeof configured === "string" ? configured.trim() : "";
  return (origin || CAPSID_ORIGIN).replace(/\/+$/, "");
}

/**
 * Sends one report. Skipped (no request) without a key. Never throws.
 * @param {{ namespace: string, items: InboxItem[], key: string | undefined, origin?: string, fetcher?: typeof fetch }} report
 * @returns {Promise<ReportResult>}
 */
export async function reportInbox({
  namespace,
  items,
  key,
  origin = CAPSID_ORIGIN,
  fetcher = timedFetch,
}) {
  const bearer = key?.trim();
  if (!bearer) return { state: "skipped", detail: "CAPSID_AGENT_KEY is not set." };
  const body = {
    namespace,
    items: items.slice(0, MAX_REPORT_ITEMS).map(({ title, link, since }) => ({
      title: title.slice(0, MAX_REPORT_TITLE),
      ...(link ? { link: link.slice(0, MAX_REPORT_LINK) } : {}),
      ...(since ? { since: since.slice(0, MAX_REPORT_LINK) } : {}),
    })),
  };
  // The receiver answers 413 for a body over its byte limit, so the last items go first (a title is cut by characters).
  const bytes = () => new TextEncoder().encode(JSON.stringify(body)).length;
  while (body.items.length > 0 && bytes() > MAX_INBOX_REPORT_BYTES) body.items.pop();
  // An empty report clears the badge, so a list cut to nothing is a failure, never a report of nothing.
  if (items.length > 0 && body.items.length === 0)
    return { state: "failed", detail: "The items are too large to report." };
  try {
    const response = await fetcher(`${origin.replace(/\/+$/, "")}${INBOX_REPORT_PATH}`, {
      method: "POST",
      headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`Capsid answered ${response.status}`);
    return { state: "sent", detail: `${body.items.length} item(s) reported.` };
  } catch (error) {
    const detail = errorMessage(error);
    logEvent("inbox_report_failed", { namespace, error: detail }, { level: "error" });
    return { state: "failed", detail };
  }
}
