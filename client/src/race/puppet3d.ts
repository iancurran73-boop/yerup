// A soft body on simple joints, for the pigs and the pantomime horses. Each joint turns about where it stood when the body was made, and carries its children with it.
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { bytesOf } from './horse3d';

export type Rig = { body: T.BufferGeometry; joints: { name: string; parent: string; at: T.Vector3 }[] };
export async function loadRig(url: string, size: number): Promise<Rig> {
  const { scene } = await new GLTFLoader().parseAsync(await bytesOf(url), ''), joints: Rig['joints'] = []; let body: T.BufferGeometry | null = null;
  scene.traverse((o: any) => {
    if (o.isMesh) { const g = o.geometry as T.BufferGeometry, p = g.attributes.position, full = new Float32Array(p.count * 3); for (let i = 0; i < full.length; i++) full[i] = p.getComponent(Math.floor(i / 3), i % 3) * size; body = new T.BufferGeometry(); body.setIndex(g.index); body.setAttribute('position', new T.BufferAttribute(full, 3)); for (const [to, from] of [['normal', 'normal'], ['uv', 'uv'], ['skinIndex', '_joint'], ['skinWeight', '_weight']]) body.setAttribute(to, g.attributes[from]); }
    // the loader tidies names, so the file's own are read from where it keeps them
    const m = /^J_(.*)\|(.*)$/.exec(o.userData?.name || o.name); if (m) joints.push({ name: m[1], parent: m[2], at: o.position.clone() });
  });
  return { body: body!, joints };
}
/* A cloth over the back: the body's own surface between two points along it, let out a little. wide: how far round, from the top, in radians. */
export function drape(rig: Rig, z0: number, z1: number, axis: number, wide: number, off: number) {
  const g = rig.body, P = g.attributes.position, N = g.attributes.normal, ix = g.index!, map = new Map<number, number>(), pos: number[] = [], nor: number[] = [], uv: number[] = [], si: number[] = [], sw: number[] = [], out: number[] = [];
  const angle = (i: number) => Math.atan2(P.getX(i), P.getY(i) - axis), inside = (i: number) => P.getZ(i) > z0 && P.getZ(i) < z1 && Math.abs(angle(i)) < wide;
  const put = (i: number) => { let q = map.get(i); if (q === undefined) { q = pos.length / 3; map.set(i, q); let a = angle(i); const r = Math.hypot(P.getX(i), P.getY(i) - axis) + off, z = Math.min(z1, Math.max(z0, P.getZ(i))); a = Math.min(wide, Math.max(-wide, a)); pos.push(Math.sin(a) * r, axis + Math.cos(a) * r, z); nor.push(N.getX(i), N.getY(i), N.getZ(i)); uv.push((z - z0) / (z1 - z0), (a / wide + 1) / 2); for (let j = 0; j < 4; j++) { si.push(g.attributes.skinIndex.getComponent(i, j)); sw.push(g.attributes.skinWeight.getComponent(i, j)); } } return q; };
  for (let f = 0; f < ix.count; f += 3) { const t = [ix.getX(f), ix.getX(f + 1), ix.getX(f + 2)]; if (t.some(inside)) out.push(...t.map(put)); }
  const o = new T.BufferGeometry(); o.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); o.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); o.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); o.setAttribute('skinWeight', new T.Float32BufferAttribute(sw, 4)); o.setIndex(out); return o;
}
export class Puppet {
  j: Record<string, T.Bone> = {}; private at: Record<string, T.Vector3> = {}; private still: T.Skeleton;
  constructor(private root: T.Object3D, rig: Rig) {
    for (const { name, at } of rig.joints) { this.at[name] = at; this.j[name] = new T.Bone(); }
    for (const { name, parent, at } of rig.joints) { const b = this.j[name]; b.position.copy(at); if (parent) { b.position.sub(this.at[parent]); this.j[parent].add(b); } else root.add(b); }
    this.still = new T.Skeleton(rig.joints.map((q) => this.j[q.name]), rig.joints.map((q) => new T.Matrix4().makeTranslation(q.at.clone().negate())));
  }
  wear(g: T.BufferGeometry, m: T.Material) { const s = new T.SkinnedMesh(g, m); s.castShadow = s.receiveShadow = true; s.frustumCulled = false; this.root.add(s); s.bind(this.still, new T.Matrix4()); return s; }
  /* Something fixed to one joint, placed as if the body were standing still. */
  carry(name: string, o: T.Object3D) { o.position.sub(this.at[name]); this.j[name].add(o); o.traverse((x) => { x.castShadow = true; }); return o; }
  turn(name: string, x: number, y = 0, z = 0) { this.j[name].rotation.set(x, y, z); }
}
