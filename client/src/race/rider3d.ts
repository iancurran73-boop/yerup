// The jockeys. Body, boots and eight heads come from Microsoft Rocketbox people (MIT, see horse-model.txt); the hat, goggles, whip, stirrups and silks are made here.
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Horse } from './horses';

export const JOINTS = ['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'L_Clavicle', 'L_UpperArm', 'L_Forearm', 'L_Hand', 'L_Thigh', 'L_Calf', 'L_Foot', 'R_Clavicle', 'R_UpperArm', 'R_Forearm', 'R_Hand', 'R_Thigh', 'R_Calf', 'R_Foot', 'Goggles'] as const;
export type Joint = (typeof JOINTS)[number]; export type Side = 'L' | 'R';
export type RiderModel = { shapes: Record<string, T.BufferGeometry>; rest: Record<Joint, T.Vector3>; knuckle: T.Vector3; faces: T.Texture; folds: T.Texture };
const v3 = (x: number, y: number, z: number) => new T.Vector3(x, y, z), PACKED = 2.2, X = v3(1, 0, 0);

export async function loadRider(bytes: ArrayBuffer, faces: T.Texture, folds: T.Texture): Promise<RiderModel> {
  const { scene } = await new GLTFLoader().parseAsync(bytes, ''), shapes: RiderModel['shapes'] = {}, rest = {} as RiderModel['rest'];
  for (const n of JOINTS) rest[n] = scene.getObjectByName(`J_${n}`)!.position.clone();
  // the file keeps every number small, so points are stretched back to size here
  scene.traverse((o: any) => { if (!o.isMesh) return; const g = o.geometry as T.BufferGeometry, p = g.attributes.position, full = new Float32Array(p.count * 3), out = new T.BufferGeometry(); for (let i = 0; i < full.length; i++) full[i] = p.getComponent(Math.floor(i / 3), i % 3) * PACKED; out.setIndex(g.index); out.setAttribute('position', new T.BufferAttribute(full, 3)); for (const [to, from] of [['normal', 'normal'], ['uv', 'uv'], ['color', 'color'], ['skinIndex', '_joint'], ['skinWeight', '_weight']]) if (g.attributes[from]) out.setAttribute(to, g.attributes[from]); shapes[o.name] = out; });
  return { shapes, rest, knuckle: scene.getObjectByName('KNUCKLE')!.position.clone(), faces, folds };
}

/* The silks are painted flat, on the pattern the jacket was cut from: the body is one strip, front to back over the neck, with a sleeve on each side. */
const TOP = 0.062, NECKLINE = 0.45, HEM = 0.838, L = 0.325, R = 0.675;
export function silks(h: Horse) {
  const e = document.createElement('canvas'), N = 1024; e.width = e.height = N; const c = e.getContext('2d')!; c.scale(N, N);
  const box = (x0: number, y0: number, x1: number, y1: number, f: string) => { c.fillStyle = f; c.fillRect(x0, y0, x1 - x0, y1 - y0); }, body = (f: () => void) => { c.save(); c.beginPath(); c.rect(L, TOP - 0.01, R - L, HEM - TOP + 0.02); c.clip(); f(); c.restore(); }, sleeves = (f: string, y0 = 0.42, y1 = 0.834) => { box(0, y0, L, y1, f); box(R, y0, 1, y1, f); };
  box(0, 0, 1, 1, h.colour); c.fillStyle = h.trim;
  if (h.silks === 'hoops') { body(() => { for (const y of [0.1, 0.215, 0.33, 0.52, 0.635, 0.75]) box(L, y, R, y + 0.057, h.trim); }); for (const y of [0.5, 0.61, 0.72]) sleeves(h.trim, y, y + 0.05); }
  if (h.silks === 'halves') { box(0.5, TOP - 0.01, R, HEM + 0.01, h.trim); }
  if (h.silks === 'sash') { body(() => { c.lineWidth = 0.075; c.strokeStyle = h.trim; for (const [y0, y1] of [[TOP, NECKLINE], [HEM, NECKLINE]]) { c.beginPath(); c.moveTo(L, y0); c.lineTo(R, y1); c.stroke(); } }); sleeves(h.trim, 0.55, 0.62); }
  if (h.silks === 'spots') { const dot = (x: number, y: number) => { c.beginPath(); c.arc(x, y, 0.021, 0, 7); c.fill(); }; body(() => { for (let j = 0; j < 9; j++) for (let i = 0; i < 5; i++) dot(L + 0.025 + (i + (j % 2) / 2) * 0.078, 0.09 + j * 0.09); }); for (const x of [0.04, 0.71]) for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) dot(x + (i + (j % 2) / 2) * 0.09, 0.5 + j * 0.085); }
  if (h.silks === 'chevron') { body(() => { c.lineWidth = 0.06; c.strokeStyle = h.trim; for (const [y, d] of [[0.24, -1], [0.66, 1]]) { c.beginPath(); c.moveTo(L - 0.02, y - d * 0.08); c.lineTo(0.5, y + d * 0.07); c.lineTo(R + 0.02, y - d * 0.08); c.stroke(); } }); for (const y of [0.53, 0.65]) sleeves(h.trim, y, y + 0.05); }
  sleeves(h.trim, 0.808, 0.84); // cuffs
  c.fillStyle = h.trim; c.beginPath(); c.ellipse(0.5, 0.455, 0.05, 0.047, 0, 0, 7); c.fill();                                   // collar
  box(0.34, 0, 0.66, 0.052, h.trim); box(0.34, 0.862, 0.66, 1, h.colour);                                                     // peak and bobble, then the hat cover
  if (h.silks === 'halves' || h.silks === 'hoops') for (let i = 0; i < 3; i++) if (h.silks === 'hoops') box(0.36 + i * 0.0933, 0.862, 0.36 + i * 0.0933 + 0.0467, 1, h.trim);
  box(0.34, 0.978, 0.66, 1, h.trim);
  const t = new T.CanvasTexture(e); t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
}

