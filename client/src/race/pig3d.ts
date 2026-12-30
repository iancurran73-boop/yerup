// The pigs. The pig is by Microsoft Rocketbox (MIT, see horse-model.txt); its colouring, coat and movements are made here.
import * as T from 'three';
import { HORSES } from './horses';
import { smooth } from './model';
import { cloth, folds, numberTag, type Racer } from './horse3d';
import { drape, loadRig, Puppet, type Rig } from './puppet3d';
import pigUrl from './pig.glb?url';
import skinUrl from './tex/pig.webp?url';

const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }, BIG = 1.28;
// pink, pinker, ginger, saddleback, spotted
const SKIN = ['#FFD9CF', '#FFC9BE', '#F2B48A', '#FFD3C6', '#FFE2D8', '#E9A894', '#FFCDBB', '#FBD0D2'], PATCH = [0, 0.9, 0, 1, 0, 0.75, 0, 0.55];
export async function loadPigs() {
  const [rig, skin] = await Promise.all([loadRig(pigUrl, 1.2), new T.TextureLoader().loadAsync(skinUrl)]); skin.flipY = false; skin.colorSpace = T.SRGBColorSpace; skin.anisotropy = 8;
  const coat = drape(rig, -0.38, 0.06, 0.52, 1.9, 0.014); return (k: number): Racer => new Pig(rig, coat, skin, k);
}
class Pig implements Racer {
  root = new T.Group(); tag: T.Sprite; nose = 0.81 * BIG; private p: Puppet; private wet = { value: 0 };
  constructor(rig: Rig, coat: T.BufferGeometry, skin: T.Texture, public k: number) {
    this.root.scale.setScalar(BIG); this.p = new Puppet(this.root, rig); this.tag = numberTag(k); const h = HORSES[k];
    const m = new T.MeshPhysicalMaterial({ map: skin, color: new T.Color(SKIN[k]).multiplyScalar(1.75), roughness: 0.55, sheen: 0.6, sheenRoughness: 0.5, sheenColor: new T.Color('#ffd8cc') });
    m.onBeforeCompile = (s) => { s.uniforms.wet = this.wet; s.uniforms.seed = { value: k * 5.3 }; s.uniforms.dark = { value: PATCH[k] }; s.vertexShader = 'varying vec3 vR;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=position;');
      s.fragmentShader = 'varying vec3 vR;uniform float wet,seed,dark;float h3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float spot=n3(vR*5.+seed)+.18*n3(vR*22.);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.04,.04),smoothstep(.66,.7,spot)*dark*.92);
        float mud=smoothstep(.38,.1,vR.y+.16*n3(vR*9.+seed))+smoothstep(.72,.78,n3(vR*13.+seed*2.))*.8;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.085,.05),clamp(mud,0.,1.)*wet);`); }; m.customProgramCacheKey = () => 'pig';
    this.p.wear(rig.body, m); this.p.wear(coat, new T.MeshStandardMaterial({ map: cloth(h, k), normalMap: folds(), normalScale: new T.Vector2(0.25, 0.25), roughness: 0.75, side: T.DoubleSide }));
  }
  pose(dist: number, go: number, time: number, _drive: number, joy = 0, racing = false, air = 0) {
    const f = dist / (2.35 * (1 + 0.12 * (hash(this.k + 5) - 0.5))) + hash(this.k + 1), a = f * Math.PI * 2, { p, k } = this, s = Math.sin, up = joy ? Math.max(0, s(time * 7)) * 0.13 : 0; this.wet.value = racing ? smooth(60, 520, dist) * 0.85 : joy * 0.8;
    const legs = go * (1 - 0.75 * air), flat = air * go;
    p.j.Root.position.y = 0.68 + go * 0.045 * s(a * 2 + 0.6) + up; p.turn('Root', go * 0.09 * s(a + 0.4), 0, joy * 0.05 * s(time * 7)); p.turn('Hips', -go * 0.2 * s(a - 0.5), 0, 0); p.turn('Chest', go * 0.13 * s(a - 0.3));
    // two front trotters nearly together, then the two behind, as fast as they will go
    for (const [L, q, o] of [['F', 'L', 0], ['F', 'R', 0.09], ['H', 'L', 0.52], ['H', 'R', 0.6]] as const) {
      const t = a - o * Math.PI * 2, sw = s(t), lift = Math.max(0, Math.cos(t)), hind = L === 'H';
      p.turn(`${L}1${q}`, -legs * (sw * 0.8 + 0.05) + (hind ? 0.9 : -0.9) * flat); p.turn(`${L}2${q}`, legs * (hind ? 0.25 + lift * 0.7 : lift * 1.05) + (hind ? 0.2 : 0.35) * flat); p.turn(`${L}3${q}`, legs * (hind ? -0.2 + lift * 0.5 : lift * 0.7) - 0.4 * flat);
    }
    const nose = (1 - go) * (0.09 * s(time * 1.3 + k * 2) + 0.05 * s(time * 7 + k)), look = (1 - go) * 0.35 * s(time * 0.6 + k * 1.7);
    p.turn('Neck', -go * 0.12 + nose - joy * 0.2, look * 0.5); p.turn('Head', -go * 0.1 + go * 0.14 * s(a - 0.9) + nose - joy * 0.15, look, 0.06 * s(time + k));
    for (const [n, q] of [['EarL', 1], ['EarR', -1]] as const) p.turn(n, go * (0.35 * s(a * 1 + 1.4 + q * 0.2) - 0.25) + (1 - go) * 0.2 * Math.max(0, s(time * 1.7 + k + q)) ** 8, 0, q * go * (0.35 + 0.25 * s(a + 0.8)));
    p.turn('Tail', 0.3 * s(time * 9 + k), 0.8 * s(time * 11 + k), 0);
  }
}
