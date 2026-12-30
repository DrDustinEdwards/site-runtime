import assert from "node:assert/strict";
import { test } from "node:test";

import {
  accessAllowed,
  accessDrift,
  accessDriftHashed,
  adminListResponse,
  fetchAdminList,
  parseAdminList,
  rosterGatedFindings,
} from "../access-drift.mjs";
import { keys, sign } from "./jwt.mjs";

const TOKEN = "sample-token";
/** @type {Record<string, unknown>} */
const API = {
  "/accounts/acc/access/apps": [
    { id: "other", name: "Other admin" },
    { id: "app1", name: "Sample admin" },
  ],
  "/accounts/acc/access/apps/app1/policies": [
    {
      name: "Admins",
      decision: "allow",
      include: [
        { email: { email: "Owner@Example.com" } },
        { group: { id: "g1" } },
        { email_list: { id: "l1" } },
        { email_domain: { domain: "example.org" } },
      ],
      exclude: [{ email: { email: "gone@example.com" } }],
    },
    { id: "p2", name: "Reusable", decision: "allow" },
    { name: "Health", decision: "bypass", include: [{ everyone: {} }] },
    { name: "Robots", decision: "non_identity", include: [{ any_valid_service_token: {} }] },
  ],
  "/accounts/acc/access/policies/p2": { include: [{ email: { email: "reuse@example.com" } }] },
  "/accounts/acc/access/groups/g1": {
    name: "Staff",
    include: [
      { email: { email: "staff@example.com" } },
      { email: { email: "left@example.com" } },
      { group: { id: "g1" } },
    ],
    exclude: [{ email: { email: "left@example.com" } }],
  },
  "/accounts/acc/gateway/lists/l1/items": [
    [{ value: "listed@example.com" }, { value: "gone@example.com" }],
  ],
};

test("drift lists who Access lets in and the app does not, the reverse, and the rules no list can name", async () => {
  /** @type {string[]} */
  const seen = [];
  const fakeFetch = async (/** @type {string} */ url, /** @type {RequestInit} */ init) => {
    const pathname = new URL(url).pathname.replace("/client/v4", "");
    assert.equal(new Headers(init.headers).get("authorization"), `Bearer ${TOKEN}`);
    assert.doesNotMatch(url, new RegExp(TOKEN));
    seen.push(pathname);
    if (!(pathname in API))
      return Response.json({ success: false, errors: [{ message: "not found" }] }, { status: 404 });
    return Response.json({
      success: true,
      result: API[pathname],
      result_info: { page: 1, total_pages: 1 },
    });
  };
  const allowed = await accessAllowed({
    accountId: "acc",
    appName: "Sample admin",
    token: TOKEN,
    fetch: /** @type {typeof fetch} */ (fakeFetch),
  });
  assert.deepEqual([...allowed.emails].sort(), [
    "listed@example.com",
    "owner@example.com",
    "reuse@example.com",
    "staff@example.com",
  ]);
  assert.deepEqual(allowed.open, [
    'policy "Admins": every address at example.org',
    'policy "Health": Bypass lets anyone in',
  ]);

  const admins = parseAdminList(
    "owner@example.com, staff@example.com\n# reviewers\nreuse@example.com,listed@example.com\nnew@example.com",
  );
  assert.deepEqual(accessDrift(allowed, admins), {
    onlyInAccess: [],
    onlyInApp: ["new@example.com"],
    open: allowed.open,
  });
  assert.deepEqual(accessDrift({ emails: allowed.emails, open: [] }, admins.slice(0, 4)), {
    onlyInAccess: [],
    onlyInApp: [],
    open: [],
  });

  await assert.rejects(
    accessAllowed({
      accountId: "acc",
      appName: "Missing",
      token: TOKEN,
      fetch: /** @type {typeof fetch} */ (fakeFetch),
    }),
    /no Access application named "Missing"/,
  );
});

