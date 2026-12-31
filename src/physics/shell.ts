import type { Vehicle } from './vehicle.ts';

// The part of a car that crumples: a cage of point masses joined by beams. Beams spring back until their yield force
// and bend for good beyond it. The cage lives in the car's own frame and only stores motion *relative* to the rigid body;
// whatever net push the masses receive is handed to the rigid body every step, so momentum is conserved exactly.

export interface Shape {
  L: number; W: number; H: number; fo: number; wb: number; R: number; track: number; rearEngine: boolean;
  /** f = metres back from the front bumper. */ bottom(f: number): number; belt(f: number): number; roof(f: number): number; half(f: number, level: number): number; cab: [number, number];
}
export const NX = 5, NY = 4, NZ = 10;
export interface Tri { a: number; b: number; c: number; k: number }
const FACES = ['left', 'right', 'top', 'bottom', 'front', 'rear'] as const;
const idx = (i: number, j: number, k: number) => (k * NY + j) * NX + i;

/** Everything about a cage that is the same for every car of a model. */
export interface Cage {
  shape: Shape; map: Int32Array; n: number; rest: Float64Array; mass: Float64Array; surf: Uint8Array;
  ba: Int32Array; bb: Int32Array; L0: Float64Array; ks: Float64Array; cs: Float64Array; fy: Float64Array; faces: Tri[][]; block: number[]; /** Each cell of the cage as its eight masses, x then y then z fastest. */ cells: Int32Array; zf: number[]; inertia: [number, number, number];
}
const cages = new Map<string, Cage>();
export function cageFor(key: string, shape: Shape, mass: number, cgHeight: number, cgToFront: number): Cage {
  const id = key + Math.round(mass); const old = cages.get(id); if (old) return old;
  const map = new Int32Array(NX * NY * NZ).fill(-1), P: number[] = [], surf: number[] = [], zf: number[] = [];
  for (let k = 0; k < NZ; k++) {
    const f = shape.L * k / (NZ - 1); zf.push(f); const lo = shape.bottom(f), be = shape.belt(f), ro = shape.roof(f), has = ro - be > 0.14;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      if (j === 3 && !has) { map[idx(i, 3, k)] = map[idx(i, 2, k)]; continue; }
      const y = j === 0 ? lo : j === 1 ? lo + (be - lo) * 0.5 : j === 2 ? be : ro, h = shape.half(f, j); map[idx(i, j, k)] = P.length / 3; P.push(h * (i / 2 - 1), y - cgHeight, shape.fo - f + cgToFront);
      surf.push(i === 0 || i === NX - 1 || j === 0 || j === 3 || (j === 2 && !has) || k === 0 || k === NZ - 1 ? 1 : 0);
    }
  }
  const n = P.length / 3, eng = shape.rearEngine ? shape.fo + shape.wb : shape.fo + 0.1, isBlock = (q: number) => { const x = P[q * 3], y = P[q * 3 + 1] + cgHeight, f = shape.fo + cgToFront - P[q * 3 + 2]; return Math.abs(x) < shape.W * 0.3 && y > 0.3 && y < shape.belt(f) - 0.1 && Math.abs(f - eng) < 0.42; };
  const block: number[] = []; for (let q = 0; q < n; q++) if (isBlock(q)) block.push(q);
  // masses: engine in its bay, the rest spread with more of it down low
  const w = new Float64Array(n); let sum = 0; for (let q = 0; q < n; q++) { const y = P[q * 3 + 1] + cgHeight; w[q] = y < 0.45 ? 1.5 : y < shape.H * 0.62 ? 1 : 0.55; sum += w[q]; }
  const eM = block.length ? mass * 0.13 : 0, ms = new Float64Array(n); for (let q = 0; q < n; q++) ms[q] = w[q] / sum * (mass - eM) + (block.includes(q) ? eM / block.length : 0);
  { let zc = 0, yc = 0; for (let q = 0; q < n; q++) { zc += ms[q] * P[q * 3 + 2]; yc += ms[q] * P[q * 3 + 1]; } void zc; void yc; }
  // beams: edges and diagonals of every cell
  const seen = new Set<number>(), ba: number[] = [], bb: number[] = [], L0: number[] = [], ks: number[] = [], fy: number[] = [], c0 = shape.cab[0], c1 = Math.min(shape.cab[1], shape.L - 0.75);
  const beam = (a: number, b: number, kind: number) => {
    if (a === b) return; const key2 = a < b ? a * 4096 + b : b * 4096 + a; if (seen.has(key2)) return; seen.add(key2); const dx = P[a * 3] - P[b * 3], dy = P[a * 3 + 1] - P[b * 3 + 1], dz = P[a * 3 + 2] - P[b * 3 + 2], l = Math.hypot(dx, dy, dz); if (l < 0.03) return;
    const f = shape.fo + cgToFront - (P[a * 3 + 2] + P[b * 3 + 2]) / 2, y = (P[a * 3 + 1] + P[b * 3 + 1]) / 2 + cgHeight, m = mass / 1500, above = y > shape.belt(f) + 0.06, inCab = f > c0 && f < c1, bl = block.includes(a) && block.includes(b), side = surf[a] && surf[b];
    const along = Math.abs(dz) / l, up = Math.abs(dy) / l; let F = 6400 * m; if (bl) F *= 14; else if (inCab) F *= above ? (side ? 1.5 + up : 1.1) : (Math.abs(P[a * 3] + P[b * 3]) > shape.W * 0.45 && y > 0.34 ? 0.2 : 0.72) + (side ? 6.2 : 4.6) * along * along; /* sills and floor are strong lengthways, doors much less so sideways */ else { const end = f < c0 ? f / c0 : (shape.L - f) / Math.max(0.4, shape.L - c1); F *= 0.62 + 1.0 * Math.min(1, Math.max(0, end)); } // soft at the bumper, stiffer towards the cabin
    if (kind === 1) F *= 0.7; else if (kind === 2) F *= 0.55; ba.push(a); bb.push(b); L0.push(l); fy.push(F); ks.push(Math.min(4.5e6, F / (l * 0.012)));
  };
  const at = (i: number, j: number, k: number) => map[idx(i, j, k)];
  for (let k = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) for (let dk = 0; dk < 2; dk++) for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++) {
    const I = i + di, J = j + dj, K = k + dk; if (I < 0 || I >= NX || J < 0 || J >= NY || K >= NZ || (!di && !dj && !dk)) continue; beam(at(i, j, k), at(I, J, K), Math.abs(di) + Math.abs(dj) + dk - 1); }
  // keep every mass within what the 0.5 ms step can follow, whatever its beams
  const deg = new Uint16Array(n), h = 0.0005, cs: number[] = []; for (let e = 0; e < ba.length; e++) { deg[ba[e]]++; deg[bb[e]]++; }
  for (let e = 0; e < ba.length; e++) { const m = Math.min(ms[ba[e]] / deg[ba[e]], ms[bb[e]] / deg[bb[e]]); ks[e] = Math.min(ks[e], 1.1 * m / (h * h)); cs.push(Math.min(ks[e] * 0.0012, 0.35 * m / h)); }
  // outside surface as triangles, grouped by the way they face
  const faces: Tri[][] = FACES.map(() => []), quad = (F: number, a: number, b: number, c: number, d: number, k: number) => { if (a !== b && b !== c && a !== c) faces[F].push({ a, b, c, k }); if (a !== c && c !== d && a !== d) faces[F].push({ a, b: c, c: d, k }); };
  for (let k = 0; k < NZ - 1; k++) { for (let j = 0; j < NY - 1; j++) { quad(0, at(4, j, k), at(4, j, k + 1), at(4, j + 1, k + 1), at(4, j + 1, k), k); quad(1, at(0, j, k), at(0, j + 1, k), at(0, j + 1, k + 1), at(0, j, k + 1), k); } for (let i = 0; i < NX - 1; i++) { quad(2, at(i, 3, k), at(i + 1, 3, k), at(i + 1, 3, k + 1), at(i, 3, k + 1), k); quad(3, at(i, 0, k), at(i, 0, k + 1), at(i + 1, 0, k + 1), at(i + 1, 0, k), k); } }
  for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) { quad(4, at(i, j, 0), at(i + 1, j, 0), at(i + 1, j + 1, 0), at(i, j + 1, 0), 0); const K = NZ - 1; quad(5, at(i, j, K), at(i, j + 1, K), at(i + 1, j + 1, K), at(i + 1, j, K), K - 1); }
  // make every triangle point outwards
  const axis = [0, 0, 1, 1, 2, 2], sg = [1, -1, 1, -1, 1, -1]; faces.forEach((F, q) => { for (const t of F) { const u = [0, 1, 2].map((e) => P[t.b * 3 + e] - P[t.a * 3 + e]), v = [0, 1, 2].map((e) => P[t.c * 3 + e] - P[t.a * 3 + e]), N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (N[axis[q]] * sg[q] < 0) { const s = t.b; t.b = t.c; t.c = s; } } });
  let ix = 0, iy = 0, iz = 0; for (let q = 0; q < n; q++) { const [x, y, z] = [P[q * 3], P[q * 3 + 1], P[q * 3 + 2]]; ix += ms[q] * (y * y + z * z); iy += ms[q] * (x * x + z * z); iz += ms[q] * (x * x + y * y); }
  const cells: number[] = []; for (let k = 0; k < NZ - 1; k++) for (let j = 0; j < NY - 1; j++) { if (at(2, j, k) === at(2, j + 1, k) || at(2, j, k + 1) === at(2, j + 1, k + 1)) continue; for (let i = 0; i < NX - 1; i++) { for (let e = 0; e < 8; e++) cells.push(at(i + (e & 1), j + (e >> 1 & 1), k + (e >> 2))); } }
  const cage: Cage = { shape, map, n, rest: Float64Array.from(P), mass: ms, surf: Uint8Array.from(surf), ba: Int32Array.from(ba), bb: Int32Array.from(bb), L0: Float64Array.from(L0), ks: Float64Array.from(ks), cs: Float64Array.from(cs), fy: Float64Array.from(fy), faces, block, cells: Int32Array.from(cells), zf, inertia: [ix, iy, iz] };
  cages.set(id, cage); return cage;
}

