import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Design, Pt, Face } from './designs.ts';
import { curve } from '../physics/shapes.ts';
export { curve };

// Turns a Design into meshes. The body and the cabin are rounded boxes bent along the design's curves; doors, lamps,
// grilles and window openings are drawn into side/top/front/rear projections that share one texture atlas.

const sat = (v: number) => Math.min(1, Math.max(0, v));

// ---- atlas layout, metres → uv
const M = 6.05, U = 1 / M; const yv = (row: number, y: number) => 1 - (row + y) * U;
const ROW_TOP = 2.02, ROW_FACE = 3.12, ROW_SW = 5.2;
type Uv = [number, number];
const uvSide = (f: number, y: number): Uv => [(f + 0.05) * U, yv(0, 2 - y)];
const uvTop = (f: number, x: number): Uv => [(f + 0.05) * U, yv(ROW_TOP, Math.abs(x))];
const uvFace = (x: number, y: number, rear: boolean): Uv => [((rear ? 3.15 : 1.05) + x) * U, yv(ROW_FACE, 2 - y)];
export const SW = { paint: 0, black: 1, chrome: 2, rubber: 3, seat: 4, dash: 5, under: 6, seat2: 7, white: 8, gauge: 9, red: 10, mirror: 11 } as const;
const uvSw = (i: number): Uv => [(0.25 + i * 0.5) * U, yv(ROW_SW, 0.25)];

interface Soup { p: number[]; uv: number[]; i: number[] }
function roundedBox(h: [number, number, number], r: number, seg: [number, number, number], out: Soup, map: (x: number, y: number, z: number, face: number) => { p: [number, number, number]; uv: Uv }, faces = [0, 1, 2, 3, 4]) {
  const ticks = (hh: number, n: number) => { const a: number[] = [], k = 4; for (let i = k; i > 0; i--) a.push(-(hh - r) - r * Math.tan(i / k * Math.PI / 4)); for (let i = 0; i <= n; i++) a.push(-(hh - r) + (2 * (hh - r)) * i / n); for (let i = 1; i <= k; i++) a.push(hh - r + r * Math.tan(i / k * Math.PI / 4)); return a; };
  const T = [ticks(h[0], seg[0]), ticks(h[1], seg[1]), ticks(h[2], seg[2])];
  // faces: 0 left(+x) 1 right(-x) 2 top 3 front(+z) 4 rear(-z)
  for (const face of faces) {
    const [ax, au, av, s] = ([[0, 2, 1, 1], [0, 2, 1, -1], [1, 0, 2, 1], [2, 0, 1, 1], [2, 0, 1, -1]] as const)[face], A = T[au], B = T[av], base = out.p.length / 3;
    for (const b of B) for (const a of A) {
      const q = [0, 0, 0]; q[ax] = s * h[ax]; q[au] = a; q[av] = b; const c = q.map((v, i) => Math.min(h[i] - r, Math.max(-(h[i] - r), v))); if (q[1] < 0) c[1] = q[1]; // square lower edge
      const d = q.map((v, i) => v - c[i]), l = Math.hypot(...d) || 1, w = c.map((v, i) => v + d[i] / l * r), m = map(w[0], w[1], w[2], face); out.p.push(...m.p); out.uv.push(...m.uv);
    }
    const W = A.length, flip = (face === 0 || face === 3 ? 1 : -1) * (face === 0 ? -1 : 1) * (face === 1 ? -1 : 1);
    for (let j = 0; j < B.length - 1; j++) for (let i = 0; i < W - 1; i++) { const a = base + j * W + i, b = a + 1, c = a + W, d = c + 1; if (flip > 0) out.i.push(a, b, c, c, b, d); else out.i.push(a, c, b, b, c, d); }
  }
}
function toGeo(s: Soup) { // smooth normals across uv seams by welding on position
  const g = new THREE.BufferGeometry(), n = s.p.length / 3, N = new Float32Array(n * 3), key = new Map<string, number>(), id = new Uint32Array(n), acc: number[] = [];
  for (let i = 0; i < n; i++) { const k = `${Math.round(s.p[i * 3] * 2e4)},${Math.round(s.p[i * 3 + 1] * 2e4)},${Math.round(s.p[i * 3 + 2] * 2e4)}`; let v = key.get(k); if (v === undefined) { v = key.size; key.set(k, v); acc.push(0, 0, 0); } id[i] = v; }
  const P = s.p; for (let t = 0; t < s.i.length; t += 3) { const [a, b, c] = [s.i[t] * 3, s.i[t + 1] * 3, s.i[t + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const q of [a, b, c]) { const k = id[q / 3] * 3; acc[k] += nx; acc[k + 1] += ny; acc[k + 2] += nz; } }
  for (let i = 0; i < n; i++) { const k = id[i] * 3, l = Math.hypot(acc[k], acc[k + 1], acc[k + 2]) || 1; N[i * 3] = acc[k] / l; N[i * 3 + 1] = acc[k + 1] / l; N[i * 3 + 2] = acc[k + 2] / l; }
  g.setAttribute('position', new THREE.Float32BufferAttribute(s.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(s.uv, 2)); g.setIndex(s.i); return g;
}
/** Any plain geometry, coloured from one swatch. */
export function swatch(g: THREE.BufferGeometry, i: number) { const n = g.attributes.position.count, [u, v] = uvSw(i), a = new Float32Array(n * 2); for (let k = 0; k < n; k++) { a[k * 2] = u; a[k * 2 + 1] = v; } g.setAttribute('uv', new THREE.BufferAttribute(a, 2)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.index) g.setIndex([...Array(n).keys()]); return g; }
const box = (w: number, h: number, l: number, x: number, y: number, z: number, sw: number, rx = 0, ry = 0) => { const g = new THREE.BoxGeometry(w, h, l); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, z); return swatch(g, sw); };
const pill = (w: number, h: number, l: number, x: number, y: number, z: number, sw: number, rx = 0) => { const g = new THREE.SphereGeometry(1, 14, 10); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 0.55); p.setXYZ(i, f(p.getX(i)) * w / 2, f(p.getY(i)) * h / 2, f(p.getZ(i)) * l / 2); } g.computeVertexNormals(); if (rx) g.rotateX(rx); g.translate(x, y, z); return swatch(g, sw); };

export interface CarGeo { body: THREE.BufferGeometry; glass: THREE.BufferGeometry; cabin: THREE.BufferGeometry; eye: [number, number, number]; seat: [number, number, number]; wheelAt: [number, number, number]; /** Vertices of sheet metal and of the cabin skin, which come first in `body`. */ nBody: number; nCab: number }

