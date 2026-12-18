// Voice layer. Provider interface: speak(text, voice) -> { samples: Float32Array, sampleRate }.
// Default provider = Kokoro in a Web Worker (free, private, offline after first load).

// Every voice has a person's name so it's easy to remember and pick.
// On-device voices (Kokoro) speak English and run privately in the browser.
// Online voices (Gemini TTS, high-quality model) speak Hindi, English and 100+ languages.
export const VOICES = [
  { id: 'af_heart', name: 'Maya', desc: 'warm, American female', group: 'device', lang: 'en' },
  { id: 'af_bella', name: 'Bella', desc: 'bright, American female', group: 'device', lang: 'en' },
  { id: 'am_michael', name: 'Ethan', desc: 'calm, American male', group: 'device', lang: 'en' },
  { id: 'am_fenrir', name: 'Jake', desc: 'energetic, American male', group: 'device', lang: 'en' },
  { id: 'bf_emma', name: 'Emma', desc: 'clear, British female', group: 'device', lang: 'en' },
  { id: 'bm_george', name: 'George', desc: 'storyteller, British male', group: 'device', lang: 'en' },
  { id: 'gm_Kore', name: 'Ananya', desc: 'confident female', group: 'online' },
  { id: 'gm_Sulafat', name: 'Meera', desc: 'warm female', group: 'online' },
  { id: 'gm_Aoede', name: 'Priya', desc: 'breezy, friendly female', group: 'online' },
  { id: 'gm_Leda', name: 'Isha', desc: 'young, cheerful female', group: 'online' },
  { id: 'gm_Despina', name: 'Kavya', desc: 'smooth female', group: 'online' },
  { id: 'gm_Gacrux', name: 'Sunita', desc: 'mature female', group: 'online' },
  { id: 'gm_Puck', name: 'Arjun', desc: 'upbeat male', group: 'online' },
  { id: 'gm_Sadaltager', name: 'Rohan', desc: 'teacher-like male', group: 'online' },
  { id: 'gm_Charon', name: 'Vikram', desc: 'news-anchor male', group: 'online' },
  { id: 'gm_Achird', name: 'Kabir', desc: 'friendly male', group: 'online' },
  { id: 'gm_Fenrir', name: 'Aditya', desc: 'excited, high-energy male', group: 'online' },
  { id: 'gm_Algenib', name: 'Raghav', desc: 'deep, gravelly male', group: 'online' },
  { id: 'none', name: 'No voice', desc: 'captions and music only', group: 'none' },
].map((v) => ({ ...v, online: v.group === 'online', label: v.group === 'none' ? `${v.name} (${v.desc})` : `${v.name}: ${v.desc}` }));

export const voiceName = (id) => VOICES.find((v) => v.id === id)?.name || 'Voice';

/** On-device voices only speak English: they silently skip Devanagari. Pick a voice that can say the text. */
export function voiceFor(voice, language, text = '') {
  const v = VOICES.find((x) => x.id === voice);
  const needsHindi = language === 'hi' || /[\u0900-\u097F]/.test(text);
  if (needsHindi && v?.group === 'device') return 'gm_Sulafat';
  return voice;
}

/**
 * The second character's voice in a dialogue: the one the user picked, or a contrasting one
 * from the same family (a male voice next to a female one and the other way round), so two
 * characters never sound like the same person.
 */
export function partnerVoice(voice, chosen) {
  if (chosen && chosen !== voice && VOICES.some((v) => v.id === chosen && v.group !== 'none')) return chosen;
  const v = VOICES.find((x) => x.id === voice);
  if (!v || v.group === 'none') return voice;
  const female = /female/.test(v.desc);
  if (v.group === 'online') return female ? 'gm_Puck' : 'gm_Leda';
  return female ? 'am_fenrir' : 'af_bella';
}

/** Rough speaking time a line needs, used to catch clips that dropped words. */
export function expectedSeconds(text, language) {
  const words = text.split(/\s+/).filter(Boolean).length;
  return words / (language === 'hi' ? 2.6 : 3.0);
}

