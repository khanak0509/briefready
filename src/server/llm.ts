// Provider adapter: one call to an OpenAI-compatible chat/completions endpoint, with failover between providers.
// It returns a cleaned Proposal (structured choices plus quote fragments) or throws an LlmError. It never returns
// prose for display: whatever the model sends back is only a proposal, and verify.ts on the client decides what
// survives. The reply is cleaned by coerceProposal() in core/schema.ts; the prompt lives in prompt.ts.
// Called by api/analyze.ts (and scripts/probe.ts, scripts/eval.ts). Failover is pinned by tests/llm.test.ts.
import { coerceProposal, modelJsonSchema, parseModelJson } from '../core/schema.js';
import type { Proposal } from '../core/types.js';
import { fewShot, systemPrompt, userMessage } from './prompt.js';

declare const process: { env: Record<string, string | undefined> };

// `code` is the whole error contract with the rest of the app: api/analyze.ts maps it to an HTTP status and
// src/api.ts maps it to the sentence the user sees. Provider messages (which can echo the request) stay in `message`
// and are never sent to the browser or logged; see tests/api.test.ts, 'never logs the request text, even when the provider error message contains it'.
export class LlmError extends Error {
  code: 'no_key' | 'timeout' | 'rate_limited' | 'provider' | 'bad_output';
  constructor(code: LlmError['code'], message: string) { super(message); this.code = code; }
}

export interface LlmConfig {
  name: string; baseUrl: string; apiKey: string; model: string;
  // Which request dialect to speak. Adaption takes temperature, max_tokens and reasoning_effort. OpenAI's newer
  // models take max_completion_tokens instead and can reject the others, so the two get different extra parameters.
  adaption: boolean;
}

/**
 * Providers in the order they are tried. OpenAI is first: it is the one we measured (gpt-5.4-mini, see README: How
 * well does it work and samples/gold/PROMPT-LOG.md). Adaption is only a fallback and is listed only if its key is set.
 * A provider with no key is left out, so an empty list is the "no_key" case in extract(). OPENAI_MODEL has no
 * default on purpose: no key-plus-model pair, no OpenAI entry. Another OpenAI-compatible provider (Gemini, ...) means
 * one more block here, not a new code path.
 */
