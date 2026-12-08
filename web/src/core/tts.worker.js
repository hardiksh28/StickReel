// Runs Kokoro-82M (Apache-2.0) fully in the user's browser: no server, no cost per minute.
// WebGPU when available, WASM otherwise. Model (~90 MB q8) is cached by the browser after first load.
import { KokoroTTS } from 'kokoro-js';

let ttsPromise = null;

async function load(device) {
  if (!ttsPromise) {
    ttsPromise = KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
      dtype: device === 'webgpu' ? 'fp32' : 'q8',
      device,
      progress_callback: (p) => {
        if (p.status === 'progress') self.postMessage({ type: 'progress', file: p.file, progress: p.progress });
      },
    }).catch((e) => { ttsPromise = null; throw e; });
  }
  return ttsPromise;
}

self.onmessage = async ({ data }) => {
  const { id, type } = data;
  try {
    if (type === 'load') {
      await load(data.device);
      self.postMessage({ id, type: 'ready' });
    } else if (type === 'speak') {
      const tts = await load(data.device);
      const out = await tts.generate(data.text, { voice: data.voice, speed: data.speed || 1 });
      const audio = out.audio; // Float32Array
      self.postMessage({ id, type: 'audio', audio, sampleRate: out.sampling_rate }, [audio.buffer]);
    }
  } catch (err) {
    self.postMessage({ id, type: 'error', error: String(err?.message || err) });
  }
};
