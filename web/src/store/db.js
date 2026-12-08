// Local-first project storage in IndexedDB: free, instant, works offline, no account needed.
// Swap in Supabase later for cloud sync (see docs/ARCHITECTURE.md) without touching the UI.
const DB = 'stickreel', STORE = 'projects', AUDIO = 'audio', VER = 2;

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
      if (!db.objectStoreNames.contains(AUDIO)) db.createObjectStore(AUDIO); // uploaded voiceovers (Blob), keyed by id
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
  return tx('readwrite', (s) => s.delete(id));
}
export const saveAudio = (id, blob) => tx('readwrite', (s) => s.put(blob, id), AUDIO);
export const getAudio = (id) => tx('readonly', (s) => s.get(id), AUDIO);
export const deleteAudio = (id) => tx('readwrite', (s) => s.delete(id), AUDIO);
export const getProject = (id) => tx('readonly', (s) => s.get(id));
export async function listProjects() {
  const all = await tx('readonly', (s) => s.getAll());
  return (all || []).sort((a, b) => b.updatedAt - a.updatedAt);
}
