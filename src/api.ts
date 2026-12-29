import type { Proposal } from './core/types';

export interface ModelReply { proposal: Proposal; model: string; ms: number; cached: boolean }
export class ApiError extends Error {
  code: string;
  constructor(code: string) { super(code); this.code = code; }
}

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

export async function fetchProposal(text: string, signal: AbortSignal): Promise<ModelReply> {
  let res: Response;
  try {
    res = await fetch('/api/analyze', {
      method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new ApiError('timeout');
    throw new ApiError('network');
  }
  if (!res.ok) {
    let code = 'provider';
    try { code = ((await res.json()) as { error?: string }).error ?? code; } catch { /* keep default */ }
    throw new ApiError(res.status === 404 ? 'network' : code);
  }
  const data = (await res.json()) as ModelReply;
  if (!data?.proposal || data.proposal.schemaVersion !== 1) throw new ApiError('bad_output');
  return data;
}
