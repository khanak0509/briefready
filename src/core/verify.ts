import { decisionById, decisionsFor } from './checklist';
import { clauseAt, segments } from './clauses';
import { analyzeContext } from './context';
import { anyOverlap, matchSpans, overlaps } from './match';
import { fold, normalize } from './normalize';
import { guessProjectType, maskNoise, resetIds, ruleScan } from './rules';
import { canonical, isRelativeDate, parseDate, parseMoney, parseNumber, satisfies } from './values';
import type {
  AnalysisResult, DecisionResult, Kind, Point, ProofEntry, Proposal, ProjectType, Range, RawItem,
} from './types';

const MAX_ITEMS = 40;
const defaultDecision = (k: Kind) => (k === 'budget' ? 'budget' : k === 'date' ? 'deadline' : null);

export interface AnalyzeOptions { projectType?: ProjectType }

export function analyze(original: string, proposal: Proposal | null, opts: AnalyzeOptions = {}): AnalysisResult {
  resetIds();
  const { masked: source, ignored } = maskNoise(original);
  const norm = normalize(source);
  const segs = segments(source);
  const projectType = opts.projectType ?? proposal?.projectType ?? guessProjectType(source);

  const points: Point[] = [];
  const proof: ProofEntry[] = [];
  const blocked: Range[] = []; // ranges of dropped/rejected items: the cue scan must ignore them

  if (proposal) {
    for (const item of proposal.items.slice(0, MAX_ITEMS)) {
      const { point, entry } = verifyItem(item, source, norm, segs);
      proof.push(entry);
      if (point) points.push(point);
      else {
        const m = matchSpans(norm, item.spans);
        if (m.ok) blocked.push(...m.ranges);
      }
    }
  }

  // rule scan fills in vague wording and labelled fields (and loose numbers when no model ran)
  for (const rp of ruleScan(source, segs, { numbers: !proposal })) {
    const covered = points.some((p) => anyOverlap(p.ranges, rp.ranges));
    const isBlocked = anyOverlap(blocked, rp.ranges);
    if (!covered && !isBlocked) points.push(rp);
  }

  markConflicts(points);
  const decisions = settle(source, projectType, points, blocked);

  const count = (o: string) => proof.filter((p) => p.outcome === o).length;
  const applicable = decisions.length;
  return {
    mode: proposal ? 'full' : 'rules-only',
    projectType, source, points, decisions, proof, ignored,
    stats: {
      proposed: proof.length, passed: count('passed'), corrected: count('corrected'), moved: count('moved'),
      dropped: count('dropped'), rejected: count('rejected'),
      confirmed: decisions.filter((d) => d.status === 'confirmed').length,
      unclear: decisions.filter((d) => d.status === 'unclear').length,
      missing: decisions.filter((d) => d.status === 'missing').length,
      applicable,
    },
  };
}

