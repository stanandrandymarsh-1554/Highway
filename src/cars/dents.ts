import * as THREE from 'three';
import type { Shell } from '../physics/shell.ts';
import { PANELS, type PanelId, type Panelled } from './panels.ts';

interface Skin { N: Uint16Array; W: Float32Array; mesh: THREE.Mesh; base: Float32Array; back: THREE.Matrix4; weld: Uint32Array; welds: number; fold: boolean; index: Uint32Array; part: Uint8Array | null; glass: boolean }
/** A panel that has just come off, in the car's model space. */
export interface Fallen { id: PanelId; geo: THREE.BufferGeometry; mat: THREE.Material }
/** One panel moving as a stiff sheet: where its middle went, how it turned, and how far it has swung on its hinge. */
interface Pose { on: boolean; c: THREE.Vector3; t: THREE.Vector3; q: THREE.Quaternion; flex: number; hinge: THREE.Vector3; swing: THREE.Quaternion; verts: number[]; score: number; /** Four points along a bumper: how far each has moved, then its half width. */ bar?: number[] }
const v = new THREE.Vector3(), r = new THREE.Vector3(), o = { x: 0, y: 0, z: 0 }, A = { x: 0, y: 0, z: 0 }, B = { x: 0, y: 0, z: 0 }, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** Sharp-edged folds rather than smooth waves, the way sheet metal gives. */
const tri = (a: number) => Math.abs(((a % 1) + 1) % 1 - 0.5) * 4 - 1;
const crease = (x: number, y: number, z: number) => tri(z * 3.1 + y * 1.3 + tri(x * 0.8) * 0.2) * 0.5 + tri(x * 2.7 - z * 1.9 + y * 2.1) * 0.3 + tri(y * 4.3 + x * 3.7 + z * 5.1) * 0.3;
/** How much each panel follows the metal behind it instead of keeping its own shape. */
const FLEX: Partial<Record<PanelId, number>> = { lid: 0.35, doorFL: 0.6, doorFR: 0.6, doorRL: 0.6, doorRR: 0.6, mirrorL: 0, mirrorR: 0 };
/** Damage at which a panel starts to hang, and at which it tears off. */
const AJAR: [number, number] = [0.045, 0.14], HOLD: Partial<Record<PanelId, [number, number]>> = { bumperF: [0.06, 0.22], bumperR: [0.06, 0.22], hood: [0.05, 0.27], lid: [0.05, 0.27], doorFL: AJAR, doorFR: AJAR, doorRL: AJAR, doorRR: AJAR, mirrorL: [9, 0.045], mirrorR: [9, 0.045] };

/** The slow part of getting a skin ready, kept for every other car of the model. */
const ready = new WeakMap<THREE.BufferGeometry, { base: Float32Array; weld: Uint32Array; welds: number; N: Uint16Array; W: Float32Array }>();

