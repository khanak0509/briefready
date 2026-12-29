import { describe, expect, it } from 'vitest';
import { coerceProposal, parseModelJson } from '../src/core/schema';

describe('model output cleaning', () => {
  it('reads JSON wrapped in a code fence with chatter around it', () => {
    const raw = 'Sure! ```json\n{"projectType":"website","items":[{"spans":["5-page website"],"label":"confirmed"}]}\n``` hope it helps';
    const p = coerceProposal(parseModelJson(raw))!;
    expect(p.items).toHaveLength(1);
    expect(p.items[0].decisionId).toBeNull();
    expect(p.items[0].kind).toBe('other');
  });
  it('drops items without quotes, caps spans at 4, coerces unknown ids', () => {
    const p = coerceProposal({ projectType: 'robot', items: [
      { spans: [] }, { spans: ['a','b','c','d','e'], decisionId: 'made_up', kind: 'weird', label: 'maybe' },
    ] })!;
    expect(p.projectType).toBe('website');
    expect(p.items).toHaveLength(1);
    expect(p.items[0].spans).toHaveLength(4);
    expect(p.items[0].decisionId).toBeNull();
    expect(p.items[0].label).toBe('unclear');
  });
  it('returns null for garbage', () => {
    expect(coerceProposal(parseModelJson('no json here'))).toBeNull();
  });
});
