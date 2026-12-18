// Turns a project + voice clips into an absolute timeline the renderer and mixer share.
import { speak, wordTimings, speakScriptOnline, cacheClip, voiceFor, expectedSeconds, partnerVoice, VOICES } from './tts.js';

const voiceDesc = (id) => VOICES.find((v) => v.id === id)?.desc || '';
import { getAudio } from '../store/db.js';

const LEAD_IN = 0.25;   // silence before first line
const GAP = 0.35;       // breathing room between scenes
const TAIL = 0.8;       // hold on last frame
const END_CARD = 1.6;   // extra time for the "Follow for more" end card
const WPS = { en: 2.6, hi: 2.2 }; // words/sec when there is no voice

/** Extra time an interactive scene needs after its narration: countdown, then the reveal. */
export function quizTiming(scene, speechEnd) {
  const it = scene.interactive;
  if (!it) return { extra: 0, marks: {} };
  if (it.kind === 'poll') return { extra: 2.6, marks: { qStart: speechEnd + 0.1, qReveal: null } };
  const qStart = speechEnd + 0.2;
  return { extra: 0.2 + it.seconds + 1.8, marks: { qStart, qReveal: qStart + it.seconds } };
}

/** Voiceover projects: the uploaded audio is the clock. Scenes and caption words are locked to it. */
function voiceoverSegments(project, duration) {
  const sc = project.scenes;
  const starts = sc.map((s, i) => (i === 0 ? 0 : Math.max(sc[i - 1].vo?.end ?? 0, (s.vo?.start ?? 0) - 0.15)));
  return sc.map((s, i) => {
    const vo = s.vo || { start: starts[i], end: starts[i] + 2 };
    const edited = s.narration.trim() !== (vo.text || '').trim();
    const words = !edited && vo.words?.length ? vo.words : wordTimings(s.narration, vo.start, Math.max(0.3, vo.end - vo.start));
    const end = i < sc.length - 1 ? starts[i + 1] : Math.max(vo.end, duration) + TAIL + (project.endCard ? END_CARD : 0);
    // The audio can't stretch, so an interactive overlay fits inside the scene's own time.
    let marks = {};
    if (s.interactive) {
      const room = Math.max(1.5, end - vo.start - 0.5);
      marks = s.interactive.kind === 'quiz' ? { qStart: vo.start + 0.3, qReveal: vo.start + 0.3 + Math.min(s.interactive.seconds, room * 0.7) } : { qStart: vo.start + 0.3, qReveal: null };
    }
    return { ...marks, index: i, scene: s, start: starts[i], end, speechStart: vo.start, speechEnd: vo.end, clip: null, words };
  });
}

