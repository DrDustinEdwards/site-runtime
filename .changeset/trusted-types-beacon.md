---
"@dustinedwards/site-runtime": patch
---

The Trusted Types default policy lets the pinned Web Analytics beacon's script URL through. A page that hydrates and shows the beacon only on some routes (Foxing's private pages carry none) made React set that cross-origin `src` on a client navigation, the policy refused it, and the page fell to its error screen.
