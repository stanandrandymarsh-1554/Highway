import type * as THREE from 'three';
import { STOCK, type Setup } from '../physics/spec.ts';
import { Driver } from '../physics/driver.ts';
import { Pilot } from '../physics/pilot.ts';
import type { Input, Vehicle } from '../physics/vehicle.ts';
import type { Solid } from '../physics/crash.ts';
import { Person, inBox, type Npc, type Traffic } from '../world/traffic.ts';
import { centerX, headingAt, height, INNER, LANE_END, LANES, nearestTrap, OUTER, trapAt } from '../world/road.ts';
import { BOOK, HEAT_MAX, heatAfter, levelOf, type Crime, type Sheet } from './charges.ts';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v), wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const off = (x: number, z: number) => (x - centerX(z)) * Math.cos(headingAt(z));
const FIT: Record<string, Setup> = { patrol: { ...STOCK, engine: 1, tires: 2, springs: 1.3, dampers: 1.2 }, pursuit: { ...STOCK, engine: 1, tires: 2, springs: 1.15 } };
/** Cars after you at once, and how many they'll send in all, by how wanted you are. */
const WANT = [0, 2, 3, 4], ALLOW = [0, 4, 7, 11], HIDE = [0, 14, 20, 26];

type Job = 'chase' | 'arrest' | 'recall' | 'idle';
interface Unit { c: Npc; pilot: Pilot; hands: Driver; job: Job; slot: number; lane: number; think: number; stuck: number; back: number; backs: number; side: number; push: number; pushT: number; /** Speed they're bringing you down to from in front. */ slow: number; dir: number; sees: boolean; cop: Person | null; cap: number; wayT: number; far: number; /** Pulling up to let the officer out. */ halt: boolean }
export interface PoliceUi { say(s: string, ms?: number): void; siren(gain: number, pan: number, shift: number, close: boolean): void; miles(m: number): string; speed(v: number): string; busted(s: Sheet): void; rocks(x: number, z: number, r: number, out: Solid[]): void }
interface Mark { x: number; z: number; vx: number; vz: number; v: number; yaw: number; hw: number; hl: number; d: number; foot: Person | null }

/** The highway patrol. Their cars run on the same physics as yours: they can crash, spin, burst tyres and be outrun. */
export class Police {
  heat = 0; sheet: Sheet = {}; units: Unit[] = []; blocks: Npc[] = []; /** How close you are to being caught, 0 to 1. */ hold = 0; /** Seconds since anyone had eyes on you. */ lost = 0; /** Until the first car is on its way. */ delay = 0; caught = false; on = true;
  private sent = 0; private cool = 0; private chased = 0; private lookT = 0; private postT = 0; private blockT = 25; private seen = { x: 0, z: 0, vx: 0, vz: 0 }; private t = 0; private met = false; private raced = false; private raceT = 0; private m!: Mark; private near: { d: number; z: number; v: number; hw: number; hl: number; o: Npc | null }[] = []; private shown = '';
  /** Cars sitting by the road with radar, by place; null where nobody is on duty this time. */ posts = new Map<number, Npc | null>(); /** How sharp each officer is this time past, and how long they've had you on radar. */ private radar = new Map<Npc, { luck: number; t: number }>();
  private scene: THREE.Scene; private traffic: Traffic; private ui: PoliceUi; private el = document.querySelector<HTMLElement>('#cops')!;
  constructor(scene: THREE.Scene, traffic: Traffic, ui: PoliceUi) {
    this.scene = scene; this.traffic = traffic; this.ui = ui;
    traffic.onRunOver = (p) => { this.report(p.officer ? 'police' : 'assault', p.officer ? 'You hit a police officer' : 'You hit someone. They called the police.', p.officer ? 0 : 14); };
    traffic.onSmash = (c, v, fault) => { if (!fault || v < (c.cop ? 8 : 4.5)) return; if (c.cop) this.report('police', 'You rammed a police car', 0); else if (c.mode !== 'race' && c.was !== 'parked') this.report('ramming', 'You left the scene of a crash', 12); };
  }
  get level() { return levelOf(this.heat); } get wanted() { return this.level > 0; } owns(c: Npc) { return this.units.some((u) => u.c === c); }

