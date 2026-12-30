# Gold test sets

Client messages with the result a careful freelancer would expect, used to measure the model + verifier.

| file | requests | used for |
|---|---|---|
| `dev.json` | 15 | tuning the prompt and finding checker bugs. Fine to look at as often as needed. |
| `heldout.json` | 25 (5 × clear, vague, negation, hinglish, injection/difficult) | measured **once**, at the end. Frozen: never edited to make a score look better. |
| `proposals-<file>.json` | | the model replies from the last `--live` run, so `--cached` works offline and in CI |
| `metrics-<file>.json` | | the numbers from the runs reported in `PROMPT-LOG.md` |

## Format
```json
{ "id": "dev-01", "category": "clear", "projectType": "website", "text": "…",
  "expected": [ { "decisionId": "budget", "status": "confirmed", "polarity": "required", "quoteIncludes": "₹30,000" } ] }
```
* `decisionId` comes from `src/core/checklist/decisions.ts` and must apply to `projectType`.
* `status`: `confirmed` (stated explicitly and precisely), `unclear` (mentioned but not settled), `missing` (not mentioned at all).
* `polarity` (optional): `excluded` when the client said they do **not** want it. Left out when the evidence mixes both (for example "Android only, not iPhone" for platforms).
* `quoteIncludes`: words that must appear in the evidence quote. Required for `confirmed`, never set for `missing`.
* Only decisions the labeller is sure about are listed. Every decision not listed is unconstrained.
* `tests/gold.test.ts` checks the format: ids exist and apply, quotes are in the text and not inside masked noise (chat headers, quoted replies, signatures after `--`, injection sentences), heldout has 5 per category.

## Labelling rules (the product's own definitions)
* Deadline is Confirmed only with a day and a month ("10 Jan", "31 March 2027"). "Before Diwali", "next month", "kal tak", "flexible" are Unclear.
* Budget is Confirmed only with a readable amount. "Around 30-40k", "cheap", "we will discuss", two different amounts are Unclear. A price someone else paid, or a past price, is not the client's budget.
* A limit ("₹25,000 se zyada nahi", "80k, not more") is a requirement with that value, not an exclusion.
* "Abhi fix nahi hai", "ka pata nahi", "abhi socha nahi" contain a negation but mean "not decided yet": Unclear, not excluded.
* A clear self-correction ("3 page… wait no, make it 5 pages") is labelled with the corrected value.
* Two different values without a correction (two budgets, two deadlines) are Unclear.

## Who labelled what
* Messages and first-draft labels were drafted with AI assistance (Claude Code), following the rules above.
* **Status of human review: PENDING.** Nayan Patidar and Pankaj Parmar must each review every heldout label independently, record disagreements below, and resolve them before the heldout run is reported as final. Until then the heldout numbers are provisional.

### Disagreements and how they were resolved
| request / decision | Nayan | Pankaj | resolution |
|---|---|---|---|
| _(none recorded yet)_ | | | |
