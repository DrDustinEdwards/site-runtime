/**
 * How a person signs in to any of the family's sites: Better Auth options a site spreads into its own betterAuth({ ... })
 * (passkeys first, an emailed link before a passkey exists, social sign-in only where an app wants it). Admins come
 * through Cloudflare Access (`./access`). Async, because Apple's secret is signed with WebCrypto; build once per isolate.
 *
 * - Passkey: the relying party is the host of BETTER_AUTH_URL. The site needs PASSKEY_OVERRIDES (`./headers`) or OSHP's
 *   Permissions-Policy refuses every passkey sign-in. New passkeys are discoverable (residentKey "required").
 * - Email link and code: no passwords. One mail carries a link (signs in the browser that opens it) and a six-digit
 *   code (typed into the tab that asked). Both work once, last SIGN_IN_EXPIRES_IN_SECONDS, and are stored hashed. Three
 *   wrong codes spend the code; wrong codes also count against the address across links (CODE_EMAIL_RULES). The OTP
 *   plugin's own send endpoints are off (disabledPaths), so the Turnstile check and rate limit cover every mail.
 * - A code works only in the browser that asked (`codeBrowser`): the mailing request sets a signed CODE_COOKIE whose
 *   random value's SHA-256 is stored beside the code. A code with no cookie, or another browser's, is refused (400
 *   CODE_OTHER_BROWSER) before it is read, so it spends no tries (NIST SP 800-63B-4 3.2.5). The link is not bound (a
 *   long random token, opened in the mail app's browser by design). `appCode` is bound the same way.
 * - The mailed URL is the site's confirm page (`confirmPath`), not Better Auth's link: that is a GET that signs in, so a
 *   mail scanner would spend it. The page's route action passes a POST to confirmSignInLink (`./sign-in-link.mjs`).
 * - Per address as well as per IP (`emailLimiter`, the RateLimiter Durable Object): five mails an hour, three wrong codes
 *   an hour and ten a day, ten failed passkey or social sign-ins an hour, 100 a month per passkey (NIST SP 800-63B-4).
 *   Checked before hooks, so the form's auth.api call and a POST to /api/auth spend the same budget. A failing counter
 *   lets a mail or passkey through but refuses a typed code, the one thing a guesser can try a million of.
 * - The mail must carry the `url` untouched and the `code` as text, and say they last SIGN_IN_EXPIRES_IN_WORDS. Neither
 *   is ever logged: each signs in, so a send error must have them cut out.
 * - `appCode: true` (with `sendSignInCode`): a phone app cannot open the link or show Turnstile, so it asks for a code
 *   alone at APP_CODE_PATH and signs in at SIGN_IN_CODE_PATH; every other email OTP path stays off. With no Turnstile in
 *   front, it is held to three a minute per address (APP_CODE_RATE_LIMIT).
 * - `social: true`: `databaseHooks.account` blank Google's and Apple's tokens on every account write. A site with its
 *   own hooks merges them: `databaseHooks: { ...signIn.databaseHooks, user }`. Apple comes with Google: an iPhone app
 *   offering Google sign-in must offer Apple's too.
 * - Turnstile on the email link needs both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY; without both the link request
 *   fails closed (503 TURNSTILE_NOT_SET). `turnstile: "off-until-keys"` lets it through with a warning line.
 * - Fresh: sensitive changes need a sign-in in the last FRESH_SECONDS (freshAge, plus a before hook for passkey delete
 *   and email change, which Better Auth leaves out). A site's own risky routes call requireFreshSession.
 * - Sessions end SESSION_SECONDS (30 days) after sign-in (sliding refresh is off) and after SESSION_IDLE_SECONDS
 *   (7 days) unused (`sessionIdlePlugin`: `updatedAt` moves on reads at most every SESSION_TOUCH_SECONDS).
 * - A changed email or a recovery ends every other session; deleting the account ends them all. Every auth event is
 *   logged, and every change to how a person signs in is told to them (`./sign-in-account.mjs`); a failed notice is
 *   logged and the change stands.
 * - Accounts are joined only by a signed-in person (linkSocial), never by a matching email at sign-in: the recurring
 *   takeover path.
 * - Store review: REVIEW_SIGN_IN_EMAIL, REVIEW_SIGN_IN_CODE and REVIEW_SIGN_IN_UNTIL give one reviewer address a fixed
 *   code and send it no mail, until a date (`./sign-in-review.mjs`); every rule above still holds for that code.
 * - Rate limits live in the site's D1 (`session`, `rateLimit`), never KV, which is eventually consistent: a sign-out
 *   would take up to a minute to hold and a count could be lost.
 */
