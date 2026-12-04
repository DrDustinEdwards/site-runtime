/**
 * The one reviewer address that signs in with a fixed code, for an app store's or marketplace's review (Stripe App
 * Marketplace, Google Play, the App Store). Reviewers can't read a code mailed to an inbox, and a passkey can't be handed
 * over, so the stores ask for "reusable login credentials that can bypass" a one-time code (Google Play's sign-in
 * details). This is Authgear's documented fix for passwordless review: one listed address gets a fixed code, its mail
 * is not sent, and every other address is unchanged.
 *
 * It is off unless all three are set (as secrets, so a deploy keeps them): REVIEW_SIGN_IN_EMAIL, REVIEW_SIGN_IN_CODE (six digits, not a run or
 * one digit repeated) and REVIEW_SIGN_IN_UNTIL (a date, YYYY-MM-DD, through the end of that day UTC, at most
 * REVIEW_MAX_DAYS ahead). Nothing else changes for that address: the code still goes through the email OTP plugin
 * (stored hashed, SIGN_IN_EXPIRES_IN_SECONDS), only in the browser that asked (`codeBrowser`). A code's three tries
 * reset with each code issued, so the brake on guessing is the per-address limit (three wrong codes an hour, ten a
 * day): ten tries a day at a million codes. The address is a dedicated review account the site owns, never a
 * person's, since the code is a standing credential for it until the date.
 * A set but unusable value turns it off with a warning line (`review_sign_in_off`), never on. Neither the address nor
 * the code is logged.
 */
import { logEvent } from "./log.mjs";

/** The longest a review window may be open: a review, a round of changes and a second review. */
export const REVIEW_MAX_DAYS = 30;

const DAY_MS = 86_400_000;

/** A code a person would guess first: one digit six times, or a run up or down. */
function obviousCode(/** @type {string} */ code) {
  return (
    /^(\d)\1{5}$/.test(code) ||
    "0123456789012345".includes(code) ||
    "9876543210987654".includes(code)
  );
}

/**
 * The reviewer address and its code while the window is open, else null.
 * @param {{ REVIEW_SIGN_IN_EMAIL?: string, REVIEW_SIGN_IN_CODE?: string, REVIEW_SIGN_IN_UNTIL?: string }} env
 * @param {number} [now]
 * @returns {{ email: string, code: string } | null}
 */
export function reviewSignIn(env, now = Date.now()) {
  const email = env.REVIEW_SIGN_IN_EMAIL?.trim().toLowerCase() ?? "";
  const code = env.REVIEW_SIGN_IN_CODE?.trim() ?? "";
  const until = env.REVIEW_SIGN_IN_UNTIL?.trim() ?? "";
  if (!email && !code && !until) return null;
  const off = (/** @type {string} */ reason) => {
    logEvent("review_sign_in_off", { reason }, { level: "warn" });
    return null;
  };
  if (!email || !code || !until) return off("incomplete");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return off("bad_email");
  if (!/^\d{6}$/.test(code) || obviousCode(code)) return off("weak_code");
  const end = /^\d{4}-\d{2}-\d{2}$/.test(until) ? Date.parse(`${until}T23:59:59.999Z`) : NaN;
  if (!Number.isFinite(end)) return off("bad_date");
  // A window that has closed is the normal end, not a fault: off without a line.
  if (end <= now) return null;
  if (end - now > REVIEW_MAX_DAYS * DAY_MS) return off("too_long");
  return { email, code };
}

/**
 * The fixed code when `email` is the open reviewer address and the code is a sign-in's, else undefined (the email OTP
 * plugin then makes a random one).
 * @param {Parameters<typeof reviewSignIn>[0]} env
 * @param {string} email
 * @param {string} [type]
 */
export function reviewCodeFor(env, email, type = "sign-in") {
  if (type !== "sign-in") return undefined;
  const review = reviewSignIn(env);
  return review && review.email === email.trim().toLowerCase() ? review.code : undefined;
}
