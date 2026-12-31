// Read amounts, numbers and dates the way Indian clients write them: "25k", "1,00,000", "dedh lakh", "20-25k",
// "15/01", "10 tarikh", "२० फरवरी".
// Used by verify.ts to (a) check that a value the model states is readable, (b) compare two values for conflicts
// (canonical), (c) decide whether a quote holds what a decision needs (satisfies), and by rules.ts for labelled fields.
// The rule throughout: when it is not sure it returns null, and null means Unclear plus a question, never a guess.
// "budget 25" could be 25 or 25k, so it is not money. "01/25" could be dd/mm or mm/dd, so it is not a date.
// Pinned by tests/values.test.ts and tests/edge.test.ts ('values: the way Indian clients write them').

import { RELATIVE_DATE_RE } from './lexicon';

// `hi` is set for a range ("15-20k"); amount is then the low end. `currency` is read and compared when two budgets are checked for a conflict (verify.ts, markConflicts).
export interface Money { amount: number; hi?: number; currency: 'INR' | 'USD' | 'unknown' }
// endDay/endMonth are only set for ranges such as "10-15 Jan"
export interface DateVal { day?: number; month?: number; year?: number; endDay?: number; endMonth?: number; relative?: boolean }

const MULT: Record<string, number> = {
  k: 1e3, l: 1e5, cr: 1e7, m: 1e6,
  hundred: 1e2, sau: 1e2, thousand: 1e3, hazaar: 1e3, hazar: 1e3, hajaar: 1e3, hajar: 1e3,
  lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5, crore: 1e7, crores: 1e7, million: 1e6, 'लाख': 1e5, 'हजार': 1e3, 'हज़ार': 1e3, 'करोड़': 1e7, 'करोड': 1e7,
};
// Longest first, so "lakhs" is not read as "lakh" + "s". k, l, cr and m are only valid right after digits (see AMOUNT).
const LONG_MULT = 'hundred|sau|thousand|hazaar|hazar|hajaar|hajar|lakhs?|lacs?|crores?|million|लाख|हजार|हज़ार|करोड़|करोड';

const ONES: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const WORDS: Record<string, number> = {
  ...ONES, ...TENS,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10,
  pandrah: 15, bees: 20, pachees: 25, pachis: 25, tees: 30, chalis: 40, pachaas: 50, pachas: 50,
  // Hindi has single words for these fractions: "dedh lakh" = 1.5 lakh, "dhai hazaar" = 2.5 thousand
  dedh: 1.5, dhai: 2.5, adhai: 2.5, aadha: 0.5,
};
const alt = (o: Record<string, number>, skip = '') =>
  Object.keys(o).filter((w) => w !== skip).sort((x, y) => y.length - x.length).join('|');
// "do" is also English, so it is matched separately: "I can do 30k" must not turn into 2 (tests/values.test.ts,
// 'does not read the English "do" as two'). The lookbehind skips "do" after words like can, will, to, I, we.
const WORD_NUM =
  `(?:(?:${alt(TENS)})[\\s-]+(?:${alt(ONES)})|saa?dhe\\s+(?:${alt(WORDS)})|sa+[vw]a(?:\\s+(?:${alt(WORDS)}))?|paune?\\s+(?:${alt(WORDS)})|half\\s+an?|(?<!\\b(?:can|could|will|would|should|must|to|i|we|you|please|pls)\\s+)do|(?:${alt(WORDS, 'do')}))(?:\\s+and\\s+a\\s+half)?`;

/** "twenty five" -> 25, "one and a half" -> 1.5, "saadhe teen" -> 3.5 */
function wordValue(w: string): number {
  if (/^half\s+an?$/.test(w)) return 0.5;
  // "sava lakh" = 1.25 lakh, "sava do lakh" = 2.25 lakh (a quarter more); "paune do lakh" = 1.75 lakh (a quarter less)
  const quarter = w.match(/^(sa+[vw]a|paune?)(?:\s+(.+))?$/);
  if (quarter) return (quarter[2] ? wordValue(quarter[2]) : 1) + (quarter[1].startsWith('p') ? -0.25 : 0.25);
  let n = /\s+and\s+a\s+half$/.test(w) || /^saa?dhe\s/.test(w) ? 0.5 : 0;
  for (const part of w.replace(/\s+and\s+a\s+half$/, '').split(/[\s-]+/)) n += WORDS[part] ?? 0;
  return n;
}

