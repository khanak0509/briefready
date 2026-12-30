// GET /api/health: is the function up, and which providers are configured. Names only, never keys or models.
import { providersFromEnv } from '../src/server/llm.js';
import type { Req, Res } from './analyze.js';

export default function health(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: 'method_not_allowed' }); }
  return res.status(200).json({ ok: true, providers: providersFromEnv().map((p) => p.name) });
}
