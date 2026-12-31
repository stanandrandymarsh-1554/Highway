import * as THREE from 'three';
import { CARS } from '../physics/spec.ts';
import type { Vehicle } from '../physics/vehicle.ts';
import { DESIGNS } from '../cars/designs.ts';
import { makeCar, conceptReady, type CarVisual } from '../cars/visual.ts';
import { Walker, type Act } from '../cars/walker.ts';
import { centerX, headingAt, height, nearestStop, slopeX, LANES, LANE_W, OUTER, LANE_END } from './road.ts';
import { sitePoint, type Stops, type Site, type Stall, type Box } from './stops.ts';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const MIX = ['hatch', 'sedan', 'sedan', 'sedan', 'cruiser', 'pickup', 'pickup', 'pickup', 'suv', 'suv', 'suv', 'van', 'van', 'coupe', 'muscle', 'flat6'];
type Mode = 'lane' | 'path' | 'parked' | 'wreck';
interface PathPt { x: number; z: number; v: number }

/** Planar rigid body used for contact between cars. */
interface Body { x: number; z: number; yaw: number; hw: number; hl: number; m: number; I: number; vx: number; vz: number; w: number; hit?(jx: number, jz: number, px: number, pz: number, dv: number): void; push?(dx: number, dz: number): void }

let uid = 0;
export class Npc {
  id: string; vis: CarVisual; hex: string; who = Math.floor(Math.random() * 60); mode: Mode = 'lane'; n = uid++; dir = 1; lane = 1; d = 0; vd = 0; x = 0; z = 0; yaw = 0; v = 28; v0 = 30; a = 0; vx = 0; vz = 0; w = 0; spin = 0; steer = 0;
  think = Math.random(); blink = 0; blinkT = 0; honk = 0; swerve = 0; timer = 0; pitch = 0; roll = 0; hazard = false; path: PathPt[] = []; pi = 0; rev = false; site: Site | null = null; stall: Stall | null = null; owner: Person | null = null; visit: Site | null = null; leaving = false; alarm = 0; dist = 0; abandoned = false; hw: number; hl: number; cz: number; m: number;
  constructor(id: string, hex?: string) { this.id = id; this.vis = makeCar(id, false); this.hex = hex ?? pick(DESIGNS.find((q) => q.id === id)?.colors ?? ['#a31508', '#c79a06', '#0b2f77', '#d9d3c4']); this.vis.setPaint(this.hex); const s = this.vis.size; this.hw = s.W / 2; this.hl = s.L / 2; this.cz = s.fo - s.L / 2; this.m = CARS[id].mass; }
  /** Body centre (x, z refer to the front axle, like the model). */
  get bx() { return this.x + Math.sin(this.yaw) * this.cz; } get bz() { return this.z + Math.cos(this.yaw) * this.cz; }
}

export class Person {
  walk: Walker; x = 0; z = 0; yaw = 0; route: { x: number; z: number }[] = []; speed = 1.4; wait = 0; angry = 0; inside = false; car: Npc | null; v: number; y = 0; act: Act = 'none'; face: number | null = null;
  /** People with nowhere to drive: they wander between spots around a stop, or hike along the road. */
  stroll: { site: Site | null; mate: Person | null; dir: number } | null = null; guard = 0; down = 0; retry = 0; /** Set for the player, who is moved by the controls. */ manual: number | null = null; private gone = 0; private sp = 0;
  constructor(v: number, car: Npc | null, scene: THREE.Scene) { this.v = v; this.car = car; this.walk = new Walker(v); this.speed = 1.25 + Math.random() * 0.3; scene.add(this.walk.root); }
  step(dt: number, ox: number, oz: number, cam: THREE.Vector3) {
    let sp = this.manual ?? 0; const t = this.route[0]; if (this.down > 0) { this.down -= dt; sp = 0; } else if (t && !this.inside && this.manual === null) { const dx = t.x - this.x, dz = t.z - this.z, r = Math.hypot(dx, dz); if (r < 0.15) this.route.shift(); else { sp = Math.min(this.speed, r / Math.max(dt, 1e-3)); this.x += dx / r * sp * dt; this.z += dz / r * sp * dt; const q = Math.atan2(dx, dz); this.yaw += wrap(q - this.yaw) * Math.min(1, dt * 8); } } else if (this.face !== null && this.manual === null) this.yaw += wrap(this.face - this.yaw) * Math.min(1, dt * 5);
    if (this.angry > 0) this.angry -= dt; const W = this.walk, r = W.root; const far = Math.hypot(this.x - ox - cam.x, this.z - oz - cam.z); r.visible = !this.inside && far < 260; if (!r.visible) return;
    this.y = height(this.x, this.z) + 0.03; r.position.set(this.x - ox, this.y, this.z - oz); r.rotation.y = this.yaw; this.sp += (sp - this.sp) * Math.min(1, dt * 12); W.act = this.down > 0 ? 'down' : this.manual === null && this.angry > 0 && sp < 0.3 ? 'angry' : this.act === 'phone' || sp < 0.2 || this.manual !== null ? this.act : 'none'; this.gone += dt; if (far < 60 || this.gone > 0.066) { W.pose(this.gone, this.sp); this.gone = 0; }
  }
}
export interface TrafficSound { horn(gain: number, pan: number, pitch: number): void; crash(force: number): void; thud(): void }

export class Traffic {
  cars: Npc[] = []; people: Person[] = []; private scene: THREE.Scene; private stops: Stops; private snd: TrafficSound; private spawnT = 0; density = 1; private t = 0; nearest = 1e9; /** The player while on foot. */ me: Person | null = null; onHit: (vx: number, vz: number) => void = () => {}; onCaught: (p: Person) => void = () => {};
  constructor(scene: THREE.Scene, stops: Stops, snd: TrafficSound) { this.scene = scene; this.stops = stops; this.snd = snd; }

  private add(c: Npc) { this.cars.push(c); this.scene.add(c.vis.root); return c; }
  remove(c: Npc) { const i = this.cars.indexOf(c); if (i >= 0) this.cars.splice(i, 1); this.scene.remove(c.vis.root); c.vis.dispose(); if (c.stall) c.stall.taken = null; }
  drop(p: Person) { const i = this.people.indexOf(p); if (i >= 0) this.people.splice(i, 1); this.scene.remove(p.walk.root); p.walk.dispose(); for (const o of this.people) if (o.stroll?.mate === p) o.stroll.mate = null; }
  /** Make room, e.g. when the player's car is put back on the road. */
  clear(x: number, z: number, r: number) { for (const c of [...this.cars]) if (c.mode !== 'parked' && Math.hypot(c.x - x, c.z - z) < r) { if (c.owner) this.drop(c.owner); this.remove(c); } }

