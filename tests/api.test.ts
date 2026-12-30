import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeHandler, MAX_CHARS, originAllowed, type Req } from '../api/analyze';
import health from '../api/health';
import { LlmError } from '../src/server/llm';
import type { Proposal } from '../src/core/types';

const TEXT = 'Need a 5-page website for my bakery in Indore. Budget ₹25,000, ready by 15 January 2027.';
const PROPOSAL: Proposal = { schemaVersion: 1, projectType: 'website', items: [
  { id: 'i1', kind: 'budget', polarity: 'required', label: 'confirmed', decisionId: 'budget', spans: ['Budget ₹25,000'], value: { type: 'money', raw: '₹25,000' } },
] };

function call(handler: ReturnType<typeof makeHandler>, req: Partial<Req>) {
  const out = { status: 0, body: undefined as unknown, headers: {} as Record<string, string> };
  const res = {
    status(n: number) { out.status = n; return res; },
    json(b: unknown) { out.body = b; },
    setHeader(k: string, v: string) { out.headers[k] = v; },
  };
  return Promise.resolve(handler({ method: 'POST', headers: { host: 'briefready.vercel.app' }, ...req }, res)).then(() => out);
}
const ok = () => vi.fn(async () => ({ proposal: PROPOSAL, model: 'm', provider: 'openai', ms: 1200, tokens: null }));
const post = (text: unknown, headers: Req['headers'] = { host: 'briefready.vercel.app' }) => ({ body: { text }, headers });

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe('POST /api/analyze', () => {
  it('returns the proposal for a real request', async () => {
    const extract = ok();
    const r = await call(makeHandler({ extract }), post(TEXT));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ proposal: PROPOSAL, cached: false });
    expect(extract).toHaveBeenCalledWith(TEXT);
    expect(r.headers['Cache-Control']).toBe('no-store');
  });

  it('empty or whitespace input: 400 empty, and the model is never called', async () => {
    const extract = ok();
    const h = makeHandler({ extract });
    for (const body of [{ text: '' }, { text: '   \n ' }, { text: 'hi' }, {}, { text: 42 }, null]) {
      const r = await call(h, { body });
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: 'empty' });
    }
    expect(extract).not.toHaveBeenCalled();
  });

  it('over-length input: 413 too_long instead of silently analysing only the start', async () => {
    const extract = ok();
    const long = 'Hi, we need a website for our school. '.repeat(Math.ceil((MAX_CHARS + 1) / 38));
    const r = await call(makeHandler({ extract }), post(long));
    expect(r.status).toBe(413);
    expect(r.body).toEqual({ error: 'too_long' });
    expect(extract).not.toHaveBeenCalled();
    const exact = await call(makeHandler({ extract }), post(TEXT.padEnd(MAX_CHARS, ' ')));
    expect(exact.status).toBe(200);
  });

  it('wrong method: 405 with an Allow header', async () => {
    const h = makeHandler({ extract: ok() });
    for (const method of ['GET', 'PUT', 'DELETE']) {
      const r = await call(h, { method });
      expect(r.status).toBe(405);
      expect(r.headers.Allow).toBe('POST');
    }
  });

  it('a body that is not JSON: 400 bad_json; a JSON string body is accepted', async () => {
    const h = makeHandler({ extract: ok() });
    expect((await call(h, { body: '{"text": "need a logo' })).status).toBe(400);
    expect((await call(h, { body: JSON.stringify({ text: TEXT }) })).status).toBe(200);
  });

  it('cache hit: the same text twice calls the model once and is marked cached', async () => {
    const extract = ok();
    const h = makeHandler({ extract });
    const a = await call(h, post(TEXT));
    const b = await call(h, post(TEXT));
    expect(extract).toHaveBeenCalledTimes(1);
    expect(a.body).toMatchObject({ cached: false });
    expect(b.body).toMatchObject({ cached: true, proposal: PROPOSAL });
    await call(h, post(TEXT + ' Also need a contact form.'));
    expect(extract).toHaveBeenCalledTimes(2); // different text, different key
  });

  it('cache entries expire after an hour', async () => {
    let t = Date.UTC(2026, 11, 30, 10);
    const extract = ok();
    const h = makeHandler({ extract, now: () => t });
    await call(h, post(TEXT));
    t += 61 * 60 * 1000;
    expect((await call(h, post(TEXT))).body).toMatchObject({ cached: false });
    expect(extract).toHaveBeenCalledTimes(2);
  });

  it('daily cap reached: 429 daily_cap, cache hits still work, and the cap resets the next day', async () => {
    let t = Date.UTC(2026, 11, 30, 10);
    const extract = ok();
    const h = makeHandler({ extract, cap: 2, now: () => t });
    expect((await call(h, post('logo chahiye mere cafe ke liye'))).status).toBe(200);
    expect((await call(h, post('need a 3 page website for my gym'))).status).toBe(200);
    const capped = await call(h, post('video edit karna hai, 2 minute ka'));
    expect(capped.status).toBe(429);
    expect(capped.body).toEqual({ error: 'daily_cap' });
    expect(extract).toHaveBeenCalledTimes(2);
    expect((await call(h, post('logo chahiye mere cafe ke liye'))).status).toBe(200); // cached, costs nothing
    t += 24 * 60 * 60 * 1000;
    expect((await call(h, post('video edit karna hai, 2 minute ka'))).status).toBe(200);
  });

  it('provider failures map to friendly codes and status numbers', async () => {
    const cases: [LlmError['code'] | 'crash', number, string][] = [
      ['provider', 502, 'provider'], ['bad_output', 502, 'bad_output'], ['rate_limited', 429, 'rate_limited'],
      ['timeout', 504, 'timeout'], ['no_key', 503, 'no_key'], ['crash', 502, 'provider'],
    ];
    for (const [code, status, error] of cases) {
      const extract = vi.fn(async () => { throw code === 'crash' ? new TypeError('x is undefined') : new LlmError(code, `openai 500: ${TEXT}`); });
      const r = await call(makeHandler({ extract }), post(TEXT));
      expect([r.status, r.body]).toEqual([status, { error }]);
    }
  });

  it('a failed call is not cached: the next try calls the model again', async () => {
    const extract = vi.fn()
      .mockRejectedValueOnce(new LlmError('timeout', 'slow'))
      .mockResolvedValueOnce({ proposal: PROPOSAL, model: 'm', provider: 'openai', ms: 900, tokens: null });
    const h = makeHandler({ extract });
    expect((await call(h, post(TEXT))).status).toBe(504);
    expect((await call(h, post(TEXT))).status).toBe(200);
    expect(extract).toHaveBeenCalledTimes(2);
  });

  it('never logs the request text, even when the provider error message contains it', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    const extract = vi.fn(async () => { throw new LlmError('provider', `openai 400: could not parse ${TEXT}`); });
    const r = await call(makeHandler({ extract }), post(TEXT));
    expect(JSON.stringify(r.body)).not.toContain('bakery');
    for (const s of spies) expect(s).not.toHaveBeenCalled();
  });
});