export interface Hit { d: number; nx: number; ny: number; nz: number; a: number; b: number; c: number; wa: number; wb: number; wc: number }

export class Shell {
  cage: Cage; x: Float64Array; u: Float64Array; private F: Float64Array; Lr: Float64Array; /** Permanent strain at each node, for drawing crumples. */ strain: Float32Array;
  awake = false; quiet = 0; calm = 0; dirty = false; /** Joules spent bending metal. */ absorbed = 0; /** Panels that have come off. */ off = new Set<string>(); seed = 0; version = 0; touched = false; lo = [0, 0, 0]; hi = [0, 0, 0]; private zlo = new Float64Array(NZ); private zhi = new Float64Array(NZ);
  constructor(cage: Cage) { this.cage = cage; this.x = cage.rest.slice(); this.u = new Float64Array(cage.n * 3); this.F = new Float64Array(cage.n * 3); this.Lr = cage.L0.slice(); this.strain = new Float32Array(cage.n); this.bounds(); }
  repair() { this.x.set(this.cage.rest); this.u.fill(0); this.F.fill(0); this.Lr.set(this.cage.L0); this.strain.fill(0); this.off.clear(); this.absorbed = 0; this.awake = false; this.dirty = false; this.version++; this.bounds(); }

  bounds() {
    const { n, map } = this.cage, x = this.x; for (let e = 0; e < 3; e++) { this.lo[e] = 1e9; this.hi[e] = -1e9; } for (let q = 0; q < n; q++) for (let e = 0; e < 3; e++) { const v = x[q * 3 + e]; if (v < this.lo[e]) this.lo[e] = v; if (v > this.hi[e]) this.hi[e] = v; }
    for (let k = 0; k < NZ - 1; k++) { let a = 1e9, b = -1e9; for (let kk = k; kk < k + 2; kk++) for (let m = 0; m < NX * NY; m++) { const z = x[map[kk * NX * NY + m] * 3 + 2]; if (z < a) a = z; if (z > b) b = z; } this.zlo[k] = a; this.zhi[k] = b; } }

