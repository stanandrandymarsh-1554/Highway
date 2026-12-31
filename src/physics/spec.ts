// Vehicle parameters (SI units). The baseline is a mid-engine naturally aspirated V8 sports car,
// calibrated against published road-test figures for that class (see tests/physics.test.ts).

export interface TireSpec {
  mu: number;          // peak longitudinal friction coefficient at reference load
  latRatio: number;    // lateral / longitudinal peak grip
  loadSens: number;    // fractional loss of mu per +100% load
  slipPeakX: number;   // longitudinal slip ratio at peak grip
  slipPeakY: number;   // tan(slip angle) at peak grip
  relaxX: number;      // relaxation length, m
  relaxY: number;
  crr: number;         // rolling resistance coefficient
  optTemp: number;     // deg C for best grip
}

export interface CarSpec {
  mass: number; inertia: [number, number, number]; // pitch(x), yaw(y), roll(z)
  cgHeight: number; cgToFront: number; cgToRear: number; halfTrackF: number; halfTrackR: number;
  wheelRadius: number; unsprungF: number; unsprungR: number; wheelInertiaF: number; wheelInertiaR: number;
  springF: number; springR: number; damperF: number; damperR: number; arbF: number; arbR: number;
  rollCenterF: number; rollCenterR: number; antiDive: number; antiSquat: number;
  bumpTravel: number; droopTravel: number; rideDrop: number;
  camberF: number; camberR: number;
  tireK: number; tireC: number; loadRefF: number; loadRefR: number; tireF: TireSpec; tireR: TireSpec;
  torqueCurve: [number, number][]; idleRpm: number; redline: number; engineInertia: number; boost: number;
  gears: number[]; reverse: number; finalDrive: number; efficiency: number; shiftTime: number; clutchTorque: number;
  driveFront: number;  // share of torque to front axle: 0 RWD, 1 FWD
  diffPreload: number; diffLock: number; centerLock: number;
  brakeTorque: number; brakeBias: number;
  steerLock: number; steerRatio: number; steerRate: number; ackermann: number;
  cdA: number; clAF: number; clAR: number; // clA positive = downforce
  body: { front: number; rear: number; width: number; height: number; clear: number }; // extents from the axles, for panel contact
  cylinders: number; governor: number; // m/s, 0 = none
}

const sportTire = (mu: number, latRatio: number): TireSpec => ({
  mu, latRatio, loadSens: 0.11, slipPeakX: 0.1, slipPeakY: 0.135, relaxX: 0.18, relaxY: 0.42, crr: 0.0125, optTemp: 80,
});

export const BASE: CarSpec = {
  mass: 1735, inertia: [2050, 2300, 620],
  cgHeight: 0.46, cgToFront: 1.68, cgToRear: 1.12, halfTrackF: 0.858, halfTrackR: 0.864,
  wheelRadius: 0.384, unsprungF: 44, unsprungR: 50, wheelInertiaF: 1.5, wheelInertiaR: 2.0,
  springF: 34000, springR: 56000, damperF: 2500, damperR: 3900, arbF: 30000, arbR: 11000,
  rollCenterF: 0.05, rollCenterR: 0.09, antiDive: 0.07, antiSquat: 0.1,
  bumpTravel: 0.07, droopTravel: 0.085, rideDrop: 0,
  camberF: -1.2, camberR: -1.4,
  tireK: 275000, tireC: 450, loadRefF: 3900, loadRefR: 5200, tireF: sportTire(1.18, 0.9), tireR: sportTire(1.37, 0.835),
  torqueCurve: [[0, 250], [800, 400], [1500, 470], [2000, 500], [3000, 545], [4000, 595], [5000, 628], [5500, 624], [6000, 592], [6450, 541], [6700, 500], [7500, 330]],
  idleRpm: 750, redline: 6600, engineInertia: 0.17, boost: 0,
  gears: [2.91, 1.76, 1.22, 0.88, 0.65, 0.51, 0.4], reverse: 2.63, finalDrive: 5.75, efficiency: 0.89, shiftTime: 0.06, clutchTorque: 1150,
  driveFront: 0, diffPreload: 60, diffLock: 0.3, centerLock: 0,
  brakeTorque: 12500, brakeBias: 0.62,
  steerLock: 0.6, steerRatio: 15.7, steerRate: 1.05, ackermann: 0.6,
  cdA: 0.7, clAF: 0.16, clAR: 0.24, body: { front: 0.9, rear: 0.67, width: 1.95, height: 1.14, clear: 0.12 }, cylinders: 8, governor: 0,
};

// ---------------------------------------------------------------- the rest of the fleet
interface Kind { kg: number; wf: number; cg: number; wb: number; track: number; R: number; fo: number; L: number; W: number; H: number; clear: number;
  curve: [number, number][]; red: number; gears: number[]; final: number; drive: number; mu: number; lat?: number; hz: [number, number]; zeta?: number; arb: [number, number]; cdA: number; lock?: number; shift?: number; peakY?: number; cyl: number; gov?: number; eff?: number }
