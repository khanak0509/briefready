import type { Kind, Proposal, ProjectType, RawItem, ValueType } from '../src/core/types';

export function item(
  id: string, kind: Kind, label: 'confirmed' | 'unclear', decisionId: string | null,
  spans: string[], opts: { polarity?: 'required' | 'excluded'; value?: [ValueType, string] } = {},
): RawItem {
  return {
    id, kind, label, decisionId, spans, polarity: opts.polarity ?? 'required',
    value: opts.value ? { type: opts.value[0], raw: opts.value[1] } : null,
  };
}
export function proposal(projectType: ProjectType, items: RawItem[]): Proposal {
  return { schemaVersion: 1, projectType, items };
}
