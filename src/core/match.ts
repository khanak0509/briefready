// The gate every model proposal goes through first. A point only exists if its quote is found here, in the client's
// own text; if not, verify.ts rejects it and the Proof drawer says "quote not found". The hosting quote the model made
// up in tests/bakery.test.ts ('rejects the invented hosting quote') dies here.
// This file only finds text. What the surrounding words mean (negation, hedges) is context.ts.
import { fold, type Norm } from './normalize';
import type { Range } from './types';

export type MatchResult =
  | { ok: true; ranges: Range[] }
  | { ok: false; reason: string };

const ELLIPSIS = /\.{3,}|…|\[\s*…\s*\]|\[\s*\.\.\.\s*\]/;

/**
 * Find every fragment inside the original text and return its ranges (offsets in the original, see normalize.ts).
 * A fragment may contain an ellipsis ("Build a … quickly"); its pieces must appear in order, each searched for after
 * the end of the previous one. Different fragments of one item are independent: they may come in any order.
 * Matching is exact after folding (case, quotes, dashes, spacing, punctuation) and respects word boundaries.
 * There is deliberately no fuzzy matching: a "close enough" quote is a paraphrase, and a paraphrase is not proof.
 * One fragment that fails fails the whole item, so a half-invented quote cannot borrow credit from its real half.
 */
export function matchSpans(norm: Norm, spans: string[]): MatchResult {
  const ranges: Range[] = [];
  if (!spans.length) return { ok: false, reason: 'no quote given' };
  for (const span of spans) {
    let cursor = 0;
    const pieces = span.split(ELLIPSIS).map(fold).filter((p) => p.length > 0);
    if (!pieces.length) return { ok: false, reason: 'empty quote' };
    for (const piece of pieces) {
      // a single letter is found everywhere, so it proves nothing
      if (piece.length < 2) return { ok: false, reason: 'quote too short to verify' };
      const at = findWord(norm.text, piece, cursor);
      if (at < 0) return { ok: false, reason: `quote not found in the request: “${span.slice(0, 60)}”` };
      // map back to the original: the range runs from the first matched character to just past the last one
      const startSrc = norm.map[at];
      const endSrc = norm.map[at + piece.length - 1] + 1;
      ranges.push({ start: startSrc, end: endSrc });
      cursor = at + piece.length;
    }
  }
  return { ok: true, ranges: mergeRanges(ranges) };
}

// First hit of `needle` that starts and ends on a word edge. Folded text has single spaces between words, so an edge
// is a space or the end. This is what stops "log" matching inside "blog" or "page" inside "homepage".
function findWord(hay: string, needle: string, from: number): number {
  let i = hay.indexOf(needle, from);
  while (i >= 0) {
    const before = i === 0 ? ' ' : hay[i - 1];
    const after = i + needle.length >= hay.length ? ' ' : hay[i + needle.length];
    const startsWord = needle[0] === ' ' || before === ' ';
    const endsWord = needle[needle.length - 1] === ' ' || after === ' ';
    if (startsWord && endsWord) return i;
    i = hay.indexOf(needle, i + 1);
  }
  return -1;
}

/** Sort and join ranges that overlap or touch, so a quote built from several pieces reads as one highlight. */
export function mergeRanges(rs: Range[]): Range[] {
  const sorted = [...rs].sort((a, b) => a.start - b.start || a.end - b.end);
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else out.push({ ...r });
  }
  return out;
}

// Half-open ranges: [0,5) and [5,9) do not overlap. verify.ts uses these to keep rule-scan points off text a model
// point already covers, and off text whose model point was dropped or rejected.
export function overlaps(a: Range, b: Range): boolean {
  return a.start < b.end && b.start < a.end;
}
export function anyOverlap(as: Range[], bs: Range[]): boolean {
  return as.some((a) => bs.some((b) => overlaps(a, b)));
}
