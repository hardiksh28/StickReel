// Films scripts/promo.html frame by frame (30 fps) into an MP4 and adds the voiceover.
//   npx vite --port 5199 &   then   VO=path/to/voice.mp3 OUT=promo.mp4 node scripts/render-promo.mjs
//   STILLS="1.2,7.5" saves those moments as JPEGs instead.
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { writeFileSync, renameSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:5199';
const OUT = process.env.OUT || 'promo.mp4';
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--enable-unsafe-swiftshader'] } : {});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
page.on('pageerror', (e) => console.error('pageerror', e.message));
await page.goto(`${BASE}/scripts/promo.html`);
await page.waitForFunction(() => window.__ready, null, { timeout: 60000 });
const jpeg = async (t) => Buffer.from((await page.evaluate((x) => window.draw(x), t)).split(',')[1], 'base64');

if (process.env.STILLS) {
  for (const s of process.env.STILLS.split(',')) { writeFileSync(`still-${s}.jpg`, await jpeg(+s)); console.log('still', s); }
} else {
  const dur = await page.evaluate(() => window.DURATION); const n = Math.round(dur * 30);
  const tmp = OUT.replace(/\.mp4$/, '.part.mp4');
  const args = ['-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '30', '-i', '-'];
  if (process.env.VO) args.push('-i', process.env.VO, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '192k', '-af', 'apad');
  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-t', String(dur), tmp);
  const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'inherit'] });
  const t0 = Date.now();
  for (let i = 0; i < n; i++) {
    const buf = await jpeg(i / 30);
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    if (i % 90 === 0) console.log(`frame ${i}/${n} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  ff.stdin.end();
  const code = await new Promise((r) => ff.on('close', r));
  if (code === 0) { renameSync(tmp, OUT); console.log('wrote', OUT); } else console.error('ffmpeg failed', code);
}
await browser.close();
