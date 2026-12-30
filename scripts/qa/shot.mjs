import puppeteer from 'puppeteer-core';
// Set CHROME to your Chrome/Chromium binary if it is not the macOS default.
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export async function open(width, height, mobile = false) {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile });
  return { browser, page };
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
