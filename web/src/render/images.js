// User images inside scenes. The renderer stays a pure function of time: images are decoded ahead of
// time into this registry (core/images.js), and drawn synchronously here.
//
// Styles, picked automatically from the image itself (users can override):
//   sticker  transparent PNG (logo, product cut-out): die-cut white outline + soft shadow, slight tilt
//   screen   wide screenshot (website, dashboard): browser window frame
//   phone    tall screenshot (app screen): phone frame
//   card     anything else (photo, chart): framed card styled per theme (tape, pin, glow)

const registry = new Map(); // id -> { img, w, h, alpha, sticker }

export const IMAGE_STYLES = ['auto', 'sticker', 'card', 'screen', 'phone'];

export function registerImage(id, img, { alpha = false } = {}) {
  const w = img.width, h = img.height;
  const entry = { img, w, h, alpha, sticker: null };
  if (alpha) entry.sticker = makeSticker(img, w, h);
  registry.set(id, entry);
  return entry;
}
export const getImageEntry = (id) => registry.get(id);
export const hasImage = (id) => registry.has(id);
export const forgetImage = (id) => registry.delete(id);

function canvas(w, h) {
  return typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
}

/** A die-cut sticker: the image's silhouette grown by r pixels in white, image on top. Built once per image. */
function makeSticker(img, w, h) {
  const r = Math.max(6, Math.round(Math.max(w, h) * 0.022));
  const sil = canvas(w, h); const s = sil.getContext('2d');
  s.drawImage(img, 0, 0); s.globalCompositeOperation = 'source-in'; s.fillStyle = '#fff'; s.fillRect(0, 0, w, h);
  const out = canvas(w + r * 2, h + r * 2); const o = out.getContext('2d');
  const steps = 24;
  for (let i = 0; i < steps; i++) { const a = (i / steps) * Math.PI * 2; o.drawImage(sil, r + Math.cos(a) * r, r + Math.sin(a) * r); }
  o.drawImage(sil, r, r);
  o.drawImage(img, r, r);
  return { canvas: out, pad: r };
}

export function resolveStyle(meta, entry) {
  if (meta.style && meta.style !== 'auto') return meta.style;
  const alpha = entry ? entry.alpha : meta.alpha;
  const w = entry?.w || meta.w || 1, h = entry?.h || meta.h || 1;
  if (alpha) return 'sticker';
  if (w / h >= 1.3) return 'screen';
  if (h / w >= 1.6) return 'phone';
  return 'card';
}

