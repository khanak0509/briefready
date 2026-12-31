// Compose: turns a settled AnalysisResult into the words the user reads (brief lines, deliverables checklist,
// client questions, and the copy/download formats). Every sentence is either a verified client quote or fixed template
// wording, so there is no model-written prose anywhere in the output. That is "the model proposes, code decides"
// applied to the output side (README: How it works).
// It does not decide anything. Confirmed / Unclear / Missing was already settled by settle() in verify.ts; compose only
// words it. Lines the user fills in are layered on top in App.tsx (finalLines, filledIds), never in here.

import { decisionById, decisionsFor } from './checklist';
import type { AnalysisResult, DecisionResult, Point } from './types';

export const TBC = 'To be confirmed';

export interface BriefLine {
  decisionId: string;
  label: string;
  status: 'confirmed' | 'unclear' | 'missing';
  text: string; // what the line says (the stated value or the client's own words), or "To be confirmed"
  quote: string | null; // the evidence, always the client's words. null only for Missing: nothing was said
  note: string | null; // why it is unclear, or what else was said that is not settled
  pointIds: string[]; // what the highlight / "show in the request" links follow
  // source-linked: a quote backs it. checklist-derived: only the checklist says it matters (Missing lines).
  // The third kind, user-edited, is added by the UI when someone types over a line; it never comes from here.
  provenance: 'source-linked' | 'checklist-derived';
  // Set by the UI when the user typed over a Confirmed line. The words no longer match the quote, so the exports move
  // the line out of "Confirmed (stated in the request)" into "Filled in by you". Found by an outside review (31 Dec).
  edited?: boolean;
}

// Long quotes are cut for display only. The full quote stays on BriefLine.quote and in the Proof view.
const shorten = (s: string, n = 110) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
// Curly quotes around anything that is the client's wording, so it stands out from our template text.
const q = (s: string) => `“${s}”`;

// pointIds come from this same result, so the lookup cannot miss; filter(Boolean) is only a guard.
function pointsOf(r: AnalysisResult, d: DecisionResult): Point[] {
  return d.pointIds.map((id) => r.points.find((p) => p.id === id)!).filter(Boolean);
}
/**
 * Quotes about a decision that is already Confirmed but are not themselves Confirmed. Without this they vanish:
 * "Android first, iPhone later probably" settles platforms, and "iPhone later probably" is left in Review only.
 * Used twice, as a note on the brief line and as a follow-up question. A quote identical to a confirmed one is
 * skipped so the same words are never shown as both settled and unsettled.
 * Found by user tests: tester 1 ("iPhone later probably"), tester 2 (the menu card). Pinned by tests/stress.test.ts,
 * '"Android first" is Confirmed and "iPhone later probably" is shown next to it as not settled'.
 */
function looseQuotes(r: AnalysisResult, d: DecisionResult): string[] {
  const confirmed = r.points.filter((p) => p.decisionId === d.id && p.status === 'confirmed');
  return r.points.filter((p) => p.decisionId === d.id && p.status !== 'confirmed' && !confirmed.some((c) => c.quote === p.quote)).map((p) => p.quote);
}
// For Unclear decisions with no proposed point: the clause the independent cue scan in settle() hit.
function cueQuote(r: AnalysisResult, d: DecisionResult): string | null {
  return d.cue ? shorten(r.source.slice(d.cue.start, d.cue.end).trim()) : null;
}

/**
 * One line per decision that applies to this project type, in checklist order. Nothing is added or dropped, so the
 * brief always shows the whole picture. A Confirmed line always carries a verified quote; Unclear and Missing always
 * say "To be confirmed" and never guess a value.
 */