  /** How far a point (car frame) is under the bodywork, and the way out. `skin` also reports points up to that far outside. */
  probe(px: number, py: number, pz: number, skin: number, out: Hit): boolean {
    const { lo, hi, x, zlo, zhi } = this; if (px < lo[0] - skin || px > hi[0] + skin || py < lo[1] - skin || py > hi[1] + skin || pz < lo[2] - skin || pz > hi[2] + skin) return false;
    let best = 1e9, found = 0; const F = this.cage.faces;
    for (let f = 0; f < 6; f++) {
      const A = f < 2 ? 0 : f < 4 ? 1 : 2, B = A === 0 ? 1 : 0, C = A === 2 ? 1 : 2, qb = B === 0 ? px : py, qc = C === 2 ? pz : py, qa = A === 0 ? px : A === 1 ? py : pz, sg = f % 2 ? -1 : 1;
      let mine = 1e9; // the outermost layer over this point is the surface
      for (const t of F[f]) {
        if (f < 4 && (pz < zlo[t.k] - skin || pz > zhi[t.k] + skin)) continue; const a = t.a * 3, b = t.b * 3, c = t.c * 3, ab = x[a + B], ac = x[a + C], u0 = x[b + B] - ab, u1 = x[b + C] - ac, v0 = x[c + B] - ab, v1 = x[c + C] - ac, det = u0 * v1 - u1 * v0; if (Math.abs(det) < 1e-6) continue;
        const r0 = qb - ab, r1 = qc - ac, wb = (r0 * v1 - r1 * v0) / det, wc = (u0 * r1 - u1 * r0) / det, E = skin > 0 ? -0.12 : -0.002; if (wb < E || wc < E || wb + wc > 1 - E) continue;
        const ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2], vx = x[c] - x[a], vy = x[c + 1] - x[a + 1], vz = x[c + 2] - x[a + 2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const na = A === 0 ? nx : A === 1 ? ny : nz; if (na * sg < 0.04) continue;
        const s = x[a + A] + wb * (x[b + A] - x[a + A]) + wc * (x[c + A] - x[a + A]), d = (s - qa) * sg * na * sg; if (d < -skin) { mine = -1e9; break; } if (d < mine) mine = d; found |= 1 << f; if (d < best) { best = d; out.d = d; out.nx = nx; out.ny = ny; out.nz = nz; out.a = t.a; out.b = t.b; out.c = t.c; out.wa = 1 - wb - wc; out.wb = wb; out.wc = wc; }
      }
      if (mine === -1e9) return false;
    }
    return best < 1e8 && (found & 3) !== 0 && (found & 12) !== 0; }