// 25000 | 25,000 | 1,00,000 (Indian grouping) | 2.5   but not the list "10,12,15"
const DIGITS = '(?:\\d{1,3}(?:,\\d{2,3})*,\\d{3}|\\d+)(?:\\.\\d+)?';
const CUR_PRE = '(?:₹|\\brs\\.?|\\binr|\\$|\\busd)';
const CUR_POST = '(?:\\/-|rs\\b|rupees?\\b|rupa(?:y|iy)[ae]\\b|inr\\b|usd\\b|dollars?\\b)';
// One amount, as a regex with six groups. The numbers are the ones readAmounts uses:
//   1 currency prefix (₹, Rs., $)    2 digits    3 multiplier after digits (k, lakh, cr)
//   4 number in words ("twenty five", "dedh")    5 multiplier after words ("dedh lakh")
//   6 currency suffix ("/-", "rupees")
// The lookbehind and lookahead keep it from biting into a longer token: no match inside "abc25" or "25abc".
// Phone numbers and bare numbers that are not money are filtered afterwards by isBareAmount.
const AMOUNT =
  `(${CUR_PRE}\\s*)?(?:(?:(?<=${CUR_PRE}\\s*)|(?<![a-z\\d.,]))(${DIGITS})(?:\\s*(${LONG_MULT}|k|cr|l|m))?|\\b(${WORD_NUM}|an?(?=\\s+(?:${LONG_MULT})))(?:[\\s-]+(${LONG_MULT}))?)` +
  `(?=\\s*${CUR_POST}|(?![a-z\\d]|[.,]\\d))(\\s*${CUR_POST})?`;

// `marked` = the text itself says it is money (a multiplier, a currency sign or word); a bare "15000" is not marked.
interface Amount { base: number; mult: number; start: number; end: number; marked: boolean; prefixed: boolean; word: boolean }

function readAmounts(s: string): Amount[] {
  const out: Amount[] = [];
  for (const m of s.matchAll(new RegExp(AMOUNT, 'g'))) {
    const mult = MULT[m[3] ?? m[5]] ?? 1;
    const base = m[2] ? parseFloat(m[2].replace(/,/g, '')) : /^an?$/.test(m[4]) ? 1 : wordValue(m[4]);
    const cur: Amount = {
      base, mult, start: m.index, end: m.index + m[0].length,
      marked: mult > 1 || !!m[1] || !!m[6], prefixed: !!m[1], word: !m[2],
    };
    // "2 lakh 50 thousand" is one amount, written in two pieces
    const prev = out[out.length - 1];
    if (prev && mult > 1 && mult < prev.mult && base * mult < prev.mult && !cur.prefixed && /^\s+$/.test(s.slice(prev.end, cur.start))) {
      prev.base = (prev.base * prev.mult + base * mult) / mult;
      prev.mult = mult;
      prev.end = cur.end;
    } else out.push(cur);
  }
  return out;
}

// A number followed by one of these is counting something, not paying: "5 pages", "3 rounds", "30%". Also used to
// keep a day-and-month from swallowing a count ("15 Jan 30 products").
const UNIT = '(?:-?\\s*(?:pages?|screens?|sections?|days?|weeks?|months?|years?|hours?|hrs?|mins?|minutes?|products?|users?|items?|photos?|images?|people|rounds?|revisions?|words?|din|hafte|mahine)\\b|\\s*%)';
const JOIN = /^\s*(?:[–—-]|to|se)\s*$/;

/**
 * The money in a quote, or null. A marked amount ("25k", "₹25,000", "dedh lakh") wins; a bare number counts only
 * if it is plausibly money (isBareAmount). Ranges give amount and hi ("15-20k", "between 20 and 25 thousand").
 */
export function parseMoney(raw: string): Money | null {
  const s = raw.toLowerCase();
  const currency: Money['currency'] = /₹|\brs(?=[\s\d.]|$)|\drs\b|\binr|rupee|rupa(?:y|iy)|\/-/.test(s) ? 'INR' : /\$|\busd|dollar/.test(s) ? 'USD' : 'unknown';
  const all = readAmounts(s);

  // Ranges first: "20-25k", "1.5L–2L", "between 20 and 25 thousand"
  for (let i = 0; i + 1 < all.length; i++) {
    const [a, b] = [all[i], all[i + 1]];
    const gap = s.slice(a.end, b.start);
    const between = /\bbetween\s*$/.test(s.slice(0, a.start)) && /^\s*(?:and|&)\s*$/.test(gap);
    const bothBig = isBareAmount(s, a) && isBareAmount(s, b) && a.base >= 1000 && a.base < b.base; // "15000-20000"
    if (!(JOIN.test(gap) || between) || !(a.marked || b.marked || bothBig)) continue;
    // in "20-25k" the k belongs to both numbers; in "500-1k" it does not
    const lowMult = a.mult === 1 && b.mult > 1 && a.base < b.base ? b.mult : a.mult;
    const pair = [Math.round(a.base * lowMult), Math.round(b.base * b.mult)];
    return { amount: Math.min(...pair), hi: Math.max(...pair), currency };
  }

  const one = all.find((x) => x.marked) ?? all.find((x) => isBareAmount(s, x));
  return one ? { amount: Math.round(one.base * one.mult), currency } : null;
}

