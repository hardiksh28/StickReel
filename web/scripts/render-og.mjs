// Renders a 1200×630 social preview for every template into public/og/templates/<slug>.jpg,
// using the real renderer. Run occasionally (images are committed):
//   npx vite --port 5199 &   then   node scripts/render-og.mjs
// Env: BASE (default http://localhost:5199), CHROME_PATH (optional), ONLY=slug1,slug2 (optional)
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEMPLATES, CATEGORIES } from './seo-data.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'og', 'templates');
mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE || 'http://localhost:5199';
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null;
const KICKER = { money: 'Free money explainer template', india: 'Free India explainer template', science: 'Free science explainer template', tech: 'Free tech explainer template', life: 'Free life-skills video template', history: 'Free history story template', quiz: 'Free quiz video template' };
const themeFor = (t) => (/neon/i.test(t.look) ? 'neon' : /paper/i.test(t.look) ? 'paper' : 'chalkboard');

const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
let n = 0;
for (const t of TEMPLATES) {
  if (only && !only.has(t.slug)) continue;
  const file = join(OUT, `${t.slug}.jpg`);
  if (!only && existsSync(file) && !process.env.FORCE) continue;
  const data = { title: t.title, topic: t.topic, hook: t.hook, lines: t.lines, theme: themeFor(t), kicker: KICKER[t.category] || 'Free video template' };
  await page.goto(`${BASE}/scripts/og.html?slug=${t.slug}#${encodeURIComponent(JSON.stringify(data))}`); // query forces a fresh load per template
  await page.waitForFunction(() => window.__done, null, { timeout: 30000 });
  writeFileSync(file, await page.locator('#og').screenshot({ type: 'jpeg', quality: 82 }));
  n++;
}
await browser.close();
console.log(`OG images rendered: ${n} → ${OUT}`);
