---
"@dustinedwards/site-runtime": minor
---

The admin MCP servers' tool kit is one module (`./admin-mcp-kit`). Foxing Admin and TXASM Admin each held a copy of the same result shapes (`toolResults`: ok, said, inputError, refusal, wrapperFailure), the confirm step (`adminConfirm`, `confirmLine`, `STALE_CONFIRM`), the shared schemas (`adminSchemas`: the confirm token, the preview fields, the paging cursor), offset paging (`encodeOffsetCursor`, `decodeOffsetCursor`, `offsetOf`, `pageOf`), the tool-definition types and the server builder (`adminMcpHandler`: a stateless server per request, its tools registered by grant, the era router in front). A site passes in what is its own: the API's name, its token label, its zod and its MCP SDK.