  /** Something was done. `after`: how long until a car gets there if none is about. */
  report(k: Crime, say: string, after: number) {
    if (this.caught || !this.on) return; const was = this.level; if (k === 'theft' && this.sheet.breakin) { if (--this.sheet.breakin <= 0) delete this.sheet.breakin; } this.sheet[k] = Math.min(BOOK[k].most, (this.sheet[k] ?? 0) + 1); this.heat = heatAfter(this.heat, k); if (this.level > was) { this.sent = Math.min(this.sent, ALLOW[was]); this.ui.say(say, 2800); if (!was) { this.delay = this.patrol(170) ? 0 : after; this.lost = 0; this.chased = 0; this.met = false; this.cool = 0; this.blockT = 25; this.shout(); } } }
  /** The closest patrol car, in traffic or by the road, near enough to join in. */
  private patrol(r: number) { let b: Npc | undefined; if (this.m) for (const c of this.onDuty()) { const q = Math.hypot(c.bx - this.m.x, c.bz - this.m.z); if (q < r) { r = q; b = c; } } return b; }
  private onDuty() { const P = [...this.posts.values()]; return this.traffic.cars.filter((c) => c.cop && (c.mode === 'lane' || c.mode === 'parked' && !c.phys && P.includes(c))); }
  /** Now and then somebody is sitting in one of the places along the road made for it. */
  private station() {
    const m = this.m; for (const [k, c] of this.posts) { const z = c ? c.bz : NaN; if (c && (!this.traffic.cars.includes(c) || c.mode !== 'parked')) this.posts.set(k, null); else if (c && Math.abs(z - m.z) > 1300) { this.traffic.remove(c); this.posts.delete(k); } else if (!c && Math.abs(trapAt(k).z - m.z) > 2000) this.posts.delete(k); }
    const T = nearestTrap(m.z + 700 * (Math.abs(m.vz) > 3 ? Math.sign(m.vz) : m.d > 0 ? -1 : 1)), far = Math.abs(T.z - m.z); if (this.wanted || far > 950 || this.posts.has(T.k)) return; if (far < 420 || Math.random() < 0.5) { this.posts.set(T.k, null); return; }
    const h = headingAt(T.z), yaw = h + T.yaw, c = this.traffic.park('patrol', centerX(T.z) + T.d / Math.cos(h), T.z, yaw); c.x -= Math.sin(yaw) * c.cz; c.z -= Math.cos(yaw) * c.cz; c.dir = 1; c.vis.setDriver(c.who); this.posts.set(T.k, c); }
  /** Radar only looks forward from a moving car, so nobody is caught from behind, and not every officer is paying attention. */
  private clock(dt: number) {
    const m = this.m, on = this.onDuty(); for (const c of [...this.radar.keys()]) if (!on.includes(c)) this.radar.delete(c); for (const c of on) {
      const r = Math.hypot(c.bx - m.x, c.bz - m.z); if (r > 320) { this.radar.delete(c); continue; } let q = this.radar.get(c); if (!q) this.radar.set(c, q = { luck: Math.random(), t: 0 }); if (m.foot || m.v < 46) { q.t = 0; continue; }
      const post = c.mode === 'parked', across = Math.sign(m.d) !== Math.sign(post ? off(c.bx, c.bz) : c.d) && !(post && Math.abs(off(c.bx, c.bz)) < INNER), front = (m.z - c.bz) * c.dir > c.hl + m.hl; if (!(post || front) || r > (across ? 110 : 150)) { q.t = 0; continue; }
      q.t += dt; if (q.t < 0.8 || q.luck > ((post ? 0.5 : 0.35) + (m.v - 46) / 90) * (across ? 0.3 : 1)) continue; q.t = 0.5; if (!this.clear(c.bx, c.bz, m.x, m.z, this.traffic.walls(m.z))) continue; this.report('speeding', `Clocked at ${this.ui.speed(m.v)}. Pull over.`, 0); return; } }
  private shout() { const c = this.patrol(260); if (c) this.join(c); }
  private unit(c: Npc): Unit { c.siren = true; const free = [0, 1, 2, 3].find((s) => !this.units.some((u) => u.slot === s)) ?? 0; const u: Unit = { c, pilot: new Pilot(), hands: new Driver(), job: 'chase', slot: free, lane: c.lane, think: 0, stuck: 0, back: 0, backs: 0, side: free % 2 ? 1 : -1, push: 0, pushT: 5 + Math.random() * 4, slow: 99, dir: c.dir, sees: false, cop: null, cap: c.id === 'pursuit' ? 82 : 62, wayT: 0, far: 0, halt: false }; this.units.push(u); this.sent++; return u; }
  private join(c: Npc) { if (this.traffic.enlist(c, FIT[c.id] ?? FIT.patrol)) this.unit(c); }
  /** Send another car, from behind or from further on, always out of sight. */
  private dispatch() {
    const m = this.m, side = m.d > 0 ? 1 : -1, run = Math.abs(m.vz) > 8 ? Math.sign(m.vz) : 0, fast = Math.abs(m.vz) > 38, front = !!run && Math.random() < (fast ? 0.75 : 0.35), way = run || -side, ahead = front ? way : -way, id = this.level > 1 && (this.units.some((u) => u.c.id === 'patrol') || Math.random() < 0.6) || Math.abs(m.vz) > 52 ? 'pursuit' : 'patrol';
    let z = m.z + ahead * (front ? 340 + Math.random() * 90 : 190 + Math.random() * 60); const d = front ? side * (LANE_END + 1.4) : LANES[1] * -side, v = front ? clamp(Math.abs(m.vz) * 0.7, 14, 40) : clamp(Math.abs(m.vz) + 9, 40, 58); for (let k = 0; k < 8 && this.traffic.cars.some((o) => o.mode !== 'parked' && Math.abs(o.z - z) < 14 && Math.abs(off(o.bx, o.bz) - d) < 2.4); k++) z += ahead * 16;
    const u = this.unit(this.traffic.racer(id, FIT[id], z, d, v, way)); u.lane = front ? 3 : 1; if (!front) { let best = -1; for (let l = 0; l < 4; l++) { const x = l < 3 ? LANES[l] * -side : side * (LANE_END + 1.35), g = this.traffic.cars.reduce((a, o) => (o.mode !== 'parked' && (o.bz - z) * way > 0 && Math.abs(off(o.bx, o.bz) - x) < 2 ? Math.min(a, Math.abs(o.bz - z)) : a), 150); if (g > best) { best = g; u.lane = l; } } } }

