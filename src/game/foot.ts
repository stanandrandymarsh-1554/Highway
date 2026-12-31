import type * as THREE from 'three';
import { Person, type Npc, type Traffic } from '../world/traffic.ts';
import type { CarVisual } from '../cars/visual.ts';
import { SECURITY, type LockGame } from './locks.ts';

export interface Mine { x: number; z: number; yaw: number; vis: CarVisual }
export type Near = { kind: 'mine' } | { kind: 'open' | 'locked'; car: Npc } | null;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The player out of the car: walking, bumping into things, breaking in, being chased off or knocked over. */
export class OnFoot {
  me: Person; near: Near = null; job: { car: Npc; phase: 'door' | 'start'; slips: number } | null = null; private vx = 0; private vz = 0; private fx = 0; private fz = 0; private barred = new Map<Npc, number>(); private t = 0; private stepT = 0;
  private traffic: Traffic; private lock: LockGame; private ev: { take(c: Npc): void; say(s: string, ms?: number): void; click(): void; foot(run: boolean): void; alarm(): void };
  constructor(scene: THREE.Scene, traffic: Traffic, lock: LockGame, ev: OnFoot['ev'], mine: Mine) {
    this.traffic = traffic; this.lock = lock; this.ev = ev; const me = this.me = new Person(-1, null, scene), d = traffic.doorOf(mine); me.manual = 0; me.x = d.x; me.z = d.z; me.yaw = mine.yaw + Math.PI / 2; traffic.own = mine; traffic.people.push(me); this.push(mine);
    traffic.onHit = (vx, vz) => { if (me.down > 0) return; this.quit(); if (Math.hypot(vx, vz) < 3) { this.fx = vx * 1.4; this.fz = vz * 1.4; return; } me.knock(vx, vz); this.vx = this.vz = this.fx = this.fz = 0; ev.say('Watch the traffic', 2200); };
    traffic.onCaught = (p) => { const c = this.job?.car; if (!c || p.car !== c) return; this.quit(); this.barred.set(c, this.t + 20); const dx = me.x - p.x, dz = me.z - p.z, r = Math.hypot(dx, dz) || 1; this.fx = dx / r * 4; this.fz = dz / r * 4; ev.say('The owner caught you. Clear off and try later.', 3200); };
  }
  /** Leaves the world, e.g. when getting into a car. */
  end() { this.quit(); this.traffic.drop(this.me); this.traffic.own = null; this.traffic.onHit = this.traffic.onCaught = () => {}; }
  /** Drop whatever break-in is under way. */
  quit() { const j = this.job; if (!j) return; this.job = null; this.lock.stop(); if (this.me.inside) { this.me.inside = false; const d = this.traffic.doorOf(j.car); this.me.x = d.x; this.me.z = d.z; j.car.vis.setDriver(null); } this.me.act = 'none'; }
  private push(_: Mine) { for (let i = 0; i < 6; i++) this.collide(); }
  private collide() { const m = this.me, R = 0.27; for (const b of this.traffic.solids(m.x, m.z)) { const s = Math.sin(b.yaw), c = Math.cos(b.yaw), dx = m.x - b.x, dz = m.z - b.z, u = dx * c - dz * s, w = dx * s + dz * c, pu = b.hw + R - Math.abs(u), pw = b.hl + R - Math.abs(w); if (pu <= 0 || pw <= 0) continue; const nu = pu < pw ? Math.sign(u || 1) * pu : 0, nw = pu < pw ? 0 : Math.sign(w || 1) * pw; m.x += nu * c + nw * s; m.z += -nu * s + nw * c; } }

