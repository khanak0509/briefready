// The checker: "the model proposes, code decides". analyze() takes the request and the model's Proposal (or null) and
// returns every point with its quote, a Proof entry per proposed item, and a status for each checklist decision.
// Nothing here writes text the user reads. It can only demote or correct what the model said; it never promotes
// an item to Confirmed, and it never accepts a quote that is not in the request.
// Called by the UI (src/App.tsx), scripts/eval.ts and scripts/probe.ts; the same code runs in the browser and in tests.
// Word lists: lexicon.ts. Clause reach: context.ts. Quote search: match.ts. Values: values.ts. Questions: compose.ts.
import { cutsNumber, valueMatchesQuote } from './boundary';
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

// Ceiling on model items that are checked; the rest are ignored without a trace. schema.ts already cuts a real reply
// to 30 (rule 11 of the prompt), so 40 only matters for a proposal that did not come through coerceProposal.
const MAX_ITEMS = 40;
// A budget or date item with no decisionId would otherwise settle nothing. Other kinds with null stay decision-less:
// they show up in Review but cannot make a decision Confirmed.
const defaultDecision = (k: Kind) => (k === 'budget' ? 'budget' : k === 'date' ? 'deadline' : null);

export interface AnalyzeOptions { projectType?: ProjectType }

/**
 * Order matters: mask noise, check each proposed item (verifyItem), add what the rule scan finds that the model did
 * not cover, flag conflicting values, then settle every checklist decision for the project type.
 * `proposal` null means rules-only mode: no model ran, only the rule scan (rules.ts) contributes points.
 * Every proposed item gets exactly one ProofEntry, so the Proof drawer can show what happened to all of them.
 */
