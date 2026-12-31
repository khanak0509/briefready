// Informal model comparison: which small model agrees most with our expected answers, and how fast?
//
// Usage:  npx tsx scripts/bench-models.ts gpt-5.4-mini gpt-4o-mini gpt-5.4-nano gpt-4.1-mini
// Needs OPENAI_API_KEY in .env.local. Costs a few cents. Results: docs/MODEL-BENCHMARK.md.
//
// What it measures: for each of the six HAND-WRITTEN cached samples (src/samples.ts), the status (Confirmed /
// Unclear / Missing) the checker settles on when it is fed the model's reply, against the status it settles on
// when it is fed our hand-written proposal for the same text. The three samples recorded from the real model
// (Hindi, hidden instruction, “make it pop”) are left out on purpose: their "expected" side is itself a model reply.
// It is a small, informal check used to pick a model, NOT a benchmark: six requests, one run each, our own answers.
// The real evaluation is scripts/eval.ts on the gold sets (samples/gold/).
import { existsSync } from 'node:fs';
import { extract, type LlmConfig } from '../src/server/llm';
import { SAMPLES } from '../src/samples';
import { analyze } from '../src/core/verify';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const models = process.argv.slice(2);
if (!models.length) { console.error('usage: npx tsx scripts/bench-models.ts <model> [<model> ...]'); process.exit(1); }

const handWritten = SAMPLES.slice(0, 6);
for (const model of models) {
  const cfg: LlmConfig = { name: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: process.env.OPENAI_API_KEY!, model, adaption: false };
  let agree = 0, total = 0, rejected = 0, fails = 0, tin = 0, tout = 0;
  const ms: number[] = [];
  for (const s of handWritten) {
    const expected = analyze(s.text, s.proposal);
    try {
      const r = await extract(s.text, [cfg]);
      const got = analyze(s.text, r.proposal);
      for (const d of expected.decisions) { total++; if (got.decisions.find((x) => x.id === d.id)?.status === d.status) agree++; }
      rejected += got.stats.rejected; ms.push(r.ms); tin += r.tokens?.in ?? 0; tout += r.tokens?.out ?? 0;
    } catch (e) { fails++; console.error(`  ${model} ${s.id}: ${(e as Error).message.slice(0, 100)}`); }
  }
  ms.sort((a, b) => a - b);
  console.log(`${model.padEnd(14)} agreement ${agree}/${total}  rejected quotes ${rejected}  failures ${fails}  median ${ms[Math.floor(ms.length / 2)] ?? '-'} ms  tokens in ${tin} out ${tout}`);
}