import { passkey } from "@better-auth/passkey";
import { APIError } from "better-auth/api";
import { captcha, emailOTP, magicLink } from "better-auth/plugins";

import { appleClientSecret } from "./apple-secret.mjs";
import { logEvent } from "./log.mjs";
import { isRecipientSuppressed } from "./email.mjs";
import { FRESH_SECONDS, knownProvider } from "./sign-in-account.mjs";
import { codeBrowser } from "./sign-in-code.mjs";
import { reviewCodeFor } from "./sign-in-review.mjs";
import { accountEvents } from "./sign-in-events.mjs";
import { emailLimit, providerAddress } from "./sign-in-limit.mjs";
import {
  APP_CODE_PATH,
  APP_CODE_RATE_LIMIT,
  SESSION_SECONDS,
  TURNSTILE_OFF_UNTIL_KEYS,
} from "./sign-in-limits.mjs";
import {
  NO_DISPOSABLE,
  SESSION_FIELDS,
  SIGN_OUT_CLEARS,
  noTurnstile,
  sessionIdlePlugin,
  sessionTouchPlugin,
} from "./sign-in-plugins.mjs";
import {
  CONFIRM_PATH,
  SIGN_IN_EXPIRES_IN_SECONDS,
  UNDELIVERABLE_EMAIL,
  confirmLinkURL,
} from "./sign-in-link.mjs";

/**
 * @typedef {object} SignInEnv
 * @property {string} BETTER_AUTH_URL
 * @property {string} [TURNSTILE_SITE_KEY]
 * @property {string} [TURNSTILE_SECRET_KEY]
 * @property {string} [GOOGLE_CLIENT_ID]
 * @property {string} [GOOGLE_CLIENT_SECRET]
 * @property {string} [APPLE_CLIENT_ID]
 * @property {string} [APPLE_TEAM_ID]
 * @property {string} [APPLE_KEY_ID]
 * @property {string} [APPLE_PRIVATE_KEY]
 */

/**
 * The hook that blanks an account row's OAuth tokens before Better Auth writes it.
 * @typedef {object} NoOAuthTokensHook
 * @property {() => Promise<{ data: { accessToken: null; refreshToken: null; idToken: null; accessTokenExpiresAt: null; refreshTokenExpiresAt: null; }; }>} before
 */

export {
  CONFIRM_PATH,
  EMAIL_CONFIRM_PATH,
  SIGN_IN_EXPIRES_IN_SECONDS,
  SIGN_IN_EXPIRES_IN_WORDS,
  SIGN_IN_PATH,
  SIGN_IN_LINK_WORDS,
  confirmEmailLink,
  confirmSignInLink,
  emailConfirmURL,
  emailLinkResult,
  signInLinkProblem,
} from "./sign-in-link.mjs";
export {
  AUTH_EVENTS_DEVICE_SQL,
  AUTH_EVENTS_SQL,
  DEVICE_COOKIE,
  SESSION_DETAILS_SQL,
  SESSION_TOUCH_SECONDS,
  FRESH_SECONDS,
  PASSKEY_OFFER_DAYS,
  SECURITY_NOTICE_KINDS,
  SessionNotFresh,
  accountPasskeys,
  accountSessions,
  coarseLocation,
  deviceName,
  dismissPasskeyOffer,
  needsSecondPasskey,
  passkeyLabel,
  passkeyLastUsed,
  passkeyProvider,
  passkeyRows,
  requireFreshSession,
  revokeSessionById,
  securityHistory,
  sessionIsFresh,
  sessionLookup,
  sessionRows,
  sessionTouch,
  shouldOfferPasskey,
} from "./sign-in-account.mjs";
export {
  APP_CODE_PATH,
  APP_CODE_RATE_LIMIT,
  CODE_EMAIL_RULES,
  LINK_EMAIL_RULES,
  PASSKEY_FAILURE_RULES,
  SESSION_IDLE_SECONDS,
  SESSION_SECONDS,
  SIGN_IN_CODE_PATH,
  SIGN_IN_FAILURE_RULES,
  TURNSTILE_OFF_UNTIL_KEYS,
} from "./sign-in-limits.mjs";
export { pruneAuthEvents, pruneAuthEventsJob, pruneExpiredAuth } from "./sign-in-prune.mjs";

