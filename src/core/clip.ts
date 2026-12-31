/**
 * The part of a long request that gets read. The cut is moved back to the last line break or sentence end, so it can
 * never land inside a sentence, and so never inside a number or between a number and its multiplier ("₹15" | "lakh",
 * "Budget:₹15" | " lakh", "1 lakh" | "50 thousand"). Whatever sits in the unread tail is reported by the interface as
 * not read, so it shows as Missing, never as a wrong amount. Three outside reviews each found another way a cut inside
 * a sentence could shorten an amount, so this version does not try to recognise numbers at all (31 Dec; pinned by
 * tests/review.test.ts).
 */
export function clipForAnalysis(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  // The unread text starts right after a line break or a sentence end only if the character at the cut is whitespace;
  // otherwise the sentence is still running, so the head must stop at the boundary before it.
  const atBoundary = /\s/.test(text[max]) && /[\n.!?।]/.test(head[head.length - 1] ?? '');
  if (atBoundary) return head;
  const window = head.slice(Math.max(0, max - 1500));
  let cut = -1;
  for (const m of window.matchAll(/\n|[.!?।](?=\s)/g)) cut = m.index! + (m[0] === '\n' ? 0 : 1);
  if (cut >= 0) return head.slice(0, head.length - window.length + cut).replace(/\s+$/, '');
  // No line or sentence end in the last 1,500 characters (one huge block of text): keep only what is certainly whole,
  // by also dropping the last two words.
  return head.replace(/\s+\S*$/, '').replace(/\s+\S+\s*$/, '').replace(/\s+\S+\s*$/, '');
}