let worker = null;
let seq = 0;
const pending = new Map();
const listeners = new Set();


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

/**
 * Frees the on-device voice model (hundreds of MB of WebAssembly memory). Recorded clips stay cached,
 * so nothing is lost; the model reloads by itself if another line needs voicing. Called before export,
 * because phones (iOS Safari above all) kill the tab when voice + video encoding are in memory together.
 */
export function releaseVoiceModel() {
  if (!worker) return false;
  worker.terminate(); worker = null;
  pending.forEach((p) => p.reject(new Error('Voice model released'))); pending.clear();
  return true;
}

function call(msg) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ ...msg, id });
  });
}

export const onVoiceProgress = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const loadVoiceModel = () => call({ type: 'load' });

const cache = new Map();
const API = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '');

async function decodeTTS(data) {
  const bytes = Uint8Array.from(atob(data.audio), (c) => c.charCodeAt(0));
  if (/l16|pcm/i.test(data.mime || '')) { // headerless 16-bit PCM, 24 kHz mono
    const pcm = new Int16Array(bytes.buffer, 0, Math.floor(bytes.byteLength / 2));
    return { samples: Float32Array.from(pcm, (v) => v / 32768), sampleRate: 24000 };
  }
  const buf = await new OfflineAudioContext(1, 1, 24000).decodeAudioData(bytes.buffer);
  return { samples: buf.getChannelData(0).slice(), sampleRate: buf.sampleRate };
}

async function ttsRequest(body) {
  const res = await fetch(`${API}/api/tts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Online voice failed (HTTP ${res.status})`), { quota: !!data.quota || res.status === 429, http: res.status });
  return decodeTTS(data);
}

/** Online voice for one line. */
async function speakOnline(text, voice, language, format) {
  return trimSilence(await ttsRequest({ text, voice: voice.slice(3), language, format }));
}

/**
 * Online voice for a whole script in ONE take: consistent tone and pacing across scenes,
 * and one request instead of one per scene (the free TTS quota is small).
 * Scenes are separated by long pauses, which we find again to cut the audio apart.
 * Returns null if the cut points aren't trustworthy, so the caller can fall back.
 */
export async function speakScriptOnline(texts, voice, language, format) {
  if (texts.length < 2) return null;
  const whole = await ttsRequest({ texts, voice: voice.slice(3), language, format });
  // Strict cut first; if the pauses are too short to trust, try a looser cut that is only kept
  // when every piece is a believable length (saves re-recording each scene on a tiny free quota).
  const pieces = splitAtPauses(whole, texts) || plausible(splitAtPauses(whole, texts, { lenient: true }), texts, language);
  return pieces ? pieces.map(trimSilence) : null;
}

function plausible(pieces, texts, language) {
  if (!pieces) return null;
  const durs = pieces.map((p) => p.samples.length / p.sampleRate);
  const total = durs.reduce((a, b) => a + b, 0);
  const need = texts.map((t) => expectedSeconds(t, language));
  const needSum = need.reduce((a, b) => a + b, 0);
  return durs.every((d, i) => { const r = d / (total * need[i] / needSum); return r > 0.6 && r < 1.6; }) ? pieces : null;
}

