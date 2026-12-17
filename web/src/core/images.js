// Scene images: turn an upload into a tidy, size-capped image, store it on the device, and
// decode it into the renderer's registry before anything draws it.
import { uid } from './schema.js';
import { saveImageBlob, getImageBlob } from '../store/db.js';
import { registerImage, hasImage } from '../render/images.js';

export const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_SIDE = 1600;

function canvas(w, h) {
  return typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
}
async function toBlob(c, type, quality) {
  if (c.convertToBlob) return c.convertToBlob({ type, quality });
  return new Promise((r) => c.toBlob(r, type, quality));
}

/**
 * Read pixels to decide how the image should look in a video:
 * - real transparency (a cut-out or logo) → it becomes a sticker, and empty margins are trimmed
 * - otherwise it's a photo or screenshot, framed by the renderer
 */
export function analyzeAlpha(data, w, h) {
  let transparent = 0, minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = data[(y * w + x) * 4 + 3];
      if (a < 250) transparent++;
      if (a > 12) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    }
  }
  const alpha = transparent / (w * h) > 0.02;
  const box = maxX < 0 ? { x: 0, y: 0, w, h } : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  return { alpha, box };
}

/** File → { meta, blob }. Throws a readable Error for files that can't be used. */
export async function prepareImage(file) {
  if (!file) throw new Error('No file.');
  if (!/^image\/(png|jpe?g|webp|gif|avif)$/i.test(file.type) && !/\.(png|jpe?g|webp|gif|avif)$/i.test(file.name || '')) {
    throw new Error('Use a PNG, JPG or WebP image.');
  }
  if (file.size > MAX_IMAGE_BYTES) throw new Error('That image is over 15 MB. Use a smaller one.');
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('That image couldn’t be opened. Try saving it again as PNG or JPG.'); }
  // Analyse at a small size (fast), then cut and scale the full image.
  const aw = Math.min(400, bmp.width), ah = Math.max(1, Math.round(bmp.height * (aw / bmp.width)));
  const ac = canvas(aw, ah); const actx = ac.getContext('2d', { willReadFrequently: true });
  actx.drawImage(bmp, 0, 0, aw, ah);
  const { alpha, box } = analyzeAlpha(actx.getImageData(0, 0, aw, ah).data, aw, ah);
  const sx = bmp.width / aw;
  const pad = alpha ? 2 : 0;
  const crop = alpha
    ? { x: Math.max(0, Math.floor((box.x - pad) * sx)), y: Math.max(0, Math.floor((box.y - pad) * sx)), w: Math.min(bmp.width, Math.ceil((box.w + pad * 2) * sx)), h: Math.min(bmp.height, Math.ceil((box.h + pad * 2) * sx)) }
    : { x: 0, y: 0, w: bmp.width, h: bmp.height };
  crop.w = Math.min(crop.w, bmp.width - crop.x); crop.h = Math.min(crop.h, bmp.height - crop.y);
  const k = Math.min(1, MAX_SIDE / Math.max(crop.w, crop.h));
  const w = Math.max(1, Math.round(crop.w * k)), h = Math.max(1, Math.round(crop.h * k));
  const out = canvas(w, h); const octx = out.getContext('2d');
  octx.imageSmoothingQuality = 'high';
  octx.drawImage(bmp, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
  bmp.close?.();
  const blob = alpha ? await toBlob(out, 'image/png') : await toBlob(out, 'image/jpeg', 0.9);
  const id = uid('img');
  return { meta: { id, name: (file.name || 'image').slice(0, 80), w, h, alpha, style: 'auto' }, blob };
}

/** Save an upload and make it drawable right away. */
export async function addImage(file) {
  const { meta, blob } = await prepareImage(file);
  await saveImageBlob(meta.id, blob);
  registerImage(meta.id, await createImageBitmap(blob), { alpha: meta.alpha });
  return meta;
}

/** Decode every image a project uses that isn't in memory yet. Missing blobs are skipped. */
const tried = new Set();
export async function ensureImages(project) {
  const metas = (project?.scenes || []).map((s) => s.image).filter((m) => m && !hasImage(m.id) && !tried.has(m.id));
  metas.forEach((m) => tried.add(m.id));
  await Promise.all(metas.map(async (m) => {
    try {
      const blob = await getImageBlob(m.id);
      if (blob) registerImage(m.id, await createImageBitmap(blob), { alpha: m.alpha });
    } catch (e) { console.warn('[images] could not load', m.id, e); }
  }));
  return metas.length;
}
