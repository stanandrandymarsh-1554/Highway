import type { Vehicle, Input } from './vehicle.ts';
import { Driver } from './driver.ts';
import { centerX, curvature, headingAt } from '../world/road.ts';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Drives a fully simulated car along the highway the way a person would: looks ahead, steers for a line, works the pedals. */
export class Pilot {
  private hands = new Driver(); private p = { gas: 0, brake: 0, steer: 0, handbrake: 0 }; private line: number | null = null; /** How much of the throttle this driver dares to use. */ nerve = 1;
  /** d: distance from the centre of the road to aim for; v: speed to hold, m/s; way: 1 with the player's traffic, -1 against. */
  drive(car: Vehicle, d: number, v: number, dt: number, way = 1): Input {
    const z = car.pos[2], sp = Math.max(car.speed, 0), here = (car.pos[0] - centerX(z)) * Math.cos(headingAt(z)); if (this.line === null) this.line = here;
    const rate = clamp(1.2 + sp * 0.075, 1.5, 4.6); this.line += clamp(d - this.line, -rate * dt, rate * dt); this.line = clamp(this.line, here - 3.4, here + 3.4); // a lane change is a smooth move, not a jump
    const la = Math.max(9, sp * 0.95), tz = z + la * way, h = headingAt(tz), tx = centerX(tz) + this.line / Math.cos(h), want = Math.atan2(tx - car.pos[0], tz - z), yaw = Math.atan2(car.R[6], car.R[8]), P = this.p;
    const going = sp > 6 ? Math.atan2(car.vel[0], car.vel[2]) : yaw, e = wrap(want - (yaw * 0.4 + (yaw + wrap(going - yaw)) * 0.6)); P.steer = clamp(e * (4.2 + sp * 0.035) - car.w[1] * 0.12, -1, 1);
    const grip = Math.min(car.spec.tireF.mu, car.spec.tireR.mu) * 5.6, vm = Math.min(v, Math.sqrt(grip / Math.max(1e-5, Math.abs(curvature(z + sp * way))))), dv = vm - sp;
    P.gas = dv > 0 ? clamp(dv * 0.5 + 0.25, 0, this.nerve) : clamp(0.25 + dv * 0.35, 0, 1); P.brake = clamp((-dv - 0.8) * 0.28, 0, 1); if (P.brake > 0) P.gas = 0; if (Math.abs(car.beta) > 0.25 && sp > 8) P.gas *= 0.3; if (car.gear < 0) { car.gear = 1; P.brake = 0; }
    return this.hands.update(car, P, dt); }
}
