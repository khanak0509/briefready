// Vercel serverless function. Returns the model's raw Proposal only; verification happens in the client.
// Guards, in order: method, origin, body, length, cache, daily cap. The request text is never logged.
import { createHash } from 'node:crypto';
import { extract as realExtract, LlmError } from '../src/server/llm.js';

declare const process: { env: Record<string, string | undefined> };

export const MAX_CHARS = 6000; // the UI cuts at the same length, so only other callers can hit this
const CACHE_MS = 60 * 60 * 1000;
const CACHE_SIZE = 300;

export type Req = { method?: string; body?: unknown; headers: Record<string, string | string[] | undefined> };
export type Res = { status: (n: number) => Res; json: (b: unknown) => void; setHeader: (k: string, v: string) => void };

/** Error code -> HTTP status. The codes match API_MESSAGES in src/api.ts. */
const STATUS: Record<string, number> = {
  method_not_allowed: 405, forbidden: 403, bad_json: 400, empty: 400, too_long: 413, daily_cap: 429,
  rate_limited: 429, timeout: 504, no_key: 503, bad_output: 502, provider: 502,
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
const hostOf = (s: string) => { try { return new URL(s).hostname; } catch { return null; } };

/**
 * Same-site only. The origin's hostname must equal the Host header's hostname exactly, be localhost,
 * or be listed in ALLOWED_ORIGINS. ("briefready.app.evil.com" used to pass the old substring check.)
 * Requests without an Origin header (curl, server-to-server) are allowed: the daily cap still limits them.
 */
export function originAllowed(origin: string, host: string, allowList = process.env.ALLOWED_ORIGINS ?? ''): boolean {
  if (!origin) return true;
  const o = hostOf(origin);
  if (!o) return false;
  if (o === 'localhost' || o === '127.0.0.1') return true;
  if (host && o === host.split(':')[0].toLowerCase()) return true;
  return allowList.split(',').map((s) => s.trim()).filter(Boolean).some((a) => hostOf(a) === o);
}

export interface Deps { extract: typeof realExtract; cap: number; now: () => number }

/** Built as a factory so tests can pass a fake extract(), a small cap and a fake clock. */
export function makeHandler(deps: Partial<Deps> = {}) {
  const extract = deps.extract ?? realExtract;
  const cap = deps.cap ?? Number(process.env.DAILY_CALL_CAP ?? 1500);
  const now = deps.now ?? Date.now;
  const cache = new Map<string, { at: number; body: object }>();
  let day = '';
  let used = 0;

  return async function handler(req: Req, res: Res) {
    res.setHeader('Cache-Control', 'no-store');
    const fail = (code: string) => res.status(STATUS[code] ?? 502).json({ error: code });

    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return fail('method_not_allowed'); }
    if (!originAllowed(one(req.headers.origin), one(req.headers.host))) return fail('forbidden');

    let body: unknown = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { return fail('bad_json'); } }
    const text = body && typeof body === 'object' && typeof (body as { text?: unknown }).text === 'string'
      ? (body as { text: string }).text : '';
    if (text.trim().length < 3) return fail('empty');
    if (text.length > MAX_CHARS) return fail('too_long'); // refuse instead of silently cutting the request

    const key = createHash('sha256').update(text).digest('hex');
    const hit = cache.get(key);
    if (hit && now() - hit.at < CACHE_MS) return res.status(200).json({ ...hit.body, cached: true });

    const today = new Date(now()).toISOString().slice(0, 10);
    if (today !== day) { day = today; used = 0; }
    if (used >= cap) return fail('daily_cap');
    used++; // counted before the call: a failed call still costs money

    try {
      const { proposal, model, ms } = await extract(text);
      const out = { proposal, model, ms };
      cache.set(key, { at: now(), body: out });
      if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string);
      return res.status(200).json({ ...out, cached: false });
    } catch (e) {
      // only the code goes back; provider messages can echo parts of the request, so nothing is logged or returned
      return fail(e instanceof LlmError ? e.code : 'provider');
    }
  };
}

export default makeHandler();
