import type { CarSpec, Setup } from './spec.ts';
import { tireForce, type TireOut } from './tire.ts';
import type { Shell } from './shell.ts';

// Full rigid-body car: 6-DOF chassis, 4 sprung wheel masses on vertical tyre springs, spinning
// wheels, engine crank and a clutch/differential solver. Axes: +x left, +y up, +z forward.

export interface GroundSample { h: number; nx: number; ny: number; nz: number; mu: number; loose: number; drag: number; rough: number; kind: number }
export interface Ground { sample(x: number, z: number, out: GroundSample): void; micro(x: number, z: number, rough: number): number }

export interface Input { throttle: number; brake: number; steer: number; handbrake: number } // steer = road-wheel angle, rad

export const DT = 1 / 1000;
const G = 9.81, RHO = 1.2, RPM = 60 / (2 * Math.PI);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export interface Wheel {
  left: boolean; front: boolean; hx: number; hz: number;
  q: number; qd: number; qs: number; omega: number; spin: number; steer: number;
  sx: number; sy: number; load: number; rho: number; slideSpeed: number; fx: number; fy: number; vx: number; kappa: number;
  temp: number; brakeMod: number; escBrake: number; susp: number; accF: number;
  g: GroundSample; gx: number; gz: number; contact: boolean; px: number; py: number; pz: number;
  drive: number; inertia: number; unsprung: number; staticLoad: number;
  /** Crash damage: hub pushed out of place (m), wheel knocked out of line (rad), tyre gone. */ ox: number; oy: number; oz: number; toe: number; flat: boolean; /** Torn off: the car stands on the bare hub. */ gone: boolean;
}

export class Vehicle {
  spec!: CarSpec; setup!: Setup;
  pos = [0, 0, 0]; vel = [0, 0, 0]; quat = [0, 0, 0, 1]; w = [0, 0, 0]; // w: body-frame angular velocity
  R = new Float64Array(9); // columns: left, up, forward
  wheels: Wheel[] = [];
  engineW = 80; throttleAct = 0; boost = 0; gear = 1; shiftT = 0; nextGear = 1; sinceShift = 1; clutchTq = 0; cut = false;
  auto = true; steer = 0; steerTorque = 0; tcTrim = 1; absActive = false; tcActive = false; escActive = false;
  ax = 0; ay = 0; az = 0; time = 0; beta = 0; /** Stopped dead against something after a crash: held still until it is pushed or driven off. */ resting = false; scrape = 0; impact = 0;
  private tick = 0; private out: TireOut = { fx: 0, fy: 0, mz: 0, rho: 0 };
  private corners: number[][] = []; private cg: GroundSample = newSample(); private overRev = 0;
  ground: Ground; /** Crumpling bodywork, once something has hit it. */ shell: Shell | null = null; /** 1 = engine fine, 0 = dead. */ power = 1; coolant = 1; leak = 0;

  constructor(ground: Ground, spec: CarSpec, setup: Setup) {
    this.ground = ground;
    for (let i = 0; i < 4; i++) this.wheels.push({
      left: i % 2 === 0, front: i < 2, hx: 0, hz: 0, q: 0, qd: 0, qs: 0, omega: 0, spin: 0, steer: 0, sx: 0, sy: 0, load: 0, rho: 0,
      slideSpeed: 0, fx: 0, fy: 0, vx: 0, kappa: 0, temp: 62, brakeMod: 1, escBrake: 0, susp: 0, accF: 0, g: newSample(), gx: 0, gz: 0,
      contact: false, px: 0, py: 0, pz: 0, drive: 0, inertia: 1, unsprung: 40, staticLoad: 0, ox: 0, oy: 0, oz: 0, toe: 0, flat: false, gone: false,
    });
    this.configure(spec, setup);
  }