  /** Seen past buildings and hills? */
  private clear(ax: number, az: number, bx: number, bz: number, walls: Solid[]) { const r = Math.hypot(bx - ax, bz - az), n = Math.ceil(r / 2.2); if (walls.length) for (let i = 1; i < n; i++) { const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n; for (const b of walls) if (b.y1 - b.y0 > 2.2 && (b.hw > 0.8 || b.hl > 0.8) && inBox(b, x, z)) return false; } const ya = height(ax, az) + 1.4, yb = height(bx, bz) + 1.2; for (let i = 1; i < 8; i++) if (height(ax + (bx - ax) * i / 8, az + (bz - az) * i / 8) > ya + (yb - ya) * i / 8) return false; return true; }

  update(dt: number, car: Vehicle, me: Person | null, race: { racing: boolean; go: boolean; busy: boolean }) {
    this.t += dt; const s = car.spec, L = s.body.front + s.body.rear + s.cgToFront + s.cgToRear, pc = s.cgToFront + s.body.front - L / 2, yaw = Math.atan2(car.R[6], car.R[8]); const m: Mark = this.m = me ? { x: me.x, z: me.z, vx: 0, vz: 0, v: 0, yaw: me.yaw, hw: 0.3, hl: 0.3, d: off(me.x, me.z), foot: me } : { x: car.pos[0] + car.R[6] * pc, z: car.pos[2] + car.R[8] * pc, vx: car.vel[0], vz: car.vel[2], v: Math.hypot(car.vel[0], car.vel[2]), yaw, hw: s.body.width / 2, hl: L / 2, d: off(car.pos[0], car.pos[2]), foot: null };
    this.units = this.units.filter((u) => { if (this.traffic.cars.includes(u.c)) return true; if (u.cop) this.traffic.drop(u.cop); return false; }); this.blocks = this.blocks.filter((c) => this.traffic.cars.includes(c)); this.traffic.sirens = this.units.filter((u) => u.c.siren && u.job === 'chase').map((u) => u.c); this.traffic.patrols = !this.wanted;
    if (!this.on) return; if ((this.postT -= dt) <= 0) { this.postT = 0.5; this.station(); }
    // racing and speeding get noticed
    if (race.go && !this.raced) { this.raced = true; this.raceT = Math.random() < 0.6 ? 7 + Math.random() * 16 : Infinity; } if (!race.racing) this.raced = false; if (race.go && (this.raceT -= dt) <= 0) { this.raceT = Infinity; this.report('racing', 'Someone reported the race. Police on the way.', 1); }
    if (!this.wanted) { this.heat = Math.max(0, this.heat - dt * 0.008); if (!this.heat) this.sheet = {}; this.clock(dt); if (!this.wanted) { for (const u of [...this.units]) this.leave(u); this.quiet(); this.draw(); return; } }
    this.lookT -= dt; if (this.lookT <= 0) { this.lookT = 0.2; const walls = this.traffic.walls(m.z).filter((b) => Math.hypot(b.x - m.x, b.z - m.z) < 260); for (const u of this.units) { const r = Math.hypot(u.c.bx - m.x, u.c.bz - m.z), a = !!u.cop && Math.hypot(u.cop.x - m.x, u.cop.z - m.z) < 55 && (!m.foot?.room ? this.clear(u.cop.x, u.cop.z, m.x, m.z, walls) : u.cop.room === m.foot.room); u.sees = a || u.job === 'chase' && !u.cop && r < (m.foot ? 85 : 210) && !m.foot?.room && this.clear(u.c.bx, u.c.bz, m.x, m.z, walls); } }
    const seen = this.units.some((u) => u.sees); if (seen) { this.met = true; this.lost = 0; const flee = m.v > 12 || !!m.foot && (m.foot.manual ?? 0) > 2.5; if (flee) this.chased += dt; this.seen = { x: m.x, z: m.z, vx: m.vx, vz: m.vz }; if (this.chased > 8) this.sheet.evading = 1; if (flee && this.heat < 2.2) this.heat = Math.min(HEAT_MAX, this.heat + dt * 0.011); } else if (this.delay > 0) this.delay -= dt; else { this.lost += dt; if (this.lost < 8) { this.seen.x += this.seen.vx * dt; this.seen.z += this.seen.vz * dt; } }
    // send more
    const alive = this.units.filter((u) => u.job !== 'idle').length, want = Math.min(WANT[this.level], race.busy ? 2 : 4); this.cool -= dt; if (this.delay <= 0 && alive < want && this.sent < ALLOW[this.level] && this.cool <= 0 && (seen || !this.met || this.lost < 5) && !(m.foot && alive > 1)) { this.dispatch(); this.cool = this.met ? 7 : 1.5; }
    if (this.level > 2 && seen && !m.foot && Math.abs(m.vz) > 22) { this.blockT -= dt; if (this.blockT <= 0) { this.blockT = 55; this.roadblock(); } }
    for (const c of [...this.blocks]) if ((c.bz - m.z) * (Math.sign(m.vz) || 1) < -260 || Math.abs(c.bz - m.z) > 1200) this.unblock(c);
    this.near = this.traffic.cars.filter((o) => o.mode !== 'parked' || o.cop).map((o) => ({ d: off(o.bx, o.bz), z: o.bz, v: o.vz, hw: o.hw, hl: o.hl, o })); if (!m.foot) this.near.push({ d: m.d, z: m.z, v: m.vz, hw: m.hw, hl: m.hl, o: null });
    for (const u of [...this.units]) this.manage(u, dt); this.arrest(dt); this.quiet();
    if (!seen && this.delay <= 0 && this.lost > this.hide) this.calloff(); this.draw(); }
  private get hide() { return this.met ? HIDE[this.level] : 40; }
  /** You were out of sight when you changed cars: they're looking for the wrong one. */
  swapped() { if (!this.wanted || this.units.some((u) => u.sees)) return; if (!this.met) this.delay = 0; this.lost = Math.max(this.lost, this.hide - (this.met ? 5 : 12)); }

