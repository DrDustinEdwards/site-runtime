/**
 * The browser's passkey calls, with no dependency (so Capsomer's sign-in screen and settings use them without Better
 * Auth installed): the passkey sign-in that keeps the provider in step, the WebAuthn Signal API calls, and whether
 * this device can make a passkey. `./sign-in-client` re-exports them.
 */

/**
 * The Signal API (WebAuthn Level 3, `PublicKeyCredential.signal*`; Chrome 132, Safari 26) when the browser has it, else
 * nothing. A signal is a hint the provider may act on, so a refusal is swallowed.
 * @param {"signalAllAcceptedCredentials" | "signalCurrentUserDetails" | "signalUnknownCredential"} method
 * @param {Record<string, unknown>} options
 */
async function signal(method, options) {
  const api = /** @type {Record<string, unknown> | undefined} */ (
    /** @type {any} */ (globalThis).PublicKeyCredential
  );
  const call = api?.[method];
  if (typeof call !== "function") return false;
  try {
    await call.call(api, options);
    return true;
  } catch {
    return false;
  }
}

/** Where `signInWithPasskey` keeps the user handle of the passkey that signed in on this browser, per relying party. */
const HANDLE_KEY = "site-runtime.passkey-user-handle:";

const pageHost = () =>
  /** @type {string | undefined} */ (/** @type {any} */ (globalThis).location?.hostname);

/**
 * The user handle of the passkey that last signed in on this browser, or null. Only `user`'s own: a browser can still
 * hold another account's handle (a session that expired never runs Clear-Site-Data), and a signal sent under it would
 * tell the provider to hide that account's passkeys. Kept in localStorage, so Clear-Site-Data at sign-out removes it.
 * @param {string | null | undefined} user the signed-in account's id
 * @param {string} [rpId]
 * @returns {string | null}
 */
export function passkeyUserHandle(user, rpId = pageHost() ?? "") {
  if (!user) return null;
  try {
    const kept = JSON.parse(
      /** @type {any} */ (globalThis).localStorage?.getItem(HANDLE_KEY + rpId) ?? "null",
    );
    return kept?.user === user && typeof kept.handle === "string" ? kept.handle : null;
  } catch {
    return null;
  }
}

/**
 * Tells the provider which of this user's passkeys the site still accepts, so one deleted here leaves the provider's
 * list. `userId` is the passkey's user handle, base64url, as the sign-in gave it (`webauthn.response.response.userHandle`;
 * the default): @better-auth/passkey makes a new random handle for each passkey and stores none, so a handle reaches
 * only the passkey made with it. `credentialIds` are the account's credential ids. `user` is the signed-in account's
 * id, which picks the kept handle when `userId` is not passed. Resolves true when the browser took the signal; false
 * with no handle.
 * @param {{ rpId?: string, userId?: string | null, user: string | null, credentialIds: string[] }} options
 */
export async function signalAllAcceptedCredentials({
  rpId = pageHost(),
  userId,
  user,
  credentialIds,
}) {
  const handle = userId ?? passkeyUserHandle(user, rpId);
  if (!rpId || !handle) return false;
  return signal("signalAllAcceptedCredentials", {
    rpId,
    userId: handle,
    allAcceptedCredentialIds: credentialIds,
  });
}

/**
 * Tells the provider the name and display name to show on this user's passkey, after the email or name changes.
 * `userId` and `user` as for signalAllAcceptedCredentials. Resolves true when the browser took the signal; false with
 * no handle.
 * @param {{ rpId?: string, userId?: string | null, user: string | null, name: string, displayName?: string }} options
 */
export async function signalCurrentUserDetails({
  rpId = pageHost(),
  userId,
  user,
  name,
  displayName,
}) {
  const handle = userId ?? passkeyUserHandle(user, rpId);
  if (!rpId || !handle) return false;
  return signal("signalCurrentUserDetails", {
    rpId,
    userId: handle,
    name,
    displayName: displayName || name,
  });
}

/**
 * Both of the above: after a passkey sign-in lands, and each time the account page's passkey list loads. Without a
 * handle it does nothing; after a delete, use signalUnknownCredential.
 * @param {{ rpId?: string, userId?: string | null, user: string | null, credentialIds: string[], name?: string, displayName?: string }} options
 */
