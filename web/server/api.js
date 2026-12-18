// StickReel API — one Cloudflare Worker (free plan: 100k requests/day) that
//   1) serves the built web app as static assets, and
//   2) turns topics into scene-by-scene stickman scripts via a chain of FREE LLM tiers.
// Provider order is configurable; any provider without a key is skipped.
import { POSES, EXPRESSIONS, PROPS, CAMERAS, SFX, SETS } from '../src/core/schema.js';
import ICONS from './simple-icons.js';

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...extra } });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (!url.pathname.startsWith('/api/')) return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });

    try {
      if (url.pathname === '/api/health') return json({ ok: true, providers: activeProviders(env).map((p) => p.name), tts: !!env.GEMINI_API_KEY, payments: paymentsReady(env), price: env.PASS_PRICE_LABEL || '$1' }, 200, cors);
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, cors);

      const ip = request.headers.get('cf-connecting-ip') || (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'anon';
      const isTTS = url.pathname === '/api/tts';
      const isVisuals = url.pathname === '/api/visuals';
      if (!(await allow(isTTS ? `tts:${ip}` : isVisuals ? `vis:${ip}` : ip, env, isTTS ? 40 : isVisuals ? 40 : 8))) return json({ error: 'Too many requests. Wait a minute and try again.' }, 429, cors);
      const body = await request.json().catch(() => ({}));
      if (env.TURNSTILE_SECRET && !(await verifyTurnstile(body.turnstileToken, ip, env))) return json({ error: 'Bot check failed' }, 403, cors);

      if (url.pathname === '/api/visuals') return await handleVisuals(body, env, cors);
      if (url.pathname === '/api/script') return await handleScript(body, env, ctx, cors);
      if (url.pathname === '/api/scene') return await handleScene(body, env, cors);
      if (isTTS) return await handleTTS(body, env, cors);
      if (url.pathname === '/api/storyboard') return await handleStoryboard(body, env, cors);
      if (url.pathname === '/api/pass/checkout') return await passCheckout(body, env, cors, url);
      if (url.pathname === '/api/pass/claim') return await passClaim(body, env, cors);
      if (url.pathname === '/api/pass/verify') return await passVerify(body, env, cors);
      return json({ error: 'Not found' }, 404, cors);
    } catch (err) {
      console.error(err);
      return json({ error: err.publicMessage || 'Something went wrong' }, err.status || 500, cors);
    }
  },
};

// ---------------- handlers ----------------

async function handleScript(body, env, ctx, cors) {
  const story = typeof body.story === 'string' ? body.story.replace(/\r/g, '').trim().slice(0, 5000) : '';
  if (story) return handleOwnStory(body, story, env, cors);
  const topic = String(body.topic || '').trim().slice(0, 200);
  if (topic.length < 3) return json({ error: 'Topic is too short' }, 400, cors);
  const length = [30, 45, 60, 90].includes(+body.length) ? +body.length : 30;
  const language = body.language === 'hi' ? 'hi' : 'en';
  const tone = String(body.tone || 'curious, punchy, friendly').slice(0, 60);
  const format = FORMAT_RULES[body.format] ? body.format : 'explainer';

  // Cache identical requests for a day: saves free quota when many users try the same example topic.
  const cacheKey = new Request(`https://cache.stickreel/script?${new URLSearchParams({ topic: topic.toLowerCase(), length, language, tone, format, v: '3' })}`);
  const cache = typeof caches !== 'undefined' && caches.default ? caches.default : null; // Cloudflare only
  const hit = cache ? await cache.match(cacheKey) : null;
  if (hit) return new Response(hit.body, { headers: { ...JSON_HEADERS, ...cors, 'x-cache': 'HIT' } });

  const scenes = Math.max(4, Math.min(18, Math.round(length / 5)));
  const words = Math.round(length * (language === 'hi' ? 2.2 : 2.5));
  const { data, provider } = await complete(env, systemPrompt(language), userPrompt({ topic, length, scenes, words, tone, format }));
  if (data?.error === 'unsafe') return json({ error: 'That topic isn\'t something StickReel can make a video about. Try a different one.' }, 422, cors);
  const project = sanitizeProject(data, scenes);
  const res = json({ project, provider }, 200, cors);
  if (cache) ctx?.waitUntil?.(cache.put(cacheKey, new Response(JSON.stringify({ project, provider }), { headers: { ...JSON_HEADERS, 'cache-control': 'public, max-age=86400' } })));
  return res;
}

