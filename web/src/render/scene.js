// renderFrame(ctx, project, timeline, t): pure function of time → identical output in
// preview and export. That determinism is what makes frame-accurate MP4 export possible.
import { THEME_DEFS, topicHue } from './themes.js';
import { drawStickman, getPose, blendPose, FIGURE_HEIGHT } from './stickman.js';
import { drawProp } from './props.js';
import { sceneAt } from '../core/timeline.js';
import { ASPECTS } from '../core/schema.js';
import { chunkWords } from '../core/captions.js';

const FONT = 'Kalam, "Comic Sans MS", "Noto Sans Devanagari", sans-serif';
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOutBack = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const easeInOut = (x) => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;

export function layoutFor(project) {
  const { width: W, height: H } = ASPECTS[project.aspect] || ASPECTS['9:16'];
  const vertical = H > W;
  const figH = H * (vertical ? 0.38 : H === W ? 0.44 : 0.52);
  return {
    W, H, vertical,
    k: figH / FIGURE_HEIGHT,
    groundY: H * (vertical ? 0.71 : 0.82),
    titleY: H * (vertical ? 0.2 : 0.16),
    captionY: project.captionPosition === 'middle' ? H * (vertical ? 0.5 : 0.55) : H * (vertical ? 0.80 : 0.91),
    captionSize: project.captionSize || 'm',
    sideX: { left: W * (vertical ? 0.28 : 0.3), center: W * 0.5, right: W * (vertical ? 0.72 : 0.7) },
  };
}

