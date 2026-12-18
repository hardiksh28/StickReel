import '@fontsource/kalam/700.css';
import { track } from './core/track.js';
import { addImage, ensureImages } from './core/images.js';
import { searchVisuals, applyVisual, autoVisuals, creditsFor } from './core/visuals.js';
import { getImageEntry, resolveStyle } from './render/images.js';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import './styles/base.css';
import './styles/app.css';
import {
  normalizeProject, normalizeScene, POSES, EXPRESSIONS, PROPS, CAMERAS, SFX, SETS, LENGTHS, ACCESSORIES, FORMATS, uid,
} from './core/schema.js';
import { generateScript, regenerateScene } from './core/scriptgen.js';
import { VOICES, speak, onVoiceProgress, serverHealth, voiceName, loadVoiceModel, partnerVoice, releaseVoiceModel } from './core/tts.js';
import { buildTimeline, estimateTimeline } from './core/timeline.js';
import { toSRT } from './core/captions.js';
import { renderFrame, layoutFor, ensureFonts } from './render/scene.js';
import { THEME_DEFS, topicHue } from './render/themes.js';
import { mixAudio } from './export/audio.js';
import { exportVideo } from './export/exporter.js';
import { saveProject, listProjects, deleteProject, getAudio, saveAudio } from './store/db.js';
import { projectFromVoiceover, MAX_VOICEOVER_SECONDS, directOffline } from './core/voiceover.js';
import { shareUrl } from './core/share.js';
import { h, $, toast, fmtTime, titleCase, download, slug, debounce, autoGrow } from './ui/dom.js';
import { thumbCanvas, paintThumb } from './ui/thumb.js';
import { passActive, passInfo, refreshPass, formatExpiry } from './core/pass.js';

// Free exports always carry the "Made with StickReel" badge; a Week Pass makes it optional (off by default).
const withPass = (p) => ({ ...p, watermark: passActive() ? !!p.watermarkWithPass : true });
function watermarkToggle(target, onChange) {
  if (!passActive()) {
    return h('p', { class: 'tiny pass-hint' }, 'Free exports show a "Made with StickReel" badge in the corner. ', h('a', { href: '/pricing.html' }, 'Remove it for $1 a week'), '.');
  }
  return toggle('Keep the "made with StickReel" tag', !!target.watermarkWithPass, (v) => { target.watermarkWithPass = v; onChange(); });
}

// ---------------------------------------------------------------- state
const PREFS_KEY = 'stickreel:prefs';
const loadPrefs = () => { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch { return {}; } };
const savePrefs = (d) => {
  const { theme, length, language, aspect, voice, voice2, voiceSpeed, music, captions, watermarkWithPass, progress, endCard, cast, format, captionPosition, captionSize, storySource, storyText } = d;
  try { localStorage.setItem(PREFS_KEY, JSON.stringify({ theme, length, language, aspect, voice, voice2, voiceSpeed, music, captions, watermarkWithPass, progress, endCard, cast, format, captionPosition, captionSize, storySource, storyText })); } catch { /* private mode */ }
};

const state = {
  step: 'idea',
  draft: normalizeProject({ ...loadPrefs(), topic: '' }),
  project: null,
  timeline: null, // voiced timeline; null = stale
  audio: null,
  busy: false,
  libraryOpen: false,
};
let health = {}; // which optional server features exist (online voice)
// Grouped, named voices. Hindi puts the online voices (which speak Hindi) first.
function voiceOptions(current, language = 'en') {
  const englishOnly = language === 'hi';
  const opt = (v) => {
    const offline = v.online && health.tts === false;
    const wrongLang = englishOnly && v.group === 'device';
    return h('option', { value: v.id, selected: current === v.id, disabled: offline || wrongLang },
      offline ? `${v.label} (not set up)` : wrongLang ? `${v.label} (English only)` : v.label);
  };
  const online = h('optgroup', { label: language === 'hi' ? 'Online voices: speak Hindi and English' : 'Online voices: best quality, also speak Hindi' }, ...VOICES.filter((v) => v.group === 'online').map(opt));
  const device = h('optgroup', { label: 'On-device voices: English, private, free' }, ...VOICES.filter((v) => v.group === 'device').map(opt));
  const none = VOICES.filter((v) => v.group === 'none').map(opt);
  return language === 'hi' ? [online, device, ...none] : [device, online, ...none];
}
/** "Second voice" picker for dialogue: Auto picks a contrasting voice from the same family. */
function voice2Select(p, onchange) {
  const auto = voiceName(partnerVoice(p.voice));
  const opts = voiceOptions(p.voice2 || '', p.language);
  return h('div', { class: 'field' }, h('span', { class: 'label' }, 'Second character’s voice'),
    h('select', { 'aria-label': 'Second character’s voice', onchange: (e) => onchange(e.target.value || null) },
      h('option', { value: '', selected: !p.voice2 }, `Auto: ${auto}`), ...opts.filter((o) => o.tagName === 'OPTGROUP')));
}
// Phones (iOS Safari above all) have little memory for video encoding: they get 720p by default.
const IS_PHONE = /iPhone|iPod|Android.*Mobile/i.test(navigator.userAgent) || (/iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 900);
const EXPORT_FLAG = 'stickreel.exporting';
// If the tab died mid-export last time (phones kill tabs that run out of memory), say so and steer to 720p.
let crashedExport = null;
try { crashedExport = JSON.parse(sessionStorage.getItem(EXPORT_FLAG) || 'null'); sessionStorage.removeItem(EXPORT_FLAG); } catch { /* private mode */ }
window.__stickreel = { state, go: (s) => go(s) }; // debugging & automated tests

function invalidate() { state.timeline = null; state.audio = null; }

const markSaved = (text) => { const el = $('#save-state'); if (el) el.textContent = text; };
const persistNow = async () => {
  if (!state.project) return;
  try { await saveProject(state.project); markSaved('Saved on this device'); }
  catch (e) { markSaved('Not saved'); toast(`Couldn't save: ${e.message}`, 'error'); }
};
const persist = debounce(() => persistNow(), 400);
const touch = () => { markSaved('Saving…'); invalidate(); persist(); };

// ---------------------------------------------------------------- shell
function go(step) {
  if (step !== 'idea' && !state.project) step = 'idea';
  state.step = step;
  render();
  window.scrollTo({ top: 0 });
  const url = new URL(location.href);
  url.searchParams.delete('topic');
  history.replaceState(null, '', url);
}

