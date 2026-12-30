---
"@dustinedwards/site-runtime": patch
---

More small fixes from the code audit.

- Cron: a job that resolves `refused` or `skipped` is treated so without history too. The ticker reads any number of jobs with one bound parameter.
- /health: the backup warning in the body is scrubbed and cut like a check's detail.
- Images: an edge cache that throws no longer fails the request, and a failed transform logs the path, not the whole URL.
- Cache purge: a failed purge keeps its tags, and a success clears only the tags it purged.
- Doc room: comments brought in again are not stored twice.
- Audit log: credentials in a client's id or name are cut.
- Agent keys: a key two secrets share is now refused, since it cannot say which agent called.
- Access drift: an exclude rule it cannot read is reported, a body that is not JSON is an error, lists without a page count are followed, and calls time out after 15 s.
- MCP sign-in: a callback with no code writes a sign-in row.
- Passkeys: a failed last-use read no longer breaks the account page.
- security.txt check: an empty field no longer takes the next line as its value.
- `site-runtime-security`: an address it cannot read no longer crashes it, and checks with nothing to try say so.
- `site-runtime-ai-audit`: `--from` rewrites only URLs on the origin itself, and the conformance proxy sends the grant to `/mcp` alone.
- `site-runtime-images`: an original that cannot be fetched or read is reported as unmeasured.
- `site-runtime-headers`: a `--header` with a bad name or a line break is refused.