/** Bends a car's drawn bodywork to follow its crash structure. */
export class Dents {
  private skins: Skin[] = []; private dy: number; private dz: number; private seen = -1; shell: Shell; private poses = new Map<number, Pose>(); private info: Panelled | null; private luck: number; private drawn = new Set<string>(); /** Latest damage by panel. */ scores: Record<string, number> = {};
  constructor(root: THREE.Object3D, meshes: THREE.Mesh[], shell: Shell, cgHeight: number, cgToFront: number, panels: Panelled | null = null) {
    this.shell = shell; this.dy = -cgHeight; this.dz = cgToFront; this.info = panels; this.luck = (shell.seed ||= Math.random() * 1000 + 1); root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert();
    for (const m of meshes) {
      const part = panels && m.geometry === panels.geo ? panels.part : null, src = m.geometry, g = m.geometry = src.clone(), P = g.attributes.position, n = P.count, toCar = inv.clone().multiply(m.matrixWorld); let k0 = panels ? ready.get(src) : undefined;
      if (!k0) { const base = new Float32Array(n * 3), key = new Map<string, number>(), weld = new Uint32Array(n), N8 = new Uint16Array(n * 8), W8 = new Float32Array(n * 8), N = g.attributes.normal; for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(toCar); base[i * 3] = v.x; base[i * 3 + 1] = v.y; base[i * 3 + 2] = v.z; shell.bind(v.x, v.y - cgHeight, v.z + cgToFront, N8, W8, i * 8); const k = `${part?.[i]},${Math.round(v.x * 2e3)},${Math.round(v.y * 2e3)},${Math.round(v.z * 2e3)},${Math.round(N.getX(i) * 1.5)},${Math.round(N.getY(i) * 1.5)},${Math.round(N.getZ(i) * 1.5)}`; let q = key.get(k); if (q === undefined) key.set(k, q = key.size); weld[i] = q; } k0 = { base, weld, welds: key.size, N: N8, W: W8 }; if (panels) ready.set(src, k0); }
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aDmg', new THREE.BufferAttribute(new Float32Array(n), 1)); if (!g.index) g.setIndex([...Array(n).keys()]); const name = (m.material as THREE.Material).name;
      m.frustumCulled = false; this.skins.push({ mesh: m, ...k0, back: toCar.invert(), fold: !/glass/i.test(name), glass: /glass/i.test(name), index: Uint32Array.from(g.index!.array), part });
      if (part) for (let i = 0; i < n; i++) if (part[i] > 1) { let p = this.poses.get(part[i]); if (!p) { p = { on: true, c: new THREE.Vector3(), t: new THREE.Vector3(), q: new THREE.Quaternion(), flex: FLEX[PANELS[part[i]]] ?? 0.5, hinge: new THREE.Vector3(), swing: new THREE.Quaternion(), verts: [], score: 0 }; this.poses.set(part[i], p); } p.verts.push(i); }
    }
    const s = this.skins.find((q) => q.part); if (s) for (const p of this.poses.values()) { for (const i of p.verts) p.c.add(v.fromArray(s.base, i * 3)); p.c.divideScalar(p.verts.length); }
  }
  private at(x: number, y: number, z: number, out: typeof o) { return this.shell.offset(x, y + this.dy, z + this.dz, out); }

  /** Best rigid motion for a panel, and how badly it is wrenched. */
  private solve(k: number, p: Pose, m: Skin) {
    const b = m.base;
    const id = PANELS[k], step = Math.max(1, Math.floor(p.verts.length / 90)), c = p.c; let n = 0, st = 0; const t = p.t.set(0, 0, 0), L: number[] = []; for (let e = 0; e < p.verts.length; e += step) { const i = p.verts[e] * 3; st += this.shell.moved(m.N, m.W, p.verts[e] * 8, o); L.push(b[i] - c.x, b[i + 1] - c.y, b[i + 2] - c.z, o.x, o.y, o.z); t.x += o.x; t.y += o.y; t.z += o.z; n++; } t.divideScalar(n); st /= n;
    let xx = 1e-4, yy = 1e-4, zz = 1e-4, xy = 0, xz = 0, yz = 0, a = 0, d = 0, f = 0; for (let e = 0; e < L.length; e += 6) { const [x, y, z] = [L[e], L[e + 1], L[e + 2]], ox = L[e + 3] - t.x, oy = L[e + 4] - t.y, oz = L[e + 5] - t.z; xx += y * y + z * z; yy += x * x + z * z; zz += x * x + y * y; xy -= x * y; xz -= x * z; yz -= y * z; a += y * oz - z * oy; d += z * ox - x * oz; f += x * oy - y * ox; }
    v.set(a, d, f).applyMatrix3(M3.set(xx, xy, xz, xy, yy, yz, xz, yz, zz).invert()); const w = Math.min(0.9, v.length()); p.q.setFromAxisAngle(v.normalize(), w); let mis = 0; for (let e = 0; e < L.length; e += 6) { r.set(L[e], L[e + 1], L[e + 2]); v.copy(r).applyQuaternion(p.q).add(t); mis += (v.x - r.x - L[e + 3]) ** 2 + (v.y - r.y - L[e + 4]) ** 2 + (v.z - r.z - L[e + 5]) ** 2; } mis = Math.sqrt(mis / n);
    if (/^(bumper|face)/.test(id)) { let w = 0; for (const i of p.verts) w = Math.max(w, Math.abs(b[i * 3])); const Q = p.bar = [] as number[]; for (const e of [-1, -1 / 3, 1 / 3, 1]) { let z = 0, m = 0; for (const i of p.verts) if (Math.abs(b[i * 3] / w - e) < 0.12) { z += b[i * 3 + 2]; m++; } this.at(e * w * 0.95, c.y, m ? z / m : c.z, A); Q.push(A.x, A.y, A.z); } Q.push(w); }
    // mounts: how far the panel has been pushed relative to the cabin, plus how far it is from keeping its shape
    this.at(0, c.y, this.info!.hood[0] - 0.9, A); const gone = Math.hypot(t.x - A.x, t.y - A.y, t.z - A.z), door = id.startsWith('door'); p.score = Math.max(p.score, door ? mis * 1.6 + st * 0.9 + gone * 0.35 : id.startsWith('mirror') ? gone + st : gone * 0.55 + mis * 0.9); this.scores[id] = +p.score.toFixed(3);
  }
  private swing(k: number, p: Pose) {
    const id = PANELS[k], h = HOLD[id]; p.swing.identity(); if (!h) return; const luck = ((this.luck * (k * 7.13 + 1)) % 1) * 0.5 + 0.75, off = this.shell.off; if (p.score * luck > h[1]) off.add(id); if (off.has(id)) return; const s = clamp((p.score * luck - h[0]) / (h[1] - h[0]), 0, 1); if (!s) return;
    const { lid, doors } = this.info!; if (id.startsWith('bumper')) { const side = p.t.x * (id === 'bumperF' ? 1 : -1) + (luck - 1) * 0.1 > 0 ? 1 : -1; p.hinge.set(side * 0.7, p.c.y + 0.05, p.c.z); p.swing.setFromAxisAngle(Z, side * Math.min(0.2, (p.c.y - 0.14) / 1.5) * s ** 0.7); } // one end drops
    else if (id === 'lid') { p.hinge.set(0, p.c.y, lid[0]); p.swing.setFromAxisAngle(X, s * 0.75); } else if (id.startsWith('door')) { const D = doors.find((q) => q.id === id)!; p.hinge.set(p.c.x, 0, D.z0); p.swing.setFromAxisAngle(Y, -D.side * (s > 0.35 ? 0.15 + s * 0.8 : s * 0.12)); } }

  /** True when anything moved. Panels torn off since last time are added to `fallen`. */
  update(fallen?: Fallen[]) {
    const S = this.shell; if (S.version === this.seen) return false; const first = this.seen < 0; this.seen = S.version; const main = this.skins.find((q) => q.part), had = first ? new Set(S.off) : null;
    if (main) for (const [k, p] of this.poses) { if (this.drawn.has(PANELS[k])) continue; this.solve(k, p, main); this.swing(k, p); }
    let hx = 0, hl = 1, z0 = 0; const hood = this.poses.get(PANELS.indexOf('hood')); if (hood && this.info) { z0 = this.info.hood[0]; hl = this.info.hood[1] - z0; this.at(0, hood.c.y, this.info.hood[1], A); this.at(0, hood.c.y, z0, B); const c = clamp(B.z - A.z, 0, hl * 0.8); hx = Math.min(0.46, 0.5 * Math.sqrt(hl * hl - (hl - c) ** 2)); }
    for (const p of this.skins) {
      const g = p.mesh.geometry, P = g.attributes.position.array as Float32Array, N = g.attributes.normal.array as Float32Array, D = g.attributes.aDmg.array as Float32Array, b = p.base, n = D.length, M = p.back;
      for (let i = 0; i < n; i++) {
        const x = b[i * 3], y = b[i * 3 + 1], z = b[i * 3 + 2]; let st = S.moved(p.N, p.W, i * 8, o), X = x + o.x, Y = y + o.y, Z = z + o.z, amp = 1; const id = p.part ? p.part[i] : 0, q = id > 1 ? this.poses.get(id)! : null;
        if (q === hood && hood) { // a bonnet keeps its length: when the nose is pushed back it buckles up along a line across the middle
          const t = clamp((z - z0) / hl, 0, 1), line = 0.54 + 0.05 * tri(x * 0.9 + this.luck), up = t < line ? t / line : (1 - t) / (1 - line), F = 0.2; X = X * F + (1 - F) * (x + B.x + (A.x - B.x) * t); Y = Y * F + (1 - F) * (y + B.y + (A.y - B.y) * t) + hx * up + Math.min(0.03, hx * 0.3) * t; Z = Z * F + (1 - F) * (z + B.z + (A.z - B.z) * t); st = Math.max(st * 0.3, hx * 0.35 * Math.max(0, 1 - Math.abs(t - line) * 10)); amp = 0.7; }
        else if (q?.bar) { // bumpers and nose panels stay straight and kink, rather than waving
          const u = clamp((x / q.bar[12] + 1) * 1.5, 0, 2.9999), e = Math.floor(u), f = u - e, B4 = q.bar, F = 0.12; X = x + F * o.x + (1 - F) * (B4[e * 3] * (1 - f) + B4[e * 3 + 3] * f); Y = y + F * o.y + (1 - F) * (B4[e * 3 + 1] * (1 - f) + B4[e * 3 + 4] * f); Z = z + F * o.z + (1 - F) * (B4[e * 3 + 2] * (1 - f) + B4[e * 3 + 5] * f); if (q.swing.w < 0.99999) { r.set(X, Y, Z).sub(q.hinge).applyQuaternion(q.swing).add(q.hinge); X = r.x; Y = Math.max(0.03, r.y); Z = r.z; } amp = 0.25; }
        else if (q) { r.set(x, y, z).sub(q.c).applyQuaternion(q.q).add(q.c).add(q.t); X = r.x + (X - r.x) * q.flex; Y = r.y + (Y - r.y) * q.flex; Z = r.z + (Z - r.z) * q.flex; if (q.swing.w < 0.99999) { r.set(X, Y, Z).sub(q.hinge).applyQuaternion(q.swing).add(q.hinge); X = r.x; Y = Math.max(0.03, r.y); Z = r.z; } amp = 0.6; }
        const k = Math.max(0, st - 0.014); if (k > 0 && p.fold && id !== 1) { const c = crease(x, y, z) * Math.min(0.06, k * 0.6) * amp, l = Math.hypot(x, y - 0.5, z + 1.3) || 1; X += c * x / l * 1.6; Y += c * 0.7; Z += c * (z + 1.3) / l; }
        if (p.glass && this.info) for (const d of this.info.doors) if (x * d.side > 0.3 && z < d.z0 && z > d.z1 && S.off.has(d.id)) st = 0.4; // a door takes its window with it
        v.set(X, Y, Z).applyMatrix4(M); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; D[i] = st;
      }
      const ix = p.index, W = new Float32Array(p.welds * 3), w = p.weld; for (let t = 0; t < ix.length; t += 3) { const a = ix[t] * 3, c = ix[t + 1] * 3, d = ix[t + 2] * 3, ux = P[c] - P[a], uy = P[c + 1] - P[a + 1], uz = P[c + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (let e = 0; e < 3; e++) { const k = w[ix[t + e]] * 3; W[k] += nx; W[k + 1] += ny; W[k + 2] += nz; } }
      for (let i = 0; i < n; i++) { const k = w[i] * 3, l = Math.hypot(W[k], W[k + 1], W[k + 2]) || 1; N[i * 3] = W[k] / l; N[i * 3 + 1] = W[k + 1] / l; N[i * 3 + 2] = W[k + 2] / l; }
      if (p.part && [...S.off].some((q) => !this.drawn.has(q))) { for (const id of S.off) if (!this.drawn.has(id)) { this.drawn.add(id); const k = PANELS.indexOf(id as PanelId), take = p.index.filter((_, i) => p.part![p.index[i - i % 3]] === k); if (fallen && !had?.has(id) && take.length) fallen.push({ id: id as PanelId, geo: piece(g, take), mat: p.mesh.material as THREE.Material }); p.index = p.index.filter((_, i, a) => p.part![a[i - i % 3]] !== k); } g.setIndex(new THREE.BufferAttribute(p.index, 1)); }
      for (const q of ['position', 'normal', 'aDmg']) g.attributes[q].needsUpdate = true;
    }
    return true;
  }
  dispose() { for (const p of this.skins) p.mesh.geometry.dispose(); }
}
const M3 = new THREE.Matrix3(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
/** Copy some triangles out into a mesh of their own. */
function piece(g: THREE.BufferGeometry, ix: Uint32Array) { const key = new Map<number, number>(), idx: number[] = []; for (const i of ix) { let n = key.get(i); if (n === undefined) key.set(i, n = key.size); idx.push(n); } const G = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['normal', 3], ['uv', 2], ['aDmg', 1]] as const) { const src = g.attributes[k].array, a = new Float32Array(key.size * s); for (const [i, n] of key) for (let e = 0; e < s; e++) a[n * s + e] = src[i * s + e]; G.setAttribute(k, new THREE.BufferAttribute(a, s)); } G.setIndex(idx); return G; }
