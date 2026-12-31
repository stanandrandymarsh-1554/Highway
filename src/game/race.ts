import * as THREE from 'three';
import { buildSpec, horsepower, CARS, STOCK, type CarSpec, type Setup } from '../physics/spec.ts';
import { Pilot } from '../physics/pilot.ts';
import type { Vehicle } from '../physics/vehicle.ts';
import type { Npc, Traffic } from '../world/traffic.ts';
import { centerX, headingAt, height, INNER, OUTER, LANES } from '../world/road.ts';
import { INFO, money } from './catalog.ts';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
interface Rival { c: Npc; pilot: Pilot; lane: number; think: number; stuck: number; touch: number; out: boolean; done: number; mean: number; shove: number; shoveT: number; slot: number; /** Won't go faster than this, so nobody is simply out of reach. */ cap: number }
export interface RaceUi { say(s: string, ms?: number): void; cash(): number; pay(v: number): void; miles(m: number): string; beep(go: boolean): void; honk(c: Npc): void }

/** Power per tonne and rough top speed, to find a fair fight. */
function pace(s: CarSpec) { const hp = horsepower(s); return { pw: hp / (s.mass / 1000), top: Math.min(s.governor || 999, Math.cbrt(hp * 746 * 0.84 / (0.62 * s.cdA))) }; }
/** Entry fee by how fast your car is: quicker company plays for more. */
export function entryFee(s: CarSpec) { const { pw } = pace(s); return pw < 110 ? 250 : pw < 170 ? 500 : pw < 260 ? 1500 : pw < 420 ? 4000 : 10000; }