let teardown = () => {};
function render() {
  teardown(); teardown = () => {};
  document.querySelectorAll('[data-step]').forEach((el) => {
    el.setAttribute('aria-current', el.dataset.step === state.step ? 'step' : 'false');
    el.disabled = el.dataset.step !== 'idea' && !state.project;
  });
  const title = $('#project-title');
  title.hidden = !state.project;
  if (state.project && document.activeElement !== title) title.value = state.project.title;
  markSaved(state.project ? 'Saved on this device' : '');
  const main = $('#main');
  main.replaceChildren(state.step === 'idea' ? ideaView() : state.step === 'script' ? scriptView() : previewView());
  if (state.project) ensureImages(state.project).then((n) => { if (n && state.step !== 'idea') render(); });
  main.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- library drawer
async function openLibrary() {
  state.libraryOpen = true;
  const drawer = $('#library');
  drawer.hidden = false;
  requestAnimationFrame(() => drawer.classList.add('open'));
  await renderLibrary();
  $('#library-close').focus();
}
function closeLibrary() {
  const drawer = $('#library');
  drawer.classList.remove('open');
  state.libraryOpen = false;
  setTimeout(() => { if (!state.libraryOpen) drawer.hidden = true; }, 200);
}
async function renderLibrary() {
  const list = $('#library-list');
  const projects = await listProjects().catch(() => []);
  if (!projects.length) {
    list.replaceChildren(h('p', { class: 'empty' }, 'No videos yet. Type a topic on the Idea step to make your first one.'));
    return;
  }
  list.replaceChildren(...projects.map((p) => {
    const np = normalizeProject(p);
    return h('article', { class: `lib-card ${state.project?.id === p.id ? 'current' : ''}` },
      h('button', { class: 'lib-open', onclick: () => { state.project = np; invalidate(); closeLibrary(); go('script'); } },
        thumbCanvas({ ...np, progress: false, watermark: false }, { width: 72 }),
        h('span', { class: 'lib-meta' },
          h('strong', {}, p.title),
          h('span', { class: 'tiny muted' }, `${p.scenes.length} scenes, ${THEME_DEFS[np.theme].label}, ${new Date(p.updatedAt).toLocaleDateString()}`))),
      h('div', { class: 'lib-actions' },
        h('button', { class: 'btn quiet sm', onclick: async () => {
          const copy = normalizeProject({ ...np, id: uid('pr'), title: `${np.title} (copy)`, createdAt: Date.now() });
          if (np.voiceover) { const blob = await getAudio(np.voiceover.id); const vid = uid('vo'); if (blob) await saveAudio(vid, blob); copy.voiceover = { ...np.voiceover, id: vid }; }
          await saveProject(copy); toast('Duplicated', 'ok'); renderLibrary();
        } }, 'Duplicate'),
        h('button', { class: 'btn quiet sm', onclick: () => download(new Blob([JSON.stringify(np, null, 2)], { type: 'application/json' }), `${slug(np.title)}.stickreel.json`) }, 'Export'),
        h('button', { class: 'btn quiet sm danger', onclick: async () => {
          if (!confirm(`Delete "${p.title}"? This can't be undone.`)) return;
          await deleteProject(p.id);
          if (state.project?.id === p.id) { state.project = null; go('idea'); }
          renderLibrary();
        } }, 'Delete')),
    );
  }));
}
async function importProject(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.scenes)) throw new Error('This file has no scenes.');
    const p = normalizeProject({ ...data, id: uid('pr') });
    await saveProject(p);
    state.project = p; invalidate(); closeLibrary(); go('script');
    toast(`Imported "${p.title}"`, 'ok');
  } catch (e) { toast(`Couldn't import that file. ${e.message}`, 'error'); }
}

// ---------------------------------------------------------------- Step 1: idea
function chipGroup(label, value, options, onPick) {
  return h('div', { class: 'field', role: 'group', 'aria-label': label },
    h('span', { class: 'label' }, label),
    h('div', { class: 'chips' }, ...options.map(([v, text, hint]) =>
      h('button', { class: 'chip', 'aria-pressed': String(value === v), title: hint || null, onclick: () => onPick(v) }, text))));
}

function castEditor(target, onChange) {
  const names = ['Narrator', 'Friend'];
  return h('div', { class: 'cast' }, ...target.cast.map((c, i) => {
    const preview = thumbCanvas(previewCharProject(target, i), { width: 96 });
    const refresh = () => paintThumb(preview, previewCharProject(target, i));
    return h('div', { class: 'cast-card' },
      preview,
      h('div', { class: 'cast-fields' },
        h('strong', {}, names[i]),
        h('label', { class: 'inline' }, 'Ink',
          h('input', { type: 'color', value: c.color || defaultInk(target, i), oninput: (e) => { target.cast[i] = { ...target.cast[i], color: e.target.value }; refresh(); onChange(); } }),
          h('button', { class: 'btn quiet sm', onclick: () => { target.cast[i] = { ...target.cast[i], color: null }; refresh(); onChange(); render(); } }, 'Reset')),
        h('label', { class: 'inline' }, 'Wears',
          h('select', { onchange: (e) => { target.cast[i] = { ...target.cast[i], accessory: e.target.value }; refresh(); onChange(); } },
            ...ACCESSORIES.map((a) => h('option', { value: a, selected: a === c.accessory }, a === 'none' ? 'Nothing' : titleCase(a)))))));
  }));
}
function defaultInk(p, i) { const t = THEME_DEFS[p.theme]; return i === 0 ? t.ink : hslToHex(t.secondInk(topicHue(p.topic || p.title))); }
function hslToHex(hsl) {
  if (hsl.startsWith('#')) return hsl;
  const m = hsl.match(/hsl\((\d+)\s+(\d+)%\s+(\d+)%/); if (!m) return '#000000';
  const [hh, ss, ll] = [+m[1], +m[2] / 100, +m[3] / 100];
  const k = (n) => (n + hh / 30) % 12, a = ss * Math.min(ll, 1 - ll);
  const f = (n) => Math.round(255 * (ll - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))).toString(16).padStart(2, '0');
  return `#${f(0)}${f(8)}${f(4)}`;
}
function previewCharProject(p, i) {
  return normalizeProject({ ...p, aspect: '1:1', captions: false, watermark: false, progress: false,
    cast: i === 0 ? [p.cast[0], p.cast[1]] : [p.cast[1], p.cast[0]],
    scenes: [{ narration: 'hi', characters: [{ pose: i === 0 ? 'wave' : 'thumbsup', expression: 'happy', side: 'center' }] }] });
}