/** Model origin: on the ground, midway between bumpers would shift per car, so z = 0 is the front axle's reference: z = fo - f. */
export function buildGeometry(d: Design, q: number): CarGeo {
  const W2 = d.W / 2, c = d.cab, zf = (f: number) => d.fo - f, body: Soup = { p: [], uv: [], i: [] }, cab: Soup = { p: [], uv: [], i: [] }, S = (n: number) => Math.max(2, Math.round(n * q));
  const uvFor = (face: number, f: number, x: number, y: number): Uv => face < 2 ? uvSide(f, y) : face === 2 ? uvTop(f, x) : uvFace(x, y, face === 4);
  const hh = 0.36, hl = d.L / 2;
  roundedBox([W2, hh, hl], d.edge, [S(14), S(12), S(52)], body, (qx, qy, qz, face) => {
    const X = qx / W2, T = (qy + hh) / (2 * hh); let f = hl - qz; const wf = sat(1 - f / 0.75), wr = sat(1 - (d.L - f) / 0.75), ax = Math.pow(Math.abs(X), 2.6);
    f += wf * (curve(d.nose, T) + d.bowF * ax) - wr * (curve(d.tail, T) + d.bowR * ax);
    const lo = curve(d.bottom, f), hi = curve(d.top, f) - d.crown * X * X * (0.6 + 0.4 * sat(wf + 0.4)), y = lo + (hi - lo) * T; let hw = W2 * curve(d.plan, f) * curve(d.side, T);
    if (d.flare) for (const zc of [d.fo, d.fo + d.wb]) { const r = Math.hypot(f - zc, y - d.R) - d.R; hw += d.flare * Math.exp(-((r - 0.075) ** 2) / 0.0045); }
    if (d.bed && face === 2 && f > d.bed[0] && f < d.bed[1] && Math.abs(X) < 0.86) return { p: [X * hw, y - 0.035, zf(f)], uv: uvTop(f, X * hw) };
    return { p: [X * hw, y, zf(f)], uv: uvFor(face, f, X * hw, y) };
  });
  { const P = body.p, open = (i: number) => { const f = d.fo - P[i * 3 + 2]; return P[i * 3 + 1] > curve(d.top, f) - 0.12 && f > c.bf + 0.16 && f < c.br - 0.1 && Math.abs(P[i * 3]) < c.hb - 0.05; }, k: number[] = []; for (let t = 0; t < body.i.length; t += 3) if (!(open(body.i[t]) && open(body.i[t + 1]) && open(body.i[t + 2]))) k.push(body.i[t], body.i[t + 1], body.i[t + 2]); body.i = k; } // no sheet metal across the cabin
  const ch = 0.3, cl = 1;
  roundedBox([0.7, ch, cl], c.r, [S(12), S(10), S(26)], cab, (qx, qy, qz, face) => {
    const X = qx / 0.7, T = (qy + ch) / (2 * ch), F = (cl - qz) / (2 * cl), ff = Math.pow(1 - F, 5), fr = Math.pow(F, 5);
    let f = (c.bf + (c.br - c.bf) * F) * (1 - T) + (c.rf + (c.rr - c.rf) * F) * T; f += -ff * 0.13 * (1 - X * X) + ff * 0.02 + fr * 0.1 * (1 - X * X) - fr * 0.02;
    f += Math.sin(T * Math.PI) * (-0.035 * ff + 0.05 * fr); // slight curvature in the screens
    const belt = curve(d.top, f) - 0.07, roof = d.H - c.arc * Math.pow(Math.abs(F * 2 - 0.9), 2.2) - c.crown * X * X, y = belt + (roof - belt) * T;
    const hw = (c.hb + (c.hr - c.hb) * (0.72 * T + 0.28 * T * T)) * (1 - c.taper * F * F) * (1 - 0.03 * (1 - F) * (1 - F));
    return { p: [X * hw, y, zf(f)], uv: uvFor(face, f, X * hw, y) };
  });
  const bodyG = toGeo(body), cabG = toGeo(cab), extra: THREE.BufferGeometry[] = [], cabin: THREE.BufferGeometry[] = [];
  // floor pan and wheel wells
  const midF = d.L / 2; extra.push(box(d.W * 0.82, 0.02, d.L * 0.8, 0, curve(d.bottom, midF) + 0.09, zf(midF - 0.05), SW.under));
  for (const zc of [d.fo, d.fo + d.wb]) for (const s of [1, -1]) { const rw = Math.min(d.R + 0.075, curve(d.top, zc) - d.R - d.crown - 0.035), g = new THREE.CylinderGeometry(rw, rw, 0.42, 22, 1, true, 0, Math.PI); g.rotateZ(Math.PI / 2); const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); } g.scale(1, 1, 1); g.computeVertexNormals(); const p = g.attributes.position; let up = 0; for (let i = 0; i < p.count; i++) up += p.getY(i); if (up < 0) g.rotateX(Math.PI); else if (Math.abs(up) < 0.1) { g.rotateX(-Math.PI / 2); up = 0; for (let i = 0; i < p.count; i++) up += p.getY(i); if (up < 0) g.rotateX(Math.PI); } g.translate(s * (W2 - 0.235), d.R, zf(zc)); { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = d.fo - p.getZ(i), lo = curve(d.bottom, f), T = sat((p.getY(i) - lo) / (curve(d.top, f) - d.crown - lo)), m = W2 * curve(d.plan, f) * curve(d.side, T) - 0.02 - 0.05 * sat((T - 0.82) / 0.18); p.setX(i, s * Math.min(Math.abs(p.getX(i)), m)); } } extra.push(swatch(g, SW.under)); extra.push(box(0.02, Math.min(d.R * 2.05 - 0.15, curve(d.top, zc) - 0.32), d.R * 2.1, s * (W2 - 0.44), Math.min(d.R + 0.14, curve(d.top, zc) / 2 + 0.11), zf(zc), SW.under)); }
  const beltY = curve(d.top, c.bf + 0.5), mir = c.bf + 0.42; for (const s of [1, -1]) { extra.push(pill(0.2, 0.135, 0.11, s * (W2 + 0.06), beltY + 0.1, zf(mir), d.trim === 'body' ? SW.paint : d.trim === 'chrome' ? SW.chrome : SW.black)); extra.push(box(0.16, 0.1, 0.004, s * (W2 + 0.06), beltY + 0.1, zf(mir) - 0.056, SW.mirror)); extra.push(box(0.16, 0.025, 0.05, s * (W2 - 0.07), beltY + 0.05, zf(mir), SW.black)); }
  if (d.wheel !== 'mesh') for (const f of d.dlo.lines.slice(1)) for (const s of [1, -1]) { const y = curve(d.top, f) - 0.12, hw = W2 * curve(d.plan, f) * 0.975; extra.push(pill(0.035, 0.03, 0.17, s * hw, y, zf(f - 0.17), d.trim === 'chrome' ? SW.chrome : SW.paint)); }
  for (const s of [1, -1]) extra.push(box(0.5, 0.012, 0.018, s * 0.32 - 0.05, curve(d.top, c.bf - 0.04) + 0.035, zf(c.bf - 0.02), SW.rubber, 0, s * 0.06));
  const n = d.exhaust, ex = n === 1 ? [0.55] : n === 2 ? [0.58, -0.58] : [0.62, 0.5, -0.5, -0.62]; for (const x of ex) { const g = new THREE.CylinderGeometry(0.038, 0.038, 0.2, 14, 1, true); g.rotateX(Math.PI / 2); g.translate(x, curve(d.bottom, d.L) + 0.03, zf(d.L - 0.075 - curve(d.tail, 0.08) - d.bowR * Math.pow(Math.abs(x) / W2, 2.6))); extra.push(swatch(g, SW.chrome)); }
  if (d.spoiler) { const f = d.L - 0.13; extra.push(pill(d.W * 0.72, 0.03, 0.16, 0, curve(d.top, f) + d.spoiler * 0.5, zf(f), d.louvres ? SW.paint : SW.black, 0.15)); }
  fittings(d, extra, zf);
  if (d.bed) extra.push(box(d.W * 0.86, 0.03, d.bed[1] - d.bed[0], 0, curve(d.top, 5) - 0.012, zf((d.bed[0] + d.bed[1]) / 2), SW.rubber));

  // ---- cabin: seats, dash, door cards, wheel
  const floor = curve(d.bottom, midF) + 0.08, sx = c.hb * 0.46, seatF = Math.min(c.rf + 0.42 + (d.H > 1.6 ? 0.05 : 0), c.rr - 0.05), hip = Math.max(floor + (d.H < 1.26 ? 0.04 : 0.12), d.H - (d.H > 1.6 ? 1.06 : 0.99)), dashF = c.bf + 0.42;
  const seatAt = (x: number, f: number) => { cabin.push(pill(0.46, 0.16, 0.5, x, hip - 0.05, zf(f - 0.2), SW.seat)); cabin.push(pill(0.44, 0.62, 0.15, x, hip + 0.28, zf(f + 0.12), SW.seat, -0.3)); cabin.push(pill(0.24, 0.17, 0.09, x, hip + 0.66, zf(f + 0.24), SW.seat2, -0.2)); };
  seatAt(sx, seatF); seatAt(-sx, seatF);
  for (let row = 1; row < (d.seats > 5 ? 3 : d.seats > 2 ? 2 : 1); row++) { const f = seatF + row * 0.86; if (f < c.br - 0.15) { cabin.push(pill(c.hb * 1.65, 0.16, 0.5, 0, hip - 0.04, zf(f - 0.2), SW.seat)); cabin.push(pill(c.hb * 1.6, 0.5, 0.15, 0, hip + 0.2, zf(f + 0.1), SW.seat, -0.35)); } }
  const dashY = curve(d.top, dashF) - 0.02; cabin.push(pill(c.hb * 1.94, 0.22, 0.62, 0, dashY - 0.09, zf(dashF - 0.02), SW.dash)); cabin.push(box(c.hb * 1.9, 0.4, 0.2, 0, dashY - 0.32, zf(dashF - 0.02), SW.dash)); cabin.push(pill(0.4, 0.13, 0.24, sx, dashY + 0.035, zf(dashF + 0.17), SW.dash)); cabin.push(box(0.26, 0.42, 1.0, 0, hip - 0.12, zf(dashF + 0.65), SW.seat2)); cabin.push(box(0.2, 0.13, 0.02, 0, dashY - 0.09, zf(dashF + 0.29), SW.gauge, -0.2));
  for (const s of [1, -1]) cabin.push(box(0.05, dashY - floor - 0.05, c.br - c.bf - 0.9, s * (c.hb - 0.005), (dashY + floor) / 2 - 0.02, zf((c.bf + c.br) / 2 + 0.05), SW.seat2));
  cabin.push(box(c.hb * 1.96, 0.02, c.br - c.bf - 0.5, 0, floor, zf((c.bf + c.br) / 2), SW.under)); cabin.push(box(c.hb * 1.7, 0.03, Math.max(0.1, c.br - seatF - (d.seats > 2 ? 1.05 : 0.35)), 0, curve(d.top, c.br - 0.3) - 0.09, zf((c.br + seatF + (d.seats > 2 ? 1.05 : 0.35)) / 2 - 0.05), SW.seat2)); // parcel shelf
  const topG = mergeGeometries([bodyG, cabG, ...extra])!; const cabinG = mergeGeometries(cabin)!;
  return { body: topG, glass: cabG, cabin: cabinG, seat: [sx, hip, zf(seatF)], eye: [sx, Math.min(hip + 0.71, d.H - 0.15), zf(seatF - 0.02)], wheelAt: [sx, dashY - 0.075, zf(dashF + 0.36)], nBody: bodyG.attributes.position.count, nCab: cabG.attributes.position.count };
}

