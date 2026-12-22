# AI

_Part of the [site-runtime reference](../README.md). The Anthropic caller, routines, subscription or API, caps, the ask box, and the check on AI-written prose._

## AI-written prose and the author's voice

`./prose` is for every app that has a model write text a person will read (Carrel's drafts, Foxhound's emails). It flags;
the caller decides what a flag means.

```js
import {
  checkProse,
  profileOf,
  nearestPassages,
  distanceFrom,
  thresholdFor,
  copiedRuns,
  WRITING_RULES,
} from "@dustinedwards/site-runtime/prose";

const issues = checkProse(body, { phrases: authorList, allow, dashes: "flag", firstLine, model });
const profile = profileOf(publishedPosts); // null under ~900 words
const examples = profile ? nearestPassages(profile, publishedPosts, 5) : [];
const unlike = profile && (distanceFrom(profile, draft)?.distance ?? 0) > thresholdFor(profile);
const copied = copiedRuns(draft, examples); // runs of 8+ words lifted from the excerpts
```

- `checkProse` flags `TELLS` (phrases current models still write, each with what to do instead) and `OUT_OF_PLACE`
  (their blurb and email words), the caller's own `phrases`, the "not X, it's Y" construction across two sentences, a
  paragraph closing on a list of three and each dash on its line (an unspaced en dash is a range and passes). Each issue
  has `check`, `message`, `excerpt`, `line`, `severity` and `sign`, the section of Wikipedia's "Signs of AI writing" it
  falls under (`SIGNS`). `allow` takes a word back out of every list.
- `PATTERNS` are errors whoever wrote the rest, so they are high: a refusal or knowledge-cutoff note, an unfilled blank
  (`[Your Name]`, `2025-XX-XX`) and chatbot markup (`oaicite`, `utm_source=chatgpt.com`). Code is skipped. `slopScan`
  reports them as `filler`.
- The lists hold only what current Claude models were seen to write, with no style rules, on 2026-10-25: blurbs, bios,
  a companion's replies, UI copy, newsletters, failed-payment and win-back emails, a dispute statement and dashboard
  summaries (Capsid `foxing/ai-writing-tells.md`). The older lists ("delve", "tapestry", "I hope this email finds you
  well") and the avoid-ai-writing engine are gone: those models no longer write them, and a list that flags nothing a
  model writes only flags people. Re-run the sample when the models change.
- `profileOf`, `distanceFrom`, `describeFeature` and `VOICE_THRESHOLD` measure a text against the author's own passages in
  the manner of Burrows' Delta: sentence length, punctuation, contractions and 48 function words. `thresholdFor` widens
  `VOICE_THRESHOLD` to the author's own spread, so an author whose posts vary a lot is not flagged for being themselves.
- `copiedRuns` finds a draft's word runs copied from the examples: the model should borrow the voice, not the facts.
- `nearestPassages` picks one excerpt per post, the passages that read most like the author's usual style. Those, `WRITING_RULES` and the
  author's own guide are what a model reads before it writes: real examples copy a voice better than a description of it
  (Wang et al., Findings of EMNLP 2025).

`slopScan(draft, excerpts, { firstLine, sources })` is the scan after a draft. It measures the
author's sentence lengths from their own excerpts (`sentenceSpread`: 10th percentile, median, 90th, longest) and returns
at most twelve findings, each `{ kind, excerpt, line, say }`, plus one `instruction` a session can apply in place:

- `length`: a sentence eight or more words past the author's long ones and past their longest; four or more sentences in
  a row within two words of each other, when the author's own run at least ten words apart (a run of fragments at or
  under their short length is a device and passes);