  /** They've lost you, or you've been dealt with. */
  calloff(say = true) { if (say && this.wanted) this.ui.say(this.met ? 'You lost them' : 'The police have moved on', 2600); this.heat = 0; this.sheet = {}; this.hold = 0; this.lost = 0; this.delay = 0; this.sent = 0; this.met = false; for (const u of [...this.units]) this.leave(u); for (const c of [...this.blocks]) if (Math.abs(c.bz - this.m.z) > 220) this.unblock(c); this.draw(); }
  /** Everything of theirs is taken off the road, for when you've been arrested. */
  vanish() { this.calloff(false); for (const u of [...this.units]) this.away(u); for (const c of [...this.blocks]) this.unblock(c); this.caught = false; }
  private away(u: Unit) { if (u.cop) { this.traffic.drop(u.cop); u.cop = null; u.c.owner = null; } this.units = this.units.filter((q) => q !== u); if (this.traffic.cars.includes(u.c)) this.traffic.remove(u.c); }
  private unblock(c: Npc) { if (c.owner) this.traffic.drop(c.owner); this.blocks = this.blocks.filter((q) => q !== c); if (this.traffic.cars.includes(c)) this.traffic.remove(c); }
  /** Lights off and back to ordinary traffic, or parked up until you're gone. */
  private leave(u: Unit) { const c = u.c, p = c.phys!; c.siren = false; const far = Math.hypot(c.bx - this.m.x, c.bz - this.m.z); if (far > 240) { this.away(u); return; } if (c.mode !== 'race') { this.units = this.units.filter((q) => q !== u); return; } if (!u.cop && p.speed > 5 && c.d < -INNER - 1 && c.d > -OUTER && p.R[8] > 0.9 && Math.abs(c.vx) < 6) { this.units = this.units.filter((q) => q !== u); this.traffic.retire(c, false); return; } u.job = 'idle'; if (u.cop) this.walkBack(u); }

  // ---- roadblock
  private roadblock() { const m = this.m, way = Math.sign(m.vz), side = m.d > 0 ? 1 : -1, z = m.z + way * (560 + Math.abs(m.vz) * 3); if (this.traffic.walls(z).length || m.d * way > 0 && Math.abs(m.d) > INNER) return; for (const [d, a, dz] of [[side * 10.7, 0.28, 0], [side * 16.9, -0.24, 1.6]]) { const h = headingAt(z + dz), yaw = h + Math.PI / 2 + a, x = centerX(z + dz) + d / Math.cos(h), c = this.traffic.park('patrol', x, z + dz, yaw); c.x -= Math.sin(yaw) * c.cz; c.z -= Math.cos(yaw) * c.cz; c.siren = true; this.blocks.push(c); const p = this.officer(c); p.x = centerX(z + way * 9) + side * (OUTER + 2 + Math.abs(a) * 9) / Math.cos(h); p.z = z + way * 9 + a * 6; p.act = 'arms'; p.face = p.yaw = way > 0 ? h + Math.PI : h; } this.ui.say(`Roadblock in ${this.ui.miles(Math.abs(z - m.z))}`, 3000); }

