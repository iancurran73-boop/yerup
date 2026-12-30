// The pictures: the horses, the course and the winner's enclosure, all drawn on one canvas. No image files.
import { HORSES, type Horse } from './horses';
import { clamp, smooth, type Race } from './model';
import { drawFunny } from './drawfun';
import type { Kind } from './rules';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2, UNIT = 240;      // a horse is drawn 240 units long, nose at x = 0, ground at y = 0
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };

/* ------------------------------------------------------------------ a horse and its jockey */
const STRIDE = 2.7;                        // horse lengths covered in one full stride
const STANCE = 0.18, REACH = (STANCE * STRIDE * UNIT) / 2;   // while a hoof is down it moves back exactly as fast as the ground
const FALLS = { hindNear: 0, hindFar: 0.11, foreFar: 0.4, foreNear: 0.53 };
/* Where a hoof is at a moment in the stride: on the ground sliding back, or swinging forward through the air. */
function hoof(p: number, lift: number, late: number) {
  p -= Math.floor(p);
  if (p < STANCE) return { x: REACH * (1 - (2 * p) / STANCE), y: 0, bend: 0 };
  const k = (p - STANCE) / (1 - STANCE), e = k < 0.12 ? 0.02 * (k / 0.12) : 0.02 + 0.98 * smooth(0.12, 0.96, k);
  return { x: mix(-REACH, REACH, e), y: -lift * Math.sin(Math.PI * Math.pow(k, late)), bend: Math.sin(Math.PI * k) };
}
function limb(c: Ctx, hx: number, hy: number, fx: number, fy: number, a: number, b: number, way: number, widths: number[], coat: string, sock: string, bend: number) {
  // two bones from the hip or shoulder to the fetlock, then a short pastern and the hoof
  let dx = fx - hx, dy = fy - 13 - hy, d = Math.hypot(dx, dy); const max = a + b - 1.5;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  const ax = hx + dx, ay = hy + dy, base = Math.atan2(dy, dx), q = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)) * way;
  const kx = hx + Math.cos(base + q) * a, ky = hy + Math.sin(base + q) * a;
  const [w0, w1, w2] = widths;
  const taper = (x1: number, y1: number, r1: number, x2: number, y2: number, r2: number) => { const t = Math.atan2(y2 - y1, x2 - x1) + Math.PI / 2, cx = Math.cos(t), sy = Math.sin(t); c.beginPath(); c.moveTo(x1 + cx * r1, y1 + sy * r1); c.lineTo(x2 + cx * r2, y2 + sy * r2); c.arc(x2, y2, r2, t, t + Math.PI, true); c.lineTo(x1 - cx * r1, y1 - sy * r1); c.arc(x1, y1, r1, t + Math.PI, t, true); c.fill(); };
  c.fillStyle = coat; taper(hx, hy, w0, kx, ky, w1); taper(kx, ky, w1 * 0.92, ax, ay, w2);
  const tip = 0.35 + bend * 1.5, tx = ax + Math.cos(Math.PI / 2 - 0.35 + tip) * 12, ty = ay + Math.sin(Math.PI / 2 - 0.35 + tip) * 12;
  c.fillStyle = sock; taper(mix(kx, ax, 0.62), mix(ky, ay, 0.62), w2 * 1.08, ax, ay, w2 * 1.05); taper(ax, ay, w2, tx, ty, w2 * 0.9);
  c.fillStyle = '#1a1512'; c.beginPath(); const hAng = tip - 0.35; c.save(); c.translate(tx, ty); c.rotate(hAng); c.moveTo(-5, -2); c.lineTo(5, -2); c.lineTo(9, 5); c.lineTo(-5, 5); c.closePath(); c.fill(); c.restore();
}
/* go: 0 standing in the stalls, 1 flat out. push: how hard the jockey is riding. */
function drawHorse(c: Ctx, h: Horse, n: number, phase: number, go: number, push: number, time: number) {
  const s = Math.sin(phase * TAU), co = Math.cos(phase * TAU), idle = 1 - go;
  const bob = go * (-7 * Math.sin((phase - 0.62) * TAU) - 5) + idle * (Math.sin(time * 1.6 + n) * 0.8 - 8), pitch = go * 0.055 * Math.sin((phase + 0.02) * TAU);
  const nod = go * 7 * Math.sin((phase - 0.2) * TAU) + idle * Math.sin(time * 1.1 + n * 2) * 4;
  const foot = (off: number, still: number, lift: number, late: number) => { const f = hoof(phase - off, lift, late); return { x: mix(still, f.x, go), y: f.y * go, bend: f.bend * go }; };
  const hn = foot(FALLS.hindNear, -8, 27, 1.25), hf = foot(FALLS.hindFar, 12, 27, 1.25), ff = foot(FALLS.foreFar, 7, 48, 0.8), fn = foot(FALLS.foreNear, -5, 48, 0.8);
  // the trunk rocks about its middle; the hoofs stay with the ground
  const cx = -122, cy = -118, P = (x: number, y: number): [number, number] => { const X = x - cx, Y = y - cy; return [cx + X * Math.cos(pitch) - Y * Math.sin(pitch), cy + bob + X * Math.sin(pitch) + Y * Math.cos(pitch)]; };
  const hip = P(-171, -116), sh = P(-74, -108);
  const pale = n === 4 || n === 7, sock = pale ? h.dark : n % 3 === 0 ? '#F1E9DD' : h.dark;
  // far legs
  limb(c, hip[0] + 7, hip[1], hip[0] + 10 + hf.x, hf.y, 54, 58, 1, [15, 8, 5], h.dark, h.dark, hf.bend);
  limb(c, sh[0] + 6, sh[1], sh[0] + 14 + ff.x, ff.y, 52, 56, -1, [12, 7, 5], h.dark, h.dark, ff.bend);
  // tail
  const [tx, ty] = P(-198, -137), fl = go * 1, sw = Math.sin(phase * TAU + 1) * 7 * go + Math.sin(time * 1.3 + n) * 3;
  c.fillStyle = h.mane; c.beginPath(); c.moveTo(tx + 6, ty - 5);
  c.bezierCurveTo(tx - 18 - 12 * fl, ty - 14 * fl, tx - 34 * fl - 12, ty + mix(20, -6, fl) + sw * 0.5, tx - 62 * fl - 14, ty + mix(66, 12, fl) + sw);
  c.bezierCurveTo(tx - 40 * fl - 10, ty + mix(56, 14, fl) + sw * 0.6, tx - 24 * fl - 4, ty + mix(40, 20, fl), tx + 2, ty + 12); c.closePath(); c.fill();
  // the trunk, neck and head, drawn inside one rocking frame
  c.save(); c.translate(cx, cy + bob); c.rotate(pitch); c.translate(-cx, -cy);
  const coat = c.createLinearGradient(0, -170, 0, -78); coat.addColorStop(0, h.coat); coat.addColorStop(0.55, h.coat); coat.addColorStop(1, h.dark);
  const hx = go * 3 * co, hy = nod;         // the head reaches and nods
  c.fillStyle = coat; c.beginPath();
  c.moveTo(-104, -146);
  c.bezierCurveTo(-124, -138, -142, -146, -164, -152); c.bezierCurveTo(-186, -156, -202, -142, -202, -124); c.bezierCurveTo(-203, -106, -192, -92, -176, -88);
  c.bezierCurveTo(-164, -94, -152, -98, -138, -92); c.bezierCurveTo(-118, -82, -94, -78, -74, -84); c.bezierCurveTo(-56, -90, -50, -104, -52, -116);
  c.bezierCurveTo(-46, -126, -38 + hx, -134 + hy * 0.6, -32 + hx, -139 + hy); c.lineTo(-44 + hx, -166 + hy);
  c.bezierCurveTo(-62 + hx * 0.6, -168 + hy * 0.6, -84, -160, -104, -146); c.closePath(); c.fill();
  // haunch and shoulder, picked out with light
  c.globalAlpha = 0.16; c.fillStyle = '#fff'; c.beginPath(); c.ellipse(-172, -134, 23, 11, -0.35, 0, TAU); c.fill(); c.beginPath(); c.ellipse(-80, -122, 9, 21, 0.45, 0, TAU); c.fill();
  c.globalAlpha = 0.2; c.strokeStyle = '#000'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(-148, -100); c.quadraticCurveTo(-156, -118, -146, -134); c.stroke(); c.beginPath(); c.moveTo(-94, -92); c.quadraticCurveTo(-98, -112, -88, -130); c.stroke(); c.globalAlpha = 1;
  // mane
  c.fillStyle = h.mane; c.beginPath(); c.moveTo(-40 + hx, -169 + hy);
  for (let i = 0; i <= 6; i++) { const k = i / 6, x = mix(-44 + hx, -100, k), y = mix(-168 + hy, -147, k) - Math.sin(k * Math.PI) * 4, up = go * (7 + 5 * Math.sin(phase * TAU + i * 0.9)); c.quadraticCurveTo(x - 2, y - up - 3, x - 13 * go - 3, y - up * 0.7 + 1); c.lineTo(x - 3, y + 5); }
  c.lineTo(-98, -138); c.quadraticCurveTo(-66, -152 + hy * 0.5, -40 + hx, -157 + hy); c.closePath(); c.fill();
  // head
  c.save(); c.translate(-40 + hx, -154 + hy); c.rotate(mix(0.62, 0.36, go) + go * 0.05 * s);
  c.fillStyle = h.dark; c.beginPath(); c.moveTo(-1, -9); c.lineTo(-3, -25); c.lineTo(8, -12); c.closePath(); c.fill();
  c.fillStyle = h.coat; c.beginPath(); c.moveTo(-8, -10); c.bezierCurveTo(4, -17, 16, -13, 26, -8); c.lineTo(42, -4); c.bezierCurveTo(50, -1, 51, 9, 45, 13); c.bezierCurveTo(38, 16, 30, 12, 24, 13); c.bezierCurveTo(12, 19, -2, 20, -8, 12); c.closePath(); c.fill();
  c.fillStyle = h.coat; c.beginPath(); c.moveTo(0, -9); c.lineTo(1, -27); c.lineTo(12, -11); c.closePath(); c.fill();
  c.fillStyle = h.dark; c.beginPath(); c.ellipse(45, 6, 7, 8, 0.1, 0, TAU); c.fill();
  if (n % 2 === 0) { c.fillStyle = '#F6EFE4'; c.beginPath(); c.moveTo(16, -12); c.lineTo(39, -5); c.lineTo(37, -1); c.lineTo(17, -7); c.closePath(); c.fill(); }
  c.fillStyle = '#0c0908'; c.beginPath(); c.ellipse(15, -4, 3.3, 3, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(47, 3, 1.8, 2.6, 0.4, 0, TAU); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(16, -5, 1, 0, TAU); c.fill();
  c.strokeStyle = h.colour; c.lineWidth = 3; c.beginPath(); c.moveTo(3, -13); c.lineTo(5, 16); c.moveTo(31, -8); c.lineTo(29, 13); c.moveTo(4, 2); c.lineTo(30, 4); c.stroke();
  c.restore();
  // number cloth
  c.fillStyle = h.colour; c.strokeStyle = 'rgba(0,0,0,.28)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-151, -149); c.lineTo(-104, -146); c.lineTo(-108, -103); c.lineTo(-150, -105); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = h.on; c.font = '800 38px "Inter Tight Variable","Inter Tight",system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n + 1), -128, -124);
  c.restore();
  // near legs go over the body
  limb(c, hip[0], hip[1], hip[0] + 2 + hn.x, hn.y, 54, 58, 1, [19, 9, 5.5], h.coat, sock, hn.bend);
  limb(c, sh[0], sh[1], sh[0] + 6 + fn.x, fn.y, 52, 56, -1, [14, 8, 5.5], h.coat, sock, fn.bend);
  jockey(c, h, phase, go, push, bob, P, hx, hy);
}
function jockey(c: Ctx, h: Horse, phase: number, go: number, push: number, bob: number, P: (x: number, y: number) => [number, number], hx: number, hy: number) {
  // The rider floats: legs take up the horse's rocking, so the back stays nearly level.
  const lift = -bob * 0.55, drive = go * push * Math.sin((phase - 0.15) * TAU);
  const J = (x: number, y: number): [number, number] => { const p = P(x, y); return [p[0], p[1] + lift]; };
  const foot = P(-108, -112), knee = P(-88, -141 + lift * 0.4), seat = J(mix(-122, -130, go), mix(-168, -178, go)), neck = J(mix(-90, -82, go) + drive * 5, mix(-206, -194, go) + drive * 1.5), hand = P(-54 + drive * 10 + hx, -156 + hy * 0.7);
  const line = (pts: [number, number][], w: number, col: string) => { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke(); };
  const bit = P(-13 + hx, -138 + hy); line([bit, hand], 2, '#241a14');
  line([seat, knee], 15, '#F4F1EA'); line([knee, [mix(knee[0], foot[0], 0.35), mix(knee[1], foot[1], 0.35)], foot], 10, '#17130f'); line([foot, [foot[0] + 11, foot[1] + 2]], 7, '#17130f');
  // the back, in the horse's colours
  c.save(); c.beginPath(); const a = Math.atan2(neck[1] - seat[1], neck[0] - seat[0]), len = Math.hypot(neck[0] - seat[0], neck[1] - seat[1]);
  c.translate(seat[0], seat[1]); c.rotate(a);
  c.moveTo(-9, 6); c.bezierCurveTo(-13, -9, 6, -19, len * 0.55, -17); c.bezierCurveTo(len * 0.9, -16, len + 9, -8, len + 7, 3); c.bezierCurveTo(len, 14, len * 0.5, 13, 8, 12); c.closePath(); c.fillStyle = h.colour; c.fill(); c.save(); c.clip(); c.fillStyle = h.trim;
  if (h.silks === 'hoops') for (let i = 0; i < 3; i++) c.fillRect(4 + i * 18, -30, 8, 60);
  if (h.silks === 'halves') c.fillRect(len * 0.5, -30, 60, 60);
  if (h.silks === 'sash') { c.rotate(0.7); c.fillRect(12, -50, 11, 90); }
  if (h.silks === 'spots') for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(2 + (i % 5) * 13 + (i > 4 ? 6 : 0), i > 4 ? 3 : -8, 4, 0, TAU); c.fill(); }
  if (h.silks === 'chevron') { c.beginPath(); c.moveTo(12, -30); c.lineTo(30, 0); c.lineTo(12, 30); c.lineTo(23, 30); c.lineTo(42, 0); c.lineTo(23, -30); c.fill(); }
  c.restore(); c.restore();
  const elbow: [number, number] = [mix(neck[0], hand[0], 0.4) - 5, mix(neck[1], hand[1], 0.5) + 11];
  const arm: [number, number] = [neck[0] - 3, neck[1] + 4]; line([arm, elbow, hand], 11.5, 'rgba(0,0,0,.22)'); line([arm, elbow], 10, h.colour); line([elbow, hand], 8.5, h.trim); c.fillStyle = '#E9B992'; c.beginPath(); c.arc(hand[0], hand[1], 4.6, 0, TAU); c.fill();
  // head: face, goggles, cap
  const x = neck[0] + 13, y = neck[1] - 9;
  c.fillStyle = '#E9B992'; c.beginPath(); c.ellipse(x + 3, y + 3, 9.5, 10, 0.2, 0, TAU); c.fill();
  c.fillStyle = h.colour; c.beginPath(); c.arc(x, y - 2, 13, Math.PI * 0.94, TAU * 1.0); c.closePath(); c.fill(); c.fillStyle = h.trim; c.beginPath(); c.ellipse(x + 12, y - 2.5, 9, 2.8, 0.12, 0, TAU); c.fill(); c.beginPath(); c.arc(x - 1, y - 15, 3, 0, TAU); c.fill();
  c.fillStyle = '#1a1512'; c.beginPath(); c.roundRect(x + 4, y, 9, 5, 2.4); c.fill();
}