- `filler`: a phrase in `TELLS`, with what to do instead;
- `word`: an `OUT_OF_PLACE` word, flagged only when the excerpts never use it;
- `shape`: a joiner dash, "not X, it's Y" and "a gift, not a waste", a paragraph ending on three padded words, a paragraph
  ending on a stinger of two to five words, a sentence opened with "So", "And" or "But", a bold lead-in ("**You can't skim
  out loud.**"), and a question put to the reader, each only when the excerpts do not write that way themselves (a dash
  between numbers is a range); and, in every draft whatever the excerpts do, a first sentence that is a definition, a last
  sentence that sums up ("This is one reason that") or asks the reader something ("Want to look at it together?"), and the
  passive voice;
- `detail`: a paragraph of 25 words or more with under half the specifics (numbers, names, places) of the excerpts'
  plainer paragraphs (their 10th percentile); DNA, RNA, PCR and the like are kinds of thing, not specifics;
- `source`: with `sources` (the text of the papers and pages the draft drew on), each sentence holding a name or number
  found in neither the sources nor the excerpts, since a claim nobody can check is the one a reader cannot trust; with
  `sources` empty, one finding asking for them. Without `sources` the check is off.

Pass every passage of the author's own writing as `excerpts` when there is more than a model reads: the measures are
steadier on more of it, and a long sentence of theirs that the chosen excerpts leave out is still theirs.

`voiceExcerpts(passages, count)` picks the excerpts a model writes from: one per passage, one holding a long sentence of
the author's and one a short one, the rest the newest. The excerpts nearest the average show a model one length.

Nothing here scores text against an AI detector or aims to pass one.

`model` is the id of the model that wrote the text (default Claude). `TELLS` and `OUT_OF_PLACE` were seen in Claude's
output only, so for any other model (a Llama on Workers AI, as the suggester's alt text) they are left out and only what
is wrong in any text is flagged: `PATTERNS`, the caller's phrases, and the general signs (the "not X, it's Y"
construction, dashes, a closing list of three). A list for another model goes in only once it is seen in that model's
fresh output.

## The Anthropic caller

`./anthropic` is the family's one Messages caller, raw fetch to Anthropic, so a site writes its prompt and
nothing else. Claude calls go straight to Anthropic, paid from the Anthropic account's credits.

```js
import { messages, stream, structured, untrusted, UNTRUSTED_DATA_RULE } from "@dustinedwards/site-runtime/anthropic";
const answer = await messages(env, "example", { model, max_tokens: 800, system, messages: [...] }, { feature: "summary" });
if (!answer.ok) return fallback(answer.kind); // FAILURE_TEXT[answer.kind] is safe to show a reader
const parsed = await structured(env, "example", request, schema, { feature: "recommendations" });
for await (const event of stream(env, "example", request)) { /* { type: "text", delta } ..., then { type: "done", result } */ }
const prompt = `${UNTRUSTED_DATA_RULE}\n${untrusted("email", customerText)}`;
```

- One deadline per call (`timeoutMs`, default 60 s), retries and their waits inside it. One retry layer, here: 429 with
  `retry-after`, 500, 504, 529 and network errors, with backoff, at most 3 attempts. A spend-cap 429, a 429 without
  `retry-after`, the spend-limit 400 and every other 4xx are never retried.
- A stop that is not an answer is a typed failure, never text: `max_tokens` (`truncated`), `refusal`,
  `model_context_window_exceeded`, an unknown stop; `pause_turn` is resent up to `maxPauses`. `max_tokens` is required, and
  `temperature`, `top_p` and `top_k` throw: `anthropic-version` is `2026-10-21`, which refuses them.
- Prompt caching is on by default once the prompt it would cache (system, tools and messages together) reaches the
  model's minimum, so a long chat on a short system prompt is cached too (`cache: false` turns it off), unless a block
  already carries its own `cache_control`: the caller's breakpoints are then sent as written. The proof is the log
  line's `cacheRead`, above 0 on a repeat call.
- `structured` parses the last `text` block of the answer. A `schema_enforcement_failed` stop is `unexpected_stop`.
- One `anthropic_call` log line per call through `./log`: model, stop reason, request id, tokens and
  duration, never the prompt or the answer. `onResult(record)` hands the same record to a site's meter, for a stream
  the reader left early (`aborted`) and a `structured` reply that did not parse (`invalid_output`) too.