// The user's own story: keep their plot and words, and direct it (who is on screen, how they feel, what they do).
// Never cached: it's personal writing.
async function handleOwnStory(body, story, env, cors) {
  if (story.length < 40) return json({ error: 'Your story is too short. Write at least a few sentences.' }, 400, cors);
  const length = [30, 45, 60, 90].includes(+body.length) ? +body.length : 30;
  const language = body.language === 'hi' || /[\u0900-\u097F]/.test(story) ? 'hi' : 'en';
  const storyWords = story.split(/\s+/).length;
  // Long stories keep their words and simply make a longer video (up to 18 scenes).
  const sentenceCount = (story.match(/[^.!?।\n]+[.!?।]*/g) || []).filter((x) => x.trim().length > 2).length;
  const scenes = Math.max(4, Math.min(18, Math.max(Math.round(length / 5), Math.round(storyWords / 18), sentenceCount)));
  const prompt = `Format: ${FORMAT_RULES.story}
This is the person's OWN story. Turn it into exactly ${scenes} scenes.
- Keep their plot, names, order of events and ending, including the very last sentence. Use their own words for the narration wherever you can; only trim or lightly smooth sentences so each scene is 1-2 short spoken sentences. Never add new events, morals or facts they did not write.
- Write in the same language as the story.
- title: a short title taken from the story.
Their story, between the markers:
<<<STORY
${story}
STORY>>>
Return the JSON now.`;
  const { data, provider } = await complete(env, systemPrompt(language), prompt);
  if (data?.error === 'unsafe') return json({ error: 'That story isn\'t something StickReel can make a video about.' }, 422, cors);
  const project = sanitizeProject(data, scenes);
  return json({ project, provider }, 200, cors);
}

async function handleScene(body, env, cors) {
  const topic = String(body.topic || '').slice(0, 200);
  const language = body.language === 'hi' ? 'hi' : 'en';
  const index = Math.max(0, Math.min(30, +body.index || 0));
  const note = String(body.note || 'make it better').slice(0, 200);
  const outline = (Array.isArray(body.scenes) ? body.scenes : []).slice(0, 20)
    .map((s, i) => `${i + 1}. ${String(s.narration || '').slice(0, 300)}`).join('\n');
  const current = JSON.stringify(body.current || {}).slice(0, 1500);
  const prompt = `Video topic: "${topic}".\nFull script outline:\n${outline}\n\nRewrite ONLY scene ${index + 1}. Current scene JSON: ${current}\nDirector's note: "${note}".\nKeep the narration length similar and keep it flowing with the scenes around it.\nReturn JSON: {"scene": <one scene object>}`;
  const { data, provider } = await complete(env, systemPrompt(language), prompt);
  const scene = sanitizeScene(data.scene || data);
  return json({ scene, provider }, 200, cors);
}

// ---------------- storyboard for an uploaded voiceover ----------------
// The words are fixed (they come from the user's audio); the AI only directs the visuals.
async function handleStoryboard(body, env, cors) {
  const language = body.language === 'hi' ? 'hi' : 'en';
  const lines = (Array.isArray(body.scenes) ? body.scenes : []).slice(0, 40).map((x) => String(x?.narration || '').slice(0, 400));
  if (!lines.length) return json({ error: 'No lines to storyboard' }, 400, cors);
  const prompt = `These are the narration lines of a stickman video, in order. The words are final; do NOT change them.\n${lines.map((l, i) => `${i + 1}. ${l}`).join('\n')}\n\nFor EACH line return a scene object with onScreenText, characters, prop, camera, sfx and an optional visual (no narration field). Return JSON: {"title": string, "scenes": [ ...exactly ${lines.length} objects in the same order... ]}`;
  const { data, provider } = await complete(env, systemPrompt(language), prompt);
  const visuals = Array.isArray(data?.scenes) ? data.scenes : [];
  const scenes = lines.map((narration, i) => ({ ...sanitizeScene({ ...(visuals[i] || {}), narration }), narration }));
  return json({ title: clip(data?.title, 80), scenes, provider }, 200, cors);
}

