# BriefReady

Turn a vague client request into a brief where **every line points back to the client's own words, or says “To be confirmed”.**

Built for the CodeOfDuty Hackathon (WeCodeCoders), problem statement *BriefReady*.
Team **kuchnhipta**: Khanak Khandelwal (leader), Pankaj Parmar, Nayan Patidar. IIT Jodhpur.

**Live demo: https://briefready-gilt-nine.vercel.app** · No sign-in. The page opens on a cached sample so a result is visible immediately; press *Paste your own request* to run the real thing.

## What it does
Paste a project request (plain text, an email, a copied WhatsApp chat, Hinglish, Hindi in Devanagari). BriefReady returns:

1. **A review** where every point is **Confirmed**, **Unclear** or **Missing**, each with the exact quote from the original. Click any highlight to trace it both ways.
2. **An editable brief and deliverables checklist**, built only from verified quotes. Everything else says *To be confirmed*. Edited lines are tagged *User-edited*.
3. **Prioritised questions for the client** with answer options, ready to copy as a WhatsApp message or an email.
4. **Copy, download (.md) or print / save as PDF** of the brief. Nothing is ever sent for you.
5. **A Proof view** (“How was this checked?”) showing what the model proposed and what the code corrected, moved, dropped or rejected.

## How it works: the model proposes, code decides
```
paste → mask noise (chat headers, quoted emails, signatures, instructions aimed at an AI)
      → rule scan (vague words, labelled fields)          ← works with no model
      → ONE model call: structured choices + quote fragments, never prose
      → verify: every quote must exist in the text; context checks (negation, past prices,
        soft wording, conflicting values); values must lie inside their quote
      → settle: each checklist decision is Confirmed / Unclear / Missing
      → compose: brief, checklist, questions from verified quotes + fixed wording
```
* The model **cannot** write anything the user reads. Brief, checklist and question text are built from templates.
* A proposal whose quote is not in the request is **rejected**. A price that belongs to someone else or the past is **dropped**. A negated need becomes an explicit **exclusion**. Vague, hedged or approximate wording becomes **Unclear**.
* Quotes are matched exactly (after ignoring case, quote marks, dashes and spacing). **No fuzzy matching**, so a paraphrase can never pass as evidence.
* “Missing” comes from written decision checklists per project type (`src/core/checklist/decisions.ts`), not from the model.
* If the model is down or slow, **rules-only mode** still works and says so on screen.
* What code cannot guarantee: a real quote can still carry a wrong label. The context checks reduce this; click-to-highlight and the Proof view make it cheap to spot; the user has the final say.

## How well does it work? (measured, not claimed)
Two sets of labelled client messages are in `samples/gold/` (15 for tuning, 25 held out and run once). Every request has the answer a careful freelancer would expect. The model is `gpt-5.4-mini`.

| | requests / decisions | status accuracy | Confirmed precision | Confirmed points that are real client words | wrong “Confirmed” |
|---|---|---|---|---|---|
| rules only, no model (dev) | 15 / 78 | 35.9% | – | – | 0 |
| dev set, final prompt | 15 / 78 | 96–97% | 100% | 100% (57 of 57) | 0 |
| held out, first and only live run | 25 / 130 | 93.8% | 94.0% | 100% (93 of 93) | 4 |
| held out, same model replies re-scored after fixing 4 checker bugs that run exposed | 25 / 130 | 94.6% | 95.2% | 100% (94 of 94) | 3 |

* The model output is not the same every time (the same prompt scored 94.9% and 96.2%), so one decision (1.3 points) is inside the noise. `samples/gold/PROMPT-LOG.md` lists every prompt change, including the one that made things worse and was reverted.
* Median model time about 2.0 s (p95 about 3–4 s); about 2,100 input and 230 output tokens per request.
* The 94.6% row is **not** a clean held-out result: the checker was fixed after that run. The first row of the held-out figures is the clean one.
* The expected answers were drafted with AI assistance and are being reviewed by two teammates (`samples/gold/README.md`). Until then the numbers are provisional.
* Reproduce: `npx tsx scripts/eval.ts --cached samples/gold/heldout.json` (offline, from the saved model replies) or `--live` (needs an API key).

