// Real images for scenes: brand logos (Simple Icons, CC0) and free-licensed photos (Wikimedia Commons),
// found through /api/visuals. The AI marks scenes that should show one; autoVisuals() fills them in.
import { addImage } from './images.js';
import { normalizeScene } from './schema.js';
import { searchCommons } from './commons.js';

/** Brand logos from our server (Simple Icons), then free-licensed files from Wikimedia Commons. */
export async function searchVisuals(query, type = 'photo') {
  const logo = type === 'logo';
  const [icons, commons] = await Promise.all([
    logo ? fetch('/api/visuals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, type }) })
      .then((r) => r.json()).then((d) => (Array.isArray(d.results) ? d.results : [])).catch(() => []) : [],
    searchCommons(query, logo).catch((e) => { console.warn('[visuals] commons:', e.message); return []; }),
  ]);
  const results = [...icons, ...commons].slice(0, 10);
  if (!results.length && !navigator.onLine) throw new Error('You look offline. Connect to search for images.');
  return results;
}

/** Turn a brand SVG into a large transparent PNG in its brand colour; fetch photos as they are. */
async function blobFor(r) {
  if (r.kind === 'logo' && /\.svg(\?|$)/i.test(r.url)) {
    const svg = await (await fetch(r.url)).text();
    const colored = r.color ? svg.replace('<svg', `<svg fill="${r.color}"`) : svg;
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(colored)}`;
    await img.decode();
    const S = 1024; const c = Object.assign(document.createElement('canvas'), { width: S, height: S });
    c.getContext('2d').drawImage(img, 0, 0, S, S);
    return new Promise((ok) => c.toBlob(ok, 'image/png'));
  }
  const res = await fetch(r.url);
  if (!res.ok) throw new Error(`Couldn't download that image (HTTP ${res.status})`);
  return res.blob();
}

/** Download a search result, store it like an upload, and return the scene image (with its credit). */
export async function applyVisual(r) {
  const blob = await blobFor(r);
  const meta = await addImage(new File([blob], `${r.title || 'image'}.${blob.type.includes('png') ? 'png' : 'jpg'}`, { type: blob.type || 'image/png' }));
  return { ...meta, name: r.title || meta.name, credit: { text: r.credit || '', license: r.license || '', url: r.source || '' } };
}

/** The result we trust enough to add without asking: an exact brand logo, or a result that names the thing. */
export function pickAuto(results, visual) {
  const q = visual.query.toLowerCase();
  if (visual.type === 'logo') {
    return results.find((r) => r.exact) || results.find((r) => !('exact' in r) && r.title.toLowerCase().includes(q) && /logo|wordmark|symbol|icon/i.test(r.title)) || null;
  }
  return results.find((r) => q.split(/\s+/).some((w) => w.length > 2 && r.title.toLowerCase().includes(w))) || results[0] || null;
}

/** Fill in the AI's suggested visuals. Changes `project` in place; returns how many images were added. */
export async function autoVisuals(project, { max = 5 } = {}) {
  let added = 0;
  for (let i = 0; i < project.scenes.length && added < max; i++) {
    const s = project.scenes[i];
    if (!s.visual || s.image || s.interactive) continue;
    try {
      const pick = pickAuto(await searchVisuals(s.visual.query, s.visual.type), s.visual);
      if (!pick) continue;
      const image = await applyVisual(pick);
      const cur = project.scenes.findIndex((x) => x.id === s.id); // the user may have reordered meanwhile
      if (cur < 0 || project.scenes[cur].image) continue;
      project.scenes[cur] = normalizeScene({ ...project.scenes[cur], image }, cur);
      added++;
    } catch (e) { console.warn('[visuals] skipped', s.visual, e.message); }
  }
  return added;
}

/** Credits to paste into a video description (only images whose license asks for one). */
export function creditsFor(project) {
  const seen = new Set();
  return project.scenes.map((s) => s.image?.credit).filter((c) => c && c.text && !/^(CC0|public domain|pd\b|pdm)/i.test(c.license))
    .filter((c) => !seen.has(c.text) && seen.add(c.text)).map((c) => c.text);
}
