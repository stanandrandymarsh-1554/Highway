import { DT, newSample, type Ground, type Input, type Vehicle } from './vehicle.ts';
import { cageFor, Shell, NX, NY, type Hit } from './shell.ts';
import { shapeOf } from './shapes.ts';

// Contact between cars, buildings, posts, rocks and the ground. Cars meet as stacks of solid lumps, one per cell of the cage, that
// thin out as the metal crushes; buildings and posts are tested against the bodywork. Contacts only stop things from overlapping; how a crash plays out is down to the metal.

/** Something that doesn't move: a box (hw, hl, yaw) or an upright post (r). Heights are absolute. */
export interface Solid { x: number; z: number; y0: number; y1: number; yaw: number; hw: number; hl: number; r?: number; /** N s it can take before it gives way. */ holds?: number; taken?: number; ref?: unknown }
export interface Impact { x: number; y: number; z: number; /** Closing speed, m/s. */ v: number; energy: number }

const SUB = 2, H = DT / SUB, clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const hit: Hit = { d: 0, nx: 0, ny: 0, nz: 0, a: 0, b: 0, c: 0, wa: 0, wb: 0, wc: 0 }, smp = newSample();
interface Touch { A: Vehicle; q: number; B: Vehicle | null; d: number; n: [number, number, number]; b: Hit | null; mu: number; ease: number; vn0: number; solid: Solid | null }

export function giveShell(car: Vehicle, id: string) { if (!car.shell || car.shell.cage.shape.L !== shapeOf(id).L) { const s = car.spec; car.shell = new Shell(cageFor(id, shapeOf(id), s.mass, s.cgHeight, s.cgToFront)); } return car.shell; }
const wake = (c: Vehicle) => { const s = c.shell!; s.awake = true; s.quiet = 0; c.resting = false; };
/** How firmly overlapping things are eased apart: most speed, m/s, and speed per metre. */
const BIAS = 5, GAIN = 150;

/** Steps any number of full cars together. */
export class CrashWorld {
  ground: Ground; cars: Vehicle[] = []; solids: Solid[] = []; impacts: Impact[] = []; broke: Solid[] = []; private touches: Touch[] = []; private ease = 1; private peak = { x: 0, y: 0, z: 0, v: 0, e: 0 }; /** Cars that felt a contact this step. */ hits = new Set<Vehicle>();
  constructor(ground: Ground) { this.ground = ground; }

