/**
 * The registry's Cloudflare Web Analytics opt-ins (./sites): how each site's beacon reaches its pages, with the reason
 * the entry records.
 */

export const beacon = (/** @type {string} */ where) => ({
  value: true,
  reason: `Cloudflare Web Analytics is on; the edge injects the beacon (${where}).`,
});
export const beaconManual = (/** @type {string} */ where) => ({
  value: /** @type {const} */ ("manual"),
  reason: `Cloudflare Web Analytics is on in manual setup: the site is not proxied (workers.dev), so the page carries the beacon tag itself and it reports to cloudflareinsights.com (${where}).`,
});
// The automatic-setup policy is the right one here too: its script source covers the pinned release's path, and the tag's
// `r: 1` sends each report to the site's own /cdn-cgi/rum, which connect-src 'self' allows.
export const beaconPinned = (/** @type {string} */ where) => ({
  value: true,
  reason: `Cloudflare Web Analytics is on, and the page carries the pinned beacon tag itself (${where}): every HTML page leaves with no-transform (./worker untransformedPages), because the edge's injection of the beacon, like Search for Agents' meta lines, drops the page's ETag and a repeat visit then downloads the page again.`,
});
// A site that writes the pinned beacon itself could give it the page's nonce; the move to 'strict-dynamic' has not been made.
export const pinnedNotStrict = {
  reason:
    "The policy was written while the edge injected the Web Analytics beacon with no nonce, which 'strict-dynamic' would have blocked. The site now writes the pinned beacon itself with the page's nonce, so 'strict-dynamic' is open to it; it has not been moved yet, and scripts stay limited to the nonce, 'self' and the named beacon file.",
};