// ---------------- Scene visuals (free-to-use logos and photos) ----------------
// Logos come from Simple Icons (CC0 brand icons, bundled index); everything else from Wikimedia Commons
// (searched in the browser, see src/core/commons.js), where every file has a free license recorded with it. We never pull from general image search:
// those images are mostly copyrighted and would get users' videos taken down.
const SI_CDN = `https://cdn.jsdelivr.net/npm/simple-icons@${ICONS.version}/icons/`;
const normName = (x) => String(x).toLowerCase().replace(/[^a-z0-9]+/g, '');
const ICON_BY_NAME = new Map();
for (const [title, slug, hex] of ICONS.icons) { ICON_BY_NAME.set(normName(title), { title, slug, hex }); if (!ICON_BY_NAME.has(slug)) ICON_BY_NAME.set(slug, { title, slug, hex }); }
const visualCache = new Map(); // query -> { at, results }
function logoMatches(query) {
  const q = normName(query);
  if (!q) return [];
  const exact = ICON_BY_NAME.get(q);
  const out = exact ? [exact] : [];
  if (out.length < 3) for (const [k, v] of ICON_BY_NAME) { if (out.length >= 3) break; if (k !== q && k.startsWith(q) && !out.includes(v)) out.push(v); }
  return out.map((i) => ({ kind: 'logo', exact: i === exact, title: i.title, url: `${SI_CDN}${i.slug}.svg`, thumb: `${SI_CDN}${i.slug}.svg`, color: `#${i.hex}`,
    license: 'CC0', credit: `${i.title} logo via Simple Icons`, source: 'https://simpleicons.org' }));
}

async function handleVisuals(body, env, cors) {
  const type = body.type === 'photo' ? 'photo' : 'logo';
  const query = clip(String(body.query || ''), 60).replace(/[^\p{L}\p{N} .&+'-]/gu, '').trim();
  if (!query) return json({ error: 'Type what to look for.' }, 400, cors);
  const key = `${type}:${query.toLowerCase()}`;
  const hit = visualCache.get(key);
  if (hit && Date.now() - hit.at < 6 * 3600e3) return json({ results: hit.results, cached: true }, 200, cors);
  // Brand logos only. Photos and other logos are searched on Wikimedia Commons from the visitor's browser
  // (src/core/commons.js): Commons limits shared server addresses, but not individual visitors.
  const results = type === 'logo' ? logoMatches(query) : [];
  if (visualCache.size > 500) visualCache.clear();
  visualCache.set(key, { at: Date.now(), results });
  return json({ results }, 200, cors);
}

// ---------------- Week Pass (Dodo Payments) ----------------
// Stateless: the server confirms the payment with Dodo, then signs a pass token
// {pid, exp}. Expiry is fixed from the payment's own timestamp, so re-claiming
// the same payment never extends it. No database needed.
const PASS_DAYS = 7;
const paymentsReady = (env) => !!(env.DODO_API_KEY && env.DODO_PRODUCT_ID && env.PASS_SECRET);
const dodoBase = (env) => (env.DODO_MODE === 'live' ? 'https://live.dodopayments.com' : 'https://test.dodopayments.com');

async function dodo(env, path, init = {}) {
  const r = await timedFetch(`${dodoBase(env)}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${env.DODO_API_KEY}`, 'content-type': 'application/json', ...(init.headers || {}) },
  }, 20000);
  return r.json();
}

async function passCheckout(body, env, cors, url) {
  if (!paymentsReady(env)) return json({ error: 'Payments aren\'t switched on yet. Check back soon.' }, 503, cors);
  const origin = env.SITE_URL || `${url.protocol}//${url.host}`;
  const email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email || '') ? body.email : undefined;
  const d = await dodo(env, '/checkouts', {
    method: 'POST',
    body: JSON.stringify({
      product_cart: [{ product_id: env.DODO_PRODUCT_ID, quantity: 1 }],
      return_url: `${origin}/pricing.html?return=1`,
      ...(email ? { customer: { email } } : {}),
      metadata: { product: 'week_pass' },
    }),
  });
  if (!d?.checkout_url) throw Object.assign(new Error(`dodo checkout: ${JSON.stringify(d).slice(0, 200)}`), { status: 502, publicMessage: 'Couldn\'t open checkout. Try again in a minute.' });
  return json({ checkout_url: d.checkout_url, session_id: d.session_id }, 200, cors);
}

async function passClaim(body, env, cors) {
  if (!paymentsReady(env)) return json({ error: 'Payments aren\'t switched on yet.' }, 503, cors);
  const paymentId = String(body.payment_id || '').slice(0, 100);
  const sessionId = String(body.session_id || '').slice(0, 100);
  if (!paymentId && !sessionId) return json({ error: 'Missing payment reference' }, 400, cors);
  let pay = null;
  if (paymentId) pay = await dodo(env, `/payments/${encodeURIComponent(paymentId)}`).catch(() => null);
  if ((!pay || !pay.status) && sessionId) {
    const sess = await dodo(env, `/checkouts/${encodeURIComponent(sessionId)}`).catch(() => null);
    if (sess?.payment_id) pay = { payment_id: sess.payment_id, status: sess.payment_status, created_at: sess.created_at };
  }
  const status = pay?.status || pay?.payment_status;
  if (status !== 'succeeded') return json({ error: status === 'processing' ? 'Your payment is still processing. Try again in a minute.' : 'We couldn\'t confirm this payment.' }, 402, cors);
  const pid = pay.payment_id || paymentId;
  const paidAt = Date.parse(pay.created_at || '') || Date.now();
  const exp = paidAt + PASS_DAYS * 864e5;
  if (exp < Date.now()) return json({ error: 'This pass has already expired.' }, 410, cors);
  return json({ token: await signPass({ pid, exp }, env.PASS_SECRET), exp }, 200, cors);
}

