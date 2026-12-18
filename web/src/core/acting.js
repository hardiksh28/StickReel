// Acting: turn story lines into faces, poses, places and shots that match what happens.
// Used two ways:
//   1) storyFromText(): the user's own story → scenes, with no AI at all (offline or AI busy).
//   2) actOut(): a safety net over the AI's scenes, so a line that says "she burst into tears" never
//      gets a neutral face. It only fills in what was left blank (neutral face, idle/talk pose).
import { normalizeProject } from './schema.js';

// Each cue: words that signal it (English and Hindi), and what the speaker shows.
// Order matters: the first match wins, so stronger, more specific feelings come first.
const CUES = [
  { re: /\b(cr(y|ied|ies|ying)|tears?|sob(bed|bing)?|wept|weep)\b|रो(या|ई|ने|ते|ती)|आँसू/i, expression: 'sad', pose: 'cry' },
  { re: /\b(laugh(ed|ing|s)?|giggl\w*|lol|haha\w*)\b|हँस|हंस/i, expression: 'laughing', pose: 'laugh' },
  { re: /\b(scream\w*|terrif\w*|scared|afraid|fear\w*|panic\w*|horrif\w*|ghost|monster|nervous|trembl\w*|shak(ing|y))\b|डर|घबरा|भूत/i, expression: 'scared', pose: 'scared' },
  { re: /\b(angry|anger|furious|mad at|rage|shout(ed|ing)?|yell(ed|ing)?|hate[sd]?|annoy\w*|irritat\w*)\b|गुस्स|चिल्ला|नाराज़|नाराज/i, expression: 'angry', pose: 'angry' },
  { re: /\b(sudden(ly)?|shock(ed|ing)?|surpris\w*|couldn.?t believe|unbelievable|wow|what\?!|out of nowhere|gasp\w*)\b|अचानक|हैरान|चौंक/i, expression: 'surprised', pose: 'surprised' },
  { re: /\b(danc(e|ed|ing))\b|नाच/i, expression: 'happy', pose: 'dance' },
  { re: /\b(won|win(s|ning)?|celebrat\w*|cheer\w*|hooray|yay|finally did|success\w*|passed|got the job)\b|जीत|सफल|कामयाब/i, expression: 'happy', pose: 'celebrate' },
  { re: /\b(happy|smil(e|ed|ing)|joy\w*|glad|excit\w*|proud|love[sd]?|grin\w*|delight\w*)\b|खुश|मुस्कु|प्यार/i, expression: 'happy', pose: 'talk' },
  { re: /\b(sad|lonely|alone|miss(ed|es)?|lost|fail(ed|s)?|broke|sorry|regret\w*|heartbroken|upset|gave up)\b|दुख|उदास|अकेल|हार/i, expression: 'sad', pose: 'sad' },
  { re: /\b(late|worr(y|ied|ies)|anxious|tense|deadline|in a hurry)\b|देर|चिंता|परेशान/i, expression: 'scared', pose: 'scared' },
  { re: /\b(smug|show(ed)? off|brag\w*|bet you|told you so)\b/i, expression: 'smug', pose: 'crossarms' },
  { re: /\b(sigh(ed)?|ugh|bored|tired|exhaust\w*|again\?)\b|थक|ऊब/i, expression: 'annoyed', pose: 'shrug' },
  { re: /\b(wonder\w*|think(ing)?|thought|idea|plan(ned)?|decid\w*|realiz\w*|figur(e|ed) out|remember\w*)\b|सोच|आइडिया|याद/i, expression: 'thinking', pose: 'think' },
];
const ACTIONS = [
  { re: /\b(ran|run(s|ning)?|rush(ed|ing)?|sprint\w*|chas(e|ed|ing)|raced|hurried|fled|escap\w*)\b|भाग|दौड़/i, pose: 'run' },
  { re: /\b(sneak\w*|snuck|tiptoe\w*|crept|creep\w*|quietly)\b|चुपके/i, pose: 'sneak' },
  { re: /\b(jump(ed|s|ing)?|leap\w*|hopp?(ed|ing)?)\b|कूद/i, pose: 'jump' },
  { re: /\b(walk(ed|s|ing)?|went|go(es|ing)? to|stroll\w*|arriv\w*|came (home|back)|entered|left (the|for))\b|चल(ा|ी|े)|गया|गई|पहुँच/i, pose: 'walk' },
  { re: /\b(sat|sit(s|ting)?|seated)\b|बैठ/i, pose: 'sit' },
  { re: /\b(wav(e|ed|ing)|hello|hi there|bye|goodbye)\b|नमस्ते|अलविदा/i, pose: 'wave' },
  { re: /\b(point(ed|s|ing)?|look,? (at|over)|see that)\b/i, pose: 'point' },
  { re: /\b(facepalm|so stupid|silly me|oh no)\b/i, pose: 'facepalm' },
  { re: /\b(shrug\w*|whatever|who knows|i don.?t know)\b|पता नहीं/i, pose: 'shrug' },
  { re: /\b(thumbs? up|perfect|great job|well done|good job)\b|शाबाश/i, pose: 'thumbsup' },
];
const PLACES = [
  { re: /\b(office|boss|meeting|desk|work(place)?|colleague|job interview|laptop)\b|ऑफिस|दफ्तर|बॉस/i, set: 'office' },
  { re: /\b(school|class(room)?|teacher|exam|homework|student|college|lecture)\b|स्कूल|कक्षा|टीचर|परीक्षा|कॉलेज/i, set: 'classroom' },
  { re: /\b(street|road|bus|car|traffic|city|market|shop|station|auto|taxi)\b|सड़क|बाज़ार|बाजार|बस|गाड़ी|स्टेशन/i, set: 'street' },
  { re: /\b(park|garden|tree|forest|field|outside|picnic|walk in the)\b|पार्क|बगीचा|पेड़|जंगल/i, set: 'park' },
  { re: /\b(home|house|room|sofa|couch|bed|kitchen|tv|living room|mom|dad|family)\b|घर|कमरा|माँ|पापा|परिवार/i, set: 'living-room' },
];