  /** A contact force on one mass. It moves the mass at once, so the next contact on it sees the result. */
  push(q: number, fx: number, fy: number, fz: number, h: number) { const F = this.F, u = this.u, i = q * 3, m = h / this.cage.mass[q]; F[i] += fx; F[i + 1] += fy; F[i + 2] += fz; u[i] += fx * m; u[i + 1] += fy * m; u[i + 2] += fz * m; }

  /** Advance the beams by h seconds; the net push goes to the rigid body. */
  step(car: Vehicle, h: number) {
    const { n, ba, bb, ks, cs, fy, L0, mass, inertia } = this.cage, { x, u, F, Lr } = this;
    // outside forces act on the car as a whole
    let Px = 0, Py = 0, Pz = 0, Tx = 0, Ty = 0, Tz = 0; for (let q = 0; q < n; q++) { const i = q * 3, a = F[i], b = F[i + 1], c = F[i + 2]; if (a === 0 && b === 0 && c === 0) continue; Px += a; Py += b; Pz += c; Tx += x[i + 1] * c - x[i + 2] * b; Ty += x[i + 2] * a - x[i] * c; Tz += x[i] * b - x[i + 1] * a; }
    if (Px || Py || Pz) car.kick(Px * h, Py * h, Pz * h, Tx * h, Ty * h, Tz * h); F.fill(0);
    let bent = 0;
    for (let e = 0; e < ba.length; e++) {
      const a = ba[e] * 3, b = bb[e] * 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, il = 1 / l, nx = dx * il, ny = dy * il, nz = dz * il, rel = (u[b] - u[a]) * nx + (u[b + 1] - u[a + 1]) * ny + (u[b + 2] - u[a + 2]) * nz, k = ks[e];
      let f = k * (l - Lr[e]); const s = l / L0[e], hard = s < 0.5 ? 1 + (0.5 - s) * (0.5 - s) * 90 : s > 1.15 ? 1 + (s - 1.15) * 5 : 1, Y = fy[e] * hard; // fully crushed metal gets hard to crush further
      if (f > Y) { const d = (f - Y) / k; Lr[e] += d; f = Y; bent += Y * d; } else if (f < -Y) { const d = (-Y - f) / k; Lr[e] -= d; f = -Y; bent += Y * d; }
      f += rel * cs[e]; const X = f * nx, Yy = f * ny, Z = f * nz; F[a] += X; F[a + 1] += Yy; F[a + 2] += Z; F[b] -= X; F[b + 1] -= Yy; F[b + 2] -= Z;
    }
    if (bent > 0) { this.absorbed += bent; this.dirty = true; }
    for (let q = 0; q < n; q++) { const i = q * 3, m = h / mass[q]; u[i] += F[i] * m; u[i + 1] += F[i + 1] * m; u[i + 2] += F[i + 2] * m; } F.fill(0);
    // take the rigid part back out of the relative motion
    let M = 0; Px = Py = Pz = Tx = Ty = Tz = 0; for (let q = 0; q < n; q++) { const i = q * 3, m = mass[q], a = u[i] * m, b = u[i + 1] * m, c = u[i + 2] * m; M += m; Px += a; Py += b; Pz += c; Tx += x[i + 1] * c - x[i + 2] * b; Ty += x[i + 2] * a - x[i] * c; Tz += x[i] * b - x[i + 1] * a; }
    Px /= M; Py /= M; Pz /= M; const wx = Tx / inertia[0], wy = Ty / inertia[1], wz = Tz / inertia[2], dk = 1 - 6 * h;
    for (let q = 0; q < n; q++) { const i = q * 3, X = x[i], Y = x[i + 1], Z = x[i + 2]; u[i] = (u[i] - Px - (wy * Z - wz * Y)) * dk; u[i + 1] = (u[i + 1] - Py - (wz * X - wx * Z)) * dk; u[i + 2] = (u[i + 2] - Pz - (wx * Y - wy * X)) * dk; x[i] += u[i] * h; x[i + 1] += u[i + 1] * h; x[i + 2] += u[i + 2] * h; }
  }
  /** Centre and radius of every cell, in the world. Crushed cells are thinner. */
  lumps(car: Vehicle) { const C = this.cage.cells, n = C.length / 8, x = this.x, R = car.R, P = car.pos, o = this.lump ??= new Float64Array(n * 4); for (let c = 0; c < n; c++) { let X = 0, Y = 0, Z = 0, ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0, cx = 0, cy = 0, cz = 0; for (let e = 0; e < 8; e++) { const i = C[c * 8 + e] * 3, a = x[i], b = x[i + 1], d = x[i + 2], s = e & 1 ? 1 : -1, t = e & 2 ? 1 : -1, u = e & 4 ? 1 : -1; X += a; Y += b; Z += d; ax += s * a; ay += s * b; az += s * d; bx += t * a; by += t * b; bz += t * d; cx += u * a; cy += u * b; cz += u * d; }
      X /= 8; Y /= 8; Z /= 8; const l = Math.sqrt(Math.min(ax * ax + ay * ay + az * az, 2.5 * (bx * bx + by * by + bz * bz), cx * cx + cy * cy + cz * cz)) / 4; o[c * 4] = P[0] + R[0] * X + R[3] * Y + R[6] * Z; o[c * 4 + 1] = P[1] + R[1] * X + R[4] * Y + R[7] * Z; o[c * 4 + 2] = P[2] + R[2] * X + R[5] * Y + R[8] * Z; o[c * 4 + 3] = Math.min(0.24, Math.max(0.14, l * 0.5)); } return o; }
  private lump?: Float64Array;
  /** Fastest relative motion left in the metal. */
  motion() { let m = 0; const u = this.u; for (let i = 0; i < u.length; i++) { const a = u[i] < 0 ? -u[i] : u[i]; if (a > m) m = a; } return m; }

