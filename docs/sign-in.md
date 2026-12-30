# Sign-in and members

_Part of the [site-runtime reference](../README.md). The one sign-in every site offers, its live check, Turnstile, members, and the Access sign-in._

## Sign-in

`./sign-in` is the one way a person signs in to any family site, chosen 2026-10-24 from current practice: a passkey
first, an emailed link before a passkey exists, Google and Apple only on a consumer app. Admins are not here; they come
through Cloudflare Access (`./access`).

```js
import { signInOptions, signInMethods } from "@dustinedwards/site-runtime/sign-in";
const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, { provider: "sqlite", schema }),
  ...(await signInOptions(env, {
    siteName: "Example Co",
    sendMagicLink,
    social: true,
    emailLimiter: env.AUTH_RATE_LIMITER,
    eventsDb: env.DB,
  })),
});
// the confirm page's action (CONFIRM_PATH, /sign-in/confirm): return confirmSignInLink(auth, request)
// the confirm page's loader: signInLinkProblem(request.url, { signedIn }) -> null | "used" | "expired" | ... (SIGN_IN_LINK_WORDS)
// the email-change mails: url: emailConfirmURL(url) (EMAIL_CONFIRM_PATH, /email/confirm); its action: confirmEmailLink(auth, request)
// the email-change page: emailLinkResult(request.url) -> { done, problem }
// where and when each session was last used: signInOptions(env, { ..., sessionDetails: true }) with SESSION_DETAILS_SQL
// the sign-in page's loader: signInMethods(env, { social: true }) -> { google, apple, turnstileSiteKey }
// the browser: createAuthClient({ plugins: signInClientPlugins() }) from "@dustinedwards/site-runtime/sign-in-client"
// a stale session in the browser (SESSION_NOT_FRESH): if (signInAgainIfStale(error, (next) => `/login?next=${encodeURIComponent(next)}`)) return
// sendMagicLink({ email, url, token, code }) mails the link and the code together
// a phone app: signInOptions(env, { ..., appCode: true, sendSignInCode: ({ email, code }) => mailCode(email, code) })
// a site's own export or delete route: await requireFreshSession(auth, request) (throws SESSION_NOT_FRESH when stale)
// a person's security history: await securityHistory(env.DB, user.id)
// the account page's passkeys: await accountPasskeys(auth, request, env.DB) -> [{ id, name, provider, createdAt, lastUsedAt }]
// after a sign-in by link, code or Google: await shouldOfferPasskey(env.DB, user.id, passkeys), and canOfferPasskey() in the browser
```

- Passkey: its relying party is the host of `BETTER_AUTH_URL`, so a passkey made on the live site works there only. The
  site needs the plugin's `passkey` table, and the `passkey` opt-in in its registry entry (`buildSecurityHeaders({ site: entry })`, which applies `PASSKEY_OVERRIDES`):
  OSHP's Permissions-Policy turns passkey sign-in off (`publickey-credentials-get=()`). A new passkey is made with
  `authenticatorSelection: { residentKey: "required", userVerification: "preferred" }` (the passkey plugin's option,
  spread over its defaults `preferred`/`preferred`), so it is discoverable: it signs in from the browser's list with no
  email typed. Attestation stays `none` and the person's existing passkeys are excluded, as the plugin does.
- Email link and code: one mail, sent by the site's `sendMagicLink({ email, url, token, code })`, carries Better
  Auth's magic link and a six-digit code (its email OTP). The link signs in the browser that opens it, often the mail
  app's rather than the tab that asked (a private window, a phone); the code, posted as `{ email, otp }` to
  `SIGN_IN_CODE_PATH` (`/sign-in/email-otp`), signs in the tab that asked, and only that browser: the request that
  mails a code sets a signed `CODE_COOKIE` whose value's SHA-256 is stored beside it, and a code from any other browser
  is refused (400 `CODE_OTHER_BROWSER`) before it is read, spending no tries (Dustin's yes, 2026-11-18; NIST SP
  800-63B-4 3.2.5, a typed code is not otherwise bound to its session). The newest request moves the binding, as it
  replaces the code; the link is not bound. Both work once and last
  `SIGN_IN_EXPIRES_IN_SECONDS` (10 minutes, NIST SP 800-63B-4's limit for an out-of-band sign-in;
  `SIGN_IN_EXPIRES_IN_WORDS` for the mail; Better Auth's default 5 ran out in Foxhound's live test). The link's token and the code are stored hashed (the magic link's `storeToken: "hashed"`,
  SHA-256; the email OTP's `storeOTP: "hashed"`), so a read of the `verification` table signs nobody in. Three wrong
  tries spend a code, and the wrong ones also count against the address across links (`CODE_EMAIL_RULES`, below), so
  a new link brings a new code but no fresh tries. Only the link request mails: the email OTP's own endpoints are in `disabledPaths`, so Turnstile
  and the link's limit cover every sign-in mail. Capsomer 0.40.0's `magicLink` template takes the `code`. Passwords
  are off.
- The link opens a page; only its button signs in. Better Auth's link is `GET /api/auth/magic-link/verify`, which signs
  in on the GET, so a mail scanner that opens every link (Microsoft Defender's Safe Links, Mimecast, Proofpoint) spends
  it or signs itself in. The mailed `url` is instead the site's own page, `confirmPath` (default `CONFIRM_PATH`,
  `/sign-in/confirm`), with the link's `token` and `callbackURL` (and `newUserCallbackURL`, `errorCallbackURL` when set)
  in its query. A site adds that one route: a page with one POST button and an action that returns
  `confirmSignInLink(auth, request)`. The helper runs Better Auth's verify through `auth.handler`, so its limits run (the
  magic link's five a minute per IP, keyed on `cf-connecting-ip`, which it passes on), and returns Better Auth's answer
  untouched: a 302 to `callbackURL` with the session's `Set-Cookie`, a 302 to `errorCallbackURL` (else `callbackURL`)
  with `?error=INVALID_TOKEN` for a spent, expired or unknown token, or 429. It reads the parameters from the POST's
  URL (a form with no `action` posts to the page's own URL, query and all), else from the form's fields; anything but a
  POST is 405, and no token is 400. With no `callbackURL` it sends `/`, since Better Auth answers a verify without one
  with the session token as JSON. The page sends `Cache-Control: no-store` and `noindex`, loads nothing from another
  origin (its URL holds the token; a sign-in site's `Referrer-Policy: strict-origin-when-cross-origin`, in `./sites`,
  gives another origin the origin alone, while OSHP's `no-referrer` would make the button post `Origin: null`, which
  React Router and Better Auth refuse with a 400), and says
  what pressing does: "Sign in to {site}". Better Auth's GET endpoint stays as it is (`confirmSignInLink` calls it), but
  no mail carries it.
- What the confirm page says when the link failed (E6): Better Auth answers `?error=INVALID_TOKEN` for a used link and an
  expired one alike, so the mailed URL carries `sent`, the time it was mailed (`confirmLinkURL`), and
  `confirmSignInLink` carries it to `errorCallbackURL` (the confirm page itself when the site names none), txasm's way.
  The page's loader calls `signInLinkProblem(request.url, { signedIn })`: null (show the button), `"used"` (within
  `SIGN_IN_EXPIRES_IN_SECONDS` of the mail), `"expired"` (after), `"invalid"` (no send time: a link cut or edited, or
  mailed before 0.59.0), `"missing"` (no token: cut short when copied), `"disposable"` (a new account at a disposable address), `"failed"` (any other error), or `"signed-in"`
  (this browser is signed in, so nothing more to do). `SIGN_IN_LINK_WORDS[problem]` is `{ title, text? }` (no text where the title says it) in the
  network's words; a site may use its own.
