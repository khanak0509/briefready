# Who did what

Team **kuchnhipta**, IIT Jodhpur. Everything below can be checked in the history: `git log --author="<name>" --stat`.
All three of us worked with an AI coding assistant (Claude Code), and we used Google Gemini for background research while planning and to help us find the two outside reviewers (who then tested BriefReady and wrote their own feedback). We say so openly (see the README). We chose the work, reviewed the results and are each ready to explain and demo our own part.

## Khanak Khandelwal (team leader)
More than 100 commits. Owns the whole product shell and the pipeline that joins the parts.
* **Architecture and the checking pipeline:** the "model proposes, code decides" design; `src/core/verify.ts` (quote checks, settling each decision, conflicts), `match.ts`, `normalize.ts`, `rules.ts` (noise masking, rules-only mode), `compose.ts` (brief, checklist, questions, Markdown), `schema.ts`, the decision checklists in `src/core/checklist/`.
* **Server:** `api/analyze.ts`, the provider adapter and failover in `src/server/llm.ts`, deployment on Vercel, caching and the daily cap.
* **All of the UI:** layout, the highlighted request, review cards, editable brief, questions and message preview, Proof drawer, command palette, print view, download, the team card, accessibility and phone layout, error handling.
* **Integration and fixes after the others' findings:** the four checker bugs Nayan's gold runs exposed, and the fixes for problems found by pasting messy real requests (Devanagari, "no wait, 10 Jan", "50k (not more)").
* **Tests:** `tests/bakery`, `edge`, `samples`, `schema`, `llm`, `stress`, `ui`.

## Pankaj Parmar
14 commits. Owns the reading of words and numbers.
* **Values** (`src/core/values.ts`): rupee amounts in many spellings (₹25,000, Rs.25000, 20-25k, dedh lakh, 1,00,000), number words, dates (ranges, ordinals, dd/mm, relative dates such as "agle hafte"), ignoring phone numbers and "24/7".
* **Lexicon and context** (`src/core/lexicon.ts`, `context.ts`, `clauses.ts`): vague words, hedges, past or other-party prices, negation and where it stops, limits that are not exclusions, double negatives, splitting on "lekin/par", bullets and numbered lists, Hinglish cues.
* **Tests:** `tests/values.test.ts`, `lexicon.test.ts`, `context.test.ts`, including phrases that must not be flagged.

## Nayan Patidar
24 commits (plus the merge of pull request #1). Owns the measurement and the model side.
* **Evaluation:** `scripts/eval.ts` (cached, live and rules-only modes; accuracy, precision, recall, traceability, polarity errors), `scripts/probe.ts`, 15 dev and 25 held-out labelled requests in `samples/gold/`, saved model replies and metrics.
* **Prompt tuning** (`src/server/prompt.ts`): rules and examples, each change measured and written down in `samples/gold/PROMPT-LOG.md`, including a change that was reverted because it did not help.
* **Server hardening:** `GET /api/health`, exact origin check, over-length input refused, clearer status codes, `tests/api.test.ts`.
* **Bug reports with evidence:** four checker bugs found by the gold sets, recorded as failing tests before they were fixed.
* **Tests:** `tests/gold.test.ts`, `api.test.ts`.

## Still open (we say so rather than hide it)
* The expected answers in `samples/gold/heldout.json` were drafted with AI assistance, then reviewed label by label by Nayan and Pankaj (30 Dec). Two labels were changed where both agreed; one (ho-clear-02 / store_publishing) is still contested. Details: `samples/gold/README.md`. The figures stay marked provisional until that one is settled.
* The labels for the 25 requests (112 labelled decisions) in `samples/gold/fresh.json` (31 Dec) were drafted the same way and reviewed blind by Nayan and Pankaj before they saw any model output. Five labels were changed where both agreed; the effect on the score is in `samples/gold/PROMPT-LOG.md`.
