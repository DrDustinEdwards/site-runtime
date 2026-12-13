/**
 * The reviewer address and its code while the window is open, else null.
 * @param {{ REVIEW_SIGN_IN_EMAIL?: string, REVIEW_SIGN_IN_CODE?: string, REVIEW_SIGN_IN_UNTIL?: string }} env
 * @param {number} [now]
 * @returns {{ email: string, code: string } | null}
 */
export function reviewSignIn(env: {
    REVIEW_SIGN_IN_EMAIL?: string;
    REVIEW_SIGN_IN_CODE?: string;
    REVIEW_SIGN_IN_UNTIL?: string;
}, now?: number): {
    email: string;
    code: string;
} | null;
/**
 * The fixed code when `email` is the open reviewer address and the code is a sign-in's, else undefined (the email OTP
 * plugin then makes a random one).
 * @param {Parameters<typeof reviewSignIn>[0]} env
 * @param {string} email
 * @param {string} [type]
 */
export function reviewCodeFor(env: Parameters<typeof reviewSignIn>[0], email: string, type?: string): string | undefined;
/** The longest a review window may be open: a review, a round of changes and a second review. */
export const REVIEW_MAX_DAYS: 30;
