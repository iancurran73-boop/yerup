// The racecourse in 3D: a right-handed turf course in sun, rain, snow or floodlight, whoever is running on it, and the cameras that follow the race round it.
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HORSES } from './horses';
import { clamp, smooth, type Race } from './model';
import { PHOTO_AT, PLAIN, type Kind, type Look, type Sky } from './rules';
import { loadModel, Runner, LENGTH, type Racer } from './horse3d';
import { loadGrannies } from './granny3d';
import { loadPigs } from './pig3d';
import { loadPanto } from './panto3d';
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
/* Each kind of weather: the light, the haze, how bright people look, and how the ground takes it. */
const AIR: Record<Sky, { sun: string; bright: number; up: string; down: string; fill: number; env: number; fog: string; near: number; far: number; people: string; land: [number, number, number]; turf: [number, number, number]; wet: number }> = {
  day: { sun: '#FFE3B8', bright: 3.3, up: '#CFE3F5', down: '#6C8A45', fill: 0.85, env: 0.62, fog: '#CFD3CC', near: 130, far: 1050, people: '#FFFFFF', land: [1.05, 1.22, 0.92], turf: [1.02, 1.3, 0.9], wet: 0.92 },
  night: { sun: '#E6EEFF', bright: 3.3, up: '#A9B8E0', down: '#4A5C3C', fill: 1.15, env: 1.5, fog: '#0B1226', near: 45, far: 430, people: '#8C93AE', land: [0.34, 0.42, 0.38], turf: [0.98, 1.28, 0.92], wet: 0.85 },
  rain: { sun: '#D5DEE6', bright: 1.25, up: '#C3CDD6', down: '#58683F', fill: 1.35, env: 0.7, fog: '#8D979D', near: 35, far: 430, people: '#A7B0B8', land: [0.74, 0.92, 0.7], turf: [0.7, 0.94, 0.64], wet: 0.55 },
  snow: { sun: '#FFF1E2', bright: 1.7, up: '#DCE6F2', down: '#C9D2DE', fill: 1.0, env: 0.6, fog: '#CFD7E0', near: 60, far: 560, people: '#E9EDF4', land: [1, 1, 1], turf: [1, 1, 1], wet: 0.95 },
};
/* Who is running: how high the number floats, where a face is, how big they look on the winner's screen, and how high they jump (in metres). */
const SHAPE: Record<Kind, { tag: number; face: number; back: number; mid: number; jump: number; tip: number; heart: number }> = {
  horses: { tag: 2.72, face: 1.62, back: 7.6, mid: 1.62, jump: 1.15, tip: 0.3, heart: 1.45 }, grannies: { tag: 2.5, face: 1.55, back: 6.8, mid: 1.2, jump: 0.95, tip: 0.24, heart: 1.1 },
  pigs: { tag: 1.45, face: 0.72, back: 5, mid: 0.72, jump: 0.72, tip: 0.38, heart: 0.8 }, panto: { tag: 2.75, face: 1.7, back: 7.4, mid: 1.45, jump: 0.72, tip: 0.24, heart: 1.3 } };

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
function sky(kind: Sky) {
  const NIGHT = 'vec3 c=mix(vec3(.055,.075,.15),vec3(.008,.014,.045),smoothstep(0.,.5,y));float s=max(dot(v,sun),0.);c+=vec3(.75,.85,1.)*(pow(s,40.)*.07+smoothstep(.99955,.99968,s)*1.5);vec3 g=floor(v*190.);float st=h(g.xy+g.z*17.3);c+=vec3(.9,.95,1.)*step(.9975,st)*(.35+.65*h(g.yz))*(.7+.3*sin(t*2.+st*900.))*smoothstep(.02,.2,v.y);vec2 p=v.xz/(v.y+.13)*1.1+vec2(t*.003,0.);float a=smoothstep(.5,.8,fb(p))*smoothstep(.015,.2,v.y);c=mix(c,vec3(.05,.06,.1),a*.8);';
  const DULL = `vec2 p=v.xz/(v.y+.16)*1.1+vec2(t*.008,t*.003);float q=fb(p),e=fb(p*1.9+3.);vec3 c=mix(${kind === 'snow' ? 'vec3(.80,.84,.89),vec3(.62,.69,.79)' : 'vec3(.50,.54,.57),vec3(.24,.28,.33)'},smoothstep(0.,.55,y));c*=.78+.42*q+.12*(e-.5);`;
  return new T.Mesh(new T.SphereGeometry(1400, 32, 20), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { sun: { value: SUN }, t: { value: 0 } },
    vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform vec3 sun;uniform float t;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
      void main(){vec3 v=normalize(d);float y=max(v.y,0.);${kind === 'night' ? NIGHT : kind !== 'day' ? DULL : `vec3 c=mix(vec3(.93,.80,.64),vec3(.50,.70,.88),smoothstep(0.,.2,y));c=mix(c,vec3(.16,.38,.72),smoothstep(.12,.75,y));
      float s=max(dot(v,sun),0.);c+=vec3(1.,.72,.4)*(pow(s,6.)*.18+pow(s,90.)*.6+smoothstep(.9994,.9998,s)*4.);
      vec2 p=v.xz/(v.y+.13)*1.25+vec2(t*.004,0.);float q=fb(p),e=fb(p+vec2(.13,.17));float a=smoothstep(.47,.76,q)*smoothstep(.015,.13,v.y);
      vec3 w=mix(vec3(.72,.70,.76),vec3(1.05,.99,.92),clamp(.55+(q-e)*3.2,0.,1.));c=mix(c,w,a*.92);`}
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));
}

