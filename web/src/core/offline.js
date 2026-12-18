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


const FORMAT_BANKS = {
  quiz: [
    { n: 'Think you know {t}? Let\'s find out!', p: 'point', e: 'happy', prop: 'question', txt: 'Quiz time!', sfx: 'pop', cam: 'zoom-in' },
    { n: 'Question one. Which of these is true?', p: 'think', e: 'thinking', prop: 'none', txt: 'Q1', sfx: 'none', quiz: { question: 'Which is true?', options: ['It is very old', 'It was invented last year', 'Nobody uses it', 'It is illegal'], answer: 0 } },
    { n: 'It is very old! Question two. How fast can you learn the basics?', p: 'think', e: 'thinking', prop: 'none', txt: 'Q2', sfx: 'none', quiz: { question: 'How fast can you learn it?', options: ['Ten years', 'A few days', 'Never', 'One second'], answer: 1 } },
    { n: 'A few days is enough to start. Last one. Who can learn it?', p: 'think', e: 'thinking', prop: 'none', txt: 'Q3', sfx: 'none', quiz: { question: 'Who can learn it?', options: ['Only experts', 'Only kids', 'Anyone', 'Nobody'], answer: 2 } },
    { n: 'Anyone can! How many did you get right? Follow for more quizzes!', p: 'celebrate', e: 'happy', prop: 'trophy', txt: 'Score?', sfx: 'ding', cam: 'zoom-out' },
  ],
  story: [
    { n: 'This is the story of Sam and {t}.', p: 'wave', e: 'happy', prop: 'book', txt: 'Story time', sfx: 'pop', cam: 'zoom-in' },
    { n: 'Sam ignored it at first. Big mistake.', p: 'shrug', e: 'neutral', prop: 'none', txt: 'Day one', sfx: 'none' },
    { n: 'Then one day, everything went wrong.', p: 'surprised', e: 'surprised', prop: 'warning', txt: 'Uh oh', sfx: 'thud', cam: 'shake' },
    { n: 'So Sam finally learned how it really works.', p: 'think', e: 'thinking', prop: 'lightbulb', txt: 'The lesson', sfx: 'ding' },
    { n: 'And life got a whole lot easier.', p: 'celebrate', e: 'happy', prop: 'star', txt: 'Happy ending', sfx: 'pop' },
    { n: 'Be like Sam, just a little earlier. Follow for more stories!', p: 'wave', e: 'wink', prop: 'heart', txt: 'Follow!', sfx: 'pop', cam: 'zoom-out' },
  ],
  versus: [
    { n: '{T}: which side wins?', p: 'point', e: 'surprised', prop: 'question', txt: 'Which wins?', sfx: 'pop', cam: 'zoom-in', two: ['point', 'shrug'] },
    { n: 'Option A looks easy and fast at first.', p: 'present', e: 'happy', prop: 'check', txt: 'Option A', sfx: 'none', two: ['present', 'idle'] },
    { n: 'Option B takes more effort up front.', p: 'idle', e: 'neutral', prop: 'clock', txt: 'Option B', sfx: 'none', two: ['idle', 'present'] },
    { n: 'But over time, the difference adds up.', p: 'think', e: 'thinking', prop: 'chart-up', txt: 'Over time', sfx: 'whoosh', two: ['think', 'thumbsup'] },
    { n: 'The winner depends on what you want most.', p: 'shrug', e: 'neutral', prop: 'trophy', txt: 'The verdict', sfx: 'ding', two: ['shrug', 'celebrate'] },
    { n: 'Which side are you on? Comment and follow!', p: 'wave', e: 'wink', prop: 'heart', txt: 'Your pick?', sfx: 'pop', cam: 'zoom-out', two: ['wave', 'wave'] },
  ],
  // Skits: two characters, every line is dialogue. s = who speaks (0 left, 1 right), f = [left face, right face].
  skit: [
    { n: 'Okay, I finally understand {t}.', s: 0, two: ['crossarms', 'idle'], f: ['smug', 'neutral'], txt: '{T}', cam: 'static' },
    { n: 'Really? Then explain it to me.', s: 1, two: ['idle', 'crossarms'], f: ['neutral', 'smug'], cam: 'close-up' },
    { n: 'Easy. It is all about doing the basics every day.', s: 0, two: ['talk', 'think'], f: ['happy', 'thinking'], cam: 'close-up' },
    { n: 'Wait, that is it? No secret trick?', s: 1, two: ['idle', 'surprised'], f: ['neutral', 'surprised'], cam: 'close-up' },
    { n: 'Nope. Small steps, done often, beat one big effort.', s: 0, two: ['present', 'idle'], f: ['happy', 'neutral'], cam: 'close-up' },
    { n: 'Then why did you skip it all week?', s: 1, two: ['surprised', 'point'], f: ['surprised', 'smug'], cam: 'reaction', sfx: 'boing' },
    { n: 'Umm. Well. About that.', s: 0, two: ['scared', 'point'], f: ['scared', 'smug'], cam: 'close-up' },
    { n: 'Starting tomorrow. Definitely tomorrow.', s: 0, two: ['shrug', 'facepalm'], f: ['annoyed', 'laughing'], cam: 'static', sfx: 'thud' },
  ],
  myth: [
    { n: 'Three myths about {t} you probably believe.', p: 'surprised', e: 'surprised', prop: 'warning', txt: '3 myths', sfx: 'pop', cam: 'zoom-in' },
    { n: 'Myth one: it is only for experts. Not true.', p: 'facepalm', e: 'sad', prop: 'cross', txt: 'Myth #1', sfx: 'thud' },
    { n: 'Myth two: it takes forever. Small steps work.', p: 'point', e: 'neutral', prop: 'clock', txt: 'Myth #2', sfx: 'whoosh' },
    { n: 'Myth three: you have to do it perfectly. Nope.', p: 'shrug', e: 'happy', prop: 'cross', txt: 'Myth #3', sfx: 'whoosh' },
    { n: 'The fact: anyone can start today.', p: 'thumbsup', e: 'happy', prop: 'check', txt: 'The fact', sfx: 'ding' },
    { n: 'Share this with someone who needs it!', p: 'wave', e: 'wink', prop: 'heart', txt: 'Share it', sfx: 'pop', cam: 'zoom-out' },
  ],
  top5: [
    { n: 'Five things to know about {t}.', p: 'present', e: 'happy', prop: 'star', txt: 'Top 5', sfx: 'pop', cam: 'zoom-in' },
    { n: 'Number five: it is simpler than it sounds.', p: 'point', e: 'neutral', prop: 'lightbulb', txt: '#5', sfx: 'whoosh' },
    { n: 'Number four: timing matters more than you think.', p: 'think', e: 'thinking', prop: 'clock', txt: '#4', sfx: 'whoosh' },
    { n: 'Number three: small habits beat big plans.', p: 'walk', e: 'happy', prop: 'chart-up', txt: '#3', sfx: 'whoosh' },
    { n: 'Number two: most people skip the basics.', p: 'facepalm', e: 'sad', prop: 'warning', txt: '#2', sfx: 'thud' },
    { n: 'And number one: just start. Follow for more!', p: 'celebrate', e: 'happy', prop: 'trophy', txt: '#1', sfx: 'ding', cam: 'zoom-out' },
  ],
};

