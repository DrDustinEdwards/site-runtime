/** The shapes every admin tool answers in. A refusal is the API's message verbatim; a failure on this side shows only its kind. */
export function toolResults(): {
    ok: (data: Record<string, unknown>, outside?: string | null) => ToolOutput;
    said: (data: Record<string, unknown>, line: string) => ToolOutput;
    inputError: (message: string) => ToolOutput;
    refusal: (result: ApiCallResult, api: string) => ToolOutput;
    wrapperFailure: (cause: unknown, api: string) => ToolOutput;
};
/** @param {number} offset */
export function encodeOffsetCursor(offset: number): string;
/**
 * @param {string} cursor
 * @returns {number | null} null when it is not a cursor this module issued
 */
export function decodeOffsetCursor(cursor: string): number | null;
/**
 * One page of a list held in memory.
 * @param {unknown[]} items
 * @param {number} limit
 * @param {number} offset
 */
export function pageOf(items: unknown[], limit: number, offset: number): {
    items: unknown[];
    total: number;
    has_more: boolean;
    next_cursor: string | null;
};
/**
 * The input and output schemas every admin MCP shares, built with the site's own zod (a Worker carries one copy).
 * @param {any} z
 */
export function adminSchemas(z: any): {
    record: any;
    confirmSchema: any;
    confirmationFields: {
        confirmation_required: any;
        confirm: any;
        expires_at: any;
        preview: any;
    };
    cursorSchema: any;
};
/**
 * The confirmation step for tools that change the site. Without `confirm` a write tool changes nothing: it answers with a preview and a
 * token from ./confirm-token (signed claims naming the tool and a fingerprint of its arguments, keyed from ADMIN_OPERATOR_TOKEN, so
 * nothing is stored). The same call with that token, within ten minutes, runs (spent in OAUTH_KV, so once, where it is bound, as it is on every
 * admin Worker; with no KV the token confirms again until it expires); any other argument, tool or an old token is refused.
 *
 * @param {{ label: string, prefix: string }} options `label` keys the token to this server; `prefix` names its spent-token keys
 */
export function adminConfirm({ label, prefix }: {
    label: string;
    prefix: string;
}): {
    /**
     * @param {ConfirmEnv} env
     * @param {string} tool
     * @param {Record<string, unknown>} args
     */
    confirmationFor(env: {
        ADMIN_OPERATOR_TOKEN?: string;
        OAUTH_KV?: {
            get(key: string): Promise<string | null>;
            put(key: string, value: string, options?: {
                expirationTtl?: number;
            }): Promise<void>;
        };
    }, tool: string, args: Record<string, unknown>, now?: number): Promise<{
        token: string;
        expiresAt: string;
    } | null>;
    /**
     * @param {ConfirmEnv} env
     * @param {string} tool
     * @param {Record<string, unknown>} args
     * @param {string} token
     */
    isConfirmed(env: {
        ADMIN_OPERATOR_TOKEN?: string;
        OAUTH_KV?: {
            get(key: string): Promise<string | null>;
            put(key: string, value: string, options?: {
                expirationTtl?: number;
            }): Promise<void>;
        };
    }, tool: string, args: Record<string, unknown>, token: string, now?: number): Promise<boolean>;
};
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
export function adminMcpHandler<Env extends {
    ADMIN_EMAIL?: string;
    CO_OWNER_EMAILS?: string;
} & Partial<import("./audit-log.mjs").AuditEnv>>({ serverInfo, server, instructions, tools, route, sdk: { McpServer, createMcpHandler, isLegacyRequest }, }: {
    serverInfo: {
        name: string;
        title: string;
        version: string;
        websiteUrl: string;
        icons: Array<{
            src: string;
            mimeType?: string;
        }>;
    };
    server: Parameters<typeof registerTools>[2]["server"];
    instructions: string;
    tools: Parameters<typeof registerTools>[1];
    route?: string;
    sdk: {
        McpServer: new (info: any, options: any) => any;
        createMcpHandler: any;
        isLegacyRequest: any;
    };
}): (request: Request, env: Env, ctx: ExecutionContext, caller: any) => Promise<Response>;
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
export const READ_ONLY: Annotations;
export function offsetOf(args: Record<string, unknown>): number;
export function confirmLine(tool: string): string;
export const STALE_CONFIRM: string;
export type ToolOutput = {
    content: Array<{
        type: "text";
        text: string;
    }>;
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
};
export type Annotations = {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
};
export type Level = "read" | "write";
/**
 * What a site's API call answers. `code` and `details` are the API's own, when it sends them.
 */
export type ApiCallResult = {
    status: number;
    ok: boolean;
    data?: unknown;
    error?: string;
    code?: string;
    details?: unknown;
};
/**
 * One tool: its scope is fixed per tool and never inferred from an annotation.
 */
export type ToolDefinition<Env> = {
    name: string;
    scope: Level;
    config: {
        title: string;
        description: string;
        inputSchema: any;
        outputSchema: any;
        annotations: Annotations;
    };
    handler: (env: Env, args: Record<string, unknown>, signal?: AbortSignal) => Promise<ToolOutput>;
};
import { registerTools } from "./mcp-server.mjs";
