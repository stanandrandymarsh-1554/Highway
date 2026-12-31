import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import peopleUrl from '../assets/people.glb?url';

/** Real people: skinned meshes from MakeHuman data (tools/make-people.py), posed in code so feet stay planted at any speed. */
let cast: THREE.Object3D[] = [];
export async function loadPeople() {
  const g = await new GLTFLoader().loadAsync(peopleUrl); cast = g.scene.children.slice();
  for (const c of cast) c.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) { m.castShadow = true; m.frustumCulled = false; const t = m.material as THREE.MeshStandardMaterial; t.alphaTest = 0.45; t.transparent = false; t.roughness = 0.82; t.envMapIntensity = 1.7; if (t.map) t.map.anisotropy = 4; } });
}
export type Act = 'none' | 'angry' | 'phone' | 'talk' | 'work' | 'arms' | 'cower' | 'down' | 'pump' | 'sit';
const V = THREE.Vector3, Q = THREE.Quaternion, UP = new V(1, 0, 0), ease = (a: number, b: number, k: number) => a + (b - a) * k;
interface Limb { a: THREE.Bone; b: THREE.Bone; c: THREE.Bone; ra: THREE.Vector3; rb: THREE.Vector3; la: number; lb: number }
const q1 = new Q(), q2 = new Q(), q3 = new Q(), e1 = new THREE.Euler();

/** One person on foot. Origin at the feet, facing +z. */
export class Walker {
  root = new THREE.Group(); act: Act = 'none'; private body?: THREE.Object3D; private B: Record<string, THREE.Bone> = {}; private legs: Limb[] = []; private arms: Limb[] = []; private hipY = 0.9; private ph = Math.random() * 6.28; private t = Math.random() * 60; private amp = 0; private run = 0; private fall = 0; private ax = [[0, 0, 0], [0, 0, 0]]; private lean = 0; private skel?: THREE.Skeleton;
  /** v < 0 is the player. */
  constructor(v: number) {
    if (!cast.length) return; const b = clone(cast[v < 0 ? 0 : 1 + v % (cast.length - 1)]); b.scale.setScalar(v < 0 ? 1.05 : 0.97 + (v * 7 % 9) * 0.012); this.body = b; this.root.add(b); b.traverse((o) => { if ((o as THREE.Bone).isBone) this.B[o.name.replace(/_\d+$/, '')] = o as THREE.Bone; if ((o as THREE.SkinnedMesh).isSkinnedMesh) this.skel = (o as THREE.SkinnedMesh).skeleton; });
    const limb = (a: string, m: string, e: string): Limb => { const A = this.B[a], M = this.B[m], E = this.B[e]; return { a: A, b: M, c: E, ra: M.position.clone().normalize(), rb: E.position.clone().normalize(), la: M.position.length(), lb: E.position.length() }; };
    for (const s of ['L', 'R']) { this.legs.push(limb('thigh' + s, 'shin' + s, 'foot' + s)); this.arms.push(limb('arm' + s, 'fore' + s, 'hand' + s)); } this.hipY = this.B.hips.position.y; this.pose(0, 0);
  }

