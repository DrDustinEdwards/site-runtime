/** Shared setup for the sign-in tests that run the real Better Auth on a memory database. */

/** A rate limiter that never refuses and lists every key it counted. */
export function countingLimiter() {
  /** @type {string[]} */
  const counted = [];
  const answer = { ok: true, used: 0, limit: 10, retryAfterSeconds: 0, window: 3600 };
  const emailLimiter = {
    idFromName: (/** @type {string} */ name) => name,
    get: (/** @type {string} */ key) => ({
      hit: async () => (counted.push(key), answer),
      peek: async () => answer,
    }),
  };
  return { counted, emailLimiter };
}

/** The Cookie header a browser sends back after this answer's Set-Cookie. @param {Response} res */
export const cookieHeader = (res) =>
  res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");

/**
 * The real Better Auth with the shared sign-in options, every mail it sends, its memory tables, and `post(path, body,
 * cookie)` for a browser's request to the auth routes.
 * @param {Record<string, string>} env
 * @param {Record<string, unknown>} [options] more signInOptions options
 */
export async function realSignIn(env, options = {}) {
  const { betterAuth } = await import("better-auth");
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  const { signInOptions } = await import("../sign-in.mjs");
  /** @type {{ email: string, code: string }[]} */
  const mails = [];
  const signIn = await signInOptions(
    { BETTER_AUTH_URL: "https://example.com", ...env },
    {
      siteName: "Sample",
      turnstile: "off-until-keys",
      emailLimiter: countingLimiter().emailLimiter,
      sendMagicLink: async (/** @type {any} */ mail) => void mails.push(mail),
      sendSignInCode: async (/** @type {any} */ mail) => void mails.push(mail),
      ...options,
    },
  );
  /** @type {Record<string, any[]>} */
  const mem = { user: [], session: [], account: [], verification: [], passkey: [] };
  const auth = betterAuth({
    ...signIn,
    database: memoryAdapter(mem),
    secret: "sample-secret-sample-secret-sample-secret",
    baseURL: "https://example.com",
    rateLimit: { enabled: false },
  });
  const post = (/** @type {string} */ path, /** @type {unknown} */ body, cookie = "") =>
    auth.handler(
      new Request(`https://example.com/api/auth${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", origin: "https://example.com", cookie },
        body: JSON.stringify(body),
      }),
    );
  return { auth, mails, mem, post };
}
