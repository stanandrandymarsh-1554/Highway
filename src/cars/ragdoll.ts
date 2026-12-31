/** A limp body: eighteen joints held together by limbs of fixed length, with limits so nothing bends the wrong way. World coordinates. */
export interface Block { x: number; z: number; yaw: number; hw: number; hl: number; y0: number; y1: number; vx?: number; vz?: number }
export const J = { hipL: 0, hipR: 1, shL: 2, shR: 3, neck: 4, head: 5, elL: 6, elR: 7, haL: 8, haR: 9, knL: 10, knR: 11, anL: 12, anR: 13, toL: 14, toR: 15, fiL: 16, fiR: 17 } as const;
const N = 18, MASS = [11, 11, 9, 9, 8, 6, 2, 2, 1, 1, 5, 5, 2, 2, 1, 1, 0.6, 0.6], RAD = [0.12, 0.12, 0.1, 0.1, 0.11, 0.1, 0.05, 0.05, 0.045, 0.045, 0.065, 0.065, 0.055, 0.055, 0.035, 0.035, 0.025, 0.025];
// pairs that keep their distance, then pairs that may only vary between two shares of it
const FIX = [[0, 1], [2, 3], [2, 4], [3, 4], [4, 5], [2, 6], [3, 7], [6, 8], [7, 9], [0, 10], [1, 11], [10, 12], [11, 13], [12, 14], [13, 15], [8, 16], [9, 17]], SOFT: [number, number, number, number][] = [[0, 2, 0.93, 1.02], [1, 3, 0.93, 1.02], [0, 3, 0.94, 1.02], [1, 2, 0.94, 1.02], [4, 0, 0.94, 1.01], [4, 1, 0.94, 1.01]];
// closest two joints may come, in metres
const APART: [number, number, number][] = [[10, 2, 0.32], [11, 3, 0.32], [12, 0, 0.34], [13, 1, 0.34], [8, 2, 0.2], [9, 3, 0.2], [10, 11, 0.13], [12, 13, 0.11], [6, 0, 0.24], [7, 1, 0.24], [8, 0, 0.14], [9, 1, 0.14], [8, 4, 0.2], [9, 4, 0.2], [5, 2, 0.21], [5, 3, 0.21], [8, 9, 0.08], [10, 9, 0.1], [11, 8, 0.1]];

