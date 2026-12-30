// The back bar in 3D: oak boxes on lit mahogany shelves, the player's own box on the counter, and the bell. Which camera is on, and what is open, depends only on the game and its clock.
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lids, otherBox, tension, type BoxState } from './show';
import { OPEN_MS, OTHER_AT } from './rules';
import barUrl from './tex/bar.webp?url';
import barNUrl from './tex/bar-n.webp?url';
import barRUrl from './tex/bar-r.webp?url';
import oakUrl from './tex/oak.webp?url';
import oakNUrl from './tex/oak-n.webp?url';
import brickUrl from './tex/brick.webp?url';
import brickNUrl from './tex/brick-n.webp?url';

const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), mix = (a: number, b: number, k: number) => a + (b - a) * k, clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = (a: number, b: number, t: number) => { const k = clamp((t - a) / (b - a)); return k * k * (3 - 2 * k); };
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const picture = (url: string, colour = true) => new Promise<T.Texture>((ok, no) => new T.TextureLoader().load(url, (t) => { t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; if (colour) t.colorSpace = T.SRGBColorSpace; ok(t); }, undefined, no));
const drawn = (w: number, h: number, fn: (c: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d')!); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };

/* Wood is laid on at its real size, with the grain along the given axis, so every plank matches. */
function grain(g: T.BufferGeometry, along: 'x' | 'y' | 'z', size: number, down = false, shift = 0) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2), a = 'xyz'.indexOf(along);
  for (let i = 0; i < p.count; i++) { const q = [p.getX(i), p.getY(i), p.getZ(i)], m = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))], face = m.indexOf(Math.max(...m)), run = face === a ? (a + 1) % 3 : a, across = [0, 1, 2].find((k) => k !== face && k !== run)!, u = q[run] / size + shift, v = (q[across] + q[face] * 0.37) / size + shift * 1.7; uv[i * 2] = down ? v : u; uv[i * 2 + 1] = down ? u : v; }
  g.setAttribute('uv', new T.BufferAttribute(uv, 2)); return g;
}
const slab = (w: number, h: number, d: number, x: number, y: number, z: number, r = 0.006) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)).translate(x, y, z);
const join = (g: T.BufferGeometry[]) => mergeGeometries(g.map((x) => (x.index ? x.toNonIndexed() : x)))!;

