// One horse and its jockey in 3D. The horse is by henrysteve973, CC BY 4.0 (see horse-model.txt); coats, silks and the jockey are made here.
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { HORSES, type Horse } from './horses';
import { clamp } from './model';
import { loadRider, Rider, type RiderModel, type Side } from './rider3d';

export const SIZE = 0.45, NOSE = 3.44 * SIZE, LENGTH = 2.4;   // metres to one unit here, back to front, and one horse length
const STRIDE = 5.4, OWN = 0.231, SHIFT = -0.23;              // metres to one full stride, near what the hoofs cover, so they don't skate; the horse model's own units turned into these
const v3 = (x: number, y: number, z: number) => new T.Vector3(x, y, z), hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const SPINE = 'BN_Spine_02_04_04', NECK = 'BN_Neck_01_07_07', HEAD = 'BN_Head_00_016_015', TAIL = ['BN_Tail_00_061_067', 'BN_Tail_01_062_068', 'BN_Tail_02_063_069', 'BN_Tail_03_064_070', 'BN_Tail_04_065_071'];

export type Model = { scene: T.Object3D; clips: T.AnimationClip[]; rest: Float32Array; up: Float32Array; tail: T.Quaternion[]; rug: T.BufferGeometry; girth: T.BufferGeometry; pics: Pictures<T.Texture>; rider: RiderModel };
type Pictures<X> = Record<'coat' | 'bumps' | 'hair' | 'tack' | 'faces' | 'silk', X>;
/* The gallop comes as 24 drawings, 24 to the second, with no 25th to lead back to the first. Played as it is, every leg jumps once a stride.
   So each joint is sampled at the 24, the loop is closed over a full second, and the small jerks between drawings are smoothed: a stride is a
   repeating movement, so it is rebuilt from its first few harmonics. */
