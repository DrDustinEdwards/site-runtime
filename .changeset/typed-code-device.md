---
"@dustinedwards/site-runtime": patch
---

Sign-in: a typed code now keeps the browser's device cookie and Cloudflare's place for the request, so a repeat sign-in
by code is no longer told as a new device, and its session records where it was made. A sign-in's event and notices
name the person who just signed in.
