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
