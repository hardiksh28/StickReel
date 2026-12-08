import '@fontsource/kalam/700.css';
import './styles.css';
import { normalizeProject, normalizeScene, POSES, EXPRESSIONS, PROPS, CAMERAS, SFX, LENGTHS, uid } from './core/schema.js';
import { generateScript, regenerateScene } from './core/scriptgen.js';
import { VOICES, speak, onVoiceProgress } from './core/tts.js';
import { buildTimeline, estimateTimeline } from './core/timeline.js';
import { renderFrame, layoutFor, ensureFonts } from './render/scene.js';
import { THEME_DEFS, topicHue } from './render/themes.js';
import { mixAudio } from './export/audio.js';
import { exportVideo } from './export/exporter.js';
import { saveProject, listProjects, deleteProject } from './store/db.js';

// ---------- tiny DOM helper ----------
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
}
const $ = (s) => document.querySelector(s);
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const label = (s) => s.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

// ---------- state ----------
const state = {
  step: 'idea',
  draft: normalizeProject({ topic: '', theme: 'chalkboard', length: 30, language: 'en', voice: 'af_heart' }),
  project: null,
  timeline: null,      // voiced timeline (null = stale)
  audio: null,
  busy: null,
  notice: null,
  projects: [],
};

const toast = (msg, kind = 'info') => {
  const t = h('div', { class: `toast ${kind}` }, msg);
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 5000);
};

function invalidate() { state.timeline = null; state.audio = null; stopPlayback(); }
async function persist() { if (state.project) { await saveProject(state.project); refreshLibrary(); } }

// ---------- library ----------
async function refreshLibrary() {
  state.projects = await listProjects().catch(() => []);
  const list = $('#library');
  list.replaceChildren(
    ...(state.projects.length ? state.projects.map((p) => h('div', { class: `lib-item ${state.project?.id === p.id ? 'active' : ''}` },
      h('button', { class: 'lib-open', onclick: () => { state.project = normalizeProject(p); invalidate(); go('script'); } },
        h('span', { class: `dot ${p.theme}` }), h('span', { class: 'lib-title' }, p.title)),
      h('button', { class: 'icon-btn', title: 'Delete', onclick: async () => { if (confirm(`Delete "${p.title}"?`)) { await deleteProject(p.id); if (state.project?.id === p.id) { state.project = null; go('idea'); } refreshLibrary(); } } }, '×'),
    )) : [h('p', { class: 'muted small' }, 'Your videos are saved here, on this device.')]),
  );
}

// ---------- navigation ----------
function go(step) { state.step = step; render(); window.scrollTo({ top: 0 }); }

function render() {
  stopPlayback();
  document.querySelectorAll('.step').forEach((el) => el.classList.toggle('on', el.dataset.step === state.step));
  document.querySelectorAll('.step').forEach((el) => { el.disabled = el.dataset.step !== 'idea' && !state.project; });
  const main = $('#main');
  main.replaceChildren(state.step === 'idea' ? ideaView() : state.step === 'script' ? scriptView() : previewView());
  refreshLibrary();
}

// ---------- Step 1: Idea ----------
function themeThumb(themeKey) {
  const proj = normalizeProject({ ...state.draft, theme: themeKey, captions: true, watermark: false, scenes: [{ narration: 'Here is the big idea!', onScreenText: THEME_DEFS[themeKey].label, characters: [{ pose: 'present', expression: 'happy' }], prop: 'lightbulb' }] });
  const L = layoutFor(proj);
  const c = h('canvas', { width: L.W, height: L.H, class: 'thumb-canvas' });
  const tl = estimateTimeline(proj);
  requestAnimationFrame(() => renderFrame(c.getContext('2d'), proj, tl, 1.2));
  return c;
}

