// Local-first project storage in IndexedDB: free, instant, works offline, no account needed.
// Swap in Supabase later for cloud sync (see docs/ARCHITECTURE.md) without touching the UI.
const DB = 'stickreel', STORE = 'projects', AUDIO = 'audio', IMAGES = 'images', VER = 3;

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
      if (!db.objectStoreNames.contains(AUDIO)) db.createObjectStore(AUDIO); // uploaded voiceovers (Blob), keyed by id
      if (!db.objectStoreNames.contains(IMAGES)) db.createObjectStore(IMAGES); // scene images (Blob), keyed by id
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn, store = STORE) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => resolve(out?.result ?? out);
    t.onerror = () => reject(t.error);
  });
}

export const saveProject = (p) => tx('readwrite', (s) => s.put({ ...p, updatedAt: Date.now() }));
export async function deleteProject(id) {
  const p = await getProject(id).catch(() => null);
  if (p?.voiceover?.id) await deleteAudio(p.voiceover.id).catch(() => {});
  // Images can be shared by duplicated projects: only delete the ones no other project uses.
  const mine = new Set((p?.scenes || []).map((s) => s.image?.id).filter(Boolean));
  if (mine.size) {
    const others = (await listProjects().catch(() => [])).filter((o) => o.id !== id);
    for (const o of others) for (const s of o.scenes || []) mine.delete(s.image?.id);
    for (const imgId of mine) await deleteImageBlob(imgId).catch(() => {});
  }
  return tx('readwrite', (s) => s.delete(id));
}
export const saveImageBlob = (id, blob) => tx('readwrite', (s) => s.put(blob, id), IMAGES);
export const getImageBlob = (id) => tx('readonly', (s) => s.get(id), IMAGES);
export const deleteImageBlob = (id) => tx('readwrite', (s) => s.delete(id), IMAGES);
export const saveAudio = (id, blob) => tx('readwrite', (s) => s.put(blob, id), AUDIO);
export const getAudio = (id) => tx('readonly', (s) => s.get(id), AUDIO);
export const deleteAudio = (id) => tx('readwrite', (s) => s.delete(id), AUDIO);
export const getProject = (id) => tx('readonly', (s) => s.get(id));
export async function listProjects() {
  const all = await tx('readonly', (s) => s.getAll());
  return (all || []).sort((a, b) => b.updatedAt - a.updatedAt);
}
