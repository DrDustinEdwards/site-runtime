---
"@dustinedwards/site-runtime": patch
---

`mountTurnstile` measures its element without the widget's own 300px minimum stretching it, and draws the widget again at the other size when the window is resized across 300px, so a form never scrolls sideways at 320px (it did when the page was loaded wider and then narrowed).