// ---------------------------------------------------------------- one item
function verifyItem(item: RawItem, source: string, norm: ReturnType<typeof normalize>, segs: Range[]):
  { point?: Point; entry: ProofEntry } {
  const base = {
    itemId: item.id, kind: item.kind, decisionId: item.decisionId ?? defaultDecision(item.kind),
    proposedLabel: item.label, proposedPolarity: item.polarity, spans: item.spans,
  };
  const reject = (reason: string): { entry: ProofEntry } => ({ entry: { ...base, outcome: 'rejected', reason } });

  const m = matchSpans(norm, item.spans);
  if (!m.ok) return reject(m.reason);
  const ranges = m.ranges;

  // A quote that swallows the whole request proves nothing about one point. A single clause is fine even in a
  // short message ("I need a landing page for my coaching class. Budget 8k."), so only quotes that run across
  // several clauses count as too broad.
  const covered = ranges.reduce((n, r) => n + (r.end - r.start), 0);
  const touched = segs.filter((sg) => ranges.some((r) => r.start < sg.end && r.end > sg.start)).length;
  if (touched > 1 && covered / Math.max(1, source.trim().length) > 0.7)
    return reject('the quote covers most of the request, which is too broad to be evidence for one point');

  const ctx = analyzeContext(source, segs, ranges);
  const decisionId = base.decisionId;
  const value = item.value && item.value.raw ? item.value : null;
  const hasNumeric = !!value && ['money', 'date', 'number', 'duration'].includes(value.type);

  // a price or date that belongs to the past or to someone else is not a current requirement
  if (ctx.past && (hasNumeric || item.kind === 'budget' || item.kind === 'date'))
    return { entry: { ...base, outcome: 'dropped', reason: `not a current requirement: it refers to the past or to someone else (“${ctx.past}”)` } };

  let status = item.label;
  let polarity = item.polarity;
  const reasons: string[] = [];
  const readings: string[] = [];
  let outcome: ProofEntry['outcome'] = 'passed';
  let outcomeReason = 'the quote was found and the wording is specific';

  // The model may call "photos humare paas nahi hai" an exclusion. The text says the client lacks them, not that they refuse them.
  if (ctx.lacks && !ctx.negated && polarity === 'excluded') { polarity = 'required'; outcome = 'corrected'; outcomeReason = 'the client says they do not have this yet, which is not the same as not needing it'; }
  if (ctx.negated && !ctx.limit) {
    if (ctx.hedged) { status = 'unclear'; reasons.push('the client seems unsure whether this is needed'); }
    else if (polarity === 'required') {
      polarity = 'excluded'; outcome = 'corrected';
      outcomeReason = 'the quote is negated, so this is recorded as “not needed”';
      if (ctx.negStart !== null && ctx.negStart < ranges[0].start) ranges[0] = { start: ctx.negStart, end: ranges[0].end };
    }
  } else if (polarity === 'excluded') {
    status = 'unclear'; reasons.push('proposed as “not needed”, but no negation was found in the text');
  }

  if (ctx.hedged && status === 'confirmed' && !ctx.negated) { status = 'unclear'; reasons.push('hedged wording'); }
  // "we do not have photos yet": still needed, but the point is who supplies it, so it cannot be settled by this sentence
  if (ctx.lacks && status === 'confirmed' && polarity === 'required' && ['media_assets', 'content_text', 'hosting_domain', 'features', 'backend_data'].includes(decisionId ?? ''))
  { status = 'unclear'; reasons.push(`the client does not have this yet (“${ctx.lacks.trim()}”), so who provides it is still open`); }
  if (ctx.soft && status === 'confirmed') { status = 'unclear'; reasons.push(`optional wording: “${ctx.soft}”`); }

  if (ctx.approx && hasNumeric && status === 'confirmed') { status = 'unclear'; reasons.push(`approximate number: “${ctx.approx}”`); }

  for (const e of ctx.vague) {
    if (e.decisionId === null && hasNumeric) continue; // a quality word does not make a stated amount or date vague
    if (e.decisionId === null || e.decisionId === decisionId) {
      status = 'unclear';
      reasons.push(`vague wording: “${source.slice(ranges[0].start, ranges[ranges.length - 1].end).match(e.re)?.[0] ?? e.id}”`);
      readings.push(...e.readings);
    }
  }

  let canon: string | null = null;
  if (value) {
    const foldedQuote = ` ${fold(source.slice(ranges[0].start, ranges[ranges.length - 1].end))} `;
    if (!foldedQuote.includes(` ${fold(value.raw!)} `) && !ranges.some((r) => fold(source.slice(r.start, r.end)).includes(fold(value.raw!)))) {
      status = 'unclear'; reasons.push('the stated value is not inside the quote');
    } else {
      canon = canonical(value.type, value.raw);
      const bad =
        (value.type === 'money' && !parseMoney(value.raw!)) ||
        (value.type === 'number' && parseNumber(value.raw!) === null) ||
        (value.type === 'date' && !parseDate(value.raw!));
      if (bad) { status = 'unclear'; reasons.push('the value could not be read'); }
      else if (value.type === 'date' && isRelativeDate(value.raw!)) {
        status = 'unclear'; reasons.push('a relative date; ask for the actual date');
      }
    }
  }

  if (item.label === 'unclear' && !reasons.length) {
    const need = decisionById(decisionId)?.requires;
    reasons.push(need === 'date' ? 'no exact date given' : need === 'money' ? 'no exact amount given'
      : need === 'number' ? 'no exact number given' : need === 'list' ? 'the full list was not given'
      : 'not specific enough to settle this');
  }
  if (status === 'unclear' && outcome === 'passed') {
    outcome = item.label === 'confirmed' ? 'moved' : 'passed';
    outcomeReason = reasons.join('; ');
  }

  const quote = ranges.map((r) => source.slice(r.start, r.end).trim()).join(' … ');
  const point: Point = {
    id: `p_${item.id}`, kind: item.kind, polarity, status, decisionId, ranges, quote,
    value: value ? { type: value.type, raw: value.raw, canonical: canon } : null,
    reasons, readings: [...new Set(readings)], source: 'model', provenance: 'source-linked',
  };
  return { point, entry: { ...base, outcome, reason: outcomeReason, pointId: point.id } };
}

