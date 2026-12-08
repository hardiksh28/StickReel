// Vector props drawn in code — no image assets, no licensing worries, any colour.
// Each draws centred on (0,0) in a ~120px box; caller translates/scales.

const TAU = Math.PI * 2;

function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function star(c, r1, r2, n = 5) {
  c.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? r2 : r1, a = (i / (n * 2)) * TAU - Math.PI / 2;
    c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  c.closePath();
}
function txt(c, s, size, color) {
  c.fillStyle = color; c.font = `700 ${size}px Kalam, "Comic Sans MS", sans-serif`;
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(s, 0, size * 0.06);
}

export const PROP_FNS = {
  lightbulb(c, ink, acc) {
    c.fillStyle = acc; c.beginPath(); c.arc(0, -15, 42, 0, TAU); c.fill(); c.stroke();
    rr(c, -20, 25, 40, 30, 6); c.fillStyle = ink; c.fill();
    c.beginPath(); for (let i = 0; i < 7; i++) { const a = -Math.PI + (i / 6) * Math.PI; c.moveTo(Math.cos(a) * 55, -15 + Math.sin(a) * 55); c.lineTo(Math.cos(a) * 72, -15 + Math.sin(a) * 72); } c.stroke();
  },
  phone(c, ink, acc) {
    rr(c, -34, -60, 68, 120, 12); c.fillStyle = ink; c.fill();
    rr(c, -27, -48, 54, 92, 6); c.fillStyle = acc; c.fill();
    c.fillStyle = ink; c.beginPath(); c.arc(0, 52, 4, 0, TAU); c.fill();
  },
  money(c, ink, acc) {
    rr(c, -60, -34, 120, 68, 8); c.fillStyle = acc; c.fill(); c.stroke();
    c.beginPath(); c.arc(0, 0, 20, 0, TAU); c.stroke(); txt(c, '$', 30, ink);
  },
  heart(c, ink, acc) {
    c.beginPath(); c.moveTo(0, 45);
    c.bezierCurveTo(-70, -5, -40, -60, 0, -25); c.bezierCurveTo(40, -60, 70, -5, 0, 45);
    c.fillStyle = acc; c.fill(); c.stroke();
  },
  question(c, ink, acc) { txt(c, '?', 130, acc); },
  exclamation(c, ink, acc) { txt(c, '!', 130, acc); },
  'chart-up'(c, ink, acc) {
    c.beginPath(); c.moveTo(-60, -55); c.lineTo(-60, 50); c.lineTo(60, 50); c.stroke();
    c.fillStyle = acc; [[-45, 20], [-15, -5], [15, -25], [42, -45]].forEach(([x, top]) => { c.fillRect(x, top, 20, 50 - top); });
  },
  'chart-down'(c, ink, acc) {
    c.beginPath(); c.moveTo(-60, -55); c.lineTo(-60, 50); c.lineTo(60, 50); c.stroke();
    c.strokeStyle = acc; c.beginPath(); c.moveTo(-50, -40); c.lineTo(-15, -10); c.lineTo(10, -20); c.lineTo(50, 35); c.stroke();
    c.beginPath(); c.moveTo(50, 35); c.lineTo(30, 32); c.moveTo(50, 35); c.lineTo(48, 15); c.stroke();
  },
  clock(c, ink, acc) {
    c.fillStyle = acc; c.beginPath(); c.arc(0, 0, 55, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -35); c.moveTo(0, 0); c.lineTo(25, 10); c.stroke();
  },
  globe(c, ink, acc) {
    c.fillStyle = acc; c.beginPath(); c.arc(0, 0, 55, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.ellipse(0, 0, 22, 55, 0, 0, TAU); c.moveTo(-55, 0); c.lineTo(55, 0); c.moveTo(-48, -25); c.lineTo(48, -25); c.moveTo(-48, 25); c.lineTo(48, 25); c.stroke();
  },
  house(c, ink, acc) {
    c.beginPath(); c.moveTo(-60, -5); c.lineTo(0, -60); c.lineTo(60, -5); c.stroke();
    rr(c, -45, -10, 90, 65, 4); c.fillStyle = acc; c.fill(); c.stroke();
    rr(c, -12, 20, 24, 35, 3); c.fillStyle = ink; c.fill();
  },
  book(c, ink, acc) {
    c.fillStyle = acc; c.beginPath(); c.moveTo(0, -35); c.quadraticCurveTo(-35, -50, -65, -38); c.lineTo(-65, 45); c.quadraticCurveTo(-35, 32, 0, 48); c.quadraticCurveTo(35, 32, 65, 45); c.lineTo(65, -38); c.quadraticCurveTo(35, -50, 0, -35); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(0, -35); c.lineTo(0, 48); c.stroke();
  },
  laptop(c, ink, acc) {
    rr(c, -52, -45, 104, 68, 6); c.fillStyle = ink; c.fill();
    rr(c, -44, -38, 88, 54, 3); c.fillStyle = acc; c.fill();
    rr(c, -66, 26, 132, 12, 5); c.fillStyle = ink; c.fill();
  },
  rocket(c, ink, acc) {
    c.fillStyle = acc; c.beginPath(); c.moveTo(0, -65); c.quadraticCurveTo(32, -30, 22, 35); c.lineTo(-22, 35); c.quadraticCurveTo(-32, -30, 0, -65); c.fill(); c.stroke();
    c.beginPath(); c.arc(0, -15, 10, 0, TAU); c.stroke();
    c.beginPath(); c.moveTo(-22, 15); c.lineTo(-40, 45); c.lineTo(-20, 35); c.moveTo(22, 15); c.lineTo(40, 45); c.lineTo(20, 35); c.stroke();
    c.fillStyle = '#ff8a3d'; c.beginPath(); c.moveTo(-12, 38); c.lineTo(0, 68); c.lineTo(12, 38); c.fill();
  },
  star(c, ink, acc) { star(c, 60, 26); c.fillStyle = acc; c.fill(); c.stroke(); },
  warning(c, ink, acc) {
    c.beginPath(); c.moveTo(0, -60); c.lineTo(62, 48); c.lineTo(-62, 48); c.closePath(); c.fillStyle = acc; c.fill(); c.stroke();
    c.save(); c.translate(0, 8); txt(c, '!', 70, ink); c.restore();
  },
  check(c, ink, acc) {
    c.fillStyle = acc; c.beginPath(); c.arc(0, 0, 55, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-25, 2); c.lineTo(-6, 22); c.lineTo(28, -20); c.stroke();
  },
  cross(c, ink, acc) {
    c.fillStyle = acc; c.beginPath(); c.arc(0, 0, 55, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-22, -22); c.lineTo(22, 22); c.moveTo(22, -22); c.lineTo(-22, 22); c.stroke();
  },
  brain(c, ink, acc) {
    c.fillStyle = acc;
    c.beginPath(); [[-25, -18, 30], [12, -24, 30], [32, 8, 26], [-30, 14, 26], [0, 16, 28]].forEach(([x, y, r]) => { c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU); }); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(0, -48); c.bezierCurveTo(-10, -20, 10, 0, 0, 40); c.stroke();
  },
  trophy(c, ink, acc) {
    c.fillStyle = acc; c.beginPath(); c.moveTo(-38, -55); c.lineTo(38, -55); c.quadraticCurveTo(38, 10, 0, 15); c.quadraticCurveTo(-38, 10, -38, -55); c.fill(); c.stroke();
    c.beginPath(); c.arc(-40, -32, 16, Math.PI * 0.5, Math.PI * 1.5); c.arc(40, -32, 16, -Math.PI * 0.5, Math.PI * 0.5); c.stroke();
    c.beginPath(); c.moveTo(0, 15); c.lineTo(0, 38); c.stroke(); rr(c, -30, 38, 60, 16, 4); c.fillStyle = ink; c.fill();
  },
  coffee(c, ink, acc) {
    rr(c, -40, -25, 70, 75, 10); c.fillStyle = acc; c.fill(); c.stroke();
    c.beginPath(); c.arc(32, 10, 16, -Math.PI / 2, Math.PI / 2); c.stroke();
    c.beginPath(); c.moveTo(-15, -40); c.quadraticCurveTo(-25, -55, -15, -68); c.moveTo(5, -40); c.quadraticCurveTo(-5, -55, 5, -68); c.stroke();
  },
  gift(c, ink, acc) {
    rr(c, -50, -20, 100, 70, 4); c.fillStyle = acc; c.fill(); c.stroke();
    rr(c, -56, -38, 112, 20, 4); c.fill(); c.stroke();
    c.beginPath(); c.moveTo(0, -38); c.lineTo(0, 50); c.stroke();
    c.beginPath(); c.ellipse(-16, -48, 16, 10, 0.3, 0, TAU); c.ellipse(16, -48, 16, 10, -0.3, 0, TAU); c.stroke();
  },
  lock(c, ink, acc) {
    c.beginPath(); c.arc(0, -15, 30, Math.PI, 0); c.lineTo(30, 5); c.moveTo(-30, 5); c.lineTo(-30, -15); c.stroke();
    rr(c, -48, 0, 96, 62, 10); c.fillStyle = acc; c.fill(); c.stroke();
    c.fillStyle = ink; c.beginPath(); c.arc(0, 28, 9, 0, TAU); c.fill();
  },
  bank(c, ink, acc) {
    c.fillStyle = acc; c.beginPath(); c.moveTo(-65, -20); c.lineTo(0, -62); c.lineTo(65, -20); c.closePath(); c.fill(); c.stroke();
    c.beginPath(); [-45, -15, 15, 45].forEach((x) => { c.moveTo(x, -12); c.lineTo(x, 40); }); c.moveTo(-65, 48); c.lineTo(65, 48); c.stroke();
  },
  card(c, ink, acc) {
    rr(c, -62, -40, 124, 80, 10); c.fillStyle = acc; c.fill(); c.stroke();
    c.fillStyle = ink; c.fillRect(-62, -22, 124, 14); rr(c, -48, 10, 28, 20, 3); c.fill();
  },
};

export function drawProp(ctx, name, x, y, size, ink, accent, lineScale = 1) {
  const fn = PROP_FNS[name];
  if (!fn) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 120, size / 120);
  ctx.strokeStyle = ink; ctx.lineWidth = 7 * lineScale; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  fn(ctx, ink, accent);
  ctx.restore();
}
