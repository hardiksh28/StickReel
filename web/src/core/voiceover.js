// Upload a voiceover (ElevenLabs MP3/WAV/M4A…), transcribe it on-device, cut it into
// scenes at natural pauses, and let the AI (or a keyword fallback) direct the visuals.
// The audio is the master clock: every scene and caption word is locked to it.
import { normalizeProject, normalizeScene, uid } from './schema.js';
import { saveAudio } from '../store/db.js';

const API = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '');
export const MAX_VOICEOVER_SECONDS = 180;

export async function decodeAudioFile(file) {
  const buf = await file.arrayBuffer();
  const ctx = new OfflineAudioContext(1, 1, 48000);
  return ctx.decodeAudioData(buf.slice(0));
}

async function toMono16k(audioBuffer) {
  const len = Math.ceil(audioBuffer.duration * 16000);
  const ctx = new OfflineAudioContext(1, len, 16000);
  const src = ctx.createBufferSource(); src.buffer = audioBuffer; src.connect(ctx.destination); src.start();
  return (await ctx.startRendering()).getChannelData(0);
}

let worker = null;
function transcribe(samples, language, onProgress) {
  worker ||= new Worker(new URL('./transcribe.worker.js', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    const id = Math.random();
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') onProgress?.(`Downloading the listener (first time only) ${Math.round(data.progress || 0)}%`);
      else if (data.type === 'status') onProgress?.(data.message);
      else if (data.id === id && data.type === 'result') resolve(data);
      else if (data.id === id && data.type === 'error') reject(new Error(data.error));
    };
    worker.onerror = (e) => { worker = null; reject(new Error(e.message || 'Transcriber crashed')); };
    worker.postMessage({ id, audio: samples, language }, [samples.buffer]);
  });
}

/** Find quiet gaps (seconds) — used when transcription is unavailable. */
export function findPauses(audioBuffer, minGap = 0.35) {
  const d = audioBuffer.getChannelData(0), sr = audioBuffer.sampleRate, win = Math.round(sr * 0.02);
  let peak = 0;
  for (let i = 0; i < d.length; i += 64) peak = Math.max(peak, Math.abs(d[i]));
  const thr = Math.max(0.01, peak * 0.04);
  const pauses = []; let quietStart = null;
  for (let i = 0; i < d.length; i += win) {
    let e = 0; for (let j = i; j < Math.min(d.length, i + win); j++) e = Math.max(e, Math.abs(d[j]));
    const t = i / sr;
    if (e < thr) { if (quietStart == null) quietStart = t; }
    else if (quietStart != null) { if (t - quietStart >= minGap) pauses.push({ start: quietStart, end: t, mid: (quietStart + t) / 2 }); quietStart = null; }
  }
  return pauses;
}

/** Group timed words into scenes of roughly 2.5–6 s, preferring sentence ends. */
export function groupWords(words) {
  const scenes = []; let cur = [];
  const flush = () => { if (cur.length) scenes.push(cur); cur = []; };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    cur.push(w);
    const dur = w.end - cur[0].start;
    const sentenceEnd = /[.!?।]$/.test(w.word);
    const softEnd = /[,;:]$/.test(w.word);
    const nextGap = words[i + 1] ? words[i + 1].start - w.end : 1;
    if ((sentenceEnd && dur >= 2.2) || (softEnd && dur >= 4.5) || (nextGap > 0.6 && dur >= 2) || dur >= 6.5 || cur.length >= 20) flush();
  }
  flush();
  // merge a tiny trailing scene into the previous one
  if (scenes.length > 1 && scenes.at(-1).at(-1).end - scenes.at(-1)[0].start < 1.2) scenes.splice(-2, 2, [...scenes.at(-2), ...scenes.at(-1)]);
  return scenes;
}