function ideaView() {
  const d = state.draft;
  const set = (k, v) => { state.draft = { ...state.draft, [k]: v }; };
  const chip = (k, v, text) => h('button', { class: `chip ${d[k] === v ? 'on' : ''}`, onclick: () => { set(k, v); render(); } }, text);
  const topic = h('textarea', { id: 'topic', rows: 3, maxlength: 200, placeholder: 'e.g. How compound interest makes you rich', value: d.topic, oninput: (e) => set('topic', e.target.value) });

  return h('section', { class: 'panel' },
    h('h1', {}, 'What should your stickman explain?'),
    h('p', { class: 'muted' }, 'One line is enough. We write the script, voice it, animate it and give you an MP4.'),
    topic,
    h('div', { class: 'examples' }, ...['Why the sky is blue', 'How UPI works', 'The 50/30/20 budget rule', 'Why we procrastinate'].map((x) =>
      h('button', { class: 'chip ghost', onclick: () => { set('topic', x); topic.value = x; } }, x))),

    h('h3', {}, 'Style'),
    h('div', { class: 'themes' }, ...Object.entries(THEME_DEFS).map(([key, t]) =>
      h('button', { class: `theme-card ${d.theme === key ? 'on' : ''}`, onclick: () => { set('theme', key); render(); } },
        themeThumb(key), h('strong', {}, t.label), h('span', { class: 'small muted' }, t.blurb)))),

    h('div', { class: 'grid2' },
      h('div', {}, h('h3', {}, 'Length'), h('div', { class: 'chips' }, ...LENGTHS.map((n) => chip('length', n, `${n}s`)))),
      h('div', {}, h('h3', {}, 'Format'), h('div', { class: 'chips' }, chip('aspect', '9:16', '9:16 Reels/Shorts'), chip('aspect', '16:9', '16:9 YouTube'), chip('aspect', '1:1', '1:1 Feed'))),
      h('div', {}, h('h3', {}, 'Language'), h('div', { class: 'chips' }, chip('language', 'en', 'English'), chip('language', 'hi', 'हिन्दी'))),
      h('div', {}, h('h3', {}, 'Voice'),
        h('div', { class: 'row' },
          h('select', { onchange: (e) => set('voice', e.target.value) }, ...VOICES.map((v) => h('option', { value: v.id, selected: d.voice === v.id }, v.label))),
          h('button', { class: 'btn ghost', onclick: previewVoice }, '▶ Hear'))),
    ),
    d.language === 'hi' ? h('p', { class: 'note' }, 'Hindi: script, captions and on-screen text are Hindi. The free in-browser voice is English-only today — pick "No voice", or add a Hindi TTS provider (see docs/FREE_STACK.md).') : null,
    h('div', { class: 'row toggles' },
      h('label', {}, h('input', { type: 'checkbox', checked: d.music, onchange: (e) => set('music', e.target.checked) }), ' Background music'),
      h('label', {}, h('input', { type: 'checkbox', checked: d.captions, onchange: (e) => set('captions', e.target.checked) }), ' Word-timed captions'),
      h('label', {}, h('input', { type: 'checkbox', checked: d.watermark, onchange: (e) => set('watermark', e.target.checked) }), ' Watermark'),
    ),
    h('div', { class: 'actions' },
      h('button', { class: 'btn primary big', disabled: !!state.busy, onclick: onGenerate }, state.busy ? state.busy : '✨ Write my script'),
      h('button', { class: 'btn ghost', onclick: () => { state.project = normalizeProject({ ...state.draft, title: state.draft.topic || 'Blank video', scenes: [{ narration: 'Start typing your first line here.' }] }); invalidate(); persist(); go('script'); } }, 'Start blank'),
    ),
  );
}

async function previewVoice() {
  const v = state.draft.voice;
  if (v === 'none') return toast('No voice selected.');
  toast('Loading the free voice model (first time ≈ 90 MB, then cached)…');
  try {
    const clip = await speak('Hi! I am your stickman narrator. Let\'s make something great.', v);
    const ac = new AudioContext();
    const b = ac.createBuffer(1, clip.samples.length, clip.sampleRate); b.copyToChannel(clip.samples, 0);
    const s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start();
  } catch (e) { toast(`Voice failed: ${e.message}`, 'error'); }
}

async function onGenerate() {
  const topic = state.draft.topic.trim();
  if (topic.length < 3) { toast('Type a topic first.', 'error'); $('#topic')?.focus(); return; }
  state.busy = 'Writing script…'; render();
  const res = await generateScript({ ...state.draft, topic });
  state.busy = null;
  state.project = res.project;
  if (res.warning) toast(res.warning, 'warn'); else toast(`Script ready (${res.provider || 'AI'})`, 'ok');
  invalidate(); await persist(); go('script');
}

