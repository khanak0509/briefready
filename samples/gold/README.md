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
| ho-neg-05 / features | Label says `required`, but the message also says "login system nahi chahiye". On a website login has no decision of its own (app only), so that refusal lands in `features` too: the evidence goes both ways, and the rule above says to leave polarity out. **Remove `polarity`.** (No effect on the score.) | _(review pending)_ | **Open.** To be applied openly once both reviews are in, with the before/after score in `PROMPT-LOG.md`. |
| ho-neg-04 / features, design_style | The model filed "No animations please" under `features` as not needed, which makes `features` mixed (one of the 3 polarity errors). Add `design_style: confirmed, excluded, "No animations"` (animations are about look and feel) and keep `features: required`. Removing the polarity instead would stop the test catching the contact-form double-negative bug. | _(review pending)_ | **Open.** Same. |
| ho-vague-04 (deliverable, page_count), ho-hing-04 (media_assets) | Not wrong, just unlabelled: deliverable confirmed ("redo my website"), page_count unclear ("Same pages as before"), media_assets confirmed ("Purana logo bhej dunga"). | _(review pending)_ | **Not adding.** Adding labels after reading the results looks like tuning to the answers. Left unlabelled. |
| ho-hing-04 design_style, ho-vague-01, ho-inj-03 budget | Borderline but agrees with the labels ("Colors same rakhna" is exact but "modern" still needs a question; "cheaper" is unclear either way; the friend's ₹8000 is someone else's price). | _(review pending)_ | Agreed, no change. |
| all other labels | Match the rules. | _(review pending)_ | |

Nayan's review: 31 Dec 2026, done independently, nothing was pushed or edited. Pankaj's review is still outstanding; until it is recorded the held-out figures stay provisional.
