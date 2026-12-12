---
"@dustinedwards/site-runtime": minor
---

The Renderer and the cron read D1 through a session that starts at the primary (`./d1-session`: `nearestReads`, `withNearestReads`). Cloudflare's logs showed both run far from the database: the Renderer in the reader's city (placement moves only the gateway), and the cron wherever Cloudflare has room (Lisbon, Tokyo, Singapore). With D1 read replication on, every read after a session's first is answered by the nearest copy, never older than the primary was at the first, so a page drawn after a purge never shows older data. With it off, nothing changes: every query still goes to the primary.
