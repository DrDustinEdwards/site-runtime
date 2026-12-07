/**
 * The policy names every site allows: trusted-types.mjs's default, Capsomer's, Enarratio's and Turnstile's loader. A site
 * that uses DOMPurify's RETURN_TRUSTED_TYPE adds "dompurify". Apart from the browser module so a Worker can import it.
 */
export const TRUSTED_TYPES_NAMES = Object.freeze(["default", "capsomer", "enarratio", "turnstile"]);