async function passVerify(body, env, cors) {
  const data = env.PASS_SECRET ? await verifyPass(String(body.token || ''), env.PASS_SECRET) : null;
  if (!data || data.exp < Date.now()) return json({ valid: false }, 200, cors);
  return json({ valid: true, exp: data.exp }, 200, cors);
}

const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function hmac(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}
export async function signPass(payload, secret) {
  const body = b64u(new TextEncoder().encode(JSON.stringify(payload)));
  return `${body}.${await hmac(secret, body)}`;
}
export async function verifyPass(token, secret) {
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = await hmac(secret, body);
  if (expected.length !== sig.length) return null;
  let diff = 0; for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff) return null;
  try { return JSON.parse(new TextDecoder().decode(fromB64u(body))); } catch { return null; }
}

// ---------------- online voice (Gemini TTS, 100+ languages incl. Hindi) ----------------

const TTS_VOICES = ['Kore', 'Sulafat', 'Aoede', 'Leda', 'Despina', 'Gacrux', 'Puck', 'Sadaltager', 'Charon', 'Achird', 'Fenrir', 'Algenib',
  'Zephyr', 'Orus', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Erinome', 'Rasalgethi', 'Laomedeia', 'Achernar',
  'Alnilam', 'Schedar', 'Pulcherrima', 'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia'];

const TTS_STYLE = {
  en: 'Narrate like a popular YouTube explainer creator: friendly, clear and confident, with natural rises and falls in pitch, light emphasis on key words, and a lively but unhurried pace. Sound human, never robotic or monotone.',
  hi: 'स्वाभाविक, बातचीत वाली हिंदी में बोलें, जैसे कोई लोकप्रिय भारतीय YouTube एक्सप्लेनर। Speak natural conversational Hindi like a popular Indian YouTube explainer: warm, clear and expressive, with correct Hindi pronunciation; say English words such as UPI, app or bank the way Indians naturally say them. Lively but unhurried, never robotic.',
};
const TTS_FORMAT = {
  story: ' Tell it like a storyteller, building a little suspense before the turning point. When the line is a character speaking, act it out with real feeling instead of narrating it.',
  quiz: ' Sound like an excited quiz host who wants the viewer to guess.',
  top5: ' Use punchy countdown energy.',
  myth: ' Sound playful and a little surprised when busting each myth.',
  versus: ' Sound fair and curious, like a friendly debate host.',
  skit: ' Act the line like a character in a short comedy sketch: casual, expressive and natural, with comic timing. Never sound like a narrator.',
};

const ttsCooldown = new Map(); // model -> time its free quota is expected back (per server instance)