/* ------------------------------------------------------------------ things round the course */
function rails(from: number, to: number, snow: boolean) {
  const g = new T.Group(), white = mat(snow ? '#C4362B' : '#F6F5F0', { roughness: 0.35 });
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
  spots.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.scale.setScalar(0.93 + hash(i + 5) * 0.14); o.updateMatrix(); g.setMatrixAt(i, o.matrix); const k = shade * (0.8 + hash(i * 3.1) * 0.4); g.setColorAt(i, c.setRGB(k * (0.95 + hash(i + 21) * 0.1), k, k * (0.93 + hash(i + 22) * 0.12)).multiply(live.tint)); }); g.computeBoundingSphere(); return g;
}
type Live = { t: { value: number }; joy: { value: number }; people: T.Texture; tint: T.Color };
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
function trees(spots: [number, number, number][], leaves: T.Texture, sky: Sky) {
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
    const leafy = new T.MeshLambertMaterial({ map: leaves, alphaTest: 0.4, side: T.DoubleSide, vertexColors: true }); leafy.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;' + (sky === 'snow' ? 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.9,.97),smoothstep(-.1,.75,dot(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz))*.9);' : '')); }; leafy.customProgramCacheKey = () => 'leafy' + sky;
    const tops = new T.InstancedMesh(geo, leafy, mine.length), hearts = new T.InstancedMesh(heart, new T.MeshLambertMaterial({ color: '#46592B' }), mine.length), trunks = new T.InstancedMesh(bark, mat('#4A3A2C'), mine.length), o = new T.Object3D(), c = new T.Color();
    mine.forEach(([x, z, s], i) => { o.position.set(x, -0.05, z); o.rotation.y = hash(i + kind * 50) * 7; o.scale.set(s * (0.9 + hash(i + 3) * 0.35), s * (0.9 + hash(i + 8) * 0.45), s * (0.9 + hash(i + 6) * 0.3)); o.updateMatrix(); for (const m of [tops, hearts, trunks]) m.setMatrixAt(i, o.matrix); tops.setColorAt(i, c.set(['#CFC9A4', '#AFB895', '#DACB9A', '#9FAC8A', '#DCC48E'][Math.floor(hash(i + kind * 31) * 5)])); }); g.add(tops, hearts, trunks);
  }
  return g;
}
function countryside(sky: Sky) {
  const g = new T.Group();
  // two rings of hills, bluer with distance
  for (const [rad, high, col, seed] of [[430, 34, '#7E9A5E', 1], [640, 74, '#7F97A0', 5]] as const) { const p: number[] = [], ix: number[] = [], n = 160; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, y = high * (0.45 + 0.3 * Math.sin(a * 3 + seed) + 0.2 * Math.sin(a * 7 + seed * 2) + 0.08 * Math.sin(a * 17)); for (const [r, h] of [[rad - 130, -1], [rad - 40, y * 0.6], [rad, y]]) p.push(-150 + Math.cos(a) * r, h, 70 + Math.sin(a) * r); if (i < n) for (let k = 0; k < 2; k++) { const b = i * 3 + k; ix.push(b, b + 1, b + 3, b + 1, b + 4, b + 3); } } const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(p, 3)); geo.setIndex(ix); geo.computeVertexNormals(); g.add(new T.Mesh(geo, new T.MeshLambertMaterial({ color: sky === 'snow' ? '#DDE4EC' : sky === 'night' ? '#141D30' : sky === 'rain' ? new T.Color(col).lerp(new T.Color('#7C878C'), 0.5) : col, side: T.DoubleSide }))); }
  // a village with its church, beyond the back straight
  const walls: T.BufferGeometry[] = [], roofs: T.BufferGeometry[] = [], glass: T.BufferGeometry[] = [];
  const house = (x: number, z: number, turn: number, w: number, h: number) => { const put = (b: T.BufferGeometry) => b.rotateY(turn).translate(x, 0, z); walls.push(put(box(w, h, 7, 0, h / 2, 0)), put(box(0.9, 2.4, 0.9, w * 0.3, h + 2.6, 0))); roofs.push(put(new T.CylinderGeometry(0.01, 5, 3.4, 4, 1).rotateY(Math.PI / 4).scale(w / 6.2, 1, 1.15).translate(0, h + 1.7, 0))); for (const s of [-1, 1]) for (const q of [-0.28, 0.28]) glass.push(put(box(1.1, 1.3, 0.1, q * w, h * 0.55, s * 3.52))); };
  for (let i = 0; i < 44; i++) house(-420 + i * 11 + hash(i) * 4, 268 + hash(i + 9) * 46, hash(i + 2) * 0.5 - 0.25, 8 + hash(i + 4) * 4, 5 + hash(i + 6) * 2.5); for (let i = 0; i < 16; i++) house(-372 - hash(i) * 40, 10 + i * 11, 1.4 + hash(i) * 0.4, 9, 5.5);
  walls.push(box(8, 20, 8, -205, 10, 262), box(22, 9, 9, -190, 4.5, 262)); roofs.push(new T.ConeGeometry(5.6, 16, 4).rotateY(Math.PI / 4).translate(-205, 28, 262), new T.CylinderGeometry(0.01, 7, 6, 4).rotateY(Math.PI / 4).scale(2.3, 1, 1).translate(-190, 12, 262));
  for (const [l, c] of [[walls, '#CDB79A'], [roofs, sky === 'snow' ? '#EEF2F7' : '#8A5444'], [glass, '#39424E']] as const) g.add(new T.Mesh(mergeGeometries(l.map((x) => x.toNonIndexed()))!, l === glass && sky !== 'day' ? new T.MeshBasicMaterial({ color: '#FFC765' }) : new T.MeshLambertMaterial({ color: c })));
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

