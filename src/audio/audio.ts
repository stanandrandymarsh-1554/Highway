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
    mk('wind', 'bandpass', 500, 0.5); mk('road', 'lowpass', 260, 0.6); mk('squeal', 'bandpass', 880, 9); mk('squeal2', 'bandpass', 1320, 12, 0.9); mk('gravel', 'bandpass', 1500, 0.4, 0.7); mk('scrape', 'highpass', 1700, 0.8); mk('rumble', 'lowpass', 120, 3);
    await c.audioWorklet.addModule(workletUrl);
    this.eng = new AudioWorkletNode(c, 'engine', { numberOfInputs: 0, outputChannelCount: [2] }); this.engGain = c.createGain(); this.engGain.gain.value = 0.55; this.engLp = c.createBiquadFilter(); this.engLp.type = 'lowpass'; this.engLp.frequency.value = 9000; this.eng.connect(this.engLp).connect(this.engGain).connect(this.master);
  }
  setMuted(m: boolean) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.03); }
  update(car: Vehicle, inside: boolean, paused: boolean) {
    const c = this.ctx; if (!c) return; const t = c.currentTime, set = (p: AudioParam, v: number, k = 0.05) => p.setTargetAtTime(v, t, k);
    if (this.eng) { const p = this.eng.parameters; p.get('rpm')!.value = car.rpm; p.get('load')!.value = car.throttleAct; p.get('boost')!.value = car.boost; p.get('cut')!.value = car.cut ? 1 : 0; set(this.engGain.gain, paused ? 0.18 : inside ? 0.62 : 0.5); set(this.engLp.frequency, inside ? 2600 : 9500); }
    const v = Math.hypot(...car.vel); let slide = 0, loose = 0, con = 0, rum = 0; for (const w of car.wheels) { if (!w.contact) continue; con += 0.25; if (w.g.loose > 0.3) loose += 0.25; else { slide = Math.max(slide, Math.min(1, Math.max(0, w.rho - 0.82) * 1.3) * Math.min(1, w.slideSpeed / 3.5) * Math.min(1, w.load / 3500)); if (w.g.kind === 1) rum += 0.5; } }
    const on = paused ? 0 : 1, n = this.n; set(n.wind.g.gain, on * Math.min(0.5, (v / 85) ** 2 * 0.55) * (inside ? 0.6 : 1)); set(n.wind.f.frequency, 320 + v * 11); set(n.road.g.gain, on * con * Math.min(0.55, v / 70) * (1 - loose)); set(n.road.f.frequency, 140 + v * 5);
    set(n.squeal.g.gain, on * slide * 0.85, 0.04); set(n.squeal2.g.gain, on * slide * slide * 0.5, 0.04); set(n.squeal.f.frequency, 760 + slide * 210 + v * 2); set(n.squeal2.f.frequency, 1180 + slide * 330); set(n.gravel.g.gain, on * loose * Math.min(0.55, v / 28)); set(n.scrape.g.gain, on * car.scrape * 0.7, 0.02); set(n.rumble.g.gain, on * Math.min(1, rum) * Math.min(1, v / 20) * 1.4, 0.02);
  }
}
