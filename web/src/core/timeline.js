// Turns a project + voice clips into an absolute timeline the renderer and mixer share.
import { speak, wordTimings } from './tts.js';

const LEAD_IN = 0.25;   // silence before first line
const GAP = 0.35;       // breathing room between scenes
const TAIL = 0.8;       // hold on last frame
const WPS = { en: 2.6, hi: 2.2 }; // words/sec when there is no voice

export async function buildTimeline(project, { onProgress } = {}) {
  const scenes = [];
  let t = LEAD_IN;
  // Fetch voices with limited parallelism (online voices are network-bound; on-device ones queue in the worker).
  const n = project.scenes.length;
  const clips = new Array(n).fill(null);
  let done = 0, next = 0, failed = 0;
  const worker = async () => {
    while (next < n) {
      const i = next++;
      try { clips[i] = await speak(project.scenes[i].narration, project.voice, project.voiceSpeed || 1, project.language); }
      catch (e) { failed++; console.warn('[timeline] voice failed, scene stays silent:', e.message); }
      onProgress?.(++done / n, `Voicing scene ${done} of ${n}`);
    }
  };
  if (project.voice && project.voice !== 'none') await Promise.all([worker(), worker(), worker()]);
  if (failed) onProgress?.(1, `${failed} scene(s) couldn't be voiced and will be silent`);
  for (let i = 0; i < n; i++) {
    const s = project.scenes[i];
    const clip = clips[i];
    const words = s.narration.split(/\s+/).filter(Boolean).length;
    const speech = clip ? clip.samples.length / clip.sampleRate : Math.max(1.6, words / (WPS[project.language] || 2.6));
    const start = i === 0 ? 0 : t - GAP / 2;
    const speechStart = t;
    const end = speechStart + speech + GAP / 2 + (i === project.scenes.length - 1 ? TAIL : 0);
    scenes.push({
      index: i, scene: s, start, end, speechStart, speechEnd: speechStart + speech,
      clip, words: wordTimings(s.narration, speechStart, speech),
    });
    t = speechStart + speech + GAP;
  }
  onProgress?.(1, 'Timeline ready');
  return { scenes, duration: scenes[scenes.length - 1].end };
}

/** Instant, voice-less timeline for thumbnails and live editing previews. */
export function estimateTimeline(project) {
  const scenes = []; let t = LEAD_IN;
  project.scenes.forEach((s, i) => {
    const words = s.narration.split(/\s+/).filter(Boolean).length;
    const speech = Math.max(1.6, words / (WPS[project.language] || 2.6));
    const start = i === 0 ? 0 : t - GAP / 2;
    const end = t + speech + GAP / 2 + (i === project.scenes.length - 1 ? TAIL : 0);
    scenes.push({ index: i, scene: s, start, end, speechStart: t, speechEnd: t + speech, clip: null, words: wordTimings(s.narration, t, speech) });
    t += speech + GAP;
  });
  return { scenes, duration: scenes[scenes.length - 1].end };
}

export function sceneAt(timeline, t) {
  const list = timeline.scenes;
  for (let i = list.length - 1; i >= 0; i--) if (t >= list[i].start) return list[i];
  return list[0];
}
