import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { maskNoise } from '../src/core/rules';
import { contains, loadGold, proposalsPath, validateGold, type ProposalFile } from '../scripts/eval';

const DEV = 'samples/gold/dev.json';
const HELD = 'samples/gold/heldout.json';

describe('gold files follow the format', () => {
  for (const path of [DEV, HELD]) {
    const gold = loadGold(path);
    it(`${path}: ids exist, apply to the project type, quotes appear in the text`, () => {
      expect(validateGold(gold)).toEqual([]);
    });
    it(`${path}: every expected quote is in the part of the text the checker reads (not in masked noise)`, () => {
      for (const r of gold) {
        const { masked } = maskNoise(r.text);
        for (const e of r.expected) if (e.quoteIncludes) expect(contains(masked, e.quoteIncludes), `${r.id}/${e.decisionId}`).toBe(true);
      }
    });
    it(`${path}: cached proposals, if present, cover every request`, () => {
      const p = proposalsPath(path);
      if (!existsSync(p)) return;
      const file = JSON.parse(readFileSync(p, 'utf8')) as ProposalFile;
      expect(Object.keys(file.items).sort()).toEqual(gold.map((r) => r.id).sort());
    });
  }

  it('dev has 15 requests and the heldout set has 5 of each of the 5 categories', () => {
    expect(loadGold(DEV)).toHaveLength(15);
    const held = loadGold(HELD);
    expect(held).toHaveLength(25);
    const by: Record<string, number> = {};
    for (const r of held) by[r.category] = (by[r.category] ?? 0) + 1;
    expect(by).toEqual({ clear: 5, vague: 5, negation: 5, hinglish: 5, injection: 5 });
  });

  it('dev and heldout do not share any request text', () => {
    const dev = new Set(loadGold(DEV).map((r) => r.text));
    for (const r of loadGold(HELD)) expect(dev.has(r.text), r.id).toBe(false);
  });

  it('the validator catches the mistakes a labeller can make', () => {
    const errs = validateGold([
      { id: 'x', category: 'clear', projectType: 'other', text: 'need a logo, budget 5k', expected: [
        { decisionId: 'not_a_decision', status: 'confirmed', quoteIncludes: 'logo' },
        { decisionId: 'page_count', status: 'missing' }, // websites only
        { decisionId: 'budget', status: 'confirmed', quoteIncludes: '10k' }, // not in the text
        { decisionId: 'deadline', status: 'missing', quoteIncludes: 'budget' },
        { decisionId: 'deliverable', status: 'confirmed' }, // confirmed without evidence
      ] },
    ]);
    expect(errs.join('\n')).toMatch(/not_a_decision is not a decision id/);
    expect(errs.join('\n')).toMatch(/page_count does not apply/);
    expect(errs.join('\n')).toMatch(/“10k” is not in the text/);
    expect(errs.join('\n')).toMatch(/deadline is missing, so it cannot/);
    expect(errs.join('\n')).toMatch(/deliverable is confirmed but has no quoteIncludes/);
  });

  it('quote matching ignores case and punctuation but respects word edges', () => {
    expect(contains('Budget: ₹30,000 only', '₹30,000')).toBe(true);
    expect(contains('a 5-page website', '5 page')).toBe(true);
    expect(contains('need an app', 'app')).toBe(true);
    expect(contains('need an application', 'app')).toBe(false);
  });
});
