/**
 * The one way a Worker sends mail: Cloudflare Email Service's `send_email` binding
 * (developers.cloudflare.com/email-service/api/send-emails/workers-api/). Every site's mail goes through `sendEmail`,
 * so the guards below hold everywhere:
 *
 * - It never throws. A missing binding, sender or recipient comes back as `not_configured`, a refusal as the binding's
 *   own code (E_SENDER_NOT_VERIFIED, ...), each with a message.
 * - A line break in an address would start a header of the sender's choosing, so a from, to or reply-to (or a custom
 *   header's name or value) holding one is refused before the binding is called (`header_line_break`); a subject's
 *   line breaks are folded to one space.
 * - A link, token or code in the mail signs someone in, and a provider can echo the message in its error. Each of
 *   `secrets`, and every recipient, is cut out of the error before it is returned or logged.
 * - A recipient at a `.invalid` address (a test account's) is refused as `undeliverable_address` before the binding is
 *   called: such mail only bounces, which counts against the sending domain's reputation.
 * - A failure is logged once as `email_send_failed`; the body is never logged. A suppressed recipient
 *   (RECIPIENT_SUPPRESSED) is a warning, not an error: Email Service refuses it by design because mail to the address
 *   bounced or was reported as spam (developers.cloudflare.com/email-service/concepts/suppressions/).
 * - A caller that must fail when the mail is not sent throws `EmailNotSent`, which carries the code and none of the
 *   provider's words.
 */

import { logEvent } from "./log.mjs";

/**
 * An address as the binding takes it: a bare address, or one with a display name.
 * @typedef {string | { email: string; name?: string }} MailAddress
 */

/**
 * One mail, in the binding's structured form (EmailMessageBuilder).
 * @typedef {object} Mail
 * @property {MailAddress} from
 * @property {MailAddress | MailAddress[]} to
 * @property {string} subject
 * @property {string} [text]
 * @property {string} [html]
 * @property {MailAddress} [replyTo]
 * @property {Record<string, string>} [headers] Custom headers on Email Service's allowlist (List-Unsubscribe, ...).
 */

/**
 * The send_email binding (SendEmail in @cloudflare/workers-types, whatever its version's message types), or any object
 * with a send. sendEmail hands it a Mail.
 * @typedef {{ send(message: never): Promise<unknown>; }} EmailBinding
 */

/**
 * What a send came back with. `code` is the binding's own (E_SENDER_NOT_VERIFIED, ...), `not_configured` for a missing
 * binding, sender or recipient, `header_line_break` for an address holding a line break, or `unknown`. `error` has
 * every secret and recipient cut out.
 * @typedef {| { sent: true; messageId: string | null }
 * | { sent: false; code: string; error: string }} SendOutcome
 */

const LINE_BREAK = /[\r\n]/;

/**
 * The HTML Standard's "valid email address" (html.spec.whatwg.org, input type=email), the rule a browser already
 * applies to an email field, with a dot required in the domain, since a site mails only public addresses. No quotes,
 * angle brackets, spaces or line breaks can pass, and nothing past RFC 5321's 254-character path.
 */
const EMAIL_ADDRESS =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

/**
 * Whether a typed address is one a site may store and mail: the browser's own email-field rule, a dotted domain and at
 * most 254 characters. Trim it first; this does not.
 * @param {unknown} value
 * @returns {value is string}
 */
export function isEmail(value) {
  return typeof value === "string" && value.length <= 254 && EMAIL_ADDRESS.test(value);
}

/**
 * The binding's code for a recipient on the account's suppression list, with the sending domain's "Drop suppressed
 * recipients" setting off, its default. A hard bounce for a mailbox or domain that does not exist, and a complaint,
 * never expire (developers.cloudflare.com/email-service/concepts/suppressions/).
 */
export const RECIPIENT_SUPPRESSED = "E_RECIPIENT_SUPPRESSED";

/** A send that did not go out, thrown by a caller that must fail with it. Its message holds only the code. */
export class EmailNotSent extends Error {
  /** @param {string} code */
  constructor(code) {
    super(`Email not sent (${code}).`);
    this.name = "EmailNotSent";
    this.code = code;
  }
}

/**
 * Whether `error` is a send refused because the recipient is suppressed: an EmailNotSent, or anything carrying the
 * binding's code.
 * @param {unknown} error
 */
