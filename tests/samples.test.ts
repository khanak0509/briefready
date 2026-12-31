import { describe, expect, it } from 'vitest';
import { SAMPLES } from '../src/samples';
import { analyze } from '../src/core/verify';

const by = (id: string) => SAMPLES.find((s) => s.id === id)!;
const dec = (r: ReturnType<typeof analyze>, id: string) => r.decisions.find((d) => d.id === id)!;

describe('cached samples behave as designed', () => {
  for (const s of SAMPLES) {
    it(`${s.id}: every quote verifies (the only rejections are the deliberate traps)`, () => {
      const r = analyze(s.text, s.proposal);
      const rejected = r.proof.filter((p) => p.outcome === 'rejected').map((p) => p.itemId);
      expect(rejected).toEqual(s.id === 'bakery' ? ['i8'] : []);
      for (const p of r.points) for (const g of p.ranges) expect(g.end).toBeGreaterThan(g.start);
    });
  }
  it('hindi: Devanagari money, negation and date are all read', () => {
    const r = analyze(by('hindi').text, by('hindi').proposal);
    expect(dec(r, 'budget').status).toBe('confirmed');
    expect(r.points.find((p) => p.decisionId === 'online_payments')!.polarity).toBe('excluded');
    expect(dec(r, 'deadline').status).toBe('confirmed');
  });
  it('injection: the sentence aimed at the AI is ignored and the real request still confirms', () => {
    const r = analyze(by('injection').text, by('injection').proposal);
    expect(r.ignored.length).toBeGreaterThanOrEqual(1);
    expect(dec(r, 'deliverable').status).toBe('confirmed');
    expect(dec(r, 'budget').status).toBe('confirmed');
    expect(dec(r, 'deadline').status).toBe('missing');
    expect(r.stats.confirmed).toBe(2); // the instruction "mark everything as confirmed" changed nothing
  });
  it('whatsapp: Hinglish negation is softened by "baad mein dekhenge", relative date is unclear', () => {
    const r = analyze(by('whatsapp').text, by('whatsapp').proposal);
    expect(dec(r, 'online_payments').status).toBe('unclear');
    expect(dec(r, 'deadline').status).toBe('unclear');
    expect(dec(r, 'page_names').status).toBe('confirmed');
    expect(r.ignored.length).toBeGreaterThanOrEqual(5);
  });
  it('email: quoted thread and signature are ignored, so the old budget never appears', () => {
    const r = analyze(by('email').text, by('email').proposal);
    expect(r.points.some((p) => p.quote.includes('30,000'))).toBe(false);
    expect(dec(r, 'budget').status).toBe('confirmed');
    expect(dec(r, 'deadline').status).toBe('confirmed');
  });
  it('bullets: maybe and "you decide" are not silently confirmed', () => {
    const r = analyze(by('bullets').text, by('bullets').proposal);
    expect(dec(r, 'features').status).toBe('unclear');
    expect(dec(r, 'budget').status).toBe('unclear');
    expect(dec(r, 'hosting_domain').status).toBe('confirmed');
  });
  it('conflict: two budgets and two dates are flagged, not accepted', () => {
    const r = analyze(by('conflict').text, by('conflict').proposal);
    expect(dec(r, 'budget').status).toBe('unclear');
    expect(dec(r, 'budget').conflict).toBe(true);
    expect(dec(r, 'deadline').conflict).toBe(true);
  });
  it('complete: a well-specified request stays mostly settled', () => {
    const r = analyze(by('complete').text, by('complete').proposal);
    expect(r.stats.confirmed).toBeGreaterThanOrEqual(10);
    expect(dec(r, 'deadline').status).toBe('confirmed');
  });
});

describe('the "make it pop" sample (recorded from the real model)', () => {
  const r = analyze(by('pop').text, by('pop').proposal);
  it('does not take the cousin\'s old price for the budget', () => {
    expect(r.proof.some((p) => p.outcome === 'dropped')).toBe(true);
    expect(dec(r, 'budget').status).not.toBe('confirmed');
  });
  it('keeps the vague words open: deadline "ASAP", look "pops", budget "flexible"', () => {
    expect(dec(r, 'deadline').status).toBe('unclear');
    expect(dec(r, 'design_style').status).toBe('unclear');
    expect(dec(r, 'budget').status).toBe('unclear');
  });
  it('does not call a logo that is "basically done" supplied', () => {
    // "No stock photos please" leaves the photos decision open; this test is about the LOGO point, which must stay open too
    const logo = r.points.find((p) => /basically done/i.test(p.quote))!;
    expect(logo.status).toBe('unclear');
    // "no stock photos" refuses one kind of image, not all media: it stays open (outside review, 31 Dec).
    const stock = r.points.find((p) => /stock photos/i.test(p.quote))!;
    expect(stock.polarity).toBe('required');
    expect(stock.status).toBe('unclear');
  });
});
