---
"@dustinedwards/site-runtime": patch
---

The MCP door allows 300 requests a minute per caller, up from 30. One login is shared by every thread working at once, and 30 refused ordinary parallel work. 300 still stops a runaway loop or a leaked sign-in.
