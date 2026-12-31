import { describe, expect, it } from 'vitest';
import { analyze } from '../src/core/verify';
import { parseDate } from '../src/core/values';
import { clipForAnalysis } from '../src/core/clip';
import { maskNoise } from '../src/core/rules';
import { item, proposal } from './helpers';

// Found by an outside review of the repository (31 Dec). Each case was reproduced first, then fixed.
const decision = (r: ReturnType<typeof analyze>, id: string) => r.decisions.find((d) => d.id === id)!;

describe('a stated value has to sit inside its quote as a whole word', () => {
  it('"50k" is not inside "Budget 150k"', () => {
    const r = analyze('Need a website. Budget 150k.', proposal('website', [item('i1', 'budget', 'confirmed', 'budget', ['Budget 150k'], { value: ['money', '50k'] })]));
    expect(decision(r, 'budget').status).toBe('unclear');
  });
  it('the real value still passes', () => {
    const r = analyze('Need a website. Budget 150k.', proposal('website', [item('i1', 'budget', 'confirmed', 'budget', ['Budget 150k'], { value: ['money', '150k'] })]));
    expect(decision(r, 'budget').status).toBe('confirmed');
  });
});

describe('a number in the quote counts even when the model sent no value', () => {
  it('"Budget around 30k" with no value is Unclear', () => {
    const r = analyze('Need a website. Budget around 30k.', proposal('website', [item('i1', 'budget', 'confirmed', 'budget', ['Budget around 30k'])]));
    expect(decision(r, 'budget').status).toBe('unclear');
  });
  it('"budget 10k nahi 12k hai" proposed as excluded is still never "Not needed"', () => {
    const r = analyze('Logo chahiye, budget 10k nahi 12k hai.', proposal('other', [item('i1', 'budget', 'confirmed', 'budget', ['budget 10k nahi 12k hai'], { polarity: 'excluded' })]));
    expect(decision(r, 'budget').status).toBe('unclear');
    expect(r.points[0].polarity).toBe('required');
  });
  it('"5-7 pages" with only "5" as the value is a range, so Unclear', () => {
    const r = analyze('Need a website, 5-7 pages.', proposal('website', [item('i1', 'pages', 'confirmed', 'page_count', ['5-7 pages'], { value: ['number', '5'] })]));
    expect(decision(r, 'page_count').status).toBe('unclear');
  });
});

describe('dates that cannot exist', () => {
  it('29 Feb 2027 is not a date, 29 Feb 2028 is, and 29 Feb with no year stays possible', () => {
    expect(parseDate('29 Feb 2027')).toBeNull();
    expect(parseDate('29 Feb 2028')).not.toBeNull();
    expect(parseDate('29 Feb')).not.toBeNull();
  });
  it('a Confirmed deadline needs a date that exists', () => {
    const r = analyze('Logo. Deadline 29 Feb 2027.', proposal('other', [item('i1', 'date', 'confirmed', 'deadline', ['Deadline 29 Feb 2027'], { value: ['date', '29 Feb 2027'] })]));
    expect(decision(r, 'deadline').status).toBe('unclear');
  });
});

describe('refusing one kind of photo is not refusing all media', () => {
  it('"No stock photos please" leaves the photos decision open', () => {
    const r = analyze('Need a site for my bakery. No stock photos please. 5 pages.', proposal('website', [item('i1', 'feature', 'confirmed', 'media_assets', ['No stock photos please'], { polarity: 'excluded' })]));
    expect(decision(r, 'media_assets').status).toBe('unclear');
  });
  it('"No photos needed" still is a refusal', () => {
    const r = analyze('Need a site for my bakery. No photos needed. 5 pages.', proposal('website', [item('i1', 'feature', 'confirmed', 'media_assets', ['No photos needed'], { polarity: 'excluded' })]));
    expect(decision(r, 'media_assets').status).toBe('confirmed');
    expect(r.points[0].polarity).toBe('excluded');
  });
});

