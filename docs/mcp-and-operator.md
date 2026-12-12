# MCP, agents and the operator API

_Part of the [site-runtime reference](../README.md). The MCP login and tool-call log, the server scaffold, the admin MCP Worker, named agent keys, the operator API, and the checks around them._

## The MCP login and the tool-call log

The MCP servers (Dustin Edwards Admin, Foxing Admin, Foxhound Admin, and Carrel with several people) sit behind `@cloudflare/workers-oauth-provider`
and share everything else in front of it: the consent page, the Access round trip, the administrator check, the
registration allowlist and the tool-call log. Each server passes what is its own:

```js
import { isAdminUser, loginHandler, registrationRefusal } from "@dustinedwards/site-runtime/mcp-login";

export const defaultHandler = loginHandler({
  name: "Sample Admin",
  scopes: { read: "sample.read", write: "sample.write" },
  about: "<p>Sample Admin runs sample.example.com. It will always be able to read. Changes need the box below.</p>",
  admit: isAdminUser,
});
// In the provider's options:
clientRegistrationCallback: ({ clientMetadata }) => {
  const why = registrationRefusal(env.DCR_REDIRECT_URIS, clientMetadata);
  return why ? { code: "invalid_redirect_uri", description: why } : undefined;
},
```

- `loginHandler` is the provider's `defaultHandler`: `/health`, the consent page and its form on `/authorize`, and
  `/callback`. The callback address is `PUBLIC_ORIGIN` (or the request's origin) plus `/callback`. A missing Access setting
  answers 503: not configured means not open.
- Least scope first: every grant holds the read scope, and the write scope only when the administrator ticks the box
  (it starts ticked only when the client asked for it). The grant's props are `{ email, scopes, client, clientId }`,
  `client` being the name the consent page showed, for the server's own log. The page says who publishes a CIMD client
  (its metadata URL's host) and that a registered client's name is its own claim.
- `admit` decides who is let in; `isAdminUser` is `isAdminEmail` (`ADMIN_EMAIL` or a `CO_OWNER_EMAILS` entry, without case), and an unset `ADMIN_EMAIL` admits nobody.
  A server with several people returns an object instead of `true` (Carrel's `{ personId }`): it admits, and its fields
  join the grant's props for the server to check again on every request. `admits: { refusal }` then says who
  is refused, in the redirect's error (default: the configured administrator). `wantsWrite(requested)`
  decides whether the write box starts ticked (default: the client asked for the write scope), and `health(env)` answers
  `/health` (default: `healthResponse({ sha: env.DEPLOY_SHA })` from `./health`, so an MCP Worker's /health is
  `application/health+json`, no-store and noindex, with the deployed commit when `DEPLOY_SHA` is set). `revokeExistingGrants: false` keeps the user's earlier grants for the same client (the
  provider's default revokes them), for a server whose two connectors share one client id.
- The consent POST must be `application/x-www-form-urlencoded` (else 415) and at most 64 KiB (else 413), read to the
  ceiling before it is parsed.
- The page is Capsomer's consent screen as HTML (its `cap-consent` classes: the card, the write grant's box, Allow and
  Deny side by side), so it looks like every other site's consent screen. site-runtime cannot depend on Capsomer, so
  `CONSENT_STYLE` is a minimal copy of that look. The page's one inline style is `CONSENT_STYLE`, rendered exactly, so the server's Content-Security-Policy trusts it by
  `scriptHash(CONSENT_STYLE)`. Give the page no `form-action`: the approve POST redirects through Access to whatever
  redirect URI the client named. A loopback callback or an app's own scheme (an app on the person's computer) gets a
  line saying so. `describeRedirect(uri)` is that check for a server with its own consent page: `{ host, local,
  warning }`, `host` the redirect's host (the scheme, as `cursor://`, for an app's scheme) and `warning` the line to
  show when `local`, else null.
- `loginHandler` refuses an authorization request with no PKCE `code_challenge` (400, before the consent page), whatever the client
  registered as: the provider requires it only of a public client, and OAuth 2.1 and MCP authorization require it of all.
