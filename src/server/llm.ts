// Provider adapter. OpenAI-compatible chat/completions; Adaption by default.
// Returns a cleaned Proposal or throws. It never returns prose for display.
import { coerceProposal, modelJsonSchema, parseModelJson } from '../core/schema.js';
import type { Proposal } from '../core/types.js';
import { fewShot, systemPrompt, userMessage } from './prompt.js';

declare const process: { env: Record<string, string | undefined> };

export class LlmError extends Error {
  code: 'no_key' | 'timeout' | 'rate_limited' | 'provider' | 'bad_output';
  constructor(code: LlmError['code'], message: string) { super(message); this.code = code; }
}

export interface LlmConfig {
  name: string; baseUrl: string; apiKey: string; model: string;
  adaption: boolean; // Adaption accepts reasoning_effort / max_tokens; OpenAI-style models may not
}

/**
 * Providers in the order they are tried. OpenAI is the default. Any other OpenAI-compatible
 * provider (Adaption, Gemini, ...) can be added later just by setting its env vars; if the first
 * one is rate limited or down, the next one is tried automatically.
 */
export function providersFromEnv(): LlmConfig[] {
  const list: LlmConfig[] = [];
  const o = process.env.OPENAI_API_KEY;
  if (o && process.env.OPENAI_MODEL) list.push({ name: 'openai', apiKey: o, adaption: false,
    baseUrl: process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1', model: process.env.OPENAI_MODEL });
  const a = process.env.ADAPTION_API_KEY;
  if (a) list.push({ name: 'adaption', apiKey: a, adaption: true,
    baseUrl: process.env.ADAPTION_BASE_URL ?? 'https://api.prod.adaptionlabs.ai/api/v1', model: process.env.ADAPTION_MODEL ?? 'glm-5.3-flash' });
  return list;
}

type Variant = 'schema' | 'schema-min' | 'object';

async function once(cfg: LlmConfig, text: string, variant: Variant, ms: number): Promise<{ content: string; tokens: { in: number; out: number } | null }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  const messages: { role: string; content: string }[] = [{ role: 'system', content: systemPrompt() }];
  for (const s of fewShot()) { messages.push({ role: 'user', content: s.user }, { role: 'assistant', content: s.assistant }); }
  messages.push({ role: 'user', content: userMessage(text) });
  const { $schema: _drop, ...schema } = modelJsonSchema() as Record<string, unknown>;
  void _drop;
  const body: Record<string, unknown> = { model: cfg.model, messages };
  if (variant === 'schema' || variant === 'schema-min')
    body.response_format = { type: 'json_schema', json_schema: { name: 'requirements', schema, strict: true } };
  else body.response_format = { type: 'json_object' };
  if (variant === 'schema' && cfg.adaption) Object.assign(body, { temperature: 0, max_tokens: 2500, reasoning_effort: 'none' });
  if (variant === 'schema' && !cfg.adaption) Object.assign(body, { max_completion_tokens: 2500 });
  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(body),
    });
    if (res.status === 429) throw new LlmError('rate_limited', `${cfg.name}: rate limit`);
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300);
      throw new LlmError('provider', `${cfg.name} ${res.status}: ${detail}`);
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new LlmError('bad_output', 'empty reply');
    return { content, tokens: data.usage ? { in: data.usage.prompt_tokens ?? 0, out: data.usage.completion_tokens ?? 0 } : null };
  } catch (e) {
    if (e instanceof LlmError) throw e;
    if ((e as Error).name === 'AbortError') throw new LlmError('timeout', `${cfg.name}: timed out`);
    throw new LlmError('provider', (e as Error).message);
  } finally { clearTimeout(timer); }
}

/**
 * Try each provider in order. Per provider: full request, then a minimal request (some models reject
 * extra parameters), then plain JSON mode. One overall time budget so a judge never waits long.
 */
export async function extract(
  text: string, providers: LlmConfig[] = providersFromEnv(), budgetMs = 20000,
): Promise<{ proposal: Proposal; model: string; provider: string; ms: number; tokens: { in: number; out: number } | null }> {
  if (!providers.length) throw new LlmError('no_key', 'no API key configured');
  const t0 = Date.now();
  const left = () => budgetMs - (Date.now() - t0);
  let lastErr: LlmError = new LlmError('provider', 'model call failed');
  for (const cfg of providers) {
    const variants: Variant[] = ['schema', 'schema-min', 'object'];
    for (const v of variants) {
      if (left() < 2500) throw lastErr;
      try {
        const { content, tokens } = await once(cfg, text, v, Math.min(left(), 12000));
        const proposal = coerceProposal(parseModelJson(content));
        if (!proposal) throw new LlmError('bad_output', 'could not read the reply as JSON');
        return { proposal, model: cfg.model, provider: cfg.name, ms: Date.now() - t0, tokens };
      } catch (e) {
        lastErr = e instanceof LlmError ? e : new LlmError('provider', (e as Error).message);
        // rate limit or timeout: this provider is busy, go to the next one immediately
        if (lastErr.code === 'rate_limited' || lastErr.code === 'timeout') break;
      }
    }
  }
  throw lastErr;
}
