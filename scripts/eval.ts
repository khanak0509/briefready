// Eval: run a gold file through analyze() and measure how close the result is to the human labels.
//
//   npx tsx scripts/eval.ts --cached samples/gold/dev.json     offline: uses samples/gold/proposals-dev.json
//   npx tsx scripts/eval.ts --live   samples/gold/dev.json     calls the model, saves proposals-dev.json
//   npx tsx scripts/eval.ts --rules  samples/gold/dev.json     no model at all (rules-only baseline)
//   add --out path to write the metrics somewhere other than ./metrics.json
//
// Only decisions listed in the gold file are scored; everything else is unconstrained.
import { valueMatchesQuote } from '../src/core/boundary';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DECISION_IDS, decisionsFor } from '../src/core/checklist';
import { fold } from '../src/core/normalize';
import { analyze } from '../src/core/verify';
import type { AnalysisResult, Polarity, ProjectType, Proposal, Status } from '../src/core/types';
import { fewShot, systemPrompt } from '../src/server/prompt';

// ---------------------------------------------------------------- gold format
export const CATEGORIES = ['clear', 'vague', 'negation', 'hinglish', 'injection', 'difficult'] as const;
export interface GoldExpect { decisionId: string; status: Status; polarity?: Polarity; quoteIncludes?: string }
export interface GoldRequest { id: string; category: string; projectType: ProjectType; text: string; expected: GoldExpect[] }

export function loadGold(path: string): GoldRequest[] {
  return JSON.parse(readFileSync(path, 'utf8')) as GoldRequest[];
}

/** Problems with a gold file (empty list = valid). Used by tests/gold.test.ts. */
export function validateGold(reqs: GoldRequest[]): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  for (const r of reqs) {
    const at = `${r.id}:`;
    if (!r.id || ids.has(r.id)) errs.push(`${at} missing or duplicate id`);
    ids.add(r.id);
    if (!(CATEGORIES as readonly string[]).includes(r.category)) errs.push(`${at} unknown category ${r.category}`);
    if (!['website', 'app', 'other'].includes(r.projectType)) errs.push(`${at} unknown projectType ${r.projectType}`);
    if (typeof r.text !== 'string' || !r.text.trim()) errs.push(`${at} empty text`);
    if (!Array.isArray(r.expected) || !r.expected.length) { errs.push(`${at} no expected decisions`); continue; }
    const applicable = new Set(decisionsFor(r.projectType).map((d) => d.id));
    const seen = new Set<string>();
    for (const e of r.expected) {
      const where = `${at} ${e.decisionId}`;
      if (!DECISION_IDS.includes(e.decisionId)) { errs.push(`${where} is not a decision id`); continue; }
      if (!applicable.has(e.decisionId)) errs.push(`${where} does not apply to a ${r.projectType} project`);
      if (seen.has(e.decisionId)) errs.push(`${where} listed twice`);
      seen.add(e.decisionId);
      if (!['confirmed', 'unclear', 'missing'].includes(e.status)) errs.push(`${where} bad status ${e.status}`);
      if (e.polarity !== undefined && !['required', 'excluded'].includes(e.polarity)) errs.push(`${where} bad polarity`);
      if (e.status === 'missing' && (e.polarity || e.quoteIncludes)) errs.push(`${where} is missing, so it cannot have a polarity or quote`);
      if (e.status === 'confirmed' && !e.quoteIncludes) errs.push(`${where} is confirmed but has no quoteIncludes`);
      if (e.quoteIncludes !== undefined && !contains(r.text, e.quoteIncludes)) errs.push(`${where} quote “${e.quoteIncludes}” is not in the text`);
    }
  }
  return errs;
}

/** Word-boundary containment after the same folding the matcher uses (case, punctuation, spacing). */
export function contains(hay: string, needle: string): boolean {
  const n = fold(needle);
  return n.length > 0 && ` ${fold(hay)} `.includes(` ${n} `);
}

// ---------------------------------------------------------------- scoring
export interface Judged {
  requestId: string; decisionId: string; gold: GoldExpect;
  predicted: Status | 'n/a'; evidence: string; polarities: Polarity[];
  statusOk: boolean; quoteOk: boolean; polarityOk: boolean;
  valueOk: boolean; // every number or amount shown with the evidence is the one the quote states (src/core/boundary.ts)
}