// ---------------------------------------------------------------- conflicts
const CONFLICT_DECISIONS = new Set(['budget', 'deadline', 'page_count']);
function markConflicts(points: Point[]) {
  const by = new Map<string, Point[]>();
  for (const p of points) {
    if (p.status !== 'confirmed' || p.polarity !== 'required' || !p.decisionId || !p.value?.canonical) continue;
    if (!CONFLICT_DECISIONS.has(p.decisionId)) continue;
    by.set(p.decisionId, [...(by.get(p.decisionId) ?? []), p]);
  }
  for (const group of by.values()) {
    const distinct = new Set(group.map((p) => p.value!.canonical));
    if (distinct.size > 1) {
      for (const p of group) {
        const other = group.find((q) => q !== p && q.value!.canonical !== p.value!.canonical)!;
        p.status = 'unclear';
        p.reasons.push(`conflicts with another statement: “${other.quote}”`);
      }
    }
  }
}

// ---------------------------------------------------------------- settle
export function settle(source: string, type: ProjectType, points: Point[], blocked: Range[]): DecisionResult[] {
  const out: DecisionResult[] = [];
  const segs = segments(source);
  for (const d of decisionsFor(type)) {
    const mine = points.filter((p) => p.decisionId === d.id);
    const confirmed = mine.filter((p) => p.status === 'confirmed');
    const joined = confirmed.map((p) => p.quote).join(' ');
    const hasExcluded = confirmed.some((p) => p.polarity === 'excluded');
    const conflict = mine.some((p) => p.reasons.some((r) => r.startsWith('conflicts with')));

    if (confirmed.length && (hasExcluded || satisfies(d.requires, joined)))
      { out.push({ id: d.id, status: 'confirmed', pointIds: confirmed.map((p) => p.id) }); continue; }
    if (mine.length) { out.push({ id: d.id, status: 'unclear', pointIds: mine.map((p) => p.id), conflict }); continue; }

    // independent cue scan: something relevant is mentioned but nothing settled it
    const hit = cueHit(source, d.cues, d.minCueHits, blocked, d.id);
    if (hit) {
      const ctx = analyzeContext(source, segs, [hit.match]);
      out.push({ id: d.id, status: 'unclear', pointIds: [], cue: hit.clause, negatedCue: ctx.negated && !ctx.limit && !ctx.hedged });
    }
    else out.push({ id: d.id, status: 'missing', pointIds: [] });
  }
  return out;
}

// "logo" in "I need a logo" or "logo design for my startup" is the thing being ordered, not a question about
// who supplies the logo.
const LOGO_IS_THE_JOB = /\blogo\s+(?:design|designing|making|creation)\b|\b(?:design|create|make|build|need|want|get|redesign)\s+(?:\w+\s+){0,2}logo\b/iu;

function cueHit(source: string, cues: string[], minHits: number, blocked: Range[], decisionId = ''): { match: Range; clause: Range } | undefined {
  const seen = new Set<string>();
  let first: Range | undefined;
  for (const c of cues) {
    const re = new RegExp(c, 'giu');
    let m: RegExpExecArray | null;
    while ((m = re.exec(source))) {
      if (!m[0]) { re.lastIndex++; continue; }
      const r = { start: m.index, end: m.index + m[0].length };
      if (blocked.some((b) => overlaps(b, r))) continue;
      if (decisionId === 'media_assets' && /^logos?$/i.test(m[0]) &&
        LOGO_IS_THE_JOB.test(source.slice(Math.max(0, m.index - 28), m.index + m[0].length + 14))) continue;
      seen.add(m[0].toLowerCase());
      first = first ?? r;
    }
  }
  if (first && seen.size >= minHits) {
    // widen the cue to its clause so the user sees useful context
    return { match: first, clause: snippet(source, clauseAt(segments(source), first.start), first) };
  }
  return undefined;
}

/** Show a short stretch of the clause around the cue, cut at word boundaries, so the quote stays readable. */
function snippet(source: string, clause: Range, match: Range): Range {
  const W = 45;
  let start = Math.max(clause.start, match.start - W);
  let end = Math.min(clause.end, match.end + W);
  if (start > clause.start) { const sp = source.indexOf(' ', start); if (sp !== -1 && sp < match.start) start = sp + 1; }
  if (end < clause.end) { const sp = source.lastIndexOf(' ', end); if (sp > match.end) end = sp; }
  return { start, end };
}