  configure(spec: CarSpec, setup: Setup) {
    const first = !this.spec;
    this.spec = spec; this.setup = setup; this.auto = setup.gearbox === 0;
    const L = spec.cgToFront + spec.cgToRear;
    for (const w of this.wheels) {
      const f = w.front;
      w.hx = (w.left ? 1 : -1) * (f ? spec.halfTrackF : spec.halfTrackR) + w.ox;
      w.hz = (f ? spec.cgToFront : -spec.cgToRear) + w.oz;
      w.unsprung = f ? spec.unsprungF : spec.unsprungR;
      w.inertia = f ? spec.wheelInertiaF : spec.wheelInertiaR;
      const total = spec.mass * G * (f ? spec.cgToRear : spec.cgToFront) / L / 2;
      w.staticLoad = total - w.unsprung * G;
      w.qs = spec.wheelRadius - total / spec.tireK - (spec.cgHeight - spec.rideDrop);
      w.drive = f ? spec.driveFront / 2 : (1 - spec.driveFront) / 2;
      if (first) w.q = w.qs;
    }
    this.gear = Math.min(this.gear, spec.gears.length);
    const h = spec.cgHeight, B = spec.body, zf = spec.cgToFront + B.front, zr = -spec.cgToRear - B.rear, w2 = B.width / 2 - 0.03, H = B.height;
    this.corners = [];
    for (const x of [-w2, w2]) for (const z of [zf - 0.1, zr + 0.1]) this.corners.push([x, B.clear + 0.01 - h, z], [x * 0.95, H * 0.62 - h, z]);
    for (const x of [-0.6, 0.6]) for (const z of [0.4, -0.9]) this.corners.push([x, H - 0.02 - h, z]);
    for (const x of [-w2, w2]) this.corners.push([x, B.clear - h, 0]);
  }

  get speed() { return this.vel[0] * this.R[6] + this.vel[1] * this.R[7] + this.vel[2] * this.R[8]; }
  get rpm() { return this.engineW * RPM; }