/* Whoever is running, 240 units long like a horse. */
export const drawRunner = (c: Ctx, kind: Kind, h: Horse, n: number, phase: number, go: number, push: number, time: number) => (kind === 'horses' ? drawHorse(c, h, n, phase, go, push, time) : drawFunny(c, kind, h, n, phase, go, time));

/* ------------------------------------------------------------------ the course */
type Tile = { img: HTMLCanvasElement; w: number };
type View = { w: number; h: number; L: number; horizon: number; top: number; low: number; far: Tile; trees: Tile; crowd: Tile[]; sky: HTMLCanvasElement; puff: HTMLCanvasElement; accent: string };
const canvas = (w: number, h: number) => { const e = document.createElement('canvas'); e.width = Math.max(1, Math.ceil(w)); e.height = Math.max(1, Math.ceil(h)); return e; };

/* The slow-moving scenery is painted once for the size of the screen, then slid along. */
export function makeView(w: number, h: number, accent: string): View {
  const wide = w / h > 1.1, horizon = h * (wide ? 0.44 : 0.4), top = h * (wide ? 0.545 : 0.5), low = h * (wide ? 0.925 : 0.9), L = wide ? Math.min(w / 7.5, h / 4) : w / 6.6;
  const sky = canvas(w, horizon + 4), s = sky.getContext('2d')!;
  const g = s.createLinearGradient(0, 0, 0, horizon); g.addColorStop(0, '#2B2A55'); g.addColorStop(0.38, '#8A4470'); g.addColorStop(0.72, accent); g.addColorStop(1, '#FFD9A0'); s.fillStyle = g; s.fillRect(0, 0, w, horizon + 4);
  const sx = w * 0.72, sy = horizon * 0.8, sun = s.createRadialGradient(sx, sy, 0, sx, sy, h * 0.42); sun.addColorStop(0, 'rgba(255,244,205,.95)'); sun.addColorStop(0.17, 'rgba(255,236,180,.75)'); sun.addColorStop(0.19, 'rgba(255,214,140,.38)'); sun.addColorStop(1, 'rgba(255,190,120,0)'); s.fillStyle = sun; s.fillRect(0, 0, w, horizon + 4);
  for (let i = 0; i < 9; i++) { const x = hash(i + 3) * w, y = horizon * (0.12 + hash(i + 40) * 0.5), r = h * (0.05 + hash(i + 70) * 0.09); s.fillStyle = `rgba(255,214,190,${0.1 + hash(i) * 0.13})`; s.beginPath(); for (let k = 0; k < 4; k++) { const ex = x + (k - 1.5) * r * 0.9, ew = r * (1.3 - Math.abs(k - 1.5) * 0.3); s.moveTo(ex + ew, y); s.ellipse(ex, y + hash(i * 9 + k) * r * 0.12, ew, r * 0.1, 0, 0, TAU); } s.fill(); }

  const strip = (tw: number, th: number, paint: (c: Ctx) => void): Tile => { const e = canvas(tw, th), W = e.width; paint(e.getContext('2d')!); return { img: e, w: W }; };
  // the town behind the course: hills, terraces, a church, the pub with its lights on
  const fh = h * 0.2, fw = Math.ceil(Math.max(w, h) * 1.25);
  const far = strip(fw, fh, (c) => {
    c.fillStyle = '#7A4666'; c.beginPath(); c.moveTo(0, fh); for (let x = 0; x <= fw; x += 8) { const k = (x / fw) * TAU; c.lineTo(x, fh * (0.42 + 0.14 * Math.sin(k * 2 + 1) + 0.07 * Math.sin(k * 5))); } c.lineTo(fw, fh); c.fill();
    c.fillStyle = '#4C2F52'; let x = 0, i = 0;
    while (x < fw - fh * 0.3) { const bw = fh * (0.16 + hash(i + 5) * 0.16), bh = fh * (0.2 + hash(i + 31) * 0.16), y = fh - bh; c.fillStyle = '#4C2F52'; c.fillRect(x, y, bw + 1, bh); c.beginPath(); c.moveTo(x - 2, y); c.lineTo(x + bw / 2, y - fh * 0.1); c.lineTo(x + bw + 2, y); c.fill(); c.fillRect(x + bw * 0.7, y - fh * 0.12, bw * 0.14, fh * 0.12);
      if (i % 9 === 4) { c.fillRect(x + bw, y - fh * 0.22, fh * 0.12, fh); c.beginPath(); c.moveTo(x + bw - 2, y - fh * 0.22); c.lineTo(x + bw + fh * 0.06, y - fh * 0.5); c.lineTo(x + bw + fh * 0.12 + 2, y - fh * 0.22); c.fill(); }
      c.fillStyle = 'rgba(255,212,130,.85)'; for (let k = 0; k < 3; k++) if (hash(i * 7 + k) > 0.45) c.fillRect(x + bw * (0.16 + k * 0.27), y + bh * 0.25, bw * 0.13, bh * 0.2);
      x += bw; i++; }
  });
  const th = h * 0.17, tw = Math.ceil(Math.max(w, h) * 1.4);
  const trees = strip(tw, th, (c) => { for (let i = 0; i < 26; i++) { const x = (i / 26) * tw + hash(i) * 20, r = th * (0.2 + hash(i + 12) * 0.17); for (const o of [0, tw, -tw]) { for (let k = 0; k < 5; k++) { c.fillStyle = ['#1F4A3D', '#28584A', '#1A3F36'][(i + k) % 3]; c.beginPath(); c.arc(x + o + (hash(i * 5 + k) - 0.5) * r * 2, th - r * (0.5 + hash(i * 3 + k) * 0.9), r * (0.55 + hash(i + k * 4) * 0.35), 0, TAU); c.fill(); } } } c.fillStyle = '#17382F'; c.fillRect(0, th * 0.86, tw, th * 0.14); });
  // the stand: two drawings of the same crowd, so it can bounce
  const ch = h * 0.3, cw = Math.ceil(h * 1.5), tones = ['#F2C6A0', '#C98D62', '#8D5A3B', '#F7D9BE', '#6B4129'], tops = HORSES.map((x) => x.colour).concat(['#FFFDF6', '#FF7A5C', '#3C3A52', '#7FB7BE']);
  const crowd = [0, 1].map((f) => strip(cw, ch, (c) => {
    c.fillStyle = '#2A2438'; c.fillRect(0, ch * 0.2, cw, ch * 0.8);
    for (let row = 0; row < 6; row++) { const y = ch * (0.36 + row * 0.115), r = ch * (0.024 + row * 0.0022), gap = r * 2.75, count = Math.floor(cw / gap); c.fillStyle = row % 2 ? '#352D46' : '#3B334D'; c.fillRect(0, y + r * 1.6, cw, ch * 0.12);
      for (let i = 0; i < count; i++) { const id = row * 200 + i; if (hash(id + 0.5) < 0.07) continue; const up = hash(id + f * 1000) > 0.5 ? r * 0.9 : 0, x = ((i + 0.5) / count) * cw + (hash(id) - 0.5) * r, yy = y - up; const top = tops[Math.floor(hash(id + 9) * tops.length)];
        c.fillStyle = top; c.beginPath(); c.roundRect(x - r * 1.05, yy + r * 0.8, r * 2.1, r * 3, r * 0.8); c.fill();
        if (hash(id + f * 77) > 0.62) { c.strokeStyle = top; c.lineWidth = r * 0.65; c.lineCap = 'round'; c.beginPath(); c.moveTo(x - r * 0.8, yy + r * 1.4); c.lineTo(x - r * 1.35, yy - r * 1.1); c.moveTo(x + r * 0.8, yy + r * 1.4); c.lineTo(x + r * 1.35, yy - r * 1.1); c.stroke(); }
        c.fillStyle = tones[Math.floor(hash(id + 4) * tones.length)]; c.beginPath(); c.arc(x, yy, r, 0, TAU); c.fill(); c.fillStyle = ['#241812', '#5B3A21', '#C9A063', '#8c8c8c'][Math.floor(hash(id + 6) * 4)]; c.beginPath(); c.arc(x, yy - r * 0.15, r, Math.PI, TAU); c.fill(); } }
    c.fillStyle = '#1C1828'; for (let i = 0; i < 4; i++) c.fillRect((i + 0.5) * (cw / 4) - 3, ch * 0.16, ch * 0.018, ch * 0.8);
    c.fillStyle = '#FFFDF6'; c.beginPath(); c.moveTo(0, ch * 0.2); c.lineTo(0, ch * 0.07); c.lineTo(cw, ch * 0.07); c.lineTo(cw, ch * 0.2); c.fill(); const sc = 24; for (let i = 0; i < sc; i++) { c.fillStyle = i % 2 ? '#FFFDF6' : accent; const x = (i / sc) * cw, bw = cw / sc; c.fillRect(x, ch * 0.07, bw + 1, ch * 0.13); c.beginPath(); c.arc(x + bw / 2, ch * 0.2, bw / 2, 0, Math.PI); c.fill(); }
  }));
  const puff = canvas(64, 64), pc = puff.getContext('2d')!, pg = pc.createRadialGradient(32, 32, 0, 32, 32, 32); pg.addColorStop(0, 'rgba(226,232,196,.9)'); pg.addColorStop(1, 'rgba(226,232,196,0)'); pc.fillStyle = pg; pc.fillRect(0, 0, 64, 64);
  return { w, h, L, horizon, top, low, far, trees, crowd, sky, puff, accent };
}
const slide = (c: Ctx, t: Tile, x: number, y: number, w: number) => { let at = -(((x % t.w) + t.w) % t.w); for (; at < w; at += t.w) c.drawImage(t.img, Math.round(at), Math.round(y)); };

