// Browser side of POST /api/analyze (api/analyze.ts). It fetches the model's Proposal and nothing else: the checking
// happens afterwards, in the browser, in analyze() from core/verify.ts. So even a bad or hostile reply from here can
// only produce proposals that then get rejected quote by quote. Called by App.tsx.
import type { Proposal } from './core/types';

// ms is the model's own time; cached means the server answered from its one-hour cache (no model call, no cost).
export interface ModelReply { proposal: Proposal; model: string; ms: number; cached: boolean }
// code is one of the keys of API_MESSAGES. Most come from the server's error body; 'timeout' and 'network' are decided
// here, because with no answer there is no body to read.
export class ApiError extends Error {
  code: string;
  constructor(code: string) { super(code); this.code = code; }
}

// What the banner says when the model could not be used. Each one is the first half of a sentence: App.tsx adds
// ", so this is the rules-only result: ..." (no full stop here on purpose). A failed model call is never fatal, the
// rules-only result is still shown.
// Not listed: too_long, bad_json, method_not_allowed. The UI cuts the text at the server's 6,000-character limit and
// always sends valid JSON via POST, so only another client could see them; App falls back to a generic sentence.
export const API_MESSAGES: Record<string, string> = {
  timeout: 'The model took too long',
  rate_limited: 'The model is busy right now',
  daily_cap: 'The daily model limit was reached',
  no_key: 'No model is configured on this server',
  bad_output: 'The model reply could not be used',
  network: 'The model could not be reached',
  provider: 'The model returned an error',
  forbidden: 'The request was blocked',
  empty: 'There was nothing to analyse',
};

/** Resolves with the model's Proposal or throws ApiError. The caller owns the abort timer (App.tsx uses 22 s). */
export async function fetchProposal(text: string, signal: AbortSignal): Promise<ModelReply> {
  let res: Response;
  try {
    res = await fetch('/api/analyze', {
      method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
  } catch (e) {
    // The caller's abort timer fired. (Starting a new analysis also aborts the old one; App drops that stale result.)
    if ((e as Error).name === 'AbortError') throw new ApiError('timeout');
    throw new ApiError('network');
  }
  if (!res.ok) {
    // Our server always answers errors as {"error": "<code>"}. Anything else (a proxy's HTML page) stays 'provider'.
    let code = 'provider';
    try { code = ((await res.json()) as { error?: string }).error ?? code; } catch { /* keep default */ }
    // 404 means there is no function behind /api: plain `npm run dev` has none. Say "could not be reached", not
    // "the model returned an error", and fall back to rules-only (README: Run it).
    throw new ApiError(res.status === 404 ? 'network' : code);
  }
  const data = (await res.json()) as ModelReply;
  // Only a shape check, so a 200 that is not our JSON (a captive portal, a proxy page) is not treated as an answer.
  // The content is never trusted: verify.ts checks every quote.
  if (!data?.proposal || data.proposal.schemaVersion !== 1) throw new ApiError('bad_output');
  return data;
}