/**
 * A plain number is only money if it is big enough and is not counting something or part of a date.
 * Under 100 is never guessed ("budget 25"), and 1e9 or more is a phone number (tests/values.test.ts, 'parseMoney:
 * picks the money, not the other numbers'). A bare 2027 after "Jan" or "15/01/" is the year of a date.
 */
function isBareAmount(s: string, x: Amount): boolean {
  if (x.word || x.base < 100) return false; // "budget 25" could mean 25 or 25k: do not guess
  if (x.base >= 1e9) return false; // a phone number
  if (new RegExp(`^${UNIT}`).test(s.slice(x.end))) return false;
  return !(/^20\d\d$/.test(String(x.base)) && new RegExp(`(?:${MON}[\\s,'’]*|\\d[/.-])$`).test(s.slice(0, x.start)));
}

// Things that look like a count but are not: "24/7", "3D", "15th", "no one", "teen users"
const NOT_A_COUNT = /\b24\s*[x/]\s*7\b|\b[23]d\b|\b\d+(?:st|nd|rd|th)\b|\b(?:no|any|every|some|this|that|which|each|the|good|new)[\s-]+one\b|\bone of\b|\bteen(?=[\s-]+(?:users?|girls?|boys?|audience|age|customers?))/g;
const COUNT_RE = new RegExp(
  `(?<![a-z\\d.,])(${DIGITS})(?:\\s*(k\\b|dozen|${LONG_MULT}))?|\\b(${WORD_NUM}|an?(?=\\s+(?:dozen|hundred|thousand)))\\b(?:[\\s-]+(dozen|${LONG_MULT})\\b)?`, 'g');

/**
 * First count in the text ("5 pages, 3 rounds" gives 5). Vague words ("a few", "a couple") are not numbers, so they
 * give null and the decision stays Unclear. Dozens count: "two dozen" is 24.
 */
export function parseNumber(raw: string): number | null {
  const s = raw.toLowerCase().replace(NOT_A_COUNT, (m) => ' '.repeat(m.length));
  for (const m of s.matchAll(COUNT_RE)) {
    // "do" alone or before a noun is Hindi two; "do it", "do not", "do you" is English
    if (m[3] === 'do' && !/^\s*$|^[\s-]+(?:pages?|screens?|sections?|rounds?|revisions?|designs?|logos?|baar|din|hafte|mahine|log)\b/.test(s.slice(m.index + 2)) && !m[4]) continue;
    const base = m[1] ? parseFloat(m[1].replace(/,/g, '')) : /^an?$/.test(m[3]) ? 1 : wordValue(m[3]);
    const unit = m[2] ?? m[4];
    return base * (unit === 'dozen' ? 12 : MULT[unit] ?? 1);
  }
  return null;
}

// ---- dates ----
// Day and month are read exactly or not at all. A date the client left incomplete ("end of March") is returned with
// only a month, and satisfies() then refuses to let it settle a deadline.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const monthNo = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;

// "fifteenth" -> "15th", so the patterns below only have to know digits
const ORDINALS: Record<string, number> = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
  eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
  eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30,
};
const ORDINAL_RE = new RegExp(`\\b(?:(twenty|thirty)[\\s-]+)?(${alt(ORDINALS)})\\b`, 'g');
const ordinalsToDigits = (s: string) => s.replace(ORDINAL_RE, (_, tens, o) => `${(tens ? TENS[tens] : 0) + ORDINALS[o]}th`);

const TH = '(?:\\s?(?:st|nd|rd|th))?';
const DAY = `(\\d{1,2})${TH}`;
const TO = '\\s*(?:-|–|—|to|and|se)\\s*';
// 2027 | '27 | 27, but not the 25 of "15 Jan, 25k" or the 30 of "15 Jan 30 products"
const YEAR = `(?:[\\s,]*(20\\d\\d)\\b|\\s*['’]\\s?(\\d{2})\\b|\\s+(2[4-9]|3\\d)\\b(?!${UNIT}|\\s*(?:k|l|am|pm|:|${LONG_MULT})\\b|[.,:]\\d))?`;
// "may" is also a verb: "option 1 may be good"
const MONTH = `${MON}\\b(?!(?<=\\bmay)\\s+(?:be|need|want|also|have|not|require|change|take|like|add|ask)\\b)\\.?`;
const NOT_COUNT = `(?!${UNIT}|[\\d.,]*(?:k|l)\\b)`;