export function offlineScript({ topic, length = 30, language = 'en', ...rest }) {
  const T = (topic || 'this').trim().replace(/[?.!]+$/, '');
  const t = T.charAt(0).toLowerCase() + T.slice(1);
  const bank = language === 'hi' ? HI : (FORMAT_BANKS[rest.format] || EN);
  const want = Math.max(4, Math.min(bank.length, Math.round(length / 5)));
  // keep hook + ending, sample the middle
  const middle = rest.format === 'skit' ? bank.slice(1, -2).slice(0, Math.max(1, want - 3)).concat(bank.slice(-2, -1)) : bank.slice(1, -1).slice(0, want - 2);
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
      onScreenText: fill(b.txt || '').slice(0, 40),
      characters: b.two ? [{ pose: b.two[0], expression: b.f?.[0] || b.e, side: 'left' }, { pose: b.two[1], expression: b.f?.[1] || 'neutral', side: 'right' }] : [{ pose: b.p, expression: b.e, side: 'center' }],
      prop: b.prop || 'none',
      ...(b.s != null ? { speaker: b.s } : {}),
      ...(rest.format === 'skit' ? { set: 'living-room' } : {}),
      ...(b.quiz ? { interactive: { kind: 'quiz', seconds: 5, ...b.quiz } } : {}),
      camera: b.cam || 'static',
      sfx: b.sfx || 'none',
    })),
  });
}