/** Compare one analysis with its gold labels, decision by decision. */
export function judge(req: GoldRequest, r: AnalysisResult): Judged[] {
  return req.expected.map((gold) => {
    const d = r.decisions.find((x) => x.id === gold.decisionId);
    const pts = d ? r.points.filter((p) => d.pointIds.includes(p.id)) : [];
    const evidence = pts.length ? pts.map((p) => p.quote).join(' | ') : d?.cue ? r.source.slice(d.cue.start, d.cue.end) : '';
    const predicted: Judged['predicted'] = d ? d.status : 'n/a'; // n/a: the decision did not apply to the type the model chose
    const polarities = [...new Set(pts.map((p) => p.polarity))]; // for Confirmed, pointIds already holds only confirmed points
    const quoteOk = !gold.quoteIncludes || contains(evidence, gold.quoteIncludes);
    // polarity is checked whenever the gold file gives one and we show evidence: an Unclear "not needed?" is
    // as misleading to the user as a Confirmed one. Every point we show must have the gold polarity.
    const polarityOk = !gold.polarity || !pts.length || polarities.every((x) => x === gold.polarity);
    // Added after an outside review (31 Dec): the first evaluation checked status, quote and polarity, so a correct quote
    // next to a wrong displayed amount still scored as right.
    const valueOk = pts.every((p) => !p.value?.raw || valueMatchesQuote(p.value.type, p.value.raw, p.quote));
    return { requestId: req.id, decisionId: gold.decisionId, gold, predicted, evidence, polarities,
      statusOk: predicted === gold.status, quoteOk, polarityOk, valueOk };
  });
}

/** A Confirmed point is "traceable" when every range is a real, unmasked slice of the original text. */
export function traceable(original: string, r: AnalysisResult): { confirmedPoints: number; traceable: number } {
  let n = 0, ok = 0;
  const confirmedIds = new Set(r.decisions.filter((d) => d.status === 'confirmed').flatMap((d) => d.pointIds));
  for (const p of r.points) {
    if (!confirmedIds.has(p.id)) continue;
    n++;
    const good = p.ranges.length > 0 && p.ranges.every((g) =>
      g.end > g.start && original.slice(g.start, g.end).trim().length > 0 && original.slice(g.start, g.end) === r.source.slice(g.start, g.end));
    const rebuilt = p.ranges.map((g) => original.slice(g.start, g.end).trim()).join(' … ');
    if (good && rebuilt === p.quote) ok++;
  }
  return { confirmedPoints: n, traceable: ok };
}

const pct = (a: number, b: number) => (b ? a / b : null);
const f1 = (p: number | null, r: number | null) => (p !== null && r !== null && p + r > 0 ? (2 * p * r) / (p + r) : 0);
function quantile(xs: number[], q: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)];
}

export function metrics(all: Judged[]) {
  // A confirmed decision only counts as correct if its quote and polarity also agree with the gold label.
  const right = (j: Judged) => j.statusOk && j.quoteOk && j.polarityOk && j.valueOk;
  const predC = all.filter((j) => j.predicted === 'confirmed');
  const goldC = all.filter((j) => j.gold.status === 'confirmed');
  const goodC = predC.filter((j) => j.gold.status === 'confirmed' && right(j));
  const goldM = all.filter((j) => j.gold.status === 'missing');
  const perStatus = Object.fromEntries((['confirmed', 'unclear', 'missing'] as const).map((s) => {
    const pred = all.filter((j) => j.predicted === s);
    const gold = all.filter((j) => j.gold.status === s);
    const tp = pred.filter((j) => j.gold.status === s && (s !== 'confirmed' || right(j))).length;
    const p = pct(tp, pred.length), r = pct(tp, gold.length);
    return [s, { gold: gold.length, predicted: pred.length, correct: tp, precision: p, recall: r, f1: f1(p, r) }];
  })) as Record<Status, { gold: number; predicted: number; correct: number; precision: number | null; recall: number | null; f1: number }>;
  // Unsupported assertion: we say Confirmed, but the gold file says nothing supports it (missing),
  // or the quote we show does not contain the evidence, or the polarity is the opposite.
  const unsupported = predC.filter((j) => j.gold.status === 'missing' || !j.quoteOk || !j.polarityOk || !j.valueOk);
  const overconfirmed = predC.filter((j) => j.gold.status === 'unclear');
  return {
    labelled: all.length,
    statusAccuracy: pct(all.filter((j) => j.statusOk).length, all.length),
    confirmedPrecision: pct(goodC.length, predC.length),
    confirmedRecall: pct(goodC.length, goldC.length),
    missingRecall: pct(goldM.filter((j) => j.predicted === 'missing').length, goldM.length),
    macroF1: (perStatus.confirmed.f1 + perStatus.unclear.f1 + perStatus.missing.f1) / 3,
    perStatus,
    unsupportedAssertions: unsupported.length,
    overconfirmed: overconfirmed.length,
    unsupportedList: unsupported.map((j) => `${j.requestId}/${j.decisionId}: “${j.evidence}”`),
    polarityErrors: all.filter((j) => !j.polarityOk).length,
    polarityErrorList: all.filter((j) => !j.polarityOk).map((j) => `${j.requestId}/${j.decisionId}: gold ${j.gold.polarity}, got ${j.polarities.join('+')} “${j.evidence}”`),
  };
}