**Known limits** (also what Round 3 is for): a client correcting themselves (“Budget 3k… actually 5k”) is flagged as a conflict and left Unclear, it is not resolved; the reader is built for English, Hinglish and basic Devanagari Hindi, not other languages; we measured one model, not several; the first request after a cold start can take a few seconds longer.

## Run it
```bash
npm install
npm test            # 400+ unit, sample, gold-set and UI tests
npm run typecheck && npm run build
npm run dev         # UI on http://localhost:5173 (cached samples + rules-only; no model without the API)
npx tsx scripts/probe.ts "need a 5 page site for my cafe"    # one request through the real model and the checker
npx tsx scripts/eval.ts --cached samples/gold/dev.json         # score the checker on the gold set, offline
```
To use the model locally run the serverless function with `vercel dev` and set `OPENAI_API_KEY` and `OPENAI_MODEL` (see `.env.example`).

## Stack
React 19 + TypeScript (Vite) · Tailwind CSS v4 · a shared pure-TypeScript core (browser, server and tests run the same code) · zod · cmdk, sonner, lucide-react · Vercel serverless function · Vitest + Testing Library · GitHub Actions.
Model: `gpt-5.4-mini` through the standard `chat/completions` endpoint (chosen with `scripts/bench-models.ts`, see `docs/MODEL-BENCHMARK.md`). Another OpenAI-compatible provider can be added with environment variables and is used as an automatic fallback.
Server safeguards: origin check, 6,000-character limit, in-memory cache, a daily call cap, a 20 s model budget with parameter fallbacks, `GET /api/health` (provider names only, never keys).

## Privacy
No accounts, no database, no storage of request text on our side. The text is sent to the model provider unless “Keep in my browser” is ticked (rules-only). Hosting and model providers may keep standard technical logs under their own terms.

## Disclosure (hackathon rules 6 and 7)
* **AI assistance:** this project was developed with AI coding assistance (Claude Code by Anthropic) under the team's direction and review. The Round 1 plan was also drafted with AI assistance. The gold-set messages and first-draft labels were drafted with AI assistance too.
* **Libraries:** React, Vite, TypeScript, Tailwind CSS, zod, cmdk, sonner, lucide-react, clsx, tailwind-merge, Inter (font), Vitest, Testing Library, jsdom, tsx, oxlint. (The live-site check scripts in `scripts/qa/` also use puppeteer-core and axe-core, installed on demand and not project dependencies.)
* **External services:** OpenAI API (model inference); Vercel hosting. The code can also use a second OpenAI-compatible provider (Adaption) as a fallback; it is not enabled in the deployed app.
* **Templates:** the Vite `react-ts` starter was used as the project skeleton. The layout follows a UI kit the team leader prepared earlier for a different project (design tokens only, no code reused).
* **Cached samples** (`src/samples.ts`) are labelled “cached sample” in the UI. Six are hand-written model-style outputs; “Hindi (Devanagari)” and “Hidden instruction” are replies recorded from the real model.
* Development happened inside the official Round 2 build window (see the commit history).

## Team contributions
See [`CONTRIBUTIONS.md`](CONTRIBUTIONS.md).

## What comes next (Round 3)
1. **Evidence-linked clarification loop**: paste the client's reply and see which open points it settles, with the new words quoted next to the old ones.
2. **Public reliability benchmark**: this repository's gold sets, run against a plain single-prompt baseline, published with the misses.
3. **Context-aware validation**: tell a correction (“actually make it 5k”) from a contradiction, and handle negation scope and who said what more completely.

## Repository layout
```
src/core/     verification engine (normalise, match, context, values, rules, settle, compose, decision checklists)
src/server/   prompt, provider adapter
api/          serverless endpoints (analyze, health)
src/ui/       React components
scripts/      probe.ts (one request), eval.ts (gold-set scoring)
samples/gold/ labelled test requests, saved model replies, metrics, prompt log
tests/        Vitest suites
```
