import { describe, expect, it } from 'vitest';
import { clauseAt, segments } from '../src/core/clauses';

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