async function handleTTS(body, env, cors) {
  if (!env.GEMINI_API_KEY) return json({ error: 'The online voice isn\'t set up on this server.' }, 503, cors);
  // One line (`text`) or a whole script (`texts`) in one take, scenes separated by long pauses.
  const parts = (Array.isArray(body.texts) ? body.texts : [body.text]).map((t) => String(t || '').trim().slice(0, 600)).filter(Boolean).slice(0, 30);
  if (!parts.length) return json({ error: 'No text to speak' }, 400, cors);
  const text = parts.join('\n<long pause>\n').slice(0, 6000);
  const voice = TTS_VOICES.includes(body.voice) ? body.voice : 'Kore';
  const lang = body.language === 'hi' ? 'hi' : 'en';
  const style = TTS_STYLE[lang] + (TTS_FORMAT[body.format] || '');
  const models = [env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts', env.GEMINI_TTS_FALLBACK_MODEL || 'gemini-3.8-flash-lite-tts'];
  let lastErr; let quota = 0; let tried = 0;
  for (const [idx, model] of [...new Set(models)].entries()) {
    // Skip a model this server instance already saw run out of free quota (saves a slow, doomed request).
    if ((ttsCooldown.get(model) || 0) > Date.now()) { quota++; tried++; continue; }
    tried++;
    try {
      const r = await timedFetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify({
          model,
          input: [{ type: 'user_input', content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style }] }] }],
          response_format: { type: 'audio', mime_type: 'audio/wav' },
          generation_config: { speech_config: [{ voice }] },
        }),
      }, idx === 0 ? 38000 : 20000); // stays inside Vercel's 60 s function limit
      const audio = findAudio(await r.json());
      if (audio) return json({ audio: audio.data, mime: audio.mime || 'audio/wav', model, parts: parts.length }, 200, cors);
      lastErr = new Error('no audio in TTS response');
    } catch (e) {
      lastErr = e;
      if (e.http === 429) {
        quota++;
        const daily = /per day/i.test(e.message);
        const m = /retry in (?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i.exec(e.message) || [];
        const wait = ((+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)) * 1000 || (daily ? 3600e3 : 30e3);
        ttsCooldown.set(model, Date.now() + Math.min(wait, 6 * 3600e3));
        console.info(`[tts] ${model} out of free quota (${daily ? 'daily' : 'per-minute'}), cooling down ${Math.round(wait / 1000)}s`);
      } else console.warn(`[tts] ${model} failed:`, e.message);
    }
  }
  if (quota && quota === tried) {
    // Not a crash: the free voice quota is used up. Tell the app so it stops asking and falls back.
    return json({ error: 'Today\'s free online-voice limit is used up. English videos switch to an on-device voice; for Hindi, try again later or upload your own voiceover.', quota: true }, 429, cors);
  }
  throw Object.assign(lastErr || new Error('tts failed'), { status: 502, publicMessage: 'The online voice is busy right now. Try again in a minute, or pick an on-device voice.' });
}

// Tolerant search for base64 audio in Interactions (steps[].content[]) or generateContent (inlineData) shapes.
function findAudio(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 8) return null;
  if (node.type === 'audio' && typeof node.data === 'string') return { data: node.data, mime: node.mime_type };
  if (node.inlineData?.data) return { data: node.inlineData.data, mime: node.inlineData.mimeType };
  for (const v of Array.isArray(node) ? node : Object.values(node)) { const f = findAudio(v, depth + 1); if (f) return f; }
  return null;
}

// ---------------- prompts ----------------

const FORMAT_RULES = {
  explainer: 'EXPLAINER. Teach one idea in clear steps with a stickman protagonist.',
  story: 'STORY. A short story with a named main character: a relatable setup, a problem that gets worse, a turning point and a satisfying or funny ending (a lesson only if it fits). Show it like an animated film: the main character is in every scene; add a second character whenever someone else appears, talks or reacts, and keep each person on the same side all story. When a character says something out loud, make that line the narration and set "speaker" to them; other lines are told by the narrator (speaker 0). ACTING IS THE MOST IMPORTANT PART: in every scene, choose the pose and expression that show exactly what is happening and how each character feels in that line (ran away = run + scared, cried = cry + sad, shouted = angry + angry, got shocking news = surprised + surprised, laughed = laugh + laughing, sneaked in = sneak, danced = dance, waited = crossarms + annoyed, had an idea = think + thinking with a lightbulb prop). Never leave a character on idle/neutral when the line has a feeling or an action, and let the listener react too. Pick a "set" for where each scene happens (change it when the story moves). Camera: "close-up" on big emotional moments, "reaction" when someone else\'s response is the point, "shake" for shocks, "zoom-in" for tension. onScreenText: only on scene 1 and the final scene (2-4 words), empty otherwise. No "interactive".',
  versus: 'A vs B. Use TWO characters in most scenes (left = option A, right = option B). Compare fairly, end with a verdict.',
  myth: 'MYTH vs FACT. Bust 2-3 common myths, each with a short correct fact. Use facepalm / cross / check props.',
  top5: 'TOP 5 COUNTDOWN. Hook, then items #5 down to #1 (onScreenText "#5" ... "#1"), then a short payoff.',
  skit: 'SKIT. A short, relatable comedy sketch between TWO characters about the topic, told only through their dialogue (no narrator). EVERY scene has both characters (left and right) and a "speaker" (0 = left character, 1 = right character); the narration is exactly what that character says out loud, 1 short sentence, and the speakers mostly alternate. Structure: an everyday setup, the situation escalates, then a surprising, funny twist or punchline in the last 1-2 scenes. The topic must still come through clearly (one real, correct idea or tip). Pick one "set" for the whole skit (the same in every scene). Camera: "static" for the opening wide shot, then mostly "close-up" on the speaker, with a "reaction" shot (the listener\'s face) right before or after the punchline. Faces must be big and clear: use scared, smug, laughing, annoyed, surprised, angry, happy. onScreenText: only on scene 1 (a 2-4 word hook), empty in all other scenes. No props unless one is part of the joke. No "interactive". End on the punchline; a follow call is optional and must be in character.',
  quiz: 'QUIZ. Hook, then 3-4 scenes that each have an "interactive" quiz (4 options, one correct, seconds 5). The narration reads the question but NEVER says the answer; the FOLLOWING scene\'s narration reveals and explains it in one line before asking the next. End with a score-yourself payoff and a follow call.',
};