/* What the race does to the kit: silks ripple across the back in the wind, and mud flies up onto the breeches, boots and arms. */
export type Air = { t: { value: number }; go: { value: number }; hot: { value: number } };
function weather(mat: T.MeshStandardMaterial, air: Air, cloth: boolean, k: number) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { wind: air.t, go: air.go, hot: air.hot, seed: { value: k * 3.7 } }); s.vertexShader = 'uniform float wind,go,seed;varying vec3 vP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;' + (cloth ? `
      float loose=go*smoothstep(.03,-.12,position.z)*smoothstep(.28,.5,position.y)*(1.-smoothstep(1.05,1.25,position.y))+go*.45*smoothstep(.42,.6,abs(position.x))*(1.-smoothstep(1.05,1.2,abs(position.x)));
      float r1=wind*19.+seed+position.y*11.+position.x*5.,r2=wind*31.+seed*2.+position.y*17.-position.x*13.;transformed+=normal*loose*(.03+.026*sin(r1)+.014*sin(r2));` : '')).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>' + (cloth ? '\nobjectNormal.y-=go*.3*cos(wind*19.+seed+position.y*11.+position.x*5.)*smoothstep(.03,-.12,position.z);' : ''));
    s.fragmentShader = 'varying vec3 vP;uniform float hot,seed;float hs(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      {float mud=0.;for(int i=0;i<2;i++){float f=i==0?26.:55.;vec3 u=vP*f+seed,c=floor(u);float a=hs(c);mud=max(mud,step(1.-hot*${cloth ? '.05' : '.13'},a)*(1.-smoothstep(.18,.34,length(fract(u)-.5-.25*(vec3(hs(c+3.),hs(c+5.),hs(c+7.))-.5)))));}diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.115,.075,.04),mud*.85);}`);
  }; mat.customProgramCacheKey = () => (cloth ? 'silk' : 'kit'); return mat;
}

const basis = new T.Matrix4();
/* The turn that takes a limb lying along `d`, hinged on `hinge`, from straight axes. */
const lie = (d: T.Vector3, hinge: T.Vector3) => { const y = d.clone().normalize(), z = hinge.clone().cross(y).normalize(); return new T.Quaternion().setFromRotationMatrix(basis.makeBasis(y.clone().cross(z), y, z)); };
const pitch = (a: number) => new T.Quaternion().setFromAxisAngle(X, a);

