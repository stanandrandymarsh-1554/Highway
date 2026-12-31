import type { Input, Vehicle } from '../physics/vehicle.ts';
import { Driver } from '../physics/driver.ts';
import { INNER, LANE_END, LANES, OUTER } from './road.ts';

// What an ordinary driver does when something is about to hit them. Everything here is seen from that driver: s is metres along
// their own direction of travel, d is metres across it, left positive, so their three lanes are LANES and the desert is below -OUTER.

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export interface Body { s: number; d: number; vs: number; vd: number; /** Half width and length as they lie across the road. */ hw: number; hl: number; /** Someone on foot. */ soft?: boolean }

/** When two bodies would touch if both just carried on: seconds from now, or Infinity. pad: how close is too close, sideways. */
export function meet(a: Body, b: Body, pad = 0.15): number {
  const span = (p: number, v: number, r: number): [number, number] => { if (Math.abs(v) < 1e-3) return Math.abs(p) < r ? [-Infinity, Infinity] : [Infinity, Infinity]; const x = (-r - p) / v, y = (r - p) / v; return x < y ? [x, y] : [y, x]; };
  const [s0, s1] = span(b.s - a.s, b.vs - a.vs, a.hl + b.hl), [d0, d1] = span(b.d - a.d, b.vd - a.vd, a.hw + b.hw + pad), t0 = Math.max(s0, d0), t1 = Math.min(s1, d1); return t1 < Math.max(t0, 0) || t0 === Infinity ? Infinity : Math.max(0, t0); }

/** How hard you'd have to brake to stay out of the back of something. */
export const braking = (a: Body, b: Body) => { const gap = b.s - a.s - a.hl - b.hl, dv = a.vs - b.vs; return b.s > a.s && dv > 0 ? dv * dv / (2 * Math.max(0.3, gap)) : 0; };

/** Is this worth a fright? Returns the time left, or Infinity if it can be dealt with calmly. mirrors: whether they'd notice something from behind. */
export function danger(me: Body, o: Body, mirrors: boolean): number {
  const t = meet(me, o); if (t > 3.6) return Infinity; const front = o.s - me.s > me.hl, behind = me.s - o.s > me.hl, closing = me.vs - o.vs;
  if (behind) return mirrors && t < 1.7 ? t : Infinity; if (!front) return t < 2 && Math.abs(o.vd - me.vd) > 0.7 ? t : Infinity;
  if (o.vs < -3) return t; if (Math.abs(o.vd) > 2.5 && t < 2.6) return t; return closing > 3 && braking(me, o) > 5.2 && t < 3 ? t : Infinity; }

export interface Mind { /** 0 calm to 1 panicky: snatches at the wheel, picks badly, stamps on the brake. */ panic: number; /** Checks what's beside them before moving over. */ looks: boolean; /** Sees things coming from behind. */ mirrors: boolean; /** Seconds before they do anything. */ delay: number }
export function mind(r = Math.random): Mind { const lost = r() < 0.12, p = r(); return { panic: p * p, looks: r() < 0.78, mirrors: r() < 0.4, delay: 0.4 + 0.55 * r() ** 1.5 + (lost ? 0.5 + r() * 0.7 : 0) }; }

/** Places to go, and how little a driver likes them. */
const WAYS: [number, number][] = [[LANES[0], 0], [LANES[1], 0], [LANES[2], 0], [-(LANE_END + 1.6), 4], [-(INNER + 0.5), 10], [-(OUTER + 2.6), 17], [-(OUTER + 6.5), 25], [-INNER + 3.4, 24]];
/** The least bad way out. Returns where to steer for, and whether they still expect to be hit. */
export function choose(me: Body, threat: Body, rest: Body[], m: Mind, keep: number | null = null, r = Math.random): { d: number; doomed: boolean } {
  const t = meet(me, threat), T = t === Infinity ? 1.2 : t; let best = 1e9, out = { d: me.d, doomed: true };
  for (const [x, dislike] of [[me.d, 0] as [number, number], ...WAYS]) {
    const e = x - me.d, dist = Math.abs(e), tm = 0.12 + Math.sqrt(4 * dist / 5.4), k = dist < 0.05 ? 1 : clamp(T / tm, 0, 1), at = me.d + e * k * k * (3 - 2 * k); let cost = dislike + dist * 1.4 + m.panic * 26 * r() - (keep !== null && Math.abs(keep - x) < 0.6 ? 14 : 0);
    const need = me.hw + threat.hw + 0.25, left = need - Math.abs(at - (threat.d + threat.vd * T)), stops = dist < 0.6 && threat.vs > -1 && braking(me, threat) < 7.5; let hit = left > 0 && !stops; if (hit) cost += 55 + left * 30; else if (left > -0.6) cost += 4;
    if (m.looks) for (const o of rest) { const lat = Math.abs(x - o.d) < me.hw + o.hw + 0.3 && Math.abs(me.d - o.d) > me.hw + o.hw - 0.2; if (!lat) continue; const a = o.s - me.s, b = a + (o.vs - me.vs * 0.92) * (tm + 0.7), L = me.hl + o.hl + 1.5; if (Math.min(a, b) < L && Math.max(a, b) > -L) { cost += 46; hit = true; } }
    if (cost < best) { best = cost; out = { d: x, doomed: hit }; } }
  return out; }