function make(k: Kind): CarSpec {
  const m = k.kg + 80, a = k.wb * (1 - k.wf), b = k.wb * k.wf, uF = 24 + k.kg * 0.012, uR = 22 + k.kg * 0.013, sF = m * k.wf / 2 - uF, sR = m * (1 - k.wf) / 2 - uR, kF = sF * (2 * Math.PI * k.hz[0]) ** 2, kR = sR * (2 * Math.PI * k.hz[1]) ** 2, z = k.zeta ?? 0.34, tq = Math.max(...k.curve.map((c) => c[1]));
  const t = { ...sportTire(k.mu, k.lat ?? 0.9), slipPeakY: k.peakY ?? 0.13, slipPeakX: 0.11, crr: 0.012 }, ht = k.track / 2;
  return { mass: m, inertia: [m * a * b * 0.98, m * a * b * 1.06, m * 0.52 * ht * ht], cgHeight: k.cg, cgToFront: a, cgToRear: b, halfTrackF: ht, halfTrackR: ht, wheelRadius: k.R, unsprungF: uF, unsprungR: uR, wheelInertiaF: 0.5 * 20 * k.R * k.R * (k.R / 0.3), wheelInertiaR: 0.55 * 20 * k.R * k.R * (k.R / 0.3),
    springF: kF, springR: kR, damperF: 2 * z * Math.sqrt(kF * sF), damperR: 2 * z * Math.sqrt(kR * sR), arbF: k.arb[0] * 1000, arbR: k.arb[1] * 1000, rollCenterF: 0.06, rollCenterR: 0.11, antiDive: 0.06, antiSquat: 0.08, bumpTravel: 0.085, droopTravel: 0.1, rideDrop: 0, camberF: -0.6, camberR: -0.9,
    tireK: 150000 + m * 55, tireC: 420, loadRefF: m * k.wf * 9.81 / 2, loadRefR: m * (1 - k.wf) * 9.81 / 2, tireF: { ...t }, tireR: { ...t }, torqueCurve: k.curve, idleRpm: 750, redline: k.red, engineInertia: 0.06 + tq * 0.00026, boost: 0, gears: k.gears, reverse: k.gears[0] * 0.95, finalDrive: k.final, efficiency: k.eff ?? 0.88, shiftTime: k.shift ?? 0.2, clutchTorque: tq * 2,
    driveFront: k.drive, diffPreload: 20, diffLock: k.lock ?? 0.06, centerLock: k.drive > 0 && k.drive < 1 ? 700 : 0, brakeTorque: 1.38 * k.mu * m * 9.81 * k.R, brakeBias: Math.min(0.8, k.wf + 0.92 * k.cg / k.wb), steerLock: 0.62, steerRatio: 16, steerRate: 1.3, ackermann: 0.6, cdA: k.cdA, clAF: -0.03, clAR: -0.05,
    body: { front: k.fo, rear: k.L - k.fo - k.wb, width: k.W, height: k.H, clear: k.clear }, cylinders: k.cyl, governor: (k.gov ?? 0) / 2.237 };
}
/** Curb weight, output and ratios follow the real car each design refers to (see src/cars/designs.ts). */
export const CARS: Record<string, CarSpec> = {
  hatch: make({ kg: 1040, wf: 0.61, cg: 0.5, wb: 2.57, track: 1.47, R: 0.29, fo: 0.8, L: 4.07, W: 1.7, H: 1.35, clear: 0.2, curve: [[0, 60], [1000, 88], [2000, 110], [3000, 122], [4000, 130], [5000, 133], [5900, 123], [6500, 108], [7200, 80]], red: 6700, gears: [3.25, 1.9, 1.25, 0.91, 0.7], final: 4.25, drive: 1, mu: 0.98, hz: [1.35, 1.5], arb: [9, 7], cdA: 0.62, cyl: 4 }),
  sedan: make({ kg: 1470, wf: 0.6, cg: 0.54, wb: 2.775, track: 1.58, R: 0.33, fo: 0.95, L: 4.83, W: 1.82, H: 1.46, clear: 0.2, curve: [[0, 110], [1000, 165], [2000, 205], [3000, 222], [4100, 231], [5000, 224], [6000, 211], [6500, 185], [7000, 140]], red: 6400, gears: [3.3, 1.9, 1.42, 1, 0.71, 0.61], final: 3.63, drive: 1, mu: 1.0, hz: [1.25, 1.4], arb: [16, 11], cdA: 0.64, cyl: 4 }),
  cruiser: make({ kg: 1870, wf: 0.55, cg: 0.55, wb: 2.91, track: 1.62, R: 0.345, fo: 1.06, L: 5.38, W: 1.96, H: 1.49, clear: 0.22, curve: [[0, 220], [1000, 300], [2000, 350], [3000, 378], [4100, 389], [4900, 347], [5400, 300], [6000, 220]], red: 5400, gears: [2.84, 1.55, 1, 0.7], final: 3.27, drive: 0, mu: 0.98, hz: [1.15, 1.3], arb: [32, 9], cdA: 0.9, lock: 0.25, shift: 0.28, gov: 129, cyl: 8 }),
  pickup: make({ kg: 2350, wf: 0.57, cg: 0.7, wb: 3.68, track: 1.71, R: 0.4, fo: 0.95, L: 5.89, W: 2.02, H: 1.94, clear: 0.38, curve: [[0, 300], [1000, 400], [2000, 470], [3000, 510], [3850, 525], [5000, 500], [5750, 477], [6300, 420], [6900, 300]], red: 6200, gears: [4.17, 2.34, 1.52, 1.14, 0.86, 0.69], final: 3.31, drive: 0, mu: 0.95, lat: 0.86, hz: [1.35, 1.6], arb: [42, 8], cdA: 1.5, lock: 0.25, gov: 118, cyl: 8 }),
  suv: make({ kg: 2060, wf: 0.54, cg: 0.72, wb: 2.79, track: 1.6, R: 0.385, fo: 0.92, L: 4.83, W: 1.92, H: 1.8, clear: 0.38, curve: [[0, 200], [1000, 290], [2000, 335], [3000, 360], [4400, 377], [5600, 343], [6100, 290], [6700, 210]], red: 6000, gears: [3.52, 2.04, 1.4, 1, 0.72], final: 3.73, drive: 0.42, mu: 0.94, lat: 0.86, hz: [1.35, 1.5], arb: [40, 12], cdA: 1.16, lock: 0.15, gov: 116, cyl: 6 }),
  van: make({ kg: 2040, wf: 0.56, cg: 0.65, wb: 3, track: 1.71, R: 0.345, fo: 0.97, L: 5.13, W: 1.99, H: 1.73, clear: 0.2, curve: [[0, 180], [1000, 255], [2000, 300], [3000, 322], [4800, 339], [5700, 310], [6300, 260], [6900, 190]], red: 6200, gears: [2.7, 1.61, 1.07, 0.77, 0.53], final: 4.31, drive: 1, mu: 1.0, hz: [1.25, 1.45], arb: [24, 15], cdA: 0.92, gov: 121, cyl: 6 }),
  muscle: make({ kg: 1750, wf: 0.56, cg: 0.54, wb: 2.97, track: 1.56, R: 0.345, fo: 0.98, L: 5.28, W: 1.95, H: 1.35, clear: 0.24, curve: [[0, 380], [1000, 500], [2000, 560], [3000, 575], [3800, 550], [4600, 490], [5200, 400], [5800, 270]], red: 5300, gears: [2.45, 1.45, 1], final: 3.23, drive: 0, mu: 0.95, hz: [1.2, 1.35], zeta: 0.28, arb: [26, 5], cdA: 0.9, lock: 0.45, shift: 0.24, cyl: 8 }),
  coupe: make({ kg: 1570, wf: 0.525, cg: 0.5, wb: 2.747, track: 1.6, R: 0.335, fo: 0.83, L: 4.58, W: 1.88, H: 1.4, clear: 0.16, curve: [[0, 200], [1000, 330], [1450, 480], [2500, 500], [4750, 495], [5500, 455], [6500, 400], [7000, 350], [7500, 260]], red: 7000, gears: [4.11, 2.32, 1.54, 1.18, 1, 0.85], final: 3.46, drive: 0, mu: 1.2, hz: [1.55, 1.75], arb: [30, 14], cdA: 0.74, lock: 0.35, shift: 0.08, peakY: 0.135, cyl: 6 }),
  flat6: make({ kg: 1480, wf: 0.39, cg: 0.46, wb: 2.45, track: 1.56, R: 0.345, fo: 1, L: 4.52, W: 1.85, H: 1.3, clear: 0.15, curve: [[0, 220], [1000, 310], [2000, 365], [3500, 410], [5600, 440], [6500, 420], [7400, 380], [7800, 340], [8400, 240]], red: 7700, gears: [3.91, 2.29, 1.65, 1.3, 1.08, 0.88, 0.62], final: 3.44, drive: 0, mu: 1.24, hz: [1.6, 1.8], arb: [30, 8], cdA: 0.59, lock: 0.35, shift: 0.06, peakY: 0.132, cyl: 6 }),
  concept: BASE,
};
{ const f = CARS.flat6; f.tireF.mu = 1.17; f.tireR.mu = 1.36; f.tireR.latRatio = 0.85; f.clAF = 0.02; f.clAR = 0.04; const c = CARS.coupe; c.tireR.mu = 1.27; c.tireR.latRatio = 0.89; c.clAF = 0; c.clAR = 0.02; }

