// The admin MCP servers' shared tool kit: result shapes, the one wrapper a failure on this side goes through, the preview-then-confirm
// step, offset paging, the tool-definition types and the MCP server's builder. Each admin MCP wraps its site's own API, which owns every
// rule; what differs per site (its name, its API call, its schemas' zod, its tools) is passed in, so a site holds no copy of any of it.

import { canonicalJson, base64url, sha256Hex } from "./encoding.mjs";
import { mintConfirm, redeemConfirm } from "./confirm-token.mjs";
import { errorMessage, logEvent } from "./log.mjs";
import {
  ApiLegError,
  mcpCacheHints,
  outsideResult,
  registerTools,
  routeMcpEra,
} from "./mcp-server.mjs";

/** @typedef {{ content: Array<{ type: "text"; text: string }>, isError?: boolean, structuredContent?: Record<string, unknown> }} ToolOutput */
/** @typedef {{ readOnlyHint: boolean, destructiveHint: boolean, idempotentHint: boolean, openWorldHint: boolean }} Annotations */
/** @typedef {"read" | "write"} Level */

/**
 * What a site's API call answers. `code` and `details` are the API's own, when it sends them.
 * @typedef {{ status: number, ok: boolean, data?: unknown, error?: string, code?: string, details?: unknown }} ApiCallResult
 */

/**
 * One tool: its scope is fixed per tool and never inferred from an annotation.
 * @template Env
 * @typedef {{
 *   name: string,
 *   scope: Level,
 *   config: { title: string, description: string, inputSchema: any, outputSchema: any, annotations: Annotations },
 *   handler: (env: Env, args: Record<string, unknown>, signal?: AbortSignal) => Promise<ToolOutput>,
 * }} ToolDefinition
 */

/** @type {Annotations} */
export const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const CONFIRM_TTL_SECONDS = 10 * 60;
const CONFIRM_SECRET = "ADMIN_OPERATOR_TOKEN";

/** The shapes every admin tool answers in. A refusal is the API's message verbatim; a failure on this side shows only its kind. */
export function toolResults() {
  /**
   * @param {Record<string, unknown>} data
   * @param {string | null} [outside] a label: text people wrote is then wrapped as outside data
   * @returns {ToolOutput}
   */
  function ok(data, outside = null) {
    if (outside) return outsideResult(outside, data);
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
      structuredContent: data,
    };
  }

  /** @returns {ToolOutput} */
  function said(/** @type {Record<string, unknown>} */ data, /** @type {string} */ line) {
    return {
      content: [{ type: "text", text: `${line}\n\n${JSON.stringify(data, null, 2)}` }],
      structuredContent: data,
    };
  }

  /** @returns {ToolOutput} */
  function inputError(/** @type {string} */ message) {
    return { isError: true, content: [{ type: "text", text: message }] };
  }

  /**
   * @param {ApiCallResult} result
   * @param {string} api how the API is named in a refusal with no message ("The Foxing admin API")
   * @returns {ToolOutput}
   */
  function refusal(result, api) {
    const parts = [result.error ?? `${api} refused the request.`];
    if (result.code) parts.push(`code: ${result.code}`);
    if (result.details !== undefined) parts.push(`details: ${JSON.stringify(result.details)}`);
    return {
      isError: true,
      content: [{ type: "text", text: parts.join("\n") }],
      structuredContent: {
        status: result.status,
        code: result.code ?? null,
        error: result.error ?? null,
        details: result.details ?? null,
      },
    };
  }

  /**
   * A failure on this side: the client gets only its kind (raw text can carry hosts or config names); the detail goes to the log.
   * @param {unknown} cause
   * @param {string} api
   * @returns {ToolOutput}
   */
  function wrapperFailure(cause, api) {
    const kind = cause instanceof ApiLegError ? cause.kind : "unexpected";
    logEvent("tool_failure", { kind, error: errorMessage(cause) }, { level: "error" });
    const message =
      cause instanceof ApiLegError
        ? `The MCP server could not complete its request to ${api} (${kind}). Nothing more is shown here; the detail is in the server's log.`
        : "The MCP server failed unexpectedly. Nothing more is shown here; the detail is in the server's log.";
    return { isError: true, content: [{ type: "text", text: message }] };
  }

  return { ok, said, inputError, refusal, wrapperFailure };
}

