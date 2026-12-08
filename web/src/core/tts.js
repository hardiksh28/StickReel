// Voice layer. Provider interface: speak(text, voice) -> { samples: Float32Array, sampleRate }.
// Default provider = Kokoro in a Web Worker (free, private, offline after first load).

export const VOICES = [
  { id: 'af_heart', label: 'Heart: warm, US female', lang: 'en' },
  { id: 'af_bella', label: 'Bella: bright, US female', lang: 'en' },
  { id: 'am_michael', label: 'Michael: calm, US male', lang: 'en' },
  { id: 'am_fenrir', label: 'Fenrir: energetic, US male', lang: 'en' },
  { id: 'bf_emma', label: 'Emma: clear, UK female', lang: 'en' },
  { id: 'bm_george', label: 'George: storyteller, UK male', lang: 'en' },
  { id: 'gm_Kore', label: 'Kore: firm (online, Hindi + 100 languages)', lang: '*', online: true },
  { id: 'gm_Puck', label: 'Puck: upbeat (online, Hindi + 100 languages)', lang: '*', online: true },
  { id: 'gm_Aoede', label: 'Aoede: breezy (online, Hindi + 100 languages)', lang: '*', online: true },
  { id: 'gm_Charon', label: 'Charon: informative (online, Hindi + 100 languages)', lang: '*', online: true },
  { id: 'none', label: 'No voice (captions and music)', lang: '*' },
];

let worker = null;
let seq = 0;
const pending = new Map();
const listeners = new Set();

function device() {
  return typeof navigator !== 'undefined' && navigator.gpu ? 'webgpu' : 'wasm';
}

function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./tts.worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') { listeners.forEach((fn) => fn(data)); return; }
    const p = pending.get(data.id);
    if (!p) return;
    pending.delete(data.id);
    if (data.type === 'error') p.reject(new Error(data.error));
    else p.resolve(data);
  };
  worker.onerror = (e) => { pending.forEach((p) => p.reject(e)); pending.clear(); worker = null; };
  return worker;
}

function call(msg) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ ...msg, id, device: device() });
  });
}

export const onVoiceProgress = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const loadVoiceModel = () => call({ type: 'load' });

const cache = new Map();
const API = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '');

/** Online voice: Gemini TTS via our API. Speaks the text's language (Hindi included). */
async function speakOnline(text, voice, language) {
  const res = await fetch(`${API}/api/tts`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text, voice: voice.slice(3), language }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Online voice failed (HTTP ${res.status})`);
  const bytes = Uint8Array.from(atob(data.audio), (c) => c.charCodeAt(0));
  let buf;
  if (/l16|pcm/i.test(data.mime || '')) { // headerless 16-bit PCM, 24 kHz mono
    const pcm = new Int16Array(bytes.buffer, 0, Math.floor(bytes.byteLength / 2));
    const samples = Float32Array.from(pcm, (v) => v / 32768);
    return { samples, sampleRate: 24000 };
  }
  const ctx = new OfflineAudioContext(1, 1, 24000);
  buf = await ctx.decodeAudioData(bytes.buffer);
  return { samples: buf.getChannelData(0).slice(), sampleRate: buf.sampleRate };
}

export async function speak(text, voice, speed = 1, language = 'en') {
  if (!voice || voice === 'none') return null;
  const key = `${voice}|${speed}|${text}`;
  if (cache.has(key)) return cache.get(key);
  if (voice.startsWith('gm_')) {
    const out = await speakOnline(text, voice, language);
    cache.set(key, out);
    return out;
  }
  const res = await call({ type: 'speak', text, voice, speed });
  const out = { samples: res.audio, sampleRate: res.sampleRate };
  cache.set(key, out);
  return out;
}

/** Estimate per-word timings across a clip (Kokoro gives no timestamps). Weighted by length + punctuation. */
export function wordTimings(text, start, duration) {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const weight = (w) => Math.max(2, w.replace(/[^\p{L}\p{N}]/gu, '').length) + (/[.,!?;:।]$/.test(w) ? 3 : 0);
  const total = words.reduce((a, w) => a + weight(w), 0);
  let t = start;
  return words.map((w) => {
    const d = (weight(w) / total) * duration;
    const item = { word: w, start: t, end: t + d };
    t += d;
    return item;
  });
}

let healthPromise = null;
/** Ask the server which optional features are configured (cached per page load). */
export function serverHealth() {
  healthPromise ||= fetch(`${API}/api/health`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return healthPromise;
}