test("the site serves its list hashed to an Access service token only, and the job compares hashes", async () => {
  const env = { ACCESS_TEAM_DOMAIN: "sample.cloudflareaccess.com", ACCESS_AUD: "aud-1" };
  const now = Math.floor(Date.now() / 1000);
  const token = (/** @type {Record<string, unknown>} */ who) =>
    sign({
      iss: "https://sample.cloudflareaccess.com",
      aud: ["aud-1"],
      iat: now,
      exp: now + 60,
      ...who,
    });
  const ask = async (/** @type {Record<string, unknown>} */ who) =>
    adminListResponse(
      new Request("https://example.com/admin/access-drift", {
        headers: { "cf-access-jwt-assertion": await token(who) },
      }),
      env,
      {
        admins: ["Owner@example.com", "staff@example.com", "new@example.com"],
        keys,
      },
    );
  assert.equal(
    (await ask({ email: "owner@example.com" })).status,
    404,
    "a person, even an admin, gets nothing",
  );
  assert.equal(
    (
      await adminListResponse(new Request("https://example.com/admin/access-drift"), env, {
        admins: ["a@example.com"],
        keys,
      })
    ).status,
    404,
  );
  const answer = await ask({ common_name: "drift.access" });
  assert.equal(answer.headers.get("cache-control"), "private, no-store");
  const text = await answer.text();
  assert.doesNotMatch(text, /example\.com/, "no address leaves the site");

  /** @type {Headers | undefined} */
  let sent;
  const list = await fetchAdminList("https://example.com/admin/access-drift", {
    clientId: "id.access",
    clientSecret: "sample-secret",
    fetch: /** @type {typeof fetch} */ (
      async (_url, init) => ((sent = new Headers(init?.headers)), new Response(text))
    ),
  });
  assert.equal(sent?.get("cf-access-client-id"), "id.access");
  const drift = await accessDriftHashed(
    { emails: new Set(["owner@example.com", "staff@example.com", "extra@example.com"]), open: [] },
    list,
  );
  assert.deepEqual(drift, {
    onlyInAccess: ["extra@example.com"],
    onlyInAppCount: 1,
    admins: 3,
    open: [],
  });
});

test("an application its roster guards is meant to admit everyone with a login; a bypass, a domain or no such policy is the finding", () => {
  const open = { emails: new Set(), open: ['policy "People": everyone'] };
  assert.deepEqual(rosterGatedFindings(open), []);
  assert.deepEqual(
    rosterGatedFindings({
      emails: new Set(["a@example.com"]),
      open: ['policy "People": everyone', 'policy "Old": every address at example.org'],
    }),
    ['policy "Old": every address at example.org'],
  );
  assert.deepEqual(
    rosterGatedFindings({ emails: new Set(), open: ['policy "Health": Bypass lets anyone in'] }),
    [
      'policy "Health": Bypass lets anyone in',
      "no Allow policy admits everyone with a login, so a person added to the roster cannot sign in",
    ],
  );
  // An application that still holds an allow list of addresses only: a new person cannot get in.
  assert.deepEqual(rosterGatedFindings({ emails: new Set(["a@example.com"]), open: [] }), [
    "no Allow policy admits everyone with a login, so a person added to the roster cannot sign in",
  ]);
});

test("an exclude that cannot be read is reported, a broken body is an error, and a full page is followed", async () => {
  const api = (/** @type {(path: string, page: number) => Response} */ answer) =>
    accessAllowed({
      accountId: "acc",
      appName: "A",
      token: TOKEN,
      fetch: /** @type {typeof fetch} */ (
        async (/** @type {string} */ url, /** @type {RequestInit} */ init) => {
          assert.ok(init.signal, "every call is bounded");
          const at = new URL(url);
          return answer(at.pathname, Number(at.searchParams.get("page")));
        }
      ),
    });
  const ok = (/** @type {unknown} */ result) => Response.json({ success: true, result });
  const others = Array.from({ length: 100 }, (_, i) => ({ id: `o${i}`, name: `o${i}` }));
  const allowed = await api((path, page) => {
    if (path.endsWith("/apps")) return ok(page === 1 ? others : [{ id: "a", name: "A" }]);
    if (path.endsWith("/groups/g")) return ok({ name: "Out", include: [{ geo: {} }] });
    return ok([
      {
        name: "P",
        decision: "allow",
        include: [{ everyone: {} }],
        exclude: [{ email_domain: { domain: "x.test" } }, { group: { id: "g" } }],
      },
    ]);
  });
  assert.deepEqual(allowed.open, [
    'policy "P": everyone',
    'policy "P": an exclude of every address at x.test, which cannot be read',
    'policy "P": an exclude of group "Out": a geo rule, which cannot be read',
  ]);
  assert.deepEqual(rosterGatedFindings(allowed), []);
  await assert.rejects(
    api(() => new Response("<html>")),
    /200 with a body that is not JSON/,
  );
});
