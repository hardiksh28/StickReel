// renderFrame(ctx, project, timeline, t): pure function of time → identical output in
// preview and export. That determinism is what makes frame-accurate MP4 export possible.
import { THEME_DEFS, topicHue } from './themes.js';
import { drawStickman, getPose, blendPose, FIGURE_HEIGHT } from './stickman.js';
import { drawProp } from './props.js';
import { sceneAt } from '../core/timeline.js';
import { ASPECTS } from '../core/schema.js';
import { chunkWords } from '../core/captions.js';
import { drawSceneImage, imageLayout, hasImage } from './images.js';
import { drawSet } from './sets.js';

const FONT = 'Kalam, "Comic Sans MS", "Noto Sans Devanagari", sans-serif';
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOutBack = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const easeInOut = (x) => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;

export function layoutFor(project) {
  const { width: W, height: H } = ASPECTS[project.aspect] || ASPECTS['9:16'];
  const vertical = H > W;
  const figH = H * (vertical ? 0.38 : H === W ? 0.44 : 0.47);
  return {
    W, H, vertical,
    k: figH / FIGURE_HEIGHT,
    groundY: H * (vertical ? 0.71 : 0.82),
    titleY: H * (vertical ? 0.2 : H === W ? 0.18 : 0.23), // wide: lower, so the corner badge never touches it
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

function cameraTransform(ctx, cam, local, dur, W, H, seed, focus) {
  const p = clamp01(local / Math.max(0.5, dur));
  let s = 1, tx = 0, ty = 0;
  if ((cam === 'close-up' || cam === 'reaction') && focus) {
    // A hard cut to one face, with a slow push-in. The face lands a little above the middle,
    // clear of the captions at the bottom.
    const z = (H > W ? 2.5 : 2.2) * (1 + 0.05 * easeInOut(p));
    ctx.translate(W / 2, H * (H > W ? 0.42 : 0.4)); ctx.scale(z, z); ctx.translate(-focus[0], -focus[1]);
    return;
  }
  if (cam === 'zoom-in') s = 1 + 0.09 * easeInOut(p);
  else if (cam === 'zoom-out') s = 1.09 - 0.09 * easeInOut(p);
  else if (cam === 'pan-left') { s = 1.06; tx = W * 0.03 * (1 - 2 * p); }
  else if (cam === 'pan-right') { s = 1.06; tx = -W * 0.03 * (1 - 2 * p); }
  else if (cam === 'shake' && local < 0.6) { const d = (1 - local / 0.6) * W * 0.012; tx = Math.sin(local * 90 + seed) * d; ty = Math.cos(local * 77) * d; }
  ctx.translate(W / 2 + tx, H / 2 + ty); ctx.scale(s, s); ctx.translate(-W / 2, -H / 2);
}

const MOVES = { walk: { dist: 0.2, frac: 0.75 }, run: { dist: 0.38, frac: 0.45 }, sneak: { dist: 0.14, frac: 0.9 } };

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

export function renderFrame(ctx, project, timeline, t, opts = {}) {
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

  // characters (slightly smaller and further apart when two share the frame)
  const duo = s.characters.length > 1;
  const quiz = !!s.interactive;
  const img = sceneImage(s);
  const IL = img ? imageLayout(L, duo) : null;
  const kChar = quiz ? L.k * 0.6 : (duo ? L.k * 0.86 : L.k) * (IL ? IL.kMul : 1);
  const sideX = sceneSideX(L, s);
  const speaker = duo && s.speaker === 1 ? 1 : 0;
  // Close-up frames the speaker's face; a reaction shot frames the other character.
  let focus = null;
  if ((s.camera === 'close-up' || s.camera === 'reaction') && !quiz) {
    const who = s.camera === 'reaction' && duo ? 1 - speaker : speaker;
    const c = s.characters[who] || s.characters[0];
    focus = [sideX[c.side], L.groundY - FIGURE_HEIGHT * kChar * 0.78];
  }

  ctx.save();
  cameraTransform(ctx, s.camera, local, dur, L.W, L.H, seg.index, focus);
  drawSet(ctx, s.set, L, theme, t, accent);

  // A user image sits behind the presenter, who turns to point at it.
  if (img) drawSceneImage(ctx, img, IL.box, { local, dur, t, theme, accent, unit: L.W / 1080 });
  let mainPts = null;
  const inks = [theme.ink, theme.secondInk(hue)];
  const mouth = isSpeaking(seg, t);
  s.characters.forEach((c, i) => {
    let p = getPose(img && i === 0 && (c.pose === 'talk' || c.pose === 'idle') ? 'point' : c.pose, local);
    // blend from the previous scene's matching character for smooth motion
    const pc = prev?.scene.characters[i];
    if (pc && local < 0.35) p = blendPose(getPose(pc.pose, t - prev.start), p, easeInOut(local / 0.35));
    const prevX = pc ? sceneSideX(L, prev.scene)[pc.side] : sideX[c.side];
    let x = local < 0.45 ? prevX + (sideX[c.side] - prevX) * easeInOut(local / 0.45) : sideX[c.side];
    // Walking, running and sneaking characters actually travel: they come into their spot from the side.
    const mv = MOVES[c.pose];
    if (mv && !focus && !quiz) {
      const k = clamp01(local / (dur * mv.frac));
      const from = c.side === 'right' ? 1 : -1;
      x = sideX[c.side] + from * L.W * mv.dist * (1 - (1 - Math.pow(1 - k, 2)));
    }
    const pts = drawStickman(ctx, {
      x, groundY: L.groundY, scale: kChar, pose: p, expression: c.expression,
      mouth: i === speaker ? mouth : 0, ink: c.color || project.cast?.[i]?.color || inks[i % 2], accent, t, style: theme.style, seed: i * 101,
      // two characters look at each other; a presenter looks toward the image
      gaze: duo ? (c.side === 'right' ? -1 : 1) : img ? 1 : 0,
      accessory: project.cast?.[i]?.accessory,
    });
    if (i === speaker) mainPts = pts;
  });

  // prop floats beside the main character, pops in (hidden while answer cards are up)
  if (s.prop !== 'none' && !quiz && !img) {
    const main = s.characters[0];
    const side = main.side === 'right' ? -1 : 1;
    const baseX = s.characters.length > 1 ? L.W / 2 : L.sideX[main.side] + side * L.W * 0.25;
    const px = Math.max(L.W * 0.15, Math.min(L.W * 0.85, baseX));
    const py = Math.max(L.titleY + L.H * 0.17, L.groundY - L.k * 450) + Math.sin(t * 2.2) * L.k * 14;
    const pop = easeOutBack(clamp01((local - 0.25) / 0.35));
    if (pop > 0) drawProp(ctx, s.prop, px, py - (duo ? L.k * 40 : 0), L.k * (duo ? 140 : 190) * pop, theme.ink, accent, theme.style.glow ? 1 : 1.1);
  }
  ctx.restore();

  if (s.bubble && mainPts && !focus) drawBubble(ctx, s.bubble, mainPts.head, L, theme, local, kChar);
  if (quiz) drawInteractive(ctx, seg, t, L, theme, accent, opts.picks?.[seg.index]);
  drawTitle(ctx, quiz && s.interactive.question ? s.interactive.question : s.onScreenText, local, L, theme, accent, seg.index === 0);
  if (project.captions) drawCaptions(ctx, seg, t, L, theme, accent);
  if (project.endCard && seg.index === timeline.scenes.length - 1) drawEndCard(ctx, t - (seg.speechEnd + 0.35), L, theme, accent);

  // scene wipe transition (skits cut straight between shots, like a show)
  if (seg.index > 0 && local < 0.22 && project.format !== 'skit') {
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

  if (project.watermark) drawWatermark(ctx, t, L);
  ctx.restore();
}

/** The scene's image, if it can be drawn (quiz scenes keep the frame for the answer cards). */
function sceneImage(s) {
  return s.image && !s.interactive && hasImage(s.image.id) ? s.image : null;
}

/** Where each character stands in a scene: quiz, image and duo scenes move them aside. */
function sceneSideX(L, s) {
  const duo = s.characters.length > 1;
  if (s.interactive) return quizCharX(L, duo);
  if (sceneImage(s)) {
    const IL = imageLayout(L, duo);
    return duo ? IL.sideX : { left: IL.charX, center: IL.charX, right: IL.charX };
  }
  return duo ? { left: L.W * (L.vertical ? 0.26 : 0.3), center: L.W * 0.5, right: L.W * (L.vertical ? 0.74 : 0.7) } : L.sideX;
}

export async function ensureFonts() {
  if (typeof document === 'undefined' || !document.fonts) return;
  await Promise.all([
    document.fonts.load(`700 40px Kalam`, 'Abc'),
    document.fonts.load(`700 40px Kalam`, 'नमस्ते'),
  ]).catch(() => {});
}


// ---------------------------------------------------------------- interactive overlays
function quizCharX(L, duo) {
  const x = L.vertical ? 0.17 : 0.2;
  return duo ? { left: L.W * (x - 0.06), center: L.W * x, right: L.W * (x + 0.08) } : { left: L.W * x, center: L.W * x, right: L.W * x };
}

/** Answer-card rectangles in video pixels. Exported so the web player can hit-test taps. */
export function quizCards(project, n) {
  const L = layoutFor(project);
  const x = L.W * (L.vertical ? 0.36 : 0.42), w = L.W * (L.vertical ? 0.58 : 0.5);
  const top = L.H * (L.vertical ? 0.34 : 0.3), h = L.H * (L.vertical ? 0.072 : 0.12), gap = L.H * (L.vertical ? 0.022 : 0.035);
  return Array.from({ length: n }, (_, i) => ({ x, y: top + i * (h + gap), w, h }));
}

function drawInteractive(ctx, seg, t, L, theme, accent, pick) {
  const it = seg.scene.interactive;
  const cards = quizCards({ aspect: L.H > L.W ? '9:16' : L.H === L.W ? '1:1' : '16:9' }, it.options.length);
  const appear = clamp01((t - (seg.speechStart + 0.2)) / 0.4);
  if (appear <= 0) return;
  const revealed = it.kind === 'quiz' && seg.qReveal != null && t >= seg.qReveal;
  const size = Math.round(cards[0].h * 0.42);
  const letters = ['A', 'B', 'C', 'D'];
  cards.forEach((c, i) => {
    const pop = easeOutBack(clamp01((t - (seg.speechStart + 0.2 + i * 0.12)) / 0.35));
    if (pop <= 0) return;
    const correct = revealed && i === it.answer;
    const dim = revealed && i !== it.answer;
    ctx.save();
    ctx.translate(c.x + c.w / 2, c.y + c.h / 2); ctx.scale(pop, pop); ctx.translate(-c.w / 2, -c.h / 2);
    ctx.globalAlpha = dim ? 0.35 : 1;
    ctx.fillStyle = correct ? '#1f9d55' : theme.captionBg;
    ctx.strokeStyle = correct ? '#1f9d55' : pick === i ? accent : theme.ink;
    ctx.lineWidth = Math.max(3, c.h * (pick === i ? 0.08 : 0.04));
    ctx.beginPath(); ctx.roundRect(0, 0, c.w, c.h, c.h * 0.28); ctx.fill(); ctx.stroke();
    // letter badge
    ctx.fillStyle = correct ? '#ffffff' : accent;
    ctx.beginPath(); ctx.arc(c.h * 0.5, c.h / 2, c.h * 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = correct ? '#1f9d55' : '#14161c';
    ctx.font = `700 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(correct ? '✓' : letters[i], c.h * 0.5, c.h / 2 + size * 0.05);
    // option text
    ctx.fillStyle = correct ? '#ffffff' : theme.textColor; ctx.textAlign = 'left';
    let fs = size; ctx.font = `700 ${fs}px ${FONT}`;
    while (ctx.measureText(it.options[i]).width > c.w - c.h * 1.15 && fs > 12) { fs -= 2; ctx.font = `700 ${fs}px ${FONT}`; }
    ctx.fillText(it.options[i], c.h * 0.95, c.h / 2 + fs * 0.05);
    if (pick === i) {
      ctx.font = `700 ${Math.round(size * 0.55)}px ${FONT}`; ctx.textAlign = 'right'; ctx.fillStyle = correct ? '#fff' : accent;
      ctx.fillText(revealed ? (correct ? 'You got it!' : 'Your pick') : 'Your pick', c.w - c.h * 0.3, c.h / 2);
    }
    ctx.restore();
  });

  const last = cards.at(-1);
  if (it.kind === 'quiz' && seg.qReveal != null) {
    // countdown ring under the cards' left edge, near the stickman
    const cx = L.W * (L.vertical ? 0.17 : 0.2), cy = L.H * (L.vertical ? 0.4 : 0.36), r = L.W * (L.vertical ? 0.075 : 0.045);
    const total = seg.qReveal - seg.qStart, left = Math.max(0, seg.qReveal - t);
    if (t >= seg.qStart && !revealed) {
      ctx.save();
      ctx.lineWidth = r * 0.22; ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(127,127,127,0.3)'; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = accent; ctx.beginPath(); ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (left / total)); ctx.stroke();
      ctx.fillStyle = theme.textColor; ctx.font = `700 ${Math.round(r * 1.1)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(Math.ceil(left)), cx, cy + r * 0.05);
      ctx.restore();
    }
    const label = revealed ? 'Did you get it right?' : t >= seg.qStart ? 'Pause and pick one!' : '';
    if (label) drawNote(ctx, label, last.x + last.w / 2, last.y + last.h * 1.6, Math.round(size * 0.8), theme, accent);
  } else if (it.kind === 'poll') {
    if (t >= seg.qStart) drawNote(ctx, 'Comment your pick below', last.x + last.w / 2, last.y + last.h * 1.6, Math.round(size * 0.85), theme, accent, true);
  }
}

function drawNote(ctx, text, x, y, size, theme, accent, arrow = false) {
  ctx.save();
  ctx.font = `700 ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = accent;
  ctx.fillText(text, x, y);
  if (arrow) {
    const w = ctx.measureText(text).width;
    ctx.strokeStyle = accent; ctx.lineWidth = size * 0.12; ctx.lineCap = 'round';
    const ax = x + w / 2 + size * 0.6;
    ctx.beginPath(); ctx.moveTo(ax, y - size * 0.4); ctx.lineTo(ax, y + size * 0.6); ctx.moveTo(ax - size * 0.3, y + size * 0.3); ctx.lineTo(ax, y + size * 0.6); ctx.lineTo(ax + size * 0.3, y + size * 0.3); ctx.stroke();
  }
  ctx.restore();
}

function drawBubble(ctx, text, head, L, theme, local, k) {
  const pop = easeOutBack(clamp01((local - 0.3) / 0.3));
  if (pop <= 0) return;
  const size = Math.round(L.W * (L.vertical ? 0.048 : 0.028));
  ctx.save();
  ctx.font = `700 ${size}px ${FONT}`;
  const lines = wrapLines(ctx, text, L.W * 0.42);
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + size * 1.2;
  const h = lines.length * size * 1.2 + size * 0.8;
  const bx = Math.max(10, Math.min(L.W - w - 10, head[0] + 40 * k)), by = head[1] - 60 * k - h;
  ctx.translate(head[0] + 30 * k, head[1] - 50 * k); ctx.scale(pop, pop); ctx.translate(-(head[0] + 30 * k), -(head[1] - 50 * k));
  ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#14161c'; ctx.lineWidth = Math.max(3, size * 0.1);
  ctx.beginPath(); ctx.roundRect(bx, by, w, h, size * 0.6); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(bx + Math.min(w * 0.3, 40), by + h - 1); ctx.lineTo(head[0] + 20 * k, head[1] - 40 * k); ctx.lineTo(bx + Math.min(w * 0.3, 40) + size, by + h - 1); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(bx + Math.min(w * 0.3, 40), by + h); ctx.lineTo(head[0] + 20 * k, head[1] - 40 * k); ctx.lineTo(bx + Math.min(w * 0.3, 40) + size, by + h); ctx.stroke();
  ctx.fillStyle = '#14161c'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, bx + size * 0.6, by + size * 0.4 + size * 0.6 + i * size * 1.2));
  ctx.restore();
}


// "Follow for more" button that pops in after the last line and gets tapped.
function drawEndCard(ctx, local, L, theme, accent) {
  if (local <= 0) return;
  const pop = easeOutBack(clamp01(local / 0.35));
  const tap = local > 0.7 && local < 0.95 ? 0.92 : 1;
  const size = Math.round(L.W * (L.vertical ? 0.06 : 0.034));
  const label = 'Follow for more';
  ctx.save();
  ctx.font = `700 ${size}px ${FONT}`;
  const w = ctx.measureText(label).width + size * 2.6, h = size * 2;
  const cx = L.W / 2, cy = L.captionY;
  ctx.translate(cx, cy); ctx.scale(pop * tap, pop * tap);
  ctx.fillStyle = local > 0.8 ? '#1f9d55' : accent;
  ctx.strokeStyle = '#14161c'; ctx.lineWidth = Math.max(3, size * 0.1);
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, h / 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#14161c'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(local > 0.8 ? 'Following ✓' : label, size * 0.5, size * 0.05);
  ctx.beginPath(); ctx.arc(-w / 2 + size * 1.1, 0, size * 0.42, 0, Math.PI * 2); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#14161c'; ctx.font = `700 ${Math.round(size * 0.7)}px ${FONT}`; ctx.fillText('+', -w / 2 + size * 1.1, size * 0.04);
  ctx.restore();
  // a stick-figure hand taps the button
  const hx = cx + w * 0.3, hy = cy + h * 0.9 - Math.max(0, Math.sin(Math.min(1, local / 0.8) * Math.PI)) * h * 0.5;
  if (local > 0.3) {
    ctx.save(); ctx.strokeStyle = theme.ink; ctx.lineWidth = size * 0.22; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hx + size * 1.4, hy + size * 1.6); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.fillStyle = theme.ink; ctx.beginPath(); ctx.arc(hx, hy, size * 0.28, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
}


// Free-export badge: big enough to notice, and it switches corners so it can't simply be cropped out.
function drawWatermark(ctx, t, L) {
  const wide = L.W > L.H;
  const size = Math.round(L.W * (L.vertical ? 0.054 : wide ? 0.026 : 0.042));
  const period = 6, phase = (t % (period * 2)) / period; // 0..2
  const left = phase >= 1;
  const local = phase % 1;
  const fade = Math.min(1, local * period / 0.35, (1 - local) * period / 0.35);
  ctx.save();
  ctx.font = `700 ${size}px ${FONT}`;
  const text = 'Made with StickReel';
  const iconW = size * 1.1;
  const w = ctx.measureText(text).width + iconW + size * 1.3, h = size * 1.75;
  const margin = size * 0.7;
  const x = left ? margin : L.W - w - margin;
  const y = Math.max(margin, L.H * 0.012) + size * 0.4;
  ctx.globalAlpha = 0.9 * Math.max(0, fade);
  ctx.fillStyle = 'rgba(20, 22, 28, 0.82)';
  ctx.strokeStyle = 'rgba(255, 233, 77, 0.95)'; ctx.lineWidth = Math.max(2, size * 0.08);
  ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill(); ctx.stroke();
  // tiny stick figure icon
  const cx = x + size * 0.65 + iconW / 2, cy = y + h / 2;
  ctx.strokeStyle = '#ffe94d'; ctx.lineWidth = Math.max(2, size * 0.1); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy - size * 0.38, size * 0.17, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx, cy - size * 0.2); ctx.lineTo(cx, cy + size * 0.18);
  ctx.moveTo(cx, cy + size * 0.18); ctx.lineTo(cx - size * 0.2, cy + size * 0.48);
  ctx.moveTo(cx, cy + size * 0.18); ctx.lineTo(cx + size * 0.2, cy + size * 0.48);
  ctx.moveTo(cx - size * 0.28, cy - size * 0.02); ctx.lineTo(cx + size * 0.3, cy - size * 0.24);
  ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x + size * 0.65 + iconW + size * 0.25, y + h / 2 + size * 0.05);
  ctx.restore();
}
