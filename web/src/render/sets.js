// Drawn places for scenes (living room, office, …). They are line art in the theme's muted colour,
// so they read as a place without competing with the characters, and they match chalk, paper and neon.
// Everything is placed relative to the frame and the floor line, and kept near the edges and the top,
// where the characters and the big text are not.

const lerp = (a, b, k) => a + (b - a) * k;

export function drawSet(ctx, name, L, theme, t, accent) {
  if (!name || name === 'none' || !SETS[name]) return;
  const { W, H, groundY } = L;
  const u = Math.min(W, H) / 1080; // 1 unit = 1px at 1080 on the short side
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = theme.style.muted;
  ctx.fillStyle = theme.style.muted;
  ctx.lineWidth = 6 * u;
  ctx.globalAlpha = theme.style.glow ? 0.75 : 0.6;
  if (theme.style.glow) { ctx.shadowColor = theme.style.muted; ctx.shadowBlur = 14 * u; }
  const g = { W, H, u, floor: groundY + 10 * u, vertical: H > W, accent, t, ctx };
  // floor line and a soft floor tint
  ctx.save(); ctx.globalAlpha *= 0.25; ctx.fillRect(0, g.floor, W, H - g.floor); ctx.restore();
  stroke(ctx, [[0, g.floor], [W, g.floor]]);
  SETS[name](g);
  ctx.restore();
}

function stroke(ctx, pts, close = false) {
  ctx.beginPath(); ctx.moveTo(...pts[0]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(...pts[i]);
  if (close) ctx.closePath();
  ctx.stroke();
}
const rect = (ctx, x, y, w, h, r = 0) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.stroke(); };
const circle = (ctx, x, y, r) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); };

