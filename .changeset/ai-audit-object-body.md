---
"@dustinedwards/site-runtime": patch
---

The AI audit's response reader is `objectBody` (was `jsonOf`), so it no longer shares a name with devkit's `jsonOf`, which reads the first JSON value in a command's output. They do different jobs.
