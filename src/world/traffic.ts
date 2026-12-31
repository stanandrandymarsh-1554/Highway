import * as THREE from 'three';
import { CARS, STOCK, buildSpec, type Setup } from '../physics/spec.ts';
import { Vehicle, type Input } from '../physics/vehicle.ts';
import { CrashWorld, giveShell, type Solid } from '../physics/crash.ts';
import { axleOf, poseCar } from '../render/player-car.ts';
import { DESIGNS } from '../cars/designs.ts';
import { randomCar, INFO } from '../game/catalog.ts';
import { makeCar, conceptReady, type CarVisual } from '../cars/visual.ts';
import { Walker, type Act } from '../cars/walker.ts';
import { centerX, headingAt, height, nearestStop, slopeX, LANES, LANE_W, OUTER, LANE_END, roadGround } from './road.ts';
import type { Yard } from './shops.ts';
import { sitePoint, type Stops, type Site, type Seat, type Stall, type Box } from './stops.ts';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
type Mode = 'lane' | 'path' | 'parked' | 'wreck' | 'race';
interface PathPt { x: number; z: number; v: number }

let uid = 0;
export class Npc {
  id: string; vis: CarVisual; hex: string; who = Math.floor(Math.random() * 60); mode: Mode = 'lane'; n = uid++; dir = 1; lane = 1; d = 0; vd = 0; x = 0; z = 0; yaw = 0; v = 28; v0 = 30; a = 0; vx = 0; vz = 0; w = 0; spin = 0; steer = 0;
  think = Math.random(); blink = 0; blinkT = 0; honk = 0; swerve = 0; timer = 0; pitch = 0; roll = 0; hazard = false; path: PathPt[] = []; pi = 0; rev = false; site: Site | null = null; stall: Stall | null = null; owner: Person | null = null; visit: Site | null = null; leaving = false; alarm = 0; dist = 0; abandoned = false; /** The player's own record of this car, if they left it here. */ deed: unknown = null; /** What a racing driver is doing with the pedals and wheel. */ inp: Input | null = null; /** Speed to settle back to after a race. */ calm = 0; /** Full physics, created the first time something hits this car and kept for its dents. */ phys: Vehicle | null = null; live = false; posed = false; struck = false; since = 0; was: Mode = 'lane'; wasD = 0; dv = 0; out = false; roll4 = [0, 0, 0, 0]; hw: number; hl: number; cz: number; m: number;
  constructor(id: string, hex?: string) { this.id = id; this.vis = makeCar(id, false); this.hex = hex ?? pick(DESIGNS.find((q) => q.id === id)?.colors ?? ['#a31508', '#c79a06', '#0b2f77', '#d9d3c4']); this.vis.setPaint(this.hex); const s = this.vis.size; this.hw = s.W / 2; this.hl = s.L / 2; this.cz = s.fo - s.L / 2; this.m = CARS[id].mass; }
  /** Body centre (x, z refer to the front axle, like the model). */
  get bx() { return this.x + Math.sin(this.yaw) * this.cz; } get bz() { return this.z + Math.cos(this.yaw) * this.cz; }
}

const ball = new THREE.Sphere(), ballC = new THREE.Vector3(), view = new THREE.Frustum(), viewM = new THREE.Matrix4();
export class Person {
  walk: Walker; x = 0; z = 0; yaw = 0; route: { x: number; z: number }[] = []; speed = 1.4; wait = 0; angry = 0; inside = false; car: Npc | null; v: number; y = 0; act: Act = 'none'; face: number | null = null;
  /** People with nowhere to drive: they wander between spots around a stop, or hike along the road. */
  stroll: { site: Site | null; mate: Person | null; dir: number } | null = null; guard = 0; down = 0; /** The place they have taken in a shop. */ seat: Seat | null = null; staff = false; room: Site | null = null; /** Waiting by a wreck. */ stranded = false; retry = 0; /** Set for the player, who is moved by the controls. */ manual: number | null = null; private gone = 0; private sp = 0;
  constructor(v: number, car: Npc | null, scene: THREE.Scene) { this.v = v; this.car = car; this.walk = new Walker(v); this.speed = 1.25 + Math.random() * 0.3; scene.add(this.walk.root); }
  step(dt: number, ox: number, oz: number, cam: THREE.Vector3, stops: Stops, view?: THREE.Frustum) {
    this.room = stops.roomAt(this.x, this.z); this.walk.indoor(!!this.room);
    let sp = this.manual ?? 0; const t = this.route[0]; if (this.down > 0) { this.down -= dt; sp = 0; } else if (t && !this.inside && this.manual === null) { const dx = t.x - this.x, dz = t.z - this.z, r = Math.hypot(dx, dz); if (r < 0.15) this.route.shift(); else { sp = Math.min(this.speed, r / Math.max(dt, 1e-3)); this.x += dx / r * sp * dt; this.z += dz / r * sp * dt; const q = Math.atan2(dx, dz); this.yaw += wrap(q - this.yaw) * Math.min(1, dt * 8); } } else if (this.face !== null && this.manual === null) this.yaw += wrap(this.face - this.yaw) * Math.min(1, dt * 5);
    if (this.angry > 0) this.angry -= dt; const W = this.walk, r = W.root; const far = Math.hypot(this.x - ox - cam.x, this.z - oz - cam.z); r.visible = !this.inside && far < 260 && (!this.room || this.room.near) && (!view || far < 9 || view.intersectsSphere(ball.set(ballC.set(this.x - ox, this.y + 0.9, this.z - oz), 1.3))); W.shade(!this.room && far < 24); if (!r.visible) return;
    this.y = height(this.x, this.z) + (this.room ? 0.052 : 0.03); W.seat = this.seat?.seat ?? null; r.position.set(this.x - ox, this.y, this.z - oz); r.rotation.y = this.yaw; this.sp += (sp - this.sp) * Math.min(1, dt * 12); W.act = this.down > 0 ? 'down' : this.manual === null && this.angry > 0 && sp < 0.3 ? 'angry' : this.act === 'phone' || sp < 0.2 || this.manual !== null ? this.act : 'none'; this.gone += dt; if (far < 60 || this.gone > 0.066) { W.pose(this.gone, this.sp); this.gone = 0; }
  }
}
export interface TrafficSound { horn(gain: number, pan: number, pitch: number): void; thud(): void; chime(slide: boolean, gain: number): void }

