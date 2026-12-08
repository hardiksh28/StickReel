// Talks to the free AI script API (Cloudflare Worker). Falls back to the offline
// generator so the app never dead-ends, even with zero API keys configured.
import { normalizeProject, normalizeScene } from './schema.js';
import { offlineScript } from './offline.js';

const API = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '');

async function post(path, body, timeoutMs = 45000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${API}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { status: res.status });
    return data;
  } finally {
    clearTimeout(timer);
  }
}

/** @returns {{project: object, source: 'ai'|'offline', provider?: string, warning?: string}} */
export async function generateScript(opts) {
  try {
    const data = await post('/api/script', {
      topic: opts.topic, length: opts.length, language: opts.language, tone: opts.tone, turnstileToken: opts.turnstileToken,
    });
    const project = normalizeProject({ ...opts, ...data.project, topic: opts.topic });
    return { project, source: 'ai', provider: data.provider };
  } catch (err) {
    console.warn('[scriptgen] AI unavailable, using offline template:', err.message);
    return {
      project: offlineScript(opts),
      source: 'offline',
      warning: err.status === 429
        ? 'Daily free AI limit reached — used the built-in template. Edit the lines freely.'
        : 'AI script service unreachable — used the built-in template. Edit the lines freely.',
    };
  }
}

export async function regenerateScene(project, index, note) {
  const data = await post('/api/scene', {
    topic: project.topic,
    language: project.language,
    note,
    index,
    scenes: project.scenes.map((s) => ({ narration: s.narration, onScreenText: s.onScreenText })),
    current: project.scenes[index],
  });
  return normalizeScene({ ...data.scene, id: project.scenes[index].id }, index);
}