// ---------- Step 2: Script ----------
function select(value, options, onchange) {
  return h('select', { onchange: (e) => onchange(e.target.value) }, ...options.map((o) => h('option', { value: o, selected: o === value }, label(o))));
}

function scriptView() {
  const p = state.project;
  const update = (i, patch) => { p.scenes[i] = normalizeScene({ ...p.scenes[i], ...patch }, i); invalidate(); persist(); };
  const updateChar = (i, k, patch) => { const chars = p.scenes[i].characters.map((c, j) => (j === k ? { ...c, ...patch } : c)); update(i, { characters: chars }); };
  const est = estimateTimeline(p).duration;

  const sceneCard = (s, i) => {
    const note = h('input', { placeholder: 'e.g. make it funnier, add a phone', class: 'grow' });
    return h('article', { class: 'scene' },
      h('header', {},
        h('span', { class: 'badge' }, i === 0 ? 'Hook' : i === p.scenes.length - 1 ? 'Payoff' : `Scene ${i + 1}`),
        h('div', { class: 'row tight' },
          h('button', { class: 'icon-btn', title: 'Move up', disabled: i === 0, onclick: () => { [p.scenes[i - 1], p.scenes[i]] = [p.scenes[i], p.scenes[i - 1]]; invalidate(); persist(); render(); } }, '↑'),
          h('button', { class: 'icon-btn', title: 'Move down', disabled: i === p.scenes.length - 1, onclick: () => { [p.scenes[i + 1], p.scenes[i]] = [p.scenes[i], p.scenes[i + 1]]; invalidate(); persist(); render(); } }, '↓'),
          h('button', { class: 'icon-btn', title: 'Duplicate', onclick: () => { p.scenes.splice(i + 1, 0, normalizeScene({ ...s, id: uid('sc') }, i + 1)); invalidate(); persist(); render(); } }, '⧉'),
          h('button', { class: 'icon-btn', title: 'Delete', disabled: p.scenes.length < 2, onclick: () => { p.scenes.splice(i, 1); invalidate(); persist(); render(); } }, '×'))),
      h('textarea', { rows: 2, value: s.narration, oninput: (e) => update(i, { narration: e.target.value }) }),
      h('div', { class: 'grid-fields' },
        h('label', {}, 'On-screen text', h('input', { value: s.onScreenText, maxlength: 40, oninput: (e) => update(i, { onScreenText: e.target.value }) })),
        h('label', {}, 'Prop', select(s.prop, PROPS, (v) => update(i, { prop: v }))),
        h('label', {}, 'Camera', select(s.camera, CAMERAS, (v) => update(i, { camera: v }))),
        h('label', {}, 'Sound', select(s.sfx, SFX, (v) => update(i, { sfx: v }))),
        ...s.characters.flatMap((c, k) => [
          h('label', {}, `${k === 0 ? 'Narrator' : 'Friend'} pose`, select(c.pose, POSES, (v) => updateChar(i, k, { pose: v }))),
          h('label', {}, 'Face', select(c.expression, EXPRESSIONS, (v) => updateChar(i, k, { expression: v }))),
        ]),
      ),
      h('div', { class: 'row' },
        s.characters.length < 2
          ? h('button', { class: 'btn ghost small', onclick: () => update(i, { characters: [{ ...s.characters[0], side: 'left' }, { pose: 'idle', expression: 'neutral', side: 'right' }] }) }, '+ Add a second stickman')
          : h('button', { class: 'btn ghost small', onclick: () => update(i, { characters: [{ ...s.characters[0], side: 'center' }] }) }, '− Remove second stickman'),
        note,
        h('button', { class: 'btn small', onclick: async (e) => {
          e.target.disabled = true; e.target.textContent = 'Rewriting…';
          try { p.scenes[i] = await regenerateScene(p, i, note.value || 'make it better'); invalidate(); persist(); render(); toast('Scene rewritten', 'ok'); }
          catch (err) { toast(`AI rewrite unavailable: ${err.message}`, 'error'); e.target.disabled = false; e.target.textContent = '↻ Redo scene'; }
        } }, '↻ Redo scene')),
    );
  };

  return h('section', { class: 'panel' },
    h('div', { class: 'row spread' },
      h('div', {},
        h('input', { class: 'title-input', value: p.title, oninput: (e) => { p.title = e.target.value.slice(0, 80); persist(); } }),
        h('p', { class: 'muted small' }, `${p.scenes.length} scenes · about ${Math.round(est)}s · ${THEME_DEFS[p.theme].label} · ${p.aspect}`)),
      h('button', { class: 'btn primary', onclick: () => go('preview') }, 'Preview video →')),
    ...p.scenes.map(sceneCard),
    h('button', { class: 'btn ghost wide', onclick: () => { p.scenes.push(normalizeScene({ narration: 'New line…' }, p.scenes.length)); invalidate(); persist(); render(); } }, '+ Add scene'),
    h('div', { class: 'actions' }, h('button', { class: 'btn primary big', onclick: () => go('preview') }, 'Preview video →')),
  );
}