  spawnLane(dir: number, z: number, lane = Math.floor(Math.random() * 3)) {
    for (const c of this.cars) if (c.mode !== 'parked' && c.dir === dir && c.lane === lane && Math.abs(c.z - z) < 38) return null;
    const c = new Npc(pick(MIX)); c.dir = dir; c.lane = lane; c.d = LANES[lane] * dir; c.z = z; const base = [35.5, 32, 28.5][lane]; c.v0 = base + (Math.random() - 0.5) * 4 + (['coupe', 'flat6', 'muscle'].includes(c.id) ? 2.5 : 0); c.v = c.v0 * 0.95; c.vis.setDriver(c.who); this.placeLane(c); return this.add(c);
  }
  private placeLane(c: Npc) { const h = headingAt(c.z); c.x = centerX(c.z) + c.d / Math.cos(h); const slip = Math.atan2(c.vd, Math.max(c.v, 4)); c.yaw = (c.dir > 0 ? h : h + Math.PI) + slip; c.vx = Math.sin(c.yaw) * c.v; c.vz = Math.cos(c.yaw) * c.v; }

  populate(pz: number) { for (let i = 0; i < 40 && this.count(1) < 15 * this.density; i++) { const z = pz + (Math.random() < 0.75 ? 70 + Math.random() * 800 : -90 - Math.random() * 250); this.spawnLane(1, z); } for (let i = 0; i < 30 && this.count(-1) < 10 * this.density; i++) this.spawnLane(-1, pz - 200 + Math.random() * 1100); }
  private count(dir: number) { let n = 0; for (const c of this.cars) if (c.dir === dir && c.mode !== 'parked') n++; return n; }
  /** Park a car somewhere in particular; also used for the car the player abandons. */
  park(id: string, x: number, z: number, yaw: number, hex?: string) { const c = new Npc(id, hex); c.mode = 'parked'; c.x = x; c.z = z; c.yaw = yaw; c.v = 0; c.vis.setDriver(null); return this.add(c); }

  private fillSite(s: Site) {
    s.populated = true; const put = (st: Stall, id: string) => { const probe = DESIGNS.find((q) => q.id === id), cz = probe ? probe.fo - probe.L / 2 : -1.28, c = this.park(id, st.x - Math.sin(st.yaw) * cz, st.z - Math.cos(st.yaw) * cz, st.yaw); c.site = s; c.stall = st; st.taken = c; const p = new Person(c.who, c, this.scene); p.inside = true; p.x = s.door.x; p.z = s.door.z; p.wait = 40 + Math.random() * 140; this.people.push(p); c.owner = p; };
    const free = s.stalls.slice().sort(() => Math.random() - 0.5), n = s.stop.gas ? 4 + Math.floor(Math.random() * 3) : 6 + Math.floor(Math.random() * 4); let rare = conceptReady() && (s.stop.k + 1) % 3 === 0; for (let i = 0; i < n; i++) { put(free[i], rare ? 'concept' : pick(MIX)); rare = false; } for (const p of s.pumps) if (Math.random() < 0.55) { put(p, pick(MIX)); const o = this.people[this.people.length - 1], c = o.car!, k = -c.vis.size.L * 0.62, side = p.e > 19 ? 1 : -1, w = c.hw + 0.42; o.inside = false; o.wait = 25 + Math.random() * 60; o.act = 'pump'; o.x = c.x + Math.sin(c.yaw) * k + Math.cos(c.yaw) * w * side; o.z = c.z + Math.cos(c.yaw) * k - Math.sin(c.yaw) * w * side; o.yaw = o.face = c.yaw - side * Math.PI / 2; }
    this.addStrollers(s);
  }