function ideaView() {
  const d = state.draft;
  const set = (patch, rerender = true) => { state.draft = normalizeProject({ ...state.draft, ...patch, id: d.id }); savePrefs(state.draft); if (rerender) render(); };
  const topic = autoGrow(h('textarea', {
    id: 'topic', rows: 1, maxlength: 200, placeholder: 'Why does the sky turn red at sunset?', value: d.topic,
    'aria-label': 'Video topic',
    oninput: (e) => { state.draft.topic = e.target.value; },
    onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); onGenerate(); } },
  }));

  const mine = d.format === 'story' && d.storySource === 'mine';
  if (mine) { topic.placeholder = 'Story title (optional), e.g. "My first day at the new job"'; topic.setAttribute('aria-label', 'Story title'); }
  const storyWords = () => (state.draft.storyText || '').trim().split(/\s+/).filter(Boolean).length;
  const storyCount = h('span', { class: 'tiny muted' }, '');
  const countText = () => { const n = storyWords(); storyCount.textContent = n ? `${n} words · about ${Math.max(20, Math.round(n / 2.4))} seconds of video` : 'A few sentences is enough. Quotes like "Wait for me!" become lines the characters say.'; };
  countText();
  const storyBox = d.format === 'story' ? h('div', { class: 'field story-source' },
    chipGroup('Who writes the story?', d.storySource, [['ai', 'The AI writes it', 'Type a topic and the AI writes a story'], ['mine', 'I have my own story', 'Paste your story and StickReel acts it out']], (v) => set({ storySource: v })),
    mine ? h('label', { class: 'story-text' },
      h('span', { class: 'sr-only' }, 'Your story'),
      autoGrow(h('textarea', { id: 'story-text', rows: 6, maxlength: 5000, value: d.storyText || '',
        placeholder: 'Rohan was late for his first job interview. He ran to the bus stop, but the bus was already leaving. "Wait for me!" he shouted. A kind old lady held the door...',
        oninput: (e) => { state.draft.storyText = e.target.value; countText(); savePrefs(state.draft); } })),
      storyCount) : null) : null;

  const styleCards = Object.entries(THEME_DEFS).map(([key, t]) => {
    const proj = normalizeProject({ ...d, theme: key, watermark: false, progress: false, topic: d.topic || 'big idea',
      scenes: [{ narration: 'Here is the big idea', onScreenText: t.label, characters: [{ pose: 'present', expression: 'happy' }], prop: 'lightbulb' }] });
    return h('button', { class: 'style-card', 'aria-pressed': String(d.theme === key), onclick: () => set({ theme: key }) },
      thumbCanvas(proj, { width: 150 }), h('span', { class: 'style-name' }, t.label), h('span', { class: 'tiny muted' }, t.blurb));
  });

  const voiceNote = d.language === 'hi'
    ? h('p', { class: 'note' }, health.tts
      ? 'For Hindi, pick one of the online voices. They speak Hindi naturally. The on-device voices speak English only.'
      : 'Hindi scripts and captions work. The on-device voices speak English only, so choose "No voice" for captions and music.')
    : d.voice.startsWith('gm_') ? h('p', { class: 'note' }, 'Online voices are made by Google Gemini, so your script text is sent to Google to create the audio.') : null;

  return h('section', { class: 'sheet idea' },
    h('h1', { class: 'hand page-title' }, mine ? 'Tell us your story' : 'What should your stickman explain?'),
    h('p', { class: 'muted lede' }, mine ? 'Paste it below. StickReel turns it into scenes, picks the faces and actions for every line, and voices it.' : 'One line is enough. You get a script to edit, a voice, animation, captions and an MP4.'),
    h('div', { class: 'topic-line' }, topic),
    mine ? null : h('div', { class: 'examples' },
      h('span', { class: 'tiny muted' }, 'Try:'),
      ...['How UPI payments work', 'Why we procrastinate', 'The 50/30/20 budget rule', 'How vaccines train your body'].map((x) =>
        h('button', { class: 'link-btn', onclick: () => { state.draft.topic = x; topic.value = x; topic.dispatchEvent(new Event('input')); topic.focus(); } }, x))),

    chipGroup('Format', d.format, Object.entries(FORMATS).map(([k, f]) => [k, f.label, f.hint]), (v) => set({ format: v })),
    storyBox,

    h('div', { class: 'field' }, h('span', { class: 'label' }, 'Style'), h('div', { class: 'styles' }, ...styleCards)),

    h('div', { class: 'grid-2' },
      chipGroup('Length', d.length, LENGTHS.map((n) => [n, `${n} sec`]), (v) => set({ length: v })),
      chipGroup('Shape', d.aspect, [['9:16', 'Vertical 9:16', 'Reels, Shorts, TikTok'], ['16:9', 'Wide 16:9', 'YouTube'], ['1:1', 'Square 1:1', 'Feed posts']], (v) => set({ aspect: v })),
      chipGroup('Language', d.language, [['en', 'English'], ['hi', 'हिन्दी']], (v) => set({ language: v, voice: v === 'hi' ? (health.tts ? 'gm_Kore' : 'none') : (d.voice === 'none' || d.voice.startsWith('gm_') ? 'af_heart' : d.voice) })),
      h('div', { class: 'field' },
        h('span', { class: 'label' }, 'Voice'),
        h('div', { class: 'row' },
          h('select', { 'aria-label': 'Voice', onchange: (e) => set({ voice: e.target.value }, false) },
            ...voiceOptions(d.voice, d.language)),
          h('select', { 'aria-label': 'Voice speed', class: 'narrow', onchange: (e) => set({ voiceSpeed: +e.target.value }, false) },
            ...[[0.9, 'Slower'], [1, 'Normal'], [1.15, 'Faster']].map(([v, t]) => h('option', { value: v, selected: d.voiceSpeed === v }, t))),
          h('button', { class: 'btn sm', onclick: previewVoice }, 'Hear it'))),
      (d.format === 'skit' || d.format === 'story') && d.voice !== 'none' ? voice2Select(d, (v) => set({ voice2: v }, false)) : null),
    voiceNote,

    h('details', { class: 'more' },
      h('summary', {}, 'Characters and extras'),
      castEditor(state.draft, () => savePrefs(state.draft)),
      h('div', { class: 'toggles' },
        toggle('Background music', d.music, (v) => set({ music: v }, false)),
        toggle('Word-by-word captions', d.captions, (v) => set({ captions: v }, false)),
        toggle('Progress bar', d.progress, (v) => set({ progress: v }, false)),
        toggle('"Follow for more" end card', d.endCard, (v) => set({ endCard: v }, false)),
        watermarkToggle(state.draft, () => savePrefs(state.draft)))),

    voiceoverDrop(),

    h('div', { class: 'actions' },
      h('button', { class: 'btn primary big', id: 'generate', disabled: state.busy, onclick: onGenerate }, state.busy ? (mine ? 'Directing your story…' : 'Writing your script…') : mine ? 'Turn my story into a video' : 'Write my script'),
      h('button', { class: 'btn quiet', onclick: () => {
        state.project = normalizeProject({ ...state.draft, id: uid('pr'), title: state.draft.topic || 'My stickman video', scenes: [{ narration: 'Type your first line here.', onScreenText: 'Hello!' }] });
        invalidate(); persistNow(); go('script');
      } }, 'I’ll write it myself'),
      h('span', { class: 'tiny muted kbd-hint' }, 'Press Enter to start')),
  );
}


// ---------------------------------------------------------------- voiceover upload
function voiceoverDrop() {
  const status = h('p', { class: 'tiny muted', 'aria-live': 'polite' }, `MP3, WAV or M4A, up to ${MAX_VOICEOVER_SECONDS / 60} minutes. Stays on your device.`);
  const input = h('input', { type: 'file', accept: 'audio/*,.mp3,.wav,.m4a,.ogg,.webm', class: 'sr-only', id: 'vo-file' });
  const zone = h('label', { class: 'drop', for: 'vo-file' },
    h('strong', {}, 'Already have a voiceover?'),
    h('span', {}, 'Drop an ElevenLabs file (or any recording) here. StickReel listens to it, cuts the scenes and times every caption to your voice.'),
    status, input);
  const handle = async (file) => {
    if (!file) return;
    if (!/^audio\/|^video\/webm/.test(file.type) && !/\.(mp3|wav|m4a|ogg|webm|aac|flac)$/i.test(file.name)) { toast('That file isn’t audio. Use MP3, WAV or M4A.', 'error'); return; }
    zone.classList.add('busy'); state.busy = true;
    try {
      const { project, warning } = await projectFromVoiceover(file, { ...state.draft, topic: (state.draft.topic || '').trim() }, { onProgress: (m) => { status.textContent = m; } });
      state.project = project; invalidate(); await persistNow();
      track('voiceover_uploaded', { scenes: project.scenes.length });
      toast(warning || 'Scenes built from your voiceover. Check the lines, then preview.', warning ? 'warn' : 'ok', 7000);
      state.busy = false; go('script');
    } catch (e) {
      console.error(e); state.busy = false; zone.classList.remove('busy');
      status.textContent = e.message; toast(`Couldn’t use that audio. ${e.message}`, 'error', 7000);
    }
  };
  input.addEventListener('change', () => handle(input.files?.[0]));
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('over'); handle(e.dataTransfer?.files?.[0]); });
  return zone;
}

