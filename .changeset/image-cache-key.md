---
"@dustinedwards/site-runtime": patch
---

`respondImage` builds its edge-cache key from the validated inputs only (`w`, `f`, `r`, `fp`, `still`, plus the server's own quality, etag and Cache-Control). Before, any other query name or a repeated `w` made a new key for the same transform, so a caller could fill the cache and run the Images binding once per value.
