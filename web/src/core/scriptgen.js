import { track } from './track.js';
// Talks to the free AI script API (Cloudflare Worker). Falls back to the offline
// generator so the app never dead-ends, even with zero API keys configured.
import { normalizeProject, normalizeScene } from './schema.js';
import { offlineScript } from './offline.js';
import { actOut, storyFromText } from './acting.js';

const API = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '');

async function post(path, body, timeoutMs = 58000) {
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
  const mine = opts.format === 'story' && opts.storySource === 'mine' && (opts.storyText || '').trim().length >= 40;
  try {
    const data = await post('/api/script', {
      topic: opts.topic, length: opts.length, language: opts.language, tone: opts.tone, format: opts.format, turnstileToken: opts.turnstileToken,
      ...(mine ? { story: opts.storyText } : {}),
    });
    let project = normalizeProject({ ...opts, ...data.project, topic: opts.topic || data.project?.title || 'My story' });
    // Stories and skits live on acting: make sure no emotional line is left with a blank face.
    if (['story', 'skit'].includes(project.format)) project = normalizeProject(actOut(project));
    track('script_generated', { source: 'ai', provider: data.provider, format: opts.format, language: opts.language, length: opts.length });
    return { project, source: 'ai', provider: data.provider };
  } catch (err) {
    if (err.status === 422) throw err; // unsafe topic: tell the user, don't fake a script
    console.warn('[scriptgen] AI unavailable, using offline template:', err.message);
    track('script_generated', { source: 'offline', format: opts.format, language: opts.language, reason: err.status || 'error' });
    if (mine) return {
      project: storyFromText(opts.storyText, { ...opts, title: (opts.topic || '').trim() }),
      source: 'offline',
      warning: 'The AI director isn’t available right now, so StickReel staged your story itself. Your words are all there; check the faces and actions on each scene.',
    };
    return {
      project: offlineScript(opts),
      source: 'offline',
      warning: err.status === 429
        ? 'The free AI limit is used up for now, so this script comes from the built-in template. Edit any line, or try again later.'
        : 'The AI script writer isn’t reachable, so this script comes from the built-in template. Edit any line, or try again later.',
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
