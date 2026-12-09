// Screenshots of the running dev server for eyeballing: node scripts/shot.mjs <url> <outDir> [keys...]
// A key list item "wait:ms" pauses; "shot:name" saves a screenshot.
import { chromium } from '@playwright/test';

const [url = 'http://localhost:5173/', out = '.superpowers/shots', ...steps] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
const logs = [];
page.on('console', (m) => logs.push(`${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
await page.goto(url);
await page.waitForTimeout(6000);
for (const s of steps.length ? steps : ['shot:start']) {
  if (s.startsWith('wait:')) await page.waitForTimeout(Number(s.slice(5)));
  else if (s.startsWith('shot:')) await page.screenshot({ path: `${out}/${s.slice(5)}.png` });
  else await page.keyboard.press(s);
}
console.log(logs.slice(-15).join('\n'));
await browser.close();
