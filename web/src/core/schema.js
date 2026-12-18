// Single source of truth for what a StickReel project looks like.
// The AI, the offline generator, the editor and the renderer all speak this shape.

export const POSES = [
  'idle', 'talk', 'wave', 'point', 'think', 'celebrate', 'sad', 'shrug',
  'walk', 'run', 'jump', 'sit', 'facepalm', 'surprised', 'thumbsup', 'present',
  'scared', 'laugh', 'crossarms', 'angry', 'cry', 'dance', 'sneak',
];

export const EXPRESSIONS = ['neutral', 'happy', 'sad', 'angry', 'surprised', 'thinking', 'wink', 'scared', 'smug', 'laughing', 'annoyed'];

export const PROPS = [
  'none', 'lightbulb', 'phone', 'money', 'heart', 'question', 'exclamation', 'chart-up',
  'chart-down', 'clock', 'globe', 'house', 'book', 'laptop', 'rocket', 'star', 'warning',
  'check', 'cross', 'brain', 'trophy', 'coffee', 'gift', 'lock', 'bank', 'card',
];

export const CAMERAS = ['static', 'zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'shake', 'close-up', 'reaction'];
/** Drawn places a scene can happen in ('none' keeps the plain style background). */
export const SETS = ['none', 'living-room', 'office', 'classroom', 'street', 'park'];
export const SIDES = ['left', 'center', 'right'];
export const SFX = ['none', 'pop', 'whoosh', 'ding', 'boing', 'thud'];

export const THEMES = ['chalkboard', 'paper', 'neon'];
export const ACCESSORIES = ['none', 'cap', 'glasses', 'bow', 'tie', 'crown', 'headphones', 'hair'];
export const FORMATS = {
  explainer: { label: 'Explainer', hint: 'Teach one idea step by step' },
  story: { label: 'Story', hint: 'The AI writes a story, or turn your own story into a video' },
  versus: { label: 'A vs B', hint: 'Two stickmen compare two options' },
  myth: { label: 'Myth vs fact', hint: 'Bust common misconceptions' },
  top5: { label: 'Top 5', hint: 'A countdown of five quick points' },
  quiz: { label: 'Quiz', hint: 'Viewers guess the answer before a countdown ends' },
  skit: { label: 'Skit', hint: 'Two characters talk, with a funny twist at the end' },
};
export const CAPTION_POSITIONS = ['bottom', 'middle'];
export const CAPTION_SIZES = ['s', 'm', 'l'];
export const QUALITIES = ['1080p', '720p'];
const DEFAULT_CAST = [{ color: null, accessory: 'none' }, { color: null, accessory: 'cap' }];
export const LENGTHS = [30, 45, 60, 90];

export const ASPECTS = {
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1920, height: 1080 },
  '1:1': { width: 1080, height: 1080 },
};

const pick = (v, list, fallback) => (list.includes(v) ? v : fallback);
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

