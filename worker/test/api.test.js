import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { parseJSON, sanitizeProject, signPass, verifyPass } from '../src/index.js';

test('parseJSON handles fences and junk', () => {
  assert.deepEqual(parseJSON('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJSON('Sure! {"a":2} hope this helps'), { a: 2 });
  assert.equal(parseJSON('nope'), null);
});

test('sanitizeProject clamps unknown enums', () => {
  const p = sanitizeProject({ title: 'T', scenes: [{ narration: 'hi', characters: [{ pose: 'moonwalk' }], prop: 'unicorn' }] });
  assert.equal(p.scenes[0].characters[0].pose, 'talk');
  assert.equal(p.scenes[0].prop, 'none');
});

test('/api/script falls through providers and returns sanitized project', async () => {
  globalThis.caches = { default: { match: async () => null, put: async () => {} } };
  const env = {
    PROVIDERS: 'groq,workersai', GROQ_API_KEY: 'x',
    AI: { run: async () => ({ response: JSON.stringify({ title: 'Sky', scenes: [{ narration: 'Why is the sky blue?', onScreenText: 'Blue?', characters: [{ pose: 'think', expression: 'thinking' }], prop: 'question', camera: 'zoom-in', sfx: 'pop' }] }) }) },
  };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('rate limited', { status: 429 }); // groq fails
  try {
    const req = new Request('https://x/api/script', { method: 'POST', body: JSON.stringify({ topic: 'why is the sky blue', length: 30 }) });
    const res = await worker.fetch(req, env, { waitUntil() {} });
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.provider, 'workersai');
    assert.equal(data.project.scenes[0].characters[0].pose, 'think');
  } finally { globalThis.fetch = realFetch; }
});

test('rejects short topics', async () => {
  const res = await worker.fetch(new Request('https://x/api/script', { method: 'POST', body: '{"topic":"a"}' }), { AI: {} }, { waitUntil() {} });
  assert.equal(res.status, 400);
});

test('rate limit kicks in after 8 requests per minute (memory fallback)', async () => {
  const env = { AI: { run: async () => ({ response: '{"title":"x","scenes":[{"narration":"hi"}]}' }) } };
  let last;
  for (let i = 0; i < 10; i++) {
    last = await worker.fetch(new Request('https://x/api/script', { method: 'POST', headers: { 'x-forwarded-for': '9.9.9.9' }, body: JSON.stringify({ topic: `topic number ${i}` }) }), env, { waitUntil() {} });
  }
  assert.equal(last.status, 429);
});

test('unsafe topics return 422', async () => {
  const env = { AI: { run: async () => ({ response: '{"error":"unsafe"}' }) } };
  const res = await worker.fetch(new Request('https://x/api/script', { method: 'POST', headers: { 'x-forwarded-for': '8.8.8.8' }, body: JSON.stringify({ topic: 'something bad' }) }), env, { waitUntil() {} });
  assert.equal(res.status, 422);
});

test('/api/tts returns audio from the Interactions response shape', async () => {
  const realFetch = globalThis.fetch;
  let sent;
  globalThis.fetch = async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return new Response(JSON.stringify({ steps: [{ type: 'model_output', content: [{ type: 'audio', data: 'UklGRg==' }] }] })); };
  try {
    const res = await worker.fetch(new Request('https://x/api/tts', { method: 'POST', headers: { 'x-forwarded-for': '7.7.7.7' }, body: JSON.stringify({ text: 'नमस्ते', voice: 'Puck', language: 'hi' }) }), { GEMINI_API_KEY: 'k' }, { waitUntil() {} });
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.audio, 'UklGRg==');
    assert.match(sent.url, /\/v1beta\/interactions$/);
    assert.equal(sent.body.generation_config.speech_config[0].voice, 'Puck');
    assert.equal(sent.body.input[0].content[0].text, 'नमस्ते');
  } finally { globalThis.fetch = realFetch; }
});

