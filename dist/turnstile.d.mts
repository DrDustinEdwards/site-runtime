/**
 * Renders the widget into `el` once the script has loaded. The returned function removes it; called before the script
 * loads, nothing is ever rendered (a React effect cleaned up on a quick re-render).
 * @param {HTMLElement} el
 * @param {string} siteKey
 * @param {{ onToken?: (token: string) => void }} [options]
 * @returns {() => void}
 */
export function mountTurnstile(el: HTMLElement, siteKey: string, options?: {
    onToken?: (token: string) => void;
}): () => void;
/**
 * Checks a widget token with siteverify. Fails closed: every path but Cloudflare's `success: true` (and, when given,
 * the expected `hostname` and `action`) is `ok: false`. Never throws.
 * @param {string | null | undefined} token
 * @param {string | null | undefined} secret
 * @param {{ remoteIp?: string | null, hostname?: string, action?: string, timeoutMs?: number, fetch?: typeof fetch }} [options]
 * @returns {Promise<{ ok: boolean, errors: string[], hostname?: string, action?: string }>}
 */
export function verifyTurnstile(token: string | null | undefined, secret: string | null | undefined, { remoteIp, hostname, action, timeoutMs, fetch: post }?: {
    remoteIp?: string | null;
    hostname?: string;
    action?: string;
    timeoutMs?: number;
    fetch?: typeof fetch;
}): Promise<{
    ok: boolean;
    errors: string[];
    hostname?: string;
    action?: string;
}>;
export { turnstileSiteKey } from "./turnstile-key.mjs";
export const TURNSTILE_ORIGIN: "https://challenges.cloudflare.com";
export const SITEVERIFY_URL: "https://challenges.cloudflare.com/turnstile/v0/siteverify";
export type Turnstile = {
    render: (el: HTMLElement, options: {
        sitekey: string;
        size?: string;
        theme?: string;
        callback?: (token: string) => void;
    }) => string;
    remove: (widgetId: string) => void;
};