let idCounter = 0;
export const uid = (p = 'id') =>
  `${p}_${Date.now().toString(36)}${(idCounter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Make any (possibly messy, AI-produced) scene safe to render. */
export function normalizeScene(s = {}, i = 0) {
  const chars = Array.isArray(s.characters) && s.characters.length ? s.characters.slice(0, 2) : [{}];
  const usedSides = new Set();
  const characters = chars.map((c, k) => {
    let side = pick(c.side, SIDES, chars.length === 1 ? 'center' : k === 0 ? 'left' : 'right');
    if (usedSides.has(side)) side = ['left', 'right', 'center'].find((x) => !usedSides.has(x));
    usedSides.add(side);
    return {
      name: str(c.name, 20) || (k === 0 ? 'Sam' : 'Alex'),
      pose: pick(c.pose, POSES, k === 0 ? 'talk' : 'idle'),
      expression: pick(c.expression, EXPRESSIONS, 'neutral'),
      side,
      color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : null,
    };
  });
  return {
    id: s.id || uid('sc'),
    narration: str(s.narration, 400) || '...',
    onScreenText: str(s.onScreenText, 40),
    characters,
    prop: pick(s.prop, PROPS, 'none'),
    camera: pick(s.camera, CAMERAS, i === 0 ? 'zoom-in' : 'static'),
    sfx: pick(s.sfx, SFX, 'none'),
    ...(normalizeVO(s.vo) ? { vo: normalizeVO(s.vo) } : {}),
    ...(normalizeInteractive(s.interactive) ? { interactive: normalizeInteractive(s.interactive) } : {}),
    bubble: str(s.bubble, 60),
    speaker: characters.length > 1 && +s.speaker === 1 ? 1 : 0,
    set: pick(s.set, SETS, 'none'),
    ...(normalizeImage(s.image) ? { image: normalizeImage(s.image) } : {}),
    ...(normalizeVisual(s.visual) ? { visual: normalizeVisual(s.visual) } : {}),
  };
}

export const IMAGE_STYLES = ['auto', 'sticker', 'card', 'screen', 'phone'];
/** A user image shown in a scene. The pixels live in IndexedDB under `id`; this is only the reference. */
function normalizeImage(im) {
  if (!im || typeof im.id !== 'string' || !/^img_[\w-]{4,60}$/.test(im.id)) return null;
  return {
    id: im.id,
    name: str(im.name, 80),
    w: Math.max(1, Math.round(num(im.w) || 1)),
    h: Math.max(1, Math.round(num(im.h) || 1)),
    alpha: im.alpha === true,
    style: pick(im.style, IMAGE_STYLES, 'auto'),
    ...(im.credit && typeof im.credit === 'object' ? { credit: { text: str(im.credit.text, 160), license: str(im.credit.license, 40), url: /^https:\/\//.test(im.credit.url || '') ? String(im.credit.url).slice(0, 300) : '' } } : {}),
  };
}

/** What real image the AI suggested for a scene: a brand logo or a photo search. */
function normalizeVisual(v) {
  if (!v || !['logo', 'photo'].includes(v.type)) return null;
  const query = str(v.query, 60);
  return query ? { type: v.type, query } : null;
}

const num = (v) => (Number.isFinite(+v) ? +v : null);
/** Timing of a scene inside an uploaded voiceover (seconds). */
function normalizeVO(vo) {
  if (!vo || num(vo.start) == null || num(vo.end) == null || +vo.end <= +vo.start) return null;
  const words = Array.isArray(vo.words)
    ? vo.words.slice(0, 300).filter((w) => w && typeof w.word === 'string' && num(w.start) != null && num(w.end) != null)
      .map((w) => ({ word: w.word.slice(0, 40), start: +w.start, end: +w.end }))
    : null;
  return { start: +vo.start, end: +vo.end, words: words?.length ? words : null, text: str(vo.text, 400) };
}

export const INTERACTIVE_KINDS = ['none', 'quiz', 'poll'];
/** Quiz: question + options + answer, with a countdown. Poll: "A or B? Comment below". */
function normalizeInteractive(it) {
  if (!it || !INTERACTIVE_KINDS.includes(it.kind) || it.kind === 'none') return null;
  const options = (Array.isArray(it.options) ? it.options : []).map((o) => str(o, 32)).filter(Boolean).slice(0, 4);
  if (options.length < 2) return null;
  return {
    kind: it.kind,
    question: str(it.question, 80),
    options,
    answer: it.kind === 'quiz' ? Math.max(0, Math.min(options.length - 1, Math.round(+it.answer || 0))) : null,
    seconds: [3, 5, 7].includes(+it.seconds) ? +it.seconds : 5,
  };
}

export function normalizeProject(p = {}) {
  const scenes = (Array.isArray(p.scenes) ? p.scenes : []).slice(0, 20).map(normalizeScene);
  return {
    id: p.id || uid('pr'),
    title: str(p.title, 80) || 'Untitled video',
    topic: str(p.topic, 200),
    theme: pick(p.theme, THEMES, 'chalkboard'),
    length: LENGTHS.includes(+p.length) ? +p.length : 30,
    language: pick(p.language, ['en', 'hi'], 'en'),
    aspect: pick(p.aspect, Object.keys(ASPECTS), '9:16'),
    voice: str(p.voice, 30) || 'af_heart',
    voiceSpeed: [0.9, 1, 1.15].includes(+p.voiceSpeed) ? +p.voiceSpeed : 1,
    storySource: pick(p.storySource, ['ai', 'mine'], 'ai'), // Story format: AI writes it, or the user pastes their own
    storyText: str(p.storyText, 5000),
    voice2: str(p.voice2, 30) || null, // the second character's voice in dialogue; null = a contrasting one is picked
    format: Object.keys(FORMATS).includes(p.format) ? p.format : 'explainer',
    cast: [0, 1].map((i) => {
      const c = (Array.isArray(p.cast) && p.cast[i]) || DEFAULT_CAST[i];
      return {
        color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : null,
        accessory: pick(c.accessory, ACCESSORIES, DEFAULT_CAST[i].accessory),
      };
    }),
    captionPosition: pick(p.captionPosition, CAPTION_POSITIONS, 'bottom'),
    captionSize: pick(p.captionSize, CAPTION_SIZES, 'm'),
    quality: pick(p.quality, QUALITIES, '1080p'),
    qualityChosen: !!p.qualityChosen, // the user picked a quality themselves (phones otherwise default to 720p)
    music: p.music !== false,
    captions: p.captions !== false,
    watermark: p.watermark !== false,
    watermarkWithPass: p.watermarkWithPass === true,
    progress: p.progress !== false,
    endCard: p.endCard !== false,
    voiceover: p.voiceover && typeof p.voiceover.id === 'string' && num(p.voiceover.duration) ? { id: p.voiceover.id.slice(0, 60), name: str(p.voiceover.name, 80), duration: +p.voiceover.duration } : null,
    scenes: scenes.length ? scenes : [normalizeScene({ narration: 'Hello!' })],
    createdAt: p.createdAt || Date.now(),
    updatedAt: Date.now(),
  };
}
