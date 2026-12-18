import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeAlpha } from '../src/core/images.js';
import { normalizeScene, normalizeProject } from '../src/core/schema.js';
import { imageLayout, resolveStyle } from '../src/render/images.js';
import { parseCommons } from '../src/core/commons.js';
import { pickAuto } from '../src/core/visuals.js';

test('transparent cut-outs are detected and trimmed to their content', () => {
  const w = 20, h = 10, d = new Uint8ClampedArray(w * h * 4);
  for (let y = 2; y < 6; y++) for (let x = 5; x < 15; x++) d[(y * w + x) * 4 + 3] = 255;
  const r = analyzeAlpha(d, w, h);
  assert.equal(r.alpha, true);
  assert.deepEqual(r.box, { x: 5, y: 2, w: 10, h: 4 });
  assert.equal(analyzeAlpha(new Uint8ClampedArray(w * h * 4).fill(255), w, h).alpha, false);
});

test('scene images are validated and keep a known style', () => {
  assert.equal(normalizeScene({ narration: 'x', image: { id: 'nope' } }).image, undefined);
  const im = normalizeScene({ narration: 'x', image: { id: 'img_abcd1234', w: 800, h: 400, alpha: false, style: 'weird' } }).image;
  assert.equal(im.style, 'auto');
  assert.equal(resolveStyle(im), 'screen');
  assert.equal(resolveStyle({ ...im, alpha: true }), 'sticker');
  assert.equal(resolveStyle({ ...im, w: 400, h: 900 }), 'phone');
  assert.equal(resolveStyle({ ...im, w: 500, h: 500 }), 'card');
});

test('image boxes stay inside the frame for every shape', () => {
  for (const [W, H] of [[1080, 1920], [1920, 1080], [1080, 1080]]) {
    for (const duo of [false, true]) {
      const { box } = imageLayout({ W, H, vertical: H > W }, duo);
      assert.ok(box.cx - box.maxW / 2 >= 0 && box.cx + box.maxW / 2 <= W, `x fits ${W}x${H} duo=${duo}`);
      assert.ok(box.cy - box.maxH / 2 >= H * 0.25 && box.cy + box.maxH / 2 <= H * 0.85, `y fits ${W}x${H} duo=${duo}`);
    }
  }
});

test('Commons results: only free licenses, credit only when the license asks for it', () => {
  const page = (i, title, license, artist, mime = 'image/jpeg') => ({ title: `File:${title}`, index: i, imageinfo: [{ thumburl: `https://upload.wikimedia.org/a/900px-${title}`, descriptionurl: `https://commons.wikimedia.org/wiki/File:${title}`, width: 1200, mime, extmetadata: { LicenseShortName: { value: license }, Artist: { value: `<a href="#">${artist}</a>` }, ObjectName: { value: title } } }] });
  const r = parseCommons({ query: { pages: { a: page(1, 'Tower.jpg', 'CC BY-SA 4.0', 'Jane Doe'), b: page(2, 'Secret.jpg', 'All rights reserved', 'X'), c: page(3, 'Old.jpg', 'Public domain', 'Y'), d: page(4, 'Anim.gif', 'CC0', 'Z', 'image/gif') } } }, false);
  assert.deepEqual(r.map((x) => x.title), ['Tower.jpg', 'Old.jpg']);
  assert.equal(r[0].credit, 'Jane Doe, CC BY-SA 4.0, via Wikimedia Commons');
  assert.equal(r[1].credit, 'Public domain, via Wikimedia Commons');
  assert.match(r[0].thumb, /320px-/);
});

test('automatic logo picks never take a near-miss brand', () => {
  const v = { type: 'logo', query: 'OpenAI' };
  assert.equal(pickAuto([{ title: 'OpenAI Gym', exact: false }], v), null);
  assert.equal(pickAuto([{ title: 'OpenAI Gym', exact: false }, { title: 'OpenAI Logo 2015.svg' }], v).title, 'OpenAI Logo 2015.svg');
  assert.equal(pickAuto([{ title: 'Anthropic', exact: true }], { type: 'logo', query: 'Anthropic' }).title, 'Anthropic');
});

