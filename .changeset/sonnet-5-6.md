---
"@dustinedwards/site-runtime": minor
---

`MODEL_IDS.standard` is now `claude-sonnet-5-6` (was `claude-sonnet-5-5`), at the same prices. `MODELS` and `PRICES` gain its row, checked against Anthropic's pricing, deprecations and prompt-caching pages on 2026-12-22. A request that sets no `output_config.effort` now runs at `medium` (Sonnet 5.5's default was `high`), and `thinking: { type: "disabled" }` or `"between_tools"` is a 400 on this model. `structured` parses the answer's last text block, as the migration guide says to. `MODEL_IDS.deep` stays `claude-opus-5-5`: Opus 5.6 needs 30-day data retention.
