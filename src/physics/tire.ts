import type { TireSpec } from './spec.ts';

// Combined-slip "Magic Formula" (Pacejka) tyre using normalised slip: both slip components are
// divided by the slip at which grip peaks, so rho = 1 is the limit whatever the direction.

const CX = 1.5, CY = 1.32, E = -0.8;
function solveB(C: number) { // choose stiffness factor so that the peak sits exactly at rho = 1
  const target = Math.tan(Math.PI / (2 * C));
  let lo = 0.1, hi = 10;
  for (let i = 0; i < 50; i++) { const b = (lo + hi) / 2; if (b * (1 - E) + E * Math.atan(b) < target) lo = b; else hi = b; }
  return lo;
}
const BX = solveB(CX), BY = solveB(CY);
const mf = (r: number, B: number, C: number) => { const x = B * r; return Math.sin(C * Math.atan(x - E * (x - Math.atan(x)))); };

export interface TireOut { fx: number; fy: number; mz: number; rho: number }

/** kappa: slip ratio, tanA: tan(slip angle) signed so +tanA gives +fy (left). */
export function tireForce(t: TireSpec, load: number, loadRef: number, kappa: number, tanA: number,
  slideSpeed: number, temp: number, surfMu: number, loose: number, out: TireOut) {
  if (load <= 0) { out.fx = out.fy = out.mz = out.rho = 0; return; }
  const dl = load / loadRef - 1;
  const dT = (temp - t.optTemp) / 100;
  const thermal = Math.max(0.72, 1 - (dT > 0 ? 0.28 : 0.2) * dT * dT);
  const mu = t.mu * Math.max(0.55, 1 - t.loadSens * dl) * thermal * surfMu;
  // Peak slip moves out with load, which is what makes cornering stiffness saturate.
  const grow = Math.max(0.6, 1 + 0.18 * dl) * (1 + loose * 1.8);
  const rx = kappa / (t.slipPeakX * grow), ry = tanA / (t.slipPeakY * grow);
  const rho = Math.hypot(rx, ry);
  out.rho = rho;
  if (rho < 1e-9) { out.fx = out.fy = out.mz = 0; return; }
  const cx = Math.abs(rx) / rho;
  let g = mf(rho, BX, CX) * cx * cx + mf(rho, BY, CY) * (1 - cx * cx);
  if (loose > 0 && rho > 1) g += (1 - g) * loose; // digging into loose ground: no fall-off past the peak
  g *= 1 - 0.13 * (1 - Math.exp(-slideSpeed / 14)) * Math.min(1, Math.max(0, rho - 1)); // sliding rubber loses grip with speed
  const f = mu * load * g / rho;
  out.fx = f * rx; out.fy = f * ry * t.latRatio;
  const trail = 0.038 * Math.sqrt(load / loadRef) * Math.max(0, 1 - 0.85 * Math.abs(ry)) + 0.018; // pneumatic + caster
  out.mz = -out.fy * trail;
}