// Offline "director": picks props and poses from keywords so the video still makes sense without AI.
const KEYWORDS = [
  [/money|price|cost|rupee|₹|\$|pay|salary|paisa|पैसे|रुपये/i, 'money', 'present'],
  [/bank|loan|emi|interest/i, 'bank', 'point'],
  [/time|minute|hour|clock|late|समय/i, 'clock', 'think'],
  [/phone|app|mobile|upi|online|फोन/i, 'phone', 'present'],
  [/idea|secret|tip|trick|hack|आइडिया/i, 'lightbulb', 'point'],
  [/grow|increase|rise|profit|more|बढ़/i, 'chart-up', 'celebrate'],
  [/fall|drop|loss|less|crash|घट/i, 'chart-down', 'sad'],
  [/brain|mind|think|learn|study|दिमाग/i, 'brain', 'think'],
  [/love|heart|friend|family|प्यार/i, 'heart', 'wave'],
  [/danger|warning|careful|mistake|wrong|गलत/i, 'warning', 'facepalm'],
  [/win|best|top|success|जीत/i, 'trophy', 'celebrate'],
  [/home|house|rent|घर/i, 'house', 'present'],
  [/world|country|global|दुनिया/i, 'globe', 'present'],
  [/book|read|school|exam|किताब/i, 'book', 'present'],
];
const STOP = new Set('a an the and or but so to of in on at for with from by is are was were be been it its this that these those you your we our they their he she his her i my me do does did not no yes can will just what when how why who which there here then than as if about into over more most very really actually let lets let\'s now one two three'.split(' '));
/** Pick a short, natural phrase for the big on-screen text. */
const FILLER = /^(want to know|ever wondered|have you ever wondered|did you know|do you know|have you|so|now|but|and|ok|okay|well|let's talk about|here is|here's)\s+/i;
export function bigText(line, i, n) {
  if (i === n - 1 && /follow|subscribe|share|comment|फ़ॉलो|फॉलो/i.test(line)) return /comment|कमेंट/i.test(line) ? 'Comment below!' : /share|शेयर/i.test(line) ? 'Share it!' : 'Follow!';
  const sentences = line.split(/(?<=[.!?।])\s+/).filter(Boolean);
  const question = sentences.find((x) => /\?$/.test(x.trim()));
  let clause = (question || sentences[0] || line).split(/[,;:–—]/)[0].trim();
  for (let k = 0; k < 3; k++) clause = clause.replace(FILLER, '');
  let words = clause.replace(/[^\p{L}\p{M}\p{N}\s'₹$%]/gu, ' ').split(/\s+/).filter(Boolean);
  if (question) {
    const q = words.length <= 6 ? words.join(' ') : `${words.slice(0, 4).join(' ')}…`;
    return `${q.charAt(0).toUpperCase()}${q.slice(1)}?`.slice(0, 40);
  }
  while (words.length > 1 && STOP.has(words[0].toLowerCase())) words.shift();
  const max = 4;
  let out = [], content = 0;
  for (const w of words) { out.push(w); if (!STOP.has(w.toLowerCase())) content++; if (out.length >= max || content >= 3) break; }
  while (out.length > 1 && STOP.has(out[out.length - 1].toLowerCase())) out.pop();
  const txt = out.join(' ');
  return (txt.charAt(0).toUpperCase() + txt.slice(1)).slice(0, 40);
}

export function directOffline(narration, i, n) {
  const hit = KEYWORDS.find(([re]) => re.test(narration));
  const cycle = ['talk', 'point', 'present', 'think'];
  let pose = hit ? hit[2] : cycle[i % cycle.length];
  let expression = 'neutral';
  if (/\?\s*$/.test(narration)) { pose = i === 0 ? 'surprised' : 'think'; expression = i === 0 ? 'surprised' : 'thinking'; }
  if (/!\s*$/.test(narration)) expression = 'happy';
  if (i === n - 1) { pose = 'wave'; expression = 'happy'; }
  return {
    narration,
    onScreenText: bigText(narration, i, n),
    characters: [{ pose, expression, side: 'center' }],
    prop: hit ? hit[1] : (/\?\s*$/.test(narration) ? 'question' : 'none'),
    camera: i === 0 ? 'zoom-in' : i === n - 1 ? 'zoom-out' : 'static',
    sfx: i === 0 ? 'pop' : 'none',
  };
}

async function directWithAI(lines, language) {
  const res = await fetch(`${API}/api/storyboard`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ language, scenes: lines.map((narration) => ({ narration })) }),
  });
  if (!res.ok) throw new Error(`storyboard HTTP ${res.status}`);
  return res.json();
}