- The email change's links open a page too (E1). Better Auth's `/verify-email` link acts on a GET (it approves the
  change from the current address, and makes it from the new one), so both mails carry the site's own page instead:
  `emailConfirmURL(url, confirmPath = EMAIL_CONFIRM_PATH)` in `user.changeEmail.sendChangeEmailConfirmation` and in
  `emailVerification.sendVerificationEmail`, from the `url` Better Auth hands each (only the token is carried). The page
  shows one button; its action returns `confirmEmailLink(auth, request, { callbackURL })`, which runs `/verify-email`
  through `auth.handler` and answers with Better Auth's redirect to `callbackURL` (the page itself by default) with
  `done=approved` (the current address approved; the new one is mailed), `done=changed` (the change is made, with the
  session cookie for a browser that was signed out) or `error=`. GET is 405, no token 400. The page's loader reads
  `emailLinkResult(request.url)`: `{ done }`, or `{ problem }` (`"expired"`, `"done"` for a change made already,
  `"other-account"` when this browser is signed in to another account, `"invalid"`, `"failed"`, `"missing"`).

  ```tsx
  // app/routes/email.confirm.tsx (React Router): one route for both links.
  export const headers = () => ({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
  export const loader = ({ request }: Route.LoaderArgs) => emailLinkResult(request.url);
  export async function action({ request, context }: Route.ActionArgs) {
    return confirmEmailLink(await getAuth(context.cloudflare.env), request);
  }
  // sendChangeEmailConfirmation: ({ user, newEmail, url }) => mail(user.email, emailConfirmURL(url))
  // sendVerificationEmail: ({ user, url }) => mail(user.email, emailConfirmURL(url))
  ```

  ```tsx
  // app/routes/sign-in.confirm.tsx (React Router). The page shows a button; a GET never signs in.
  import { confirmSignInLink } from "@dustinedwards/site-runtime/sign-in";
  export const headers = () => ({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" });
  export async function action({ request, context }: Route.ActionArgs) {
    return confirmSignInLink(await getAuth(context.cloudflare.env), request);
  }
  export default function Confirm() {
    return (
      <Form method="post">
        <button type="submit">Sign in to Example Co</button>
      </Form>
    );
  }
  ```