- A refused registration says what the request named (its redirect URIs and `token_endpoint_auth_method`), so the server log shows the real payload.
- `registrationRefusal` allows a dynamic client registration only when it names one to five redirect URIs, each in the
  list exactly; the list is separated by commas or spaces and keeps only https callbacks, and an empty one refuses all. `DCR_CALLBACKS` holds the callbacks that are the same for every user (Grok, Grok
  Bot's Cursor-hosted one, ChatGPT's fixed one, Gemini Enterprise), for a server that registers them: pass
  `[...DCR_CALLBACKS, env.DCR_REDIRECT_URIS].join(",")`. `registrationLimited(request, env.OAUTH_KV, configured)` (`configured` is the same callback list the provider checks)
  counts each allowed `/register` in KV (five an hour per address, thirty a day in all) and answers the 429; call it before the provider.
- `./audit-log` is the append-only tool-call log: export `ToolCallLog` as the Durable Object bound to `TOOL_CALL_LOG`,
  then `appendAudit(env, row)` before (`started`) and after (`finished`) each call, or once for a `refused` one, with
  `loggedArgs` and `loggedResult`. A string argument over 200 characters, or a structure over 1,000 characters of JSON, is stored as its length and a SHA-256 prefix, and credentials (Stripe, Anthropic, GitHub, JWT, Bearer) are cut from the arguments and the result (ASVS 5 v16.2.5).
  A row also carries the server's name and version, the OAuth client id and its name (`client_name`, the consent label such as "Grok Bot", from the grant's `props.client` or a person's `clientName`; the hash covers it only when it is set, so rows from before it still verify) and a correlation id (`correlationId(meta)`, the
  trace id of a `_meta.traceparent` when the client sent one), and a signed hash chain over the rows. Besides the call
  phases, `recordAudit` writes `sign-in`, `scope-challenge` and `rate-limited` rows; `loginHandler({ audit: { name,
  version } })` writes one per sign-in.
- **The chain and its key** (the design follows AWS CloudTrail's log file validation: a keyless chain, signatures that
  name their key, old public keys kept for checking). Each row's `hash` is SHA-256 of the row before's hash and this
  row's values; `sig` is an Ed25519 signature of it (RFC 8032) under a key derived (HKDF-SHA-256, RFC 5869) from the
  Worker secret `AUDIT_SIGNING_KEY`, and `key_id` names the key (`auditChainKey(secret)` gives its `id` and `publicKey`).
  The secret is required (at least 32 characters): without it nothing is written, every tool call is refused and
  `auditLogCheck` fails. Mint it in the deploy, `generated-secrets: AUDIT_SIGNING_KEY` (devkit worker-deploy); nobody
  ever sees it, and only its public key leaves the Worker. It has a new name so a site can mint it before it moves to
  0.85 (0.84 and earlier never read it); the earlier HMAC secret `AUDIT_CHAIN_KEY` is no longer read, so delete it.
  - **Re-anchoring.** When the log starts under a key that did not sign its newest row (its first key, or a new one),
    it first writes a `chain-key` row signed by the new key, `{ from, fromPublicKey, to, publicKey }`, whose hash covers
    everything before it. The chain never breaks, and the new key vouches for the old one. `from: null` is the move
    from the unsigned rows of 0.84 and earlier.
  - **Rotating** (a suspected leak, or a scheduled change): replace the secret with a fresh value nobody sees, then let
    the Worker start; the next start anchors. One command, from the Worker's directory:
    `node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64url'))" | npx wrangler secret put AUDIT_SIGNING_KEY --name <worker>`.
    Rows signed before stay checkable through the anchor and through each copy's `keys`.
  - **Checking.** `verifyAuditChain(rows, { keys, previous })` checks every hash and, given trusted public keys
    (base64url), every signature, and names the first row that fails with a `reason` (`hash`, `unsigned`, `unknown
    key`, `signature`, `key change`). A key is trusted when it is given or when an anchor signed by a trusted key names
    it; the key changes only at an anchor; an unsigned row passes only before a `from: null` anchor, so stripping the
    signatures and recomputing the hashes fails. Nobody without the secret can forge a row; code deployed to the Worker
    could, and the locked copies bound that to rows not yet copied. Nothing catches rows cut off the end.