export function analyze(original: string, proposal: Proposal | null, opts: AnalyzeOptions = {}): AnalysisResult {
  resetIds();
  const { masked: source, ignored } = maskNoise(original);
  const norm = normalize(source);
  const segs = segments(source);
  const projectType = opts.projectType ?? proposal?.projectType ?? guessProjectType(source);

  const points: Point[] = [];
  const proof: ProofEntry[] = [];
  // Ranges of items that were dropped or rejected. The rule scan and the cue scan must ignore them, or the "₹40,000"
  // we dropped as "my last developer charged" would come straight back as a vague word or a cue. A quote rejected as
  // too broad lands here too, and it covers most of the request, so it switches those two scans off for that text.
  const blocked: Range[] = [];

  if (proposal) {
    for (const item of proposal.items.slice(0, MAX_ITEMS)) {
      const { point, entry } = verifyItem(item, source, norm, segs);
      proof.push(entry);
      // The model sometimes lists the same words twice ("budget 15k se 20k ke beech" as two budget items). One statement
      // is one card: skip a point whose decision, status, direction and exact words are already there.
      const twin = point && points.find((q) => q.decisionId === point.decisionId && q.status === point.status && q.polarity === point.polarity
        && q.ranges.length === point.ranges.length && q.ranges.every((a, i) => a.start === point.ranges[i].start && a.end === point.ranges[i].end));
      if (point) { if (!twin) points.push(point); }
      else {
        const m = matchSpans(norm, item.spans);
        if (m.ok) blocked.push(...m.ranges);
      }
    }
  }

  // The rule scan fills in vague wording and labelled fields (and loose numbers when no model ran). A model point on
  // the same words wins, so nothing is shown twice, and the rule scan never undoes a drop or a rejection.
  for (const rp of ruleScan(source, segs, { numbers: !proposal })) {
    const covered = points.some((p) => anyOverlap(p.ranges, rp.ranges));
    const isBlocked = anyOverlap(blocked, rp.ranges);
    if (!covered && !isBlocked) points.push(rp);
  }

  markConflicts(points, source);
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
/**
 * The checks, in the order they run. Each one can only make an item weaker or more honest, never stronger:
 *  1. the quote must exist in the request (match.ts)            -> rejected
 *  2. it must not swallow most of the request                   -> rejected
 *  3. a price/date of the past or of someone else                -> dropped
 *  4. polarity: "we don't have it" is not a refusal; a real "no" becomes excluded; a refusal with no "no" is Unclear
 *  5. doubt, optional wording, "about", vague words, "we don't have it yet" -> Confirmed becomes Unclear (moved)
 *  6. the stated value must lie inside the quote and be readable    -> otherwise Unclear
 * The outcome and reason recorded here are what the Proof drawer shows. Pinned in tests/bakery.test.ts (the flagship
 * case: a corrected, a dropped and a rejected item), tests/edge.test.ts and tests/stress.test.ts.
 */
const PAYMENT_WORDS_RE = /\b(?:pay|paying|paid|payments?|checkout|cart|orders?|ordering|upi|razorpay|stripe|paytm|cards?|billing|invoices?|fees?|subscriptions?|purchas\w*|buy\w*|sell\w*|prices?|cod|cash on delivery)\b|पेमेंट|भुगतान|ऑर्डर/iu;
const EVENT_RE = /\b(?:khul(?:e|ega|egi|ne|ti|ta)?|open(?:s|ed|ing)?|inaugurat\w*|launch(?:es|ed|ing)?|shuru|start(?:s|ed|ing)?|wedding|marriage|shaadi|party|event|function|festival|fest|ceremony|concert|conference|exhibition|birthday|anniversary|reception)\b/iu;
const DEADLINE_MARK_RE = /\b(?:by|before|till|until|tak|pehle|deadline|due|ready|deliver\w*|chahiye|chahie|needed?|latest|complete[d]?|finish\w*|submit\w*|send)\b/iu;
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
  // several clauses count as too broad. The first version rejected on the 70% alone and lost the deliverable of
  // exactly that message (samples/gold/PROMPT-LOG.md, "Remaining misses", dev-10).
  // Pinned by tests/edge.test.ts, 'a quote that covers the whole multi-sentence request is rejected as too broad' and
  // 'a whole-message quote is fine when the request is a single requirement'.
  const covered = ranges.reduce((n, r) => n + (r.end - r.start), 0);
  const touched = segs.filter((sg) => ranges.some((r) => r.start < sg.end && r.end > sg.start)).length;
  if (touched > 1 && covered / Math.max(1, source.trim().length) > 0.7)
    return reject('the quote covers most of the request, which is too broad to be evidence for one point');

  if (cutsNumber(source, ranges)) return reject('the quote starts or stops inside a number, so it would show a different amount from the one the client wrote');
  const ctx = analyzeContext(source, segs, ranges);
  const decisionId = base.decisionId;
  let value = item.value && item.value.raw ? item.value : null;
  // The decision says what kind of value it holds: a budget is money, a deadline a date, a page count a number. A model
  // that types a budget as "list" or "duration" used to skip the amount checks (outside review, 31 Dec).
  const EXPECTED_TYPE: Record<string, 'money' | 'date' | 'number'> = { budget: 'money', deadline: 'date', page_count: 'number', revisions: 'number' };
  const expectedType = EXPECTED_TYPE[base.decisionId ?? ''];
  if (value && expectedType && value.type !== expectedType) value = { ...value, type: expectedType };
  // "Has a number" comes from the quote too: a model that leaves the value empty (or calls "10k nahi 12k hai" an exclusion)
  // must not get a plain amount, date or page count past the checks below. Found by an outside review (31 Dec), pinned by
  // tests/review.test.ts.
  // Written-out numbers count as numbers too ("around one lakh", "ek lakh nahi do lakh hai").
  const NUMWORD_RE = /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|fifty|hundred|thousand|lakhs?|lacs?|crores?|hazaa?r|ek|do|teen|char|paanch|panch|chhe|saat|aath|nau|das|dus|sau)\b/i;
  const quoteText = source.slice(ranges[0].start, ranges[ranges.length - 1].end);
  const numericDecision = ['budget', 'deadline', 'page_count', 'revisions'].includes(decisionId ?? '') || item.kind === 'budget' || item.kind === 'date';
  const hasNumeric = (!!value && ['money', 'date', 'number', 'duration'].includes(value.type)) || (numericDecision && (/[\d०-९]/.test(quoteText) || NUMWORD_RE.test(quoteText)));

  // A price or date that belongs to the past or to someone else is not a current requirement: "my last developer
  // charged ₹40,000". Dropped, not Unclear, so it is never asked about or shown as the budget (tests/bakery.test.ts,
  // 'drops the past price from another developer'). Only numbers and budget/date items: a past feature is not a price.
  if (ctx.past && (hasNumeric || item.kind === 'budget' || item.kind === 'date'))
    return { entry: { ...base, outcome: 'dropped', reason: `not a current requirement: it refers to the past or to someone else (“${ctx.past}”)` } };

  let status = item.label;
  let polarity = item.polarity;
  const reasons: string[] = [];
  const readings: string[] = [];
  let outcome: ProofEntry['outcome'] = 'passed';
  let outcomeReason = 'the quote was found and the wording is specific';

  // The model may call "photos humare paas nahi hai" an exclusion. The text says the client lacks them, not that they
  // refuse them. Tester 2 saw this ticked as "Not needed" with a "quote verified" badge, the worst bug of the user
  // tests (docs/USER-TESTS.md). Pinned by tests/stress.test.ts, 'Hinglish "nahi hai" says something is not there, it
  // does not refuse it'. A real refusal ("photos nahi chahiye") has ctx.negated and skips this line.
  if (ctx.lacks && !ctx.negated && polarity === 'excluded') { polarity = 'required'; outcome = 'corrected'; outcomeReason = 'the client says they do not have this yet, which is not the same as not needing it'; }
  // Negation. Three outcomes: doubted ("not sure we need a blog") is Unclear, never excluded; a plain "no blog" turns
  // a required item into an exclusion and widens the quote to include the "no", so the client's refusal is what the
  // user sees (tests/context.test.ts, '"no blog but a contact form": one excluded, one required, and the quote shows
  // the "no"'); and an item the model called excluded when the text has no negation is Unclear, because that "no" is
  // not in the words.
  if (ctx.negated && !ctx.limit) {
    if (ctx.hedged) { status = 'unclear'; reasons.push('the client seems unsure whether this is needed'); }
    // A stated amount, date or number is never turned into "not needed": "budget 10k nahi 12k hai" / "my budget is not 10k,
    // it is 12k" contrasts two values, and calling that an exclusion would show a quote-verified "Not needed" next to a
    // real budget (Pankaj's break-it test). Which value is meant is a question for the client; resolving it is Round 3 C.
    else if (hasNumeric && (polarity === 'required' || numericDecision)) {
      // Whatever the model proposed ("excluded" included), a stated number is never turned into "not needed".
      polarity = 'required';
      status = 'unclear';
      reasons.push(decisionId === 'budget' ? 'the client contrasts two values (“not 10k, 12k”): ask which one is meant'
        : decisionId === 'deadline' ? 'a negation sits next to this date: ask which date is meant'
        : 'a negation sits next to this number: ask what is meant');
    }
    else if (polarity === 'required') {
      polarity = 'excluded'; outcome = 'corrected';
      outcomeReason = 'the quote is negated, so this is recorded as “not needed”';
      if (ctx.negStart !== null && ctx.negStart < ranges[0].start) ranges[0] = { start: ctx.negStart, end: ranges[0].end };
    }
  } else if (polarity === 'excluded') {
    status = 'unclear'; polarity = 'required'; // no refusal in the words, so it is not shown as one
    reasons.push('proposed as “not needed”, but no negation was found in the text');
  }

  // Confirmed needs a clear statement. Doubt, a wish ("nice to have") and an approximate number all go to Unclear and
  // say why in `reasons`; the user then sees the client's words and the question, not a guess.
  if (ctx.hedged && status === 'confirmed' && !ctx.negated) { status = 'unclear'; reasons.push('hedged wording'); }
  // Online payments means paying or ordering. "people should be able to book classes online" mentions neither, and the
  // model filed it here anyway (UX test): the quote has to talk about money or orders, or the point stays Unclear.
  if (decisionId === 'online_payments' && status === 'confirmed' && polarity === 'required'
      && !PAYMENT_WORDS_RE.test(source.slice(ranges[0].start, ranges[ranges.length - 1].end))) {
    status = 'unclear'; reasons.push('the quote does not mention paying or ordering');
  }
  // "we do not have photos yet": still needed, but the point is who supplies it, so it cannot be settled by this
  // sentence. Only for decisions that are things someone has to hand over or write; "we don't have a deadline yet" is
  // not this.
  if (ctx.lacks && status === 'confirmed' && polarity === 'required' && ['media_assets', 'content_text', 'hosting_domain', 'features', 'backend_data'].includes(decisionId ?? ''))
  { status = 'unclear'; reasons.push('the client says they do not have this yet, so who provides it is still open'); }
  // "No stock photos please" refuses one kind of image. The client still needs photos, so the decision is open, not "Not needed".
  const mediaClause = (() => { const c = clauseAt(segs, ranges[0].start); return source.slice(Math.min(c.start, ranges[0].start), Math.max(c.end, ranges[ranges.length - 1].end)); })();
  if (decisionId === 'media_assets' && polarity === 'excluded' && (/\b(?:stock|generic|clip ?art|free|template|watermark(?:ed|s)?|low[- ]res\w*|blurry|copyrighted|ai[- ]generated|ai)\b/i.test(mediaClause) || /\bno\s+(?!the\b|any\b|all\b|more\b)[a-z]+\s+(?:photos?|images?|pictures?|videos?)\b/i.test(mediaClause)
    || /\b(?:photos?|images?|pictures?|videos?)\s+(?:of|with|showing)\s+(?:people|persons?|humans?|faces?|children|kids|models?|employees|staff|customers|animals|cars|food)\b/i.test(mediaClause))) {
    polarity = 'required'; status = 'unclear'; reasons.push('the client refuses one kind of image, not all media: ask who provides the photos');
  }
  if (decisionId === 'media_assets' && status === 'confirmed' && polarity === 'required'
      && !/\b(?:provid\w*|suppl(?:y|ied|ying)|send\w*|share\w*|have|has|had|ready|existing|own|ours|my side|our side|from (?:my|our|us|me)|will give|denge|bhej\w*|mere paas|hamare paas|humare paas|mera|meri|mere|hamara|hamari|hamare|humara|humari|humare|apna|apni|apne|de ?(?:dunga|dungi|denge|dega|degi)|dunga|dungi|denge|bhej\w*|already|designed|done|final(?:i[sz]ed)?)\b/i.test(mediaClause)) {
    status = 'unclear'; reasons.push('it does not say who supplies the photos, logo or media');
  }
  // "What is being built" is not an introduction of the client's own business: "I have started tiffin service" says who the client is,
  // not what they want made. Only a quote that introduces the business AND contains no request word at all is demoted, so a
  // real request in any wording ("Need a 2,000-word article") is never affected.
  if (decisionId === 'deliverable' && status === 'confirmed' && polarity === 'required'
      && /\b(?:i|we)(?:'ve| have)? (?:started|run|own|opened|founded|launched)\b|\b(?:i|we) have (?:a|an|my|our)\b|\b(?:i|we)(?:'m|'re| am| are) (?:a|an|the)\b|\bmy (?:business|shop|firm|company|startup|clinic|restaurant|store) (?:is|sells|does)\b|\bwe(?:'re| are) (?:in|into)\b/i.test(quoteText)
      && !/\b(?:need|needs|want|wants|looking for|build|make|create|design|develop|require|wish|chahiye|chahie|banana|banani|banao|banwana|website|site|app|logo|video|reel|poster|online)\b/i.test(quoteText)) {
    status = 'unclear'; reasons.push('the quote introduces the business but does not say what is to be made');
  }
  // "Deadline 10 Jan. Actually the deadline is flexible, no hurry" says two things. The date is not firm, so it stays a question.
  if (decisionId === 'deadline' && status === 'confirmed' && /\b(?:deadline (?:is )?flexible|flexible deadline|no (?:hurry|rush)|not (?:in a hurry|urgent)|take your time|no deadline|whenever (?:you|it)|koi jaldi nahi|jaldi nahi)\b/i.test(source)) {
    status = 'unclear'; reasons.push('the message also says the deadline is flexible: ask whether the date is firm');
  }
  // "Who will send the photos?" asks who supplies them; it does not say. Only for the decisions that are about who supplies something.
  if (['media_assets', 'content_text', 'hosting_domain'].includes(decisionId ?? '') && status === 'confirmed' && polarity === 'required'
      && /^[^.!?\n]*\?/.test(source.slice(ranges[ranges.length - 1].end))) {
    status = 'unclear'; reasons.push('this is a question, not a statement');
  }
  // "Is the budget 40k?", "Can we do 5 pages?": a question that proposes a number is not a statement of it.
  if (['budget', 'deadline', 'page_count', 'revisions'].includes(decisionId ?? '') && status === 'confirmed' && polarity === 'required') {
    const sStart = Math.max(source.lastIndexOf('.', ranges[0].start), source.lastIndexOf('!', ranges[0].start), source.lastIndexOf('?', ranges[0].start), source.lastIndexOf('\n', ranges[0].start)) + 1;
    const sEnd = source.slice(ranges[ranges.length - 1].end).search(/[.!?\n]/);
    if (sEnd !== -1 && source[ranges[ranges.length - 1].end + sEnd] === '?'
        && /^\s*(?:is|are|can|could|will|would|do|does|did|should|shall|what|how|which|kya|kitna|kitne|kaun)\b/i.test(source.slice(sStart, ranges[0].start))) {
      status = 'unclear'; reasons.push('this is a question, not a statement');
    }
  }
  // A number is not a page name ("20 products" is not a list of pages).
  if (decisionId === 'page_names' && status === 'confirmed' && /^\s*\d/.test(quoteText)) { status = 'unclear'; reasons.push('a number is not a list of pages'); }
  if (ctx.soft && status === 'confirmed') { status = 'unclear'; reasons.push(`optional wording: “${ctx.soft}”`); }

  // "about 6 pages", "around 50k": decided in code, because the model sometimes Confirmed them (tests/edge.test.ts,
  // 'approximate numbers are never Confirmed').
  if (ctx.approx && hasNumeric && status === 'confirmed') { status = 'unclear'; reasons.push(`approximate number: “${ctx.approx}”`); }

  // Vague words inside the quote. An entry tied to a decision only counts against a point on that decision, so
  // "modern" in the same sentence does not make the page count vague (tests/bakery.test.ts, 'keeps the page count
  // even though "modern" sits in the same sentence'). Entries with no decision ("etc", "easy") count against any
  // point.
  for (const e of ctx.vague) {
    if (e.decisionId === null && hasNumeric) continue; // a quality word does not make a stated amount or date vague
    if (e.decisionId === null || e.decisionId === decisionId) {
      status = 'unclear';
      reasons.push(`vague wording: “${source.slice(ranges[0].start, ranges[ranges.length - 1].end).match(e.re)?.[0] ?? e.id}”`);
      readings.push(...e.readings);
    }
  }

  // The model's value.raw has to be written inside its own quote, or a number could ride in on a quote that never
  // mentions it. Readable values get a canonical form (so "25k" and "25,000" are the same budget when conflicts are
  // checked); unreadable or relative values ("next month") are Unclear and ask for the actual date. Pinned by
  // tests/edge.test.ts, 'a model value that is not inside its quote is demoted'. The check looks at the whole stretch
  // from the first to the last range, so a value in text skipped by an "…" still passes.
  let canon: string | null = null;
  if (value) {
    const foldedQuote = ` ${fold(source.slice(ranges[0].start, ranges[ranges.length - 1].end))} `;
    const given = fold(value.raw!); // what the model wrote, before a range may replace it below
    // Whole words only: "50k" is not inside "150k".
    if (!foldedQuote.includes(` ${given} `) && !ranges.some((r) => ` ${fold(source.slice(r.start, r.end))} `.includes(` ${given} `))) {
      status = 'unclear'; reasons.push('the stated value is not inside the quote');
    } else {
      // An amount on the budget decision is money, whatever type the model put on it ("number" for "50k" happens, and
      // then the range and limit handling below would never run: the UX tester saw "Budget between 50k and 70k" shown as 50k).
      if (decisionId === 'budget' && value.type === 'number' && parseMoney(value.raw!)) value = { ...value, type: 'money' };
      // The value must be the amount the quote really states, on number boundaries (src/core/boundary.ts).
      if (!valueMatchesQuote(value.type, value.raw!, quoteText)) { status = 'unclear'; reasons.push('the stated value does not match the amount in the quote'); }
      canon = canonical(value.type, value.raw);
      // The model sometimes reports only one end of "budget 15k se 20k ke beech" as the value. When the whole quote reads
      // as a range and the model's number is one end of it, the range is the value (Pankaj's break-it test).
      if (value.type === 'money') {
        const inQuote = parseMoney(source.slice(ranges[0].start, ranges[ranges.length - 1].end));
        // the model may quote only one end ("15k" out of "Budget 15k to 20k"): the range is read from the whole clause
        const whole = inQuote?.hi ? inQuote : (() => { const c = parseMoney(mediaClause); return c?.hi && inQuote && (inQuote.amount === c.amount || inQuote.amount === c.hi) ? c : inQuote; })();
        const one = parseMoney(value.raw!);
        if (whole?.hi && one && !one.hi && (one.amount === whole.amount || one.amount === whole.hi)) {
          const shown = `${whole.amount.toLocaleString('en-IN')}–${whole.hi.toLocaleString('en-IN')}`;
          value = { ...value, raw: shown }; canon = canonical('money', shown);
        }
      }
      const bad =
        (value.type === 'money' && !parseMoney(value.raw!)) ||
        (value.type === 'number' && parseNumber(value.raw!) === null) ||
        (value.type === 'date' && !parseDate(value.raw!));
      const yearTail = value.type === 'date' && !/\d{4}/.test(value.raw!) ? (source.slice(ranges[ranges.length - 1].end).match(/^[ ,]*(?:of\s+)?\d{4}\b/)?.[0] ?? '') : '';
      if (bad) { status = 'unclear'; reasons.push('the value could not be read'); }
      else if (yearTail && !parseDate(`${value.raw!} ${yearTail.replace(/^[ ,]*(?:of\s+)?/, '')}`)) { status = 'unclear'; reasons.push('not a real calendar date'); }
      else if (value.type === 'date' && isRelativeDate(value.raw!)) {
        status = 'unclear'; reasons.push('a relative date; ask for the actual date');
      }
      // "5-7 pages" is a range the client has not decided yet. (A budget range is different: "₹30k-40k" is an amount
      // they stated, so it stays Confirmed, see the ₹60,000 - 75,000 example in README.) Found by Nayan's break-it test.
      else if (value.type === 'number' && ['page_count', 'revisions'].includes(decisionId ?? '') && /\d\s*(?:-|–|—|to|se|ya|or)\s*\d/i.test(value.raw!)) {
        status = 'unclear'; reasons.push('a range, not a number yet: the client has not decided');
      }
      // A ceiling or a floor is not the same number as an exact amount: "1.5 lakh tak hai, usse zyada nahi" is "up to 1.5
      // lakh". Only the label shown changes; the canonical value used for conflicts was fixed above.
      // The direction comes from the words AROUND the quote too: the model quotes just "₹30,000" from "at least ₹30,000", and
      // reading only the quote turned a minimum into a maximum (outside review, 31 Dec; tests/review.test.ts).
      if (value.type === 'money' && decisionId === 'budget' && !/^(?:up to|at least)/i.test(value.raw!) && !/[–]/.test(value.raw!)) {
        // Only words in the SAME sentence and attached to the amount count: "Budget ₹15,000 hai. 20 January tak ready chahiye" has a
        // "tak" about the deadline, and "Need at least 5 pages. Budget ₹30,000." has an "at least" about the pages.
        const qs = ranges[0].start, qe = ranges[ranges.length - 1].end;
        const lineStart = source.lastIndexOf('\n', qs) + 1;
        const beforeAll = source.slice(Math.max(lineStart, qs - 40), qs);
        const cutB = [...beforeAll.matchAll(/[.!?;।,]\s/g)].pop(); // the clause: "at least 5 pages, budget ₹30,000" has no floor on the budget
        const clauseBefore = cutB ? beforeAll.slice(cutB.index! + cutB[0].length) : beforeAll;
        // "at least 5 pages and budget ₹30,000", "under 2 weeks with a budget of ₹30,000": a number in between means the limit word belongs to that number
        const before = clauseBefore.slice(Math.max(0, clauseBefore.search(/\d(?=[^\d]*$)/) + 1));
        const afterAll = source.slice(qe, qe + 40);
        const cutA = afterAll.search(/[.!?;।]\s|\n/);
        const after = cutA === -1 ? afterAll : afterAll.slice(0, cutA);
        // Only an explicit word decides the direction. A limit word that is not clearly about this amount ("₹30,000, max 2 revisions")
        // gives no label at all, never a guess (a third outside review, 31 Dec).
        const FLOOR_WORD = /\b(?:at least|atleast|minimum|min\.?|no less than|not less than|kam se kam|starting (?:from|at)|se (?:kam|kum) (?:nahi|nhi|nahin|mat))\b/i;
        const CEIL_WORD = /\b(?:up ?to|maximum|max\.?(?!\s+\d+\s+[a-z])|(?:no|not) more|at most|under|below|within|upto|not (?:above|over|beyond)|nothing (?:above|over)|zyada se zyada|se (?:zyada|jyada) (?:nahi|nhi|nahin|mat)|(?:zyada|jyada) (?:nahi|nhi|nahin)|or less|tops)\b/i;
        const floor = FLOOR_WORD.test(before) || FLOOR_WORD.test(quoteText)
          || /^\s*,?\s*(?:or more|and above|\+|minimum\b|se (?:kam|kum) (?:nahi|nhi|nahin|mat)|se (?:zyada|jyada|upar)\b(?!\s*(?:nahi|nhi|nahin|mat)))/i.test(after);
        const ceiling = CEIL_WORD.test(before) || CEIL_WORD.test(quoteText) || /\btak\b/i.test(quoteText)
          || /^\s*,?\s*(?:\(?\s*(?:not|no) more\b(?!\s+than)|tak\b|se (?:zyada|jyada) (?:nahi|nhi|nahin|mat)|(?:zyada|jyada) (?:nahi|nhi|nahin)|or less|max(?:imum)?\b(?!\s+\d+\s+[a-z])|at most|tops\b|zyada se zyada|not (?:above|over|beyond))/i.test(after);
        if (floor && ceiling) { status = 'unclear'; reasons.push('the quote mentions both a minimum and a maximum: ask which one is meant'); }
        else if (floor) value = { ...value, raw: `at least ${value.raw}` };
        else if (ceiling) value = { ...value, raw: `up to ${value.raw}` };
      }
    }
  }

  // Two amounts offered as alternatives ("20k or 25k", "20k ya 25k"), or a price per unit ("5k per page, 50k total"), do not
  // settle the budget: which one is meant is the question (outside review, 31 Dec).
  // These read the whole clause, not just the quote: the model may quote only "20k" out of "Budget 20k or 25k".
  if (decisionId === 'budget' && status === 'confirmed') {
    const AMT = String.raw`(?:[₹$]\s*)?\d[\d,.]*\s*(?:k|lakhs?|lacs?|crores?|cr|l|thousand)?`;
    if (new RegExp(String.raw`${AMT}\s*(?:or|ya|/|aur ya)\s*${AMT}`, 'iu').test(mediaClause) && !/\d\s*\/\s*\d{4}/.test(mediaClause)) {
      status = 'unclear'; reasons.push('two amounts offered as alternatives: ask which one is meant');
    } else if (/\d[\d,.]*\s*(?:k|lakhs?|lacs?|crores?|cr|thousand)?\s*[,;]?\s*(?:sorry|actually|wait|no wait|i mean|make it|scratch that|oops)\b[^\d\n]{0,15}(?:₹|rs\.?\s*)?\d/i.test(mediaClause)) {
      status = 'unclear'; reasons.push('a correction follows in the same sentence: ask which amount is meant');
    } else if (/\b(?:per|each|every)\s+(?:page|hour|hr|day|week|month|year|item|reel|video|post|screen|logo|design|revision|word)\b|\/(?:page|hr|hour|day|month|year|item)\b|\b(?:monthly|weekly|hourly|yearly|annually)\b/i.test(mediaClause)) {
      status = 'unclear'; reasons.push('a price per unit, not a total: ask for the total budget');
    }
  }
  // A deadline written as a span ("10 Jan to 15 Jan", "10-15 Jan") is a window, not a day.
  if (decisionId === 'deadline' && status === 'confirmed') {
    const d = parseDate(mediaClause);
    const MON3 = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
    if (d && (d.endDay !== undefined || d.endMonth !== undefined)) { status = 'unclear'; reasons.push('a span of dates, not a single day: ask for the exact day'); }
    else if (new RegExp(String.raw`\b${MON3}\b[^\n]{0,25}\b(?:to|till|until|or|and|se|tak|ya)\b[^\n]{0,10}\d{1,2}\s*(?:st|nd|rd|th)?\s*${MON3}`, 'i').test(mediaClause)
      || new RegExp(String.raw`\d{1,2}\s*(?:st|nd|rd|th)?\s*${MON3}\s*(?:to|till|until|or|and|se|tak|ya|/)\s*\d{1,2}\s*(?:st|nd|rd|th)?\s*${MON3}`, 'i').test(mediaClause)) {
      status = 'unclear'; reasons.push('two dates, not one: ask which one is meant');
    }
  }
  // "5-7 pages": the quote itself is a range even when the model reported only one end as the value.
  const NW = '(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|paanch|panch|chhe|saat|aath|nau|das)';
  if (['page_count', 'revisions'].includes(decisionId ?? '') && status === 'confirmed'
      && (new RegExp(`\\b${NW}\\s*(?:-|–|—|to|se|से|ya|या|or|and|और)\\s*${NW}\\b`, 'iu').test(quoteText) || /\bbetween\b/i.test(quoteText) || /\d\s*\/\s*\d/.test(quoteText)
        || rangeTouchesQuote(source, ranges[0].start, ranges[ranges.length - 1].end, NW))) {
    status = 'unclear'; reasons.push('a range, not a number yet: the client has not decided');
  }

  // "5 feb ko dukaan khul rahi hai" is the day a shop opens. It may well be when the logo is due, but the client did not
  // say so: Unclear, and ask. Words like "by", "before", "tak", "chahiye" or "deadline" in the same clause make it a deadline.
  if (decisionId === 'deadline' && (value?.type === 'date' || !value) && status === 'confirmed') {
    const c = clauseAt(segs, ranges[0].start);
    const clause = source.slice(Math.min(c.start, ranges[0].start), Math.max(c.end, ranges[ranges.length - 1].end));
    // Only the quote and the few words before it decide: "Date of wedding is 12 Dec 2027, site needed 2 months before" has a
    // "needed" about a different date, which must not turn the wedding into a deadline (found by a sweep of 50 new messages, 31 Dec).
    const lead = source.slice(Math.max(Math.min(c.start, ranges[0].start), ranges[0].start - 25), ranges[ranges.length - 1].end);
    if (EVENT_RE.test(clause) && !DEADLINE_MARK_RE.test(lead)) {
      status = 'unclear'; reasons.push('this is the date something happens (an opening, a launch, an event), not necessarily the date the work is due: ask');
    }
  }
  // The model said Unclear and no check above said why. Name what is missing, in terms of what the decision needs.
  if (item.label === 'unclear' && !reasons.length) {
    const need = decisionById(decisionId)?.requires;
    // When the value itself reads as exact ("By Jan 31st"), saying "no exact date given" would be false. The doubt is
    // then the model's, about the wording around it, and the reason says so.
    const d = need === 'date' && value?.raw ? parseDate(value.raw) : null;
    const exact = (d && d.day && d.month && !isRelativeDate(value!.raw!)) || (need === 'money' && value?.raw && parseMoney(value.raw) && !ctx.approx);
    if (exact) reasons.push(`the model was unsure about the wording around this ${need === 'date' ? 'date' : 'amount'}, although the value itself reads as exact: please check it`);
    else reasons.push(need === 'date' ? 'no exact date given' : need === 'money' ? 'no exact amount given'
      : need === 'number' ? 'no exact number given' : need === 'list' ? 'the full list was not given'
      : 'not specific enough to settle this');
  }
  // "moved" only when the model said Confirmed and the code disagreed; an Unclear that stays Unclear just passed.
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
// Two Confirmed values for the same budget, deadline or page count that differ: both go Unclear and each names the
// other. "Deadline 12 Jan. No wait, 10 Jan." gives two dates that disagree, so Unclear, never silently "the later
// one" (tests/stress.test.ts, 'a self-correction is never read as a refusal'). We cannot yet tell a correction from a
// contradiction; that is Round 3 improvement C. Only these three decisions: one answer is expected, while a feature
// list may hold many values. Known limits: only Confirmed points are compared (PROMPT-LOG, ho-neg-03: a Confirmed
// "₹10,000" next to an Unclear "we can spend ₹15,000 if needed"), and values are compared as canonical strings, so
// "15 Jan" and "15 Jan 2027" count as different.
const CONFLICT_DECISIONS = new Set(['budget', 'deadline', 'page_count']);
function markConflicts(points: Point[], source: string) {
  // The value a point states: the model's, or, when it sent none, read from the quote itself. Two budgets quoted without
  // metadata ("Budget 10k. Budget 20k.") used to slip past this check (outside review, 31 Dec).
  const stated = (p: Point): { c: string; cur: string | null } | null => {
    const raw = p.value?.raw ?? null;
    if (p.value?.canonical) return { c: p.value.canonical, cur: p.value.type === 'money' && raw ? parseMoney(raw)?.currency ?? null : null };
    if (p.decisionId === 'budget') { const m = parseMoney(p.quote); const c = m ? canonical('money', p.quote) : null; return m && c ? { c, cur: m.currency } : null; }
    if (p.decisionId === 'deadline') { const d = parseDate(p.quote); const c = d && !d.relative ? canonical('date', p.quote) : null; return c ? { c, cur: null } : null; }
    return null;
  };
  // Different amounts conflict, and so do different known currencies ("₹5,000" and "$5,000"); an unknown currency matches any.
  const differ = (a: { c: string; cur: string | null }, b: { c: string; cur: string | null }) =>
    a.c !== b.c || (!!a.cur && !!b.cur && a.cur !== 'unknown' && b.cur !== 'unknown' && a.cur !== b.cur);
  const by = new Map<string, Point[]>();
  for (const p of points) {
    if (p.status !== 'confirmed' || p.polarity !== 'required' || !p.decisionId || !stated(p)) continue;
    if (!CONFLICT_DECISIONS.has(p.decisionId)) continue;
    by.set(p.decisionId, [...(by.get(p.decisionId) ?? []), p]);
  }
  for (const group of by.values()) {
    // two values read from the SAME words ("15k se 20k ke beech" split into 15k and 20k) are one statement, not a conflict
    const rivals = (p: Point) => group.filter((q) => q !== p && differ(stated(q)!, stated(p)!) && !q.ranges.some((a) => p.ranges.some((b) => overlaps(a, b))));
    const flagged = group.map((p) => [p, rivals(p)[0]] as const).filter(([, other]) => !!other);
    for (const [p, other] of flagged) {
      p.status = 'unclear';
      p.reasons.push(`conflicts with another statement: “${other!.quote}”`);
    }
  }
  // A second, higher amount offered on a condition in the same sentence ("my budget is 40k, but if the design is really good I can go
  // to 50k", "₹2 lakh, actually we can stretch to ₹3 lakh if needed") means the budget is not one clean figure: every budget
  // point in that sentence goes to Unclear, and two points that disagree count as a conflict. Found by a sweep of 50 new messages.
  const budgetPts = points.filter((p) => p.status === 'confirmed' && p.polarity === 'required' && p.decisionId === 'budget');
  const AMOUNT_TOK = String.raw`(?:(?:[₹$]|rs\.?\s*)\d[\d,.]*|\d{1,3}(?:,\d{2,3})+|\d[\d,.]*\s*(?:k\b|lakhs?|lacs?|crores?|thousand|hazaa?r))`;
  const COND = new RegExp(String.raw`\b(?:if|but|can (?:go|stretch|increase|extend)|stretch(?:ed)?|could go|agar|lekin|par|magar)\b[^.!?\n]{0,70}?${AMOUNT_TOK}`, 'i');
  const sentenceEnd = (at: number) => { const m = source.slice(at).search(/(?<![.…])[.!?।](?![.])\s|\n|$/); return at + (m === -1 ? 0 : m); };
  const PLAIN = String.raw`\d{4,}(?:,\d{3})*`; // "can stretch to 50000": no unit, no currency sign
  const ownAmount = (p: Point) => parseMoney(p.value?.raw ?? p.quote)?.amount ?? null;
  for (const p of budgetPts) {
    const last = p.ranges[p.ranges.length - 1];
    // Everything is read from the end of the budget's OWN amount, not from the end of the quote: the model may quote the whole
    // sentence ("Budget 40k, can stretch to 50k if needed") or only "40k". Found by a final outside review (31 Dec).
    const qText = source.slice(p.ranges[0].start, last.end);
    const own = [...qText.matchAll(new RegExp(AMOUNT_TOK, 'gi'))][0];
    const from = own ? p.ranges[0].start + own.index! + own[0].length : last.end;
    const sentEnd = sentenceEnd(from);
    const afterQuote = source.slice(from, sentEnd);
    // "12k... max 15 if it looks solid": a bare number after max / up to / stretch is thousands when the budget is in thousands
    const alt = afterQuote.match(/\b(?:max(?:imum)?|up ?to|upto|stretch(?:ed)?(?: to)?|can go (?:up )?to|could go (?:up )?to)\s*(?:₹|rs\.?\s*)?(\d[\d,.]*)(?![\d,.])\s*(k\b|lakhs?|lacs?|crores?|thousand|hazaa?r)?(?!\s*(?:days?|weeks?|months?|pages?|hours?|hrs?|revisions?|reels?|slides?|minutes?|mins?|seconds?|secs?|posts?|products?|people|users))/i);
    const altHigher = !!alt && (!!alt[2] || +alt[1].replace(/,/g, '') < 1000);
    // The next sentence counts too: a correction ("Actually make that 50k", "Final budget 50k") names any different amount; an offer
    // ("We can stretch to 50k", "we can spend ₹15,000 if needed") names a higher one. A payment schedule ("pay ₹5,000 in advance") names neither.
    const e1 = sentEnd;
    const rest = source.slice(e1).replace(/^[.!?।]+\s*/, '');
    const nextSentence = rest.slice(0, Math.max(0, rest.search(/(?<![.…])[.!?।](?![.])\s|\n|$/)));
    const ownAmt = ownAmount(p);
    const amounts = (t: string, re: RegExp) => [...t.matchAll(re)].map((m) => parseMoney(m[1] ?? m[0])?.amount).filter((x): x is number => typeof x === 'number');
    const NOT_YEAR = String.raw`(?!(?:19|20)\d\d\b)`;
    const NUM = String.raw`((?:(?:[₹$]|rs\.?\s*)\d[\d,.]*|\d{1,3}(?:,\d{2,3})+|\d[\d,.]*\s*(?:k\b|lakhs?|lacs?|crores?|thousand|hazaa?r)|${NOT_YEAR}${PLAIN}))`;
    const corrections = new RegExp(String.raw`\b(?:actually|make (?:it|that)|final (?:budget|amount|price|figure)|instead|i mean|scratch that|revised|new budget|correction|sorry)\b[^.!?\n]{0,40}?${NUM}`, 'gi');
    const offers = new RegExp(String.raw`\b(?:stretch|can go|could go|go up to|increase|extend|raise|(?:can|could|may|might|willing to|ready to)\s+(?:also\s+)?(?:spend|pay))\b[^.!?\n]{0,50}?${NUM}[^.!?\n]{0,25}`, 'gi');
    const differentCorrection = ownAmt !== null && amounts(nextSentence, corrections).some((a) => a !== ownAmt);
    const higherOffer = ownAmt !== null && [...nextSentence.matchAll(offers)].some((m) => {
      const a = parseMoney(m[1])?.amount;
      return typeof a === 'number' && a > ownAmt && (!/(?:spend|pay)\s*$/i.test(m[0].split(m[1])[0]) || /\bif (?:needed|required|necessary|really)\b/i.test(m[0]));
    });
    if (!COND.test(afterQuote) && !altHigher && !differentCorrection && !higherOffer) continue;
    const rivals = budgetPts.filter((q) => q !== p && q.ranges[0].start >= last.end && q.ranges[0].start <= sentenceEnd(last.end));
    for (const q of [p, ...rivals]) {
      if (q.status !== 'confirmed') continue;
      q.status = 'unclear';
      q.reasons.push(rivals.length ? `conflicts with another statement: “${(q === p ? rivals[0] : p).quote}”` : 'a second, higher amount is mentioned on a condition: ask which one is the budget');
    }
  }
}

/** "Need 5-7 pages" with only "7 pages" quoted: a range that overlaps the quote counts, wherever the model cut it. */
function rangeTouchesQuote(source: string, qs: number, qe: number, NW: string): boolean {
  const ws = Math.max(source.lastIndexOf('\n', qs) + 1, qs - 16);
  const we = Math.min(qe + 16, (source.indexOf('\n', qe) + 1 || source.length + 1) - 1);
  const win = source.slice(ws, we);
  for (const m of win.matchAll(new RegExp(`\\b${NW}\\s*(?:-|–|—|to|se|से|ya|या|or|and|और)\\s*${NW}\\b`, 'giu'))) {
    if (ws + m.index! < qe && ws + m.index! + m[0].length > qs) return true;
  }
  return false;
}

// ---------------------------------------------------------------- settle
/**
 * One DecisionResult per decision in the checklist of this project type; this is where "Missing" comes from.
 *  Confirmed  a Confirmed point exists and it holds what the decision needs (an amount for budget, a full day and
 *             month for a deadline), or it is an explicit exclusion. A "5 pages" quote does not settle a budget.
 *  Unclear    something was said that did not settle it, or a related word appears with no point behind it (cue scan).
 *  Missing    nothing found.
 * One Confirmed point settles a decision even if another point on it is Unclear; compose.ts then lists the unsettled
 * quote as "also mentioned, not settled" (PROMPT-LOG heldout, ho-hing-04: debatable, the colour is settled and the
 * style is not).
 */
export function settle(source: string, type: ProjectType, points: Point[], blocked: Range[]): DecisionResult[] {
  const out: DecisionResult[] = [];
  const segs = segments(source);
  // A sentence the model already confirmed under something this project type has no decision for ("Login ki zaroorat nahi
  // hai" on a website) is shown as an "other stated point". The cue scan must not find the same words again and show them as
  // an Unclear point under another decision: that was the same sentence listed twice, as Confirmed and as Unclear (UX test).
  const known = new Set(decisionsFor(type).map((d) => d.id));
  const otherRanges = points.filter((p) => p.status === 'confirmed' && p.source === 'model' && p.decisionId && !known.has(p.decisionId)).flatMap((p) => p.ranges);
  for (const d of decisionsFor(type)) {
    const mine = points.filter((p) => p.decisionId === d.id);
    const confirmed = mine.filter((p) => p.status === 'confirmed');
    const joined = confirmed.map((p) => p.quote).join(' ');
    const hasExcluded = confirmed.some((p) => p.polarity === 'excluded');
    // reads the reason text written by markConflicts above: change one and the other must change with it
    const conflict = mine.some((p) => p.reasons.some((r) => r.startsWith('conflicts with')));

    // Look and feel is only settled when nothing about it is still open. A fixed colour ("Colors same rakhna", "but in pink")
    // does not settle "modern" or "like this one": Confirmed next to an Unclear point on this decision would show a green
    // badge over a style nobody has described. Found by the held-out run (ho-hing-04, ho-inj-03), pinned in tests/stress.test.ts.
    if (d.id === 'design_style' && confirmed.length && mine.some((p) => p.status !== 'confirmed')) {
      out.push({ id: d.id, status: 'unclear', pointIds: mine.map((p) => p.id), conflict });
      continue;
    }
    if (confirmed.length && (hasExcluded || satisfies(d.requires, joined)))
      { out.push({ id: d.id, status: 'confirmed', pointIds: confirmed.map((p) => p.id) }); continue; }
    if (mine.length) { out.push({ id: d.id, status: 'unclear', pointIds: mine.map((p) => p.id), conflict }); continue; }

    // Independent cue scan, so a decision is not called Missing when the client did mention it ("hosting" with no
    // proposed point). `negatedCue` lets compose.ts ask "you do not need this, correct?" instead of "what do you
    // want?".
    const hit = cueHit(source, d.cues, d.minCueHits, [...blocked, ...otherRanges], d.id);
    if (hit) {
      const ctx = analyzeContext(source, segs, [hit.match]);
      out.push({ id: d.id, status: 'unclear', pointIds: [], cue: hit.clause, negatedCue: ctx.negated && !ctx.limit && !ctx.hedged });
    }
    else out.push({ id: d.id, status: 'missing', pointIds: [] });
  }
  return out;
}

// "logo" in "I need a logo" or "logo design for my startup" is the thing being ordered, not a question about
// who supplies the logo. Without this a logo job was asked "who provides the photos and logo?".
// Pinned by tests/stress.test.ts, 'logo as the job is not a question about who supplies the logo'; "The logo will be
// provided by me" still counts for media_assets. Only the media_assets decision is filtered (see cueHit).
const LOGO_IS_THE_JOB = /\blogo\s+(?:design|designing|making|creation)\b|\b(?:design|create|make|build|need|want|get|redesign)\s+(?:\w+\s+){0,2}logo\b/iu;

/**
 * Look for a decision's cue words in the text itself, whatever the model proposed. Needs `minHits` different cue words
 * (the checklist sets it), skips blocked ranges, and returns the first match plus a short stretch of its clause.
 * The 28 and 14 characters are a small window around "logo", enough to see "design a logo" or "logo design".
 */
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

/**
 * Show a short stretch of the clause around the cue, cut at word boundaries, so the quote stays readable. This text is
 * shown to the user and copied into the question ("You wrote ..."), so a whole run-on sentence is too much.
 */
function snippet(source: string, clause: Range, match: Range): Range {
  const W = 45;
  let start = Math.max(clause.start, match.start - W);
  let end = Math.min(clause.end, match.end + W);
  if (start > clause.start) { const sp = source.indexOf(' ', start); if (sp !== -1 && sp < match.start) start = sp + 1; }
  if (end < clause.end) { const sp = source.lastIndexOf(' ', end); if (sp > match.end) end = sp; }
  return { start, end };
}