// February is 29 because the year is often not written, so 29 Feb is not called impossible.
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** Drops impossible dates (31 Feb) instead of returning them. */
function valid(d: DateVal): DateVal | null {
  // With a year written, February has 28 or 29 days; without one we cannot tell, so 29 Feb stays possible.
  const leap = d.year === undefined || (d.year % 4 === 0 && (d.year % 100 !== 0 || d.year % 400 === 0));
  const ok = (day?: number, month?: number) =>
    day === undefined || (day >= 1 && day <= (month === 2 && !leap ? 28 : month ? DAYS_IN[month - 1] ?? 0 : 31));
  if (d.month !== undefined && (d.month < 1 || d.month > 12)) return null;
  return ok(d.day, d.month) && ok(d.endDay, d.endMonth ?? d.month) ? d : null;
}
const yearOf = (...ys: (string | undefined)[]) => {
  const y = ys.find(Boolean);
  return y ? (y.length === 2 ? 2000 + +y : +y) : undefined;
};

const HI_MONTHS: [string, string][] = [
  ['जनवरी', 'jan'], ['फ़रवरी', 'feb'], ['फरवरी', 'feb'], ['मार्च', 'mar'], ['अप्रैल', 'apr'], ['मई', 'may'], ['जून', 'jun'],
  ['जुलाई', 'jul'], ['अगस्त', 'aug'], ['सितंबर', 'sep'], ['सितम्बर', 'sep'], ['अक्टूबर', 'oct'], ['नवंबर', 'nov'],
  ['नवम्बर', 'nov'], ['दिसंबर', 'dec'], ['दिसम्बर', 'dec'],
];
/** Devanagari month names and digits become the English ones the patterns below know. */
const latinise = (s: string) => HI_MONTHS.reduce((t, [hi, en]) => t.split(hi).join(` ${en} `), s)
  .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966));

/**
 * The date in a quote, or null. Patterns run from the most specific (ranges, day + month + year) to the loosest, and
 * the first that fits wins. 15/01 and 15-01-2027 are read as dd/mm, the Indian order. 01/25 is therefore not a date
 * for us: it returns null and is asked about, never silently flipped to mm/dd.
 * A relative date ("next month ki 10 tarikh", "kal tak") comes back as { relative: true } before the day-only rule
 * gets a look, so it can never settle a deadline: tester 2's launch date is a question for the client, not a fact.
 */
