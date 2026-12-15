---
"@dustinedwards/site-runtime": patch
---

An AVIF size the Images binding fails to encode (it does so for some images at some widths, e.g. germomics' Poe portrait at 750) now answers a five-minute 302 to that size's WebP twin instead of the original under an `.avif` name. The page gets the right size from the permanent WebP, and live check A3 and A12 no longer grade a WebP held at an `.avif` URL, short-lived and uncached, red.