  private entry(s: Site, st: Stall): PathPt[] { // off the road, along the aisle, round into the stall
    const q = (e: number, dz: number, v: number) => { const p = sitePoint(s.stop, e, dz); return { x: p.x, z: p.z, v }; }, o: PathPt[] = [q(LANE_END - OUTER - 1.85, -190, 24), q(LANE_END - OUTER - 1.6, -150, 21), q(-1.4, -112, 17), q(5, -84, 12), q(18, -64, 9), q(27, -50, 8), q(29, -36, 7)]; const a = st.dz - 6.5; if (a > -34) for (let z = -26; z < a - 3; z += 10) o.push(q(29, z, 7)); for (let i = 0; i <= 6; i++) { const t = i / 6 * Math.PI / 2; o.push(q(29 + 6 * (1 - Math.cos(t)), a + 6.5 * Math.sin(t), 3.2)); } o.push(q(st.e + 0.0, st.dz, 1.6)); return o; }
  // ---- people on foot who aren't about to drive off
  private spot(s: Site) { const g = s.stop.gas, c = g ? 28.8 : 0, r = Math.random(), at = (e: number, dz: number, act: Act, out = true) => { const q = sitePoint(s.stop, e, dz); return { x: q.x, z: q.z, act, face: out ? q.h + Math.PI / 2 : Math.random() * 6.28, door: false }; };
    if (r < 0.2) return { ...s.door, act: 'none' as Act, face: 0, door: true }; if (r < 0.72) return at(40 + Math.random() * 0.5, c + (Math.random() - 0.5) * (g ? 23 : 20), pick<Act>(['phone', 'arms', 'none', 'phone', 'arms'])); if (g && r < 0.86) return at(pick([15.0, 23.0]), -28 + pick([-10.6, 10.6]) + (Math.random() - 0.5), pick<Act>(['arms', 'phone'])); return at(8 + Math.random() * 3, pick([-38, 6, 40]) + Math.random() * 5, pick<Act>(['phone', 'none']), false); }
  private addStrollers(s: Site) {
    const make = () => { const p = new Person(Math.floor(Math.random() * 60), null, this.scene); p.stroll = { site: s, mate: null, dir: 0 }; this.people.push(p); return p; }, n = 3 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) { const p = make(), q = this.spot(s); p.x = q.x; p.z = q.z; p.act = q.act; p.face = p.yaw = q.face; p.inside = q.door; p.wait = 2 + Math.random() * 14; }
    const a = make(), b = make(), c = (s.stop.gas ? 28.8 : 0) + pick([-8, 8]), q = sitePoint(s.stop, 40.1, c), h = q.h; a.x = q.x + Math.sin(h) * 0.55; a.z = q.z + Math.cos(h) * 0.55; b.x = q.x - Math.sin(h) * 0.55; b.z = q.z - Math.cos(h) * 0.55; a.yaw = a.face = h + Math.PI; b.yaw = b.face = h; for (const p of [a, b]) { p.act = 'talk'; p.wait = 40 + Math.random() * 60; } a.stroll!.mate = b; b.stroll!.mate = a;
    if (Math.random() < 0.6) { const p = make(), dz = -150 - Math.random() * 120, w = sitePoint(s.stop, 4.2, dz); p.stroll = { site: null, mate: null, dir: 1 }; p.x = w.x; p.z = w.z; } // hiking in along the verge
  }
  private wander(p: Person, dt: number) {
    const S = p.stroll!; if (p.route.length) return; if (S.dir) { const s = nearestStop(p.z); if (p.z - s.z > -95 && p.z < s.z) { S.dir = 0; S.site = this.stops.sites.get(s.k) ?? null; if (!S.site) S.dir = 1; } else { const z = p.z + 12; p.route = [{ x: centerX(z) - (OUTER + 4.2) / Math.cos(headingAt(z)), z }]; return; } }
    p.wait -= dt; if (p.wait > 0 || !S.site) return; const q = this.spot(S.site), near = Math.hypot(q.x - p.x, q.z - p.z) < 1; if (p.inside) { p.inside = false; p.x = S.site.door.x; p.z = S.site.door.z; } else if (Math.hypot(p.x - S.site.door.x, p.z - S.site.door.z) < 0.4) { p.inside = true; p.wait = 10 + Math.random() * 25; return; }
    if (near) { p.wait = 4; return; } if (S.mate) { S.mate.stroll!.mate = null; S.mate = null; } p.act = q.act; p.face = q.door ? null : q.face; p.wait = q.door ? 0 : 8 + Math.random() * 22; p.route = this.route(p, q, this.own ? [this.own] : []); }
  /** The player's own parked car, so people walk round it too. */
  own: { x: number; z: number; yaw: number; vis: CarVisual } | null = null;
  /** Everything a person can't walk through near a point. */
  solids(x: number, z: number): Box[] { const o: Box[] = []; for (const c of [...this.cars.filter((c) => Math.abs(c.z - z) < 14)]) o.push({ x: c.bx, z: c.bz, yaw: c.yaw, hw: c.hw, hl: c.hl }); if (this.own) { const c = this.own, S = c.vis.size, k = S.fo - S.L / 2; o.push({ x: c.x + Math.sin(c.yaw) * k, z: c.z + Math.cos(c.yaw) * k, yaw: c.yaw, hw: S.W / 2, hl: S.L / 2 }); } for (const s of this.stops.sites.values()) if (Math.abs(s.stop.z - z) < 160) o.push(...s.boxes.filter((b) => Math.hypot(b.x - x, b.z - z) < 24)); return o; }
  /** Racket from a break-in: bystanders turn and shout, and the owner comes running if there is one. */
  raise(c: Npc, alarm: boolean) { if (alarm) c.alarm = 14; for (const p of this.people) if (p.stroll && !p.inside && p !== this.me && Math.hypot(p.x - c.x, p.z - c.z) < 22) { p.angry = 5; p.route = []; p.wait = 6; p.face = Math.atan2(c.x - p.x, c.z - p.z); } const o = c.owner; if (!o || o.guard > 0) return false; o.inside = false; o.act = 'none'; o.guard = 16; o.speed = 3.9; o.retry = 0; return true; }

  /** Drivers look before pulling out: nobody else manoeuvring close by or coming down the aisle. */
  private aisleClear(c: Npc) { for (const o of this.cars) if (o !== c && o.mode === 'path' && o.site === c.site) { const r = o.z - c.z; if (r > -48 && r < (o.leaving && !o.rev ? 9 : 16)) return false; } return true; }
  private exitPath(s: Site, dz0: number): PathPt[] { const q = (e: number, dz: number, v: number) => { const p = sitePoint(s.stop, e, dz); return { x: p.x, z: p.z, v }; }, o: PathPt[] = []; for (let z = dz0 + 4; z < 54; z += 9) o.push(q(29, z, 7)); o.push(q(25, 62, 9), q(12, 78, 12), q(2, 98, 16), q(-1.4, 125, 21), q(LANE_END - OUTER - 1.7, 160, 25), q(LANE_END - OUTER - 1.85, 200, 27)); return o; }

  private bodyOf(c: Npc): Body { return { x: c.bx, z: c.bz, yaw: c.yaw, hw: c.hw, hl: c.hl, m: c.m, I: c.m * (c.hl * c.hl + c.hw * c.hw) / 3, vx: c.vx, vz: c.vz, w: c.w,
    push: (dx, dz) => { c.x += dx; c.z += dz; }, hit: (jx, jz, px, pz, dv) => { c.vx += jx / c.m; c.vz += jz / c.m; c.w += ((pz - c.bz) * jx - (px - c.bx) * jz) / (c.m * (c.hl * c.hl + c.hw * c.hw) / 3); if (dv > 1.2 || c.mode !== 'lane') { if (c.mode === 'parked') { c.alarm = 9; } c.mode = 'wreck'; c.timer = 0; c.path = []; } else { c.v = Math.max(0, c.vx * Math.sin(c.yaw) + c.vz * Math.cos(c.yaw)); c.d += jx / c.m * 0.1; c.honk = Math.max(c.honk, 0.7); } } }; }

  update(dt: number, car: Vehicle, playing: boolean, onFoot: Person | null) {
    this.t += dt; this.me = onFoot; const px = car.pos[0], pz = car.pos[2], fx = onFoot ? onFoot.x : px, fz = onFoot ? onFoot.z : pz, fv = onFoot ? 0 : car.vel[2], s = car.spec, F = [car.R[6], car.R[8]], pyaw = Math.atan2(F[0], F[1]), sl = slopeX(pz), pd = (px - centerX(pz)) / Math.sqrt(1 + sl * sl), pvz = car.vel[2];
    const pL = s.body.front + s.body.rear + s.cgToFront + s.cgToRear, pc = s.cgToFront + s.body.front - pL / 2; const player: Body = { x: px + F[0] * pc, z: pz + F[1] * pc, yaw: pyaw, hw: s.body.width / 2, hl: pL / 2, m: s.mass, I: s.inertia[1], vx: car.vel[0], vz: car.vel[2], w: car.w[1] * car.R[4], push: (dx, dz) => { car.pos[0] += dx; car.pos[2] += dz; }, hit: (jx, jz, x, z) => { car.impulse(x, car.pos[1] - 0.05, z, jx, 0, jz); player.vx = car.vel[0]; player.vz = car.vel[2]; player.w = car.w[1]; } };
    // population
    this.spawnT -= dt; if (this.spawnT <= 0) { this.spawnT = 0.35; for (const dir of [1, -1]) if (this.count(dir) < (dir > 0 ? 15 : 10) * this.density) { const lane = Math.floor(Math.random() * 3), v = [35, 31, 28][lane] * dir, ahead = v < fv ? 1 : v > fv + 2 ? -1 : pick([1, -1]); this.spawnLane(dir, fz + (ahead > 0 ? 620 + Math.random() * 380 : -260 - Math.random() * 120), lane); } }
    for (const c of [...this.cars]) { const r = c.z - fz; if (c.mode === 'parked' || c.mode === 'wreck' ? Math.abs(r) > 1400 : r > 1150 || r < -480) { if (c.owner) this.drop(c.owner); this.remove(c); } }
    for (const st of this.stops.sites.values()) if (!st.populated && Math.abs(st.stop.z - fz) < 1150) this.fillSite(st);
    this.nearest = 1e9;

    for (const c of this.cars) {
      const dx = fx - c.x, dz = fz - c.z; c.dist = Math.hypot(dx, dz); if (c.mode === 'lane') this.drive(c, dt, pz, pd, pvz, pyaw, s.body.width, pL, car.speed, playing); else if (c.mode === 'path') this.follow(c, dt, player); else if (c.mode === 'wreck') this.slide(c, dt);
      if (c.mode !== 'parked' && c.v > 8) this.nearest = Math.min(this.nearest, c.dist);
      if (c.honk > 0) { if (c.blinkT !== -1 && c.honk > 0.05 && c.alarm <= 0) { this.snd.horn(clamp(1 - c.dist / 90, 0, 1) * Math.min(1, c.honk * 2), clamp(-(dx * F[1] - dz * F[0]) / 20 * -1, -1, 1), 0.85 + (c.n % 7) * 0.05); } c.honk -= dt; }
      if (c.alarm > 0) { c.alarm -= dt; if ((this.t * 2.2 | 0) % 2 === 0) this.snd.horn(clamp(1 - c.dist / 90, 0, 1) * 0.7, 0, 1.15); }
    }
    // contacts
    if (playing) { for (const c of this.cars) if (Math.hypot(c.x - px, c.z - pz) < 9) { const b = this.bodyOf(c), f = collide(player, b); if (f > 0) this.snd.crash(f); }
      for (const st of this.stops.sites.values()) if (Math.abs(st.stop.z - pz) < 160) for (const q of st.boxes) if (Math.hypot(q.x - px, q.z - pz) < Math.hypot(q.hw, q.hl) + 5) { const f = collide(player, still(q)); if (f > 0) this.snd.crash(f); } }
    for (const c of this.cars) if (c.mode === 'wreck' && Math.hypot(c.vx, c.vz) > 0.5) { for (const o of this.cars) if (o !== c && Math.hypot(o.bx - c.bx, o.bz - c.bz) < 7) { const a = this.bodyOf(c), b = this.bodyOf(o), f = collide(a, b); if (f > 2 && c.dist < 80) this.snd.crash(f * 0.5); } for (const st of this.stops.sites.values()) if (Math.abs(st.stop.z - c.z) < 160) for (const q of st.boxes) collide(this.bodyOf(c), still(q)); }
    if (onFoot && onFoot.down <= 0 && !onFoot.inside) for (const c of this.cars) if (c.dist < 7 && c.v > 1.5) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), u = (onFoot.x - c.bx) * k - (onFoot.z - c.bz) * s, w = (onFoot.x - c.bx) * s + (onFoot.z - c.bz) * k; if (Math.abs(u) < c.hw + 0.22 && Math.abs(w) < c.hl + 0.3) { this.snd.thud(); this.onHit(c.vx, c.vz); c.honk = 1; c.v *= 0.6; break; } }
    this.folk(dt, car, onFoot);
  }

  // ---- driving in a lane: car-following (IDM), lane choice, and reactions to the player
  private drive(c: Npc, dt: number, pz: number, pd: number, pvz: number, pyaw: number, pw: number, pL: number, pspeed: number, playing: boolean) {
    const dir = c.dir, u = c.z * dir, pu = pz * dir, pdr = pd * dir, cd = c.d * dir, onRoad = Math.abs(pd) < OUTER + 1;
    const scan = (lat: number, wide: number) => { let gap = 1e9, vl = 0, back = 1e9, vb = 0, isP = false; for (const o of this.cars) { if (o === c || o.mode === 'parked' || o.dir !== dir && o.mode === 'lane') continue; const od = o.mode === 'lane' ? o.d * dir : (o.x - centerX(o.z)) * Math.cos(headingAt(o.z)) * dir; if (Math.abs(od - lat) > c.hw + o.hw + wide && !(o.mode === 'lane' && Math.abs(LANES[o.lane] - lat) < 1)) continue; const g = o.z * dir - u, len = c.hl + o.hl; if (g > 0) { if (g - len < gap) { gap = g - len; vl = o.vz * dir; isP = false; } } else if (-g - len < back) { back = -g - len; vb = o.vz * dir; } }
      if (playing || onRoad) { const across = Math.abs(Math.sin(wrap(pyaw - c.yaw))), pwid = pw / 2 + across * pL * 0.4; if (onRoad && Math.abs(pdr - lat) < c.hw + pwid + wide) { const g = pu - u, len = c.hl + pL / 2; if (g > 0) { if (g - len < gap) { gap = g - len; vl = pvz * dir; isP = true; } } else if (-g - len < back) { back = -g - len; vb = pvz * dir; } } } const m = this.me; if (m && !m.inside && m.down <= 0) { const md = (m.x - centerX(m.z)) * Math.cos(headingAt(m.z)) * dir, g = m.z * dir - u - c.hl - 0.6; if (Math.abs(md - lat) < c.hw + 0.7 + wide && g > -1 && g < gap && Math.abs(md) < OUTER + 0.5) { gap = Math.max(g, 0.1); vl = 0; isP = true; } } return { gap, vl, back, vb, isP }; };
    const idm = (gap: number, vl: number) => { const g = Math.max(gap, 0.4), st = 2.2 + Math.max(0, c.v * 1.15 + c.v * (c.v - vl) / (2 * Math.sqrt(1.6 * 2.4))); return 1.6 * (1 - Math.pow(c.v / c.v0, 4) - (st / g) ** 2); };
    const here = scan(cd, 0.25); let a = idm(here.gap, here.vl); const target = LANES[c.lane];
    // someone in the merge lane or the player cutting in: brake harder and complain
    if (here.isP && a < -4.2 && c.v > 6 && c.honk <= 0) c.honk = 0.9; if (here.isP && c.v < 1.5 && Math.abs(pspeed) < 1 && Math.random() < dt * 0.25) c.honk = 0.5;
    c.think -= dt; if (c.think <= 0 && Math.abs(cd - target) < 0.4) { c.think = 0.5 + Math.random() * 0.6; let best = 0, gain = 0.35; const tail = playing && pu < u && u - pu < 55 && Math.abs(pdr - cd) < 1.9 && pvz * dir > c.v + 1.5; // player closing from behind
      for (const s of [1, -1]) { const L = c.lane + s; if (L < 0 || L > 2) continue; const q = scan(LANES[L], 0.35); if (q.back < 7 + Math.max(0, q.vb - c.v) * 3 || q.gap < 9) continue; let g = idm(q.gap, q.vl) - a + (s > 0 ? 0.12 : -0.1); if (tail) g += s > 0 ? 2.4 : 0.6; if (c.visit && s > 0) g += 3; if (c.v < 3 && here.gap < 12) g += 1.5; if (g > gain) { gain = g; best = s; } }
      if (best) { c.lane += best; c.blink = -best; c.blinkT = 3; } else if (tail && c.honk <= 0 && u - pu < 14 && Math.random() < 0.12) c.honk = 0.35;
      // some drivers fancy a stop
      if (dir > 0 && !c.visit && c.lane === 2 && c.id !== 'concept') for (const s of this.stops.sites.values()) { const r = s.stop.z - c.z; if (r > 240 && r < 420 && s.populated && (c.n * 7 + s.stop.k * 3) % 5 < 2) { c.visit = s; } } }
    // dodge a player drifting into them
    const side = Math.abs(pu - u) < c.hl + pL / 2 + 1.5, lat = pdr - cd, room = Math.abs(lat) - c.hw - pw / 2; let dodge = 0; if (playing && side && room < 0.75 && room > -0.5) { dodge = -Math.sign(lat) * (0.95 - room) * 1.3; if (c.honk <= 0 && room < 0.4) c.honk = 0.8; } c.swerve += (dodge - c.swerve) * Math.min(1, dt * 5);
    a = clamp(a, -8.5, 2.2); c.a += (a - c.a) * Math.min(1, dt * 8); c.v = Math.max(0, c.v + c.a * dt); const goal = target + clamp(c.swerve, -1.7, 1.7), maxV = Math.min(1.7, 0.1 + c.v * 0.12) * (Math.abs(c.swerve) > 0.2 ? 2 : 1), acc = clamp((goal - cd) * 1.7 - c.vd * 2.3, -2.6, 2.6); c.vd = clamp(c.vd + acc * dt, -maxV, maxV);
    const h = headingAt(c.z); c.d += c.vd * dt * dir; c.z += c.v * Math.cos(h) * dt * dir; c.steer = clamp(acc * 0.03, -0.1, 0.1); this.placeLane(c); if (c.blinkT > 0) c.blinkT -= dt; else if (c.blinkT > -1) c.blink = 0; if (c.visit) { c.blink = -1; const r = c.visit.stop.z - c.z; if (r < 192) { const s = c.visit, st = s.stalls.filter((q) => !q.taken); if (c.lane === 2 && Math.abs(c.vd) < 0.4 && st.length) { c.stall = pick(st); c.stall.taken = c; c.site = s; c.path = smoothPath([{ x: c.x, z: c.z, v: c.v }, ...this.entry(s, c.stall).filter((p) => p.z > c.z + 8)]); c.pi = 0; c.mode = 'path'; c.rev = false; c.leaving = false; } c.visit = null; } }
  }

  private follow(c: Npc, dt: number, player: Body) { // drive along a polyline, slowing for whatever is in the way
    const P = c.path, end = c.rev ? 0 : P.length - 1; let t = P[c.pi]; if (!t) { this.finish(c); return; } const sg = c.rev ? -1 : 1;
    while (c.pi !== end) { const n = P[c.pi]; if ((n.x - c.x) * Math.sin(c.yaw) * sg + (n.z - c.z) * Math.cos(c.yaw) * sg < 0.6 + c.v * 0.12) c.pi += sg; else break; } t = P[c.pi]; const dx = t.x - c.x, dz = t.z - c.z, r = Math.hypot(dx, dz);
    let left = r; for (let i = c.pi; i !== end && left < 60; i += sg) left += Math.hypot(P[i + sg].x - P[i].x, P[i + sg].z - P[i].z); let v = c.rev ? 1.7 : t.v; if (!c.leaving || c.rev) v = Math.min(v, Math.sqrt(2 * 1.6 * Math.max(0, left - 0.05)) + 0.12);
    const fx = Math.sin(c.yaw) * sg, fz = Math.cos(c.yaw) * sg, block = (x: number, z: number, rad: number) => { const ax = x - c.bx, az = z - c.bz, al = ax * fx + az * fz, la = Math.abs(ax * fz - az * fx); if (al > 0 && la < c.hw + rad) v = Math.min(v, Math.max(0, (al - c.hl - rad - 1.4) * 0.8)); }; if (c.v < 14) { block(player.x, player.z, 1.1); for (const o of this.cars) if (o !== c && c.timer < 14 && (o.mode === 'path' || o.mode === 'wreck' || (c.leaving && !c.rev && c.z - (c.site?.stop.z ?? 0) > 54)) && !(o.mode === 'path' && !o.leaving && o.v < 0.3 && o.n > c.n && o.yaw !== c.yaw && Math.abs(Math.sin(o.yaw - c.yaw)) > 0.7) && Math.abs(o.z - c.z) < 25) block(o.bx, o.bz, 1); for (const p of this.people) if (!p.inside) block(p.x, p.z, 0.4); }
    if (c.leaving && !c.rev && c.site && c.z - c.site.stop.z > 84 && c.z - c.site.stop.z < 128) { let ok = true; for (const o of this.cars) if (o.mode === 'lane' && o.dir > 0 && o.lane === 2) { const g = c.z - o.z; if (g > -14 && g < 18 + Math.max(0, o.v - c.v) * 2.6) ok = false; } if (!ok) v = Math.min(v, 4); }
    if (v < 0.05 && left > 1) c.timer += dt; else if (c.timer > 14 && c.timer < 17) c.timer += dt; else c.timer = 0; // politely squeeze past after a long stand-off
    c.a = clamp((v - c.v) * 1.6, -5, 2.2); c.v = Math.max(0, c.v + c.a * dt); const want = Math.atan2(dx * sg, dz * sg), e = wrap(want - c.yaw); const rate = r > 0.3 ? clamp(e * 2.2, -1, 1) * Math.min(1.1, c.v / 4.2) : 0; c.yaw += rate * dt; c.steer = clamp(rate * c.vis.size.wb / Math.max(c.v, 1) * sg, -0.55, 0.55);
    const step = Math.min(c.v * dt, r); c.vx = r > 1e-3 ? dx / r * c.v : 0; c.vz = r > 1e-3 ? dz / r * c.v : 0; c.x += c.vx * (step / Math.max(c.v, 1e-3)); c.z += c.vz * (step / Math.max(c.v, 1e-3)); c.blink = c.leaving && !c.rev ? 1 : c.rev ? 0 : -1; if (left < 0.12 || (c.pi === end && r < 0.15)) this.finish(c);
  }
  private finish(c: Npc) {
    if (!c.leaving) { c.mode = 'parked'; c.v = c.vx = c.vz = 0; c.a = 0; c.blink = 0; c.yaw = c.stall?.yaw ?? c.yaw; c.vis.setDriver(null); if (c.site) { const p = new Person(c.who, c, this.scene), q = this.doorOf(c); p.x = q.x; p.z = q.z; p.yaw = c.yaw; p.route = [this.noseOf(c), { ...c.site.door }]; p.wait = 45 + Math.random() * 90; this.people.push(p); c.owner = p; } return; }
    if (c.rev) { c.rev = false; if (c.site) { const dz = c.z - c.site.stop.z; c.path = smoothPath([{ x: c.x, z: c.z, v: 5 }, ...this.exitPath(c.site, dz)]); c.pi = 1; if (c.stall) c.stall.taken = null; c.stall = null; } return; }
    c.mode = 'lane'; c.dir = 1; c.lane = 2; c.d = (c.x - centerX(c.z)) * Math.cos(headingAt(c.z)); c.vd = 0; c.site = null; c.leaving = false; c.blink = 0; }
  doorOf(c: { x: number; z: number; yaw: number; vis: CarVisual }) { const [a, b] = c.vis.door, s = Math.sin(c.yaw), k = Math.cos(c.yaw); return { x: c.x + a * k + b * s, z: c.z - a * s + b * k }; }
  private noseOf(c: Npc) { const a = c.hw + 0.4, b = c.vis.size.fo + 0.7, s = Math.sin(c.yaw), k = Math.cos(c.yaw); return { x: c.x + a * k + b * s, z: c.z - a * s + b * k }; }

  private slide(c: Npc, dt: number) { // knocked loose: tyres scrub off speed, more across than along
    const s = Math.sin(c.yaw), k = Math.cos(c.yaw); let al = c.vx * s + c.vz * k, la = c.vx * k - c.vz * s; const f = (v: number, d: number) => Math.sign(v) * Math.max(0, Math.abs(v) - d * dt); al = f(al, 3.2); la = f(la, 7); c.w = f(c.w, 2.4 + Math.abs(al) * 0.02); const bx = c.bx, bz = c.bz; c.yaw += c.w * dt; c.vx = al * s + la * k; c.vz = al * k - la * s; c.x += bx - c.bx + c.vx * dt; c.z += bz - c.bz + c.vz * dt; c.v = al; c.a = -3; c.steer = clamp(-la * 0.05, -0.4, 0.4); c.hazard = true;
    if (Math.hypot(c.vx, c.vz) < 0.15 && Math.abs(c.w) < 0.05) { c.timer += dt; c.v = 0; if (c.owner || c.stall || c.abandoned) { c.mode = 'parked'; c.hazard = false; return; } const h = headingAt(c.z), d = (c.x - centerX(c.z)) * Math.cos(h), ok = Math.abs(wrap(c.yaw - (c.dir > 0 ? h : h + Math.PI))) < 0.6 && Math.abs(d) < OUTER + 3 && Math.sign(d) === -c.dir; if (c.timer > 3.5 && ok) { c.mode = 'lane'; c.d = d; c.vd = 0; c.v = 0.5; c.w = 0; c.hazard = false; c.lane = clamp(Math.round((Math.abs(d) - 10.05) / LANE_W), 0, 2); c.honk = 1.2; c.v0 *= 0.85; } } else c.timer = 0; }

  private folk(dt: number, car: Vehicle, me: Person | null) {
    const fz = me ? me.z : car.pos[2]; for (const p of [...this.people]) { if (p === me || p.down > 0) continue; const c = p.car; if (Math.abs(p.z - fz) > 1500) { this.drop(p); continue; }
      const dx = p.x - car.pos[0], dz = p.z - car.pos[2], r = Math.hypot(dx, dz), vv = Math.hypot(car.vel[0], car.vel[2]); if (!p.inside && r < 3.2 + vv * 0.5 && vv > 1.5 && (dx * car.vel[0] + dz * car.vel[2]) / Math.max(r * vv, 0.1) > 0.3) { const s = Math.sign(dx * car.vel[2] - dz * car.vel[0]) || 1, nx = car.vel[2] / vv * s, nz = -car.vel[0] / vv * s; p.x += nx * 5.5 * dt; p.z += nz * 5.5 * dt; p.angry = 2.5; if (r < 1.25 && vv > 5) { p.down = 5; p.route = []; p.angry = 11; p.yaw = Math.atan2(-car.vel[0], -car.vel[2]); this.snd.thud(); } } // jump clear, or not quite
      if (p.guard > 0) { this.defend(p, dt, me); continue; } if (p.stroll) { this.wander(p, dt); continue; }
      if (!p.route.length) { if (p.wait > 0) { if (p.inside || !c) p.wait -= dt; else { p.inside = Math.hypot(p.x - (c.site?.door.x ?? 1e9), p.z - (c.site?.door.z ?? 1e9)) < 1; if (!p.inside) p.wait -= dt; } }
        else if (c && this.cars.includes(c) && c.mode === 'parked' && c.site) { const q = this.doorOf(c); if (!p.inside && Math.hypot(p.x - q.x, p.z - q.z) < 0.4 && !this.aisleClear(c)) continue; if (!p.inside && Math.hypot(p.x - q.x, p.z - q.z) < 0.4) { this.drop(p); c.owner = null; c.vis.setDriver(c.who); if (c.stall && c.site.stalls.includes(c.stall)) { c.leaving = true; c.rev = true; c.mode = 'path'; c.path = smoothPath(this.entry(c.site, c.stall)).filter((k) => k.v < 3.3); c.pi = c.path.length - 1; } else if (c.site && c.stall) { c.leaving = true; c.mode = 'path'; const dz = c.stall.dz; c.path = smoothPath([{ x: c.x, z: c.z, v: 3 }, ...[8, 16].map((o) => ({ ...sitePoint(c.site!.stop, c.stall!.e, dz + o), v: 5 })), { ...sitePoint(c.site.stop, 27, 4), v: 6 }, ...this.exitPath(c.site, 8)]); c.pi = 1; c.stall.taken = null; c.stall = null; } } else { p.inside = false; p.act = 'none'; p.speed = 1.4; p.route = c.site.stalls.includes(c.stall!) ? [this.noseOf(c), q] : [q]; } }
        else if (p.angry <= 0 && !p.inside) { p.inside = false; if (Math.hypot(p.x - (me?.x ?? car.pos[0]), p.z - fz) > 160) this.drop(p); } else if (!c || !this.cars.includes(c)) { if (p.inside && Math.hypot(p.x - (me?.x ?? car.pos[0]), p.z - fz) > 200) this.drop(p); } } }
  }
  /** An owner protecting their car: chases off whoever is at it, then goes back to what they were doing. */
  private defend(p: Person, dt: number, me: Person | null) {
    const c = p.car, site = c?.site; p.guard -= dt; const at = me ?? null, near = at && c && Math.hypot(at.x - c.bx, at.z - c.bz) < 9 ? at : null; if (near && !near.inside && Math.hypot(p.x - near.x, p.z - near.z) < 1.5) { p.route = []; p.angry = 4; p.face = Math.atan2(near.x - p.x, near.z - p.z); this.onCaught(p); return; }
    p.retry -= dt; if (p.retry <= 0 && c) { p.retry = 0.6; const q = near && !near.inside ? near : this.doorOf(c); if (Math.hypot(p.x - q.x, p.z - q.z) > 1.2) p.route = this.route(p, q); else if (near?.inside) this.onCaught(p); else p.angry = Math.max(p.angry, 1); } if (p.guard <= 0) { p.guard = 0; p.speed = 1.4; p.angry = 0; p.wait = 30 + Math.random() * 30; if (site) p.route = this.route(p, site.door); } }
  /** The owner notices: runs out after the car, waving. */
  stolen(c: Npc) { const p = c.owner; this.remove(c); if (p) { const from = { x: p.x, z: p.z }; p.car = null; p.guard = 0; p.act = 'none'; p.inside = false; p.speed = 4.6; p.angry = 24; p.wait = 0; const dx = c.x - from.x, dz = c.z - from.z, r = Math.hypot(dx, dz) || 1; p.route = [{ x: c.x - dx / r * 1.6, z: c.z - dz / r * 1.6 }]; } }
  /** Shortest walk between two points that goes round parked cars rather than through them. */
  route(a: { x: number; z: number }, b: { x: number; z: number }, extra: { x: number; z: number; yaw: number; vis: CarVisual }[] = []) {
    const near = [...this.cars.filter((c) => Math.hypot(c.x - a.x, c.z - a.z) < 25), ...extra].map((c) => { const S = c.vis.size, k = S.fo - S.L / 2; return { x: c.x + Math.sin(c.yaw) * k, z: c.z + Math.cos(c.yaw) * k, s: Math.sin(c.yaw), c: Math.cos(c.yaw), w: S.W / 2 + 0.22, l: S.L / 2 + 0.22 }; });
    for (const s of this.stops.sites.values()) if (Math.abs(s.stop.z - a.z) < 160) for (const q of s.boxes) if (Math.hypot(q.x - a.x, q.z - a.z) < 45 && q.hw < 4) near.push({ x: q.x, z: q.z, s: Math.sin(q.yaw), c: Math.cos(q.yaw), w: q.hw + 0.25, l: q.hl + 0.25 });
    const pts = [a, b]; for (const q of near) for (const i of [1, -1]) for (const j of [1, -1]) { const u = i * (q.w + 0.12), v = j * (q.l + 0.12); pts.push({ x: q.x + u * q.c + v * q.s, z: q.z - u * q.s + v * q.c }); }
    const free = (p: { x: number; z: number }, r: { x: number; z: number }) => near.every((q) => { const L = (o: { x: number; z: number }) => [(o.x - q.x) * q.c - (o.z - q.z) * q.s, (o.x - q.x) * q.s + (o.z - q.z) * q.c], [x0, y0] = L(p), [x1, y1] = L(r); let t0 = 0, t1 = 1; for (const [s, d, h] of [[x0, x1 - x0, q.w], [y0, y1 - y0, q.l]]) { if (Math.abs(d) < 1e-6) { if (Math.abs(s) >= h) return true; continue; } const m = (-h - s) / d, n = (h - s) / d; t0 = Math.max(t0, Math.min(m, n)); t1 = Math.min(t1, Math.max(m, n)); } return t1 - t0 < 1e-3; });
    const D = pts.map(() => 1e9), from = pts.map(() => -1), done = pts.map(() => false); D[0] = 0; for (;;) { let u = -1; for (let i = 0; i < pts.length; i++) if (!done[i] && D[i] < 1e8 && (u < 0 || D[i] < D[u])) u = i; if (u < 0 || u === 1) break; done[u] = true; for (let i = 0; i < pts.length; i++) { const r = Math.hypot(pts[i].x - pts[u].x, pts[i].z - pts[u].z); if (!done[i] && D[u] + r < D[i] && free(pts[u], pts[i])) { D[i] = D[u] + r; from[i] = u; } } }
    if (from[1] < 0) return [{ x: b.x, z: b.z }]; const o: { x: number; z: number }[] = []; for (let i = 1; i > 0; i = from[i]) o.unshift({ x: pts[i].x, z: pts[i].z }); return o; }
  /** Nearest empty car within reach, measured to its bodywork. */
  candidate(x: number, z: number, max = 1.5) { let b: Npc | null = null, m = max; for (const c of this.cars) if (c.mode === 'parked') { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), u = Math.abs((x - c.bx) * k - (z - c.bz) * s) - c.hw, w = Math.abs((x - c.bx) * s + (z - c.bz) * k) - c.hl, r = Math.hypot(Math.max(0, u), Math.max(0, w)); if (r < m) { m = r; b = c; } } return b; }

  private g = { m: new THREE.Matrix4(), f: new THREE.Vector3(), l: new THREE.Vector3(), u: new THREE.Vector3() };
  render(dt: number, ox: number, oz: number, car: Vehicle, cam: THREE.Camera) {
    const on = (this.t * 1.5 % 1) < 0.55 ? 1.6 : 0;
    for (const c of this.cars) { const v = c.vis, S = v.size, s = Math.sin(c.yaw), k = Math.cos(c.yaw), dist = Math.hypot(c.x - ox - cam.position.x, c.z - oz - cam.position.z); v.root.visible = dist < 1250; const near = dist < 95; v.near(near); v.close?.(dist < 30);
      const hF = height(c.x, c.z), hR = height(c.x - s * S.wb, c.z - k * S.wb); c.pitch += ((c.mode === 'parked' ? 0 : clamp(c.a * 0.0045, -0.03, 0.02)) - c.pitch) * Math.min(1, dt * 7); const latA = c.mode === 'lane' ? c.steer * 6 : 0; c.roll += (clamp(latA * 0.02, -0.04, 0.04) - c.roll) * Math.min(1, dt * 5); let cross = 0; if (near) cross = (height(c.x + k * 0.8, c.z - s * 0.8) - height(c.x - k * 0.8, c.z + s * 0.8)) / 1.6;
      const { m, f, l, u } = this.g; f.set(s, (hF - hR) / S.wb + c.pitch, k).normalize(); l.set(k, cross + c.roll, -s); u.crossVectors(f, l).normalize(); l.crossVectors(u, f); m.makeBasis(l, u, f); v.root.quaternion.setFromRotationMatrix(m); v.root.position.set(c.x - ox, hF + 0.02 - c.pitch * S.wb * 0.5, c.z - oz);
      const brake = c.mode === 'parked' ? 0 : c.a < -0.7 || c.v < 0.2 ? 1.7 : 0.22; v.lamps(brake, c.mode === 'parked' ? 0 : 0.7, c.hazard || c.alarm > 0 ? (on ? 100 : 0) : c.blink * on);
      if (near) { c.spin = (c.spin + (c.rev ? -c.v : c.v) * dt / S.R) % (Math.PI * 2); for (let i = 0; i < 4; i++) v.wheel(i, S.R + c.pitch * S.wb * (i < 2 ? 0.5 : -0.5), i < 2 ? c.steer : 0, c.spin); v.steering(c.steer * 8); v.look(c.dist < 16 ? wrap(Math.atan2(car.pos[0] - c.x, car.pos[2] - c.z) - c.yaw) : 0); } }
    for (const p of this.people) p.step(dt, ox, oz, cam.position);
  }
}

