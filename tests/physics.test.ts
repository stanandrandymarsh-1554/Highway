// Headless road test. Drives the simulated car through the procedures magazines use and
// fails if the numbers leave the range real cars of this class achieve.
import { Vehicle, DT, type Ground, type Input } from '../src/physics/vehicle.ts';
import { buildSpec, horsepower, STOCK, type Setup } from '../src/physics/spec.ts';
import { Pilot } from '../src/physics/pilot.ts';
import { Driver } from '../src/physics/driver.ts';
import { roadGround, centerX, headingAt, LANES } from '../src/world/road.ts';

const flat: Ground = { sample(_x, _z, o) { o.h = 0; o.nx = 0; o.ny = 1; o.nz = 0; o.mu = 1; o.loose = 0; o.drag = 0; o.rough = 0; o.kind = 0; }, micro: () => 0 };
const MPH = 2.23694, FT = 3.28084;
let fails = 0;
function check(name: string, val: number, lo: number, hi: number, unit = '', ref = '') {
  const ok = val >= lo && val <= hi; if (!ok) fails++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(34)} ${val.toFixed(2).padStart(8)} ${unit.padEnd(5)} [${lo} .. ${hi}] ${ref}`);
}
let id = 'concept';
const make = (o: Partial<Setup> = {}, g: Ground = flat, v = 0) => { const st = { ...STOCK, ...o }; const c = new Vehicle(g, buildSpec(id, st), st); c.place(0, 0, 0, v); for (const w of c.wheels) w.temp = 78; return c; };
const run = (c: Vehicle, t: number, inp: Partial<Input>, each?: () => boolean | void) => {
  const i = { throttle: 0, brake: 0, steer: 0, handbrake: 0, ...inp };
  for (let n = 0; n < t / DT; n++) { c.step(i); if (each && each()) break; }
};

const only = process.argv.find((a) => a.startsWith('--cars='))?.slice(7).split(','), basics = !only;
function drag(o: Partial<Setup>) { const c = make(o); run(c, 0.5, { brake: 1 }); const t0 = c.time, z0 = c.pos[2]; let t60 = 0, t100 = 0, q = 0, vq = 0, roll = 0;
  run(c, 30, { throttle: 1 }, () => { const v = c.speed * MPH, d = c.pos[2] - z0; if (!roll && d > 0.3) roll = c.time; if (!t60 && v >= 60) t60 = c.time - roll; if (!t100 && v >= 100) t100 = c.time - roll; if (d >= 402.3) { q = c.time - roll; vq = v; return true; } });
  return { t60, t100, q, vq, t0, dx: Math.abs(c.pos[0]) }; }
function brake(o: Partial<Setup>, mph: number) { const c = make(o, flat, mph / MPH); c.gear = 5; run(c, 0.3, {}); const v0 = c.speed; const z = c.pos[2]; run(c, 12, { brake: 1 }, () => c.speed < 0.1); return (c.pos[2] - z) * FT * (mph / MPH / v0) ** 2; }
function skid(o: Partial<Setup>) { // constant-speed circle: ramp steer slowly at 25 m/s, find peak lateral g
  const c = make(o, flat, 25); let best = 0, st = 0; const pts: [number, number][] = [], i: Input = { throttle: 0.15, brake: 0, steer: 0, handbrake: 0 }; let ay = 0, roll = 0;
  for (let n = 0; n < 22 / DT; n++) { st += DT * 0.012; i.steer = st; i.throttle = Math.min(1, Math.max(0, (25 - c.speed) * 0.5 + 0.12)); c.step(i); ay += (c.ay / 9.81 - ay) * DT / 0.15; if (n % 200 === 0) pts.push([ay, st - (c.spec.cgToFront + c.spec.cgToRear) * c.w[1] / c.speed]); if (ay > best) { best = ay; roll = Math.asin(-c.R[1]) * 57.3; } if (Math.abs(c.beta) > 0.4) break; }
  const a = pts.find((p) => p[0] > 0.15)!, b = pts.find((p) => p[0] > 0.45)!; return { g: best, us: (b[1] - a[1]) * 57.3 / (b[0] - a[0]), roll: Math.abs(roll), beta: c.beta };
}
if (basics) {
{ const c = make(); run(c, 3, { brake: 0.5 });
  check('rest: height error', Math.abs(c.pos[1] - c.spec.cgHeight) * 1000, 0, 3, 'mm'); check('rest: drift', Math.hypot(c.pos[0], c.pos[2]) * 1000, 0, 5, 'mm');
  check('rest: residual motion', Math.hypot(...c.vel) * 1000, 0, 1, 'mm/s'); check('rest: front weight', (c.wheels[0].load + c.wheels[1].load) / c.wheels.reduce((a, w) => a + w.load, 0) * 100, 39.5, 41.5, '%');
  check('idle speed', c.rpm, 700, 850, 'rpm'); }

const d = drag({});
check('0-60 mph', d.t60, 2.6, 3.4, 's', 'C/D C8 Z51: 2.8'); check('0-100 mph', d.t100, 6.4, 8, 's'); check('quarter mile', d.q, 10.9, 11.8, 's', 'C/D C8 Z51: 11.2'); check('quarter mile trap', d.vq, 116, 127, 'mph', 'C/D C8 Z51: 122');
check('launch tracks straight', d.dx, 0, 0.3, 'm');
{ const a = drag({ drive: 2 }); check('AWD 0-60', a.t60, 2.3, 3.2, 's'); const b = drag({ engine: 3, drive: 2, tires: 2 }); check('1080hp AWD 0-60', b.t60, 1.7, 2.7, 's'); const f = drag({ drive: 3 }); check('FWD 0-60', f.t60, 4.5, 9, 's'); const n = drag({ tc: 0, esc: 0 }); check('no TC 0-60', n.t60, 2.6, 5.5, 's'); }

check('70-0 braking, ABS', brake({}, 70), 138, 162, 'ft', 'sports cars ~140-160'); check('70-0 locked wheels, no ABS', brake({ abs: 0 }, 70), 155, 200, 'ft');

const k = skid({}); check('skidpad', k.g, 0.98, 1.1, 'g', 'sports cars ~1.0-1.07'); check('understeer gradient', k.us, 0.3, 3, 'deg/g', 'production cars 0.5-3'); check('body roll at limit', k.roll, 1, 4, 'deg');
check('skidpad touring tyres', skid({ tires: 0 }).g, 0.8, 0.95, 'g'); check('skidpad track tyres', skid({ tires: 2 }).g, 1.1, 1.28, 'g');

{ const c = make({}, flat, 70); run(c, 70, { throttle: 1 }); check('top speed', c.speed * MPH, 184, 200, 'mph', 'C8: 184-194'); check('top speed: straight', Math.abs(c.pos[0]), 0, 2, 'm'); }
{ const c = make({}, flat, 31.3); c.gear = 0; run(c, 10, {}); check('coastdown 70mph, 10 s, neutral', c.speed * MPH, 58, 65, 'mph'); }

{ const c = make({ esc: 0 }, flat, 30); run(c, 0.5, { throttle: 0.12 }); let peak = 0, t90 = 0; const t0 = c.time, st = 0.022; run(c, 2.5, { throttle: 0.15, steer: st }, () => { peak = Math.max(peak, c.w[1]); }); const ss = c.w[1];
  const c2 = make({ esc: 0 }, flat, 30); run(c2, 0.5, { throttle: 0.12 }); run(c2, 2.5, { throttle: 0.15, steer: st }, () => { if (!t90 && c2.w[1] > 0.9 * ss) t90 = c2.time - t0; });
  check('step steer: yaw rise time', t90, 0.08, 0.35, 's'); check('step steer: overshoot', (peak / ss - 1) * 100, 0, 30, '%'); }

{ // emergency lane change at 75 mph through the player input layer
  for (const [name, o] of [['aids on', {}], ['aids off', { esc: 0, tc: 0, abs: 0 }]] as const) { const c = make(o, flat, 33.5), dr = new Driver(); let mb = 0; for (let n = 0; n < 6 / DT; n++) { const t = n * DT; const steer = t < 0.5 ? 0 : t < 1.05 ? 0.6 : t < 1.6 ? -0.6 : 0; c.step(dr.update(c, { gas: 0.15, brake: 0, steer, handbrake: 0 }, DT)); mb = Math.max(mb, Math.abs(c.beta)); } check(`lane change, ${name}: max slide`, mb * 57.3, 0, name === 'aids on' ? 8 : 25, 'deg'); check(`lane change, ${name}: settled`, Math.abs(c.w[1]), 0, 0.05, 'rad/s'); } }

{ // RWD power oversteer with the aids off
  const c = make({ esc: 0, tc: 0 }, flat, 12); c.gear = 2; let mb = 0; run(c, 0.8, { steer: 0.15, throttle: 0.2 }); run(c, 1.6, { steer: 0.15, throttle: 1 }, () => { mb = Math.max(mb, Math.abs(c.beta)); }); check('power oversteer, aids off', mb * 57.3, 12, 200, 'deg'); }
{ const c = make({}); for (let n = 0; n < 5 / DT; n++) c.step({ throttle: 0, brake: 0, steer: 0, handbrake: 0 }); check('no creep/NaN when idle', Math.abs(c.speed), 0, 0.02, 'm/s'); }
{ const c = make(), dr = new Driver(); for (let n = 0; n < 4 / DT; n++) c.step(dr.update(c, { gas: 0, brake: 0.6, steer: 0, handbrake: 0 }, DT)); check('reverse', c.speed, -25, -3, 'm/s'); }

{ // real highway surface: simple lane-keeping pilot for 60 s, then a trip into the sand
  const lane = LANES[1], st = { ...STOCK }, c = new Vehicle(roadGround, buildSpec(id, st), st), dr = new Driver(); const z0 = 5e6; // far out, to prove "infinite" keeps precision
  c.place(centerX(z0) + lane / Math.cos(headingAt(z0)), z0, headingAt(z0), 40); let worst = 0, minL = 1e9, maxA = 0; const t0 = performance.now();
  for (let n = 0; n < 60 / DT; n++) { const z = c.pos[2], la = z + 28, tx = centerX(la) + lane / Math.cos(headingAt(la)), hd = Math.atan2(c.R[6], c.R[8]), steer = Math.max(-1, Math.min(1, (Math.atan2(tx - c.pos[0], 28) - hd) * 5));
    c.step(dr.update(c, { gas: Math.max(0, Math.min(1, (40 - c.speed) * 0.4 + 0.15)), brake: 0, steer, handbrake: 0 }, DT)); const off = (c.pos[0] - centerX(z)) * Math.cos(headingAt(z)) - lane; if (n > 5000) { worst = Math.max(worst, Math.abs(off)); minL = Math.min(minL, ...c.wheels.map((w) => w.load)); maxA = Math.max(maxA, Math.abs(c.az - 9.81)); } }
  const ms = performance.now() - t0; check('highway 90 mph: lane error', worst, 0, 0.8, 'm'); check('highway: min wheel load', minL, 1200, 5000, 'N'); check('highway: ride, peak vertical', maxA / 9.81, 0.02, 0.45, 'g'); check('sim cost', ms / 60, 0, 60, 'ms/s');
  for (let n = 0; n < 5 / DT; n++) c.step({ throttle: 0.3, brake: 0, steer: n < 700 ? -0.05 : 0, handbrake: 0 }); check('sand slows the car', c.speed, 5, 39, 'm/s'); check('sand: still upright', c.R[4], 0.9, 1); check('finite state', Number.isFinite(c.pos[0] + c.pos[1] + c.w[0]) ? 1 : 0, 1, 1);
}
}
// the whole fleet: 0-60 s, top mph, 70-0 ft, skidpad g against what the real reference cars manage
const FLEET: Record<string, [number, number, number, number, number, number, number, number]> = { hatch: [8.3, 11, 105, 125, 160, 205, 0.76, 0.9], sedan: [7.2, 9.5, 118, 140, 160, 200, 0.76, 0.9], cruiser: [7, 9.2, 115, 140, 160, 205, 0.74, 0.88], pickup: [5.8, 7.8, 105, 130, 165, 215, 0.68, 0.84], suv: [6.8, 9.2, 105, 128, 165, 215, 0.68, 0.84], van: [7.2, 9.6, 112, 135, 160, 205, 0.74, 0.88], muscle: [5.6, 7.8, 115, 142, 165, 215, 0.7, 0.88], coupe: [3.8, 5, 155, 180, 138, 170, 0.93, 1.08], flat6: [3.4, 4.6, 175, 198, 134, 165, 0.93, 1.1],
  // published or recalled road-test figures for each reference car, with room either side
  tempesta: [2.4, 3.3, 193, 212, 125, 155, 1.0, 1.18], scarlatta: [2.6, 3.5, 195, 214, 125, 155, 1.0, 1.18], hyper: [2.1, 2.9, 245, 265, 125, 160, 1.0, 1.2], regent: [3.8, 5.1, 124, 134, 145, 185, 0.8, 0.98], sovereign: [3.9, 5.2, 148, 158, 150, 195, 0.76, 0.95], monarch: [3.9, 5.3, 148, 158, 155, 200, 0.7, 0.9], hauler: [6.3, 8.2, 106, 116, 160, 210, 0.64, 0.84], vulcan: [3.2, 4.3, 165, 180, 140, 172, 0.84, 1.04], baron: [4.9, 6.4, 122, 133, 160, 205, 0.62, 0.86], badlands: [6.3, 8.6, 95, 107, 170, 225, 0.62, 0.84], dustdevil: [5, 6.6, 105, 120, 165, 220, 0.64, 0.84], rs: [2.6, 3.7, 175, 193, 118, 148, 1.08, 1.32], dart: [3.3, 4.6, 158, 178, 125, 155, 1.0, 1.22], gale: [2.7, 3.7, 185, 202, 130, 158, 0.96, 1.14], lark: [5.3, 7, 126, 145, 145, 180, 0.86, 1.02], palomino: [3.8, 5, 148, 158, 140, 175, 0.88, 1.06] };
if (!process.argv.includes('--basics')) for (const [k, r] of Object.entries(FLEET)) { if (only && !only.includes(k)) continue; id = k; console.log(`-- ${k}, ${horsepower(buildSpec(k, STOCK))} hp`); check('0-60 mph', drag({}).t60, r[0], r[1], 's'); { const c = make({}, flat, 42); run(c, 90, { throttle: 1 }); check('top speed', c.speed * MPH, r[2], r[3], 'mph'); } check('70-0', brake({}, 70), r[4], r[5], 'ft'); const g = skid({}); check('skidpad', g.g, r[6], r[7], 'g'); check('understeer', g.us, 0.2, 7, 'deg/g'); check('roll at limit', g.roll, 1, 8, 'deg');
  { const c = make({}, flat, 30 / MPH), dr = new Driver(); let g = 0, n = 0; for (let k = 0; k < 1 / DT; k++) { c.step(dr.update(c, { gas: 0.2, brake: 0, steer: 1, handbrake: 0 }, DT)); if (k * DT > 0.5) { g += Math.abs(c.ay) / 9.81; n++; } } check('full lock at 30 mph grips', g / n, 0.5, 1.2, 'g'); }
  const c = make({}, flat, 31), dr = new Driver(); let mb = 0, up = 1; for (let n = 0; n < 6 / DT; n++) { const t = n * DT; c.step(dr.update(c, { gas: 0.15, brake: 0, steer: t < 0.5 ? 0 : t < 1.1 ? 0.8 : t < 1.7 ? -0.8 : 0, handbrake: 0 }, DT)); mb = Math.max(mb, Math.abs(c.beta)); up = Math.min(up, c.R[4]); } check('swerve: slide', mb * 57.3, 0, 14, 'deg'); check('swerve: stays upright', up, 0.97, 1); check('swerve: settles', Math.abs(c.w[1]), 0, 0.06, 'rad/s'); }
if (only) for (const k of only) if (FLEET[k]) { // the AI driver: flat out down the real road, changing lanes every few seconds
  id = k; const top = Math.min(75, FLEET[k][2] / MPH * 0.94), c = make({}, roadGround), P = new Pilot(), z0 = 41000; const p0 = headingAt(z0); c.place(centerX(z0) + LANES[1] / Math.cos(p0), z0, p0, top * 0.8); let off = 0, err = 0, beta = 0, up = 1, n = 0; for (let f = 0; f < 60 * 40; f++) { const lane = [1, 0, 2, 0, 1, 2][Math.floor(f / 240) % 6], i = P.drive(c, LANES[lane], top, 1 / 60); for (let q = 0; q < 1 / 60 / DT; q++) c.step(i); const d = (c.pos[0] - centerX(c.pos[2])) * Math.cos(headingAt(c.pos[2])); off = Math.max(off, d - LANES[0], LANES[2] - d); if (f % 240 > 190) { err += Math.abs(d - LANES[lane]); n++; } beta = Math.max(beta, Math.abs(c.beta)); up = Math.min(up, c.R[4]); }
  check(`${k}: AI overshoots lanes`, off, 0, 1.5, 'm'); check(`${k}: AI holds its lane`, err / n, 0, 0.45, 'm'); check(`${k}: AI doesn't slide`, beta * 57.3, 0, 7, 'deg'); check(`${k}: AI stays upright`, up, 0.97, 1); }
console.log(fails ? `\n${fails} check(s) failed` : '\nAll checks passed'); process.exit(fails ? 1 : 0);
