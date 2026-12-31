/** What stands between you and each car. Made-up mini-games: older cars are mechanical, newer ones electronic. */
export type Step = { kind: 'pins'; n: number; speed: number } | { kind: 'crank'; n: number } | { kind: 'signal'; hold: number; drift: number } | { kind: 'code'; n: number };
export interface Security { label: string; door: Step[]; start: Step[]; /** Mistakes before it makes a racket. */ slack: number; alarm: boolean }
const pins = (n: number, speed: number): Step => ({ kind: 'pins', n, speed }), crank = (n: number): Step => ({ kind: 'crank', n }), signal = (hold: number, drift: number): Step => ({ kind: 'signal', hold, drift }), code = (n: number): Step => ({ kind: 'code', n });
export const SECURITY: Record<string, Security> = {
  muscle: { label: 'Worn door lock, no alarm', door: [pins(2, 0.75)], start: [crank(2)], slack: 5, alarm: false },
  hatch: { label: 'Simple lock, no alarm', door: [pins(3, 0.85)], start: [crank(1)], slack: 4, alarm: false },
  cruiser: { label: 'Fleet lock, no alarm', door: [pins(4, 0.95)], start: [crank(2)], slack: 4, alarm: false },
  pickup: { label: 'Door lock and alarm', door: [pins(3, 1.0)], start: [crank(2)], slack: 2, alarm: true },
  van: { label: 'Alarm and chip key', door: [pins(3, 1.05)], start: [code(4)], slack: 2, alarm: true },
  suv: { label: 'Alarm and chip key', door: [pins(4, 1.05)], start: [code(4)], slack: 2, alarm: true },
  sedan: { label: 'Alarm and chip key', door: [pins(4, 1.15)], start: [code(5)], slack: 2, alarm: true },
  coupe: { label: 'Keyless entry, coded start', door: [signal(2.2, 0.7)], start: [code(5)], slack: 1, alarm: true },
  flat6: { label: 'Keyless entry, coded start', door: [signal(2.6, 0.95)], start: [code(6)], slack: 1, alarm: true },
  lark: { label: 'Alarm and chip key', door: [pins(3, 1.05)], start: [code(4)], slack: 2, alarm: true },
  palomino: { label: 'Alarm and chip key', door: [pins(4, 1.1)], start: [code(5)], slack: 2, alarm: true },
  badlands: { label: 'Exposed lock, chip key', door: [pins(3, 0.95)], start: [code(4)], slack: 3, alarm: true },
  hauler: { label: 'Alarm and chip key', door: [pins(4, 1.1)], start: [code(5)], slack: 2, alarm: true },
  dustdevil: { label: 'Alarm and chip key', door: [pins(4, 1.2)], start: [code(5)], slack: 2, alarm: true },
  dart: { label: 'Simple lock, race immobiliser', door: [pins(4, 1.2)], start: [code(6)], slack: 2, alarm: true },
  gale: { label: 'Keyless entry, coded start', door: [signal(2.4, 0.85)], start: [code(6)], slack: 1, alarm: true },
  vulcan: { label: 'Keyless entry, coded start', door: [signal(2.5, 0.9)], start: [code(6)], slack: 1, alarm: true },
  regent: { label: 'Keyless entry, coded start', door: [signal(2.6, 0.95)], start: [code(6)], slack: 1, alarm: true },
  monarch: { label: 'Keyless entry, coded start', door: [signal(2.2, 0.8)], start: [code(5)], slack: 1, alarm: true },
  baron: { label: 'Keyless entry, coded start', door: [signal(2.6, 1.0)], start: [code(6)], slack: 1, alarm: true },
  rs: { label: 'Keyless entry, coded start', door: [signal(2.8, 1.05)], start: [code(6)], slack: 1, alarm: true },
  tempesta: { label: 'Encrypted keyless, coded start', door: [signal(3.0, 1.15), pins(2, 1.3)], start: [code(7)], slack: 1, alarm: true },
  scarlatta: { label: 'Encrypted keyless, coded start', door: [signal(3.0, 1.15), pins(2, 1.3)], start: [code(7)], slack: 1, alarm: true },
  sovereign: { label: 'Encrypted keyless, coded start', door: [signal(3.0, 1.15), pins(2, 1.3)], start: [code(7)], slack: 1, alarm: true },
  hyper: { label: 'Encrypted keyless, coded start', door: [signal(3.4, 1.35), pins(3, 1.45)], start: [code(8)], slack: 1, alarm: true },
  concept: { label: 'Encrypted keyless, coded start', door: [signal(3.2, 1.25), pins(2, 1.4)], start: [code(7)], slack: 1, alarm: true },
};

