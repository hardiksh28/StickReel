// Zero-cost fallback: builds a reasonable hook → story → payoff script from a topic
// with no AI at all. Used when the API is unreachable or the daily free quota is spent.
import { normalizeProject } from './schema.js';

const EN = [
  { n: "Let's talk about {t}. Most people get it completely wrong.", p: 'surprised', e: 'surprised', prop: 'question', txt: '{T}?', sfx: 'pop', cam: 'zoom-in' },
  { n: 'Meet Sam. Sam had no idea about {t}. Let\'s fix that.', p: 'wave', e: 'happy', prop: 'none', txt: 'Meet Sam', sfx: 'none' },
  { n: 'Here is the first thing to know. It all starts with one basic idea.', p: 'point', e: 'neutral', prop: 'lightbulb', txt: 'Step 1', sfx: 'ding' },
  { n: 'Then things get interesting, because every piece depends on the one before it.', p: 'present', e: 'thinking', prop: 'chart-up', txt: 'Step 2', sfx: 'whoosh' },
  { n: 'This is where most people mess up. They skip the boring part.', p: 'facepalm', e: 'sad', prop: 'warning', txt: 'The mistake', sfx: 'thud' },
  { n: 'Do it the right way and everything suddenly clicks into place.', p: 'thumbsup', e: 'happy', prop: 'check', txt: 'The fix', sfx: 'ding' },
  { n: 'And the best part? Anyone can learn it in a few minutes a day.', p: 'celebrate', e: 'happy', prop: 'star', txt: 'Anyone can', sfx: 'pop' },
  { n: "Now you know more about {t} than most people. Follow for more!", p: 'wave', e: 'wink', prop: 'heart', txt: 'Follow!', sfx: 'pop', cam: 'zoom-out' },
];

const HI = [
  { n: 'क्या आपने कभी {T} के बारे में सोचा है? ज़्यादातर लोग इसे गलत समझते हैं।', p: 'surprised', e: 'surprised', prop: 'question', txt: '{T}?', sfx: 'pop', cam: 'zoom-in' },
  { n: 'ये है सैम। सैम को लगता था कि {t} आसान है।', p: 'wave', e: 'happy', prop: 'none', txt: 'सैम', sfx: 'none' },
  { n: 'सबसे पहली बात, सब कुछ एक छोटे से आइडिया से शुरू होता है।', p: 'point', e: 'neutral', prop: 'lightbulb', txt: 'पहला कदम', sfx: 'ding' },
  { n: 'फिर असली मज़ा शुरू होता है, क्योंकि हर हिस्सा पिछले पर टिका है।', p: 'present', e: 'thinking', prop: 'chart-up', txt: 'दूसरा कदम', sfx: 'whoosh' },
  { n: 'यहीं पर ज़्यादातर लोग गलती करते हैं।', p: 'facepalm', e: 'sad', prop: 'warning', txt: 'गलती', sfx: 'thud' },
  { n: 'सही तरीके से करो, तो सब कुछ समझ आ जाता है।', p: 'thumbsup', e: 'happy', prop: 'check', txt: 'सही तरीका', sfx: 'ding' },
  { n: 'अब आप {t} के बारे में ज़्यादातर लोगों से ज़्यादा जानते हैं। फ़ॉलो करें!', p: 'wave', e: 'wink', prop: 'heart', txt: 'फ़ॉलो करें!', sfx: 'pop', cam: 'zoom-out' },
];

export function offlineScript({ topic, length = 30, language = 'en', ...rest }) {
  const T = (topic || 'this').trim().replace(/[?.!]+$/, '');
  const t = T.charAt(0).toLowerCase() + T.slice(1);
  const bank = language === 'hi' ? HI : EN;
  const want = Math.max(4, Math.min(bank.length, Math.round(length / 5)));
  // keep hook + ending, sample the middle
  const middle = bank.slice(1, -1).slice(0, want - 2);
  const chosen = [bank[0], ...middle, bank[bank.length - 1]];
  const fill = (s) => s.replaceAll('{T}', T).replaceAll('{t}', t);
  return normalizeProject({
    ...rest,
    topic: T,
    length,
    language,
    title: T,
    scenes: chosen.map((b) => ({
      narration: fill(b.n),
      onScreenText: fill(b.txt).slice(0, 40),
      characters: [{ pose: b.p, expression: b.e, side: 'center' }],
      prop: b.prop,
      camera: b.cam || 'static',
      sfx: b.sfx,
    })),
  });
}
