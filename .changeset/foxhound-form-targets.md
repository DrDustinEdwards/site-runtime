---
"@dustinedwards/site-runtime": patch
---

Foxhound's declared form targets (`stripeForms`, check C8) also name `https://marketplace.stripe.com` and `https://dashboard.stripe.com`. The Stripe App's install link and its return to the Dashboard are redirect hops of native POSTs on /connect, /stripe-app/authorize and /stripe-app/installed, and Chromium cancelled the approve page's POST until the Dashboard was in form-action (foxhound #1085), so the live check graded the fix red.