  dispose() { this.skel?.dispose(); }
  /** Point a two-bone limb: d1 and d2 are directions in body space, P the parent's rotation there. */
  private aim(l: Limb, d1: THREE.Vector3, d2: THREE.Vector3, P: THREE.Quaternion) { q1.setFromUnitVectors(l.ra, d1); l.a.quaternion.copy(q3.copy(P).invert()).multiply(q1); q2.setFromUnitVectors(l.rb, d2); l.b.quaternion.copy(q1).invert().multiply(q2); }
  pose(dt: number, speed: number) {
    if (!this.body) return; const B = this.B, act = this.act, k = 1 - Math.exp(-dt * 9), T = this.t += dt; const mv = speed > 0.08; this.amp = ease(this.amp, mv ? Math.min(1, 0.45 + speed * 0.45) : 0, k); this.run = ease(this.run, Math.min(1, Math.max(0, (speed - 2.1) / 1.6)), k); const r = this.run, A = this.amp * ease(0.42, 0.74, r);
    const len = this.legs[0].la + this.legs[0].lb, stride = 4 * len * Math.sin(Math.max(0.2, A)) * ease(1, 1.45, r); if (mv) this.ph = (this.ph + dt * speed / stride * Math.PI * 2) % (Math.PI * 2); const ph = this.ph;
    // hips and spine
    const idle = 1 - this.amp, sway = Math.sin(T * 0.7) * 0.02 * idle; this.lean = ease(this.lean, act === 'sit' ? -0.24 : act === 'work' ? 0.36 : act === 'cower' ? 0.75 : 0.04 + r * 0.17, k); const crouch = act === 'work' ? 0.55 : act === 'cower' ? 1.0 : 0;
    const chestQ = new Q().setFromEuler(e1.set(this.lean + Math.sin(T * 1.5) * 0.012, Math.sin(ph) * 0.13 * this.amp, sway)); B.spine.quaternion.setFromEuler(e1.set(this.lean * 0.5, 0, sway)); B.chest.quaternion.copy(B.spine.quaternion).invert().multiply(chestQ); B.neck.quaternion.setFromEuler(e1.set(-this.lean * 0.35, 0, 0)); B.head.quaternion.setFromEuler(e1.set(act === 'phone' ? 0.32 : act === 'work' ? 0.1 : -this.lean * 0.3 + Math.sin(T * 0.43) * 0.04, (act === 'none' || act === 'arms' ? Math.sin(T * 0.31) * 0.35 + Math.sin(T * 0.83) * 0.15 : act === 'talk' ? Math.sin(T * 1.1) * 0.12 : 0) * idle, 0));
    // legs: thigh swings, knee folds as the leg comes through, hips drop so the standing foot stays on the ground
    let reach = 0; const I = new Q(); this.legs.forEach((l, i) => { const p = ph + i * Math.PI, swing = Math.max(0, Math.cos(p + 0.4)), th = A * Math.sin(p) + r * 0.16 * this.amp + crouch * 0.95, kn = 0.06 + this.amp * (0.12 + ease(1.0, 1.75, r) * swing ** 1.4) + crouch * 1.7, sx = (i ? -1 : 1) * (0.03 + 0.03 * idle), sh = th - kn;
      const d1 = new V(sx, -Math.cos(th), Math.sin(th)).normalize(), d2 = new V(sx, -Math.cos(sh), Math.sin(sh)).normalize(); if (act === 'sit') { d1.set(sx * 3, 0.16, 1).normalize(); d2.set(sx, -0.75, 0.62).normalize(); } this.aim(l, d1, d2, I); const foot = this.amp * (0.38 * Math.max(0, -Math.sin(p + 0.3)) * (1 + r * 0.7) - 0.26 * Math.max(0, Math.sin(p)) * (1 - r)); l.c.quaternion.setFromUnitVectors(l.rb, d2).invert().multiply(q3.setFromAxisAngle(UP, foot)); reach = Math.max(reach, -d1.y * l.la - d2.y * l.lb + Math.max(0, foot) * 0.07); });
    const rest = -(this.legs[0].ra.y * this.legs[0].la + this.legs[0].rb.y * this.legs[0].lb); B.hips.position.y = this.hipY - (rest - reach) + r * this.amp * 0.05 * Math.abs(Math.cos(ph)); B.hips.position.x = Math.sin(ph) * 0.018 * this.amp;
    // arms: [swing forward, elbow bend, out to the side]
    this.arms.forEach((l, i) => { const s = i ? -1 : 1, sw = -Math.sin(ph + i * Math.PI) * A * ease(0.85, 1.0, r); let g = [sw + 0.03, 0.22 + this.amp * 0.12 + r * 1.25 + Math.max(0, sw) * 0.3, 0.13 - r * 0.02]; const w = Math.sin(T * 7 + i * 2.2);
      if (act === 'angry') g = [2.35 + w * 0.3, 0.55 + w * 0.35, 0.45]; else if (act === 'phone') g = i ? [0.75, 1.75, 0.08] : [0.05, 0.25, 0.1]; else if (act === 'work') g = [1.15 + Math.sin(T * 5 + i * 1.7) * 0.05, 0.55 + Math.sin(T * 6.3 + i) * 0.09, -0.12]; else if (act === 'sit') g = [0.75, 0.85, 0.1]; else if (act === 'pump') g = i ? [0.95, 0.35, 0.05] : [0.1, 0.3, 0.1]; else if (act === 'arms') g = [0.42, 1.75, -0.25]; else if (act === 'talk') { const y = Math.max(0, Math.sin(T * 0.9 + i * 2)); g = [0.25 + y * 0.45 + Math.sin(T * 3.1 + i) * 0.1 * y, 0.5 + y * 0.8, 0.16]; } else if (act === 'cower') g = [2.0, 2.1, 0.1];
      const c = this.ax[i]; for (let j = 0; j < 3; j++) c[j] = act === 'none' && mv ? g[j] : ease(c[j], g[j], k); const [a, el, o] = c, f = a + el; const cross = act === 'arms' ? -0.75 : act === 'phone' && i ? -0.25 : 0; this.aim(l, new V(s * Math.sin(o + 0.02), -Math.cos(a), Math.sin(a)).applyQuaternion(chestQ).normalize(), new V(s * (Math.sin(o) * 0.45 + cross), -Math.cos(f), Math.sin(f)).applyQuaternion(chestQ).normalize(), chestQ); });
    // knocked flat
    this.fall = ease(this.fall, act === 'down' ? 1 : 0, 1 - Math.exp(-dt * 6)); this.body.rotation.x = -this.fall * 1.5; this.body.position.y = this.fall * 0.14;
  }
}

