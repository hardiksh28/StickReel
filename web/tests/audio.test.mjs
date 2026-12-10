// Unit tests for voice post-processing: splitting a one-take recording and trimming silence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitAtPauses, trimSilence } from '../src/core/tts.js';

const SR = 24000;
function speechWithGaps(segments, gap = 0.7, lead = 0.3) {
  const parts = [new Float32Array(Math.round(lead * SR))];
  segments.forEach((sec, k) => {
    const n = Math.round(sec * SR), a = new Float32Array(n);
    // speech-like: a tone with syllable bumps and short 0.12 s breaths every 0.9 s
    for (let i = 0; i < n; i++) { const t = i / SR; a[i] = (t % 0.9 < 0.78 ? 1 : 0) * 0.4 * Math.sin(2 * Math.PI * 180 * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * t)); }
    parts.push(a);
    if (k < segments.length - 1) parts.push(new Float32Array(Math.round(gap * SR)));
  });
  parts.push(new Float32Array(Math.round(0.3 * SR)));
  const total = parts.reduce((s, p) => s + p.length, 0), out = new Float32Array(total);
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return { samples: out, sampleRate: SR };
}

test('splits a one-take recording at the scene pauses, not at short breaths', () => {
  const texts = ['Why is the sky blue at all?', 'Sunlight contains every colour of the rainbow.', 'Air scatters blue light the most, so we see blue.'];
  const rec = speechWithGaps([2.0, 3.0, 3.4]);
  const pieces = splitAtPauses(rec, texts);
  assert.ok(pieces, 'should split');
  assert.equal(pieces.length, 3);
  const durs = pieces.map((p) => p.samples.length / SR);
  // each piece ≈ its speech + half the gaps around it
  assert.ok(Math.abs(durs[0] - (0.3 + 2.0 + 0.35)) < 0.25, `piece 1 ${durs[0]}`);
  assert.ok(Math.abs(durs[1] - (0.35 + 3.0 + 0.35)) < 0.25, `piece 2 ${durs[1]}`);
});

test('refuses to split when there are no real pauses (caller falls back to per-scene)', () => {
  const rec = speechWithGaps([6.0]);
  assert.equal(splitAtPauses(rec, ['one two three', 'four five six']), null);
});

test('trimSilence removes leading/trailing silence and keeps the speech', () => {
  const rec = speechWithGaps([1.0], 0, 0.8);
  const out = trimSilence(rec);
  const dur = out.samples.length / SR;
  assert.ok(dur < 1.3 && dur > 0.95, `trimmed duration ${dur}`);
  assert.ok(Math.abs(out.samples[0]) < 1e-3, 'fades in from silence');
});

test('lenient split cuts at the quietest spot when pauses are too short to trust', () => {
  const sr = 8000; const seg = (s, amp) => Float32Array.from({ length: Math.round(s * sr) }, (_, i) => amp * Math.sin(i / 3));
  const parts = [seg(2, 0.5), seg(0.08, 0), seg(2, 0.5)];
  const samples = new Float32Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { samples.set(p, o); o += p.length; }
  assert.equal(splitAtPauses({ samples, sampleRate: sr }, ['aaaa bbbb', 'cccc dddd']), null);
  const cut = splitAtPauses({ samples, sampleRate: sr }, ['aaaa bbbb', 'cccc dddd'], { lenient: true });
  assert.equal(cut.length, 2);
  assert.ok(Math.abs(cut[0].samples.length / sr - 2.04) < 0.06);
});