export interface Sight { me: Body; /** Angle to the road, left positive, and the same for the way the car is really moving. */ psi: number; chi: number; v: number }
/** Hands and feet through the whole thing: get out of the way, then get the car back under control. */
export class Escape {
  phase: 'dodge' | 'gather' = 'dodge'; /** Been off the road or right up against it. */ shook = false; /** Wants to stop on the shoulder. */ pull = false; aim: number; t = 0; private since = 0; private hands = new Driver(); private late: number[] = []; private p = { gas: 0, brake: 0, steer: 0, handbrake: 0 }; private again = 0.35; worst = 0; m: Mind; private hard: boolean; /** Where to end up. */ home = LANES[2]; private easy: boolean; still = 0;
  constructor(m: Mind, aim: number, from: number, doomed: boolean) { this.m = m; this.aim = aim; this.hard = doomed || Math.abs(aim - from) < 0.6; this.hands.counter = 0.85 - m.panic * 0.6; this.easy = m.panic < 0.35; }
  /** threat: what they're running from, if it is still coming. */
  update(car: Vehicle, q: Sight, threat: Body | null, rest: Body[], dt: number): Input {
    const { me, v } = q, P = this.p; this.t += dt; this.worst = Math.max(this.worst, Math.abs(car.beta) * (v > 6 ? 1 : 0)); const off = me.d < -(OUTER + 0.3) || me.d > -INNER + 0.3; let top = 0, vmax: number; if (off) this.shook = true;
    if (this.phase === 'dodge') {
      const there = threat ? meet({ ...me, d: this.aim, vd: 0 }, threat, 0.1) : Infinity; this.again -= dt; if (threat && there < 2 && this.again <= 0 && meet(me, threat) > 0.45) { const c = choose(me, threat, rest, this.m, this.aim); this.aim = c.d; this.hard = c.doomed || Math.abs(c.d - me.d) < 0.6; this.again = 0.3 + this.m.panic * 0.3; }
      this.since = there < 2.2 ? 0 : this.since + dt; if (this.since > 0.3 + this.m.panic * 0.4 && this.t > 0.5) { this.phase = 'gather'; this.since = 0; } vmax = Math.min(7.6, 1.2 + v * 0.24) * (1 + this.m.panic * 0.25);
      const left = threat && threat.s > me.s && me.vs - threat.vs > 1 && Math.abs(threat.s - me.s) > me.hl + threat.hl ? (threat.s - me.s - me.hl - threat.hl) / (me.vs - threat.vs) : 0.4; vmax = Math.min(vmax, Math.max(1.7, Math.abs(this.aim - me.d) / Math.max(0.3, left * 0.6) * (1 + this.m.panic * 1.6))); } // no harder than there's need for, if you keep your head
    else { // straighten up; leave the road gently rather than wrenching the car back on
      this.since += dt; const free = (x: number) => !rest.some((o) => { const a = o.s - me.s, b = a + (o.vs - me.vs) * 3; return Math.abs(o.d - x) < me.hw + o.hw + 0.3 && Math.min(a, b) < me.hl + o.hl + 5 && Math.max(a, b) > -me.hl - o.hl - 5; });
      this.home = this.pull || off || me.d < -(LANE_END + 0.2) && !(this.since > 1 && free(LANES[2])) ? (me.d > -INNER - 1 ? LANES[0] : -(LANE_END + 1.5)) : me.d > -INNER - 1 ? LANES[0] : LANES.reduce((a, b) => (Math.abs(b - me.d) < Math.abs(a - me.d) ? b : a)); this.aim = off && v > 17 && this.easy ? me.d : this.home; top = off ? (this.easy ? 10 : 6) : this.pull ? clamp((me.d + LANE_END + 0.2) * 3, 0, 1) * 16 : 24; vmax = off ? 1.1 + v * 0.03 : 1.9; if (Math.abs(q.chi) > 0.5) vmax = 0; }
    const e = this.aim - me.d, want = clamp(Math.sign(e) * Math.min(vmax, Math.sqrt(2 * 4.6 * Math.abs(e)) * 0.85, Math.abs(e) * 2.6), -vmax, vmax), psi = Math.asin(clamp(want / Math.max(v, 4), -0.42, 0.42)), g = 1 + this.m.panic * 0.9, st = clamp((psi - (q.psi * 0.5 + q.chi * 0.5)) * (4.4 + v * 0.05) * g - car.w[1] * 0.3 * (1 - this.m.panic * 0.85), -1, 1);
    this.late.push(st); const lag = Math.round((0.04 + this.m.panic * 0.17) / Math.max(dt, 0.004)); while (this.late.length > lag + 1) this.late.shift(); P.steer = this.late[0]; P.handbrake = 0;
    if (this.phase === 'dodge') { const turn = Math.abs(e) > 0.7; P.gas = 0; P.brake = this.hard ? 1 : turn ? 0.18 + this.m.panic * 0.75 : 0.5; if (v < 7 && turn && threat && threat.vs < 0) { P.brake = 0; P.gas = 0.7; } if (v < 0.4) P.brake = 1; }
    else { const dv = top - v; P.brake = Math.abs(car.beta) > 0.3 ? 0.6 * this.m.panic : dv < -2 ? clamp(-dv * (this.easy ? 0.05 : 0.12), 0, off && this.easy ? 0.45 : 1) : 0; P.gas = dv > 0 && Math.abs(car.beta) < 0.2 ? clamp(dv * 0.08, 0.12, off ? 0.5 : 0.4) : 0; }
    this.still = v < 0.6 ? this.still + dt : 0; if (car.gear < 0) car.gear = 1; const i = this.hands.update(car, P, dt); if (car.gear < 0) { car.gear = 1; i.throttle = 0; i.brake = 1; } return i; }
}
