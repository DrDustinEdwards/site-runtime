// The consent step and the Access round trip, against a fake provider that records what the handler hands it and a
// fake Access (token endpoint and keys), and the registration allowlist. PLANT tests are the ones that fail if the
// guard they name is removed.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";

import {
  describeRedirect,
  isAdminUser,
  loginHandler,
  registrationLimited,
  registrationRefusal,
} from "../mcp-login.mjs";
import { publicJwk as jwk, sign as idToken } from "./jwt.mjs";

const ORIGIN = "https://wrapper.test";
const TEAM = "https://sample.cloudflareaccess.com";
const ISSUER = `${TEAM}/cdn-cgi/access/sso/oidc/client-id`;
const AUTH_REQUEST = {
  clientId: "https://client.example.com/meta",
  redirectUri: "https://client.example.com/cb",
  scope: ["s.read", "s.write"],
  state: "s",
};

const handler = loginHandler({
  name: "Sample Admin",
  scopes: { read: "s.read", write: "s.write" },
  about: "<p>Sample.</p>",
  admit: isAdminUser,
});

function setup() {
  /** @type {{ upstream?: { request: typeof AUTH_REQUEST, data: { verifier: string, nonce: string } }, approvedScope?: string[], completed?: Record<string, any> }} */
  const seen = {};
  const env = /** @type {any} */ ({
    ACCESS_TEAM_DOMAIN: TEAM,
    ACCESS_SAAS_CLIENT_ID: "client-id",
    ACCESS_SAAS_CLIENT_SECRET: "client-secret",
    ADMIN_EMAIL: "admin@example.com",
    PUBLIC_ORIGIN: ORIGIN,
    OAUTH_PROVIDER: {
      /** @param {Request} _request @param {string} handle @param {{ scope: string[] }} options */
      async approveConsent(_request, handle, options) {
        assert.equal(handle, "h1");
        seen.approvedScope = options.scope;
        return { request: AUTH_REQUEST, headers: new Headers() };
      },
      /** @param {typeof AUTH_REQUEST} request @param {{ data: { verifier: string, nonce: string } }} options */
      async beginUpstream(request, options) {
        seen.upstream = { request, data: options.data };
        return {
          state: "upstream-state",
          headers: new Headers({ "Set-Cookie": "__Host-upstream=bound" }),
        };
      },
      async finishUpstream() {
        assert.ok(seen.upstream, "the callback came before the sign-in started");
        return { ...seen.upstream, headers: new Headers() };
      },
      async lookupClient() {
        return { clientName: "Sample Client" };
      },
      /** @param {Record<string, unknown>} options */
      async completeAuthorization(options) {
        seen.completed = options;
        return { redirectTo: "https://client.example.com/cb?code=x" };
      },
    },
  });
  return { env, seen };
}

const realFetch = globalThis.fetch;
/** @type {(nonce: string) => Record<string, unknown>} */
let tokenClaims;
let lastNonce = "";

/** The claims of a valid sign-in by the administrator; a test overrides what it refuses on. */
const claimsFor = (
  /** @type {string} */ nonce,
  /** @type {Record<string, unknown>} */ over = {},
) => ({
  iss: ISSUER,
  aud: "client-id",
  exp: Math.floor(Date.now() / 1000) + 300,
  nonce,
  email: "Admin@Example.com",
  ...over,
});

/** The sign-in came back to the client as access_denied, with nothing granted. */
function assertDenied(/** @type {Response} */ res, /** @type {{ completed?: unknown }} */ seen) {
  assert.equal(
    new URL(res.headers.get("location") ?? "").searchParams.get("error"),
    "access_denied",
  );
  assert.equal(seen.completed, undefined);
}

