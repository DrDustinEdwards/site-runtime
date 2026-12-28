/**
 * The registry's S2, C3, C7, C8, C9 and I3 opt-ins (./sites), staged or declined with the reason the site's code gives.
 */

export const coepCredentialless = {
  value: /** @type {const} */ ("credentialless"),
  reason:
    "The pages embed no frame and load nothing from another origin that needs a cookie (the beacon included).",
};
export const coepStaged = (/** @type {string} */ why) => ({
  value: /** @type {const} */ ("credentialless"),
  reportOnly: true,
  reason: `Report-Only first: ${why}; the coep reports (./csp-report) show what enforcing would refuse.`,
});
/** A site whose posts embed players (./embeds): none sends COEP, so enforcing it would refuse every one. */
export const coepEmbeds = (/** @type {string} */ why) =>
  coepStaged(
    `${why}; and a post's players (./embeds) send no Cross-Origin-Embedder-Policy, so enforcing it would refuse them`,
  );
/** The opt-ins of a site whose form draws Cloudflare's Turnstile: its frame sends no CORP and its script is unpinned. */
export const turnstileOptIns = (/** @type {string} */ where) => ({
  coep: /* @__PURE__ */ coepEmbeds(`${where}'s Turnstile challenge frame sends no CORP`),
  integrityPolicy: integrityTurnstile,
});
export const embeds = (/** @type {string} */ where) => ({
  value: true,
  reason: `Posts embed the players Dustin uses through Prelum's ::embed (${where}), loaded only on the reader's click.`,
});
export const doorCoep = {
  value: /** @type {const} */ ("credentialless"),
  reason:
    "The door's pages load nothing from another origin (default-src 'none'). Its COOP stays off for the popup sign-in, so this isolates nothing; it refuses what nothing loads.",
};

export const integrityStaged = {
  value: /** @type {const} */ ("report-only"),
  reason:
    "React Router writes integrity for every chunk into the import map and the modulepreloads (subResourceIntegrity: true, react-router.config.ts), and the edge injects the beacon with its own; Report-Only until the integrity-violation reports show none missing.",
};
export const integrityEnforced = {
  value: /** @type {const} */ ("enforce"),
  reason:
    "devkit's siteScript writes integrity and crossorigin on /site.js and preloads every island chunk, including those import()ed, with its integrity (devkit 0.55.3), and a Playwright run with the enforced header on the live site loaded every page script with none blocked.",
};
export const integrityTurnstile = {
  value: /** @type {const} */ ("report-only"),
  reason:
    "Cloudflare's Turnstile script (challenges.cloudflare.com/turnstile/v0/api.js) is loaded from another origin and cannot carry an integrity attribute (Cloudflare ships it unpinned), so an enforced Integrity-Policy blocks it and the sign-in or sign-up form fails closed; the site's own scripts all carry integrity.",
};
export const integrityStagedStatic = {
  value: /** @type {const} */ ("report-only"),
  reason:
    "The build writes its own <script> tags; Report-Only until each carries integrity (integrityHash, ./csp) and crossorigin, which Integrity-Policy needs of a classic script, and the reports show none missing.",
};
export const integrityNoScript = {
  value: /** @type {const} */ ("enforce"),
  reason: "The door's pages run no script (default-src 'none'), so none lacks integrity.",
};

export const typesEnforced = {
  value: /** @type {const} */ (true),
  reason:
    "Enforced: every sink the site's code reaches goes through a named policy (Capsomer's markup() and trustedHtml(), Enarratio's parser, ./turnstile) or is built as DOM, and the default policy (./trusted-types, installed by startPage) passes React DOM 19's script element and text-only strings and escapes the rest. The Report-Only policy's reports (buildStagedPolicy) showed no sink left before this was enforced (2026-11-11).",
};
export const typesEnforcedStatic = {
  value: /** @type {const} */ (true),
  reason:
    "Enforced: the site's own scripts hand no sink a plain string (markup goes through Capsomer's trusted-html or is built as DOM), and the Report-Only policy's reports showed none before this was enforced (2026-11-11).",
};
export const typesNoScript = {
  value: /** @type {const} */ (true),
  reason: "The door's pages run no script, so no string reaches a sink.",
};

export const unlistedStaged = {
  value: /** @type {const} */ ("report-only"),
  reason:
    "default-src 'self' still lets in every kind the policy does not name (the web manifest among them); denyUnlisted in the Report-Only policy (buildStagedPolicy) names each kind a page needs before default-src 'none' is enforced.",
};
export const nothingUnlisted = {
  value: true,
  reason: "A static site that loads nothing beyond what its policy names: default-src 'none'.",
};

export const beaconNotStrict = {
  reason:
    "buildContentSecurityPolicy refuses strictDynamic beside cloudflareWebAnalytics: 'strict-dynamic' makes a browser ignore host sources, and the edge injects the Web Analytics beacon with no nonce, and with an integrity that changes at each Cloudflare release, so neither a nonce nor a hash can let it run.",
};

// bsw's beacon is the manual one (workers.dev is not proxied), so the automatic beacon's reason does not apply;
// 'strict-dynamic' fits neither a shared edge-cached page (no nonce) nor an unpinned beacon (no hash).
export const bswNotStrict = {
  reason:
    "Pages are edge-cached and shared, so a per-request nonce cannot cover them, and a hash admits an external script only with an integrity attribute, which Cloudflare's manual Web Analytics beacon cannot carry (unpinned by design). The policy names /site.js ('self') and the one beacon file exactly, with no wildcard host.",
};

/** C8's form targets: a site's own POST that redirects to a payment provider's checkout. */
export const stripeForms = {
  value: [
    "https://checkout.stripe.com",
    "https://connect.stripe.com",
    "https://marketplace.stripe.com",
    "https://dashboard.stripe.com",
  ],
  reason:
    "Stripe Checkout; Connect OAuth; the Stripe App's install link (marketplace.stripe.com), which /connect's POST redirects to; and the Dashboard, where the app's approve page and its held install send the person back (/stripe-app/authorize, /stripe-app/installed). Browsers check every redirect hop of a native POST against form-action, so Chromium canceled the approve page's POST until the Dashboard was named (foxhound #1085).",
};
export const paypalForms = {
  value: ["https://www.paypal.com", "https://www.sandbox.paypal.com"],
  reason:
    "PayPal checkout, which the registration page's Pay form redirects to (app/lib/payments); the sandbox before live keys.",
};

export const IMMUTABLE = { "Cache-Control": "public, max-age=31536000, immutable" };
/** The build's content-hashed output: /assets/, /islands/ and root /site-<hash>.js where a site has them. */
export const hashed = (/** @type {string[]} */ ...patterns) =>
  Object.fromEntries(patterns.map((p) => [p, IMMUTABLE]));