  begin() { // start on the door of the car next to you
    const n = this.near; if (this.job || !n || n.kind !== 'locked') return; const c = n.car, m = this.me; if ((this.barred.get(c) ?? 0) > this.t) { this.ev.say('They are watching this one. Give it a minute.', 2200); return; }
    const d = this.traffic.doorOf(c); this.job = { car: c, phase: 'door', slips: 0 }; m.x = d.x; m.z = d.z; m.yaw = c.yaw - Math.PI / 2; this.vx = this.vz = 0; m.act = 'bench'; const S = SECURITY[c.id]; this.lock.begin(S.door, () => this.inside(), () => this.slip(), this.ev.click); }
  private inside() { const j = this.job; if (!j) return; j.phase = 'start'; this.me.inside = true; this.me.act = 'none'; j.car.vis.setDriver(-1); this.me.x = j.car.bx; this.me.z = j.car.bz; if (j.car.alarm <= 0) this.ev.say('Door open', 1200); this.lock.begin(SECURITY[j.car.id].start, () => { const c = j.car; this.job = null; this.ev.take(c); }, () => this.slip(), this.ev.click); }
  private slip() { const j = this.job; if (!j) return; const S = SECURITY[j.car.id]; j.slips++; if (j.slips === S.slack + 1 || j.slips > S.slack && j.slips % 2 === 0) { const came = this.traffic.raise(j.car, S.alarm); if (S.alarm && j.slips === S.slack + 1) this.ev.alarm(); if (came) this.ev.say(S.alarm ? 'The alarm is going off. The owner is coming.' : 'You were heard. The owner is coming.', 2600); } }

  update(dt: number, stick: [number, number], run: boolean, cam: number) {
    const m = this.me; this.t += dt; if (this.job && !this.traffic.cars.includes(this.job.car)) { this.job = null; this.lock.stop(); m.inside = false; m.act = 'none'; } if (this.job && this.job.car.mode !== 'parked') this.quit();
    if (this.job) { m.manual = 0; this.near = null; return; }
    const q = Math.hypot(stick[0], stick[1]), k = Math.min(1, q), sp = q < 0.12 || m.down > 0 ? 0 : run || q > 0.93 ? 4.9 : 0.5 + 1.35 * k, a = cam + Math.atan2(-stick[0], stick[1]), tx = sp ? Math.sin(a) * sp : 0, tz = sp ? Math.cos(a) * sp : 0, e = 1 - Math.exp(-dt * (sp ? 8 : 12)); this.vx += (tx - this.vx) * e; this.vz += (tz - this.vz) * e;
    const f = Math.exp(-dt * 2.6); this.fx *= f; this.fz *= f; if (m.walk.doll) { this.near = null; return; } const ox = m.x, oz = m.z; m.x += (this.vx + this.fx) * dt; m.z += (this.vz + this.fz) * dt; this.collide(); this.collide();
    for (const p of this.traffic.people) if (p !== m && !p.inside && p.down <= 0) { const dx = m.x - p.x, dz = m.z - p.z, r = Math.hypot(dx, dz); if (r < 0.5 && r > 1e-3) { m.x += dx / r * (0.5 - r); m.z += dz / r * (0.5 - r); } }
    const v = Math.hypot(this.vx, this.vz), moved = Math.hypot(m.x - ox, m.z - oz) / Math.max(dt, 1e-3); m.manual = v > 0.15 ? Math.min(v, moved + 0.4) : 0; if (v > 0.25 && m.down <= 0) m.yaw += wrap(Math.atan2(this.vx, this.vz) - m.yaw) * Math.min(1, dt * 11);
    if (m.manual > 0.5) { this.stepT -= dt * (m.manual > 2.6 ? 3.0 : 0.75 + m.manual * 0.75); if (this.stepT <= 0) { this.stepT = 1; this.ev.foot(m.manual > 2.6); } }
    // what is within reach
    this.near = null; if (m.down > 0) return; const o = this.traffic.own; if (o) { const d = this.traffic.doorOf(o), S = o.vis.size, c = S.fo - S.L / 2; if (Math.hypot(d.x - m.x, d.z - m.z) < 1.7 || Math.hypot(o.x + Math.sin(o.yaw) * c - m.x, o.z + Math.cos(o.yaw) * c - m.z) < S.W / 2 + 1) this.near = { kind: 'mine' }; }
    const c = this.traffic.candidate(m.x, m.z, 1.25); if (c && !this.near) this.near = { kind: c.abandoned ? 'open' : 'locked', car: c };
  }
}
