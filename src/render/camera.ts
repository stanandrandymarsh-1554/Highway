import * as THREE from 'three';
import type { Vehicle } from '../physics/vehicle.ts';
import { height } from '../world/road.ts';

export const VIEWS = ['Chase', 'Far', 'Hood', 'Cockpit'] as const;
export class CameraRig {
  cam = new THREE.PerspectiveCamera(55, 1, 0.12, 24000); view = 0; orbit = false; side = 0; orbitA = 2.5; orbitE = 0.1; orbitR = 6.2;
  size = { L: 4.1, W: 1.7, H: 1.35, fo: 0.8, wb: 2.6, R: 0.3 }; eye: [number, number, number] = [0, 1, -1.5]; person: { x: number; y: number; z: number; yaw: number; moving: boolean; work: number } | null = null; /** Where the walking camera looks; walking is relative to it. */ walkYaw = 0; private walkE = 0.12; private dist = 3.4; solids: { x: number; z: number; yaw: number; hw: number; hl: number }[] = []; /** Ceiling height when indoors. */ roof = Infinity;
  /** Free look on top of whichever view is active; drifts back once you let go and drive on. */
  lookA = 0; lookE = 0; /** Shaken by a crash, 0 to 1. */ jolt = 0; held = false; private idle = 0;
  drag(dx: number, dy: number) { if (this.person) { this.walkYaw -= dx; this.walkE = Math.max(-0.35, Math.min(1.0, this.walkE + dy)); this.idle = 0; return; } this.lookA -= dx; this.lookA = Math.atan2(Math.sin(this.lookA), Math.cos(this.lookA)); this.lookE = Math.max(-0.7, Math.min(1.1, this.lookE + dy)); this.idle = 0; }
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
    let fov = 50; this.idle += this.held ? -this.idle : dt; if (!this.held && this.idle > (spd > 3 ? 0.9 : 6)) { const q = Math.exp(-dt * 3.2); this.lookA *= q; this.lookE *= q; }
    const la = this.lookA, le = this.lookE;
    if (this.person) { // over the shoulder on foot
      const m = this.person; if (m.moving && this.idle > 1.2) { const d = Math.atan2(Math.sin(m.yaw - this.walkYaw), Math.cos(m.yaw - this.walkYaw)); if (Math.abs(d) < 2.3) this.walkYaw += d * (1 - Math.exp(-dt * 0.9)); }
      const a = this.walkYaw, el = this.walkE, sh = m.work ? 0 : 0.38, tx = m.x - Math.cos(a) * sh, tz = m.z + Math.sin(a) * sh, ty = m.y + (m.work === 1 ? 1.15 : 1.5), want = m.work === 2 ? 5.2 : m.work ? 2.6 : this.roof < 1e6 ? (portrait ? 2.9 : 2.5) : portrait ? 4.2 : 3.3; let D = want;
      for (let i = 1; i <= 10; i++) { const q = want * i / 10, x = tx - Math.sin(a) * q * Math.cos(el) + ox, z = tz - Math.cos(a) * q * Math.cos(el) + oz; if (this.solids.some((b) => { const s = Math.sin(b.yaw), k = Math.cos(b.yaw), u = (x - b.x) * k - (z - b.z) * s, w = (x - b.x) * s + (z - b.z) * k; return Math.abs(u) < b.hw + 0.2 && Math.abs(w) < b.hl + 0.2; })) { D = Math.max(0.7, q - want / 10); break; } }
      this.dist = D < this.dist ? D : this.dist + (D - this.dist) * (1 - Math.exp(-dt * 4)); D = this.dist; c.position.set(tx - Math.sin(a) * D * Math.cos(el), ty + Math.sin(el) * D, tz - Math.cos(a) * D * Math.cos(el)); c.position.y = Math.max(c.position.y, height(c.position.x + ox, c.position.z + oz) + 0.25); c.position.y = Math.min(c.position.y, this.roof); c.up.set(0, 1, 0); c.lookAt(tx, ty, tz); const fv = portrait ? 66 : 54; if (Math.abs(c.fov - fv) > 0.1) { c.fov = fv; c.updateProjectionMatrix(); } return; }
    if (this.orbit) {
      const r = this.orbitR * (0.42 + this.size.L * 0.135) * (portrait ? 1.55 : 1), a = this.orbitA + Math.atan2(F.x, F.z), y = Math.sin(this.orbitE) * r; c.position.set(P.x + Math.sin(a) * Math.cos(this.orbitE) * r, P.y + y, P.z + Math.cos(a) * Math.cos(this.orbitE) * r);
      c.position.y = Math.max(c.position.y, height(c.position.x + ox, c.position.z + oz) + 0.3); c.up.set(0, 1, 0);
      const right = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(portrait ? 0 : this.side); // leave room for the panel
      c.lookAt(P.x + right.x, P.y + (portrait ? -0.95 : 0.05), P.z + right.z); fov = 42;
    } else if (this.view < 2) {
      const far = this.view === 1, D = this.size.L / 2 + (far ? 5.9 : 3.7) + this.g.z * 0.028 + Math.min(1, v / 80) * 0.5, H = (far ? 1.65 : 0.93) + this.size.H * 0.8 - car.spec.cgHeight; const s = Math.sin(this.yaw + la), q = Math.cos(this.yaw + la), ce = Math.cos(Math.max(0, le)), up = Math.sin(Math.max(-0.12, le)) * D, back = Math.cos(la);
      this.pitch += (F.y - this.pitch) * (1 - Math.exp(-dt * 4));
      c.position.set(P.x - s * D * ce, this.y + H - this.pitch * D * 0.8 * back + up, P.z - q * D * ce); c.position.y = Math.max(c.position.y, height(c.position.x + ox, c.position.z + oz) + 0.45);
      c.up.set(-q * this.g.x * 0.0022, 1, s * this.g.x * 0.0022); const ah = 6 * Math.max(0, 1 - Math.abs(la) * 1.4 - Math.max(0, le) * 1.4); c.lookAt(P.x + s * ah, this.y + this.size.H * 0.32 + this.pitch * ah * 1.15, P.z + q * ah); fov = 50 + 17 * Math.min(1, v / 75);
    } else {
      const cock = this.view === 3; this.look += ((Math.abs(car.beta) > 0.02 ? car.beta : 0) * 0.5 + car.steer * 0.35 - this.look) * (1 - Math.exp(-dt * 5));
      const E = this.eye, e = cock ? [E[0] - this.g.x * 0.0025, E[1], E[2] - this.g.z * 0.004] : [0, this.size.H * 0.66 + 0.24, E[2] + 1.25], h = car.spec.cgHeight, off = car.spec.cgToFront, L = new THREE.Vector3(R[0], R[1], R[2]);
      const bob = cock ? Math.max(-0.02, Math.min(0.02, this.g.y * 0.0022)) : 0;
      c.position.copy(P).addScaledVector(L, e[0]).addScaledVector(U, e[1] - h - bob).addScaledVector(F, e[2] + off);
      const dir = F.clone().multiplyScalar(Math.cos(this.look + la)).addScaledVector(L, Math.sin(this.look + la)).addScaledVector(U, (cock ? -0.06 : -0.05) - Math.tan(Math.max(-0.6, Math.min(0.6, le)))); c.up.copy(U).lerp(new THREE.Vector3(0, 1, 0), cock ? 0.35 : 0).normalize(); c.lookAt(c.position.clone().add(dir)); fov = (cock ? 62 : 56) + 12 * Math.min(1, v / 75);
    }
    this.jolt *= Math.exp(-dt * 4.5); const sh = this.orbit ? 0 : this.jolt * 0.05 + Math.min(1, v / 85) ** 2 * 0.0035 + scrape * 0.03 + (car.wheels[0].g.loose > 0.3 ? Math.min(1, v / 25) * 0.008 : 0);
    if (sh > 0) { const t = this.t; c.rotateX(sh * (Math.sin(t * 61) + Math.sin(t * 37)) * 0.5); c.rotateY(sh * (Math.sin(t * 53 + 1) + Math.sin(t * 29)) * 0.35); }
    if (portrait) fov = Math.min(88, fov * 1.32);
    if (Math.abs(c.fov - fov) > 0.02) { c.fov += (fov - c.fov) * Math.min(1, dt * 5); c.updateProjectionMatrix(); }
  }
}