/**
 * Build a project from an uploaded voiceover.
 * @returns {Promise<{project, warning?: string}>}
 */
export async function projectFromVoiceover(file, base, { onProgress } = {}) {
  onProgress?.('Reading the audio…');
  const audio = await decodeAudioFile(file);
  if (audio.duration > MAX_VOICEOVER_SECONDS) throw new Error(`That audio is ${Math.round(audio.duration)} seconds long. The limit is ${MAX_VOICEOVER_SECONDS / 60} minutes.`);
  if (audio.duration < 2) throw new Error('That audio is too short. Upload at least 2 seconds of speech.');
  const audioId = uid('vo');
  await saveAudio(audioId, file);

  let groups = null, warning;
  try {
    const samples = await toMono16k(audio);
    const { words } = await transcribe(samples, base.language === 'hi' ? 'hindi' : 'english', onProgress);
    if (words.length >= 2) groups = groupWords(words.map((w) => ({ ...w, end: Number.isFinite(w.end) ? w.end : w.start + 0.3 })));
  } catch (e) {
    console.warn('[voiceover] transcription failed:', e.message);
  }

  let timed;
  if (groups?.length) {
    timed = groups.map((g) => ({ narration: g.map((w) => w.word).join(' '), start: g[0].start, end: g.at(-1).end, words: g }));
  } else {
    // Fallback: cut at pauses; the user types the lines (captions stay off until they do).
    warning = 'We couldn\'t transcribe this audio, so scenes were cut at pauses. Type each line on the Script step to get captions.';
    const pauses = findPauses(audio);
    const n = Math.max(1, Math.round(audio.duration / 5));
    const cuts = [];
    for (let k = 1; k < n; k++) {
      const target = (audio.duration * k) / n;
      const near = pauses.filter((p) => Math.abs(p.mid - target) < 1.5).sort((a, b) => Math.abs(a.mid - target) - Math.abs(b.mid - target))[0];
      const best = near ? near.mid : target;
      if (!cuts.includes(best)) cuts.push(best);
    }
    const edges = [0, ...cuts.sort((a, b) => a - b), audio.duration];
    timed = edges.slice(0, -1).map((s, k) => ({ narration: `Line ${k + 1}`, start: s, end: edges[k + 1], words: null }));
  }

  onProgress?.('Planning the scenes…');
  const lines = timed.map((t) => t.narration);
  let visuals = null, title = base.topic || file.name.replace(/\.[^.]+$/, '');
  if (groups?.length) {
    try { const d = await directWithAI(lines, base.language); visuals = d.scenes; if (d.title) title = d.title; } catch (e) { console.warn('[voiceover] AI storyboard unavailable:', e.message); }
  }

  const scenes = timed.map((t, i) => normalizeScene({
    ...(visuals?.[i] || directOffline(t.narration, i, timed.length)),
    narration: t.narration,
    vo: { start: t.start, end: t.end, words: t.words, text: t.narration },
  }, i));

  const project = normalizeProject({
    ...base,
    id: uid('pr'),
    title,
    voice: 'upload',
    captions: !!groups?.length && base.captions !== false,
    voiceover: { id: audioId, name: file.name, duration: audio.duration },
    scenes,
  });
  return { project, warning };
}
