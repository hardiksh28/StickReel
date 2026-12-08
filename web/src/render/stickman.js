// Procedural stick figure: a joint-angle skeleton driven by animated pose functions.
// Angles: 0 = pointing straight down, +π/2 = screen right, π = straight up.
// Limb names are screen-left (l*) and screen-right (r*). Forearm/shin angles are relative to the parent.

const BONES = { torso: 170, neck: 22, head: 50, upper: 96, fore: 90, thigh: 112, shin: 108 };

const BASE = { lean: 0, tilt: 0, lua: -0.18, lfa: -0.08, rua: 0.18, rfa: 0.08, lth: -0.13, lsh: 0, rth: 0.13, rsh: 0, lift: 0, prop: null };
const S = Math.sin;
const pose = (o) => ({ ...BASE, ...o });

// Each pose is a function of local time t (seconds since the scene started).
export const POSE_FNS = {
  idle: (t) => pose({ lua: -0.18 + 0.03 * S(t * 1.6), rua: 0.18 - 0.03 * S(t * 1.6), tilt: 0.04 * S(t * 0.9) }),
  talk: (t) => pose({ rua: 0.55 + 0.18 * S(t * 3.1), rfa: 1.15 + 0.25 * S(t * 4.3), lua: -0.3 - 0.1 * S(t * 2.3 + 1), lfa: -0.5 - 0.2 * S(t * 3.7), tilt: 0.06 * S(t * 2.1) }),
  wave: (t) => pose({ rua: 2.55, rfa: 0.35 * S(t * 11), lua: -0.2, tilt: 0.08 }),
  point: (t) => pose({ rua: 1.62 + 0.03 * S(t * 2), rfa: 0.04, lua: -0.25, lean: 0.05, tilt: 0.1 }),
  think: (t) => pose({ rua: 0.35, rfa: 2.45, lua: -0.55, lfa: 1.55, tilt: -0.18 + 0.04 * S(t * 1.3) }),
  celebrate: (t) => pose({ lua: -2.65 + 0.15 * S(t * 12), rua: 2.65 - 0.15 * S(t * 12), lfa: -0.2, rfa: 0.2, lift: Math.abs(S(t * 6)) * 40, lth: -0.25, rth: 0.25 }),
  sad: (t) => pose({ lua: -0.06, rua: 0.06, lfa: 0, rfa: 0, tilt: 0.35 + 0.02 * S(t), lean: 0.06, lth: -0.08, rth: 0.08 }),
  shrug: (t) => { const k = 0.5 + 0.5 * S(t * 2.5); return pose({ lua: -0.95 - 0.1 * k, lfa: -1.6, rua: 0.95 + 0.1 * k, rfa: 1.6, tilt: 0.15 * k }); },
  walk: (t) => { const p = S(t * 6.5); return pose({ lth: -0.1 + 0.42 * p, lsh: Math.max(0, -p) * 0.6, rth: 0.1 - 0.42 * p, rsh: Math.max(0, p) * -0.6, lua: -0.15 - 0.35 * p, rua: 0.15 - 0.35 * p, lfa: -0.3, rfa: 0.3, lift: Math.abs(S(t * 13)) * 6 }); },
  run: (t) => { const p = S(t * 10); return pose({ lean: 0.18, lth: 0.15 + 0.75 * p, lsh: -0.9 - 0.4 * p, rth: 0.15 - 0.75 * p, rsh: -0.9 + 0.4 * p, lua: -0.6 * p - 0.2, lfa: 1.4, rua: 0.6 * p + 0.2, rfa: 1.4, lift: Math.abs(S(t * 20)) * 16 }); },
  jump: (t) => { const p = Math.abs(S(t * 3.6)); return pose({ lift: p * 110, lth: -0.3 - 0.6 * p, lsh: 1.1 * p, rth: 0.3 + 0.6 * p, rsh: -1.1 * p, lua: -2.4 * p - 0.3, rua: 2.4 * p + 0.3 }); },
  sit: (t) => pose({ lth: 1.45, lsh: -1.45, rth: 1.6, rsh: -1.6, lua: 0.5, lfa: 0.9, rua: 0.6, rfa: 0.8, tilt: 0.05 * S(t), prop: 'stool', sit: true }),
  facepalm: (t) => pose({ rua: 0.25, rfa: 2.75, lua: -0.1, tilt: 0.28 + 0.03 * S(t * 3), lean: 0.04 }),
  surprised: (t) => pose({ lua: -0.55, lfa: -2.35, rua: 0.55, rfa: 2.35, lift: Math.max(0, S(t * 8)) * 12 * Math.exp(-t * 2) }),
  thumbsup: (t) => pose({ rua: 0.65, rfa: 1.55 + 0.05 * S(t * 5), lua: -0.2, tilt: -0.08, thumb: true }),
  present: (t) => pose({ lua: -1.2 - 0.05 * S(t * 2), lfa: -0.35, rua: 1.2 + 0.05 * S(t * 2), rfa: 0.35, tilt: 0.04 * S(t * 1.5) }),
};