beforeEach(() => {
  tokenClaims = claimsFor;
  globalThis.fetch = /** @type {typeof fetch} */ (
    async (input, init) => {
      const url = String(input);
      if (url === `${ISSUER}/jwks`) return Response.json({ keys: [jwk] });
      assert.equal(url, `${ISSUER}/token`);
      assert.equal(
        new URLSearchParams(String(init?.body)).get("redirect_uri"),
        `${ORIGIN}/callback`,
      );
      return Response.json({ id_token: await idToken(tokenClaims(lastNonce)) });
    }
  );
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** @param {any} env @param {boolean} allowWrite */
async function approve(env, allowWrite) {
  const form = new URLSearchParams();
  form.set("handle", "h1");
  form.set("decision", "approve");
  if (allowWrite) form.set("allow_write", "1");
  return handler.fetch(new Request(`${ORIGIN}/authorize`, { method: "POST", body: form }), env);
}

describe("the consent POST", () => {
  test("sends the browser to Access with the provider's state, and keeps the verifier and nonce in it, not in a cookie", async () => {
    const { env, seen } = setup();
    const res = await approve(env, true);
    assert.equal(res.status, 302);
    const location = new URL(res.headers.get("location") ?? "");
    assert.equal(location.origin + location.pathname, `${ISSUER}/authorization`);
    assert.equal(location.searchParams.get("state"), "upstream-state");
    assert.equal(location.searchParams.get("redirect_uri"), `${ORIGIN}/callback`);
    assert.equal(location.searchParams.get("nonce"), seen.upstream?.data.nonce);
    const verifier = seen.upstream?.data.verifier ?? "";
    assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
    // PLANT: neither the verifier nor the nonce reaches the browser outside the Access URL's nonce.
    assert.equal(res.headers.get("set-cookie"), "__Host-upstream=bound");
    assert.ok(!location.href.includes(verifier));
  });

  test("PLANT: the grant is what the box says, read only unless ticked", async () => {
    const off = setup();
    await approve(off.env, false);
    assert.deepEqual(off.seen.approvedScope, ["s.read"]);
    assert.deepEqual(off.seen.upstream?.request.scope, ["s.read"]);
    const on = setup();
    await approve(on.env, true);
    assert.deepEqual(on.seen.approvedScope, ["s.read", "s.write"]);
  });

  test("PLANT: a body that is not the form, or is over 64 KiB, is refused before it is parsed", async () => {
    const { env } = setup();
    const post = (/** @type {BodyInit} */ body) =>
      handler.fetch(new Request(`${ORIGIN}/authorize`, { method: "POST", body }), env);
    assert.deepEqual(
      [
        (await post("{}")).status,
        (await post(new URLSearchParams({ handle: "x".repeat(70_000) }))).status,
      ],
      [415, 413],
    );
  });
});

describe("the authorize GET", () => {
  /** @param {Record<string, unknown>} request */
  function authorizeEnv(request) {
    const { env } = setup();
    let consented = false;
    env.OAUTH_PROVIDER.parseAuthRequest = async () => ({ ...AUTH_REQUEST, ...request });
    env.OAUTH_PROVIDER.beginConsent = async () => {
      consented = true;
      return { handle: "h1", headers: new Headers() };
    };
    return { env, consented: () => consented };
  }
  const get = (/** @type {any} */ env) =>
    handler.fetch(new Request(`${ORIGIN}/authorize?client_id=x`), env);

  test("PLANT: a request without a PKCE challenge is refused before the consent page, whatever the client registered as", async () => {
    const without = authorizeEnv({});
    const res = await get(without.env);
    assert.equal(res.status, 400);
    assert.match(await res.text(), /PKCE is required/);
    assert.equal(without.consented(), false);

    const withChallenge = authorizeEnv({
      codeChallenge: "c".repeat(43),
      codeChallengeMethod: "S256",
    });
    assert.equal((await get(withChallenge.env)).status, 200);
    assert.equal(withChallenge.consented(), true);
  });
});

describe("the callback", () => {
  /** @param {any} env @param {ReturnType<typeof setup>["seen"]} seen */
  async function signIn(env, seen) {
    await approve(env, false);
    lastNonce = seen.upstream?.data.nonce ?? "";
    return handler.fetch(new Request(`${ORIGIN}/callback?code=c1&state=upstream-state`), env);
  }

  test("the administrator, by email in any case, completes with the granted scope", async () => {
    const { env, seen } = setup();
    const res = await signIn(env, seen);
    assert.equal(res.headers.get("location"), "https://client.example.com/cb?code=x");
    assert.equal(seen.completed?.userId, "admin@example.com");
    assert.deepEqual(seen.completed?.scope, ["s.read"]);
    assert.deepEqual(seen.completed?.props, {
      email: "Admin@Example.com",
      scopes: ["s.read"],
      client: "Sample Client",
      clientId: AUTH_REQUEST.clientId,
    });
  });

  test("a server with several people: an admit object travels with the grant, and its refusal names who is let in", async () => {
    const team = loginHandler({
      name: "Sample Team",
      scopes: { read: "s.read", write: "s.write" },
      about: "<p>Sample.</p>",
      admit: (_env, user) =>
        user.email.toLowerCase() === "admin@example.com" ? { personId: 7 } : null,
      admits: {
        refusal: "This person is not in Sample.",
      },
    });
    const { env, seen } = setup();
    await approve(env, false);
    lastNonce = seen.upstream?.data.nonce ?? "";
    await team.fetch(new Request(`${ORIGIN}/callback?code=c1&state=upstream-state`), env);
    assert.equal(seen.completed?.props.personId, 7);
    const other = setup();
    tokenClaims = (nonce) => claimsFor(nonce, { email: "someone@example.com" });
    await approve(other.env, false);
    lastNonce = other.seen.upstream?.data.nonce ?? "";
    const res = await team.fetch(
      new Request(`${ORIGIN}/callback?code=c1&state=upstream-state`),
      other.env,
    );
    assert.equal(
      new URL(res.headers.get("location") ?? "").searchParams.get("error_description"),
      "This person is not in Sample.",
    );
    assert.equal(other.seen.completed, undefined);
  });

  test("PLANT: anyone else is refused back to the client, and nothing is granted", async () => {
    const { env, seen } = setup();
    tokenClaims = (nonce) => claimsFor(nonce, { email: "someone@example.com" });
    const res = await signIn(env, seen);
    assertDenied(res, seen);
  });

  test("PLANT: an unset ADMIN_EMAIL admits nobody", async () => {
    const { env, seen } = setup();
    env.ADMIN_EMAIL = " ";
    const res = await signIn(env, seen);
    assertDenied(res, seen);
  });

  test("PLANT: a token carrying another sign-in's nonce is refused", async () => {
    const { env, seen } = setup();
    tokenClaims = () => claimsFor("another", { email: "admin@example.com" });
    const res = await signIn(env, seen);
    assertDenied(res, seen);
  });
});

describe("registrationRefusal", () => {
  const GEMINI = "https://vertexaisearch.cloud.google.com/oauth-redirect";
  const LIST = ` ${GEMINI} , https://grok.com/connectors/oauth/callback`;

  test("allows only redirect URIs listed exactly, and an empty list refuses all", () => {
    assert.equal(registrationRefusal(LIST, { redirect_uris: [GEMINI] }), null);
    assert.match(registrationRefusal("", { redirect_uris: [GEMINI] }) ?? "", /closed/);
    assert.match(registrationRefusal(LIST, { redirect_uris: [] }) ?? "", /at least one/);
  });

  test("PLANT: a near miss, or an http callback even when listed, is refused, naming it", () => {
    const listed = `${LIST} http://insecure.example/cb`;
    for (const uri of [
      `${GEMINI}/`,
      `${GEMINI}?x=1`,
      "https://vertexaisearch.cloud.google.com/oauth",
      GEMINI.toUpperCase(),
      "http://insecure.example/cb",
    ]) {
      assert.match(
        registrationRefusal(listed, { redirect_uris: [GEMINI, uri] }) ?? "",
        /not allowlisted/,
        uri,
      );
    }
    // The refusal also says everything the request named, so the server log shows the real payload.
    assert.match(
      registrationRefusal(LIST, { redirect_uris: [GEMINI, "http://localhost:8787/callback"] }) ??
        "",
      /named 2 redirect URI\(s\), \["https:\/\/vertexaisearch[^\]]*localhost:8787\/callback"\], with token_endpoint_auth_method "none given"/,
    );
  });
});

describe("registrationLimited", () => {
  const ALLOWED = "https://client.example.com/cb";
  /** A KV in a map, and a registration from `ip` naming `redirect`, at time 0. */
  function door() {
    const store = new Map();
    const kv = {
      get: async (/** @type {string} */ k) => store.get(k) ?? null,
      put: async (/** @type {string} */ k, /** @type {string} */ v) => void store.set(k, v),
    };
    return (/** @type {string} */ ip, /** @type {string} */ redirect = ALLOWED) =>
      registrationLimited(
        new Request(`${ORIGIN}/register`, {
          method: "POST",
          headers: { "CF-Connecting-IP": ip },
          body: JSON.stringify({ redirect_uris: [redirect] }),
        }),
        kv,
        ALLOWED,
        0,
      );
  }
  test("PLANT: the sixth registration from one address in an hour is refused; junk never closes the day for others", async () => {
    const register = door();
    for (let i = 0; i < 5; i++) assert.equal(await register("192.0.2.1", ALLOWED), null);
    assert.equal((await register("192.0.2.1", ALLOWED))?.status, 429);
    // 40 junk registrations from eight addresses spend nothing of the daily 30.
    for (let n = 0; n < 8; n++)
      for (let i = 0; i < 5; i++)
        assert.equal(await register(`198.51.100.${n}`, "https://evil.example.com/cb"), null);
    assert.equal(await register("203.0.113.1", ALLOWED), null);
  });

  test("a refusal is logged as one scrubbed event that names the counter and carries no address", async (t) => {
    const lines = /** @type {string[]} */ ([]);
    t.mock.method(console, "warn", (/** @type {string} */ line) => void lines.push(line));
    const register = door();
    for (let i = 0; i < 5; i++) await register("192.0.2.77");
    assert.equal((await register("192.0.2.77"))?.status, 429);
    assert.equal(lines.length, 1);
    assert.deepEqual(JSON.parse(lines[0]), {
      event: "registration_limited",
      door: "registration-limited",
      limit: "address",
    });
    assert.doesNotMatch(lines[0], /192\.0\.2|77/);
  });
});

test("describeRedirect: a loopback host or an app's own scheme is an app on this computer; a web host is not", () => {
  assert.deepEqual(describeRedirect("http://127.0.0.1:53682/callback"), {
    host: "127.0.0.1",
    local: true,
    warning: describeRedirect("cursor://cb").warning,
  });
  assert.equal(describeRedirect("cursor://anysphere.cursor-retrieval/oauth").host, "cursor://");
  assert.ok(describeRedirect("http://[::1]/cb").local);
  assert.deepEqual(describeRedirect("https://claude.ai/api/mcp/auth_callback"), {
    host: "claude.ai",
    local: false,
    warning: null,
  });
  assert.equal(describeRedirect("https://localhost.example.com/cb").local, false);
});

test("a callback with no code leaves a refused sign-in row", async () => {
  /** @type {any[]} */
  const rows = [];
  const audited = loginHandler({
    name: "Sample Admin",
    scopes: { read: "s.read", write: "s.write" },
    about: "<p>Sample.</p>",
    admit: isAdminUser,
    audit: { name: "sample", version: "1" },
  });
  const { env } = setup();
  env.TOOL_CALL_LOG = {
    idFromName: () => "log",
    get: () => ({
      fetch: async (/** @type {string} */ _url, /** @type {RequestInit} */ init) => {
        rows.push(JSON.parse(String(init.body)));
        return new Response(null, { status: 204 });
      },
    }),
  };
  env.OAUTH_PROVIDER.finishUpstream = async () => ({
    request: AUTH_REQUEST,
    data: {},
    headers: new Headers(),
  });
  await audited.fetch(new Request(`${ORIGIN}/callback?error=access_denied&state=s`), env);
  assert.equal(rows.length, 1);
  assert.match(JSON.stringify(rows[0]), /no-code/);
});