  // ---- officers on foot
  private officer(c: Npc) { const p = new Person(c.who, c, this.scene), q = this.traffic.doorOf(c); p.x = q.x; p.z = q.z; p.yaw = c.yaw; p.officer = true; this.traffic.people.push(p); c.owner = p; c.vis.setDriver(null); return p; }
  private walkBack(u: Unit) { const p = u.cop; if (!p) return; const q = this.traffic.doorOf(u.c), r = Math.hypot(p.x - q.x, p.z - q.z); if (p.down > 0) return; if (r < 0.8 || Math.hypot(p.x - this.m.x, p.z - this.m.z) > 130) { this.traffic.drop(p); u.cop = null; u.c.owner = null; u.c.vis.setDriver(u.c.who); if (u.job === 'recall') { u.job = 'chase'; u.pilot = new Pilot(); u.stuck = 0; } return; } p.speed = 4.4; p.act = 'none'; p.face = null; if ((p.retry -= 1 / 60) <= 0 || !p.route.length) { p.retry = 0.7; p.route = this.traffic.route(p, q); } }
  private pursue(u: Unit, dt: number) { const p = u.cop!, m = this.m; if (!this.traffic.people.includes(p)) { u.cop = null; u.c.owner = null; u.job = 'idle'; return; } if (p.down > 0) return; p.speed = 5.3; p.act = 'none'; const to = !this.met || this.lost < 1.5 ? { x: m.x, z: m.z } : { x: this.seen.x, z: this.seen.z }, r = Math.hypot(p.x - to.x, p.z - to.z); p.face = Math.atan2(to.x - p.x, to.z - p.z);
    if (m.foot) { if (r < 1.1) { p.route = []; return; } } else { const s = Math.sin(m.yaw), c = Math.cos(m.yaw), a = (p.x - m.x) * c - (p.z - m.z) * s, b = (p.x - m.x) * s + (p.z - m.z) * c; if (Math.abs(a) < m.hw + 1.1 && Math.abs(b) < m.hl + 1.1) { p.route = []; p.act = 'angry'; return; } const q = Math.sign(a) || 1, g = m.hw + 0.75, w = clamp(b, -m.hl * 0.2, m.hl * 0.45); to.x = m.x + c * g * q + s * w; to.z = m.z - s * g * q + c * w; }
    p.retry -= dt; if (p.retry <= 0 || !p.route.length && r > 1.5) { p.retry = 0.45; p.route = this.traffic.route(p, to); } }

  /** What each car should be doing now. */
  private manage(u: Unit, dt: number) {
    const c = u.c, p = c.phys!, m = this.m, r = Math.hypot(c.bx - m.x, c.bz - m.z); u.far = r > 330 && !u.sees && (c.bz - m.z) * (m.vz || 1) < 0 ? u.far + dt : 0; if (u.far > 5 || r > 800) { this.away(u); return; } if (c.mode !== 'race') { this.units = this.units.filter((q) => q !== u); return; }
    const dead = p.power < 0.08 || p.R[4] < 0.3 || p.wheels.some((w) => w.gone) || p.wheels.filter((w) => w.flat).length > 1 || u.backs > 5; if (dead && !u.cop) { this.units = this.units.filter((q) => q !== u); c.siren = false; this.cool = Math.max(this.cool, 9); this.traffic.retire(c, true); return; }
    if (m.foot && u.job === 'chase') { const lead = (c.bx - m.x) * Math.sin(m.yaw) + (c.bz - m.z) * Math.cos(m.yaw); if (!u.halt && r < ((m.foot.manual ?? 0) < 2.5 || lead > 3 ? 17 : 8) && u.sees && !this.units.some((o) => o !== u && (o.halt || o.job === 'arrest'))) u.halt = true; else if (u.halt && r > 27) u.halt = false; } else u.halt = false;
    if (u.job === 'chase' && m.v < 2.6 && r < (m.foot ? 24 : 13.5) && p.speed < (m.foot ? 2.6 : 1.2) && Math.hypot(c.vx, c.vz) < (m.foot ? 2.8 : 1.4) && (u.sees || r < 9)) { u.job = 'arrest'; u.cop = this.officer(c); u.cop.retry = 0; }
    else if (u.job === 'arrest') { if (!u.cop || !m.foot && (m.v > 4.5 || r > 24) || m.foot && Math.hypot(u.cop.x - m.x, u.cop.z - m.z) > (this.units.some((o) => o !== u && o.job === 'chase' && o.sees) ? 13 : 32) && !m.foot.room) u.job = u.cop ? 'recall' : 'chase'; else this.pursue(u, dt); }
    if (u.job === 'recall') this.walkBack(u); }
  /** How close to being caught: a stopped car with police round it, or a hand on your shoulder. */
  private arrest(dt: number) { const m = this.m; let up = 0; for (const u of this.units) { const p = u.cop, r = p && p.down <= 0 ? Math.hypot(p.x - m.x, p.z - m.z) : 99; if (m.foot) { if (p && r < (m.foot.inside ? 2.4 : 1.45) && (!m.foot.room || m.foot.room === p.room)) up = Math.max(up, m.foot.down > 0 ? 1.5 : 2.6); } else if (m.v < 2.2) { if (p && r < m.hl + 1.3) up = Math.max(up, 0.75); else if (Math.hypot(u.c.bx - m.x, u.c.bz - m.z) < 10 && u.job !== 'idle') up = Math.max(up, 0.09); } } this.hold = clamp(this.hold + (up || -0.7) * dt, 0, 1); if (this.hold >= 1 && !this.caught) { this.caught = true; this.hold = 0; for (const u of this.units) u.c.siren = true; this.ui.busted({ ...this.sheet }); } }

