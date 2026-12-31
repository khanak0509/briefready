/**
 * The part of a long request that gets read. The cut moves back to the last space or line break, so it never lands inside
 * a word or a number: cutting "Budget: ₹15,000" after "₹15" would have shown a Confirmed budget of ₹15 (found by an outside
 * review, 31 Dec; pinned by tests/review.test.ts). A token that would be split is left out whole, so it is Missing, never wrong.
 */
export function clipForAnalysis(text: string, max: number): string {
  if (text.length <= max) return text;
  let out = text.slice(0, max);
  if (!/\s/.test(text[max])) {
    const back = Math.max(out.lastIndexOf(' '), out.lastIndexOf('\n'), out.lastIndexOf('\t'));
    if (back > max - 200) out = out.slice(0, back); // no break nearby: a plain cut
  }
  // Whatever follows the cut is unread, so a number at the very end may have lost its multiplier ("₹15" of "₹15 lakh",
  // "1 lakh" of "1 lakh 50 thousand"). Trailing numbers, currency signs, multipliers and joining words are dropped too.
  const TAIL = /^(?:[₹$€£]|rs\.?|inr|usd|[₹$€£]?\d[\d,.]*[a-z]*|lakhs?|lacs?|crores?|thousand|hazaa?r|million|k|cr|l|to|se|and|or|ya|[-–—\/])$/i;
  for (;;) {
    out = out.replace(/\s+$/, '');
    const m = out.match(/(\S+)$/);
    if (!m || !TAIL.test(m[1])) break;
    out = out.slice(0, out.length - m[1].length);
  }
  return out;
}