  /** Work out what the damage means once the metal has moved: crumple map, wheel positions, engine. */
  settle() {
    const { n, ba, bb, L0 } = this.cage, S = this.strain, c = new Uint16Array(n); S.fill(0); for (let e = 0; e < ba.length; e++) { const s = Math.abs(this.Lr[e] / L0[e] - 1); S[ba[e]] += s; S[bb[e]] += s; c[ba[e]]++; c[bb[e]]++; } for (let q = 0; q < n; q++) S[q] /= c[q] || 1; this.version++; this.dirty = false; }

  /** The eight masses around a point of the undamaged car (car frame), and how much each one moves it. */
  bind(px: number, py: number, pz: number, N: Uint16Array, W: Float32Array, at: number) {
    const { map, rest, shape, zf } = this.cage, z0 = rest[map[0] * 3 + 2], f = Math.min(shape.L - 1e-6, Math.max(0, z0 - pz)), k = Math.min(NZ - 2, Math.floor(f / shape.L * (NZ - 1))), tk = (f - zf[k]) / (zf[k + 1] - zf[k]);
    for (let s = 0; s < 2; s++) { const K = (k + s) * NX * NY, wk = s ? tk : 1 - tk, y = (j: number) => rest[map[K + j * NX + 2] * 3 + 1]; const j = py < y(1) ? 0 : py < y(2) || map[K + 3 * NX] === map[K + 2 * NX] ? 1 : 2, a = y(j), b = y(j + 1), tj = b - a > 1e-3 ? Math.min(1, Math.max(0, (py - a) / (b - a))) : 0;
      for (let r = 0; r < 2; r++) { const J = K + (j + r) * NX, wj = r ? tj : 1 - tj, hw = rest[map[J + 4] * 3], v = Math.min(3.9999, Math.max(0, (px / hw + 1) * 2)), i = Math.floor(v), ti = v - i; for (let q = 0; q < 2; q++) { N[at] = map[J + i + q]; W[at++] = wk * wj * (q ? ti : 1 - ti); } } } }
  /** Displacement of the metal at a bound point. Returns the local strain. */
  moved(N: Uint16Array, W: Float32Array, at: number, out: { x: number; y: number; z: number }) { const x = this.x, rest = this.cage.rest, S = this.strain; let X = 0, Y = 0, Z = 0, st = 0; for (let e = at; e < at + 8; e++) { const w = W[e], i = N[e] * 3; X += w * (x[i] - rest[i]); Y += w * (x[i + 1] - rest[i + 1]); Z += w * (x[i + 2] - rest[i + 2]); st += w * S[N[e]]; } out.x = X; out.y = Y; out.z = Z; return st; }
  /** Displacement of the metal at any point given in the undamaged car. Returns the local strain. */
  offset(px: number, py: number, pz: number, out: { x: number; y: number; z: number }) { this.bind(px, py, pz, BN, BW, 0); return this.moved(BN, BW, 0, out); }
}

const BN = new Uint16Array(8), BW = new Float32Array(8);
