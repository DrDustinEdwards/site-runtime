/**
 * The Turnstile site key when the bot check is on (both keys are set), else null and the form shows no widget.
 * Here, apart from ./turnstile (which touches the DOM), so server code can import it; ./turnstile exports it too.
 * @param {{ TURNSTILE_SITE_KEY?: string, TURNSTILE_SECRET_KEY?: string }} env
 */
export function turnstileSiteKey(env) {
  return env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY ? env.TURNSTILE_SITE_KEY : null;
}
