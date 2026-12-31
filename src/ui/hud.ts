import type { Vehicle } from '../physics/vehicle.ts';
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

export class Hud {
  telemetry = false; metric = false; private c = $<HTMLCanvasElement>('#tach'); private g = this.c.getContext('2d')!; private tc = $<HTMLCanvasElement>('#telem'); private tg = this.tc.getContext('2d')!; private last = 0; private els = { spd: $('#spd'), unit: $('#unit'), gear: $('#gear'), abs: $('#l-abs'), tc: $('#l-tc'), esc: $('#l-esc') }; private trail: number[][] = [];
  private fit(c: HTMLCanvasElement, g: CanvasRenderingContext2D) { const r = Math.min(3, devicePixelRatio), w = c.clientWidth, h = c.clientHeight; if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); } g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); return [w, h]; }

  update(car: Vehicle, now: number) {
    if (now - this.last < 32) return; this.last = now; const e = this.els, v = Math.abs(car.speed);
    e.spd.textContent = String(Math.round(v * (this.metric ? 3.6 : 2.23694))); e.unit.textContent = this.metric ? 'km/h' : 'mph'; e.gear.textContent = car.gear < 0 ? 'R' : car.gear === 0 ? 'N' : String(car.gear);
    e.abs.classList.toggle('on', car.absActive); e.tc.classList.toggle('on', car.tcActive); e.esc.classList.toggle('on', car.escActive); e.abs.classList.toggle('off', !car.setup.abs); e.tc.classList.toggle('off', !car.setup.tc); e.esc.classList.toggle('off', !car.setup.esc);
    const g = this.g, [w, h] = this.fit(this.c, g), red = car.spec.redline, max = red + 500, N = 42, r = Math.min(1, car.rpm / max), gap = 2, bw = (w - gap * (N - 1)) / N;
    for (let i = 0; i < N; i++) { const t = (i + 0.5) / N, on = t <= r, hot = t * max > red - 350; g.fillStyle = on ? (hot ? '#ff4a2b' : t * max > red - 1300 ? '#ffb347' : '#f4efe6') : hot ? 'rgba(255,74,43,.35)' : 'rgba(244,239,230,.2)'; const bh = h * (0.42 + 0.58 * t); g.fillRect(i * (bw + gap), h - bh, bw, bh); }
    if (this.telemetry) this.drawTelemetry(car);
  }

  private drawTelemetry(car: Vehicle) {
    const g = this.tg, [w] = this.fit(this.tc, g); g.font = '600 10px system-ui'; g.textAlign = 'center'; const R = 44, cx = w - R - 6, cy = R + 6;
    g.strokeStyle = 'rgba(244,239,230,.28)'; g.lineWidth = 1; for (const k of [0.5, 1]) { g.beginPath(); g.arc(cx, cy, R * k, 0, 7); g.stroke(); } this.trail.push([car.ay / 9.81, car.ax / 9.81]); if (this.trail.length > 22) this.trail.shift();
    this.trail.forEach(([a, b], i) => { g.fillStyle = `rgba(255,179,71,${(i + 1) / 26})`; g.beginPath(); g.arc(cx + a * R / 1.25, cy + b * R / 1.25, i === this.trail.length - 1 ? 4 : 2, 0, 7); g.fill(); });
    g.fillStyle = '#f4efe6'; g.fillText(`${Math.hypot(car.ax, car.ay) / 9.81 < 0.05 ? '0.0' : (Math.hypot(car.ax, car.ay) / 9.81).toFixed(1)} g`, cx, cy + R + 14);
    // per-tyre: ring = share of available grip in use, fill = load, number = temperature
    car.wheels.forEach((q, i) => { const x = i % 2 ? 78 : 26, y = i < 2 ? 26 : 84, u = Math.min(1.3, q.rho); g.fillStyle = 'rgba(244,239,230,.14)'; g.fillRect(x - 11, y - 18, 22, 36); const f = Math.min(1, q.load / 9000) * 36; g.fillStyle = u > 1.05 ? '#ff4a2b' : u > 0.75 ? '#ffb347' : '#8fc7a6'; g.fillRect(x - 11, y + 18 - f, 22, f); g.fillStyle = '#f4efe6'; g.fillText(`${Math.round(q.temp)}°`, x, y + 30); });
  }
}