function smoothPath(p: PathPt[]) { const o: PathPt[] = []; for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)], n = Math.max(1, Math.round(Math.hypot(c.x - b.x, c.z - b.z) / 1.6)); for (let j = 0; j < n; j++) { const t = j / n, f = (w: number, x: number, y: number, z: number) => 0.5 * (2 * x + (y - w) * t + (2 * w - 5 * x + 4 * y - z) * t * t + (3 * x - w - 3 * y + z) * t * t * t); o.push({ x: f(a.x, b.x, c.x, d.x), z: f(a.z, b.z, c.z, d.z), v: b.v + (c.v - b.v) * t }); } } o.push(p[p.length - 1]); return o; }
const still = (q: Box): Body => ({ ...q, m: 1e9, I: 1e12, vx: 0, vz: 0, w: 0 });

/** Separating-axis test between two boxes, then one impulse with friction. Returns closing speed. */
export function collide(a: Body, b: Body): number {
  const ax = (q: Body) => [[Math.cos(q.yaw), -Math.sin(q.yaw)], [Math.sin(q.yaw), Math.cos(q.yaw)]], A = ax(a), B = ax(b), dx = b.x - a.x, dz = b.z - a.z; let pen = 1e9, nx = 0, nz = 0;
  for (const [x, z] of [...A, ...B]) { const ext = (q: Body, Q: number[][]) => q.hw * Math.abs(Q[0][0] * x + Q[0][1] * z) + q.hl * Math.abs(Q[1][0] * x + Q[1][1] * z), d = dx * x + dz * z, o = ext(a, A) + ext(b, B) - Math.abs(d); if (o <= 0) return 0; if (o < pen) { pen = o; const s = d < 0 ? -1 : 1; nx = x * s; nz = z * s; } }
  let cx = 0, cz = 0, n = 0; const inside = (p: Body, P: number[][], q: Body, Q: number[][]) => { for (const s of [1, -1]) for (const t of [1, -1]) { const x = p.x + P[0][0] * p.hw * s + P[1][0] * p.hl * t, z = p.z + P[0][1] * p.hw * s + P[1][1] * p.hl * t, u = x - q.x, v = z - q.z; if (Math.abs(u * Q[0][0] + v * Q[0][1]) < q.hw + 0.05 && Math.abs(u * Q[1][0] + v * Q[1][1]) < q.hl + 0.05) { cx += x; cz += z; n++; } } }; inside(a, A, b, B); inside(b, B, a, A); if (n) { cx /= n; cz /= n; } else { cx = (a.x + b.x) / 2; cz = (a.z + b.z) / 2; }
  const ia = 1 / a.m, ib = 1 / b.m, k = pen * 0.9 / (ia + ib); a.push?.(-nx * k * ia, -nz * k * ia); b.push?.(nx * k * ib, nz * k * ib);
  const rax = cx - a.x, raz = cz - a.z, rbx = cx - b.x, rbz = cz - b.z, vx = b.vx + b.w * rbz - a.vx - a.w * raz, vz = b.vz - b.w * rbx - a.vz + a.w * rax, vn = vx * nx + vz * nz; if (vn >= 0) return 0;
  const cr = (x: number, z: number, u: number, v: number) => z * u - x * v, inv = (u: number, v: number) => ia + ib + cr(rax, raz, u, v) ** 2 / a.I + cr(rbx, rbz, u, v) ** 2 / b.I, j = -1.18 * vn / inv(nx, nz), tx = -nz, tz = nx, vt = vx * tx + vz * tz, jt = clamp(-vt / inv(tx, tz), -0.35 * j, 0.35 * j), jx = nx * j + tx * jt, jz = nz * j + tz * jt;
  a.hit?.(-jx, -jz, cx, cz, j * ia); b.hit?.(jx, jz, cx, cz, j * ib); return -vn;
}
