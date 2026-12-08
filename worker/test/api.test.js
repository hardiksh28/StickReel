import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { parseJSON, sanitizeProject } from '../src/index.js';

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

test('Gemini: retries without thinkingConfig on HTTP 400, then falls back to Flash-Lite', async () => {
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
    assert.deepEqual(calls.map((c) => [c.url.includes('lite'), c.thinking]), [[false, true], [false, false], [true, false]]);
  } finally { globalThis.fetch = realFetch; }
});