- `MODEL_IDS` is the one place a site takes its model from, by role: `fast`, `standard`, `deep`
  (`messages(env, app, { model: MODEL_IDS.standard, ... })`), so a model change is one edit and a release. `MODELS` holds
  each model the family uses with its retirement date from Anthropic's deprecations page, and `modelStatus(id)` answers
  `ok`, `retiring` (within 60 days), `retired` or `unknown`. `parseDeprecations(markdown)` reads the page's table
  (`DEPRECATIONS_URL`, its Markdown) and `deprecationProblems(ids, table)` names a model that is deprecated, retiring
  within 60 days, missing, or described otherwise in `MODELS`; the daily check runs it over `MODEL_IDS` (`--models`).
- `untrusted(label, text)` wraps outside text as `<data label>` with `&`, `<` and `>` escaped, so it cannot close its tag.

## Starting a Claude Code routine

`./routine` is how a site starts work on Dustin's Claude subscription: a POST to a routine's API trigger. Anthropic allows
subscription sign-in only in Claude Code and its own apps, so a site that wants model work without an API key starts a
routine, which does the work in Claude Code and hands the result back to the site.

```js
import { fireRoutine, routineConfig } from "@dustinedwards/site-runtime/routine";
const config = routineConfig(env.AI_ROUTINE_URL, env.AI_ROUTINE_TOKEN);
if ("missing" in config) return config.missing;
const fired = await fireRoutine(config, "job: ...");
```

- The URL must be `https://api.anthropic.com/v1/claude_code/routines/trig_.../fire`, so the token only goes to Anthropic.
  The token comes from the routine's API trigger at claude.ai/code/routines and is a Worker secret.
- `fireRoutine` never throws. Its `outcome` is `started` (with `sessionId` and `sessionUrl`), `rate_limited` (429, with
  `retryAfter`), `unavailable` (5xx, retry later), `refused` (4xx, do not retry), `unreachable` (no connection was made)
  or `unknown` (a timeout or dropped answer: the session may exist, so it is never retried).
- Each fire is a new session and the endpoint has no idempotency key, so `fireOnce(store, jobKey, config, text)` records
  each job before it fires and refuses a second fire for the same key unless `force` is set or the record is older than
  `refireAfterMs`. The store needs an atomic `add`, so it is D1 or a Durable Object, never KV (eventually consistent:
  two fires from two locations both read nothing). A reservation older than 10 minutes, left by a worker that died
  mid-fire, is reported as `unknown`: check whether a session started, then `force`.

```js
import { d1FireStore, fireOnce, ROUTINE_FIRES_SQL } from "@dustinedwards/site-runtime/routine";
// A migration: ROUTINE_FIRES_SQL, `routine_fires (key TEXT PRIMARY KEY, value TEXT NOT NULL)`.
const fired = await fireOnce(d1FireStore(env.DB), `newsletter:${issueId}`, config, "job: ...");
```

- No caller-side throttle, on purpose. The limits (30 fires an hour per routine, 100 per account) are counted across
  every caller of one routine and one account, which no single caller can see, so a local count would refuse fires
  Anthropic allows or allow ones it refuses. Its 429 is cheap, starts no session and carries `retryAfter`, and
  `fireOnce` frees the job key on it, so the job waits for the next tick.

## Choosing subscription or API for AI work

`./ai-engine` decides which engine does a job: Dustin's Claude subscription (a routine, `./routine`, async) or the Anthropic
API (`./anthropic`, sync). The site keeps the settings; this module normalizes them and runs the job.

```js
import { normalizeSettings, runAi, costMicros } from "@dustinedwards/site-runtime/ai-engine";
const run = await runAi({
  settings: normalizeSettings(stored), // { master, features, apiCapMicros }
  feature: "seo",
  spentMicros, // the API spend this month
  routine: () => fireOnce(d1FireStore(env.DB), jobKey, config, prompt),
  api: () => structured(env, "carrel", request, schema, { feature: "seo" }),
});
```