export function parseDate(raw: string): DateVal | null {
  const s = ordinalsToDigits(latinise(raw.toLowerCase()).replace(/\s+/g, ' '));
  const find = (re: string) => s.match(new RegExp(re));
  let m: RegExpMatchArray | null;

  // ranges: "28 Jan - 5 Feb", "10-15 Jan", "Jan 10-15"
  if ((m = find(`\\b${DAY}\\s*${MONTH}${TO}${DAY}\\s*${MONTH}${YEAR}`)))
    return valid({ day: +m[1], month: monthNo(m[2]), endDay: +m[3], endMonth: monthNo(m[4]), year: yearOf(m[5], m[6], m[7]) });
  if ((m = find(`\\b${DAY}${TO}${DAY}\\s*(?:of\\s+)?${MONTH}${YEAR}`)))
    return valid({ day: +m[1], endDay: +m[2], month: monthNo(m[3]), year: yearOf(m[4], m[5], m[6]) });
  if ((m = find(`\\b${MONTH}\\s+${DAY}${TO}${DAY}\\b${NOT_COUNT}${YEAR}`)))
    return valid({ day: +m[2], endDay: +m[3], month: monthNo(m[1]), year: yearOf(m[4], m[5], m[6]) });

  // "15th of Jan", "15 Jan'27"
  if ((m = find(`\\b${DAY}\\s*(?:of\\s+)?${MONTH}${YEAR}`)))
    return valid({ day: +m[1], month: monthNo(m[2]), year: yearOf(m[3], m[4], m[5]) });
  // "Jan 15th", "January 15, 2027"
  if ((m = find(`\\b${MONTH}\\s+${DAY}\\b${NOT_COUNT}${YEAR}`)))
    return valid({ day: +m[2], month: monthNo(m[1]), year: yearOf(m[3], m[4], m[5]) });

  // 2027-01-15 can only be read one way
  if ((m = find('\\b(20\\d\\d)-(\\d\\d)-(\\d\\d)\\b'))) return valid({ day: +m[3], month: +m[2], year: +m[1] });
  // numeric with a year: 15-01-2027, 15/1/27, 15.01.2027
  if ((m = find('(?<![\\d./-])(\\d{1,2})([/.-])(\\d{1,2})\\2(20\\d\\d|\\d\\d)(?![\\d/-])')))
    return valid({ day: +m[1], month: +m[3], year: yearOf(m[4]) });
  // numeric without a year: 15/01 or 15-01. "4-5 pages", "2.5" and "24/7" are not dates.
  if ((m = find(`(?<![\\d./-])(?!24/7\\b)(\\d{1,2})(?:/(\\d{1,2})|-(0\\d))(?![\\d/-])${NOT_COUNT}`)))
    return valid({ day: +m[1], month: +(m[2] ?? m[3]) });

  // month only: "March 2027", "Jan'27", "end of March" (the exact day is not known, so it is left out)
  if ((m = find(`\\b${MON}(?:[\\s,]+(20\\d\\d)|\\s?['’]\\s?(\\d{2}))\\b`)))
    return { month: monthNo(m[1]), year: yearOf(m[2], m[3]) };
  if ((m = find(`(?:\\b(?:in|by|before|until|till|end of|start of|beginning of|middle of|mid|early|late)[\\s-]+|^\\W*)${MONTH}(?=\\W|$)`)))
    return { month: monthNo(m[1]) };

  if (RELATIVE_DATE_RE.test(s)) return { relative: true };

  // day only: "by the 15th", "15 tarikh tak". Not "the 2nd page".
  if ((m = find('(?:\\b(?:by|before|on|till|until|friday|monday|tuesday|wednesday|thursday|saturday|sunday)\\s+(?:the\\s+)?|^\\W*(?:the\\s+)?)(\\d{1,2})\\s?(?:st|nd|rd|th)\\b(?=\\s*(?:$|[.,;!?)]|tak\\b|please\\b|pls\\b|at\\b|if\\b|or\\b|and\\b|but\\b))'))
    ?? (m = find('\\b(\\d{1,2})\\s*(?:tarikh|tareekh)\\b')))
    return valid({ day: +m[1] });
  return null;
}

/**
 * A comparable form of a value, or null when it cannot be read. Two spellings of one thing give one string: "25k" and
 * "25,000" are "25000", "15 Jan 2027" and "15/01/2027" are "2027-01-15". markConflicts compares these strings. A date
 * with no year is "*-01-15", so "15 Jan" and "15 Jan 2027" do not match; a relative date is the string "relative".
 * Tested in tests/values.test.ts, 'canonical and satisfies'.
 */
export function canonical(type: string, raw: string | null): string | null {
  if (!raw) return null;
  if (type === 'money') {
    const m = parseMoney(raw);
    if (!m) return null;
    return m.hi ? `${m.amount}-${m.hi}` : `${m.amount}`;
  }
  if (type === 'number') {
    const n = parseNumber(raw);
    return n === null ? null : String(n);
  }
  if (type === 'date') {
    const d = parseDate(raw);
    if (!d) return null;
    if (d.relative) return 'relative';
    const two = (n?: number) => String(n ?? 0).padStart(2, '0');
    const end = d.endDay ? `..${two(d.endMonth ?? d.month)}-${two(d.endDay)}` : '';
    return `${d.year ?? '*'}-${two(d.month)}-${two(d.day)}${end}`;
  }
  return raw.trim().toLowerCase();
}

export function isRelativeDate(raw: string): boolean {
  const d = parseDate(raw);
  return !!d && !!d.relative;
}

/**
 * Does this quote contain the kind of answer a decision needs? `requires` comes from the checklist (decisions.ts).
 * A page count does not settle a budget, and only a full day and month settles a deadline
 * (tests/values.test.ts, 'only an exact date settles a deadline', 'a page count does not settle a budget').
 */
export function satisfies(requires: string, quote: string): boolean {
  switch (requires) {
    case 'any': return true;
    case 'number': return parseNumber(quote) !== null;
    case 'money': return parseMoney(quote) !== null;
    // "end of March" and "by the 15th" are readable but not exact, so they do not settle a deadline
    case 'date': { const d = parseDate(quote); return !!d && !!d.day && !!d.month; }
    case 'list': return /,|\band\b|\/|\bor\b|&|\+|\n|\(/.test(quote) || parseNumber(quote) !== null;
    default: return true;
  }
}
