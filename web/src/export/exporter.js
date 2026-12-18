// Client-side MP4 export. The user's own GPU/CPU renders the video, so the server
// bill for rendering is exactly ₹0 no matter how many users you have.
//   Path A (Chrome/Edge/Safari 17+/Firefox 130+): WebCodecs H.264 + AAC/Opus → mp4-muxer → .mp4, faster than real time.
//   Path B (anything else): MediaRecorder in real time → .webm.
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { renderFrame, layoutFor, ensureFonts } from '../render/scene.js';
import { mixAudio } from './audio.js';
import { topicHue } from '../render/themes.js';

export const FPS = 30;

async function pickVideoConfig(W, H) {
  const candidates = ['avc1.640028', 'avc1.4d0028', 'avc1.42003e', 'avc1.42001f'];
  for (const codec of candidates) {
    const cfg = { codec, width: W, height: H, bitrate: W * H > 1e6 ? 8_000_000 : 4_000_000, framerate: FPS, latencyMode: 'quality', avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch { /* next */ }
  }
  return null;
}

async function pickAudioConfig(sampleRate, numberOfChannels) {
  if (typeof AudioEncoder === 'undefined') return null;
  for (const [codec, muxCodec] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) {
    const cfg = { codec, sampleRate, numberOfChannels, bitrate: 160_000 };
    try { if ((await AudioEncoder.isConfigSupported(cfg)).supported) return { cfg, muxCodec }; } catch { /* next */ }
  }
  return null;
}

export async function canUseWebCodecs(project) {
  if (typeof VideoEncoder === 'undefined') return false;
  const { W, H } = outputSize(project);
  return !!(await pickVideoConfig(W, H));
}

/**
 * @param project normalized project
 * @param timeline from buildTimeline
 * @param onProgress (fraction, label)
 * @param signal AbortSignal
 * @returns {Promise<{blob: Blob, ext: string, mime: string}>}
 */
export async function exportVideo(project, timeline, { onProgress = () => {}, signal } = {}) {
  await ensureFonts();
  onProgress(0, 'Mixing audio');
  const audio = await mixAudio(project, timeline, topicHue(project.topic || project.title));
  if (await canUseWebCodecs(project)) return exportWebCodecs(project, timeline, audio, onProgress, signal);
  return exportMediaRecorder(project, timeline, audio, onProgress, signal);
}

function outputSize(project) {
  const { W, H } = layoutFor(project);
  const s = project.quality === '720p' ? 720 / Math.min(W, H) : 1;
  const even = (n) => Math.round(n * s / 2) * 2;
  return { W: even(W), H: even(H), s };
}

// Yield to the browser without timers: setTimeout is clamped to ~1 s in background tabs, which made
// exports crawl when the user switched tabs. A MessageChannel hop isn't throttled the same way.
const yieldNow = () => new Promise((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });

async function exportWebCodecs(project, timeline, audio, onProgress, signal) {
  const { W, H, s: scale } = outputSize(project);
  const vcfg = await pickVideoConfig(W, H);
  const acfg = await pickAudioConfig(audio.sampleRate, audio.numberOfChannels);

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width: W, height: H, frameRate: FPS },
    audio: acfg ? { codec: acfg.muxCodec, sampleRate: audio.sampleRate, numberOfChannels: audio.numberOfChannels } : undefined,
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  });

  let encError = null;
  const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { encError = e; } });
  venc.configure(vcfg);

  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = canvas.getContext('2d', { alpha: false });
  const total = Math.ceil(timeline.duration * FPS);

  for (let i = 0; i < total; i++) {
    if (signal?.aborted) { venc.close(); throw new DOMException('Export cancelled', 'AbortError'); }
    if (encError) throw encError;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    renderFrame(ctx, project, timeline, i / FPS);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    venc.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
    frame.close();
    // backpressure: don't let the encoder queue grow unbounded
    while (venc.encodeQueueSize > 8) await yieldNow();
    if (i % 10 === 0) { onProgress(0.05 + 0.85 * (i / total), `Rendering frame ${i}/${total}`); await yieldNow(); }
  }
  await venc.flush(); venc.close();

  if (acfg) {
    onProgress(0.92, 'Encoding audio');
    const aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { encError = e; } });
    aenc.configure(acfg.cfg);
    const chunk = 1024 * 4, n = audio.length, ch = audio.numberOfChannels;
    for (let off = 0; off < n; off += chunk) {
      const len = Math.min(chunk, n - off);
      const data = new Float32Array(len * ch);
      for (let c = 0; c < ch; c++) data.set(audio.getChannelData(c).subarray(off, off + len), c * len);
      const ad = new AudioData({ format: 'f32-planar', sampleRate: audio.sampleRate, numberOfFrames: len, numberOfChannels: ch, timestamp: Math.round((off / audio.sampleRate) * 1e6), data });
      aenc.encode(ad); ad.close();
    }
    await aenc.flush(); aenc.close();
  }
  if (encError) throw encError;
  muxer.finalize();
  onProgress(1, 'Done');
  return { blob: new Blob([muxer.target.buffer], { type: 'video/mp4' }), ext: 'mp4', mime: 'video/mp4' };
}

async function exportMediaRecorder(project, timeline, audio, onProgress, signal) {
  const { W, H } = layoutFor(project);
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const ctx = canvas.getContext('2d');
  const actx = new AudioContext({ sampleRate: audio.sampleRate });
  const dest = actx.createMediaStreamDestination();
  const src = actx.createBufferSource(); src.buffer = audio; src.connect(dest);
  const stream = new MediaStream([...canvas.captureStream(FPS).getVideoTracks(), ...dest.stream.getAudioTracks()]);
  const mime = ['video/mp4;codecs=avc1,mp4a', 'video/webm;codecs=vp9,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
  const parts = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const done = new Promise((r) => { rec.onstop = r; });
  rec.start(250); src.start();
  const t0 = performance.now();
  await new Promise((resolve, reject) => {
    const tick = () => {
      if (signal?.aborted) { rec.stop(); reject(new DOMException('Export cancelled', 'AbortError')); return; }
      const t = (performance.now() - t0) / 1000;
      if (t >= timeline.duration) { resolve(); return; }
      renderFrame(ctx, project, timeline, t);
      onProgress(0.05 + 0.95 * (t / timeline.duration), 'Recording (real time)');
      requestAnimationFrame(tick);
    };
    tick();
  });
  rec.stop(); await done; actx.close();
  const type = mime.split(';')[0] || 'video/webm';
  return { blob: new Blob(parts, { type }), ext: type.includes('mp4') ? 'mp4' : 'webm', mime: type };
}