/** Chance meetings with two to four other drivers who fancy a race. They run on the same physics as you, so contact counts. */
export class Races {
  /** Nobody asks for a race with the police about. */ quiet = false; state: 'idle' | 'approach' | 'offer' | 'count' | 'go' | 'over' = 'idle'; wait = 75; rivals: Rival[] = []; private t = 0; private fee = 0; private z0 = 0; private long = 0; private place = 0; private told = false; private bonus = 0; private after = 0; private lines: string[] = [];
  private traffic: Traffic; private ui: RaceUi; private gate = new THREE.Group(); private els = { card: document.querySelector<HTMLElement>('#offer')!, strip: document.querySelector<HTMLElement>('#race')!, count: document.querySelector<HTMLElement>('#count')! }; private shown = '';
  constructor(scene: THREE.Scene, traffic: Traffic, ui: RaceUi) {
    this.traffic = traffic; this.ui = ui; this.gate.visible = false; scene.add(this.gate);
    const c = document.createElement('canvas'); c.width = 512; c.height = 64; const g = c.getContext('2d')!; for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#f2efe8'; g.fillRect(i * 16, j * 16, 16, 16); } const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; const w = OUTER - INNER + 2, m = new THREE.MeshStandardMaterial({ map: tx, roughness: 0.8, side: THREE.DoubleSide }), post = new THREE.MeshStandardMaterial({ color: 0x33363a, roughness: 0.6 });
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, 1.5, 0.12), m); b.position.y = 6.4; this.gate.add(b); for (const s of [1, -1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 8.4, 10), post); p.position.set(s * w / 2, 3.2, 0); this.gate.add(p); } const line = new THREE.Mesh(new THREE.PlaneGeometry(w - 3, 1.6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tx, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 })); line.position.y = 0.05; line.name = 'line'; this.gate.add(line);
    this.els.card.addEventListener('pointerdown', (e) => { const b2 = (e.target as HTMLElement).closest('button'); if (!b2) return; e.preventDefault(); e.stopPropagation(); if (b2.dataset.go !== undefined) this.accept(); else this.decline(); });
  }
  get racing() { return this.state === 'count' || this.state === 'go'; }
  get busy() { return this.state !== 'idle' && this.state !== 'over'; }

  /** Rivals of about the same speed as the player's car, tuned if need be. */
  private field(me: CarSpec, id: string, n: number): { id: string; setup: Setup }[] {
    const P = pace(me), all: { id: string; setup: Setup; miss: number }[] = []; for (const k of Object.keys(CARS)) if (k !== 'concept' && INFO[k]) for (const engine of [0, 1, 2, 3]) { const setup = { ...STOCK, engine, tires: engine > 1 ? 2 : 1, abs: 1, esc: 1, tc: 1 }, q = pace(buildSpec(k, setup)); all.push({ id: k, setup, miss: Math.abs(Math.log(q.pw * 0.98 / P.pw)) + 1.4 * Math.abs(Math.log(q.top / P.top)) + engine * 0.05 + (k === id ? 0.08 : 0) }); }
    all.sort((a, b) => a.miss - b.miss); const best: typeof all = []; for (const a of all) if (!best.some((b) => b.id === a.id)) best.push(a); return best.slice(0, 7).sort(() => Math.random() - 0.5).slice(0, n); }

  /** They come up from behind. */
  private meet(car: Vehicle, id: string) {
    const n = 2 + Math.floor(Math.random() * 3), z = car.pos[2], mine = this.laneOf(car.pos[0], z); this.fee = entryFee(car.spec); this.rivals = []; const slots = [6, -7, 19, -20];
    this.field(car.spec, id, n).forEach((f, i) => { const lane = mine === 1 ? (i % 2 ? 2 : 0) : mine === 0 ? (i % 2 ? 1 : 2) : (i % 2 ? 1 : 0); let at = z - 75 - i * 19; for (let k = 0; k < 8 && this.traffic.cars.some((o) => o.mode !== 'parked' && Math.abs(o.z - at) < 13 && Math.abs(this.off(o.bx, o.bz) - LANES[lane]) < 2.4); k++) at -= 14;
      const c = this.traffic.racer(f.id, f.setup, at, LANES[lane], Math.min(car.speed + 6, 60)); const p = new Pilot(); const me = pace(car.spec), it = pace(c.phys!.spec); p.nerve = clamp((0.95 + Math.random() * 0.12) * (me.pw / it.pw) ** 0.55, 0.55, 1); this.rivals.push({ c, pilot: p, lane, think: 0, stuck: 0, touch: 99, out: false, done: 0, mean: Math.random() < 0.4 ? 1 : 0, shove: 0, shoveT: 4 + Math.random() * 6, slot: slots[i], cap: me.top * (0.93 + Math.random() * 0.08) }); });
    this.state = 'approach'; this.t = 0; }
  private off = (x: number, z: number) => (x - centerX(z)) * Math.cos(headingAt(z)); private laneOf(x: number, z: number) { const d = this.off(x, z); return LANES.reduce((b, l, i) => (Math.abs(l - d) < Math.abs(LANES[b] - d) ? i : b), 0); }

  accept() { if (this.state !== 'offer') return; if (this.ui.cash() < this.fee) { this.ui.say(`You need ${money(this.fee)} to enter`); return; } this.ui.pay(-this.fee); this.state = 'count'; this.t = 3.6; }
  decline() { if (this.state === 'offer' || this.state === 'approach') { this.disband(); this.wait = 110 + Math.random() * 90; this.state = 'idle'; } }
  /** Leaving the car or going to the garage gives up. */
  forfeit(why = 'You dropped out') { if (this.racing) this.finish(why); else this.decline(); }
  private disband() { for (const r of this.rivals) if (!r.out && r.c.mode === 'race') this.traffic.retire(r.c, false); this.rivals = []; }

  private car!: Vehicle; private on = false; private near: { d: number; z: number; v: number; hw: number; hl: number }[] = [];
  /** drive: the player is at the wheel. */
  update(dt: number, car: Vehicle, id: string, drive: boolean, ox: number, oz: number) {
    this.car = car; this.on = drive; const z = car.pos[2], d = this.off(car.pos[0], z), onRoad = d < -INNER && d > -OUTER, ahead = car.R[8] > 0.7; this.t += this.state === 'count' ? -dt : dt; if (!this.traffic.cars.length) this.near = [];
    this.rivals = this.rivals.filter((r) => { const here = this.traffic.cars.includes(r.c); if (!here) r.out = true; return here || this.racing; });
    this.near = this.traffic.cars.filter((o) => o.mode !== 'parked').map((o) => ({ d: this.off(o.bx, o.bz), z: o.bz, v: o.vz, hw: o.hw, hl: o.hl, o })); { const s = car.spec, L = s.body.front + s.body.rear + s.cgToFront + s.cgToRear; this.near.push({ d, z: z + (s.cgToFront + s.body.front - L / 2), v: car.vel[2], hw: s.body.width / 2, hl: L / 2 }); }
    if (this.quiet && this.busy && !this.racing) this.decline(); if (this.state === 'idle') { if (drive && !this.quiet && onRoad && ahead && car.speed > 17) this.wait -= dt; if (this.wait <= 0 && drive && !this.quiet && onRoad && ahead && car.speed > 17 && car.power > 0.6) { const fee = entryFee(car.spec); if (this.ui.cash() < fee && this.told) this.wait = 45; else { this.told = this.ui.cash() < fee; this.meet(car, id); } } }
    else if (this.state === 'approach') { const close = this.rivals.filter((r) => Math.abs(r.c.z - z) < 34).length; if (!drive || car.speed < 9 || !onRoad && this.t > 4 || this.t > 24) this.decline(); else if (this.rivals.length && (close === this.rivals.length || this.t > 13 && close >= 2)) { for (const r of [...this.rivals]) if (Math.abs(r.c.z - z) > 80) { this.traffic.retire(r.c, false); this.rivals.splice(this.rivals.indexOf(r), 1); } this.state = 'offer'; this.t = 0; this.long = clamp(Math.round(pace(car.spec).top * 0.72 * 62 / 200) * 200, 2400, 5200); this.ui.honk(this.rivals[0].c); } }
    else if (this.state === 'offer') { if (!drive || car.speed < 6 || this.t > 14 || this.rivals.length < 2) this.decline(); }
    else if (this.state === 'count') { const n = Math.ceil(this.t); if (this.t <= 0) { this.state = 'go'; this.t = 0; this.z0 = z; this.bonus = 0; this.place = 0; this.lines = []; for (const r of this.rivals) { r.done = 0; r.touch = 99; } this.ui.beep(true); this.setGate(z + this.long); this.els.count.textContent = 'Go'; this.after = 0.9; } else if (n <= 3 && this.els.count.textContent !== String(n)) { this.els.count.textContent = String(n); this.els.count.classList.add('on'); this.ui.beep(false); } }
    else if (this.state === 'go') { if (this.after > 0 && (this.after -= dt) <= 0) this.els.count.classList.remove('on'); this.watch(dt, z); }
    else if (this.state === 'over' && this.t > 7) { this.state = 'idle'; this.wait = 130 + Math.random() * 110; }
    if (!this.racing) this.els.count.classList.remove('on'); if (this.gate.visible) { this.gate.position.set(this.gate.userData.x - ox, this.gate.userData.y, this.gate.userData.z - oz); if (z > this.gate.userData.z + 400 || this.state === 'idle') this.gate.visible = false; } this.draw(z); }
  private setGate(z: number) { const h = headingAt(z), x = centerX(z) - (INNER + OUTER) / 2 / Math.cos(h); this.gate.userData = { x, y: height(x, z), z }; this.gate.rotation.y = h; this.gate.visible = true; const l = this.gate.children[3], a = height(x - 5, z), b = height(x + 5, z); l.rotation.z = Math.atan2(b - a, 10); }

  private watch(dt: number, z: number) {
    const end = this.z0 + this.long, hit = this.traffic.crash.hits, car = this.car; for (const r of this.rivals) { r.touch += dt; if (r.out) continue; const c = r.c, p = c.phys!; if (hit.has(car) && hit.has(p) && Math.hypot(c.bx - car.pos[0], c.bz - car.pos[2]) < 8) r.touch = 0;
      if (!r.done && c.z > end) { r.done = ++this.place; }
      r.stuck = p.speed < 3 ? r.stuck + dt : 0; const dead = p.power < 0.08 || p.R[4] < 0.3 || p.wheels.some((w) => w.gone) || p.wheels.filter((w) => w.flat).length > 1 || r.stuck > 3.5; if (dead) { r.out = true; if (!r.done) { if (r.touch < 7) { const b = Math.round(this.fee / 2); this.bonus += b; this.ui.pay(b); this.ui.say(`Rival wrecked. +${money(b)}`, 2200); } } this.traffic.retire(c, true); } else if (r.done && c.z > end + 260) { r.out = true; this.traffic.retire(c, false); } }
    if (z > end) { this.place++; this.finish(); return; } if (this.rivals.every((r) => r.out || r.done) && !this.late) this.late = this.t + 25; if (this.late && this.t > this.late) this.finish('Too slow. The others have gone.'); }
  private late = 0;
  private finish(why = '') {
    const n = this.rivals.length + 1, at = why ? 0 : this.place, pot = this.fee * n; let win = 0; if (at === 1) win = pot; else if (at === 2 && n >= 4) win = this.fee; if (win) this.ui.pay(win); this.late = 0;
    this.lines = [why || (at === 1 ? 'You won' : `${nth(at)} of ${n}`), at === 1 ? `+${money(win)}` : win ? `Entry fee back, ${money(win)}` : `Lost the ${money(this.fee)} entry`]; if (this.bonus) this.lines.push(`Wrecks: +${money(this.bonus)}`); for (const r of this.rivals) if (!r.out && r.c.mode === 'race') this.traffic.retire(r.c, false); this.rivals = []; this.state = 'over'; this.t = 0; }

  /** Pick a lane and a speed the way a quick driver in traffic would. */
  steer(c: Npc, dt: number) {
    const r = this.rivals.find((q) => q.c === c), p = c.phys!; if (!r || !this.car) return; const z = c.bz, v = Math.max(0, p.speed), d = this.off(c.bx, c.bz), pz = this.car.pos[2], pv = this.on ? this.car.vel[2] : 25, free = this.state === 'go';
    let top = free ? r.cap : 130; if (this.state === 'approach' || this.state === 'offer' || this.state === 'count') top = pv + clamp((pz + r.slot - c.z) * 0.28 - (v - pv) * 0.1, -8, 12); else if (free) { const lead = c.z - pz; if (lead > 45) top = Math.min(top, Math.max(24, pv * clamp(1.04 - (lead - 45) / 1500, 0.94, 1.04))); } // wait for company when far in front
    const room = (at: number, wide: number, a: number) => { let m = top; for (const o of this.near) { if ((o as { o?: Npc }).o === c) continue; if (Math.abs(o.d - at) > o.hw + c.hw + wide) continue; const gap = o.z - z - o.hl - c.hl; if (gap < -o.hl - c.hl) continue; const ov = Math.max(0, o.v); m = Math.min(m, gap < 1.5 ? Math.max(0, ov - 1.5) : Math.sqrt(ov * ov + 2 * a * (gap - 1.5))); } return m; };
    r.think -= dt; if (r.think <= 0) { r.think = 0.12 + Math.random() * 0.08; let best = -1e9, to = r.lane; for (let l = 0; l < 3; l++) { const x = LANES[l], shift = Math.abs(x - d); let s = Math.min(room(x, 0.45, 2.3), v + 25) - shift * 0.55 - (l === r.lane ? 0 : 1.2); if (l !== r.lane && shift > 1.2) for (const o of this.near) { if ((o as { o?: Npc }).o === c) continue; const gap = Math.abs(o.z - z) - o.hl - c.hl, close = Math.max(0, o.z > z ? v - o.v : o.v - v); if (gap < 2 + close * 1.1 && o.d > Math.min(d, x) - 2.2 && o.d < Math.max(d, x) + 2.2 && Math.abs(o.d - d) > 1.4) s -= 200; } if (this.on && !free && Math.abs(this.off(this.car.pos[0], pz) - x) < 1.9 && Math.abs(pz - c.z) < 45) s -= 9; if (s > best) { best = s; to = l; } } r.lane = to; }
    let aim = LANES[r.lane]; if (free && r.mean && this.on) { r.shoveT -= dt; const pd = this.off(this.car.pos[0], pz), side = pd - d; if (r.shoveT <= 0 && Math.abs(pz - c.z) < 3 && Math.abs(side) < 4.4 && v > 14) { r.shove = 0.7; r.shoveT = 7 + Math.random() * 7; } if (r.shove > 0) { r.shove -= dt; aim = d + Math.sign(side) * 1.5; } }
    const vt = Math.min(room(d, 0.15, 6.2), Math.abs(aim - d) > 0.8 ? room(aim, 0.1, 6.8) : 1e9); c.inp = r.pilot.drive(p, aim, vt, dt); }

  private draw(z: number) {
    const rank = 1 + this.rivals.filter((r) => (r.done ? true : !r.out && r.c.z > z)).length, n = this.rivals.length + 1, go = this.state === 'go', over = this.state === 'over', offer = this.state === 'offer', broke = this.ui.cash() < this.fee; const key = go ? `${rank}/${n}/${Math.ceil((this.z0 + this.long - z) / 50)}` : over ? this.lines.join('|') : offer ? 'offer' + broke : ''; if (key === this.shown) return; this.shown = key; const { card, strip } = this.els;
    card.classList.toggle('on', offer); if (offer) card.innerHTML = `<b>Street race</b><span>${n} drivers, ${this.ui.miles(this.long)}. Contact allowed.</span><span>${broke ? `Entry is ${money(this.fee)} and you have ${money(this.ui.cash())}. Sell a stolen car first.` : `Winner takes ${money(this.fee * n)}. ${money(this.fee / 2)} for each rival you wreck.`}</span><div>${broke ? '' : `<button data-go>Race for ${money(this.fee)}<kbd>F</kbd></button>`}<button data-no>${broke ? 'Close' : 'No thanks'}</button></div>`;
    strip.classList.toggle('on', go || over); strip.classList.toggle('over', over); if (go) strip.innerHTML = `<b>${nth(rank)}<small> of ${n}</small></b><span>${this.ui.miles(Math.max(0, this.z0 + this.long - z))} to go</span>`; if (over) strip.innerHTML = `<b>${this.lines[0]}</b>${this.lines.slice(1).map((l) => `<span>${l}</span>`).join('')}`; }
}
const nth = (n: number) => n + (['th', 'st', 'nd', 'rd'][n] ?? 'th');
