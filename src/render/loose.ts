import * as THREE from 'three';
import type { Vehicle } from '../physics/vehicle.ts';
import { height } from '../world/road.ts';

/** Something that has just been torn off a car, waiting for the scene to pick it up. World = relative to the floating origin. */
export interface Torn { mesh: THREE.Mesh; vel: THREE.Vector3; wheel: number }
export const torn: Torn[] = [];
interface Bit { mesh: THREE.Mesh; x: number; y: number; z: number; v: THREE.Vector3; w: THREE.Vector3; pts: THREE.Vector3[]; I: THREE.Vector3; still: number; asleep: boolean; own: boolean }
const p = new THREE.Vector3(), a = new THREE.Vector3(), u = new THREE.Vector3(), j = new THREE.Vector3(), q = new THREE.Quaternion(), MAX = 40;

/** Bumpers, doors, bonnets and wheels lying about: small rigid bodies that tumble, slide, roll and stay where they stop. */
export class Loose {
  bits: Bit[] = []; private scene: THREE.Scene; constructor(scene: THREE.Scene) { this.scene = scene; }
  add(t: Torn, ox: number, oz: number) {
    const m = t.mesh, g = m.geometry; g.computeBoundingBox(); const b = g.boundingBox!, s = b.getSize(new THREE.Vector3()).multiplyScalar(0.5), c = b.getCenter(new THREE.Vector3()), pts: THREE.Vector3[] = []; if (!t.wheel) g.translate(-c.x, -c.y, -c.z); else c.set(0, 0, 0); m.position.add(c.applyQuaternion(m.quaternion)); m.castShadow = true; m.frustumCulled = true; g.computeBoundingSphere();
    if (t.wheel) for (let i = 0; i < 14; i++) for (const e of [-0.9, 0.9]) pts.push(new THREE.Vector3(e * s.x, Math.cos(i / 7 * Math.PI) * t.wheel, Math.sin(i / 7 * Math.PI) * t.wheel)); else { const P = g.attributes.position, far = new Map<string, number>(); for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i); const k = `${p.x > 0}${p.y > 0}${p.z > 0}`, l = p.x * p.x / (s.x * s.x + 0.01) + p.y * p.y / (s.y * s.y + 0.01) + p.z * p.z / (s.z * s.z + 0.01), o = far.get(k); if (o === undefined || l > (far.get(k + 'l') ?? 0)) { far.set(k, i); far.set(k + 'l', l); } } for (const [k, i] of far) if (!k.endsWith('l')) pts.push(new THREE.Vector3().fromBufferAttribute(P, i)); }
    const r = () => Math.random() - 0.5; this.bits.push({ mesh: m, x: m.position.x + ox, y: m.position.y, z: m.position.z + oz, v: t.vel.clone().add(p.set(r() * 1.6, 1 + Math.random() * 1.6, r() * 1.6)), w: new THREE.Vector3(r() * 5, r() * 5, r() * 5), pts, I: new THREE.Vector3((s.y ** 2 + s.z ** 2) / 3 + 0.01, (s.x ** 2 + s.z ** 2) / 3 + 0.01, (s.x ** 2 + s.y ** 2) / 3 + 0.01), still: 0, asleep: false, own: !t.wheel }); this.scene.add(m); while (this.bits.length > MAX) this.drop(0); }
  private drop(i: number) { const b = this.bits.splice(i, 1)[0]; this.scene.remove(b.mesh); if (b.own) b.mesh.geometry.dispose(); }
  clear() { while (this.bits.length) this.drop(0); }

  update(dt: number, ox: number, oz: number, cars: Vehicle[]) {
    for (let i = this.bits.length - 1; i >= 0; i--) { const b = this.bits[i], m = b.mesh;
      for (const c of cars) { const dx = b.x - c.pos[0], dz = b.z - c.pos[2], s = c.spec, f = dx * c.R[6] + dz * c.R[8], l = dx * c.R[0] + dz * c.R[2], hw = s.body.width / 2, v = Math.hypot(c.vel[0], c.vel[2]); if (v > 2 && b.y < c.pos[1] + 0.4 && f < s.cgToFront + s.body.front && f > 0 && Math.abs(l) < hw && b.v.x * c.R[6] + b.v.z * c.R[8] < c.vel[0] * c.R[6] + c.vel[2] * c.R[8] - 1.5) { const side = l > 0 ? 1 : -1, k = v * 0.3; b.v.set(c.vel[0] * 0.8 + c.R[0] * side * k, 0.6 + v * 0.05, c.vel[2] * 0.8 + c.R[2] * side * k); b.w.set(Math.random() * 6 - 3, side * 4, Math.random() * 6 - 3); b.asleep = false; b.still = 0; } }
      if (!b.asleep && dt > 0) { const n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n; for (let k = 0; k < n; k++) this.step(b, h); b.still = b.v.lengthSq() < 0.05 && b.w.lengthSq() < 0.12 ? b.still + dt : 0; if (b.still > 0.5) b.asleep = true; if (!Number.isFinite(b.x + b.y + b.z)) { this.drop(i); continue; } }
      m.position.set(b.x - ox, b.y, b.z - oz); if (m.position.lengthSq() > 9e5) this.drop(i); } }
  private step(b: Bit, h: number) {
    b.v.y -= 9.81 * h; const Q = b.mesh.quaternion; q.copy(Q).invert(); const I = (x: THREE.Vector3) => { x.applyQuaternion(q); x.x /= b.I.x; x.y /= b.I.y; x.z /= b.I.z; return x.applyQuaternion(Q); };
    for (const l of b.pts) { p.copy(l).applyQuaternion(Q); const g = height(b.x + p.x, b.z + p.z), d = g - (b.y + p.y); if (d <= 0) continue; u.copy(b.w).cross(p).add(b.v); const push = u.y < -0.9 ? -u.y * 0.25 : Math.min(1.2, d * 14); if (u.y >= push) continue; const im = (x: number, y: number, z: number) => { a.copy(p).cross(j.set(x, y, z)); const t = a.clone(); return 1 + I(a).dot(t); }; const N = (push - u.y) / im(0, 1, 0); this.hit(b, 0, N, 0, I); u.copy(b.w).cross(p).add(b.v); const t = Math.hypot(u.x, u.z); if (t > 1e-4) { const F = Math.min(0.55 * N, t / im(u.x / t, 0, u.z / t)); this.hit(b, -u.x / t * F, 0, -u.z / t * F, I); } }
    b.w.multiplyScalar(1 - 0.5 * h); b.x += b.v.x * h; b.y += b.v.y * h; b.z += b.v.z * h; const w = b.w.length(); if (w > 1e-5) Q.premultiply(q.setFromAxisAngle(a.copy(b.w).divideScalar(w), w * h)).normalize(); }
  private hit(b: Bit, x: number, y: number, z: number, I: (v: THREE.Vector3) => THREE.Vector3) { b.v.x += x; b.v.y += y; b.v.z += z; b.w.add(I(a.copy(p).cross(j.set(x, y, z)))); }
}
