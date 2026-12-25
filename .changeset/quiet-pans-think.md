---
"@dustinedwards/site-runtime": minor
---

`MODEL_IDS.deep` is now `claude-opus-5-6` (was `claude-opus-5-5`), at the same prices. `MODELS` and `PRICES` gain its row, checked against Anthropic's pricing, deprecations and prompt-caching pages on 2026-12-25. `thinking: { type: "disabled" }` is a 400 on this model, and it needs 30-day data retention: an organization on zero data retention gets a 400.
