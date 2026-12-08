import '@fontsource/kalam/700.css';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import './styles/base.css';
import './styles/landing.css';
import { normalizeProject } from './core/schema.js';
import { estimateTimeline } from './core/timeline.js';
import { renderFrame, layoutFor, ensureFonts } from './render/scene.js';
import { drawProp } from './render/props.js';

// The landing page runs the real renderer: what visitors see is what the studio exports.
const DEMOS = [
  {
    topic: 'compound interest', theme: 'chalkboard',
    scenes: [
      { narration: 'Want to know a money secret?', onScreenText: 'Money secret?', characters: [{ pose: 'surprised', expression: 'surprised' }], prop: 'question', camera: 'zoom-in' },
      { narration: 'Your money can earn money on its own.', onScreenText: 'Compound interest', characters: [{ pose: 'present', expression: 'happy' }], prop: 'money' },
      { narration: 'Start small, start early, and let time do the work.', onScreenText: 'Start early', characters: [{ pose: 'point', expression: 'neutral', side: 'left' }, { pose: 'celebrate', expression: 'happy', side: 'right' }], prop: 'chart-up' },
      { narration: 'Follow for more money tips!', onScreenText: 'Follow!', characters: [{ pose: 'wave', expression: 'wink' }], prop: 'heart', camera: 'zoom-out' },
    ],
  },
  {
    topic: 'why we procrastinate', theme: 'paper',
    scenes: [
      { narration: 'Why do we put things off?', onScreenText: 'Why later?', characters: [{ pose: 'think', expression: 'thinking' }], prop: 'clock', camera: 'zoom-in' },
      { narration: 'Your brain wants a reward right now.', onScreenText: 'Instant reward', characters: [{ pose: 'sit', expression: 'happy' }], prop: 'phone' },
      { narration: 'So make the first step tiny.', onScreenText: 'Tiny steps', characters: [{ pose: 'walk', expression: 'happy' }], prop: 'check' },
      { narration: 'Two minutes. Start now!', onScreenText: 'Start now', characters: [{ pose: 'thumbsup', expression: 'wink' }], prop: 'star', camera: 'zoom-out' },
    ],
  },
  {
    topic: 'how rockets reach space', theme: 'neon',
    scenes: [
      { narration: 'How does a rocket reach space?', onScreenText: 'To space?', characters: [{ pose: 'point', expression: 'surprised' }], prop: 'rocket', camera: 'zoom-in' },
      { narration: 'It pushes gas down, so it goes up.', onScreenText: 'Push down, go up', characters: [{ pose: 'present', expression: 'happy' }], prop: 'rocket', camera: 'shake' },
      { narration: 'Faster and faster, until it can orbit.', onScreenText: 'Orbit!', characters: [{ pose: 'run', expression: 'happy' }], prop: 'globe' },
      { narration: 'Now you know. Follow for more!', onScreenText: 'Follow!', characters: [{ pose: 'celebrate', expression: 'happy' }], prop: 'star', camera: 'zoom-out' },
    ],
  },
];

const make = (d, extra = {}) => {
  const project = normalizeProject({ ...d, watermark: false, progress: true, ...extra });
  return { project, timeline: estimateTimeline(project) };
};

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

function player(canvas, demos, { onSwitch } = {}) {
  const ctx = canvas.getContext('2d');
  let i = 0, cur = demos[0], start = performance.now(), visible = true, raf = 0, lastDraw = 0;
  const L = layoutFor(cur.project);
  const scale = canvas.width / L.W;
  const draw = (now) => {
    raf = requestAnimationFrame(draw);
    if (!visible || now - lastDraw < 33) return; // ~30 fps is plenty for a demo
    lastDraw = now;
    let t = (now - start) / 1000;
    if (t > cur.timeline.duration) {
      i = (i + 1) % demos.length; cur = demos[i]; start = now; t = 0; onSwitch?.(cur);
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    renderFrame(ctx, cur.project, cur.timeline, t);
  };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { rootMargin: '100px' }).observe(canvas);
  if (reduced) { ctx.setTransform(scale, 0, 0, scale, 0, 0); renderFrame(ctx, cur.project, cur.timeline, 1.3); return; }
  raf = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(raf);
}

ensureFonts().then(() => {
  const hero = document.getElementById('hero-canvas');
  const caption = document.getElementById('hero-caption');
  const labels = { chalkboard: 'Chalkboard', paper: 'Paper Doodle', neon: 'Neon Night' };
  if (hero) player(hero, DEMOS.map((d) => make(d)), { onSwitch: (c) => { caption.textContent = `${labels[c.project.theme]} style, drawn live in your browser`; } });

  document.querySelectorAll('canvas[data-demo]').forEach((c) => {
    const theme = c.dataset.demo;
    const base = DEMOS.find((d) => d.theme === theme) || DEMOS[0];
    player(c, [make(base, { theme, captions: true })]);
  });

  document.querySelectorAll('canvas[data-prop]').forEach((c) => {
    const ctx = c.getContext('2d');
    const css = getComputedStyle(document.documentElement);
    drawProp(ctx, c.dataset.prop, c.width / 2, c.height / 2, c.width * 0.8, css.getPropertyValue('--graphite').trim() || '#25272c', css.getPropertyValue('--highlight').trim() || '#ffe94d', 1.2);
  });
});

// Remember the topic between the two forms so a visitor never retypes it.
document.querySelectorAll('.write-line input[name=topic]').forEach((input) => {
  input.addEventListener('input', () => {
    document.querySelectorAll('.write-line input[name=topic]').forEach((o) => { if (o !== input) o.value = input.value; });
  });
});