export type Pose = { hip: T.Vector3; hips: number; chest: number; look: number; turn: number; sway: number; tilt: number; ankle: Record<Side, T.Vector3>; hand: Record<Side, T.Vector3>; elbow: Record<Side, T.Vector3>; goggles: number; wrist: Record<Side, number> };
export class Rider {
  private bones = {} as Record<Joint, T.Bone>; private hang: Record<string, { rest: T.Quaternion; long: number }> = {};
  /* dress: puts something other than racing silks on the same body and joints. */
  constructor(root: T.Object3D, private m: RiderModel, h: Horse, k: number, air: Air, dress?: (wear: (shape: string, mat: T.Material) => void) => void) {
    const list = JOINTS.map((n) => { const b = new T.Bone(); b.position.copy(m.rest[n]); root.add(b); return (this.bones[n] = b); }), still = new T.Skeleton(list, JOINTS.map((n) => new T.Matrix4().makeTranslation(m.rest[n].clone().negate())));
    const wear = (shape: string, mat: T.Material) => { const s = new T.SkinnedMesh(m.shapes[shape], mat); s.castShadow = s.receiveShadow = true; s.frustumCulled = false; root.add(s); s.bind(still, new T.Matrix4()); };
    if (dress) dress(wear); else { wear('silk', weather(new T.MeshStandardMaterial({ map: silks(h), normalMap: m.folds, normalScale: new T.Vector2(1.5, 1.5), roughness: 0.4, side: T.DoubleSide }), air, true, k));
    wear('matt', weather(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }), air, false, k)); wear('gloss', new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, side: T.DoubleSide })); wear(`face${k}`, new T.MeshStandardMaterial({ map: m.faces, roughness: 0.62, side: T.DoubleSide })); }
    for (const s of ['L', 'R'] as Side[]) for (const [a, b, c] of [['UpperArm', 'Forearm', 'Hand'], ['Thigh', 'Calf', 'Foot']]) {
      const [A, B, C] = [a, b, c].map((n) => m.rest[`${s}_${n}` as Joint]), u = B.clone().sub(A), f = C.clone().sub(B), hinge = a === 'Thigh' ? X : u.clone().cross(f).normalize();
      this.hang[`${s}_${a}`] = { rest: lie(u, hinge).invert(), long: u.length() }; this.hang[`${s}_${b}`] = { rest: lie(f, hinge).invert(), long: f.length() };
    }
  }
  /* Something carried by a joint, such as a hat. It is placed as if the rider were standing straight. */
  carry(j: Joint, o: T.Object3D) { o.position.sub(this.m.rest[j]); this.bones[j].add(o); }
  swell(j: Joint, by: number) { this.bones[j].scale.setScalar(by); }
  /* Where a point fixed to a joint is now, measured from that joint at rest. */
  on(j: Joint, p: T.Vector3) { const b = this.bones[j]; return p.clone().applyQuaternion(b.quaternion).add(b.position); }
  knuckle(s: Side) { const p = this.m.knuckle.clone(); if (s === 'R') p.x *= -1; return this.on(`${s}_Hand`, p); }
  private set(j: Joint, p: T.Vector3, q: T.Quaternion) { this.bones[j].position.copy(p); this.bones[j].quaternion.copy(q); }
  private follow(j: Joint, parent: Joint, q?: T.Quaternion) { this.set(j, this.on(parent, this.m.rest[j].clone().sub(this.m.rest[parent])), q || this.bones[parent].quaternion); }
  /* Bends a two-part limb so that its end reaches `to`, with the elbow or knee pointing towards `pole`. */
  private reach(a: Joint, b: Joint, c: Joint, to: T.Vector3, pole: T.Vector3, end?: T.Quaternion, wrist = 0) {
    const from = this.bones[a].position, A = this.hang[a], B = this.hang[b], d = to.clone().sub(from), long = Math.min(d.length(), (A.long + B.long) * 0.995); d.normalize();
    const along = (A.long ** 2 - B.long ** 2 + long ** 2) / (2 * long), off = Math.sqrt(Math.max(0, A.long ** 2 - along ** 2)), side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), mid = from.clone().addScaledVector(d, along).addScaledVector(side, off), tip = from.clone().addScaledVector(d, long);
    const u = mid.clone().sub(from), f = tip.clone().sub(mid), hinge = u.clone().cross(f).normalize(), qa = lie(u, hinge).multiply(A.rest), qb = lie(f, hinge).multiply(B.rest);
    this.set(a, from.clone(), qa); this.set(b, mid, qb); this.set(c, tip, end || pitch(wrist).multiply(qb));
  }
  pose(p: Pose) {
    const lean = (t: number) => pitch(p.hips + (p.chest - p.hips) * t).multiply(new T.Quaternion().setFromAxisAngle(v3(0, 1, 0), p.sway * t)), head = new T.Quaternion().setFromEuler(new T.Euler(p.look, p.turn, p.tilt, 'YXZ'));
    this.set('Pelvis', p.hip, lean(0)); this.follow('Spine', 'Pelvis', lean(0.3)); this.follow('Spine1', 'Spine', lean(0.7)); this.follow('Spine2', 'Spine1', lean(1)); this.follow('Neck', 'Spine2', lean(1).slerp(head, 0.55)); this.follow('Head', 'Neck', head); this.follow('Goggles', 'Head', head.clone().multiply(pitch(-p.goggles))); this.bones.Goggles.scale.setScalar(1 + 0.2 * p.goggles);
    for (const s of ['L', 'R'] as Side[]) {
      const q = s === 'L' ? 1 : -1; this.follow(`${s}_Thigh`, 'Pelvis'); this.reach(`${s}_Thigh`, `${s}_Calf`, `${s}_Foot`, p.ankle[s], v3(q * 0.55, 0.35, 1), new T.Quaternion().setFromEuler(new T.Euler(-0.1, q * 0.12, 0, 'YXZ')));
      this.follow(`${s}_Clavicle`, 'Spine2'); this.follow(`${s}_UpperArm`, `${s}_Clavicle`); this.reach(`${s}_UpperArm`, `${s}_Forearm`, `${s}_Hand`, p.hand[s], p.elbow[s], undefined, p.wrist[s]);
    }
  }
}