  // ---- driving
  /** Called for every police car, every frame. */
  steer(c: Npc, dt: number) {
    const u = this.units.find((q) => q.c === c), p = c.phys!; if (!u) return; const m = this.m, still = (): Input => ({ throttle: 0, brake: 1, steer: 0, handbrake: 1 }); if (u.job !== 'chase' || u.halt || this.caught || !m) { c.inp = still(); return; }
    const blind = this.met && this.lost > 1.5, tx = blind ? this.seen.x : m.x, tz = blind ? this.seen.z : m.z, r = Math.hypot(tx - c.bx, tz - c.bz), v = Math.max(0, p.speed), d = off(c.bx, c.bz), td = off(tx, tz), tv = blind ? 0 : m.v, paved = Math.abs(td) > INNER - 3 && Math.abs(td) < OUTER + 3, mine = Math.abs(d) < OUTER + 6;
    u.wayT -= dt; const yaw = c.yaw, h = headingAt(c.bz), gone = Math.abs(tz - c.bz); if (u.wayT <= 0) { const run = !blind && Math.abs(m.vz) > 6 ? Math.sign(m.vz) : 0; u.dir = run || Math.sign(tz - c.bz) || 1; /* ahead of you, they roll on until you catch up */ u.wayT = 0.5; } const turned = Math.cos(yaw - h) * u.dir;
    if (u.back > 0) { u.back -= dt; const want = Math.atan2(tx - c.bx, tz - c.bz), e = wrap(want - yaw); p.gear = -1; c.inp = { throttle: v > 5 || p.speed < -5 ? 0 : 0.6, brake: p.speed > 0.8 ? 1 : 0, steer: -Math.sign(e || 1) * p.spec.steerLock, handbrake: 0 }; if (u.back <= 0) { p.gear = 1; u.stuck = 0; } return; }
    if (mine && turned > 0.55 && (gone > 75 || paved && tv > 6) && (Math.abs(d) > INNER - 3 || gone > 60)) this.onRoad(u, c, p, dt, { d, td, tz, tv, v, gone, blind }); else this.offRoad(u, c, p, dt, { tx, tz, tv, r, v, blind });
    const i = c.inp!; if (p.speed < 0.9 && i.throttle > 0.15) u.stuck += dt; else if (v > 2.5) { u.stuck = 0; u.backs = Math.max(0, u.backs - dt * 0.1); } if (u.stuck > 1.3) { u.back = 1.1 + Math.random() * 0.7; u.backs++; u.stuck = 0; } }

