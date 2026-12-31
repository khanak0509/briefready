import { open, sleep } from './shot.mjs';
const U = process.env.BRIEFREADY_URL ?? 'https://briefready-gilt-nine.vercel.app';
const errors = [];
const { browser, page } = await open(1440, 900);
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
const ok = (name, cond) => console.log(cond ? '  PASS' : '  FAIL', name);
await page.goto(U, { waitUntil: 'networkidle0' });
const clickText = (t) => page.evaluate((t) => { const all = [...document.querySelectorAll('button,a')]; (all.find((b) => b.textContent.trim() === t) || all.find((b) => b.textContent.trim().includes(t)))?.click(); }, t);
ok('first visit shows a result, not an empty page', (await page.evaluate(() => document.body.innerText)).includes('Decisions settled'));
await page.keyboard.down('Meta'); await page.keyboard.press('KeyK'); await page.keyboard.up('Meta'); await page.waitForSelector('[cmdk-root]', { timeout: 15000 }).catch(() => {}); await sleep(200);
ok('⌘K opens the palette (lazy loaded)', await page.evaluate(() => !!document.querySelector('[cmdk-root]')));
await page.keyboard.type('contradictory'); await sleep(200);
ok('palette search filters to the Contradictory sample', await page.evaluate(() => document.querySelector('[cmdk-item]')?.textContent.includes('Contradictory')));
await page.keyboard.press('Enter'); await page.waitForFunction(() => document.body.innerText.includes('Cached sample: “Contradictory”'), { timeout: 15000 }).catch(() => {}); await sleep(200);
ok('choosing a sample loads it and closes the palette', await page.evaluate(() => !document.querySelector('[cmdk-root]') && document.body.innerText.includes('Cached sample: “Contradictory”')));
await clickText('See what was checked'); await sleep(400);
ok('proof drawer opens', await page.evaluate(() => !!document.querySelector('[role=dialog]')));
await page.keyboard.press('Escape'); await sleep(300);
ok('Escape closes the drawer', await page.evaluate(() => !document.querySelector('[role=dialog][aria-label="How was this checked?"]')));
// trace both ways
await page.evaluate(() => document.querySelector('.original .seg.confirmed[role=button]')?.click()); await sleep(400);
ok('clicking a highlight flashes its review card', await page.evaluate(() => !!document.querySelector('.card.flash, .card[class*="outline-accent"]')));
await page.evaluate(() => document.querySelector('.card.unclear')?.click()); await sleep(300);
ok('clicking a review card highlights its quote in the request', await page.evaluate(() => !!document.querySelector('.original .seg.active')));
// edit brief
const before = await page.evaluate(() => document.querySelector('textarea[aria-label="Budget"]')?.value);
await page.click('textarea[aria-label="Budget"]'); await page.keyboard.type(' (edited)'); await sleep(200);
ok('brief fields are editable and tagged User-edited', await page.evaluate(() => document.body.innerText.includes('User-edited')));
await clickText('reset'); await sleep(200);
ok('reset restores the original value', (await page.evaluate(() => document.querySelector('textarea[aria-label="Budget"]')?.value)) === before);
// copy
await clickText('Copy for WhatsApp'); await sleep(500);
// strict: a "Copy failed" toast is a failure, and the clipboard must hold the WhatsApp message
ok('copy succeeds and says so', await page.evaluate(() => /copied/i.test(document.body.innerText) && !/Copy failed/.test(document.body.innerText)));
const clip = await page.evaluate(async () => { try { return /^Hi/.test(await navigator.clipboard.readText()); } catch { return null; } });
if (clip === null) console.log('  SKIP the clipboard cannot be read in this browser session (the toast above is the only evidence)'); else ok('the clipboard holds the questions message', clip);
// keep local
await clickText('Edit'); await sleep(200);
await page.evaluate(() => [...document.querySelectorAll('label')].find((l) => /Keep in my browser/.test(l.textContent))?.querySelector('input')?.click());
await page.click('#req'); await page.keyboard.down('Control'); await page.keyboard.press('KeyA'); await page.keyboard.up('Control');
await page.type('#req', 'Need a logo for my cafe. Budget: Rs 8,000. Deadline: 20 January 2027.');
let calls = 0; page.on('request', (r) => { if (r.url().includes('/api/analyze')) calls++; });
await clickText('Analyse'); await sleep(800);
ok('"keep in my browser" makes no network call', calls === 0);
ok('rules-only still confirms labelled fields (Budget:, Deadline:)', await page.evaluate(() => { const v = (l) => document.querySelector(`textarea[aria-label="${l}"]`)?.value; return /8,000/.test(v('Budget') || '') && /20 January 2027/.test(v('Deadline') || ''); }));
console.log('console/page errors:', errors.length ? errors : 'none');
await browser.close();
