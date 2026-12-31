import * as THREE from 'three';
import type { Vehicle } from '../physics/vehicle.ts';
import { height } from '../world/road.ts';

export const VIEWS = ['Chase', 'Far', 'Hood', 'Cockpit'] as const;
export class CameraRig {
  cam = new THREE.PerspectiveCamera(55, 1, 0.12, 24000); view = 0; orbit = false; side = 0; orbitA = 2.5; orbitE = 0.1; orbitR = 6.2;
  private yaw = 0; private pitch = 0; private g = new THREE.Vector3(); private y = 0; private init = false; private t = 0; private look = 0;
  reset() { this.init = false; }

  update(car: Vehicle, dt: number, ox: number, oz: number, scrape: number) {
    const R = car.R, c = this.cam, portrait = c.aspect < 1, v = Math.max(0, car.speed); this.t += dt;
    const P = new THREE.Vector3(car.pos[0] - ox, car.pos[1], car.pos[2] - oz), F = new THREE.Vector3(R[6], R[7], R[8]), U = new THREE.Vector3(R[3], R[4], R[5]);
    const k = 1 - Math.exp(-dt * 7); this.g.x += (car.ay - this.g.x) * k; this.g.y += (car.az - 9.81 - this.g.y) * k; this.g.z += (car.ax - this.g.z) * k;
    const spd = Math.hypot(car.vel[0], car.vel[2]);
    let heading = Math.atan2(F.x, F.z); if (car.speed > 4 && R[4] > 0.5) { let d = Math.atan2(car.vel[0], car.vel[2]) - heading; d = Math.atan2(Math.sin(d), Math.cos(d)); heading += d * 0.55 * Math.min(1, (spd - 4) / 8); }
    if (!this.init) { this.yaw = heading; this.y = P.y; this.pitch = 0; this.init = true; }
    let dy = heading - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.yaw += dy * (1 - Math.exp(-dt * (4 + spd * 0.12))); this.y += (P.y - this.y) * (1 - Math.exp(-dt * 11));
    let fov = 50;
    if (this.orbit) {
      const r = this.orbitR * (portrait ? 1.55 : 1), a = this.orbitA + Math.atan2(F.x, F.z), y = Math.sin(this.orbitE) * r; c.position.set(P.x + Math.sin(a) * Math.cos(this.orbitE) * r, P.y + y, P.z + Math.cos(a) * Math.cos(this.orbitE) * r);
      c.position.y = Math.max(c.position.y, height(c.position.x + ox, c.position.z + oz) + 0.3); c.up.set(0, 1, 0);
      const right = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(portrait ? 0 : this.side); // leave room for the panel
      c.lookAt(P.x + right.x, P.y + (portrait ? -0.95 : 0.05), P.z + right.z); fov = 42;
    } else if (this.view < 2) {
      const far = this.view === 1, D = (far ? 7.6 : 5.5) + this.g.z * 0.028 + Math.min(1, v / 80) * 0.5, H = (far ? 2.05 : 1.32); const s = Math.sin(this.yaw), q = Math.cos(this.yaw);
      this.pitch += (F.y - this.pitch) * (1 - Math.exp(-dt * 4));
      c.position.set(P.x - s * D, this.y + H - this.pitch * D * 0.8, P.z - q * D); c.position.y = Math.max(c.position.y, height(c.position.x + ox, c.position.z + oz) + 0.45);
      c.up.set(-q * this.g.x * 0.0022, 1, s * this.g.x * 0.0022); c.lookAt(P.x + s * 6, this.y + 0.42 + this.pitch * 7, P.z + q * 6); fov = 50 + 17 * Math.min(1, v / 75);
    } else {
      const cock = this.view === 3; this.look += ((Math.abs(car.beta) > 0.02 ? car.beta : 0) * 0.5 + car.steer * 0.35 - this.look) * (1 - Math.exp(-dt * 5));
      const e = cock ? [-this.g.x * 0.0025, 0.99, 0.42 - this.g.z * 0.004] : [0, 1.0, 1.72], h = car.spec.cgHeight, off = car.spec.cgToFront - 1.486, L = new THREE.Vector3(R[0], R[1], R[2]);
      const bob = cock ? Math.max(-0.02, Math.min(0.02, this.g.y * 0.0022)) : 0;
      c.position.copy(P).addScaledVector(L, e[0]).addScaledVector(U, e[1] - h - bob).addScaledVector(F, e[2] + off);
      const dir = F.clone().multiplyScalar(Math.cos(this.look)).addScaledVector(L, Math.sin(this.look)).addScaledVector(U, cock ? -0.045 : -0.05); c.up.copy(U).lerp(new THREE.Vector3(0, 1, 0), cock ? 0.35 : 0).normalize(); c.lookAt(c.position.clone().add(dir)); fov = (cock ? 62 : 56) + 12 * Math.min(1, v / 75);
    }
    const sh = this.orbit ? 0 : Math.min(1, v / 85) ** 2 * 0.0035 + scrape * 0.03 + (car.wheels[0].g.loose > 0.3 ? Math.min(1, v / 25) * 0.008 : 0);
    if (sh > 0) { const t = this.t; c.rotateX(sh * (Math.sin(t * 61) + Math.sin(t * 37)) * 0.5); c.rotateY(sh * (Math.sin(t * 53 + 1) + Math.sin(t * 29)) * 0.35); }
    if (portrait) fov = Math.min(88, fov * 1.32);
    if (Math.abs(c.fov - fov) > 0.02) { c.fov += (fov - c.fov) * Math.min(1, dt * 5); c.updateProjectionMatrix(); }
  }
}
