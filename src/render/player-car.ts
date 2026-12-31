import * as THREE from 'three';
import type { Vehicle } from '../physics/vehicle.ts';
import { makeCar, contactShadow, type CarVisual } from '../cars/visual.ts';

/** Front axle on the ground, which is where the models have their origin. */
export function axleOf(car: Vehicle) { const R = car.R, h = car.spec.cgHeight, a = car.spec.cgToFront; return { x: car.pos[0] - R[3] * h + R[6] * a, y: car.pos[1] - R[4] * h + R[7] * a, z: car.pos[2] - R[5] * h + R[8] * a, yaw: Math.atan2(R[6], R[8]) }; }
const M = new THREE.Matrix4();
/** Draw a car exactly where its physics says it is, dents included. */
export function poseCar(v: CarVisual, car: Vehicle, ox: number, oz: number, spin: number[]) {
  const R = car.R, o = axleOf(car); M.set(R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, 0, 0, 0, 1); v.root.quaternion.setFromRotationMatrix(M); v.root.position.set(o.x - ox, o.y, o.z - oz); v.bend(car); for (let i = 0; i < 4; i++) v.wheel(i, car.wheels[i].q + car.spec.cgHeight, car.wheels[i].steer, spin[i]); return o;
}

/** The player's current car: swaps bodies and follows the physics exactly. */
export class PlayerCar {
  vis!: CarVisual; private scene: THREE.Scene; private blob = contactShadow(); private m = new THREE.Matrix4(); private X = new THREE.Vector3(); private F = new THREE.Vector3(); private N = new THREE.Vector3();
  constructor(scene: THREE.Scene) { this.scene = scene; scene.add(this.blob); }
  swap(id: string, hex: string) { if (this.vis) { this.scene.remove(this.vis.root); this.vis.dispose(); } this.vis = makeCar(id, true); this.vis.close?.(true); this.vis.setPaint(hex); this.vis.setDriver(-1); this.scene.add(this.vis.root); const s = this.vis.size; this.blob.scale.set(s.W * 1.42, 1, s.L * 1.24); }
  origin(car: Vehicle) { return axleOf(car); }
  sync(car: Vehicle, ox: number, oz: number, spin: number[], brake: boolean) {
    const R = car.R, s = car.spec, v = this.vis, o = poseCar(v, car, ox, oz, spin); v.steering(car.steer * s.steerRatio * 0.6); v.lamps(brake ? 1.7 : 0.22, 0.7, 0);
    let cy = 0, on = false; for (const w of car.wheels) { cy += w.py / 4; on ||= w.contact; } const g = car.wheels[0].g, k = v.size.fo - v.size.L / 2; this.blob.visible = on && R[4] > 0.8; this.blob.position.set(o.x + R[6] * k - ox, cy + 0.012, o.z + R[8] * k - oz);
    this.F.set(R[6], R[7], R[8]); this.N.set(g.nx, g.ny, g.nz); this.X.crossVectors(this.N, this.F).normalize(); this.F.crossVectors(this.X, this.N); this.blob.quaternion.setFromRotationMatrix(this.m.makeBasis(this.X, this.N, this.F));
  }
}
