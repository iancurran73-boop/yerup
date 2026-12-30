// The racecourse in 3D: a right-handed turf course at the end of a sunny afternoon, and the cameras that follow the race round it.
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HORSES } from './horses';
import { clamp, smooth, RESULT_AT, type Race } from './model';
import { loadModel, Runner, LENGTH, NOSE, SIZE } from './horse3d';
import horseUrl from './horse.glb?url';
import riderUrl from './rider.glb?url';
import facesUrl from './tex/faces.webp?url';
import silkUrl from './tex/silk-n.webp?url';
import coatUrl from './tex/coat.webp?url';
import bumpsUrl from './tex/coat-n.webp?url';
import hairUrl from './tex/hair.webp?url';
import tackUrl from './tex/tack.webp?url';
import crowdUrl from './tex/crowd.webp?url';
import leavesUrl from './tex/leaves.webp?url';
import turfUrl from './tex/turf.webp?url';
import turfBumpsUrl from './tex/turf-n.webp?url';
import fieldUrl from './tex/field.webp?url';

const hash = (n: number) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); }, V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), mix = T.MathUtils.lerp;
/* The course: a back straight, one long right-hand bend, then the home straight. u is metres past the finishing line, so it is negative until the end.
   out is metres from the inside rail. */
const HOME = 235, R = 78, BEND = Math.PI * R, WIDE = 15;
function place(u: number, out: number, y = 0) {
  if (u > -HOME) return { p: V(u, y, -out), turn: 0 };
  if (u > -HOME - BEND) { const a = (-HOME - u) / R, r = R + out; return { p: V(-HOME - Math.sin(a) * r, y, R - Math.cos(a) * r), turn: a }; }
  return { p: V(-HOME + (-HOME - BEND - u), y, 2 * R + out), turn: Math.PI };
}
const lane = (k: number) => 2.1 + (7 - k) * 1.42;

/* ------------------------------------------------------------------ painting helpers */
const canvas = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => { const e = document.createElement('canvas'); e.width = w; e.height = h; draw(e.getContext('2d')!); return e; };
const tex = (e: HTMLCanvasElement, rx = 1, ry = 1) => { const t = new T.CanvasTexture(e); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t; };
const picture = async (url: string, colour = true) => { const t = await new T.TextureLoader().loadAsync(url); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; if (colour) t.colorSpace = T.SRGBColorSpace; return t; };
/* One picture repeated over a field shows as a grid, so the same picture is laid again at another size and angle and the two are blended. */
const unrepeat = (s: { fragmentShader: string }, scale: string) => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `vec4 g1=texture2D(map,vMapUv);vec2 r2=mat2(.8,.6,-.6,.8)*vMapUv*${scale};vec4 g2=texture2D(map,r2);vec4 g3=texture2D(map,vMapUv*.071);diffuseColor.rgb*=mix(g1.rgb,g2.rgb,.45)*mix(.74,1.3,smoothstep(.12,.42,g3.g));`); };
/* A flat ribbon that follows the course, from one distance out to another. */
function ribbon(from: number, to: number, a: number, b: number, y: number, step = 3) {
  const p: number[] = [], uv: number[] = [], ix: number[] = [], n = Math.ceil((to - from) / step);
  for (let i = 0; i <= n; i++) { const u = from + ((to - from) * i) / n; for (const o of [a, b]) { const q = place(u, o, y).p; p.push(q.x, q.y, q.z); uv.push(u, o); } if (i < n) { const k = i * 2; ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); if (g.attributes.normal.getY(0) < 0) { g.setIndex(ix.map((_, i) => ix[i - (i % 3) + [0, 2, 1][i % 3]])); g.computeVertexNormals(); } return g;
}
const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new T.BoxGeometry(w, h, d).translate(x, y, z);
const mat = (color: string, o: any = {}) => new T.MeshStandardMaterial({ color, roughness: 0.8, ...o });

const SUN = V(0.42, 0.62, 0.72).normalize();
function sky() {
  return new T.Mesh(new T.SphereGeometry(1400, 32, 20), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: SUN }, t: { value: 0 } },
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 sun;uniform float t;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
      void main(){vec3 v=normalize(d);float y=max(v.y,0.);vec3 c=mix(vec3(.93,.80,.64),vec3(.50,.70,.88),smoothstep(0.,.2,y));c=mix(c,vec3(.16,.38,.72),smoothstep(.12,.75,y));
      float s=max(dot(v,sun),0.);c+=vec3(1.,.72,.4)*(pow(s,6.)*.18+pow(s,90.)*.6+smoothstep(.9994,.9998,s)*4.);
      vec2 p=v.xz/(v.y+.13)*1.25+vec2(t*.004,0.);float q=fb(p),e=fb(p+vec2(.13,.17));float a=smoothstep(.47,.76,q)*smoothstep(.015,.13,v.y);
      vec3 w=mix(vec3(.72,.70,.76),vec3(1.05,.99,.92),clamp(.55+(q-e)*3.2,0.,1.));c=mix(c,w,a*.92);gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));
}