- The log leaves the Worker and does not grow for ever: `exportAuditLog(env, env.AUDIT_BUCKET, { prefix, keepDays })`,
  run from the cron (`./cron`'s `runJobs`), checks each batch with the secret's public key and the keys its anchors
  vouch for, copies it to R2 as `tool-calls/<first>-<last>.json` (`{ previous, keys, verified, rows }`;
  `verifyAuditChain(rows, { keys, previous })` checks a copy on its own), and only then marks the rows copied and
  deletes the copied rows older than `keepDays` (`AUDIT_KEEP_DAYS`, 90). A batch that fails its check is still copied,
  as evidence, and logged. A row never copied is never deleted, and the newest row always stays, since the next one
  chains to it. Put a bucket lock rule on the prefix, as the backups have, so a copy cannot be changed or removed
  inside its period.
- **No email is kept.** The log is copied to an object-locked bucket and from there off the account, add-only, so an
  address once stored could never be deleted. The Durable Object therefore stores a person as a stable principal id:
  `caller` is `access:p_<20 hex>`, the HMAC-SHA-256 of the lowercased address under a key derived (HKDF-SHA-256) from
  `AUDIT_SIGNING_KEY`, or from `AUDIT_PRINCIPAL_KEY` when the Worker has that secret (set it first if you will rotate
  the signing key, or every id changes from then on). An address in an argument or a result is stored as `[email]`
  (`loggedArgs`, `loggedResult` and, for a caller that skips them, the Durable Object itself). The same person is always
  the same id, and only the holder of the secret can turn an address into an id: the operator maps an id to a person
  with `principalId(env, email)` for the people it knows, and the owner page names the admins and the signed-in person
  beside their ids. Agent callers (`agent:<name>`) are unchanged.
  - **Existing rows.** Rows already written keep their hash, so they are not rewritten: a row from before this change
    still holds the address in `caller` until retention deletes it (copied rows past `AUDIT_KEEP_DAYS`, 90). Copies
    already in the locked bucket keep it until their lock period ends and they are removed by hand; nothing here
    deletes from the bucket. A site that must drop them sooner decides that with its backup owner; the Durable Object
    needs no migration, since the new rule applies to each row as it is appended and adds no column.
- `auditLogCheck(env)` goes in `/health`'s checks (`healthResponse({ checks: [auditLogCheck(env)] })`): level warn and
  alert, it fails when a call's `finished` row is 15 minutes late (the log stopped hearing of a call), when calls in
  the last hour pass `spikePerHour` (600), when rows have waited two days for a copy, when the last copy's chain check
  failed, or when `AUDIT_SIGNING_KEY` is missing or short. The daily check reads it (L8).

- **The owner page** (`./owner-page`, checklist A15 and L9). `loginHandler` serves `/owner` on every server it fronts
  (`owner: false` turns it off): the admitted person signs in through the same Access round trip and `/callback` (its
  state starts `owner.`, and a cookie binds it to the browser that started it), then sees their grants with a Revoke
  button for each, the agent keys the Worker holds (names only; a key is revoked by deleting its secret) and the
  tool-call log, 50 rows a page, newest first (a server with several people passes `owner: { readsLog(env, email) }`, so
  only its owner reads everyone's calls). The session is a random id in a `__Host-` cookie, kept hashed in
  `OAUTH_KV` for 30 minutes; a revoke or sign-out is a POST that must come from the page's own origin with the
  session's CSRF token, and a revoke writes a `revoked` row. Its one inline style is `OWNER_STYLE`, which
  `withMcpHeaders` trusts by hash beside `CONSENT_STYLE`. A server with its own pages (Capsid's Portal, Carrel's Desk)
  reads the same data with `listOwnerGrants(env.OAUTH_PROVIDER, userId)`, `revokeOwnerGrant(env, oauth, { userId,
  grantId, caller, server })`, `readAuditLog(env, { before, limit })` and `agentKeyNames(env)` from `./agent-keys`.

**Tests.** `test/mcp-login.test.mjs` runs the handler against a fake provider and a fake Access. The scope from the box,
the administrator check, the exact registration match and the registration limit were each removed once and seen to fail a
test. `test/owner-page.test.mjs` runs the owner page through `loginHandler`; the browser binding of its sign-in and the
same-origin check on a revoke were each removed once and seen to fail it.

## The AI and MCP live check

`site-runtime-ai-audit --origin <origin> [--from <host>] [--kind worker|site|static]` is area 11's check in devkit's daily
run (one areas.json entry per kind, with `--kind` in its `args`). An origin that publishes OAuth protected-resource metadata
is probed as an MCP server, without a token: its resource and authorization-server metadata (A1, A4), the 401 challenge
(A2), `no-store` on `/authorize` (A8), a foreign `Origin` (P10), GET on the endpoint (P5), `/health` (S8) and its
`tool-call-log` check (L8), and the official conformance suite's authorization-server scenario. A `worker`
that publishes none is an A1 error. With no `--kind`, a metadata path that answers anything but 404 or a JSON object is
an A1 error, so a server whose metadata broke never passes as a site.

With a test grant, a bearer read from the environment (`--grant-env NAME`, default `MCP_TEST_GRANT_<HOST>`, the host
upper-cased with every other character `_`) and never printed, sent to the resource endpoint or to `--grant-path /PATH`
on the origin (a server whose agent keys have their own door, as Capsid's `/ops/mcp` does), it also runs: `tools/list` judged by `toolListProblems`
(T1-T4, T9), two lists identical and no tool without `readOnlyHint` (T7: make it a read-only grant, an agent key outside
`AGENT_WRITE`), the list's `toolListHash` against `--tools-hash` (T12; without one, a warning gives the hash to pin),
the conformance server scenarios `server-stateless`, `http-header-validation` and `caching` (P3, P4, P7) through a local
proxy that adds the grant, so the suite never sees it, and last a burst of 35 concurrent requests that must meet a 429
(S1: a minute of refusals for the test grant only). Each conformance scenario and the burst wait 61 s first, so none
runs into the last one's window. The suite runs with `--verbose`, and two kinds of failure are left out of the count with
a warning naming them, since they say nothing about the server: a check the suite marks untestable (it needs the suite's
own diagnostic tools, such as `test_logging_tool`, which a production server does not ship, or a diagnostic-tool check that saw no frame at all inside the suite's own 500 ms read window, which a slow round trip from a distant runner looks like), and a caching check on a
prompts or resources list the server answers -32601 for while its `server/discover` declares no such capability. A
scenario must pass every other check unless `--conformance-baseline scenario=passed/total` records its known count
(fewer is an error, more a warning to tighten it). The suite is
`@modelcontextprotocol/conformance@0.2.0-alpha.10`, through npx; `--no-conformance` skips it. Without a grant, all of
this is reported not measured, naming the variable. What the audit could not measure (no grant, a conformance scenario
that could not run, an unreadable model table, an audit that stopped part way) is a
`::notice title=<item>::<url> could not measure: <reason>`, never a warning that passes, and the exit is 3 when nothing
failed: devkit-live's contract.

Any origin: `--prose /path` (repeatable) runs `checkProse` over a public page that carries AI text, as written by
`--prose-model` (default Claude): a chatbot's leftovers, blanks and markup are W3 errors, another high finding a W1
warning. `--models` fails on any `MODEL_IDS` model the deprecations page calls deprecated or retiring within 60 days
(C8). A site with none of these has nothing more for this check.
Findings print as `::error title=<item>::<url> <detail>`, with `%`, CR and LF escaped as GitHub requires; it exits 0
clean, 1 on an error, 2 when the origin does not answer. A check that throws ends the run with an `audit` error naming
where it stopped, printed after the findings gathered so far, so a crash never reads as "fail, 0 errors".

## The MCP server scaffold

`./mcp-server` is the rest of what the admin MCP servers (and Carrel's AI door, for the era router) had each copied. No
dependency: the caller hands in the SDK's two functions.

```js
import {
  authorizeCall,
  callApi,
  checkRateLimit,
  mcpScopes,
  refuse,
  routeMcpEra,
} from "@dustinedwards/site-runtime/mcp-server";
import { isLegacyRequest } from "@modelcontextprotocol/server";
import { createMcpHandler } from "agents/mcp/server";

export const SCOPES = mcpScopes("sample"); // { read: "sample.read", write: "sample.write", all }
return routeMcpEra(request, env, ctx, {
  factory,
  options: { route: "/mcp" },
  createMcpHandler,
  isLegacyRequest,
});
const limit = await checkRateLimit(env.MCP_RATE_LIMIT, `admin:${email}`); // { allowed, retryAfter }
const answer = await callApi(
  env,
  { binding: "SITE", token: "OPERATOR_TOKEN", api: "The operator API", userAgent },
  "/api/operator",
  { json: { tool, args } },
);
const refusal = authorizeCall(env, caller, SCOPES.write, {
  site: "sample.example.com",
  scopes: SCOPES,
});
```

- `routeMcpEra` sends a request the SDK's `isLegacyRequest` calls legacy (2025-11-25, `initialize`) to a
  `legacy: "stateless"` handler and everything else to `legacy: "reject"`, the stateless 2026-07-28 server. Its removal
  condition is in its header: stop passing `isLegacyRequest` when the probe shows the target clients opening with
  `server/discover`; the router is then modern-only.
- `callApi` is the API leg's transport over a service binding to `SITE_ORIGIN + path`. It throws `ApiLegError` (`kind`
  `unconfigured`, `unreachable` or `malformed`) for a missing binding, origin, token under 32 characters or `require`d
  var, a failed fetch or a body that is not JSON (its `status` then the HTTP status), and returns `{ status, ok, body }` otherwise, so a refusal by the API is
  an answer the server relays verbatim. `anonymous: true` sends no bearer (a public health read).
- `checkRateLimit` is 300 requests a minute per identity on the family's limiter. A lower `perMinute` (registration's 5)
  is honored and a higher one is not; a missing or failing binding refuses, with `retryAfter` 60. `refuse` is the
  plain-text, `no-store`, `noindex` answer to go with it.
- `authorizeCall` is the per-call check (rule 12.1): a caller, the administrator (`isAdminUser`) or a well-formed agent
  principal, and the scope the tool needs. A server with several people, whose door already verified the person, passes
  `{ kind: "person", email, clientId, clientName, scopes }`, and only the grant's scopes decide. `callerName` is its audit name
  (`access:<email>` for an admin or a person, `agent:<name>`).
- Each tool declares `scope: "read" | "write"` (or a function of its arguments); `toolScope` reads it and never the
  `readOnlyHint` annotation, and a tool with none is refused. `toolsForGrant` drops what a grant cannot call.
  `toolScopeChallenge(env, server, tool)`, passed as `registerTool`'s `scopeChallenge`, makes the SDK answer a write call
  on a read grant with 403 `insufficient_scope` naming every scope it needs, so the client re-authorizes.
- `invokeTool(env, server, { caller, tool, args, meta, signal, run })` is the whole call: the scope check, a `refused`
  row, or a `started` row (the call is refused if it cannot be written), the run, and a `finished` row, written as an
  error before a throwing handler's exception goes on. `signal` is the request's (`ctx.mcpReq.signal`): a call whose
  client left before it starts does not run, `run(signal)` passes it on (`callApi(env, leg, path, { signal })` then
  throws `ApiLegError` `canceled` and sends nothing more; a tool with two writes checks it between them), and a call the
  client left is logged `canceled` (P11).
- `registerTools(mcp, TOOLS, { env, server: SERVER, caller, icons: SERVER_INFO.icons })` replaces each server's
  registration loop: it registers only what the caller's grant can call (`toolsForGrant`, so a read grant lists no write
  tool and the order is the array's, T7), stamps the server's icon on a tool with none (T9), and wires the step-up and
  `invokeTool` with `_meta` and the signal. `config(tool)` (default `tool.config`) and `run(tool, args, signal)` (default
  `tool.handler(env, args, signal)`) fit a server whose tools are shaped otherwise. A read grant calling a write tool by
  name gets "unknown tool" rather than the step-up; a tool whose action decides its scope stays listed and steps up.
- `outsideResult(label, value)` is a result whose text came from outside (a page, a mention, a repo file, an email):
  `OUTSIDE_DATA_NOTICE`, then the value inside `untrusted`'s `<data label>` delimiters, and an object as
  `structuredContent` with a `notice` field (S2).
- `toolListProblems(tools)` judges a `tools/list` result (T1 names, titles and descriptions, T2 the four hints, T3 an
  object outputSchema, T4 a closed 2020-12 inputSchema with local `$ref`s and constrained strings, T9 icons), and
  `toolListHash(tools)` is its pin (T12): put both in the server's test over its listed tools, so CI fails on an
  unreviewed change, and give the daily check the read grant's hash.
- `audienceRefusal(auth, resource, scope)` answers 401 `invalid_token` to a token minted for another server (the
  provider checks this too), `unauthorized` builds a 401 with `resource_metadata` and `scope` for a door the provider
  does not guard, `mcpOriginRefusal(request, allowed)` answers 403 to a foreign `Origin` (a missing one passes), and
  `mcpCacheHints({ ttlMs, shared })` is the `ttlMs` and `cacheScope` for list results, `private` unless listed.

- `withMcpHeaders(handler, { site, securityTxt, reportPath, allowReport })` wraps the door's whole fetch handler: every
  response, a 404 or a library's redirect included, carries the entry's full set, `noindex`, `no-store`, the consent page's
  hashed-style policy (no `form-action`, since approving posts into a redirect chain) or `default-src 'none'` for the rest,
  both report sinks and `Reporting-Endpoints`. It also answers `/.well-known/security.txt` and the report path, so a door
  needs no copy of its own. A 101 upgrade passes as it is.

**Tests.** `test/mcp-server.test.mjs`, once; the servers' own copies of these tests go when they adopt it.

## The admin MCP Worker

`./admin-mcp` is the whole Worker of a site's admin MCP server (Dustin Edwards Admin, Foxing Admin,
Foxhound Admin): the door, the OAuth provider, the sign-in, `/health` and the tool-call log's cron. A server keeps only
what is its own: its tools, its MCP handler and its API leg.

```js
import OAuthProvider from "@cloudflare/workers-oauth-provider";
import { adminMcpWorker } from "@dustinedwards/site-runtime/admin-mcp";
export { RateLimiter as McpRateLimit } from "@dustinedwards/site-runtime/rate-limit/durable-object";
export { ToolCallLog } from "@dustinedwards/site-runtime/audit-log";

export default adminMcpWorker({
  name: "Sample Admin",
  server: SERVER, // { site, scopes: mcpScopes("sample"), name, version }
  site: sampleMcp, // the door's ./sites entry
  securityTxt: { contact: "security@example.com", expires: "2027-09-28T00:00:00Z" },
  about:
    "<p>Sample Admin runs sample.example.com. It will always be able to read. Changes need the box below.</p>",
  api: { binding: "SITE", name: "sample" },
  OAuthProvider,
  serve: (request, env, ctx, caller) => handleMcp(request, env, ctx, caller),
});
```

- Every request gets the `request` log line, `withMcpHeaders`' set, security.txt and report sink, and a throw becomes a
  logged 500 that still carries the set. With `PUBLIC_ORIGIN` unset every route is 503.
- `/mcp`: a present Origin other than the server's own or `ADMIN_MCP_ORIGINS` (claude.ai) is 403, and so is a Host
  other than `PUBLIC_ORIGIN`'s, both before the token is read. Then the list-only test key (`probeDoor`), then an agent
  key where `agentKeys: true` (dustinedwards-info's Grok; an admin server is otherwise only its administrator's), then
  the provider. Behind it the door checks the token's audience again, asks `admit` again (default `isAdminUser`), refuses
  a grant with no scope list, and rate limits by email on `MCP_RATE_LIMIT` (300 a minute, fails closed, a `rate-limited`
  row). `serve` gets `{ kind: "admin", props, scopes, auth }` (the provider's `ctx.auth`, for a server that hands the
  SDK its `authInfo`), `{ kind: "agent", principal, scopes }` or the probe caller.
- The provider is bound to `PUBLIC_ORIGIN` + `/mcp` (RFC 8707) with `requiredScopes` both scopes, CIMD on, and DCR
  allowing only `DCR_CALLBACKS` and `DCR_REDIRECT_URIS` exactly, after `registrationLimited`. `/authorize`, `/callback`,
  `/owner` and `/health` are `loginHandler`'s.
- `/health`: `oauth-kv`, the site binding (`api.name`, by presence), `mcp-rate-limit` and `tool-call-log-binding` fail;
  `audit-bucket` warns; `<api.name>-reach`, a request over the binding to `https://<api.name>.invalid/` that the site
  answers without its API, warns when the answer is a 5xx, so every server shows a site that is down; `checks(env)` adds
  a binding only that server has (dustinedwards-info's `probe-kv`); then `auditLogCheck`.
- `scheduled` copies the tool-call log to `AUDIT_BUCKET` and prunes it (`exportAuditLog`), and throws without the bucket.
- `routes(request, env, ctx)` answers a server's own paths first (dustinedwards-info's `/probe`); null goes on.

**Tests.** `test/admin-mcp.test.mjs` runs the door against a fake provider. The Host check, the scope-list check, the
second `admit` and the `agentKeys` switch were each removed once and seen to fail it.

## The admin MCP kit

`./admin-mcp-kit` is what an admin MCP server's tools and handler are built from, so a site holds none of it. It takes what is
the site's own as arguments: the API's name, its token label, its zod and its MCP SDK (a Worker carries one copy of each).

- `toolResults()` gives `ok` (people's text wrapped as outside data when a label is passed), `said`, `inputError`, `refusal(result, api)` (the API's
  message, code and details verbatim) and `wrapperFailure(cause, api)` (the client sees only the kind; the detail goes to the log).
- `adminConfirm({ label, prefix })` gives `confirmationFor` and `isConfirmed`: a write tool without `confirm` changes nothing and answers with a
  preview and a ten-minute token bound to the tool and its arguments (keyed from `ADMIN_OPERATOR_TOKEN`, spent in `OAUTH_KV`, which every admin Worker binds; with no KV a token confirms again until it expires). `confirmLine(tool)`
  and `STALE_CONFIRM` are the words that go with it.
- `adminSchemas(z)` gives the confirm token, the preview fields and the paging cursor schemas; `encodeOffsetCursor`, `decodeOffsetCursor`,
  `offsetOf` and `pageOf` page a list held in memory.
- `adminMcpHandler({ serverInfo, server, instructions, tools, sdk })` is the site's `handleMcp`: a stateless server per request (input element cap,
  private cache hints), its tools registered by grant, the era router in front.

**Tests.** `test/admin-mcp-kit.test.mjs`.

## Named agent keys

`./agent-keys` is the one door for an AI agent that cannot finish OAuth (Carrel's and dustinedwards-info's copies go
when they adopt it). One Worker secret per agent: `AGENT_KEY_GROK` is the key of the agent `grok`, so the name comes
from which secret matched, never from the request.

```js
import { agentCaller } from "@dustinedwards/site-runtime/agent-keys";
const caller = await agentCaller(env, request.headers.get("Authorization"), SCOPES); // { kind: "agent", principal, scopes } | null
```

- `agentPrincipal(env, authorization)` compares the bearer with every `AGENT_KEY_*` secret through `safeEqual`, with no
  early exit; a blank secret or one whose name is not `[a-z0-9][a-z0-9_-]{0,31}` is skipped, so it cannot become a
  master key. Null means "go on to OAuth".
- `agentScopes(env, principal, scopes)` is read, and write when `AGENT_WRITE` (comma-separated) names the agent.
  `bearerToken(header)` is the token alone. Capsid's minted agents (a D1 row per key) are a different model and stay
  Capsid's.

### The list-only test key

A server too sensitive for an agent key (an admin server, a money app) can still let the daily live check in. The
Worker secret `MCP_PROBE_KEY` is a key that connects and lists tools and runs none: a token's privileges "restricted to
the minimum required" (RFC 9700, section 2.3), and the live check only lists tools.

```js
import { probeDoor } from "@dustinedwards/site-runtime/mcp-server";
// On /mcp, before the OAuth provider. Null means the request carries no test key: go on to OAuth.
const probed = await probeDoor(request, env, {
  server: SERVER,
  limiter: env.MCP_RATE_LIMIT,
  serve: (req, caller) => handleMcp(req, env, ctx, caller),
});
if (probed) return probed;
```

`probeDoor` is `isProbeKey`, the limiter keyed on the key, `probeRefusal` (a logged refusal for anything but the
handshake, ping, a list, `subscriptions/listen` or `tools/call`) and then `serve` with `probeCaller()`, whom
`registerTools` lists only the tools whose declared scope is read (not one whose action decides) and `authorizeCall`
refuses on every call.

- `isProbeKey` compares in constant time; no secret, a blank one or one under 32 characters admits nothing.
- `probeRefusal` is an allowlist (`PROBE_METHODS`: initialize, ping, server/discover, the four lists,
  subscriptions/listen, tools/call and two notifications), so a method the protocol adds later is refused until it is
  named. A refused request is answered 404 with -32601, what the protocol answers for a method the server does not have
  (SEP-2575), and a refused notification 403. Each is a `refused` row under `probe:live-check`.
- `tools/call` goes on, so the SDK's own checks answer first: a `Mcp-Method` or `Mcp-Name` header that does not match the
  body is its 400 (-32020, SEP-2243). Then the tool's `invokeTool` refuses the probe caller before `run`, in words, with
  a `refused` row, as it refuses an agent key outside its scope. A door that refused the call itself answered 403 where
  the protocol says 400 or 404 (conformance P3 and P4 on 2026-11-01).
- `probeCaller()` holds no scope, so any scope check refuses it. The owner page says whether the key is set.

## The operator API

`./operator` is the door Capsid reaches a site's operations through (Capsid's `src/site-operator.ts`): `POST {tool, args}`
with `Authorization: Bearer <token>` runs one of the site's named tools, and `GET` with the same bearer lists them.
Capsid Admin's backups (check, and back up now) call `backup_status` and `backup_media` on every site through it.

