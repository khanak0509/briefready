import { describe, expect, it } from 'vitest';
import { clauseAt, segments } from '../src/core/clauses';
import { analyzeContext } from '../src/core/context';
import { analyze } from '../src/core/verify';
import { item, proposal } from './helpers';

const clauses = (t: string) => segments(t).map((s) => t.slice(s.start, s.end).trim());

describe('clause splitting', () => {
  it.each<[string, string[]]>([
    ['Budget is Rs. 25,000 only. Need it fast', ['Budget is Rs. 25,000 only', 'Need it fast']],
    ['No blog but a contact form', ['No blog', 'a contact form']],
    ['blog nahi chahiye lekin contact form chahiye', ['blog nahi chahiye', 'contact form chahiye']],
    ['blog nahi chahiye par contact form chahiye', ['blog nahi chahiye', 'contact form chahiye']],
    ['website par menu dikhana hai', ['website par menu dikhana hai']],
    ['1) logo 2) banner 3) business card', ['logo', 'banner', 'business card']],
    ['1. Home page\n2. Menu page', ['Home page', 'Menu page']],
    ['Need:\n- blog\n- contact form', ['Need:', 'blog', 'contact form']],
    ['Need:\n* blog\n* contact form', ['Need:', 'blog', 'contact form']],
    ['• logo • banner', ['logo', 'banner']],
    ['no blog; add a gallery', ['no blog', 'add a gallery']],
    ['a gallery and also a contact form', ['a gallery', 'a contact form']],
    ['I like blue & we need a logo', ['I like blue', 'we need a logo']],
    ['About & Contact pages', ['About & Contact pages']],
    ['Blog - not needed', ['Blog - not needed']],
    ['a small site (up to 5) pages', ['a small site (up to 5) pages']],
    ['Flat No. 5 is our office', ['Flat No. 5 is our office']],
  ])('%s', (text, want) => {
    expect(clauses(text)).toEqual(want);
  });
  it('a position on the word "but" belongs to the clause after it', () => {
    const t = 'No blog but a form. Thanks a lot';
    const c = clauseAt(segments(t), t.indexOf('but'));
    expect(t.slice(c.start, c.end)).toBe('a form');
  });
});

/** What the words around `quote` do to it inside the message `text`. */
function ctx(text: string, quote: string) {
  const start = text.indexOf(quote);
  if (start < 0) throw new Error(`"${quote}" is not in "${text}"`);
  return analyzeContext(text, segments(text), [{ start, end: start + quote.length }]);
}

describe('negation: ruled out', () => {
  it.each<[string, string]>([
    ["I don't need online payments", 'online payments'],
    ['I don’t need online payments', 'online payments'], // curly apostrophe from a phone
    ['no blog but a contact form', 'blog'],
    ['no need for a logo, I\'ll send mine', 'a logo'],
    ['We do not want a blog, chat or login', 'login'],
    ['A blog is not needed for now', 'A blog'],
    ["Login isn't required", 'Login'],
    ['Please don\'t add a chat widget', 'chat widget'],
    ['online payment nahi chahiye, baad mein dekhenge', 'online payment'],
    ['blog section nhi chahiye', 'blog'],
    ['There is no need for a blog', 'a blog'],
    ['chat mat banao', 'chat'],
    ['login nahi karna hai', 'login'],
    ['bina login ke chalega', 'login'],
    ['max 5 pages, no blog', 'blog'],
    ['no blog within the app', 'blog'],
    ['blog nahi chahiye', 'blog nahi chahiye'], // cue inside the quote
  ])('%s -> %s', (text, quote) => {
    expect(ctx(text, quote)).toMatchObject({ negated: true, limit: false });
  });
});

describe('negation: not ruled out', () => {
  it.each<[string, string]>([
    ['no blog but a contact form', 'contact form'],
    ['No blog, however a gallery is a must', 'a gallery'],
    ['blog nahi chahiye lekin contact form chahiye', 'contact form'],
    ['blog nahi chahiye par contact form chahiye', 'contact form'],
    ['no need for a blog, only a contact form', 'contact form'],
    ['no blog, contact form is needed', 'contact form'],
    ['blog not needed, gallery yes', 'gallery'],
    ['blog nahi chahiye, gallery chahiye', 'gallery'],
    ['No login, 5 pages, budget 20k', '5 pages'],
    ['No login, budget 20k', 'budget 20k'],
    ["no need for a logo, I'll send mine", "I'll send mine"],
    ['not without a contact form', 'contact form'],
    ["We can't do without online booking", 'online booking'],
    ['payment gateway ke bina nahi chalega', 'payment gateway'],
    ['payment chahiye blog nahi', 'payment'],
    ['Please do not forget the gallery', 'gallery'],
    ['No, we need a blog', 'a blog'],
    ['we sell yoga mats and one yoga mat stand', 'yoga'],
    ['No problem, add a map', 'a map'],
    ['We have no website at the moment', 'website'],
    ['There is no logo yet, you design it', 'logo'],
  ])('%s -> %s', (text, quote) => {
    expect(ctx(text, quote).negated).toBe(false);
  });
});