function voiceoverPanel(p) {
  return h('div', { class: 'vo-panel' },
    h('span', { class: 'label' }, 'Voice'),
    h('p', { class: 'small' }, h('strong', {}, 'Your voiceover: '), p.voiceover.name, ` (${fmtTime(p.voiceover.duration)})`),
    h('button', { class: 'btn sm', onclick: () => {
      if (!confirm('Remove your voiceover and use a StickReel voice instead? Scene timing will be recalculated.')) return;
      p.voiceover = null; p.voice = 'af_heart';
      p.scenes = p.scenes.map((sc, i) => { const { vo, ...rest } = sc; return normalizeScene(rest, i); });
      touch(); render();
    } }, 'Use a StickReel voice instead'));
}

// ---------------------------------------------------------------- interactive scene editor
// ---------------------------------------------------------------- scene images
const STYLE_LABELS = { auto: 'Auto', sticker: 'Sticker (cut-out)', card: 'Framed card', screen: 'Browser window', phone: 'Phone screen' };
async function attachImage(file, update) {
  try {
    const meta = await addImage(file);
    update({ image: meta }); invalidate(); render();
    track('image_added', { alpha: meta.alpha, style: resolveStyle(meta) });
    toast(meta.alpha ? 'Added as a sticker. The narrator now points at it.' : 'Image added. The narrator now points at it.', 'ok');
  } catch (e) { toast(e.message, 'error', 6000); }
}
function findImagePanel(s, update) {
  const q = h('input', { value: s.visual?.query || s.onScreenText || '', placeholder: 'e.g. Anthropic, Eiffel Tower', 'aria-label': 'What to look for', maxlength: 60 });
  let type = s.visual?.type || 'logo';
  const typeSel = sel('Kind', type, ['logo', 'photo'], (v) => { type = v; }, (o) => (o === 'logo' ? 'Brand logo' : 'Photo'));
  const grid = h('div', { class: 'visual-grid', 'aria-live': 'polite' });
  const run = async () => {
    if (!q.value.trim()) return;
    grid.replaceChildren(h('p', { class: 'tiny muted' }, 'Searching free-to-use images…'));
    try {
      const results = await searchVisuals(q.value.trim(), type);
      track('visuals_searched', { type, results: results.length });
      if (!results.length) { grid.replaceChildren(h('p', { class: 'tiny muted' }, 'Nothing free to use came up. Try a simpler word, or upload your own image.')); return; }
      grid.replaceChildren(...results.map((r) => h('button', { class: 'visual-pick', title: `${r.title} (${r.license})`, onclick: async (e) => {
        const b = e.currentTarget; b.disabled = true; b.classList.add('busy');
        try { const image = await applyVisual(r); update({ image }); invalidate(); render(); track('visual_picked', { kind: r.kind }); toast('Image added. The narrator now points at it.', 'ok'); }
        catch (err) { b.disabled = false; b.classList.remove('busy'); toast(`Couldn't use that image: ${err.message}`, 'error', 6000); }
      } }, h('img', { src: r.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }), h('span', { class: 'tiny' }, r.title), h('span', { class: 'tiny muted' }, r.license))));
    } catch (err) { grid.replaceChildren(h('p', { class: 'tiny muted' }, err.message)); }
  };
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
  return h('details', { class: 'find-image' },
    h('summary', {}, 'Find a free image (logos and photos)'),
    h('div', { class: 'find-row' }, q, typeSel, h('button', { class: 'btn sm', onclick: run }, 'Search')),
    grid,
    h('p', { class: 'tiny muted' }, 'Logos come from Simple Icons and photos from Wikimedia Commons. Both are free to reuse. Some photos ask for a credit, which StickReel lists when you export.'));
}

function imageEditor(s, i, update) {
  const input = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', class: 'sr-only', id: `img-${s.id}` });
  input.addEventListener('change', () => attachImage(input.files?.[0], update));
  if (!s.image) {
    return h('div', { class: 'image-block' },
      h('div', { class: 'image-row' }, input,
        h('label', { class: 'btn quiet sm', for: `img-${s.id}` }, '+ Image'),
        h('span', { class: 'tiny muted' }, 'Show a logo, product, screenshot or photo. Transparent PNGs become stickers. You can also drop an image on this card.')),
      findImagePanel(s, update));
  }
  const entry = getImageEntry(s.image.id);
  const prev = h('canvas', { class: 'image-thumb', width: 56, height: 56, 'aria-hidden': 'true' });
  if (entry) { const c = prev.getContext('2d'); const k = Math.min(56 / entry.w, 56 / entry.h); c.drawImage(entry.img, (56 - entry.w * k) / 2, (56 - entry.h * k) / 2, entry.w * k, entry.h * k); }
  const shown = resolveStyle(s.image, entry);
  return h('div', { class: 'image-row has-image' }, input, prev,
    h('div', { class: 'image-meta' },
      h('strong', { class: 'small' }, s.image.name || 'Image'),
      h('span', { class: 'tiny muted' }, s.interactive ? 'Hidden while the quiz cards are on screen.' : s.image.style === 'auto' ? `Shown as: ${STYLE_LABELS[shown]}` : 'The narrator points at it.'),
      s.image.credit?.text ? h('span', { class: 'tiny muted' }, s.image.credit.url ? h('a', { href: s.image.credit.url, target: '_blank', rel: 'noopener' }, s.image.credit.text) : s.image.credit.text) : null),
    sel('Image style', s.image.style, Object.keys(STYLE_LABELS), (v) => { update({ image: { ...s.image, style: v } }); render(); }, (o) => STYLE_LABELS[o]),
    h('label', { class: 'btn quiet sm', for: `img-${s.id}` }, 'Replace'),
    h('button', { class: 'btn quiet sm danger', onclick: () => { update({ image: null }); invalidate(); render(); } }, 'Remove'));
}

