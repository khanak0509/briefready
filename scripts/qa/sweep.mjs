import { open, sleep } from './shot.mjs';
const U = process.env.BRIEFREADY_URL ?? 'https://briefready-gilt-nine.vercel.app';
const REQ = "Hi, I run a small clinic in Jaipur. We need a website with about 6 pages and online appointment booking. My budget is around 50k, maybe a bit more. Make it look clean and trustworthy. Need it live before Diwali. We don't need a blog. Also we already have a logo.";
for (const [w, h, mobile] of [[320, 640, true], [375, 812, true], [390, 844, true], [768, 1024, true], [1024, 768, false], [1280, 800, false], [1440, 900, false]]) {
  const { browser, page } = await open(w, h, mobile);
  await page.goto(U, { waitUntil: 'networkidle0' });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Paste your own request')?.click());
  await sleep(200);
  await page.click('#req'); await page.type('#req', REQ, { delay: 0 });
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Analyse')?.click());
  await page.waitForFunction(() => document.body.innerText.includes('Model result merged'), { timeout: 30000 });
  await sleep(500);
  const r = await page.evaluate((vw) => {
    const bad = [];
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') continue;
      if (el.closest('[aria-hidden=true], .sr-only')) continue;
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if (b.right > vw + 1 || b.left < -1) bad.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} right=${Math.round(b.right)}`);
    }
    const main = document.querySelector('main');
    return { bad: bad.slice(0, 4), count: bad.length, mainScroll: main ? main.scrollWidth - main.clientWidth : 0 };
  }, w);
  console.log(`${String(w).padStart(4)}px  offscreen elements: ${r.count}  main sideways scroll: ${r.mainScroll}px`, r.count ? r.bad : '');
  if (w === 390 || w === 320) await page.screenshot({ path: `w${w}_result.png` });
  if (w === 390) await page.screenshot({ path: `w390_full.png`, fullPage: true });
  await browser.close();
}
