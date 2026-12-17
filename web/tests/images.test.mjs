import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeAlpha } from '../src/core/images.js';
import { normalizeScene } from '../src/core/schema.js';
import { imageLayout, resolveStyle } from '../src/render/images.js';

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
