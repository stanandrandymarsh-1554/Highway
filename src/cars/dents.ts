import * as THREE from 'three';
import type { Shell } from '../physics/shell.ts';

interface Panel { mesh: THREE.Mesh; base: Float32Array; toCar: THREE.Matrix4; back: THREE.Matrix4; weld: Uint32Array; welds: number; fold: boolean }
const v = new THREE.Vector3(), o = { x: 0, y: 0, z: 0 };
/** Sharp creases rather than smooth waves, the way sheet metal folds. */
const crease = (x: number, y: number, z: number) => { const t = (a: number) => Math.abs(((a % 1) + 1) % 1 - 0.5) * 4 - 1; return t(z * 3.1 + y * 1.3 + Math.sin(x * 5) * 0.2) * 0.55 + t(x * 2.7 - z * 1.9 + y * 2.1) * 0.3 + t(y * 4.3 + x * 3.7 + z * 5.1) * 0.25; };

/** Bends a car's drawn bodywork to follow its crash structure. `dy`, `dz` take model space to the structure's space. */
export class Dents {
  private panels: Panel[] = []; private root: THREE.Object3D; private dy: number; private dz: number; private seen = -1; shell: Shell;
  constructor(root: THREE.Object3D, meshes: THREE.Mesh[], shell: Shell, cgHeight: number, cgToFront: number) {
    this.root = root; this.shell = shell; this.dy = -cgHeight; this.dz = cgToFront; root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert();
    for (const m of meshes) {
      const g = m.geometry = m.geometry.clone(), P = g.attributes.position, n = P.count, base = new Float32Array(n * 3), toCar = inv.clone().multiply(m.matrixWorld), key = new Map<string, number>(), weld = new Uint32Array(n);
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(toCar); base[i * 3] = v.x; base[i * 3 + 1] = v.y; base[i * 3 + 2] = v.z; const N = g.attributes.normal, k = `${Math.round(v.x * 2e3)},${Math.round(v.y * 2e3)},${Math.round(v.z * 2e3)},${Math.round(N.getX(i) * 1.5)},${Math.round(N.getY(i) * 1.5)},${Math.round(N.getZ(i) * 1.5)}`; let q = key.get(k); if (q === undefined) key.set(k, q = key.size); weld[i] = q; }
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aDmg', new THREE.BufferAttribute(new Float32Array(n), 1)); if (!g.index) g.setIndex([...Array(n).keys()]);
      m.frustumCulled = false; this.panels.push({ mesh: m, base, toCar, back: toCar.clone().invert(), weld, welds: key.size, fold: !/Glass|glass/.test((m.material as THREE.Material).name) });
    }
  }
  /** True when anything moved. */
  update() {
    const S = this.shell; if (S.version === this.seen) return false; this.seen = S.version;
    for (const p of this.panels) {
      const g = p.mesh.geometry, P = g.attributes.position.array as Float32Array, N = g.attributes.normal.array as Float32Array, D = g.attributes.aDmg.array as Float32Array, b = p.base, n = D.length, B = p.back, ix = g.index!.array;
      for (let i = 0; i < n; i++) {
        const x = b[i * 3], y = b[i * 3 + 1], z = b[i * 3 + 2], st = S.offset(x, y + this.dy, z + this.dz, o), k = Math.max(0, st - 0.012); let X = x + o.x, Y = y + o.y, Z = z + o.z;
        if (k > 0 && p.fold) { const c = crease(x, y, z) * Math.min(0.045, k * 0.42), l = Math.hypot(x, y - 0.5, z + 1.3) || 1; X += c * x / l * 1.6; Y += c * 0.7; Z += c * (z + 1.3) / l; }
        v.set(X, Y, Z).applyMatrix4(B); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; D[i] = st;
      }
      const A = new Float32Array(p.welds * 3), w = p.weld; for (let t = 0; t < ix.length; t += 3) { const a = ix[t] * 3, c = ix[t + 1] * 3, d = ix[t + 2] * 3, ux = P[c] - P[a], uy = P[c + 1] - P[a + 1], uz = P[c + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const q of [ix[t], ix[t + 1], ix[t + 2]]) { const k = w[q] * 3; A[k] += nx; A[k + 1] += ny; A[k + 2] += nz; } }
      for (let i = 0; i < n; i++) { const k = w[i] * 3, l = Math.hypot(A[k], A[k + 1], A[k + 2]) || 1; N[i * 3] = A[k] / l; N[i * 3 + 1] = A[k + 1] / l; N[i * 3 + 2] = A[k + 2] / l; }
      for (const q of ['position', 'normal', 'aDmg']) g.attributes[q].needsUpdate = true;
    }
    return true;
  }
  dispose() { for (const p of this.panels) p.mesh.geometry.dispose(); void this.root; }
}
