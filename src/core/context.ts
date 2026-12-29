import { clauseAt } from './clauses';
import {
  APPROX_RE, CORRECTION_RE, HEDGE_RE, LIMIT_RE, NEG_IGNORE_RE, NEG_POST_RE, NEG_PRE_RE, PAST_RE, SOFT_RE, VAGUE,
  type VagueEntry,
} from './lexicon';
import type { Range } from './types';

export interface Ctx {
  negated: boolean;
  hedged: boolean;
  limit: boolean;
  soft: string | null;
  past: string | null;
  correction: boolean;
  approx: string | null;
  vague: VagueEntry[];
  negStart: number | null; // absolute index where the negation cue begins (so the quote can include it)
}

const lastWords = (s: string, n: number) => s.trim().split(/\s+/).slice(-n).join(' ');
const firstWords = (s: string, n: number) => s.trim().split(/\s+/).slice(0, n).join(' ');

/**
 * Look at the clause around a quote (not just the quoted fragment) and report what
 * the surrounding words do to its meaning. Pattern based: it routes doubt to Unclear,
 * it does not claim to understand everything.
 */
export function analyzeContext(source: string, segs: Range[], ranges: Range[]): Ctx {
  const first = ranges[0];
  const last = ranges[ranges.length - 1];
  const clause = clauseAt(segs, first.start);
  const clauseEnd = Math.max(clause.end, last.end <= clause.end ? clause.end : last.end);
  const pre = source.slice(clause.start, first.start);
  const inside = source.slice(first.start, last.end);
  const post = source.slice(last.end, clauseEnd);

  const preNeg = lastWords(pre, 6).replace(NEG_IGNORE_RE, ' ');
  const insideNeg = inside.replace(NEG_IGNORE_RE, ' ');
  const negated = NEG_PRE_RE.test(preNeg + ' ' + insideNeg) || NEG_POST_RE.test(firstWords(post, 5));

  const near = `${lastWords(pre, 8)} ${inside} ${firstWords(post, 5)}`;
  const hedged = HEDGE_RE.test(near);
  const limit = LIMIT_RE.test(lastWords(pre, 6) + ' ' + inside);
  const softM = near.match(SOFT_RE);
  const pastM = pre.match(PAST_RE); // only cues BEFORE the quote: "my last developer charged ₹40,000"
  const correction = CORRECTION_RE.test(pre + ' ' + inside);
  const approxM = (lastWords(pre, 3) + ' ' + firstWords(inside, 6)).match(APPROX_RE) ?? firstWords(post, 2).match(/^\W*(?:or so|ke aas[- ]paas|lagbhag)/iu);
  const approx = approxM ? approxM[0].trim() : null;
  const vague = VAGUE.filter((e) => e.re.test(inside));
  let negStart: number | null = null;
  if (negated) {
    const wStart = Math.max(clause.start, first.start - 70);
    const win = source.slice(wStart, first.start).replace(NEG_IGNORE_RE, (m) => ' '.repeat(m.length));
    const re = new RegExp(NEG_PRE_RE.source, 'giu');
    let m: RegExpExecArray | null;
    while ((m = re.exec(win))) { negStart = wStart + m.index; if (!m[0]) re.lastIndex++; }
  }
  return {
    negated, hedged, limit,
    soft: softM ? softM[0] : null,
    past: pastM ? pastM[0] : null,
    correction, approx, vague, negStart,
  };
}
