// Local-first project storage in IndexedDB: free, instant, works offline, no account needed.
// Swap in Supabase later for cloud sync (see docs/ARCHITECTURE.md) without touching the UI.
const DB = 'stickreel', STORE = 'projects', VER = 1;

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VER);
    req.onupgradeneeded = () => {
      const s = req.result.createObjectStore(STORE, { keyPath: 'id' });
      s.createIndex('updatedAt', 'updatedAt');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(out?.result ?? out);
    t.onerror = () => reject(t.error);
  });
}

export const saveProject = (p) => tx('readwrite', (s) => s.put({ ...p, updatedAt: Date.now() }));
export const deleteProject = (id) => tx('readwrite', (s) => s.delete(id));
export const getProject = (id) => tx('readonly', (s) => s.get(id));
export async function listProjects() {
  const all = await tx('readonly', (s) => s.getAll());
  return (all || []).sort((a, b) => b.updatedAt - a.updatedAt);
}
