import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Design } from './designs.ts';

const cache = new Map<string, THREE.BufferGeometry>();
let mats: THREE.Material[] | null = null;
export function wheelMaterials(env: THREE.Texture | null) { return mats ||= [new THREE.MeshStandardMaterial({ color: 0x131313, roughness: 0.93 }), new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.32, envMap: env, envMapIntensity: 0.6, side: THREE.DoubleSide })]; }

/** Unit: real size, axle along x, outside face towards +x. */
export function wheelGeometry(d: Design): THREE.BufferGeometry {
  const k = d.wheel + d.R + d.tw; const hit = cache.get(k); if (hit) return hit; const R = d.R, w = d.tw, rr = R * ({ steel: 0.64, alloy5: 0.72, multi: 0.7, muscle: 0.62, truck: 0.64, mesh: 0.76 }[d.wheel]), V2 = (r: number, x: number) => new THREE.Vector2(r, x);
  const tyre = new THREE.LatheGeometry([V2(rr, -w * 0.42), V2(rr + 0.012, -w * 0.47), V2((R + rr) / 2, -w * 0.535), V2(R - 0.02, -w * 0.49), V2(R - 0.004, -w * 0.42), V2(R, -w * 0.3), V2(R, -w * 0.13), V2(R - 0.008, -w * 0.12), V2(R - 0.008, -w * 0.09), V2(R, -w * 0.08), V2(R, w * 0.08), V2(R - 0.008, w * 0.09), V2(R - 0.008, w * 0.12), V2(R, w * 0.13), V2(R, w * 0.3), V2(R - 0.004, w * 0.42), V2(R - 0.02, w * 0.49), V2((R + rr) / 2, w * 0.535), V2(rr + 0.012, w * 0.47), V2(rr, w * 0.42)], 40);
  const paint = (g: THREE.BufferGeometry, c: number) => { const q = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) q.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (!g.index) g.setIndex([...Array(n).keys()]); return g; };
  const parts: THREE.BufferGeometry[] = [], lathe = (p: THREE.Vector2[], c: number, s = 36) => parts.push(paint(new THREE.LatheGeometry(p, s), c)), silver = 0xa9adb0, dark = 0x1b1c1e;
  const face = d.wheel === 'steel' ? silver : d.wheel === 'mesh' ? 0x222326 : d.wheel === 'muscle' ? 0xc9cbcc : 0x9ea2a6;
  lathe([V2(rr, w * 0.43), V2(rr - 0.008, w * 0.44), V2(rr - 0.018, w * 0.38), V2(rr - 0.028, w * 0.1), V2(rr - 0.03, -w * 0.4)], d.wheel === 'mesh' ? 0x2a2b2e : silver); // barrel
  lathe([V2(rr * 0.76, w * 0.04), V2(0.05, w * 0.04)], 0x55585b); // disc
  const spoke = (a: number, wi: number, wo: number, t: number, y0: number, y1: number, c = face) => { const s = new THREE.Shape(); s.moveTo(-wi, 0.03); s.lineTo(-wo, rr - 0.015); s.lineTo(wo, rr - 0.015); s.lineTo(wi, 0.03); const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 1 }); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const r = p.getY(i) / rr; p.setZ(i, p.getZ(i) + y0 + (y1 - y0) * r * r - t); } g.computeVertexNormals(); g.rotateX(-Math.PI / 2); g.rotateY(a); g.deleteAttribute('uv'); parts.push(paint(g, c)); };
  if (d.wheel === 'steel') { const N = 48, g = new THREE.LatheGeometry([V2(rr - 0.012, w * 0.4), V2(rr * 0.9, w * 0.44), V2(rr * 0.62, w * 0.4), V2(rr * 0.4, w * 0.46), V2(rr * 0.18, w * 0.47), V2(0.001, w * 0.46)], N); parts.push(paint(g, silver)); for (let i = 0; i < 9; i++) { const h = new THREE.CircleGeometry(rr * 0.085, 10); h.scale(0.75, 1.5, 1); h.translate(0, rr * 0.75, 0); h.rotateX(-Math.PI / 2); h.translate(0, w * 0.435, 0); h.rotateY(i / 9 * 6.283); parts.push(paint(h, 0x0a0a0a)); } }
  else { const n = { alloy5: 5, multi: 10, muscle: 5, truck: 6, mesh: 10 }[d.wheel as 'alloy5']; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; if (d.wheel === 'mesh') { spoke(a - 0.09, 0.012, 0.011, 0.025, w * 0.3, w * 0.42); spoke(a + 0.13, 0.012, 0.011, 0.025, w * 0.3, w * 0.42); } else if (d.wheel === 'alloy5') spoke(a, 0.03, 0.024, 0.03, w * 0.32, w * 0.42); else if (d.wheel === 'muscle') spoke(a, 0.026, 0.046, 0.035, w * 0.16, w * 0.3); else if (d.wheel === 'truck') spoke(a, 0.034, 0.05, 0.035, w * 0.3, w * 0.36); else spoke(a, 0.018, 0.013, 0.025, w * 0.3, w * 0.41); }
    lathe([V2(rr * 0.27, w * 0.2), V2(rr * 0.25, w * 0.34), V2(rr * 0.13, w * 0.36), V2(rr * 0.12, w * 0.4), V2(0.001, w * 0.41)], d.wheel === 'mesh' ? dark : face, 20); if (d.wheel === 'muscle') lathe([V2(rr + 0.003, w * 0.43), V2(rr - 0.012, w * 0.45)], 0xe5e5e5); }
  for (const g of parts) for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(n)) g.deleteAttribute(n);
  const rim = mergeGeometries(parts)!; tyre.deleteAttribute('uv'); paint(tyre, 0); const g = mergeGeometries([tyre, rim], true)!; g.rotateZ(-Math.PI / 2); cache.set(k, g); return g;
}
