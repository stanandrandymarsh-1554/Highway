import type { Vehicle, Input } from './vehicle.ts';

export interface Pedals { gas: number; brake: number; steer: number; handbrake: number } // steer -1 (right) .. 1 (left)

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/**
 * Turns thumbs and arrow keys into what a real driver's hands and feet would do. This never touches the car's
 * physics; it only picks a road-wheel angle: full input asks for about the angle where the front tyres peak,
 * plus an optional share of the counter-steer the front wheels would find by themselves through caster.
 */
export class Driver {
  counter = 0.65; private hold = 0; out: Input = { throttle: 0, brake: 0, steer: 0, handbrake: 0 };

  update(car: Vehicle, p: Pedals, dt: number): Input {
    const s = car.spec, v = Math.abs(car.speed), o = this.out;
    const wb = s.cgToFront + s.cgToRear;
    const lim = Math.min(s.steerLock, wb * 10.5 * s.tireF.mu / Math.max(4, v * v) + s.tireF.slipPeakY * 0.95);
    let st = p.steer * lim;
    if (car.speed > 5) {
      const fb = car.beta + car.w[1] * s.cgToFront / Math.max(car.speed, 5); // direction the front axle is travelling
      const slide = clamp((Math.abs(car.beta) - 0.035) / 0.07, 0, 1);
      st += fb * this.counter * slide * (car.beta * car.w[1] < 0 ? 1 : 0.4);
    }
    // A hand on the wheel feels it go light when the front tyres reach their limit and stops winding on lock.
    // Turning further than that only makes the front slide wide, so hold the tyres just past their peak.
    if (car.speed > 4) {
      const way = car.beta + car.w[1] * s.cgToFront / car.speed, most = s.tireF.slipPeakY * 1.05;
      if (p.steer > 0) st = Math.min(st, Math.max(way, -0.1) + most); else if (p.steer < 0) st = Math.max(st, Math.min(way, 0.1) - most);
    }
    o.steer = clamp(st, -s.steerLock, s.steerLock);
    o.handbrake = p.handbrake;
    // automatic: brake pedal held at a standstill selects reverse, gas selects drive
    let gas = p.gas, brake = p.brake;
    if (car.auto) {
      const stopped = Math.abs(car.speed) < 0.6;
      if (car.gear > 0 && stopped && brake > 0.3 && gas < 0.05) { this.hold += dt; if (this.hold > 0.35) { car.gear = -1; this.hold = 0; } }
      else if (car.gear < 0 && gas > 0.1 && car.speed > -0.8) { car.gear = 1; this.hold = 0; }
      else this.hold = 0;
      if (car.gear < 0) [gas, brake] = [brake, gas];
    }
    o.throttle = gas; o.brake = brake;
    return o;
  }
}