function interactiveEditor(s, update) {
  const it = s.interactive || { kind: 'none', question: '', options: ['', '', '', ''], answer: 0, seconds: 5 };
  const opts = [...it.options, '', '', '', ''].slice(0, 4);
  const set = (patch) => update({ interactive: { ...it, options: opts, ...patch } });
  const box = h('details', { class: 'interactive', open: !!s.interactive || null },
    h('summary', {}, s.interactive ? `${titleCase(s.interactive.kind)}: ${s.interactive.question || 'untitled'}` : 'Make it interactive (quiz or poll)'),
    h('div', { class: 'mini-grid' },
      sel('Type', it.kind || 'none', ['none', 'quiz', 'poll'], (v) => { update({ interactive: v === 'none' ? null : { ...it, kind: v, question: it.question || (v === 'poll' ? 'Which one would you pick?' : 'What do you think?'), options: opts.filter(Boolean).length >= 2 ? opts : (v === 'poll' ? ['This one', 'That one', '', ''] : ['Answer one', 'Answer two', 'Answer three', 'Answer four']) } }); render(); }, (o) => (o === 'none' ? 'Off' : titleCase(o))),
      h('label', { class: 'mini wide' }, h('span', {}, 'Question on screen'), h('input', { value: it.question, maxlength: 80, placeholder: 'Which planet is biggest?', oninput: (e) => set({ question: e.target.value }) })),
      ...opts.map((o, i) => h('label', { class: 'mini' }, h('span', {}, `Option ${'ABCD'[i]}${i > 1 ? ' (optional)' : ''}`),
        h('input', { value: o, maxlength: 32, oninput: (e) => { opts[i] = e.target.value; set({}); } }))),
      it.kind === 'quiz' ? sel('Right answer', String(it.answer ?? 0), ['0', '1', '2', '3'], (v) => set({ answer: +v }), (o) => `Option ${'ABCD'[+o]}`) : null,
      it.kind === 'quiz' ? sel('Countdown', String(it.seconds || 5), ['3', '5', '7'], (v) => set({ seconds: +v }), (o) => `${o} seconds`) : null),
    h('p', { class: 'tiny muted' }, it.kind === 'poll' ? 'Shows the options with "Comment your pick below" to boost comments.' : 'Viewers see the options and a countdown, then the right answer lights up. On a shared watch link they can tap to answer.'));
  return box;
}

function toggle(label, checked, onChange) {
  return h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked, onchange: (e) => onChange(e.target.checked) }), h('span', {}, label));
}

async function previewVoice(e) {
  const v = state.draft.voice;
  if (v === 'none') { toast('Pick a voice first.'); return; }
  const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Loading…';
  const off = onVoiceProgress((p) => { btn.textContent = `Loading ${Math.round(p.progress || 0)}%`; });
  try {
    const nm = voiceName(v);
    track('voice_previewed', { voice: v, name: nm, language: state.draft.language });
    const sample = state.draft.language === 'hi' ? `नमस्ते! मैं ${nm} हूँ। चलिए आज कुछ मज़ेदार सीखते हैं।` : `Hi, I'm ${nm}! Let's explain something amazing in under a minute.`;
    const clip = await speak(sample, v, state.draft.voiceSpeed, state.draft.language, state.draft.format);
    const ac = new AudioContext();
    const b = ac.createBuffer(1, clip.samples.length, clip.sampleRate); b.copyToChannel(clip.samples, 0);
    const s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start();
  } catch (err) { toast(`The voice didn't load. ${err.message}. Check your connection and try again, or choose "No voice".`, 'error', 7000); }
  finally { off(); btn.disabled = false; btn.textContent = 'Hear it'; }
}

async function onGenerate() {
  const topic = (state.draft.topic || '').trim();
  const mine = state.draft.format === 'story' && state.draft.storySource === 'mine';
  if (mine && (state.draft.storyText || '').trim().length < 40) { toast('Paste or write your story first. A few sentences is enough.', 'error'); $('#story-text')?.focus(); return; }
  if (!mine && topic.length < 3) { toast('Type a topic first, like "How rainbows form".', 'error'); $('#topic')?.focus(); return; }
  state.busy = true; render();
  try {
    const res = await generateScript({ ...state.draft, id: uid('pr'), topic });
    state.project = res.project;
    if (res.warning) toast(res.warning, 'warn', 7000); else toast('Script ready. Edit anything you like.', 'ok');
    invalidate(); await persistNow();
    state.busy = false; go('script');
    if (res.source === 'ai' && res.project.scenes.some((s) => s.visual)) {
      const proj = state.project;
      autoVisuals(proj).then(async (n) => {
        if (!n || state.project !== proj) return;
        invalidate(); await persistNow(); if (state.step === 'script') render();
        track('visuals_auto_added', { count: n });
        toast(`Added ${n} real image${n > 1 ? 's' : ''} for your topic (free-to-use logos and photos). Change or remove them on any scene.`, 'ok', 6000);
      });
    }
  } catch (e) {
    state.busy = false; render();
    toast(e.message || 'Something went wrong writing the script.', 'error', 7000);
  }
}

// ---------------------------------------------------------------- Step 2: script
function sel(label, value, options, onchange, fmt = titleCase) {
  return h('label', { class: 'mini' }, h('span', {}, label),
    h('select', { onchange: (e) => onchange(e.target.value) }, ...options.map((o) => h('option', { value: o, selected: o === value }, fmt(o)))));
}

let voicePrefetched = false;
/** Start downloading the on-device voice while the user edits, so Play/Export don't wait. Skips data-saver users. */
function prefetchDeviceVoice(voice) {
  if (voicePrefetched || !VOICES.find((v) => v.id === voice && v.group === 'device')) return;
  if (navigator.connection?.saveData) return;
  voicePrefetched = true;
  setTimeout(() => loadVoiceModel().catch(() => { voicePrefetched = false; }), 1500);
}

