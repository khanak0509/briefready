// Folding: reduce both the request and a model's quote to the same plain form, so a quote that differs only in case,
// quote marks, dashes, spacing or punctuation still matches. This is the whole of our "tolerance". match.ts then does
// an exact substring search on the folded text, and nothing fuzzier: a paraphrase must never pass as evidence.
// The map lets match.ts turn a hit in folded text back into a range of the text as the client wrote it.
// Used by match.ts (quote search) and verify.ts (is the stated value inside the quote).

export interface Norm {
  text: string; // folded text: lowercase, punctuation -> space, spaces collapsed
  map: number[]; // map[i] = index in the original string of folded char i (UTF-16 index, same as String.slice)
}

// Letters, combining marks, digits and currency symbols survive. \p{M} matters for Devanagari: vowel signs are marks,
// and dropping them would turn a Hindi word into a different one. ₹ and $ stay glued to their amount.
const KEEP = /[\p{L}\p{M}\p{N}\p{Sc}]/u;
// Zero-width characters, soft hyphen, BOM: pasted text from phones and PDFs carries them. They are skipped, not turned
// into a space, so "wor<zwsp>d" still reads as "word". Skipped on both sides, so request and quote stay consistent.
const INVISIBLE = /[\u200B-\u200D\u2060\uFE00-\uFE0F\u00AD\uFEFF]/;

export function normalize(src: string): Norm {
  const out: string[] = [];
  const map: number[] = [];
  let lastSpace = true; // suppress leading space
  let i = 0;
  while (i < src.length) {
    const cp = src.codePointAt(i)!;
    const ch = String.fromCodePoint(cp);
    const idx = i;
    i += ch.length;
    if (INVISIBLE.test(ch)) continue;
    // Apostrophes vanish instead of becoming a space: "don't", "don’t" (phone keyboard) and "dont" all fold to "dont".
    if (ch === "'" || ch === '’' || ch === '‘' || ch === '`') continue;
    if (KEEP.test(ch)) {
      // toLowerCase can yield more than one char; they all point back at the one original character
      for (const c of ch.toLowerCase()) { out.push(c); map.push(idx); }
      lastSpace = false;
    } else if (!lastSpace) {
      out.push(' '); map.push(idx); lastSpace = true;
    }
  }
  if (out.length && out[out.length - 1] === ' ') { out.pop(); map.pop(); }
  return { text: out.join(''), map };
}

/** Fold a model-supplied fragment with the same rules. Must stay identical to how the request is folded. */
export function fold(s: string): string {
  return normalize(s).text;
}