/** @import { BetterAuthPlugin } from "better-auth" */
/** @typedef {import("./sign-in-link.mjs").EmailLinkProblem} EmailLinkProblem */
/** @typedef {import("./sign-in-link.mjs").SignInLinkProblem} SignInLinkProblem */
/** @typedef {import("./sign-in-account.mjs").AccountPasskey} AccountPasskey */
/** @typedef {import("./sign-in-account.mjs").AccountSession} AccountSession */
/** @typedef {import("./sign-in-account.mjs").D1Like} D1Like */
/** @typedef {import("./sign-in-account.mjs").NoticeDetail} NoticeDetail */
/** @typedef {import("./sign-in-account.mjs").SecurityHistoryEntry} SecurityHistoryEntry */
/** @typedef {import("./sign-in-account.mjs").SecurityNoticeKind} SecurityNoticeKind */
/** @typedef {import("./sign-in-account.mjs").SessionLookup} SessionLookup */

/** What every account write stores in place of Google's and Apple's tokens (`social: true`). */
const NO_OAUTH_TOKENS = Object.freeze({
  accessToken: null,
  refreshToken: null,
  idToken: null,
  accessTokenExpiresAt: null,
  refreshTokenExpiresAt: null,
});

/** The email OTP plugin's endpoints that are off: every one that mails or reads a code outside the link request. */
const OTP_OFF_PATHS = [
  APP_CODE_PATH,
  "/email-otp/check-verification-otp",
  "/email-otp/verify-email",
  "/email-otp/request-password-reset",
  "/email-otp/reset-password",
  "/forget-password/email-otp",
  "/email-otp/request-email-change",
  "/email-otp/change-email",
];

/**
 * @typedef {(data: { email: string, url: string, token: string, code: string }, ctx?: unknown) => Promise<void> | void} SendMagicLink
 * @typedef {(data: { email: string, code: string }, ctx?: unknown) => Promise<void> | void} SendSignInCode
 * @typedef {import("./sign-in-account.mjs").SendSecurityNotice} SendSecurityNotice
 */

/** A sign-in code made for the reviewer address and not mailed: the line names neither the address nor the code. */
function reviewMailSkipped() {
  logEvent("review_sign_in_code_issued");
}

/**
 * The Turnstile site key when the check on the email link is on, else null (the form then shows no widget).
 * @param {{ TURNSTILE_SITE_KEY?: string, TURNSTILE_SECRET_KEY?: string }} env
 */
export function turnstileSiteKey(env) {
  return env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY ? env.TURNSTILE_SITE_KEY : null;
}

/**
 * @param {{
 *   BETTER_AUTH_URL: string,
 *   TURNSTILE_SITE_KEY?: string, TURNSTILE_SECRET_KEY?: string,
 *   GOOGLE_CLIENT_ID?: string, GOOGLE_CLIENT_SECRET?: string,
 *   APPLE_CLIENT_ID?: string, APPLE_TEAM_ID?: string, APPLE_KEY_ID?: string, APPLE_PRIVATE_KEY?: string,
 *   REVIEW_SIGN_IN_EMAIL?: string, REVIEW_SIGN_IN_CODE?: string, REVIEW_SIGN_IN_UNTIL?: string,
 * }} env
 * @param {{
 *   siteName: string, sendMagicLink: SendMagicLink, social?: boolean, appCode?: boolean, sendSignInCode?: SendSignInCode,
 *   confirmPath?: string, emailLimiter?: Parameters<typeof import("./rate-limit/index.mjs").limit>[0], sendSecurityNotice?: SendSecurityNotice,
 *   eventsDb?: import("./sign-in-account.mjs").D1Like, turnstile?: typeof TURNSTILE_OFF_UNTIL_KEYS,
 *   sessionDetails?: boolean, turnstileHostnames?: string[],
 * }} site
 * @returns {Promise<{ emailAndPassword: { enabled: false }; plugins: [ ReturnType<typeof magicLink>, ReturnType<typeof emailOTP>, ReturnType<typeof passkey>, ...BetterAuthPlugin[], ]; disabledPaths: string[]; socialProviders: { google?: { clientId: string; clientSecret: string; mapProfileToUser: (profile: { email?: unknown }) => Promise<Record<string, never>> }; apple?: { clientId: string; clientSecret: string; mapProfileToUser: (profile: { email?: unknown }) => Promise<Record<string, never>> } }; account: { accountLinking: { enabled: true; disableImplicitLinking: true } }; session: { expiresIn: typeof SESSION_SECONDS; disableSessionRefresh: true; freshAge: typeof FRESH_SECONDS; additionalFields?: { location: { type: "string"; required: false; input: false }; deviceId: { type: "string"; required: false; input: false; returned: false } } }; databaseHooks?: { account: { create: NoOAuthTokensHook; update: NoOAuthTokensHook } }; rateLimit: { enabled: true; storage: "database"; customRules?: Record<string, { window: number; max: number }> }; advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } }; trustedOrigins: string[] }>}
 */