export class Traffic {
  cars: Npc[] = []; people: Person[] = []; private scene: THREE.Scene; private stops: Stops; private snd: TrafficSound; private spawnT = 0; density = 1; private t = 0; nearest = 1e9; /** Car buyers' lots: more things to bump into, and people who work there. */ yards = new Map<number, Yard>(); /** Drives cars that are racing. */ steerRace: (c: Npc, dt: number) => void = () => {}; /** The player while on foot. */ me: Person | null = null; onHit: (vx: number, vz: number) => void = () => {}; onCaught: (p: Person) => void = () => {};
  constructor(scene: THREE.Scene, stops: Stops, snd: TrafficSound) { this.scene = scene; this.stops = stops; this.snd = snd; this.crash = new CrashWorld(roadGround); }

  private add(c: Npc) { this.cars.push(c); this.scene.add(c.vis.root); return c; }
  remove(c: Npc) { const i = this.cars.indexOf(c); if (i >= 0) this.cars.splice(i, 1); this.scene.remove(c.vis.root); c.vis.dispose(); if (c.live) this.park0(c); if (c.stall) c.stall.taken = null; }
  drop(p: Person) { const i = this.people.indexOf(p); if (i >= 0) this.people.splice(i, 1); if (p.seat) p.seat.taken = null; this.scene.remove(p.walk.root); p.walk.dispose(); for (const o of this.people) if (o.stroll?.mate === p) o.stroll.mate = null; }
  /** Make room, e.g. when the player's car is put back on the road. */
  clear(x: number, z: number, r: number) { for (const c of [...this.cars]) if (c.mode !== 'parked' && Math.hypot(c.x - x, c.z - z) < r) { if (c.owner) this.drop(c.owner); this.remove(c); } }

  spawnLane(dir: number, z: number, lane = Math.floor(Math.random() * 3)) {
    for (const c of this.cars) if (c.mode !== 'parked' && c.dir === dir && c.lane === lane && Math.abs(c.z - z) < 38) return null;
    const c = new Npc(randomCar()); c.dir = dir; c.lane = lane; c.d = LANES[lane] * dir; c.z = z; const base = [35.5, 32, 28.5][lane]; c.v0 = base + (Math.random() - 0.5) * 4 + (/Sport|Track|Super|Muscle/.test(INFO[c.id].kind) ? 2.5 : 0); c.v = c.v0 * 0.95; c.vis.setDriver(c.who); this.placeLane(c); return this.add(c);
  }
  private placeLane(c: Npc) { const h = headingAt(c.z); c.x = centerX(c.z) + c.d / Math.cos(h); const slip = Math.atan2(c.vd, Math.max(c.v, 4)); c.yaw = (c.dir > 0 ? h : h + Math.PI) + slip; c.vx = Math.sin(c.yaw) * c.v; c.vz = Math.cos(c.yaw) * c.v; }

  populate(pz: number) { for (let i = 0; i < 40 && this.count(1) < 15 * this.density; i++) { const z = pz + (Math.random() < 0.75 ? 70 + Math.random() * 800 : -90 - Math.random() * 250); this.spawnLane(1, z); } for (let i = 0; i < 30 && this.count(-1) < 10 * this.density; i++) this.spawnLane(-1, pz - 200 + Math.random() * 1100); }
  private count(dir: number) { let n = 0; for (const c of this.cars) if (c.dir === dir && c.mode !== 'parked' && c.mode !== 'race') n++; return n; }
  /** A rival for a street race, on full physics from the start. */
  racer(id: string, setup: Setup, z: number, d: number, v: number) { const c = new Npc(id), h = headingAt(z), p = c.phys = new Vehicle(roadGround, buildSpec(id, setup), setup); giveShell(p, id); p.place(centerX(z) + d / Math.cos(h), z, h, v); c.mode = 'race'; c.live = c.posed = true; c.dir = 1; c.vis.setDriver(c.who); this.crash.cars.push(p); this.trackRace(c, 0); return this.add(c); }
  private trackRace(c: Npc, dt: number) { const p = c.phys!, o = axleOf(p); c.x = o.x; c.z = o.z; c.yaw = o.yaw; c.vx = p.vel[0]; c.vz = p.vel[2]; c.w = p.w[1]; c.v = Math.max(0, p.speed); c.d = (c.x - centerX(c.z)) * Math.cos(headingAt(c.z)); for (let i = 0; i < 4; i++) c.roll4[i] = (c.roll4[i] + p.wheels[i].omega * dt) % 6.2832; }
  /** Out of the race: back into traffic, or left as a wreck. */
  retire(c: Npc, wrecked: boolean) { if (c.mode !== 'race') return; const p = c.phys!; c.inp = null; c.was = 'lane'; const sane = p.R[4] > 0.9 && p.power > 0.5 && p.wheels.every((w) => !w.flat && !w.gone) && c.d < -7 && c.d > -OUTER - 1 && p.R[8] > 0.8; if (wrecked || !sane) { c.mode = 'wreck'; c.struck = true; c.since = 1; c.timer = 0; c.hazard = true; return; } this.park0(c); c.posed = false; c.mode = 'lane'; c.vd = 0; c.a = 0; c.lane = clamp(Math.round((Math.abs(c.d) - 10.05) / LANE_W), 0, 2); c.calm = [35, 32, 29][c.lane]; c.v0 = Math.max(c.v, c.calm); }
  /** Park a car somewhere in particular; also used for the car the player abandons. */
  park(id: string, x: number, z: number, yaw: number, hex?: string) { const c = new Npc(id, hex); c.mode = 'parked'; c.x = x; c.z = z; c.yaw = yaw; c.v = 0; c.vis.setDriver(null); return this.add(c); }

