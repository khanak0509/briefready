import { parseMoney, parseNumber } from './values';

/**
 * Does `raw` sit inside `text` as a whole number? "50k" is not inside "150k", "50,000" is not inside "₹2,50,000", "5 lakh" is
 * not inside "1.5 lakh", and "₹1" is not inside "₹1,50,000". Found by an outside review (31 Dec): punctuation folding had made
 * those look like matches, so a Confirmed brief could show a different amount from the one the client wrote.
 */
export function boundedIn(raw: string, text: string): boolean {
  const hay = text.toLowerCase().replace(/\s+/g, ' ');
  const needle = raw.toLowerCase().trim().replace(/\s+/g, ' ');
  if (!needle) return false;
  const digit = (c: string | undefined) => !!c && /\d/.test(c);
  const sep = (c: string | undefined) => !!c && /[.,]/.test(c);
  for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + 1)) {
    const j = i + needle.length;
    const leftBad = digit(hay[i - 1]) || (sep(hay[i - 1]) && digit(hay[i - 2]));
    const rightBad = digit(hay[j]) || (sep(hay[j]) && digit(hay[j + 1]));
    if (!leftBad && !rightBad) return true;
  }
  return false;
}

/**
 * The model's stated value has to be the amount or number the quote really contains. A different formatting of the same
 * amount is fine ("25000" for "₹25,000"); a different amount is not, even when its digits happen to occur inside the quote.
 * The evaluator uses the same function, so a wrong displayed value is counted as an error there too.
 */
export function valueMatchesQuote(type: string, raw: string, quote: string): boolean {
  const bounded = boundedIn(raw, quote);
  if (type === 'money') {
    const v = parseMoney(raw), a = parseMoney(quote);
    if (!bounded && !(v && a && v.amount === a.amount)) return false;
    if (v && a && !v.hi && !a.hi && v.amount !== a.amount) return false; // e.g. "50 thousand" taken from "1 lakh 50 thousand"
    return true;
  }
  if (type === 'number') {
    const n = parseNumber(raw);
    return bounded || (n !== null && n === parseNumber(quote));
  }
  return true;
}

/**
 * Does a quote begin or end in the middle of a number or an amount? "5 lakh" taken out of "1.5 lakh", "50,000" out of
 * "₹2,50,000", "₹1" out of "₹1,50,000" and "₹25" out of "₹25 lakh" all read as complete amounts when shown alone. The
 * check uses the original text next to the quote, which `boundedIn` (a check on the quote itself) cannot see.
 */
export function cutsNumber(source: string, ranges: { start: number; end: number }[]): boolean {
  const first = ranges[0], last = ranges[ranges.length - 1];
  const digit = (c: string | undefined) => !!c && /\d/.test(c);
  const sep = (c: string | undefined) => !!c && /[.,]/.test(c);
  const head = source.slice(first.start, first.end).trimStart();
  const tail = source.slice(last.start, last.end).trimEnd();
  if (digit(head[0])) {
    const at = first.end - source.slice(first.start, first.end).length + (source.slice(first.start, first.end).length - head.length);
    const p1 = source[at - 1], p2 = source[at - 2];
    if (digit(p1) || (sep(p1) && digit(p2))) return true;
  }
  if (digit(tail[tail.length - 1])) {
    const at = last.start + tail.length;
    const n1 = source[at], n2 = source[at + 1];
    if (digit(n1) || (sep(n1) && digit(n2))) return true;
    if (/^\s*(?:lakhs?|lacs?|crores?|thousand|hazaa?r|million|cr\b|k\b|l\b|लाख|हजार|हज़ार|करोड़|करोड)/i.test(source.slice(at, at + 12))) return true;
  }
  // "1 lakh | 50 thousand" and "1 crore | 50 lakh": a compound amount cut in two pieces. Whichever piece is quoted alone
  // shows a smaller amount than the client wrote.
  const MULT = '(?:lakhs?|lacs?|crores?|thousand|hazaa?r|k\\b|लाख|हजार|हज़ार|करोड़|करोड)';
  const endsInMult = new RegExp(`${MULT}$`, 'i').test(tail);
  if (endsInMult && new RegExp(`^\\s*(?:and\\s+)?\\d[\\d,.]*\\s*${MULT}`, 'i').test(source.slice(last.start + tail.length, last.start + tail.length + 24))) return true;
  const before = source.slice(Math.max(0, first.start - 24), first.start);
  if (digit(head[0]) && new RegExp(`${MULT}\\s+(?:and\\s+)?$`, 'i').test(before)) return true;
  return false;
}
