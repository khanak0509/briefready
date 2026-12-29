// Fold text so that a model's slightly "tidied" quote still matches the original,
// while keeping a map back to offsets in the ORIGINAL text.

export interface Norm {
  text: string; // folded text: lowercase, punctuation -> space, spaces collapsed
  map: number[]; // map[i] = index in the original string of folded char i
}

const KEEP = /[\p{L}\p{M}\p{N}\p{Sc}]/u;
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
    if (ch === "'" || ch === '’' || ch === '‘' || ch === '`') continue; // don't -> dont
    if (KEEP.test(ch)) {
      for (const c of ch.toLowerCase()) { out.push(c); map.push(idx); }
      lastSpace = false;
    } else if (!lastSpace) {
      out.push(' '); map.push(idx); lastSpace = true;
    }
  }
  if (out.length && out[out.length - 1] === ' ') { out.pop(); map.pop(); }
  return { text: out.join(''), map };
}

/** Fold a model-supplied fragment with the same rules (no map needed). */
export function fold(s: string): string {
  return normalize(s).text;
}