  private fillSite(s: Site) {
    s.populated = true; const put = (st: Stall, id: string) => { const probe = DESIGNS.find((q) => q.id === id), cz = probe ? probe.fo - probe.L / 2 : -1.28, c = this.park(id, st.x - Math.sin(st.yaw) * cz, st.z - Math.cos(st.yaw) * cz, st.yaw); c.site = s; c.stall = st; st.taken = c; const p = new Person(c.who, c, this.scene); this.settle(p, s); p.wait = 40 + Math.random() * 140; this.people.push(p); c.owner = p; };
    const free = s.stalls.slice().sort(() => Math.random() - 0.5), n = s.stop.gas ? 4 + Math.floor(Math.random() * 3) : 6 + Math.floor(Math.random() * 4); let rare = conceptReady() && (s.stop.k + 1) % 3 === 0; for (let i = 0; i < n; i++) { put(free[i], rare ? 'concept' : randomCar(i === 1 && Math.random() < 0.6)); rare = false; } for (const p of s.pumps) if (Math.random() < 0.55) { put(p, randomCar()); const o = this.people[this.people.length - 1], c = o.car!, k = -c.vis.size.L * 0.62; if (o.seat) o.seat.taken = null; o.seat = null; const side = p.e > 19 ? 1 : -1, w = c.hw + 0.42; o.inside = false; o.wait = 25 + Math.random() * 60; o.act = 'pump'; o.x = c.x + Math.sin(c.yaw) * k + Math.cos(c.yaw) * w * side; o.z = c.z + Math.cos(c.yaw) * k - Math.sin(c.yaw) * w * side; o.yaw = o.face = c.yaw - side * Math.PI / 2; }
    this.addStrollers(s); for (const q of s.seats) if (q.staff) { const p = new Person(Math.floor(Math.random() * 60), null, this.scene); p.staff = true; this.sitAt(p, s, q); this.people.push(p); }
  }
  // ---- inside the shops
  /** A free place to stand or sit. The restroom hides people, so there is always one. */
  private seatIn(s: Site) { const open = s.seats.filter((q) => !q.staff && !q.hide && !q.taken), busy = s.seats.filter((q) => !q.staff && !q.hide && q.taken).length; return open.length && busy < 8 && Math.random() < 0.85 ? pick(open) : pick(s.seats.filter((q) => q.hide)); }
  private claim(p: Person, s: Site, q: Seat) { p.seat = q; if (!q.hide) q.taken = p; p.act = q.act; p.face = s.yaw + q.yaw; }
  private sitAt(p: Person, s: Site, q: Seat) { this.claim(p, s, q); const w = s.at(q.x, q.z); p.x = w.x; p.z = w.z; p.yaw = p.face!; p.inside = !!q.hide; p.route = []; }
  private settle(p: Person, s: Site) { this.sitAt(p, s, this.seatIn(s)); }
  /** Walk in through the door to a free place. */
  private enter(p: Person, s: Site, first: { x: number; z: number }[] = []) { const q = this.seatIn(s), w = s.at(q.x, q.z), v = q.via ? s.at(...q.via) : w, from = first.length ? first[first.length - 1] : p; const r = [...first, ...this.route(from, v, this.own ? [this.own] : [])]; if (q.via) r.push(w); this.claim(p, s, q); p.route = r; }

