import { DT, newSample, type Ground, type Input, type Vehicle } from './vehicle.ts';
import { cageFor, Shell, NX, NY, type Hit } from './shell.ts';
import { shapeOf } from './shapes.ts';

// Contact between cars, buildings, posts, rocks and the ground. Every mass on the outside of a car is tested against the other
// thing's *current* surface, so crumpled cars keep fitting into each other. Springs, not scripted responses, do the rest.

/** Something that doesn't move: a box (hw, hl, yaw) or an upright post (r). Heights are absolute. */
export interface Solid { x: number; z: number; y0: number; y1: number; yaw: number; hw: number; hl: number; r?: number; /** N s it can take before it gives way. */ holds?: number; taken?: number; ref?: unknown }
export interface Impact { x: number; y: number; z: number; /** Closing speed, m/s. */ v: number; energy: number }

const SUB = 2, H = DT / SUB, KC = 2.6e6, clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const hit: Hit = { d: 0, nx: 0, ny: 0, nz: 0, a: 0, b: 0, c: 0, wa: 0, wb: 0, wc: 0 }, smp = newSample();
interface Touch { A: Vehicle; q: number; B: Vehicle | null; d: number; n: [number, number, number]; b: Hit | null; mu: number; k: number; vn0: number; solid: Solid | null }

export function giveShell(car: Vehicle, id: string) { if (!car.shell || car.shell.cage.shape.L !== shapeOf(id).L) { const s = car.spec; car.shell = new Shell(cageFor(id, shapeOf(id), s.mass, s.cgHeight, s.cgToFront)); } return car.shell; }
const wake = (c: Vehicle) => { const s = c.shell!; s.awake = true; s.quiet = 0; };

/** Steps any number of full cars together. */
export class CrashWorld {
  ground: Ground; cars: Vehicle[] = []; solids: Solid[] = []; impacts: Impact[] = []; broke: Solid[] = []; private touches: Touch[] = []; private peak = { x: 0, y: 0, z: 0, v: 0, e: 0 }; /** Cars that felt a contact this step. */ hits = new Set<Vehicle>();
  constructor(ground: Ground) { this.ground = ground; }