export function buildBrief(r: AnalysisResult): BriefLine[] {
  const lines: BriefLine[] = [];
  for (const d of r.decisions) {
    const def = decisionById(d.id)!;
    const pts = pointsOf(r, d);
    if (d.status === 'confirmed') {
      const confirmed = pts.filter((p) => p.status === 'confirmed');
      const req = confirmed.filter((p) => p.polarity !== 'excluded');
      const exc = confirmed.filter((p) => p.polarity === 'excluded');
      // One point with a stated value reads best as the value itself ("₹25,000", not "My budget is ₹25,000"). Anything
      // else shows the client's words, so we never merge or rephrase two statements into one invented value.
      const VALUE_ONLY = ['budget', 'deadline', 'page_count', 'revisions'].includes(d.id);
      const base = VALUE_ONLY && req.length === 1 && req[0].value?.raw && req[0].value.type !== 'none' ? req[0].value.raw : req.map((p) => p.quote).join('; ');
      // A decision can be settled by a refusal alone ("online payment nahi chahiye"): then the line is "Not needed".
      // A restriction on look and feel ("Do not use blue", "No animations") is not "look and feel: not needed"; say what it is.
      const text = !req.length && d.id === 'design_style' ? `Only a restriction so far: ${exc.map((p) => q(shorten(p.quote, 60))).join('; ')}` : !req.length ? 'Not needed' : exc.length ? `${base}. Not needed: ${exc.map((p) => q(shorten(p.quote, 60))).join('; ')}` : base;
      const loose = looseQuotes(r, d);
      lines.push({
        decisionId: d.id, label: def.title, status: 'confirmed', text,
        quote: confirmed.map((p) => p.quote).join('; '),
        note: loose.length ? `also mentioned, not settled: ${loose.map((x) => q(shorten(x, 60))).join('; ')}` : null,
        pointIds: confirmed.map((p) => p.id), provenance: 'source-linked',
      });
    } else if (d.status === 'unclear') {
      // The model proposed nothing here, but the cue scan saw a relevant word (e.g. "photos", "logo"): show that clause.
      const quote = pts.length ? pts.map((p) => p.quote).join('; ') : cueQuote(r, d);
      // The first reason is the most specific one verify.ts gave, e.g. "a relative date; ask for the actual date".
      const why = pts.flatMap((p) => p.reasons)[0] ?? 'mentioned, but not specific enough to settle';
      lines.push({
        decisionId: d.id, label: def.title, status: 'unclear', text: TBC, quote,
        note: why, pointIds: d.pointIds, provenance: 'source-linked',
      });
    } else {
      lines.push({
        decisionId: d.id, label: def.title, status: 'missing', text: TBC, quote: null,
        note: 'not mentioned in the request', pointIds: [], provenance: 'checklist-derived',
      });
    }
  }
  return lines;
}

/**
 * Confirmed points that no decision on this project type owns: the model gave no decisionId, or one that does not
 * apply (cms_updates on an app, see samples/gold/PROMPT-LOG.md, dev-09). They are real client statements, and
 * would otherwise be invisible. Rule-found points (source 'rules', vague words) are not statements, so they are left out.
 */
export function otherPoints(r: AnalysisResult): Point[] {
  const ids = new Set(r.decisions.map((d) => d.id));
  return r.points.filter((p) => p.status === 'confirmed' && p.source === 'model' && (!p.decisionId || !ids.has(p.decisionId)));
}

// ---------------------------------------------------------------- checklist
// The deliverables checklist is the "what people forget" list: who supplies what, hosting, logins, store publishing,
// rounds of changes, sign-off (tester 1 liked exactly this). Budget, deadline, audience and payment terms are terms of
// the deal, not deliverables, so they live in the brief and the questions only.
const CHECKLIST_IDS = new Set([
  'deliverable', 'page_count', 'page_names', 'features', 'online_payments', 'content_text', 'media_assets',
  'hosting_domain', 'cms_updates', 'platforms', 'accounts_login', 'backend_data', 'store_publishing',
  'format_specs', 'revisions', 'acceptance', 'design_style',
]);
export interface CheckItem { decisionId: string; text: string; done: boolean }
// A box is ticked only when the client's own words settled it. A filled-in line is ticked by App.tsx (checklistOut),
// not here, because Confirmed must keep meaning "the client said so". Unclear shows "To be confirmed" too: the
// half-answer is in the brief, and a checklist line with a doubt in it would read as done.
export function buildChecklist(lines: BriefLine[]): CheckItem[] {
  return lines.filter((l) => CHECKLIST_IDS.has(l.decisionId)).map((l) => ({
    decisionId: l.decisionId,
    done: l.status === 'confirmed',
    text: l.status === 'confirmed' ? `${l.label}: ${l.text}` : `${l.label}: ${TBC}`,
  }));
}