  step(inputs: (c: Vehicle) => Input) {
    for (const c of this.cars) { this.mechanics(c); if (c.resting && (Math.hypot(c.vel[0], c.vel[2]) > 0.3 || Math.abs(c.w[1]) > 0.3)) c.resting = false; if (c.resting && c.R[4] < 0.72) { c.vel.fill(0); c.w.fill(0); continue; } c.step(inputs(c)); }
    const T = this.touches; T.length = 0; this.nl = 0; const C = this.cars, gentle = (a: Vehicle, b?: Vehicle) => { this.ease = Math.min(BIAS, 0.25 + Math.max(0, Math.hypot(a.vel[0] - (b?.vel[0] ?? 0), a.vel[1] - (b?.vel[1] ?? 0), a.vel[2] - (b?.vel[2] ?? 0)) - 0.3)); }; // separate hard while things are moving, softly once they have stopped
    for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) { const a = C[i], b = C[j], dx = b.pos[0] - a.pos[0], dy = b.pos[1] - a.pos[1], dz = b.pos[2] - a.pos[2]; if (!a.shell || !b.shell || (a.resting && b.resting) || dx * dx + dy * dy + dz * dz > 36) continue; gentle(a, b); this.bulk(a, b); }
    for (const c of C) { if (!c.shell || c.resting) continue; gentle(c); for (const s of this.solids) { const dx = s.x - c.pos[0], dz = s.z - c.pos[2], R = 3.2 + (s.r ?? Math.hypot(s.hw, s.hl)); if (dx * dx + dz * dz < R * R) this.fixed(c, s); } if (c.shell.awake || c.R[4] < 0.72) this.floor(c); }
    this.hits.clear(); for (const t of T) { this.hits.add(t.A); if (t.B) this.hits.add(t.B); if (!t.A.shell!.awake) wake(t.A); if (t.B && !t.B.shell!.awake) wake(t.B); }
    for (let i = 0; i < this.nl; i++) { const t = this.pool[i]; this.hits.add(t.A); this.hits.add(t.B); if (!t.A.shell!.awake) wake(t.A); if (!t.B.shell!.awake) wake(t.B); }
    for (let s = 0; s < SUB; s++) { for (let i = 0; i < this.nl; i++) this.shove(this.pool[i]); for (const t of T) this.press(t); for (const c of C) if (c.shell?.awake) c.shell.step(c, H); }
    for (const c of C) { const s = c.shell; if (!s?.awake) continue; if (this.hits.has(c)) s.quiet = 0; else s.quiet += DT; if ((c.time * 1000 | 0) % 10 === 0) { const slow = Math.hypot(c.vel[0], c.vel[1], c.vel[2]) < 0.22 && Math.hypot(c.w[0], c.w[1], c.w[2]) < 0.3 && s.motion() < 0.6; s.calm = slow ? s.calm + 0.01 : 0; } if (s.dirty && (s.quiet > 0.02 || (c.time * 1000 | 0) % 16 === 0)) { s.settle(); this.damage(c); } if ((c.time * 1000 | 0) % 4 === 0) s.bounds(); if ((s.quiet > 0.25 && s.motion() < 0.05) || s.quiet > 1.5 || s.calm > 0.3) { if (s.calm > 0.3) c.resting = true; s.calm = 0; s.awake = false; s.u.fill(0); s.settle(); this.damage(c); s.bounds(); } }
    const p = this.peak; if (p.v > 0 && (!(T.length + this.nl) || p.v > 6)) { this.impacts.push({ x: p.x, y: p.y, z: p.z, v: p.v, energy: p.e }); p.v = p.e = 0; } if (this.impacts.length > 12) this.impacts.length = 12;
  }

  private add(A: Vehicle, q: number, B: Vehicle | null, d: number, n: [number, number, number], b: Hit | null, mu: number, solid: Solid | null) { this.touches.push({ A, q, B, d: Math.min(d, 0.2), n, b, mu, ease: this.ease, vn0: 0, solid }); }

  /** Cell against cell: solid lumps that can be shoved together but never through one another. */
  private bulk(A: Vehicle, B: Vehicle) {
    const a = A.shell!, b = B.shell!, pa = a.lumps(A), pb = b.lumps(B), near = NEARB; let n = 0; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < pa.length; i += 4) for (let e = 0; e < 3; e++) { const v = pa[i + e]; if (v < lo[e]) lo[e] = v; if (v > hi[e]) hi[e] = v; }
    for (let j = 0; j < pb.length; j += 4) if (pb[j] > lo[0] - 0.4 && pb[j] < hi[0] + 0.4 && pb[j + 1] > lo[1] - 0.4 && pb[j + 1] < hi[1] + 0.4 && pb[j + 2] > lo[2] - 0.4 && pb[j + 2] < hi[2] + 0.4) near[n++] = j;
    if (!n) return; const flat = A.R[4] > 0.8 && B.R[4] > 0.8 ? 0.25 : 1; for (let i = 0; i < pa.length; i += 4) for (let m = 0; m < n; m++) { const j = near[m], dx = pa[i] - pb[j], dy = pa[i + 1] - pb[j + 1], dz = pa[i + 2] - pb[j + 2], r = pa[i + 3] + pb[j + 3], d2 = dx * dx + dy * dy + dz * dz; if (d2 >= r * r) continue; const y = dy * flat, l = Math.hypot(dx, y, dz) || 1e-6; const t = this.pool[this.nl] ??= { A, B, a: 0, b: 0, d: 0, nx: 0, ny: 0, nz: 0, ease: 0, wa: new Float64Array(8), wb: new Float64Array(8), im: 0 }; this.nl++; t.A = A; t.B = B; t.a = i / 4; t.b = j / 4; t.d = r - Math.sqrt(d2); t.nx = dx / l; t.ny = y / l; t.nz = dz / l; t.ease = this.ease; t.im = spread(A, t.a, -t.nx, -t.ny, -t.nz, t.wa) + spread(B, t.b, t.nx, t.ny, t.nz, t.wb); } }
  private pool: Lump[] = []; private nl = 0;
  private shove(t: Lump) {
    const { A, B, nx, ny, nz } = t, sa = A.shell!, sb = B.shell!, g = VA, k = VB; cellVel(A, sa, t.a, t.wa, g); cellVel(B, sb, t.b, t.wb, k); const vx = g[0] - k[0], vy = g[1] - k[1], vz = g[2] - k[2], vn = vx * nx + vy * ny + vz * nz; t.d -= vn * H; if (t.d <= 0) { t.d = 0; return; }
    const im = t.im, N = Math.max(0, Math.min(t.ease, Math.max(0, t.d - 0.004) * GAIN) - vn) / (im * H); if (N === 0) return; const tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz, vt = Math.hypot(tx, ty, tz), f = Math.min(0.3 * N / Math.max(vt, 0.01), 0.8 / (im * H)), X = N * nx - f * tx, Y = N * ny - f * ty, Z = N * nz - f * tz, p = this.peak; if (-vn > p.v) { p.v = -vn; p.x = g[3]; p.y = g[4]; p.z = g[5]; } p.e += N * Math.max(0, -vn) * H;
    for (let side = 0; side < 2; side++) { const c = side ? B : A, s = side ? sb : sa, i = side ? t.b : t.a, W = side ? t.wb : t.wa, q = side ? -1 : 1; const R = c.R, u = (X * R[0] + Y * R[1] + Z * R[2]) * q, v = (X * R[3] + Y * R[4] + Z * R[5]) * q, w = (X * R[6] + Y * R[7] + Z * R[8]) * q; for (let e = 0; e < 8; e++) s.push(s.cage.cells[i * 8 + e], u * W[e], v * W[e], w * W[e], H); } }

  private fixed(A: Vehicle, s: Solid) {
    const a = A.shell!, R = A.R, x = a.x, P = A.pos; if (s.holds !== undefined && (s.taken ?? 0) > s.holds) return;
    if (s.r) { // a post is thinner than the gaps between masses, so test the post against the bodywork instead
      for (let y = s.y0 + 0.14; y < Math.min(s.y1, s.y0 + 2.2); y += 0.17) { const dx = s.x - P[0], dy = y - P[1], dz = s.z - P[2], px = dx * R[0] + dy * R[1] + dz * R[2], py = dx * R[3] + dy * R[4] + dz * R[5], pz = dx * R[6] + dy * R[7] + dz * R[8]; if (!a.probe(px, py, pz, s.r, hit) || Math.abs(hit.ny) > 0.85) continue;
        const h = { ...hit }; this.touches.push({ A, q: -1, B: null, d: Math.min(0.25, hit.d + s.r), n: [-(R[0] * h.nx + R[3] * h.ny + R[6] * h.nz), -(R[1] * h.nx + R[4] * h.ny + R[7] * h.nz), -(R[2] * h.nx + R[5] * h.ny + R[8] * h.nz)], b: h, mu: 0.4, ease: this.ease, vn0: 0, solid: s }); } return; }
    const c = Math.cos(s.yaw), t = Math.sin(s.yaw), { n, surf } = a.cage; for (let q = 0; q < n; q++) { if (!surf[q]) continue; const i = q * 3, X = x[i], Y = x[i + 1], Z = x[i + 2], wx = P[0] + R[0] * X + R[3] * Y + R[6] * Z - s.x, wy = P[1] + R[1] * X + R[4] * Y + R[7] * Z, wz = P[2] + R[2] * X + R[5] * Y + R[8] * Z - s.z; if (wy < s.y0 - 0.3 || wy > s.y1) continue; const u = wx * c - wz * t, w = wx * t + wz * c, du = s.hw - Math.abs(u), dw = s.hl - Math.abs(w), dy = s.y1 - wy; if (du <= 0 || dw <= 0) continue;
      if (dy < du && dy < dw && dy < 0.25) this.add(A, q, null, dy, [0, 1, 0], null, 0.5, s); else if (du < dw) { const g = Math.sign(u) || 1; this.add(A, q, null, du, [g * c, 0, -g * t], null, 0.5, s); } else { const g = Math.sign(w) || 1; this.add(A, q, null, dw, [g * t, 0, g * c], null, 0.5, s); } }
    if (Math.min(s.hw, s.hl) < 2.5) for (const i of [-1, 1]) for (const j of [-1, 1]) { const wx = s.x + i * s.hw * c + j * s.hl * t - P[0], wz = s.z - i * s.hw * t + j * s.hl * c - P[2]; for (let y = s.y0 + 0.2; y < Math.min(s.y1, s.y0 + 1.8); y += 0.22) { const wy = y - P[1]; if (!a.probe(wx * R[0] + wy * R[1] + wz * R[2], wx * R[3] + wy * R[4] + wz * R[5], wx * R[6] + wy * R[7] + wz * R[8], 0, hit) || Math.abs(hit.ny) > 0.85) continue; const h = { ...hit }; this.touches.push({ A, q: -1, B: null, d: Math.min(0.2, h.d), n: [-(R[0] * h.nx + R[3] * h.ny + R[6] * h.nz), -(R[1] * h.nx + R[4] * h.ny + R[7] * h.nz), -(R[2] * h.nx + R[5] * h.ny + R[8] * h.nz)], b: h, mu: 0.4, ease: this.ease, vn0: 0, solid: s }); } } // corners dig in
  }

  private floor(A: Vehicle) { const a = A.shell!, R = A.R, x = a.x, P = A.pos, { n, surf } = a.cage; let top = -1e9; for (const w of A.wheels) top = Math.max(top, w.g.h); const low = P[1] - top; if (low > 3) return; for (let q = 0; q < n; q++) { if (!surf[q]) continue; const i = q * 3, X = x[i], Y = x[i + 1], Z = x[i + 2], wy = P[1] + R[1] * X + R[4] * Y + R[7] * Z; if (wy > top + 0.5) continue; const wx = P[0] + R[0] * X + R[3] * Y + R[6] * Z, wz = P[2] + R[2] * X + R[5] * Y + R[8] * Z; this.ground.sample(wx, wz, smp); const d = (smp.h - wy) * smp.ny; if (d <= 0) continue; this.touches.push({ A, q, B: null, d: Math.min(d, 0.2), n: [smp.nx, smp.ny, smp.nz], b: null, mu: smp.loose > 0.3 ? 0.6 : 0.42, ease: this.ease, vn0: -1, solid: null }); } }

  /** One contact with friction, pushing both sides equally. */
  private press(t: Touch) {
    const A = t.A, a = A.shell!, Ra = A.R, n = t.n, h = t.b; let rx: number, ry: number, rz: number, u0 = 0, u1 = 0, u2 = 0; const post = t.q < 0;
    if (post) { const i = h!.a * 3, j = h!.b * 3, k = h!.c * 3, x = a.x, u = a.u; rx = h!.wa * x[i] + h!.wb * x[j] + h!.wc * x[k]; ry = h!.wa * x[i + 1] + h!.wb * x[j + 1] + h!.wc * x[k + 1]; rz = h!.wa * x[i + 2] + h!.wb * x[j + 2] + h!.wc * x[k + 2]; u0 = h!.wa * u[i] + h!.wb * u[j] + h!.wc * u[k]; u1 = h!.wa * u[i + 1] + h!.wb * u[j + 1] + h!.wc * u[k + 1]; u2 = h!.wa * u[i + 2] + h!.wb * u[j + 2] + h!.wc * u[k + 2]; } else { const i = t.q * 3; rx = a.x[i]; ry = a.x[i + 1]; rz = a.x[i + 2]; u0 = a.u[i]; u1 = a.u[i + 1]; u2 = a.u[i + 2]; }
    const w = A.w, lx = w[1] * rz - w[2] * ry + u0, ly = w[2] * rx - w[0] * rz + u1, lz = w[0] * ry - w[1] * rx + u2; let vx = A.vel[0] + Ra[0] * lx + Ra[3] * ly + Ra[6] * lz, vy = A.vel[1] + Ra[1] * lx + Ra[4] * ly + Ra[7] * lz, vz = A.vel[2] + Ra[2] * lx + Ra[5] * ly + Ra[8] * lz;
    const B = t.B; if (B) { const b = B.shell!, Rb = B.R, x = b.x, u = b.u, i = h!.a * 3, j = h!.b * 3, k = h!.c * 3, W = B.w, X = h!.wa * x[i] + h!.wb * x[j] + h!.wc * x[k], Y = h!.wa * x[i + 1] + h!.wb * x[j + 1] + h!.wc * x[k + 1], Z = h!.wa * x[i + 2] + h!.wb * x[j + 2] + h!.wc * x[k + 2], l0 = W[1] * Z - W[2] * Y + h!.wa * u[i] + h!.wb * u[j] + h!.wc * u[k], l1 = W[2] * X - W[0] * Z + h!.wa * u[i + 1] + h!.wb * u[j + 1] + h!.wc * u[k + 1], l2 = W[0] * Y - W[1] * X + h!.wa * u[i + 2] + h!.wb * u[j + 2] + h!.wc * u[k + 2]; vx -= B.vel[0] + Rb[0] * l0 + Rb[3] * l1 + Rb[6] * l2; vy -= B.vel[1] + Rb[1] * l0 + Rb[4] * l1 + Rb[7] * l2; vz -= B.vel[2] + Rb[2] * l0 + Rb[5] * l1 + Rb[8] * l2; }
    const vn = vx * n[0] + vy * n[1] + vz * n[2]; t.d -= vn * H; if (t.d <= 0) { t.d = 0; return; }
    // enough push to stop the approach and ease the two apart, never enough to throw them: bounce only comes from the metal itself
    const ma = a.cage.mass, mb = B?.shell!.cage.mass; let im = post ? h!.wa ** 2 / ma[h!.a] + h!.wb ** 2 / ma[h!.b] + h!.wc ** 2 / ma[h!.c] : 1 / ma[t.q]; if (mb) im += h!.wa ** 2 / mb[h!.a] + h!.wb ** 2 / mb[h!.b] + h!.wc ** 2 / mb[h!.c];
    const N = Math.max(0, Math.min(t.ease, Math.max(0, t.d - 0.004) * GAIN) - vn) / (im * H); if (N === 0) return; if (t.vn0 === 0) { t.vn0 = 1; if (-vn > this.peak.v) { const p = this.peak; p.v = -vn; p.x = A.pos[0] + Ra[0] * rx + Ra[3] * ry + Ra[6] * rz; p.y = A.pos[1] + Ra[1] * rx + Ra[4] * ry + Ra[7] * rz; p.z = A.pos[2] + Ra[2] * rx + Ra[5] * ry + Ra[8] * rz; } } this.peak.e += N * Math.max(0, -vn) * H;
    const tx = vx - vn * n[0], ty = vy - vn * n[1], tz = vz - vn * n[2], vt = Math.hypot(tx, ty, tz), f = Math.min(t.mu * N / Math.max(vt, 0.01), 0.8 / (im * H)), fx = N * n[0] - f * tx, fy = N * n[1] - f * ty, fz = N * n[2] - f * tz; if (vt > 1 && vt * N > 4000) { A.scrape = Math.max(A.scrape, Math.min(1, vt * N / 90000)); if (B) B.scrape = Math.max(B.scrape, Math.min(1, vt * N / 90000)); }
    if (t.solid?.holds !== undefined) t.solid.taken = (t.solid.taken ?? 0) + N * H, t.solid.taken > t.solid.holds && !this.broke.includes(t.solid) && this.broke.push(t.solid);
    const give = (s: Shell, R: Float64Array, X: number, Y: number, Z: number, H3: Hit | null, q: number) => { const p = X * R[0] + Y * R[1] + Z * R[2], r = X * R[3] + Y * R[4] + Z * R[5], o = X * R[6] + Y * R[7] + Z * R[8]; if (q >= 0) s.push(q, p, r, o, H); else { s.push(H3!.a, p * H3!.wa, r * H3!.wa, o * H3!.wa, H); s.push(H3!.b, p * H3!.wb, r * H3!.wb, o * H3!.wb, H); s.push(H3!.c, p * H3!.wc, r * H3!.wc, o * H3!.wc, H); } };
    give(a, Ra, fx, fy, fz, post ? h : null, t.q); if (B) give(B.shell!, B.R, -fx, -fy, -fz, h, -1);
  }

  /** Bent metal takes the wheels and engine with it. */
  private damage(c: Vehicle) {
    const s = c.shell!, S = c.spec, g = s.cage, sh = g.shape, o = OFF, y = sh.R - S.cgHeight; for (const w of c.wheels) { const X = (w.left ? 1 : -1) * (w.front ? S.halfTrackF : S.halfTrackR), Z = w.front ? S.cgToFront : -S.cgToRear; const st = s.offset(X * 0.9, y + 0.12, Z, o); w.ox = clamp(o.x, -0.35, 0.35); w.oy = clamp(o.y, -0.12, 0.2) * 0.8; w.oz = clamp(o.z, -0.4, 0.4); s.offset(X * 0.9, y + 0.12, Z + 0.28, o); const a = o.x; s.offset(X * 0.9, y + 0.12, Z - 0.28, o); w.toe = Math.abs(a - o.x) < 0.012 ? 0 : clamp((a - o.x) / 0.56, -0.5, 0.5) * 0.7; const mv = Math.hypot(w.ox, w.oz); if (mv > 0.2 || st > 0.2) w.flat = true; if (mv > 0.3) w.gone = true; w.hx = X + w.ox; w.hz = Z + w.oz; }
    let crush = 0; for (const e of [-0.3, 0, 0.3]) { const z = sh.rearEngine ? -S.cgToRear - (sh.L - sh.fo - sh.wb) * 0.55 : S.cgToFront + sh.fo * 0.45; s.offset(e, y + 0.25, z, o); crush = Math.max(crush, sh.rearEngine ? o.z : -o.z); } s.offset(0, y + 0.3, S.cgToFront + sh.fo - (sh.cab[0] + sh.cab[1]) / 2, o); const rel = crush - (sh.rearEngine ? o.z : -o.z);
    c.leak = clamp((rel - 0.09) * 4, 0, 1); c.power = Math.min(c.power, rel > 0.34 ? 0 : clamp(1 - (rel - 0.14) * 2.5, 0.4, 1)); }
  private mechanics(c: Vehicle) { if (c.leak > 0 && c.coolant > 0) { c.coolant -= DT * c.leak / 45; if (c.coolant <= 0) c.power = Math.min(c.power, 0.3); } }
}
const NEARB = new Int32Array(200), VA = new Float64Array(6), VB = new Float64Array(6), OFF = { x: 0, y: 0, z: 0 }; void NX; void NY;

