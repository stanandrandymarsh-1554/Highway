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

/** Desert relief away from the road: washes and dunes, rising to buttes far out. */
export function relief(x: number, z: number, ad: number) {
  const k = smooth(OUTER + 3, 130, ad); if (k <= 0) return 0;
  let h = (noise(x / 38, z / 38) - 0.5) * 1.5 * k + (noise(x / 140 + 9, z / 140) - 0.5) * 9 * k;
  const far = smooth(260, 1500, ad);
  if (far > 0) {
    const m = noise(x / 900 + 31, z / 900 + 7) * 0.7 + noise(x / 330, z / 330 + 3) * 0.3;
    h += far * (smooth(0.52, 0.66, m) * 95 + m * 46 + smooth(0.5, 0.56, m) * noise(x / 90, z / 90) * 24);
  }
  return h;
}

export function height(x: number, z: number) {
  const sl = slopeX(z), d = (x - centerX(z)) / Math.sqrt(1 + sl * sl), ad = Math.abs(d);
  const bank = Math.max(-0.045, Math.min(0.045, curvature(z) * 60)); // superelevation
  const flat = Math.min(ad, 34), carry = 1 - smooth(34, 160, ad);
  let h = centerY(z) - bank * Math.sign(d) * flat * carry;
  if (ad < INNER) { const t = 1 - ad / INNER; h -= 0.75 * t * t * (3 - 2 * t); }         // median ditch
  else if (ad < OUTER) h -= (ad - INNER) * 0.015;                                       // drainage crossfall
  else h -= (OUTER - INNER) * 0.015 + 0.65 * smooth(OUTER + 0.6, OUTER + 7, ad) * (1 - 0.6 * smooth(20, 60, ad - OUTER)); // embankment
  return h + relief(x, z, ad);
}

export const roadGround: Ground = {
  sample(x: number, z: number, o: GroundSample) {
    const e = 0.25, h = height(x, z), hx = (height(x + e, z) - h) / e, hz = (height(x, z + e) - h) / e, il = 1 / Math.sqrt(1 + hx * hx + hz * hz);
    o.h = h; o.nx = -hx * il; o.ny = il; o.nz = -hz * il;
    const sl = slopeX(z), ad = Math.abs((x - centerX(z)) / Math.sqrt(1 + sl * sl));
    if (ad > INNER && ad < OUTER) {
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
