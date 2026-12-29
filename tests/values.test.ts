import { describe, expect, it } from 'vitest';
import { canonical, isRelativeDate, parseDate, parseMoney, parseNumber, satisfies } from '../src/core/values';

describe('parseMoney: single amounts', () => {
  it.each<[string, number, string]>([
    ['Rs 25,000/-', 25000, 'INR'],
    ['25000 rupees', 25000, 'INR'],
    ['25000rs final', 25000, 'INR'],
    ['INR 2.5L', 250000, 'INR'],
    ['Rs.25000', 25000, 'INR'],
    ['rs500 per page', 500, 'INR'],
    ['₹ 1,00,000', 100000, 'INR'],
    ['₹12,50,000 for the whole app', 1250000, 'INR'],
    ['$500', 500, 'USD'],
    ['dedh lakh', 150000, 'unknown'],
    ['dhai hazaar', 2500, 'unknown'],
    ['paanch hazaar', 5000, 'unknown'],
    ['pachas hazaar tak', 50000, 'unknown'],
    ['saadhe teen lakh', 350000, 'unknown'],
    ['twenty five thousand', 25000, 'unknown'],
    ['one and a half lakh', 150000, 'unknown'],
    ['half a lakh', 50000, 'unknown'],
    ['around a lakh', 100000, 'unknown'],
    ['2 lakh 50 thousand', 250000, 'unknown'],
    ['budget is 25000', 25000, 'unknown'],
  ])('%s', (text, amount, currency) => {
    expect(parseMoney(text)).toEqual({ amount, currency });
  });
});

describe('parseMoney: ranges', () => {
  it.each<[string, number, number]>([
    ['20-25k', 20000, 25000],
    ['between 20 and 25 thousand', 20000, 25000],
    ['1.5L–2L', 150000, 200000],
    ['10k-12k', 10000, 12000],
    ['twenty to twenty five thousand', 20000, 25000],
    ['do se teen lakh', 200000, 300000],
    ['₹20,000 to ₹25,000', 20000, 25000],
    ['80k - 1 lakh', 80000, 100000],
    ['500-1k', 500, 1000],
    ['15000-20000', 15000, 20000],
  ])('%s', (text, amount, hi) => {
    expect(parseMoney(text)).toMatchObject({ amount, hi });
  });
});

describe('parseMoney: picks the money, not the other numbers', () => {
  it('skips the page count in front of the price', () => {
    expect(parseMoney('5-page site for 25k')).toEqual({ amount: 25000, currency: 'unknown' });
  });
  it('does not read the English "do" as two', () => {
    expect(parseMoney('I can do 30k')).toEqual({ amount: 30000, currency: 'unknown' });
  });
  it.each([
    'budget is flexible', 'budget 25', '5 pages', '200 products', 'launch on 15 Jan 2027', '15-01-2027', 'options 10,12,15', 'B2B portal', 'call me on 9876543210',
  ])('returns null for "%s"', (text) => {
    expect(parseMoney(text)).toBeNull();
  });
});

describe('parseNumber', () => {
  it.each<[string, number]>([
    ['5-page', 5], ['five pages', 5], ['twenty five products', 25], ['ninety-nine items', 99],
    ['ek', 1], ['do', 2], ['teen pages', 3], ['do pages chahiye', 2], ['das products', 10],
    ['a dozen', 12], ['half a dozen photos', 6], ['two dozen photos', 24],
    ['1,000 products', 1000], ['5k users', 5000], ['two hundred products', 200],
    ['five pages and 3 rounds of changes', 5],
  ])('%s', (text, n) => {
    expect(parseNumber(text)).toBe(n);
  });
  it('reads five, not the English "do", in "I can do five pages"', () => {
    expect(parseNumber('I can do five pages')).toBe(5);
  });
  it.each(['a few pages', 'a couple of pages', '24/7 support', 'a 3D logo', 'do it properly', 'no one has replied', 'an app for teen users', 'by the 15th'])(
    'returns null for "%s"', (text) => {
      expect(parseNumber(text)).toBeNull();
    });
});

