/**
 * @typedef {(mail: { to: string, link: string, token: string, step: "current" | "new", newEmail?: string,
 *   expiresIn: string }) => Promise<void> | void} SendEmailChange
 */
/**
 * The account options every site spreads into betterAuth({ ... }) beside `signInOptions`: changing the email and
 * deleting the account.
 * - EMAIL CHANGE TAKES TWO LINKS: the current address approves first, then the new address confirms, so a stolen
 *   session alone cannot move the account. Each link opens `confirmPath` (the site's page whose button posts), never
 *   Better Auth's own GET, which a mail scanner would spend. Each lasts EMAIL_CHANGE_EXPIRES_IN_SECONDS. Nothing else
 *   mails a verification link (/send-verification-email is off).
 * - DELETION ONLY FROM THE SITE'S OWN ROUTE: Better Auth's /delete-user and its callback are off, so the account
 *   page's action calls auth.api.deleteUser after its fresh sign-in check, and `beforeDelete` runs first. Then
 *   `afterDelete` (clean-up outside the database) runs, when the site has one.
 * @param {{ confirmPath: string, sendEmailChange: SendEmailChange, beforeDelete: (user: { id: string, email: string }) => Promise<void>, afterDelete?: (user: { id: string, email: string }) => Promise<void> }} site
 */
export function accountOptions({ confirmPath, sendEmailChange, beforeDelete, afterDelete }: {
    confirmPath: string;
    sendEmailChange: SendEmailChange;
    beforeDelete: (user: {
        id: string;
        email: string;
    }) => Promise<void>;
    afterDelete?: (user: {
        id: string;
        email: string;
    }) => Promise<void>;
}): {
    disabledPaths: string[];
    user: {
        changeEmail: {
            enabled: boolean;
            /** @param {{ user: { email: string }, newEmail: string, url: string, token: string }} data */
            sendChangeEmailConfirmation: ({ user, newEmail, url, token }: {
                user: {
                    email: string;
                };
                newEmail: string;
                url: string;
                token: string;
            }) => Promise<void>;
        };
        deleteUser: {
            enabled: boolean;
            beforeDelete: (user: {
                id: string;
                email: string;
            }) => Promise<void>;
            afterDelete: ((user: {
                id: string;
                email: string;
            }) => Promise<void>) | undefined;
        };
    };
    emailVerification: {
        expiresIn: number;
        /** @param {{ user: { email: string }, url: string, token: string }} data */
        sendVerificationEmail: ({ user, url, token }: {
            user: {
                email: string;
            };
            url: string;
            token: string;
        }) => Promise<void>;
    };
};
/**
 * @typedef {{ id: string, email: string, emailVerified?: boolean }} AccountUser
 * @typedef {{
 *   getSession(o: import("./sign-in-account.mjs").SessionLookup): Promise<{ session: { createdAt: Date | string, token: string }, user: AccountUser } | null>,
 *   listSessions(o: { headers: Headers }): Promise<import("./sign-in-account.mjs").SessionRow[]>,
 *   revokeSession(o: { headers: Headers, body: { token: string } }): Promise<unknown>,
 *   changeEmail(o: { headers: Headers, body: { newEmail: string } }): Promise<unknown>,
 *   deleteUser(o: { headers: Headers, body: Record<string, never>, asResponse: true }): Promise<Response>,
 * }} AccountApi
 */
/**
 * The account page's posts, the same on every site: `intent=change-email` (field `newEmail`), `intent=sign-out-device`
 * (field `session`, a session id, so no token reaches the page) and `intent=delete-account` (field `confirm`). Any
 * other intent answers null, for the site's own posts.
 * - EMAIL CHANGE: refused for a malformed, unchanged or disposable address and for an account whose address was never
 *   confirmed (Better Auth would then mail the new address alone). The answer is the same whether or not the new
 *   address is taken, so the page says nothing about it.
 * - DELETE: needs a recent sign-in and the ticked box. `beforeDelete(user, form)` runs first; a string it returns is
 *   the refusal shown. Then Better Auth deletes the person (its own `beforeDelete` may refuse with an APIError whose
 *   message is shown), and the answer is `deletedLanding` with the cleared cookies.
 * - STALE: each of the three needs a sign-in from the last FRESH_SECONDS; without one the state has `stale: true`.
 * @param {{ api: AccountApi }} auth
 * @param {Request} request
 * @param {FormData} form
 * @param {{ deletedLanding: string, beforeDelete?: (user: AccountUser, form: FormData) => Promise<string | null | undefined> }} site
 * @returns {Promise<{ location: string, headers: Headers } | { state: AccountFormState, status: number } | null>}
 */
export function accountFormAction(auth: {
    api: AccountApi;
}, request: Request, form: FormData, site: {
    deletedLanding: string;
    beforeDelete?: (user: AccountUser, form: FormData) => Promise<string | null | undefined>;
}): Promise<{
    location: string;
    headers: Headers;
} | {
    state: AccountFormState;
    status: number;
} | null>;
/** The account page's posts `accountFormAction` answers, by their `intent` field. */
export const ACCOUNT_INTENTS: readonly ["change-email", "sign-out-device", "delete-account"];
export type SendEmailChange = (mail: {
    to: string;
    link: string;
    token: string;
    step: "current" | "new";
    newEmail?: string;
    expiresIn: string;
}) => Promise<void> | void;
export type AccountUser = {
    id: string;
    email: string;
    emailVerified?: boolean;
};
export type AccountApi = {
    getSession(o: import("./sign-in-account.mjs").SessionLookup): Promise<{
        session: {
            createdAt: Date | string;
            token: string;
        };
        user: AccountUser;
    } | null>;
    listSessions(o: {
        headers: Headers;
    }): Promise<import("./sign-in-account.mjs").SessionRow[]>;
    revokeSession(o: {
        headers: Headers;
        body: {
            token: string;
        };
    }): Promise<unknown>;
    changeEmail(o: {
        headers: Headers;
        body: {
            newEmail: string;
        };
    }): Promise<unknown>;
    deleteUser(o: {
        headers: Headers;
        body: Record<string, never>;
        asResponse: true;
    }): Promise<Response>;
};
import type { AccountFormState } from "./sign-in-form.mjs";