  private entry(s: Site, st: Stall): PathPt[] { // off the road, along the aisle, round into the stall
    const q = (e: number, dz: number, v: number) => { const p = sitePoint(s.stop, e, dz); return { x: p.x, z: p.z, v }; }, o: PathPt[] = [q(LANE_END - OUTER - 1.85, -190, 24), q(LANE_END - OUTER - 1.6, -150, 21), q(-1.4, -112, 17), q(5, -84, 12), q(18, -64, 9), q(27, -50, 8), q(29, -36, 7)]; const a = st.dz - 6.5; if (a > -34) for (let z = -26; z < a - 3; z += 10) o.push(q(29, z, 7)); for (let i = 0; i <= 6; i++) { const t = i / 6 * Math.PI / 2; o.push(q(29 + 6 * (1 - Math.cos(t)), a + 6.5 * Math.sin(t), 3.2)); } o.push(q(st.e + 0.0, st.dz, 1.6)); return o; }
  // ---- people on foot who aren't about to drive off
  private spot(s: Site) { const g = s.stop.gas, c = g ? 28.8 : 0, r = Math.random(), at = (e: number, dz: number, act: Act, out = true) => { const q = sitePoint(s.stop, e, dz); return { x: q.x, z: q.z, act, face: out ? q.h + Math.PI / 2 : Math.random() * 6.28, door: false }; };
    if (r < 0.2) return { ...s.door, act: 'none' as Act, face: 0, door: true }; if (r < 0.72) return at(40 + Math.random() * 0.5, c + (Math.random() - 0.5) * (g ? 23 : 20), pick<Act>(['phone', 'arms', 'none', 'phone', 'arms'])); if (g && r < 0.86) return at(pick([15.0, 23.0]), -28 + pick([-10.6, 10.6]) + (Math.random() - 0.5), pick<Act>(['arms', 'phone'])); return at(8 + Math.random() * 3, pick([-38, 6, 40]) + Math.random() * 5, pick<Act>(['phone', 'none']), false); }
  private addStrollers(s: Site) {
    const make = () => { const p = new Person(Math.floor(Math.random() * 60), null, this.scene); p.stroll = { site: s, mate: null, dir: 0 }; this.people.push(p); return p; }, n = 3 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) { const p = make(), q = this.spot(s); p.x = q.x; p.z = q.z; if (q.door) this.settle(p, s); else { p.act = q.act; p.face = p.yaw = q.face; } p.wait = 2 + Math.random() * 14; }
    const a = make(), b = make(), c = (s.stop.gas ? 28.8 : 0) + pick([-8, 8]), q = sitePoint(s.stop, 40.1, c), h = q.h; a.x = q.x + Math.sin(h) * 0.55; a.z = q.z + Math.cos(h) * 0.55; b.x = q.x - Math.sin(h) * 0.55; b.z = q.z - Math.cos(h) * 0.55; a.yaw = a.face = h + Math.PI; b.yaw = b.face = h; for (const p of [a, b]) { p.act = 'talk'; p.wait = 40 + Math.random() * 60; } a.stroll!.mate = b; b.stroll!.mate = a;
    if (Math.random() < 0.6) { const p = make(), dz = -150 - Math.random() * 120, w = sitePoint(s.stop, 4.2, dz); p.stroll = { site: null, mate: null, dir: 1 }; p.x = w.x; p.z = w.z; } // hiking in along the verge
  }
  private wander(p: Person, dt: number) {
    const S = p.stroll!; if (p.route.length) return; if (S.dir) { const s = nearestStop(p.z); if (p.z - s.z > -95 && p.z < s.z) { S.dir = 0; S.site = this.stops.sites.get(s.k) ?? null; if (!S.site) S.dir = 1; } else { const z = p.z + 12; p.route = [{ x: centerX(z) - (OUTER + 4.2) / Math.cos(headingAt(z)), z }]; return; } }
    p.wait -= dt; if (p.wait > 0 || !S.site) return; const q = this.spot(S.site), near = Math.hypot(q.x - p.x, q.z - p.z) < 1; if (q.door) { if (S.mate) { S.mate.stroll!.mate = null; S.mate = null; } this.enter(p, S.site); p.wait = 15 + Math.random() * 35; return; }
    if (near) { p.wait = 4; return; } if (S.mate) { S.mate.stroll!.mate = null; S.mate = null; } p.route = this.route(p, q, this.own ? [this.own] : []); p.act = q.act; p.face = q.face; p.wait = 8 + Math.random() * 22; }
  /** The player's own parked car, so people walk round it too. */
  own: { x: number; z: number; yaw: number; vis: CarVisual } | null = null;
  /** Everything a person can't walk through near a point. */
  solids(x: number, z: number): Box[] { const o: Box[] = []; for (const c of [...this.cars.filter((c) => Math.abs(c.z - z) < 14)]) o.push({ x: c.bx, z: c.bz, yaw: c.yaw, hw: c.hw, hl: c.hl, y0: 0, y1: 0 }); if (this.own) { const c = this.own, S = c.vis.size, k = S.fo - S.L / 2; o.push({ x: c.x + Math.sin(c.yaw) * k, z: c.z + Math.cos(c.yaw) * k, yaw: c.yaw, hw: S.W / 2, hl: S.L / 2, y0: 0, y1: 0 }); } for (const s of this.stops.sites.values()) if (Math.abs(s.stop.z - z) < 160) o.push(...s.boxes.filter((b) => Math.hypot(b.x - x, b.z - z) < 24), ...(s.near ? s.inner : [])); for (const y of this.yards.values()) if (Math.abs(y.stop.z - z) < 160) o.push(...y.boxes.filter((b) => Math.hypot(b.x - x, b.z - z) < 24)); return o; }
  /** Racket from a break-in: bystanders turn and shout, and the owner comes running if there is one. */
  raise(c: Npc, alarm: boolean) { if (alarm) c.alarm = 14; for (const p of this.people) if (p.stroll && !p.inside && p !== this.me && Math.hypot(p.x - c.x, p.z - c.z) < 22) { p.angry = 5; p.route = []; p.wait = 6; p.face = Math.atan2(c.x - p.x, c.z - p.z); } const o = c.owner; if (!o || o.guard > 0) return false; o.inside = false; o.act = 'none'; o.guard = 16; o.speed = 3.9; o.retry = 0; return true; }

  /** Drivers look before pulling out: nobody else manoeuvring close by or coming down the aisle. */
  private aisleClear(c: Npc) { for (const o of this.cars) if (o !== c && o.mode === 'path' && o.site === c.site) { const r = o.z - c.z; if (r > -48 && r < (o.leaving && !o.rev ? 9 : 16)) return false; } return true; }
  private exitPath(s: Site, dz0: number): PathPt[] { const q = (e: number, dz: number, v: number) => { const p = sitePoint(s.stop, e, dz); return { x: p.x, z: p.z, v }; }, o: PathPt[] = []; for (let z = dz0 + 4; z < 54; z += 9) o.push(q(29, z, 7)); o.push(q(25, 62, 9), q(12, 78, 12), q(2, 98, 16), q(-1.4, 125, 21), q(LANE_END - OUTER - 1.7, 160, 25), q(LANE_END - OUTER - 1.85, 200, 27)); return o; }

  // ---- crashes: any car about to touch something gets the same full physics as the player's
  crash: CrashWorld; private box = { throttle: 0, brake: 0, steer: 0, handbrake: 0 }; private near: Solid[] = [];
  private extent(c: Npc, t: number) { return { x: c.bx + c.vx * t, z: c.bz + c.vz * t, yaw: c.yaw, hw: c.hw + 0.06, hl: c.hl + 0.06 }; }
  /** Hand a car over to the crash physics, at exactly the speed and place it had. */
  promote(c: Npc) {
    if (c.live || this.cars.reduce((n, o) => n + (o.live && o.mode !== 'race' ? 1 : 0), 0) >= 7) return; let p = c.phys; const set = { ...STOCK, tc: 0, esc: 0 }; if (!p) { p = c.phys = new Vehicle(roadGround, buildSpec(c.id, set), set); giveShell(p, c.id); c.posed = false; }
    if (!c.posed) { const a = p.spec.cgToFront, bent = p.wheels.map((w) => [w.flat, w.gone]); p.place(c.x - Math.sin(c.yaw) * a, c.z - Math.cos(c.yaw) * a, c.yaw, c.rev ? 0 : c.v); p.vel[0] = c.vx; p.vel[2] = c.vz; p.w[1] = c.w; p.wheels.forEach((w, i) => { [w.flat, w.gone] = bent[i]; }); }
    if (c.mode !== 'wreck') { c.was = c.mode; c.wasD = c.d; } c.struck = false; c.live = true; c.posed = true; c.mode = 'wreck'; c.timer = 0; c.since = 0; p.shell!.awake = false; this.crash.cars.push(p); }
  private park0(c: Npc) { c.live = false; const i = this.crash.cars.indexOf(c.phys!); if (i >= 0) this.crash.cars.splice(i, 1); }

  /** Before the physics runs: who and what could touch during this frame? */
  prepare(dt: number, car: Vehicle, props: (x: number, z: number, r: number, out: Solid[]) => void, playing: boolean) {
    const s = car.spec, F = [car.R[6], car.R[8]], pL = s.body.front + s.body.rear + s.cgToFront + s.cgToRear, pc = s.cgToFront + s.body.front - pL / 2, t = dt + 0.02; if (this.crash.cars[0] !== car) this.crash.cars.unshift(car); if (!playing) { this.crash.solids = []; return; }
    const at = (k: number) => ({ x: car.pos[0] + F[0] * pc + car.vel[0] * k, z: car.pos[2] + F[1] * pc + car.vel[2] * k, yaw: Math.atan2(F[0], F[1]), hw: s.body.width / 2 + 0.06, hl: pL / 2 + 0.06 }), movers = [{ e: [at(0), at(t)], c: null as Npc | null }]; for (const c of this.cars) if (c.live && Math.hypot(c.vx, c.vz) > 0.3) movers.push({ e: [this.extent(c, 0), this.extent(c, t)], c });
    for (const m of movers) for (const c of this.cars) if (!c.live && c !== m.c && Math.hypot(c.bx - m.e[0].x, c.bz - m.e[0].z) < 7 + 80 * t) { if (overlap(m.e[0], this.extent(c, 0)) || overlap(m.e[1], this.extent(c, t)) || overlap(m.e[0], this.extent(c, t / 2))) this.promote(c); }
    const S = this.near; S.length = 0; for (const m of movers) { const x = m.e[0].x, z = m.e[0].z, L: Solid[] = []; props(x, z, 5, L); for (const st of this.stops.sites.values()) if (Math.abs(st.stop.z - z) < 170) for (const q of st.boxes) if (Math.hypot(q.x - x, q.z - z) < Math.hypot(q.hw, q.hl) + 6) L.push(q); for (const y of this.yards.values()) if (Math.abs(y.stop.z - z) < 170) for (const q of y.boxes) if (Math.hypot(q.x - x, q.z - z) < Math.hypot(q.hw, q.hl) + 6) L.push(q); for (const q of L) if (!S.includes(q)) S.push(q); } this.crash.solids = S; }

  /** What a car does with itself during and after a crash. */
  private inputs = (p: Vehicle) => { const c = this.cars.find((q) => q.phys === p), o = this.box; if (c?.mode === 'race' && c.inp) return c.inp; o.throttle = 0; o.steer = 0; o.handbrake = 0; o.brake = !c ? 0 : c.was === 'parked' ? 0.35 : c.struck && c.since > 0.25 ? 1 : 0; return o; };
  drive1(inp: Input, car: Vehicle) { this.crash.step((c) => (c === car ? inp : this.inputs(c))); for (const c of this.cars) if (c.live && !c.struck && c.mode !== 'race' && this.crash.hits.has(c.phys!)) { c.struck = true; c.dv = Math.hypot(...c.phys!.vel); } }

  private crashed(c: Npc, dt: number) {
    const p = c.phys!, o = axleOf(p), up = p.R[4], bx = Math.hypot(p.vel[0], p.vel[1], p.vel[2]), turn = Math.hypot(...p.w); c.x = o.x; c.z = o.z; c.yaw = o.yaw; c.vx = p.vel[0]; c.vz = p.vel[2]; c.w = p.w[1]; c.v = Math.max(0, p.speed); c.since += dt; for (let i = 0; i < 4; i++) c.roll4[i] = (c.roll4[i] + p.wheels[i].omega * dt) % 6.2832;
    if (!Number.isFinite(p.pos[0] + p.vel[0] + p.quat[0])) { console.error('crash physics lost a car'); this.remove(c); return; }
    const off = () => { this.park0(c); };
    if (!c.struck) { if (c.since > 0.22) { off(); c.posed = false; if (c.was === 'lane') { c.d = (c.x - centerX(c.z)) * Math.cos(headingAt(c.z)); c.vd = 0; } if (c.was === 'parked') c.v = c.vx = c.vz = c.w = 0; c.mode = c.was; } return; } // it was only close
    if (c.was === 'parked') { if (c.since < dt * 1.5) c.alarm = Math.max(c.alarm, 9); } else { c.hazard = true; c.a = -3; } if (bx > 0.12 || turn > 0.1 || p.shell!.awake) { c.timer = 0; return; } c.timer += dt; if (c.timer < 0.5) return; c.v = c.vx = c.vz = c.w = 0; if (c.live) off();
    if (c.was === 'parked') { c.mode = 'parked'; return; }
    const h = headingAt(c.z), d = (c.x - centerX(c.z)) * Math.cos(h), straight = Math.abs(wrap(c.yaw - (c.dir > 0 ? h : h + Math.PI))) < 0.6, runs = up > 0.9 && p.power > 0.55 && p.wheels.every((w) => !w.flat && Math.abs(w.toe) < 0.06), clear = Math.abs(d) < OUTER + 3 && Math.sign(d) === -c.dir;
    if (runs && straight && clear) { if (c.timer > 3.5) { c.mode = 'lane'; c.posed = false; c.d = d; c.vd = 0; c.v = 0.5; c.hazard = false; c.lane = clamp(Math.round((Math.abs(d) - 10.05) / LANE_W), 0, 2); c.honk = 1.2; c.v0 *= 0.85; } return; }
    if (c.timer > 2.2 && !c.owner && !c.out && up > 0.6) { c.out = true; c.vis.setDriver(null); const q = this.doorOf(c), w = new Person(c.who, c, this.scene), s = Math.sign(d) || -1; w.x = q.x; w.z = q.z; w.yaw = c.yaw; w.angry = 6; w.stranded = true; w.act = 'phone'; const e = OUTER + 2.4 + Math.random() * 1.5; w.route = this.route(w, { x: centerX(c.z + 4) + s * Math.max(e, Math.abs(d) + (Math.abs(d) > OUTER ? 2.5 : 0)) / Math.cos(h), z: c.z + 4 * c.dir }); w.face = c.yaw + Math.PI; this.people.push(w); c.owner = w; } }

  update(dt: number, car: Vehicle, playing: boolean, onFoot: Person | null) {
    this.t += dt; this.me = onFoot; const px = car.pos[0], pz = car.pos[2], fx = onFoot ? onFoot.x : px, fz = onFoot ? onFoot.z : pz, fv = onFoot ? 0 : car.vel[2], s = car.spec, F = [car.R[6], car.R[8]], pyaw = Math.atan2(F[0], F[1]), sl = slopeX(pz), pd = (px - centerX(pz)) / Math.sqrt(1 + sl * sl), pvz = car.vel[2];
    const pL = s.body.front + s.body.rear + s.cgToFront + s.cgToRear; const player = { x: px, z: pz };
    // population
    this.spawnT -= dt; if (this.spawnT <= 0) { this.spawnT = 0.35; for (const dir of [1, -1]) if (this.count(dir) < (dir > 0 ? 15 : 10) * this.density) { const lane = Math.floor(Math.random() * 3), v = [35, 31, 28][lane] * dir, ahead = v < fv ? 1 : v > fv + 2 ? -1 : pick([1, -1]); this.spawnLane(dir, fz + (ahead > 0 ? 620 + Math.random() * 380 : -260 - Math.random() * 120), lane); } }
    for (const c of [...this.cars]) { const r = c.z - fz; if (c.mode === 'race' ? false : c.mode === 'parked' || c.mode === 'wreck' ? Math.abs(r) > 1400 : r > 1150 || r < -480) { if (c.owner) this.drop(c.owner); this.remove(c); } }
    for (const st of this.stops.sites.values()) if (!st.populated && Math.abs(st.stop.z - fz) < 1150) this.fillSite(st);
    for (const y of this.yards.values()) if (Math.abs(y.stop.z - fz) < 900 && !this.people.some((p) => p.staff && Math.hypot(p.x - y.desk.x, p.z - y.desk.z) < 3)) { const p = new Person(17, null, this.scene); p.staff = true; p.act = 'arms'; p.x = y.desk.x; p.z = y.desk.z; p.yaw = p.face = y.desk.yaw; this.people.push(p); }
    this.nearest = 1e9;

    for (const c of this.cars) {
      const dx = fx - c.x, dz = fz - c.z; c.dist = Math.hypot(dx, dz); if (c.mode === 'lane') this.drive(c, dt, pz, pd, pvz, pyaw, s.body.width, pL, car.speed, playing); else if (c.mode === 'path') this.follow(c, dt, player); else if (c.mode === 'wreck') this.crashed(c, dt); else if (c.mode === 'race') { this.trackRace(c, dt); if (!Number.isFinite(c.x + c.z + c.yaw)) { console.error('crash physics lost a racer'); this.remove(c); } else this.steerRace(c, dt); }
      if (c.mode !== 'parked' && c.v > 8) this.nearest = Math.min(this.nearest, c.dist);
      if (c.honk > 0) { if (c.blinkT !== -1 && c.honk > 0.05 && c.alarm <= 0) { this.snd.horn(clamp(1 - c.dist / 90, 0, 1) * Math.min(1, c.honk * 2), clamp(-(dx * F[1] - dz * F[0]) / 20 * -1, -1, 1), 0.85 + (c.n % 7) * 0.05); } c.honk -= dt; }
      if (c.alarm > 0) { c.alarm -= dt; if ((this.t * 2.2 | 0) % 2 === 0) this.snd.horn(clamp(1 - c.dist / 90, 0, 1) * 0.7, 0, 1.15); }
    }
    if (onFoot && onFoot.down <= 0 && !onFoot.inside) for (const c of this.cars) if (c.dist < 7 && c.v > 1.5) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), u = (onFoot.x - c.bx) * k - (onFoot.z - c.bz) * s, w = (onFoot.x - c.bx) * s + (onFoot.z - c.bz) * k; if (Math.abs(u) < c.hw + 0.22 && Math.abs(w) < c.hl + 0.3) { this.snd.thud(); this.onHit(c.vx, c.vz); c.honk = 1; c.v *= 0.6; break; } }
    this.folk(dt, car, onFoot);
  }

  /** Move one car's damage onto another set of physics, when the player changes cars. */
  static handOver(from: Vehicle | null, to: Vehicle, id: string) { to.shell = null; to.power = to.coolant = 1; to.leak = 0; for (const w of to.wheels) { w.ox = w.oy = w.oz = w.toe = 0; w.flat = w.gone = false; } if (from?.shell) { to.shell = from.shell; to.power = from.power; to.coolant = from.coolant; to.leak = from.leak; to.wheels.forEach((w, i) => { const f = from.wheels[i]; w.ox = f.ox; w.oy = f.oy; w.oz = f.oz; w.toe = f.toe; w.flat = f.flat; w.gone = f.gone; }); to.configure(to.spec, to.setup); } else giveShell(to, id); }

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
    if (c.calm && c.v0 > c.calm) c.v0 = Math.max(c.calm, c.v0 - dt * 2.4); a = clamp(a, -8.5, 2.2); c.a += (a - c.a) * Math.min(1, dt * 8); c.v = Math.max(0, c.v + c.a * dt); const goal = target + clamp(c.swerve, -1.7, 1.7), maxV = Math.min(1.7, 0.1 + c.v * 0.12) * (Math.abs(c.swerve) > 0.2 ? 2 : 1), acc = clamp((goal - cd) * 1.7 - c.vd * 2.3, -2.6, 2.6); c.vd = clamp(c.vd + acc * dt, -maxV, maxV);
    const h = headingAt(c.z); c.d += c.vd * dt * dir; c.z += c.v * Math.cos(h) * dt * dir; c.steer = clamp(acc * 0.03, -0.1, 0.1); this.placeLane(c); if (c.blinkT > 0) c.blinkT -= dt; else if (c.blinkT > -1) c.blink = 0; if (c.visit) { c.blink = -1; const r = c.visit.stop.z - c.z; if (r < 192) { const s = c.visit, st = s.stalls.filter((q) => !q.taken); if (c.lane === 2 && Math.abs(c.vd) < 0.4 && st.length) { c.stall = pick(st); c.stall.taken = c; c.site = s; c.path = smoothPath([{ x: c.x, z: c.z, v: c.v }, ...this.entry(s, c.stall).filter((p) => p.z > c.z + 8)]); c.pi = 0; c.mode = 'path'; c.rev = false; c.leaving = false; } c.visit = null; } }
  }

  private follow(c: Npc, dt: number, player: { x: number; z: number }) { // drive along a polyline, slowing for whatever is in the way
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
    if (!c.leaving) { c.mode = 'parked'; c.v = c.vx = c.vz = 0; c.a = 0; c.blink = 0; c.yaw = c.stall?.yaw ?? c.yaw; c.vis.setDriver(null); if (c.site) { const p = new Person(c.who, c, this.scene), q = this.doorOf(c); p.x = q.x; p.z = q.z; p.yaw = c.yaw; this.enter(p, c.site, [this.noseOf(c)]); p.wait = 45 + Math.random() * 90; this.people.push(p); c.owner = p; } return; }
    if (c.rev) { c.rev = false; if (c.site) { const dz = c.z - c.site.stop.z; c.path = smoothPath([{ x: c.x, z: c.z, v: 5 }, ...this.exitPath(c.site, dz)]); c.pi = 1; if (c.stall) c.stall.taken = null; c.stall = null; } return; }
    c.mode = 'lane'; c.dir = 1; c.lane = 2; c.d = (c.x - centerX(c.z)) * Math.cos(headingAt(c.z)); c.vd = 0; c.site = null; c.leaving = false; c.blink = 0; }
  doorOf(c: { x: number; z: number; yaw: number; vis: CarVisual }) { const [a, b] = c.vis.door, s = Math.sin(c.yaw), k = Math.cos(c.yaw); return { x: c.x + a * k + b * s, z: c.z - a * s + b * k }; }
  private noseOf(c: Npc) { const a = c.hw + 0.4, b = c.vis.size.fo + 0.7, s = Math.sin(c.yaw), k = Math.cos(c.yaw); return { x: c.x + a * k + b * s, z: c.z - a * s + b * k }; }

  private folk(dt: number, car: Vehicle, me: Person | null) {
    const fz = me ? me.z : car.pos[2]; for (const p of [...this.people]) { if (p === me || p.down > 0) continue; const c = p.car; if (Math.abs(p.z - fz) > 1500) { this.drop(p); continue; }
      const dx = p.x - car.pos[0], dz = p.z - car.pos[2], r = Math.hypot(dx, dz), vv = Math.hypot(car.vel[0], car.vel[2]); if (!p.inside && !p.room && r < 3.2 + vv * 0.5 && vv > 1.5 && (dx * car.vel[0] + dz * car.vel[2]) / Math.max(r * vv, 0.1) > 0.3) { const s = Math.sign(dx * car.vel[2] - dz * car.vel[0]) || 1, nx = car.vel[2] / vv * s, nz = -car.vel[0] / vv * s; p.x += nx * 5.5 * dt; p.z += nz * 5.5 * dt; p.angry = 2.5; if (r < 1.25 && vv > 5) { p.down = 5; p.route = []; p.angry = 11; p.yaw = Math.atan2(-car.vel[0], -car.vel[2]); this.snd.thud(); } } // jump clear, or not quite
      if (p.stranded) { if (!p.route.length && p.angry <= 0) p.act = 'phone'; continue; } if (p.staff) continue; if (p.seat?.hide && !p.route.length && p.room) p.inside = true; if (p.guard > 0) { this.defend(p, dt, me); continue; } if (p.stroll) { this.wander(p, dt); continue; }
      if (!p.route.length) { if (p.wait > 0) { p.wait -= dt; }
        else if (c && this.cars.includes(c) && c.mode === 'parked' && c.site && !c.posed) { const q = this.doorOf(c); if (!p.inside && Math.hypot(p.x - q.x, p.z - q.z) < 0.4 && !this.aisleClear(c)) continue; if (!p.inside && Math.hypot(p.x - q.x, p.z - q.z) < 0.4) { this.drop(p); c.owner = null; c.vis.setDriver(c.who); if (c.stall && c.site.stalls.includes(c.stall)) { c.leaving = true; c.rev = true; c.mode = 'path'; c.path = smoothPath(this.entry(c.site, c.stall)).filter((k) => k.v < 3.3); c.pi = c.path.length - 1; } else if (c.site && c.stall) { c.leaving = true; c.mode = 'path'; const dz = c.stall.dz; c.path = smoothPath([{ x: c.x, z: c.z, v: 3 }, ...[8, 16].map((o) => ({ ...sitePoint(c.site!.stop, c.stall!.e, dz + o), v: 5 })), { ...sitePoint(c.site.stop, 27, 4), v: 6 }, ...this.exitPath(c.site, 8)]); c.pi = 1; c.stall.taken = null; c.stall = null; } } else { p.inside = false; p.speed = 1.4; const n = this.noseOf(c); p.route = c.site.stalls.includes(c.stall!) ? [...this.route(p, n), q] : this.route(p, q); p.act = 'none'; p.face = null; } }
        else if (p.angry <= 0 && !p.inside) { p.inside = false; if (Math.hypot(p.x - (me?.x ?? car.pos[0]), p.z - fz) > 160) this.drop(p); } else if (!c || !this.cars.includes(c)) { if (p.inside && Math.hypot(p.x - (me?.x ?? car.pos[0]), p.z - fz) > 200) this.drop(p); } } }
  }
  /** An owner protecting their car: chases off whoever is at it, then goes back to what they were doing. */
  private defend(p: Person, dt: number, me: Person | null) {
    const c = p.car, site = c?.site; p.guard -= dt; const at = me ?? null, near = at && c && Math.hypot(at.x - c.bx, at.z - c.bz) < 9 ? at : null; if (near && !near.inside && Math.hypot(p.x - near.x, p.z - near.z) < 1.5) { p.route = []; p.angry = 4; p.face = Math.atan2(near.x - p.x, near.z - p.z); this.onCaught(p); return; }
    p.retry -= dt; if (p.retry <= 0 && c) { p.retry = 0.6; const q = near && !near.inside ? near : this.doorOf(c); if (Math.hypot(p.x - q.x, p.z - q.z) > 1.2) p.route = this.route(p, q); else if (near?.inside) this.onCaught(p); else p.angry = Math.max(p.angry, 1); } if (p.guard <= 0) { p.guard = 0; p.speed = 1.4; p.angry = 0; p.wait = 30 + Math.random() * 30; if (site) this.enter(p, site); } }
  /** The owner notices: runs out after the car, waving. */
  stolen(c: Npc) { const p = c.owner; this.remove(c); if (p) { const from = { x: p.x, z: p.z }; p.car = null; p.guard = 0; p.act = 'none'; p.inside = false; p.speed = 4.6; p.angry = 24; p.wait = 0; const dx = c.x - from.x, dz = c.z - from.z, r = Math.hypot(dx, dz) || 1; p.route = this.route(p, { x: c.x - dx / r * 1.6, z: c.z - dz / r * 1.6 }); p.act = 'none'; } }
  /** Shortest walk between two points that goes round parked cars rather than through them. */
  route(a: { x: number; z: number }, b: { x: number; z: number }, extra: { x: number; z: number; yaw: number; vis: CarVisual }[] = []): { x: number; z: number }[] {
    const A = this.stops.roomAt(a.x, a.z), B = this.stops.roomAt(b.x, b.z), o: { x: number; z: number }[] = []; let from = { x: a.x, z: a.z }; if (a instanceof Person && a.seat) { if (A && a.seat.via && !a.route.length) o.push(from = A.at(...a.seat.via)); a.seat.taken = null; a.seat = null; }
    if (A && A === B) return [...o, ...this.path(from, b, [], A)]; if (A) { const i = A.at(3.9, 0); o.push(...this.path(from, i, [], A), { ...A.door }); from = A.door; } if (B) { const i = B.at(3.9, 0); o.push(...this.path(from, B.door, extra), i, ...this.path(i, b, [], B)); } else o.push(...this.path(from, b, extra)); return o; }
  private path(a: { x: number; z: number }, b: { x: number; z: number }, extra: { x: number; z: number; yaw: number; vis: CarVisual }[] = [], room: Site | null = null) {
    const near = [...(room ? [] : this.cars.filter((c) => Math.hypot(c.x - a.x, c.z - a.z) < 25)), ...extra].map((c) => { const S = c.vis.size, k = S.fo - S.L / 2; return { x: c.x + Math.sin(c.yaw) * k, z: c.z + Math.cos(c.yaw) * k, s: Math.sin(c.yaw), c: Math.cos(c.yaw), w: S.W / 2 + 0.22, l: S.L / 2 + 0.22 }; });
    if (room) for (const q of room.inner) near.push({ x: q.x, z: q.z, s: Math.sin(q.yaw), c: Math.cos(q.yaw), w: q.hw + 0.2, l: q.hl + 0.2 }); else for (const s of this.stops.sites.values()) if (Math.abs(s.stop.z - a.z) < 160) for (const q of s.boxes) if (Math.hypot(q.x - a.x, q.z - a.z) < 45 && q.y1 - q.y0 < 4.5) near.push({ x: q.x, z: q.z, s: Math.sin(q.yaw), c: Math.cos(q.yaw), w: q.hw + 0.25, l: q.hl + 0.25 });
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
      if (c.phys && c.posed) { poseCar(v, c.phys, ox, oz, c.roll4); v.lamps(c.mode === 'wreck' && c.live ? 1.7 : c.mode === 'race' ? ((c.inp?.brake ?? 0) > 0.05 ? 1.7 : 0.22) : 0.1, c.mode === 'race' ? 1 : 0, c.hazard || c.alarm > 0 ? (on ? 100 : 0) : 0); continue; } if (c.phys?.shell?.absorbed) v.bend(c.phys);
      const hF = height(c.x, c.z), hR = height(c.x - s * S.wb, c.z - k * S.wb); c.pitch += ((c.mode === 'parked' ? 0 : clamp(c.a * 0.0045, -0.03, 0.02)) - c.pitch) * Math.min(1, dt * 7); const latA = c.mode === 'lane' ? c.steer * 6 : 0; c.roll += (clamp(latA * 0.02, -0.04, 0.04) - c.roll) * Math.min(1, dt * 5); let cross = 0; if (near) cross = (height(c.x + k * 0.8, c.z - s * 0.8) - height(c.x - k * 0.8, c.z + s * 0.8)) / 1.6;
      const { m, f, l, u } = this.g; f.set(s, (hF - hR) / S.wb + c.pitch, k).normalize(); l.set(k, cross + c.roll, -s); u.crossVectors(f, l).normalize(); l.crossVectors(u, f); m.makeBasis(l, u, f); v.root.quaternion.setFromRotationMatrix(m); v.root.position.set(c.x - ox, hF + 0.02 - c.pitch * S.wb * 0.5, c.z - oz);
      const brake = c.mode === 'parked' ? 0 : c.a < -0.7 || c.v < 0.2 ? 1.7 : 0.22; v.lamps(brake, c.mode === 'parked' ? 0 : 0.7, c.hazard || c.alarm > 0 ? (on ? 100 : 0) : c.blink * on);
      if (near) { c.spin = (c.spin + (c.rev ? -c.v : c.v) * dt / S.R) % (Math.PI * 2); for (let i = 0; i < 4; i++) v.wheel(i, S.R + c.pitch * S.wb * (i < 2 ? 0.5 : -0.5), i < 2 ? c.steer : 0, c.spin); v.steering(c.steer * 8); v.look(c.dist < 16 ? wrap(Math.atan2(car.pos[0] - c.x, car.pos[2] - c.z) - c.yaw) : 0); } }
    for (const s of this.stops.sites.values()) if (s.near) { const was = s.want; s.want = this.people.some((p) => !p.inside && !p.staff && Math.hypot(p.x - s.door.x, p.z - s.door.z) < 2.1 && (p.manual === null ? p.route.length > 0 : true)); if (s.want && !was) this.snd.chime(s.stop.gas, Math.max(0, 1 - Math.hypot(s.door.x - ox - cam.position.x, s.door.z - oz - cam.position.z) / 22)); }
    cam.updateMatrixWorld(); view.setFromProjectionMatrix(viewM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); for (const p of this.people) p.step(dt, ox, oz, cam.position, this.stops, view);
  }
}