describe('parseDate: exact dates', () => {
  it.each<[string, object]>([
    ['15th of Jan', { day: 15, month: 1 }],
    ['Jan 15th', { day: 15, month: 1 }],
    ['January 15, 2027', { day: 15, month: 1, year: 2027 }],
    ['fifteenth January', { day: 15, month: 1 }],
    ['twenty-first of March', { day: 21, month: 3 }],
    ["15 Jan'27", { day: 15, month: 1, year: 2027 }],
    ['15 Jan’27', { day: 15, month: 1, year: 2027 }],
    ['15 Jan 27', { day: 15, month: 1, year: 2027 }],
    ['15-01-2027', { day: 15, month: 1, year: 2027 }],
    ['2027-01-15', { day: 15, month: 1, year: 2027 }],
    ['15/01', { day: 15, month: 1 }],
    ['05/03', { day: 5, month: 3 }], // dd/mm: 5 March, not May 3
  ])('%s', (text, want) => {
    expect(parseDate(text)).toEqual(want);
  });
  it('does not take the budget or the time as the year', () => {
    expect(parseDate('Deadline 15 Jan, 25k budget')).toEqual({ day: 15, month: 1 });
    expect(parseDate('15 Jan 30 products live')).toEqual({ day: 15, month: 1 });
  });
});

describe('parseDate: ranges and partial dates', () => {
  it.each<[string, object]>([
    ['10-15 Jan', { day: 10, endDay: 15, month: 1 }],
    ['10th to 15th January', { day: 10, endDay: 15, month: 1 }],
    ['Jan 10-15', { day: 10, endDay: 15, month: 1 }],
    ['28 Jan - 5 Feb', { day: 28, month: 1, endDay: 5, endMonth: 2 }],
    ['end of March', { month: 3 }],
    ['March 2027', { month: 3, year: 2027 }],
    ['by the 15th', { day: 15 }],
    ['by the fifteenth', { day: 15 }],
    ['15 tarikh tak', { day: 15 }],
  ])('%s', (text, want) => {
    expect(parseDate(text)).toEqual(want);
  });
});

describe('parseDate: relative dates', () => {
  it.each(['tomorrow', 'next Friday', 'in 2 weeks', 'in two weeks', 'within 10 days', 'kal tak', 'agle hafte', 'do hafte mein', 'end of the month'])(
    '%s', (text) => {
      expect(parseDate(text)).toEqual({ relative: true });
      expect(isRelativeDate(text)).toBe(true);
    });
});

describe('parseDate: not a date', () => {
  it.each(['31 Feb', '01/25', '4-5 pages', '10-12 pages', '1.5 lakh', '24/7 support', 'option 1 may be good', 'we may need a blog', 'fix the 2nd page', 'hello'])(
    'returns null for "%s"', (text) => {
      expect(parseDate(text)).toBeNull();
    });
});

describe('canonical and satisfies', () => {
  it('gives the same value for different spellings, so they do not count as a conflict', () => {
    expect(canonical('money', '₹1,50,000')).toBe(canonical('money', 'dedh lakh'));
    expect(canonical('money', '20-25k')).toBe('20000-25000');
    expect(canonical('date', '15th of Jan')).toBe(canonical('date', '15/01'));
    expect(canonical('number', 'twenty five pages')).toBe('25');
  });
  it('keeps a date range different from its first day', () => {
    expect(canonical('date', '10-15 Jan')).not.toBe(canonical('date', '10 Jan'));
  });
  it('gives null for unreadable values', () => {
    expect(canonical('money', 'flexible')).toBeNull();
    expect(canonical('date', 'whenever')).toBeNull();
    expect(canonical('money', null)).toBeNull();
  });
  it('only an exact date settles a deadline', () => {
    expect(satisfies('date', 'launch on 15 Jan')).toBe(true);
    expect(satisfies('date', 'between 10-15 Jan')).toBe(true);
    expect(satisfies('date', 'end of March')).toBe(false);
    expect(satisfies('date', 'by the 15th')).toBe(false);
    expect(satisfies('date', 'next Friday')).toBe(false);
  });
  it('a page count does not settle a budget', () => {
    expect(satisfies('money', 'budget for 5 pages')).toBe(false);
    expect(satisfies('money', 'dhai lakh for 5 pages')).toBe(true);
  });
});