describe('origin check', () => {
  it('allows the same host, localhost, no origin, and listed origins', () => {
    expect(originAllowed('https://briefready.vercel.app', 'briefready.vercel.app')).toBe(true);
    expect(originAllowed('http://localhost:5173', 'briefready.vercel.app')).toBe(true);
    expect(originAllowed('http://127.0.0.1:3000', 'localhost:3000')).toBe(true);
    expect(originAllowed('', 'briefready.vercel.app')).toBe(true);
    expect(originAllowed('https://brief.example.in', 'briefready.vercel.app', 'https://brief.example.in, https://x.in')).toBe(true);
  });
  it('blocks look-alike hosts that a substring check would let through', () => {
    expect(originAllowed('https://briefready.vercel.app.evil.com', 'briefready.vercel.app')).toBe(false);
    expect(originAllowed('https://localhost.evil.com', 'briefready.vercel.app')).toBe(false);
    expect(originAllowed('https://evil.com', 'briefready.vercel.app')).toBe(false);
    expect(originAllowed('not a url', 'briefready.vercel.app')).toBe(false);
  });
  it('the handler answers 403 forbidden for a foreign origin and does not call the model', async () => {
    const extract = ok();
    const r = await call(makeHandler({ extract }), post(TEXT, { host: 'briefready.vercel.app', origin: 'https://briefready.vercel.app.evil.com' }));
    expect([r.status, r.body]).toEqual([403, { error: 'forbidden' }]);
    expect(extract).not.toHaveBeenCalled();
  });
});

describe('GET /api/health', () => {
  it('lists provider names only, never keys or model names', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-test-secret-123');
    vi.stubEnv('OPENAI_MODEL', 'gpt-test-model');
    vi.stubEnv('ADAPTION_API_KEY', '');
    const r = await call(health as never, { method: 'GET' });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, providers: ['openai'] });
    expect(JSON.stringify(r.body)).not.toMatch(/sk-test|gpt-test/);
  });
  it('still answers when nothing is configured, and refuses POST', async () => {
    vi.stubEnv('OPENAI_API_KEY', '');
    vi.stubEnv('ADAPTION_API_KEY', '');
    expect((await call(health as never, { method: 'GET' })).body).toEqual({ ok: true, providers: [] });
    expect((await call(health as never, { method: 'POST' })).status).toBe(405);
  });
});
