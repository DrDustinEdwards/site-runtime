/**
 * The privacy page every network site shows: one list of numbered sections, the same headings and wording on every site,
 * with only that site's own facts filled in. A site passes what it really does and gets the page back as data; it renders
 * the sections with Capsomer's LegalDoc, each section's `html` through RichText.
 *
 * The sections follow what the law and real privacy pages ask for, and nothing else:
 * - the operator and a way to ask (Tex. Bus. & Com. Code 541.102(a)(6); GDPR art. 13(1)(a); CalOPPA, Cal. Bus. & Prof. Code 22575);
 * - what is collected and why (541.102(a)(1)-(2); art. 13(1)(c); 22575(b)(1));
 * - who receives it (541.102(a)(4)-(5); art. 13(1)(e); 22575(b)(1));
 * - how long it is kept (art. 13(2)(a));
 * - the person's choices and how to use them (541.102(a)(3); art. 13(2)(b));
 * - how Do Not Track is answered and how a change is announced (22575(b)(2), (b)(3), (b)(4)).
 * Plausible's data policy is the small-site model for the plain voice: short sentences that say what happens.
 *
 * What every Worker on this runtime does is written here once, from the code that does it, and a site turns a part off
 * only by saying so: Workers Logs at Cloudflare (7 days on the paid plan, docs: Workers Logs, Limits) with the share of
 * requests traced from the site's wrangler config, Cloudflare Web Analytics (./sites opt-in `cloudflareWebAnalytics`),
 * Sentry's scrubbed error reports (./sentry), the 404 count (./not-found) and the browser reports the site's headers
 * ask for (./csp-report). Everything else a site does is passed in as `features`, `storage` and `recipients`, in the
 * site's own words, so a page never says more than the site does.
 *
 * Only text the repository wrote goes in: every string is escaped, and the only markup a string may carry is a link,
 * `[words](https://address)`, `[words](/path)` or `[words](mailto:address)`, and `code` between backticks.
 */

import { BUSINESS_ADDRESS, BUSINESS_NAME } from "./business.mjs";
import { escapeHtml } from "./html.mjs";

/**
 * A paragraph (a string) or a bullet list (an array of strings).
 * @typedef {string | string[]} PrivacyBlock
 */

/**
 * One numbered section of the page.
 * @typedef {object} PrivacySection
 * @property {string} id The anchor, `who`, `every-visit`, ...
 * @property {string} title
 * @property {PrivacyBlock[]} blocks
 * @property {string} html The blocks as HTML, for Capsomer's RichText.
 */

/**
 * @typedef {object} PrivacyFeature A part of the site that takes something from a visitor, such as a mailing list, an
 *   account or a contact form. It is a section of its own, between "What every visit leaves" and "Cookies".
 * @property {string} id
 * @property {string} title
 * @property {PrivacyBlock[]} blocks What is taken, why, and who sees it.
 */

/**
 * @typedef {object} PrivacyStorage One cookie, or one value kept in the browser.
 * @property {string} name
 * @property {"cookie" | "local storage"} kind
 * @property {string} does What it is for, ending without a full stop.
 * @property {string} lasts How long the browser keeps it, such as "a year" or "until you sign out".
 */

/**
 * @typedef {object} PrivacyRecipient Someone besides Cloudflare and Sentry who receives something.
 * @property {string} name
 * @property {string} does What it receives and does, as a sentence's end: "takes your card payment".
 * @property {string} [policy] The address of its own privacy policy.
 */

/**
 * @typedef {object} PrivacyOptions
 * @property {string} site The name the page uses for the site, "Germomics".
 * @property {string} host The domain, "germomics.com".
 * @property {string} email Where a person writes about their information.
 * @property {string} updated The day the text last changed, YYYY-MM-DD.
 * @property {string} [operator] Who runs the site, "Foxing LLC". Leave out when the site does not say.
 * @property {string} [address] Its public mailing address; only with an operator.
 * @property {number} traces The share of requests Cloudflare traces, 0 to 1, from the site's wrangler config.
 * @property {{ except?: string } | false} [analytics] Cloudflare Web Analytics, on by default; `except` names the pages
 *   it is off on. `false` for a site that does not run it.
 * @property {boolean} [errorReports] Sentry's error reports, on by default.
 * @property {{ days: number } | false} [missingPages] The 404 count and how long it is kept (90 by default).
 * @property {boolean} [browserReports] The browser's CSP and slow-interaction reports (./csp-report), on by default.
 * @property {PrivacyFeature[]} [features]
 * @property {PrivacyStorage[]} [storage]
 * @property {PrivacyRecipient[]} [recipients]
 * @property {string[]} [retention] How long the site's own features keep things, one line each.
 * @property {string[]} [choices] The site's own ways to see, change or delete what it holds, one line each.
 */

