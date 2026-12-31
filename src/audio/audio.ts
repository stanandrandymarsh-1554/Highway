import type { Vehicle } from '../physics/vehicle.ts';
import workletUrl from './engine.worklet.js?url&no-inline';

export class Audio {
  ctx?: AudioContext; muted = false; private master!: GainNode; private eng?: AudioWorkletNode; private engGain!: GainNode; private engLp!: BiquadFilterNode;
  private n: Record<string, { g: GainNode; f: BiquadFilterNode }> = {};
  async start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const nav = navigator as Navigator & { audioSession?: { type: string } }; if (nav.audioSession) nav.audioSession.type = 'playback'; // iOS: play even with the ring switch silenced
    const c = this.ctx = new AudioContext({ latencyHint: 'interactive' }); void c.resume();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.8; const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; this.master.connect(comp).connect(c.destination);
    const len = c.sampleRate * 3, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const mk = (k: string, type: BiquadFilterType, f: number, q: number, rate = 1) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = rate; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.master); s.start(Math.random()); this.n[k] = { g, f: fl }; };
    mk('wind', 'bandpass', 500, 0.5); mk('road', 'lowpass', 260, 0.6); mk('squeal', 'bandpass', 880, 9); mk('squeal2', 'bandpass', 1320, 12, 0.9); mk('gravel', 'bandpass', 1500, 0.4, 0.7); mk('scrape', 'highpass', 1700, 0.8); mk('rumble', 'lowpass', 120, 3); mk('breeze', 'bandpass', 380, 0.9, 0.6); mk('insects', 'bandpass', 5200, 14); mk('pass', 'bandpass', 620, 0.5, 0.8);
    { this.hornG = c.createGain(); this.hornG.gain.value = 0; this.hornP = c.createStereoPanner(); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2300; for (const f of [415, 523]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); this.hornO.push(o); } lp.connect(this.hornG).connect(this.hornP).connect(this.master); } this.noise = b;
    await c.audioWorklet.addModule(workletUrl);
    this.eng = new AudioWorkletNode(c, 'engine', { numberOfInputs: 0, outputChannelCount: [2] }); this.engGain = c.createGain(); this.engGain.gain.value = 0.55; this.engLp = c.createBiquadFilter(); this.engLp.type = 'lowpass'; this.engLp.frequency.value = 9000; this.eng.connect(this.engLp).connect(this.engGain).connect(this.master);
  }
  private hornG?: GainNode; private hornP!: StereoPannerNode; private hornO: OscillatorNode[] = []; private hornV = 0; private noise?: AudioBuffer; private tt = 0;
  horn(gain: number, pan: number, pitch: number) { if (gain <= this.hornV || !this.hornG) return; this.hornV = gain; this.hornP.pan.value = pan; this.hornO.forEach((o, i) => { o.frequency.value = (i ? 523 : 415) * pitch; }); }
  crash(force: number) { const c = this.ctx; if (!c || !this.noise || force < 0.6) return; const t = c.currentTime, k = Math.min(1, force / 14); for (const [f, q, d, a] of [[90 + 60 * k, 1.2, 0.28, 2.6], [900, 0.5, 0.18 + 0.25 * k, 0.8], [3200, 0.8, 0.12 + 0.5 * k, 0.45 * k]]) { const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = q; g.gain.setValueAtTime(a * (0.25 + k), t); g.gain.exponentialRampToValueAtTime(0.001, t + d); s.connect(fl).connect(g).connect(this.master); s.start(t, Math.random() * 2, d + 0.05); } }
  private blip(f: number, q: number, len: number, a: number, type: BiquadFilterType = 'bandpass', at = 0) { const c = this.ctx; if (!c || !this.noise) return; const t = c.currentTime + at, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.setValueAtTime(a, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(fl).connect(g).connect(this.master); s.start(t, Math.random() * 2, len + 0.05); }
  step(run: boolean) { this.blip(240 + Math.random() * 80, 1.1, 0.09, run ? 0.9 : 0.5); this.blip(2600 + Math.random() * 900, 0.7, 0.07, run ? 0.16 : 0.09, 'bandpass', 0.015); }
  private clickT = 0; click() { const t = this.ctx?.currentTime ?? 0; if (t - this.clickT < 0.07) return; this.clickT = t; this.blip(3400 + Math.random() * 600, 6, 0.035, 0.7); }
  door() { this.blip(150, 1, 0.16, 2.0); this.blip(1500, 1.5, 0.05, 0.5, 'bandpass', 0.01); }
  chime(slide: boolean, gain: number) { if (gain < 0.05) return; if (slide) this.blip(420, 0.6, 0.35, 0.5 * gain, 'bandpass', 0.05); this.blip(1320, 30, 0.35, 1.6 * gain, 'bandpass', 0.01); setTimeout(() => this.blip(1050, 30, 0.45, 1.6 * gain, 'bandpass', 0.01), 190); }
  beep(go: boolean) { this.blip(go ? 1320 : 660, 45, go ? 0.6 : 0.2, 3.2, 'bandpass', 0.003); }
  cash() { for (const [f, at] of [[2200, 0], [2900, 0.09], [3600, 0.17]] as const) this.blip(f, 40, 0.25, 1.8, 'bandpass', 0.003 + at); }
  thud() { this.blip(95, 1.2, 0.22, 2.4); this.blip(600, 0.6, 0.1, 0.5); }
  setMuted(m: boolean) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.03); }
  update(car: Vehicle, inside: boolean, paused: boolean, nearest: number, dt: number, onFoot = false) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, set = (p: AudioParam, v: number, k = 0.05) => p.setTargetAtTime(v, t, k);
    if (this.eng) { const p = this.eng.parameters; p.get('cyl')!.value = car.spec.cylinders; p.get('rpm')!.value = car.rpm; p.get('load')!.value = car.throttleAct; p.get('boost')!.value = car.boost; p.get('cut')!.value = car.cut ? 1 : 0; set(this.engGain.gain, onFoot ? 0 : paused ? 0.18 : inside ? 0.62 : 0.5); set(this.engLp.frequency, inside ? 2600 : 9500); }
    if (this.hornG) set(this.hornG.gain, paused ? 0 : this.hornV * 0.22, 0.012); this.hornV = 0; this.tt += dt;
    const v = Math.hypot(...car.vel); let slide = 0, loose = 0, con = 0, rum = 0; for (const w of car.wheels) { if (!w.contact) continue; con += 0.25; if (w.g.loose > 0.3) loose += 0.25; else { slide = Math.max(slide, Math.min(1, Math.max(0, w.rho - 0.82) * 1.3) * Math.min(1, w.slideSpeed / 3.5) * Math.min(1, w.load / 3500)); if (w.g.kind === 1) rum += 0.5; } }
    const on = paused ? 0 : 1, n = this.n; { const T = this.tt, gust = 0.5 + 0.3 * Math.sin(T * 0.31) + 0.2 * Math.sin(T * 0.83 + 2), q = 1 / (1 + (v / 9) ** 2), buzz = Math.max(0, Math.sin(T * 0.21) + 0.25) * (0.65 + 0.35 * Math.sin(T * 38)); set(n.breeze.g.gain, (0.1 + 0.28 * gust) * (0.35 + 0.65 * q), 0.3); set(n.breeze.f.frequency, 300 + 260 * gust, 0.4); set(n.insects.g.gain, 0.1 * buzz * q * (inside ? 0.4 : 1), 0.02); set(n.pass.g.gain, on * 0.75 * Math.max(0, 1 - nearest / 26) ** 2 * (inside ? 0.5 : 1), 0.05); } // the desert itself: breeze, insects, passing cars
    set(n.wind.g.gain, on * Math.min(0.5, (v / 85) ** 2 * 0.55) * (inside ? 0.6 : 1)); set(n.wind.f.frequency, 320 + v * 11); set(n.road.g.gain, on * con * Math.min(0.55, v / 70) * (1 - loose)); set(n.road.f.frequency, 140 + v * 5);
    set(n.squeal.g.gain, on * slide * 0.85, 0.04); set(n.squeal2.g.gain, on * slide * slide * 0.5, 0.04); set(n.squeal.f.frequency, 760 + slide * 210 + v * 2); set(n.squeal2.f.frequency, 1180 + slide * 330); set(n.gravel.g.gain, on * loose * Math.min(0.55, v / 28)); set(n.scrape.g.gain, on * car.scrape * 0.7, 0.02); set(n.rumble.g.gain, on * Math.min(1, rum) * Math.min(1, v / 20) * 1.4, 0.02);
  }
}