  /** Along the highway: weave through traffic to catch up, then lean on you. */
  private onRoad(u: Unit, c: Npc, p: Vehicle, dt: number, q: { d: number; td: number; tz: number; tv: number; v: number; gone: number; blind: boolean }) {
    const m = this.m, w = u.dir, z = c.bz, gap = (q.tz - z) * w, pv = q.blind ? 24 : m.vz * w, side = Math.abs(q.gone) > 120 ? (q.d > 0 ? 1 : -1) : q.td > 0 ? 1 : -1, lanes = [...LANES.map((l) => l * -side), side * (LANE_END + 1.35)], tight = !q.blind && Math.abs(gap) < 26;
    const room = (at: number, wide: number, a: number, me: boolean) => { let best = u.cap; for (const o of this.near) { if (o.o === c || !o.o && !me) continue; if (Math.abs(o.d - at) > o.hw + c.hw + wide) continue; const g = (o.z - z) * w - o.hl - c.hl; if (g < -o.hl - c.hl) continue; const ov = Math.max(0, o.v * w); best = Math.min(best, g < 1.2 ? Math.max(0, ov - 2) : Math.sqrt(ov * ov + 2 * a * (g - 1.2))); } return best; };
    let aim: number, top: number, brakes = 6.6;
    if (!tight) { // catching up
      top = gap > 0 ? pv + clamp((gap - 14) * 0.3, 3, 28) : pv * clamp(1 + (gap + 26) / 300, 0.35, 0.9); top = clamp(top, 14, u.cap); if (this.level < 2) top = Math.min(top, Math.max(pv + 14, 40));
      u.think -= dt; if (u.think <= 0) { u.think = 0.15 + Math.random() * 0.08; let best = -1e9, to = u.lane; for (let l = 0; l < 4; l++) { const x = lanes[l], shift = Math.abs(x - q.d); let s = Math.min(room(x, 0.4, 2.6, true), q.v + 25) - shift * 0.45 - (l === u.lane ? 0 : 1.2) - (l === 3 ? 2 : 0) - (gap < 70 ? Math.abs(x - q.td) * 0.25 : 0); if (l !== u.lane && shift > 1.2) for (const o of this.near) { if (o.o === c) continue; const g = Math.abs(o.z - z) - o.hl - c.hl, close = Math.max(0, (o.z - z) * w > 0 ? q.v - o.v * w : o.v * w - q.v); if (g < 2 + close * 1.05 && o.d > Math.min(q.d, x) - 2.2 && o.d < Math.max(q.d, x) + 2.2 && Math.abs(o.d - q.d) > 1.4) s -= 200; } if (s > best) { best = s; to = l; } } u.lane = to; }
      aim = lanes[u.lane]; }
    else { // right behind or beside: tail, then tap the back corner, or get in front and slow you down
      const keen = this.level > 1 || this.chased > 22, wide = c.hw + m.hw, L = c.hl + m.hl; if (keen) u.pushT -= dt; if (q.td + u.side * (wide + 1.5) > OUTER * 1.02 || Math.abs(q.td + u.side * (wide + 1.5)) < INNER - 1.5) u.side = -u.side;
      const ram = this.level > 2 && u.slot === 0, front = keen && u.slot % 3 === 1 && u.cap > pv + 3;
      if (u.push > 0) { u.push -= dt; aim = q.td - u.side * 1.1; top = pv + 2.2; if (u.push <= 0) { u.pushT = (this.level > 2 ? 3 : 6) + Math.random() * 4; } }
      else if (front) { if (gap > -L - (Math.abs(q.d - q.td) < wide ? 0.5 : 4)) { u.slow = 99; aim = Math.abs(q.d - q.td) < wide + 0.5 && gap > -L ? q.td + u.side * (wide + 0.9) : q.td + u.side * (gap < -L + 1 ? 0.4 : wide + 0.9); top = pv + 7; } else { aim = q.td; const ease = -gap - L; if (ease > 15) u.slow = 99; u.slow = Math.max(0, Math.min(u.slow, pv + 2) - (this.level > 2 ? 3.4 : 2.2) * dt); top = ease > 15 ? pv * 0.7 : Math.max(u.slow, pv - 9 + ease * 0.5); } }
      else if (ram) { aim = q.td; top = pv + (u.pushT < 0 ? 6 : 1.5) + clamp((gap - L - 3) * 0.5, -2, 6); if (gap < L + 0.3) { if (u.pushT < 0) u.pushT = 3 + Math.random() * 3; } brakes = 9; }
      else if (keen && u.pushT < 0) { aim = q.td + u.side * (wide + 0.35); const e = gap - m.hl * 1.05; top = pv + clamp(e * 0.75, -4, 9); if (Math.abs(e) < 1.1 && Math.abs(q.d - q.td) < wide + 1.0 && pv > 9) u.push = 1.0; }
      else { aim = q.td + (u.slot % 2 ? u.side * 1.6 : 0); top = pv + clamp((gap - L - 5 - u.slot * 4) * 0.5, -6, 9); }
      top = clamp(top, 0, u.cap); }
    const shy = !tight, vt = Math.min(top, room(q.d, 0.12, brakes, shy), Math.abs(aim - q.d) > 0.8 ? room(aim, 0.1, brakes + 0.5, shy) : 1e9); c.inp = u.pilot.drive(p, aim, vt, dt, w); }

