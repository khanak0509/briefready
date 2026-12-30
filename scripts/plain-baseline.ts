// The "plain prompt" baseline used in the README and the project PDF: one request, one generic prompt, no checking.
//
// Usage:  npx tsx scripts/plain-baseline.ts docs/plain-prompt/yoga-studio.txt
// Needs OPENAI_API_KEY and OPENAI_MODEL in .env.local (the same model BriefReady uses). Prints the brief the model writes.
//
// This is deliberately the obvious thing a person would try first. It is a first illustration for Round 3 improvement B,
// not a benchmark: see docs/PLAIN-PROMPT.md for what it showed and what it does not prove.
import { existsSync, readFileSync } from 'node:fs';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const file = process.argv[2];
if (!file) { console.error('usage: npx tsx scripts/plain-baseline.ts <file with a client message>'); process.exit(1); }

export const PLAIN_PROMPT =
  'Turn this client request into a clear project brief for a freelancer. Separate what is confirmed, what is unclear ' +
  'and what is missing, and list questions to ask the client.';

const text = readFileSync(file, 'utf8').trim();
const res = await fetch('https://api.openai.com/v1/chat/completions', {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
  body: JSON.stringify({ model: process.env.OPENAI_MODEL, messages: [{ role: 'user', content: `${PLAIN_PROMPT}\n\n${text}` }] }),
});
const json = (await res.json()) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } };
console.log(json.choices?.[0]?.message?.content ?? `error: ${json.error?.message ?? 'no reply'}`);
