# BriefReady

Turn a vague client request into a brief where **every line points back to the client's own words, or says “To be confirmed”.**

Built for the CodeOfDuty Hackathon (WeCodeCoders), problem statement *BriefReady*.
Team **kuchnhipta**: Khanak Khandelwal (leader), Pankaj Parmar, Nayan Patidar. IIT Jodhpur.

**Live demo:** _(added after deployment)_ · No sign-in. The page opens on a cached sample so you can see a result immediately.

## What it does
Paste a project request (plain text, an email, a copied WhatsApp chat). BriefReady returns:

1. **A review** where every point is **Confirmed**, **Unclear** or **Missing**, each with the exact quote from the original (click any highlight to trace it both ways).
2. **An editable brief and deliverables checklist**, built only from verified quotes. Everything else says *To be confirmed*. Edited lines are tagged *User-edited*.
3. **Prioritised questions for the client** with answer options, ready to copy as a WhatsApp message, an email, or Markdown.
4. **A Proof view** (“How was this checked?”) showing what the model proposed and what the code corrected, moved, dropped or rejected.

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
* The model **cannot** write anything the user reads. Brief, checklist and question text are template-built.
* A proposal whose quote is not in the request is **rejected**. A price that belongs to someone else or the past is **dropped**. A negated need becomes an explicit **exclusion**. Vague or hedged wording becomes **Unclear** with static readings.
* “Missing” comes from written decision checklists per project type (`src/core/checklist/decisions.json`), not from the model.
* If the model is down or slow, the **rules-only mode** still works and says so.
* What code cannot guarantee: a real quote can still carry a wrong label. The context checks reduce this; click-to-highlight and the Proof view make it cheap to spot; the user has the final say.

## Run it
```bash
npm install
npm test            # unit + sample tests
npm run dev         # UI on http://localhost:5173 (cached samples + rules-only; no model without the API)
```
To use the model locally run the serverless function with `vercel dev` and set `OPENAI_API_KEY` and `OPENAI_MODEL` (see `.env.example`).

## Stack
React + TypeScript (Vite) · a shared pure-TypeScript core (browser, server and tests use the same code) · zod · Vercel serverless function · Vitest · GitHub Actions.
Model: an OpenAI model through the standard `chat/completions` endpoint. Any other OpenAI-compatible provider can be added with env vars and is used as an automatic fallback.

## Privacy
No accounts, no database, no storage of request text on our side. The text is sent to the model provider unless “Keep in my browser” is ticked (rules-only). Hosting and model providers may keep standard technical logs under their own terms.

## Disclosure (hackathon rule 6 and 7)
* **AI assistance:** this project was developed with AI coding assistance (Claude Code by Anthropic) under the team's direction and review. The Round 1 plan was also drafted with AI assistance.
* **Libraries:** React, Vite, TypeScript, zod, Vitest, tsx.
* **External services:** OpenAI API (model inference); Vercel hosting.
* **Templates:** the Vite `react-ts` starter was used as the project skeleton. No other templates or pre-existing code.
* **Cached samples** (`src/samples.ts`) are hand-written model-style outputs, labelled “cached sample” in the UI.
* Development happened inside the official Round 2 build window (see commit history).

## Team contributions
See `CONTRIBUTIONS.md`.

## Repository layout
```
src/core/     verification engine (normalise, match, context, values, rules, settle, compose)
src/server/   prompt, schema cleaning, provider adapter
api/          serverless endpoint
src/ui/       React components
tests/        Vitest suites (matcher, context, values, samples, schema)
```