/** Cut one recording into N parts at the quiet gaps nearest the expected boundaries. */
export function splitAtPauses({ samples, sampleRate }, texts, { lenient = false } = {}) {
  const n = texts.length;
  const win = Math.round(sampleRate * 0.02);
  let peak = 0;
  for (let i = 0; i < samples.length; i += 32) peak = Math.max(peak, Math.abs(samples[i]));
  const thr = Math.max(0.006, peak * 0.03);
  const gaps = []; let qs = null;
  for (let i = 0; i < samples.length; i += win) {
    let e = 0; for (let j = i; j < Math.min(samples.length, i + win); j++) e = Math.max(e, Math.abs(samples[j]));
    const t = i / sampleRate;
    if (e < thr) { if (qs == null) qs = t; } else if (qs != null) { if (t - qs >= 0.18) gaps.push({ start: qs, end: t, len: t - qs, mid: (qs + t) / 2 }); qs = null; }
  }
  const total = samples.length / sampleRate;
  const chars = texts.map((t) => Math.max(1, t.length));
  const sum = chars.reduce((a, b) => a + b, 0);
  const cuts = []; let acc = 0, lastCut = 0;
  for (let k = 0; k < n - 1; k++) {
    acc += chars[k];
    const expect = (acc / sum) * total;
    // longest gap within a window around the expected time, after the previous cut
    const cands = gaps.filter((g) => g.mid > lastCut + 0.3 && Math.abs(g.mid - expect) < Math.max(1.2, total * 0.12));
    if (!cands.length && lenient) {
      // No clear pause: cut at the quietest 20 ms window within a second of where the break should be.
      let bestT = expect, bestE = Infinity;
      for (let t = Math.max(lastCut + 0.3, expect - 1); t < Math.min(total - 0.1, expect + 1); t += 0.01) {
        const i0 = Math.floor(t * sampleRate); let e = 0;
        for (let j = i0; j < Math.min(samples.length, i0 + win); j++) e += Math.abs(samples[j]);
        if (e < bestE) { bestE = e; bestT = t; }
      }
      cuts.push(bestT); lastCut = bestT; continue;
    }
    if (!cands.length) return null;
    const best = cands.reduce((a, b) => (b.len - Math.abs(b.mid - expect) * 0.15 > a.len - Math.abs(a.mid - expect) * 0.15 ? b : a));
    if (best.len < (lenient ? 0.12 : 0.3)) { if (!lenient) return null; } // a short breath, not a scene break: don't trust it
    cuts.push(best.mid); lastCut = best.mid;
  }
  const edges = [0, ...cuts, total];
  return edges.slice(0, -1).map((s0, k) => ({
    samples: samples.slice(Math.floor(s0 * sampleRate), Math.floor(edges[k + 1] * sampleRate)),
    sampleRate,
  }));
}

/** Remove leading/trailing silence (keeping a little air) and fade the edges to avoid clicks. */
export function trimSilence(clip, pad = 0.05) {
  const { samples, sampleRate } = clip;
  if (!samples?.length) return clip;
  let peak = 0;
  for (let i = 0; i < samples.length; i += 16) peak = Math.max(peak, Math.abs(samples[i]));
  const thr = Math.max(0.004, peak * 0.02);
  let a = 0, b = samples.length - 1;
  while (a < b && Math.abs(samples[a]) < thr) a++;
  while (b > a && Math.abs(samples[b]) < thr) b--;
  a = Math.max(0, a - Math.round(pad * sampleRate)); b = Math.min(samples.length - 1, b + Math.round(pad * 1.5 * sampleRate));
  const out = samples.slice(a, b + 1);
  const f = Math.min(Math.round(sampleRate * 0.012), Math.floor(out.length / 4));
  for (let i = 0; i < f; i++) { const g = i / f; out[i] *= g; out[out.length - 1 - i] *= g; }
  return { samples: out, sampleRate };
}

export async function speak(text, voice, speed = 1, language = 'en', format = 'explainer') {
  if (!voice || voice === 'none' || voice === 'upload') return null;
  const key = `${voice}|${speed}|${text}`;
  if (cache.has(key)) return cache.get(key);
  if (voice.startsWith('gm_')) {
    const out = await speakOnline(text, voice, language, format);
    cache.set(key, out);
    return out;
  }
  const res = await call({ type: 'speak', text, voice, speed });
  const out = trimSilence({ samples: res.audio, sampleRate: res.sampleRate });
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

/** Remember clips produced in one take so later per-scene lookups hit the cache. */
export function cacheClip(text, voice, speed, clip) { cache.set(`${voice}|${speed}|${text}`, clip); }