/** World velocity (and place) of the point where a cell is being pushed. */
function cellVel(c: Vehicle, s: Shell, i: number, W: Float64Array, o: Float64Array) { const C = s.cage.cells, x = s.x, u = s.u, R = c.R, w = c.w; let X = 0, Y = 0, Z = 0, a = 0, b = 0, d = 0; for (let e = 0; e < 8; e++) { const q = C[i * 8 + e] * 3, g = W[e]; X += g * x[q]; Y += g * x[q + 1]; Z += g * x[q + 2]; a += g * u[q]; b += g * u[q + 1]; d += g * u[q + 2]; } const l = w[1] * Z - w[2] * Y + a, m = w[2] * X - w[0] * Z + b, n = w[0] * Y - w[1] * X + d; for (let e = 0; e < 3; e++) { o[e] = c.vel[e] + R[e] * l + R[3 + e] * m + R[6 + e] * n; o[3 + e] = c.pos[e] + R[e] * X + R[3 + e] * Y + R[6 + e] * Z; } }

interface Lump { A: Vehicle; B: Vehicle; a: number; b: number; d: number; nx: number; ny: number; nz: number; ease: number; /** Share of the push each corner takes. */ wa: Float64Array; wb: Float64Array; im: number }
/** The push lands on the side of the cell facing the other car, so the outer skin takes it first. Returns the inverse mass felt there. */
function spread(c: Vehicle, i: number, dx: number, dy: number, dz: number, W: Float64Array) { const R = c.R, g = c.shell!.cage, x = dx * R[0] + dy * R[1] + dz * R[2], y = dx * R[3] + dy * R[4] + dz * R[5], z = -(dx * R[6] + dy * R[7] + dz * R[8]), f = (v: number, up: number) => 0.5 + (up ? 0.42 : -0.42) * v; let im = 0; for (let e = 0; e < 8; e++) { const w = f(x, e & 1) * f(y, e & 2) * f(z, e & 4); W[e] = w; im += w * w / g.mass[g.cells[i * 8 + e]]; } return im; }
