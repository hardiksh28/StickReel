// In-browser speech-to-text with word timestamps (Whisper base, multilingual, ~80 MB, cached).
// Used to line up scenes and captions with a voiceover the user uploads (e.g. from ElevenLabs).
import { pipeline } from '@huggingface/transformers';

const MODEL = 'onnx-community/whisper-base_timestamped';
let asrPromise = null;

async function hasWebGPU() {
  try { return !!(self.navigator?.gpu && await self.navigator.gpu.requestAdapter()); } catch { return false; }
}

function load() {
  if (!asrPromise) {
    const progress_callback = (p) => { if (p.status === 'progress') self.postMessage({ type: 'progress', progress: p.progress, file: p.file }); };
    asrPromise = (async () => {
      if (await hasWebGPU()) {
        try { return await pipeline('automatic-speech-recognition', MODEL, { device: 'webgpu', dtype: { encoder_model: 'fp32', decoder_model_merged: 'q4' }, progress_callback }); }
        catch (e) { console.warn('[transcribe] WebGPU failed, using WASM:', e?.message || e); }
      }
      return pipeline('automatic-speech-recognition', MODEL, { device: 'wasm', dtype: 'q8', progress_callback });
    })().catch((e) => { asrPromise = null; throw e; });
  }
  return asrPromise;
}

self.onmessage = async ({ data }) => {
  const { id, audio, language } = data;
  try {
    const asr = await load();
    self.postMessage({ type: 'status', message: 'Listening to your voiceover…' });
    const out = await asr(audio, {
      return_timestamps: 'word',
      chunk_length_s: 30,
      stride_length_s: 5,
      ...(language ? { language, task: 'transcribe' } : {}),
    });
    const words = (out.chunks || [])
      .map((c) => ({ word: String(c.text || '').trim(), start: c.timestamp?.[0], end: c.timestamp?.[1] }))
      .filter((w) => w.word && Number.isFinite(w.start));
    self.postMessage({ id, type: 'result', text: out.text || '', words });
  } catch (err) {
    self.postMessage({ id, type: 'error', error: String(err?.message || err) });
  }
};