/* ------------------------------------------------------------------ things round the course */
function rails(from: number, to: number) {
  const g = new T.Group(), white = mat('#F6F5F0', { roughness: 0.35 });
  for (const [out, lean] of [[0, 1], [WIDE, -1]]) {
    const pts: T.Vector3[] = []; for (let u = from; u <= to; u += 4) pts.push(place(u, out, 1.12).p); const top = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), pts.length * 2, 0.075, 8), white); top.castShadow = true; g.add(top);
    const n = Math.floor((to - from) / 3), posts = new T.InstancedMesh(new T.CylinderGeometry(0.035, 0.045, 1.2, 6).translate(0, 0.56, 0), white, n), o = new T.Object3D();
    for (let i = 0; i < n; i++) { const q = place(from + i * 3, out - lean * 0.28); o.position.copy(q.p); o.rotation.set(0, q.turn, 0); o.rotateX(-lean * 0.25); o.updateMatrix(); posts.setMatrixAt(i, o.matrix); } posts.castShadow = true; g.add(posts);
  }
  return g;
}
/* People: photographs of twenty different people, each caught standing, clapping, waving and cheering. Every one turns to face the camera, and more of them join in as the race gets close. */
const PEOPLE = 20, POSES = 4;
function crowd(spots: [number, number, number, number][], live: Live, shade = 1) {
  const n = spots.length, geo = new T.PlaneGeometry(1.139, 2.42).translate(0, 1.17, 0), m = new T.MeshBasicMaterial({ map: live.people, alphaTest: 0.42, side: T.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uT = live.t; s.uniforms.uJ = live.joy;
    s.vertexShader = 'uniform float uT;uniform float uJ;\n' + s.vertexShader.replace('#include <uv_vertex>', `
      vec3 spot=(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz;float id=fract(sin(dot(instanceMatrix[3].xz,vec2(12.98,78.23)))*43758.5),id2=fract(id*57.31),tall=length(instanceMatrix[0].xyz);
      float beat=uT*(1.6+id*1.5)+id*40.,go=step(id2,uJ),wave=fract(beat*.5),pose=go*(uJ>.55?(wave<.62?3.:2.):(wave<.3?2.:1.));if(go<.5&&id>.62)pose=1.;
      vec2 u=uv;if(id2>.5)u.x=1.-u.x;vMapUv=vec2((floor(id*${PEOPLE}.)+.02+u.x*.96)/${PEOPLE}.,1.-(pose+1.-u.y*.985-.008)/${POSES}.);`).replace('#include <project_vertex>', `
      vec2 to=normalize(cameraPosition.xz-spot.xz);vec3 at=spot+tall*vec3(to.y*position.x,position.y,-to.x*position.x);
      at.y+=go*uJ*.16*abs(sin(beat*3.1));at.x+=sin(uT*1.1+id*30.)*.02*position.y;vec4 mvPosition=viewMatrix*vec4(at,1.);gl_Position=projectionMatrix*mvPosition;`);
  }; m.customProgramCacheKey = () => 'people';
  const g = new T.InstancedMesh(geo, m, n), o = new T.Object3D(), c = new T.Color();
  spots.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.scale.setScalar(0.93 + hash(i + 5) * 0.14); o.updateMatrix(); g.setMatrixAt(i, o.matrix); const k = shade * (0.8 + hash(i * 3.1) * 0.4); g.setColorAt(i, c.setRGB(k * (0.95 + hash(i + 21) * 0.1), k, k * (0.93 + hash(i + 22) * 0.12))); }); g.computeBoundingSphere(); return g;
}
type Live = { t: { value: number }; joy: { value: number }; people: T.Texture };
function stand(accent: string, sign: string, live: Live) {
  const g = new T.Group(), W = 74, rows = 11, conc: T.BufferGeometry[] = [], seats: [number, number, number, number][] = [];
  for (let r = 0; r < rows; r++) { conc.push(box(W, 0.62 * (r + 1) + 1.1, 1.05, 0, (0.62 * (r + 1) + 1.1) / 2, -r * 1.05)); for (let i = 0; i < W / 0.62; i++) if (hash(i * 7 + r * 131 + g.id) > 0.05) seats.push([-W / 2 + 0.5 + i * 0.62 + (hash(i + r * 9) - 0.5) * 0.25, 0.62 * (r + 1) + 1.1, -r * 1.05 + 0.1, (hash(i * 3 + r) - 0.5) * 0.7]); }
  const add = (geo: T.BufferGeometry, m: T.Material, shade = true) => { const x = new T.Mesh(geo, m); x.castShadow = shade; x.receiveShadow = true; g.add(x); };
  const topY = 0.62 * rows + 1.1, back = -rows * 1.05; add(mergeGeometries(conc)!, mat('#77757C', { roughness: 1 })); add(box(W, topY + 4.6, 0.5, 0, (topY + 4.6) / 2, back - 0.3), mat('#5B4A46')); add(box(W, 1.1, 0.14, 0, 1.2, 0.62), mat('#FBF7EC', { roughness: 0.5 }));
  const roof = new T.BoxGeometry(W + 3, 0.22, 15).rotateX(0.1).translate(0, topY + 5.2, back + 6.6); add(roof, mat('#F7F3E9', { roughness: 0.5, side: T.DoubleSide }));
  const posts: T.BufferGeometry[] = []; for (let i = 0; i <= 6; i++) posts.push(new T.CylinderGeometry(0.13, 0.13, topY + 2.2, 8).translate(-W / 2 + 0.6 + (i * (W - 1.2)) / 6, (topY + 2.2) / 2 + 2.4, -3)); add(mergeGeometries(posts)!, mat('#F7F3E9', { roughness: 0.4 }));
  // the scalloped front of the roof, and the name board
  const front = tex(canvas(1024, 128, (c) => { for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#FFFDF6' : accent; c.fillRect(i * 64, 0, 64, 90); c.beginPath(); c.arc(i * 64 + 32, 90, 32, 0, Math.PI); c.fill(); } }), 3, 1); const fas = new T.Mesh(new T.PlaneGeometry(W + 3, 1.9), new T.MeshStandardMaterial({ map: front, transparent: true, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.7 })); fas.position.set(0, topY + 3.75, back + 14.1); g.add(fas);
  const board = new T.Mesh(new T.PlaneGeometry(17, 3.1), new T.MeshStandardMaterial({ roughness: 0.6, map: tex(canvas(1024, 187, (c) => { c.fillStyle = '#15130F'; c.fillRect(0, 0, 1024, 187); c.strokeStyle = accent; c.lineWidth = 12; c.strokeRect(10, 10, 1004, 167); c.fillStyle = '#FFFDF6'; let s = 116; do { c.font = `800 ${s}px "Inter Tight Variable","Inter Tight",system-ui,sans-serif`; s -= 4; } while (c.measureText(sign).width > 930); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(sign, 512, 100); })) })); board.position.set(0, topY + 6.6, back + 14); g.add(board);
  const flags = new T.InstancedMesh(new T.PlaneGeometry(2.1, 1.15, 8, 1).translate(1.05, 0, 0), new T.MeshLambertMaterial({ side: T.DoubleSide }), 9), o = new T.Object3D(); (flags.material as T.MeshLambertMaterial).onBeforeCompile = (s) => { s.uniforms.uT = live.t; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=position;transformed.z+=sin(position.x*3.-uT*6.+instanceMatrix[3].x)*.2*position.x;transformed.y+=sin(position.x*2.-uT*5.)*.07*position.x;'); };
  const poles: T.BufferGeometry[] = []; for (let i = 0; i < 9; i++) { const x = -W / 2 + (i * W) / 8; if (Math.abs(x) < 9) { o.scale.setScalar(0); } else o.scale.setScalar(1); o.position.set(x, topY + 9.4, back + 8); o.updateMatrix(); flags.setMatrixAt(i, o.matrix); flags.setColorAt(i, new T.Color(HORSES[i % 8].colour)); if (Math.abs(x) >= 9) poles.push(new T.CylinderGeometry(0.05, 0.06, 5, 6).translate(x, topY + 7.6, back + 8)); } g.add(flags); add(mergeGeometries(poles)!, mat('#EDE9DF'));
  g.add(crowd(seats, live, 0.92)); return g;
}
/* Trees made of sprays of real leaves around a dark heart, lit as one rounded crown. */
function trees(spots: [number, number, number][], leaves: T.Texture) {
  const g = new T.Group(), KINDS = 3, bark = new T.CylinderGeometry(0.16, 0.36, 4.6, 7).translate(0, 2.2, 0);
  for (let kind = 0; kind < KINDS; kind++) {
    const lumps: [number, number, number, number][] = [[0, 5.2, 0, 2.5], [1.5, 6.3, 0.6, 1.9], [-1.4, 6.1, -0.6, 1.9], [0.2, 7.6, -0.2, 1.7], [-0.6, 5, 1.5, 1.5], [0.8, 4.7, -1.5, 1.5]].map(([x, y, z, r], i) => [x + (hash(i + kind * 9) - 0.5) * 1.2, y + (hash(i + kind * 9 + 3) - 0.5), z + (hash(i + kind * 9 + 5) - 0.5) * 1.2, r * (0.85 + hash(i + kind * 7) * 0.3)]);
    const p: number[] = [], nn: number[] = [], uv: number[] = [], col: number[] = [], ix: number[] = [], N = 230, q = new T.Quaternion(), a = V(), b = V();
    for (let i = 0; i < N; i++) {
      const [x, y, z, r] = lumps[i % lumps.length], th = hash(i * 1.7 + kind) * 6.283, up = 1 - 1.75 * hash(i * 2.9 + kind), d = V(Math.cos(th) * Math.sqrt(1 - Math.min(1, up * up)), up, Math.sin(th) * Math.sqrt(1 - Math.min(1, up * up))).normalize(), c = V(x, y, z).addScaledVector(d, r * (0.78 + 0.34 * hash(i + 3))), size = 0.62 + hash(i + 11) * 0.5;
      q.setFromUnitVectors(V(0, 0, 1), d).multiply(new T.Quaternion().setFromEuler(new T.Euler((hash(i + 2) - 0.5) * 1.5, (hash(i + 4) - 0.5) * 1.5, hash(i + 6) * 6.283))); const t = kind === 1 ? 1 : i % 3 === 0 ? 1 : 0, away = c.clone().sub(V(0, 5.4, 0)).normalize(), k0 = p.length / 3, shade = (0.75 + 0.75 * clamp((c.y - 3.4) / 4.6)) * (0.8 + 0.4 * hash(i + 17));
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { a.set(sx * size, sy * size, 0).applyQuaternion(q).add(c); b.copy(a).sub(V(0, 5, 0)).normalize().lerp(away, 0.4).normalize(); p.push(a.x, a.y, a.z); nn.push(b.x, b.y, b.z); uv.push((t + 0.5 + sx * 0.49) / 3, 0.5 + sy * 0.49); col.push(shade, shade, shade); } ix.push(k0, k0 + 1, k0 + 2, k0, k0 + 2, k0 + 3);
    }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(p, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(nn, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setAttribute('color', new T.Float32BufferAttribute(col, 3)); geo.setIndex(ix);
    const heart = mergeGeometries(lumps.map(([x, y, z, r]) => new T.IcosahedronGeometry(r * 0.86, 1).translate(x, y, z)))!, mine = spots.filter((_, i) => i % KINDS === kind);
    // both sides of a leaf are lit as the outside of the crown is, or the backs would show as dark cards
    const leafy = new T.MeshLambertMaterial({ map: leaves, alphaTest: 0.4, side: T.DoubleSide, vertexColors: true }); leafy.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'); };
    const tops = new T.InstancedMesh(geo, leafy, mine.length), hearts = new T.InstancedMesh(heart, new T.MeshLambertMaterial({ color: '#46592B' }), mine.length), trunks = new T.InstancedMesh(bark, mat('#4A3A2C'), mine.length), o = new T.Object3D(), c = new T.Color();
    mine.forEach(([x, z, s], i) => { o.position.set(x, -0.05, z); o.rotation.y = hash(i + kind * 50) * 7; o.scale.set(s * (0.9 + hash(i + 3) * 0.35), s * (0.9 + hash(i + 8) * 0.45), s * (0.9 + hash(i + 6) * 0.3)); o.updateMatrix(); for (const m of [tops, hearts, trunks]) m.setMatrixAt(i, o.matrix); tops.setColorAt(i, c.set(['#CFC9A4', '#AFB895', '#DACB9A', '#9FAC8A', '#DCC48E'][Math.floor(hash(i + kind * 31) * 5)])); }); g.add(tops, hearts, trunks);
  }
  return g;
}
function countryside() {
  const g = new T.Group();
  // two rings of hills, bluer with distance
  for (const [rad, high, col, seed] of [[430, 34, '#7E9A5E', 1], [640, 74, '#7F97A0', 5]] as const) { const p: number[] = [], ix: number[] = [], n = 160; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, y = high * (0.45 + 0.3 * Math.sin(a * 3 + seed) + 0.2 * Math.sin(a * 7 + seed * 2) + 0.08 * Math.sin(a * 17)); for (const [r, h] of [[rad - 130, -1], [rad - 40, y * 0.6], [rad, y]]) p.push(-150 + Math.cos(a) * r, h, 70 + Math.sin(a) * r); if (i < n) for (let k = 0; k < 2; k++) { const b = i * 3 + k; ix.push(b, b + 1, b + 3, b + 1, b + 4, b + 3); } } const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(p, 3)); geo.setIndex(ix); geo.computeVertexNormals(); g.add(new T.Mesh(geo, new T.MeshLambertMaterial({ color: col, side: T.DoubleSide }))); }
  // a village with its church, beyond the back straight
  const walls: T.BufferGeometry[] = [], roofs: T.BufferGeometry[] = [], glass: T.BufferGeometry[] = [];
  const house = (x: number, z: number, turn: number, w: number, h: number) => { const put = (b: T.BufferGeometry) => b.rotateY(turn).translate(x, 0, z); walls.push(put(box(w, h, 7, 0, h / 2, 0)), put(box(0.9, 2.4, 0.9, w * 0.3, h + 2.6, 0))); roofs.push(put(new T.CylinderGeometry(0.01, 5, 3.4, 4, 1).rotateY(Math.PI / 4).scale(w / 6.2, 1, 1.15).translate(0, h + 1.7, 0))); for (const s of [-1, 1]) for (const q of [-0.28, 0.28]) glass.push(put(box(1.1, 1.3, 0.1, q * w, h * 0.55, s * 3.52))); };
  for (let i = 0; i < 44; i++) house(-420 + i * 11 + hash(i) * 4, 268 + hash(i + 9) * 46, hash(i + 2) * 0.5 - 0.25, 8 + hash(i + 4) * 4, 5 + hash(i + 6) * 2.5); for (let i = 0; i < 16; i++) house(-372 - hash(i) * 40, 10 + i * 11, 1.4 + hash(i) * 0.4, 9, 5.5);
  walls.push(box(8, 20, 8, -205, 10, 262), box(22, 9, 9, -190, 4.5, 262)); roofs.push(new T.ConeGeometry(5.6, 16, 4).rotateY(Math.PI / 4).translate(-205, 28, 262), new T.CylinderGeometry(0.01, 7, 6, 4).rotateY(Math.PI / 4).scale(2.3, 1, 1).translate(-190, 12, 262));
  for (const [l, c] of [[walls, '#CDB79A'], [roofs, '#8A5444'], [glass, '#39424E']] as const) g.add(new T.Mesh(mergeGeometries(l.map((x) => x.toNonIndexed()))!, new T.MeshLambertMaterial({ color: c })));
  return g;
}
function marquees(accent: string) {
  const g = new T.Group(), a: T.BufferGeometry[] = [], b: T.BufferGeometry[] = [], c: T.BufferGeometry[] = [];
  const tent = (u: number, out: number, s: number, odd: boolean) => { const q = place(u, out).p; a.push(box(9 * s, 3 * s, 7 * s, q.x, 1.5 * s, q.z)); (odd ? b : c).push(new T.CylinderGeometry(0.15, 6.6 * s, 3.4 * s, 4).rotateY(Math.PI / 4).scale(1, 1, 0.8).translate(q.x, 4.6 * s, q.z)); };
  for (let i = 0; i < 9; i++) tent(-640 + i * 17, 27 + hash(i) * 5, 0.8 + hash(i + 3) * 0.35, i % 2 === 0); for (let i = 0; i < 6; i++) tent(-HOME + 8 + i * 15, 27 + hash(i + 20) * 4, 0.9, i % 2 === 1);
  for (const [l, col] of [[a, '#FBF6EA'], [b, accent], [c, '#FFFDF6']] as const) { const m = new T.Mesh(mergeGeometries(l)!, mat(col, { roughness: 0.65 })); m.castShadow = true; m.receiveShadow = true; g.add(m); } return g;
}
function stalls(start: number, accent: string) {
  const g = new T.Group(), frame: T.BufferGeometry[] = [], pads: T.BufferGeometry[] = [], top: T.BufferGeometry[] = [], gates: T.Group[] = [], q = place(start, 0); const lo = lane(7) - 0.71;
  for (let i = 0; i <= 8; i++) { const z = lo + i * 1.42; frame.push(box(0.1, 3, 0.09, 0.25, 1.5, -z), box(0.1, 3, 0.09, -3, 1.5, -z), box(3.2, 0.09, 0.07, -1.4, 2.9, -z)); pads.push(box(3, 1.05, 0.12, -1.4, 1.25, -z)); }
  top.push(box(0.5, 0.62, 8 * 1.42 + 0.3, 0.2, 3.2, -(lo + 4 * 1.42)), box(0.3, 0.3, 8 * 1.42 + 0.3, -3, 3.05, -(lo + 4 * 1.42)));
  for (const [l, c] of [[frame, '#E9E6DE'], [pads, '#2C5C46'], [top, accent]] as const) { const m = new T.Mesh(mergeGeometries(l)!, mat(c, { roughness: 0.5 })); m.castShadow = true; m.receiveShadow = true; g.add(m); }
  const bar = mergeGeometries([box(0.05, 0.06, 0.64, 0, 1.9, 0.33), box(0.05, 0.06, 0.64, 0, 0.75, 0.33), ...[0.08, 0.24, 0.4, 0.56].map((z) => box(0.045, 1.2, 0.045, 0, 1.33, z))])!, gm = mat('#F5F2EA', { roughness: 0.4 });
  for (let i = 0; i < 8; i++) for (const s of [1, -1]) { const d = new T.Group(), m = new T.Mesh(bar, gm); m.scale.z = s; m.castShadow = true; d.add(m); d.position.set(0.32, 0, -(lo + (i + (s > 0 ? 1 : 0)) * 1.42)); d.userData.s = s; g.add(d); gates.push(d); }
  for (let i = 0; i < 8; i++) { const h = HORSES[7 - i], m = new T.Mesh(new T.PlaneGeometry(0.52, 0.52), new T.MeshStandardMaterial({ map: tex(canvas(64, 64, (c) => { c.fillStyle = h.colour; c.fillRect(0, 0, 64, 64); c.fillStyle = h.on; c.font = '800 50px "Inter Tight Variable","Inter Tight",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(8 - i), 32, 35); })) })); m.rotation.y = Math.PI / 2; m.position.set(0.47, 3.2, -(lo + (i + 0.5) * 1.42)); g.add(m); }
  g.position.copy(q.p); g.rotation.y = q.turn; return { g, open: (k: number) => gates.forEach((d) => { d.rotation.y = d.userData.s * 1.75 * k; }) };
}

/* ------------------------------------------------------------------ the stage */
export type Stage3D = { race(r: Race, clock: number): void; winner(k: number, t: number): void; portraits(w: number, h: number): string[]; resize(w: number, h: number, dpr: number): void; simpler(step: number): void; warm(r: Race, winner: number, clock?: number): number; angle(r: Race, clock: number): number; forced: boolean; dispose(): void };
export async function makeStage(el: HTMLCanvasElement, accent: string, sign: string): Promise<Stage3D> {
  // No graphics card worth the name means no 3D: the caller falls back to the flat drawing, which runs on anything.
  let force = false; try { force = localStorage.getItem('yu-race-3d') === 'on'; } catch { /* storage is off */ }
  const gl = new T.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !force }); const model = await loadModel(horseUrl, riderUrl, { faces: facesUrl, silk: silkUrl, coat: coatUrl, bumps: bumpsUrl, hair: hairUrl, tack: tackUrl });
  const [people, leaves, turf, turfBumps, field] = await Promise.all([picture(crowdUrl), picture(leavesUrl), picture(turfUrl), picture(turfBumpsUrl, false), picture(fieldUrl)]);
  gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.0; gl.shadowMap.enabled = true; 
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1.78, 0.3, 2600), live: Live = { t: { value: 0 }, joy: { value: 0.1 }, people }; scene.fog = new T.Fog('#CFD3CC', 130, 1050);
  const dome = sky(); scene.add(dome); const pm = new T.PMREMGenerator(gl), only = new T.Scene(); only.add(sky()); const env = pm.fromScene(only, 0.03, 1, 3000).texture; scene.environment = env; scene.environmentIntensity = 0.62;
  const sun = new T.DirectionalLight('#FFE3B8', 3.3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 140 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; scene.add(sun, sun.target, new T.HemisphereLight('#CFE3F5', '#6C8A45', 0.85));

  // the ground, the mown track and its rails. The course is longer than any race, so the stalls move and the line stays put.
  const ground = new T.MeshStandardMaterial({ map: field, color: new T.Color(1.05, 1.22, 0.92), roughness: 1, envMapIntensity: 0.5 }); field.repeat.set(260, 260); ground.onBeforeCompile = (s) => unrepeat(s, '.43'); ground.customProgramCacheKey = () => 'field';
  const land = new T.Mesh(new T.CircleGeometry(900, 48).rotateX(-Math.PI / 2), ground); land.position.set(-150, -0.04, 70); land.receiveShadow = true; scene.add(land);
  const START = -720, END = 90, grass = new T.MeshStandardMaterial({ map: turf, color: new T.Color(1.02, 1.3, 0.9), normalMap: turfBumps, normalScale: new T.Vector2(0.9, 0.9), roughness: 0.92, envMapIntensity: 0.6 }); turf.repeat.set(1 / 3.2, 1 / 3.2); turfBumps.repeat.set(1 / 3.2, 1 / 3.2);
  // mown in stripes, and worn along the rail where the field runs
  grass.onBeforeCompile = (s) => { unrepeat(s, '.61'); s.vertexShader = 'varying vec2 vC;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvC=uv;'); s.fragmentShader = 'varying vec2 vC;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat st=smoothstep(-.12,.12,sin(vC.x*3.14159/7.));diffuseColor.rgb*=mix(vec3(.86,.88,.84),vec3(1.13,1.12,1.1),st);float wear=smoothstep(.5,3.,vC.y)*(1.-smoothstep(5.,12.,vC.y))*smoothstep(.1,.32,texture2D(map,vec2(vC.x*.018,vC.y*.11)).g);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.22,1.02,.8),wear*.55);'); }; grass.customProgramCacheKey = () => 'track';
  const track = new T.Mesh(ribbon(START, END, -1.5, WIDE + 1.5, 0), grass); track.receiveShadow = true; scene.add(track, rails(START, END));
  // Long grass at the foot of the rails.
  const tuft = (h: number, w: number, blades: number) => mergeGeometries(Array.from({ length: blades }, (_, i) => new T.PlaneGeometry(w, h).translate(0, h * 0.46, 0).rotateY((i * Math.PI) / blades + 0.3)))!, lit = '#include <beginnormal_vertex>\nobjectNormal=vec3(0.,1.,0.);';
  { const uvs = tuft(0.42, 0.5, 2), at = uvs.attributes.uv; for (let i = 0; i < at.count; i++) at.setX(i, (2 + at.getX(i) * 0.96 + 0.02) / 3); const n = 12000, m = new T.InstancedMesh(uvs, new T.MeshLambertMaterial({ map: leaves, alphaTest: 0.4, side: T.DoubleSide }), n), o = new T.Object3D(), col = new T.Color(); (m.material as T.Material).onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', lit); };
    for (let i = 0; i < n; i++) { const inner = i % 3 !== 0, q = place(START + hash(i) * (END - START), inner ? -1.5 + hash(i + 0.4) * 1.6 : WIDE + hash(i + 0.4) * 1.4); o.position.copy(q.p); o.rotation.y = hash(i + 0.7) * 7; const k = 0.28 + hash(i + 0.2) ** 2 * 0.62; o.scale.set(k, k * (0.6 + hash(i + 0.9) * 0.6), k); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, col.set(['#FFFAD0', '#FFFFF0', '#F0F5C8'][i % 3])); } m.receiveShadow = true; scene.add(m); }
  // the finish: a chequered strip, posts and an arch of the pub's colour
  { const chk = tex(canvas(32, 256, (c) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 2; x++) { c.fillStyle = (x + y) % 2 ? '#111' : '#fff'; c.fillRect(x * 16, y * 16, 16, 16); } })), line = new T.Mesh(new T.PlaneGeometry(1.1, WIDE).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: chk, roughness: 0.9 })); line.position.set(0.55, 0.015, -WIDE / 2); line.receiveShadow = true; scene.add(line);
    for (const z of [-WIDE - 0.9]) { const post = new T.Mesh(new T.CylinderGeometry(0.13, 0.13, 6.4, 12).translate(0, 3.2, 0), new T.MeshStandardMaterial({ roughness: 0.4, map: tex(canvas(8, 128, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#FFFDF6' : '#D8321F'; c.fillRect(0, i * 16, 8, 16); } })) })); post.position.set(0, 0, z); post.castShadow = true; const disc = new T.Mesh(new T.CylinderGeometry(0.95, 0.95, 0.12, 32).rotateX(Math.PI / 2), [mat('#D8321F'), new T.MeshStandardMaterial({ map: tex(canvas(128, 128, (c) => { for (const [r, col] of [[64, '#D8321F'], [44, '#FFFDF6'], [24, '#D8321F']] as const) { c.fillStyle = col; c.beginPath(); c.arc(64, 64, r, 0, 7); c.fill(); } })) }), mat('#D8321F')]); disc.position.set(0, 7.1, z); disc.castShadow = true; scene.add(post, disc); } }
  for (let k = 1; k <= 5; k++) { const q = place(-k * 100, WIDE + 1.1), h = new T.Mesh(new T.CylinderGeometry(0.75, 0.75, 0.1, 28).rotateX(Math.PI / 2), [mat('#FFFDF6'), new T.MeshStandardMaterial({ map: tex(canvas(128, 128, (c) => { c.fillStyle = '#FFFDF6'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#D8321F'; c.font = '800 92px "Inter Tight Variable","Inter Tight",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.translate(64, 64); c.rotate(-Math.PI / 2); c.fillText(String(k), 0, 6); })) }), mat('#FFFDF6')]); h.position.copy(q.p).setY(4.2); h.rotation.y = q.turn; const p = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, 3.6, 8).translate(0, 1.8, 0), mat('#FFFDF6')); p.position.copy(q.p); scene.add(h, p); }
  for (const x of [-101, -24, 53]) { const s = stand(accent, x === -24 ? sign : 'Yer Up', live); s.position.set(x, 0, -WIDE - 13); scene.add(s); }
  // people at the rail
  { const at: [number, number, number, number][] = []; for (let i = 0; i < 620; i++) { const u = -150 + hash(i) * 235, q = place(u, WIDE + 1.6 + hash(i + 0.3) * 6); at.push([q.p.x, 0, q.p.z, (hash(i + 0.6) - 0.5) * 0.8]); } for (let i = 0; i < 260; i++) { const q = place(-650 + hash(i + 900) * 150, WIDE + 1.8 + hash(i + 901) * 5); at.push([q.p.x, 0, q.p.z, Math.PI + (hash(i) - 0.5) * 0.8]); } scene.add(crowd(at, live, 1.25)); }
  { const t: [number, number, number][] = []; for (let i = 0; i < 210; i++) { const u = START + hash(i + 40) * (HOME * 2 + BEND + 40), q = place(u, WIDE + 34 + hash(i + 41) * 70).p; if (q.x > -165 && q.z < 0) continue; t.push([q.x, q.z, 0.8 + hash(i) * 0.7]); } for (let i = 0; i < 70; i++) t.push([-190 + i * 5.5 + hash(i) * 3, -WIDE - 40 - hash(i + 3) * 24, 1.2 + hash(i) * 0.6]); for (let i = 0; i < 16; i++) t.push([-255 + hash(i + 70) * 150, 48 + hash(i + 71) * 62, 0.7 + hash(i) * 0.5]); scene.add(trees(t, leaves)); }
  scene.add(countryside(), marquees(accent));

  const runners = HORSES.map((_, k) => new Runner(model, k)); for (const r of runners) scene.add(r.root, r.tag);
  let gate: ReturnType<typeof stalls> | null = null, gateFor = NaN;
  // turf and dust thrown up behind the hoofs
  const N = 420, bits = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), mat('#4B3A20', { roughness: 1 }), N), P = Array.from({ length: N }, () => ({ p: V(0, -9, 0), v: V(), life: 0, s: 0 })), M = new T.Object3D(); bits.frustumCulled = false; bits.castShadow = true; scene.add(bits); let nextBit = 0;
  const puffTex = canvas(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }), puffs = Array.from({ length: 70 }, () => { const s = new T.Sprite(new T.SpriteMaterial({ map: tex(puffTex), color: '#CDBE95', transparent: true, depthWrite: false, opacity: 0 })); scene.add(s); return { s, life: 0 }; }); let nextPuff = 0;
  const CN = 420, paper = new T.InstancedMesh(new T.PlaneGeometry(0.16, 0.1), new T.MeshBasicMaterial({ side: T.DoubleSide, toneMapped: false }), CN); for (let i = 0; i < CN; i++) paper.setColorAt(i, new T.Color(['#FFD23F', '#FF7A5C', '#FFFDF6', '#2456C7', '#12894E', '#F48FC0'][i % 6])); paper.frustumCulled = false; paper.visible = false; scene.add(paper);

  /* The last pass: what the camera sweeps past blurs as it does on television while the horses stay sharp, bright spots glow a little, and the edges fall off. */
  const shot = new T.WebGLRenderTarget(16, 9, { type: T.HalfFloatType, samples: 4, depthTexture: new T.DepthTexture(16, 9) }), was = new T.Matrix4(), now4 = new T.Matrix4(); let fancy = gl.extensions.has('EXT_color_buffer_float') || gl.extensions.has('EXT_color_buffer_half_float'), still = true;
  const pass = new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tC: { value: shot.texture }, tD: { value: shot.depthTexture }, back: { value: new T.Matrix4() }, was: { value: was }, sharp: { value: Array.from({ length: 8 }, () => V()) }, open: { value: 0 }, px: { value: new T.Vector2() } },
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `varying vec2 u;uniform sampler2D tC,tD;uniform mat4 back,was;uniform vec3 sharp[8];uniform float open;uniform vec2 px;
      float rnd(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      vec4 there(vec2 q){vec4 w=back*vec4(vec3(q,texture2D(tD,q).x)*2.-1.,1.);return w/w.w;}
      float keep(vec4 w){float k=1.;if(w.y>.03)for(int i=0;i<8;i++){vec3 d=(w.xyz-sharp[i])/1.9;k=min(k,smoothstep(.8,1.,dot(d,d)));}return k;}
      void main(){vec4 w=there(u),p=was*w;vec2 v=(u-(p.xy/p.w*.5+.5))*open;float k=keep(w),l=length(v);v*=min(1.,.045/max(l,1e-5))*k;vec3 c=texture2D(tC,u).rgb;
        if(l*k>.0006){float n=1.,j=rnd(gl_FragCoord.xy)-.5;for(int i=0;i<10;i++){vec2 q=u+v*((float(i)+.5+j)/10.-.5);float a=keep(there(q));a=a*a;c+=texture2D(tC,q).rgb*a;n+=a;}c/=n;}
        vec3 g=vec3(0.);for(int i=0;i<8;i++){float a=float(i)*.785;g+=max(texture2D(tC,u+vec2(cos(a),sin(a))*px*(i%2==0?9.:20.)).rgb-1.1,0.);}c+=min(g/8.,vec3(2.))*.3;
        vec2 e=u-.5;c*=1.-dot(e,e)*.42;gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        gl_FragColor.rgb=mix(gl_FragColor.rgb,gl_FragColor.rgb*gl_FragColor.rgb*(3.-2.*gl_FragColor.rgb),.12);float gr=dot(gl_FragColor.rgb,vec3(.3,.59,.11));gl_FragColor.rgb=mix(vec3(gr),gl_FragColor.rgb,1.04);
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(rnd(gl_FragCoord.xy+open)-.5)*.018;}` });
  const screen = new T.Scene(), flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), sheet = new T.Mesh(new T.PlaneGeometry(2, 2), pass); sheet.frustumCulled = false; screen.add(sheet); for (const r of runners) r.tag.layers.set(1);
  function film(shutter: number) {
    if (!fancy) { cam.layers.enable(1); gl.render(scene, cam); return; }
    cam.layers.disable(1); cam.updateMatrixWorld(); now4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (still) was.copy(now4); pass.uniforms.back.value.copy(now4).invert(); pass.uniforms.open.value = shutter; runners.forEach((r, i) => pass.uniforms.sharp.value[i].copy(r.root.position).setY(1.45));
    gl.setRenderTarget(shot); gl.render(scene, cam); gl.setRenderTarget(null); gl.render(screen, flat); const bg = scene.background; gl.autoClear = false; gl.shadowMap.autoUpdate = false; cam.layers.set(1); gl.render(scene, cam); cam.layers.set(0); gl.autoClear = true; gl.shadowMap.autoUpdate = true; scene.background = bg; was.copy(now4); still = false;
  }
  let W = 16, H = 9, last = 0, steps: number[] = []; const look = V(), wide = () => W / H > 1.1;
  const view = (from: T.Vector3, to: T.Vector3, fov: number, shake: number, t: number, lift = true) => { cam.position.copy(from).setY(from.y + (wide() || !lift ? 0 : from.distanceTo(to) * 0.42)).add(V(Math.sin(t * 1.7) * shake, Math.sin(t * 2.3) * shake, Math.sin(t * 1.3) * shake)); look.copy(to); cam.lookAt(look); cam.fov = wide() ? fov : 2 * Math.atan(Math.tan((fov * Math.PI) / 360) * (W / H < 0.8 ? 1.72 : 1.35)) * 180 / Math.PI; cam.aspect = W / H; cam.updateProjectionMatrix(); };
  // The shadows move with the field in whole dots of the shadow picture. Moving smoothly, their edges would crawl.
  const across = V(0, 1, 0).cross(SUN).normalize(), along = V().crossVectors(SUN, across), DOT = 52 / 2048;
  const light = (p: T.Vector3) => { const x = p.dot(across), y = p.dot(along); sun.target.position.copy(p).addScaledVector(across, Math.round(x / DOT) * DOT - x).addScaledVector(along, Math.round(y / DOT) * DOT - y); sun.position.copy(sun.target.position).addScaledVector(SUN, 70); };

  /* The director. Which camera is on air depends only on the clock, so every screen cuts at the same moment. */
  function direct(race: Race, clock: number, r: number) {
    const D = race.distance * LENGTH, m = race.camera(r) * LENGTH - 1 - D, k = clock / race.ms, t = clock / 1000, P3 = (du: number, out: number, y: number) => place(m + du, out, y).p, ends = race.ms - 2700;
    if (clock < -2700) { const q = smooth(-5200, -2600, clock); return view(P3(mix(8.5, 6.5, q), mix(1.5, WIDE - 3, q), mix(2.1, 1.7, q)), P3(-1.5, mix(4, 7.5, q), 1.6), 40, 0.015, t); }
    if (clock < 1500) return view(P3(11 + clock / 400, -4, 3.1), P3(0.5, 6, 1.3), 34, 0.02, t);
    if (clock < ends) {
      if (k < 0.17) return view(P3(2.2, -15, 4.4), P3(0.4, 6.5, 1.2), 25, 0.03, t);
      if (k < 0.29) return view(P3(15.5, 0.6, 2.5), P3(0, 7, 1.5), 33, 0.05, t);
      if (k < 0.42) { const q = smooth(0.29, 0.42, k); return view(P3(mix(-11, 8, q), -13, mix(2.8, 4.2, q)), P3(0.5, 7, 1.2), 31, 0.04, t); }
      if (k < 0.55) { const q = smooth(0.42, 0.55, k); return view(P3(mix(-22, -10, q), mix(WIDE + 9, -9, q), mix(15, 10, q)), P3(4, 7, 0), 36, 0.03, t); }
      if (k < 0.605) return view(P3(18, 7.4, 2.3), P3(0, 7.4, 1.5), 27, 0.05, t);
      if (k < 0.685) { // close enough to see the faces: riding alongside whoever is in front, moving over gently when that changes
        let sum = 0, du = 0, out = 0; for (let h = 0; h < 8; h++) { const x = race.at(h, r) * LENGTH, w = Math.exp(3.2 * (x - race.lead(r) * LENGTH)); sum += w; du += w * x; out += w * lane(h); } du = du / sum - D - NOSE; out /= sum; const near = (a: number, o: number, y: number) => place(du + a, o, y).p;
        return view(near(5.2, out - 8.6, 2.1), near(0.35, out, 1.62), 19, 0.03, t); }
      if (k < 0.78) return view(P3(3, -14.5, 3.4), P3(0.5, 6.5, 1.35), 26, 0.04, t);
      return view(P3(mix(6, 1.5, smooth(0.78, 0.92, k)), -16, 4.2), P3(0.5, 6.5, 1.3), 25, 0.04, t);
    }
    // the finish: the camera waits on the line, a little behind it, as they come to it in slow motion
    const q = smooth(ends, race.ms + 600, clock); return view(V(mix(5.5, 1.5, q), mix(3.6, 2.7, q), mix(11.5, 9.2, q)), V(mix(-5.5, -0.8, q), 1.35, -6.2), mix(37, 40, q), 0.01, t);
  }
  // which camera is on: when it changes there is nothing to blur from
  let angle = -1; const cutAt = (rc: Race, clock: number) => { const k = clock / rc.ms, ends = rc.ms - 2700; return clock < -2700 ? 0 : clock < 1500 ? 1 : clock >= ends ? 10 : 2 + [0.17, 0.29, 0.42, 0.55, 0.605, 0.685, 0.78].filter((x) => k >= x).length; };
  const tagSize = (g: T.Sprite, y: number) => { const d = cam.position.distanceTo(g.position), s = d * Math.tan((cam.fov * Math.PI) / 360) * 2 * (wide() ? 0.05 : 0.036); g.scale.set(s, s, 1); g.position.y = y + s * 0.62; };

  function race(rc: Race, clock: number) {
    const r = rc.toRace(clock), D = rc.distance * LENGTH, now = clock / 1000, jump = Math.abs(clock - last) > 400, dt = jump ? 0 : Math.max(0, r - rc.toRace(last)); last = clock; paper.visible = false; cam.clearViewOffset();
    if (gateFor !== D) { gateFor = D; if (gate) scene.remove(gate.g); gate = stalls(-D, accent); scene.add(gate.g); steps = []; } gate!.g.visible = r < 14; gate!.open(smooth(-60, 260, clock));
    live.t.value = now + 20; (dome.material as T.ShaderMaterial).uniforms.t.value = now; live.joy.value = clock < 0 ? 0.12 : 0.15 + 0.75 * smooth(0.6, 1, clock / rc.ms); direct(rc, clock, r);
    const go = smooth(0, 1.3, r), drive = 0.6 + 0.9 * smooth(0.7, 1, clock / rc.ms); let mid = V();
    runners.forEach((R3, k) => {
      const run = rc.at(k, r) * LENGTH, u = run - D, q = place(u - NOSE, lane(k)), bend = smooth(0, 0.3, q.turn) * (1 - smooth(Math.PI - 0.3, Math.PI, q.turn)); R3.root.visible = R3.tag.visible = true; R3.root.position.copy(q.p); R3.root.rotation.set(0, q.turn + Math.PI / 2, 0); R3.root.rotateZ(0.07 * bend * go); R3.pose(run, go, now + 9, drive, 0, true); mid.add(q.p);
      R3.tag.position.copy(place(u - NOSE + 0.5, lane(k), 0).p); tagSize(R3.tag, 2.72); (R3.tag.material as T.SpriteMaterial).opacity = smooth(-2600, -1500, clock);
      const step = Math.floor(run / 1.05); if (dt > 0 && go > 0.5 && steps[k] !== undefined && step !== steps[k]) { const back = place(u - NOSE - 0.8, lane(k) + (Math.random() - 0.5) * 0.4, 0.08), dir = place(u - NOSE + 0.2, lane(k)).p.sub(back.p).setY(0).normalize(); for (let i = 0; i < 3; i++) { const b = P[nextBit++ % N]; b.p.copy(back.p); b.v.copy(dir).multiplyScalar(3 + Math.random() * 5).add(V((Math.random() - 0.5) * 2, 2 + Math.random() * 3.4, (Math.random() - 0.5) * 2)); b.life = 1; b.s = 0.025 + Math.random() * 0.05; } if (step % 2 === 0) { const f = puffs[nextPuff++ % puffs.length]; f.life = 1; f.s.position.copy(back.p).setY(0.25); } } steps[k] = step;
    });
    for (let i = 0; i < N; i++) { const b = P[i]; if (b.life > 0) { b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt); b.life -= dt * 1.1; if (b.p.y < 0) b.life = 0; } M.position.copy(b.p); M.rotation.set(i, b.life * 9, 0); M.scale.setScalar(b.life > 0 ? b.s : 0); M.updateMatrix(); bits.setMatrixAt(i, M.matrix); } bits.instanceMatrix.needsUpdate = true;
    for (const f of puffs) { f.life = Math.max(0, f.life - dt * 1.5); f.s.visible = f.life > 0; f.s.material.opacity = f.life * 0.2; f.s.scale.setScalar(0.7 + (1 - f.life) * 1.9); }
    light(mid.divideScalar(8)); const cut = cutAt(rc, clock); if (jump || cut !== angle) still = true; angle = cut; film(dt > 0 ? clamp(0.013 / Math.max(0.004, dt), 0, 3) : 0);
  }
  /* In front of the stand with the winner. The horse is kept clear of the words. */
  function winner(k: number, t: number) {
    const spot = V(-24, 0, -8.5); live.t.value = t + 80; live.joy.value = 0.92; if (gate) gate.g.visible = false; bits.count = 0; for (const f of puffs) f.s.visible = false;
    runners.forEach((R3) => { const on = R3.k === k; R3.root.visible = on; R3.tag.visible = false; if (on) { R3.root.position.copy(spot); R3.root.rotation.set(0, Math.PI / 2 - 0.12, 0); R3.pose(0, 0, t, 0, 1); } });
    const a = 0.62 + Math.sin(t * 0.16) * 0.42, d = wide() ? 7.6 : 9.4; view(V(spot.x + Math.sin(a) * d, 1.35 + 0.3 * Math.sin(t * 0.2), spot.z + Math.cos(a) * d), V(spot.x + 0.35, 1.62, spot.z), wide() ? 30 : 27, 0.008, t, false); if (wide()) cam.setViewOffset(W, H, -W * 0.2, 0, W, H); else cam.setViewOffset(W, H, 0, -H * 0.2, W, H);
    paper.visible = true; for (let i = 0; i < CN; i++) { const fall = 0.9 + hash(i) * 0.8, y = 8.5 - ((t * fall + hash(i + 50) * 9) % 9), on = t * fall + hash(i + 50) * 9 > 5 * hash(i + 4); M.position.set(spot.x + (hash(i + 9) - 0.5) * 17 + Math.sin(t + i) * 0.3, y, spot.z + (hash(i + 19) - 0.5) * 12); M.rotation.set(t * (2 + hash(i) * 3) + i, t * 2 + i, i); M.scale.setScalar(on && M.position.distanceToSquared(cam.position) > 14 ? 1 : 0); M.updateMatrix(); paper.setMatrixAt(i, M.matrix); } paper.instanceMatrix.needsUpdate = true;
    light(spot); still = true; film(0); bits.count = N;
  }
  /* A studio picture of each runner for the cards. */
  function portraits(w: number, h: number) {
    const s = new T.Scene(), key = new T.DirectionalLight('#FFF0DA', 3), c = new T.PerspectiveCamera(20, w / h, 0.1, 60), out: string[] = [], size = gl.getSize(new T.Vector2()), pr = gl.getPixelRatio(); s.environment = env; s.environmentIntensity = 0.75; key.position.set(4, 6, 5); key.castShadow = true; Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 }); key.shadow.mapSize.set(1024, 1024); key.shadow.normalBias = 0.03; const floor = new T.Mesh(new T.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new T.ShadowMaterial({ opacity: 0.28 })); floor.receiveShadow = true; s.add(key, floor);
    gl.setPixelRatio(1); gl.setSize(w, h, false);
    for (const R3 of runners) { s.background = new T.Color(HORSES[R3.k].colour).lerp(new T.Color('#F1E9DA'), 0.62); s.add(R3.root); R3.root.visible = true; R3.root.position.set(0, 0, 0); R3.root.rotation.set(0, Math.PI / 2 - 0.5, 0); R3.pose(0, 0, 2, 0); c.position.set(0.2, 1.75, 9.2); c.lookAt(0.12, 1.34, 0); gl.render(s, c); out.push(el.toDataURL('image/jpeg', 0.88)); scene.add(R3.root); }
    gl.setPixelRatio(pr); gl.setSize(size.x, size.y, false); return out;
  }
  /* What a slower screen goes without. The moving blur goes first, as it costs the most and is missed the least. */
  function simpler(step: number) { if (step >= 1) fancy = false; sun.castShadow = step < 3; }
  /* Draws every camera angle once before the race, so nothing is being got ready while the horses are running, or one moment of it,
     and says how long that took. Reading a dot back makes the browser wait until the picture is really done. */
  const dot = new Uint8Array(4), ctx = gl.getContext();
  function warm(rc: Race, first: number, clock?: number) {
    const from = performance.now(); if (clock !== undefined) race(rc, clock); else { for (const k of [-0.09, 0.01, 0.1, 0.2, 0.35, 0.5, 0.58, 0.64, 0.7, 0.85, 0.99]) { race(rc, k * rc.ms); race(rc, k * rc.ms + 16); } winner(first, 1); }
    ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, dot); last = 0; angle = -1; return performance.now() - from;
  }
  return { race, winner, portraits, forced: force, resize: (w, h, dpr) => { W = w; H = h; gl.setPixelRatio(dpr); gl.setSize(w, h, false); shot.setSize(Math.round(w * dpr), Math.round(h * dpr)); pass.uniforms.px.value.set(1 / (w * dpr), 1 / (h * dpr)); still = true; }, simpler, warm, angle: cutAt, dispose: () => { scene.traverse((o: any) => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.dispose(); } }); shot.depthTexture?.dispose(); shot.dispose(); pass.dispose(); pm.dispose(); env.dispose(); gl.dispose(); } };
}