/* One box, 34 centimetres wide. The lid turns on its back edge. */
const BW = 0.34, BH = 0.19, LH = 0.055, BD = 0.25, WALL = 0.014;
function boxParts() {
  const plank = (g: T.BufferGeometry, k: number, along: 'x' | 'z' = 'x') => grain(g, along, 0.55, true, k * 0.31), W2 = BW / 2, D2 = BD / 2;
  const body = join([plank(slab(BW, WALL, BD, 0, WALL / 2, 0), 1), plank(slab(BW, BH, WALL, 0, BH / 2, D2 - WALL / 2), 2), plank(slab(BW, BH, WALL, 0, BH / 2, -D2 + WALL / 2), 3), plank(slab(WALL, BH, BD - WALL, -W2 + WALL / 2, BH / 2, 0), 4, 'z'), plank(slab(WALL, BH, BD - WALL, W2 - WALL / 2, BH / 2, 0), 5, 'z')]);
  // the lid is modelled round its hinge
  const lid = join([plank(slab(BW + 0.008, 0.018, BD + 0.008, 0, LH - 0.009, D2, 0.008), 6), plank(slab(BW, LH - 0.012, WALL, 0, (LH - 0.012) / 2, BD - WALL / 2), 7), plank(slab(BW, LH - 0.012, WALL, 0, (LH - 0.012) / 2, WALL / 2), 8), plank(slab(WALL, LH - 0.012, BD - WALL, -W2 + WALL / 2, (LH - 0.012) / 2, D2), 9, 'z'), plank(slab(WALL, LH - 0.012, BD - WALL, W2 - WALL / 2, (LH - 0.012) / 2, D2), 10, 'z')]);
  const cap = (x: number, y: number, z: number) => { const s = 0.046, o = 0.0028; return slab(s, s * 0.9, s, x * (W2 - s / 2 + o), y, z * (D2 - s / 2 + o), 0.004); }, rivet = (x: number, y: number, z: number) => new T.SphereGeometry(0.0042, 8, 6).translate(x, y, z), each = [-1, 1].flatMap((x) => [-1, 1].map((z) => [x, z]));
  const brass = join([...each.map(([x, z]) => cap(x, 0.018, z)), ...each.map(([x]) => rivet(x * (W2 - 0.02), 0.02, D2 + 0.003)), ...[-0.09, 0.09].map((x) => slab(0.05, 0.03, 0.006, x, BH - 0.014, -D2 - 0.002, 0.002)), slab(0.044, 0.034, 0.006, 0, BH - 0.018, D2 + 0.002, 0.003),
    new T.TorusGeometry(0.074, 0.0048, 10, 48).scale(1.12, 0.82, 1).translate(0, 0.09, D2 + 0.002)]);
  const lidBrass = join([...each.map(([x, z]) => cap(x, LH - 0.018, z).translate(0, 0, D2)), ...each.map(([x]) => rivet(x * (W2 - 0.02), LH - 0.02, BD + 0.003)), slab(0.036, 0.05, 0.008, 0, 0.004, BD + 0.007, 0.003), new T.SphereGeometry(0.0075, 12, 8).translate(0, -0.012, BD + 0.012)]);
  const lining = join([slab(BW - WALL * 2, 0.004, BD - WALL * 2, 0, WALL + 0.003, 0, 0.001), slab(BW - WALL * 2, BH - WALL - 0.012, 0.004, 0, BH / 2, -D2 + WALL + 0.002, 0.001), slab(BW - WALL * 2, BH - WALL - 0.012, 0.004, 0, BH / 2, D2 - WALL - 0.002, 0.001), slab(0.004, BH - WALL - 0.012, BD - WALL * 2, -W2 + WALL + 0.002, BH / 2, 0, 0.001), slab(0.004, BH - WALL - 0.012, BD - WALL * 2, W2 - WALL - 0.002, BH / 2, 0, 0.001)]);
  const lidLining = slab(BW - WALL * 2, 0.004, BD - WALL * 2, 0, LH - 0.02, D2, 0.001);
  return { body, lid, brass, lidBrass, lining, lidLining };
}
const plate = (n: number) => drawn(256, 192, (c) => { const g = c.createLinearGradient(0, 0, 0, 192); g.addColorStop(0, '#FFFBEF'); g.addColorStop(1, '#EFE5CC'); c.fillStyle = g; c.fillRect(0, 0, 256, 192); c.strokeStyle = '#1B1712'; c.lineWidth = 4; c.beginPath(); c.ellipse(128, 96, 112, 80, 0, 0, 7); c.stroke(); c.fillStyle = '#15130F'; c.font = '800 132px "Inter Tight Variable","Inter Tight",system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n), 126, 104); });
/* The card inside: the prize, as large as it will go. */
function card(text: string) {
  return drawn(1024, 620, (c) => {
    c.fillStyle = '#FFFCF2'; c.fillRect(0, 0, 1024, 620); c.strokeStyle = '#B48A3C'; c.lineWidth = 8; c.strokeRect(30, 30, 964, 560); c.lineWidth = 2.5; c.strokeRect(46, 46, 932, 528);
    let size = 178, lines: string[] = [];
    for (; size > 54; size -= 6) { c.font = `800 ${size}px "Inter Tight Variable","Inter Tight",system-ui,sans-serif`; lines = []; let line = ''; for (const w of text.split(' ')) { const next = line ? line + ' ' + w : w; if (line && c.measureText(next).width > 830) { lines.push(line); line = w; } else line = next; } lines.push(line); if (lines.length * size * 1.04 < 450 && Math.max(...lines.map((l) => c.measureText(l).width)) < 850) break; }
    c.fillStyle = '#15130F'; c.textAlign = 'center'; c.textBaseline = 'middle'; lines.forEach((l, i) => c.fillText(l, 512, 318 + (i - (lines.length - 1) / 2) * size * 1.04));
  });
}

export type BoxStage = { draw(s: BoxState, t: number, now: number): void; resize(w: number, h: number, dpr: number, free: { x: number; y: number; w: number; h: number }): void; simpler(step: number): void; trial(s: BoxState, t: number): number; forced: boolean; dispose(): void };
export async function makeBar(el: HTMLCanvasElement, accent: string, sign: string): Promise<BoxStage> {
  // No graphics card worth the name means no 3D: the caller shows the flat boxes, which run on anything.
  let force = false; try { force = localStorage.getItem('yu-race-3d') === 'on'; } catch { /* storage is off */ }
  const gl = new T.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !force });
  const [bar, barN, barR, oak, oakN, brick, brickN] = await Promise.all([picture(barUrl), picture(barNUrl, false), picture(barRUrl, false), picture(oakUrl), picture(oakNUrl, false), picture(brickUrl), picture(brickNUrl, false)]);
  gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05; gl.shadowMap.enabled = true;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1.78, 0.1, 40); scene.background = new T.Color('#0B0806');
  // what the brass and the varnish reflect: a dim room with warm lamps in it
  { const room = new T.Scene(), lamp = (x: number, y: number, z: number, w: number, h: number, c: string, k: number) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); }; room.background = new T.Color('#1A110A');
    lamp(0, 6, 5, 5, 1.2, '#FFE2B8', 9); lamp(-7, 3, 3, 1.4, 3.4, '#FFC98A', 6); lamp(7, 2.5, 4, 1.2, 3, '#FFD9A8', 5); lamp(-2, 1.5, 9, 1, 1, '#FFB26B', 6); lamp(3.5, 2.2, 9, 0.8, 0.8, '#FFC98A', 7); lamp(0, -5, 2, 14, 10, '#3A2212', 1); lamp(0, 2, -8, 14, 4, '#5B3418', 1); lamp(0, -0.5, 9.5, 16, 13, '#7A5533', 1.15); lamp(-1.2, 3.4, 9, 3.4, 0.7, '#FFE6C4', 3); const pm = new T.PMREMGenerator(gl); scene.environment = pm.fromScene(room, 0.02).texture; pm.dispose(); scene.environmentIntensity = 0.5; }

  const wood = (tint: string, rough: number, more = {}) => new T.MeshStandardMaterial({ map: bar, normalMap: barN, normalScale: new T.Vector2(0.7, 0.7), roughnessMap: barR, color: tint, roughness: rough, ...more });
  const dark = wood('#B08A74', 0.95), top = new T.MeshPhysicalMaterial({ map: bar, normalMap: barN, normalScale: new T.Vector2(0.35, 0.35), color: '#C79C82', roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  const oakM = new T.MeshPhysicalMaterial({ map: oak, normalMap: oakN, normalScale: new T.Vector2(0.8, 0.8), color: '#F6CC94', roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.35 }), brass = new T.MeshStandardMaterial({ color: '#D9A441', metalness: 1, roughness: 0.27, envMapIntensity: 1.9 }), velvet = new T.MeshPhysicalMaterial({ color: '#0A3A2A', roughness: 1, sheen: 1, sheenRoughness: 0.5, sheenColor: new T.Color('#2E7A5A') });
  const mesh = (g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };

  // the counter, its brass rail, and the wall behind
  const TOP = 1.05; mesh(grain(slab(7, 0.07, 0.95, 0, 0, 0, 0.02), 'x', 1.1), top, 0, TOP - 0.035, 1.25); mesh(grain(slab(7, 1, 0.05, 0, 0, 0), 'x', 1.1), dark, 0, 0.5, 1.6); mesh(new T.CylinderGeometry(0.018, 0.018, 7, 16).rotateZ(Math.PI / 2), brass, 0, TOP - 0.2, 1.72);
  { const g = new T.PlaneGeometry(9, 4.4), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 5, uv.getY(i) * 2.45); const m = new T.Mesh(g, new T.MeshStandardMaterial({ map: brick, normalMap: brickN, normalScale: new T.Vector2(1.3, 1.3), color: '#A98774', roughness: 0.95 })); m.position.set(0, 2.1, -0.42); m.receiveShadow = true; scene.add(m); }

  const shade = new T.LatheGeometry([[0.018, 0.2], [0.03, 0.19], [0.05, 0.13], [0.11, 0.08], [0.17, 0.0]].map(([x, y]) => new T.Vector2(x, y)), 40), enamel = new T.MeshPhysicalMaterial({ color: accent, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.1, side: T.BackSide }), inner = new T.MeshBasicMaterial({ color: new T.Color('#FFD9A0').multiplyScalar(1.5), side: T.FrontSide }), bulb = new T.MeshBasicMaterial({ color: new T.Color('#FFE3B0').multiplyScalar(2) });
  const lamps = [-1, 1].map((side) => { const g = new T.Group(), a = new T.Mesh(shade, enamel), c = new T.Mesh(new T.SphereGeometry(0.035, 16, 12), bulb), w = new T.Mesh(new T.CylinderGeometry(0.004, 0.004, 2, 6), new T.MeshStandardMaterial({ color: '#111', roughness: 0.6 })), light = new T.PointLight('#FFC27A', 1.5, 4, 2); a.castShadow = true; c.position.y = 0.03; w.position.y = 1.2; light.position.y = -0.06; g.add(a, new T.Mesh(shade, inner), c, w, light); scene.add(g); return { g, light, side }; });

  // light: one key lamp with shadows, a cool edge from the side, and a spot that finds whichever box matters
  const key = new T.SpotLight('#FFEBD2', 62, 14, 0.5, 0.75, 2); key.position.set(-1.7, 4.7, 4.4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0003; key.shadow.normalBias = 0.012; key.shadow.camera.near = 1; key.shadow.radius = 5; scene.add(key, key.target);
  const edge = new T.SpotLight('#9DC4FF', 14, 12, 0.6, 1, 2); edge.position.set(3.4, 3, 3); edge.target.position.set(0, 1.2, 1); scene.add(edge, edge.target); const spot = new T.SpotLight('#FFF0D6', 0, 6, 0.2, 0.7, 2); scene.add(spot, spot.target); scene.add(new T.HemisphereLight('#FFE6CC', '#3A2010', 0.75));

  // the boxes: many on the shelves, drawn together, and two with working lids for the counter
  const parts = boxParts(), shutBrass = join([parts.brass.clone(), parts.lidBrass.clone().translate(0, BH, -BD / 2)]), shutWood = join([parts.body.clone(), parts.lid.clone().translate(0, BH, -BD / 2)]), face = new T.CircleGeometry(0.074, 40).scale(1.12, 0.82, 1), plates: T.MeshPhysicalMaterial[] = [], plateOf = (i: number) => (plates[i] ||= new T.MeshPhysicalMaterial({ map: plate(i + 1), roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 }));
  type Live = { root: T.Group; lid: T.Group; front: T.Mesh; card: T.Mesh; paper: T.MeshStandardMaterial; glow: T.PointLight; halo: T.Sprite; text: string };
  const haloMap = drawn(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,214,140,.85)'); g.addColorStop(0.4, 'rgba(255,180,90,.28)'); g.addColorStop(1, 'rgba(255,160,70,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
  const working = (): Live => {
    const root = new T.Group(), lid = new T.Group(), add = (g: T.BufferGeometry, m: T.Material, to: T.Object3D) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    add(parts.body, oakM, root); add(parts.brass, brass, root); add(parts.lining, velvet, root); add(parts.lid, oakM, lid); add(parts.lidBrass, brass, lid); add(parts.lidLining, velvet, lid); lid.position.set(0, BH, -BD / 2); root.add(lid); const front = add(face, plateOf(0), root); front.position.set(0, 0.09, BD / 2 + 0.0015); front.castShadow = false;
    const paper = new T.MeshStandardMaterial({ roughness: 0.75, emissive: '#ffffff', emissiveIntensity: 0.2 }), c = add(new RoundedBoxGeometry(0.286, 0.173, 0.004, 2, 0.002), new T.MeshStandardMaterial({ color: '#F6EFDC', roughness: 0.8 }), root), print = new T.Mesh(new T.PlaneGeometry(0.284, 0.171), paper); print.position.z = 0.0022; c.add(print);
    const glow = new T.PointLight('#FFC777', 0, 0.25, 2); glow.position.set(0, 0.15, 0); root.add(glow); const halo = new T.Sprite(new T.SpriteMaterial({ map: haloMap, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 })); halo.scale.set(0.9, 0.7, 1); halo.position.set(0, 0.24, -0.05); root.add(halo); root.position.y = -40; scene.add(root);   // out of sight, never hidden: hiding its light would make every surface be got ready again
    return { root, lid, front, card: c, paper, glow, halo, text: '' };
  };
  const hero = working(), own = working();
  const put = (b: Live, box: number, x: number, z: number, turn: number) => { b.root.position.set(x, TOP, z); b.root.rotation.y = turn; b.front.material = plateOf(box); };
  /* k is seconds since the lid began to lift; under 0 it is shut. */
  const lift = (b: Live, text: string, k: number) => {
    const o = clamp((k + 0.45) / 0.75), turn = o <= 0 ? 0 : 1 + 2.1 * (o - 1) ** 3 + 1.1 * (o - 1) ** 2, up = ease(-0.1, 0.65, k); b.lid.rotation.x = -turn * 1.92; b.card.visible = k > -0.5; b.card.position.set(0, mix(0.1, 0.262, up), mix(0, -0.015, up)); b.card.rotation.x = mix(-0.02, -0.12, up); const lit = k < -0.45 ? 0 : clamp((k + 0.45) * 2.4) * (0.45 + 0.55 * Math.exp(-Math.max(0, k) * 0.9)); b.glow.intensity = 0.6 * lit; b.halo.material.opacity = 0.85 * lit;
    if (text !== b.text && text) { b.text = text; b.paper.map?.dispose(); b.paper.map = b.paper.emissiveMap = card(text); b.paper.needsUpdate = true; }
  };

  // the bell on its bracket, and a couple of pints
  const bell = new T.Group(); { const pts = [[0, 0.12], [0.018, 0.119], [0.034, 0.11], [0.043, 0.09], [0.049, 0.055], [0.06, 0.022], [0.079, 0.003], [0.084, 0], [0.081, -0.002], [0.073, 0.004], [0.054, 0.024], [0.043, 0.055], [0.037, 0.088], [0.028, 0.104], [0, 0.11]].map(([x, y]) => new T.Vector2(x, y)), polished = new T.MeshPhysicalMaterial({ color: '#E3AE4B', metalness: 1, roughness: 0.17, envMapIntensity: 2.2, side: T.DoubleSide }), m = new T.Mesh(new T.LatheGeometry(pts, 64), polished), tongue = new T.Mesh(new T.SphereGeometry(0.013, 16, 12), brass), rope = new T.Mesh(new T.CylinderGeometry(0.004, 0.006, 0.13, 8), new T.MeshStandardMaterial({ color: '#C9B48A', roughness: 1 })), ball = new T.Mesh(new T.SphereGeometry(0.012, 12, 10), new T.MeshStandardMaterial({ color: '#C9B48A', roughness: 1 })); m.castShadow = tongue.castShadow = true; tongue.position.y = 0.0; rope.position.y = -0.07; ball.position.y = -0.14; bell.add(m, tongue, rope, ball); for (const o of bell.children) o.position.y -= 0.125; bell.add(new T.Mesh(new T.SphereGeometry(0.015, 16, 12), brass)); }
  const BELL = V(-0.72, TOP + 0.36, 1.12), stand = new T.Group(); bell.position.copy(BELL); scene.add(bell, stand); stand.add(mesh(new T.CylinderGeometry(0.055, 0.065, 0.022, 32), brass, 0.13, -0.349), mesh(new T.CylinderGeometry(0.009, 0.011, 0.36, 16), brass, 0.13, -0.17), mesh(new T.TorusGeometry(0.065, 0.009, 12, 24, Math.PI), brass, 0.065, 0.005));
  { const glass = new T.MeshPhysicalMaterial({ color: '#8FA0A0', roughness: 0.04, transparent: true, opacity: 0.12, clearcoat: 1, envMapIntensity: 1.6, depthWrite: false }), ale = new T.MeshPhysicalMaterial({ color: '#7A2C05', roughness: 0.3, emissive: '#A04A08', emissiveIntensity: 0.3 }), foam = new T.MeshStandardMaterial({ color: '#FFF3DA', roughness: 0.95 }), shape = (p: number[][]) => new T.LatheGeometry(p.map(([x, y]) => new T.Vector2(x, y)), 40);
    for (const [x, z] of [[0.98, 1.0], [1.12, 1.16]]) { mesh(shape([[0, 0.006], [0.029, 0.006], [0.031, 0.03], [0.036, 0.095], [0.041, 0.118], [0.0405, 0.13], [0, 0.13]]), ale, x, TOP, z); mesh(shape([[0, 0.13], [0.0405, 0.13], [0.041, 0.146], [0.036, 0.151], [0, 0.152]]), foam, x, TOP, z); const g = mesh(shape([[0, 0], [0.032, 0], [0.034, 0.03], [0.039, 0.095], [0.0445, 0.118], [0.0435, 0.16]]), glass, x, TOP, z); g.castShadow = false; } }

  /* The shelves are built for the number of boxes in the game. */
  let shelf: T.Group | null = null, builtFor = 0, slots: T.Vector3[] = [], HALF = 1, HIGH = 2; const P = 0.485, ROW = 0.4, FOOT = 1.2;
  let woods: T.InstancedMesh, brasses: T.InstancedMesh, fronts: T.Mesh[] = []; const O = new T.Object3D();
  function build(n: number) {
    if (shelf) { scene.remove(shelf); shelf.traverse((o) => { if (o instanceof T.Mesh && o.geometry !== face && o.geometry !== shutWood && o.geometry !== shutBrass) o.geometry.dispose(); }); }
    shelf = new T.Group(); builtFor = n; slots = []; const rows = n <= 8 ? 2 : n <= 12 ? 3 : n <= 17 ? 4 : 5, cols = Math.ceil(n / rows), add = (g: T.BufferGeometry, m: T.Material) => { const o = new T.Mesh(g, m); o.castShadow = o.receiveShadow = true; shelf!.add(o); return o; };
    HALF = (cols * P) / 2 + 0.05; HIGH = FOOT + rows * ROW; let left = n;
    const back = drawn(16, 128, (c) => { const g = c.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#FFD9A0'); g.addColorStop(0.18, '#D98B45'); g.addColorStop(0.6, '#552A10'); g.addColorStop(1, '#1D0D04'); c.fillStyle = g; c.fillRect(0, 0, 16, 128); }), lit = wood('#C79B80', 0.9, { emissive: '#ffffff', emissiveMap: back, emissiveIntensity: 0.42 }), strip = new T.MeshBasicMaterial({ color: new T.Color('#FFD7A0').multiplyScalar(2.6) }), planks: T.BufferGeometry[] = [], rails: T.BufferGeometry[] = [];
    for (let r = 0; r <= rows; r++) { const y = HIGH - r * ROW; planks.push(grain(slab(HALF * 2 + 0.06, 0.032, 0.36, 0, y - 0.016, -0.18), 'x', 1.0, false, r * 0.23)); rails.push(slab(HALF * 2 + 0.06, 0.012, 0.006, 0, y - 0.016, 0.003, 0.002)); if (r === rows) break;
      const wall = add(new T.PlaneGeometry(HALF * 2, ROW), lit); wall.position.set(0, y - ROW / 2, -0.35); wall.castShadow = false; const s = add(new T.BoxGeometry(HALF * 2 - 0.02, 0.006, 0.012), strip); s.position.set(0, y - 0.036, -0.325); s.castShadow = false;
      const here = Math.ceil(left / (rows - r)); for (let k = 0; k < here; k++) slots.push(V((k - (here - 1) / 2) * P, y - ROW, -0.15)); left -= here; }
    for (const x of [-1, 1]) planks.push(grain(slab(0.06, HIGH - 0.95, 0.4, x * (HALF + 0.045), (HIGH + 0.95) / 2, -0.18), 'y', 1.0, false, x)); planks.push(grain(slab(HALF * 2 + 0.26, 0.15, 0.46, 0, HIGH + 0.075, -0.16, 0.02), 'x', 1.0), grain(slab(HALF * 2 + 0.06, FOOT - 1, 0.34, 0, (FOOT + 1) / 2 - 0.03, -0.19), 'x', 1.0, false, 0.7)); add(join(planks), dark); add(join(rails), brass);
    // bottles and glasses along the top
    { const colours = ['#1E3B1C', '#5A2A0C', '#7A1B12', '#14304A', '#8C5A12'], profile = [[0, 0], [0.036, 0], [0.038, 0.01], [0.038, 0.15], [0.034, 0.18], [0.014, 0.215], [0.0125, 0.275], [0.016, 0.28], [0.016, 0.292], [0, 0.292]].map(([x, y]) => new T.Vector2(x, y)), g = new T.LatheGeometry(profile, 28), count = Math.floor((HALF * 2) / 0.115); colours.forEach((col, c) => { const at = Array.from({ length: count }, (_, i) => i).filter((i) => Math.floor(hash(i * 3.1 + n) * 5) === c); const m = new T.InstancedMesh(g, new T.MeshPhysicalMaterial({ color: col, roughness: 0.08, clearcoat: 1, envMapIntensity: 1.8, emissive: col, emissiveIntensity: 0.25 }), Math.max(1, at.length)); m.count = at.length; at.forEach((i, k) => { O.position.set((i - (count - 1) / 2) * 0.115 + (hash(i) - 0.5) * 0.02, HIGH + 0.15, -0.16 + (hash(i + 5) - 0.5) * 0.1); O.rotation.set(0, 0, 0); const q = 0.86 + hash(i + 9) * 0.34; O.scale.set(1, q, 1); O.updateMatrix(); m.setMatrixAt(k, O.matrix); }); m.castShadow = true; shelf!.add(m);
        const label = new T.InstancedMesh(new T.CylinderGeometry(0.0386, 0.0386, 0.07, 28, 1, true), new T.MeshStandardMaterial({ color: ['#E9DDBE', '#F4EBD2', '#D7C08A', '#F1E7CE', '#EADBB4'][c], roughness: 0.85 }), Math.max(1, at.length)); label.count = at.length; at.forEach((_, k) => { m.getMatrixAt(k, O.matrix); const p = V().setFromMatrixPosition(O.matrix); label.setMatrixAt(k, new T.Matrix4().makeTranslation(p.x, p.y + 0.09, p.z)); }); shelf!.add(label); }); }
    woods = new T.InstancedMesh(shutWood, oakM, n); brasses = new T.InstancedMesh(shutBrass, brass, n); for (const m of [woods, brasses]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; shelf.add(m); }
    fronts = slots.map((p, i) => { const f = new T.Mesh(face, plateOf(i)); f.position.set(p.x, p.y + 0.09, p.z + BD / 2 + 0.0015); f.receiveShadow = true; shelf!.add(f); return f; }); slots.forEach((_, i) => woods.setColorAt(i, new T.Color().setHSL(0.09, 0.12, 0.8 + hash(i) * 0.2)));
    // the pub's name over the bar
    { const w = Math.min(HALF * 1.6, 1.15), t = drawn(1024, 150, (c) => { let z = 104; do c.font = `800 ${z}px "Inter Tight Variable","Inter Tight",system-ui,sans-serif`; while (c.measureText(sign).width > 960 && (z -= 4) > 30); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#FFE7BE'; c.fillText(sign, 512, 80); }), m = new T.Mesh(new T.PlaneGeometry(w, w * 0.146), new T.MeshBasicMaterial({ map: t, transparent: true, color: new T.Color(1.15, 1, 0.75) })); m.position.set(0, HIGH + 0.073, 0.0715); shelf.add(m); }
    BELL.x = Math.min(-0.72, -0.92 * HALF); bell.position.copy(BELL); stand.position.copy(BELL);   // clear of the bottom shelf
    scene.add(shelf); for (const l of lamps) l.g.position.set(l.side * (HALF + 0.3), HIGH - 0.05, 0.55);
  }

  // falling paper for a winner
  const CN = 300, paper = new T.InstancedMesh(new T.PlaneGeometry(0.022, 0.014), new T.MeshBasicMaterial({ side: T.DoubleSide }), CN); for (let i = 0; i < CN; i++) paper.setColorAt(i, new T.Color(['#FFD23F', accent, '#FFFDF6', '#2456C7', '#12894E', '#F48FC0'][i % 6])); paper.frustumCulled = false; paper.visible = false; scene.add(paper);
  const rain = (t: number, c: T.Vector3) => { paper.visible = t > 0 && t < 9; if (!paper.visible) return; for (let i = 0; i < CN; i++) { const f = t - hash(i) * 1.6, y = c.y + 0.75 - f * (0.22 + hash(i + 0.5) * 0.16); O.position.set(c.x + (hash(i + 0.2) - 0.5) * 1.9 + Math.sin(t * 2 + i) * 0.03, y, c.z + (hash(i + 0.8) - 0.5) * 0.9); O.rotation.set(t * (2 + hash(i) * 4), i, t * 3); O.scale.setScalar(f > 0 && y > TOP - 0.05 ? 1 : 0); O.updateMatrix(); paper.setMatrixAt(i, O.matrix); } paper.instanceMatrix.needsUpdate = true; };

  /* The last pass: what is off the subject goes soft, as through a long lens; bright spots glow a little and the edges fall away. */
  const shot = new T.WebGLRenderTarget(16, 9, { type: T.HalfFloatType, samples: 4, depthTexture: new T.DepthTexture(16, 9) }); let fancy = gl.extensions.has('EXT_color_buffer_float') || gl.extensions.has('EXT_color_buffer_half_float');
  const pass = new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tC: { value: shot.texture }, tD: { value: shot.depthTexture }, tG: { value: null as T.Texture | null }, near: { value: cam.near }, far: { value: cam.far }, focus: { value: 3 }, lens: { value: 0 }, dim: { value: 0 }, mid: { value: new T.Vector2(0.5, 0.5) }, px: { value: new T.Vector2() } },
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `varying vec2 u;uniform sampler2D tC,tD,tG;uniform float near,far,focus,lens,dim;uniform vec2 mid,px;
      float rnd(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      float away(vec2 q){float z=texture2D(tD,q).x;return near*far/(far-z*(far-near));}
      float soft(float d){return clamp((abs(d-focus)-.09)/d,0.,1.)*lens;}
      void main(){float d=away(u),r=soft(d);vec3 c=texture2D(tC,u).rgb;float n=1.,j=rnd(gl_FragCoord.xy)*6.283;
        if(lens>0.)for(int i=1;i<=28;i++){float k=sqrt(float(i)/28.),a=float(i)*2.39996+j*.35;vec2 o=vec2(cos(a),sin(a))*k*lens*.62;vec2 q=u+o*px;float e=away(q),s=soft(e);float w=e<d-.06?smoothstep(0.,1.,s-length(o)+1.):smoothstep(0.,1.,r-length(o)+1.)*step(d-.06,e);vec3 t=texture2D(tC,q).rgb;w*=1.+min(3.,max(0.,dot(t,vec3(.33))-.9));c+=t*w;n+=w;}
        c/=n;c+=texture2D(tG,u).rgb*.5;
        vec2 e=(u-mid)*vec2(1.15,1.);c*=1.-min(.72,dot(e,e)*(1.05+dim*1.6));c*=1.-dim*.18;gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        gl_FragColor.rgb=mix(gl_FragColor.rgb,gl_FragColor.rgb*gl_FragColor.rgb*(3.-2.*gl_FragColor.rgb),.16);
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(rnd(gl_FragCoord.xy+focus)-.5)*.02;}` });
  const screen = new T.Scene(), flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), sheet = new T.Mesh<T.PlaneGeometry, T.Material>(new T.PlaneGeometry(2, 2), pass); sheet.frustumCulled = false; screen.add(sheet);
  // the glow: bright spots on their own, a quarter of the size, blurred across and then down
  const glowA = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: false }), glowB = glowA.clone(), blur = new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null as T.Texture | null }, by: { value: new T.Vector2() }, cut: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 u;uniform sampler2D t;uniform vec2 by;uniform float cut;void main(){vec3 c=vec3(0.);float n=0.;for(int i=-9;i<=9;i++){float w=exp(-float(i*i)/26.);c+=min(max(texture2D(t,u+by*float(i)).rgb-cut,0.),vec3(4.))*w;n+=w;}gl_FragColor=vec4(c/n,1.);}' }); pass.uniforms.tG.value = glowA.texture;
  const soften = (from: T.Texture, to: T.WebGLRenderTarget, x: number, y: number, cut: number) => { blur.uniforms.t.value = from; blur.uniforms.by.value.set(x, y); blur.uniforms.cut.value = cut; sheet.material = blur; gl.setRenderTarget(to); gl.render(screen, flat); sheet.material = pass; };

  let W = 16, H = 9, free = { x: 0, y: 0, w: 1, h: 1 }, tense = 0; const at = V(), look = V();
  /* Points the camera so that something w by h metres fills the part of the screen the lists leave free. */
  const frame = (to: T.Vector3, w: number, h: number, yaw: number, pitch: number, fov: number, lens: number, now: number) => {
    const k = 2 * Math.tan((fov * Math.PI) / 360), d = Math.max(h / free.h, w / ((W / H) * free.w)) / k, sway = 0.006 * d; look.copy(to); at.set(to.x + Math.sin(yaw) * Math.cos(pitch) * d + Math.sin(now * 0.37) * sway, to.y + Math.sin(pitch) * d + Math.sin(now * 0.29) * sway, to.z + Math.cos(yaw) * Math.cos(pitch) * d);
    cam.position.copy(at); cam.lookAt(look); cam.fov = fov; cam.aspect = W / H; cam.setViewOffset(W, H, (0.5 - (free.x + free.w / 2)) * W, (0.5 - (free.y + free.h / 2)) * H, W, H); cam.updateProjectionMatrix(); pass.uniforms.focus.value = d; pass.uniforms.lens.value = lens * H * 0.012; pass.uniforms.mid.value.set(free.x + free.w / 2, 1 - (free.y + free.h / 2));
  };
  const shelfShot = (now: number) => { const low = TOP - 0.2; frame(V(0, (low + HIGH + 0.5) / 2, 0.1), HALF * 2 + 0.5, HIGH + 0.5 - low, Math.sin(now * 0.11) * 0.05, 0.045, 24, 0, now); };
  const counterShot = (x: number, z: number, k: number, now: number, wide = 0.62) => frame(V(x, TOP + 0.2, z), wide * (1 - 0.1 * k), 0.56 * (wide / 0.62) * (1 - 0.1 * k), 0.16 - k * 0.12, 0.2, 26, 1, now);

  const HX = -0.02, HZ = 1.3, OX = 0.52, OZ = 1.22;
  function draw(s: BoxState, t: number, now: number) {
    if (builtFor !== s.prizes.length) build(s.prizes.length); const { kind, box } = s.act, list = lids(s), two = kind === 'last' || kind === 'reveal' || (s.stage === 'final' && !(kind === 'open' && t < OPEN_MS)), other = two || s.stage === 'final' ? otherBox(s) : -1; tense = tension(s, t);
    // on the shelves: every box that hasn't been opened or kept. One being opened leaves its place when the camera cuts away.
    slots.forEach((p, i) => { const shown = i !== (s.mine ?? -1) ? !(s.opened.some((o) => o.box === i) && !(kind === 'open' && box === i && t < 1150)) && !(two && i === other) : kind === 'mine' && t < 1000; O.position.copy(p); O.rotation.set(0, (hash(i + 3) - 0.5) * 0.05, 0); O.scale.setScalar(shown ? 1 : 0); O.updateMatrix(); woods.setMatrixAt(i, O.matrix); brasses.setMatrixAt(i, O.matrix); fronts[i].visible = shown; }); woods.instanceMatrix.needsUpdate = brasses.instanceMatrix.needsUpdate = true;
    for (const b of [hero, own]) b.root.position.y = -40; let hot: T.Vector3 | null = null, win = -1;
    const ownAt = two ? V(0.27, 0, HZ) : V(OX, 0, OZ), heroAt = two ? V(-0.27, 0, HZ) : V(HX, 0, HZ);
    if (s.mine !== null && !(kind === 'mine' && t < 1000)) { put(own, s.mine, ownAt.x, ownAt.z, two ? -0.1 : -0.2); const l = list.find((x) => x.box === s.mine); if (l || s.inside) lift(own, s.prizes[s.inside![s.mine]], l ? (t - l.at) / 1000 : 9); else lift(own, '', -9); }
    if (kind === 'open' && t >= 1150 && t < OPEN_MS) { const l = list[0]; put(hero, l.box, HX, HZ, 0.08); lift(hero, s.prizes[l.prize], (t - l.at) / 1000); }
    if (two && other >= 0) { put(hero, other, heroAt.x, heroAt.z, 0.1); const l = list.find((x) => x.box === other); if (l) lift(hero, s.prizes[l.prize], (t - l.at) / 1000); else lift(hero, '', -9); }
    const toward = (i: number, k: number) => { const p = slots[i], w = mix(HALF * 1.5, 0.85, k); frame(V(p.x * mix(0.4, 1, k), mix(1.9, p.y + 0.13, k), 0), w, w * 0.8, 0.04, 0.03, 24, 0.7 * k, now); hot = V(p.x, p.y + 0.1, 0); };
    if (kind === 'mine' && t < 1000) toward(s.mine!, ease(0, 1000, t));
    else if (kind === 'mine' && t < 4600) { counterShot(OX, OZ, ease(1000, 4600, t), now, 0.7); hot = V(OX, TOP + 0.1, OZ); }
    else if (kind === 'open' && t < 1150) toward(box!, ease(0, 1100, t));
    else if (kind === 'open' && t < OPEN_MS) { counterShot(HX, HZ, ease(1150, OPEN_MS, t), now); hot = V(HX, TOP + 0.12, HZ); }
    else if (kind === 'offer' && t < 2600) { frame(V(BELL.x + 0.03, BELL.y - 0.1, BELL.z), 0.5, 0.42, 0.22 - (t / 2600) * 0.1, 0.05, 26, 1, now); hot = V(BELL.x, BELL.y - 0.06, BELL.z); }
    else if (kind === 'last' && t >= 1900 && t < OTHER_AT - 1300) { const k = ease(1900, 6200, t); frame(V(0.27, TOP + 0.2, HZ), mix(0.74, 0.54, k), mix(0.62, 0.5, k), mix(0.3, 0.05, k), 0.2, 26, 1, now); hot = V(0.27, TOP + 0.12, HZ); win = (t - list[0].at) / 1000; }
    else if (two) { frame(V(0, TOP + 0.2, HZ), 1.02, 0.6, Math.sin(now * 0.2) * 0.07, 0.17, 26, 0.9, now); hot = V(0, TOP + 0.12, HZ); if (kind === 'last') win = (t - list[0].at) / 1000; }
    else { shelfShot(now); if (kind === 'taken') win = t / 1000; }
    rain(win, hot || V(0, 1.75, 0.9)); bell.rotation.z = kind === 'offer' && t < 4000 ? Math.sin(t / 1000 * 18.9) * 0.42 * Math.exp(-Math.max(0, t - 1500) / 600) : 0;
    // light follows the moment: the room dims while a lid is about to lift
    const near = !!hot && (hot as T.Vector3).z > 0.6; key.target.position.copy(hot || V(0, 1.9, 0)); key.angle = near ? 0.28 : 0.5; key.intensity = (near ? 62 : 150) * (1 - tense * 0.42); spot.intensity = hot ? (near ? 9 : 16) * (0.35 + tense) : 0; if (hot) { spot.target.position.copy(hot); spot.position.copy(hot as T.Vector3).add(V(0.5, 1.9, -0.35)); } edge.intensity = near ? 22 : 8; for (const l of lamps) l.light.intensity = 1.5 * (1 - tense * 0.5); pass.uniforms.dim.value = tense;
    if (!fancy) { gl.render(scene, cam); return; } gl.setRenderTarget(shot); gl.render(scene, cam); const q = pass.uniforms.px.value; soften(shot.texture, glowB, q.x * 4, 0, 1); soften(glowB.texture, glowA, 0, q.y * 4, 0); gl.setRenderTarget(null); gl.render(screen, flat);
  }
  const resize = (w: number, h: number, dpr: number, f: typeof free) => { W = w; H = h; free = f; gl.setPixelRatio(dpr); gl.setSize(w, h, false); const x = Math.round(w * dpr), y = Math.round(h * dpr); shot.setSize(x, y); glowA.setSize(x >> 2, y >> 2); glowB.setSize(x >> 2, y >> 2); pass.uniforms.px.value.set(1 / x, 1 / y); pass.uniforms.lens.value = 0; };
  return { draw, resize, forced: force, simpler(step) { fancy = step < 1; key.castShadow = step < 3; },
    // Draws one moment and says how long it took. Reading a dot back makes the browser wait until the picture is really done.
    trial(s, t) { const from = performance.now(), ctx = gl.getContext(); draw(s, t, from / 1000); ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, new Uint8Array(4)); return performance.now() - from; },
    dispose() { shelf?.traverse((o: any) => o.geometry?.dispose()); scene.traverse((o: any) => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.dispose(); } }); shot.dispose(); glowA.dispose(); glowB.dispose(); blur.dispose(); pass.dispose(); gl.dispose(); } };
}