  /** Anywhere else: head for you by the clearest way, and stop alongside. */
  private offRoad(u: Unit, c: Npc, p: Vehicle, dt: number, q: { tx: number; tz: number; tv: number; r: number; v: number; blind: boolean }) {
    const m = this.m; let x = q.tx, z = q.tz, stop = q.blind ? 5 : m.foot ? 7.5 : 1.6; if (!q.blind && m.foot && (m.foot.manual ?? 0) > 2.5) { x += Math.sin(m.yaw) * 11 + Math.cos(m.yaw) * 4 * u.side; z += Math.cos(m.yaw) * 11 - Math.sin(m.yaw) * 4 * u.side; stop = 2; } /* cut a runner off */ if (!q.blind && !m.foot) { if (q.tv < 5) { const a = m.yaw + [Math.PI, 0.25, 1.75, -1.75][u.slot], k = Math.abs(Math.sin(a - m.yaw)) > 0.7 ? 5.6 : 8.2; if (q.r < 40) { x += Math.sin(a) * k; z += Math.cos(a) * k; } if (Math.hypot(x - c.bx, z - c.bz) > q.r && q.r < 11) { x = q.tx; z = q.tz; stop = 8; } } else { const t = Math.min(1.6, q.r / Math.max(8, q.v)); x += m.vx * t; z += m.vz * t; } }
    const dx = x - c.bx, dz = z - c.bz, r = Math.hypot(dx, dz), yaw = c.yaw, want = Math.atan2(dx, dz); u.think -= dt;
    if (u.think <= 0) { u.think = 0.12; const rocks: Solid[] = []; this.ui.rocks(c.bx, c.bz, 16, rocks); const L: { x: number; z: number; yaw: number; hw: number; hl: number }[] = [...rocks.filter((b) => b.y1 - b.y0 > 0.35).map((b) => (b.r ? { ...b, hw: b.r, hl: b.r } : b)), ...this.traffic.solids(c.bx, c.bz).filter((b) => Math.hypot(b.x - c.bx, b.z - c.bz) > 0.4)]; if (!m.foot && (q.tv < 5 || this.level < 2)) L.push(m); const reach = Math.min(Math.max(r - 0.5, 1), 8 + q.v * 1.1); let best = -1e9; for (const a of [0, 0.22, -0.22, 0.48, -0.48, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7]) { const g = want + a, sx = Math.sin(g), sz = Math.cos(g); let free = reach; for (let s = c.hl * 0.4; s < reach; s += 0.7) if (L.some((b) => inBox(b, c.bx + sx * s, c.bz + sz * s, c.hw + 0.35))) { free = s; break; } const score = Math.min(free, reach) * 2.2 - Math.abs(a) * 4.5 - Math.abs(wrap(g - yaw)) * 1.4; if (score > best) { best = score; this.path.set(u, { g, free: free < reach ? free : 99 }); } } }
    const w = this.path.get(u) ?? { g: want, free: 99 }, e = wrap(w.g - yaw), hot = q.tv + (m.foot && (m.foot.manual ?? 0) > 2.5 ? 14 : 9), vm = Math.min(q.r > 60 ? 27 : 19, Math.max(hot, 9), Math.sqrt(2 * 4.2 * Math.max(0, r - stop)), Math.sqrt(2 * 4 * Math.max(0.3, w.free - 1.5)), Math.abs(e) > 0.5 ? 6.5 : 99), dv = vm - q.v;
    if (Math.abs(e) > 2.1 && q.v < 3 && r > 6 && u.back <= 0 && Math.random() < dt * 1.4) { u.back = 1.3; return; }
    if (p.gear < 0) p.gear = 1; c.inp = u.hands.update(p, { gas: dv > 0 && vm > 0.6 ? clamp(dv * 0.25 + 0.15, 0, 0.85) : 0, brake: dv < -0.5 || vm < 0.6 ? clamp(-dv * 0.35, vm < 0.6 ? 0.7 : 0, 1) : 0, steer: clamp(e * 2.6, -1, 1), handbrake: 0 }, dt); if (p.gear < 0) p.gear = 1; }
  private path = new WeakMap<Unit, { g: number; free: number }>();

  // ---- what you hear and see
  private quiet() { let best: Npc | null = null, r = 1e9; const m = this.m; for (const c of [...this.units.map((u) => u.c), ...this.blocks]) if (c.siren && !this.caught) { const k = Math.hypot(c.bx - m.x, c.bz - m.z) * (this.units.some((u) => u.c === c && u.job !== 'chase') ? 2.5 : 1); if (k < r) { r = k; best = c; } } if (!best) { this.ui.siren(0, 0, 1, false); return; } const dx = best.bx - m.x, dz = best.bz - m.z, l = Math.hypot(dx, dz) || 1, away = ((best.vx - m.vx) * dx + (best.vz - m.vz) * dz) / l, a = Math.atan2(dx, dz) - m.yaw; this.ui.siren(clamp(1.15 - r / 380, 0, 1) ** 2, Math.sin(a) * -0.8, clamp(1 - away / 340, 0.85, 1.18), r < 28); }
  private draw() { const lv = this.level, near = this.units.reduce((a, u) => Math.min(a, u.job === 'idle' ? 1e9 : Math.hypot(u.c.bx - this.m.x, u.c.bz - this.m.z)), 1e9), seen = this.units.some((u) => u.sees), left = Math.max(0, Math.ceil(this.hide - this.lost)), say = !lv ? '' : this.hold > 0.04 ? (this.m.foot ? 'Get away from them' : 'Drive, or you\'re caught') : this.delay > 0 || !this.met && !seen ? 'Police on the way' : seen ? (near < 1e8 ? `Police ${near < 60 ? 'right on you' : this.ui.miles(near) + ' off'}` : 'They can see you') : `Out of sight. ${left} s to go`, key = `${lv}|${say}|${Math.round(this.hold * 25)}|${this.caught}`; if (key === this.shown) return; this.shown = key; this.el.classList.toggle('on', lv > 0 && !this.caught); this.el.classList.toggle('hid', lv > 0 && !seen && this.met); if (lv) { this.el.innerHTML = `<b>Wanted</b><i>${[1, 2, 3].map((k) => `<u${k <= lv ? ' class="lit"' : ''}></u>`).join('')}</i><span>${say}</span>${this.hold > 0.04 ? `<em style="transform:scaleX(${this.hold.toFixed(2)})"></em>` : ''}`; } }
}
