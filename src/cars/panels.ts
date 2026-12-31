import * as THREE from 'three';
import type { Design } from './designs.ts';
import { curve, swatch, SW, type CarGeo } from './build.ts';

// Cuts a car's one-piece bodywork along its shut lines into panels that can move on their own, fold, hang and come off,
// and puts the things you'd see behind them in place: crash beams, radiator, engine, sills.

export type PanelId = 'shell' | 'guts' | 'bumperF' | 'bumperR' | 'faceF' | 'faceR' | 'hood' | 'lid' | 'doorFL' | 'doorFR' | 'doorRL' | 'doorRR' | 'mirrorL' | 'mirrorR';
export const PANELS: PanelId[] = ['shell', 'guts', 'bumperF', 'bumperR', 'faceF', 'faceR', 'hood', 'lid', 'doorFL', 'doorFR', 'doorRL', 'doorRR', 'mirrorL', 'mirrorR'];
export interface Panelled { geo: THREE.BufferGeometry; /** Panel of each vertex. */ part: Uint8Array; /** Length of each side door, as z from and to. */ doors: { id: PanelId; side: number; z0: number; z1: number }[]; hood: [number, number]; lid: [number, number] }
type G = (x: number, y: number, z: number) => number;

export function panelsOf(d: Design, g: CarGeo): Panelled {
  const P0 = g.body.attributes.position, N0 = g.body.attributes.normal, U0 = g.body.attributes.uv, V: number[][] = []; for (let i = 0; i < P0.count; i++) V.push([P0.getX(i), P0.getY(i), P0.getZ(i), N0.getX(i), N0.getY(i), N0.getZ(i), U0.getX(i), U0.getY(i)]);
  interface Tr { a: number; b: number; c: number; kind: number; part: number } let T: Tr[] = []; const ix = g.body.index!; for (let t = 0; t < ix.count; t += 3) { const a = ix.getX(t); T.push({ a, b: ix.getX(t + 1), c: ix.getX(t + 2), kind: a < g.nBody ? 0 : a < g.nBody + g.nCab ? 1 : 2, part: 0 }); }
  const f = (z: number) => d.fo - z, W2 = d.W / 2, c = d.cab, top = (x: number) => curve(d.top, x), low = (x: number) => curve(d.bottom, x) + 0.17;
  const region = (id: PanelId, gs: G[], near = 0.3) => { const part = PANELS.indexOf(id), all = T, mean = (t: Tr, e: number) => (V[t.a][e] + V[t.b][e] + V[t.c][e]) / 3, rest: Tr[] = []; T = []; for (const t of all) { let ok = t.kind === 0 && !t.part; if (ok) { const x = mean(t, 0), y = mean(t, 1), z = mean(t, 2); for (const h of gs) if (h(x, y, z) < -near) { ok = false; break; } } (ok ? T : rest).push(t); }
    for (const h of gs) { const out: Tr[] = [], edge = new Map<string, number>(); const val = (i: number) => h(V[i][0], V[i][1], V[i][2]);
      for (const t of T) { const q = [t.a, t.b, t.c], v = q.map(val), pos = v.filter((k) => k > 1e-4).length, neg = v.filter((k) => k < -1e-4).length; if (!pos || !neg) { out.push(t); continue; }
        const mid = (i: number, j: number) => { const k = i < j ? i + ',' + j : j + ',' + i, old = edge.get(k); if (old !== undefined) return old; const A = val(i), B = val(j), s = A / (A - B); V.push(V[i].map((w, e) => w + (V[j][e] - w) * s)); edge.set(k, V.length - 1); return V.length - 1; };
        const up: number[] = [], dn: number[] = []; for (let e = 0; e < 3; e++) { const i = q[e], j = q[(e + 1) % 3], a = v[e], b = v[(e + 1) % 3]; if (a >= 0) up.push(i); if (a <= 0) dn.push(i); if ((a > 0 && b < 0) || (a < 0 && b > 0)) { const n = mid(i, j); up.push(n); dn.push(n); } }
        for (const s of [up, dn]) for (let e = 1; e < s.length - 1; e++) out.push({ a: s[0], b: s[e], c: s[e + 1], kind: 0, part: 0 }); }
      T = out; }
    for (const t of T) { const x = mean(t, 0), y = mean(t, 1), z = mean(t, 2); if (gs.every((h) => h(x, y, z) > 0)) t.part = part; rest.push(t); } T = rest; };

  // bonnet and boot lid
  const hx = W2 * 0.78, lidOk = d.L - c.br > 0.4 && !d.bed; region('hood', [(x, _y, z) => f(z) - (0.24 + 0.2 * (x / hx) ** 2), (_x, _y, z) => c.bf - 0.04 - f(z), (x) => hx - Math.abs(x), (_x, y, z) => y - (top(f(z)) - d.crown - 0.045)]);
  if (lidOk) region('lid', [(_x, _y, z) => f(z) - (c.br + 0.05), (_x, _y, z) => d.L - 0.14 - f(z), (x) => hx - Math.abs(x), (_x, y, z) => y - (top(f(z)) - d.crown - 0.045)]);
  // bumpers, and the nose and tail panels that carry the lamps
  const eF = Math.min(0.46, d.fo - d.R - 0.1), oR = d.L - d.fo - d.wb, eR = Math.min(0.42, oR - d.R - 0.1), yF = d.front.bumper ? d.front.bumper[1] + 0.02 : Math.min(...d.front.lights.map((p) => p[1]), 0.66) - 0.025, yR = d.back.bumper ? d.back.bumper[1] + 0.02 : Math.min(...d.back.lights.map((p) => p[1]), 0.8) - 0.03;
  region('bumperF', [(_x, _y, z) => eF - f(z), (_x, y) => yF - y]); region('bumperR', [(_x, _y, z) => f(z) - (d.L - eR), (_x, y) => yR - y]);
  region('faceF', [(_x, _y, z) => Math.min(eF, 0.36) - f(z), (_x, y) => y - yF]); region('faceR', [(_x, _y, z) => f(z) - (d.L - 0.24), (_x, y) => y - yR, (_x, y, z) => top(f(z)) + 0.1 - y]);
  // doors
  const L = d.dlo.lines, doors: Panelled['doors'] = [], last = L.length - 1, w = d.fo + d.wb; for (let i = 0; i < Math.min(2, last); i++) for (const s of [1, -1]) { const id = `door${i ? 'R' : 'F'}${s > 0 ? 'L' : 'R'}` as PanelId, end = i === last - 1; doors.push({ id, side: s, z0: d.fo - L[i], z1: d.fo - L[i + 1] });
    region(id, [(x) => s * x - W2 * 0.8, (_x, _y, z) => f(z) - L[i], (_x, y, z) => L[i + 1] - (end ? Math.max(0, L[i + 1] - (w - d.R - 0.1)) * Math.min(1, Math.max(0, (2 * d.R + 0.14 - y) / d.R)) : 0) - f(z), (_x, y, z) => y - low(f(z)), (_x, y, z) => top(f(z)) - 0.035 - y]); }
  // fittings go with whatever they're bolted to
  const mz = d.fo - (c.bf + 0.42); for (const t of T) if (t.kind === 2) { const m = [0, 1, 2].map((e) => (V[t.a][e] + V[t.b][e] + V[t.c][e]) / 3); if (Math.abs(m[2] - mz) < 0.09 && Math.abs(m[0]) > W2 - 0.16 && m[1] > top(c.bf) - 0.1) t.part = PANELS.indexOf(m[0] > 0 ? 'mirrorL' : 'mirrorR'); else if (Math.abs(m[0]) > W2 * 0.9 && m[1] > 0.55) for (const D of doors) if (m[0] * D.side > 0 && m[2] < D.z0 && m[2] > D.z1 && m[1] > low(f(m[2]))) t.part = PANELS.indexOf(D.id); }

  // what the panels were hiding
  const guts: THREE.BufferGeometry[] = [], box = (wd: number, h: number, l: number, x: number, y: number, at: number, sw: number) => guts.push(swatch(new THREE.BoxGeometry(wd, h, l, 4, 2, 3).translate(x, y, d.fo - at), sw)), bh = (yF + curve(d.bottom, 0)) / 2 + 0.06, hood = top(d.fo) - d.crown;
  box(d.W * 0.74, 0.11, 0.06, 0, bh, 0.27, SW.gauge); box(d.W * 0.62, 0.4, 0.045, 0, Math.min(bh + 0.2, hood - 0.3), 0.36, SW.under); box(d.W * 0.7, 0.05, 0.05, 0, top(0.45) - d.crown - 0.07, 0.4, SW.rubber); box(d.W * 0.74, 0.11, 0.06, 0, Math.min(yR, 0.6) - 0.1, d.L - 0.22, SW.gauge); box(d.W * 0.8, 0.34, 0.03, 0, Math.min(yR, 0.7) + 0.06, d.L - 0.3, SW.under);
  const eng = d.fo + 0.02, eh = Math.max(0.2, hood - 0.5); if (!d.rear) { box(0.5, eh, 0.5, 0, 0.34 + eh / 2, eng, SW.under); box(0.34, 0.07, 0.42, 0.02, 0.37 + eh, eng, SW.rubber); box(0.2, 0.17, 0.25, W2 * 0.55, hood - 0.24, eng - 0.18, SW.dash); box(0.3, 0.13, 0.3, -W2 * 0.52, hood - 0.2, eng - 0.1, SW.rubber); } else box(W2 * 1.1, 0.16, 0.6, 0, hood - 0.22, eng, SW.rubber); box(W2 * 1.5, Math.max(0.1, hood - 0.45), 0.03, 0, (hood + 0.35) / 2, Math.min(c.bf + 0.12, d.fo + d.R + 0.28), SW.under);
  for (const s of [1, -1]) box(0.1, 0.13, L[last] - L[0], s * W2 * 0.89, low((L[0] + L[last]) / 2) - 0.03, (L[0] + L[last]) / 2, SW.under); if (lidOk) box(W2 * 1.5, 0.03, d.L - c.br - 0.3, 0, yR - 0.12, (c.br + d.L) / 2, SW.dash);
  for (const b of guts) { const q = b.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), ax = Math.min(1, Math.abs(x) / W2) ** 2.6; let F = f(q.getZ(i)); F += Math.max(0, 1 - F / 0.75) * d.bowF * ax * 1.5 - Math.max(0, 1 - (d.L - F) / 0.75) * d.bowR * ax * 1.5; q.setZ(i, d.fo - F); q.setY(i, Math.min(q.getY(i), top(F) - d.crown - 0.06)); } } // tucked inside the curve of the nose, tail and bonnet
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], part: number[] = [], idx: number[] = [], key = new Map<number, number>(); for (const t of T) for (const q of [t.a, t.b, t.c]) { const k = q * 32 + t.part; let n = key.get(k); if (n === undefined) { n = part.length; key.set(k, n); const v = V[q]; pos.push(v[0], v[1], v[2]); nor.push(v[3], v[4], v[5]); uv.push(v[6], v[7]); part.push(t.part); } idx.push(n); }
  for (const b of guts) { const n0 = part.length, p = b.attributes.position, n = b.attributes.normal, u = b.attributes.uv; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); uv.push(u.getX(i), u.getY(i)); part.push(1); } for (let i = 0; i < b.index!.count; i++) idx.push(n0 + b.index!.getX(i)); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  return { geo, part: Uint8Array.from(part), doors, hood: [d.fo - c.bf, d.fo - 0.3], lid: [d.fo - c.br, d.fo - d.L + 0.14] };
}
