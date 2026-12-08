/**
 * Where every site's sign-in pages live, apart from `./sign-in` and `./sign-in-client` so a link can name them without
 * pulling Better Auth into its bundle.
 */

/** Where every site's sign-in page lives: "/login". */
export const SIGN_IN_PATH = "/login";

/** Where the mailed sign-in link opens unless the site names another page: "/sign-in/confirm". */
export const CONFIRM_PATH = "/sign-in/confirm";

/**
 * The sign-in page's address, coming back to `next` (a path on this site) afterwards: "/login?next=%2Fsettings".
 * @param {string | null} [next]
 */
export function signInHref(next) {
  return next ? `${SIGN_IN_PATH}?${new URLSearchParams({ next })}` : SIGN_IN_PATH;
}
