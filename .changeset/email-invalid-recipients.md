---
"@dustinedwards/site-runtime": minor
---

`sendEmail` refuses a recipient at a `.invalid` address (`undeliverable_address`, a warning in the log) without calling the binding. A test account's mail to one only bounces, and bounces count against the sending domain's reputation. `UNDELIVERABLE` is exported.
