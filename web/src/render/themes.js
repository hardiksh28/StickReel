// Visual styles. Each theme supplies colours, line style flags and a background painter.
// Accent hue is derived from the topic so every video gets its own colour identity.

export function topicHue(topic = '') {
  let h = 0;
  for (const ch of topic) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return h % 360;
}

const textureCache = new Map();
function noiseTexture(color, alpha, density) {
  const key = color + alpha + density;
  if (textureCache.has(key)) return textureCache.get(key);
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(256, 256) : Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const x = c.getContext('2d');
  x.fillStyle = color;
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < density; i++) { x.globalAlpha = rnd() * alpha; x.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2); }
  textureCache.set(key, c);
  return c;
}

export const THEME_DEFS = {
  chalkboard: {
    label: 'Chalkboard',
    blurb: 'White chalk on a green board. Good for lessons.',
    ink: '#f4f1e8',
    style: { boil: true, chalk: true, glow: false, headFill: '#24332d', shadow: 'rgba(0,0,0,0.25)', muted: '#9fb3a8' },
    accent: (h) => `hsl(${h} 85% 70%)`,
    secondInk: (h) => `hsl(${(h + 180) % 360} 70% 78%)`,
    textColor: '#f4f1e8',
    captionBg: 'rgba(0,0,0,0.45)',
    bg(ctx, W, H, t, h) {
      const g = ctx.createRadialGradient(W / 2, H * 0.45, H * 0.1, W / 2, H / 2, H * 0.8);
      g.addColorStop(0, '#2f4239'); g.addColorStop(1, '#17221d');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = ctx.createPattern(noiseTexture('#ffffff', 0.12, 1800), 'repeat'); ctx.fillRect(0, 0, W, H);
      // faint smudges
      ctx.globalAlpha = 0.05; ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.ellipse(W * ((i * 0.37) % 1), H * ((i * 0.53 + 0.1) % 1), W * 0.25, H * 0.03, 0.2, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
    },
  },
  paper: {
    label: 'Paper Doodle',
    blurb: 'Pen doodles on notebook paper. Good for stories.',
    ink: '#1d1d1f',
    style: { boil: true, chalk: false, glow: false, headFill: '#fbf6ea', shadow: 'rgba(60,40,10,0.15)', muted: '#9a8f78' },
    accent: (h) => `hsl(${h} 80% 55%)`,
    secondInk: (h) => `hsl(${(h + 200) % 360} 65% 38%)`,
    textColor: '#1d1d1f',
    captionBg: 'rgba(255,255,255,0.8)',
    bg(ctx, W, H, t, h) {
      ctx.fillStyle = '#f6efdc'; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(80,120,190,0.16)'; ctx.lineWidth = 2;
      const gap = H / 32;
      ctx.beginPath(); for (let y = gap * 2; y < H; y += gap) { ctx.moveTo(0, y); ctx.lineTo(W, y); } ctx.stroke();
      ctx.strokeStyle = 'rgba(220,80,80,0.25)'; ctx.beginPath(); ctx.moveTo(W * 0.1, 0); ctx.lineTo(W * 0.1, H); ctx.stroke();
      ctx.fillStyle = ctx.createPattern(noiseTexture('#6b4e1f', 0.1, 2500), 'repeat'); ctx.fillRect(0, 0, W, H);
    },
  },
  neon: {
    label: 'Neon Night',
    blurb: 'Glowing lines on a retro grid. Good for tech and hype.',
    ink: '#7df9ff',
    style: { boil: false, chalk: false, glow: true, headFill: '#0d0d22', shadow: 'rgba(125,249,255,0.12)', muted: '#4b4b8f' },
    accent: (h) => `hsl(${h} 100% 62%)`,
    secondInk: () => '#ff6ad5',
    textColor: '#ffffff',
    captionBg: 'rgba(10,10,30,0.6)',
    bg(ctx, W, H, t, h) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#0a0620'); g.addColorStop(0.62, `hsl(${h} 60% 14%)`); g.addColorStop(1, '#05030f');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const horizon = H * 0.62;
      ctx.strokeStyle = `hsla(${h} 100% 65% / 0.35)`; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = -12; i <= 12; i++) { ctx.moveTo(W / 2 + i * W * 0.02, horizon); ctx.lineTo(W / 2 + i * W * 0.22, H); }
      const off = (t * 0.6) % 1;
      for (let i = 0; i < 12; i++) { const p = (i + off) / 12; const y = horizon + (H - horizon) * p * p; ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();
      ctx.fillStyle = ctx.createPattern(noiseTexture('#ffffff', 0.5, 120), 'repeat');
      ctx.globalAlpha = 0.5; ctx.fillRect(0, 0, W, horizon); ctx.globalAlpha = 1;
    },
  },
};