/* Something to jump at each fence: brush for horses, a ramp for scooters, straw bales for pigs and painted poles for the pantomime horses. The ramp is the very curve they fly along. */
function fence(kind: Kind, h: Look['sky'], accent: string) {
  const g = new T.Group(), A = 0.5, Z = WIDE - 0.5, L = Z - A, mid = -(A + Z) / 2, add = (geo: T.BufferGeometry, m: T.Material) => { const x = new T.Mesh(geo, m); x.castShadow = x.receiveShadow = true; g.add(x); }, white = mat('#F7F4EA', { roughness: 0.45 }), snow = h === 'snow';
  const wing: T.BufferGeometry[] = []; for (const z of [A, Z]) for (let i = 0; i < 5; i++) wing.push(box(0.07, 1.75 - i * 0.16, 0.05, -0.35 - i * 0.42, (1.75 - i * 0.16) / 2, -z)); for (const z of [A, Z]) wing.push(box(2.2, 0.08, 0.05, -1.2, 1.0, -z), box(2.2, 0.08, 0.05, -1.2, 0.5, -z)); add(mergeGeometries(wing)!, white);
  if (kind === 'horses') { const twigs: T.BufferGeometry[] = []; for (let i = 0; i < 620; i++) { const x = (hash(i) - 0.5) * 0.55, t = 0.8 + hash(i + 9) * 0.2; twigs.push(new T.ConeGeometry(0.05, t, 4).rotateZ((hash(i + 3) - 0.5) * 0.35).rotateX((hash(i + 5) - 0.5) * 0.35).translate(x, t / 2, -(A + hash(i + 7) * L))); } add(mergeGeometries(twigs)!, mat(snow ? '#C9D3CC' : '#3E5A2A', { roughness: 1 })); add(box(0.5, 0.72, L, 0, 0.36, mid), mat('#2F4520', { roughness: 1 })); add(new T.CylinderGeometry(0.11, 0.11, L, 10).rotateX(Math.PI / 2).translate(-0.45, 0.11, mid), mat('#E8862A')); }
  if (kind === 'grannies') { const n = 26, W = 1.25 * LENGTH, p: number[] = [], ix: number[] = [], top = (x: number) => { const u = 1 - (x / W) ** 2; return SHAPE.grannies.jump * u * u * (3 - 2 * u); }; for (let i = 0; i <= n; i++) { const x = -W + ((W - 0.5) * i) / n; for (const [y, z] of [[top(x), A], [top(x), Z], [0, Z], [0, A]]) p.push(x, y + (y ? 0.01 : 0), -z); if (i < n) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + ((k + 1) % 4); ix.push(a, a + 4, b, b, a + 4, b + 4); } } const e = n * 4; ix.push(e, e + 2, e + 1, e, e + 3, e + 2); const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(p, 3)); geo.setIndex(ix); const flatg = geo.toNonIndexed(); flatg.computeVertexNormals();
    const board = new T.MeshStandardMaterial({ color: snow ? '#E9EDF2' : '#C99A5E', roughness: 0.8, side: T.DoubleSide }); board.onBeforeCompile = (s) => { s.vertexShader = 'varying vec3 vR;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=position;'); s.fragmentShader = 'varying vec3 vR;uniform vec3 paintC;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat plank=fract(vR.x*3.4);diffuseColor.rgb*=.86+.2*fract(sin(floor(vR.x*3.4)*91.7)*437.5);diffuseColor.rgb*=mix(.45,1.,smoothstep(0.,.05,plank)*smoothstep(1.,.95,plank));if(vR.x>-.95&&vR.x<-.72)diffuseColor.rgb=mod(floor(vR.z*1.6),2.)<1.?vec3(.95,.93,.86):paintC;'); s.uniforms.paintC = { value: new T.Color(accent) }; }; board.customProgramCacheKey = () => 'ramp'; add(flatg, board); }
  if (kind === 'pigs') { const bales: T.BufferGeometry[] = [], ties: T.BufferGeometry[] = []; const n = 13; for (let i = 0; i < n; i++) { const z = -(A + (L * (i + 0.5)) / n), t = (hash(i) - 0.5) * 0.12; bales.push(box(0.46, 0.42, L / n - 0.04).rotateY(t).translate(0, 0.21, z)); for (const q of [-0.25, 0.25]) ties.push(box(0.475, 0.435, 0.015, 0, 0, q).rotateY(t).translate(0, 0.21, z)); } const hay = tex(canvas(128, 128, (c) => { c.fillStyle = '#D9B45C'; c.fillRect(0, 0, 128, 128); for (let i = 0; i < 900; i++) { c.strokeStyle = ['#F0D48A', '#B98F3C', '#E3C270', '#9A7430'][i % 4]; c.beginPath(); const x = hash(i) * 128, y = hash(i + 0.5) * 128; c.moveTo(x, y); c.lineTo(x + (hash(i + 2) - 0.5) * 34, y + (hash(i + 4) - 0.5) * 10); c.stroke(); } })); add(mergeGeometries(bales)!, new T.MeshStandardMaterial({ map: hay, roughness: 1, color: snow ? '#F3EFE4' : '#ffffff' })); add(mergeGeometries(ties)!, mat(accent)); }
  if (kind === 'panto') { const a: T.BufferGeometry[] = [], b: T.BufferGeometry[] = []; for (const y of [0.18, 0.42]) for (let i = 0; i < 16; i++) (i % 2 ? a : b).push(new T.CylinderGeometry(0.055, 0.055, L / 16, 12).rotateX(Math.PI / 2).translate(0, y, -(A + (L * (i + 0.5)) / 16))); add(mergeGeometries(a)!, white); add(mergeGeometries(b)!, mat(accent, { roughness: 0.4 })); }
  return g;
}
/* Floodlights down the outside of the course. */
function floodlights(from: number, to: number) {
  const g = new T.Group(), poles: T.BufferGeometry[] = [], lamps: T.BufferGeometry[] = [], glow = tex(canvas(128, 128, (c) => { const r = c.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.1, 'rgba(225,235,255,.42)'); r.addColorStop(0.25, 'rgba(170,195,255,.12)'); r.addColorStop(0.55, 'rgba(150,180,255,.025)'); r.addColorStop(1, 'rgba(150,180,255,0)'); c.fillStyle = r; c.fillRect(0, 0, 128, 128); })), m = new T.SpriteMaterial({ map: glow, blending: T.AdditiveBlending, depthWrite: false, transparent: true, fog: false, color: new T.Color(1.6, 1.7, 2) });
  for (let u = from; u <= to; u += 46) { const q = place(u, WIDE + 9.5), put = (b: T.BufferGeometry) => b.rotateY(q.turn).translate(q.p.x, 0, q.p.z); poles.push(put(new T.CylinderGeometry(0.13, 0.24, 15, 8).translate(0, 7.5, 0)), put(box(4.4, 2.3, 0.2).rotateX(0.35).translate(0, 15.6, 0))); for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) lamps.push(put(new T.CircleGeometry(0.31, 14).translate((i - 2) * 0.82, (j - 1) * 0.7, 0.13).rotateX(0.35).translate(0, 15.6, 0))); const s = new T.Sprite(m); s.position.copy(place(u, WIDE + 8.8, 15.4).p); s.scale.setScalar(15); g.add(s); }
  const steel = new T.Mesh(mergeGeometries(poles.map((x) => { x.deleteAttribute('uv'); return x.index ? x.toNonIndexed() : x; }))!, mat('#8E959E')); g.add(steel, new T.Mesh(mergeGeometries(lamps)!, new T.MeshBasicMaterial({ color: new T.Color(3.4, 3.6, 4), side: T.DoubleSide }))); return g;
}
/* Coloured bulbs along the front of a stand, and a tree by the winning post, for a race in the snow. */
function festive(xs: number[], t: { value: number }) {
  const g = new T.Group(), at: T.Vector3[] = [], top = 0.62 * 11 + 1.1 + 2.7, z = -WIDE - 13 - 11 * 1.05 + 14.3; for (const x of xs) for (let i = 0; i < 120; i++) at.push(V(x - 38 + (i / 119) * 76, top - 0.55 * Math.abs(Math.sin((i / 119) * Math.PI * 12)), z)); const TX = 9, TZ = -WIDE - 3.4;
  for (let i = 0; i < 130; i++) { const k = (i + 0.5) / 130, a = i * 2.4, r = 2.15 * (1 - k) + 0.12; at.push(V(TX + Math.cos(a) * r, 1.1 + k * 6.1, TZ + Math.sin(a) * r)); }
  const m = new T.MeshBasicMaterial(); m.onBeforeCompile = (s) => { s.uniforms.uT = t; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nvColor*=.75+.9*step(.0,sin(uT*2.6+instanceMatrix[3].x*3.1+instanceMatrix[3].y*5.7));'); }; const b = new T.InstancedMesh(new T.IcosahedronGeometry(0.085, 1), m, at.length), o = new T.Object3D(); at.forEach((p, i) => { o.position.copy(p); o.updateMatrix(); b.setMatrixAt(i, o.matrix); b.setColorAt(i, new T.Color(['#FF4A3A', '#FFC93C', '#37C46B', '#3F8CFF', '#FF6FC2'][i % 5]).multiplyScalar(1.5)); }); g.add(b);
  const firs: T.BufferGeometry[] = [], caps: T.BufferGeometry[] = []; for (let i = 0; i < 6; i++) { const r = 2.2 - i * 0.34, y = 1.5 + i * 0.98; firs.push(new T.ConeGeometry(r, 1.9, 22, 1).translate(TX, y, TZ)); caps.push(new T.ConeGeometry(r * 0.72, 1.36, 22, 1).translate(TX, y + 0.29, TZ)); } const green = new T.Mesh(mergeGeometries(firs)!, mat('#1F4A2E', { roughness: 1 })), white = new T.Mesh(mergeGeometries(caps)!, mat('#EEF3F8', { roughness: 1 })), trunk = new T.Mesh(new T.CylinderGeometry(0.22, 0.26, 1, 10).translate(TX, 0.4, TZ), mat('#4A3226')), star = new T.Mesh(new T.OctahedronGeometry(0.34).scale(1, 1.3, 0.5).translate(TX, 7.7, TZ), new T.MeshBasicMaterial({ color: new T.Color(2.4, 1.9, 0.7) })); green.castShadow = true; g.add(green, white, trunk, star); return g;
}
/* Rain or snow in a box that goes with the camera. It falls on the race's own clock, so it slows with the slow motion and hangs still in the photo. */
function weatherBox(sky: 'rain' | 'snow') {
  const wet = sky === 'rain', n = wet ? 5200 : 6500, p = new Float32Array(n * (wet ? 6 : 3)), e = wet ? new Float32Array(n * 2) : null; for (let i = 0; i < n; i++) for (let k = 0; k < (wet ? 2 : 1); k++) { p.set([hash(i), hash(i + 0.31), hash(i + 0.67)], (i * (wet ? 2 : 1) + k) * 3); if (e) e[i * 2 + k] = k; }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); if (e) g.setAttribute('tail', new T.BufferAttribute(e, 1)); const u = { fall: { value: 0 }, eye: { value: V() }, high: { value: 720 } };
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: u, vertexShader: wet ? 'attribute float tail;uniform float fall;uniform vec3 eye;varying float a;void main(){vec3 B=vec3(34.,16.,34.);vec3 w=vec3(-2.2,-15.,1.)*(.85+.3*fract(position.x*37.));vec3 q=mod(position*B+w*fall-eye,B)-B*.5;q+=eye-normalize(w)*tail*.55;a=(1.-tail)*.5*smoothstep(1.2,3.,length(q-eye))*smoothstep(17.,8.,length(q-eye));gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);}'
    : 'uniform float fall,high;uniform vec3 eye;varying float a;void main(){vec3 B=vec3(40.,18.,40.);float s=fract(position.x*37.);vec3 q=mod(position*B+vec3(-1.4,-1.7-s,.5)*fall-eye,B)-B*.5+eye;q.x+=.35*sin(fall*1.3+s*40.);q.z+=.35*cos(fall*1.1+s*30.);vec4 v=viewMatrix*vec4(q,1.);a=smoothstep(.8,2.5,-v.z)*smoothstep(20.,10.,-v.z);gl_Position=projectionMatrix*v;gl_PointSize=(.05+.07*s)*high*projectionMatrix[1][1]*.5/max(.5,-v.z);}',
    fragmentShader: wet ? 'varying float a;void main(){gl_FragColor=vec4(.78,.85,.92,a);}' : 'varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(1.,1.,1.,a*smoothstep(.5,.25,d)*.95);}' });
  const o = wet ? new T.LineSegments(g, m) : new T.Points(g, m); o.frustumCulled = false; o.renderOrder = 5; return { o, at: (fall: number, eye: T.Vector3, high: number) => { u.fall.value = fall; u.eye.value.copy(eye); u.high.value = high; } };
}

