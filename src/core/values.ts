// Read amounts, numbers and dates the way Indian clients write them.
// Used to (a) check a stated value, (b) compare two values for conflicts, (c) sort. Never to invent.

import { RELATIVE_DATE_RE } from './lexicon';

export interface Money { amount: number; hi?: number; currency: 'INR' | 'USD' | 'unknown' }
export interface DateVal { day?: number; month?: number; year?: number; relative?: boolean }

const MULT: Record<string, number> = {
  k: 1e3, thousand: 1e3, hazaar: 1e3, hazar: 1e3, l: 1e5, lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5,
  cr: 1e7, crore: 1e7, crores: 1e7, m: 1e6, million: 1e6,
};

export function parseMoney(raw: string): Money | null {
  const s = raw.toLowerCase();
  const cur: Money['currency'] = /₹|\brs\b|\brs\.|\binr\b|rupee|rupay|\/-/.test(s) ? 'INR' : /\$|\busd\b|dollar/.test(s) ? 'USD' : 'unknown';
  const re = /(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|hazaar|hazar|lakhs?|lacs?|l|crores?|cr|million|m)?\b/g;
  const nums: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const base = parseFloat(m[1].replace(/,/g, ''));
    if (Number.isNaN(base)) continue;
    nums.push(base * (m[2] ? MULT[m[2]] : 1));
  }
  if (!nums.length) return null;
  // "1.5L-2L" -> range; two numbers joined by a dash or "to"
  if (nums.length >= 2 && /[–—-]|\bto\b/.test(s)) {
    return { amount: Math.min(nums[0], nums[1]), hi: Math.max(nums[0], nums[1]), currency: cur };
  }
  return { amount: nums[0], currency: cur };
}

const WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  ek: 1, do: 2, teen: 3, char: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10,
};

export function parseNumber(raw: string): number | null {
  const s = raw.toLowerCase();
  const d = s.match(/\d+(?:\.\d+)?/);
  if (d) return parseFloat(d[0]);
  for (const w of s.split(/[^a-z]+/)) if (w in WORDS) return WORDS[w];
  return null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const monthNo = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;
const fullYear = (y?: string) => (y ? (y.length === 2 ? 2000 + parseInt(y, 10) : parseInt(y, 10)) : undefined);

export function parseDate(raw: string): DateVal | null {
  const s = raw.toLowerCase();
  let m = s.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:of\\s+)?${MON}\\b[\\s,'’]*(\\d{2,4})?`));
  if (m) return { day: +m[1], month: monthNo(m[2]), year: fullYear(m[3]) };
  m = s.match(new RegExp(`\\b${MON}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:[\\s,'’]+(\\d{2,4}))?`));
  if (m) return { day: +m[2], month: monthNo(m[1]), year: fullYear(m[3]) };
  m = s.match(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/);
  if (m && +m[1] <= 31 && +m[2] <= 12) return { day: +m[1], month: +m[2], year: fullYear(m[3]) }; // dd/mm
  m = s.match(new RegExp(`\\b${MON}['’]\\s?(\\d{2,4})\\b`));
  if (m) return { month: monthNo(m[1]), year: fullYear(m[2]) };
  if (RELATIVE_DATE_RE.test(s)) return { relative: true };
  return null;
}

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
    return `${d.year ?? '*'}-${String(d.month ?? 0).padStart(2, '0')}-${String(d.day ?? 0).padStart(2, '0')}`;
  }
  return raw.trim().toLowerCase();
}

export function isRelativeDate(raw: string): boolean {
  const d = parseDate(raw);
  return !!d && !!d.relative;
}

/** Does this quote contain the kind of answer a decision needs? */
export function satisfies(requires: string, quote: string): boolean {
  switch (requires) {
    case 'any': return true;
    case 'number': return parseNumber(quote) !== null;
    case 'money': return parseMoney(quote) !== null;
    case 'date': { const d = parseDate(quote); return !!d && !d.relative; }
    case 'list': return /,|\band\b|\/|\bor\b|&|\+|\n|\(/.test(quote) || parseNumber(quote) !== null;
    default: return true;
  }
}