```js
import { operatorResponse } from "@dustinedwards/site-runtime/operator";
return operatorResponse(request, {
  token: env.OPERATOR_TOKEN,
  limiter: env.RATE_LIMITER,
  tools: {
    backup_status: { description: "Reads the backup state now.", run: () => backupStatus(env) },
    backup_media: {
      description: "Runs the files backup now.",
      run: async () => ({ files: await backupFilesNow(env) }),
    },
  },
});
```

- The bearer is the whole boundary: compared in constant time (`./compare`), never echoed or logged. Unset or under
  `MIN_TOKEN_LENGTH` (32) closes the route with a 503; a wrong or missing one is a 401 and an `authn_login_fail` line.
- Authentication comes before the rate limit (`OPERATOR_RULES`, 30 a minute, refused when the counter is unavailable),
  so an anonymous flood never spends the operator's allowance.
- The body is read to `OPERATOR_BODY_MAX` (4 KiB). An unknown tool is a 400 naming the tools there are; a tool that
  throws `OperatorError` is a 400 with its message; any other throw is a 500 saying only `The tool failed (ref xxxxxxxx)`
  with the error in the `operator_tool_failed` line under that ref (ASVS 16.5.1). A tool's return is sent as `{ok: true, data}`.
- Every answer is JSON, `no-store` and `noindex`. The route is not under `/admin`, so Access does not cover it.
- `callOperator(url, token, tool, { args, fetch, timeoutMs, signal, userAgent })` is the caller's side (Capsid's
  `src/site-operator.ts` wraps it with its allowlist): `POST {tool, args}` with the bearer, `redirect: "manual"`, five
  minutes by default (`OPERATOR_CALL_TIMEOUT_MS`). It never throws and answers `{ ok, status, data, error }`, `error` one
  line ("backup_status answered 401: ...", "... did not complete: ...") with the token blanked.