const QUOTE = /["“”«»]|(^|\s)'|'(\s|$)/;

/** What the speaker of a line should look like and do. */
export function readLine(text) {
  const out = {};
  for (const c of CUES) if (c.re.test(text)) { out.expression = c.expression; out.pose = c.pose; break; }
  for (const a of ACTIONS) if (a.re.test(text)) { out.pose = a.pose; break; } // a clear action beats a mood pose
  if (/\?\s*$/.test(text) && !out.expression) out.expression = 'thinking';
  if (/!\s*$/.test(text) && !out.expression) out.expression = 'surprised';
  return out;
}

/** Where a line happens: the place mentioned last wins ("late for the interview, he ran to the bus" → street). */
export function placeFor(text) {
  let best = null, at = -1;
  for (const p of PLACES) {
    const re = new RegExp(p.re.source, 'gi');
    for (const m of text.matchAll(re)) if (m.index > at) { at = m.index; best = p.set; }
  }
  return best;
}

const NOT_NAMES = new Set(['The', 'A', 'An', 'One', 'Once', 'I', 'My', 'It', 'This', 'That', 'There', 'When', 'After', 'Then', 'But', 'And', 'So', 'He', 'She', 'They', 'We', 'You', 'At', 'In', 'On', 'Every', 'Today', 'Yesterday', 'Last', 'Next', 'Wait', 'Hey', 'Oh', 'Yes', 'No']);
/** The main character's name: the first capitalised word that isn't an ordinary sentence opener. */
export function heroName(text) {
  for (const m of String(text).matchAll(/\b([A-Z][a-z]{2,})\b/g)) if (!NOT_NAMES.has(m[1])) return m[1];
  return null;
}

const CALM = new Set(['idle', 'talk']);

/**
 * Safety net over AI scenes: fill a neutral face or a do-nothing pose from what the line says.
 * Never overrides a choice the AI (or the user) actually made.
 */
export function actOut(project) {
  project.scenes = project.scenes.map((s) => {
    const cue = readLine(s.narration);
    const who = s.characters.length > 1 && s.speaker === 1 ? 1 : 0;
    const characters = s.characters.map((c, i) => {
      if (i !== who) return c;
      return {
        ...c,
        expression: c.expression === 'neutral' && cue.expression ? cue.expression : c.expression,
        pose: CALM.has(c.pose) && cue.pose ? cue.pose : c.pose,
      };
    });
    return { ...s, characters };
  });
  return project;
}

/** Split a story into sentences, keeping quoted speech together. */
export function sentences(text) {
  const clean = String(text || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
  const parts = (clean.match(/[^.!?।\n]+(?:[.!?।]+["”']?|\n|$)/g) || [clean]).map((x) => x.trim()).filter((x) => x.replace(/[^\p{L}\p{N}]/gu, '').length > 1);
  // "Wait for me!" he shouted. → one line: a piece starting in lower case belongs to the one before.
  const out = [];
  for (const x of parts) { if (out.length && /^[a-z]/.test(x)) out[out.length - 1] += ` ${x}`; else out.push(x); }
  return out;
}

/**
 * The user's own story → a ready-to-edit project, without AI. Their words become the narration,
 * a few sentences per scene; quoted speech becomes dialogue between two characters.
 */
export function storyFromText(text, opts = {}) {
  const sents = sentences(text);
  // Every sentence is kept. One sentence per scene reads best; very long stories pair them up (max 18 scenes).
  const per = Math.max(1, Math.ceil(sents.length / 18));
  const lines = [];
  for (let i = 0; i < sents.length; i += per) {
    const chunk = sents.slice(i, i + per);
    const q = chunk.findIndex((x) => QUOTE.test(x));
    if (q > 0) { lines.push(chunk.slice(0, q).join(' ')); lines.push(chunk.slice(q).join(' ')); } // speech gets its own scene
    else lines.push(chunk.join(' '));
  }
  const hero = heroName(text);
  // The hero's pronoun, so "She laughed" can be told apart from "He laughed".
  const pron = (text.match(/\b(he|she)\b/i)?.[1] || '').toLowerCase();
  /** Who a narrated sentence is about: 0 = the hero, 1 = the other person. */
  const subjectOf = (line) => {
    const first = line.replace(/^[^A-Za-z]+/, '').split(/[\s,]+/)[0] || '';
    const low = first.toLowerCase();
    if (first === hero || low === 'i' || (pron && low === pron)) return 0;
    if (['the', 'a', 'an', 'his', 'her', 'their'].includes(low)) return 1;
    if ((low === 'he' || low === 'she') && pron && low !== pron) return 1;
    if (/^[A-Z][a-z]{2,}$/.test(first) && !NOT_NAMES.has(first) && first !== hero) return 1;
    return 0;
  };
  const hasDialogue = lines.some((l) => QUOTE.test(l));
  let place = placeFor(lines[0] || '') || placeFor(text) || 'none';
  let lastQuoted = false, speaker = 0;
  const scenes = lines.slice(0, 20).map((line, i) => {
    const quoted = QUOTE.test(line);
    if (!quoted) place = placeFor(line) || place; // what people say doesn't move the scene
    if (quoted) {
      // Who talks: the hero if named, someone else if another name is attributed, otherwise speakers take turns.
      const names = [...line.matchAll(/\b([A-Z][a-z]{2,})\b/g)].map((m) => m[1]).filter((n) => !NOT_NAMES.has(n));
      if (hero && names.includes(hero)) speaker = 0;
      else if (names.length) speaker = 1;
      else speaker = lastQuoted ? 1 - speaker : 0;
    } else speaker = 0;
    lastQuoted = quoted;
    const cue = readLine(line);
    const actor = quoted ? speaker : subjectOf(line); // who shows this line's feeling or action
    const duo = (hasDialogue && i > 0) || actor === 1;
    const acting = { pose: cue.pose || (i === 0 ? 'wave' : 'talk'), expression: cue.expression || (i === 0 && !cue.pose ? 'happy' : 'neutral') };
    // The listener reacts to strong moments instead of standing still.
    const react = ['scared', 'surprised', 'angry'].includes(cue.expression) ? { pose: 'surprised', expression: 'surprised' } : cue.expression === 'laughing' ? { pose: 'laugh', expression: 'laughing' } : cue.expression === 'sad' ? { pose: 'idle', expression: 'sad' } : { pose: 'idle', expression: 'neutral' };
    const chars = duo
      ? (actor === 1 ? [{ ...react, side: 'left' }, { ...acting, side: 'right' }] : [{ ...acting, side: 'left' }, { ...react, side: 'right' }])
      : [{ ...acting, side: 'center' }];
    const strong = ['scared', 'surprised', 'angry', 'laughing'].includes(cue.expression) || cue.pose === 'cry';
    const moving = ['run', 'walk', 'sneak'].includes(acting.pose);
    return {
      narration: line.slice(0, 400),
      onScreenText: i === 0 ? (opts.title || '').slice(0, 40) : '',
      characters: chars,
      speaker: duo ? speaker : 0,
      set: place,
      // close-up frames the speaker; when the moment belongs to the other person, show their face instead
      camera: i === 0 ? 'zoom-in' : moving ? 'static' : cue.expression === 'surprised' ? 'shake' : strong || (duo && quoted) ? (actor === (duo ? speaker : 0) ? 'close-up' : 'reaction') : 'static',
      sfx: cue.expression === 'surprised' ? 'boing' : cue.pose === 'celebrate' ? 'ding' : moving && acting.pose === 'run' ? 'whoosh' : 'none',
      prop: /\b(idea|realiz\w*)\b/i.test(line) ? 'lightbulb' : /\b(phone|call(ed)?|message|text(ed)?)\b/i.test(line) ? 'phone' : /\b(money|salary|rupees?|paid|pay)\b/i.test(line) ? 'money' : 'none',
    };
  });
  const title = (opts.title || '').trim() || (hero ? `${hero}'s story` : lines[0]?.slice(0, 60)) || 'My story';
  return normalizeProject({ ...opts, format: 'story', storySource: 'mine', storyText: text, title, topic: title, scenes });
}