export async function buildTimeline(project, { onProgress } = {}) {
  // Hindi (or any Devanagari) can't be spoken by the English on-device voices: use an online voice instead.
  const fixedVoice = voiceFor(project.voice, project.language, project.scenes.map((x) => x.narration).join(' '));
  if (fixedVoice !== project.voice) project = { ...project, voice: fixedVoice };
  // In dialogue, lines said by the second character use the second voice (same family: online or on-device).
  const voice2 = voiceFor(partnerVoice(project.voice, project.voice2), project.language, project.scenes.map((x) => x.narration).join(' '));
  const sceneVoice = (i) => (project.scenes[i].speaker === 1 && project.scenes[i].characters.length > 1 ? voice2 : project.voice);
  if (project.voiceover) {
    onProgress?.(0.2, 'Loading your voiceover');
    const blob = await getAudio(project.voiceover.id);
    if (!blob) throw new Error('The uploaded voiceover is missing from this browser. Upload it again from the Script step.');
    const ctx = new OfflineAudioContext(1, 1, 48000);
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    const scenes = voiceoverSegments(project, buf.duration);
    onProgress?.(1, 'Timeline ready');
    return { scenes, duration: scenes.at(-1).end, voiceover: { samples: buf.getChannelData(0), sampleRate: buf.sampleRate } };
  }
  const scenes = [];
  let t = LEAD_IN;
  // Fetch voices with limited parallelism (online voices are network-bound; on-device ones queue in the worker).
  const n = project.scenes.length;
  const clips = new Array(n).fill(null);
  let done = 0, next = 0, failed = 0, quotaHit = false;
  // When the free online quota is gone, English falls back to a matching on-device voice; Hindi has none.
  const deviceFallback = (v = project.voice) => (project.language === 'hi' ? null : /male\b/.test(voiceDesc(v)) && !/female/.test(voiceDesc(v)) ? 'am_michael' : 'af_heart');
  const worker = async () => {
    while (next < n) {
      const i = next++;
      try {
        const text = project.scenes[i].narration;
        const own = sceneVoice(i);
        // Busy/5xx errors from the online voice are usually momentary: try up to 3 times with backoff.
        // A used-up quota is not: stop asking and fall back.
        for (let attempt = 0; ; attempt++) {
          const v = quotaHit && own.startsWith('gm_') ? deviceFallback(own) : own;
          if (!v) throw new Error('free online-voice limit reached');
          try { clips[i] = await speak(text, v, project.voiceSpeed || 1, project.language, project.format); break; }
          catch (e) {
            if (e.quota) { if (!quotaHit) console.info('[timeline] online voice quota used up, falling back'); quotaHit = true; continue; }
            if (attempt >= 2 || !own.startsWith('gm_')) throw e;
            console.info(`[timeline] scene ${i + 1} voice busy, retrying (${e.message})`);
            await new Promise((r) => setTimeout(r, 1500 * (attempt + 1) + Math.random() * 500));
          }
        }
        if (clips[i] && !quotaHit && own.startsWith('gm_') && clips[i].samples.length / clips[i].sampleRate < expectedSeconds(text, project.language) * 0.45) {
          // retry once with a tiny change so it isn't served from cache
          const again = await speak(`${text} `, own, project.voiceSpeed || 1, project.language, project.format);
          if (again && again.samples.length > clips[i].samples.length) clips[i] = again;
        }
      }
      catch (e) { failed++; console.warn('[timeline] voice failed, scene stays silent:', e.message); }
      onProgress?.(++done / n, `Voicing scene ${done} of ${n}`);
    }
  };
  // Online voices: record each voice's lines in one take, for a consistent tone (and fewer requests).
  const groups = new Map();
  for (let i = 0; i < n; i++) { const v = sceneVoice(i); if (v?.startsWith('gm_')) groups.set(v, [...(groups.get(v) || []), i]); }
  for (const [v, idx] of groups) {
    if (idx.length < 2 || quotaHit) continue;
    onProgress?.(0.1, groups.size > 1 ? 'Recording the voices…' : 'Recording the voice…');
    try {
      const texts = idx.map((i) => project.scenes[i].narration);
      const pieces = await speakScriptOnline(texts, v, project.language, project.format);
      if (pieces) {
        // Completeness check: a piece far shorter than its words need means the voice skipped something.
        // Keep the good pieces; anything suspicious is re-recorded on its own below.
        const total = pieces.reduce((a, c) => a + c.samples.length / c.sampleRate, 0);
        const need = texts.reduce((a, t) => a + expectedSeconds(t, project.language), 0);
        if (total < need * 0.55) console.info('[timeline] one take looks incomplete, voicing scene by scene');
        else pieces.forEach((clip, k) => {
          const dur = clip.samples.length / clip.sampleRate;
          if (dur >= expectedSeconds(texts[k], project.language) * 0.45) cacheClip(texts[k], v, project.voiceSpeed || 1, clip);
          else console.info(`[timeline] scene ${idx[k] + 1} sounded incomplete, re-recording it`);
        });
      } else console.info('[timeline] one-take split not reliable, voicing scene by scene');
    } catch (e) { if (e.quota) quotaHit = true; console.warn('[timeline] one-take voice failed, voicing scene by scene:', e.message); }
  }
  if (project.voice && project.voice !== 'none' && project.voice !== 'upload') await Promise.all(Array.from({ length: project.voice.startsWith('gm_') ? 2 : 3 }, worker));
  if (quotaHit) onProgress?.(1, project.language === 'hi'
    ? "Today's free Hindi voice limit is used up, so some scenes are silent. Try again later or upload your own voiceover."
    : "Today's free online-voice limit is used up, so an on-device voice was used instead.");
  else if (failed) onProgress?.(1, `${failed} scene(s) couldn't be voiced and will be silent`);
  for (let i = 0; i < n; i++) {
    const s = project.scenes[i];
    const clip = clips[i];
    const words = s.narration.split(/\s+/).filter(Boolean).length;
    const speech = clip ? clip.samples.length / clip.sampleRate : Math.max(1.6, words / (WPS[project.language] || 2.6));
    const start = i === 0 ? 0 : t - GAP / 2;
    const speechStart = t;
    const q = quizTiming(s, speechStart + speech);
    const end = speechStart + speech + q.extra + GAP / 2 + (i === project.scenes.length - 1 ? TAIL + (project.endCard ? END_CARD : 0) : 0);
    scenes.push({
      ...q.marks,
      index: i, scene: s, start, end, speechStart, speechEnd: speechStart + speech,
      clip, words: wordTimings(s.narration, speechStart, speech),
    });
    t = speechStart + speech + q.extra + GAP;
  }
  onProgress?.(1, 'Timeline ready');
  return { scenes, duration: scenes[scenes.length - 1].end };
}

/** Instant, voice-less timeline for thumbnails and live editing previews. */
export function estimateTimeline(project) {
  if (project.voiceover && project.scenes.every((x) => x.vo)) {
    const scenes = voiceoverSegments(project, project.voiceover.duration);
    return { scenes, duration: scenes.at(-1).end };
  }
  const scenes = []; let t = LEAD_IN;
  project.scenes.forEach((s, i) => {
    const words = s.narration.split(/\s+/).filter(Boolean).length;
    const speech = Math.max(1.6, words / (WPS[project.language] || 2.6));
    const start = i === 0 ? 0 : t - GAP / 2;
    const q = quizTiming(s, t + speech);
    const end = t + speech + q.extra + GAP / 2 + (i === project.scenes.length - 1 ? TAIL + (project.endCard ? END_CARD : 0) : 0);
    scenes.push({ ...q.marks, index: i, scene: s, start, end, speechStart: t, speechEnd: t + speech, clip: null, words: wordTimings(s.narration, t, speech) });
    t += speech + q.extra + GAP;
  });
  return { scenes, duration: scenes[scenes.length - 1].end };
}

export function sceneAt(timeline, t) {
  const list = timeline.scenes;
  for (let i = list.length - 1; i >= 0; i--) if (t >= list[i].start) return list[i];
  return list[0];
}
