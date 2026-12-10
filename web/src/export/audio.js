// Mixes voice + procedural SFX + procedural background music into one AudioBuffer.
// Everything is synthesised — zero licensed assets, zero cost, no copyright strikes.

const SR = 48000;

function noiseBuffer(ctx, seconds) {
  const b = ctx.createBuffer(1, Math.ceil(SR * seconds), SR);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

const SFX = {
  pop(ctx, out, t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(220, t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.2);
  },
  whoosh(ctx, out, t) {
    const n = ctx.createBufferSource(); n.buffer = noiseBuffer(ctx, 0.6);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(3500, t + 0.35);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + 0.6);
  },
  ding(ctx, out, t) {
    [1318.5, 1975.5].forEach((fr, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = fr;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25 / (i + 1), t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      o.connect(g).connect(out); o.start(t); o.stop(t + 1);
    });
  },
  boing(ctx, out, t) {
    const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain();
    o.frequency.value = 220; l.frequency.value = 18; lg.gain.setValueAtTime(120, t); lg.gain.exponentialRampToValueAtTime(1, t + 0.5);
    l.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    o.connect(g).connect(out); o.start(t); l.start(t); o.stop(t + 0.6); l.stop(t + 0.6);
  },
  thud(ctx, out, t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(out); o.start(t); o.stop(t + 0.35);
  },
};

function tick(ctx, out, t) {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = 1800;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  o.connect(g).connect(out); o.start(t); o.stop(t + 0.06);
}

function music(ctx, out, duration, seedHue) {
  const bpm = 92, beat = 60 / bpm, bar = beat * 4;
  const root = 220 * Math.pow(2, ((seedHue % 7) - 3) / 12);
  const prog = [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]]; // I V vi IV
  const f = (semi) => root * Math.pow(2, semi / 12);
  const pad = ctx.createBiquadFilter(); pad.type = 'lowpass'; pad.frequency.value = 1200; pad.connect(out);
  const hatNoise = noiseBuffer(ctx, 0.05);
  for (let b = 0; b * bar < duration; b++) {
    const t0 = b * bar, chord = prog[b % 4];
    chord.forEach((semi) => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.value = f(semi - 12);
      g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(0.05, t0 + 0.4); g.gain.linearRampToValueAtTime(0.0001, t0 + bar);
      o.connect(g).connect(pad); o.start(t0); o.stop(t0 + bar + 0.05);
    });
    for (let i = 0; i < 8; i++) { // pluck arpeggio
      const t = t0 + i * beat / 2; if (t > duration) break;
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine';
      o.frequency.value = f(chord[i % 3] + (i >= 4 ? 12 : 0));
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.045, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
      o.connect(g).connect(pad); o.start(t); o.stop(t + 0.4);
    }
    for (let i = 0; i < 4; i++) { // soft kick + hat
      const t = t0 + i * beat; if (t > duration) break;
      if (i % 2 === 0) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.15); g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2); o.connect(g).connect(out); o.start(t); o.stop(t + 0.25); }
      const h = ctx.createBufferSource(); h.buffer = hatNoise; const hf = ctx.createBiquadFilter(); hf.type = 'highpass'; hf.frequency.value = 7000; const hg = ctx.createGain(); hg.gain.value = 0.03;
      h.connect(hf).connect(hg).connect(out); h.start(t + beat / 2);
    }
  }
}

