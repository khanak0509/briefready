# Gold test sets

Client messages with the result a careful freelancer would expect, used to measure the model + verifier.

| file | requests | used for |
|---|---|---|
| `dev.json` | 15 | tuning the prompt and finding checker bugs. Fine to look at as often as needed. |
| `heldout.json` | 25 (5 × clear, vague, negation, hinglish, injection/difficult) | measured **once**, at the end. Frozen: never edited to raise a score. (Two labels were corrected after the review, with both reviewers agreeing; one correction lowered the score and the other left it unchanged. See below.) |
| `fresh.json` | 25 (5 per category) | written after the held-out set had been inspected, measured **once** on 31 Dec (see `PROMPT-LOG.md`, last section). Labels AI-drafted, then reviewed blind by Nayan and Pankaj (31 Dec); five labels changed, see `PROMPT-LOG.md`. `fresh-run1.txt` is the saved output of that run. |
| `proposals-<file>.json` | | the model replies from the last `--live` run, so `--cached` works offline and in CI |
| `metrics-<file>.json` | | the numbers from the runs reported in `PROMPT-LOG.md`: historical snapshots, not the current score (replay with `scripts/eval.ts --cached`) |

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
* **Status of human review: DONE (30 Dec 2026).** Nayan Patidar and Pankaj Parmar each reviewed every heldout label independently; the disagreements and what was done about each are below. One label (ho-clear-02 / store_publishing) is still contested, so the figures stay marked as provisional.

### Disagreements and how they were resolved
Both reviews were done on 30 Dec 2026, independently, before either reviewer saw the other's notes. Pankaj: 127 of 130 labels
match. Nayan: all match except the points below. Changes to `heldout.json` were made only where both reviewers agree, and the
effect on the score is recorded in `PROMPT-LOG.md`.

| request / decision | Nayan | Pankaj | resolution |
|---|---|---|---|
| ho-neg-05 / features | Label says `required`, but the message also says "login system nahi chahiye". On a website login has no decision of its own (app only), so that refusal lands in `features` too: the evidence goes both ways. Remove `polarity`. | Agrees: login is refused and the chat button is required, so the evidence is mixed. Remove `polarity`. | **Changed** (both agree): `polarity` removed. No effect on the score. |
| ho-neg-04 / design_style | The model filed "No animations please" under `features`, which makes `features` mixed. Add `design_style: confirmed, excluded, "No animations"`, keep `features: required`. | Agrees: "No animations" belongs to design_style and `features` stays `required`. | **Added** (both agree). The model files it under features, so this label now counts as a miss: held-out accuracy 94.6% → 93.9% (131 labelled decisions). |
| ho-clear-02 / store_publishing | Label is right. | Should be `unclear`: "It must be live on the App Store" says it gets published, not who publishes it or under whose account, which is what the decision asks. | **Kept, open.** The reviewers disagree. The product treats this decision as settled when the client explicitly requires store publishing, and asks the account question only when the mention is vague. If the label were changed to `unclear`, the product would miss it. |
| ho-vague-01 and ho-vague-03 / deliverable | Agrees with the labels. | Weak: "a site like amazon" and "a video for my YouTube channel" do not say what is sold or what kind of video. But other short deliverables are confirmed too, so keeping them is consistent. | **Kept** (the reviewer withdrew it). |
| ho-vague-04 (deliverable, page_count), ho-hing-04 (media_assets) | Not wrong, only unlabelled. | – | **Not added.** Adding labels after reading the results looks like tuning to the answers. |
| ho-hing-04 design_style, ho-vague-01 "cheaper", ho-inj-03 budget | Borderline, but agrees. | Borderline, but agrees. | Agreed, no change. |
| all other labels | Match the rules. | Match the rules. | – |