- Settings: `override` ({ engine, until }) beats everything until its date. `master` is `subscription`, `api` or `auto` (default `auto`); `features` overrides it per feature; `apiCapMicros`
  is the month's API spend (millionths of a dollar) at which the API closes, 0 for no cap.
- `subscription` only fires the routine. `api` only calls the API. `auto` fires the routine and, when it certainly started
  nothing (`rate_limited`, `unavailable`, `unreachable`, `refused`), calls the API; the result's `fellBack` says why. An
  `unknown` fire never falls back, since a session may exist.
- At the cap, `api` uses the routine and `auto` stops falling back.
- Subscription usage cannot be read (claude.ai/settings/usage is the only meter), so `auto` reacts to a refusal and cannot
  see remaining quota.
- `costMicros(model, usage)` prices a call from `PRICES` (list prices read 2026-11-11; `claude-sonnet-5-6` 2026-12-22): `cacheWrite` is five-minute cache
  writes, `cacheWrite1h` one-hour ones (2x input), and Haiku 5.5's `long` price applies to each request whose prompt
  (input, cache reads and both cache writes) is over 100,000 tokens. `./anthropic` splits the response's
  `cache_creation` by TTL and keeps the over-the-line requests in `usage.long`, so its `usage` goes straight in; a usage
  without `long` is priced as one request. `priceOf(model)` finds a price with or without the id's -YYYYMMDD date. This is the network's one price table:
  a site prices its calls here, never in a copy. Every active model in `./anthropic` `MODELS` has a price (a test checks).

**Tests.** `test/ai-engine.test.mjs`.

## AI caps

`./ai-caps` keeps an AI feature's bill bounded, split by where the count lives. The exact cap is a Durable Object:
`DailyBudget` (`./ai-caps/durable-object`) counts one site-wide window and refuses the use past `limit`. `consume(limit,
"day" | "month")` and `peek()` are synchronous SQL inside, so a race cannot over-spend (not the `ratelimit` binding, which
is eventually consistent, or KV, which races). A Worker that already has a class, as dustinedwards.info's extends the
rate limiter, calls the same functions (`consume(sql, windowKey("day", now), limit)`) from its own methods. A cap that
is only a courtesy is `kvCounter(kv, "ai:cap:", cap, { window })`: `exceeded()` before the call, `record()` after, a
documented soft cap whose read-modify-write can lose one use. `reserveSettle({ reserve, settle })` is for a cost only
known when the call ends (Foxing's companion, per reader per day): it reserves the worst case in one atomic statement,
runs, and settles to the real cost; a call that throws keeps its reservation, since the model may have been billed.
`pacedAllowance(dailyLimit, burst, now)` turns a flat daily ceiling into a share of the day, so a flood is refused for
minutes and not until midnight, and `secondsPerPacedUnit` is its honest Retry-After. Prices are not here: `PRICES` and
`costMicros` in `./ai-engine` are the one table, so a site stops copying its own.

## An ask box

`./ai-ask` is what sits between the model and the reader of a public ask box, from dustinedwards.info's Ask.
`takeSseFrames(buffer)` splits an event stream into parsed frames and the unfinished rest, with `answerDelta` and
`finishReason` reading a completion frame (OpenAI's shape, which AI Search streams). `answerKey(question)` is the cache key
of an answer, the SHA-256 of the lowercased, whitespace-collapsed question with no stemming, so differently worded
questions never share one. `guardAnswerStream(upstream, { resolveVisible, citedSlugs, noAnswerText })` shows the answer a
paragraph at a time, each checked whole with `checkProse` first. An empty, unreadable or missing `chunks` frame, or one
citing what a reader may not see, refuses the whole answer, and so does a paragraph with a high-severity finding; an answer
the model did not finish is shown as far as it got, then a `cut` event. `onRefused` and `onCut` say which answers must
not be cached. The site keeps its prompt, its retrieval, and what a citation means.