/** @returns {Promise<AudioBuffer>} stereo 48 kHz master */
export async function mixAudio(project, timeline, hue = 0) {
  const duration = timeline.duration;
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * SR), SR);
  const master = ctx.createGain(); master.connect(ctx.destination);
  // Voice chain: low-cut rumble, gentle presence lift, then soft compression so every word is even and clear.
  const voiceBus = ctx.createGain(); voiceBus.gain.value = 1.1;
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 80; hp.Q.value = 0.7;
  const presence = ctx.createBiquadFilter(); presence.type = 'peaking'; presence.frequency.value = 3200; presence.Q.value = 0.9; presence.gain.value = 2.5;
  const air = ctx.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 9000; air.gain.value = 1.5;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -22; comp.knee.value = 8; comp.ratio.value = 3; comp.attack.value = 0.005; comp.release.value = 0.15;
  voiceBus.connect(hp).connect(presence).connect(air).connect(comp).connect(master);
  const sfxBus = ctx.createGain(); sfxBus.gain.value = 0.6; sfxBus.connect(master);
  const musicBus = ctx.createGain(); musicBus.connect(master);

  const hasVoice = timeline.scenes.some((s) => s.clip) || !!timeline.voiceover;
  if (timeline.voiceover) { // one continuous uploaded track, starting at 0
    const vo = timeline.voiceover;
    const b = ctx.createBuffer(1, vo.samples.length, vo.sampleRate);
    b.copyToChannel(vo.samples, 0);
    const src = ctx.createBufferSource(); src.buffer = b; src.connect(voiceBus); src.start(0);
  }
  const musicLevel = hasVoice ? 0.38 : 1.0; // music sits well under the voice
  musicBus.gain.setValueAtTime(musicLevel, 0);

  for (const seg of timeline.scenes) {
    if (timeline.voiceover && seg.speechEnd > seg.speechStart) { // duck music under each spoken line
      musicBus.gain.setTargetAtTime(musicLevel * 0.4, Math.max(0, seg.speechStart - 0.15), 0.1);
      musicBus.gain.setTargetAtTime(musicLevel, seg.speechEnd + 0.1, 0.35);
    }
    if (seg.clip) {
      const b = ctx.createBuffer(1, seg.clip.samples.length, seg.clip.sampleRate);
      b.copyToChannel(seg.clip.samples, 0);
      const src = ctx.createBufferSource(); src.buffer = b; src.connect(voiceBus); src.start(seg.speechStart);
      // duck music under speech
      musicBus.gain.setTargetAtTime(musicLevel * 0.4, Math.max(0, seg.speechStart - 0.15), 0.1);
      musicBus.gain.setTargetAtTime(musicLevel, seg.speechEnd + 0.1, 0.35);
    }
    if (seg.qReveal != null) { // countdown ticks, then a ding on the reveal
      for (let tt = Math.ceil(seg.qStart); tt < seg.qReveal - 0.05; tt += 1) tick(ctx, sfxBus, tt);
      SFX.ding(ctx, sfxBus, seg.qReveal);
    } else if (seg.qStart != null) SFX.pop(ctx, sfxBus, seg.qStart);
    if (seg.scene.sfx !== 'none' && SFX[seg.scene.sfx]) SFX[seg.scene.sfx](ctx, sfxBus, Math.max(0, seg.start + 0.05));
    else if (seg.index > 0) SFX.whoosh(ctx, sfxBus, seg.start); // soft whoosh on every cut
  }
  if (project.endCard) { // pop as the Follow button appears, ding on the tap
    const last = timeline.scenes[timeline.scenes.length - 1];
    SFX.pop(ctx, sfxBus, last.speechEnd + 0.35);
    SFX.ding(ctx, sfxBus, last.speechEnd + 0.35 + 0.8);
  }
  if (project.music) music(ctx, musicBus, duration, hue);

  // gentle fade out
  master.gain.setValueAtTime(1, Math.max(0, duration - 0.6));
  master.gain.linearRampToValueAtTime(0, duration);

  const buf = await ctx.startRendering();
  normalize(buf);
  return buf;
}

// Approximate social-media loudness (~-14 LUFS) with a peak ceiling of -1 dBFS.
function normalize(buf) {
  const chans = [...Array(buf.numberOfChannels)].map((_, i) => buf.getChannelData(i));
  let peak = 0, sum = 0, n = 0;
  for (const d of chans) for (let i = 0; i < d.length; i += 4) { const v = Math.abs(d[i]); if (v > peak) peak = v; sum += v * v; n++; }
  if (!peak) return;
  const rms = Math.sqrt(sum / n);
  const target = Math.pow(10, -15 / 20);
  let gain = Math.min(target / Math.max(rms, 1e-5), Math.pow(10, -1 / 20) / peak * 1.6);
  for (const d of chans) for (let i = 0; i < d.length; i++) {
    const v = d[i] * gain; // soft clip, hard ceiling at 0.98
    d[i] = Math.max(-0.98, Math.min(0.98, Math.tanh(v * 1.05) / Math.tanh(1.05)));
  }
}