// ---------------------------------------------------------------- modifications

export interface Setup {
  engine: number; tires: number; drive: number; weight: number; aero: number; gearing: number;
  springs: number; ride: number; dampers: number; arbBalance: number; brakeBias: number; diff: number;
  tc: number; abs: number; esc: number; gearbox: number;
}
export const STOCK: Setup = {
  engine: 0, tires: 1, drive: 0, weight: 0, aero: 0, gearing: 1,
  springs: 1, ride: 0, dampers: 1, arbBalance: 0, brakeBias: 0, diff: -1,
  tc: 1, abs: 1, esc: 1, gearbox: 0,
};

export const OPTIONS = {
  engine: [
    { name: 'Stock' }, { name: 'Street tune' }, { name: 'Turbo', note: 'some lag' }, { name: 'Big turbo', note: 'lots of lag' }],
  tires: [
    { name: 'Budget', note: 'Less grip' }, { name: 'Factory' }, { name: 'Track', note: 'Most grip' }, { name: 'Off-road', note: 'Works on sand' }],
  drive: [{ name: 'Factory' }, { name: 'Rear' }, { name: 'All' }, { name: 'Front' }],
  weight: [{ name: 'Full interior' }, { name: 'Lightened', note: '-5%' }, { name: 'Stripped', note: '-12%' }],
  aero: [{ name: 'Standard' }, { name: 'Splitter & lip' }, { name: 'High downforce', note: 'More drag' }],
};