/** Bolt-on parts: wings, splitters, spare wheels, roof lights. */
function fittings(d: Design, out: THREE.BufferGeometry[], zf: (f: number) => number) {
  const W = d.W; if (d.wing) { const [h, ch] = d.wing, f = d.L - 0.2, y = curve(d.top, f) + h, hw = W * 0.46; const g = pill(hw * 2, 0.035, ch, 0, y, zf(f), SW.black, 0.12); out.push(g); for (const s of [1, -1]) { out.push(box(0.014, 0.11 + h * 0.25, ch * 1.15, s * hw, y - 0.02, zf(f), SW.paint)); out.push(box(0.022, h + 0.05, ch * 0.45, s * hw * 0.6, y - h / 2 - 0.02, zf(f - 0.02), SW.black, 0.16)); } }
  if (d.splitter) { const n = 13, hw = W * 0.45, g = new THREE.BoxGeometry(hw * 2, 0.018, 0.34, n, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const ax = Math.pow(Math.abs(p.getX(i)) / hw, 2.6); p.setZ(i, p.getZ(i) - d.bowF * ax * 0.9); } g.computeVertexNormals(); g.translate(0, curve(d.bottom, 0) + 0.012, zf(0.12)); out.push(swatch(g, SW.black)); }
  if (d.spare) { const r = d.R * 0.94, y = (curve(d.top, d.L) + 0.62) / 2 + 0.04, z = zf(d.L) - 0.13, t = new THREE.TorusGeometry(r - 0.1, 0.1, 12, 34); t.scale(1, 1, 1.25); t.translate(0, y, z); out.push(swatch(t, SW.rubber)); const c = new THREE.CylinderGeometry(r - 0.13, r - 0.13, 0.1, 28).rotateX(Math.PI / 2); c.translate(0, y, z - 0.03); out.push(swatch(c, d.id === 'baron' ? SW.chrome : SW.black)); }
  if (d.rails) for (const s of [1, -1]) out.push(box(0.035, 0.03, d.cab.rr - d.cab.rf - 0.35, s * (d.cab.hr - 0.09), d.H + 0.0, zf((d.cab.rf + d.cab.rr) / 2 + 0.1), SW.black));
  if (d.police) { const z = zf(-0.075), y = curve(d.bottom, 0) + 0.3; for (const s of [1, -1]) out.push(box(0.05, 0.46, 0.05, s * 0.3, y + 0.04, z, SW.black)); for (const k of [-0.1, 0.07, 0.24]) out.push(box(0.68, 0.045, 0.045, 0, y + k, z, SW.black)); for (const s of [1, -1]) out.push(box(0.045, 0.05, 0.16, s * 0.3, y - 0.05, z - 0.08, SW.black)); out.push(pill(0.12, 0.12, 0.13, d.cab.hb * 0.96, curve(d.top, d.cab.bf) + 0.16, zf(d.cab.bf + 0.12), SW.chrome)); }
  if (d.lightbar) { const y = d.H + 0.02, f = d.cab.rf + 0.14; out.push(box(d.cab.hr * 1.7, 0.075, 0.07, 0, y, zf(f), SW.black)); for (let i = 0; i < 8; i++) out.push(box(d.cab.hr * 0.18, 0.05, 0.01, (i - 3.5) * d.cab.hr * 0.205, y, zf(f) + 0.038, SW.white)); }
}