/** The offset a cursor wraps; a client passes it back unchanged, so its shape can change without a tool change. */
const OFFSET_CURSOR = /^c([0-9]{1,7})$/;

/** @param {number} offset */
export function encodeOffsetCursor(offset) {
  return base64url(`c${offset}`);
}

/**
 * @param {string} cursor
 * @returns {number | null} null when it is not a cursor this module issued
 */
export function decodeOffsetCursor(cursor) {
  if (!/^[A-Za-z0-9_-]{1,16}$/.test(cursor)) return null;
  try {
    const match = OFFSET_CURSOR.exec(atob(cursor.replace(/-/g, "+").replace(/_/g, "/")));
    return match ? Number(match[1]) : null;
  } catch {
    return null;
  }
}

/** @param {Record<string, unknown>} args */
export const offsetOf = (args) =>
  typeof args.cursor === "string" ? (decodeOffsetCursor(args.cursor) ?? 0) : 0;

/**
 * One page of a list held in memory.
 * @param {unknown[]} items
 * @param {number} limit
 * @param {number} offset
 */
export function pageOf(items, limit, offset) {
  const hasMore = offset + limit < items.length;
  return {
    items: items.slice(offset, offset + limit),
    total: items.length,
    has_more: hasMore,
    next_cursor: hasMore ? encodeOffsetCursor(offset + limit) : null,
  };
}

/**
 * The input and output schemas every admin MCP shares, built with the site's own zod (a Worker carries one copy).
 * @param {any} z
 */
export function adminSchemas(z) {
  const record = z.record(z.string(), z.unknown());
  return {
    record,
    confirmSchema: z
      .string()
      .regex(
        /^[A-Za-z0-9_-]{1,2048}\.[A-Za-z0-9_-]{43}$/,
        "Pass the confirm token from the preview, unchanged.",
      )
      .optional()
      .describe(
        "Leave out on the first call: it changes nothing and returns a preview and a confirm token. After the " +
          "administrator approves the preview, call again with the same arguments and this token.",
      ),
    confirmationFields: {
      confirmation_required: z.literal(true).optional(),
      confirm: z.string().optional(),
      expires_at: z.string().optional(),
      preview: record.optional(),
    },
    cursorSchema: z
      .string()
      .max(16)
      .refine(
        (/** @type {string} */ c) => decodeOffsetCursor(c) !== null,
        "Invalid cursor: pass next_cursor from the previous page unchanged.",
      )
      .optional()
      .describe(
        "Optional. Pass next_cursor from the previous page, unchanged. Omit for the first page.",
      ),
  };
}

/**
 * The confirmation step for tools that change the site. Without `confirm` a write tool changes nothing: it answers with a preview and a
 * token from ./confirm-token (signed claims naming the tool and a fingerprint of its arguments, keyed from ADMIN_OPERATOR_TOKEN, so
 * nothing is stored). The same call with that token, within ten minutes, runs (spent in OAUTH_KV, so once, where it is bound, as it is on every
 * admin Worker; with no KV the token confirms again until it expires); any other argument, tool or an old token is refused.
 *
 * @param {{ label: string, prefix: string }} options `label` keys the token to this server; `prefix` names its spent-token keys
 */