export function providersFromEnv(): LlmConfig[] {
  const list: LlmConfig[] = [];
  const o = process.env.OPENAI_API_KEY;
  if (o && process.env.OPENAI_MODEL) list.push({ name: 'openai', apiKey: o, adaption: false,
    baseUrl: process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1', model: process.env.OPENAI_MODEL });
  const a = process.env.ADAPTION_API_KEY;
  if (a) list.push({ name: 'adaption', apiKey: a, adaption: true,
    baseUrl: process.env.ADAPTION_BASE_URL ?? 'https://api.prod.adaptionlabs.ai/api/v1', model: process.env.ADAPTION_MODEL ?? 'glm-5.3-flash' });
  // A backup for when the first provider is rate limited, out of credit or down: any OpenAI-compatible service, OpenRouter by
  // default (which also reaches Claude, Gemini and others). Off unless BACKUP_API_KEY and BACKUP_MODEL are both set; the
  // order of this list is the order they are tried in, so it only ever speaks when the provider above has failed.
  const b = process.env.BACKUP_API_KEY;
  if (b && process.env.BACKUP_MODEL) list.push({ name: 'backup', apiKey: b, adaption: false,
    baseUrl: process.env.BACKUP_BASE_URL ?? 'https://openrouter.ai/api/v1', model: process.env.BACKUP_MODEL });
  return list;
}

// The three request shapes, tried in this order for each provider (see extract()). Each one asks for less than the last,
// because the usual reason a call fails with a 400 is a parameter or a feature the model does not support.
//   schema      strict JSON Schema, token cap, and for Adaption temperature 0 and reasoning off
//   schema-min  the same schema, none of the extra parameters
//   object      plain JSON mode with no schema; the prompt still describes the shape and coerceProposal() cleans up
type Variant = 'schema' | 'schema-min' | 'object';

// One HTTP attempt. Every failure is turned into an LlmError so extract() can decide what to try next.
async function once(cfg: LlmConfig, text: string, variant: Variant, ms: number): Promise<{ content: string; tokens: { in: number; out: number } | null }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  const messages: { role: string; content: string }[] = [{ role: 'system', content: systemPrompt() }];
  for (const s of fewShot()) { messages.push({ role: 'user', content: s.user }, { role: 'assistant', content: s.assistant }); }
  messages.push({ role: 'user', content: userMessage(text) });
  // z.toJSONSchema() adds a "$schema" key; the provider only wants the schema body under json_schema.schema.
  const { $schema: _drop, ...schema } = modelJsonSchema() as Record<string, unknown>;
  void _drop;
  const body: Record<string, unknown> = { model: cfg.model, messages };
  if (variant === 'schema' || variant === 'schema-min')
    body.response_format = { type: 'json_schema', json_schema: { name: 'requirements', schema, strict: true } };
  else body.response_format = { type: 'json_object' };
  // 2500 output tokens is about ten times what a normal reply uses (README: about 230 output tokens). It only stops a
  // runaway reply from eating the time budget; 30 items is the most the schema allows anyway.
  if (variant === 'schema' && cfg.adaption) Object.assign(body, { temperature: 0, max_tokens: 2500, reasoning_effort: 'none' });
  if (variant === 'schema' && !cfg.adaption) Object.assign(body, { max_completion_tokens: 2500 });
  try {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(body),
    });
    // Rate limit is its own code because extract() reacts differently: the provider is busy, so go to the next one.
    if (res.status === 429) throw new LlmError('rate_limited', `${cfg.name}: rate limit`);
    if (!res.ok) {
      // Keep only the start of the provider's error body. It is for our own debugging and can quote the request back.
      const detail = (await res.text()).slice(0, 300);
      throw new LlmError('provider', `${cfg.name} ${res.status}: ${detail}`);
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number } };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new LlmError('bad_output', 'empty reply');
    return { content, tokens: data.usage ? { in: data.usage.prompt_tokens ?? 0, out: data.usage.completion_tokens ?? 0 } : null };
  } catch (e) {
    if (e instanceof LlmError) throw e;
    // Our own timer aborted the fetch, so this is a timeout and not a network failure.
    if ((e as Error).name === 'AbortError') throw new LlmError('timeout', `${cfg.name}: timed out`);
    throw new LlmError('provider', (e as Error).message);
  } finally { clearTimeout(timer); }
}

/**
 * Try each provider in order. Per provider: full request, then a minimal request (some models reject extra
 * parameters), then plain JSON mode (some have no schema support). One overall time budget so a judge never waits
 * long: 20 s here sits under the 30 s function limit in vercel.json and under the 22 s the browser waits (App.tsx).
 *
 * Which failures move on to what:
 *   rate_limited / timeout   this provider is busy or slow, a lighter request will not help: next provider at once
 *   anything else            (a 400 about a parameter, an empty or unreadable reply) next variant, same provider
 * When everything fails the LAST error is thrown, so the user sees the most recent real reason.
 * `ms` is the wall time of the whole call including failed attempts; the UI banner shows it as the model time.
 * `tokens` is null when the provider reports no usage.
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
      // Not enough time to finish another call, so stop here instead of starting one that will be cut off. This also
      // skips any later providers: there is no time for them either.
      if (left() < 2500) throw lastErr;
      try {
        // 12 s per call, so one hung provider cannot use up the whole budget and leave no time for the fallback.
        const { content, tokens } = await once(cfg, text, v, Math.min(left(), 12000));
        const proposal = coerceProposal(parseModelJson(content));
        if (!proposal) throw new LlmError('bad_output', 'could not read the reply as JSON');
        return { proposal, model: cfg.model, provider: cfg.name, ms: Date.now() - t0, tokens };
      } catch (e) {
        lastErr = e instanceof LlmError ? e : new LlmError('provider', (e as Error).message);
        // rate limit or timeout: this provider is busy, go to the next one immediately
        // (tests/llm.test.ts, 'uses the second provider when the first is rate limited')
        if (lastErr.code === 'rate_limited' || lastErr.code === 'timeout') break;
      }
    }
  }
  throw lastErr;
}