test('/api/tts also understands inlineData responses and reports missing setup', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/l16', data: 'AAAA' } }] } }] }));
  try {
    const ok = await worker.fetch(new Request('https://x/api/tts', { method: 'POST', headers: { 'x-forwarded-for': '6.6.6.6' }, body: '{"text":"hi"}' }), { GEMINI_API_KEY: 'k' }, { waitUntil() {} });
    assert.equal((await ok.json()).mime, 'audio/l16');
    const off = await worker.fetch(new Request('https://x/api/tts', { method: 'POST', headers: { 'x-forwarded-for': '5.5.5.5' }, body: '{"text":"hi"}' }), {}, { waitUntil() {} });
    assert.equal(off.status, 503);
    const health = await (await worker.fetch(new Request('https://x/api/health'), { GEMINI_API_KEY: 'k' }, {})).json();
    assert.equal(health.tts, true);
  } finally { globalThis.fetch = realFetch; }
});

test('Gemini: retries without thinkingConfig on HTTP 400, retries a 503 once, then falls back to Flash-Lite', async () => {
  globalThis.caches = { default: { match: async () => null, put: async () => {} } };
  const realFetch = globalThis.fetch;
  const calls = [];
  const good = { candidates: [{ content: { parts: [{ text: '{"title":"T","scenes":[{"narration":"hello there"}]}' }] } }] };
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, thinking: !!body.generationConfig.thinkingConfig });
    if (url.includes('gemini-3.5-flash:')) return new Response(body.generationConfig.thinkingConfig ? 'bad field' : 'overloaded', { status: body.generationConfig.thinkingConfig ? 400 : 503 });
    return new Response(JSON.stringify(good));
  };
  try {
    const res = await worker.fetch(new Request('https://x/api/script', { method: 'POST', headers: { 'x-forwarded-for': '4.4.4.4' }, body: JSON.stringify({ topic: 'thinking fallback test' }) }), { GEMINI_API_KEY: 'k' }, { waitUntil() {} });
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.provider, 'geminilite');
    assert.deepEqual(calls.map((c) => [c.url.includes('lite'), c.thinking]), [[false, true], [false, false], [false, true], [false, false], [true, false]]);
  } finally { globalThis.fetch = realFetch; }
});

const call = (path, body, env, ip) => worker.fetch(new Request(`https://x${path}`, { method: 'POST', headers: { 'x-forwarded-for': ip }, body: JSON.stringify(body) }), env, { waitUntil() {} });
const PAY_ENV = { DODO_API_KEY: 'sk', DODO_PRODUCT_ID: 'pdt_1', PASS_SECRET: 'secret-123' };

test('pass tokens: sign/verify and tamper detection', async () => {
  const t = await signPass({ pid: 'pay_1', exp: Date.now() + 1000 }, 's');
  assert.equal((await verifyPass(t, 's')).pid, 'pay_1');
  assert.equal(await verifyPass(t, 'other'), null);
  const [b, sig] = t.split('.');
  assert.equal(await verifyPass(`${b}x.${sig}`, 's'), null);
});

test('pass checkout: 503 until configured, then returns Dodo checkout URL', async () => {
  assert.equal((await call('/api/pass/checkout', {}, {}, '3.3.3.1')).status, 503);
  const realFetch = globalThis.fetch; let sent;
  globalThis.fetch = async (url, init) => { sent = { url, body: JSON.parse(init.body), auth: init.headers.authorization }; return new Response(JSON.stringify({ session_id: 'cks_1', checkout_url: 'https://checkout.dodo/x' })); };
  try {
    const res = await call('/api/pass/checkout', { email: 'a@b.co' }, PAY_ENV, '3.3.3.2');
    const d = await res.json();
    assert.equal(d.checkout_url, 'https://checkout.dodo/x');
    assert.equal(sent.url, 'https://test.dodopayments.com/checkouts');
    assert.equal(sent.auth, 'Bearer sk');
    assert.deepEqual(sent.body.product_cart, [{ product_id: 'pdt_1', quantity: 1 }]);
    assert.match(sent.body.return_url, /\/pricing\.html\?return=1$/);
  } finally { globalThis.fetch = realFetch; }
});

