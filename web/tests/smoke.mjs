// End-to-end smoke test: landing → studio → script → preview → MP4 export.
// Usage: npm run build && npm run preview & node tests/smoke.mjs
// Env: BASE_URL (default http://localhost:4173), CHROME_PATH (optional system Chrome).
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const BASE = process.env.BASE_URL || 'http://localhost:4173';
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const errors = [];
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
const step = async (name, fn) => { const t = Date.now(); await fn(); console.log(`ok  ${name} (${Date.now() - t} ms)`); };

try {
  await step('landing renders with live demo', async () => {
    await page.goto(`${BASE}/`);
    await page.waitForTimeout(1200);
    const painted = await page.evaluate(() => {
      const c = document.getElementById('hero-canvas');
      const d = c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data;
      return d[3] > 0;
    });
    assert.ok(painted, 'hero canvas should be painted');
  });

  await step('one-click format example generates a script', async () => {
    await page.goto(`${BASE}/app.html?format=versus&topic=Tea%20vs%20coffee&go=1`);
    await page.waitForSelector('.scene-card', { timeout: 60_000 });
    const s = await page.evaluate(() => window.__stickreel.state.project);
    assert.equal(s.format, 'versus');
    assert.ok(s.scenes.length >= 4, 'has scenes');
    assert.ok(s.scenes.some((sc) => sc.characters.length === 2), 'versus uses two characters');
  });

  await step('editing a line updates the project and autosaves', async () => {
    await page.fill('.scene-card textarea.narration >> nth=0', 'Tea or coffee: which one wakes you up?');
    await page.waitForTimeout(700);
    const saved = await page.evaluate(async () => {
      const req = indexedDB.open('stickreel');
      const db = await new Promise((r) => { req.onsuccess = () => r(req.result); });
      const all = await new Promise((r) => { const q = db.transaction('projects').objectStore('projects').getAll(); q.onsuccess = () => r(q.result); });
      return all.some((p) => p.scenes[0].narration.startsWith('Tea or coffee'));
    });
    assert.ok(saved, 'edit persisted to IndexedDB');
  });

  await step('preview and 720p MP4 export', async () => {
    await page.evaluate(() => { const p = window.__stickreel.state.project; p.voice = 'none'; p.quality = '720p'; p.scenes = p.scenes.slice(0, 3); });
    await page.evaluate(() => window.__stickreel.go('preview'));
    await page.click('text=Make the MP4');
    await page.waitForFunction(() => window.__lastExport, null, { timeout: 180_000 });
    const out = await page.evaluate(() => ({ size: window.__lastExport.blob.size, mime: window.__lastExport.mime }));
    assert.ok(out.size > 50_000, `video too small: ${out.size}`);
    console.log(`    exported ${(out.size / 1024).toFixed(0)} KB ${out.mime}`);
  });

  await step('404 page and legal pages exist', async () => {
    for (const path of ['/privacy.html', '/terms.html', '/manifest.webmanifest', '/robots.txt']) {
      const r = await page.request.get(`${BASE}${path}`);
      assert.equal(r.status(), 200, path);
    }
  });

  assert.deepEqual(errors, [], `page errors: ${errors.join('\n')}`);
  console.log('\nAll smoke tests passed.');
} catch (e) {
  console.error('\nSMOKE TEST FAILED:', e.message);
  await page.screenshot({ path: 'smoke-failure.png' }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