function wrapLines(ctx, text, maxW) {
  const words = text.split(/\s+/); const lines = []; let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function cameraTransform(ctx, cam, local, dur, W, H, seed) {
  const p = clamp01(local / Math.max(0.5, dur));
  let s = 1, tx = 0, ty = 0;
  if (cam === 'zoom-in') s = 1 + 0.09 * easeInOut(p);
  else if (cam === 'zoom-out') s = 1.09 - 0.09 * easeInOut(p);
  else if (cam === 'pan-left') { s = 1.06; tx = W * 0.03 * (1 - 2 * p); }
  else if (cam === 'pan-right') { s = 1.06; tx = -W * 0.03 * (1 - 2 * p); }
  else if (cam === 'shake' && local < 0.6) { const d = (1 - local / 0.6) * W * 0.012; tx = Math.sin(local * 90 + seed) * d; ty = Math.cos(local * 77) * d; }
  ctx.translate(W / 2 + tx, H / 2 + ty); ctx.scale(s, s); ctx.translate(-W / 2, -H / 2);
}

function isSpeaking(seg, t) {
  if (t < seg.speechStart || t > seg.speechEnd) return 0;
  const w = seg.words.find((x) => t >= x.start && t < x.end);
  if (!w) return 0;
  const p = (t - w.start) / (w.end - w.start);
  return Math.sin(p * Math.PI) * (0.55 + 0.45 * Math.abs(Math.sin(t * 17)));
}

function drawCaptions(ctx, seg, t, L, theme, accent) {
  const words = seg.words;
  if (!words.length || t < seg.speechStart - 0.05) return;
  const chunks = seg._chunks || (seg._chunks = chunkWords(words));
  const chunk = chunks.find((c) => t < c[c.length - 1].end) || chunks[chunks.length - 1];
  if (t > seg.speechEnd + 0.3) return;

  const mult = { s: 0.8, m: 1, l: 1.22 }[L.captionSize] || 1;
  const size = Math.round(L.W * (L.vertical ? 0.078 : 0.042) * mult);
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textBaseline = 'middle';
  const gap = size * 0.28;
  const widths = chunk.map((w) => ctx.measureText(w.word).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (chunk.length - 1);
  const pop = easeOutBack(clamp01((t - chunk[0].start) / 0.18));
  ctx.save();
  ctx.translate(L.W / 2, L.captionY); ctx.scale(0.85 + 0.15 * pop, 0.85 + 0.15 * pop);
  const padX = size * 0.45, padY = size * 0.3;
  ctx.fillStyle = theme.captionBg;
  ctx.beginPath(); ctx.roundRect(-total / 2 - padX, -size / 2 - padY, total + padX * 2, size + padY * 2, size * 0.35); ctx.fill();
  let x = -total / 2;
  chunk.forEach((w, i) => {
    const active = t >= w.start && t < w.end + 0.02;
    ctx.lineWidth = size * 0.14; ctx.strokeStyle = theme === THEME_DEFS.paper ? '#fff' : 'rgba(0,0,0,0.6)';
    ctx.textAlign = 'left';
    ctx.strokeText(w.word, x, size * 0.05);
    ctx.fillStyle = active ? accent : theme.textColor;
    ctx.fillText(w.word, x, size * 0.05);
    x += widths[i] + gap;
  });
  ctx.restore();
}

function drawTitle(ctx, text, local, L, theme, accent, first) {
  if (!text) return;
  const size = Math.round(L.W * (L.vertical ? 0.1 : 0.055));
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const lines = wrapLines(ctx, text, L.W * 0.82);
  const pop = first ? 1 : easeOutBack(clamp01((local - 0.1) / 0.35)); // hook visible on frame 0 (thumbnail!)
  ctx.save();
  ctx.translate(L.W / 2, L.titleY);
  ctx.rotate(-0.02);
  ctx.scale(pop, pop);
  lines.forEach((line, i) => {
    const y = (i - (lines.length - 1) / 2) * size * 1.1;
    // underline swoosh on last line
    if (i === lines.length - 1) {
      const w = ctx.measureText(line).width;
      ctx.strokeStyle = accent; ctx.lineWidth = size * 0.12; ctx.lineCap = 'round'; ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.moveTo(-w / 2, y + size * 0.55); ctx.quadraticCurveTo(0, y + size * 0.7, w / 2, y + size * 0.5); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = theme.textColor;
    if (theme.style.glow) { ctx.shadowColor = accent; ctx.shadowBlur = size * 0.4; }
    ctx.fillText(line, 0, y);
    ctx.shadowBlur = 0;
  });
  ctx.restore();
}

export function renderFrame(ctx, project, timeline, t) {
  const L = layoutFor(project);
  const theme = THEME_DEFS[project.theme] || THEME_DEFS.chalkboard;
  const hue = topicHue(project.topic || project.title);
  const accent = theme.accent(hue);
  const seg = sceneAt(timeline, t);
  const prev = seg.index > 0 ? timeline.scenes[seg.index - 1] : null;
  const local = t - seg.start;
  const dur = seg.end - seg.start;
  const s = seg.scene;

  ctx.save();
  ctx.clearRect(0, 0, L.W, L.H);
  theme.bg(ctx, L.W, L.H, t, hue);

  ctx.save();
  cameraTransform(ctx, s.camera, local, dur, L.W, L.H, seg.index);

  // characters (slightly smaller and further apart when two share the frame)
  const duo = s.characters.length > 1;
  const kChar = duo ? L.k * 0.86 : L.k;
  const sideX = duo ? { left: L.W * (L.vertical ? 0.26 : 0.3), center: L.W * 0.5, right: L.W * (L.vertical ? 0.74 : 0.7) } : L.sideX;
  const inks = [theme.ink, theme.secondInk(hue)];
  const mouth = isSpeaking(seg, t);
  s.characters.forEach((c, i) => {
    let p = getPose(c.pose, local);
    // blend from the previous scene's matching character for smooth motion
    const pc = prev?.scene.characters[i];
    if (pc && local < 0.35) p = blendPose(getPose(pc.pose, t - prev.start), p, easeInOut(local / 0.35));
    const prevX = pc ? L.sideX[pc.side] : sideX[c.side];
    const x = local < 0.45 ? prevX + (sideX[c.side] - prevX) * easeInOut(local / 0.45) : sideX[c.side];
    drawStickman(ctx, {
      x, groundY: L.groundY, scale: kChar, pose: p, expression: c.expression,
      mouth: i === 0 ? mouth : 0, ink: c.color || project.cast?.[i]?.color || inks[i % 2], accent, t, style: theme.style, seed: i * 101,
      accessory: project.cast?.[i]?.accessory,
    });
  });

  // prop floats beside the main character, pops in
  if (s.prop !== 'none') {
    const main = s.characters[0];
    const side = main.side === 'right' ? -1 : 1;
    const baseX = s.characters.length > 1 ? L.W / 2 : L.sideX[main.side] + side * L.W * 0.25;
    const px = Math.max(L.W * 0.15, Math.min(L.W * 0.85, baseX));
    const py = Math.max(L.titleY + L.H * 0.17, L.groundY - L.k * 450) + Math.sin(t * 2.2) * L.k * 14;
    const pop = easeOutBack(clamp01((local - 0.25) / 0.35));
    if (pop > 0) drawProp(ctx, s.prop, px, py - (duo ? L.k * 40 : 0), L.k * (duo ? 140 : 190) * pop, theme.ink, accent, theme.style.glow ? 1 : 1.1);
  }
  ctx.restore();

  drawTitle(ctx, s.onScreenText, local, L, theme, accent, seg.index === 0);
  if (project.captions) drawCaptions(ctx, seg, t, L, theme, accent);

  // scene wipe transition
  if (seg.index > 0 && local < 0.22) {
    const p = easeInOut(local / 0.22);
    ctx.fillStyle = accent; ctx.globalAlpha = 0.9;
    ctx.fillRect(L.W * p, 0, L.W * 0.08, L.H);
    ctx.globalAlpha = 1;
  }

  if (project.progress) { // retention bar, like native Shorts players
    const h = Math.max(6, Math.round(L.H * 0.006));
    ctx.fillStyle = 'rgba(127,127,127,0.25)'; ctx.fillRect(0, 0, L.W, h);
    ctx.fillStyle = accent; ctx.fillRect(0, 0, L.W * Math.min(1, t / timeline.duration), h);
  }

  if (project.watermark) {
    const size = Math.round(L.W * 0.026);
    ctx.font = `700 ${size}px ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.globalAlpha = 0.55; ctx.fillStyle = theme.textColor;
    ctx.fillText('made with StickReel', L.W - size, size * 2.6);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

export async function ensureFonts() {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.all([
    document.fonts.load(`700 40px Kalam`, 'Abc'),
    document.fonts.load(`700 40px Kalam`, 'नमस्ते'),
  ]).catch(() => {});
}