/**
 * @typedef {object} PrivacyPolicy
 * @property {string} title
 * @property {string} updated
 * @property {PrivacySection[]} sections
 */

/** How long Cloudflare keeps Workers Logs and traces on the paid Workers plan (developers.cloudflare.com/workers/observability/logs/workers-logs). */
export const LOG_RETENTION_DAYS = 7;

const WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];

/**
 * A string as HTML: escaped, with `[words](address)` turned into a link and `code` into code. Only https:, mailto: and
 * root-relative addresses become links; any other text stays text.
 * @param {string} text
 * @returns {string}
 */
export function privacyInline(text) {
  let out = "";
  let last = 0;
  for (const match of text.matchAll(
    /\[([^\]]+)\]\(((?:https:\/\/|mailto:|\/)[^)\s]*)\)|`([^`]+)`/g,
  )) {
    out += escapeHtml(text.slice(last, match.index));
    out +=
      match[3] === undefined
        ? `<a href="${escapeHtml(match[2])}">${escapeHtml(match[1])}</a>`
        : `<code>${escapeHtml(match[3])}</code>`;
    last = match.index + match[0].length;
  }
  return out + escapeHtml(text.slice(last));
}

/**
 * @param {PrivacyBlock[]} blocks
 * @returns {string}
 */
function blocksHtml(blocks) {
  return blocks
    .map((block) =>
      Array.isArray(block)
        ? `<ul>${block.map((item) => `<li>${privacyInline(item)}</li>`).join("")}</ul>`
        : `<p>${privacyInline(block)}</p>`,
    )
    .join("");
}

/**
 * @param {string} id
 * @param {string} title
 * @param {PrivacyBlock[]} blocks
 * @returns {PrivacySection}
 */
function section(id, title, blocks) {
  return { id, title, blocks, html: blocksHtml(blocks) };
}

/**
 * "one in ten" for a share of 0.1, "every request" for 1, "" for 0. A share that is not one in a whole number up to ten
 * is a configuration this page has no wording for, so it throws instead of rounding a promise.
 * @param {number} share
 * @returns {string}
 */
function traceShare(share) {
  if (share === 0) return "";
  if (share === 1) return "every request";
  const n = Math.round(1 / share);
  if (n < 2 || n > 10 || Math.abs(1 / n - share) > 1e-9) {
    throw new RangeError(
      `privacy: traces must be 0, 1 or one in two to ten requests, got ${share}`,
    );
  }
  return `one request in ${WORDS[n]}`;
}

/**
 * The privacy page for one site.
 * @param {PrivacyOptions} options
 * @returns {PrivacyPolicy}
 */
export function privacyPolicy(options) {
  const {
    site,
    host,
    email,
    updated,
    operator,
    address,
    traces,
    analytics = {},
    errorReports = true,
    missingPages = { days: 90 },
    browserReports = true,
    features = [],
    storage = [],
    recipients = [],
    retention = [],
    choices = [],
  } = options;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(updated))
    throw new RangeError(`privacy: updated must be YYYY-MM-DD, got ${updated}`);
  if (address && !operator) throw new RangeError("privacy: an address needs an operator");
  const link = `[${email}](mailto:${email})`;

  /** @type {PrivacySection[]} */
  const sections = [];

  sections.push(
    section("who", "Who runs this site", [
      operator
        ? `${site} (${host}) is run by ${operator}${address ? `, ${address}` : ""}. Write to ${link} with any question about your information.`
        : `This is ${site} (${host}). Write to ${link} with any question about your information.`,
    ]),
  );

  const every = [];
  const traced = traceShare(traces);
  every.push(
    `Cloudflare, which serves this site, keeps a log of each request for ${LOG_RETENTION_DAYS} days. A log entry holds the page address, your IP address, the headers your browser sent and any cookies it sent with them.` +
      (traced
        ? traces === 1
          ? " Every request also gets a trace, a record of the steps the server took to answer and how long each took."
          : ` ${capitalize(traced)} also gets a trace, a record of the steps the server took to answer and how long each took.`
        : "") +
      " The site's owner reads these logs to find what went wrong. They go to no one else, and the site does not use them to count or follow readers.",
  );
  if (analytics !== false) {
    every.push(
      "Cloudflare Web Analytics counts page views and how fast pages load. It sets no cookie, and Cloudflare says it does not collect visitors' personal data." +
        (analytics.except ? ` It is off on ${analytics.except}.` : ""),
    );
  }
  if (errorReports) {
    every.push(
      "When the server hits an error, a report goes to Sentry. It says what failed and which page, by path, and carries no IP address, cookie, email address or anything else that identifies you. No Sentry script runs in your browser.",
    );
  }
  if (missingPages !== false) {
    every.push(
      `When someone asks for a page that does not exist, the site counts it by its path (nothing after a question mark), the site that linked to it and the day. The count holds no IP address and no browser name, and it is deleted after ${missingPages.days} days.`,
    );
  }
  if (browserReports) {
    every.push(
      "Your browser may report to this site that it blocked something a page tried to load, and how long its slowest click or key press took. A report names the page and the element involved and carries no IP address, cookie or identifier. It is written to the same log as above and stored nowhere else.",
    );
  }
  sections.push(section("every-visit", "What every visit leaves", [every]));

  for (const feature of features) sections.push(section(feature.id, feature.title, feature.blocks));

  sections.push(
    section("storage", "Cookies and what your browser keeps", [
      storage.length
        ? [
            ...storage.map(
              (s) =>
                `The ${s.kind === "cookie" ? `\`${s.name}\` cookie` : `\`${s.name}\` value in your browser's local storage`} ${s.does}. It lasts ${s.lasts}.`,
            ),
            "Nothing else is stored on your device.",
          ]
        : "This site sets no cookies and keeps nothing on your device.",
      "There are no advertising cookies and no cross-site tracking.",
    ]),
  );

  const who = [
    "Cloudflare runs the site: the servers, the database, the file storage, the logs and the page counts above.",
    ...(errorReports ? ["Sentry receives the error reports above."] : []),
    ...recipients.map(
      (r) =>
        `${r.name} ${r.does}.${r.policy ? ` Its [privacy policy](${r.policy}) covers what it keeps.` : ""}`,
    ),
  ];
  sections.push(section("recipients", "Who else handles your information", [who]));

  sections.push(
    section("kept", "How long it is kept", [
      [
        `Cloudflare's ${traced ? "logs and traces" : "logs"}: ${LOG_RETENTION_DAYS} days.`,
        ...(missingPages === false ? [] : [`The missing-page count: ${missingPages.days} days.`]),
        ...retention,
      ],
    ]),
  );

  const takesFromVisitors = features.length > 0;
  sections.push(
    section("choices", "Your choices", [
      takesFromVisitors
        ? `You can ask what this site holds about you, ask to correct it, or ask to delete it. Write to ${link}.`
        : `This site takes nothing from you beyond the logs and counts above, so there is no account to look up. Write to ${link} with any question.`,
      ...(choices.length ? [choices] : []),
      "This site does not sell your information and does not share it for advertising. It does not follow you from site to site, so a Do Not Track or Global Privacy Control signal changes nothing: there is nothing to turn off.",
      ...(takesFromVisitors
        ? [
            "This site is not meant for children under 13, and it does not knowingly collect their information.",
          ]
        : []),
    ]),
  );

  sections.push(
    section("changes", "Changes to this page", [
      "The date at the top shows when this page last changed. A change to what the site collects or who receives it is made here.",
    ]),
  );

  return { title: "Privacy", updated, sections };
}

/**
 * @param {string} text
 * @returns {string}
 */
function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The business that runs the network's own commercial sites and its public address, for a site that says so. */
export const PRIVACY_BUSINESS = Object.freeze({
  operator: BUSINESS_NAME,
  address: BUSINESS_ADDRESS,
});
