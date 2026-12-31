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
}

const sportTire = (mu: number, latRatio: number): TireSpec => ({
  mu, latRatio, loadSens: 0.11, slipPeakX: 0.1, slipPeakY: 0.135, relaxX: 0.18, relaxY: 0.42, crr: 0.0125, optTemp: 80,
});

export const BASE: CarSpec = {
  mass: 1735, inertia: [2050, 2300, 620],
  cgHeight: 0.46, cgToFront: 1.68, cgToRear: 1.12, halfTrackF: 0.976, halfTrackR: 0.982,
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
  cdA: 0.7, clAF: 0.16, clAR: 0.24,
};

// ---------------------------------------------------------------- modifications

export interface Setup {
  engine: number; tires: number; drive: number; weight: number; aero: number; gearing: number;
  springs: number; ride: number; dampers: number; arbBalance: number; brakeBias: number; diff: number;
  tc: number; abs: number; esc: number; gearbox: number;
}
export const STOCK: Setup = {
  engine: 0, tires: 1, drive: 0, weight: 0, aero: 0, gearing: 1,
  springs: 1, ride: 0, dampers: 1, arbBalance: 0, brakeBias: 0.62, diff: 0.3,
  tc: 1, abs: 1, esc: 1, gearbox: 0,
};

export const OPTIONS = {
  engine: [
    { name: 'Stock V8', note: '490 hp' }, { name: 'Street tune', note: '555 hp' },
    { name: 'Twin turbo', note: '790 hp, some lag' }, { name: 'Big turbo', note: '1,080 hp, lots of lag' }],
  tires: [
    { name: 'Touring', note: '0.88 g' }, { name: 'Summer sport', note: '1.05 g' },
    { name: 'Track', note: '1.2 g' }, { name: 'Off-road', note: 'Works on sand' }],
  drive: [{ name: 'Rear' }, { name: 'All' }, { name: 'Front' }],
  weight: [{ name: 'Full interior' }, { name: 'Lightened', note: '-90 kg' }, { name: 'Stripped', note: '-210 kg' }],
  aero: [{ name: 'Standard' }, { name: 'Splitter & lip' }, { name: 'High downforce', note: 'More drag' }],
};

export function buildSpec(s: Setup): CarSpec {
  const c: CarSpec = { ...BASE, tireF: { ...BASE.tireF }, tireR: { ...BASE.tireR }, inertia: [...BASE.inertia] };
  const eng = [{ t: 1, b: 0 }, { t: 1.13, b: 0 }, { t: 0.95, b: 0.72 }, { t: 0.92, b: 1.42 }][s.engine];
  c.torqueCurve = BASE.torqueCurve.map(([r, t]) => [r, t * eng.t]);
  c.boost = eng.b;
  if (s.engine >= 2) c.clutchTorque = 2300;
  const mu = [0.84, 1, 1.15, 0.82][s.tires];
  for (const t of [c.tireF, c.tireR]) {
    t.mu *= mu;
    if (s.tires === 2) { t.slipPeakY = 0.118; t.slipPeakX = 0.09; t.optTemp = 92; }
    if (s.tires === 0) { t.slipPeakY = 0.15; t.optTemp = 65; }
    if (s.tires === 3) { t.slipPeakY = 0.19; t.slipPeakX = 0.13; t.crr = 0.018; t.optTemp = 60; }
  }
  c.driveFront = [0, 0.27, 1][s.drive];
  if (s.drive === 1) { c.mass += 65; c.efficiency = 0.87; c.centerLock = 900; }
  const cut = [0, 90, 210][s.weight];
  c.inertia = c.inertia.map((i) => i * (1 - (cut / BASE.mass) * 0.9)) as [number, number, number];
  c.mass -= cut;
  c.cdA += [0, 0.03, 0.14][s.aero]; c.clAF += [0, 0.14, 0.55][s.aero]; c.clAR += [0, 0.2, 0.85][s.aero];
  c.finalDrive *= [0.86, 1, 1.15][s.gearing];
  c.springF *= s.springs; c.springR *= s.springs;
  c.damperF *= s.dampers * Math.sqrt(s.springs); c.damperR *= s.dampers * Math.sqrt(s.springs);
  c.rideDrop = s.ride; c.bumpTravel = Math.max(0.03, c.bumpTravel - Math.max(0, s.ride) * 0.6);
  c.arbF *= 1 - s.arbBalance * 0.6; c.arbR *= 1 + s.arbBalance * 0.9;
  c.brakeBias = s.brakeBias; c.diffLock = s.diff; c.diffPreload = 20 + s.diff * 130;
  return c;
}
