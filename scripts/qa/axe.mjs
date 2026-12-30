import { readFileSync } from 'node:fs';
import { open, sleep } from './shot.mjs';
const axe = readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
const U = process.env.BRIEFREADY_URL ?? 'https://briefready-gilt-nine.vercel.app';
const { browser, page } = await open(1280, 900);
await page.goto(U, { waitUntil: 'networkidle0' });
await new Promise((r) => setTimeout(r, 2500));
async function audit(label) {
  await page.evaluate(axe);
  const r = await page.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, n: v.nodes.length, sample: v.nodes[0].html.slice(0, 110) })));
  console.log(`\n== ${label}: ${r.length} issue types`);
  for (const v of r) console.log(` [${v.impact}] ${v.id} x${v.n}: ${v.help}\n     e.g. ${v.sample}`);
}
await audit('home (sample result)');
await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Edit/.test(b.textContent))?.click());
await sleep(300);
await audit('editor open');
await browser.close();
