// What do the words around a quote do to its meaning? This is the "code decides" half of the checker: the model says
// "Confirmed", and this file finds the "no", the "maybe", the "about", the "my last developer charged" that say
// otherwise. Pattern based on purpose. It routes doubt to Unclear and does not claim to understand language; when
// unsure, the answer is Unclear, never Confirmed. lexicon.ts holds the word lists; this file decides how far each cue
// reaches. Most of the bugs found in testing were reach bugs: a cue leaking into the next item (", maybe pay too"), a
// limit read as a refusal ("50K (NOT MORE!!)"), a self-correction read as a refusal ("no wait, 10 Jan"). Callers:
// verifyItem and settle in verify.ts, ruleScan in rules.ts. Pinned by tests/context.test.ts and tests/stress.test.ts.
import { clauseAt } from './clauses';
import {
  APPROX_RE, CORRECTION_RE, HEDGE_RE, LACKS_RE, LIMIT_POST_RE, LIMIT_RE, NEED_POST_RE, NEG_IGNORE_RE, NEG_INSIDE_RE, NEG_POST_RE,
  NEG_PRE_RE, NEG_STOP_RE, PAST_POST_RE, PAST_RE, PAST_STOP_RE, SOFT_RE, SOFT_STOP_RE, VAGUE,
  type VagueEntry,
} from './lexicon';
import type { Range } from './types';

export interface Ctx {
  negated: boolean; // ruled out: "no blog", "blog nahi chahiye". verifyItem flips the point to excluded
  hedged: boolean; // the client doubts it: "not sure", "maybe", "if possible". Confirmed becomes Unclear
  limit: boolean; // the number is a ceiling or floor ("no more than 5 pages"), so a "no" nearby is not a refusal
  soft: string | null; // the matched wish wording ("nice to have", "optional"): wanted, but not a requirement
  past: string | null; // the matched cue when a price or date belongs to the past or someone else ("last developer")
  // The wording of a later statement that replaces an earlier one ("actually 30k", "make it 6 pages"). Computed and
  // pinned by tests/context.test.ts ('correction: ...'), but no caller reads it yet: "Budget 3k... actually 5k" is
  // flagged as a conflict and left Unclear (README, known limits). Round 3 improvement C would use it.
  correction: boolean;
  approx: string | null; // "about 6 pages", "around 50k": an approximate number is never Confirmed
  lacks: string | null; // the client says they do not have it (yet): still needed, but who supplies it is open
  vague: VagueEntry[]; // vague words inside the quote itself, not in the rest of the clause
  negStart: number | null; // absolute index where the negation cue begins (so the quote can include it)
}

// Words that may sit between a comma and a verb of need without breaking the "new statement" reading:
// "no blog, obviously include one" / ", please add a form". See the comma rule in findNegation.
const FILLER_RE = /^\s*(?:(?:please|pls|also|and|but|so|we|i|obviously|definitely|surely|certainly|of course|yes|really|just)\s+)*$/iu;
const NEED_VERB_RE = /^\s*(?:need|want|add|include|make|build|keep|have|put|do)\b/iu;
// The word windows below (4, 6, 8 words) are how far a cue is allowed to reach. They are tuned on real messages
// and checked by the tests; widening one is how a "no" starts leaking into the next item.
const lastWords = (s: string, n: number) => s.trim().split(/\s+/).slice(-n).join(' ');
const firstWords = (s: string, n: number) => s.trim().split(/\s+/).slice(0, n).join(' ');
// Replace every match with spaces of the same length. Used to hide look-alike phrases ("no problem", "not sure") before
// a negation check without moving any index.
const blank = (s: string, re: RegExp) => s.replace(new RegExp(re.source, 'giu'), (m) => ' '.repeat(m.length)); // keeps every offset

/**
 * The part of `pre` after the last stop phrase: a cue before it does not reach the quote.
 * "no blog, only a contact form": the "no" stops at "only", so the contact form is not excluded.
 */
function afterStop(pre: string, stop: RegExp): string {
  let from = 0;
  for (const m of pre.matchAll(stop)) from = m.index + m[0].length;
  return pre.slice(from);
}