// ---------------------------------------------------------------- questions
export interface Question {
  decisionId: string;
  title: string;
  text: string;
  options: string[];
  priority: 1 | 2 | 3;
  group: 'first' | 'also' | 'nice'; // priority 1 / 2 / 3: blocks scope, price or deadline / matters / nice to settle
  kind: 'missing' | 'unclear'; // missing: never mentioned. unclear: mentioned but not settled, so we quote it back
  why: string; // one line shown next to the question so the freelancer can explain why they ask
}
const GROUP = { 1: 'first', 2: 'also', 3: 'nice' } as const;

// Per project type wording. The default questions in checklist/decisions.ts are written for a website; two user
// tests showed that is wrong elsewhere (docs/USER-TESTS.md). Only the decisions whose website wording is actually
// wrong are overridden here, everything else reuses the default. `options` falls back to the default when omitted.
//
// App: tester 1 (a yoga booking app) was asked for "text for each page" and "pay on delivery".
// Pinned by tests/stress.test.ts, 'an app is never asked about pages, sites or pay on delivery'.
const APP_WORDING: Record<string, { question: string; unclearQuestion: string; options?: string[] }> = {
  content_text: {
    question: 'Who will write the text and button labels inside the app?',
    unclearQuestion: 'You mentioned “{quote}”. Who will write and supply the final text for the app?',
  },
  online_payments: {
    question: 'Should users be able to pay inside the app (for example for bookings or orders), or not?',
    unclearQuestion: 'You wrote “{quote}”. Should users be able to pay inside the app?',
    options: ['No payments in the app', 'Pay inside the app (cards / UPI)', 'Pay in person or offline'],
  },
};
// Other (design, video, writing): tester 2 (logo plus Instagram reels) got "what must it be able to do? (contact form,
// online ordering, login)" and "I have a logo and colours" offered as an answer to a logo job.
// Pinned by tests/stress.test.ts, 'questions for design, video and writing jobs'.
const OTHER_WORDING: Record<string, { question: string; unclearQuestion: string; options?: string[] }> = {
  features: {
    question: 'What exactly should the finished work include? (for example how many items, sizes, formats, where it will be used)',
    unclearQuestion: 'You mentioned “{quote}”. What exactly should that include?',
  },
  content_text: {
    question: 'Who will write any text, captions or script that goes into the work?',
    unclearQuestion: 'You mentioned “{quote}”. Who will write and supply the final text?',
  },
  design_style: {
    question: 'Do you have a colour scheme, brand style or examples whose look you like?',
    unclearQuestion: 'You wrote “{quote}”. Can you share one or two examples of the look you mean?',
    options: ['I have colours or a brand style', 'Show me options', 'Like this example (please write it)'],
  },
};
// Once the client has said something about these, the missing piece is their exact number, amount or date, not a
// range to pick from. Tester 1 wrote "around 60k" and was offered "Under ₹10,000 ... Above ₹50,000". So an Unclear
// question for these carries no stock options; a Missing one still does ('a missing budget still offers the ranges'
// and 'an unclear deadline does not offer "within 1 week"' in tests/stress.test.ts).
const OWN_VALUE_ONLY = new Set(['budget', 'deadline', 'page_count']);

/**
 * One question per decision that is not cleanly settled, most important first. Question text is a template with
 * the client's own quote dropped in, so each question can be traced to the request. The model never writes one.
 */