// ---------------------------------------------------------------- proposals cache
export interface CachedProposal { proposal: Proposal | null; ms: number | null; tokens: { in: number; out: number } | null; error?: string }
export interface ProposalFile { model: string; promptHash: string; createdAt: string; items: Record<string, CachedProposal> }

export function promptHash(): string {
  return createHash('sha256').update(systemPrompt() + JSON.stringify(fewShot())).digest('hex').slice(0, 12);
}
export function proposalsPath(goldPath: string): string {
  return join(dirname(goldPath), `proposals-${basename(goldPath, '.json')}.json`);
}

/** Rough token count for one request: prompt + examples + text, at ~4 characters per token. */
export function estimateTokens(text: string): number {
  const shots = fewShot().reduce((n, s) => n + s.user.length + s.assistant.length, 0);
  return Math.round((systemPrompt().length + shots + text.length + 40) / 4);
}

// ---------------------------------------------------------------- main
async function main() {
  const args = process.argv.slice(2);
  const mode = args.includes('--live') ? 'live' : args.includes('--rules') ? 'rules' : 'cached';
  const outAt = args.indexOf('--out');
  const outPath = outAt >= 0 ? args[outAt + 1] : 'metrics.json';
  const goldPath = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--out');
  if (!goldPath) { console.error('usage: npx tsx scripts/eval.ts --cached|--live|--rules <gold.json> [--out metrics.json]'); process.exit(1); }

  const gold = loadGold(goldPath);
  const errs = validateGold(gold);
  if (errs.length) { console.error('gold file is invalid:\n  ' + errs.join('\n  ')); process.exit(1); }

  let cache: ProposalFile | null = null;
  if (mode === 'cached') {
    const p = proposalsPath(goldPath);
    if (!existsSync(p)) { console.error(`no cached proposals at ${p}; run with --live first`); process.exit(1); }
    cache = JSON.parse(readFileSync(p, 'utf8')) as ProposalFile;
    if (cache.promptHash !== promptHash()) console.warn(`note: proposals were made with an older prompt (${cache.promptHash}, now ${promptHash()})`);
  }
  if (mode === 'live') {
    if (existsSync('.env.local')) process.loadEnvFile('.env.local');
    const { extract, providersFromEnv } = await import('../src/server/llm');
    const model = providersFromEnv()[0]?.model ?? 'none';
    cache = { model, promptHash: promptHash(), createdAt: new Date().toISOString(), items: {} };
    for (const r of gold) {
      process.stdout.write(`  ${r.id} … `);
      try {
        const out = await extract(r.text);
        cache.items[r.id] = { proposal: out.proposal, ms: out.ms, tokens: out.tokens };
        console.log(`${out.ms} ms, ${out.proposal.items.length} items`);
      } catch (e) {
        cache.items[r.id] = { proposal: null, ms: null, tokens: null, error: (e as Error).message.slice(0, 120) };
        console.log(`failed (${(e as Error).message.slice(0, 60)}), scored as rules-only`);
      }
    }
    writeFileSync(proposalsPath(goldPath), JSON.stringify(cache, null, 2) + '\n');
  }

  const judged: Judged[] = [];
  const proof = { proposed: 0, passed: 0, corrected: 0, moved: 0, dropped: 0, rejected: 0 };
  let confirmedPoints = 0, traced = 0, typeRight = 0, failures = 0;
  const lat: number[] = [], tokIn: number[] = [], tokOut: number[] = [], est: number[] = [];
  console.log(`\n${'request'.padEnd(14)} ${'category'.padEnd(10)} ${'type'.padEnd(8)} ok   wrong (decision gold→got)`);
  for (const req of gold) {
    const c = mode === 'rules' ? null : cache!.items[req.id];
    if (mode === 'cached' && !c) { console.error(`no cached proposal for ${req.id}; run --live again`); process.exit(1); }
    if (c?.error) failures++;
    const r = analyze(req.text, c?.proposal ?? null, mode === 'rules' ? { projectType: req.projectType } : {});
    const js = judge(req, r);
    judged.push(...js);
    for (const k of Object.keys(proof) as (keyof typeof proof)[]) proof[k] += r.stats[k];
    const t = traceable(req.text, r);
    confirmedPoints += t.confirmedPoints; traced += t.traceable;
    if (r.projectType === req.projectType) typeRight++;
    if (c?.ms != null) lat.push(c.ms);
    if (c?.tokens) { tokIn.push(c.tokens.in); tokOut.push(c.tokens.out); }
    est.push(estimateTokens(req.text));
    const bad = js.filter((j) => !(j.statusOk && j.quoteOk && j.polarityOk))
      .map((j) => `${j.decisionId} ${j.gold.status[0]}→${j.predicted === 'n/a' ? 'n/a' : j.predicted[0]}${!j.quoteOk ? '(quote)' : ''}${!j.polarityOk ? '(polarity)' : ''}`);
    console.log(`${req.id.padEnd(14)} ${req.category.padEnd(10)} ${r.projectType.padEnd(8)} ${String(js.length - bad.length).padStart(2)}/${String(js.length).padEnd(2)} ${bad.join(', ')}`);
  }

  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  const m = metrics(judged);
  const out = {
    gold: goldPath, mode, model: cache?.model ?? null, promptHash: promptHash(), proposalsPromptHash: cache?.promptHash ?? null,
    requests: gold.length, modelFailures: failures, projectTypeAccuracy: pct(typeRight, gold.length),
    ...m,
    sourceTraceability: pct(traced, confirmedPoints), confirmedPoints,
    proof,
    latencyMs: { median: quantile(lat, 0.5), p95: quantile(lat, 0.95), n: lat.length },
    tokensPerRequest: { measuredIn: avg(tokIn), measuredOut: avg(tokOut), estimatedIn: avg(est) },
  };
  writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n');

  const f = (x: number | null) => (x === null ? '  -  ' : `${(100 * x).toFixed(1)}%`);
  console.log(`
mode ${mode}${out.model ? ` (${out.model})` : ''}, ${gold.length} requests, ${m.labelled} labelled decisions
  status accuracy        ${f(m.statusAccuracy)}
  confirmed precision    ${f(m.confirmedPrecision)}
  confirmed recall       ${f(m.confirmedRecall)}
  missing recall         ${f(m.missingRecall)}
  macro-F1 (3 statuses)  ${f(m.macroF1)}
  source traceability    ${f(out.sourceTraceability)} of ${confirmedPoints} confirmed points
  unsupported assertions ${m.unsupportedAssertions}   (confirmed while gold says unclear: ${m.overconfirmed})
  polarity errors        ${m.polarityErrors}
  project type accuracy  ${f(out.projectTypeAccuracy)}
  proof                  ${proof.passed} passed, ${proof.corrected} corrected, ${proof.moved} moved, ${proof.dropped} dropped, ${proof.rejected} rejected of ${proof.proposed}
  latency                median ${out.latencyMs.median ?? '-'} ms, p95 ${out.latencyMs.p95 ?? '-'} ms
  tokens / request       in ${out.tokensPerRequest.measuredIn ?? '-'} (estimate ${out.tokensPerRequest.estimatedIn}), out ${out.tokensPerRequest.measuredOut ?? '-'}
wrote ${outPath}`);
  if (m.unsupportedList.length) console.log('unsupported:\n  ' + m.unsupportedList.join('\n  '));
  if (m.polarityErrorList.length) console.log('polarity errors:\n  ' + m.polarityErrorList.join('\n  '));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