  step(inputs: (c: Vehicle) => Input) {
    for (const c of this.cars) { this.mechanics(c); c.step(inputs(c)); }
    const T = this.touches; T.length = 0; const C = this.cars;
    for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) { const a = C[i], b = C[j], dx = b.pos[0] - a.pos[0], dy = b.pos[1] - a.pos[1], dz = b.pos[2] - a.pos[2]; if (!a.shell || !b.shell || dx * dx + dy * dy + dz * dz > 36) continue; this.pair(a, b); this.pair(b, a); }
    for (const c of C) { if (!c.shell) continue; for (const s of this.solids) { const dx = s.x - c.pos[0], dz = s.z - c.pos[2], R = 3.2 + (s.r ?? Math.hypot(s.hw, s.hl)); if (dx * dx + dz * dz < R * R) this.fixed(c, s); } if (c.shell.awake || c.R[4] < 0.72) this.floor(c); }
    this.hits.clear(); for (const t of T) { this.hits.add(t.A); if (t.B) this.hits.add(t.B); if (!t.A.shell!.awake) wake(t.A); if (t.B && !t.B.shell!.awake) wake(t.B); }
    for (let s = 0; s < SUB; s++) { for (const t of T) this.press(t); for (const c of C) if (c.shell?.awake) c.shell.step(c, H); }
    for (const c of C) { const s = c.shell; if (!s?.awake) continue; if (this.hits.has(c)) s.quiet = 0; else s.quiet += DT; if (s.dirty && (s.quiet > 0.02 || (c.time * 1000 | 0) % 16 === 0)) { s.settle(); this.damage(c); } if ((c.time * 1000 | 0) % 4 === 0) s.bounds(); if ((s.quiet > 0.25 && s.motion() < 0.05) || s.quiet > 1.5) { s.awake = false; s.u.fill(0); s.settle(); this.damage(c); s.bounds(); } }
    const p = this.peak; if (p.v > 0 && (!T.length || p.v > 6)) { this.impacts.push({ x: p.x, y: p.y, z: p.z, v: p.v, energy: p.e }); p.v = p.e = 0; } if (this.impacts.length > 12) this.impacts.length = 12;
  }

  private add(A: Vehicle, q: number, B: Vehicle | null, d: number, n: [number, number, number], b: Hit | null, mu: number, solid: Solid | null) { this.touches.push({ A, q, B, d: Math.min(d, 0.2), n, b, mu, k: KC, vn0: 0, solid }); }

  /** Outer masses of A against the bodywork of B. */
  private pair(A: Vehicle, B: Vehicle) {
    const a = A.shell!, b = B.shell!, { n, surf } = a.cage, x = a.x, Ra = A.R, Rb = B.R, dx = A.pos[0] - B.pos[0], dy = A.pos[1] - B.pos[1], dz = A.pos[2] - B.pos[2];
    const M = REL, o0 = dx * Rb[0] + dy * Rb[1] + dz * Rb[2], o1 = dx * Rb[3] + dy * Rb[4] + dz * Rb[5], o2 = dx * Rb[6] + dy * Rb[7] + dz * Rb[8]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i * 3 + j] = Rb[i * 3] * Ra[j * 3] + Rb[i * 3 + 1] * Ra[j * 3 + 1] + Rb[i * 3 + 2] * Ra[j * 3 + 2]; // A's axes seen from B
    { let ex = 0; for (let e = 0; e < 3; e++) ex = Math.max(ex, a.hi[e], -a.lo[e]); const m = ex + 0.05; if (o0 - m > b.hi[0] || o0 + m < b.lo[0] || o2 - m > b.hi[2] || o2 + m < b.lo[2]) return; }
    for (let q = 0; q < n; q++) { if (!surf[q]) continue; const i = q * 3, X = x[i], Y = x[i + 1], Z = x[i + 2], px = o0 + M[0] * X + M[1] * Y + M[2] * Z, py = o1 + M[3] * X + M[4] * Y + M[5] * Z, pz = o2 + M[6] * X + M[7] * Y + M[8] * Z; if (!b.probe(px, py, pz, 0, hit)) continue;
      const w: [number, number, number] = [Rb[0] * hit.nx + Rb[3] * hit.ny + Rb[6] * hit.nz, Rb[1] * hit.nx + Rb[4] * hit.ny + Rb[7] * hit.nz, Rb[2] * hit.nx + Rb[5] * hit.ny + Rb[8] * hit.nz]; this.add(A, q, B, hit.d, w, { ...hit }, 0.38, null); } }

  private fixed(A: Vehicle, s: Solid) {
    const a = A.shell!, R = A.R, x = a.x, P = A.pos; if (s.holds !== undefined && (s.taken ?? 0) > s.holds) return;
    if (s.r) { // a post is thinner than the gaps between masses, so test the post against the bodywork instead
      for (let y = s.y0 + 0.14; y < Math.min(s.y1, s.y0 + 2.2); y += 0.17) { const dx = s.x - P[0], dy = y - P[1], dz = s.z - P[2], px = dx * R[0] + dy * R[1] + dz * R[2], py = dx * R[3] + dy * R[4] + dz * R[5], pz = dx * R[6] + dy * R[7] + dz * R[8]; if (!a.probe(px, py, pz, s.r, hit) || Math.abs(hit.ny) > 0.85) continue;
        const h = { ...hit }; this.touches.push({ A, q: -1, B: null, d: Math.min(0.25, hit.d + s.r), n: [-(R[0] * h.nx + R[3] * h.ny + R[6] * h.nz), -(R[1] * h.nx + R[4] * h.ny + R[7] * h.nz), -(R[2] * h.nx + R[5] * h.ny + R[8] * h.nz)], b: h, mu: 0.4, k: KC * 0.8, vn0: 0, solid: s }); } return; }
    const c = Math.cos(s.yaw), t = Math.sin(s.yaw), { n, surf } = a.cage; for (let q = 0; q < n; q++) { if (!surf[q]) continue; const i = q * 3, X = x[i], Y = x[i + 1], Z = x[i + 2], wx = P[0] + R[0] * X + R[3] * Y + R[6] * Z - s.x, wy = P[1] + R[1] * X + R[4] * Y + R[7] * Z, wz = P[2] + R[2] * X + R[5] * Y + R[8] * Z - s.z; if (wy < s.y0 - 0.3 || wy > s.y1) continue; const u = wx * c - wz * t, w = wx * t + wz * c, du = s.hw - Math.abs(u), dw = s.hl - Math.abs(w), dy = s.y1 - wy; if (du <= 0 || dw <= 0) continue;
      if (dy < du && dy < dw && dy < 0.25) this.add(A, q, null, dy, [0, 1, 0], null, 0.5, s); else if (du < dw) { const g = Math.sign(u) || 1; this.add(A, q, null, du, [g * c, 0, -g * t], null, 0.5, s); } else { const g = Math.sign(w) || 1; this.add(A, q, null, dw, [g * t, 0, g * c], null, 0.5, s); } }
    if (Math.min(s.hw, s.hl) < 2.5) for (const i of [-1, 1]) for (const j of [-1, 1]) { const wx = s.x + i * s.hw * c + j * s.hl * t - P[0], wz = s.z - i * s.hw * t + j * s.hl * c - P[2]; for (let y = s.y0 + 0.2; y < Math.min(s.y1, s.y0 + 1.8); y += 0.22) { const wy = y - P[1]; if (!a.probe(wx * R[0] + wy * R[1] + wz * R[2], wx * R[3] + wy * R[4] + wz * R[5], wx * R[6] + wy * R[7] + wz * R[8], 0, hit) || Math.abs(hit.ny) > 0.85) continue; const h = { ...hit }; this.touches.push({ A, q: -1, B: null, d: Math.min(0.2, h.d), n: [-(R[0] * h.nx + R[3] * h.ny + R[6] * h.nz), -(R[1] * h.nx + R[4] * h.ny + R[7] * h.nz), -(R[2] * h.nx + R[5] * h.ny + R[8] * h.nz)], b: h, mu: 0.4, k: KC * 0.8, vn0: 0, solid: s }); } } // corners dig in
  }

  private floor(A: Vehicle) { const a = A.shell!, R = A.R, x = a.x, P = A.pos, { n, surf } = a.cage; let top = -1e9; for (const w of A.wheels) top = Math.max(top, w.g.h); const low = P[1] - top; if (low > 3) return; for (let q = 0; q < n; q++) { if (!surf[q]) continue; const i = q * 3, X = x[i], Y = x[i + 1], Z = x[i + 2], wy = P[1] + R[1] * X + R[4] * Y + R[7] * Z; if (wy > top + 0.5) continue; const wx = P[0] + R[0] * X + R[3] * Y + R[6] * Z, wz = P[2] + R[2] * X + R[5] * Y + R[8] * Z; this.ground.sample(wx, wz, smp); const d = (smp.h - wy) * smp.ny; if (d <= 0) continue; this.touches.push({ A, q, B: null, d: Math.min(d, 0.2), n: [smp.nx, smp.ny, smp.nz], b: null, mu: smp.loose > 0.3 ? 0.6 : 0.42, k: 6e5, vn0: -1, solid: null }); } }

  /** One contact spring with friction, pushing both sides equally. */
  private press(t: Touch) {
    const A = t.A, a = A.shell!, Ra = A.R, n = t.n, h = t.b; let rx: number, ry: number, rz: number, u0 = 0, u1 = 0, u2 = 0; const post = t.q < 0;
    if (post) { const i = h!.a * 3, j = h!.b * 3, k = h!.c * 3, x = a.x, u = a.u; rx = h!.wa * x[i] + h!.wb * x[j] + h!.wc * x[k]; ry = h!.wa * x[i + 1] + h!.wb * x[j + 1] + h!.wc * x[k + 1]; rz = h!.wa * x[i + 2] + h!.wb * x[j + 2] + h!.wc * x[k + 2]; u0 = h!.wa * u[i] + h!.wb * u[j] + h!.wc * u[k]; u1 = h!.wa * u[i + 1] + h!.wb * u[j + 1] + h!.wc * u[k + 1]; u2 = h!.wa * u[i + 2] + h!.wb * u[j + 2] + h!.wc * u[k + 2]; } else { const i = t.q * 3; rx = a.x[i]; ry = a.x[i + 1]; rz = a.x[i + 2]; u0 = a.u[i]; u1 = a.u[i + 1]; u2 = a.u[i + 2]; }
    const w = A.w, lx = w[1] * rz - w[2] * ry + u0, ly = w[2] * rx - w[0] * rz + u1, lz = w[0] * ry - w[1] * rx + u2; let vx = A.vel[0] + Ra[0] * lx + Ra[3] * ly + Ra[6] * lz, vy = A.vel[1] + Ra[1] * lx + Ra[4] * ly + Ra[7] * lz, vz = A.vel[2] + Ra[2] * lx + Ra[5] * ly + Ra[8] * lz;
    const B = t.B; if (B) { const b = B.shell!, Rb = B.R, x = b.x, u = b.u, i = h!.a * 3, j = h!.b * 3, k = h!.c * 3, W = B.w, X = h!.wa * x[i] + h!.wb * x[j] + h!.wc * x[k], Y = h!.wa * x[i + 1] + h!.wb * x[j + 1] + h!.wc * x[k + 1], Z = h!.wa * x[i + 2] + h!.wb * x[j + 2] + h!.wc * x[k + 2], l0 = W[1] * Z - W[2] * Y + h!.wa * u[i] + h!.wb * u[j] + h!.wc * u[k], l1 = W[2] * X - W[0] * Z + h!.wa * u[i + 1] + h!.wb * u[j + 1] + h!.wc * u[k + 1], l2 = W[0] * Y - W[1] * X + h!.wa * u[i + 2] + h!.wb * u[j + 2] + h!.wc * u[k + 2]; vx -= B.vel[0] + Rb[0] * l0 + Rb[3] * l1 + Rb[6] * l2; vy -= B.vel[1] + Rb[1] * l0 + Rb[4] * l1 + Rb[7] * l2; vz -= B.vel[2] + Rb[2] * l0 + Rb[5] * l1 + Rb[8] * l2; }
    const vn = vx * n[0] + vy * n[1] + vz * n[2]; t.d = Math.max(0, t.d - vn * H); let N = t.k * t.d - 900 * Math.min(vn, 0); if (t.d <= 0) return; N = Math.min(N, 420000); // the spring lets go more softly than it pushes back, as real sheet metal does
    if (vn > 0) N *= 0.35; if (t.vn0 === 0) { t.vn0 = 1; if (-vn > this.peak.v) { const p = this.peak; p.v = -vn; p.x = A.pos[0] + Ra[0] * rx + Ra[3] * ry + Ra[6] * rz; p.y = A.pos[1] + Ra[1] * rx + Ra[4] * ry + Ra[7] * rz; p.z = A.pos[2] + Ra[2] * rx + Ra[5] * ry + Ra[8] * rz; } } this.peak.e += N * Math.max(0, -vn) * H;
    const tx = vx - vn * n[0], ty = vy - vn * n[1], tz = vz - vn * n[2], vt = Math.hypot(tx, ty, tz), f = t.mu * N * Math.min(1, vt * 3) / Math.max(vt, 0.01), fx = N * n[0] - f * tx, fy = N * n[1] - f * ty, fz = N * n[2] - f * tz; if (vt > 1 && vt * N > 4000) { A.scrape = Math.max(A.scrape, Math.min(1, vt * N / 90000)); if (B) B.scrape = Math.max(B.scrape, Math.min(1, vt * N / 90000)); }
    if (t.solid?.holds !== undefined) t.solid.taken = (t.solid.taken ?? 0) + N * H, t.solid.taken > t.solid.holds && !this.broke.includes(t.solid) && this.broke.push(t.solid);
    const give = (s: Shell, R: Float64Array, X: number, Y: number, Z: number, H3: Hit | null, q: number) => { const p = X * R[0] + Y * R[1] + Z * R[2], r = X * R[3] + Y * R[4] + Z * R[5], o = X * R[6] + Y * R[7] + Z * R[8]; if (q >= 0) s.push(q, p, r, o); else { s.push(H3!.a, p * H3!.wa, r * H3!.wa, o * H3!.wa); s.push(H3!.b, p * H3!.wb, r * H3!.wb, o * H3!.wb); s.push(H3!.c, p * H3!.wc, r * H3!.wc, o * H3!.wc); } };
    give(a, Ra, fx, fy, fz, post ? h : null, t.q); if (B) give(B.shell!, B.R, -fx, -fy, -fz, h, -1);
  }

  /** Bent metal takes the wheels and engine with it. */
  private damage(c: Vehicle) {
    const s = c.shell!, S = c.spec, g = s.cage, sh = g.shape, o = OFF, y = sh.R - S.cgHeight; for (const w of c.wheels) { const X = (w.left ? 1 : -1) * (w.front ? S.halfTrackF : S.halfTrackR), Z = w.front ? S.cgToFront : -S.cgToRear; const st = s.offset(X * 0.9, y + 0.12, Z, o); w.ox = clamp(o.x, -0.35, 0.35); w.oy = clamp(o.y, -0.12, 0.2) * 0.8; w.oz = clamp(o.z, -0.4, 0.4); s.offset(X * 0.9, y + 0.12, Z + 0.28, o); const a = o.x; s.offset(X * 0.9, y + 0.12, Z - 0.28, o); w.toe = Math.abs(a - o.x) < 0.012 ? 0 : clamp((a - o.x) / 0.56, -0.5, 0.5) * 0.7; const mv = Math.hypot(w.ox, w.oz); if (mv > 0.2 || st > 0.2) w.flat = true; w.hx = X + w.ox; w.hz = Z + w.oz; }
    let crush = 0; for (const e of [-0.3, 0, 0.3]) { const z = sh.rearEngine ? -S.cgToRear - (sh.L - sh.fo - sh.wb) * 0.55 : S.cgToFront + sh.fo * 0.45; s.offset(e, y + 0.25, z, o); crush = Math.max(crush, sh.rearEngine ? o.z : -o.z); } s.offset(0, y + 0.3, S.cgToFront + sh.fo - (sh.cab[0] + sh.cab[1]) / 2, o); const rel = crush - (sh.rearEngine ? o.z : -o.z);
    c.leak = clamp((rel - 0.09) * 4, 0, 1); c.power = Math.min(c.power, rel > 0.34 ? 0 : clamp(1 - (rel - 0.14) * 2.5, 0.4, 1)); }
  private mechanics(c: Vehicle) { if (c.leak > 0 && c.coolant > 0) { c.coolant -= DT * c.leak / 45; if (c.coolant <= 0) c.power = Math.min(c.power, 0.3); } }
}
const REL = new Float64Array(9), OFF = { x: 0, y: 0, z: 0 }; void NX; void NY;