const lerp = (a, b, k) => a + (b - a) * k;
export function blendPose(a, b, k) {
  const out = { ...b };
  for (const key of Object.keys(BASE)) if (typeof b[key] === 'number') out[key] = lerp(a[key], b[key], k);
  return out;
}

export function getPose(name, t) {
  return (POSE_FNS[name] || POSE_FNS.idle)(t);
}

const dir = (a) => [Math.sin(a), Math.cos(a)];

/** Forward kinematics → joint positions (unit scale, hip at 0,0, y down). */
export function solve(p) {
  const J = {};
  J.hip = [0, 0];
  const td = dir(Math.PI + p.lean);
  J.neck = [td[0] * BONES.torso, td[1] * BONES.torso];
  J.shoulder = [td[0] * (BONES.torso - 14), td[1] * (BONES.torso - 14)];
  const hd = dir(Math.PI + p.lean + p.tilt);
  J.head = [J.neck[0] + hd[0] * (BONES.neck + BONES.head), J.neck[1] + hd[1] * (BONES.neck + BONES.head)];
  const limb = (from, a1, a2, l1, l2) => {
    const d1 = dir(a1), d2 = dir(a1 + a2);
    const mid = [from[0] + d1[0] * l1, from[1] + d1[1] * l1];
    return [mid, [mid[0] + d2[0] * l2, mid[1] + d2[1] * l2]];
  };
  [J.lElbow, J.lHand] = limb(J.shoulder, p.lua, p.lfa, BONES.upper, BONES.fore);
  [J.rElbow, J.rHand] = limb(J.shoulder, p.rua, p.rfa, BONES.upper, BONES.fore);
  [J.lKnee, J.lFoot] = limb(J.hip, p.lth, p.lsh, BONES.thigh, BONES.shin);
  [J.rKnee, J.rFoot] = limb(J.hip, p.rth, p.rsh, BONES.thigh, BONES.shin);
  return J;
}

// Cheap deterministic noise for the hand-drawn "line boil".
function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

/**
 * Draw a figure.
 * @param ctx canvas 2D context
 * @param o { x, groundY, scale, pose, expression, mouth (0..1), ink, accent, t, style, seed }
 */
export function drawStickman(ctx, o) {
  const { x, groundY, scale: k, pose: p, ink, t, style, seed = 0 } = o;
  const J = solve(p);
  // Ground the figure: lowest foot touches the floor, then apply jump lift.
  const footY = Math.max(J.lFoot[1], J.rFoot[1]);
  const baseY = groundY - footY * k - (p.lift || 0) * k;
  const boil = style.boil ? Math.floor(t * 8) : 0;
  const amp = style.boil ? 1.6 : 0;
  const P = (pt, i) => [
    x + pt[0] * k + (hash(boil * 13.3 + i * 7.1 + seed) - 0.5) * amp * 2,
    baseY + pt[1] * k + (hash(boil * 17.9 + i * 3.7 + seed) - 0.5) * amp * 2,
  ];
  const pts = {};
  Object.keys(J).forEach((key, i) => { pts[key] = P(J[key], i); });

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const lw = 13 * k;

  if (p.prop === 'stool') {
    ctx.strokeStyle = style.muted; ctx.lineWidth = 8 * k;
    const sy = pts.hip[1] + 12 * k;
    ctx.beginPath();
    ctx.moveTo(pts.hip[0] - 60 * k, sy); ctx.lineTo(pts.hip[0] + 80 * k, sy);
    ctx.moveTo(pts.hip[0] - 45 * k, sy); ctx.lineTo(pts.hip[0] - 55 * k, groundY);
    ctx.moveTo(pts.hip[0] + 65 * k, sy); ctx.lineTo(pts.hip[0] + 75 * k, groundY);
    ctx.stroke();
  }

  // soft ground shadow
  ctx.fillStyle = style.shadow;
  ctx.beginPath();
  const shw = 95 * k * (1 - Math.min(0.5, (p.lift || 0) / 260));
  ctx.ellipse(x, groundY + 6 * k, shw, 14 * k, 0, 0, Math.PI * 2);
  ctx.fill();

  const strokePath = (segments) => {
    const draw = () => {
      ctx.beginPath();
      for (const seg of segments) {
        ctx.moveTo(...seg[0]);
        for (let i = 1; i < seg.length; i++) ctx.lineTo(...seg[i]);
      }
      ctx.stroke();
    };
    if (style.glow) { ctx.shadowColor = ink; ctx.shadowBlur = 28 * k; }
    ctx.strokeStyle = ink; ctx.lineWidth = lw; draw();
    if (style.chalk) { // chalk grain: thin offset pass
      ctx.globalAlpha = 0.35; ctx.lineWidth = lw * 0.45;
      ctx.translate(1.5, -1); draw(); ctx.translate(-1.5, 1); ctx.globalAlpha = 1;
    }
    ctx.shadowBlur = 0;
  };

  strokePath([
    [pts.lFoot, pts.lKnee, pts.hip, pts.rKnee, pts.rFoot],
    [pts.hip, pts.neck],
    [pts.lHand, pts.lElbow, pts.shoulder, pts.rElbow, pts.rHand],
  ]);

  // hands
  ctx.fillStyle = ink;
  for (const h of [pts.lHand, pts.rHand]) { ctx.beginPath(); ctx.arc(h[0], h[1], 9 * k, 0, Math.PI * 2); ctx.fill(); }
  if (p.thumb) {
    ctx.lineWidth = 8 * k; ctx.beginPath();
    ctx.moveTo(pts.rHand[0], pts.rHand[1]); ctx.lineTo(pts.rHand[0], pts.rHand[1] - 26 * k); ctx.stroke();
  }

  // head
  const hr = BONES.head * k;
  const [hx, hy] = pts.head;
  if (style.glow) { ctx.shadowColor = ink; ctx.shadowBlur = 28 * k; }
  ctx.fillStyle = style.headFill;
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
  ctx.shadowBlur = 0;
  drawFace(ctx, hx, hy, hr, o.expression, o.mouth || 0, ink, t, p.tilt, o.accent);
  if (o.accessory && o.accessory !== 'none') drawAccessory(ctx, o.accessory, pts, hr, p.tilt, ink, o.accent, k);
  ctx.restore();
  return pts;
}

