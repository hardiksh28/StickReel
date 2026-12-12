// Renders launch/press images into public/press/ using scripts/launch.html and the real renderer.
//   npx vite --port 5199 &   then   node scripts/render-launch.mjs
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'press'); mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE || 'http://localhost:5199';
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1270, height: 760 } });
page.on('pageerror', (e) => console.error('pageerror', e.message));
for (const [i, shot] of ['hero', 'hindi', 'quiz', 'formats', 'thumb'].entries()) {
  await page.goto(`${BASE}/scripts/launch.html?shot=${shot}`);
  await page.waitForFunction(() => window.__done, null, { timeout: 30000 });
  const name = shot === 'thumb' ? 'thumbnail.png' : `gallery-${i + 1}-${shot}.png`;
  writeFileSync(join(OUT, name), await page.locator('#c').screenshot({ type: 'png' }));
  console.log('rendered', name);
}
await browser.close();