export class Ragdoll {
  p = new Float64Array(N * 3); private o = new Float64Array(N * 3); private len: number[]; private soft: number[]; private toe: number[]; private tip: number[]; private headUp: number; t = 0; still = 0;
  /** pos: where the joints are now; v: how fast each is moving. */
  constructor(pos: ArrayLike<number>, v: (i: number, y: number) => [number, number, number], floor: number) {
    for (let i = 0; i < N * 3; i++) this.p[i] = pos[i]; const d = (a: number, b: number) => this.dist(a, b); this.len = FIX.map(([a, b]) => d(a, b)); this.soft = SOFT.map(([a, b]) => d(a, b)); this.toe = [d(14, 10), d(15, 11)]; this.tip = [this.len[7] + this.len[15], this.len[8] + this.len[16]]; this.headUp = (d(5, 0) + d(5, 1)) / 2;
    for (let i = 0; i < N; i++) { const q = v(i, this.p[i * 3 + 1] - floor); for (let k = 0; k < 3; k++) this.o[i * 3 + k] = this.p[i * 3 + k] - q[k] * H; } }
  private dist(a: number, b: number) { const p = this.p; return Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]); }
  private hold(a: number, b: number, lo: number, hi: number, k = 1) { const p = this.p, A = a * 3, B = b * 3, x = p[B] - p[A], y = p[B + 1] - p[A + 1], z = p[B + 2] - p[A + 2], r = Math.sqrt(x * x + y * y + z * z) || 1e-6, L = r < lo ? lo : r > hi ? hi : r; if (L === r) return; const wa = 1 / MASS[a], wb = 1 / MASS[b], f = (r - L) / r / (wa + wb) * k; p[A] += x * f * wa; p[A + 1] += y * f * wa; p[A + 2] += z * f * wa; p[B] -= x * f * wb; p[B + 1] -= y * f * wb; p[B + 2] -= z * f * wb; }
  /** Knees fold back, elbows fold forward, as the body is facing. */
  private hinge(a: number, m: number, b: number, fx: number, fy: number, fz: number) { const p = this.p, A = a * 3, M = m * 3, B = b * 3, e = (p[M] - (p[A] + p[B]) / 2) * fx + (p[M + 1] - (p[A + 1] + p[B + 1]) / 2) * fy + (p[M + 2] - (p[A + 2] + p[B + 2]) / 2) * fz; if (e >= 0.008) return; const c = (0.008 - e) * 0.5; p[M] += fx * c; p[M + 1] += fy * c; p[M + 2] += fz * c; for (const q of [A, B]) { p[q] -= fx * c * 0.5; p[q + 1] -= fy * c * 0.5; p[q + 2] -= fz * c * 0.5; } }
  /** A thigh swings forward freely but hardly back, and a shoulder won't let the elbow go far behind. */
  private limit(a: number, b: number, fx: number, fy: number, fz: number, most: number) { const p = this.p, A = a * 3, M = b * 3, e = (p[M] - p[A]) * fx + (p[M + 1] - p[A + 1]) * fy + (p[M + 2] - p[A + 2]) * fz + most; if (e >= 0) return; const w = MASS[a] / (MASS[a] + MASS[b]), c = -e * 0.7; p[M] += fx * c * w; p[M + 1] += fy * c * w; p[M + 2] += fz * c * w; p[A] -= fx * c * (1 - w); p[A + 1] -= fy * c * (1 - w); p[A + 2] -= fz * c * (1 - w); }
  /** Which way the chest faces. */
  facing(): [number, number, number] { const p = this.p, ax = p[6] - p[9] + p[0] - p[3], ay = p[7] - p[10] + p[1] - p[4], az = p[8] - p[11] + p[2] - p[5], bx = p[12] * 2 - p[0] - p[3], by = p[13] * 2 - p[1] - p[4], bz = p[14] * 2 - p[2] - p[5], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, r = Math.hypot(x, y, z) || 1; return [x / r, y / r, z / r]; }

  private bank = 0;
  step(dt: number, ground: (x: number, z: number) => number, blocks: Block[]) {
    this.bank = Math.min(this.bank + dt, 0.06); const p = this.p, o = this.o; let moved = 0, n = 0; const gy = new Float64Array(N); for (let i = 0; i < N; i++) gy[i] = ground(p[i * 3], p[i * 3 + 2]);
    while (this.bank >= H) { this.bank -= H; this.t += H; n++; let mx = 0, my = 0, mz = 0, mm = 0; for (let i = 0; i < N; i++) { const m = MASS[i]; mx += (p[i * 3] - o[i * 3]) * m; my += (p[i * 3 + 1] - o[i * 3 + 1]) * m; mz += (p[i * 3 + 2] - o[i * 3 + 2]) * m; mm += m; } mx /= mm; my /= mm; mz /= mm;
      const tone = 0.982; for (let i = 0; i < N; i++) { const k = i * 3; let vx = mx + (p[k] - o[k] - mx) * tone, vy = my + (p[k + 1] - o[k + 1] - my) * tone, vz = mz + (p[k + 2] - o[k + 2] - mz) * tone; const s = Math.hypot(vx, vy, vz), cap = 26 * H; if (s > cap) { vx *= cap / s; vy *= cap / s; vz *= cap / s; } moved += s; o[k] = p[k]; o[k + 1] = p[k + 1]; o[k + 2] = p[k + 2]; p[k] += vx; p[k + 1] += vy - 9.81 * H * H; p[k + 2] += vz; }
      // a little life left in the legs: they straighten out rather than staying folded up
      for (const k of [0, 1]) { this.hold(k, 12 + k, 0.72, 9, 0.02); this.hold(2 + k, 12 + k, 1.05, 9, 0.02); this.hold(2 + k, 10 + k, 0.72, 9, 0.02); this.hold(2 + k, 8 + k, 0.4, 9, 0.02); }
      for (let it = 0; it < 7; it++) { FIX.forEach(([a, b], i) => this.hold(a, b, this.len[i], this.len[i])); SOFT.forEach(([a, b, lo, hi], i) => this.hold(a, b, this.soft[i] * lo, this.soft[i] * hi)); for (const [a, b, d] of APART) this.hold(a, b, d, 99, 0.6); this.hold(14, 10, this.toe[0] * 0.9, this.toe[0] * 1.12, 0.6); this.hold(15, 11, this.toe[1] * 0.9, this.toe[1] * 1.12, 0.6); this.hold(16, 6, this.tip[0] * 0.85, 9, 0.6); this.hold(17, 7, this.tip[1] * 0.85, 9, 0.6); for (const h of [0, 1]) this.hold(5, h, this.headUp * 0.86, this.headUp * 1.04, 0.5);
        const [x, y, z] = this.facing(); this.limit(0, 10, x, y, z, 0.13); this.limit(1, 11, x, y, z, 0.13); this.limit(2, 6, x, y, z, 0.2); this.limit(3, 7, x, y, z, 0.2); this.hinge(0, 10, 12, x, y, z); this.hinge(1, 11, 13, x, y, z); this.hinge(2, 6, 8, -x, -y, -z); this.hinge(3, 7, 9, -x, -y, -z);
        for (let i = 0; i < N; i++) { const k = i * 3, e = gy[i] + RAD[i] - p[k + 1]; if (e > 0) { p[k + 1] += e; const tx = p[k] - o[k], tz = p[k + 2] - o[k + 2], s = Math.hypot(tx, tz), f = s > 1e-9 ? Math.min(1, (e + 0.0004) * 0.62 / s) : 0; p[k] -= tx * f; p[k + 2] -= tz * f; if (o[k + 1] > p[k + 1]) o[k + 1] = p[k + 1] + (o[k + 1] - p[k + 1]) * 0.6; } } }
      for (const b of blocks) { const s = Math.sin(b.yaw), c = Math.cos(b.yaw), bx = (b.vx ?? 0) * H, bz = (b.vz ?? 0) * H; for (let i = 0; i < N; i++) { const k = i * 3, R = RAD[i], y = p[k + 1]; if (y > b.y1 + R || y < b.y0 - R) continue; const dx = p[k] - b.x, dz = p[k + 2] - b.z, u = dx * c - dz * s, w = dx * s + dz * c, pu = b.hw + R - Math.abs(u), pw = b.hl + R - Math.abs(w), pt = b.y1 + R - y; if (pu <= 0 || pw <= 0) continue;
          // out through the nearest side, giving the joint the speed of whatever pushed it
          let nx = 0, ny = 0, nz = 0, e = pt; if (pt < pu && pt < pw) ny = 1; else if (pu < pw) { const g = Math.sign(u || 1); nx = g * c; nz = -g * s; e = pu; } else { const g = Math.sign(w || 1); nx = g * s; nz = g * c; e = pw; } const vx = p[k] - o[k] - bx, vy = p[k + 1] - o[k + 1], vz = p[k + 2] - o[k + 2] - bz, vn = vx * nx + vy * ny + vz * nz; p[k] += nx * e; p[k + 1] += ny * e; p[k + 2] += nz * e; const out = Math.max(vn, 0), f = ny ? 0.94 : 0.8; o[k] = p[k] - bx - nx * out - (vx - vn * nx) * f; o[k + 1] = p[k + 1] - ny * out - (vy - vn * ny) * f; o[k + 2] = p[k + 2] - bz - nz * out - (vz - vn * nz) * f; } } }
    if (n) { const v = moved / n / N / H; this.still = v < 0.35 ? this.still + dt : 0; }
  }
}
/** Step length, s. */
const H = 1 / 240;