test('pass claim: succeeded payment gives a 7-day pass fixed to payment time; failures refused', async () => {
  const realFetch = globalThis.fetch;
  const paidAt = new Date(Date.now() - 864e5).toISOString(); // paid yesterday
  globalThis.fetch = async (url) => {
    if (url.endsWith('/payments/pay_ok')) return new Response(JSON.stringify({ payment_id: 'pay_ok', status: 'succeeded', created_at: paidAt }));
    if (url.endsWith('/payments/pay_bad')) return new Response(JSON.stringify({ payment_id: 'pay_bad', status: 'failed' }));
    if (url.endsWith('/payments/pay_old')) return new Response(JSON.stringify({ payment_id: 'pay_old', status: 'succeeded', created_at: '2020-01-01T00:00:00Z' }));
    return new Response('{}', { status: 404 });
  };
  try {
    const ok = await (await call('/api/pass/claim', { payment_id: 'pay_ok' }, PAY_ENV, '3.3.3.3')).json();
    assert.equal(ok.exp, Date.parse(paidAt) + 7 * 864e5);
    const v = await (await call('/api/pass/verify', { token: ok.token }, PAY_ENV, '3.3.3.4')).json();
    assert.equal(v.valid, true);
    assert.equal((await call('/api/pass/claim', { payment_id: 'pay_bad' }, PAY_ENV, '3.3.3.5')).status, 402);
    assert.equal((await call('/api/pass/claim', { payment_id: 'pay_old' }, PAY_ENV, '3.3.3.6')).status, 410);
    const bad = await (await call('/api/pass/verify', { token: 'abc.def' }, PAY_ENV, '3.3.3.7')).json();
    assert.equal(bad.valid, false);
  } finally { globalThis.fetch = realFetch; }
});

test('storyboard keeps the user\'s words and adds visuals', async () => {
  const env = { AI: { run: async () => ({ response: JSON.stringify({ title: 'T', scenes: [{ narration: 'CHANGED', onScreenText: 'Hi', characters: [{ pose: 'wave' }], prop: 'heart' }, { prop: 'nonsense' }] }) }) } };
  const d = await (await call('/api/storyboard', { scenes: [{ narration: 'Hello there.' }, { narration: 'Bye now.' }] }, env, '3.3.3.8')).json();
  assert.equal(d.scenes.length, 2);
  assert.equal(d.scenes[0].narration, 'Hello there.');
  assert.equal(d.scenes[0].characters[0].pose, 'wave');
  assert.equal(d.scenes[1].prop, 'none');
});

test('/api/tts: whole script in one take with long pauses; quality model first, lite fallback', async () => {
  const realFetch = globalThis.fetch; const models = []; let text;
  globalThis.fetch = async (url, init) => {
    const b = JSON.parse(init.body); models.push(b.model); text = b.input[0].content[0].text;
    if (b.model === 'gemini-3.8-flash-tts') return new Response('quota', { status: 429 });
    return new Response(JSON.stringify({ steps: [{ content: [{ type: 'audio', data: 'AAAA' }] }] }));
  };
  try {
    const res = await call('/api/tts', { texts: ['One.', 'Two.', 'Three.'], voice: 'Sulafat', language: 'hi', format: 'quiz' }, { GEMINI_API_KEY: 'k' }, '2.2.2.2');
    const d = await res.json();
    assert.equal(res.status, 200);
    assert.equal(d.parts, 3);
    assert.deepEqual(models, ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']);
    assert.equal(text, 'One.\n<long pause>\nTwo.\n<long pause>\nThree.');
  } finally { globalThis.fetch = realFetch; }
});

test('/api/tts: used-up free quota returns 429 {quota} and later calls skip the exhausted models', async () => {
  const realFetch = globalThis.fetch; let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response('{"error":{"message":"Rate limit exceeded (limit: 10 requests per day on Free Tier). Please retry in 2h3m4s"}}', { status: 429 }); };
  const env = { GEMINI_API_KEY: 'k', GEMINI_TTS_MODEL: 'q-test', GEMINI_TTS_FALLBACK_MODEL: 'l-test' };
  try {
    const res = await call('/api/tts', { text: 'Hello.' }, env, '2.2.2.3');
    const d = await res.json();
    assert.equal(res.status, 429);
    assert.equal(d.quota, true);
    assert.equal(calls, 2);
    const again = await call('/api/tts', { text: 'Hello again.' }, env, '2.2.2.4');
    assert.equal(again.status, 429);
    assert.equal(calls, 2, 'exhausted models are not called again');
  } finally { globalThis.fetch = realFetch; }
});

