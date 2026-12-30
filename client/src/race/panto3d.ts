// The pantomime horses: a baggy costume with two people in it who can't quite keep in step. Made entirely here.
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HORSES } from './horses';
import { cloth, folds, numberTag, type Racer } from './horse3d';
import { drape, loadRig, Puppet, type Rig } from './puppet3d';
import pantoUrl from './panto.glb?url';

const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }, V = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
const FELT = ['#B5763F', '#8A5A3A', '#C98F4E', '#A9693B', '#C9C4BA', '#7A4A30', '#D9A56A', '#E8CFA6'], WOOL = ['#5A2C16', '#F3E7CF', '#7A3A1C', '#2B1A12', '#F7F4EC', '#1E1410', '#FFF3DA', '#A5552A'];
type Parts = { eye: T.BufferGeometry; pupil: T.BufferGeometry; glint: T.BufferGeometry; lash: T.BufferGeometry; teeth: T.BufferGeometry; nostril: T.BufferGeometry; mane: T.BufferGeometry; tail: T.BufferGeometry; boot: T.BufferGeometry; seams: T.BufferGeometry; collar: T.BufferGeometry; coat: T.BufferGeometry };
/* Thick wool, one loop at a time. */
const strand = (pts: T.Vector3[], r = 0.017) => new T.TubeGeometry(new T.CatmullRomCurve3(pts), 7, r, 5);
function make(rig: Rig): Parts {
  const both = (f: (q: number) => T.BufferGeometry[]) => mergeGeometries([...f(1), ...f(-1)].map((g) => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; }))!, ball = (x: number, y: number, z: number, r: number, sx = 1, sy = 1, sz = 1) => new T.SphereGeometry(r, 18, 14).scale(sx, sy, sz).translate(x, y, z);
  const mane: T.BufferGeometry[] = [], tail: T.BufferGeometry[] = [];
  for (let i = 0; i < 62; i++) { const k = i / 61, q = i % 2 ? 1 : -1, y = 2.13 - 0.68 * k, z = 0.74 - 0.5 * k ** 0.8 + (k < 0.2 ? 0.1 * (1 - k * 5) : 0), l = 0.2 + hash(i) * 0.12, out = q * (0.03 + hash(i + 4) * 0.05); mane.push(strand([V(0, y, z), V(out * 1.6, y + 0.06, z - 0.03), V(out * 3 + q * 0.06, y - l * 0.5, z - 0.03 + hash(i + 7) * 0.05), V(out * 3 + q * 0.09, y - l, z - 0.02 + hash(i + 8) * 0.08)])); }
  for (let i = 0; i < 13; i++) { const x = (hash(i) - 0.5) * 0.2; mane.push(strand([V(x * 0.3, 2.12, 0.74), V(x * 0.8, 2.17, 0.87), V(x * 1.2, 2.08, 0.99 + hash(i + 2) * 0.02), V(x * 1.4, 1.98 + hash(i + 3) * 0.04, 1.03)])); }
  for (let i = 0; i < 22; i++) { const x = (hash(i) - 0.5) * 0.18, w = (hash(i + 5) - 0.5) * 0.14; tail.push(strand([V(0, 1.27, -0.9), V(x * 0.5, 1.33, -1.03 + w * 0.3), V(x, 1.05, -1.13 + w * 0.6), V(x * 1.4, 0.72 + hash(i + 9) * 0.1, -1.1 + w)], 0.019)); }
  const plain = (l: T.BufferGeometry[]) => mergeGeometries(l.map((g) => { g.deleteAttribute('uv'); return g; }))!;
  return {
    eye: both((q) => [ball(q * 0.135, 1.985, 0.96, 0.088, 0.85, 1.12, 0.8)]), pupil: both((q) => [ball(q * 0.155, 1.975, 1.018, 0.043, 0.8, 1.25, 0.6)]), glint: both((q) => [ball(q * 0.15 + 0.012, 2.0, 1.047, 0.013)]),
    lash: both((q) => Array.from({ length: 5 }, (_, i) => { const a = (i - 2) * 0.33; return strand([V(q * 0.135 + Math.sin(a) * 0.075, 2.06 - Math.abs(a) * 0.03, 1.0), V(q * 0.135 + Math.sin(a) * 0.11, 2.115 - Math.abs(a) * 0.03, 1.05), V(q * 0.135 + Math.sin(a) * 0.15, 2.165 - Math.abs(a) * 0.05, 1.06)], 0.009); })),
    teeth: both((q) => [new T.BoxGeometry(0.066, 0.085, 0.03, 2, 2, 1).translate(q * 0.036, 1.572, 1.375)]), nostril: both((q) => [ball(q * 0.07, 1.775, 1.445, 0.026, 1, 1.2, 0.5)]),
    mane: plain(mane), tail: plain(tail), coat: drape(rig, -0.36, 0.1, 1.0, 1.7, 0.02),
    boot: mergeGeometries([new T.SphereGeometry(0.1, 16, 10).scale(0.78, 0.72, 1.5).translate(0, 0.06, 0.055), new T.CylinderGeometry(0.085, 0.09, 0.12, 14).translate(0, 0.13, 0)].map((g) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.012) p.setY(i, 0.012); g.computeVertexNormals(); return g; }))!,
    seams: new T.TorusGeometry(0.262, 0.012, 6, 40).rotateX(Math.PI / 2 - 0.55).translate(0, 1.42, 0.5), collar: new T.TorusGeometry(0.25, 0.034, 8, 36).rotateX(Math.PI / 2 - 0.6).translate(0, 1.6, 0.61),
  };
}
export async function loadPanto() { const rig = await loadRig(pantoUrl, 2.4), parts = make(rig); return (k: number): Racer => new Panto(rig, parts, k); }
class Panto implements Racer {
  root = new T.Group(); tag: T.Sprite; nose = 1.42; private p: Puppet; private tail: T.Object3D;
  constructor(rig: Rig, g: Parts, public k: number) {
    const p = (this.p = new Puppet(this.root, rig)), h = HORSES[k]; this.tag = numberTag(k); this.root.scale.setScalar(1.04);
    // felt, with a few patches sewn on
    const felt = new T.MeshPhysicalMaterial({ color: FELT[k], roughness: 0.95, sheen: 1, sheenRoughness: 0.75, sheenColor: new T.Color(FELT[k]).lerp(new T.Color('#fff'), 0.5) });
    felt.onBeforeCompile = (s) => { Object.assign(s.uniforms, { seed: { value: k * 3.1 }, one: { value: new T.Color(h.colour) }, two: { value: new T.Color(h.trim) } }); s.vertexShader = 'varying vec3 vR;varying vec3 vO;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=position;vO=normal;');
      s.fragmentShader = `varying vec3 vR;varying vec3 vO;uniform float seed;uniform vec3 one,two;float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
        void patchOn(inout vec3 c,vec2 q,vec2 at,float turn,float side,vec3 dye,vec3 dye2){vec2 d=q-at;d=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*d;float e=max(abs(d.x),abs(d.y))+.006*n2(q*60.);if(vO.x*side<.25||e>.105)return;float ch=step(.5,fract((d.x+d.y)*9.));c=e<.088?mix(dye,dye2,ch*.85):e<.094?c*.55:c;float st=step(.55,fract((abs(d.x)>abs(d.y)?d.y:d.x)*32.));if(e>.078&&e<.104)c=mix(c,vec3(.95,.92,.84),st*.8);}\n` + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float fuzz=n2(vR.zy*vec2(120.,120.)+vR.x*90.);diffuseColor.rgb*=.8+.34*fuzz;diffuseColor.rgb*=.88+.2*n2(vR.zy*7.+seed);
        patchOn(diffuseColor.rgb,vR.zy,vec2(-.68,1.08),.3+seed,1.,one,two);patchOn(diffuseColor.rgb,vR.zy,vec2(.42,1.12),-.4+seed,1.,two*.9,one);patchOn(diffuseColor.rgb,vR.zy,vec2(.36,1.02),.5-seed,-1.,one,two);patchOn(diffuseColor.rgb,vR.zy,vec2(-.62,.62),.2,-1.,two*.9,one);patchOn(diffuseColor.rgb,vR.zy,vec2(.36,.46),.15,1.,one,two);
        float seam=min(abs(vR.x),1.);if(seam<.007&&vR.y<2.3)diffuseColor.rgb*=.55;float muz=smoothstep(1.14,1.2,vR.z);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.66,.56)*(.85+.25*fuzz),muz*.9);`); }; felt.customProgramCacheKey = () => 'felt';
    p.wear(rig.body, felt); p.wear(g.coat, new T.MeshStandardMaterial({ map: cloth(h, k), normalMap: folds(), normalScale: new T.Vector2(0.4, 0.4), roughness: 0.8, side: T.DoubleSide }));
    const wool = new T.MeshStandardMaterial({ color: WOOL[k], roughness: 0.95 }), m = (c: string, r = 0.5) => new T.MeshStandardMaterial({ color: c, roughness: r }), put = (j: string, geo: T.BufferGeometry, mt: T.Material) => p.carry(j, new T.Mesh(geo, mt));
    put('Head', g.eye, m('#FFFFFF', 0.12)); put('Head', g.pupil, m('#0C0A09', 0.1)); put('Head', g.glint, new T.MeshBasicMaterial({ color: '#fff' })); put('Head', g.lash, m('#14100E')); put('Head', g.teeth, m('#FFF6DC', 0.25)); put('Head', g.nostril, m('#3B1E18')); put('Neck', g.mane, wool); this.tail = put('Rear', g.tail, wool); put('Neck', g.collar, m(h.colour, 0.45));
    const boot = m('#15110F', 0.3); for (const n of ['F', 'H']) for (const s of ['L', 'R']) { const b = new T.Mesh(g.boot, boot), z = rig.joints.find((q) => q.name === `${n}3${s}`)!.at; b.position.set(z.x, 0, z.z); p.carry(`${n}3${s}`, b); }
  }
  pose(dist: number, go: number, time: number, _drive: number, joy = 0, _racing = false, air = 0) {
    const { p, k } = this, s = Math.sin, step = 2.3 * (1 + 0.1 * (hash(k + 9) - 0.5)), a = (dist / step + hash(k)) * Math.PI * 2, idle = 1 - go, jig = joy ? time * 7.5 : 0;
    // the back half is always a little behind, and never by quite the same amount
    const late = 1.1 + 0.7 * s(time * 0.7 + k * 2), b = a - late, bob = (t: number) => go * 0.075 * Math.abs(s(t)) + joy * 0.08 * Math.abs(s(jig * 0.5));
    p.j.Root.position.y = 1.12 - go * 0.03; p.turn('Root', 0, 0, 0.03 * go * s(a)); p.j.Front.position.y = 0.02 + bob(a); p.j.Rear.position.y = -0.02 + bob(b); p.j.Rear.position.z = -0.47 - go * 0.05 * (0.5 + 0.5 * s(time * 1.9 + k)) - 0.05 * air; p.turn('Front', -0.05 * go, 0, 0.05 * go * s(a) + 0.03 * idle * s(time * 1.1 + k)); p.turn('Rear', 0.12 * go, idle * 0.12 * s(time * 0.9 + k * 3), 0.08 * go * s(b) + joy * 0.12 * s(jig * 0.5));
    for (const [L, t] of [['F', a], ['H', b]] as const) for (const [q, o] of [['L', 0], ['R', Math.PI]] as const) {
      const w = t + o, sw = s(w), fold = Math.max(0, Math.cos(w)), kick = joy * Math.max(0, s(jig * 0.5 + o)) * 0.7, r = go * (1 - air);
      p.turn(`${L}1${q}`, -r * (sw * 0.85 + 0.15) - kick - go * air * (L === 'F' ? 0.95 : -0.7) + go * 0.05, 0, idle * 0.03 * (q === 'L' ? 1 : -1)); p.turn(`${L}2${q}`, r * (0.15 + fold * 1.45) + kick * 1.3 + go * air * 0.8); p.turn(`${L}3${q}`, r * (-0.25 * sw + 0.1) - kick * 0.3);
    }
    p.turn('Neck', go * (0.2 + 0.12 * s(a * 2 + 1)) + idle * 0.05 * s(time * 1.2 + k), idle * 0.25 * s(time * 0.5 + k * 2) + 0.12 * go * s(a), 0.1 * go * s(a + 0.6)); p.turn('Head', -go * 0.22 + 0.13 * go * s(a * 2 - 0.4) + idle * 0.08 * s(time * 2.1 + k) - joy * 0.15 * s(jig), idle * 0.3 * s(time * 0.8 + k), 0.16 * s(a + 1.4) * go + joy * 0.2 * s(jig * 0.5) + idle * 0.06 * s(time + k)); p.turn('Jaw', 0.12 * go * Math.max(0, s(a * 2)));
    for (const [n, q] of [['EarL', 1], ['EarR', -1]] as const) p.turn(n, go * 0.5 * s(a * 2 - 1.2) - 0.3 * go, 0, q * go * 0.3 * s(a * 2));
    this.tail.rotation.set(go * (0.35 + 0.3 * s(b * 2)), 0, 0.3 * s(time * 2.3 + k) * (0.4 + go));
  }
}
