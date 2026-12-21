// Screenshots every /dev/preview screen at phone, tablet, desktop and foldable sizes,
// and reports any page that scrolls sideways. Usage: node scripts/dev/screenshots.mjs <outDir> [baseUrl]
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const out = process.argv[2] ?? 'screenshots';
const base = process.argv[3] ?? 'http://localhost:3000';
const screens = ['admin-overview', 'admin-station', 'admin-supply', 'admin-users', 'analytics', 'viewer-overview', 'manager-home', 'manager-home-done', 'manager-eod', 'manager-supplies'];
const sizes = [
  { name: 'fold-cover-280', width: 280, height: 653 },
  { name: 'phone-360', width: 360, height: 780 },
  { name: 'phone-390', width: 390, height: 844 },
  { name: 'fold-open-673', width: 673, height: 841 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'tablet-land-1024', width: 1024, height: 768 },
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'spanned-1600', width: 1600, height: 900, spanned: true },
];
const only = process.env.ONLY?.split(',');

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const problems = [];
for (const size of sizes) {
  const ctx = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1, hasTouch: size.width < 1024 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`${size.name}: page error ${e.message}`));
  let cdp;
  if (size.spanned) {
    cdp = await ctx.newCDPSession(page);
    // Vertical hinge in the middle: two side-by-side segments.
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: size.width, height: size.height, deviceScaleFactor: 1, mobile: false,
      displayFeature: { orientation: 'vertical', offset: size.width / 2 - 10, maskLength: 20 },
    }).catch((e) => problems.push(`spanned emulation unavailable: ${e.message}`));
  }
  for (const s of screens) {
    if (only && !only.includes(s)) continue;
    await page.goto(`${base}/dev/preview/${s}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    if (size.spanned && !(await page.evaluate(() => matchMedia('(horizontal-viewport-segments: 2)').matches))) problems.push(`${s}: spanned media query did not match`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 1) {
      const culprits = await page.evaluate(() => [...document.querySelectorAll('body *')]
        .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
        .slice(0, 4).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`));
      problems.push(`${size.name} ${s}: scrolls sideways by ${overflow}px → ${culprits.join(' | ')}`);
    }
    const file = `${out}/${s}__${size.name}.png`;
    if (size.spanned) {
      // Playwright's own screenshot resets device emulation (and the hinge), so capture via CDP.
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(file, Buffer.from(data, 'base64'));
    } else {
      await page.screenshot({ path: file, fullPage: true });
    }
  }
  await ctx.close();
}
await browser.close();
console.log(problems.length ? problems.join('\n') : 'No sideways scrolling or page errors.');
