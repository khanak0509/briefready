// Probe: send one request to the real model, then run the verifier on what came back.
// Usage:  npx tsx scripts/probe.ts "need a 5 page site for my cafe"
//         npx tsx scripts/probe.ts --file samples/some-request.txt
//         add --json to also print the raw proposal as JSON
// Reads OPENAI_API_KEY / OPENAI_MODEL from .env.local. Never prints the key.
import { existsSync, readFileSync } from 'node:fs';
import { extract } from '../src/server/llm';
import { analyze } from '../src/core/verify';
import { decisionById } from '../src/core/checklist';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');

const args = process.argv.slice(2);
const showJson = args.includes('--json');
const fileAt = args.indexOf('--file');
const text = fileAt >= 0 ? readFileSync(args[fileAt + 1], 'utf8') : args.filter((a) => !a.startsWith('--')).join(' ');
if (!text.trim()) {
  console.error('usage: npx tsx scripts/probe.ts "request text" | --file path [--json]');
  process.exit(1);
}

const out = await extract(text);
const r = analyze(text, out.proposal);

console.log(`\nmodel ${out.provider}/${out.model}  ${out.ms} ms  tokens in ${out.tokens?.in ?? '?'} out ${out.tokens?.out ?? '?'}`);
console.log(`project type: ${out.proposal.projectType}\n`);

console.log('PROPOSAL (what the model said)');
for (const it of out.proposal.items) {
  const v = it.value ? ` value=${it.value.type}:${it.value.raw}` : '';
  console.log(`  ${it.id.padEnd(4)} ${it.label.padEnd(9)} ${it.polarity.padEnd(8)} ${String(it.decisionId).padEnd(16)} ${JSON.stringify(it.spans)}${v}`);
}
if (showJson) console.log(JSON.stringify(out.proposal, null, 2));

console.log('\nPROOF (what the code did with each item)');
for (const p of r.proof) console.log(`  ${p.itemId.padEnd(4)} ${p.outcome.padEnd(9)} ${String(p.decisionId).padEnd(16)} ${p.reason}`);

console.log('\nDECISIONS');
for (const d of r.decisions) {
  const pts = r.points.filter((p) => d.pointIds.includes(p.id));
  const quote = pts.length ? pts.map((p) => `${p.polarity === 'excluded' ? 'NOT ' : ''}“${p.quote}”`).join(' + ')
    : d.cue ? `cue “${r.source.slice(d.cue.start, d.cue.end)}”` : '';
  const flag = d.conflict ? ' [conflict]' : d.negatedCue ? ' [negated cue]' : '';
  console.log(`  ${d.status.padEnd(9)} ${(decisionById(d.id)?.title ?? d.id).padEnd(26)} ${quote}${flag}`);
}
const s = r.stats;
console.log(`\n${s.confirmed} confirmed, ${s.unclear} unclear, ${s.missing} missing of ${s.applicable}; proof: ${s.passed} passed, ${s.corrected} corrected, ${s.moved} moved, ${s.dropped} dropped, ${s.rejected} rejected`);