  place(x: number, z: number, heading: number, speed = 0) {
    this.quat = [0, Math.sin(heading / 2), 0, Math.cos(heading / 2)];
    const g = this.cg; this.ground.sample(x, z, g);
    this.pos = [x, g.h + this.spec.cgHeight - this.spec.rideDrop, z];
    // tilt to the road surface
    const s = Math.sin(heading), c = Math.cos(heading);
    const pitch = Math.atan2(g.nx * s + g.nz * c, g.ny), roll = -Math.atan2(g.nx * c - g.nz * s, g.ny);
    const qp = [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)], qr = [0, 0, Math.sin(roll / 2), Math.cos(roll / 2)];
    this.quat = qmul(qmul(this.quat, qp), qr);
    this.updateR();
    this.vel = [this.R[6] * speed, this.R[7] * speed, this.R[8] * speed];
    this.w = [0, 0, 0]; this.steer = 0; this.ax = this.ay = this.az = 0;
    for (const w of this.wheels) { w.q = w.qs; w.qd = 0; w.omega = speed / this.spec.wheelRadius; w.sx = w.sy = 0; w.brakeMod = 1; w.escBrake = 0; }
    this.gear = 1; this.shiftT = 0; this.boost = 0; this.tcTrim = 1;
    while (speed > 0 && this.gear < this.spec.gears.length && this.rpmAt(this.gear, speed) > this.spec.redline * 0.6) this.gear++;
    this.engineW = Math.max(this.spec.idleRpm, this.rpmAt(this.gear, speed)) / RPM; this.tick = 0;
  }

  ratio(g: number) { return (g > 0 ? this.spec.gears[g - 1] : g < 0 ? -this.spec.reverse : 0) * this.spec.finalDrive; }
  rpmAt(g: number, speed: number) { return Math.abs(speed / this.spec.wheelRadius * this.ratio(g)) * RPM; }
  shift(dir: number) { // manual request
    const g = clamp((this.shiftT > 0 ? this.nextGear : this.gear) + dir, -1, this.spec.gears.length);
    if (dir < 0 && g > 0 && this.rpmAt(g, this.speed) > this.spec.redline * 1.04) return false;
    if (g < 0 && this.speed > 2) return false;
    this.startShift(g); return true;
  }
  private startShift(g: number) { if (g === this.gear && this.shiftT <= 0) return; this.nextGear = g; this.shiftT = this.spec.shiftTime; this.sinceShift = 0; }

  private updateR() {
    const [x, y, z, w] = this.quat, R = this.R;
    R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y + z * w); R[2] = 2 * (x * z - y * w);
    R[3] = 2 * (x * y - z * w); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z + x * w);
    R[6] = 2 * (x * z + y * w); R[7] = 2 * (y * z - x * w); R[8] = 1 - 2 * (x * x + y * y);
  }

  torqueAt(rpm: number) {
    const c = this.spec.torqueCurve;
    if (rpm <= c[0][0]) return c[0][1];
    for (let i = 1; i < c.length; i++) if (rpm < c[i][0]) { const t = (rpm - c[i - 1][0]) / (c[i][0] - c[i - 1][0]); return c[i - 1][1] + t * (c[i][1] - c[i - 1][1]); }
    return c[c.length - 1][1];
  }

  /** Impulse and angular impulse in the car's own axes. */
  kick(jx: number, jy: number, jz: number, tx: number, ty: number, tz: number) {
    const R = this.R, m = this.spec.mass, I = this.spec.inertia, v = this.vel, w = this.w;
    v[0] += (R[0] * jx + R[3] * jy + R[6] * jz) / m; v[1] += (R[1] * jx + R[4] * jy + R[7] * jz) / m; v[2] += (R[2] * jx + R[5] * jy + R[8] * jz) / m; w[0] += tx / I[0]; w[1] += ty / I[1]; w[2] += tz / I[2];
  }
  /** Straighten everything out again. */
  repair() { this.shell?.repair(); this.power = this.coolant = 1; this.leak = 0; for (const w of this.wheels) { w.ox = w.oy = w.oz = w.toe = 0; w.flat = w.gone = false; } this.configure(this.spec, this.setup); }

  /** Apply an impulse (N s, world axes) at a world point, e.g. from a collision. */
  impulse(px: number, py: number, pz: number, jx: number, jy: number, jz: number) {
    const R = this.R, m = this.spec.mass, I = this.spec.inertia, rx = px - this.pos[0], ry = py - this.pos[1], rz = pz - this.pos[2];
    this.vel[0] += jx / m; this.vel[1] += jy / m; this.vel[2] += jz / m; const tx = ry * jz - rz * jy, ty = rz * jx - rx * jz, tz = rx * jy - ry * jx;
    this.w[0] += (tx * R[0] + ty * R[1] + tz * R[2]) / I[0]; this.w[1] += (tx * R[3] + ty * R[4] + tz * R[5]) / I[1]; this.w[2] += (tx * R[6] + ty * R[7] + tz * R[8]) / I[2];
  }

  step(inp: Input) {
    const s = this.spec, R = this.R, dt = DT, set = this.setup;
    this.time += dt; this.tick++;
    const p = this.pos, v = this.vel, w = this.w;
    // body-frame velocity of the CG
    const bvx = v[0] * R[0] + v[1] * R[1] + v[2] * R[2], bvy = v[0] * R[3] + v[1] * R[4] + v[2] * R[5], bvz = v[0] * R[6] + v[1] * R[7] + v[2] * R[8];
    const spd = Math.hypot(bvx, bvz);
    this.beta = spd > 2 ? Math.atan2(bvx, Math.abs(bvz)) : 0;

    // --- steering: rack slew limit + Ackermann
    this.steer += clamp(clamp(inp.steer, -s.steerLock, s.steerLock) - this.steer, -s.steerRate * dt, s.steerRate * dt);
    const L = s.cgToFront + s.cgToRear, tan = Math.tan(this.steer), kL = tan * s.halfTrackF / L;
    const stL = this.steer + s.ackermann * (Math.atan(tan / (1 - kL)) - this.steer), stR = this.steer + s.ackermann * (Math.atan(tan / (1 + kL)) - this.steer);

    // --- accumulated body-frame force / moment
    const V = 0.5 * RHO * Math.hypot(v[0], v[1], v[2]);
    let Fx = -V * bvx * s.cdA * 2.6, Fup = 0, Fz = -V * bvz * s.cdA, Mx = 0, My = 0, Mz = 0;
    const q2 = 0.5 * RHO * bvz * bvz, dF = q2 * s.clAF, dR = q2 * s.clAR;
    Fup -= dF + dR;
    Mx += dF * s.cgToFront - dR * s.cgToRear;
    My -= V * bvx * 0.35; // fin effect: slight weathervane stability
    const gx = -G * R[1], gy = -G * R[4], gz = -G * R[7]; // gravity in body frame

    // --- wheels
    let steerTq = 0;
    for (let i = 0; i < 4; i++) {
      const wl = this.wheels[i], f = wl.front, o = this.wheels[i ^ 1];
      const st = (f ? (wl.left ? stL : stR) : 0) + wl.toe; wl.steer = st; const lie = Math.abs(R[1]), rad = (lie < 0.6 ? s.wheelRadius : s.wheelRadius * Math.sqrt(1 - lie * lie) + 0.1 * lie) - (wl.gone ? s.wheelRadius * 0.42 : wl.flat ? 0.055 : 0); // a car on its side stands on the tyre's flank
      const ry = wl.q;
      // wheel centre in world
      const cx = p[0] + R[0] * wl.hx + R[3] * ry + R[6] * wl.hz, cy = p[1] + R[1] * wl.hx + R[4] * ry + R[7] * wl.hz, cz = p[2] + R[2] * wl.hx + R[5] * ry + R[8] * wl.hz;
      const g = wl.g;
      if ((this.tick + i) % 4 === 0 || this.tick < 5) { this.ground.sample(cx, cz, g); wl.gx = cx; wl.gz = cz; }
      const h = g.h - (g.nx * (cx - wl.gx) + g.nz * (cz - wl.gz)) / g.ny + this.ground.micro(cx, cz, g.rough);
      const dist = (cy - h) * g.ny, defl = rad - dist;
      const nbx = g.nx * R[0] + g.ny * R[1] + g.nz * R[2], nby = g.nx * R[3] + g.ny * R[4] + g.nz * R[5], nbz = g.nx * R[6] + g.ny * R[7] + g.nz * R[8];
      const rcy = ry - dist; // contact height in body frame
      // velocity of the contact patch carrier, body frame (v + w x r)
      const cvx = bvx + w[1] * wl.hz - w[2] * rcy, cvy = bvy + w[2] * wl.hx - w[0] * wl.hz + wl.qd, cvz = bvz + w[0] * rcy - w[1] * wl.hx;
      const vn = cvx * nbx + cvy * nby + cvz * nbz;
      let N = 0;
      if (defl > 0) N = Math.max(0, s.tireK * defl * (1 + Math.max(0, defl - 0.045) * 30) - s.tireC * vn * Math.min(1, defl * 200));
      wl.load = N; wl.contact = N > 0;
      let bx = N * nbx, by = N * nby, bz = N * nbz;
      wl.px = cx - g.nx * dist; wl.py = cy - g.ny * dist; wl.pz = cz - g.nz * dist;

      // tyre frame: forward projected on the ground plane, side = n x forward
      let tx = Math.sin(st), ty = 0, tz = Math.cos(st);
      const d = tx * nbx + tz * nbz; tx -= d * nbx; ty -= d * nby; tz -= d * nbz;
      const il = 1 / Math.hypot(tx, ty, tz); tx *= il; ty *= il; tz *= il;
      const sx = nby * tz - nbz * ty, sy = nbz * tx - nbx * tz, sz = nbx * ty - nby * tx;
      const Re = rad - Math.max(0, defl) * 0.35;
      const vx = cvx * tx + cvy * ty + cvz * tz, vy = cvx * sx + cvy * sy + cvz * sz;
      const vsx = wl.omega * Re - vx, avx = Math.abs(vx);
      wl.vx = vx; wl.slideSpeed = Math.hypot(vsx, vy);
      const T = f ? s.tireF : s.tireR;
      if (N > 0) {
        // transient slip: carcass deflection lags by a relaxation length (implicit, so stable at any speed)
        const shr = 1 / (1 + Math.max(0, wl.rho - 0.5) * 0.9);
        const lx = T.relaxX * Math.max(0.3, shr), ly = T.relaxY * Math.max(0.3, shr);
        wl.sx = clamp((wl.sx + dt * vsx / lx) / (1 + dt * avx / lx), -3, 3);
        wl.sy = clamp((wl.sy - dt * vy / ly) / (1 + dt * avx / ly), -3, 3);
        const fade = Math.max(0, 1 - avx / 4); // carcass damping, matters only near standstill
        const lean = R[1] * 0.45; // body roll partly compensated by camber gain
        const cam = -lean + (f ? s.camberF : s.camberR) * (Math.PI / 180) * (wl.left ? 1 : -1);
        tireForce(T, N, f ? s.loadRefF : s.loadRefR, wl.sx + vsx * 0.05 * fade, wl.sy - vy * 0.05 * fade + cam * 0.09 * (1 - fade),
          wl.slideSpeed, wl.temp, (wl.gone ? 0.35 : wl.flat ? 0.5 : 1) * g.mu * (g.loose > 0.3 ? 1 + 0.35 * Math.max(set.tires === 3 ? 1 : 0, s.offroad) : 1), g.loose, this.out);
        wl.rho = this.out.rho; wl.fx = this.out.fx; wl.fy = this.out.fy;
        My += this.out.mz;
        if (f) steerTq += this.out.mz;
        const plough = (g.drag * (1 - 0.45 * s.offroad) + (wl.gone ? 0.35 : wl.flat ? 0.09 : 0)) * N * clamp(spd * 0.5, 0, 1) / Math.max(spd, 0.5); // soft ground
        const lfx = wl.fx - plough * vx, lfy = wl.fy - plough * vy;
        bx += lfx * tx + lfy * sx; by += lfx * ty + lfy * sy; bz += lfx * tz + lfy * sz;
      } else { wl.fx = wl.fy = wl.rho = 0; wl.sx *= 0.98; wl.sy *= 0.98; }

      // tyre temperature: sliding power in, airflow and road out
      const heat = (Math.abs(wl.fx * vsx) + Math.abs(wl.fy * vy)) * 0.55 + N * T.crr * avx * 0.9;
      wl.temp += dt * (heat / 7200 - (wl.temp - 38) * (0.012 + 0.0011 * avx));

      // suspension strut
      const c = ry - wl.qs - wl.oy, k = f ? s.springF : s.springR, cd = f ? s.damperF : s.damperR;
      let S = Math.max(0, wl.staticLoad + k * c);
      const vd = wl.qd, ad = Math.abs(vd), knee = 0.12, cc = cd * (vd > 0 ? 0.75 : 1.25);
      S += Math.sign(vd) * cc * (ad < knee ? ad : knee + (ad - knee) * 0.45); // digressive damper
      S += (f ? s.arbF : s.arbR) * (ry - o.q);
      if (c > s.bumpTravel) { const e = c - s.bumpTravel; S += e * 180000 * (1 + e * 40) + Math.max(0, vd) * 3000; }
      if (c < -s.droopTravel) S += (c + s.droopTravel) * 150000 + Math.min(0, vd) * 3000;
      // geometry: roll-centre and anti-dive/squat link forces
      S += -bx * (f ? s.rollCenterF : s.rollCenterR) / wl.hx - (f ? s.antiDive : -s.antiSquat) * bz;
      wl.susp = S; wl.accF = (by - S) / wl.unsprung;

      Fx += bx; Fz += bz; Fup += S;
      Mx += rcy * bz - wl.hz * S; My += wl.hz * bx - wl.hx * bz; Mz += wl.hx * S - rcy * bx;
      wl.kappa = vsx / Math.max(avx, 2);
    }
    this.steerTorque = steerTq;

    // --- driver aids and drivetrain
    this.drivetrain(inp, spd, bvz);
    for (const wl of this.wheels) Mx -= wl.inertia * (wl.omega - wl.spin) / dt; // wheel spin reaction on chassis
    for (const wl of this.wheels) wl.spin = wl.omega;

    // --- body panels touching the ground
    if (!this.shell?.awake) for (let i = 0; i < this.corners.length; i++) {
      const c = this.corners[i];
      const wy = p[1] + R[1] * c[0] + R[4] * c[1] + R[7] * c[2];
      if (i % 2 === 0 || R[4] < 0.7 || i >= 8) {
        const X = p[0] + R[0] * c[0] + R[3] * c[1] + R[6] * c[2], Z = p[2] + R[2] * c[0] + R[5] * c[1] + R[8] * c[2];
        // cheap reject using the last wheel samples
        if (wy > this.wheels[0].py + 0.6 && wy > this.wheels[3].py + 0.6 && wy > this.wheels[1].py + 0.6 && wy > this.wheels[2].py + 0.6) continue;
        const near = this.wheels[c[2] > 0 ? (c[0] > 0 ? 0 : 1) : (c[0] > 0 ? 2 : 3)];
        let gh = near.g.h - (near.g.nx * (X - near.gx) + near.g.nz * (Z - near.gz)) / near.g.ny;
        if (wy > gh + 0.12) continue;
        this.ground.sample(X, Z, this.cg); gh = this.cg.h;
        const pen = gh - wy; if (pen <= 0) continue;
        const vbx = bvx + w[1] * c[2] - w[2] * c[1], vby = bvy + w[2] * c[0] - w[0] * c[2], vbz = bvz + w[0] * c[1] - w[1] * c[0];
        const vwx = R[0] * vbx + R[3] * vby + R[6] * vbz, vwy = R[1] * vbx + R[4] * vby + R[7] * vbz, vwz = R[2] * vbx + R[5] * vby + R[8] * vbz;
        const N = Math.max(0, Math.min(90000, pen * 160000) - vwy * 5000);
        const vt = Math.hypot(vwx, vwz), fr = 0.45 * N * Math.min(1, vt * 2) / Math.max(vt, 0.01);
        this.scrape = Math.max(this.scrape, Math.min(1, vt * N / 60000)); this.impact = Math.max(this.impact, N);
        const wx = -vwx * fr, wz = -vwz * fr;
        const fx = wx * R[0] + N * R[1] + wz * R[2], fy = wx * R[3] + N * R[4] + wz * R[5], fz = wx * R[6] + N * R[7] + wz * R[8];
        Fx += fx; Fup += fy; Fz += fz;
        Mx += c[1] * fz - c[2] * fy; My += c[2] * fx - c[0] * fz; Mz += c[0] * fy - c[1] * fx;
      }
    }

    // --- integrate. Wheels move vertically on their own, so the body's up axis carries only sprung mass.
    const ms = s.mass - 2 * (s.unsprungF + s.unsprungR);
    const abx = Fx / s.mass + gx, aby = Fup / ms + gy, abz = Fz / s.mass + gz;
    this.ax = abz - gz; this.ay = abx - gx; this.az = aby - gy; // what an accelerometer reads
    const I = s.inertia;
    const wdx = (Mx - (I[2] - I[1]) * w[1] * w[2]) / I[0], wdy = (My - (I[0] - I[2]) * w[2] * w[0]) / I[1], wdz = (Mz - (I[1] - I[0]) * w[0] * w[1]) / I[2];
    for (const wl of this.wheels) {
      // vertical acceleration of the body at this corner, inertial, in body axes: a + wdot x r + w x (w x r)
      const rx = wl.hx, ry = wl.q, rz = wl.hz;
      const wr = w[0] * rx + w[1] * ry + w[2] * rz, w2 = w[0] * w[0] + w[1] * w[1] + w[2] * w[2];
      const abody = aby + wdz * rx - wdx * rz + w[1] * wr - ry * w2;
      wl.qd += (wl.accF + gy - abody) * dt;
      wl.q += wl.qd * dt;
    }
    v[0] += (R[0] * abx + R[3] * aby + R[6] * abz) * dt; v[1] += (R[1] * abx + R[4] * aby + R[7] * abz) * dt; v[2] += (R[2] * abx + R[5] * aby + R[8] * abz) * dt;
    w[0] += wdx * dt; w[1] += wdy * dt; w[2] += wdz * dt;
    p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
    const Q = this.quat, hx = w[0] * dt / 2, hy = w[1] * dt / 2, hz = w[2] * dt / 2, [a, b, c, d] = Q;
    Q[0] = a + d * hx + b * hz - c * hy; Q[1] = b + d * hy + c * hx - a * hz; Q[2] = c + d * hz + a * hy - b * hx; Q[3] = d - a * hx - b * hy - c * hz;
    const n = 1 / Math.hypot(Q[0], Q[1], Q[2], Q[3]); Q[0] *= n; Q[1] *= n; Q[2] *= n; Q[3] *= n;
    this.updateR();
  }

  private drivetrain(inp: Input, spd: number, fwd: number) {
    const s = this.spec, W = this.wheels, dt = DT, set = this.setup;
    this.sinceShift += dt;
    if (this.shiftT > 0) { this.shiftT -= dt; if (this.shiftT < s.shiftTime * 0.5) this.gear = this.nextGear; }
    const shifting = this.shiftT > 0, ratio = this.ratio(this.gear);
    let wIn = 0; for (const w of W) wIn += w.drive * w.omega; wIn *= ratio;
    const rpm = this.engineW * RPM, inRpm = wIn * RPM;
    if (this.auto && !shifting && this.gear > 0) this.autoShift(inp.throttle, fwd, inRpm);

    // Traction control: estimate what the driven tyres can transmit right now (load, surface, share already used
    // for cornering) and cap engine and clutch torque to that, trimmed by measured slip.
    let slip = 0, grip = 0; const dir = Math.sign(ratio);
    for (const w of W) if (w.drive > 0) {
      const m = (w.front ? s.tireF : s.tireR).mu * w.g.mu * Math.max(w.load, 400), lat = Math.min(0.97, Math.abs(w.fy) / m);
      grip += m * Math.sqrt(1 - lat * lat) * s.wheelRadius;
      if (w.kappa * dir > 0.02) slip = Math.max(slip, w.rho);
    }
    const tcOn = set.tc > 0 && ratio !== 0, lim = (set.tc === 2 ? 1.7 : 0.95) + 2 / Math.max(spd, 1.5);
    if (tcOn) this.tcTrim = clamp(this.tcTrim + (lim - slip) * (slip > lim ? 5 : 2.5) * dt, 0.6, set.tc === 2 ? 1.25 : 1.05);
    const tqLimit = tcOn ? grip * this.tcTrim / Math.abs(ratio) : 1e9;

    // engine
    const drag = 22 + 0.0062 * rpm + 28 * Math.min(1, rpm / 2500);
    const pull = this.torqueAt(rpm) * (1 + s.boost * this.boost) * s.efficiency * this.power;
    let want = inp.throttle; if (s.governor > 0) want *= clamp((s.governor - fwd) * 0.7, 0, 1); this.tcActive = false;
    const slipping = this.engineW * RPM > inRpm + 150; // clutch still slipping: let revs hold near 3500 for the launch
    const most = slipping && rpm < s.redline * 0.53 ? 1 : (tqLimit + drag) / (pull + drag);
    if (want > most) { want = most; this.tcActive = spd > 1; }
    if (shifting) want = 0;
    this.throttleAct += (want - this.throttleAct) * dt / (shifting ? 0.012 : 0.045);
    let th = this.throttleAct;
    if (rpm < s.idleRpm + 60) th = Math.max(th, clamp((s.idleRpm + 60 - rpm) / 260, 0, 0.45) / Math.max(0.3, this.power)) * (this.power > 0.02 ? 1 : 0);
    if (rpm > s.redline) this.cut = true; else if (rpm < s.redline - 90) this.cut = false;
    if (this.cut) th = 0;
    if (s.boost > 0) {
      const target = th * clamp((rpm - 1600) / (s.boost > 1 ? 2900 : 1700), 0, 1);
      this.boost += (target - this.boost) * dt / (target > this.boost ? (s.boost > 1 ? 0.55 : 0.32) : 0.12);
    } else this.boost = 0;
    const Te = th * pull - (1 - th) * drag;

    // clutch: slips to pull away, locked once moving, opens during shifts and before a stall
    const launch = clamp((rpm - s.idleRpm - 250) / (s.redline * 0.36), 0, 1) * clamp(inp.throttle * 4, 0, 1);
    let eng = Math.max(launch * 0.75, clamp((inRpm - s.idleRpm * 0.95) / 350, 0, 1));
    if (shifting || this.gear === 0 || inp.handbrake > 0.5) eng = 0;
    else if (this.sinceShift < 0.2) eng *= clamp((this.sinceShift - s.shiftTime) / 0.08, 0.35, 1);
    const cap = Math.min(s.clutchTorque * eng, tqLimit) * dt;

    // ABS / ESC modulate brake pressure per wheel
    this.absActive = false; this.escActive = false;
    const V = Math.max(spd, 1);
    if (set.esc > 0 && spd > 7) {
      const wb = s.cgToFront + s.cgToRear, muG = 9.6 * (W[0].g.mu + W[3].g.mu) / 2 * s.tireF.mu / 1.18;
      const ref = clamp(fwd * this.steer / (wb + 0.0032 * fwd * fwd), -muG / V, muG / V), err = this.w[1] - ref, dead = 0.07 + 0.5 / V;
      const spin = Math.abs(this.w[1]) > Math.abs(ref) && this.w[1] * err > 0; // rotating faster than asked. Running wide is not a spin: braking a front wheel then would only make it worse
      const over = Math.abs(err) > dead && spin ? (Math.abs(err) - dead) : 0;
      const slide = clamp((Math.abs(this.beta) - 0.1) * 3, 0, 1) * (this.w[1] * this.beta < 0 ? 1 : 0);
      const tq = clamp(over * 9000 + slide * 1500, 0, 3500);
      W[0].escBrake = this.w[1] < 0 ? tq : 0; W[1].escBrake = this.w[1] > 0 ? tq : 0; // brake outside front
      if (tq > 120) { this.escActive = true; this.throttleAct *= 1 - 6 * dt; }
    } else W[0].escBrake = W[1].escBrake = 0;

    // free torques
    this.engineW = Math.max(5, this.engineW + Te / s.engineInertia * dt);
    for (const w of W) {
      const Re = s.wheelRadius - 0.006;
      w.omega += (-w.fx * Re - Math.sign(w.omega) * Math.min(1, Math.abs(w.omega)) * w.load * (w.front ? s.tireF : s.tireR).crr * Re) / w.inertia * dt;
    }
    // Constraints (clutch, diffs, brakes) as friction impulses with torque limits: exact stick, never unstable.
    let inv = 1 / s.engineInertia; for (const w of W) inv += ratio * ratio * w.drive * w.drive / w.inertia;
    const lock = (s.diffPreload + s.diffLock * Math.abs(this.clutchTq * ratio) * 0.5) * dt;
    const center = s.centerLock * dt, bt = s.brakeTorque / 2;
    let lc = 0, lf = 0, lr = 0, lm = 0; const lb = LB; lb.fill(0);
    for (let it = 0; it < 5; it++) {
      if (ratio !== 0 && cap > 0) {
        let win = 0; for (const w of W) win += w.drive * w.omega;
        const l = clamp(lc + (this.engineW - win * ratio) / inv, -cap, cap) - lc; lc += l;
        this.engineW -= l / s.engineInertia; for (const w of W) w.omega += l * ratio * w.drive / w.inertia;
      }
      if (W[2].drive > 0) { const l = clamp(lr + (W[2].omega - W[3].omega) * W[2].inertia / 2, -lock, lock) - lr; lr += l; W[2].omega -= l / W[2].inertia; W[3].omega += l / W[3].inertia; }
      if (W[0].drive > 0) { const l = clamp(lf + (W[0].omega - W[1].omega) * W[0].inertia / 2, -lock * 0.5, lock * 0.5) - lf; lf += l; W[0].omega -= l / W[0].inertia; W[1].omega += l / W[1].inertia; }
      if (center > 0) {
        const m = 1 / (0.5 / W[0].inertia + 0.5 / W[2].inertia), l = clamp(lm + ((W[0].omega + W[1].omega - W[2].omega - W[3].omega) / 2) * m, -center, center) - lm; lm += l;
        W[0].omega -= l / 2 / W[0].inertia; W[1].omega -= l / 2 / W[1].inertia; W[2].omega += l / 2 / W[2].inertia; W[3].omega += l / 2 / W[3].inertia;
      }
      for (let i = 0; i < 4; i++) {
        const w = W[i];
        if (it === 0) {
          if (set.abs > 0 && (inp.brake > 0.05 || w.escBrake > 0) && Math.abs(w.vx) > 2 && w.contact) {
            // hold combined slip just under the friction peak, using wheel deceleration slip
            const locking = -w.kappa * Math.sign(w.vx) > 0.015 ? w.rho : 0;
            w.brakeMod = clamp(w.brakeMod + (0.97 - locking) * (locking > 0.97 ? 16 : 7) * dt, 0.03, 1);
            if (w.brakeMod < 0.9) this.absActive = true;
          } else w.brakeMod = Math.min(1, w.brakeMod + 8 * dt);
        }
        const c = (bt * inp.brake * (w.front ? s.brakeBias : 1 - s.brakeBias) * w.brakeMod + w.escBrake * w.brakeMod + (w.front ? 0 : inp.handbrake * 3200)) * dt;
        const l = clamp(lb[i] - w.omega * w.inertia, -c, c) - lb[i]; lb[i] += l; w.omega += l / w.inertia;
      }
    }
    this.clutchTq = lc / dt;
  }

  private autoShift(th: number, fwd: number, inRpm: number) {
    const s = this.spec, n = s.gears.length, g = this.gear;
    const eff = Math.pow(th, 1.3), road = this.rpmAt(g, fwd);
    const up = 2100 + (s.redline - 150 - 2100) * eff, down = 1150 + (s.redline * 0.61 - 1150) * eff;
    this.overRev = this.rpm > s.redline - 120 ? this.overRev + DT : 0;
    if (this.sinceShift < 0.35) return;
    if (g < n && ((inRpm > up && road > up * 0.8) || this.overRev > 0.25 && road > 2500)) { if (this.rpmAt(g + 1, fwd) > 1050 && Math.abs(this.beta) < 0.25) this.startShift(g + 1); return; }
    if (g > 1 && road < down) {
      let t = g - 1; while (t > 1 && this.rpmAt(t, fwd) < down) t--;
      while (t < g && this.rpmAt(t, fwd) > Math.min(up * 0.93, s.redline * 0.93)) t++;
      if (t < g) this.startShift(t);
    }
  }
}

const LB = new Float64Array(4);
export function newSample(): GroundSample { return { h: 0, nx: 0, ny: 1, nz: 0, mu: 1, loose: 0, drag: 0, rough: 0, kind: 0 }; }
function qmul(a: number[], b: number[]) {
  return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
}