describe('rules-only mode: a labelled field is settled only when it is a bare amount or date', () => {
  const settled = (text: string, id: string) => analyze(text, null).decisions.find((d) => d.id === id)?.status;
  for (const t of ['Budget: ~30k', 'Budget: lagbhag 30k', 'Budget: shayad 2 lakh', 'Budget: 25k negotiable', 'Budget: 50k from our competitor', 'Budget: 25k. Actually make it 30k.', 'Budget: around 30k', 'Budget: 50k if approved', 'Budget: 20k (last project)', 'Budget: 10k nahi 12k hai', 'Budget: 150k, actually 50k', 'Budget: 25k maybe'])
    it(`"${t}" stays Unclear`, () => expect(settled(`Need a website. ${t}`, 'budget')).not.toBe('confirmed'));
  it('dates with doubt or a second date stay Unclear', () => {
    for (const d of ['Deadline: 15 January 2027 pending approval', 'Deadline: 10 Jan, scratch that, 20 Jan', 'Deadline: tentatively 5 Feb'])
      expect(settled(`Need a logo. ${d}`, 'deadline')).not.toBe('confirmed');
  });
  it('"Budget: 25,000" and "Deadline: 12 Jan 2027" are settled', () => {
    expect(settled('Need a website. Budget: 25,000', 'budget')).toBe('confirmed');
    expect(settled('Need a website. Deadline: 12 Jan 2027', 'deadline')).toBe('confirmed');
  });
});

describe('a long paste is cut at a word boundary, never inside a number', () => {
  it('"Budget: ₹15,000" straddling the 6,000 limit is dropped whole, not read as ₹15', () => {
    const text = 'a'.repeat(5988) + '\nBudget: ₹15,000';
    expect(text.length).toBeGreaterThan(6000);
    const clipped = clipForAnalysis(text, 6000);
    expect(clipped.length).toBeLessThanOrEqual(6000);
    expect(clipped).not.toMatch(/₹15\b/);
    const r = analyze(clipped, null);
    expect(r.decisions.find((d) => d.id === 'budget')?.status).not.toBe('confirmed');
  });
  it('short texts and clean cuts are untouched', () => {
    expect(clipForAnalysis('hello', 6000)).toBe('hello');
    expect(clipForAnalysis('ab cd', 2)).toBe('ab');
  });
});

describe('amounts are compared as whole numbers, not as pieces of text', () => {
  const budget = (text: string, value: string) => decision(analyze(text, proposal('website', [item('i1', 'budget', 'confirmed', 'budget', [text], { value: ['money', value] })])), 'budget').status;
  for (const [text, wrong] of [['Budget 1.5 lakh', '5 lakh'], ['Budget 1.25 crore', '25 crore'], ['Budget ₹2,50,000', '50,000'], ['Budget ₹1,50,000', '₹1'], ['Budget 1 lakh 50 thousand', '50 thousand']])
    it(`"${text}" with the model value "${wrong}" is Unclear`, () => expect(budget(text, wrong)).toBe('unclear'));
  for (const [text, right] of [['Budget 1.5 lakh', '1.5 lakh'], ['Budget ₹2,50,000', '₹2,50,000'], ['Budget ₹25,000', '₹25,000'], ['Budget 1 lakh 50 thousand', '1 lakh 50 thousand']])
    it(`"${text}" with the model value "${right}" is still Confirmed`, () => expect(budget(text, right)).toBe('confirmed'));
});

describe('a typed sign-off is masked, a real request after "Thanks," is not', () => {
  it('masks the sign-off and the name, title and contact lines under it', () => {
    const text = 'Need a site.\nBudget: 25,000\n\nThanks,\nPriya Menon\nOperations Manager | Acme Logistics\npriya@acme.in | +91 98765 43210';
    const { masked } = maskNoise(text);
    expect(masked).toContain('Budget: 25,000');
    expect(masked).not.toMatch(/Priya|Acme|98765/);
  });
  it('leaves a requirement written right after "Thanks," alone', () => {
    const text = 'Thanks,\nBudget is 25k and we need 5 pages';
    expect(maskNoise(text).masked).toBe(text);
  });
});
