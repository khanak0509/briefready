// Everything here is built from verified quotes plus fixed template wording.
// There is no model-written text in the brief, the checklist or the questions.

import { decisionById, decisionsFor } from './checklist';
import type { AnalysisResult, DecisionResult, Point } from './types';

export const TBC = 'To be confirmed';

export interface BriefLine {
  decisionId: string;
  label: string;
  status: 'confirmed' | 'unclear' | 'missing';
  text: string; // what the line says (verbatim value or quote), or "To be confirmed"
  quote: string | null;
  note: string | null; // e.g. why it is unclear
  pointIds: string[];
  provenance: 'source-linked' | 'checklist-derived';
}

const shorten = (s: string, n = 110) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const q = (s: string) => `“${s}”`;

function pointsOf(r: AnalysisResult, d: DecisionResult): Point[] {
  return d.pointIds.map((id) => r.points.find((p) => p.id === id)!).filter(Boolean);
}
function cueQuote(r: AnalysisResult, d: DecisionResult): string | null {
  return d.cue ? shorten(r.source.slice(d.cue.start, d.cue.end).trim()) : null;
}

export function buildBrief(r: AnalysisResult): BriefLine[] {
  const lines: BriefLine[] = [];
  for (const d of r.decisions) {
    const def = decisionById(d.id)!;
    const pts = pointsOf(r, d);
    if (d.status === 'confirmed') {
      const confirmed = pts.filter((p) => p.status === 'confirmed');
      const req = confirmed.filter((p) => p.polarity !== 'excluded');
      const exc = confirmed.filter((p) => p.polarity === 'excluded');
      const base = req.length === 1 && req[0].value?.raw && req[0].value.type !== 'none' ? req[0].value.raw : req.map((p) => p.quote).join('; ');
      const text = !req.length ? 'Not needed' : exc.length ? `${base}. Not needed: ${exc.map((p) => q(shorten(p.quote, 60))).join('; ')}` : base;
      // other things the client said about the same decision that are not settled ("iPhone later probably")
      const loose = r.points.filter((p) => p.decisionId === d.id && p.status !== 'confirmed' && !confirmed.some((c) => c.quote === p.quote));
      lines.push({
        decisionId: d.id, label: def.title, status: 'confirmed', text,
        quote: confirmed.map((p) => p.quote).join('; '),
        note: loose.length ? `also mentioned, not settled: ${loose.map((p) => q(shorten(p.quote, 60))).join('; ')}` : null,
        pointIds: confirmed.map((p) => p.id), provenance: 'source-linked',
      });
    } else if (d.status === 'unclear') {
      const quote = pts.length ? pts.map((p) => p.quote).join('; ') : cueQuote(r, d);
      const why = pts.flatMap((p) => p.reasons)[0] ?? 'mentioned, but not specific enough to settle';
      lines.push({
        decisionId: d.id, label: def.title, status: 'unclear', text: TBC, quote,
        note: d.conflict ? why : why, pointIds: d.pointIds, provenance: 'source-linked',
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

/** Confirmed points that do not belong to any decision for this project type. */
export function otherPoints(r: AnalysisResult): Point[] {
  const ids = new Set(r.decisions.map((d) => d.id));
  return r.points.filter((p) => p.status === 'confirmed' && p.source === 'model' && (!p.decisionId || !ids.has(p.decisionId)));
}

// ---------------------------------------------------------------- checklist
const CHECKLIST_IDS = new Set([
  'deliverable', 'page_count', 'page_names', 'features', 'online_payments', 'content_text', 'media_assets',
  'hosting_domain', 'cms_updates', 'platforms', 'accounts_login', 'backend_data', 'store_publishing',
  'format_specs', 'revisions', 'acceptance', 'design_style',
]);
export interface CheckItem { decisionId: string; text: string; done: boolean }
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
  group: 'first' | 'also' | 'nice';
  kind: 'missing' | 'unclear';
  why: string;
}
const GROUP = { 1: 'first', 2: 'also', 3: 'nice' } as const;

// Questions that say "page" or "site" are wrong for an app, and a stock list of answers is wrong once the client has
// given a number or a date of their own: it is the exact value that is missing, not a range to pick from.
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
const OWN_VALUE_ONLY = new Set(['budget', 'deadline', 'page_count']);

export function buildQuestions(r: AnalysisResult): Question[] {
  const out: Question[] = [];
  for (const d of r.decisions) {
    if (d.status === 'confirmed') continue;
    const base = decisionById(d.id)!;
    const app = r.projectType === 'app' ? APP_WORDING[d.id] : undefined;
    const def = app ? { ...base, ...app, options: app.options ?? base.options } : base;
    const pts = pointsOf(r, d);
    let text = def.question;
    if (d.status === 'unclear') {
      const conflict = pts.filter((p) => p.reasons.some((x) => x.startsWith('conflicts with')));
      if (conflict.length >= 2) text = `You gave two different answers: ${q(shorten(conflict[0].quote, 60))} and ${q(shorten(conflict[1].quote, 60))}. Which one is correct?`;
      else {
        const quote = pts.length ? pts[0].quote : cueQuote(r, d) ?? '';
        text = quote ? def.unclearQuestion.replace('{quote}', shorten(quote, 90)) : def.question;
        if (d.negatedCue && quote) text = `You wrote “${shorten(quote, 90)}”. Just confirming: you do not need this, correct?`;
      }
    }
    out.push({
      decisionId: d.id, title: def.title, text, options: d.status === 'unclear' && OWN_VALUE_ONLY.has(d.id) ? [] : def.options, priority: def.priority,
      group: GROUP[def.priority], kind: d.status === 'unclear' ? 'unclear' : 'missing', why: def.why,
    });
  }
  return out.sort((a, b) => a.priority - b.priority);
}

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

// ---------------------------------------------------------------- copy formats
export function briefMarkdown(r: AnalysisResult, lines: BriefLine[], checklist: CheckItem[]): string {
  const conf = lines.filter((l) => l.status === 'confirmed');
  const open = lines.filter((l) => l.status !== 'confirmed');
  const others = otherPoints(r);
  const type = { website: 'Website', app: 'Mobile or web app', other: 'Other (design, video, writing…)' }[r.projectType];
  const parts = [
    '# Project brief (draft)',
    '_Built only from what the client wrote. Anything not stated says “To be confirmed”._',
    '', `**Project type:** ${type}`, '', '## Confirmed (stated in the request)',
    ...(conf.length ? conf.map((l) => `- **${l.label}:** ${l.text}${l.quote && l.quote !== l.text ? ` — ${q(shorten(l.quote))}` : ''}${l.note ? ` (${l.note})` : ''}`) : ['- Nothing confirmed yet']),
    ...(others.length ? ['', '## Other stated points', ...others.map((p) => `- ${q(shorten(p.quote))}`)] : []),
    '', '## To be confirmed with the client',
    ...(open.length ? open.map((l) => `- **${l.label}:** ${TBC}${l.status === 'unclear' && l.quote ? ` — unclear: ${q(shorten(l.quote))}` : ''}`) : ['- Nothing open']),
    '', '## Deliverables checklist',
    ...checklist.map((c) => `- [${c.done ? 'x' : ' '}] ${c.text}`),
    '', '## Original request', ...r.source.trim().split('\n').map((l) => `> ${l}`),
  ];
  return parts.join('\n');
}

export function questionsText(qs: Question[], style: 'whatsapp' | 'email', cap = 8): string {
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
