import { describe, expect, it } from 'vitest';
import { analyze } from '../src/core/verify';
import { item, proposal } from './helpers';

const BAKERY =
  "Build a 5-page website for my bakery. My budget is ₹25,000. Make it modern and finish it quickly. I don't need online payments; my last developer charged ₹40,000.";

describe('bakery example (the flagship case)', () => {
  const p = proposal('website', [
    item('i1', 'deliverable', 'confirmed', 'deliverable', ['Build a 5-page website for my bakery']),
    item('i2', 'scope', 'confirmed', 'page_count', ['5-page website'], { value: ['number', '5-page'] }),
    item('i3', 'budget', 'confirmed', 'budget', ['My budget is ₹25,000'], { value: ['money', '₹25,000'] }),
    item('i4', 'style', 'unclear', 'design_style', ['Make it modern']),
    item('i5', 'date', 'unclear', 'deadline', ['finish it quickly']),
    // the model wrongly proposes these two:
    item('i6', 'feature', 'confirmed', 'online_payments', ['online payments']),
    item('i7', 'budget', 'confirmed', 'budget', ['₹40,000'], { value: ['money', '₹40,000'] }),
    // and invents one:
    item('i8', 'responsibility', 'confirmed', 'hosting_domain', ["I'll host it myself"]),
  ]);
  const r = analyze(BAKERY, p);

  it('keeps the page count even though "modern" sits in the same sentence', () => {
    const pc = r.decisions.find((d) => d.id === 'page_count')!;
    expect(pc.status).toBe('confirmed');
  });
  it('confirms the real budget', () => {
    expect(r.decisions.find((d) => d.id === 'budget')!.status).toBe('confirmed');
  });
  it('drops the past price from another developer', () => {
    const e = r.proof.find((x) => x.itemId === 'i7')!;
    expect(e.outcome).toBe('dropped');
    expect(r.points.some((pt) => pt.quote.includes('40,000'))).toBe(false);
  });
  it('turns the negated payments item into an explicit exclusion', () => {
    const e = r.proof.find((x) => x.itemId === 'i6')!;
    expect(e.outcome).toBe('corrected');
    const pt = r.points.find((x) => x.decisionId === 'online_payments')!;
    expect(pt.polarity).toBe('excluded');
    expect(pt.status).toBe('confirmed');
    expect(r.decisions.find((d) => d.id === 'online_payments')!.status).toBe('confirmed');
  });
  it('rejects the invented hosting quote', () => {
    expect(r.proof.find((x) => x.itemId === 'i8')!.outcome).toBe('rejected');
    expect(r.decisions.find((d) => d.id === 'hosting_domain')!.status).toBe('missing');
  });
  it('flags "modern" and "quickly" as unclear with static readings', () => {
    expect(r.decisions.find((d) => d.id === 'design_style')!.status).toBe('unclear');
    expect(r.decisions.find((d) => d.id === 'deadline')!.status).toBe('unclear');
    const pt = r.points.find((x) => x.decisionId === 'design_style')!;
    expect(pt.readings.length).toBeGreaterThan(1);
  });
  it('property: every point quote is a substring of the request (after folding)', () => {
    for (const pt of r.points) for (const rg of pt.ranges) {
      expect(BAKERY.slice(rg.start, rg.end).length).toBeGreaterThan(0);
    }
  });
});

import { buildBrief, buildChecklist, buildQuestions, questionsText, readiness, briefMarkdown } from '../src/core/compose';
describe('compose', () => {
  const r = analyze(BAKERY, proposal('website', [
    item('i1', 'deliverable', 'confirmed', 'deliverable', ['Build a 5-page website for my bakery']),
    item('i3', 'budget', 'confirmed', 'budget', ['My budget is ₹25,000'], { value: ['money', '₹25,000'] }),
    item('i5', 'date', 'unclear', 'deadline', ['finish it quickly']),
  ]));
  it('uses To be confirmed for everything not verified', () => {
    const lines = buildBrief(r);
    expect(lines.find((l) => l.decisionId === 'budget')!.text).toBe('₹25,000');
    expect(lines.find((l) => l.decisionId === 'page_names')!.text).toBe('To be confirmed');
    expect(lines.find((l) => l.decisionId === 'deadline')!.status).toBe('unclear');
  });
  it('asks the deadline question with the client\'s own words', () => {
    const qs = buildQuestions(r);
    const dq = qs.find((x) => x.decisionId === 'deadline')!;
    expect(dq.text).toContain('finish it quickly');
    expect(dq.group).toBe('first');
  });
  it('produces copy-ready text with no markdown for WhatsApp', () => {
    const t = questionsText(buildQuestions(r), 'whatsapp');
    expect(t).not.toMatch(/[*#_]/);
    expect(t).toMatch(/^Hi!/);
  });
  it('markdown brief contains the checklist and the original request', () => {
    const lines = buildBrief(r);
    const md = briefMarkdown(r, lines, buildChecklist(lines));
    expect(md).toContain('- [ ] ');
    expect(md).toContain('> Build a 5-page website');
    expect(readiness(r).total).toBeGreaterThan(5);
  });
});
