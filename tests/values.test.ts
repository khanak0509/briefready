import { describe, expect, it } from 'vitest';
import { parseMoney, parseNumber } from '../src/core/values';

describe('parseMoney: single amounts', () => {
  it.each<[string, number, string]>([
    ['Rs 25,000/-', 25000, 'INR'],
    ['25000 rupees', 25000, 'INR'],
    ['25000rs final', 25000, 'INR'],
    ['INR 2.5L', 250000, 'INR'],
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
    'budget is flexible', 'budget 25', '5 pages', '200 products', 'launch on 15 Jan 2027', '15-01-2027', 'options 10,12,15', 'B2B portal',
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
