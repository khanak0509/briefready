import data from './decisions.json';
import type { DecisionDef, ProjectType } from '../types';

export const DECISIONS = data as unknown as DecisionDef[];

export function decisionsFor(type: ProjectType): DecisionDef[] {
  return DECISIONS.filter((d) => d.appliesTo.includes(type));
}
export function decisionById(id: string | null | undefined): DecisionDef | undefined {
  return id ? DECISIONS.find((d) => d.id === id) : undefined;
}
export const DECISION_IDS = DECISIONS.map((d) => d.id);