// ------------------------------------------------------------------ textures
export interface Atlas { map: THREE.CanvasTexture; mask: THREE.CanvasTexture; lamp: THREE.CanvasTexture; /** Patch of the flank with writing on it, which has to be turned round for the right-hand side. */ flip: THREE.Vector4 }
export function buildAtlas(d: Design, size: number): Atlas {
  const mk = (s: number, bg: string) => { const c = document.createElement('canvas'); c.width = c.height = s; const g = c.getContext('2d')!; g.fillStyle = bg; g.fillRect(0, 0, s, s); g.scale(s / M, s / M); return { c, g }; };
  const col = mk(size, '#fff'), msk = mk(size / 2, 'rgb(255,82,60)'), lmp = mk(size / 2, '#000'); type G = CanvasRenderingContext2D;
  type Path = (g: G) => void; const m = (paint: number, rough: number, metal: number) => `rgb(${paint * 255},${rough * 255},${metal * 255})`;
  const PAINT = m(1, 0.32, 0.24), BLACK = m(0, 0.55, 0), GLOSS = m(0, 0.12, 0.1), CHROME = m(0, 0.12, 1), RUB = m(0, 0.9, 0);
  const each = (fn: (g: G) => void) => { fn(col.g); fn(msk.g); fn(lmp.g); };
  const fill = (p: Path, c: string | CanvasGradient, k: string) => { col.g.fillStyle = c; msk.g.fillStyle = k; for (const g of [col.g, msk.g]) { g.beginPath(); p(g); g.fill(); } };
  const stroke = (p: Path, w: number, c: string, k?: string) => { for (const g of k ? [col.g, msk.g] : [col.g]) { g.strokeStyle = g === col.g ? c : k!; g.lineWidth = w; g.lineJoin = 'round'; g.lineCap = 'round'; g.beginPath(); p(g); g.stroke(); } };
  const glow = (p: Path, c: string) => { lmp.g.fillStyle = c; lmp.g.beginPath(); p(lmp.g); lmp.g.fill(); };
  const poly = (pts: Pt[], close = true): Path => (g) => { pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); };
  const cut = (p: Path, round = 0) => { const g = col.g; g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.beginPath(); p(g); g.fill(); if (round) { g.lineWidth = round; g.lineJoin = 'round'; g.beginPath(); p(g); g.stroke(); } g.globalCompositeOperation = 'source-over'; };
  const seam = (p: Path, w = 0.009) => { stroke(p, w * 2.4, 'rgba(0,0,0,.20)'); stroke(p, w, '#0b0b0b', RUB); };

  // ===== side view. local axes: x = f + .05, y = 2 - height
  each((g) => { g.save(); g.beginPath(); g.rect(0, 0, M, 2.01); g.clip(); g.translate(0.05, 2); g.scale(1, -1); });
  const c = d.cab, L = d.L, top = (f: number) => curve(d.top, f), bot = (f: number) => curve(d.bottom, f), wheels = [d.fo, d.fo + d.wb];
  { const g = col.g, gr = g.createLinearGradient(0, 0.15, 0, 0.6); gr.addColorStop(0, 'rgba(0,0,0,.30)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, L, 0.7); } // road grime and contact shade
  const sill: Pt[] = []; for (let f = 0; f <= L; f += 0.1) sill.push([f, bot(f) + (d.trim === 'black' ? 0.15 : 0.055)]); fill(poly([...sill, [L, 0], [0, 0]]), '#141414', BLACK);
  const body = (x: number) => top(x) - 0.3; const cr: Pt[] = []; for (let f = 0.55; f < L - 0.5; f += 0.12) cr.push([f, body(f) + (f / L) * 0.06]); stroke(poly(cr, false), 0.02, 'rgba(0,0,0,.13)'); stroke(poly(cr.map(([a, b]) => [a, b + 0.017]), false), 0.012, 'rgba(255,255,255,.35)');
  if (d.trim === 'chrome' && d.id !== 'pickup') { stroke(poly(cr.map(([a, b]) => [a, b - 0.09]), false), 0.022, '#c9c9c6', CHROME); }
  const flip = new THREE.Vector4(); if (d.police) { // black and white, with lettering on the front door
    const a = d.dlo.lines[0], b = d.dlo.lines[d.dlo.lines.length - 1], low: Pt[] = [], up: Pt[] = []; for (let f = a; f <= b + 0.01; f += (b - a) / 12) { low.push([f, bot(f) + 0.06]); up.unshift([f, top(f) + 0.05]); } fill(poly([...low, ...up]), '#eceae4', m(0, 0.3, 0.05));
    const f0 = a + 0.13, f1 = Math.min(d.dlo.lines[1], a + 1.3) - 0.1, y = top((f0 + f1) / 2) - 0.3, w = f1 - f0, g = col.g, mid = (f0 + f1) / 2; g.save(); g.translate(mid, y); g.scale(0.001, -0.001); g.textAlign = 'center'; g.fillStyle = '#10131a'; g.font = '800 150px Arial'; g.fillText('HIGHWAY', 0, 40, w * 960); g.font = '700 118px Arial'; g.fillText('PATROL', 0, 158, w * 760); g.beginPath(); for (let i = 0; i < 14; i++) { const q = i / 14 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 48 : 84; g.lineTo(Math.cos(q) * r, 268 + Math.sin(q) * r); } g.fillStyle = '#b98a24'; g.fill(); g.restore();
    flip.set(uvSide(f0, 0)[0], uvSide(0, y - 0.37)[1], uvSide(f1, 0)[0], uvSide(0, y + 0.13)[1]); if (flip.y > flip.w) { const t = flip.y; flip.y = flip.w; flip.w = t; } }
  // greenhouse outline helpers
  const roofY = (f: number) => { const F = sat((f - c.rf) / (c.rr - c.rf)); return d.H - c.arc * Math.pow(Math.abs(F * 2 - 0.9), 2.2) - c.crown; }, frontAt = (y: number) => { const b = top(c.bf); return c.bf + (c.rf - c.bf) * sat((y - b) / (d.H - b)); }, rearAt = (y: number) => { const b = top(c.br); return c.br + (c.rr - c.br) * sat((y - b) / (d.H - b)); };
  const lowY = (f: number) => top(f) + 0.035, x0 = d.dlo.front, tY = d.H - d.dlo.top - c.crown; const winA = frontAt(lowY(c.bf)) + x0 + 0.05, winB = Math.min(rearAt(lowY(c.br)) - d.dlo.rear, c.br - 0.1), topA = frontAt(tY) + x0, topB = rearAt(tY) - d.dlo.rearTop;
  const full: Pt[] = [[winA, lowY(winA)], [topA, tY - 0.01], [(topA + topB) / 2, roofY((topA + topB) / 2) - d.dlo.top], [topB, tY - 0.015], [winB, lowY(winB)]];
  fill((g) => { poly(full)(g); }, '#0d0d0e', GLOSS); stroke(poly(full), 0.05, d.trim === 'chrome' ? '#d2d2cf' : '#0d0d0e', d.trim === 'chrome' ? CHROME : BLACK); stroke(poly(full), 0.026, '#0d0d0e', BLACK);
  const edges = [-1, ...d.dlo.splits, 99]; for (let i = 0; i < edges.length - 1; i++) { const a = edges[i] + 0.045, b = edges[i + 1] - 0.045; const g = col.g; g.save(); g.beginPath(); g.rect(a, 0, b - a, 2); g.clip(); cut(poly(full)); g.restore(); }
  // doors, fuel flap, arches
  const dl = d.dlo.lines, low = (f: number) => bot(f) + 0.17; for (let i = 0; i < dl.length; i++) { const f = dl[i]; let bx = f, fy = low(f); for (const w of wheels) if (Math.abs(f - w) < d.R + 0.16 && i === dl.length - 1) { bx = w - d.R - 0.1; fy = d.R + 0.2; } const y1 = top(f) + 0.02; seam((g) => { g.moveTo(f, y1); if (bx !== f) { g.lineTo(f, d.R * 2 + 0.14); g.quadraticCurveTo(f - 0.03, d.R * 1.75, bx, fy); g.lineTo(bx - 0.04, low(bx)); } else g.lineTo(f - (i ? 0 : -0.03), fy); }); }
  seam(poly([[dl[0] + 0.03, low(dl[0])], [dl[dl.length - 1] - (dl.length > 2 ? 0.35 : 0), low(dl[dl.length - 1])]], false));
  if (d.bed) { seam(poly([[c.br + 0.06, top(4)], [c.br + 0.06, low(4)]], false), 0.02); }
  const fl = d.fo + d.wb + 0.12, fy = Math.min(top(fl) - 0.2, d.R * 2 + 0.24); seam((g) => g.roundRect(fl, fy - 0.07, 0.17, 0.15, 0.03), 0.006);
  for (const s of [0.36, L - 0.42]) { const y = s < 1 ? top(s) - 0.04 : top(s) - 0.04; seam(poly([[s, y], [s + (s < 1 ? 0.05 : -0.02), d.R + 0.35 < y ? Math.max(bot(s) + 0.2, 0.42) : y - 0.1]], false), 0.007); }
  for (const v of d.vents ?? []) { fill(poly(v), '#0a0a0a', BLACK); stroke(poly(v), 0.014, 'rgba(0,0,0,.45)'); }
  // lamps wrapping round the corners
  const wrap = (F: Face, rear: boolean) => { const P = F.lights; if (!P.length) return; const ys = P.map((p) => p[1]), a = Math.min(...ys), b = Math.max(...ys), len = rear ? 0.26 : 0.34; const q: Pt[] = rear ? [[L + 0.05, a], [L + 0.05, b], [L - len, b - 0.015], [L - len + 0.05, a + 0.02]] : [[-0.05, a], [-0.05, b], [len + 0.12, b], [len, a + 0.03]]; fill(poly(q), rear ? '#7a0a08' : '#c9ced1', GLOSS); stroke(poly(q), 0.012, '#0a0a0a', BLACK); glow(poly(q), rear ? '#a00000' : '#003000'); if (!rear) { const o: Pt[] = [[len - 0.1, a + 0.025], [len + 0.06, a + 0.05], [len + 0.08, b - 0.02], [len - 0.06, b - 0.02]]; fill(poly(o), '#c96a10', GLOSS); glow(poly(o), '#0000ff'); } };
  wrap(d.front, false); wrap(d.back, true); if (!d.back.lights.length || !d.front.lights.length) { fill((g) => g.roundRect(0.4, 0.55, 0.1, 0.04, 0.01), '#c96a10', GLOSS); glow((g) => g.roundRect(0.4, 0.55, 0.1, 0.04, 0.01), '#0000ff'); }
  if (d.front.bumper) { const [a, b] = d.front.bumper; const cc = d.trim === 'chrome'; fill((g) => { g.rect(-0.05, a, d.fo - d.R - 0.12, b - a); g.rect(d.fo + d.wb + d.R + 0.12, d.back.bumper?.[0] ?? a, 2, (d.back.bumper?.[1] ?? b) - (d.back.bumper?.[0] ?? a)); }, cc ? '#d0d0cd' : '#19191a', cc ? CHROME : BLACK); }
  for (const w of wheels) { const r = d.R + 0.062; const lip = (g: G) => { g.arc(w, d.R, r + 0.012, 0, 7); }; if (d.clad) stroke((g) => g.arc(w, d.R, r + 0.03, 0, 7), 0.07, '#161616', BLACK); else stroke(lip, 0.028, 'rgba(0,0,0,.35)'); cut((g) => { g.arc(w, d.R, r, 0, 7); g.rect(w - r, -0.1, 2 * r, d.R + 0.1); }); }
  each((g) => g.restore());

  // ===== top view: hood, roof, trunk
  each((g) => { g.save(); g.beginPath(); g.rect(0, ROW_TOP, M, 1.08); g.clip(); g.translate(0.05, ROW_TOP); });
  const hw = d.W / 2, hx = hw * 0.8; seam((g) => { g.moveTo(c.bf - 0.02, hx * 0.98); g.lineTo(0.42, hx * 0.9); g.quadraticCurveTo(0.25, hx * 0.85, 0.2, 0); }); seam(poly([[c.bf - 0.02, 0], [c.bf - 0.02, hx]], false), 0.012); fill((g) => g.rect(c.bf - 0.12, 0, 0.22, hx), '#101010', BLACK);
  for (const k of [0.3, 0.55]) { stroke(poly([[0.4, hw * k * 0.8], [c.bf - 0.15, hw * k]], false), 0.03, 'rgba(0,0,0,.07)'); stroke(poly([[0.4, hw * k * 0.8 + 0.02], [c.bf - 0.15, hw * k + 0.02]], false), 0.014, 'rgba(255,255,255,.3)'); }
  if (c.br < L - 0.3 && !d.bed) { seam(poly([[c.br + 0.05, 0], [c.br + 0.05, hx * 0.92], [L - 0.05, hx * 0.95]], false)); }
  if (d.id === 'muscle') fill((g) => { g.rect(L - 0.62, 0, 0.09, 2); g.rect(L - 0.5, 0, 0.2, 2); }, '#e8e6df', m(0, 0.3, 0)); // bumblebee stripe
  if (d.louvres) for (let i = 0; i < 7; i++) fill((g) => g.rect(c.br + 0.03 + i * 0.03, 0, 0.016, 0.42), '#0c0c0c', BLACK);
  if (d.two) { fill((g) => g.rect(c.bf - 0.02, 0, c.br - c.bf + 0.06, 2), d.two!, m(0, 0.3, 0.2)); fill(poly([[0.3, 0], [0.3, hx * 0.8], [c.bf - 0.02, hx * 0.93], [c.bf - 0.02, 0]]), d.two, m(0, 0.3, 0.2)); seam(poly([[0.3, hx * 0.8], [c.bf - 0.02, hx * 0.93]], false), 0.006); }
  if (d.police) fill((g) => g.rect(c.bf - 0.02, 0, c.br - c.bf + 0.04, 2), '#eceae4', m(0, 0.3, 0.05));
  if (d.scoop) for (const y of [0.24, 0.5]) fill((g) => g.roundRect(d.fo + 0.1, y, 0.34, 0.1, 0.03), '#0c0c0c', BLACK);
  if (d.rails) fill((g) => g.rect(c.rf + 0.2, c.hr - 0.13, c.rr - c.rf - 0.3, 0.035), '#1a1a1a', BLACK);
  each((g) => g.restore());

  // ===== front and rear
  for (const rear of [false, true]) {
    const redBar = rear && (!!d.louvres || d.id === 'hyper' || d.id === 'vulcan'), F = rear ? d.back : d.front, cx = rear ? 3.15 : 1.05; each((g) => { g.save(); g.beginPath(); g.rect(cx - 1.05, ROW_FACE, 2.1, 2.02); g.clip(); g.translate(cx, ROW_FACE + 2); g.scale(1, -1); });
    const both = (pts: Pt[], fn: (p: Path) => void) => { fn(poly(pts)); fn(poly(pts.map(([x, y]) => [-x, y]))); }, b0 = bot(rear ? L : 0);
    fill((g) => g.rect(-1.05, 0, 2.1, b0 + (d.trim === 'black' ? 0.14 : 0.07)), '#131313', BLACK);
    if (F.bumper) { const [a, b] = F.bumper, cc = d.trim === 'chrome'; fill((g) => g.rect(-1.05, a, 2.1, b - a), cc ? '#d4d4d1' : '#1a1a1b', cc ? CHROME : BLACK); stroke(poly([[-1, b + 0.004], [1, b + 0.004]], false), 0.012, '#0a0a0a', RUB); }
    if (F.grille && F.grilleStyle !== 'none') both(F.grille, (p) => { fill(p, '#0a0a0b', BLACK); const xs = F.grille!.map((q) => q[0]), ys = F.grille!.map((q) => q[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), xm = Math.max(...xs); each((g) => { g.save(); g.beginPath(); p(g); g.clip(); });
      const cc = F.grilleStyle === 'chrome' || d.id === 'pickup'; for (let i = 1; i < (F.grilleStyle === 'mesh' ? 4 : 7); i++) { const y = y0 + (y1 - y0) * i / (F.grilleStyle === 'mesh' ? 4 : 7); if (F.grilleStyle === 'bars' && d.id === 'coupe') { for (const s of [1, -1]) stroke(poly([[s * xm * i / 7, y0], [s * xm * i / 7, y1]], false), 0.01, '#3a3a3a', BLACK); } else stroke(poly([[-xm, y], [xm, y]], false), 0.011, cc ? '#b5b5b2' : '#303032', cc ? CHROME : BLACK); } each((g) => g.restore()); stroke(p, 0.018, cc ? '#cfcfcc' : '#101011', cc ? CHROME : BLACK); });
    if (F.intake) both(F.intake, (p) => { fill(p, '#080809', BLACK); stroke(p, 0.012, '#1b1b1c', BLACK); });
    if (F.bar) { fill((g) => g.rect(-0.8, F.bar![0], 1.6, F.bar![1] - F.bar![0]), redBar ? '#8a0b08' : '#c7c7c4', redBar ? GLOSS : CHROME); if (redBar) glow((g) => g.rect(-0.8, F.bar![0], 1.6, F.bar![1] - F.bar![0]), '#a00000'); }
    if (F.lights.length) both(F.lights, (p) => { fill(p, rear ? '#7a0a08' : '#aeb5ba', GLOSS); glow(p, rear ? '#a00000' : '#002600'); const xs = F.lights.map((q) => q[0]), ys = F.lights.map((q) => q[1]), xa = Math.min(...xs), xb = Math.max(...xs), ya = Math.min(...ys), yb = Math.max(...ys); each((g) => { g.save(); g.beginPath(); p(g); g.clip(); });
      for (const s of [1, -1]) { if (rear) { if (!redBar && d.id !== 'muscle') { const q = (g: G) => g.rect(s > 0 ? xa : -xa - (xb - xa) * 0.3, ya, (xb - xa) * 0.3, (yb - ya) * 0.42); fill(q, '#d9d9d6', GLOSS); const t = (g: G) => g.rect(s > 0 ? xa + (xb - xa) * 0.35 : -xb, ya, (xb - xa) * 0.65, (yb - ya) * 0.4); fill(t, '#a34a10', GLOSS); glow(t, '#0000ff'); } for (let i = 1; i < 5; i++) stroke(poly([[-1, ya + (yb - ya) * i / 5], [1, ya + (yb - ya) * i / 5]], false), 0.004, 'rgba(255,120,100,.22)'); }
        else { const r = Math.min(yb - ya, 0.2) * 0.42, px = s * (F.inner ? (F.inner[0][0] + F.inner[1][0]) / 2 : xa + (xb - xa) * 0.36), py = (ya + yb) / 2; fill((g) => g.arc(px, py, r * 1.25, 0, 7), '#1a1d20', GLOSS); fill((g) => g.arc(px, py, r, 0, 7), '#e9eef0', CHROME); fill((g) => g.arc(px, py, r * 0.4, 0, 7), '#5d666c', GLOSS); glow((g) => g.arc(px, py, r, 0, 7), '#00ff00'); const t = (g: G) => g.rect(s > 0 ? xb - 0.1 : -xb, ya, 0.1, yb - ya); fill(t, '#c67418', GLOSS); glow(t, '#0000ff'); } } each((g) => g.restore()); stroke(p, 0.012, '#0b0b0b', BLACK); });
    if (F.round) { const [x, y, r] = F.round; for (const s of [1, -1]) for (const k of d.id === 'muscle' ? [0, -0.15] : [0]) { const px = s * (x + k); fill((g) => g.arc(px, y, r, 0, 7), '#0c0c0c', BLACK); if (rear) { fill((g) => g.arc(px, y, r * 0.92, 0, 7), '#8a0d0a', GLOSS); fill((g) => g.arc(px, y, r * 0.45, 0, 7), '#4d0706', GLOSS); glow((g) => g.arc(px, y, r * 0.9, 0, 7), '#a00000'); stroke((g) => g.arc(px, y, r, 0, 7), 0.01, '#0b0b0b', BLACK); continue; } fill((g) => g.arc(px, y, r * 0.92, 0, 7), '#c3cacf', GLOSS); fill((g) => g.arc(px, y, r * 0.55, 0, 7), '#eef2f3', CHROME); fill((g) => g.arc(px, y, r * 0.25, 0, 7), '#68727a', GLOSS); glow((g) => g.arc(px, y, r * 0.8, 0, 7), '#00ff00'); stroke((g) => g.arc(px, y, r, 0, 7), 0.01, '#8d8d8a', CHROME); } }
    if (rear && c.br > L - 0.35) { const y0 = b0 + 0.42; seam((g) => { g.moveTo(-hw * 0.78, top(L) + 0.4); g.lineTo(-hw * 0.8, y0); g.lineTo(hw * 0.8, y0); g.lineTo(hw * 0.78, top(L) + 0.4); }); } else if (rear && !d.bed) seam((g) => { const y0 = Math.min(...(F.lights.length ? F.lights : [[0, 0.7] as Pt]).map((q) => q[1])) - 0.06; g.moveTo(-hw * 0.76, top(L)); g.lineTo(-hw * 0.7, y0); g.lineTo(hw * 0.7, y0); g.lineTo(hw * 0.76, top(L)); }); else if (d.bed && rear) { seam((g) => g.rect(-0.79, 0.8, 1.58, 0.5)); fill((g) => g.roundRect(-0.1, 1.12, 0.2, 0.06, 0.02), '#111', BLACK); }
    // plate
    fill((g) => g.roundRect(-0.155, F.plate - 0.055, 0.31, 0.15, 0.012), '#e4dcc0', m(0, 0.5, 0)); { const g = col.g; g.save(); g.translate(0, F.plate - 0.01); g.scale(0.002 * (rear ? -1 : 1), -0.002); g.fillStyle = '#7b3b1a'; g.font = '700 40px Arial'; g.textAlign = 'center'; let h = 0; for (const ch of d.id) h = h * 31 + ch.charCodeAt(0) | 0; g.fillText(`${Math.abs(h) % 900 + 100} ${d.id.slice(0, 3).toUpperCase()}`, 0, 8); g.restore(); }
    // screens
    const f0 = rear ? c.br : c.bf, y0 = top(f0) + 0.03, y1 = d.H - 0.075 - c.crown * 0.5, tp = rear ? 1 - c.taper : 0.97, wb = c.hb * tp - 0.075, wt = c.hr * tp - 0.06, scr: Pt[] = [[-wb, y0], [-wt, y1 - 0.02], [0, y1], [wt, y1 - 0.02], [wb, y0], [0, y0 - 0.02]];
    fill(poly(scr), '#0c0c0d', GLOSS); stroke(poly(scr), 0.055, '#0c0c0d', GLOSS); cut(poly(scr)); if (rear && c.br > L - 0.4) { fill((g) => g.rect(-0.22, d.H - 0.07, 0.44, 0.02), '#7a0a08', GLOSS); glow((g) => g.rect(-0.22, d.H - 0.07, 0.44, 0.02), '#ff0000'); }
    each((g) => g.restore());
  }
  // ===== swatches
  const sw: [string, string][] = [['#fff', PAINT], ['#151516', BLACK], ['#d2d2d0', CHROME], ['#101010', RUB], [d.id === 'muscle' ? '#1a1310' : d.id === 'pickup' || d.id === 'cruiser' ? '#6d6152' : '#2c2b2b', m(0, 0.8, 0)], ['#1c1c1d', m(0, 0.85, 0)], ['#070707', RUB], ['#242424', m(0, 0.8, 0)], ['#eee', RUB], ['#0c2a33', GLOSS], ['#a01010', GLOSS], ['#dfe6ea', m(0, 0.03, 1)]];
  sw.forEach(([a, b], i) => fill((g) => g.rect(i * 0.5, ROW_SW, 0.5, 0.5), a, b));
  const tex = (c: HTMLCanvasElement, srgb: boolean) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.onUpdate = () => { c.width = c.height = 1; t.onUpdate = null; }; return t; };
  return { map: tex(col.c, true), mask: tex(msk.c, false), lamp: tex(lmp.c, false), flip };
}

export interface CarMats { body: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial; glass: THREE.MeshStandardMaterial; cabin: THREE.MeshStandardMaterial; paint: THREE.Color; lamps: THREE.Vector3 }
export function carMaterials(a: Atlas, env: THREE.Texture | null, fancy: boolean, tint: number): CarMats {
  const paint = new THREE.Color('#999'), lamps = new THREE.Vector3(0.25, 0, 0);
  const o = { map: a.map, envMap: env, envMapIntensity: 0.5, side: THREE.DoubleSide }; const body = fancy ? new THREE.MeshPhysicalMaterial({ ...o, clearcoat: 1, clearcoatRoughness: 0.04 }) : new THREE.MeshStandardMaterial(o);
  body.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uMask: { value: a.mask }, uLamp: { value: a.lamp }, uPaint: { value: paint }, uL: { value: lamps }, uFlip: { value: a.flip } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDmg; varying float vSx, vD; varying vec3 vPo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSx = position.x; vD = aDmg; vPo = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vSx, vD; varying vec3 vPo; float hN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); float r = 0.; for (int k = 0; k < 8; k++) { vec3 o = vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1)), w = mix(1. - f, f, o); r += w.x * w.y * w.z * fract(sin(dot(i + o, vec3(12.99, 78.23, 37.72))) * 43758.5); } return r; } uniform sampler2D uMask, uLamp; uniform vec3 uPaint, uL; uniform vec4 uFlip; vec3 mk;')
      .replace('#include <map_fragment>', 'vec2 uw = vMapUv; if (uFlip.z > 0. && vSx < 0. && uw.x > uFlip.x && uw.x < uFlip.z && uw.y > uFlip.y && uw.y < uFlip.w) uw.x = uFlip.x + uFlip.z - uw.x; vec4 tx = texture2D(map, uw); if (tx.a < 0.5) discard; mk = texture2D(uMask, uw).rgb; diffuseColor.rgb = tx.rgb * mix(vec3(1.), uPaint, min(1., mk.r * 3.)); if (!gl_FrontFacing) { diffuseColor.rgb = vec3(.09,.085,.08); mk = vec3(0., .95, 0.); } else if (vD > .015) { float s = smoothstep(.02, .22, vD), n1 = hN(vPo * vec3(9., 34., 9.)), n2 = hN(vPo * 55.), sc = smoothstep(1.02 - s * .5, 1.12 - s * .36, n1 * .66 + n2 * .46); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17,.165,.16) * (.6 + .7 * n2), sc * .7) * (1. - .3 * s * hN(vPo * 7.)); mk = mix(mk, vec3(0., .62, .55), sc * .9); }')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mk.g;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mk.b;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (vD > .03) { vec3 fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); normal = normalize(mix(normal, fn * sign(dot(fn, normal)), .8 * smoothstep(.03, .11, vD))); nonPerturbedNormal = normal; }')
      .replace('#include <emissivemap_fragment>', 'vec3 lp = texture2D(uLamp, vMapUv).rgb; lp *= 1. - smoothstep(.03, .07, vD); totalEmissiveRadiance += vec3(1.,.05,.03)*lp.r*uL.x + vec3(1.,.95,.85)*lp.g*uL.y + vec3(1.,.4,.03)*lp.b*(uL.z > 50. ? 1.6 : max(0., uL.z*sign(vSx)));')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n material.clearcoat *= mk.r;\n#endif'); };
  body.customProgramCacheKey = () => 'car' + fancy;
  const glass = new THREE.MeshStandardMaterial({ map: a.map, color: 0x0b1012, roughness: 0.04, metalness: 0, envMap: env, envMapIntensity: 1.1, transparent: true, opacity: tint, depthWrite: false });
  glass.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDmg; varying float vD; varying vec3 vPo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvD = aDmg; vPo = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying float vD; varying vec3 vPo; float ck;
      vec2 h2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5); }
      float web(vec2 p) { vec2 i = floor(p), f = fract(p); float a = 9., b = 9.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(float(x), float(y)), r = g + h2(i + g) - f; float d = dot(r, r); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return sqrt(b) - sqrt(a); }`).replace('#include <map_fragment>', `if (texture2D(map, vMapUv).a > 0.5) discard;
      ck = 0.; if (vD > .012) { vec2 q = vPo.xz * 1.0 + vPo.yy * vec2(.6, .9); float hole = h2(floor(q * 16.)).x; if (vD > .075 + .06 * hole) discard; float s = smoothstep(.012, .05, vD); ck = s * max(1. - smoothstep(.0, .055, web(q * 11.)), (1. - smoothstep(.0, .09, web(q * 34.))) * s * .8); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.75, .8, .8), ck); }`).replace('#include <opaque_fragment>', 'float fz = pow(1. - abs(dot(normalize(vViewPosition), normal)), 4.); diffuseColor.a = clamp(diffuseColor.a + fz * .55 + dot(reflectedLight.directSpecular, vec3(.33)) + ck * .6, 0., 1.);\n#include <opaque_fragment>'); }; glass.customProgramCacheKey = () => 'carglass';
  glass.name = 'glass'; const cabin = new THREE.MeshStandardMaterial({ map: a.map, roughness: 0.85, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.3 });
  return { body, glass, cabin, paint, lamps };
}