export function isRecipientSuppressed(error) {
  return (
    !!error &&
    typeof error === "object" &&
    /** @type {{ code?: unknown }} */ (error).code === RECIPIENT_SUPPRESSED
  );
}

// The binding's codes are short names (E_SENDER_NOT_VERIFIED); anything else is reported as "unknown".
const CODE = /^[\w.-]{1,64}$/;

/**
 * The code for a recipient at a `.invalid` address (RFC 2606: a name that never resolves). Test accounts use them, and
 * mail to one only bounces, which counts against the sending domain's reputation, so none is sent.
 */
export const UNDELIVERABLE = "undeliverable_address";

/** @param {string} address */
const isInvalidTld = (address) => /@[^@]*\.invalid\.?$/i.test(address);

/**
 * Each of `secrets` cut out of `text`, as `[redacted]`. Empty entries are skipped.
 * @param {string} text
 * @param {readonly (string | null | undefined)[]} [secrets]
 */
export function redact(text, secrets = []) {
  let out = text;
  for (const secret of secrets) if (secret) out = out.split(secret).join("[redacted]");
  return out;
}

/** @param {unknown} address */
function addressOf(address) {
  if (typeof address === "string") return address.trim();
  if (
    address &&
    typeof address === "object" &&
    "email" in address &&
    typeof address.email === "string"
  )
    return address.email.trim();
  return "";
}

/**
 * The address with a display name made safe: quotes and line breaks dropped, an empty name left out.
 * @param {string | { email: string; name?: string }} address
 */
function cleanAddress(address) {
  if (typeof address === "string") return address.trim();
  const name = (address.name ?? "").replace(/["\r\n]/g, "").trim();
  return name ? { email: address.email.trim(), name } : { email: address.email.trim() };
}

/**
 * @param {string} code
 * @param {string} error
 * @returns {{ sent: false; code: string; error: string }}
 */
function refused(code, error) {
  logEvent(
    "email_send_failed",
    { code, error },
    {
      level:
        code === "not_configured" || code === RECIPIENT_SUPPRESSED || code === UNDELIVERABLE
          ? "warn"
          : "error",
    },
  );
  return { sent: false, code, error };
}

/**
 * @param {EmailBinding | null | undefined} binding
 * @param {Mail} mail
 * @param {{ secrets?: readonly (string | null | undefined)[] }} [options]
 * @returns {Promise<SendOutcome>}
 */
export async function sendEmail(binding, mail, options = {}) {
  const to = Array.isArray(mail.to) ? mail.to : [mail.to];
  const recipients = to.map(addressOf);
  const from = addressOf(mail.from);
  if (!binding || typeof binding.send !== "function")
    return refused("not_configured", "no send_email binding");
  if (!from) return refused("not_configured", "no sender address");
  if (recipients.length === 0 || recipients.some((r) => !r))
    return refused("not_configured", "no recipient address");
  if (typeof mail.subject !== "string") return refused("not_configured", "no subject");
  if (recipients.some(isInvalidTld))
    return refused(UNDELIVERABLE, "a recipient is at a .invalid address");
  const names = [mail.from, ...to, ...(mail.replyTo ? [mail.replyTo] : [])].map((a) =>
    typeof a === "string" ? a : a.email,
  );
  const headerText = Object.entries(mail.headers ?? {}).flat();
  if ([...names, ...headerText].some((a) => LINE_BREAK.test(a)))
    return refused("header_line_break", "an address or header holds a line break");
  /** @type {Mail} */
  const message = {
    ...mail,
    from: cleanAddress(mail.from),
    to: Array.isArray(mail.to) ? mail.to.map(cleanAddress) : cleanAddress(mail.to),
    subject: mail.subject.replace(/[\r\n]+/g, " ").trim(),
  };
  if (mail.replyTo) message.replyTo = cleanAddress(mail.replyTo);
  try {
    const result = /** @type {{ messageId?: unknown } | null | undefined} */ (
      await binding.send(/** @type {never} */ (message))
    );
    return {
      sent: true,
      messageId: typeof result?.messageId === "string" ? result.messageId : null,
    };
  } catch (err) {
    const e = /** @type {{ code?: unknown; message?: unknown }} */ (err ?? {});
    const code = typeof e.code === "string" && CODE.test(e.code) ? e.code : "unknown";
    const text = typeof e.message === "string" ? e.message : String(err);
    return refused(code, redact(text, [...(options.secrets ?? []), ...recipients]).slice(0, 500));
  }
}
