// The flat drawings of the funny runners, for screens that can't manage 3D: a granny on a mobility scooter, a pig, and a pantomime horse with two people in it.
import type { Horse } from './horses';
import type { Kind } from './rules';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
const oval = (c: Ctx, x: number, y: number, rx: number, ry: number, f: string, turn = 0) => { c.fillStyle = f; c.beginPath(); c.ellipse(x, y, rx, ry, turn, 0, TAU); c.fill(); };
const slab = (c: Ctx, x: number, y: number, w: number, h: number, r: number, f: string) => { c.fillStyle = f; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
const line = (c: Ctx, p: number[], w: number, f: string) => { c.strokeStyle = f; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
const plate = (c: Ctx, h: Horse, n: number, x: number, y: number, r: number) => { oval(c, x, y, r, r, '#FFFDF6'); oval(c, x, y, r * 0.86, r * 0.86, h.colour); c.fillStyle = h.on; c.font = `800 ${r * 1.25}px "Inter Tight Variable","Inter Tight",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n + 1), x, y + r * 0.08); };

function granny(c: Ctx, h: Horse, n: number, phase: number, go: number, time: number) {
  const shake = go * Math.sin(phase * TAU * 5) * 1.6, dark = '#26221E';
  for (const x of [-196, -44]) { oval(c, x, -24, 24, 24, dark); oval(c, x, -24, 12, 12, '#C9CCD2'); c.save(); c.translate(x, -24); c.rotate(phase * TAU * 3); line(c, [-10, 0, 10, 0], 3, '#7b7f88'); c.restore(); }
  c.save(); c.translate(0, shake); slab(c, -212, -58, 176, 22, 10, h.colour); slab(c, -222, -96, 66, 44, 14, h.colour); slab(c, -204, -118, 62, 16, 8, dark); slab(c, -216, -186, 16, 78, 8, dark);
  line(c, [-44, -52, -66, -150], 15, h.colour); line(c, [-84, -154, -52, -150], 7, dark); slab(c, -50, -140, 44, 34, 6, '#A9793F'); plate(c, h, n, -124, -47, 15);
  // legs, skirt, cardigan, arm
  line(c, [-168, -122, -108, -116, -98, -62], 20, '#6E5A74'); slab(c, -112, -66, 32, 13, 6, '#E9DCC8'); line(c, [-176, -124, -168, -172], 42, h.trim === '#FFFFFF' ? '#E8DDF0' : h.trim); line(c, [-164, -168, -128, -138, -80, -152], 14, h.trim === '#FFFFFF' ? '#D6C6E2' : h.trim);
  const nod = Math.sin(time * 2 + n) * 2 * (1 - go) + go * Math.sin(phase * TAU * 2) * 1.5; c.translate(-158 + nod, -212); oval(c, 0, 0, 18, 20, '#EDC1A2'); for (let i = 0; i < 8; i++) { const a = 2.4 + i * 0.52; oval(c, -4 + Math.cos(a) * 19, -4 + Math.sin(a) * 18, 10, 10, i % 2 ? '#E9E7EE' : '#D9D6E2'); } c.strokeStyle = '#4b4350'; c.lineWidth = 2.4; c.beginPath(); c.arc(10, -1, 7, 0, TAU); c.stroke(); line(c, [8, 11, 15, 9], 2.4, '#A33A3A'); c.restore();
}
function pig(c: Ctx, h: Horse, n: number, phase: number, go: number, time: number) {
  const pink = ['#F2A9A0', '#EFB4A4', '#E9988F', '#F4BBB0'][n % 4], deep = '#D9827B', bob = go * Math.sin(phase * TAU * 2) * 6;
  [[-170, 0.5], [-72, 0]].forEach(([x, o]) => { for (const s of [0.18, 0]) { const a = Math.sin((phase * 2 + o + s) * TAU) * 0.8 * go; line(c, [x + s * 40, -52 + bob, x + s * 40 + Math.sin(a) * 34, -8 - Math.max(0, Math.cos(a * 2 + 1)) * 5 * go], 19, s ? deep : pink); } });
  c.strokeStyle = deep; c.lineWidth = 6; c.beginPath(); c.arc(-212, -98 + bob, 10, 0, TAU * 0.8); c.stroke();
  c.save(); c.translate(0, bob); oval(c, -122, -86, 86, 50, pink); slab(c, -164, -134, 82, 84, 18, h.colour); c.strokeStyle = h.trim; c.lineWidth = 5; c.strokeRect(-160, -130, 74, 76); plate(c, h, n, -123, -92, 24);
  c.rotate(Math.sin(time * 1.7 + n) * 0.02); oval(c, -36, -100, 36, 34, pink); oval(c, -4, -92, 13, 17, deep); oval(c, 0, -97, 3, 4, '#7d3f3b'); oval(c, 0, -86, 3, 4, '#7d3f3b'); oval(c, -26, -110, 4, 5, '#1b1412'); c.fillStyle = deep; c.beginPath(); c.moveTo(-58, -128); c.lineTo(-30 - go * 14, -146); c.lineTo(-34, -118); c.fill(); c.restore();
}
function panto(c: Ctx, h: Horse, n: number, phase: number, go: number, time: number) {
  const cloth = h.coat, bob = (o: number) => go * Math.abs(Math.sin((phase * 1.5 + o) * TAU)) * -9;
  // two people, never quite in step
  [[-176, 0.3], [-78, 0]].forEach(([x, o]) => { for (const s of [0.5, 0]) { const a = Math.sin((phase * 1.5 + o + s) * TAU) * 0.75 * go, kx = x + Math.sin(a) * 32, ky = -46 + bob(o), fx = kx + Math.sin(a - Math.max(0, Math.cos((phase * 1.5 + o + s) * TAU)) * 1.1 * go) * 38, fy = Math.min(-7, ky + 38); line(c, [x, -84 + bob(o), kx, ky, fx, fy], 19, s ? h.dark : cloth); slab(c, fx - 8, fy - 5, 30, 13, 6, '#1a1512'); } });
  const a = bob(0.3), b = bob(0); c.fillStyle = cloth; c.beginPath(); c.moveTo(-212, -118 + a); c.bezierCurveTo(-200, -166 + a, -150, -140 + a, -126, -138 + (a + b) / 2); c.bezierCurveTo(-96, -146 + b, -70, -168 + b, -48, -150 + b); c.lineTo(-52, -72 + b); c.bezierCurveTo(-100, -62, -140, -58, -204, -72 + a); c.fill();
  c.strokeStyle = h.mane; c.lineWidth = 9; c.beginPath(); c.moveTo(-210, -128 + a); c.quadraticCurveTo(-236, -120 + a, -232, -76 + a); c.stroke(); slab(c, -166, -146 + (a + b) / 2, 78, 66, 8, h.colour); plate(c, h, n, -127, -113 + (a + b) / 2, 23);
  c.save(); c.translate(-50, -146 + b); c.rotate(Math.sin(time * 2.2 + n) * 0.05 + go * Math.sin(phase * TAU * 1.5) * 0.09); line(c, [-8, 14, 6, -36], 44, cloth); line(c, [8, -42, 40, -22], 38, cloth); for (let i = 0; i < 5; i++) oval(c, -16 + i * 3, 4 - i * 16, 11, 11, h.mane); oval(c, 14, -52, 11, 12, '#fff'); oval(c, 17, -51, 5, 6, '#15130F'); line(c, [6, -66, 20, -66], 3, '#15130F'); slab(c, 36, -14, 9, 12, 2, '#fff'); slab(c, 46, -16, 9, 12, 2, '#fff'); oval(c, 50, -30, 3, 4, '#3a2418'); c.fillStyle = cloth; c.beginPath(); c.moveTo(-8, -62); c.lineTo(-10, -90); c.lineTo(8, -66); c.fill(); c.restore();
}
export const drawFunny = (c: Ctx, kind: Kind, h: Horse, n: number, phase: number, go: number, time: number) => (kind === 'grannies' ? granny : kind === 'pigs' ? pig : panto)(c, h, n, phase, go, time);