function scriptView() {
  const p = state.project;
  prefetchDeviceVoice(p.voice);
  const vo = !!p.voiceover;
  const est = estimateTimeline(p).duration;
  const reRender = () => { touch(); render(); };

  const cards = p.scenes.map((s, i) => {
    const thumb = thumbCanvas(sceneOnly(p, i), { width: 120 });
    const refresh = debounce(() => paintThumb(thumb, sceneOnly(p, i)), 150);
    const update = (patch) => { p.scenes[i] = normalizeScene({ ...p.scenes[i], ...patch }, i); touch(); refresh(); };
    const updateChar = (k, patch) => update({ characters: p.scenes[i].characters.map((c, j) => (j === k ? { ...c, ...patch } : c)) });
    const note = h('input', { placeholder: 'Note for the AI, e.g. "funnier" or "add a phone"', 'aria-label': `Rewrite note for scene ${i + 1}` });
    const tag = i === 0 ? 'Hook' : i === p.scenes.length - 1 ? 'Ending' : `Scene ${i + 1}`;

    const card = h('article', { class: 'scene-card',
      ondragover: (e) => { if ([...(e.dataTransfer?.items || [])].some((it) => it.type.startsWith('image/'))) { e.preventDefault(); card.classList.add('img-over'); } },
      ondragleave: () => card.classList.remove('img-over'),
      ondrop: (e) => { const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/')); card.classList.remove('img-over'); if (f) { e.preventDefault(); attachImage(f, update); } } },
      h('div', { class: 'scene-thumb' }, thumb, h('span', { class: 'scene-tag' }, tag)),
      h('div', { class: 'scene-body' },
        h('label', { class: 'sr-only', for: `nar-${s.id}` }, `Narration for ${tag}`),
        autoGrow(h('textarea', { id: `nar-${s.id}`, class: 'narration', rows: 1, value: s.narration, oninput: (e) => update({ narration: e.target.value || ' ' }) })),
        h('div', { class: 'mini-grid' },
          h('label', { class: 'mini wide' }, h('span', {}, 'Big text'), h('input', { value: s.onScreenText, maxlength: 40, oninput: (e) => update({ onScreenText: e.target.value }) })),
          h('label', { class: 'mini wide' }, h('span', {}, 'Speech bubble (optional)'), h('input', { value: s.bubble || '', maxlength: 60, placeholder: 'Wait, what?!', oninput: (e) => update({ bubble: e.target.value }) })),
          s.characters.length > 1 ? sel('Who says this line', String(s.speaker || 0), ['0', '1'], (v) => { update({ speaker: +v }); }, (o) => (o === '0' ? 'Left character' : 'Right character')) : null,
          ...s.characters.flatMap((c, k) => [
            sel(s.characters.length > 1 ? (k === 0 ? 'Left character does' : 'Right character does') : 'Narrator does', c.pose, POSES, (v) => updateChar(k, { pose: v })),
            sel('Face', c.expression, EXPRESSIONS, (v) => updateChar(k, { expression: v })),
          ]),
          sel('Place', s.set || 'none', SETS, (v) => update({ set: v }), (o) => (o === 'none' ? 'Plain background' : titleCase(o))),
          sel('Prop', s.prop, PROPS, (v) => update({ prop: v }), (o) => (o === 'none' ? 'No prop' : titleCase(o))),
          sel('Camera', s.camera, CAMERAS, (v) => update({ camera: v })),
          sel('Sound', s.sfx, SFX, (v) => update({ sfx: v }), (o) => (o === 'none' ? 'Silent' : titleCase(o)))),
        imageEditor(s, i, update),
        interactiveEditor(s, update),
        vo && s.vo ? h('p', { class: 'tiny muted' }, `Timed to your voiceover: ${fmtTime(s.vo.start)}–${fmtTime(s.vo.end)}. Editing the line changes the captions only.`) : null,
        h('div', { class: 'scene-actions' },
          s.characters.length < 2
            ? h('button', { class: 'btn quiet sm', onclick: () => { update({ characters: [{ ...s.characters[0], side: 'left' }, { pose: 'idle', expression: 'neutral', side: 'right' }] }); render(); } }, '+ Friend')
            : h('button', { class: 'btn quiet sm', onclick: () => { update({ characters: [{ ...s.characters[0], side: 'center' }] }); render(); } }, '− Friend'),
          h('button', { class: 'btn quiet sm', 'aria-label': 'Move up', disabled: vo || i === 0, onclick: () => { [p.scenes[i - 1], p.scenes[i]] = [p.scenes[i], p.scenes[i - 1]]; reRender(); } }, '↑'),
          h('button', { class: 'btn quiet sm', 'aria-label': 'Move down', disabled: vo || i === p.scenes.length - 1, onclick: () => { [p.scenes[i + 1], p.scenes[i]] = [p.scenes[i], p.scenes[i + 1]]; reRender(); } }, '↓'),
          vo ? null : h('button', { class: 'btn quiet sm', onclick: () => { p.scenes.splice(i + 1, 0, normalizeScene({ ...s, id: uid('sc') }, i + 1)); reRender(); } }, 'Duplicate'),
          h('button', { class: 'btn quiet sm danger', disabled: vo || p.scenes.length < 2, onclick: () => { p.scenes.splice(i, 1); reRender(); } }, 'Delete'),
          h('span', { class: 'spacer' }),
          vo ? null : note,
          vo ? null : h('button', { class: 'btn sm', onclick: async (e) => {
            const b = e.currentTarget; b.disabled = true; b.textContent = 'Rewriting…';
            try { const keepImage = p.scenes[i].image; p.scenes[i] = await regenerateScene(p, i, note.value || 'make it better'); if (keepImage) p.scenes[i] = normalizeScene({ ...p.scenes[i], image: keepImage }, i); touch(); render(); toast(`${tag} rewritten`, 'ok'); }
            catch (err) { toast(`The AI couldn't rewrite this scene right now (${err.message}). Edit it by hand or try again in a minute.`, 'error', 7000); b.disabled = false; b.textContent = 'Rewrite with AI'; }
          } }, 'Rewrite with AI'))),
    );
    return card;
  });

  const set = (patch) => { Object.assign(p, normalizeProject({ ...p, ...patch })); touch(); render(); };

  return h('div', { class: 'script-layout' },
    h('section', { class: 'scenes' },
      h('div', { class: 'section-head' },
        h('h1', { class: 'hand page-title' }, 'Your script'),
        h('p', { class: 'muted small' }, `${p.scenes.length} scenes, about ${Math.round(est)} seconds. Edit any line, pose or prop. The little previews update as you type.`)),
      ...cards,
      vo ? null : h('button', { class: 'add-scene', onclick: () => { p.scenes.push(normalizeScene({ narration: 'A new line for your video.', onScreenText: '' }, p.scenes.length)); reRender(); } }, '+ Add a scene')),
    h('aside', { class: 'settings sheet' },
      h('h2', { class: 'side-title' }, 'Video settings'),
      chipGroup('Style', p.theme, Object.entries(THEME_DEFS).map(([k, t]) => [k, t.label]), (v) => set({ theme: v })),
      chipGroup('Shape', p.aspect, [['9:16', '9:16'], ['16:9', '16:9'], ['1:1', '1:1']], (v) => set({ aspect: v })),
      vo ? voiceoverPanel(p) : h('div', { class: 'field' }, h('span', { class: 'label' }, 'Voice'),
        h('select', { 'aria-label': 'Voice', onchange: (e) => set({ voice: e.target.value }) }, ...voiceOptions(p.voice, p.language))),
      !vo && p.voice !== 'none' && p.scenes.some((x) => x.characters.length > 1 && x.speaker === 1) ? voice2Select(p, (v) => set({ voice2: v })) : null,
      chipGroup('Captions', p.captions ? p.captionPosition : 'off', [['bottom', 'Bottom'], ['middle', 'Middle'], ['off', 'Off']],
        (v) => set(v === 'off' ? { captions: false } : { captions: true, captionPosition: v })),
      p.captions ? chipGroup('Caption size', p.captionSize, [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']], (v) => set({ captionSize: v })) : null,
      h('div', { class: 'toggles stack' },
        toggle('Background music', p.music, (v) => set({ music: v })),
        toggle('Progress bar', p.progress, (v) => set({ progress: v })),
        toggle('"Follow for more" end card', p.endCard, (v) => set({ endCard: v })),
        watermarkToggle(p, () => { touch(); render(); })),
      h('details', { class: 'more' }, h('summary', {}, 'Characters'), castEditor(p, () => { touch(); })),
      h('button', { class: 'btn primary big block', onclick: () => go('preview') }, 'Preview video')),
  );
}

function sceneOnly(p, i) {
  return { ...p, progress: false, watermark: false, scenes: [p.scenes[i]] };
}

// ---------------------------------------------------------------- Step 3: preview & export
async function ensureVoicedTimeline(onStatus) {
  if (state.timeline) return state.timeline;
  const off = onVoiceProgress((d) => onStatus?.(`Downloading the voice (first time only) ${Math.round(d.progress || 0)}%`));
  try { state.timeline = await buildTimeline(state.project, { onProgress: (f, msg) => onStatus?.(msg) }); }
  finally { off(); }
  return state.timeline;
}

function previewView() {
  const p = state.project;
  const L = layoutFor(p);
  const canvas = h('canvas', { width: L.W, height: L.H, class: `player ${L.vertical ? 'tall' : ''}`, 'aria-label': 'Video preview' });
  const ctx = canvas.getContext('2d');
  let timeline = state.timeline || estimateTimeline(p);
  let t = Math.min(1, timeline.duration / 2), playing = false, raf = 0, audioCtx = null, src = null;

  const status = h('p', { class: 'tiny muted status' }, state.timeline ? '' : 'Silent draft. Press Play to add the voice and music.');
  const scrub = h('input', { type: 'range', min: 0, max: timeline.duration, step: 0.01, value: t, 'aria-label': 'Seek' });
  const clock = h('span', { class: 'clock' }, '');
  const playBtn = h('button', { class: 'btn primary play', 'aria-label': 'Play' }, '▶');

  const draw = () => { renderFrame(ctx, withPass(p), timeline, t); scrub.value = t; clock.textContent = `${fmtTime(t)} / ${fmtTime(timeline.duration)}`; };
  ensureFonts().then(draw);

  const stopAudio = () => { try { src?.stop(); } catch { /* noop */ } src = null; };
  const startAudio = () => {
    stopAudio();
    if (!state.audio) return;
    audioCtx ||= new AudioContext();
    src = audioCtx.createBufferSource(); src.buffer = state.audio; src.connect(audioCtx.destination); src.start(0, t);
  };
  const pause = () => { playing = false; cancelAnimationFrame(raf); stopAudio(); playBtn.textContent = '▶'; playBtn.setAttribute('aria-label', 'Play'); };

  const play = async () => {
    playBtn.disabled = true;
    try {
      timeline = await ensureVoicedTimeline((m) => { status.textContent = m; });
      if (!state.audio) { status.textContent = 'Mixing audio…'; state.audio = await mixAudio(p, timeline, topicHue(p.topic || p.title)); }
      status.textContent = timeline.scenes.some((s) => s.clip) ? '' : 'No voice in this video: captions and music only.';
      scrub.max = timeline.duration;
    } catch (e) { status.textContent = `Playing without voice (${e.message}).`; }
    playBtn.disabled = false;
    if (t >= timeline.duration - 0.05) t = 0;
    playing = true; playBtn.textContent = '❚❚'; playBtn.setAttribute('aria-label', 'Pause');
    startAudio();
    let last = performance.now();
    const loop = (now) => {
      t += (now - last) / 1000; last = now;
      if (t >= timeline.duration) { t = timeline.duration; draw(); pause(); return; }
      draw(); raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  };
  playBtn.onclick = () => (playing ? pause() : play());
  scrub.oninput = () => { t = +scrub.value; if (playing) startAudio(); draw(); };

  const onKey = (e) => {
    if (e.target.closest('input, textarea, select')) return;
    if (e.code === 'Space') { e.preventDefault(); playBtn.click(); }
    if (e.key === 'ArrowRight') { t = Math.min(timeline.duration, t + 2); if (playing) startAudio(); draw(); }
    if (e.key === 'ArrowLeft') { t = Math.max(0, t - 2); if (playing) startAudio(); draw(); }
  };
  document.addEventListener('keydown', onKey);
  teardown = () => { pause(); document.removeEventListener('keydown', onKey); audioCtx?.close(); };

  const strip = h('div', { class: 'strip' }, ...timeline.scenes.map((seg) =>
    h('button', { class: 'strip-item', title: seg.scene.narration, onclick: () => { t = Math.min(seg.end - 0.05, seg.start + 0.8); if (playing) startAudio(); draw(); } },
      thumbCanvas(p, { width: 64, timeline, at: Math.min(seg.end - 0.05, seg.start + 0.9) }), h('span', { class: 'tiny' }, seg.index + 1))));

  // ---- export panel
  const bar = h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 0 }, h('div', { class: 'fill' }));
  const exportStatus = h('p', { class: 'tiny muted' }, 'Your device makes the video, so it’s free and nothing is uploaded.');
  const result = h('div', { class: 'result' });
  let abort = null;
  if ((IS_PHONE || crashedExport) && p.quality === '1080p' && !p.qualityChosen) p.quality = '720p';
  const qualitySel = chipGroup('Quality', p.quality, [['1080p', '1080p'], ['720p', IS_PHONE ? '720p (best on phones)' : '720p (faster)']], (v) => { p.quality = v; p.qualityChosen = true; touch(); qualitySel.querySelectorAll('.chip').forEach((c, i) => c.setAttribute('aria-pressed', String((i === 0 ? '1080p' : '720p') === v))); });
  const exportBtn = h('button', { class: 'btn primary big block', onclick: async () => {
    if (abort) { abort.abort(); return; }
    abort = new AbortController();
    exportBtn.textContent = 'Cancel'; result.replaceChildren(); pause();
    try {
      await ensureImages(p);
      const tl = await ensureVoicedTimeline((m) => { exportStatus.textContent = m; });
      // Every line is voiced and cached by now: free the voice model's memory before encoding video.
      releaseVoiceModel();
      try { sessionStorage.setItem(EXPORT_FLAG, JSON.stringify({ quality: p.quality, aspect: p.aspect, seconds: Math.round(tl.duration), at: Date.now() })); } catch { /* ignore */ }
      const started = performance.now();
      const res = await exportVideo(withPass(p), tl, { signal: abort.signal, onProgress: (f, msg) => {
        bar.firstChild.style.width = `${Math.round(f * 100)}%`; bar.setAttribute('aria-valuenow', Math.round(f * 100)); exportStatus.textContent = msg;
      } });
      window.__lastExport = res;
      track('video_exported', { aspect: p.aspect, theme: p.theme, format: p.format, language: p.language, voice: p.voice, quality: p.quality, scenes: p.scenes.length, seconds: Math.round(tl.duration), badge: !!withPass(p).watermark, render_s: Math.round((performance.now() - started) / 1000) });
      const name = `${slug(p.title)}.${res.ext}`;
      const url = URL.createObjectURL(res.blob);
      exportStatus.textContent = `Made in ${((performance.now() - started) / 1000).toFixed(0)} s, ${(res.blob.size / 1048576).toFixed(1)} MB ${res.ext.toUpperCase()}.`;
      const file = new File([res.blob], name, { type: res.mime });
      result.replaceChildren(
        h('video', { src: url, controls: true, playsinline: true, class: L.vertical ? 'tall' : '' }),
        h('a', { class: 'btn primary block', href: url, download: name }, `Download ${res.ext.toUpperCase()}`),
        navigator.canShare?.({ files: [file] }) ? h('button', { class: 'btn block', onclick: () => navigator.share({ files: [file], title: p.title }).catch(() => {}) }, 'Share') : null,
      );
      toast('Your video is ready.', 'ok');
    } catch (e) {
      if (e.name === 'AbortError') exportStatus.textContent = 'Export cancelled.';
      else { console.error(e); exportStatus.textContent = `Export stopped: ${e.message}. Try 720p, or close other tabs and try again.`; toast('Export stopped. See the note under the button.', 'error'); }
    } finally { try { sessionStorage.removeItem(EXPORT_FLAG); } catch { /* ignore */ } abort = null; exportBtn.textContent = 'Make the MP4'; bar.firstChild.style.width = '0%'; }
  } }, 'Make the MP4');

  const extras = h('div', { class: 'extras' },
    h('button', { class: 'btn sm', onclick: async () => {
      await ensureFonts();
      const c = h('canvas', { width: L.W, height: L.H });
      renderFrame(c.getContext('2d'), { ...withPass(p), progress: false, captions: false }, estimateTimeline(p), 1.2);
      c.toBlob((b) => download(b, `${slug(p.title)}-thumbnail.png`), 'image/png');
    } }, 'Thumbnail PNG'),
    h('button', { class: 'btn sm', onclick: async () => {
      const tl = state.timeline || estimateTimeline(p);
      download(new Blob([toSRT(tl)], { type: 'text/plain' }), `${slug(p.title)}.srt`);
      if (!state.timeline) toast('These subtitles use estimated timing. Press Play first for timing that matches the voice.', 'warn', 6000);
    } }, 'Subtitles (.srt)'),
    h('button', { class: 'btn sm', onclick: () => download(new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }), `${slug(p.title)}.stickreel.json`) }, 'Project file'));

  const shareBox = h('div', { class: 'share-box' },
    h('button', { class: 'btn block', onclick: async (e) => {
      const b = e.currentTarget;
      try {
        const url = await shareUrl(p);
        if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: p.title, text: 'Can you beat this stickman quiz?', url }).catch(() => {});
        else { await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; setTimeout(() => { b.textContent = 'Share interactive link'; }, 2500); }
      } catch (err) { toast(`Couldn't make the link: ${err.message}`, 'error'); }
    } }, 'Share interactive link'),
    h('p', { class: 'tiny muted' }, p.voiceover ? 'Viewers get the animation, captions and music. Your uploaded voice isn’t included in links.' : 'Anyone with the link can watch and tap quiz answers in their browser. No upload needed.'));

  return h('div', { class: 'preview-layout' },
    h('section', { class: 'stage' },
      canvas,
      h('div', { class: 'controls' }, playBtn, scrub, clock),
      status,
      h('div', { class: 'strip-wrap' }, h('span', { class: 'tiny muted' }, 'Jump to scene'), strip)),
    h('aside', { class: 'export sheet' },
      h('h2', { class: 'side-title' }, 'Export'),
      passActive()
        ? h('p', { class: 'tiny pass-hint ok' }, `Week Pass active until ${formatExpiry(passInfo().exp)}. No watermark.`)
        : h('p', { class: 'tiny pass-hint' }, 'Free exports show a "Made with StickReel" badge. ', h('a', { href: '/pricing.html' }, 'Remove it for $1 a week'), '.'),
      qualitySel, exportBtn, bar, exportStatus, result,
      creditsFor(p).length ? h('div', { class: 'credits-box' },
        h('h3', { class: 'side-sub' }, 'Image credits'),
        h('p', { class: 'tiny muted' }, 'Some photos ask to be credited. Paste this into your video description.'),
        h('textarea', { readonly: true, rows: Math.min(5, creditsFor(p).length + 1), value: `Images: ${creditsFor(p).join('; ')}`, onfocus: (e) => e.target.select() })) : null,
      h('h3', { class: 'side-sub' }, 'Also download'), extras,
      h('h3', { class: 'side-sub' }, 'Share'), shareBox,
      h('button', { class: 'btn quiet block', onclick: () => go('script') }, 'Back to the script')),
  );
}

