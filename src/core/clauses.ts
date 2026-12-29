import type { Range } from './types';

// Split into sentences and clauses so a context cue only affects the words it sits next to.
const BOUNDARY =
  /[!?;\n]|(?<!\b(?:rs|mr|mrs|dr|no|approx|etc|vs|e\.g|i\.e|st))\.(?=\s|$)|\s+(?:but|however|although|though|whereas|while)\s+|,\s+(?=(?:i|my|we|our|now|currently|today|actually|and i|and we)\b)/giu;

export function segments(source: string): Range[] {
  const segs: Range[] = [];
  let start = 0;
  BOUNDARY.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = BOUNDARY.exec(source))) {
    if (m.index > start) segs.push({ start, end: m.index });
    start = m.index + m[0].length;
    if (m[0].length === 0) BOUNDARY.lastIndex++;
  }
  if (start < source.length) segs.push({ start, end: source.length });
  return segs;
}

export function clauseAt(segs: Range[], index: number): Range {
  for (const s of segs) if (index >= s.start && index <= s.end) return s;
  return segs[segs.length - 1] ?? { start: 0, end: 0 };
}
