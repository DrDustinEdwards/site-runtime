/** The registry's signed-in apps (./sites.mjs exports them with the rest; change one, then `node update-sites-values.mjs`). */
/** @typedef {import("./sites.mjs").SiteEntry} SiteEntry */
import {
  coepCredentialless,
  coepStaged,
  hashed,
  typesEnforced,
  unlistedStaged,
} from "./sites-optins.mjs";

// workers/security-headers.ts: the standard exactly, behind Access; the beacon is never injected.
/** @type {SiteEntry} */
export const carrelDesk = {
  id: "carrel-desk",
  origin: "https://desk.dustinedwards.info",
  optIns: {
    strictDynamic: {
      value: true,
      reason:
        "The nonced entry scripts load the route chunks (workers/security-headers.ts appPolicy).",
    },
    coep: /* @__PURE__ */ coepStaged(
      "the editor frames each draft's preview, the site's own markup under a sandbox policy, which COEP would refuse unless it carries it too",
    ),
    integrityPolicy: {
      value: /** @type {const} */ ("enforce"),
      reason:
        "React Router writes integrity for every chunk into the import map and the modulepreloads (subResourceIntegrity: true, react-router.config.ts), Desk loads no script from another origin, and a Playwright run of the harness with the enforced header loaded every page and editor chunk with none blocked.",
    },
    trustedTypes: typesEnforced,
    denyUnlisted: unlistedStaged,
  },
  assets: { paths: /* @__PURE__ */ hashed("/assets/*") },
  signIn: { admin: ["/"] },
};

// workers/app.ts: the standard exactly; the front page is public and /my is behind Access.
/** @type {SiteEntry} */
export const home = {
  id: "home",
  origin: "https://home.dustinedwards.info",
  optIns: {
    coep: coepCredentialless,
    integrityPolicy: {
      value: /** @type {const} */ ("enforce"),
      reason: "The pages run no script at all (workers/app.ts), so there is none to block.",
    },
    trustedTypes: typesEnforced,
    denyUnlisted: {
      value: true,
      reason: "The pages load only their own stylesheet, images and fonts (workers/app.ts).",
    },
  },
  deviations: {
    C3: {
      reason:
        "The pages run no script (default-src 'none', workers/app.ts): no nonce or hash for 'strict-dynamic' to start from.",
    },
  },
  assets: { paths: /* @__PURE__ */ hashed("/assets/*") },
  signIn: { admin: ["/my"] },
};

// src/security-headers.ts, src/dashboard-csp.ts
/** @type {SiteEntry} */
export const capsidPortal = {
  id: "capsid-portal",
  origin: "https://portal.dustinedwards.info",
  optIns: {
    denyUnlisted: {
      value: true,
      reason:
        "The dashboard loads only its own scripts, styles and data: images (src/dashboard-csp.ts).",
    },
    coep: {
      value: /** @type {const} */ ("credentialless"),
      reason:
        "Enforced 2026-11-21: the Portal embeds no frame or player and loads nothing from another origin, and the coep reports (./csp-report) showed no refusal.",
    },
    integrityPolicy: {
      value: "enforce",
      reason:
        "React Router writes integrity for every chunk into the import map and the modulepreloads (subResourceIntegrity: true, dashboard/react-router.config.ts), the Portal loads no script from another origin, and a Playwright run of the production build with the enforced header, clicking through every view, loaded every chunk with none blocked.",
    },
    trustedTypes: typesEnforced,
  },
  deviations: {
    C3: {
      reason:
        "The dashboard is a Vite build served as files under script-src 'self' (src/dashboard-csp.ts): no nonce or hash for 'strict-dynamic' to start from.",
    },
  },
  signIn: { admin: ["/"] },
};