/** The same people sitting at the wheel, frozen into plain meshes. Origin at the hips; the head turns on its own. */
const seats = new Map<number, { torso: THREE.BufferGeometry; head: THREE.BufferGeometry; neck: THREE.Vector3; mat: THREE.Material }>();
export function seated(v: number) {
  if (!cast.length) return null; const key = v < 0 ? 0 : 1 + v % (cast.length - 1); let c = seats.get(key);
  if (!c) {
    const w = new Walker(v); w.act = 'sit'; for (let i = 0; i < 30; i++) w.pose(0.1, 0); w.root.updateMatrixWorld(true); let m!: THREE.SkinnedMesh; w.root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) m = o as THREE.SkinnedMesh; }); m.skeleton.update();
    const bone = (n: string) => m.skeleton.bones.findIndex((b) => b.name.replace(/_\d+$/, '') === n), hip = new V().setFromMatrixPosition(m.skeleton.bones[bone('hips')].matrixWorld), neck = new V().setFromMatrixPosition(m.skeleton.bones[bone('neck')].matrixWorld).sub(hip), P = m.geometry.attributes.position, SI = m.geometry.attributes.skinIndex, SW = m.geometry.attributes.skinWeight, ix = m.geometry.index!, out = new Float32Array(P.count * 3), p = new V(), H = new Set([bone('neck'), bone('head')]), isH = new Uint8Array(P.count);
    for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i); m.applyBoneTransform(i, p); p.applyMatrix4(m.matrixWorld).sub(hip); p.toArray(out, i * 3); let s = 0; for (let k = 0; k < 4; k++) if (H.has(SI.getComponent(i, k))) s += SW.getComponent(i, k); isH[i] = s > 0.5 ? 1 : 0; }
    const cut = (head: boolean) => { const map = new Map<number, number>(), pos: number[] = [], uv: number[] = [], q: number[] = [], U = m.geometry.attributes.uv; for (let t = 0; t < ix.count; t += 3) { const a = [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)]; if ((isH[a[0]] + isH[a[1]] + isH[a[2]] >= 2) !== head) continue; for (const i of a) { let n = map.get(i); if (n === undefined) { n = map.size; map.set(i, n); pos.push(out[i * 3] - (head ? neck.x : 0), out[i * 3 + 1] - (head ? neck.y : 0), out[i * 3 + 2] - (head ? neck.z : 0)); uv.push(U.getX(i), U.getY(i)); } q.push(n); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(q); g.computeVertexNormals(); return g; };
    c = { torso: cut(false), head: cut(true), neck, mat: m.material as THREE.Material }; w.dispose(); seats.set(key, c);
  }
  const group = new THREE.Group(), torso = new THREE.Mesh(c.torso, c.mat), head = new THREE.Mesh(c.head, c.mat); head.position.copy(c.neck); group.add(torso, head); return { group, head, torso };
}
