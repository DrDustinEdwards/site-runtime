---
"@dustinedwards/site-runtime": patch
---

siteWorker counts a 404 on the answer the visitor got, outside `wrap`, so the `.md` request Prelum's markdownCopies asks the site first, then fills in with a copy, is no longer counted. A site can drop `siteMarkdown: false` and let its own Markdown twins answer.