/**
 * Words after the quote that still talk about it. Stops at a comma ("payment nahi chahiye, jaldi ho sake to ..."),
 * unless the comma is followed directly by a doubt ("a blog, if possible" / "..., baad mein dekhenge").
 * Feeds the hedge and soft checks only; a mistake here puts a doubt on the wrong item (see ", maybe pay too" below).
 */
function tail(post: string): string {
  const words = firstWords(post, 6);
  const comma = words.search(/,(?=\s|$)/);
  if (comma < 0) return words;
  const doubt = new RegExp(`^,\\s*(?:${HEDGE_RE.source}|${SOFT_RE.source})`, 'iu');
  // ", maybe pay too" starts a new item with its own doubt. It only doubts the quote in front of it when it ends
  // there (", maybe." / ", maybe later" / ", probably not") like ", if possible".
  // Found by tester 1 (docs/USER-TESTS.md): "Need an app" and "people can book classes" were tagged "hedged wording"
  // because of the ", maybe pay too" that follows them. Pinned by tests/stress.test.ts, 'a doubt about the next item
  // does not hedge this one' (the blog cases there are the ones that must still hedge).
  const newItem = /^,\s*(?:maybe|perhaps|probably|i think|i guess|might|shayad)\b(?!\s*(?:[.;:!?,)]|$|later|not\b|if\b|though\b|baad))/iu;
  // Look at the whole text after the comma, not the six-word window: if the window ends right after "maybe", the
  // lookahead above would see "end of text" and wrongly read it as ", maybe." (a doubt about the quote in front).
  const fullAfter = post.slice(Math.max(0, post.search(/,(?=\s|$)/)));
  return doubt.test(words.slice(comma)) && !newItem.test(fullAfter) ? words : words.slice(0, comma);
}

/**
 * Is the quoted text ruled out? Returns the place of the cue in front of it, if there is one (so the quote shown to the
 * user can include the "no"). A cue counts if it is in front of the quote (same clause, within six words, after the
 * last stop phrase), inside the quote, or right after it in Hindi order ("online payment nahi chahiye").
 * This is where the worst real failures lived. A wrong "not needed" next to a "quote verified" badge is what tester 2
 * called worse than no tool at all (docs/USER-TESTS.md), so every look-alike below was added after one real message.
 */
function findNegation(pre: string, inside: string, post: string): { negated: boolean; cueBefore: number | null } {
  // Limits and look-alikes go first: "no more than 5", "can't do without", "not sure", "no wait, 10 Jan".
  // They are blanked, not removed, so the words that remain keep their positions.
  const clean = blank(blank(pre + inside, LIMIT_RE), NEG_IGNORE_RE);
  const preClean = clean.slice(0, pre.length);
  const insideClean = blank(clean.slice(pre.length), LIMIT_POST_RE);
  const postClean = blank(blank(post, LIMIT_POST_RE), NEG_IGNORE_RE);

  // Only the last six words in front, and only after the last stop phrase. Further back, a "no" is about something
  // else.
  const scope = afterStop(preClean, NEG_STOP_RE).match(/(?:\S+\s*){0,6}$/)![0];
  let cue: number | null = null;
  for (const m of scope.matchAll(new RegExp(NEG_PRE_RE.source, 'giu'))) cue = m.index;
  if (cue !== null && scope.slice(cue).includes(',')) {
    // "no blog, chat or login" excludes all three, but "no blog, 5 pages" and "no blog, form chahiye" do not
    // ", obviously include one" / ", please add a form": a new statement that starts with a need verb
    // (the ", obviously include one" case is ho-neg-04 in samples/gold/PROMPT-LOG.md, pinned by tests/gold.test.ts,
    // 'the negation in "I don't want a form" reaches past ", obviously" into "include one"')
    const afterComma = scope.slice(scope.lastIndexOf(',') + 1);
    const restarts = FILLER_RE.test(afterComma) && NEED_VERB_RE.test(inside);
    const newStatement = restarts || /[\d₹$]|\bbudget\b|\bdeadline\b/iu.test(inside) || NEED_POST_RE.test(post);
    if (newStatement) cue = null;
  }
  // `insideClean` has the limit words blanked, so "no more than 5 pages" inside the quote is not a negation either.
  const negated = cue !== null || NEG_PRE_RE.test(insideClean) || NEG_INSIDE_RE.test(insideClean) || NEG_POST_RE.test(firstWords(postClean, 6));
  return { negated, cueBefore: cue === null ? null : pre.length - scope.length + cue };
}

