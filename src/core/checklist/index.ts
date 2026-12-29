import type { DecisionDef, ProjectType } from '../types.js';
import { DECISIONS } from './decisions.js';

// Lookups over the decision list in decisions.ts. Core code goes through here instead of importing the data file,
// so verify.ts, compose.ts, schema.ts and the server prompt all see one list.
export { DECISIONS };

// The decisions asked for this project type, in checklist order. settle() in verify.ts loops over exactly this, so a
// decision missing from here can never be Confirmed, Unclear or Missing for that type.
export function decisionsFor(type: ProjectType): DecisionDef[] {
  return DECISIONS.filter((d) => d.appliesTo.includes(type));
}
// undefined for null, "" and ids we do not know: a model-supplied decisionId is untrusted until it is looked up here.
export function decisionById(id: string | null | undefined): DecisionDef | undefined {
  return id ? DECISIONS.find((d) => d.id === id) : undefined;
}
// Every id regardless of project type. This is the allowed set for the model's decisionId (core/schema.ts); whether an
// id applies to the current type is decisionsFor()'s job.
export const DECISION_IDS = DECISIONS.map((d) => d.id);
