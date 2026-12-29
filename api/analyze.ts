// Vercel serverless function. Returns the model's raw Proposal only; verification happens in the client.
import { createHash } from 'node:crypto';
import { extract, LlmError } from '../src/server/llm.js';

declare const process: { env: Record<string, string | undefined> };

const MAX_CHARS = 6000;
const cache = new Map<string, { at: number; body: unknown }>();
const CACHE_MS = 60 * 60 * 1000;
let day = new Date().toISOString().slice(0, 10);
let used = 0;
const DAILY_CAP = Number(process.env.DAILY_CALL_CAP ?? 1500);

type Req = { method?: string; body?: unknown; headers: Record<string, string | string[] | undefined> };
type Res = { status: (n: number) => Res; json: (b: unknown) => void; setHeader: (k: string, v: string) => void };

export default async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  const origin = String(req.headers.origin ?? '');
  const host = String(req.headers.host ?? '');
  if (origin && !origin.includes(host) && !/localhost|127\.0\.0\.1/.test(origin)) return res.status(403).json({ error: 'forbidden' });

  const body = (typeof req.body === 'string' ? safeJson(req.body) : req.body) as { text?: unknown } | null;
  const text = typeof body?.text === 'string' ? body.text.slice(0, MAX_CHARS) : '';
  if (text.trim().length < 3) return res.status(400).json({ error: 'empty' });

  const key = createHash('sha256').update(text).digest('hex');
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return res.status(200).json({ ...(hit.body as object), cached: true });

  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; used = 0; }
  if (used >= DAILY_CAP) return res.status(429).json({ error: 'daily_cap' });
  used++;

  try {
    const { proposal, model, ms } = await extract(text);
    const out = { proposal, model, ms };
    cache.set(key, { at: Date.now(), body: out });
    if (cache.size > 300) cache.delete(cache.keys().next().value as string);
    return res.status(200).json({ ...out, cached: false });
  } catch (e) {
    const code = e instanceof LlmError ? e.code : 'provider';
    return res.status(code === 'rate_limited' ? 429 : 502).json({ error: code });
  }
}

function safeJson(s: string) { try { return JSON.parse(s); } catch { return null; } }
