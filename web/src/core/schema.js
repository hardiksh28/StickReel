// Single source of truth for what a StickReel project looks like.
// The AI, the offline generator, the editor and the renderer all speak this shape.

export const POSES = [
  'idle', 'talk', 'wave', 'point', 'think', 'celebrate', 'sad', 'shrug',
  'walk', 'run', 'jump', 'sit', 'facepalm', 'surprised', 'thumbsup', 'present',
];

export const EXPRESSIONS = ['neutral', 'happy', 'sad', 'angry', 'surprised', 'thinking', 'wink'];

export const PROPS = [
  'none', 'lightbulb', 'phone', 'money', 'heart', 'question', 'exclamation', 'chart-up',
  'chart-down', 'clock', 'globe', 'house', 'book', 'laptop', 'rocket', 'star', 'warning',
  'check', 'cross', 'brain', 'trophy', 'coffee', 'gift', 'lock', 'bank', 'card',
];

export const CAMERAS = ['static', 'zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'shake'];
export const SIDES = ['left', 'center', 'right'];
export const SFX = ['none', 'pop', 'whoosh', 'ding', 'boing', 'thud'];

export const THEMES = ['chalkboard', 'paper', 'neon'];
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
    if (usedSides.has(side)) side = k === 0 ? 'left' : 'right';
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
    music: p.music !== false,
    captions: p.captions !== false,
    watermark: p.watermark !== false,
    scenes: scenes.length ? scenes : [normalizeScene({ narration: 'Hello!' })],
    createdAt: p.createdAt || Date.now(),
    updatedAt: Date.now(),
  };
}