export async function signInOptions(
  env,
  {
    siteName,
    sendMagicLink,
    social = false,
    appCode = false,
    sendSignInCode,
    confirmPath = CONFIRM_PATH,
    emailLimiter,
    sendSecurityNotice,
    eventsDb,
    turnstile,
    sessionDetails = false,
    turnstileHostnames,
  },
) {
  if (turnstile !== undefined && turnstile !== TURNSTILE_OFF_UNTIL_KEYS)
    throw new Error(`turnstile is "${TURNSTILE_OFF_UNTIL_KEYS}" or left out`);
  if (appCode && typeof sendSignInCode !== "function")
    throw new Error("appCode: true needs sendSignInCode to mail the code");
  if (!confirmPath.startsWith("/") || confirmPath.startsWith("//"))
    throw new Error("confirmPath is a path on the site");
  const url = new URL(env.BETTER_AUTH_URL);
  const otp = emailOTP({
    expiresIn: SIGN_IN_EXPIRES_IN_SECONDS,
    allowedAttempts: 3,
    storeOTP: "hashed",
    // The reviewer address's fixed code while its window is open (`./sign-in-review.mjs`); undefined makes a random one.
    generateOTP: ({ email, type }) => reviewCodeFor(env, email, type),
    // Only called through APP_CODE_PATH (open only with appCode). Only a sign-in code is mailed.
    sendVerificationOTP: async ({ email, otp: code, type }, ctx) => {
      if (!appCode || !sendSignInCode)
        throw new Error("sign-in codes are sent only with the sign-in link");
      if (type !== "sign-in") return;
      if (reviewCodeFor(env, email)) return reviewMailSkipped();
      await refuseUndeliverable(sendSignInCode({ email, code }, ctx));
    },
  });
  const link = magicLink({
    expiresIn: SIGN_IN_EXPIRES_IN_SECONDS,
    storeToken: "hashed",
    // One request, one mail: the link's request makes the code through the plugin's server-only endpoint, so it is
    // stored the plugin's way (hashed, with its attempt count) and replaces the last.
    sendMagicLink: async (data, ctx) => {
      const context = /** @type {{ context: unknown }} */ (/** @type {unknown} */ (ctx)).context;
      const code = await otp.endpoints.createVerificationOTP({
        body: { email: data.email, type: "sign-in" },
        // @ts-expect-error the endpoint context Better Auth hands a plugin's hook
        context,
      });
      // The reviewer's code is the fixed one it was given: nobody reads that inbox, so nothing is mailed.
      if (reviewCodeFor(env, data.email)) return reviewMailSkipped();
      await refuseUndeliverable(
        sendMagicLink(
          {
            email: data.email,
            url: confirmLinkURL(data.url, confirmPath),
            token: data.token,
            code,
          },
          ctx,
        ),
      );
    },
  });
  /** @type {[ReturnType<typeof magicLink>, ReturnType<typeof emailOTP>, ReturnType<typeof passkey>, ...BetterAuthPlugin[]]} */
  const plugins = [
    link,
    otp,
    passkey({
      rpID: url.hostname,
      rpName: siteName,
      origin: url.origin,
      authenticatorSelection: { residentKey: "required", userVerification: "preferred" },
      registration: {
        afterVerification: ({ ctx, verification }) => {
          const name = knownProvider(
            verification.registrationInfo?.aaguid,
            ctx.headers?.get("user-agent"),
          );
          return name ? { name } : undefined;
        },
      },
    }),
    SIGN_OUT_CLEARS,
    NO_DISPOSABLE,
    accountEvents(siteName, sendSecurityNotice, eventsDb ?? null, sessionDetails),
  ];
  plugins.push(sessionTouchPlugin(sessionDetails), sessionIdlePlugin());
  if (turnstileSiteKey(env) && env.TURNSTILE_SECRET_KEY) {
    plugins.push(
      captcha({
        provider: "cloudflare-turnstile",
        secretKey: env.TURNSTILE_SECRET_KEY,
        endpoints: ["/sign-in/magic-link"],
        // A token minted on another host is refused (ASVS 5 v13.x, Cloudflare's hostname check): the widget runs on the
        // page that posts here, and the auth origin is that page's origin (cookies and passkeys depend on it).
        allowedHostnames: turnstileHostnames ?? [new URL(env.BETTER_AUTH_URL).hostname],
      }),
    );
  } else plugins.push(noTurnstile(turnstile === TURNSTILE_OFF_UNTIL_KEYS));
  plugins.push(codeBrowser(), emailLimit(emailLimiter));

  const mapProfileToUser = providerAddress(emailLimiter);
  /** @type {Record<string, { clientId: string, clientSecret: string, mapProfileToUser: typeof mapProfileToUser }>} */
  const socialProviders = {};
  if (social && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    socialProviders.google = {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      mapProfileToUser,
    };
  }
  const appleSecret = social ? await appleClientSecret(env) : null;
  if (appleSecret && env.APPLE_CLIENT_ID) {
    socialProviders.apple = {
      clientId: env.APPLE_CLIENT_ID,
      clientSecret: appleSecret,
      mapProfileToUser,
    };
  }

  const noTokens = { before: async () => ({ data: { ...NO_OAUTH_TOKENS } }) };
  return {
    emailAndPassword: { enabled: false },
    plugins,
    disabledPaths: appCode
      ? OTP_OFF_PATHS.filter((path) => path !== APP_CODE_PATH)
      : [...OTP_OFF_PATHS],
    socialProviders,
    account: { accountLinking: { enabled: true, disableImplicitLinking: true } },
    session: {
      expiresIn: SESSION_SECONDS,
      disableSessionRefresh: true,
      freshAge: FRESH_SECONDS,
      ...(sessionDetails ? { additionalFields: SESSION_FIELDS } : {}),
    },
    ...(social ? { databaseHooks: { account: { create: noTokens, update: noTokens } } } : {}),
    rateLimit: appCode
      ? {
          enabled: true,
          storage: "database",
          customRules: { [APP_CODE_PATH]: { ...APP_CODE_RATE_LIMIT } },
        }
      : { enabled: true, storage: "database" },
    advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
    // Apple returns to the site with a form POST from its own origin.
    trustedOrigins: socialProviders.apple ? ["https://appleid.apple.com"] : [],
  };
}

/**
 * Awaits a sign-in mail's send. A recipient on Email Service's suppression list (`./email` EmailNotSent, or anything
 * with its code) becomes a 422 UNDELIVERABLE_EMAIL; any other failure is thrown as it came.
 * @param {unknown} sending a promise of the send, or what a synchronous sender returned
 */
async function refuseUndeliverable(sending) {
  try {
    await sending;
  } catch (error) {
    if (!isRecipientSuppressed(error)) throw error;
    throw new APIError("UNPROCESSABLE_ENTITY", {
      code: UNDELIVERABLE_EMAIL,
      message: "Email to this address can't be delivered.",
    });
  }
}

/** Which buttons a sign-in page shows, for its loader to hand the page. */
/** @param {Parameters<typeof signInOptions>[0]} env */
export function signInMethods(env, { social = false } = {}) {
  return {
    google: social && Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    apple:
      social &&
      Boolean(
        env.APPLE_CLIENT_ID && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY,
      ),
    turnstileSiteKey: turnstileSiteKey(env),
  };
}