export async function signalPasskeys({
  rpId = pageHost(),
  userId,
  user,
  credentialIds,
  name,
  displayName,
}) {
  const handle = userId ?? passkeyUserHandle(user, rpId);
  if (!rpId || !handle) return;
  await signalAllAcceptedCredentials({ rpId, userId: handle, user, credentialIds });
  if (name) await signalCurrentUserDetails({ rpId, userId: handle, user, name, displayName });
}

/**
 * Tells the provider the site no longer knows a passkey: after a delete here, and after a sign-in that failed with
 * PASSKEY_NOT_FOUND (signInWithPasskey does that one). `credentialId` is base64url. Resolves true when the browser
 * took the signal.
 * @param {{ rpId: string, credentialId: string }} options
 */
export function signalUnknownCredential({ rpId, credentialId }) {
  return signal("signalUnknownCredential", { rpId, credentialId });
}

/**
 * The passkey sign-in a page's button or autofill calls in place of `authClient.signIn.passkey`, with
 * `returnWebAuthnResponse` on. On PASSKEY_NOT_FOUND it signals signalUnknownCredential so the browser stops offering
 * the passkey; on success it keeps the user handle (`passkeyUserHandle`) for the other signals. Returns Better Auth's
 * answer. `rpId` defaults to the page's host, the relying party `./sign-in` sets.
 * @template {{ error?: object | null, data?: { user?: { id?: string } } | null, webauthn?: { response?: { id?: string, response?: { userHandle?: string | null } } } }} R
 * @param {{ signIn: { passkey(options?: Record<string, unknown>): Promise<R> } }} client
 * @param {Record<string, unknown> & { rpId?: string }} [options] the passkey sign-in's own options (`autoFill`, `fetchOptions`)
 * @returns {Promise<R>}
 */
export async function signInWithPasskey(client, { rpId, ...options } = {}) {
  const result = await client.signIn.passkey({ ...options, returnWebAuthnResponse: true });
  const credentialId = result?.webauthn?.response?.id;
  const host = rpId ?? pageHost();
  const code = /** @type {{ code?: unknown } | null | undefined} */ (result?.error)?.code;
  if (code === "PASSKEY_NOT_FOUND" && credentialId && host)
    await signalUnknownCredential({ rpId: host, credentialId });
  const handle = result?.webauthn?.response?.response?.userHandle;
  const user = result?.data?.user?.id;
  if (!result?.error && host && typeof handle === "string" && handle && user) {
    try {
      /** @type {any} */ (globalThis).localStorage?.setItem(
        HANDLE_KEY + host,
        JSON.stringify({ user, handle }),
      );
    } catch {
      // A browser that refuses storage simply sends no later signals.
    }
  }
  return result;
}

/**
 * Whether this device has a platform authenticator (Touch ID, Face ID, Windows Hello, an Android screen lock), so the
 * passkey offer is skipped where it could only fail. False where the browser has no WebAuthn or will not say.
 * @returns {Promise<boolean>}
 */
export async function canOfferPasskey() {
  const api = /** @type {any} */ (globalThis).PublicKeyCredential;
  if (typeof api?.isUserVerifyingPlatformAuthenticatorAvailable !== "function") return false;
  try {
    return (await api.isUserVerifyingPlatformAuthenticatorAvailable()) === true;
  } catch {
    return false;
  }
}

/**
 * The sign-in screen's passkey: `signInWithPasskey`, then, when it signed in, `signalPasskeys` so a passkey removed
 * elsewhere leaves the browser's list. The signal never holds up the sign-in. Answers the client's error, or null.
 * @param {{ signIn: { passkey(options?: Record<string, unknown>): Promise<any> },
 *   passkey: { listUserPasskeys(): Promise<{ data?: { credentialID: string }[] | null }> },
 *   getSession(): Promise<{ data?: { user?: { id?: string, email?: string } } | null }> }} client
 * @param {{ autoFill?: boolean }} [options]
 * @returns {Promise<object | null>}
 */
export async function passkeySignIn(client, { autoFill = false } = {}) {
  const result = await signInWithPasskey(client, { autoFill });
  if (result?.error) return result.error;
  try {
    const [list, session] = await Promise.all([
      client.passkey.listUserPasskeys(),
      client.getSession(),
    ]);
    if (list.data)
      await signalPasskeys({
        user: session.data?.user?.id ?? null,
        credentialIds: list.data.map((p) => p.credentialID),
        name: session.data?.user?.email,
      });
  } catch {
    // The signal is a courtesy to the password manager; the person is signed in either way.
  }
  return null;
}