- Per address, as well as per IP: with `emailLimiter` (the site's `RateLimiter` Durable Object namespace,
  `./rate-limit`), each address gets five sign-in mails an hour (`LINK_EMAIL_RULES`: the link request, and with
  `appCode` the app's code request); three wrong codes an hour and ten a day, counted across links
  (`CODE_EMAIL_RULES`: `SIGN_IN_CODE_PATH`); and ten failed passkey or social sign-ins an hour (`SIGN_IN_FAILURE_RULES`:
  the passkey's owner, the address in an app's ID token, or for a web Google or Apple sign-in the address the provider
  answered the callback with (F1): the providers' `mapProfileToUser` notes it, a failed callback counts against it, and
  once it is spent the next callback goes back to the sign-in's error page with `?error=EMAIL_RATE_LIMITED` before any
  account is read; before the provider answers, only the per-IP limit holds a callback). Each passkey gets 100 failed sign-ins in 30 days (`PASSKEY_FAILURE_RULES`, by credential id; NIST
  SP 800-63B-4's cap per authenticator). The per-IP limits do nothing against someone spread over many addresses
  aiming at one inbox, to bomb it with mail or to guess its code: three wrong tries spend a code, and a new link brings
  a new code but no fresh tries. Mails are counted when asked for; codes, passkeys and social sign-ins are checked
  before (a peek that counts nothing, `./rate-limit`) and counted only when they fail, so signing in right costs
  nothing. These are a plugin's before and after hooks, so a POST straight to `/api/auth` and a form's `auth.api` call
  spend the same budget; on a request to `/api/auth` they run after Turnstile and Better Auth's per-IP limit (both run
  on the request, before any hook), so a request without a Turnstile pass spends nothing. The keys are
  `emailKey("link-email" | "code-email" | "sign-in-fail" | "passkey-fail", ...)` (`./rate-limit`): a SHA-256 of the
  address trimmed and lower-cased (or of the credential id), so the counter never holds the address; the first two are
  Foxhound's, so its counts carry over. A refusal is Better Auth's error shape, 429 with `Retry-After` and `code:
  "EMAIL_RATE_LIMITED"`. A failing counter lets a mail, a passkey or a social sign-in through (`onUnavailable:
  "allow"`, logged as one line naming the bucket only), as Foxhound's did: a Durable Object hiccup must never lock a
  person out. A typed code fails closed: with the counter down, or with no `emailLimiter` at all, `SIGN_IN_CODE_PATH`
  answers 503 `RATE_LIMIT_UNAVAILABLE`, because the code is the one thing a guesser can try a million of; the link in
  the same mail still works.
- Session length: `session.expiresIn` is `SESSION_SECONDS` (30 days, NIST SP 800-63B-4's overall timeout at AAL1)
  with `disableSessionRefresh`, so a session ends 30 days after its sign-in however often it is used (Better Auth's
  default is 7 days sliding forward with each use, which never ends a session in use). A session unused for
  `SESSION_IDLE_SECONDS` (7 days) ends too (ASVS 5 v7.3.1): `updatedAt` moves on a read through /get-session, and any
  request with an idle session's cookie deletes it (/get-session answers null, other routes 401 `SESSION_IDLE`).
  Admin pages are behind Cloudflare Access, whose session (24 hours by default) is the admin's limit.
- Fresh sign-in (A7, D6): `session.freshAge` is `FRESH_SECONDS` (10 minutes; Better Auth's default is a day). Better
  Auth 1.7.25 then answers 403 `SESSION_NOT_FRESH` unless the session was made in the last 10 minutes on: adding a
  passkey (`/passkey/generate-register-options`, `/passkey/verify-registration`), unlinking Google or Apple
  (`/unlink-account`) and listing sessions (`/list-sessions`), all through its `freshSessionMiddleware`; and deleting the
  account (`/delete-user`, its own check, 400 `SESSION_EXPIRED`, when no deletion mail is set). Better Auth leaves
  removing a passkey (`/passkey/delete-passkey`) and changing the email (`/change-email`) out, so the account plugin's
  before hook holds them to the same rule with the same answer, 403 `SESSION_NOT_FRESH` (logged as `authz_fail`).
  Renaming a passkey and revoking sessions stay open. A site's own risky routes, such as exporting or deleting an
  account outside Better Auth, call `requireFreshSession(auth, request)`: the session when it is fresh, null when
  nobody is signed in, and a throw of `SessionNotFresh` (403, `body.code: "SESSION_NOT_FRESH"`, Better Auth's shape)
  when it is older. A page that gets `SESSION_NOT_FRESH` asks for a new sign-in. A site that sets its own
  `session` options keeps this one: `session: { ...signIn.session, expiresIn, updateAge }`. Session lengths are the
  site's for now.
- Session details (D5, E4), when the site passes `sessionDetails: true`. Each session keeps its coarse place
  (`coarseLocation` of `request.cf`, "Austin, Texas, United States") and a device id: a random value in a signed cookie
  (`DEVICE_COOKIE`, `__Secure-better-auth.device` on https, HttpOnly, SameSite=Lax), set at each sign-in and kept 400
  days, stored on the session row and, with `eventsDb`, on each sign-in's `auth_events` row. Both are written when the
  session is made (a database hook). When the session is read through `/get-session` (the browser's `useSession`, or
  the site's `auth.api.getSession`), its `updatedAt` moves, and its place fills in or follows the person, at most every
  `SESSION_TOUCH_SECONDS` (five minutes; `sessionTouch`, txasm's touch), after the answer through
  `runInBackgroundOrAwait`. So `lastActiveAt` in the sessions list is when it was last used, not when it signed in
  (refresh is off, so nothing else moves `updatedAt`; freshness counts from `createdAt`, so a touch never makes a
  sign-in fresh). The place comes from the request's `cf`, so a site's own server-side read passes the request too,
  through `auth.api.getSession(sessionLookup(request))`: the request on a GET, never on a POST, and always
  `asResponse: false`, without which Better Auth answers a call that carries a request with a Response, no `user`
  in it, and every signed-in page reads the person as signed out (Foxing #169). Each site's CI runs
  `site-runtime-session-check [dir ...]` (default `app`), which fails on any `api.getSession(` whose argument is not
  `sessionLookup(...)`, one `::error file=...,line=...` annotation each (comments, node_modules, build output and test
  files are skipped). A failed write is logged
  (`session_touch_failed`) and never fails the read. The site adds `SESSION_DETAILS_SQL` (`ALTER TABLE session ADD
  COLUMN location TEXT; ... device_id TEXT`, leaving out a column it has) and, with `eventsDb`, `AUTH_EVENTS_DEVICE_SQL`;
  in a Drizzle schema the session table gains `location: text("location")` and `deviceId: text("device_id")`. The
  device id is never sent to a browser (`returned: false`). A site that kept its own touch or place hook drops it.
- Sign-out clears the browser: Better Auth's `/sign-out` (which deletes the session row and its cookie) answers with
  `LOGOUT_HEADERS` (`./headers`: `Clear-Site-Data: "cache","cookies","storage"`). It is a plugin's after hook, not the
  options' `hooks.after`, so a site with an after hook of its own keeps both with nothing to merge. Browsers apply
  `"cookies"` to the whole registrable domain, so signing out of a site on a subdomain of dustinedwards.info clears the
  cookies of its sibling subdomains too.
- What the mail must carry: `sendMagicLink({ email, url, token, code })` gets the confirm page's link (`url`, which
  holds `token`) and the six-digit `code`. The mail carries both, the link untouched and the code as text, and says they
  last `SIGN_IN_EXPIRES_IN_WORDS`. A mail without the code leaves the tab that asked with nothing to type. Neither is ever
  logged: each signs in, so a send error has `url`, `token` and `code` cut out (Foxhound's `send-auth-email.ts`).
- A phone app's code: `appCode: true` with `sendSignInCode({ email, code })`. An app cannot open the link (it opens in
  the phone's browser) or show the Turnstile widget, so it asks for a code alone at `APP_CODE_PATH`
  (`/email-otp/send-verification-otp`) and signs in at `SIGN_IN_CODE_PATH`. That one path comes off `disabledPaths`;
  the rest stay off. It is the same plugin's code (sign-in only, hashed, three tries, `SIGN_IN_EXPIRES_IN_SECONDS`), and
  only a sign-in code is mailed: a request for any other kind mails nothing. With no Turnstile in front of it, it is
  held to three a minute (`APP_CODE_RATE_LIMIT`, in `rateLimit.customRules`). A site that spreads its own `rateLimit`
  keeps `...signIn.rateLimit`. This replaces a second `emailOTP` plugin beside the shared one (Foxing's), which does
  not work: the shared `disabledPaths` turn its send path off (404), and Better Auth 1.7.25 logs an endpoint conflict.
- A store reviewer's code (`./sign-in-review.mjs`): app stores and marketplaces (Stripe App Marketplace, Google Play,
  the App Store) need a login a reviewer can reuse, and a reviewer can't read a mailed code or take over a passkey.
  Set `REVIEW_SIGN_IN_EMAIL`, `REVIEW_SIGN_IN_CODE` (six digits, not one digit repeated or a run) and
  `REVIEW_SIGN_IN_UNTIL` (`YYYY-MM-DD`, through the end of that day UTC, at most `REVIEW_MAX_DAYS`, 30, ahead).
  The address is a dedicated review account the site owns, never a person's: its code works for anyone who has it
  until the date, so it is a standing credential for that one account. While all three hold, that one address's
  sign-in code (link page or `appCode`) is the fixed one and no mail is sent; each code issued logs
  `review_sign_in_code_issued`, and each sign-in the usual sign-in event. The code is still stored hashed, expires after
  `SIGN_IN_EXPIRES_IN_SECONDS` and works only in the asking browser. Its three tries reset with each code issued, so the
  brake on guessing is the per-address limit (three wrong codes an hour, ten a day): at most 300 guesses in a
  30-day window at one million codes. Every other address is unchanged. Unset is off; after the date it is off without
  a line; a set but unusable value is off with a `review_sign_in_off` warning naming the reason. Neither the address
  nor the code is logged. All three are secrets (`SiteSecrets`), so a deploy keeps them; delete them when the review
  is done.
- No OAuth tokens: with `social: true` the options carry `databaseHooks.account`, which blank Google's and Apple's
  access, refresh and ID tokens on every account write Better Auth makes (createOAuthUser, linkAccount, updateAccount).
  Nothing in sign-in reads them, so none are stored. A site with hooks of its own merges them:
  `databaseHooks: { ...signIn.databaseHooks, user: { ... } }`.
- Turnstile checks the email link when `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` are both set, and refuses a token whose hostname is not the host of `BETTER_AUTH_URL` (or the site's `turnstileHostnames`). Without both,
  it fails closed: `/sign-in/magic-link` (the one request that mails the link and its code) answers 503
  `TURNSTILE_NOT_SET` and logs `turnstile_not_set`. A site whose keys are not made yet passes
  `turnstile: "off-until-keys"` (`TURNSTILE_OFF_UNTIL_KEYS`), which lets the request through unchecked and logs
  `turnstile_off_until_keys` (warn) on every one, so the gap shows in the logs until the keys are set and the option
  comes out. It must be written on purpose: any other value throws. The app's code request (`appCode`) has no widget
  and stays outside Turnstile, held to three a minute.
- An email change or a recovery ends every other session (D7): after a verified change of address, and after a
  recovery (below), every session of that person but the one that made it is deleted (`session_expired`, `reason:
  "email_changed"` or `"recovered"`, `scope: "others"`). Deleting the account deletes them all (Better Auth).
- Google (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) and Apple (`APPLE_CLIENT_ID`, the Services ID; `APPLE_TEAM_ID`,
  `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, the .p8 text) when the site passes `social: true` and has the settings.
  `./apple-secret` signs Apple's client secret, a JWT Apple refuses after six months, fresh from the key in each isolate.
- Accounts are joined only by a signed-in person (`linkSocial`), never by a matching email at sign-in.
- Rate limited in the database, keyed on `cf-connecting-ip`, in every environment. Sessions and the counts live in the
  site's D1 (`session`, `rateLimit`), never KV, which is eventually consistent.
- Async, because Apple's secret is signed with WebCrypto: a site keeps the promise per isolate.

### Account security: the event log, notices, sessions and passkeys

`sign-in-account.mjs`, re-exported by `./sign-in` and run from a plugin's hooks, so a site gets the log with no code of
its own and the notices by passing one function.

- The auth event log (F2): one `./log` line per event, named from the OWASP Logging Vocabulary (`OWASP_EVENTS`).

  | Event                                                                                         | Line                                                                                                                              |
  | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
  | sign-in, by `via`: `link`, `code`, `passkey`, `google`, `apple`                               | `authn_login_success` (`user_id`), `authn_login_fail` (`code`, such as `INVALID_TOKEN`, `INVALID_OTP`, `PASSKEY_NOT_FOUND`)       |
  | a sign-in link or the app's code mailed                                                       | `authn_token_created` (`via`)                                                                                                     |
  | a per-address limit hit (`emailLimiter`)                                                      | `excess_rate_limit_exceeded` (`endpoint`, `bucket`)                                                                               |
  | sign-out                                                                                      | `session_logout`                                                                                                                  |
  | a session ended from the sessions list                                                        | `session_expired` (`reason: "revoked"`, `scope`: `one`, `others`, `all`)                                                          |
  | a passkey added or removed, Google or Apple linked or unlinked, the email changed, a recovery | `user_updated` (`change`: `passkey_added`, `passkey_removed`, `sign_in_linked`, `sign_in_unlinked`, `email_changed`, `recovered`) |
  | the other sessions ended after an email change or a recovery                                  | `session_expired` (`reason`: `email_changed`, `recovered`; `scope: "others"`)                                                     |
  | the account deleted                                                                           | `user_deleted`                                                                                                                    |
  | refused for want of a fresh sign-in                                                           | `authz_fail` (`reason`: `SESSION_NOT_FRESH`, or `/delete-user`'s `SESSION_EXPIRED`; `endpoint`)                                   |

  A line carries `user_id` once there is a user, and before that the address hashed as `emailKey` hashes it
  (`email_key: "email:<sha-256>"`); never the address, a token, a code or a session id. Better Auth's own per-IP limits
  answer 429 before any hook runs (its router's `onRequest`), so those refusals are not in the log; Workers Logs shows
  them as 429s on `/api/auth`.

- Security notices (A8, E1; NIST SP 800-63B-4 4.1.2.1 and 4.6): `signInOptions(env, { ...,
  sendSecurityNotice })` calls `sendSecurityNotice(kind, { user, request, detail })` for `passkey-added`,
  `passkey-removed`, `sign-in-linked`, `sign-in-unlinked`, `email-changed` (twice, once to each address, the old one
  told to get in touch), `sessions-revoked` (every session, or every other one: `detail.scope`), `account-deleted`,
  `new-device` (E3: a sign-in from a device the person has not signed in from, among their other sessions and, with
  `eventsDb`, their history; a first sign-in is not one. With `sessionDetails`, a device is its device id, so a second
  Mac running Chrome is new, and so is a browser that signed out or cleared its cookies, since Clear-Site-Data removes
  the cookie; until a person has a device id on record, and without `sessionDetails`, a device is its `deviceName`) and `recovery` (E4: a sign-in by link or
  code with no passkey left, by someone whose history shows a passkey added, so it needs `eventsDb`; the notice says
  every other device was signed out and to add a passkey, which the page then offers) (`SECURITY_NOTICE_KINDS`). `user.email` is where it goes. `detail` is the words: `title` (the subject), `what`,
  `when` (UTC, in words) and `at`, `device` ("Safari on iPhone") and `location` ("Portland, Oregon, United States", from
  `request.cf`; null for a request a site built itself, as `confirmSignInLink` and `auth.api` calls are), and `secure`,
  what to do if it was not them. Capsomer's `securityNotice` mail takes it as it is:

  ```js
  sendSecurityNotice: async (kind, { user, detail }) => {
    const { subject, html, text } = renderEmail(securityNotice, { brand, to: user.email, ...detail, url: `${origin}/account` });
    await sendMail({ to: user.email, subject, html, text }); // the site's own sender
  },
  ```

  A send that throws is logged (`security_notice_failed`, the kind and the error with any address cut out) and the
  change stands; a recipient on Email Service's suppression list (the sender threw `./email` EmailNotSent with
  RECIPIENT_SUPPRESSED) is the warning `security_notice_undeliverable` instead, since nothing of the site's failed: every hook catches its own error (`auth_event_failed`), because a throw from an after hook would turn
  a change already made into an error answer. The send goes through Better Auth's `runInBackgroundOrAwait`, so with
  `advanced: { ...signIn.advanced, backgroundTasks: { handler: (p) => ctx.waitUntil(p) } }` the answer does not wait
  for the mail. A linked or unlinked provider, the two addresses of an email change and a deleted user's address come
  from database hooks (the plugin's own, beside the site's `databaseHooks`); the email change is caught on both of
  Better Auth's paths, `/change-email` for an unconfirmed address and `/verify-email` for a confirmed one.

- Security history (E5): with `eventsDb` (the site's D1, with `AUTH_EVENTS_SQL` as its next migration), every line
  above is also a row in `auth_events`: the time, the OWASP event, its `change` or `scope`, the way in, the user's id
  when there is one, and the device and coarse place; never an address, token or code. `securityHistory(db, userId,
  limit = 50)` gives a person's own sign-ins, passkey and sign-in method changes, email changes and recoveries, newest
  first, as `{ kind, via, at, device, location }` for a page to show. Deleting the account deletes that person's rows.
  `pruneAuthEvents(db)` is a daily job (`./cron`): rows with no user go after 30 days, the rest after a year. The same job (`pruneAuthEventsJob`) runs
  `pruneExpiredAuth(db)`, which deletes Better Auth's expired `session` and `verification` rows, since Better Auth
  never deletes an expired session. A failed
  write is logged (`auth_event_write_failed`) and never stops a sign-in. `./health`'s `authSpikeCheck` reads the same
  table.
- Sessions list (D5): `await accountSessions(auth, request)` gives `{ id, device, signedInAt, lastActiveAt, current,
  location }` rows (`sessionRows` over Better Auth's `listSessions`), the current session first, or null when
  `/list-sessions` wants a fresh sign-in (SESSION_NOT_FRESH), so the page offers "sign in again" instead of failing.
  `device` is `deviceName(userAgent)`, a small parser of the browser and system (Edge, Opera, Samsung Internet,
  Firefox, Chrome, Safari; iPhone, iPad, Android, ChromeOS, Windows, Mac, Linux), null when the agent names neither.
  `lastActiveAt` is `updatedAt`: with `sessionDetails`, when the session was last used (within five minutes); without
  it, the sign-in time, since refresh is off. Better Auth stores the address and the user agent, not a place, so
  `location` is null unless `sessionDetails` (or the site) keeps one on the session. A row carries no token: the rows go into the page, and another device's token there would
  let a script on the page take over that session. Ending one is the page's own action calling
  `revokeSessionById(auth, request, id)` (Better Auth's `/revoke-session`, server-side; false when the id is not the
  asker's); every other is `/revoke-other-sessions`; all, `/revoke-sessions`.
- Passkey names (A5): a passkey registered with no name is stored with its provider's, from its AAGUID
  (`knownProvider`: the passkey-authenticator-aaguids list trimmed to the password managers people use, by that list's
  names: "Apple Passwords", "Google Password Manager", "Windows Hello", "1Password" and so on, plus the retail YubiKey 5
  models from the FIDO Metadata Service; names only). Apple's own passkeys report the all-zero AAGUID when no
  attestation is asked for, so a zero from an iPhone, iPad or Mac reads as Apple Passwords. It is the passkey plugin's
  `registration.afterVerification`, whose name a name the page sends overrides; an unknown provider leaves the name
  blank. `passkeyProvider(aaguid)` is the same for a page, "Passkey" when unknown, and `passkeyLabel(passkey)` is what
  a list shows: the name, else the provider.
- The passkey list (A5): `await accountPasskeys(auth, request, env.DB)` gives the asker's passkeys, oldest first, as `{
  id, credentialId, name, provider, createdAt, lastUsedAt }` (`passkeyRows` over Better Auth's `listPasskeys`; the
  public credential id for the Signal API, no public key), or null when nobody is signed in. Better Auth 1.7.25 keeps no last-used time, so with `eventsDb` each
  passkey sign-in's `auth_events` row carries the passkey's id in `change`, and `passkeyLastUsed(db, userId)` reads the
  newest per passkey: no migration beyond `AUTH_EVENTS_SQL`. Rows go after a year, so a passkey unused that long shows
  no date, and passkeys used before this version show none until their next sign-in. Rename is Better Auth's own
  `authClient.passkey.updatePasskey({ id, name })`; adding another is `authClient.passkey.addPasskey()`; delete is
  `authClient.passkey.deletePasskey({ id })`. Listing and renaming need no fresh sign-in; adding and deleting do
  (FRESH_SECONDS), so the page offers "sign in again" on SESSION_NOT_FRESH.
- The passkey offer (A3): after a sign-in by link, code, Google or Apple, the page the sign-in lands on asks
  `await shouldOfferPasskey(env.DB, user.id, passkeys)`: true when the person has no passkey and has not said "Not
  now" in the last `PASSKEY_OFFER_DAYS` (30). If so it shows one screen offering a passkey, and in the browser skips
  it when `await canOfferPasskey()` (`./sign-in-client`, the platform authenticator check) is false. "Not now" posts
  to the page's own action, which calls `dismissPasskeyOffer(env.DB, user.id, { request })`. The dismissal is an
  `auth_events` row (`passkey_offer_dismissed`), so it belongs to the person rather than one browser, needs no other
  table, and is not in the security history; it needs `eventsDb`.
- Two ways in (A9): `needsSecondPasskey(rows)` is true with exactly one passkey; the account page then suggests adding
  another on a second device.
- The WebAuthn Signal API (A6), in `./sign-in-client`. Each call runs only where the browser has it (Chrome 132,
  Safari 26) and swallows a refusal; `rpId` defaults to the page's host. When a site calls each:

  | Call                                                         | When                                                                                                                                                                                                                                                                               |
  | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `signInWithPasskey(authClient, { autoFill })`                | every passkey button and autofill, in place of `authClient.signIn.passkey(...)`: on `PASSKEY_NOT_FOUND` (deleted elsewhere) it signals that credential unknown, and on success it keeps the passkey's user handle with its account (`passkeyUserHandle(user)`) for the calls below |
  | `signalPasskeys({ user, credentialIds, name, displayName })` | after a passkey sign-in lands, and each time the account page's passkey list loads, with the signed-in account's id as `user` (required; only that account's kept handle is used), the rows' `credentialId`s and the account's address as `name`                                   |
  | `signalCurrentUserDetails({ user, name, displayName })`      | after the email change is made (on the page `emailLinkResult` says `done: "changed"`, `name` the new address) and after the person renames themselves                                                                                                                              |
  | `signalAllAcceptedCredentials({ credentialIds })`            | inside `signalPasskeys`; alone where only the list matters                                                                                                                                                                                                                         |
  | `signalUnknownCredential({ credentialId })`                  | after the person deletes a passkey on the site, with that row's `credentialId`                                                                                                                                                                                                     |

  `userId` is a passkey's user handle, and @better-auth/passkey 1.7.25 makes a new random handle for every passkey and
  stores none (`generate-register-options`), so the one handle a page can know is that of the passkey that signed in
  on this browser (`webauthn.response.response.userHandle`), which `signInWithPasskey` keeps in localStorage per relying
  party; a page may pass `userId` itself. Without one the calls do nothing, and they reach that passkey alone. A
  deleted passkey is therefore signaled by its id, with `signalUnknownCredential`.

**Tests.** `test/apple-secret.test.mjs` (a key made in the test, the signature verified), `test/sign-in-link.test.mjs`
(the mailed URL; only a POST reaches Better Auth's verify, with the client address passed on; a failed link read as
used, expired, invalid or missing; the email-change page) and
`test/sign-in-account.test.mjs` (user agents, which event a request was, a notice that fails to send, the security
history and new-device decision, by device id and by name, the session touch, the spike check, `requireFreshSession`,
the passkey list's last-used dates and the offer's 30 days). The confirm step
and the account security live in `sign-in-link.mjs` and `sign-in-account.mjs`, re-exported by `./sign-in`, so they are
tested without Better Auth installed. The rest is Better Auth's own plugins, set up; each site's tests sign in through
it.

### The sign-in page's server side

`./sign-in-form` is what a site's sign-in route action does, the same on every site, for Capsomer's sign-in screen
(`capsomer/react/sign-in`). `./sign-in-words` is its words, with no dependency, so the screen reads them in the browser. `./sign-in-passkey` is the
browser's passkey calls (`signInWithPasskey`, the `signal*` calls, `canOfferPasskey`, and `passkeySignIn`, which signs
in and then signals the account's passkeys), also with no dependency; `./sign-in-client` re-exports them.

```ts
import {
  authHandler,
  safeNextPath,
  signInErrorWords,
  signInFormAction,
  startSocialSignIn,
} from "@dustinedwards/site-runtime/sign-in-form";

export async function action({ request, context }: Route.ActionArgs) {
  const result = await signInFormAction(auth, request, await readForm(request, FORM_LIMIT), {
    landing: (next) => `/passkey?next=${encodeURIComponent(next)}`,
    errorLanding: CONFIRM_PATH,
    next: { fallback: "/console" },
  });
  if ("location" in result) throw redirect(result.location, { headers: result.headers });
  return data(result.state, { status: result.status, headers: result.headers });
}
```

- `signInFormAction(auth, request, form, site)`: a post with `intent=code` signs in with the typed code
  (`signInWithCode`); any other asks for the mail (`requestSignInLink`). Both go through `auth.handler`, never
  `auth.api`, because only the handler runs Better Auth's limiter and the Turnstile check (Grok audit TX-4). The handler
  gets the origin, `cf-connecting-ip` and the user agent, and with a typed code `CODE_COOKIE`, `DEVICE_COOKIE` and the request's `cf`, nothing
  else of the browser's; a signed-in code answers only the session's `Set-Cookie`. A link request says "sent" for every
  address. The answer is `{ state: { sent, error, codeError }, status, headers? }` for the page, or `{ location,
  headers }` for the redirect. A sent mail's `headers` carry the cookie that ties the code to this browser: the page
  must send them, or its code is refused (`other-browser`). `requestSignInLink` answers `{ status: "sent", headers }` or
  `{ status }` the same way.
- `SIGN_IN_WORDS` (`./sign-in-words`): one sentence per answer (link, code and passkey refusals), and
  `signInErrorWords(code, { siteName, settings })` for a page's `?error=`, `passkeyErrorWords(error)` for a passkey that did not sign in (null when the person canceled), and
  `emailLinkWords({ siteName, settings })` for the email-change page.
- `safeNextPath(raw, { fallback, within })`: where a sign-in may land. A path on this site only, every check anchored
  at the start (an OAuth `next` legitimately carries `https://` in its query); absolute, `//host`, `/\host` and any
  character outside printable ASCII fall back. `within` limits it to those paths and below, after dot segments resolve.
- `startSocialSignIn(auth, request, { provider, callbackURL, errorCallbackURL })`: the Google or Apple start from the
  page's form POST (`/auth/google`, `/auth/apple`), so the landing is decided on the server. Answers the provider's URL
  and Better Auth's state cookie, or null.
- `authHandler(auth, request)`: the `/api/auth/*` route. Better Auth's answer, `no-store` when it says nothing.
- `accountOptions({ confirmPath, sendEmailChange, beforeDelete, afterDelete })`: spread beside `signInOptions`. The email change
  takes two links, the current address first, each opening the site's confirm page (`confirmEmailLink`), each lasting
  EMAIL_CHANGE_EXPIRES_IN_WORDS (1 hour); `sendEmailChange({ to, link, token, step, newEmail, expiresIn })` mails
  both. Deletion runs only from the site's own route (`/delete-user` and its callback are off) after `beforeDelete`;
  `afterDelete`, when given, runs once Better Auth has removed the account (clean-up outside the database). A
  disposable new address is refused on Better Auth's own `/change-email` too (`signInOptions`' plugin). Spread its
  `disabledPaths` with the sign-in's.
- `accountFormAction(auth, request, form, { deletedLanding, beforeDelete })`: the account page's three posts, for
  Capsomer's account settings (`capsomer/react/sign-in-settings`): `intent=change-email` (`newEmail`; refused when
  malformed, unchanged, disposable or on an address never confirmed, then Better Auth's two-link change),
  `intent=sign-out-device` (`session`, an id, so no token reaches the page) and `intent=delete-account` (`confirm`, the
  ticked box; the site's `beforeDelete(user, form)` runs first and a string it returns is the refusal, then
  `auth.api.deleteUser` and `{ location: deletedLanding, headers }` with the cleared cookies). Each needs a sign-in from
  the last FRESH_SECONDS; without one the state says `stale`. Any other intent answers null, for the site's own posts.
  The words are `ACCOUNT_WORDS`.
- Disposable addresses: `signInOptions` refuses a new account at a disposable domain or a subdomain of one
  (`isDisposableEmail`, `disposable_email`), from the CC0 list at disposable-email-domains, in
  `disposable-domains.mjs`, plus `NETWORK_EXTRA` (domains a site blocked before that the source lacks). `node update-disposable.mjs` refreshes it; never edit it by hand.

**Tests.** `test/sign-in-form.test.mjs`: the next-path escapes, a disposable subdomain, the headers and token the link
request carries, each refusal's words, a code's cookie-only redirect, no-store, both email-change links, the
disposable refusal on the real Better Auth beside a site's own user hook, and the account page's posts on the real
Better Auth (the email change's refusals and its first link, the delete's box and the site's refusal, a stale sign-in,
and the delete clearing the cookies).

## The live sign-in check

`site-runtime-sign-in --origin https://example.com [--from https://example.workers.dev]` (`bin/sign-in.mjs`, logic in
`sign-in-live.mjs`) is the daily live check for sign-in and access (devkit `live/areas.json`, area 3). It sees what an
outside request can: it sends no mail, makes no account and holds no token, and each part runs only when the site has it.

- Sign-in page (`SIGN_IN_PATH`, `/login`, the same on every site; `./sign-in-path` holds it, `CONFIRM_PATH` and `signInHref(next)`, the address that comes back to a page, with no Better Auth import, for pages and links): `no-store` and `noindex` (D10), an email field whose autocomplete has
  `webauthn` (A2; a warning when it does not start with `username`), Turnstile on the page and allowed by the CSP (B5).
- Better Auth (`/api/auth/ok`): the passkey's `rpId` is the site's host, not a workers.dev one (A1); sign-out sends
  `Clear-Site-Data` (D4); a sign-out from another origin with a cookie is 403 (D8); every cookie set is `__Secure-` or
  `__Host-`, HttpOnly, Secure and SameSite (D1); each answer is `no-store` (D10). The confirm page with a made-up token
  must never set a session cookie (B7): the site's own path, the first that answers among `/confirm` beside each sign-in
  page found and `/sign-in/confirm`. A missing confirm page is a warning
  until every site has the route.
- Admin (`/admin`, and the pages the site's registry entry names in `signIn.admin`, `./sites`: dustinedwards.info's
  `/lab-bench`, txasm's `/admin/access`, all of Desk and the Portal): a request with no sign-in gets a redirect to
  `*.cloudflareaccess.com` or a 401/403, never the page (G1; another redirect is a warning), with `no-store` and, on
  anything but a redirect, `noindex` (D10). A declared page that answers 404 or 5xx is an error, not skipped.
- MCP (`/mcp`, and the servers the entry names in `signIn.mcp`, such as Foxhound's merchant and admin servers): the
  401 names its `resource_metadata` and that metadata names the
  server and its authorization server (H1, RFC 9728); the authorization server offers PKCE `S256` only (H2) and Client
  ID Metadata Documents (H4), per the MCP authorization spec of 2025-11-25.

Findings print as `::error title=<item>::<url> <detail>` (cookie names, never values); exit 0 clean, 1 on an error, 2
when the site does not answer. `test/sign-in-live.test.mjs` plants each gap in a fake site.

## The Turnstile widget

`./turnstile` loads Cloudflare Turnstile, the bot check on a public form that sends email, so no site keeps its own copy.

```js
import { TURNSTILE_ORIGIN, mountTurnstile } from "@dustinedwards/site-runtime/turnstile";
// The CSP sources: { script: [TURNSTILE_ORIGIN], frame: [TURNSTILE_ORIGIN] }
useEffect(() => mountTurnstile(ref.current, siteKey), [siteKey]);
```

- The script loads once per page (`render=explicit`, so it never renders a widget of its own), and a load that fails is
  tried again on the next mount. The returned function removes the widget; called before the script loads, nothing renders.
- The widget is Cloudflare's flexible size: it fills the element's width (300px at least), so it lines up with the form's
  inputs and buttons. In an element narrower than 300px it is Cloudflare's compact size (drawn again if the window is resized across 300px), so a narrow screen never scrolls sideways.
- The widget is light or dark as the page is, read from the element's computed `color-scheme`. Where that is not one of
  the two, Cloudflare follows the device.
- The widget leaves its token in a hidden `cf-turnstile-response` input inside the element, so the form sends it with its
  fields. `{ onToken }` is for a form that sends it another way, such as Better Auth's `x-captcha-response` header.
- Browser only. The token is checked on the server, by `./sign-in`'s captcha plugin, or for any other form by
  `verifyTurnstile`.

```js
import { verifyTurnstile } from "@dustinedwards/site-runtime/turnstile";
const check = await verifyTurnstile(form.get("cf-turnstile-response"), env.TURNSTILE_SECRET_KEY, {
  remoteIp: request.headers.get("cf-connecting-ip"),
  hostname: url.hostname, // optional: the widget ran on this site
  action: "estimate", // optional: the widget's data-action
});
if (!check.ok) return refuse(check.errors);
```

`verifyTurnstile(token, secret, { remoteIp, hostname, action, timeoutMs })` fails closed and never throws. Only
Cloudflare's `success: true` (with the expected `hostname` and `action`, when given) is `ok: true`. No secret, no token or
one over 2048 characters, siteverify unreachable, slow past `timeoutMs` (10 seconds) or answering an error status or
something that is not JSON: each is `ok: false`, with `errors` holding Cloudflare's codes or one of `missing-secret`,
`missing-input-response`, `siteverify-unreachable`, `not-success`, `hostname-mismatch`, `action-mismatch`. Never wrap it
in a catch that returns a pass.

**Tests.** `test/turnstile.test.mjs`, against a fake document and a fake siteverify.

## Members

The rules every app with staff shares (capsid docs/design/design-identity-roles.md). Each app keeps its own `members` and `member_audit` tables and its own titles; this module
holds the rules, with no I/O and no dependencies, so they are tested once.

Code checks permissions, never titles. A title is a named bundle of permissions on a layer:

| Layer | Title                        | Set by                                                       |
| ----- | ---------------------------- | ------------------------------------------------------------ |
| 0     | `primary_owner`, Dustin only | `PRIMARY_OWNER_EMAIL`, deployment configuration; never a row |
| 1     | `owner`                      | the Primary Owner, on the members page                       |
| 2     | the app's leads              | layers 0 and 1                                               |
| 3     | the app's members            | layers 0 to 2                                                |

```js
import {
  defineTitles,
  resolveActor,
  can,
  checkChange,
  defaultEndDate,
  auditRow,
  allowList,
} from "@dustinedwards/site-runtime/members";

const catalog = defineTitles({
  permissions: [
    "read",
    "use_lot",
    "record_run",
    "read_all_runs",
    "edit_inventory",
    "draft_procedure",
  ],
  titles: [
    {
      id: "lab_manager",
      label: "Lab manager",
      layer: 2,
      expires: true,
      permissions: [
        "read",
        "use_lot",
        "record_run",
        "read_all_runs",
        "edit_inventory",
        "draft_procedure",
        "manage_members",
      ],
    },
    {
      id: "lab_worker",
      label: "Lab worker",
      layer: 3,
      expires: true,
      permissions: ["read", "use_lot", "record_run"],
    },
  ],
});
const actor = resolveActor(accessEmail, rowFromD1, {
  catalog,
  primaryOwnerEmail: env.PRIMARY_OWNER_EMAIL,
  nowMs: Date.now(),
});
if (!can(actor, "edit_inventory")) return notFound();
```

- `resolveActor` reads the person's row, which the app loads uncached on every request, so a removal or an expiry takes effect
  on the next click. No row, a removed or expired row, or an unknown title returns null. The Primary Owner needs no row, and a
  row cannot lower them.
- `checkChange(actor, change, context)` is the one place the two rules live: **you manage only people below your own layer**,
  and **you grant nothing you do not hold**. It also refuses any change aimed at the Primary Owner's email, a title change
  without a one-line reason, and an end date past the title's default (shortening is allowed). Owners and the Primary Owner
  hold every permission the app defines and never expire.
- `defaultEndDate` is the first of the app's term end dates after today (after the current end date, to renew). It refuses when
  the Owner has not entered a future date yet, rather than inventing one. A row is valid through the whole of its end date in
  UTC; `reviewOpen` is true from three weeks before it.
- `auditRow` is the `member_audit` row, written in the same batch as the change, with `cloudflare: "pending"` until the sync
  answers. `allowList(rows, nowMs, catalog)` is the email list the app's Access group should hold; the sync itself is Capsid's (ruling 1:
  Capsid is the only holder of the Cloudflare token).

**Tests.** `test/members.test.mjs`. Each rule was planted broken once and seen to fail a test: a lead granting their own layer,
a bundle wider than the granter's, an Owner removing or demoting the Primary Owner (by an `owner` row and by a stray row under
his email), a peer managed, a removed or expired row admitted, the expiry boundary moved a day, an end date lengthened, a
two-line reason.

## The Access sign-in

Every MCP server in the family signs a person in through Cloudflare Access for SaaS (OIDC), one login for all of them, with
`./access-login`:

```js
import {
  accessSaas,
  newSignIn,
  authorizationUrl,
  finishSignIn,
} from "@dustinedwards/site-runtime/access-login";

// After consent: the verifier and nonce go in the provider's upstream state, server-side.
const signIn = newSignIn();
const { state, headers } = await env.OAUTH_PROVIDER.beginUpstream(approved.request, {
  data: signIn,
  headers: approved.headers,
});
return redirect(
  await authorizationUrl(saas, { redirectUri: `${origin}/callback`, state, ...signIn }),
  headers,
);
// On /callback:
const { request: original, data } = await env.OAUTH_PROVIDER.finishUpstream(request);
const signedIn = await finishSignIn(saas, {
  code,
  redirectUri: `${origin}/callback`,
  verifier: data.verifier,
  nonce: data.nonce,
});
if (!signedIn.ok || !isAdministrator(signedIn.email)) return refuse(original);
```

- The state of a sign-in in flight is not kept here: `@cloudflare/workers-oauth-provider`'s `beginUpstream` and
  `finishUpstream` hold it server-side, bind it to the browser and spend it once. Never put the verifier or the nonce
  in a cookie.
- Every endpoint derives from `ACCESS_TEAM_DOMAIN` (`https://<team>.cloudflareaccess.com`) and the SaaS app's client id.
  A missing setting makes `accessSaas` null, and the door stays shut.
- PKCE (S256) and an OIDC nonce on every sign-in. The code exchange gives up after 15 seconds
  (`token-exchange-unanswered`), so a hung Access does not hold the sign-in.
- The ID token is checked with WebCrypto against the SaaS app's keys, with no JWT library. It must be RS256, from the
  right issuer, for this audience, and within expiry and not-before (60 seconds of skew allowed). The nonce must match,
  `email_verified` must not be false, and an email must be present. An unknown kid refetches once, so a key rotation
  does not lock the door.
- Who may sign in is the caller's to decide; the module admits nobody by itself.

**Tests.** `test/access-login.test.mjs` runs against a key pair made in the test and a fake token endpoint. Each of these
checks was removed once and seen to fail a test: the signature, issuer, expiry, algorithm, nonce and `email_verified`
checks.