// ---------- Step 3: Preview & export ----------
let raf = 0, audioSrc = null, audioCtx = null;
function stopPlayback() {
  cancelAnimationFrame(raf); raf = 0;
  try { audioSrc?.stop(); } catch { /* already stopped */ }
  audioSrc = null;
}

async function ensureVoicedTimeline(progressEl) {
  if (state.timeline) return state.timeline;
  const unsub = onVoiceProgress((d) => { if (progressEl) progressEl.textContent = `Downloading voice model… ${Math.round(d.progress || 0)}%`; });
  try {
    state.timeline = await buildTimeline(state.project, { onProgress: (f, msg) => { if (progressEl) progressEl.textContent = msg; } });
  } finally { unsub(); }
  return state.timeline;
}

function previewView() {
  const p = state.project;
  const L = layoutFor(p);
  const canvas = h('canvas', { width: L.W, height: L.H, class: `player ${L.vertical ? 'vertical' : ''}` });
  const ctx = canvas.getContext('2d');
  let timeline = state.timeline || estimateTimeline(p);
  let t = 0, playing = false;
  const status = h('span', { class: 'muted small' }, state.timeline ? 'Voice ready' : 'Silent draft preview — press Play to add voice');
  const scrub = h('input', { type: 'range', min: 0, max: timeline.duration, step: 0.01, value: 0, class: 'grow' });
  const clock = h('span', { class: 'mono small' }, `0:00 / ${fmt(timeline.duration)}`);
  const playBtn = h('button', { class: 'btn primary' }, '▶ Play');

  const draw = () => { renderFrame(ctx, p, timeline, t); scrub.value = t; clock.textContent = `${fmt(t)} / ${fmt(timeline.duration)}`; };
  t = Math.min(1, timeline.duration / 2); // poster frame shows the hook
  ensureFonts().then(draw);

  scrub.oninput = () => { t = +scrub.value; if (playing) startAudio(); draw(); };

  const startAudio = () => {
    try { audioSrc?.stop(); } catch { /* noop */ }
    if (!state.audio) return;
    audioCtx ||= new AudioContext();
    audioSrc = audioCtx.createBufferSource(); audioSrc.buffer = state.audio; audioSrc.connect(audioCtx.destination);
    audioSrc.start(0, t);
  };

  playBtn.onclick = async () => {
    if (playing) { playing = false; stopPlayback(); playBtn.textContent = '▶ Play'; return; }
    playBtn.disabled = true;
    try {
      timeline = await ensureVoicedTimeline(status);
      if (!state.audio) { status.textContent = 'Mixing audio…'; state.audio = await mixAudio(p, timeline, topicHue(p.topic || p.title)); }
      status.textContent = timeline.scenes.some((s) => s.clip) ? 'Voice ready' : 'No voice (captions + music)';
      scrub.max = timeline.duration;
    } catch (e) { toast(`Voice unavailable, previewing silent: ${e.message}`, 'warn'); }
    playBtn.disabled = false;
    if (t >= timeline.duration - 0.05) t = 0;
    playing = true; playBtn.textContent = '❚❚ Pause';
    startAudio();
    let last = performance.now();
    const loop = (now) => {
      t += (now - last) / 1000; last = now;
      if (t >= timeline.duration) { t = timeline.duration; draw(); playing = false; playBtn.textContent = '▶ Play'; stopPlayback(); return; }
      draw(); raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  };

  const strip = h('div', { class: 'strip' }, ...timeline.scenes.map((seg) => {
    const c = h('canvas', { width: L.W, height: L.H, class: 'strip-thumb', title: seg.scene.narration });
    requestAnimationFrame(() => renderFrame(c.getContext('2d'), p, timeline, Math.min(seg.end - 0.05, seg.start + 0.9)));
    return h('button', { class: 'strip-item', onclick: () => { t = Math.min(seg.end - 0.05, seg.start + 0.8); if (playing) startAudio(); draw(); } }, c, h('span', { class: 'small' }, `${seg.index + 1}`));
  }));

  // export
  const bar = h('div', { class: 'progress' }, h('div', { class: 'fill' }));
  const exportStatus = h('p', { class: 'small muted' }, 'Renders on your device — free, private, no queue.');
  const out = h('div', { class: 'export-out' });
  let abort = null;
  const exportBtn = h('button', { class: 'btn primary big', onclick: async () => {
    if (abort) { abort.abort(); return; }
    abort = new AbortController();
    exportBtn.textContent = 'Cancel'; out.replaceChildren();
    stopPlayback(); playing = false; playBtn.textContent = '▶ Play';
    try {
      const tl = await ensureVoicedTimeline(exportStatus);
      const started = performance.now();
      const res = await exportVideo(p, tl, { signal: abort.signal, onProgress: (f, msg) => { bar.firstChild.style.width = `${Math.round(f * 100)}%`; exportStatus.textContent = msg; } });
      const url = URL.createObjectURL(res.blob);
      const name = `${(p.title || 'stickreel').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() || 'stickreel'}.${res.ext}`;
      exportStatus.textContent = `Done in ${((performance.now() - started) / 1000).toFixed(1)}s · ${(res.blob.size / 1048576).toFixed(1)} MB · ${res.ext.toUpperCase()}`;
      window.__lastExport = res; // used by automated tests
      const video = h('video', { src: url, controls: true, class: `result ${L.vertical ? 'vertical' : ''}` });
      const shareBtn = navigator.canShare?.({ files: [new File([res.blob], name, { type: res.mime })] })
        ? h('button', { class: 'btn', onclick: () => navigator.share({ files: [new File([res.blob], name, { type: res.mime })], title: p.title }).catch(() => {}) }, 'Share…') : null;
      out.replaceChildren(video, h('div', { class: 'row' }, h('a', { class: 'btn primary', href: url, download: name }, `⬇ Download ${res.ext.toUpperCase()}`), shareBtn));
      toast('Your video is ready!', 'ok');
    } catch (e) {
      if (e.name === 'AbortError') exportStatus.textContent = 'Cancelled.';
      else { console.error(e); exportStatus.textContent = `Export failed: ${e.message}`; toast(`Export failed: ${e.message}`, 'error'); }
    } finally { abort = null; exportBtn.textContent = '🎬 Export video'; }
  } }, '🎬 Export video');

  return h('section', { class: 'panel preview' },
    h('div', { class: 'row spread' },
      h('button', { class: 'btn ghost', onclick: () => go('script') }, '← Edit script'),
      h('strong', {}, p.title)),
    h('div', { class: 'preview-grid' },
      h('div', { class: 'stage' }, canvas,
        h('div', { class: 'row controls' }, playBtn, scrub, clock), status),
      h('aside', { class: 'side' },
        h('h3', {}, 'Scenes'), strip,
        h('h3', {}, 'Export'), exportBtn, bar, exportStatus, out)),
  );
}

// ---------- boot ----------
document.querySelectorAll('.step').forEach((el) => el.addEventListener('click', () => { if (!el.disabled) go(el.dataset.step); }));
const params = new URLSearchParams(location.search);
if (params.get('topic')) state.draft.topic = params.get('topic').slice(0, 200);
window.__stickreel = { state, go, render }; // handy for debugging & tests
render();
