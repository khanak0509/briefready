/**
 * The part of a long request that gets read. The cut moves back to the last space or line break, so it never lands inside
 * a word or a number: cutting "Budget: ₹15,000" after "₹15" would have shown a Confirmed budget of ₹15 (found by an outside
 * review, 31 Dec; pinned by tests/review.test.ts). A token that would be split is left out whole, so it is Missing, never wrong.
 */
export function clipForAnalysis(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  if (/\s/.test(text[max])) return cut; // the cut already falls on a space or line break
  const back = Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('\n'), cut.lastIndexOf('\t'));
  return back > max - 200 ? cut.slice(0, back) : cut; // no break nearby: a plain cut, as before
}
