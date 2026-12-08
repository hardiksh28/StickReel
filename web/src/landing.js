import '@fontsource/kalam/700.css';
import './styles.css';
import { normalizeProject } from './core/schema.js';
import { estimateTimeline } from './core/timeline.js';
import { renderFrame, ensureFonts } from './render/scene.js';

// Live demo in the hero: the real renderer, looping a tiny scripted video.
const demo = normalizeProject({
  topic: 'compound interest', theme: 'chalkboard', watermark: false,
  scenes: [
    { narration: 'Want to know a money secret?', onScreenText: 'Money secret?', characters: [{ pose: 'surprised', expression: 'surprised' }], prop: 'question', camera: 'zoom-in' },
    { narration: 'Your money can earn money on its own.', onScreenText: 'Compound interest', characters: [{ pose: 'present', expression: 'happy' }], prop: 'money' },
    { narration: 'Small steps grow into big results.', onScreenText: 'Start early', characters: [{ pose: 'point', expression: 'neutral', side: 'left' }, { pose: 'celebrate', expression: 'happy', side: 'right' }], prop: 'chart-up' },
    { narration: 'Follow for more!', onScreenText: 'Follow!', characters: [{ pose: 'wave', expression: 'wink' }], prop: 'heart', camera: 'zoom-out' },
  ],
});
const tl = estimateTimeline(demo);
const canvas = document.getElementById('hero-canvas');
const ctx = canvas.getContext('2d');
ensureFonts().then(() => {
  const t0 = performance.now();
  const loop = (now) => { renderFrame(ctx, demo, tl, ((now - t0) / 1000) % tl.duration); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
});