// ---- Skit mode
import { partnerVoice } from '../src/core/tts.js';
import { offlineScript } from '../src/core/offline.js';
test('skit scenes keep who speaks and where, and drop a speaker without a second character', () => {
  const s = normalizeScene({ narration: 'Hi', characters: [{}, {}], speaker: 1, set: 'office', camera: 'close-up' });
  assert.equal(s.speaker, 1); assert.equal(s.set, 'office'); assert.equal(s.camera, 'close-up');
  const one = normalizeScene({ narration: 'Hi', characters: [{}], speaker: 1, set: 'moon' });
  assert.equal(one.speaker, 0); assert.equal(one.set, 'none');
});
test('the second voice contrasts with the first and stays in its family', () => {
  assert.equal(partnerVoice('af_heart'), 'am_fenrir');
  assert.equal(partnerVoice('am_michael'), 'af_bella');
  assert.equal(partnerVoice('gm_Kore'), 'gm_Puck');
  assert.equal(partnerVoice('gm_Puck'), 'gm_Leda');
  assert.equal(partnerVoice('af_heart', 'bm_george'), 'bm_george');
  assert.equal(partnerVoice('af_heart', 'af_heart'), 'am_fenrir');
});
test('the offline skit is a two-character dialogue in one place', () => {
  const p = offlineScript({ topic: 'Saving money', length: 30, format: 'skit' });
  assert.equal(p.format, 'skit');
  assert.ok(p.scenes.every((s) => s.characters.length === 2 && s.set === 'living-room'));
  assert.ok(p.scenes.some((s) => s.speaker === 1) && p.scenes.some((s) => s.speaker === 0));
});

// ---- Story mode: acting
import { readLine, actOut, storyFromText, sentences } from '../src/core/acting.js';
test('lines get the face and action they describe', () => {
  assert.deepEqual(readLine('She burst into tears.'), { expression: 'sad', pose: 'cry' });
  assert.deepEqual(readLine('He ran to the bus stop, terrified.'), { expression: 'scared', pose: 'run' });
  assert.equal(readLine('Suddenly the lights went out!').expression, 'surprised');
  assert.equal(readLine('They laughed all the way home.').pose, 'laugh');
  assert.equal(readLine('वह डर गया और भाग गया।').pose, 'run');
  assert.equal(readLine('वह डर गया और भाग गया।').expression, 'scared');
});
test('the acting safety net fills only blank faces and do-nothing poses', () => {
  const p = normalizeProject({ format: 'story', scenes: [
    { narration: 'Riya cried all night.', characters: [{ pose: 'talk', expression: 'neutral' }] },
    { narration: 'Riya cried all night.', characters: [{ pose: 'facepalm', expression: 'angry' }] },
  ] });
  const out = actOut(p);
  assert.equal(out.scenes[0].characters[0].pose, 'cry'); assert.equal(out.scenes[0].characters[0].expression, 'sad');
  assert.equal(out.scenes[1].characters[0].pose, 'facepalm'); assert.equal(out.scenes[1].characters[0].expression, 'angry');
});
test('your own story keeps every sentence, turns quotes into dialogue and finds the places', () => {
  const story = 'Rohan was late for his first job interview. He ran to the bus stop, but the bus was leaving. "Wait for me!" he shouted. A kind old lady held the door. At the office, the boss smiled. "You are the lady from the bus!" Rohan said, shocked.';
  const p = storyFromText(story, { length: 30, theme: 'paper' });
  const all = p.scenes.map((s) => s.narration).join(' ');
  for (const sent of sentences(story)) assert.ok(all.includes(sent), `kept: ${sent}`);
  assert.equal(p.format, 'story'); assert.equal(p.storySource, 'mine');
  assert.ok(p.scenes.some((s) => s.characters.length === 2), 'dialogue brings in a second character');
  assert.ok(p.scenes.some((s) => s.set === 'street') && p.scenes.some((s) => s.set === 'office'));
  assert.ok(p.scenes.some((s) => s.characters.some((c) => c.pose === 'run')));
});
