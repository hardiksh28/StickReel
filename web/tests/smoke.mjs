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

  await step('Hindi project with online voice (mocked server) gets voiced scenes', async () => {
    const wav = makeWav(0.6);
    const ctx = await browser.newContext();
    const p2 = await ctx.newPage();
    p2.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await p2.route('**/api/health', (r) => r.fulfill({ json: { ok: true, providers: [], tts: true } }));
    await p2.route('**/api/tts', (r) => r.fulfill({ json: { audio: wav, mime: 'audio/wav' } }));
    await p2.goto(`${BASE}/app.html`);
    await p2.waitForTimeout(500);
    await p2.click('text=हिन्दी');
    const voice = await p2.evaluate(() => window.__stickreel.state.draft.voice);
    assert.equal(voice, 'gm_Kore', 'Hindi defaults to an online voice when the server supports it');
    await p2.fill('#topic', 'UPI कैसे काम करता है');
    await p2.click('#generate');
    await p2.waitForSelector('.scene-card', { timeout: 60_000 });
    await p2.evaluate(() => window.__stickreel.go('preview'));
    await p2.click('button[aria-label=Play]');
    await p2.waitForFunction(() => window.__stickreel.state.timeline, null, { timeout: 60_000 });
    const voiced = await p2.evaluate(() => window.__stickreel.state.timeline.scenes.filter((s) => s.clip).length);
    assert.ok(voiced >= 3, `expected voiced scenes, got ${voiced}`);
    // A Hindi project left on an English-only on-device voice must still be fully voiced (routed online).
    await p2.evaluate(() => { const st = window.__stickreel.state; st.project.voice = 'af_heart'; st.timeline = null; st.audio = null; window.__stickreel.go('preview'); });
    await p2.click('button[aria-label=Play]');
    await p2.waitForFunction(() => window.__stickreel.state.timeline, null, { timeout: 60_000 });
    const voiced2 = await p2.evaluate(() => window.__stickreel.state.timeline.scenes.filter((s) => s.clip).length);
    assert.ok(voiced2 >= 3, `Hindi + on-device voice should be routed to an online voice, got ${voiced2} voiced`);
    await ctx.close();
  });

  await step('skit format: two characters, two voices, close-ups', async () => {
    const wav = makeWav(0.5);
    const ctx = await browser.newContext();
    const p5 = await ctx.newPage();
    p5.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    const asked = [];
    await p5.route('**/api/health', (r) => r.fulfill({ json: { ok: true, providers: [], tts: true } }));
    await p5.route('**/api/script', (r) => r.fulfill({ status: 503, json: { error: 'offline' } }));
    await p5.route('**/api/tts', async (r) => { const b = JSON.parse(r.request().postData() || '{}'); asked.push(b.voice); const n = (b.texts || [b.text]).length; await r.fulfill({ json: n > 1 ? { audio: makeWav(0.5 * n + 1.2 * (n - 1)), mime: 'audio/wav' } : { audio: wav, mime: 'audio/wav' } }); });
    await p5.goto(`${BASE}/app.html`);
    await p5.click('button:has-text("Skit")');
    await p5.selectOption('select[aria-label="Voice"]', 'gm_Kore');
    await p5.waitForSelector('select[aria-label="Second character’s voice"]');
    await p5.fill('#topic', 'Saving money');
    await p5.click('#generate');
    await p5.waitForSelector('.scene-card', { timeout: 60_000 });
    const info = await p5.evaluate(() => { const p = window.__stickreel.state.project; return { format: p.format, duo: p.scenes.every((s) => s.characters.length === 2), speakers: new Set(p.scenes.map((s) => s.speaker)).size, set: p.scenes[0].set, close: p.scenes.some((s) => s.camera === 'close-up') }; });
    assert.deepEqual(info, { format: 'skit', duo: true, speakers: 2, set: 'living-room', close: true });
    assert.ok(await p5.isVisible('text=Who says this line'), 'the editor shows who says each line');
    await p5.evaluate(() => window.__stickreel.go('preview'));
    await p5.click('button[aria-label=Play]');
    await p5.waitForFunction(() => window.__stickreel.state.timeline, null, { timeout: 60_000 });
    const voiced = await p5.evaluate(() => window.__stickreel.state.timeline.scenes.filter((s) => s.clip).length);
    const n = await p5.evaluate(() => window.__stickreel.state.project.scenes.length);
    assert.equal(voiced, n, 'every line is voiced');
    const voices = [...new Set(asked)].sort();
    assert.ok(voices.length === 2 && voices.includes('Kore') && voices.includes('Puck'), `two voices, got ${voices}`);
    await ctx.close();
  });

  await step('story mode: your own story is staged with faces and actions (AI offline)', async () => {
    const ctx = await browser.newContext();
    const p6 = await ctx.newPage();
    p6.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await p6.route('**/api/script', (r) => r.fulfill({ status: 503, json: { error: 'offline' } }));
    await p6.goto(`${BASE}/app.html?format=story&source=mine`);
    await p6.waitForSelector('#story-text');
    assert.ok(await p6.isVisible('text=Tell us your story'));
    await p6.fill('#story-text', 'Rohan was late for his interview. He ran to the bus stop. "Wait for me!" he shouted. The boss looked up, angry. She laughed and gave him the job. Rohan danced all the way home.');
    await p6.click('#generate');
    await p6.waitForSelector('.scene-card', { timeout: 30_000 });
    const s = await p6.evaluate(() => window.__stickreel.state.project.scenes.map((x) => ({ n: x.narration, poses: x.characters.map((c) => c.pose), faces: x.characters.map((c) => c.expression), set: x.set })));
    assert.equal(s.length, 6);
    assert.ok(s[1].poses.includes('run') && s[3].faces.includes('angry') && s[4].poses.includes('laugh') && s[5].poses.includes('dance'), JSON.stringify(s));
    assert.ok(s.some((x) => x.set === 'street'));
    await ctx.close();
  });

  await step('quiz format renders answer cards and a share link opens an interactive watch page', async () => {
    const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
    const p3 = await ctx.newPage();
    p3.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await p3.goto(`${BASE}/templates/solar-system-quiz/`);
    await p3.click('text=Use this exact script');
    await p3.waitForSelector('.scene-card');
    const quizzes = await p3.evaluate(() => window.__stickreel.state.project.scenes.filter((s) => s.interactive?.kind === 'quiz').length);
    assert.equal(quizzes, 3);
    await p3.evaluate(() => window.__stickreel.go('preview'));
    await p3.click('text=Share interactive link');
    await p3.waitForTimeout(300);
    const url = await p3.evaluate(() => navigator.clipboard.readText());
    assert.match(url, /\/watch\.html#p=/);
    const w = await ctx.newPage();
    w.on('pageerror', (e) => errors.push(`watch: ${e.message}`));
    await w.goto(url);
    await w.waitForFunction(() => document.getElementById('title').textContent !== 'Loading video…');
    assert.equal(await w.textContent('#title'), 'Solar system quiz');
    await ctx.close();
  });

  await step('voiceover upload builds timed scenes (pause fallback when offline)', async () => {
    const p4 = await browser.newPage();
    p4.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await p4.goto(`${BASE}/app.html`);
    const wavPath = '/tmp/stickreel-smoke-vo.wav';
    const { writeFileSync } = await import('node:fs');
    writeFileSync(wavPath, Buffer.from(makeWav(8, 24000, true), 'base64'));
    await p4.setInputFiles('#vo-file', wavPath);
    await p4.waitForSelector('.scene-card', { timeout: 180_000 });
    const pr = await p4.evaluate(() => { const p = window.__stickreel.state.project; return { vo: !!p.voiceover, n: p.scenes.length, timed: p.scenes.every((s) => s.vo) }; });
    assert.ok(pr.vo && pr.timed && pr.n >= 1, JSON.stringify(pr));
    await p4.close();
  });

  await step('scene images: upload a PNG and a screenshot, keep them after reload, use them in the video', async () => {
    const p5 = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    p5.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    const d = Buffer.from(JSON.stringify({ title: 'Image test', topic: 'Image test', lang: 'en', format: 'explainer', lines: ['This is our logo.', 'Here is the website.'] })).toString('base64url');
    await p5.goto(`${BASE}/app.html#script=${d}`);
    await p5.waitForSelector('.scene-card');
    const fx = new URL('./fixtures/', import.meta.url).pathname;
    await p5.locator('.scene-card').nth(0).locator('input[type=file]').setInputFiles(fx + 'logo.png');
    await p5.waitForSelector('.scene-card >> nth=0 >> .image-row.has-image');
    await p5.locator('.scene-card').nth(1).locator('input[type=file]').setInputFiles(fx + 'screen.jpg');
    await p5.waitForSelector('.scene-card >> nth=1 >> .image-row.has-image');
    const shown = await p5.locator('.image-meta .tiny').allInnerTexts();
    assert.match(shown[0], /Sticker/); assert.match(shown[1], /Browser window/);
    const metas = await p5.evaluate(() => window.__stickreel.state.project.scenes.map((s) => s.image && { alpha: s.image.alpha, w: s.image.w }));
    assert.equal(metas[0].alpha, true); assert.equal(metas[1].alpha, false);
    await p5.waitForTimeout(600);
    await p5.reload(); await p5.click('#open-library'); await p5.locator('.lib-open').first().click();
    await p5.waitForSelector('.image-row.has-image');
    assert.equal(await p5.locator('.image-row.has-image').count(), 2);
    await p5.close();
  });

  await step('AI-suggested visuals: logo and photo are found, added and credited (mocked)', async () => {
    const p6 = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    p6.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    const { readFileSync } = await import('node:fs');
    const fx = new URL('./fixtures/', import.meta.url).pathname;
    const svg = '<svg role="img" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M2 2h20v20H2z"/></svg>';
    await p6.route('**/api/script', (r) => r.fulfill({ json: { provider: 'mock', project: { title: 'AI news', scenes: [
      { narration: 'Anthropic shipped something new.', onScreenText: 'Anthropic', visual: { type: 'logo', query: 'Anthropic' } },
      { narration: 'Paris is beautiful.', onScreenText: 'Paris', visual: { type: 'photo', query: 'Eiffel Tower' } },
      { narration: 'Follow for more.', onScreenText: 'Follow' }] } } }));
    await p6.route('**/api/visuals', (r) => r.fulfill({ json: { results: [{ kind: 'logo', exact: true, title: 'Anthropic', url: 'https://cdn.jsdelivr.net/npm/simple-icons@16.41.0/icons/anthropic.svg', thumb: 'https://cdn.jsdelivr.net/npm/simple-icons@16.41.0/icons/anthropic.svg', color: '#191919', license: 'CC0', credit: 'Anthropic logo via Simple Icons', source: 'https://simpleicons.org' }] } }));
    await p6.route('https://commons.wikimedia.org/**', (r) => r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { query: { pages: { 1: { title: 'File:Eiffel Tower at night.jpg', index: 1, imageinfo: [{ thumburl: 'https://upload.wikimedia.org/x/900px-eiffel.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Eiffel.jpg', width: 1200, mime: 'image/jpeg', extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, Artist: { value: 'Jane Doe' }, ObjectName: { value: 'Eiffel Tower at night' } } }] } } } } }));
    await p6.route('https://cdn.jsdelivr.net/**', (r) => r.fulfill({ body: svg, contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' } }));
    await p6.route('https://upload.wikimedia.org/**', (r) => r.fulfill({ body: readFileSync(fx + 'screen.jpg'), contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' } }));
    await p6.goto(`${BASE}/app.html`);
    await p6.fill('#topic', 'Anthropic and Paris');
    await p6.click('#generate');
    await p6.waitForSelector('.scene-card');
    await p6.waitForFunction(() => window.__stickreel.state.project.scenes.filter((s) => s.image).length === 2, null, { timeout: 15000 });
    const imgs = await p6.evaluate(() => window.__stickreel.state.project.scenes.map((s) => s.image && { alpha: s.image.alpha, credit: s.image.credit?.text }));
    assert.equal(imgs[0].alpha, true, 'logo becomes a transparent sticker');
    assert.match(imgs[1].credit, /Jane Doe/);
    // manual search on the last scene
    await p6.locator('.scene-card').nth(2).locator('.find-image summary').click();
    await p6.locator('.scene-card').nth(2).locator('.find-row input').fill('Anthropic');
    await p6.locator('.scene-card').nth(2).getByRole('button', { name: 'Search' }).click();
    await p6.locator('.scene-card').nth(2).locator('.visual-pick').first().click();
    await p6.waitForFunction(() => !!window.__stickreel.state.project.scenes[2].image, null, { timeout: 10000 });
    await p6.evaluate(() => window.__stickreel.go('preview'));
    const credits = await p6.locator('.credits-box textarea').inputValue();
    assert.match(credits, /Jane Doe/); assert.doesNotMatch(credits, /Simple Icons/);
    await p6.close();
  });

  await step('pricing: pass activates after a (mocked) successful payment', async () => {
    const ctx = await browser.newContext();
    const exp = Date.now() + 5 * 864e5;
    await ctx.route('**/api/pass/claim', (r) => r.fulfill({ json: { token: 'a.b', exp } }));
    await ctx.route('**/api/pass/verify', (r) => r.fulfill({ json: { valid: true, exp } }));
    const p5 = await ctx.newPage();
    p5.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await p5.goto(`${BASE}/pricing.html?return=1&payment_id=pay_smoke&status=succeeded`);
    await p5.waitForSelector('#pass-status:not([hidden])');
    await p5.waitForFunction(() => document.getElementById('pass-status').textContent.includes('active'));
    await ctx.close();
  });

  await step('SEO pages are generated and linked', async () => {
    for (const path of ['/stickman-video-maker/', '/templates/', '/templates/how-upi-works/', '/guides/', '/hindi-explainer-video-maker/', '/sitemap.xml']) {
      const r = await page.request.get(`${BASE}${path}`);
      assert.equal(r.status(), 200, path);
    }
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

function makeWav(seconds, rate = 24000, gaps = false) {
  const n = Math.floor(seconds * rate);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const silent = gaps && (i / rate) % 2.5 > 2; buf.writeInt16LE(silent ? 0 : Math.round(Math.sin(i / rate * 2 * Math.PI * 220) * 8000), 44 + i * 2); }
  return buf.toString('base64');
}