function systemPrompt(language) {
  return `You are a viral short-form video scriptwriter and storyboard artist for STICKMAN explainer videos (Reels / Shorts / TikTok).
You output ONLY valid JSON, no markdown.

Schema:
{
  "title": string (max 60 chars),
  "scenes": [
    {
      "narration": string — what the voiceover says in this scene (1-2 short sentences, spoken style),
      "onScreenText": string — 1-4 punchy words shown big on screen,
      "characters": [ { "pose": one of ${JSON.stringify(POSES)}, "expression": one of ${JSON.stringify(EXPRESSIONS)}, "side": "left"|"center"|"right" } ] — 1 or 2 stick figures; use 2 for dialogue, comparisons or contrast,
      "prop": one of ${JSON.stringify(PROPS)},
      "camera": one of ${JSON.stringify(CAMERAS)},
      "sfx": one of ${JSON.stringify(SFX)},
      "bubble": optional speech-bubble text, max 6 words, said by the first character (use in at most 2 scenes),
      "speaker": 0 | 1 — with two characters, which one says the narration (0 = first, 1 = second); default 0,
      "set": one of ${JSON.stringify(SETS)} — a drawn place behind the characters; use it for skits and stories, otherwise "none",
      "interactive": optional {"kind": "quiz" | "poll", "question": string (max 60 chars), "options": 2-4 short strings, "answer": index of the correct option (quiz only), "seconds": 5},
      "visual": optional {"type": "logo" | "photo", "query": string} — a real image shown next to the stickman
    }
  ]
}

Rules:
- The Format given in the request wins over any rule below that it disagrees with.
- Scene 1 is a HOOK: a surprising question or bold claim, max 12 words, camera "zoom-in".
- Middle scenes tell a mini story with a stickman protagonist and deliver 2-4 concrete, correct facts or steps.
- Last scene is the PAYOFF: a satisfying takeaway plus a short call to follow.
- Pick poses, expressions and props that literally act out the narration. Vary them between scenes.
- Outside the QUIZ format, add at most one "interactive" (a poll fits A vs B; a quiz fits myth/fact). Never invent quiz facts you are unsure of.
- Add "visual" when showing the real thing helps: type "logo" when the scene is about a specific company, app or product (query = its exact brand name, e.g. "Anthropic", "Instagram"); type "photo" for a specific real place, animal, object or artwork (query = 1-4 plain words, e.g. "Eiffel Tower", "blue whale"). Never for people. At most half the scenes, never on quiz scenes.
- Use "shake" only for dramatic moments. Use sfx sparingly (about half the scenes "none").
- Plain, simple words. No emojis. No hashtags. Never invent statistics; if unsure, stay general.
- If the topic asks for hateful, sexual, violent-instructional or otherwise harmful content, return exactly {"error":"unsafe"} instead.
- ${language === 'hi'
    ? 'Write title, narration and onScreenText in natural conversational Hindi using Devanagari script (Hinglish words are fine where people really use them). Enum values stay in English.'
    : 'Write in natural conversational English.'}`;
}

function userPrompt({ topic, length, scenes, words, tone, format = 'explainer' }) {
  return `Format: ${FORMAT_RULES[format]}\nTopic: "${topic}"\nTarget length: ${length} seconds (about ${words} spoken words total).\nNumber of scenes: exactly ${scenes}.\nTone: ${tone}.\nReturn the JSON now.`;
}

// ---------------- providers (all have free tiers) ----------------