/**
 * Look at the clause around a quote (not just the quoted fragment) and report what
 * the surrounding words do to its meaning. Pattern based: it routes doubt to Unclear,
 * it does not claim to understand everything.
 * `ranges` are the quote's ranges in `source` (sorted, as matchSpans returns them). A range that starts before its
 * clause or runs past it is fine: the windows below are cut to what exists. Callers pass a one-element array
 * for a vague word or a cue hit, and the model item's ranges from verifyItem.
 */
export function analyzeContext(source: string, segs: Range[], ranges: Range[]): Ctx {
  const text = source.replace(/[’‘`]/g, "'"); // phones type don’t; same length, so offsets stay valid
  const first = ranges[0];
  const last = ranges[ranges.length - 1];
  const clause = clauseAt(segs, first.start);
  // clauseAt sends an index sitting on a separator ("but") to the NEXT clause, so a clause can start after the quote.
  const clauseStart = Math.min(clause.start, first.start);
  const pre = text.slice(clauseStart, first.start);
  const inside = text.slice(first.start, last.end);
  const post = text.slice(last.end, Math.max(clause.end, last.end));

  const { negated, cueBefore } = findNegation(pre, inside, post);

  // The stretch a hedge or a wish must sit in to count: eight words before, the quote, the tail after it.
  const near = `${lastWords(afterStop(pre, SOFT_STOP_RE), 8)} ${inside} ${tail(post)}`;
  const softM = near.match(SOFT_RE);

  // A limit in an earlier item ("max 5 pages, no blog") says nothing about this one, so look only after the last comma
  // (a comma inside a number, "30,000", is not an item break). Limits are never exclusions: tests/stress.test.ts,
  // 'limits written after the amount'; tests/context.test.ts, 'limits are not exclusions'.
  const sameItem = pre.slice(pre.search(/[^,]*(?:,(?=\d)[^,]*)*$/));
  const limit = !negated && (LIMIT_RE.test(lastWords(sameItem, 6) + ' ' + inside) || LIMIT_POST_RE.test(`${inside} ${firstWords(post, 4)}`));

  // Only cues in front of the amount: "my last developer charged ₹40,000", but not "₹25k, same as last time".
  // PAST_STOP_RE ends the reach at ", I" / ", my budget": "Agency quoted 60k, I can do 30k" drops only the 60k
  // (tests/edge.test.ts, 'another agency quoted 60k, I can do 30k: only the 60k is dropped').
  const amountAt = inside.search(/[\d₹$]/);
  const pastM = (afterStop(pre, PAST_STOP_RE) + inside.slice(0, Math.max(0, amountAt))).match(PAST_RE) ?? (inside.slice(Math.max(0, amountAt)) + ' ' + firstWords(post, 10)).match(PAST_POST_RE);

  // "about" before the quote, or "or so" / "lagbhag" right after it. APPROX_RE only fires on "about" before a number,
  // so the page name "About" does not count (tests/stress.test.ts, '"About" as a page name is not "about 5"').
  const approxM = (lastWords(pre, 3) + ' ' + firstWords(inside, 6)).match(APPROX_RE) ?? firstWords(post, 4).match(/^\W*(?:or so|ke aas[- ]?paas|ke aaspaas|ke kareeb|lagbhag|give or take|or thereabouts|ish\b|plus or minus)/iu);
  return {
    negated,
    hedged: HEDGE_RE.test(near),
    limit,
    soft: softM ? softM[0] : null,
    past: pastM ? pastM[0] : null,
    correction: CORRECTION_RE.test(pre + inside),
    approx: approxM ? approxM[0].trim() : null,
    lacks: (`${lastWords(pre, 4)} ${inside} ${firstWords(post, 4)}`.match(LACKS_RE) ?? [null])[0],
    vague: VAGUE.filter((e) => e.re.test(inside)),
    negStart: cueBefore === null ? null : clauseStart + cueBefore,
  };
}