export function adminConfirm({ label, prefix }) {
  /** @typedef {{ ADMIN_OPERATOR_TOKEN?: string, OAUTH_KV?: { get(key: string): Promise<string | null>, put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void> } }} ConfirmEnv */

  /** @param {ConfirmEnv} env */
  async function keys(env) {
    const secret = env[CONFIRM_SECRET];
    if (typeof secret !== "string" || secret.length < 32) return null;
    return [await sha256Hex(`${label}\n${secret}`)];
  }

  /** The claims a token binds: the tool and a fingerprint of its arguments, so a token stays short however long the edit is. */
  async function bound(/** @type {string} */ tool, /** @type {Record<string, unknown>} */ args) {
    const { confirm: _ignored, ...rest } = args;
    return { tool, args: await sha256Hex(canonicalJson(rest)) };
  }

  return {
    /**
     * @param {ConfirmEnv} env
     * @param {string} tool
     * @param {Record<string, unknown>} args
     */
    async confirmationFor(env, tool, args, now = Date.now()) {
      const k = await keys(env);
      if (!k) return null;
      return mintConfirm({
        keys: k,
        claims: await bound(tool, args),
        ttlSeconds: CONFIRM_TTL_SECONDS,
        now,
      });
    },

    /**
     * @param {ConfirmEnv} env
     * @param {string} tool
     * @param {Record<string, unknown>} args
     * @param {string} token
     */
    async isConfirmed(env, tool, args, token, now = Date.now()) {
      const k = await keys(env);
      if (!k) return false;
      const kv = env.OAUTH_KV;
      return (
        await redeemConfirm({
          keys: k,
          token,
          expect: await bound(tool, args),
          now,
          ...(kv ? { kv, prefix } : {}),
        })
      ).ok;
    },
  };
}

/**
 * The words that go with a preview: nothing changed, and what the administrator does next.
 * @param {string} tool
 */
export const confirmLine = (tool) =>
  "Nothing was changed. Show the administrator this preview and ask them to approve it. Only on their yes, call " +
  `${tool} again with exactly the same arguments plus confirm. The token is good for ten minutes and only for ` +
  "these arguments.";

export const STALE_CONFIRM =
  "This confirm token was not issued for exactly these arguments, or it has expired. Nothing was changed. " +
  "Call again without confirm for a fresh preview.";

/**
 * The admin MCP server for one site: a stateless server per request, its tools registered by grant, the era router in front.
 * The SDK pieces come from the site, which holds the one copy of each.
 *
 * @template {{ ADMIN_EMAIL?: string, CO_OWNER_EMAILS?: string } & Partial<import("./audit-log.mjs").AuditEnv>} Env
 * @param {{
 *   serverInfo: { name: string; title: string; version: string; websiteUrl: string; icons: Array<{ src: string; mimeType?: string }> },
 *   server: Parameters<typeof registerTools>[2]["server"],
 *   instructions: string,
 *   tools: Parameters<typeof registerTools>[1],
 *   route?: string,
 *   sdk: { McpServer: new (info: any, options: any) => any, createMcpHandler: any, isLegacyRequest: any },
 * }} options
 * @returns {(request: Request, env: Env, ctx: ExecutionContext, caller: any) => Promise<Response>}
 */
export function adminMcpHandler({
  serverInfo,
  server,
  instructions,
  tools,
  route = "/mcp",
  sdk: { McpServer, createMcpHandler, isLegacyRequest },
}) {
  return (request, env, ctx, caller) =>
    routeMcpEra(request, env, ctx, {
      factory: () => {
        // The element cap on tool arguments (GHSA-46jr-4wx8-v453): the SDK leaves it off by default.
        // Results are per administrator, so every cache hint is private; the list changes only on deploy.
        const mcp = new McpServer(serverInfo, {
          instructions,
          maxToolInputElements: 10_000,
          cacheHints: mcpCacheHints({ ttlMs: 3_600_000 }),
        });
        // registerTools lists only the tools the grant can call and runs the 403 step-up; invokeTool re-checks the scope, logs the call and passes the abort signal.
        registerTools(mcp, tools, { env, server, caller, icons: serverInfo.icons });
        return mcp;
      },
      options: { route },
      createMcpHandler,
      isLegacyRequest,
    });
}