/** Do two boxes on the ground overlap? */
function overlap(a: { x: number; z: number; yaw: number; hw: number; hl: number }, b: typeof a) { for (const y of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) { const x = Math.sin(y), z = Math.cos(y), r = (q: typeof a) => q.hl * Math.abs(Math.sin(q.yaw) * x + Math.cos(q.yaw) * z) + q.hw * Math.abs(Math.cos(q.yaw) * x - Math.sin(q.yaw) * z); if (Math.abs((b.x - a.x) * x + (b.z - a.z) * z) > r(a) + r(b)) return false; } return true; }
function smoothPath(p: PathPt[]) { const o: PathPt[] = []; for (let i = 0; i < p.length - 1; i++) { const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)], n = Math.max(1, Math.round(Math.hypot(c.x - b.x, c.z - b.z) / 1.6)); for (let j = 0; j < n; j++) { const t = j / n, f = (w: number, x: number, y: number, z: number) => 0.5 * (2 * x + (y - w) * t + (2 * w - 5 * x + 4 * y - z) * t * t + (3 * x - w - 3 * y + z) * t * t * t); o.push({ x: f(a.x, b.x, c.x, d.x), z: f(a.z, b.z, c.z, d.z), v: b.v + (c.v - b.v) * t }); } } o.push(p[p.length - 1]); return o; }