describe('limits are not exclusions', () => {
  it.each<[string, string]>([
    ['No more than 5 pages', '5 pages'],
    ['No more than 5 pages', 'No more than 5 pages'],
    ['at most 5 pages', '5 pages'],
    ['up to 6 pages', '6 pages'],
    ['We cannot exceed 30k', '30k'],
    ['We can’t exceed ₹30k', '₹30k'],
    ['max 5 pages', '5 pages'],
    ['5 pages max', '5 pages'],
    ["I don't want to spend more than 30k", '30k'],
    ['30k se zyada nahi', '30k'],
    ['no blog, max 5 pages', '5 pages'],
  ])('%s -> %s', (text, quote) => {
    expect(ctx(text, quote)).toMatchObject({ negated: false, limit: true });
  });
});

describe('doubt and optional wishes', () => {
  it.each<[string, string]>([
    ['Not sure we need a blog', 'a blog'],
    ["I don't think we need payments", 'payments'],
    ['pata nahi blog chahiye', 'blog'],
    ['a gallery, if possible', 'a gallery'],
  ])('hedged, not excluded: %s', (text, quote) => {
    expect(ctx(text, quote)).toMatchObject({ hedged: true, negated: false });
  });
  it('optional is soft, not excluded', () => {
    expect(ctx('Blog is optional', 'Blog')).toMatchObject({ soft: 'optional', negated: false });
  });
  it('"not optional" is neither soft nor excluded', () => {
    expect(ctx('Online payments are not optional', 'Online payments')).toMatchObject({ soft: null, negated: false });
  });
  it('an optional item does not soften the next one', () => {
    expect(ctx('Blog is optional, contact form is needed', 'contact form').soft).toBeNull();
  });
  it('"baad mein dekhenge" after the comma still softens the item', () => {
    expect(ctx('online payment nahi chahiye, baad mein dekhenge', 'online payment').soft).toBe('baad mein dekhenge');
  });
  it('a hedge about the deadline does not reach the item before the comma', () => {
    expect(ctx('online payment chahiye, jaldi ho sake to accha', 'online payment').hedged).toBe(false);
  });
});

describe('past prices and corrections', () => {
  it('drops only the price of the other party', () => {
    const t = 'Agency quoted 60k, I can do 30k';
    expect(ctx(t, '60k').past).not.toBeNull();
    expect(ctx(t, '30k').past).toBeNull();
  });
  it('finds the cue when it is part of the quote', () => {
    expect(ctx('my last developer charged ₹40,000', 'my last developer charged ₹40,000').past).not.toBeNull();
  });
  it('pehle wale developer ne 40k liya, mera budget 25k hai', () => {
    const t = 'pehle wale developer ne 40k liya, mera budget 25k hai';
    expect(ctx(t, '40k').past).not.toBeNull();
    expect(ctx(t, '25k').past).toBeNull();
  });
  it.each<[string, string]>([
    ['Budget is 25k, actually 30k', '30k'], ['make it 6 pages', '6 pages'], ['change to 20 Jan', '20 Jan'],
    ["now it's 40k", '40k'], ['now it’s 40k', '40k'], ['update: deadline is 20 Jan', '20 Jan'],
  ])('correction: %s', (text, quote) => {
    expect(ctx(text, quote).correction).toBe(true);
  });
  it('a normal first statement is not a correction', () => {
    expect(ctx('Budget is 25k. Make it modern', '25k').correction).toBe(false);
  });
});

describe('whole review on realistic messages', () => {
  const at = (r: ReturnType<typeof analyze>, id: string) => r.points.find((p) => p.decisionId === id && p.source === 'model')!;
  it('"no blog but a contact form": one excluded, one required, and the quote shows the "no"', () => {
    const r = analyze('Hi, website for my cafe. No blog but a contact form please.', proposal('website', [
      item('a', 'feature', 'confirmed', 'cms_updates', ['blog']),
      item('b', 'feature', 'confirmed', 'features', ['contact form']),
    ]));
    expect(at(r, 'cms_updates')).toMatchObject({ polarity: 'excluded', quote: 'No blog' });
    expect(at(r, 'features')).toMatchObject({ polarity: 'required', status: 'confirmed' });
  });
  it('"same budget as last time" gives no amount, so the budget stays open', () => {
    const r = analyze('Same budget as last time. Need a site for my shop.', proposal('website', [
      item('a', 'budget', 'confirmed', 'budget', ['Same budget as last time']),
    ]));
    expect(r.decisions.find((d) => d.id === 'budget')!.status).toBe('unclear');
  });
  it('a Hinglish message with a rejected feature and a firm limit', () => {
    const r = analyze('Bhai website chahiye. Login nahi chahiye, 5 pages max, budget 30k se zyada nahi.', proposal('website', [
      item('a', 'feature', 'confirmed', 'features', ['Login']),
      item('b', 'scope', 'confirmed', 'page_count', ['5 pages'], { value: ['number', '5 pages'] }),
      item('c', 'budget', 'confirmed', 'budget', ['budget 30k'], { value: ['money', '30k'] }),
    ]));
    expect(at(r, 'features').polarity).toBe('excluded');
    expect(at(r, 'page_count')).toMatchObject({ polarity: 'required', status: 'confirmed' });
    expect(at(r, 'budget')).toMatchObject({ polarity: 'required', status: 'confirmed' });
  });
});
