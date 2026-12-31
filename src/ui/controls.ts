import type { Pedals } from '../physics/driver.ts';

export type SteerMode = 'slide' | 'tilt';
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export interface ControlEvents { camera(): void; reset(): void; garage(): void; shift(d: number): void; any(): void; action(): void; cancel(): void }

/** Keyboard, gamepad and touch, merged into analogue pedals and wheel. */
export class Controls {
  look: [number, number] = [0, 0]; /** Walking: right and forward, -1 to 1. */ walk: [number, number] = [0, 0]; run = false; mode: SteerMode = 'slide'; touch = matchMedia('(pointer: coarse)').matches; state: Pedals = { gas: 0, brake: 0, steer: 0, handbrake: 0 };
  private keys = new Set<string>(); private steerTouch: { id: number; x0: number; y0: number; v: number; w: number } | null = null; private pedalTouch = new Map<number, { k: 'gas' | 'brake'; y: number }>(); /** How far the thumb slides for full lock: exactly as far as the knob does. */ private travel = 74; private gasV = 0; private hb = false; private tilt = 0; private tiltZero: number | null = null; private pad: boolean[] = [];
  private el: HTMLElement; private track: HTMLElement; private gasEl: HTMLElement; private brakeEl: HTMLElement; private ev: ControlEvents;

