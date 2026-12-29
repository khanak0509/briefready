import { afterEach, describe, expect, it, vi } from 'vitest';
import { extract, LlmError, type LlmConfig } from '../src/server/llm';

const A: LlmConfig = { name: 'adaption', baseUrl: 'https://a.test/v1', apiKey: 'k', model: 'm', adaption: true };
const O: LlmConfig = { name: 'openai', baseUrl: 'https://o.test/v1', apiKey: 'k', model: 'm', adaption: false };
const good = { choices: [{ message: { content: '{"projectType":"website","items":[{"spans":["5-page website"],"label":"confirmed"}]}' } }] };
afterEach(() => vi.unstubAllGlobals());

const res = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });

describe('provider failover', () => {
  it('uses the second provider when the first is rate limited', async () => {
    const f = vi.fn(async (url: string) => (url.startsWith('https://a.test') ? res(429, {}) : res(200, good)));
    vi.stubGlobal('fetch', f);
    const out = await extract('need a 5-page website', [A, O]);
    expect(out.provider).toBe('openai');
    expect(f.mock.calls.length).toBe(2);
  });
  it('retries with a minimal request when a model rejects extra parameters', async () => {
    let n = 0;
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: { body: string }) => {
      n++;
      const b = JSON.parse(init.body);
      if (b.max_completion_tokens) return res(400, { error: { message: 'Unsupported parameter' } });
      return res(200, good);
    }));
    const out = await extract('need a 5-page website', [O]);
    expect(out.provider).toBe('openai');
    expect(n).toBe(2);
  });
  it('falls back from json_schema to json_object', async () => {
    const seen: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: { body: string }) => {
      const t = JSON.parse(init.body).response_format.type as string;
      seen.push(t);
      return t === 'json_object' ? res(200, good) : res(400, { error: 'no schema support' });
    }));
    await extract('x site', [A]);
    expect(seen).toEqual(['json_schema', 'json_schema', 'json_object']);
  });
  it('reports no_key when nothing is configured and bad output when every provider fails', async () => {
    await expect(extract('x', [])).rejects.toMatchObject({ code: 'no_key' });
    vi.stubGlobal('fetch', vi.fn(async () => res(200, { choices: [{ message: { content: 'sorry, no json' } }] })));
    await expect(extract('need a site', [A])).rejects.toBeInstanceOf(LlmError);
  });
});
