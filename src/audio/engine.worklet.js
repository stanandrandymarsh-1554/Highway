// Physically inspired V8: each cylinder firing sends a pressure pulse down its bank's exhaust pipe.
// Banks receive an uneven firing pattern (cross-plane crank), which is where the burble comes from.
class Engine extends AudioWorkletProcessor {
  static get parameterDescriptors() { return ['rpm', 'load', 'boost', 'cut', 'cyl'].map((name) => ({ name, defaultValue: name === 'rpm' ? 750 : name === 'cyl' ? 8 : 0, automationRate: 'k-rate' })); }
  constructor() {
    super(); this.ph = 0; this.ev = 0; this.rpm = 750; this.load = 0;
    this.bank = [0, 1, 0, 1, 1, 0, 1, 0]; this.trim = [1, 0.9, 1.06, 0.95, 0.88, 1.03, 0.93, 1.08];
    this.pulse = [{ e: 0, n: 0 }, { e: 0, n: 0 }];
    this.pipe = [0, 1].map((i) => ({ b: new Float32Array(2048), i: 0, len: Math.round(sampleRate * (i ? 0.0067 : 0.0073)), lp: 0 }));
    this.intk = { a: 0, b: 0 }; this.o = [0, 0, 0, 0]; this.dc = 0; this.dcx = 0; this.tw = 0; this.w = 0; this.pop = 0;
  }
  process(_i, outs, p) {
    const L = outs[0][0], R = outs[0][1] || L, sr = sampleRate;
    for (let n = 0; n < L.length; n++) {
      this.rpm += (p.rpm[0] - this.rpm) * 0.0012; this.load += (p.load[0] - this.load) * 0.002; const load = this.load, rpm = this.rpm;
      this.ph += rpm / 120 / sr * p.cyl[0]; // each cylinder fires once every two revolutions
      if (this.ph >= 1) { this.ph -= 1; this.ev = (this.ev + 1) & 7; const cy = p.cyl[0], b = cy > 6 ? this.bank[this.ev] : cy > 4 ? this.ev & 1 : 0, q = this.pulse[b], miss = p.cut[0] > 0.5; let a = (0.16 + 0.95 * load) * this.trim[this.ev] * (0.93 + Math.random() * 0.14) * (miss ? 0.12 : 1) * (cy > 6 ? 1 : cy > 4 ? 0.95 : 0.85);
        if (load < 0.08 && rpm > 2600 && Math.random() < 0.05) this.pop = 0.8 + Math.random() * 0.6; // overrun crackle
        q.e = Math.min(1.6, q.e + a); q.n = a; }
      const nz = Math.random() * 2 - 1, kd = 1 - Math.min(0.2, (230 + rpm * 0.16) / sr * (1.6 - load * 0.5)); let s = [0, 0];
      this.pop *= 0.9975;
      for (let b = 0; b < 2; b++) { const q = this.pulse[b]; q.e *= kd; let x = q.e * (1 + nz * (0.10 + 0.34 * load)) + (b ? 1 : -1) * this.pop * nz * 0.45; const P = this.pipe[b], d = P.b[(P.i - P.len + 2048) & 2047]; P.lp += (d - P.lp) * 0.42; const y = x - P.lp * 0.62; P.b[P.i] = y; P.i = (P.i + 1) & 2047; s[b] = y; }
      const m = this.intk; m.a += (nz * load * (0.35 + rpm / 9000) + s[0] * 0.2 - m.a) * 0.11; m.b += (m.a - m.b) * 0.05; const intake = (m.a - m.b) * 0.7;
      this.w += rpm / 60 / sr * 6.283 * 11; if (this.w > 6283) this.w -= 6283.185; const whine = Math.sin(this.w) * 0.008 * (rpm / 6000);
      this.tw += (2200 + p.boost[0] * 7800) / sr * 6.283; if (this.tw > 6283) this.tw -= 6283.185; const turbo = Math.sin(this.tw) * 0.028 * p.boost[0] * p.boost[0] + nz * 0.03 * p.boost[0];
      for (let c = 0; c < 2; c++) { let x = (p.cyl[0] < 6 ? s[0] : c ? s[1] + s[0] * 0.45 : s[0] + s[1] * 0.45) * 0.62; const bright = 0.09 + 0.2 * load + rpm / 60000; const k = c * 2; this.o[k] += (x - this.o[k]) * bright; this.o[k + 1] += (this.o[k] - this.o[k + 1]) * 0.004; const y = Math.tanh((this.o[k] - this.o[k + 1]) * (1.1 + load * 0.9)) + intake + whine + turbo; if (c) R[n] = y * 0.5; else L[n] = y * 0.5; }
    }
    return true;
  }
}
registerProcessor('engine', Engine);