const FRAMES = 24, KEYS = 72, KEEP = [1, 1, 1, 1, 0.95, 0.8, 0.55, 0.25];
export function closeLoop(clip: T.AnimationClip) {
  const tracks = clip.tracks.map((t) => {
    const n = t.getValueSize(), turn = n === 4, read = (t as any).createInterpolant(new Float32Array(n)) as T.Interpolant, raw: number[][] = [];
    for (let i = 0; i < FRAMES; i++) { const v = Array.from(read.evaluate(i / FRAMES) as ArrayLike<number>), b = raw[i - 1]; raw.push(turn && b && v.reduce((s, x, j) => s + x * b[j], 0) < 0 ? v.map((x) => -x) : v); }
    const wave = KEEP.map((_, h) => [Math.cos, Math.sin].map((f) => Array.from({ length: n }, (_, j) => raw.reduce((s, v, i) => s + v[j] * f((2 * Math.PI * h * i) / FRAMES), 0) * ((h ? 2 : 1) / FRAMES))));
    const times: number[] = [], out: number[] = [];
    for (let i = 0; i <= KEYS; i++) {
      const a = (2 * Math.PI * i) / KEYS, v = Array.from({ length: n }, (_, j) => wave.reduce((s, [c, d], h) => s + KEEP[h] * (c[j] * Math.cos(h * a) + d[j] * Math.sin(h * a)), 0)), long = turn ? Math.hypot(...v) : 1;
      times.push(i / KEYS); out.push(...v.map((x) => x / long));
    }
    return new (t.constructor as any)(t.name, times, out) as T.KeyframeTrack;
  });
  return new T.AnimationClip(clip.name, 1, tracks);
}
const bytesOf = async (url: string) => { let bytes: ArrayBuffer; if (url.startsWith('data:')) bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer; else { const r = await fetch(url); if (!r.ok) throw new Error('race model missing'); bytes = await r.arrayBuffer(); } return bytes; };
export async function loadModel(url: string, riderUrl: string, pictures: Pictures<string>): Promise<Model> {
  const model = bytesOf(url).then((b) => new GLTFLoader().parseAsync(b, '')), body = bytesOf(riderUrl);
  const pics = {} as Model['pics'], loader = new T.TextureLoader(); const [g, b] = await Promise.all([model, body, ...(Object.keys(pictures) as (keyof typeof pictures)[]).map(async (k) => { const t = await loader.loadAsync(pictures[k]); t.flipY = false; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; if (k === 'hair' || k === 'tack' || k === 'faces') t.colorSpace = T.SRGBColorSpace; pics[k] = t; })]);
  g.animations = g.animations.map((c) => (c.name === 'Gallop' ? closeLoop(c) : c));
  // Everything is measured with the horse standing square: where its coat changes colour, and how the number cloth and girth lie on it.
  const mixer = new T.AnimationMixer(g.scene), stand = (name: string) => { mixer.stopAllAction(); mixer.clipAction(g.animations.find((c) => c.name === name)!).play(); mixer.setTime(0); g.scene.updateMatrixWorld(true); };
  stand('Gallop'); const tail = TAIL.map((n) => g.scene.getObjectByName(n)!.quaternion.clone()); stand('Idle');
  const coat = part(g.scene, 'Coat'), geo = coat.geometry, p = geo.attributes.position, ix = geo.index!, rest = new Float32Array(p.count * 3), up = new Float32Array(p.count), v = v3(0, 0, 0); coat.skeleton.update();
  for (let i = 0; i < p.count; i++) coat.getVertexPosition(i, v).applyMatrix4(coat.matrixWorld).toArray(rest, i * 3);
  { const a = v3(0, 0, 0), b = v3(0, 0, 0), c = v3(0, 0, 0); for (let i = 0; i < ix.count; i += 3) { const q = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]; a.fromArray(rest, q[0] * 3); b.fromArray(rest, q[1] * 3).sub(a); c.fromArray(rest, q[2] * 3).sub(a); b.cross(c).normalize(); for (const k of q) up[k] += b.y; } for (let i = 0; i < up.length; i++) up[i] = clamp(up[i] / 4, -1, 1); }
  const J = geo.attributes.skinIndex, S = geo.attributes.skinWeight, near: number[] = []; for (let i = 0; i < ix.count; i += 3) { const z = rest[ix.getX(i) * 3 + 2], y = rest[ix.getX(i) * 3 + 1]; if (z > -8 && z < 4 && y > 7) near.push(i); }
  /* A strip laid on the horse's back or round its girth: rays from inside the body find the coat, and it then bends as the coat does. */
  const strip = (z0: number, z1: number, wide: number, nz: number, na: number, off: number) => {
    const pos: number[] = [], uv: number[] = [], si: number[] = [], sw: number[] = [], index: number[] = [], ray = new T.Ray(), A = v3(0, 0, 0), B = v3(0, 0, 0), C = v3(0, 0, 0), at = v3(0, 0, 0), bary = v3(0, 0, 0);
    for (let i = 0; i <= na; i++) for (let k = 0; k <= nz; k++) {
      const a = ((i / na) * 2 - 1) * wide; ray.set(v3(0, 12.4, z0 + ((z1 - z0) * k) / nz), v3(Math.sin(a), Math.cos(a), 0)); let far = 0; const w = new Map<number, number>();
      for (const f of near) { const q = [ix.getX(f), ix.getX(f + 1), ix.getX(f + 2)]; A.fromArray(rest, q[0] * 3); B.fromArray(rest, q[1] * 3); C.fromArray(rest, q[2] * 3); if (!ray.intersectTriangle(A, B, C, false, at)) continue; const d = at.distanceTo(ray.origin); if (d <= far) continue; far = d; T.Triangle.getBarycoord(at, A, B, C, bary); w.clear(); q.forEach((n, m) => { for (let j = 0; j < 4; j++) { const b = J.getComponent(n, j); w.set(b, (w.get(b) || 0) + S.getComponent(n, j) * bary.getComponent(m)); } }); }
      ray.at((far || 3) + off, at); pos.push(at.x, at.y, at.z); uv.push(k / nz, i / na); const top = [...w].sort((x, y) => y[1] - x[1]).slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0) || 1; while (top.length < 4) top.push([0, 0]); for (const [b, x] of top) { si.push(b); sw.push(x / sum); }
      if (i < na && k < nz) { const q = i * (nz + 1) + k; index.push(q, q + 1, q + nz + 1, q + 1, q + nz + 2, q + nz + 1); }
    }
    for (let r = 0; r < 2; r++) { const c = pos.slice(), W = (nz + 1) * 3; for (let i = 1; i < na; i++) for (let k = 0; k <= nz; k++) for (let x = 0; x < 2; x++) { const q = i * W + k * 3 + x; pos[q] = (c[q] * 2 + c[q - W] + c[q + W]) / 4; } }
    const o = new T.BufferGeometry(); o.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); o.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); o.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); o.setAttribute('skinWeight', new T.Float32BufferAttribute(sw, 4)); o.setIndex(index); o.computeVertexNormals(); return o;
  };
  return { scene: g.scene, clips: g.animations, rest, up, tail, rug: strip(-5.6, 0.6, 2.05, 14, 40, 0.13), girth: strip(1.8, 2.5, 3.1, 2, 44, 0.12), pics, rider: await loadRider(b, pics.faces, pics.silk) };
}
const part = (o: T.Object3D, name: string) => { let out: T.SkinnedMesh | null = null; o.traverse((x: any) => { if (x.isSkinnedMesh && x.name === name) out = x; }); return out! as T.SkinnedMesh; };