function drawFace(ctx, x, y, r, expr, mouth, ink, t, tilt, accent) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-tilt * 0.6);
  ctx.fillStyle = ink; ctx.strokeStyle = ink; ctx.lineWidth = r * 0.09; ctx.lineCap = 'round';
  const ex = r * 0.36, ey = -r * 0.12, er = r * 0.1;
  const blink = (t % 3.7) < 0.12;
  const eye = (sx, wink) => {
    if (blink || wink) { ctx.beginPath(); ctx.moveTo(sx - er, ey); ctx.lineTo(sx + er, ey); ctx.stroke(); return; }
    ctx.beginPath();
    ctx.arc(sx, ey, expr === 'surprised' ? er * 1.4 : er, 0, Math.PI * 2); ctx.fill();
  };
  eye(-ex, false); eye(ex, expr === 'wink');

  // brows
  ctx.beginPath();
  if (expr === 'angry') { ctx.moveTo(-ex - er * 1.6, ey - er * 2.6); ctx.lineTo(-ex + er * 1.4, ey - er * 1.6); ctx.moveTo(ex + er * 1.6, ey - er * 2.6); ctx.lineTo(ex - er * 1.4, ey - er * 1.6); }
  else if (expr === 'sad') { ctx.moveTo(-ex - er * 1.4, ey - er * 1.6); ctx.lineTo(-ex + er * 1.4, ey - er * 2.6); ctx.moveTo(ex + er * 1.4, ey - er * 1.6); ctx.lineTo(ex - er * 1.4, ey - er * 2.6); }
  else if (expr === 'thinking') { ctx.moveTo(ex - er * 1.4, ey - er * 2.9); ctx.lineTo(ex + er * 1.4, ey - er * 2.4); }
  else if (expr === 'surprised') { ctx.moveTo(-ex - er * 1.3, ey - er * 3); ctx.quadraticCurveTo(-ex, ey - er * 3.8, -ex + er * 1.3, ey - er * 3); ctx.moveTo(ex - er * 1.3, ey - er * 3); ctx.quadraticCurveTo(ex, ey - er * 3.8, ex + er * 1.3, ey - er * 3); }
  ctx.stroke();

  // mouth
  const my = r * 0.38, mw = r * 0.34;
  ctx.beginPath();
  if (mouth > 0.05) {
    ctx.ellipse(0, my, mw * 0.7, r * 0.06 + r * 0.2 * mouth, 0, 0, Math.PI * 2); ctx.fill();
  } else if (expr === 'happy' || expr === 'wink') {
    ctx.arc(0, my - r * 0.12, mw, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
  } else if (expr === 'sad') {
    ctx.arc(0, my + r * 0.18, mw * 0.8, 1.2 * Math.PI, 1.8 * Math.PI); ctx.stroke();
  } else if (expr === 'surprised') {
    ctx.ellipse(0, my, r * 0.13, r * 0.17, 0, 0, Math.PI * 2); ctx.stroke();
  } else if (expr === 'angry') {
    ctx.moveTo(-mw * 0.7, my + r * 0.05); ctx.lineTo(mw * 0.7, my - r * 0.02); ctx.stroke();
  } else if (expr === 'thinking') {
    ctx.moveTo(-mw * 0.5, my); ctx.quadraticCurveTo(0, my + r * 0.06, mw * 0.6, my - r * 0.08); ctx.stroke();
  } else {
    ctx.moveTo(-mw * 0.6, my); ctx.lineTo(mw * 0.6, my); ctx.stroke();
  }
  // blush for happy
  if ((expr === 'happy' || expr === 'wink') && accent) {
    ctx.globalAlpha = 0.35; ctx.fillStyle = accent;
    ctx.beginPath(); ctx.ellipse(-r * 0.58, r * 0.18, r * 0.14, r * 0.08, 0, 0, Math.PI * 2); ctx.ellipse(r * 0.58, r * 0.18, r * 0.14, r * 0.08, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export const FIGURE_HEIGHT = BONES.thigh + BONES.shin + BONES.torso + BONES.neck + BONES.head * 2;


// Accessories give each character an identity at almost no cost: drawn in head space.
function drawAccessory(ctx, kind, pts, r, tilt, ink, accent, k) {
  const [hx, hy] = pts.head;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (kind === 'tie') {
    const [nx, ny] = pts.neck, [sx, sy] = pts.shoulder;
    const dx = sx - nx, dy = sy - ny;
    ctx.fillStyle = accent; ctx.strokeStyle = ink; ctx.lineWidth = 3 * k;
    ctx.beginPath();
    ctx.moveTo(nx - 9 * k, ny + 2 * k); ctx.lineTo(nx + 9 * k, ny + 2 * k);
    ctx.lineTo(nx + dx * 2.6 + 12 * k, ny + dy * 2.6); ctx.lineTo(nx + dx * 3.3, ny + dy * 3.3 + 10 * k);
    ctx.lineTo(nx + dx * 2.6 - 12 * k, ny + dy * 2.6); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore(); return;
  }
  ctx.translate(hx, hy); ctx.rotate(-tilt * 0.6);
  ctx.strokeStyle = ink; ctx.fillStyle = accent; ctx.lineWidth = r * 0.12;
  switch (kind) {
    case 'cap':
      ctx.beginPath(); ctx.arc(0, -r * 0.25, r * 1.02, Math.PI * 1.08, Math.PI * 1.92); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(r * 0.55, -r * 0.6); ctx.quadraticCurveTo(r * 1.5, -r * 0.62, r * 1.65, -r * 0.42); ctx.stroke();
      break;
    case 'glasses':
      ctx.lineWidth = r * 0.08; ctx.fillStyle = 'rgba(255,255,255,0.15)';
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(sx * r * 0.36, -r * 0.12, r * 0.24, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(-r * 0.12, -r * 0.14); ctx.lineTo(r * 0.12, -r * 0.14); ctx.stroke();
      break;
    case 'bow':
      ctx.save(); ctx.translate(r * 0.62, -r * 0.82); ctx.rotate(0.4);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-r * 0.45, -r * 0.28); ctx.lineTo(-r * 0.45, r * 0.28); ctx.closePath();
      ctx.moveTo(0, 0); ctx.lineTo(r * 0.45, -r * 0.28); ctx.lineTo(r * 0.45, r * 0.28); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.1, 0, Math.PI * 2); ctx.fillStyle = ink; ctx.fill(); ctx.restore();
      break;
    case 'crown':
      ctx.beginPath(); ctx.moveTo(-r * 0.6, -r * 0.85); ctx.lineTo(-r * 0.6, -r * 1.45); ctx.lineTo(-r * 0.3, -r * 1.12); ctx.lineTo(0, -r * 1.55);
      ctx.lineTo(r * 0.3, -r * 1.12); ctx.lineTo(r * 0.6, -r * 1.45); ctx.lineTo(r * 0.6, -r * 0.85); ctx.closePath(); ctx.fill(); ctx.stroke();
      break;
    case 'headphones':
      ctx.lineWidth = r * 0.14;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.18, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.roundRect(sx * r * 1.12 - r * 0.2, -r * 0.3, r * 0.4, r * 0.62, r * 0.15); ctx.fill(); ctx.stroke(); }
      break;
    case 'hair':
      ctx.lineWidth = r * 0.12;
      ctx.beginPath();
      for (let i = -3; i <= 3; i++) { const a = -Math.PI / 2 + i * 0.28; ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); ctx.lineTo(Math.cos(a) * r * 1.38, Math.sin(a) * r * 1.38 - r * 0.05); }
      ctx.stroke();
      break;
    default: break;
  }
  ctx.restore();
}