test('/api/visuals: exact brand logo first, near matches flagged, photos left to the browser', async () => {
  const logo = await (await call('/api/visuals', { query: 'Anthropic', type: 'logo' }, {}, '3.3.3.1')).json();
  assert.equal(logo.results[0].title, 'Anthropic');
  assert.equal(logo.results[0].exact, true);
  assert.equal(logo.results[0].license, 'CC0');
  const near = await (await call('/api/visuals', { query: 'OpenAI', type: 'logo' }, {}, '3.3.3.4')).json();
  assert.ok(near.results.every((r) => r.exact === false), 'no exact OpenAI icon, so nothing is marked exact');
  const photo = await (await call('/api/visuals', { query: 'Eiffel Tower', type: 'photo' }, {}, '3.3.3.2')).json();
  assert.deepEqual(photo.results, []);
  const bad = await call('/api/visuals', { query: '<<>>', type: 'photo' }, {}, '3.3.3.3');
  assert.equal(bad.status, 400);
});

test('skit scenes keep the speaker and the place', () => {
  const p = sanitizeProject({ title: 'T', scenes: [
    { narration: 'Hi', characters: [{ pose: 'crossarms', expression: 'smug' }, { pose: 'laugh', expression: 'laughing' }], speaker: 1, set: 'park', camera: 'reaction' },
    { narration: 'Yo', characters: [{}], speaker: 1, set: 'mars' },
  ] });
  assert.equal(p.scenes[0].speaker, 1); assert.equal(p.scenes[0].set, 'park'); assert.equal(p.scenes[0].camera, 'reaction');
  assert.equal(p.scenes[0].characters[0].pose, 'crossarms'); assert.equal(p.scenes[0].characters[1].expression, 'laughing');
  assert.equal(p.scenes[1].speaker, undefined); assert.equal(p.scenes[1].set, undefined);
});

test('/api/script with the user\'s own story sends it to the AI, never caches it, and needs no topic', async () => {
  let prompt = ''; let cached = false;
  globalThis.caches = { default: { match: async () => null, put: async () => { cached = true; } } };
  const env = { PROVIDERS: 'workersai', AI: { run: async (_m, req) => { prompt = JSON.stringify(req); return { response: JSON.stringify({ title: 'Late', scenes: [{ narration: 'Rohan ran for the bus.', characters: [{ pose: 'run', expression: 'scared' }], set: 'street' }] }) }; } } };
  const story = 'Rohan was late for his interview. He ran for the bus. "Wait for me!" he shouted. A kind lady held the door.';
  const res = await worker.fetch(new Request('https://x/api/script', { method: 'POST', headers: { 'x-forwarded-for': '7.7.7.1' }, body: JSON.stringify({ story, format: 'story', length: 30 }) }), env, { waitUntil() {} });
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.match(prompt, /OWN story/); assert.match(prompt, /Wait for me/); assert.match(prompt, /ACTING IS THE MOST IMPORTANT PART/);
  assert.equal(data.project.scenes[0].set, 'street'); assert.equal(data.project.scenes[0].characters[0].pose, 'run');
  assert.equal(cached, false);
  const short = await worker.fetch(new Request('https://x/api/script', { method: 'POST', headers: { 'x-forwarded-for': '7.7.7.2' }, body: JSON.stringify({ story: 'too short', format: 'story' }) }), env, { waitUntil() {} });
  assert.equal(short.status, 400);
});

test('a slow first AI provider still leaves time for the fallback inside the browser\'s wait', async () => {
  const realFetch = globalThis.fetch; const seen = [];
  globalThis.caches = { default: { match: async () => null, put: async () => {} } };
  globalThis.fetch = async (url, init) => {
    const model = String(url).match(/models\/([^:]+)/)?.[1]; seen.push(model);
    if (model === 'slow-main') return new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ title: 'T', scenes: [{ narration: 'Hi there friend', characters: [{}] }] }) }] } }] }), { status: 200 });
  };
  const t0 = Date.now();
  try {
    const env = { GEMINI_API_KEY: 'k', GEMINI_MODEL: 'slow-main', GEMINI_FALLBACK_MODEL: 'fast-lite', PROVIDERS: 'gemini,geminilite' };
    const res = await worker.fetch(new Request('https://x/api/script', { method: 'POST', headers: { 'x-forwarded-for': '4.3.2.1' }, body: JSON.stringify({ topic: 'Budget test topic', length: 30 }) }), env, { waitUntil() {} });
    const took = Date.now() - t0;
    assert.equal(res.status, 200); assert.deepEqual(seen, ['slow-main', 'fast-lite']);
    assert.ok(took < 40000, `took ${took} ms`);
  } finally { globalThis.fetch = realFetch; }
});