/** Where the image and the presenter go in a scene, per aspect ratio. */
export function imageLayout(L, duo) {
  const { W, H, vertical } = L;
  const square = W === H;
  if (duo) {
    return { box: { cx: W * 0.5, cy: H * (vertical ? 0.45 : 0.53), maxW: W * (vertical ? 0.44 : 0.34), maxH: H * (vertical ? 0.24 : 0.42) },
      kMul: 0.66, sideX: { left: W * (vertical ? 0.14 : 0.15), center: W * 0.5, right: W * (vertical ? 0.86 : 0.85) } };
  }
  if (vertical) return { box: { cx: W * 0.6, cy: H * 0.48, maxW: W * 0.7, maxH: H * 0.36 }, kMul: 0.72, charX: W * 0.19 };
  if (square) return { box: { cx: W * 0.6, cy: H * 0.54, maxW: W * 0.54, maxH: H * 0.46 }, kMul: 0.76, charX: W * 0.2 };
  return { box: { cx: W * 0.6, cy: H * 0.575, maxW: W * 0.5, maxH: H * 0.47 }, kMul: 0.86, charX: W * 0.2 };
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOutBack = (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

/**
 * Draw a scene image. `local` is seconds into the scene, `dur` the scene length.
 * Pops in, settles with a little overshoot, floats gently, and photos get a slow push-in.
 */
export function drawSceneImage(ctx, meta, box, { local, dur, t, theme, accent, unit }) {
  const entry = registry.get(meta.id);
  if (!entry) return false;
  const style = resolveStyle(meta, entry);
  const appear = clamp01((local - 0.12) / 0.45);
  if (appear <= 0) return true;
  const pop = easeOutBack(appear);
  const glow = !!theme.style.glow;
  const paper = !theme.style.chalk && !glow;
  const tilt = (style === 'sticker' ? -0.05 : style === 'card' ? -0.025 : 0) + Math.sin(t * 1.1) * 0.008;
  const bob = Math.sin(t * 1.8) * unit * 6;
  // Leave room for the frame around the image.
  const frame = style === 'screen' ? { l: 0.02, r: 0.02, t: 0.11, b: 0.02 } : style === 'phone' ? { l: 0.06, r: 0.06, t: 0.07, b: 0.07 } : style === 'card' ? { l: 0.05, r: 0.05, t: 0.05, b: paper ? 0.14 : 0.05 } : { l: 0, r: 0, t: 0, b: 0 };
  const src = style === 'sticker' && entry.sticker ? entry.sticker.canvas : entry.img;
  const iw = src.width, ih = src.height;
  const fw = (1 + frame.l + frame.r), fh = (1 + frame.t + frame.b);
  // image width x such that the framed box fits: x*fw <= maxW and x*(ih/iw)*... frame is relative to image width for simplicity
  let w = Math.min(box.maxW / fw, (box.maxH / (ih / iw + (frame.t + frame.b))));
  if (style === 'sticker') w = Math.min(box.maxW, box.maxH * iw / ih) * 0.82; // cut-outs read bigger than framed images
  const h = w * ih / iw;
  const outerW = w * fw, outerH = h + w * (frame.t + frame.b);

  ctx.save();
  ctx.translate(box.cx, box.cy + bob + (1 - appear) * unit * 40);
  ctx.rotate(tilt * pop);
  ctx.scale(0.55 + 0.45 * pop, 0.55 + 0.45 * pop);
  ctx.globalAlpha = clamp01(appear * 1.6);
  const x0 = -outerW / 2, y0 = -outerH / 2;
  const shadow = (blur, dy, col = 'rgba(0,0,0,0.28)') => { ctx.shadowColor = col; ctx.shadowBlur = blur; ctx.shadowOffsetY = dy; };
  const noShadow = () => { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; };
  // slow push-in on photos and screenshots, clipped by the frame
  const push = style === 'sticker' ? 1 : 1 + 0.05 * clamp01(local / Math.max(1, dur));
  const drawInner = (x, y, ww, hh, r) => {
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, ww, hh, r); ctx.clip();
    ctx.drawImage(src, x + ww / 2 - (ww * push) / 2, y + hh / 2 - (hh * push) / 2, ww * push, hh * push);
    ctx.restore();
  };

  if (style === 'sticker') {
    if (glow) shadow(unit * 30, 0, accent); else shadow(unit * 22, unit * 10);
    ctx.drawImage(src, -w / 2, -h / 2, w, h);
    noShadow();
  } else if (style === 'screen') {
    const r = w * 0.025, bar = w * frame.t;
    if (glow) shadow(unit * 34, 0, accent); else shadow(unit * 26, unit * 12);
    ctx.fillStyle = glow ? '#0d1022' : '#f4f5f8';
    ctx.beginPath(); ctx.roundRect(x0, y0, outerW, outerH, r); ctx.fill(); noShadow();
    ctx.strokeStyle = glow ? accent : 'rgba(0,0,0,0.18)'; ctx.lineWidth = Math.max(2, w * 0.004); ctx.stroke();
    ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x0 + bar * 0.6 + i * bar * 0.55, y0 + bar / 2, bar * 0.16, 0, Math.PI * 2); ctx.fill(); });
    ctx.fillStyle = glow ? 'rgba(255,255,255,0.08)' : '#e3e6ec';
    ctx.beginPath(); ctx.roundRect(x0 + bar * 2.3, y0 + bar * 0.25, outerW - bar * 2.9, bar * 0.5, bar * 0.25); ctx.fill();
    drawInner(x0 + w * frame.l, y0 + bar, w, h, r * 0.5);
  } else if (style === 'phone') {
    const r = w * 0.16;
    if (glow) shadow(unit * 34, 0, accent); else shadow(unit * 26, unit * 12);
    ctx.fillStyle = '#16171c'; ctx.beginPath(); ctx.roundRect(x0, y0, outerW, outerH, r); ctx.fill(); noShadow();
    if (glow) { ctx.strokeStyle = accent; ctx.lineWidth = Math.max(2, w * 0.012); ctx.stroke(); }
    drawInner(x0 + w * frame.l, y0 + w * frame.t, w, h, r * 0.7);
    ctx.fillStyle = '#16171c'; ctx.beginPath(); ctx.roundRect(-w * 0.14, y0 + w * frame.t + w * 0.02, w * 0.28, w * 0.05, w * 0.025); ctx.fill();
  } else { // card
    const r = glow ? w * 0.03 : w * 0.012;
    if (glow) shadow(unit * 34, 0, accent); else shadow(unit * 22, unit * 10);
    ctx.fillStyle = glow ? '#0d1022' : '#ffffff';
    ctx.beginPath(); ctx.roundRect(x0, y0, outerW, outerH, r); ctx.fill(); noShadow();
    if (glow) { ctx.strokeStyle = accent; ctx.lineWidth = Math.max(2, w * 0.008); ctx.stroke(); }
    drawInner(x0 + w * frame.l, y0 + w * frame.t, w, h, glow ? r * 0.6 : 2);
    if (paper) { // two strips of tape
      ctx.fillStyle = 'rgba(255, 233, 77, 0.75)';
      [[x0 + outerW * 0.12, -0.5], [x0 + outerW * 0.88, 0.5]].forEach(([tx, rot]) => {
        ctx.save(); ctx.translate(tx, y0 + w * 0.01); ctx.rotate(rot); ctx.fillRect(-w * 0.09, -w * 0.03, w * 0.18, w * 0.06); ctx.restore();
      });
    } else if (theme.style.chalk) { // chalkboard: a push pin
      ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(0, y0 + w * 0.012, w * 0.03, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(-w * 0.008, y0 + w * 0.004, w * 0.009, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
  return true;
}
