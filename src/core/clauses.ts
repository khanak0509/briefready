import type { Range } from './types';

// Split into sentences and clauses so a context cue only affects the words it sits next to.
const BOUNDARY = new RegExp(
  [
    '\\n\\s*[-*•]\\s+', // a new bullet
    '\\s*•\\s*', // bullets pasted on one line. " - " is left alone: "Blog - not needed" is one thought
    '[!?;\\n]',
    // a full stop, unless it belongs to an abbreviation ("Rs. 25,000", "No. 5")
    '(?<!\\b(?:rs|mr|mrs|dr|approx|etc|vs|e\\.g|i\\.e|st))\\.(?=\\s|$)(?<!\\bno\\.(?=\\s*\\d))',
    '\\s+(?:but|however|although|though|whereas|while|lekin|magar)\\s+',
    // Hindi "par" is "but" only after a comma or a verb; "website par" means "on the website"
    ',\\s*par\\s+', '(?<=\\b(?:hai|hain|chahiye|nahi|nhi|tha|the))\\s+par\\s+',
    ',?\\s+and also\\s+',
    // "&" and "and" split only when a new statement follows, so "About & Contact" stays together
    '\\s*&\\s*(?=(?:i|we|my|our|please|also)\\b)', '\\s+and\\s+(?=(?:i|we) (?:need|want|can|will|have)\\b)',
    ',\\s+(?=(?:i|my|we|our|now|currently|today|actually|and i|and we|only|just|please|pls|budget|deadline|mujhe|hume|humein|hamein)\\b)',
  ].join('|'), 'giu');

/** "1) logo 2) banner": only markers that count up 1, 2, 3 are a list, so "(up to 5) pages" is not split. */
function listMarkers(source: string): Range[] {
  const found: Range[] = [];
  for (const m of source.matchAll(/(?<=^|\s)(\d{1,2})[.)]\s+/g)) {
    if (+m[1] === found.length + 1) found.push({ start: m.index, end: m.index + m[0].length });
  }
  return found.length > 1 ? found : [];
}

export function segments(source: string): Range[] {
  const cuts = listMarkers(source);
  for (const m of source.matchAll(BOUNDARY)) cuts.push({ start: m.index, end: m.index + m[0].length });
  cuts.sort((a, b) => a.start - b.start || b.end - a.end);

  const segs: Range[] = [];
  let start = 0;
  for (const cut of cuts) {
    if (cut.start > start) segs.push({ start, end: cut.start });
    start = Math.max(start, cut.end);
  }
  if (start < source.length) segs.push({ start, end: source.length });
  return segs;
}

export function clauseAt(segs: Range[], index: number): Range {
  // an index on a separator ("but", "1)") belongs to the clause that follows it
  for (const s of segs) if (index <= s.end) return s;
  return segs[segs.length - 1] ?? { start: 0, end: 0 };
}