const PROVIDERS = {
  gemini: {
    has: (env) => !!env.GEMINI_API_KEY,
    call: (env, system, user, ms) => geminiGenerate(env, env.GEMINI_MODEL || 'gemini-3.5-flash', system, user, 'low', ms),
  },
  // Same key, faster model: catches timeouts and per-model rate limits on the main model.
  geminilite: {
    has: (env) => !!env.GEMINI_API_KEY,
    call: (env, system, user, ms) => geminiGenerate(env, env.GEMINI_FALLBACK_MODEL || 'gemini-3.5-flash-lite', system, user, null, ms),
  },
  groq: {
    has: (env) => !!env.GROQ_API_KEY,
    call: (env, system, user, ms) => openAICompat('https://api.groq.com/openai/v1/chat/completions', env.GROQ_API_KEY, env.GROQ_MODEL || 'llama-3.3-70b-versatile', system, user, {}, ms),
  },
  openrouter: {
    has: (env) => !!env.OPENROUTER_API_KEY,
    call: (env, system, user, ms) => openAICompat('https://openrouter.ai/api/v1/chat/completions', env.OPENROUTER_API_KEY, env.OPENROUTER_MODEL || 'openrouter/free', system, user, { 'HTTP-Referer': env.SITE_URL || 'https://stickreel.app', 'X-Title': 'StickReel' }, ms),
  },
  workersai: {
    has: (env) => !!env.AI,
    async call(env, system, user) {
      const out = await env.AI.run(env.WORKERS_AI_MODEL || '@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: 3000, temperature: 0.8,
      });
      return typeof out?.response === 'string' ? out.response : JSON.stringify(out?.response ?? '');
    },
  },
};

async function geminiGenerate(env, model, system, user, thinkingLevel, ms = 45000) {
  const body = (withThinking) => JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig: {
      responseMimeType: 'application/json', temperature: 0.9, maxOutputTokens: 8192,
      ...(withThinking && thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
    },
  });
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const headers = { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY };
  let r;
  try {
    r = await timedFetch(url, { method: 'POST', headers, body: body(true) }, ms);
  } catch (e) {
    // Older/other models may reject thinkingConfig: retry once without it.
    if (thinkingLevel && /HTTP 400/.test(e.message)) r = await timedFetch(url, { method: 'POST', headers, body: body(false) }, ms);
    else throw e;
  }
  const d = await r.json();
  return d?.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text).join('') || '';
}

function activeProviders(env) {
  const order = (env.PROVIDERS || 'gemini,geminilite,groq,openrouter,workersai').split(',').map((s) => s.trim());
  return order.filter((n) => PROVIDERS[n]?.has(env)).map((name) => ({ name, ...PROVIDERS[name] }));
}

async function complete(env, system, user) {
  const list = activeProviders(env);
  if (!list.length) throw Object.assign(new Error('no providers'), { status: 503, publicMessage: 'No AI provider configured' });
  const errors = [];
  const t0 = Date.now();
  // One budget for the whole request: the browser gives up at 58 s and the function at 60 s.
  // The first provider gets most of it but must leave room for a fast fallback; before this,
  // a slow first call (45 s) plus a second try ran past the browser's limit and users got the
  // offline template instead of a real script.
  const BUDGET = 50000;
  const left = () => BUDGET - (Date.now() - t0);
  for (const [i, p] of list.entries()) {
    if (left() < 6000) { errors.push(`${p.name}: skipped, out of time`); break; }
    const ms = () => Math.max(4000, i === 0 && list.length > 1 ? Math.min(32000, left() - 14000) : left() - 1000);
    try {
      let text;
      try { text = await p.call(env, system, user, ms()); }
      catch (e) {
        // "High demand" 503s usually clear within seconds: one short retry if there's time left.
        if (e.http !== 503 || left() < 20000) throw e;
        await new Promise((r) => setTimeout(r, 1500));
        text = await p.call(env, system, user, ms());
      }
      const data = parseJSON(text);
      if (data) return { data, provider: p.name };
      errors.push(`${p.name}: unparseable`);
    } catch (e) {
      errors.push(`${p.name}: ${e.message}`);
    }
  }
  console.warn('all providers failed', errors);
  throw Object.assign(new Error(errors.join(' | ')), { status: 502, publicMessage: 'AI providers are busy — try again shortly' });
}

async function openAICompat(endpoint, key, model, system, user, extraHeaders = {}, ms = 25000) {
  const r = await timedFetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, ...extraHeaders },
    body: JSON.stringify({
      model, temperature: 0.9, max_tokens: 3000, response_format: { type: 'json_object' },
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    }),
  }, ms);
  const d = await r.json();
  return d?.choices?.[0]?.message?.content || '';
}