function windowAt(g, x, y, w, h, sky = false) {
  const { ctx, u } = g;
  rect(ctx, x, y, w, h, 6 * u);
  stroke(ctx, [[x + w / 2, y], [x + w / 2, y + h]]);
  stroke(ctx, [[x, y + h / 2], [x + w, y + h / 2]]);
  // curtains
  ctx.beginPath(); ctx.moveTo(x - 18 * u, y - 14 * u);
  for (let i = 0; i <= 6; i++) ctx.lineTo(x - 18 * u + (i % 2 ? 10 : -4) * u, lerp(y - 14 * u, y + h + 20 * u, i / 6));
  ctx.moveTo(x + w + 18 * u, y - 14 * u);
  for (let i = 0; i <= 6; i++) ctx.lineTo(x + w + 18 * u + (i % 2 ? -10 : 4) * u, lerp(y - 14 * u, y + h + 20 * u, i / 6));
  ctx.stroke();
  stroke(ctx, [[x - 30 * u, y - 14 * u], [x + w + 30 * u, y - 14 * u]]);
  if (sky) { // a little moon
    ctx.save(); ctx.globalAlpha *= 0.8; ctx.beginPath(); ctx.arc(x + w * 0.75, y + h * 0.25, 14 * u, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
}

function plant(g, x, scale = 1) {
  const { ctx, u, floor } = g; const s = scale * u;
  ctx.beginPath(); ctx.moveTo(x - 34 * s, floor); ctx.lineTo(x - 42 * s, floor - 70 * s); ctx.lineTo(x + 42 * s, floor - 70 * s); ctx.lineTo(x + 34 * s, floor); ctx.stroke();
  for (const [a, l] of [[-0.6, 120], [-0.25, 160], [0.1, 175], [0.45, 140], [0.8, 105]]) {
    const ex = x + Math.sin(a) * l * s, ey = floor - 70 * s - Math.cos(a) * l * s;
    ctx.beginPath(); ctx.moveTo(x, floor - 70 * s); ctx.quadraticCurveTo(x + Math.sin(a) * l * 0.3 * s, ey + 20 * s, ex, ey); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(ex, ey, 16 * s, 34 * s, a, 0, Math.PI * 2); ctx.stroke();
  }
}

function frame(g, x, y, w, h) {
  const { ctx, u } = g;
  rect(ctx, x, y, w, h, 4 * u);
  stroke(ctx, [[x + w * 0.12, y + h * 0.78], [x + w * 0.4, y + h * 0.4], [x + w * 0.58, y + h * 0.62], [x + w * 0.72, y + h * 0.48], [x + w * 0.88, y + h * 0.78]]);
  circle(ctx, x + w * 0.75, y + h * 0.28, Math.min(w, h) * 0.1);
}

function clock(g, x, y, r) {
  const { ctx, t } = g;
  circle(ctx, x, y, r);
  const a = t * 0.8;
  stroke(ctx, [[x, y], [x + Math.sin(a) * r * 0.75, y - Math.cos(a) * r * 0.75]]);
  stroke(ctx, [[x, y], [x + Math.sin(a / 12 + 1) * r * 0.5, y - Math.cos(a / 12 + 1) * r * 0.5]]);
}

const SETS = {
  'living-room'(g) {
    const { ctx, W, H, u, floor, vertical } = g;
    const top = vertical ? H * 0.3 : H * 0.36;
    windowAt(g, W * (vertical ? 0.08 : 0.07), top, W * (vertical ? 0.24 : 0.14), H * (vertical ? 0.13 : 0.24), true);
    frame(g, W * (vertical ? 0.7 : 0.8), top + 10 * u, W * (vertical ? 0.2 : 0.11), H * (vertical ? 0.08 : 0.14));
    // floor lamp on the right
    const lx = W * (vertical ? 0.92 : 0.93);
    stroke(ctx, [[lx, floor], [lx, floor - H * (vertical ? 0.22 : 0.4)]]);
    stroke(ctx, [[lx - 34 * u, floor], [lx + 34 * u, floor]]);
    const ly = floor - H * (vertical ? 0.22 : 0.4);
    stroke(ctx, [[lx - 50 * u, ly + 60 * u], [lx - 26 * u, ly], [lx + 26 * u, ly], [lx + 50 * u, ly + 60 * u]], true);
    ctx.save(); ctx.globalAlpha *= 0.18; ctx.fillStyle = g.accent; ctx.beginPath(); ctx.moveTo(lx - 50 * u, ly + 60 * u); ctx.lineTo(lx - 140 * u, floor); ctx.lineTo(lx + 140 * u, floor); ctx.lineTo(lx + 50 * u, ly + 60 * u); ctx.fill(); ctx.restore();
    plant(g, W * (vertical ? 0.07 : 0.05), vertical ? 0.9 : 1);
    // rug
    ctx.beginPath(); ctx.ellipse(W / 2, floor + (H - floor) * 0.35, W * 0.34, (H - floor) * 0.18, 0, 0, Math.PI * 2); ctx.stroke();
  },
  office(g) {
    const { ctx, W, H, u, floor, vertical } = g;
    const top = vertical ? H * 0.3 : H * 0.34;
    // window with blinds
    const wx = W * (vertical ? 0.07 : 0.06), ww = W * (vertical ? 0.26 : 0.15), wh = H * (vertical ? 0.12 : 0.24);
    rect(ctx, wx, top, ww, wh, 4 * u);
    for (let i = 1; i < 7; i++) stroke(ctx, [[wx + 8 * u, top + (wh * i) / 7], [wx + ww - 8 * u, top + (wh * i) / 7]]);
    clock(g, W * (vertical ? 0.82 : 0.86), top + 50 * u, 46 * u);
    // desk with a monitor on the right edge
    const dx = W * (vertical ? 0.78 : 0.82), dw = W * (vertical ? 0.3 : 0.2), dy = floor - H * (vertical ? 0.07 : 0.13);
    stroke(ctx, [[dx, dy], [dx + dw, dy]]);
    stroke(ctx, [[dx + 20 * u, dy], [dx + 20 * u, floor]]);
    rect(ctx, dx + dw * 0.15, dy - H * (vertical ? 0.06 : 0.11), dw * 0.42, H * (vertical ? 0.045 : 0.085), 6 * u);
    stroke(ctx, [[dx + dw * 0.36, dy - H * (vertical ? 0.015 : 0.025)], [dx + dw * 0.36, dy]]);
    // a mug
    rect(ctx, dx + dw * 0.66, dy - 40 * u, 30 * u, 40 * u, 4 * u);
    plant(g, W * (vertical ? 0.07 : 0.05), 0.8);
  },
  classroom(g) {
    const { ctx, W, H, u, floor, vertical } = g;
    const top = vertical ? H * 0.29 : H * 0.33;
    // a wide board high on the wall (below the title)
    const bw = W * (vertical ? 0.84 : 0.5), bh = H * (vertical ? 0.1 : 0.2), bx = (W - bw) / 2;
    rect(ctx, bx, top, bw, bh, 6 * u);
    stroke(ctx, [[bx + bw * 0.08, top + bh * 0.35], [bx + bw * 0.45, top + bh * 0.35]]);
    stroke(ctx, [[bx + bw * 0.08, top + bh * 0.62], [bx + bw * 0.32, top + bh * 0.62]]);
    stroke(ctx, [[bx + bw * 0.6, top + bh * 0.7], [bx + bw * 0.7, top + bh * 0.3], [bx + bw * 0.8, top + bh * 0.7]]);
    stroke(ctx, [[bx, top + bh + 10 * u], [bx + bw, top + bh + 10 * u]]);
    clock(g, W * (vertical ? 0.88 : 0.86), top - 70 * u, 38 * u);
    // two little desks at the edges
    for (const x of [W * 0.04, W * (vertical ? 0.82 : 0.88)]) {
      const dw = W * (vertical ? 0.16 : 0.09), dy = floor - H * (vertical ? 0.06 : 0.11);
      stroke(ctx, [[x, dy], [x + dw, dy]]); stroke(ctx, [[x + 8 * u, dy], [x + 8 * u, floor]]); stroke(ctx, [[x + dw - 8 * u, dy], [x + dw - 8 * u, floor]]);
      rect(ctx, x + dw * 0.2, dy - 18 * u, dw * 0.45, 18 * u, 3 * u);
    }
  },
  street(g) {
    const { ctx, W, H, u, floor, vertical } = g;
    // skyline behind
    const base = floor - 4 * u;
    const blocks = vertical ? [[0, 0.2, 0.32], [0.18, 0.16, 0.42], [0.62, 0.2, 0.36], [0.8, 0.22, 0.46]] : [[0, 0.12, 0.42], [0.1, 0.1, 0.58], [0.72, 0.12, 0.5], [0.85, 0.15, 0.64]];
    for (const [x, w, h] of blocks) {
      const bx = W * x, bw = W * w, bh = (base - H * 0.25) * h + H * 0.1, by = base - bh;
      rect(ctx, bx, by, bw, bh, 2 * u);
      for (let yy = by + 30 * u; yy < base - 40 * u; yy += 60 * u) for (let xx = bx + 22 * u; xx < bx + bw - 30 * u; xx += 50 * u) rect(ctx, xx, yy, 22 * u, 28 * u, 2 * u);
    }
    // street lamp
    const lx = W * (vertical ? 0.42 : 0.6);
    stroke(ctx, [[lx, floor], [lx, floor - H * (vertical ? 0.26 : 0.44)], [lx + 60 * u, floor - H * (vertical ? 0.26 : 0.44)]]);
    ctx.save(); ctx.globalAlpha *= 0.5; ctx.fillStyle = g.accent; ctx.beginPath(); ctx.arc(lx + 60 * u, floor - H * (vertical ? 0.26 : 0.44) + 16 * u, 16 * u, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    // road markings
    for (let x = ((g.t * 30 * u) % (140 * u)) - 140 * u; x < W; x += 140 * u) stroke(ctx, [[x, floor + (H - floor) * 0.5], [x + 70 * u, floor + (H - floor) * 0.5]]);
  },
  park(g) {
    const { ctx, W, H, u, floor, vertical } = g;
    // sun and clouds
    circle(ctx, W * 0.84, H * (vertical ? 0.31 : 0.36), 44 * u);
    const cloud = (x, y, s) => { ctx.beginPath(); ctx.arc(x, y, 26 * s, Math.PI * 0.9, Math.PI * 1.9); ctx.arc(x + 38 * s, y - 10 * s, 32 * s, Math.PI, Math.PI * 1.95); ctx.arc(x + 76 * s, y, 24 * s, Math.PI * 1.1, Math.PI * 2.1); ctx.lineTo(x - 26 * s, y); ctx.stroke(); };
    const drift = (g.t * 8 * u) % W;
    cloud(W * 0.1 + drift * 0.2, H * (vertical ? 0.32 : 0.38), u);
    cloud(W * 0.45 + drift * 0.15, H * (vertical ? 0.27 : 0.3), u * 0.8);
    // trees at both edges: a trunk and one bumpy crown outline
    for (const [x, sc] of [[W * 0.07, 1], [W * 0.94, 0.85]]) {
      const th = H * (vertical ? 0.13 : 0.2) * sc, cr = 110 * u * sc, cy = floor - th - cr * 0.8;
      stroke(ctx, [[x - 16 * u, floor], [x - 10 * u, floor - th], [x + 10 * u, floor - th], [x + 16 * u, floor]]);
      stroke(ctx, [[x, floor - th], [x - 30 * u * sc, cy + cr * 0.3]]); stroke(ctx, [[x, floor - th], [x + 26 * u * sc, cy + cr * 0.4]]);
      ctx.beginPath();
      for (let i = 0; i <= 72; i++) { const a = (i / 72) * Math.PI * 2, r = cr * (1 + 0.1 * Math.abs(Math.sin(a * 4))); ctx.lineTo(x + Math.cos(a) * r * 1.05, cy + Math.sin(a) * r * 0.9); }
      ctx.stroke();
    }
    // bench
    const bx = W * (vertical ? 0.62 : 0.72), bw = W * (vertical ? 0.22 : 0.13), by = floor - H * (vertical ? 0.035 : 0.06);
    stroke(ctx, [[bx, by], [bx + bw, by]]); stroke(ctx, [[bx, by - 40 * u], [bx + bw, by - 40 * u]]);
    stroke(ctx, [[bx + 12 * u, by - 40 * u], [bx + 12 * u, floor]]); stroke(ctx, [[bx + bw - 12 * u, by - 40 * u], [bx + bw - 12 * u, floor]]);
    // grass tufts
    for (let x = W * 0.02; x < W; x += W * 0.09) stroke(ctx, [[x, floor + 30 * u], [x + 8 * u, floor + 12 * u], [x + 14 * u, floor + 30 * u], [x + 22 * u, floor + 8 * u], [x + 28 * u, floor + 30 * u]]);
  },
};
