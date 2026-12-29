import { describe, expect, it } from 'vitest';
import { CORRECTION_RE, HEDGE_RE, PAST_RE, SOFT_RE, VAGUE } from '../src/core/lexicon';
import { analyze } from '../src/core/verify';

const vagueIds = (t: string) => VAGUE.filter((v) => v.re.test(t)).map((v) => v.id);

describe('vague wording is found', () => {
  it.each<[string, string]>([
    ['checkout should be seamless', 'easy'],
    ['an intuitive dashboard', 'easy'],
    ['we want a world-class website', 'worldclass'],
    ['state of the art design', 'worldclass'],
    ['give it a premium feel', 'professional'],
    ['the app must be snappy', 'performance'],
    ['keep it lightweight', 'performance'],
    ['pixel perfect on mobile', 'exact'],
    ['start as soon as you can', 'quick'],
    ['need this ASAP', 'quick'],
    ['will share the logo in a bit', 'quick'],
    ['done in a couple of weeks', 'quick'],
    ['a couple of pages', 'few'],
    ['a decent looking site', 'proper'],
    ['at a reasonable price', 'cheap'],
    ['sasta sa logo chahiye', 'cheap'],
    ['thoda colourful rakhna', 'proper'],
    ['kuch alag chahiye', 'proper'],
    ['ekdum mast design', 'professional'],
    ['site jaldi chahiye', 'quick'],
    ['turant start karo', 'quick'],
    ['same budget as last time', 'same'],
  ])('%s -> %s', (text, id) => {
    expect(vagueIds(text)).toContain(id);
  });
  it('every entry offers two or three distinct readings', () => {
    for (const v of VAGUE) {
      expect(v.readings.length, v.id).toBeGreaterThanOrEqual(2);
      expect(v.readings.length, v.id).toBeLessThanOrEqual(3);
      expect(new Set(v.readings).size, v.id).toBe(v.readings.length);
    }
  });
});

describe('ordinary phrases are not flagged as vague', () => {
  it.each([
    'Good morning, hope you are doing well', 'the best of both worlds', 'Best regards, Anita', 'All the best!',
    'Nice to meet you', 'Last date to register is 15 Jan', 'I run a fast food outlet', 'I have a quick question',
    'a couple of friends told me about you', 'I will send it at best by email', 'aur kuch nahi chahiye',
  ])('%s', (text) => {
    expect(vagueIds(text)).toEqual([]);
  });
  it('a greeting creates no junk points in the full review', () => {
    const r = analyze('Good morning! Last date to register is 15 Jan. Best regards, Ravi', null);
    expect(r.points.filter((p) => p.reasons.some((x) => x.startsWith('vague')))).toEqual([]);
  });
});

describe('past or other-party cues', () => {
  it.each([
    'pehle wale developer ne 40k liye the', 'mere bhai ne 20k mein banwaya', 'my last vendor took 50k',
    'the ex-developer asked for 60k', 'agency ne bola tha 80k', 'usne 50k manga',
  ])('%s', (text) => {
    expect(PAST_RE.test(text)).toBe(true);
  });
  it.each(['Last date to register is 15 Jan', 'sabse pehle logo chahiye', 'pehle design, phir code', 'I am looking for a developer'])(
    'not the past: %s', (text) => {
      expect(PAST_RE.test(text)).toBe(false);
    });
});

describe('hedges, soft wishes and corrections', () => {
  it.each(['shayad blog bhi', 'pata nahi blog chahiye ya nahi', 'pata nhi yaar', 'ho sake toh app bhi', "don't know if we need chat"])(
    'hedge: %s', (text) => {
      expect(HEDGE_RE.test(text)).toBe(true);
    });
  it.each(['payment baad mein dekhenge', 'blog baad me', 'a blog is optional', 'login is not mandatory'])('soft: %s', (text) => {
    expect(SOFT_RE.test(text)).toBe(true);
  });
  it('"not optional" is a firm requirement', () => {
    expect(SOFT_RE.test('payments are not optional')).toBe(false);
  });
  it.each(['make it 30k', 'change it to 6 pages', "now it's 20 Jan", 'update: budget is 40k', 'actually 5 pages'])('correction: %s', (text) => {
    expect(CORRECTION_RE.test(text)).toBe(true);
  });
  it.each(['make it modern', 'I want to update the menu myself'])('not a correction: %s', (text) => {
    expect(CORRECTION_RE.test(text)).toBe(false);
  });
});