type Clod = { x: number; y: number; vx: number; vy: number; r: number; life: number; lane: number; dust: boolean };
export type Stage = { clods: Clod[]; falls: number[]; last: number };
export const newStage = (): Stage => ({ clods: [], falls: [], last: 0 });

export function drawRace(c: Ctx, v: View, race: Race, clock: number, stage: Stage, calm = false) {
  const { w, h, L } = v, { r } = race.shown(clock), cam = race.camera(r), n = race.order.length, now = clock / 1000;
  const dt = clamp((clock - stage.last) / 1000, 0, 0.05) * clamp((race.shown(clock + 5).r - r) * 200); stage.last = clock;
  const mid = w * (w > h ? 0.52 : 0.56), scale = (y: number) => mix(0.74, 1.16, (y - v.top) / (v.low - v.top)), X = (x: number, y: number) => mid + (x - cam) * L * scale(y);
  const speed = clock <= 0 ? 0 : clamp(r / 2.2), excite = smooth(0.6, 1, r / race.total);
  // sky and distance
  c.drawImage(v.sky, 0, 0); slide(c, v.far, cam * L * 0.05, v.horizon - v.far.img.height + 2, w); slide(c, v.trees, cam * L * 0.16, v.horizon - v.trees.img.height + h * 0.028, w);
  // turf
  const g = c.createLinearGradient(0, v.horizon, 0, h); g.addColorStop(0, '#5C9A4C'); g.addColorStop(0.35, '#3F8844'); g.addColorStop(1, '#2B6E3A'); c.fillStyle = g; c.fillRect(0, v.horizon, w, h - v.horizon);
  const band = 2.6, y0 = v.top - h * 0.035, y1 = h, first = Math.floor((cam - w / L) / band);
  c.fillStyle = 'rgba(255,255,220,.085)'; for (let i = first; i * band < cam + w / L; i++) if (i % 2) { c.beginPath(); c.moveTo(X(i * band, y0), y0); c.lineTo(X((i + 1) * band, y0), y0); c.lineTo(X((i + 1) * band, y1), y1); c.lineTo(X(i * band, y1), y1); c.fill(); }
  // stands at the start and the finish, a hedge between
  const depth = 0.5, FX = (x: number) => mid + (x - cam) * L * depth, base = v.top - h * 0.055, st = v.crowd[Math.abs(Math.floor(now * (2 + excite * 5))) % 2];
  const D = race.distance;
  for (const [from, count] of [[-16, 2], [D - 20, 3]] as const) { const x0 = FX(from); if (x0 > w || x0 + count * st.w < 0) continue; for (let k = 0; k < count; k++) { const x = Math.round(x0 + k * st.w); if (x < w && x + st.w > 0) c.drawImage(st.img, x, Math.round(base - st.img.height)); } }
  for (let i = Math.floor((cam - w / L / depth) / 7); i * 7 < cam + w / L / depth; i++) { const at = i * 7; if (at < 26 || at > D - 24) continue; const x = FX(at), s = h * 0.001; const kind = ((i % 5) + 5) % 5;
    if (kind === 0) { c.fillStyle = '#FFFDF6'; c.beginPath(); c.moveTo(x, base - 92 * s); c.lineTo(x + 78 * s, base - 48 * s); c.lineTo(x - 78 * s, base - 48 * s); c.fill(); c.fillStyle = v.accent; c.fillRect(x - 78 * s, base - 48 * s, 156 * s, 14 * s); c.fillStyle = '#EFE7DA'; c.fillRect(x - 70 * s, base - 34 * s, 140 * s, 34 * s); c.fillStyle = '#2A2438'; c.fillRect(x - 24 * s, base - 30 * s, 48 * s, 30 * s); c.fillStyle = '#15130F'; c.font = `800 ${13 * s}px "Inter Tight Variable","Inter Tight",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('BEER TENT', x, base - 40.5 * s); }
    else { c.fillStyle = kind % 2 ? '#2C6B45' : '#245C3C'; c.beginPath(); for (let k = 0; k < 4; k++) { const rr = (24 + hash(i + k) * 16) * s; c.moveTo(x + (k - 1.5) * 32 * s + rr, base); c.arc(x + (k - 1.5) * 32 * s, base, rr, 0, Math.PI, true); } c.fill(); } }
  // bunting along the home straight
  if (cam > D * 0.72) { const y = base - h * 0.012, step = 1.1; for (let i = Math.floor((cam - w / L) / step) - 2; i * step < cam + w / L + 4; i++) { if (i * step < D * 0.78) continue; const a = FX(i * step * 1), b = FX((i + 1) * step), s = h * 0.012; c.fillStyle = HORSES[((i % 8) + 8) % 8].colour; c.beginPath(); c.moveTo(a, y); c.lineTo(b, y); c.lineTo((a + b) / 2, y + s * 1.7 + Math.sin(now * 4 + i) * s * 0.25); c.fill(); } }
  rail(c, v, X, cam, v.top - h * 0.032, 0.06);
  // furlong markers
  for (let k = 1; k <= 5; k++) { const x = X(D - k * 42, v.top - h * 0.03); if (x > -80 && x < w + 80) { const s = h / 900, y = v.top - h * 0.03; c.fillStyle = '#FFFDF6'; c.fillRect(x - 3 * s, y - 96 * s, 6 * s, 96 * s); c.beginPath(); c.arc(x, y - 104 * s, 25 * s, 0, TAU); c.fill(); c.fillStyle = '#D43A1F'; c.font = `800 ${31 * s}px "Inter Tight Variable","Inter Tight",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(k), x, y - 103 * s); } }
  // the finishing line and its post
  const lx = X(D, v.low); if (lx > -w * 0.3 && lx < w * 1.4) { const rows = 14, ya = v.top - h * 0.025, yb = h; for (let i = 0; i < rows; i++) for (let k = 0; k < 2; k++) { const p = Math.pow(i / rows, 1.15), q = Math.pow((i + 1) / rows, 1.15), a = mix(ya, yb, p), b = mix(ya, yb, q), t = 0.09; c.fillStyle = (i + k) % 2 ? '#15130F' : '#FFFFFF'; c.beginPath(); c.moveTo(X(D + (k - 1) * t, a), a); c.lineTo(X(D + k * t, a), a); c.lineTo(X(D + k * t, b), b); c.lineTo(X(D + (k - 1) * t, b), b); c.fill(); } }
  // the off: starting stalls
  const lane = (k: number) => mix(v.top, v.low, (k + 0.35) / (n - 0.3));
  const stalls = (front: boolean) => { const open = clamp(clock / 260); for (let k = 0; k <= n; k++) { const y = lane(k) - (v.low - v.top) * 0.045, s = (L / UNIT) * scale(y), x = X(0.05, y); if (x < -L * 2) continue; if (!front) { c.fillStyle = '#E9E4D8'; c.fillRect(x - 232 * s, y - 208 * s, 8 * s, 208 * s); c.fillStyle = v.accent; c.fillRect(x - 232 * s, y - 226 * s, 236 * s, 20 * s); } } if (front) for (let k = 0; k < n; k++) { const y = lane(k), s = (L / UNIT) * scale(y), x = X(0.05, y); if (x < -L) continue; c.fillStyle = '#FFFDF6'; c.fillRect(x - 2 * s, y - 206 * s, 7 * s, 206 * s); if (open < 1) { c.globalAlpha = 1 - open * 0.4; c.fillStyle = '#D9D2C2'; c.fillRect(x + 4 * s, y - 128 * s, mix(9, 50, open) * s, 84 * s); c.globalAlpha = 1; } } };
  const atGate = X(0.4, v.low) > -L; if (atGate) stalls(false);
  // fences, or ramps for the scooters
  for (const f of race.fences) { const xa = X(f, v.top - h * 0.03), xb = X(f, v.low + h * 0.03), t = h * 0.05, wide = L * 0.16; if (Math.max(xa, xb) < -200 || Math.min(xa, xb) > w + 200) continue; c.fillStyle = race.kind === 'grannies' ? '#B98A4E' : '#2B4A22'; c.beginPath(); c.moveTo(xa - wide, v.top - h * 0.03); c.lineTo(xa + wide, v.top - h * 0.03 - t * 0.8); c.lineTo(xb + wide, v.low + h * 0.03 - t * 1.25); c.lineTo(xb - wide, v.low + h * 0.03); c.fill(); }
  // the field, far side first
  const ride = clock > race.ms + 1600 ? 0.35 : 0.45 + 0.75 * excite;
  for (let k = 0; k < n; k++) {
    const y = lane(k), s = (L / UNIT) * scale(y), dist = race.at(k, r), x = X(dist, y), go = speed, phase = dist / STRIDE + hash(k + 2) * 1;
    if (x < -40 || x > w + UNIT * s) continue;
    c.fillStyle = 'rgba(10,30,20,.3)'; c.beginPath(); c.ellipse(x - 118 * s, y + 3 * s, (100 + 8 * Math.sin(phase * TAU)) * s, 10 * s, 0, 0, TAU); c.fill();
    const hop = race.leap(k, r); c.save(); c.translate(x, y - hop.y * 96 * s); c.scale(s, s); c.rotate(hop.tip * 0.2 + hop.trip * 0.1); drawRunner(c, race.kind, HORSES[k], k, phase, go, ride, now); c.restore();
    // turf kicked up as each hoof leaves the ground
    const step = Math.floor(phase * 2); if (go > 0.6 && step !== stage.falls[k] && dt > 0) { stage.falls[k] = step; for (let i = 0; i < 5; i++) stage.clods.push({ x: dist - 0.76 + Math.random() * 0.1, y: 0, vx: PACE_X - 1.6 - Math.random() * 1.8, vy: 0.5 + Math.random() * 1.25, r: 2 + Math.random() * 3.4, life: 0.75, lane: k, dust: i > 2 }); }
    for (const p of stage.clods) if (p.lane === k) { const px = X(p.x, y), py = y - p.y * L * scale(y); if (p.dust) { const R = (16 + (0.75 - p.life) * 60) * s; c.globalAlpha = 0.42 * clamp(p.life / 0.75); c.drawImage(v.puff, px - R, y - 8 * s - R * 0.6, R * 2, R * 1.2); c.globalAlpha = 1; } else { c.fillStyle = '#3B2A1C'; c.beginPath(); c.arc(px, py, p.r * s, 0, TAU); c.fill(); } }
  }
  for (const p of stage.clods) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= 4.2 * dt; if (p.y < 0) p.y = 0; p.life -= dt; } stage.clods = stage.clods.filter((p) => p.life > 0).slice(-260);
  if (atGate) stalls(true);
  // a number over every rider, readable from the bar
  for (let k = 0; k < n; k++) { const y = lane(k), s = (L / UNIT) * scale(y), x = X(race.at(k, r), y) - 70 * s, H = HORSES[k], R = Math.max(12, 19 * s), ty = y - 246 * s; if (x < -40 || x > w + 40) continue; c.fillStyle = 'rgba(0,0,0,.25)'; c.beginPath(); c.arc(x, ty + 2, R + 2, 0, TAU); c.fill(); c.fillStyle = '#FFFDF6'; c.beginPath(); c.arc(x, ty, R + 2, 0, TAU); c.fill(); c.fillStyle = H.colour; c.beginPath(); c.arc(x, ty, R, 0, TAU); c.fill(); c.fillStyle = H.on; c.font = `800 ${R * 1.35}px "Inter Tight Variable","Inter Tight",system-ui,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(k + 1), x, ty + R * 0.07); }
  if (lx > -w * 0.3 && lx < w * 1.4) { const y = v.top - h * 0.03, x = X(D, y), s = h / 900; c.fillStyle = '#FFFDF6'; c.fillRect(x - 5 * s, y - 190 * s, 10 * s, 190 * s); for (let i = 0; i < 5; i++) { c.fillStyle = '#D43A1F'; c.fillRect(x - 5 * s, y - (170 - i * 36) * s, 10 * s, 18 * s); } c.fillStyle = '#D43A1F'; c.beginPath(); c.arc(x, y - 212 * s, 34 * s, 0, TAU); c.fill(); c.fillStyle = '#FFFDF6'; c.beginPath(); c.arc(x, y - 212 * s, 23 * s, 0, TAU); c.fill(); c.fillStyle = '#D43A1F'; c.beginPath(); c.arc(x, y - 212 * s, 11 * s, 0, TAU); c.fill(); }
  // the near rail, close to the camera, and the flash as the winner crosses
  rail(c, v, (x) => mid + (x - cam) * L * 1.45, cam, h * 1.012, 0.075);
  if (race.sky !== 'day') { c.fillStyle = { night: 'rgba(10,14,46,.42)', rain: 'rgba(60,74,92,.34)', snow: 'rgba(226,236,248,.26)' }[race.sky]; c.fillRect(0, 0, w, h); }
  if (race.sky === 'rain') { c.strokeStyle = 'rgba(220,232,245,.4)'; c.lineWidth = Math.max(1, h / 700); c.beginPath(); for (let i = 0; i < 170; i++) { const x = ((hash(i) + now * 0.3) % 1.1) * w, y = ((hash(i + 60) + now * (1.7 + hash(i + 9))) % 1) * h; c.moveTo(x, y); c.lineTo(x - h * 0.012, y + h * 0.045); } c.stroke(); }
  if (race.sky === 'snow') { c.fillStyle = '#fff'; for (let i = 0; i < 150; i++) { const x = ((hash(i) + Math.sin(now * 0.7 + i) * 0.02 + 1) % 1) * w, y = ((hash(i + 60) + now * (0.09 + hash(i + 9) * 0.12)) % 1) * h; c.beginPath(); c.arc(x, y, h * (0.002 + hash(i + 5) * 0.005), 0, TAU); c.fill(); } }
  const flash = clock - race.ms; if (!calm && flash >= 0 && flash < 420) { c.fillStyle = `rgba(255,255,255,${0.75 * (1 - flash / 420)})`; c.fillRect(0, 0, w, h); }
}
const PACE_X = 6.2;
function rail(c: Ctx, v: View, X: (x: number, y: number) => number, cam: number, y: number, tall: number) {
  const t = v.h * tall, gap = 1.7; c.fillStyle = '#F7F3EA';
  for (let i = Math.floor((cam - v.w / v.L) / gap) - 1; i * gap < cam + v.w / v.L + 2; i++) { const x = X(i * gap, y); c.fillRect(x, y - t, t * 0.11, t); }
  c.fillRect(0, y - t, v.w, t * 0.17); c.fillStyle = 'rgba(0,0,0,.14)'; c.fillRect(0, y - t * 0.86, v.w, t * 0.05);
}

/* ------------------------------------------------------------------ the winner */
export function drawWinner(c: Ctx, w: number, h: number, k: number, t: number, calm = false, kind: Kind = 'horses') {
  const H = HORSES[k], light = H.on !== '#FFFFFF', wide = w > h; c.fillStyle = H.colour; c.fillRect(0, 0, w, h);
  const cx = wide ? w * 0.73 : w * 0.5, cy = wide ? h * 0.52 : h * 0.68; c.save(); c.translate(cx, cy); c.rotate(calm ? 0 : t * 0.12); c.fillStyle = light ? 'rgba(0,0,0,.055)' : 'rgba(255,255,255,.09)'; for (let i = 0; i < 14; i++) { c.rotate(TAU / 14); c.beginPath(); c.moveTo(0, 0); c.lineTo(w * 1.3, -w * 0.13); c.lineTo(w * 1.3, w * 0.13); c.fill(); } c.restore();
  const s = (wide ? Math.min(w * 0.46, h * 0.8) : w * 0.8) / UNIT * mix(0.7, 1, smooth(0, 0.6, t)), y = wide ? h * 0.8 : h * 0.86; const x = cx + 112 * s;
  const disc = c.createLinearGradient(0, cy - 150 * s, 0, cy + 120 * s); disc.addColorStop(0, '#FFE9B8'); disc.addColorStop(1, '#FFC98A'); c.fillStyle = disc; c.beginPath(); c.arc(cx, y - 118 * s, 116 * s, 0, TAU); c.fill();
  c.fillStyle = light ? 'rgba(0,0,0,.16)' : 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(x - 116 * s, y + 4 * s, 108 * s, 9 * s, 0, 0, TAU); c.fill();
  c.save(); c.translate(x, y); c.scale(s, s); drawRunner(c, kind, H, k, calm ? 0.45 : t * 1.75, 1, 0.5, t); c.restore();
  if (calm) return;
  const cols = HORSES.map((q) => q.colour).filter((q) => q !== H.colour);
  for (let i = 0; i < 130; i++) { const fall = 0.13 + hash(i) * 0.16, a = t * fall + hash(i + 50) * 1.2 - 1.15; if (a < -0.05) continue; const py = (a % 1.12) * h, px = (hash(i + 9) + Math.sin(t * (0.8 + hash(i + 2)) + i) * 0.018) * w, z = h * (0.008 + hash(i + 33) * 0.009); c.save(); c.translate(px, py); c.rotate(t * (1 + hash(i + 5) * 3) + i); c.scale(1, Math.cos(t * (3 + hash(i + 8) * 4) + i)); c.fillStyle = cols[i % cols.length]; c.fillRect(-z, -z * 0.6, z * 2, z * 1.2); c.restore(); }
}
