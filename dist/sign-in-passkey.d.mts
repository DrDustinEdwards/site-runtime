/**
 * The user handle of the passkey that last signed in on this browser, or null. Only `user`'s own: a browser can still
 * hold another account's handle (a session that expired never runs Clear-Site-Data), and a signal sent under it would
 * tell the provider to hide that account's passkeys. Kept in localStorage, so Clear-Site-Data at sign-out removes it.
 * @param {string | null | undefined} user the signed-in account's id
 * @param {string} [rpId]
 * @returns {string | null}
 */
export function passkeyUserHandle(user: string | null | undefined, rpId?: string): string | null;
/**
 * Tells the provider which of this user's passkeys the site still accepts, so one deleted here leaves the provider's
 * list. `userId` is the passkey's user handle, base64url, as the sign-in gave it (`webauthn.response.response.userHandle`;
 * the default): @better-auth/passkey makes a new random handle for each passkey and stores none, so a handle reaches
 * only the passkey made with it. `credentialIds` are the account's credential ids. `user` is the signed-in account's
 * id, which picks the kept handle when `userId` is not passed. Resolves true when the browser took the signal; false
 * with no handle.
 * @param {{ rpId?: string, userId?: string | null, user: string | null, credentialIds: string[] }} options
 */
export function signalAllAcceptedCredentials({ rpId, userId, user, credentialIds, }: {
    rpId?: string;
    userId?: string | null;
    user: string | null;
    credentialIds: string[];
}): Promise<boolean>;
/**
 * Tells the provider the name and display name to show on this user's passkey, after the email or name changes.
 * `userId` and `user` as for signalAllAcceptedCredentials. Resolves true when the browser took the signal; false with
 * no handle.
 * @param {{ rpId?: string, userId?: string | null, user: string | null, name: string, displayName?: string }} options
 */
export function signalCurrentUserDetails({ rpId, userId, user, name, displayName, }: {
    rpId?: string;
    userId?: string | null;
    user: string | null;
    name: string;
    displayName?: string;
}): Promise<boolean>;
/**
 * Both of the above: after a passkey sign-in lands, and each time the account page's passkey list loads. Without a
 * handle it does nothing; after a delete, use signalUnknownCredential.
 * @param {{ rpId?: string, userId?: string | null, user: string | null, credentialIds: string[], name?: string, displayName?: string }} options
 */
export function signalPasskeys({ rpId, userId, user, credentialIds, name, displayName, }: {
    rpId?: string;
    userId?: string | null;
    user: string | null;
    credentialIds: string[];
    name?: string;
    displayName?: string;
}): Promise<void>;
/**
 * Tells the provider the site no longer knows a passkey: after a delete here, and after a sign-in that failed with
 * PASSKEY_NOT_FOUND (signInWithPasskey does that one). `credentialId` is base64url. Resolves true when the browser
 * took the signal.
 * @param {{ rpId: string, credentialId: string }} options
 */
export function signalUnknownCredential({ rpId, credentialId }: {
    rpId: string;
    credentialId: string;
}): Promise<boolean>;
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
export function signInWithPasskey<R extends {
    error?: object | null;
    data?: {
        user?: {
            id?: string;
        };
    } | null;
    webauthn?: {
        response?: {
            id?: string;
            response?: {
                userHandle?: string | null;
            };
        };
    };
}>(client: {
    signIn: {
        passkey(options?: Record<string, unknown>): Promise<R>;
    };
}, { rpId, ...options }?: Record<string, unknown> & {
    rpId?: string;
}): Promise<R>;
/**
 * Whether this device has a platform authenticator (Touch ID, Face ID, Windows Hello, an Android screen lock), so the
 * passkey offer is skipped where it could only fail. False where the browser has no WebAuthn or will not say.
 * @returns {Promise<boolean>}
 */
export function canOfferPasskey(): Promise<boolean>;
/**
 * The sign-in screen's passkey: `signInWithPasskey`, then, when it signed in, `signalPasskeys` so a passkey removed
 * elsewhere leaves the browser's list. The signal never holds up the sign-in. Answers the client's error, or null.
 * @param {{ signIn: { passkey(options?: Record<string, unknown>): Promise<any> },
 *   passkey: { listUserPasskeys(): Promise<{ data?: { credentialID: string }[] | null }> },
 *   getSession(): Promise<{ data?: { user?: { id?: string, email?: string } } | null }> }} client
 * @param {{ autoFill?: boolean }} [options]
 * @returns {Promise<object | null>}
 */
export function passkeySignIn(client: {
    signIn: {
        passkey(options?: Record<string, unknown>): Promise<any>;
    };
    passkey: {
        listUserPasskeys(): Promise<{
            data?: {
                credentialID: string;
            }[] | null;
        }>;
    };
    getSession(): Promise<{
        data?: {
            user?: {
                id?: string;
                email?: string;
            };
        } | null;
    }>;
}, { autoFill }?: {
    autoFill?: boolean;
}): Promise<object | null>;
