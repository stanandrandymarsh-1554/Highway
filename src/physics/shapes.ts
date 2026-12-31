import { DESIGNS, designOf, type Pt } from '../cars/designs.ts';
import type { Shape } from './shell.ts';

export const curve = (p: Pt[], x: number) => { // monotone cubic through control points
  const n = p.length; if (x <= p[0][0]) return p[0][1]; if (x >= p[n - 1][0]) return p[n - 1][1];
  let i = 0; while (x > p[i + 1][0]) i++;
  const d = (k: number) => (p[k + 1][1] - p[k][1]) / (p[k + 1][0] - p[k][0]);
  const m = (k: number) => { if (k === 0) return d(0); if (k === n - 1) return d(n - 2); const a = d(k - 1), b = d(k); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const h = p[i + 1][0] - p[i][0], t = (x - p[i][0]) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p[i][1] + (t3 - 2 * t2 + t) * h * m(i) + (3 * t2 - 2 * t3) * p[i + 1][1] + (t3 - t2) * h * m(i + 1);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));
/** Outline of a car for the crash structure, from the same curves its bodywork is drawn with. */
export function shapeOf(id: string): Shape {
  const d = designOf(id); if (!d) { // the concept supercar is a finished model, so describe it by hand
    const top: Pt[] = [[0, 0.55], [0.7, 0.78], [1.3, 0.86], [3.2, 0.9], [4.37, 0.85]], bot: Pt[] = [[0, 0.16], [0.5, 0.12], [3.9, 0.12], [4.37, 0.2]];
    return { L: 4.37, W: 1.95, H: 1.15, fo: 0.9, wb: 2.8, R: 0.384, track: 1.62, rearEngine: true, cab: [1.05, 3.5], bottom: (f) => curve(bot, f), belt: (f) => curve(top, f), roof: (f) => (f < 1.05 || f > 3.7 ? curve(top, f) : f < 1.9 ? lerp(0.84, 1.14, (f - 1.05) / 0.85) : lerp(1.14, 0.9, (f - 2.4) / 1.3)), half: (f, l) => (l === 3 ? 0.56 : 0.965 * (f < 0.4 ? 0.88 : 1)) }; }
  const c = d.cab, belt = (f: number) => curve(d.top, f); return { L: d.L, W: d.W, H: d.H, fo: d.fo, wb: d.wb, R: d.R, track: d.track, rearEngine: id === 'flat6', cab: [c.bf, c.br], bottom: (f) => curve(d.bottom, f) + 0.02, belt,
    roof: (f) => (f <= c.bf || f >= c.br ? belt(f) : f < c.rf ? lerp(belt(c.bf), d.H, (f - c.bf) / (c.rf - c.bf)) : f > c.rr ? lerp(d.H, belt(c.br), (f - c.rr) / Math.max(0.05, c.br - c.rr)) : d.H), half: (f, l) => (l === 3 ? c.hr : d.W / 2 * curve(d.plan, f) * (l === 0 ? 0.95 : 0.995)) };
}
export const known = () => DESIGNS.map((d) => d.id);
