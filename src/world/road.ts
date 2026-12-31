import type { Ground, GroundSample } from '../physics/vehicle.ts';

// The infinite highway as pure functions of z, so any point can be evaluated without stored state.
// Lateral offset d is measured square to the centreline, + to the left of travel.

export const LANE_W = 3.7, INNER = 7, IN_SHOULDER = 1.2, OUT_SHOULDER = 3, LANE_N = 3;
export const LANE0 = INNER + IN_SHOULDER, LANE_END = LANE0 + LANE_W * LANE_N, OUTER = LANE_END + OUT_SHOULDER;
/** Lane centres for the player's direction, fast lane first. */
export const LANES = [0, 1, 2].map((i) => -(LANE0 + LANE_W * (i + 0.5)));

const XS = [[820, 2600, 0.4], [210, 1130, 1.3], [46, 470, 4.1]], YS = [[13, 760, 0.2], [4.6, 270, 2.0], [0.8, 97, 1.1]];
const X0 = XS.reduce((s, [a, , p]) => s + a * Math.sin(p), 0);
export function centerX(z: number) { let r = -X0; for (const [a, l, p] of XS) r += a * Math.sin(z / l + p); return r; }
export function slopeX(z: number) { let r = 0; for (const [a, l, p] of XS) r += a / l * Math.cos(z / l + p); return r; }
export function headingAt(z: number) { return Math.atan(slopeX(z)); }
export function curvature(z: number) { let r = 0; for (const [a, l, p] of XS) r -= a / (l * l) * Math.sin(z / l + p); const s = slopeX(z); return r / Math.pow(1 + s * s, 1.5); }
export function centerY(z: number) { let r = 0; for (const [a, l, p] of YS) r += a * Math.sin(z / l + p); return r; }

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function hash(ix: number, iz: number) { let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
export function noise(x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// ---- roadside stops: a paved lot on the right with ramps in and out, every mile or so. Between some of them, car buyers, on either side.
/** side: -1 on the right of the player's carriageway, 1 across the median. */
export interface Stop { k: number; z: number; gas: boolean; side: 1 | -1; shop?: boolean }
export const LOT = { depth: 45, half: 58, ramp: 42 };
const memo = new Map<number, Stop>(), memoS = new Map<number, Stop | null>();
export function stopAt(k: number): Stop { let s = memo.get(k); if (!s) memo.set(k, s = { k, side: -1, z: 720 + k * 1750 + (k ? (hash(k, 77) - 0.5) * 600 : 0), gas: k === 0 || hash(k, 5) < 0.62 }); return s; }
/** The car buyer between stops k and k + 1, if there is one. The first is always there, on the right. */
export function shopAt(k: number): Stop | null { let s = memoS.get(k); if (s === undefined) memoS.set(k, s = k === 0 || hash(k, 9) < 0.62 ? { k, gas: false, shop: true, side: k === 0 || hash(k, 13) < 0.58 ? -1 : 1, z: (stopAt(k).z + stopAt(k + 1).z) / 2 } : null); return s; }
export function nearestStop(z: number): Stop { const k = Math.round((z - 720) / 1750), a = stopAt(k); for (const j of [k - 1, k + 1]) { const b = stopAt(j); if (Math.abs(b.z - z) < Math.abs(a.z - z)) return b; } return a; }
/** Whatever paved lot is closest, stop or shop. */
export function nearestLot(z: number): Stop { const a = nearestStop(z), b = shopAt(z < a.z ? a.k - 1 : a.k); return b && Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a; }
// ---- places where a patrol car may be sitting, every mile and a half or so. Whether one is there is up to the police.
const CHUNK = 256;
/** d, yaw: where the middle of the car goes and which way it faces, against the road's heading. */
export interface Trap { k: number; z: number; d: number; yaw: number; median: boolean }
const memoT = new Map<number, Trap>();
export function trapAt(k: number): Trap {
  let t = memoT.get(k); if (t) return t; let z = 2900 + k * 2600 + (hash(k, 21) - 0.5) * 1100; const L = nearestLot(z); if (Math.abs(z - L.z) < 260) z = L.z + (z < L.z ? -260 : 260);
  const signs = (q: number) => { const c = Math.floor(q / CHUNK), m = ((c % 9) + 9) % 9; return m % 3 === 2 && Math.abs(q - c * CHUNK - 100) < 14 || [0, 1].some((j) => Math.abs(stopAt(Math.round((q - 720) / 1750) + j).z - 420 - q) < 14); }; for (let i = 0; i < 6 && signs(z); i++) z += 30;
  const median = hash(k, 22) < 0.4; memoT.set(k, t = { k, z, median, d: median ? 0 : -(OUTER + 2.7), yaw: median ? -1.05 : 0.2 }); return t; }
export function nearestTrap(z: number): Trap { const k = Math.round((z - 2900) / 2600); return [trapAt(k - 1), trapAt(k), trapAt(k + 1)].reduce((a, b) => (Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a)); }
/** How far the paving reaches past the shoulder, dz metres from the middle of a stop. */
export function lotEdge(dz: number) { const a = Math.abs(dz); return a < LOT.half ? LOT.depth : LOT.depth * (1 - smooth(0, 1, (a - LOT.half) / LOT.ramp)); }
function lotBlend(d: number, ad: number, z: number) { if (ad < OUTER || ad > OUTER + LOT.depth + 34) return 0; const L = nearestLot(z); if (d * L.side < 0) return 0; const dz = Math.abs(z - L.z); if (dz > LOT.half + LOT.ramp + 50) return 0; return (1 - smooth(LOT.half + LOT.ramp, LOT.half + LOT.ramp + 50, dz)) * (1 - smooth(LOT.depth + 14, LOT.depth + 34, ad - OUTER)); }

const ridged = (x: number, z: number) => 1 - Math.abs(2 * noise(x, z) - 1);
/** Desert relief away from the road: washes and dunes, then eroded, terraced hills whose flanks are cut by gullies. */
export function relief(x: number, z: number, ad: number) {
  const k = smooth(OUTER + 3, 130, ad); if (k <= 0) return 0;
  let h = (noise(x / 38, z / 38) - 0.5) * 1.7 * k + (noise(x / 140 + 9, z / 140) - 0.5) * 9 * k + (noise(x / 13, z / 13) - 0.5) * 0.45 * k;
  const far = smooth(105, 620, ad); if (far <= 0) return h;
  const wx = x + (noise(x / 210 + 5, z / 210) - 0.5) * 130, wz = z + (noise(x / 210, z / 210 + 11) - 0.5) * 130;
  const m = noise(wx / 900 + 31, wz / 900 + 7) * 0.6 + noise(wx / 330, wz / 330 + 3) * 0.4, up = smooth(0.40, 0.76, m); if (up <= 0) return h;
  const r = ridged(wx / 210, wz / 210) * 0.5 + ridged(wx / 88 + 4, wz / 88) * 0.32 + ridged(wx / 37, wz / 37 + 8) * 0.18;
  const top = up * 175 * (0.42 + 0.8 * r) * far, T = 24, t = top / T + (noise(x / 60, z / 60 + 40) - 0.5) * 0.5 * Math.min(1, top / T), i = Math.floor(t), f = t - i;
  const step = f < 0.66 ? f / 0.66 * 0.42 : 0.42 + 0.58 * smooth(0.66, 0.94, f); // talus slope, then a band of cliff
  h += Math.max(0, top * 0.3 + (i + step) * T * 0.7) + (noise(x / 17, z / 17 + 5) - 0.5) * 3.2 * Math.min(1, top / 20); return h;
}

export function height(x: number, z: number) {
  const sl = slopeX(z), d = (x - centerX(z)) / Math.sqrt(1 + sl * sl), ad = Math.abs(d);
  const bank = Math.max(-0.045, Math.min(0.045, curvature(z) * 60)); // superelevation
  const flat = Math.min(ad, 34), carry = 1 - smooth(34, 160, ad);
  let h = centerY(z) - bank * Math.sign(d) * flat * carry;
  if (ad < INNER) { const t = 1 - ad / INNER; h -= 0.75 * t * t * (3 - 2 * t); }         // median ditch
  else if (ad < OUTER) h -= (ad - INNER) * 0.015;                                       // drainage crossfall
  else h -= (OUTER - INNER) * 0.015 + 0.65 * smooth(OUTER + 0.6, OUTER + 7, ad) * (1 - 0.6 * smooth(20, 60, ad - OUTER)); // embankment
  const lot = lotBlend(d, ad, z); if (lot > 0) { const s = nearestLot(z), e = ad - OUTER, dz = Math.abs(z - s.z - (s.gas ? 28.8 : 0)), lvl = smooth(16, 38.5, e) * (1 - smooth(17, 40, dz)), bz = bank * (1 - lvl) + Math.max(-0.045, Math.min(0.045, curvature(s.z + (s.gas ? 28.8 : 0)) * 60)) * lvl; // the building stands on level ground
    const f = centerY(z) * (1 - lvl) + centerY(s.z + (s.gas ? 28.8 : 0)) * lvl - bz * Math.sign(d) * 34 - (OUTER - INNER) * 0.015 - Math.min(e, 38.5) * 0.006 + (bank * Math.sign(d)) * (34 - flat); return (h + relief(x, z, ad) * (lot < 1 ? 1 : 0)) * (1 - lot) + f * lot; }
  return h + relief(x, z, ad);
}

export const roadGround: Ground = {
  sample(x: number, z: number, o: GroundSample) {
    const e = 0.25, h = height(x, z), hx = (height(x + e, z) - h) / e, hz = (height(x, z + e) - h) / e, il = 1 / Math.sqrt(1 + hx * hx + hz * hz);
    o.h = h; o.nx = -hx * il; o.ny = il; o.nz = -hz * il;
    const sl = slopeX(z), ad = Math.abs((x - centerX(z)) / Math.sqrt(1 + sl * sl));
    let L: Stop; if (ad >= OUTER && ad < OUTER + LOT.depth && (L = nearestLot(z), (x - centerX(z)) * L.side > 0) && ad - OUTER < lotEdge(z - L.z)) { o.kind = 0; o.mu = 0.97; o.loose = 0; o.drag = 0; o.rough = 1.4; }
    else if (ad > INNER && ad < OUTER) {
      const shoulder = ad < LANE0 || ad > LANE_END, rumble = ad > LANE_END + 0.25 && ad < LANE_END + 0.65 || ad < LANE0 - 0.25 && ad > LANE0 - 0.65;
      o.kind = rumble ? 1 : 0; o.mu = shoulder ? 0.96 : 1; o.loose = 0; o.drag = 0; o.rough = shoulder ? 1.6 : 1;
    } else { // gravel verge, then sand
      const t = smooth(0, 5, ad >= OUTER ? ad - OUTER : INNER - ad);
      o.kind = 2; o.mu = 0.68 - 0.1 * t; o.loose = 0.5 + 0.4 * t; o.drag = 0.035 + 0.045 * t; o.rough = 6 + 5 * t;
    }
  },
  micro(x: number, z: number, r: number) {
    // broadband surface roughness; lateral term decorrelates left and right wheels
    const a = 0.00125 * Math.sin(z * 0.61 + x * 0.35) + 0.0009 * Math.sin(z * 1.37 + x * 1.1) + 0.00045 * Math.sin(z * 3.9 - x * 2.3) + 0.0002 * Math.sin(z * 9.7 + x * 4.1);
    return a * r;
  },
};
/** Raised rumble strip at the edges of the road, applied by the game when kind === 1. */
export const RUMBLE_HZ_PER_MPS = 1 / 0.3;
