// Renders a scaled-down frame of a project into a small canvas (scene cards, style picker, landing).
import { renderFrame, layoutFor } from '../render/scene.js';
import { estimateTimeline } from '../core/timeline.js';
import { h } from './dom.js';

export function thumbCanvas(project, { width = 216, timeline, at } = {}) {
  const L = layoutFor(project);
  const scale = width / L.W;
  const c = h('canvas', { width: Math.round(L.W * scale), height: Math.round(L.H * scale), class: 'thumb', 'aria-hidden': 'true' });
  paintThumb(c, project, { timeline, at });
  return c;
}

export function paintThumb(canvas, project, { timeline, at } = {}) {
  const L = layoutFor(project);
  const ctx = canvas.getContext('2d');
  const tl = timeline || estimateTimeline(project);
  const t = at ?? Math.min(tl.duration - 0.05, 1.1);
  ctx.setTransform(canvas.width / L.W, 0, 0, canvas.height / L.H, 0, 0);
  renderFrame(ctx, project, tl, t);
}