/* ------------------------------------------------------------------ the stage */
export type Stage3D = { race(r: Race, clock: number): void; winner(k: number, t: number): void; portraits(w: number, h: number): string[]; resize(w: number, h: number, dpr: number): void; simpler(step: number): void; warm(r: Race, winner: number, clock?: number): number; angle(r: Race, clock: number): number; forced: boolean; dispose(): void };
/* Only what is running gets fetched. */
async function field3D(kind: Kind): Promise<(k: number) => Racer> {
  if (kind === 'grannies') return loadGrannies(); if (kind === 'pigs') return loadPigs(); if (kind === 'panto') return loadPanto();
  const model = await loadModel(horseUrl, riderUrl, { faces: facesUrl, silk: silkUrl, coat: coatUrl, bumps: bumpsUrl, hair: hairUrl, tack: tackUrl }); return (k) => new Runner(model, k);
}
export async function makeStage(el: HTMLCanvasElement, accent: string, sign: string, { kind, sky: weather, jumps }: Look = PLAIN): Promise<Stage3D> {
  // No graphics card worth the name means no 3D: the caller falls back to the flat drawing, which runs on anything.
  let force = false; try { force = localStorage.getItem('yu-race-3d') === 'on'; } catch { /* storage is off */ }
  const gl = new T.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !force });
  const air = AIR[weather], shape = SHAPE[kind], snowy = weather === 'snow', [make, people, leaves, turf, turfBumps, field] = await Promise.all([field3D(kind), picture(crowdUrl), picture(leavesUrl), picture(turfUrl), picture(turfBumpsUrl, false), picture(fieldUrl)]);
  gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 1.0; gl.shadowMap.enabled = true; 
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(30, 1.78, 0.3, 2600), live: Live = { t: { value: 0 }, joy: { value: 0.1 }, people, tint: new T.Color(air.people) }; scene.fog = new T.Fog(air.fog, air.near, air.far);
  const dome = sky(weather); scene.add(dome); const pm = new T.PMREMGenerator(gl), only = new T.Scene(); only.add(sky(weather)); const env = pm.fromScene(only, 0.03, 1, 3000).texture; scene.environment = env; scene.environmentIntensity = air.env;
  const sun = new T.DirectionalLight(air.sun, air.bright); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 140 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; scene.add(sun, sun.target, new T.HemisphereLight(air.up, air.down, air.fill));

  // the ground, the mown track and its rails. The course is longer than any race, so the stalls move and the line stays put.
  const ground = new T.MeshStandardMaterial({ map: field, color: new T.Color(...air.land), roughness: 1, envMapIntensity: 0.5 }); field.repeat.set(260, 260); const cover = (tread: string) => (snowy ? `\nfloat drift=smoothstep(.02,.5,texture2D(map,vMapUv*.13).g+texture2D(map,vMapUv*.031).g*.6);diffuseColor.rgb=mix(diffuseColor.rgb*.9,vec3(.80,.85,.93)*(.86+.3*drift),clamp(.9+.2*drift-${tread},0.,.97));` : ''); ground.onBeforeCompile = (s) => { unrepeat(s, '.43'); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>' + cover('0.')); }; ground.customProgramCacheKey = () => 'field' + weather;
  const land = new T.Mesh(new T.CircleGeometry(900, 48).rotateX(-Math.PI / 2), ground); land.position.set(-150, -0.04, 70); land.receiveShadow = true; scene.add(land);
  const START = -720, END = 90, grass = new T.MeshStandardMaterial({ map: turf, color: new T.Color(...air.turf), normalMap: turfBumps, normalScale: new T.Vector2(0.9, 0.9), roughness: air.wet, envMapIntensity: weather === 'rain' ? 0.75 : 0.6 }); turf.repeat.set(1 / 3.2, 1 / 3.2); turfBumps.repeat.set(1 / 3.2, 1 / 3.2);
  // mown in stripes, and worn along the rail where the field runs
  grass.onBeforeCompile = (s) => { unrepeat(s, '.61'); s.vertexShader = 'varying vec2 vC;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvC=uv;'); s.fragmentShader = 'varying vec2 vC;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat st=smoothstep(-.12,.12,sin(vC.x*3.14159/7.));diffuseColor.rgb*=mix(vec3(.86,.88,.84),vec3(1.13,1.12,1.1),st);float wear=smoothstep(.5,3.,vC.y)*(1.-smoothstep(5.,12.,vC.y))*smoothstep(.1,.32,texture2D(map,vec2(vC.x*.018,vC.y*.11)).g);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.22,1.02,.8),wear*.55);' + (weather === 'night' ? 'diffuseColor.rgb*=.72+.38*(.5+.5*cos(vC.x*6.2832/46.));' : '') + cover('wear*.55*smoothstep(.2,.45,texture2D(map,vMapUv*.5).g)')); }; grass.customProgramCacheKey = () => 'track' + weather;
  const track = new T.Mesh(ribbon(START, END, -1.5, WIDE + 1.5, 0), grass); track.receiveShadow = true; scene.add(track, rails(START, END, snowy));
  // Long grass at the foot of the rails.
  const tuft = (h: number, w: number, blades: number) => mergeGeometries(Array.from({ length: blades }, (_, i) => new T.PlaneGeometry(w, h).translate(0, h * 0.46, 0).rotateY((i * Math.PI) / blades + 0.3)))!, lit = '#include <beginnormal_vertex>\nobjectNormal=vec3(0.,1.,0.);';
  { const uvs = tuft(0.42, 0.5, 2), at = uvs.attributes.uv; for (let i = 0; i < at.count; i++) at.setX(i, (2 + at.getX(i) * 0.96 + 0.02) / 3); const n = 12000, m = new T.InstancedMesh(uvs, new T.MeshLambertMaterial({ map: leaves, alphaTest: 0.4, side: T.DoubleSide }), n), o = new T.Object3D(), col = new T.Color(); (m.material as T.Material).onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', lit); if (snowy) s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb*.5,vec3(.85,.89,.96),.72);'); };
    for (let i = 0; i < n; i++) { const inner = i % 3 !== 0, q = place(START + hash(i) * (END - START), inner ? -1.5 + hash(i + 0.4) * 1.6 : WIDE + hash(i + 0.4) * 1.4); o.position.copy(q.p); o.rotation.y = hash(i + 0.7) * 7; const k = 0.28 + hash(i + 0.2) ** 2 * 0.62; o.scale.set(k, k * (0.6 + hash(i + 0.9) * 0.6), k); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, col.set(['#FFFAD0', '#FFFFF0', '#F0F5C8'][i % 3]).multiplyScalar(snowy ? 1.5 : weather === 'rain' ? 0.8 : 1)); } m.receiveShadow = true; scene.add(m); }
  // the finish: a chequered strip, posts and an arch of the pub's colour
  { const chk = tex(canvas(32, 256, (c) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 2; x++) { c.fillStyle = (x + y) % 2 ? '#111' : '#fff'; c.fillRect(x * 16, y * 16, 16, 16); } })), line = new T.Mesh(new T.PlaneGeometry(1.1, WIDE).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: chk, roughness: 0.9 })); line.position.set(0.55, 0.015, -WIDE / 2); line.receiveShadow = true; scene.add(line);
    for (const z of [-WIDE - 0.9]) { const post = new T.Mesh(new T.CylinderGeometry(0.13, 0.13, 6.4, 12).translate(0, 3.2, 0), new T.MeshStandardMaterial({ roughness: 0.4, map: tex(canvas(8, 128, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#FFFDF6' : '#D8321F'; c.fillRect(0, i * 16, 8, 16); } })) })); post.position.set(0, 0, z); post.castShadow = true; const disc = new T.Mesh(new T.CylinderGeometry(0.95, 0.95, 0.12, 32).rotateX(Math.PI / 2), [mat('#D8321F'), new T.MeshStandardMaterial({ map: tex(canvas(128, 128, (c) => { for (const [r, col] of [[64, '#D8321F'], [44, '#FFFDF6'], [24, '#D8321F']] as const) { c.fillStyle = col; c.beginPath(); c.arc(64, 64, r, 0, 7); c.fill(); } })) }), mat('#D8321F')]); disc.position.set(0, 7.1, z); disc.castShadow = true; scene.add(post, disc); } }
  for (let k = 1; k <= 5; k++) { const q = place(-k * 100, WIDE + 1.1), h = new T.Mesh(new T.CylinderGeometry(0.75, 0.75, 0.1, 28).rotateX(Math.PI / 2), [mat('#FFFDF6'), new T.MeshStandardMaterial({ map: tex(canvas(128, 128, (c) => { c.fillStyle = '#FFFDF6'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#D8321F'; c.font = '800 92px "Inter Tight Variable","Inter Tight",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.translate(64, 64); c.rotate(-Math.PI / 2); c.fillText(String(k), 0, 6); })) }), mat('#FFFDF6')]); h.position.copy(q.p).setY(4.2); h.rotation.y = q.turn; const p = new T.Mesh(new T.CylinderGeometry(0.07, 0.07, 3.6, 8).translate(0, 1.8, 0), mat('#FFFDF6')); p.position.copy(q.p); scene.add(h, p); }
  for (const x of [-101, -24, 53]) { const s = stand(accent, x === -24 ? sign : 'Yer Up', live); s.position.set(x, 0, -WIDE - 13); scene.add(s); }
  // people at the rail
  { const at: [number, number, number, number][] = []; for (let i = 0; i < 620; i++) { const u = -150 + hash(i) * 235, q = place(u, WIDE + 1.6 + hash(i + 0.3) * 6); at.push([q.p.x, 0, q.p.z, (hash(i + 0.6) - 0.5) * 0.8]); } for (let i = 0; i < 260; i++) { const q = place(-650 + hash(i + 900) * 150, WIDE + 1.8 + hash(i + 901) * 5); at.push([q.p.x, 0, q.p.z, Math.PI + (hash(i) - 0.5) * 0.8]); } scene.add(crowd(at, live, 1.25)); }
  { const t: [number, number, number][] = []; for (let i = 0; i < 210; i++) { const u = START + hash(i + 40) * (HOME * 2 + BEND + 40), q = place(u, WIDE + 34 + hash(i + 41) * 70).p; if (q.x > -165 && q.z < 0) continue; t.push([q.x, q.z, 0.8 + hash(i) * 0.7]); } for (let i = 0; i < 70; i++) t.push([-190 + i * 5.5 + hash(i) * 3, -WIDE - 40 - hash(i + 3) * 24, 1.2 + hash(i) * 0.6]); for (let i = 0; i < 16; i++) t.push([-255 + hash(i + 70) * 150, 48 + hash(i + 71) * 62, 0.7 + hash(i) * 0.5]); scene.add(trees(t, leaves, weather)); }
  scene.add(countryside(weather), marquees(accent)); if (weather === 'night') scene.add(floodlights(START + 20, END)); if (snowy) scene.add(festive([-101, -24, 53], live.t));
  const falling = weather === 'rain' || snowy ? weatherBox(weather as 'rain' | 'snow') : null; if (falling) scene.add(falling.o);
  // a thin line of light on the winning post, only for the photo
  const wire = new T.Mesh(new T.PlaneGeometry(0.035, 9).translate(0, 4.5, 0), new T.MeshBasicMaterial({ color: '#FF2A1F', depthTest: false, transparent: true, opacity: 0.85, toneMapped: false })); wire.renderOrder = 8; wire.visible = false; scene.add(wire);

  const runners = HORSES.map((_, k) => make(k)), NOSE = runners[0].nose; for (const r of runners) scene.add(r.root, r.tag);
  let gate: ReturnType<typeof stalls> | null = null, gateFor = NaN; const hurdles = jumps ? Array.from({ length: 6 }, () => { const g = fence(kind, weather, accent); g.visible = false; scene.add(g); return g; }) : [];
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
    cam.layers.disable(1); cam.updateMatrixWorld(); now4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (still) was.copy(now4); pass.uniforms.back.value.copy(now4).invert(); pass.uniforms.open.value = shutter; runners.forEach((r, i) => pass.uniforms.sharp.value[i].copy(r.root.position).setY(shape.heart + r.root.position.y));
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
    const on = race.shown(clock).on;
    if (on === 'photo') { const q = smooth(0, 4200, clock - race.ms - PHOTO_AT), tall = mix(5.4, 4.5, q) * (kind === 'pigs' ? 0.8 : 1); view(V(0, tall * 0.42 + 0.5, 21), V(0, tall * 0.42 - 0.15, -7), (2 * Math.atan(tall / 2 / 28) * 180) / Math.PI, 0, t, false); if (!wide()) { cam.fov *= 1.25; cam.updateProjectionMatrix(); } cam.setViewOffset(W, H, -W * (wide() ? 0.17 : 0.3), 0, W, H); return; }
    if (on === 'replay') { const x = race.lead(r) * LENGTH - D, q = smooth(race.again, race.again + 4600, clock); return view(V(x + mix(6.4, 3.6, q), mix(2.5, 2.05, q), mix(2.4, 1.7, q)), V(x - mix(1.7, 1.2, q), shape.face * 0.62, -6), mix(33, 36, q), 0.008, t); }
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
        return view(near(5.2, out - 8.6, kind === 'pigs' ? 2.9 : 2.1), near(0.35, out, shape.face), kind === 'horses' ? 19 : kind === 'pigs' ? 17 : 23, 0.03, t); }
      if (k < 0.78) return view(P3(3, -14.5, 3.4), P3(0.5, 6.5, 1.35), 26, 0.04, t);
      return view(P3(mix(6, 1.5, smooth(0.78, 0.92, k)), -16, 4.2), P3(0.5, 6.5, 1.3), 25, 0.04, t);
    }
    // the finish: the camera waits on the line, a little behind it, as they come to it in slow motion
    const q = smooth(ends, race.ms + 600, clock); return view(V(mix(5.5, 1.5, q), mix(3.6, 2.7, q), mix(11.5, 9.2, q)), V(mix(-5.5, -0.8, q), 1.35, -6.2), mix(37, 40, q), 0.01, t);
  }
  // which camera is on: when it changes there is nothing to blur from
  let angle = -1; const cutAt = (rc: Race, clock: number) => { const k = clock / rc.ms, ends = rc.ms - 2700, on = rc.shown(clock).on; return on === 'photo' ? 11 : on === 'replay' ? 12 : clock < -2700 ? 0 : clock < 1500 ? 1 : clock >= ends ? 10 : 2 + [0.17, 0.29, 0.42, 0.55, 0.605, 0.685, 0.78].filter((x) => k >= x).length; };
  const tagSize = (g: T.Sprite, y: number) => { const d = cam.position.distanceTo(g.position), s = d * Math.tan((cam.fov * Math.PI) / 360) * 2 * (wide() ? 0.05 : 0.036); g.scale.set(s, s, 1); g.position.y = y + s * 0.62; };

  function race(rc: Race, clock: number) {
    const show = rc.shown(clock), before = rc.shown(last), r = show.r, D = rc.distance * LENGTH, now = clock / 1000, jump = Math.abs(clock - last) > 400 || show.on !== before.on, dt = jump ? 0 : Math.max(0, r - before.r); last = clock; paper.visible = false; cam.clearViewOffset(); wire.visible = show.on === 'photo';
    if (jump && show.on !== 'race') { for (const b of P) b.life = 0; for (const f of puffs) f.life = 0; steps = []; }
    if (gateFor !== D) { gateFor = D; if (gate) scene.remove(gate.g); gate = stalls(-D, accent); scene.add(gate.g); steps = []; hurdles.forEach((g, i) => { const f = rc.fences[i]; g.visible = f !== undefined; if (f !== undefined) { const q = place(f * LENGTH - D - NOSE, 0); g.position.copy(q.p); g.rotation.y = q.turn; } }); } gate!.g.visible = r < 14; gate!.open(smooth(-60, 260, clock));
    live.t.value = now + 20; (dome.material as T.ShaderMaterial).uniforms.t.value = now; live.joy.value = clock < 0 ? 0.12 : 0.15 + 0.75 * smooth(0.6, 1, clock / rc.ms); direct(rc, clock, r); if (falling) falling.at(20 + (clock < 0 ? now : r), cam.position, H * gl.getPixelRatio());
    const go = smooth(0, 1.3, r), drive = 0.6 + 0.9 * smooth(0.7, 1, clock / rc.ms); let mid = V();
    runners.forEach((R3, k) => {
      const run = rc.at(k, r) * LENGTH, u = run - D, q = place(u - NOSE, lane(k)), bend = smooth(0, 0.3, q.turn) * (1 - smooth(Math.PI - 0.3, Math.PI, q.turn)); R3.root.visible = R3.tag.visible = true; R3.root.position.copy(q.p); R3.root.rotation.set(0, q.turn + Math.PI / 2, 0); const hop = rc.leap(k, r); R3.root.position.y = hop.y * shape.jump - hop.trip * 0.07; R3.root.rotateZ(0.07 * bend * go + 0.1 * hop.trip * Math.sin(now * 14)); R3.root.rotateX(-shape.tip * hop.tip + 0.2 * hop.trip); R3.pose(run, go, (show.on === 'race' ? now : r) + 9, drive, 0, true, hop.y); mid.add(q.p);
      R3.tag.position.copy(place(u - NOSE + 0.5, lane(k), 0).p); tagSize(R3.tag, shape.tag + R3.root.position.y); (R3.tag.material as T.SpriteMaterial).opacity = smooth(-2600, -1500, clock);
      const step = Math.floor(run / 1.05); if (dt > 0 && go > 0.5 && hop.y < 0.1 && steps[k] !== undefined && step !== steps[k]) { const back = place(u - NOSE - 0.8, lane(k) + (Math.random() - 0.5) * 0.4, 0.08), dir = place(u - NOSE + 0.2, lane(k)).p.sub(back.p).setY(0).normalize(); for (let i = 0; i < 3; i++) { const b = P[nextBit++ % N]; b.p.copy(back.p); b.v.copy(dir).multiplyScalar(3 + Math.random() * 5).add(V((Math.random() - 0.5) * 2, 2 + Math.random() * 3.4, (Math.random() - 0.5) * 2)); b.life = 1; b.s = 0.025 + Math.random() * 0.05; } if (step % 2 === 0) { const f = puffs[nextPuff++ % puffs.length]; f.life = 1; f.s.position.copy(back.p).setY(0.25); } } steps[k] = step;
    });
    for (let i = 0; i < N; i++) { const b = P[i]; if (b.life > 0) { b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt); b.life -= dt * 1.1; if (b.p.y < 0) b.life = 0; } M.position.copy(b.p); M.rotation.set(i, b.life * 9, 0); M.scale.setScalar(b.life > 0 ? b.s : 0); M.updateMatrix(); bits.setMatrixAt(i, M.matrix); } bits.instanceMatrix.needsUpdate = true;
    for (const f of puffs) { f.life = Math.max(0, f.life - dt * 1.5); f.s.visible = f.life > 0; f.s.material.opacity = f.life * 0.2; f.s.scale.setScalar(0.7 + (1 - f.life) * 1.9); }
    light(mid.divideScalar(8)); const cut = cutAt(rc, clock); if (jump || cut !== angle) still = true; angle = cut; film(dt > 0 ? clamp(0.013 / Math.max(0.004, dt), 0, 3) : 0);
  }
  /* In front of the stand with the winner. The horse is kept clear of the words. */
  function winner(k: number, t: number) {
    wire.visible = false;
    const spot = V(-24, 0, -8.5); live.t.value = t + 80; live.joy.value = 0.92; if (gate) gate.g.visible = false; bits.count = 0; for (const f of puffs) f.s.visible = false;
    runners.forEach((R3) => { const on = R3.k === k; R3.root.visible = on; R3.tag.visible = false; if (on) { R3.root.position.copy(spot); R3.root.rotation.set(0, Math.PI / 2 - 0.12, 0); R3.pose(0, 0, t, 0, 1); } });
    const a = 0.62 + Math.sin(t * 0.16) * 0.42, d = shape.back * (wide() ? 1 : 1.24), eye = shape.mid - 0.27; view(V(spot.x + Math.sin(a) * d, eye + 0.3 * Math.sin(t * 0.2), spot.z + Math.cos(a) * d), V(spot.x + 0.35 * (shape.back / 7.6), shape.mid, spot.z), wide() ? 30 : 27, 0.008, t, false); if (wide()) cam.setViewOffset(W, H, -W * 0.2, 0, W, H); else cam.setViewOffset(W, H, 0, -H * 0.2, W, H);
    paper.visible = true; for (let i = 0; i < CN; i++) { const fall = 0.9 + hash(i) * 0.8, y = 8.5 - ((t * fall + hash(i + 50) * 9) % 9), on = t * fall + hash(i + 50) * 9 > 5 * hash(i + 4); M.position.set(spot.x + (hash(i + 9) - 0.5) * 17 + Math.sin(t + i) * 0.3, y, spot.z + (hash(i + 19) - 0.5) * 12); M.rotation.set(t * (2 + hash(i) * 3) + i, t * 2 + i, i); M.scale.setScalar(on && M.position.distanceToSquared(cam.position) > 14 ? 1 : 0); M.updateMatrix(); paper.setMatrixAt(i, M.matrix); } paper.instanceMatrix.needsUpdate = true;
    if (falling) falling.at(60 + t, cam.position, H * gl.getPixelRatio()); light(spot); still = true; film(0); bits.count = N;
  }
  /* A studio picture of each runner for the cards. */
  function portraits(w: number, h: number) {
    const s = new T.Scene(), key = new T.DirectionalLight('#FFF0DA', 3), c = new T.PerspectiveCamera(20, w / h, 0.1, 60), out: string[] = [], size = gl.getSize(new T.Vector2()), pr = gl.getPixelRatio(); s.environment = env; s.environmentIntensity = 0.75; key.position.set(4, 6, 5); key.castShadow = true; Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 }); key.shadow.mapSize.set(1024, 1024); key.shadow.normalBias = 0.03; const floor = new T.Mesh(new T.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new T.ShadowMaterial({ opacity: 0.28 })); floor.receiveShadow = true; s.add(key, floor);
    gl.setPixelRatio(1); gl.setSize(w, h, false);
    for (const R3 of runners) { s.background = new T.Color(HORSES[R3.k].colour).lerp(new T.Color('#F1E9DA'), 0.62); s.add(R3.root); R3.root.visible = true; R3.root.position.set(0, 0, 0); R3.root.rotation.set(0, Math.PI / 2 - 0.5, 0); R3.pose(0, 0, 2, 0); const far = kind === 'pigs' ? 5.6 : kind === 'grannies' ? 7.6 : 9.2, eye = shape.back === 7.6 ? 1.34 : shape.mid * (kind === 'grannies' ? 1.02 : kind === 'pigs' ? 0.86 : 0.88); c.position.set(0.2, eye + 0.41, far); c.lookAt(0.12, eye, 0); gl.render(s, c); out.push(el.toDataURL('image/jpeg', 0.88)); scene.add(R3.root); }
    gl.setPixelRatio(pr); gl.setSize(size.x, size.y, false); return out;
  }
  /* What a slower screen goes without. The moving blur goes first, as it costs the most and is missed the least. */
  function simpler(step: number) { if (step >= 1) fancy = false; sun.castShadow = step < 3; }
  /* Draws every camera angle once before the race, so nothing is being got ready while the horses are running, or one moment of it,
     and says how long that took. Reading a dot back makes the browser wait until the picture is really done. */
  const dot = new Uint8Array(4), ctx = gl.getContext();
  function warm(rc: Race, first: number, clock?: number) {
    const from = performance.now(); if (clock !== undefined) race(rc, clock); else { for (const k of [-0.09, 0.01, 0.1, 0.2, 0.35, 0.5, 0.58, 0.64, 0.7, 0.85, 0.99]) { race(rc, k * rc.ms); race(rc, k * rc.ms + 16); } if (rc.photo) race(rc, rc.ms + PHOTO_AT + 100); race(rc, rc.again + 200); race(rc, rc.again + 216); winner(first, 1); }
    ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, dot); last = 0; angle = -1; return performance.now() - from;
  }
  return { race, winner, portraits, forced: force, resize: (w, h, dpr) => { W = w; H = h; gl.setPixelRatio(dpr); gl.setSize(w, h, false); shot.setSize(Math.round(w * dpr), Math.round(h * dpr)); pass.uniforms.px.value.set(1 / (w * dpr), 1 / (h * dpr)); still = true; }, simpler, warm, angle: cutAt, dispose: () => { scene.traverse((o: any) => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { m.map?.dispose(); m.dispose(); } }); shot.depthTexture?.dispose(); shot.dispose(); pass.dispose(); pm.dispose(); env.dispose(); gl.dispose(); if (!el.isConnected) gl.forceContextLoss(); } };
}
