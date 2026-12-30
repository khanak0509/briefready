import { clauseAt } from './clauses';
import {
  APPROX_RE, CORRECTION_RE, HEDGE_RE, LIMIT_POST_RE, LIMIT_RE, NEED_POST_RE, NEG_IGNORE_RE, NEG_INSIDE_RE, NEG_POST_RE,
  NEG_PRE_RE, NEG_STOP_RE, PAST_RE, PAST_STOP_RE, SOFT_RE, SOFT_STOP_RE, VAGUE,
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

const FILLER_RE = /^\s*(?:(?:please|pls|also|and|but|so|we|i|obviously|definitely|surely|certainly|of course|yes|really|just)\s+)*$/iu;
const NEED_VERB_RE = /^\s*(?:need|want|add|include|make|build|keep|have|put|do)\b/iu;
const lastWords = (s: string, n: number) => s.trim().split(/\s+/).slice(-n).join(' ');
const firstWords = (s: string, n: number) => s.trim().split(/\s+/).slice(0, n).join(' ');
const blank = (s: string, re: RegExp) => s.replace(new RegExp(re.source, 'giu'), (m) => ' '.repeat(m.length)); // keeps every offset

/** The part of `pre` after the last stop phrase: a cue before it does not reach the quote. */
function afterStop(pre: string, stop: RegExp): string {
  let from = 0;
  for (const m of pre.matchAll(stop)) from = m.index + m[0].length;
  return pre.slice(from);
}

/**
 * Words after the quote that still talk about it. Stops at a comma ("payment nahi chahiye, jaldi ho sake to ..."),
 * unless the comma is followed directly by a doubt ("a blog, if possible" / "..., baad mein dekhenge").
 */
function tail(post: string): string {
  const words = firstWords(post, 6);
  const comma = words.search(/,(?=\s|$)/);
  if (comma < 0) return words;
  const doubt = new RegExp(`^,\\s*(?:${HEDGE_RE.source}|${SOFT_RE.source})`, 'iu');
  // ", maybe pay too" starts a new item with its own doubt. It only doubts the quote in front of it when it ends
  // there (", maybe." / ", maybe later" / ", probably not") like ", if possible".
  const newItem = /^,\s*(?:maybe|perhaps|probably|i think|i guess|might|shayad)\b(?!\s*(?:[.;:!?,)]|$|later|not\b|if\b|though\b|baad))/iu;
  const fullAfter = post.slice(Math.max(0, post.search(/,(?=\s|$)/))); // the six-word window may cut the sentence mid-way
  return doubt.test(words.slice(comma)) && !newItem.test(fullAfter) ? words : words.slice(0, comma);
}

/** Is the quoted text ruled out? Returns the place of the cue in front of it, if there is one. */
function findNegation(pre: string, inside: string, post: string): { negated: boolean; cueBefore: number | null } {
  // limits and look-alikes go first: "no more than 5", "can't do without", "not sure"
  const clean = blank(blank(pre + inside, LIMIT_RE), NEG_IGNORE_RE);
  const preClean = clean.slice(0, pre.length);
  const insideClean = blank(clean.slice(pre.length), LIMIT_POST_RE);
  const postClean = blank(blank(post, LIMIT_POST_RE), NEG_IGNORE_RE);

  // only the last six words in front, and only after the last stop phrase
  const scope = afterStop(preClean, NEG_STOP_RE).match(/(?:\S+\s*){0,6}$/)![0];
  let cue: number | null = null;
  for (const m of scope.matchAll(new RegExp(NEG_PRE_RE.source, 'giu'))) cue = m.index;
  if (cue !== null && scope.slice(cue).includes(',')) {
    // "no blog, chat or login" excludes all three, but "no blog, 5 pages" and "no blog, form chahiye" do not
    // ", obviously include one" / ", please add a form": a new statement that starts with a need verb
    const afterComma = scope.slice(scope.lastIndexOf(',') + 1);
    const restarts = FILLER_RE.test(afterComma) && NEED_VERB_RE.test(inside);
    const newStatement = restarts || /[\d₹$]|\bbudget\b|\bdeadline\b/iu.test(inside) || NEED_POST_RE.test(post);
    if (newStatement) cue = null;
  }
  const negated = cue !== null || NEG_PRE_RE.test(insideClean) || NEG_INSIDE_RE.test(insideClean) || NEG_POST_RE.test(firstWords(postClean, 6));
  return { negated, cueBefore: cue === null ? null : pre.length - scope.length + cue };
}

/**
 * Look at the clause around a quote (not just the quoted fragment) and report what
 * the surrounding words do to its meaning. Pattern based: it routes doubt to Unclear,
 * it does not claim to understand everything.
 */
export function analyzeContext(source: string, segs: Range[], ranges: Range[]): Ctx {
  const text = source.replace(/[’‘`]/g, "'"); // phones type don’t; same length, so offsets stay valid
  const first = ranges[0];
  const last = ranges[ranges.length - 1];
  const clause = clauseAt(segs, first.start);
  const clauseStart = Math.min(clause.start, first.start);
  const pre = text.slice(clauseStart, first.start);
  const inside = text.slice(first.start, last.end);
  const post = text.slice(last.end, Math.max(clause.end, last.end));

  const { negated, cueBefore } = findNegation(pre, inside, post);

  const near = `${lastWords(afterStop(pre, SOFT_STOP_RE), 8)} ${inside} ${tail(post)}`;
  const softM = near.match(SOFT_RE);

  // a limit in an earlier item ("max 5 pages, no blog") says nothing about this one
  const sameItem = pre.slice(pre.search(/[^,]*(?:,(?=\d)[^,]*)*$/));
  const limit = !negated && (LIMIT_RE.test(lastWords(sameItem, 6) + ' ' + inside) || LIMIT_POST_RE.test(`${inside} ${firstWords(post, 4)}`));

  // Only cues in front of the amount: "my last developer charged ₹40,000", but not "₹25k, same as last time".
  const amountAt = inside.search(/[\d₹$]/);
  const pastM = (afterStop(pre, PAST_STOP_RE) + inside.slice(0, Math.max(0, amountAt))).match(PAST_RE);

  const approxM = (lastWords(pre, 3) + ' ' + firstWords(inside, 6)).match(APPROX_RE) ?? firstWords(post, 2).match(/^\W*(?:or so|ke aas[- ]paas|lagbhag)/iu);
  return {
    negated,
    hedged: HEDGE_RE.test(near),
    limit,
    soft: softM ? softM[0] : null,
    past: pastM ? pastM[0] : null,
    correction: CORRECTION_RE.test(pre + inside),
    approx: approxM ? approxM[0].trim() : null,
    vague: VAGUE.filter((e) => e.re.test(inside)),
    negStart: cueBefore === null ? null : clauseStart + cueBefore,
  };
}