## The cross-site check

`./origin` refuses a cross-site request that changes something, on the routes no framework check covers. React
Router checks the Origin of a document's action, but a resource route (no default export: an API endpoint, a form post
answered with a redirect, an admin JSON route) never reaches that check, and a Worker route outside React Router has
none (dustinedwards.info's admin middleware and theme route).

```js
import { refuseCrossSite } from "@dustinedwards/site-runtime/origin";
const refused = refuseCrossSite(request, SECURITY_HEADERS); // null for GET, HEAD, OPTIONS and a same-origin request
if (refused) return refused;
```

- `refuseCrossSite(request, headers?, { sameSite? })` reads Fetch Metadata first (OWASP CSRF Prevention Cheat Sheet): a
  non-safe method goes on when `Sec-Fetch-Site` is `same-origin` or `none`, or `same-site` with `sameSite: true` (a
  sibling subdomain the site trusts), and is refused for `cross-site`, `same-site` otherwise and any other value. With no
  `Sec-Fetch-Site` (an older browser) it falls back to `originVerdict`.
- `isolationVerdict(request)` is the opt-in resource isolation policy ([web.dev](https://web.dev/articles/fetch-metadata))
  for signed-in routes: `{ ok, reason }`, allowing no Fetch Metadata, `same-origin`, `same-site`, `none`, and a GET
  navigation that is not into an `<object>` or `<embed>`; a cross-site image, script or post is refused. Log what it
  would refuse first, then return `originRefusal` on `!ok`.

- `originVerdict(origin, requestUrl)` is `{ ok, reason }`: an absent Origin passes (`absent`; only non-browser clients
  and a no-script form post omit it, and a hostile page cannot make a browser leave it out), the request's own origin
  passes (`same-origin`), and anything else is refused (`cross-origin`), the string `"null"` of a sandboxed frame
  included. The request's own origin, not a configured one, so the check holds on workers.dev, a preview and the live
  domain alike.
- `originRefusal(headers)` is the 403: `ORIGIN_REFUSAL` as plain text, `no-store`, saying nothing about the route.

## Who may see a draft

`draftGate(row, canSeeDrafts, { isDraft? })` (`./draft-gate`) is the one check a loader makes before it renders a row
that may not be public yet. A missing row and a draft the viewer may not see are the same 404 (a thrown `Response`,
`no-store`), so a visitor cannot tell a draft from nothing. `canSeeDrafts` (the site's admin check) runs only for a
draft, so a public page never verifies an Access token. A draft is `status === "draft"` unless `isDraft` says otherwise.

```js
import { draftGate, draftRobots } from "@dustinedwards/site-runtime/draft-gate";
const { row: page, draft } = await draftGate(await getPage(db, slug), () =>
  isAdminViewer(env, request),
);
// render <DraftNotice show={draft} /> (capsomer/react/draft-notice); meta: [...draftRobots(draft)]
```

`draftRobots(draft)` is the `noindex` robots meta a draft page carries, or nothing.