  constructor(root: HTMLElement, ev: ControlEvents) {
    this.ev = ev; this.el = root; const q = (s: string) => root.querySelector<HTMLElement>(s)!; this.track = q('.steer'); this.gasEl = q('.gas'); this.brakeEl = q('.brk');
    addEventListener('keydown', (e) => { if ((e.target as HTMLElement).tagName === 'INPUT' && e.code.startsWith('Arrow')) return; if (e.metaKey || e.ctrlKey) return; this.keys.add(e.code); ev.any(); if (e.repeat) return; if (e.code === 'KeyC') ev.camera(); if (e.code === 'KeyR') ev.reset(); if (e.code === 'KeyF' || e.code === 'Enter') ev.action(); if (e.code === 'Escape') ev.cancel(); if (e.code === 'KeyG' || e.code === 'Tab') { e.preventDefault(); ev.garage(); } if (e.code === 'KeyE') ev.shift(1); if (e.code === 'KeyQ') ev.shift(-1); if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); this.release(); });
    addEventListener('touchstart', () => { this.touch = true; document.body.classList.add('touch'); }, { passive: true, once: true });
    const sz = q('.steer-zone'), pz = q('.pedals'), hb = q('.hb');
    sz.addEventListener('pointerdown', (e) => { e.preventDefault(); sz.setPointerCapture(e.pointerId); this.steerTouch = { id: e.pointerId, x0: e.clientX, y0: e.clientY, v: 0, w: 0 }; const r = sz.getBoundingClientRect(); this.track.style.setProperty('--y', clamp(e.clientY - r.top, 60, r.height - 60) + 'px'); const w = this.track.offsetWidth / 2 + 8; this.track.style.left = clamp(e.clientX - r.left, w, Math.max(w, r.width - 60)) + 'px'; this.travel = document.body.classList.contains('walking') ? 50 : this.track.offsetWidth / 2 - 30; this.track.classList.add('on'); });
    sz.addEventListener('pointermove', (e) => { const t = this.steerTouch; if (t?.id !== e.pointerId) return; const range = this.travel; let dx = e.clientX - t.x0; if (Math.abs(dx) > range) { t.x0 += dx - Math.sign(dx) * range; dx = Math.sign(dx) * range; } t.v = -dx / range; let dy = e.clientY - t.y0; if (Math.abs(dy) > range) { t.y0 += dy - Math.sign(dy) * range; dy = Math.sign(dy) * range; } t.w = -dy / range; });
    const endS = (e: PointerEvent) => { if (this.steerTouch?.id === e.pointerId) { this.steerTouch = null; this.track.classList.remove('on'); } }; sz.addEventListener('pointerup', endS); sz.addEventListener('pointercancel', endS); sz.addEventListener('lostpointercapture', endS);
    // Gas is analogue but calm: where the thumb lands sets it, then only deliberate slides change it (a wobble under 7 px does nothing).
    // Brake is simply on while touched. The thumb can still roll from one to the other, with a gap to cross so it never flips by accident.
    const TOP = 0.2, BOT = 0.1, atY = (y: number) => { const r = this.gasEl.getBoundingClientRect(); return clamp(0.2 + 0.8 * ((r.bottom - y) / r.height - BOT) / (1 - TOP - BOT), 0.2, 1); }, SLACK = 7;
    const side = (x: number, was?: 'gas' | 'brake') => { const b = this.brakeEl.getBoundingClientRect(), g = this.gasEl.getBoundingClientRect(), m = (b.right + g.left) / 2, h = was === 'gas' ? -26 : was === 'brake' ? 26 : 0; return x < m + h ? 'brake' : 'gas'; };
    pz.addEventListener('pointerdown', (e) => { e.preventDefault(); pz.setPointerCapture(e.pointerId); const k = side(e.clientX); this.pedalTouch.set(e.pointerId, { k, y: e.clientY }); if (k === 'gas') this.gasV = atY(e.clientY); });
    pz.addEventListener('pointermove', (e) => { const t = this.pedalTouch.get(e.pointerId); if (!t) return; const k = side(e.clientX, t.k); if (k !== t.k) { t.k = k; t.y = e.clientY; if (k === 'gas') this.gasV = atY(e.clientY); } if (k === 'gas' && Math.abs(e.clientY - t.y) > SLACK) { t.y = e.clientY + Math.sign(t.y - e.clientY) * SLACK; this.gasV = atY(t.y); } });
    const endP = (e: PointerEvent) => this.pedalTouch.delete(e.pointerId); pz.addEventListener('pointerup', endP); pz.addEventListener('pointercancel', endP); pz.addEventListener('lostpointercapture', endP);
    hb.addEventListener('pointerdown', (e) => { e.preventDefault(); hb.setPointerCapture(e.pointerId); this.hb = true; }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) hb.addEventListener(n, () => { this.hb = false; });
    q('.up').addEventListener('pointerdown', () => ev.shift(1)); q('.down').addEventListener('pointerdown', () => ev.shift(-1));
    addEventListener('deviceorientation', (e) => { if (e.beta === null || e.gamma === null) return; // angle of gravity across the screen, whichever way the phone is held
      const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180, gx = Math.cos(b) * Math.sin(g), gy = -Math.sin(b), a = (screen.orientation?.angle ?? 0) * Math.PI / 180; const sx = gx * Math.cos(a) - gy * Math.sin(a), sy = gx * Math.sin(a) + gy * Math.cos(a); const roll = Math.atan2(sx, Math.max(0.25, -sy)); if (this.tiltZero === null) this.tiltZero = Math.abs(roll) < 0.35 ? roll : 0; this.tilt = roll - this.tiltZero; });
    for (const n of ['contextmenu', 'gesturestart', 'dblclick']) document.addEventListener(n, (e) => e.preventDefault()); root.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  }
  /** Let go of everything, e.g. when getting in or out. */
  reset() { this.release(); this.state.gas = this.state.brake = this.state.steer = 0; this.walk = [0, 0]; }
  private release() { this.steerTouch = null; this.pedalTouch.clear(); this.hb = false; }
  recenter() { this.tiltZero = null; }
  static async askTilt() { const D = (globalThis as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent; if (!D) return false; try { return D.requestPermission ? (await D.requestPermission()) === 'granted' : true; } catch { return false; } }

  update(dt: number): Pedals {
    const k = this.keys, s = this.state, has = (...c: string[]) => c.some((x) => k.has(x)); this.look[0] = this.look[1] = 0; let steer: number | null = null, gas = 0, brake = 0, hb = this.hb || k.has('Space') ? 1 : 0;
    const left = has('ArrowLeft', 'KeyA'), right = has('ArrowRight', 'KeyD'), key = (left ? 1 : 0) - (right ? 1 : 0);
    if (has('ArrowUp', 'KeyW')) gas = 1; if (has('ArrowDown', 'KeyS')) brake = 1;
    for (const p of this.pedalTouch.values()) { if (p.k === 'gas') gas = Math.max(gas, this.gasV); else brake = 1; }
    let mx = (right ? 1 : 0) - (left ? 1 : 0), my = gas - (has('ArrowDown', 'KeyS') ? 1 : 0); if (mx && my) { mx *= 0.707; my *= 0.707; } this.run = has('ShiftLeft', 'ShiftRight'); if (mx || my) { mx *= 0.8; my *= 0.8; } if (this.steerTouch) { mx = -this.steerTouch.v; my = this.steerTouch.w; }
    if (this.steerTouch) { const v = this.steerTouch.v; steer = Math.sign(v) * Math.pow(Math.abs(v), 1.35); } else if (this.mode === 'tilt' && this.touch && !key) { const v = clamp(-this.tilt / 0.62, -1, 1); steer = Math.sign(v) * Math.pow(Math.abs(v), 1.2); }
    const gp = navigator.getGamepads?.().find((g) => g?.connected && g.mapping === 'standard'); if (gp) { const x = gp.axes[0], d = Math.max(0, Math.abs(x) - 0.08) / 0.92; if (d > 0 && !this.steerTouch) steer = -Math.sign(x) * Math.pow(d, 1.6); gas = Math.max(gas, gp.buttons[7].value); if (gp.buttons[6].value > 0.12) brake = 1; if (Math.hypot(x, gp.axes[1]) > 0.14) { mx = x; my = -gp.axes[1]; } if (gp.buttons[1].pressed && !this.pad[1]) this.ev.cancel(); if (gp.buttons[0].pressed) hb = 1; const lx = gp.axes[2] ?? 0, ly = gp.axes[3] ?? 0; if (Math.abs(lx) > 0.12) this.look[0] = lx; if (Math.abs(ly) > 0.12) this.look[1] = ly; const now = gp.buttons.map((b) => b.pressed), hit = (i: number) => now[i] && !this.pad[i]; if (hit(5)) this.ev.shift(1); if (hit(4)) this.ev.shift(-1); if (hit(3)) this.ev.camera(); if (hit(2)) this.ev.action(); if (hit(8)) this.ev.reset(); if (hit(9)) this.ev.garage(); if (now.some(Boolean)) this.ev.any(); this.pad = now; }
    this.walk = [mx, my];
    // digital inputs are eased like a hand turning a wheel; analogue ones are only lightly filtered
    const tgt = steer ?? key, rate = steer !== null ? 14 : key === 0 ? 4.2 : Math.sign(key) !== Math.sign(s.steer) && s.steer !== 0 ? 5.5 : 2.6; s.steer = steer !== null ? s.steer + (tgt - s.steer) * (1 - Math.exp(-dt * rate)) : s.steer + clamp(tgt - s.steer, -rate * dt, rate * dt);
    s.gas = gas === 0 ? Math.max(0, s.gas - 9 * dt) : s.gas + clamp((gas - s.gas) * (1 - Math.exp(-dt * 9)), -4 * dt, 4 * dt); if (Math.abs(gas - s.gas) < 0.004) s.gas = gas; s.brake += clamp(brake - s.brake, -14 * dt, 11 * dt); s.handbrake = hb;
    { const walking = document.body.classList.contains('walking'), st = this.track.style; st.setProperty('--x', (walking ? mx : this.steerTouch ? -this.steerTouch.v : -s.steer).toFixed(3)); st.setProperty('--v', my.toFixed(3)); } this.gasEl.style.setProperty('--p', String(s.gas)); this.brakeEl.classList.toggle('on', brake > 0); this.el.classList.toggle('tilt', this.mode === 'tilt'); return s;
  }
}