export function buildQuestions(r: AnalysisResult): Question[] {
  const out: Question[] = [];
  for (const d of r.decisions) {
    if (d.status === 'confirmed') {
      // A settled decision can still hold an open side remark: "menu card bhi design kar doge kya" next to a settled
      // logo job, "iPhone later probably" next to Android. Nothing else would ever ask about it (tester 2, menu card).
      // Free-text answer, so no options. Pinned by tests/stress.test.ts, 'asks about the menu card the client mentioned
      // next to a settled deliverable'.
      const loose = looseQuotes(r, d);
      if (loose.length) {
        const defC = decisionById(d.id)!;
        out.push({
          decisionId: d.id, title: defC.title, kind: 'unclear', priority: defC.priority, group: GROUP[defC.priority], why: defC.why, options: [],
          text: `You also mentioned ${loose.map((x) => q(shorten(x, 70))).join(' and ')}. Is that part of this job, and what exactly is needed?`,
        });
      }
      continue;
    }
    const base = decisionById(d.id)!;
    // Despite the name, `app` is the override for either non-website type (APP_WORDING or OTHER_WORDING).
    const app = r.projectType === 'app' ? APP_WORDING[d.id] : r.projectType === 'other' ? OTHER_WORDING[d.id] : undefined;
    const def = app ? { ...base, ...app, options: app.options ?? base.options } : base;
    const pts = pointsOf(r, d);
    let text = def.question;
    if (d.status === 'unclear') {
      // "conflicts with" is the reason text markConflicts() in verify.ts writes; change both together.
      // Two budgets or two dates: ask which one is right instead of picking, e.g. "Budget 3k... actually 5k" is left to
      // the client, because telling a correction from a contradiction is Round 3 improvement C.
      const conflict = pts.filter((p) => p.reasons.some((x) => x.startsWith('conflicts with')));
      if (conflict.length >= 2) text = `You gave two different answers: ${q(shorten(conflict[0].quote, 60))} and ${q(shorten(conflict[1].quote, 60))}. Which one is correct?`;
      else {
        const quote = pts.length ? pts[0].quote : cueQuote(r, d) ?? '';
        text = quote ? def.unclearQuestion.replace('{quote}', shorten(quote, 90)) : def.question;
        // The cue scan only found the topic inside a refusal ("I don't need online payments") and nothing was proposed.
        // Asking for details would be wrong, so check whether it really is "not needed".
        if (d.negatedCue && quote) text = `You wrote “${shorten(quote, 90)}”. Just confirming: you do not need this, correct?`;
      }
    }
    // An answer the client already refused is not offered back: "No stock photos please" must not ask "Use stock images?".
    const refused = (opt: string) => /\bstock\b/i.test(opt) && /\b(?:no|not|without|don'?t|avoid)\b[^.\n]{0,25}\bstock\b|\bstock\b[^.\n]{0,20}\b(?:nahi|nhi|mat|not|no)\b/i.test(r.source)
      || /\bai\b/i.test(opt) && /\b(?:no|not|without|don'?t|avoid)\b[^.\n]{0,15}\bai\b/i.test(r.source);
    out.push({
      decisionId: d.id, title: def.title, text, options: (d.status === 'unclear' && OWN_VALUE_ONLY.has(d.id) ? [] : d.status === 'unclear' && d.id === 'design_style' ? def.options.filter((o) => !/logo and colou?rs/i.test(o)) : def.options).filter((o) => !refused(o)), priority: def.priority,
      group: GROUP[def.priority], kind: d.status === 'unclear' ? 'unclear' : 'missing', why: def.why,
    });
  }
  return out.sort((a, b) => a.priority - b.priority);
}

/**
 * Counts only what the checker confirmed. Blockers are the unsettled priority-1 decisions (the ones that stop a
 * quote on scope, price or deadline). App.tsx adds the lines the user filled in on top and recomputes its own
 * blockers from that, so "settled" in the UI can be higher than `settled` here.
 */
export function readiness(r: AnalysisResult) {
  const settled = r.decisions.filter((d) => d.status === 'confirmed').length;
  const total = r.decisions.length;
  const blockers = r.decisions
    .filter((d) => d.status !== 'confirmed')
    .map((d) => decisionById(d.id)!)
    .filter((d) => d.priority === 1)
    .map((d) => d.title);
  return { settled, total, blockers, pct: total ? Math.round((settled / total) * 100) : 0 };
}

/**
 * A line the user typed an answer into (App.tsx passes the edited text in `text`). Such a line is not Confirmed,
 * because Confirmed means "the client's own words say so", but it is answered: the exports must show it, in its own
 * section, and not print "To be confirmed" over what the freelancer wrote. Found by the code-comment pass: the
 * checklist showed the answer but the Markdown and the printout dropped it (tester 2 had filled in "Rounds of changes").
 */
export const isFilledIn = (l: BriefLine) => (l.status !== 'confirmed' || !!l.edited) && l.text.trim() !== '' && l.text.trim() !== TBC;

// ---------------------------------------------------------------- copy formats
// The Markdown brief is the file the freelancer keeps: confirmed lines with their proof, what is still open, the
// checklist and the original request quoted at the end. The "Original request" block is the evidence trail for every
// quote above it.
export function briefMarkdown(r: AnalysisResult, lines: BriefLine[], checklist: CheckItem[]): string {
  const conf = lines.filter((l) => l.status === 'confirmed' && !l.edited);
  const mine = lines.filter(isFilledIn);
  const open = lines.filter((l) => l.status !== 'confirmed' && !isFilledIn(l));
  const others = otherPoints(r);
  const type = { website: 'Website', app: 'Mobile or web app', other: 'Other (design, video, writing…)' }[r.projectType];
  const parts = [
    '# Project brief (draft)',
    '_Built only from what the client wrote. Anything not stated says “To be confirmed”._',
    '', `**Project type:** ${type}`, '', '## Confirmed (stated in the request)',
    ...(conf.length ? conf.map((l) => `- **${l.label}:** ${l.text}${l.quote && l.quote !== l.text ? ` — ${q(shorten(l.quote))}` : ''}${l.note ? ` (${l.note})` : ''}`) : ['- Nothing confirmed yet']),
    ...(others.length ? ['', '## Other stated points', ...others.map((p) => `- ${q(shorten(p.quote))}`)] : []),
    ...(mine.length ? ['', '## Filled in by you (not from the client\'s words)', ...mine.map((l) => `- **${l.label}:** ${l.text.trim()}${l.quote ? ` — the client wrote: ${q(shorten(l.quote))}` : ''}`)] : []),
    '', '## To be confirmed with the client',
    ...(open.length ? open.map((l) => `- **${l.label}:** ${TBC}${l.status === 'unclear' && l.quote ? ` — unclear: ${q(shorten(l.quote))}` : ''}`) : ['- Nothing open']),
    '', '## Deliverables checklist',
    ...checklist.map((c) => `- [${c.done ? 'x' : ' '}] ${c.text}`),
    '', '## Original request', ...r.source.trim().split('\n').map((l) => `> ${l}`),
  ];
  return parts.join('\n');
}

// WhatsApp text has no Markdown on purpose (it would show as stray * and #; pinned by tests/bakery.test.ts, 'produces
// copy-ready text with no markdown for WhatsApp'). It holds at most `cap` questions: a message with 11 questions
// does not get answered, and the UI says "the message holds the 8 most important" (tester 1 counted 11 against 8).
/** How many questions a copied message holds. The UI and the printout use the same number, so what you see is what you send. */
export const MESSAGE_QUESTION_CAP = 8;
export function questionsText(qs: Question[], style: 'whatsapp' | 'email', cap = MESSAGE_QUESTION_CAP): string {
  const list = qs.slice(0, cap);
  const body = list.map((x, i) => {
    const opts = x.options.length ? `\n   ${x.options.map((o, k) => `${String.fromCharCode(97 + k)}) ${o}`).join('   ')}` : '';
    return `${i + 1}. ${x.text}${opts}`;
  }).join('\n\n');
  if (!list.length) return 'Thanks for the details, everything I need is clear. I can start as soon as we confirm the scope.';
  if (style === 'whatsapp')
    return `Hi! Thanks for the details. Before I start, could you help me with a few quick questions?\n\n${body}\n\nOnce I have these I can confirm scope, timeline and price. Thanks!`;
  return `Hello,\n\nThank you for sending the details. So that I understand exactly what you need, could you please answer the following?\n\n${body}\n\nOnce I have your answers I can confirm the scope, timeline and cost.\n\nBest regards`;
}

export { decisionsFor };