// ---------------------------------------------------------------- boot
function boot() {
  document.querySelectorAll('[data-step]').forEach((el) => el.addEventListener('click', () => { if (!el.disabled) go(el.dataset.step); }));
  $('#open-library').addEventListener('click', openLibrary);
  $('#library-close').addEventListener('click', closeLibrary);
  $('#library-scrim').addEventListener('click', closeLibrary);
  $('#import-file').addEventListener('change', (e) => { const f = e.target.files?.[0]; if (f) importProject(f); e.target.value = ''; });
  $('#new-video').addEventListener('click', () => { state.project = null; invalidate(); state.draft = normalizeProject({ ...loadPrefs(), topic: '' }); closeLibrary(); go('idea'); });
  $('#project-title').addEventListener('input', (e) => { if (state.project) { state.project.title = e.target.value.slice(0, 80) || 'Untitled video'; markSaved('Saving…'); persist(); } });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.libraryOpen) closeLibrary();
    if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); persistNow(); toast('Saved on this device', 'ok', 1800); }
  });
  window.addEventListener('error', (e) => { console.error(e.error || e.message); toast('Something went wrong on this page. Your work is saved; reload if things look stuck.', 'error', 7000); });
  window.addEventListener('unhandledrejection', (e) => { console.error(e.reason); });

  const params = new URLSearchParams(location.search);
  if (params.get('topic')) state.draft.topic = params.get('topic').slice(0, 200);
  if (params.get('format') && FORMATS[params.get('format')]) state.draft.format = params.get('format');
  if (params.get('source') === 'mine' && state.draft.format === 'story') state.draft.storySource = 'mine';
  if (params.get('lang') === 'hi' || params.get('lang') === 'en') { state.draft.language = params.get('lang'); if (params.get('lang') === 'hi') state.draft.voice = 'none'; }
  // Template pages link here with an exact script in the hash: #script=<base64url JSON>
  const hashScript = new URLSearchParams(location.hash.slice(1)).get('script');
  if (hashScript) {
    try {
      const d = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(hashScript.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
      const lines = (d.lines || []).map(String).slice(0, 20);
      if (lines.length) {
        const lang = d.lang === 'hi' ? 'hi' : 'en';
        state.project = normalizeProject({ ...state.draft, id: uid('pr'), title: d.title, topic: d.topic, format: d.format, language: lang,
          voice: lang === 'hi' ? 'gm_Sulafat' : (state.draft.voice?.startsWith('gm_') || state.draft.voice === 'none' ? 'af_heart' : state.draft.voice),
          scenes: lines.map((l, i) => {
            const q = (d.quizzes || []).find((x) => x.i === i);
            return { ...directOffline(l, i, lines.length), ...(q ? { interactive: { kind: 'quiz', seconds: 5, question: q.question, options: q.options, answer: q.answer }, characters: [{ pose: 'think', expression: 'thinking', side: 'center' }] } : {}) };
          }) });
        history.replaceState(null, '', location.pathname + location.search);
        persistNow(); state.step = 'script';
        track('template_opened', { title: d.title, language: lang, format: d.format });
      }
    } catch (e) { console.warn('bad #script link', e); }
  }
  render();
  if (crashedExport) {
    track('export_crashed', { ...crashedExport, phone: IS_PHONE });
    toast('Your browser stopped while making the video (phones run out of memory on big exports). StickReel switched to 720p, so try Make the MP4 again.', 'warn', 12000);
  }
  const hadPass = passActive();
  refreshPass().then((info) => { if (info.active !== hadPass) render(); });
  serverHealth().then((hh) => { health = hh || {}; if (!health.tts) health.tts = false; if (health.tts && state.draft.language === 'hi' && state.draft.voice === 'none') state.draft.voice = 'gm_Kore'; if (state.step === 'idea' || state.step === 'script') render(); });
  if (params.get('topic') && params.get('go') === '1') onGenerate();
}
boot();