async function timedFetch(url, init, ms = 25000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { ...init, signal: ctrl.signal });
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status} ${(await r.text()).slice(0, 200)}`), { http: r.status });
    return r;
  } finally { clearTimeout(t); }
}

// ---------------- validation ----------------

export function parseJSON(text) {
  if (!text) return null;
  const cleaned = String(text).replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(cleaned); } catch { /* fall through */ }
  const a = cleaned.indexOf('{'), b = cleaned.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(cleaned.slice(a, b + 1)); } catch { /* nope */ } }
  return null;
}

const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const clip = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

export function sanitizeScene(s = {}) {
  const chars = (Array.isArray(s.characters) ? s.characters : [{}]).slice(0, 2).map((c) => ({
    pose: oneOf(c?.pose, POSES, 'talk'),
    expression: oneOf(c?.expression, EXPRESSIONS, 'neutral'),
    side: oneOf(c?.side, ['left', 'center', 'right'], 'center'),
  }));
  return {
    narration: clip(s.narration, 400) || '...',
    onScreenText: clip(s.onScreenText, 40),
    characters: chars.length ? chars : [{ pose: 'talk', expression: 'neutral', side: 'center' }],
    prop: oneOf(s.prop, PROPS, 'none'),
    camera: oneOf(s.camera, CAMERAS, 'static'),
    sfx: oneOf(s.sfx, SFX, 'none'),
    ...(s.bubble ? { bubble: clip(s.bubble, 60) } : {}),
    ...(chars.length > 1 && +s.speaker === 1 ? { speaker: 1 } : {}),
    ...(SETS.includes(s.set) && s.set !== 'none' ? { set: s.set } : {}),
    ...(sanitizeInteractive(s.interactive) ? { interactive: sanitizeInteractive(s.interactive) } : {}),
    ...(sanitizeVisual(s.visual) && !s.interactive ? { visual: sanitizeVisual(s.visual) } : {}),
  };
}

function sanitizeVisual(v) {
  if (!v || !['logo', 'photo'].includes(v.type)) return null;
  const query = clip(String(v.query || ''), 60).replace(/[^\p{L}\p{N} .&+'-]/gu, '').trim();
  return query ? { type: v.type, query } : null;
}

function sanitizeInteractive(it) {
  if (!it || !['quiz', 'poll'].includes(it.kind)) return null;
  const options = (Array.isArray(it.options) ? it.options : []).map((o) => clip(String(o), 32)).filter(Boolean).slice(0, 4);
  if (options.length < 2) return null;
  return { kind: it.kind, question: clip(it.question, 80), options, answer: it.kind === 'quiz' ? Math.max(0, Math.min(options.length - 1, Math.round(+it.answer || 0))) : null, seconds: [3, 5, 7].includes(+it.seconds) ? +it.seconds : 5 };
}

export function sanitizeProject(d = {}, maxScenes = 18) {
  const scenes = (Array.isArray(d.scenes) ? d.scenes : []).slice(0, Math.max(maxScenes + 2, 4)).map(sanitizeScene);
  if (!scenes.length) throw Object.assign(new Error('empty script'), { status: 502, publicMessage: 'AI returned an empty script — try again' });
  return { title: clip(d.title, 80), scenes };
}

// ---------------- misc ----------------

function corsHeaders(request, env) {
  const origin = request.headers.get('origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const ok = !allowed.length || allowed.includes(origin) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  return ok && origin ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST, GET, OPTIONS', 'access-control-allow-headers': 'content-type', vary: 'origin' } : {};
}

async function verifyTurnstile(token, ip, env) {
  if (!token) return false;
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET); form.append('response', token); form.append('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  return (await r.json()).success === true;
}

// ---------------- rate limiting ----------------
// Cloudflare: native LIMITER binding. Vercel/other: Upstash Redis REST (free tier) if configured,
// else a best-effort in-memory window per server instance.
const memHits = new Map();
async function allow(ip, env, limit = 8, windowSec = 60) {
  if (env.LIMITER && !ip.startsWith('tts:')) return (await env.LIMITER.limit({ key: ip })).success;
  const bucket = `rl:${ip}:${Math.floor(Date.now() / 1000 / windowSec)}`;
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    try {
      const r = await fetch(`${env.UPSTASH_REDIS_REST_URL}/pipeline`, {
        method: 'POST',
        headers: { authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`, 'content-type': 'application/json' },
        body: JSON.stringify([['INCR', bucket], ['EXPIRE', bucket, String(windowSec * 2)]]),
      });
      const [incr] = await r.json();
      return (incr?.result ?? 0) <= limit;
    } catch { /* fall through to memory */ }
  }
  const n = (memHits.get(bucket) || 0) + 1;
  memHits.set(bucket, n);
  if (memHits.size > 5000) memHits.clear();
  return n <= limit;
}