/* The coat's colour is painted per point: dark legs and muzzle, paler belly, white socks and a blaze on some, dapples on the grey. The hair, muscle and veins come from the pictures. */
function paint(m: Model, geo: T.BufferGeometry, h: Horse, k: number) {
  const n = m.up.length, out = new Float32Array(n * 3), c = new T.Color(), base = new T.Color(h.coat), dark = new T.Color(h.dark), light = base.clone().lerp(new T.Color('#E2BF94'), 0.2), white = new T.Color('#E9E2D6'), hoof = new T.Color('#2B231D'), pale = new T.Color('#8E7A63'), black = new T.Color('#0B0807');
  const socks = [[1, 0, 0, 1], [0, 0, 0, 0], [1, 1, 0, 1], [0, 1, 0, 0], [0, 0, 0, 0], [1, 1, 1, 1], [1, 0, 1, 0], [0, 0, 0, 1]][k], grey = k === 4, points = k === 0 || k === 3 || k === 5;
  for (let i = 0; i < n; i++) {
    const x = m.rest[i * 3], y = m.rest[i * 3 + 1], z = m.rest[i * 3 + 2], ny = m.up[i], leg = (z > 0 ? 0 : 2) + (x > 0 ? 1 : 0);
    c.copy(base).lerp(light, 0.35 * clamp((11.5 - y) / 2.5) * clamp((y - 8) / 2)).lerp(dark, 0.4 * clamp((ny - 0.35) * 1.5) + 0.12 * Math.sin(z * 0.9 + k) * Math.sin(y * 0.7));
    c.lerp(dark, 0.6 * clamp((8.5 - y) / 5)); if (points) c.lerp(black, 0.85 * clamp((7 - y) / 2.4));
    c.lerp(dark.clone().multiplyScalar(0.45), 0.85 * clamp((z - 15.2) / 1.6));
    if (grey) { const d = Math.sin(x * 2.1 + z * 1.7) * Math.sin(y * 1.9 + z * 0.7) + Math.sin(z * 2.6 - x) * Math.sin(y * 2.4 + 1); c.multiplyScalar(1 + 0.11 * d * clamp((y - 7) / 3)); c.lerp(dark, 0.55 * clamp((7.5 - y) / 4)); }
    if (y < 5.4 && socks[leg]) c.lerp(white, clamp((3.6 + (leg % 3) * 0.7 - y) / 0.5));
    if (k % 2 === 0 && z > 12.6 && z < 16.9 && ny > 0.05) c.lerp(white, clamp((0.62 - Math.abs(x) + 0.12 * Math.sin(z * 2)) / 0.22));
    if (y < 1.25) c.lerp(socks[leg] ? pale : hoof, clamp((1.25 - y) / 0.25));
    c.toArray(out, i * 3);
  }
  const g = new T.BufferGeometry(); for (const a in geo.attributes) g.setAttribute(a, geo.attributes[a]); g.setIndex(geo.index); g.setAttribute('color', new T.BufferAttribute(out, 3)); return g;
}
const texture = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => { const e = document.createElement('canvas'); e.width = w; e.height = h; draw(e.getContext('2d')!); const t = new T.CanvasTexture(e); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
const FONT = '"Inter Tight Variable","Inter Tight",system-ui,sans-serif';
function cloth(h: Horse, k: number) {
  return texture(512, 1024, (c) => {
    c.fillStyle = h.colour; c.fillRect(0, 0, 512, 1024); c.strokeStyle = h.trim; c.lineWidth = 34; c.strokeRect(14, 14, 484, 996);
    c.fillStyle = h.on; c.font = `800 300px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    // the cloth runs over the back, so there is a number the right way up on each side of it
    for (const [y, turn] of [[215, 0], [809, Math.PI]]) { c.save(); c.translate(256, y); c.rotate(turn); c.scale(-1, -1); c.fillText(String(k + 1), 0, 14); c.restore(); }
  });
}
/* Creases for silks and cloth, as a normal map. */
let creases: T.CanvasTexture | null = null;
const folds = () => creases ||= (() => {
  const N = 256, f = (x: number, y: number) => { const u = (x / N) * Math.PI * 2, v = (y / N) * Math.PI * 2, w = Math.sin(u * 2 + Math.sin(v * 3) * 1.4), q = Math.sin(v * 5 + 1.7 * Math.sin(u + v) + w); return 0.55 * Math.pow(Math.abs(q), 0.6) + 0.3 * Math.sin(u * 7 + v * 4 + 2 * Math.sin(v * 2)) * w + 0.12 * Math.sin(u * 13 - v * 11 + 2 * q); };
  const t = texture(N, N, (c) => { const im = c.createImageData(N, N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = (f(x + 1, y) - f(x - 1, y)) * 2.6, dy = (f(x, y + 1) - f(x, y - 1)) * 2.6, l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4; im.data[i] = 127.5 - (dx / l) * 127; im.data[i + 1] = 127.5 + (dy / l) * 127; im.data[i + 2] = 127.5 + 127 / l; im.data[i + 3] = 255; } c.putImageData(im, 0, 0); });
  t.colorSpace = T.NoColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; return t;
})();
/* A light racing saddle: a pad that curves over the back, raised a little at each end, with short flaps. */
const seat = () => { const g = new T.PlaneGeometry(1, 1, 20, 12), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) * 2, z = p.getY(i) * 2, a = x * (1.02 + 0.22 * z), r = 0.5; p.setXYZ(i, Math.sin(a) * r, (Math.cos(a) - 1) * r * 1.25 + 0.05 + 0.1 * z * z * (1 - x * x), z * 0.5 * (1 - 0.12 * x * x)); } g.computeVertexNormals(); return g; };
let shapes: { rein: T.BufferGeometry; strap: T.BufferGeometry; seat: T.BufferGeometry } | null = null; const kit = () => (shapes ||= { rein: new T.CylinderGeometry(0.016, 0.016, 1, 5).translate(0, 0.5, 0), strap: new T.BoxGeometry(0.018, 1, 0.055).translate(0, 0.5, 0), seat: seat() });

export class Runner {
  root = new T.Group(); private horse: T.Object3D; private mixer: T.AnimationMixer; private run: T.AnimationAction; private idle: T.AnimationAction;
  private bones: Record<string, { o: T.Object3D; inv: T.Matrix4 }> = {}; private bits: Record<string, T.Mesh> = {}; private rider: Rider; tag: T.Sprite; private inv = new T.Matrix4(); private m = new T.Matrix4();
  private bend: { o: T.Object3D; by: number }[] = []; private tail: { o: T.Object3D; q: T.Quaternion }[] = []; private touched: { o: T.Object3D; q: T.Quaternion }[] = []; private q = new T.Quaternion(); private r = new T.Quaternion();
  constructor(model: Model, public k: number) {
    const h = HORSES[k], P = model.pics; this.horse = clone(model.scene); this.horse.scale.setScalar(OWN); this.horse.position.z = SHIFT; this.root.add(this.horse); this.root.scale.setScalar(SIZE);
    this.mixer = new T.AnimationMixer(this.horse); const clip = (n: string) => { const a = this.mixer.clipAction(model.clips.find((c) => c.name === n)!); a.play(); return a; }; this.run = clip('Gallop'); this.idle = clip('Idle');
    this.run.setEffectiveWeight(0); this.mixer.setTime(0); this.root.updateMatrixWorld(true); const base = new T.Matrix4().copy(this.root.matrixWorld).invert(), get = (n: string) => this.horse.getObjectByName(n)!;
    for (const [n, b] of [['Torso2', SPINE], ['Neck2', NECK], ['Head', HEAD]]) this.bones[n] = { o: get(b), inv: new T.Matrix4().multiplyMatrices(base, get(b).matrixWorld).invert() };
    this.bend = [['BN_Neck_00_06_06', 0.2], [NECK, 0.14], ['BN_Neck_02_011_011', 0.1], [HEAD, -0.3]].map(([n, by]) => ({ o: get(n as string), by: by as number })); this.tail = TAIL.map((n, i) => ({ o: get(n), q: model.tail[i] })); this.touched = [...this.bend, ...this.tail].map(({ o }) => ({ o, q: o.quaternion.clone() }));
    const coat = part(this.horse, 'Coat'), hair = part(this.horse, 'Hair'), eyes = part(this.horse, 'Eyes'), bridle = part(this.horse, 'Bridle'), bones = coat.skeleton.bones;
    coat.geometry = paint(model, coat.geometry, h, k); coat.material = new T.MeshPhysicalMaterial({ vertexColors: true, map: P.coat, color: new T.Color().setScalar(1.55), normalMap: P.bumps, normalScale: new T.Vector2(1.25, 1.25), roughness: 0.52, clearcoat: 0.16, clearcoatRoughness: 0.5, envMapIntensity: 0.85 });
    const mane = new T.Color(h.mane); hair.material = new T.MeshStandardMaterial({ map: P.hair, color: mane.multiplyScalar(1.35), alphaTest: 0.3, side: T.DoubleSide, roughness: 0.5, envMapIntensity: 0.7 }); eyes.material = new T.MeshStandardMaterial({ color: '#0B0705', roughness: 0.06 }); bridle.material = new T.MeshStandardMaterial({ map: P.tack, color: '#8d7a70', roughness: 0.5, side: T.DoubleSide });
    // the cloth and girth were measured with the horse standing, so they get their own starting point
    const back = new T.Matrix4().makeScale(1 / SIZE, 1 / SIZE, 1 / SIZE), own = new T.Matrix4().compose(this.horse.position, new T.Quaternion(), this.horse.scale), still = new T.Skeleton(bones, bones.map((b) => new T.Matrix4().multiplyMatrices(new T.Matrix4().multiplyMatrices(back, b.matrixWorld).invert(), own)));
    const wear = (g: T.BufferGeometry, mat: T.Material) => { const s = new T.SkinnedMesh(g, mat); this.root.add(s); s.updateMatrixWorld(true); s.bind(still, new T.Matrix4()); return s; };
    const rug = wear(model.rug, new T.MeshStandardMaterial({ map: cloth(h, k), normalMap: folds(), normalScale: new T.Vector2(0.18, 0.18), roughness: 0.85, side: T.DoubleSide })), girth = wear(model.girth, new T.MeshStandardMaterial({ color: '#4A3428', roughness: 0.7, side: T.DoubleSide }));
    for (const s of [coat, hair, eyes, bridle, rug, girth]) { s.castShadow = s === coat || s === hair || s === rug; s.receiveShadow = true; s.frustumCulled = false; }
    // the jockey
    this.rider = new Rider(this.root, model.rider, h, k);
    const K = kit(), leather = new T.MeshStandardMaterial({ color: '#2B1B14', roughness: 0.5, side: T.DoubleSide }), add = (n: string, g: T.BufferGeometry) => { const m = new T.Mesh(g, leather); m.castShadow = m.receiveShadow = true; this.bits[n] = m; this.root.add(m); };
    add('saddle', K.seat); for (const s of ['L', 'R']) { add('rein' + s, K.rein); add('strap' + s, K.strap); }
    this.tag = new T.Sprite(new T.SpriteMaterial({ map: texture(128, 128, (c) => { c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.arc(64, 67, 60, 0, 7); c.fill(); c.fillStyle = '#FFFDF6'; c.beginPath(); c.arc(64, 62, 60, 0, 7); c.fill(); c.fillStyle = h.colour; c.beginPath(); c.arc(64, 62, 52, 0, 7); c.fill(); c.fillStyle = h.on; c.font = `800 74px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(k + 1), 64, 66); }), depthTest: false, transparent: true, toneMapped: false, fog: false })); this.tag.renderOrder = 10;
  }
  private at(bone: string, x: number, y: number, z: number, soft = 1) { const b = this.bones[bone], p = v3(x, y, z).applyMatrix4(this.m.multiplyMatrices(b.o.matrixWorld, b.inv)).applyMatrix4(this.inv); return soft === 1 ? p : p.lerp(v3(x, y, z), 1 - soft); }
  private span(n: string, a: T.Vector3, b: T.Vector3) { const m = this.bits[n], d = b.clone().sub(a), l = d.length(); m.position.copy(a); m.quaternion.setFromUnitVectors(v3(0, 1, 0), d.divideScalar(l || 1)); m.scale.set(1, l, 1); }
  /* go: 0 standing to 1 galloping. dist: metres run, which sets the stride. drive: how hard the jockey pushes. joy: 1 for the winner's salute. racing: goggles down. */
  pose(dist: number, go: number, time: number, drive: number, joy = 0, racing = false) {
    const phase = dist / STRIDE + hash(this.k + 3); this.run.time = (((phase % 1) + 1) % 1) * this.run.getClip().duration; this.idle.time = (time * 0.8 + this.k * 0.7) % this.idle.getClip().duration; this.run.setEffectiveWeight(go); this.idle.setEffectiveWeight(1 - go);
    // the mixer only writes a joint when its value has changed, so last frame's bends are taken off first or they would add up
    for (const j of this.touched) j.o.quaternion.copy(j.q); this.mixer.update(0); for (const j of this.touched) j.q.copy(j.o.quaternion);
    // at full stretch the neck reaches out and nods with the stride, and the tail streams behind rather than whipping
    for (const t of this.tail) t.o.quaternion.slerp(t.q, 0.62 * go);
    const nod = go * (0.8 + 0.3 * Math.sin(phase * Math.PI * 2 + 2.2)); if (go > 0.01) { this.root.updateMatrixWorld(true); this.root.getWorldQuaternion(this.r); for (const b of this.bend) { b.o.parent!.getWorldQuaternion(this.q).premultiply(this.r.clone().invert()); const turn = new T.Quaternion().setFromAxisAngle(v3(1, 0, 0), b.by * nod); b.o.quaternion.premultiply(this.q.clone().invert().multiply(turn).multiply(this.q)); b.o.updateWorldMatrix(false, true); } }
    this.root.updateMatrixWorld(true); this.inv.copy(this.root.matrixWorld).invert();
    const w = Math.sin(phase * Math.PI * 2 + 0.6), push = go * drive * w, up = 1 - go;
    // the seat floats above the saddle, taking out most of the horse's movement, and the back stays low and nearly level
    const hip = this.at('Torso2', 0, 4.2 - up * 0.26, -0.3 + up * 0.2, 0.45); this.bits.saddle.position.copy(this.at('Torso2', 0, 3.66, 0.12));
    const ankle = {} as Record<Side, T.Vector3>, hand = {} as Record<Side, T.Vector3>, elbow = {} as Record<Side, T.Vector3>;
    for (const s of ['L', 'R'] as Side[]) {
      const q = s === 'L' ? 1 : -1; ankle[s] = this.at('Torso2', q * 0.68, 3.2 - up * 0.36, 0.28, 0.8); hand[s] = this.at('Neck2', q * 0.13, 4.12 + up * 0.12, 1.34 - up * 0.56 + push * 0.15, 0.55 + 0.25 * up); elbow[s] = v3(q * 0.55, -0.8, -0.5);
    }
    // the winner stands the whip up and punches the air
    if (joy) { const pump = Math.sin(time * 4.2) * 0.5 + 0.5; hand.R = hip.clone().add(v3(-0.62 - 0.05 * pump, 2.0 + 0.2 * pump, 0.3)); elbow.R = v3(-1, -0.1, 0.25); }
    this.rider.pose({ hip, hips: 0.95 - up * 0.9 + push * 0.03, chest: 1.4 - up * 1.22 + push * 0.07, look: 0.16 - up * 0.12 - joy * 0.1, turn: joy ? Math.sin(time * 1.3) * 0.5 : 0, sway: joy * 0.12 * Math.sin(time * 1.3), ankle, hand, elbow, goggles: racing ? 0 : 0.78, wrist: joy * -0.9 });
    for (const s of ['L', 'R'] as Side[]) {
      const q = s === 'L' ? 1 : -1; this.span('strap' + s, this.at('Torso2', q * 0.46, 3.5, 0.3), this.rider.on(`${s}_Foot`, v3(0, 0.1, 0.235)));
      this.span('rein' + s, this.at('Head', q * 0.2, 3.74, 3.2), joy && s === 'R' ? this.rider.knuckle('L') : this.rider.knuckle(s));
    }
  }
}
