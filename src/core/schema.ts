import { z } from 'zod';
import { DECISION_IDS } from './checklist/index.js';
import { SCHEMA_VERSION, type Proposal } from './types.js';

const KINDS = ['deliverable', 'feature', 'scope', 'style', 'constraint', 'date', 'budget', 'responsibility', 'other'] as const;
const VALUE_TYPES = ['none', 'number', 'money', 'date', 'duration', 'list'] as const;

/** The exact shape we ask the model for (also used to build the JSON Schema sent to the provider). */
export const ModelOutput = z.object({
  projectType: z.enum(['website', 'app', 'other']),
  items: z.array(z.object({
    spans: z.array(z.string()).min(1).max(4),
    id: z.string(),
    kind: z.enum(KINDS),
    polarity: z.enum(['required', 'excluded']),
    label: z.enum(['confirmed', 'unclear']),
    decisionId: z.enum(DECISION_IDS as [string, ...string[]]).nullable(),
    value: z.object({ type: z.enum(VALUE_TYPES), raw: z.string().nullable() }).nullable(),
  })).max(30),
});

export function modelJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(ModelOutput) as Record<string, unknown>;
}

/**
 * Small models drift: unknown kinds, 6 spans, missing ids, code fences. Clean up what is safely
 * fixable, drop what is not. The verifier downstream is the real safety net, not this.
 */
export function coerceProposal(raw: unknown): Proposal | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const pt = o.projectType === 'app' || o.projectType === 'other' ? o.projectType : 'website';
  const items = Array.isArray(o.items) ? o.items : [];
  const out: Proposal['items'] = [];
  items.slice(0, 30).forEach((it, i) => {
    if (!it || typeof it !== 'object') return;
    const x = it as Record<string, unknown>;
    const spans = (Array.isArray(x.spans) ? x.spans : typeof x.span === 'string' ? [x.span] : [])
      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 4);
    if (!spans.length) return;
    const kind = (KINDS as readonly string[]).includes(String(x.kind)) ? (x.kind as Proposal['items'][0]['kind']) : 'other';
    const decisionId = typeof x.decisionId === 'string' && DECISION_IDS.includes(x.decisionId) ? x.decisionId : null;
    let value: Proposal['items'][0]['value'] = null;
    if (x.value && typeof x.value === 'object') {
      const v = x.value as Record<string, unknown>;
      const type = (VALUE_TYPES as readonly string[]).includes(String(v.type)) ? (v.type as (typeof VALUE_TYPES)[number]) : 'none';
      const rawV = typeof v.raw === 'string' && v.raw.trim() ? v.raw : null;
      value = rawV && type !== 'none' ? { type, raw: rawV } : null;
    }
    out.push({
      id: typeof x.id === 'string' && x.id ? x.id : `i${i + 1}`,
      kind, decisionId, spans, value,
      polarity: x.polarity === 'excluded' ? 'excluded' : 'required',
      label: x.label === 'confirmed' ? 'confirmed' : 'unclear',
    });
  });
  // ids must be unique
  const seen = new Set<string>();
  out.forEach((it, i) => { if (seen.has(it.id)) it.id = `${it.id}_${i}`; seen.add(it.id); });
  return { schemaVersion: SCHEMA_VERSION, projectType: pt, items: out };
}

/** Pull the first JSON object out of a model reply (handles ```json fences and chatter). */
export function parseModelJson(text: string): unknown {
  const t = text.trim();
  const fenced = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : t;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(body.slice(start, end + 1)); } catch { return null; }
}
