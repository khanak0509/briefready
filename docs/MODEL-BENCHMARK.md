# Which model, and why (informal, reproducible)

`npx tsx scripts/bench-models.ts gpt-5.4-mini gpt-4o-mini gpt-5.4-nano gpt-4.1-mini` (needs `OPENAI_API_KEY`, costs a few cents).

**What it is:** a quick check used to choose the model. For each of the six hand-written samples in `src/samples.ts`
(96 decisions in total), compare the status the checker settles on when it is fed the model's reply with the status it
settles on when it is fed our own hand-written proposal for the same text. The three samples recorded from the real model
(Hindi, hidden instruction, “make it pop”) are left out, because their "expected" side is itself a model reply.

**What it is not:** a benchmark. Six requests, one run each, and the expected answers are our own. The model also varies
from run to run, so a difference of one or two decisions means nothing. The real evaluation is `scripts/eval.ts` on the gold
sets (`samples/gold/`, `PROMPT-LOG.md`).

Run on 30 Dec 2026, current prompt and checker:

| model | agreement | rejected quotes | failures | median model time |
|---|---|---|---|---|
| **gpt-5.4-mini** (chosen) | **93 / 96** | 0 | 0 | 3.8 s |
| gpt-4.1-mini | 93 / 96 | 0 | 0 | 5.8 s |
| gpt-5.4-nano | 90 / 96 | 0 | 0 | 3.4 s |
| gpt-4o-mini | 88 / 96 | 0 | 0 | 5.3 s |

All four sent about 2,160 input and 300 output tokens per request on average.

**Why gpt-5.4-mini:** it ties for the best agreement and is about a third faster than the other one that ties
(gpt-4.1-mini). gpt-5.4-nano is a little faster but misses more decisions. We first picked it on an earlier version of this
check (before the prompt and the checker were tuned); the numbers above are from re-running it, and they differ slightly
from our early notes (91/96 and 2.7 s), which is itself a reminder of the run-to-run variation.
Times are model time only and depend on the provider's load that day: the held-out run measured a median of 2.1 s, this
run 3.8 s.