const TITLE = { pins: 'Pick the lock', crank: 'Start it without a key', signal: 'Copy the key signal', code: 'Fool the immobiliser' }, HELP = { pins: 'Tap when the marker is in the gap', crank: 'Hold to crank, let go in the orange', signal: 'Drag to keep the dial on the signal', code: 'Watch, then repeat' };
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Runs one stage of a break-in in the panel. Pointer, keyboard and controller all work. */
export class LockGame {
  private el = document.querySelector<HTMLElement>('#lock')!; private box: HTMLElement; private steps: Step[] = []; private i = 0; private done: () => void = () => {}; private slip: () => void = () => {}; private tick: () => void = () => {}; active = false;
  private t = 0; private got = 0; private pos = 0; private gap = [0.4, 0.6]; private held = false; private val = 0; private aim = 0.5; private dial = 0.5; private seq: number[] = []; private at = 0; private show = 0; private cool = 0; private dir = 0; private drag = false;
  constructor() {
    this.el.innerHTML = '<b></b><small></small><div class="play"></div><div class="dots"></div>'; this.box = this.el.querySelector('.play')!;
    this.el.addEventListener('pointerdown', (e) => { e.preventDefault(); const k = (e.target as HTMLElement).dataset.k; if (k !== undefined) this.key(+k); else { this.el.setPointerCapture(e.pointerId); this.drag = true; this.slide(e); this.press(); } });
    this.el.addEventListener('pointermove', (e) => { if (this.drag) this.slide(e); }); for (const n of ['pointerup', 'pointercancel'] as const) this.el.addEventListener(n, () => { this.drag = false; this.release(); });
    addEventListener('keydown', (e) => { if (!this.active || e.repeat) return; if (/^Digit[1-4]$/.test(e.code)) this.key(+e.code[5] - 1); if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.dir = -1; if (e.code === 'ArrowRight' || e.code === 'KeyD') this.dir = 1; if (e.code === 'Space') this.press(); });
    addEventListener('keyup', (e) => { if (/Arrow(Left|Right)|Key[AD]/.test(e.code)) this.dir = 0; if (e.code === 'Space') this.release(); });
  }
  private get step() { return this.steps[this.i]; }
  begin(steps: Step[], done: () => void, slip: () => void, tick: () => void) { this.steps = steps; this.i = 0; this.done = done; this.slip = slip; this.tick = tick; this.active = true; this.el.classList.add('on'); this.enter(); }
  stop() { this.active = false; this.held = this.drag = false; this.dir = 0; this.el.classList.remove('on'); }
  private enter() {
    const s = this.step, q = (c: string) => this.el.querySelector<HTMLElement>(c)!; this.t = this.got = this.val = this.at = 0; this.cool = 0.25; this.dial = 0.5; this.aim = 0.3 + Math.random() * 0.4; q('b').textContent = TITLE[s.kind]; q('small').textContent = HELP[s.kind]; this.el.dataset.kind = s.kind;
    this.box.innerHTML = s.kind === 'code' ? [0, 1, 2, 3].map((k) => `<button data-k="${k}" aria-label="Key ${k + 1}">${k + 1}</button>`).join('') : s.kind === 'signal' ? '<i class="wave"></i><i class="mark"></i>' : '<i class="gap"></i><i class="mark"></i>';
    if (s.kind === 'pins' || s.kind === 'crank') this.newGap(); if (s.kind === 'code') { this.seq = Array.from({ length: s.n }, () => Math.floor(Math.random() * 4)); this.show = -0.5; } this.dots(); }
  private newGap() { const s = this.step, w = s.kind === 'pins' ? 0.19 - this.got * 0.02 : 0.17, c = s.kind === 'pins' ? 0.15 + Math.random() * 0.7 : 0.55 + Math.random() * 0.28; this.gap = [c - w / 2, c + w / 2]; const g = this.box.querySelector<HTMLElement>('.gap'); if (g) { g.style.left = this.gap[0] * 100 + '%'; g.style.width = w * 100 + '%'; } }
  private dots() { const s = this.step, n = s.kind === 'signal' ? 1 : s.n; this.el.querySelector('.dots')!.innerHTML = s.kind === 'signal' ? `<u style="width:${clamp(this.val / s.hold, 0, 1) * 100}%"></u>` : Array.from({ length: n }, (_, k) => `<i class="${k < (s.kind === 'code' ? this.at : this.got) ? 'on' : ''}"></i>`).join(''); }
  private next() { this.tick(); if (++this.i >= this.steps.length) { this.stop(); this.done(); } else this.enter(); }
  private bad() { this.el.classList.remove('miss'); void this.el.offsetWidth; this.el.classList.add('miss'); this.cool = 0.35; this.slip(); }
  /** One tap or button press. */
  press() { if (!this.active || this.cool > 0) return; const s = this.step; this.held = true; if (s.kind !== 'pins') return; if (this.pos >= this.gap[0] - 0.012 && this.pos <= this.gap[1] + 0.012) { this.got++; this.tick(); this.dots(); if (this.got >= s.n) this.next(); else this.newGap(); } else { this.got = Math.max(0, this.got - 1); this.dots(); this.bad(); } }
  release() { if (!this.held) return; this.held = false; if (!this.active || this.step.kind !== 'crank' || this.val < 0.05) return; const s = this.step; if (this.val >= this.gap[0] && this.val <= this.gap[1] + 0.015) { this.got++; this.val = 0; this.dots(); if (this.got >= s.n) this.next(); else { this.tick(); this.newGap(); } } else { this.val = 0; this.bad(); } }
  private slide(e: PointerEvent) { const r = this.box.getBoundingClientRect(); this.dial = clamp((e.clientX - r.left) / r.width, 0, 1); }
  private key(k: number) { const s = this.step; if (!this.active || s.kind !== 'code' || this.show >= 0 && this.show < this.seq.length || this.show < 0) return; this.flash(k); if (this.seq[this.at] === k) { this.at++; this.tick(); this.dots(); if (this.at >= this.seq.length) this.next(); } else { this.at = 0; this.show = -0.7; this.dots(); this.bad(); } }
  private flash(k: number) { const b = this.box.children[k] as HTMLElement; b.classList.add('lit'); setTimeout(() => b.classList.remove('lit'), 190); }
  /** lr: analogue stick, for the signal dial. */
  update(dt: number, lr = 0) {
    if (!this.active) return; this.t += dt; if (this.cool > 0) this.cool -= dt; const s = this.step, mark = this.box.querySelector<HTMLElement>('.mark');
    if (s.kind === 'pins') { const u = (this.t * s.speed * (1 + this.got * 0.1)) % 2; this.pos = u < 1 ? u : 2 - u; mark!.style.left = this.pos * 100 + '%'; }
    else if (s.kind === 'crank') { if (this.held) { this.val += dt * (0.42 + 0.5 * this.val); this.tick(); if (this.val > 1) { this.val = 0; this.held = false; this.bad(); } } mark!.style.left = this.val * 100 + '%'; }
    else if (s.kind === 'signal') { this.dial = clamp(this.dial + (this.dir + lr) * dt * 0.75, 0, 1); this.aim = 0.5 + 0.4 * Math.sin(this.t * s.drift + 1.3) * Math.cos(this.t * s.drift * 0.61); const near = Math.abs(this.dial - this.aim), ok = near < 0.09; this.val = clamp(this.val + (ok ? dt : -dt * 0.6), 0, s.hold); mark!.style.left = this.dial * 100 + '%'; const w = this.box.querySelector<HTMLElement>('.wave')!; w.style.left = this.aim * 100 + '%'; w.classList.toggle('ok', ok); this.dots(); if (this.val >= s.hold) this.next(); }
    else if (this.show < this.seq.length) { const a = Math.floor(this.show); this.show += dt * 2.1; const b = Math.floor(this.show); if (b !== a && b >= 0 && b < this.seq.length) { this.flash(this.seq[b]); this.tick(); } }
    this.el.classList.toggle('watch', s.kind === 'code' && this.show < this.seq.length);
  }
}