/** Peak engine output in hp, turbo included. */
export function horsepower(c: CarSpec) { let p = 0; for (const [r, t] of c.torqueCurve) if (r <= c.redline + 300) p = Math.max(p, r * t); return Math.round(p * (1 + c.boost) / 7127 / 5) * 5; }

export function buildSpec(id: string, s: Setup): CarSpec {
  const B = CARS[id] ?? CARS.hatch, c: CarSpec = { ...B, tireF: { ...B.tireF }, tireR: { ...B.tireR }, inertia: [...B.inertia] };
  const eng = [{ t: 1, b: 0 }, { t: 1.13, b: 0 }, { t: 0.95, b: 0.72 }, { t: 0.92, b: 1.42 }][s.engine];
  c.torqueCurve = B.torqueCurve.map(([r, t]) => [r, t * eng.t]);
  c.boost = eng.b; if (s.engine > 0) c.governor = 0;
  if (s.engine >= 2) c.clutchTorque *= 2;
  const mu = [0.84, 1, 1.15, 0.82][s.tires];
  for (const t of [c.tireF, c.tireR]) {
    t.mu *= mu;
    if (s.tires === 2) { t.slipPeakY = 0.118; t.slipPeakX = 0.09; t.optTemp = 92; }
    if (s.tires === 0) { t.slipPeakY = 0.15; t.optTemp = 65; }
    if (s.tires === 3) { t.slipPeakY = 0.19; t.slipPeakX = 0.13; t.crr = 0.018; t.optTemp = 60; }
  }
  if (s.drive > 0) { c.driveFront = [0, 0, Math.min(0.5, 0.27 + Math.max(0, B.cgToRear / (B.cgToFront + B.cgToRear) - 0.4)), 1][s.drive]; c.centerLock = 0; }
  if (s.drive === 2) { c.mass += 65; c.efficiency -= 0.02; c.centerLock = 900; }
  const cut = B.mass * [0, 0.055, 0.125][s.weight];
  c.inertia = c.inertia.map((i) => i * (1 - (cut / B.mass) * 0.9)) as [number, number, number];
  c.mass -= cut;
  c.cdA += [0, 0.03, 0.14][s.aero]; c.clAF += [0, 0.14, 0.55][s.aero]; c.clAR += [0, 0.2, 0.85][s.aero];
  c.finalDrive *= [0.86, 1, 1.15][s.gearing];
  c.springF *= s.springs; c.springR *= s.springs;
  c.damperF *= s.dampers * Math.sqrt(s.springs); c.damperR *= s.dampers * Math.sqrt(s.springs);
  c.rideDrop = s.ride; c.bumpTravel = Math.max(0.03, c.bumpTravel - Math.max(0, s.ride) * 0.6);
  c.arbF *= 1 - s.arbBalance * 0.6; c.arbR *= 1 + s.arbBalance * 0.9;
  c.brakeBias = Math.min(0.88, Math.max(0.45, B.brakeBias + s.brakeBias)); if (s.diff >= 0) { c.diffLock = s.diff; c.diffPreload = 20 + s.diff * 130; }
  return c;
}
