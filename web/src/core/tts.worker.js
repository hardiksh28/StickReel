// Runs Kokoro-82M (Apache-2.0) fully in the user's browser: no server, no cost per minute.
// WebGPU when available, WASM otherwise. Model (~90 MB q8) is cached by the browser after first load.
import { KokoroTTS } from 'kokoro-js';

let ttsPromise = null;

const open = (device) => KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
  dtype: device === 'webgpu' ? 'fp32' : 'q8',
  device,
  progress_callback: (p) => {
    if (p.status === 'progress') self.postMessage({ type: 'progress', file: p.file, progress: p.progress });
  },
});

async function hasWebGPU() {
  try { return !!(self.navigator?.gpu && await self.navigator.gpu.requestAdapter()); } catch { return false; }
}

// WebGPU is fast but often reported without a usable adapter (Linux, many Android phones,
// blocklisted GPUs). Probe first, and fall back to WASM, which works everywhere.
async function load() {
  if (!ttsPromise) {
    ttsPromise = (async () => {
      if (await hasWebGPU()) {
        try { const tts = await open('webgpu'); await tts.generate('Hi.', { voice: 'af_heart' }); return tts; }
        catch (e) { console.warn('[voice] WebGPU failed, using WASM:', e?.message || e); }
      }
      return open('wasm');
    })().catch((e) => { ttsPromise = null; throw e; });
  }
  return ttsPromise;
}

self.onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    if (type === 'load') {
      await load();
      self.postMessage({ id, type: 'ready' });
    } else if (type === 'speak') {
      const tts = await load();
      const out = await tts.generate(data.text, { voice: data.voice, speed: data.speed || 1 });
      const audio = out.audio; // Float32Array
      self.postMessage({ id, type: 'audio', audio, sampleRate: out.sampling_rate }, [audio.buffer]);
    }
  } catch (err) {
    self.postMessage({ id, type: 'error', error: String(err?.message || err) });
  }
};
