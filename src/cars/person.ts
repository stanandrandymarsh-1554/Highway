import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SKIN = [0xc58f6c, 0x8a5a3c, 0xe0b090, 0x5c3a27, 0xb57b52], SHIRT = [0x2f4a63, 0xb8b2a4, 0x7c2d26, 0x39543f, 0x222428, 0xc7a14a, 0x8f9aa6], PANTS = [0x26303f, 0x3a3530, 0x6d6250, 0x1b1c1f], HAIR = [0x1a120d, 0x3b2616, 0x7b5a31, 0x8d8b88, 0x0d0c0c];
const part = (g: THREE.BufferGeometry, c: number, sx = 1, sy = 1, sz = 1, x = 0, y = 0, z = 0, rx = 0, rz = 0) => { g.scale(sx, sy, sz); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); g.translate(x, y, z); const q = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) q.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const cap = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 4, 10), ball = (r: number) => new THREE.SphereGeometry(r, 14, 10);
const limb = (a: THREE.Vector3, b: THREE.Vector3, r: number, c: number) => { const d = b.clone().sub(a), g = part(cap(r, d.length()), c); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return g; };
export const personMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });

function head(v: number) { const sk = SKIN[v % 5], h = HAIR[(v * 3 + 1) % 5], parts = [part(ball(0.1), sk, 0.92, 1.22, 1.05, 0, 0.12, 0), part(ball(0.03), sk, 0.7, 0.9, 1, 0, 0.1, 0.105), part(cap(0.052, 0.07), sk, 1, 1, 1, 0, 0, -0.01), part(ball(0.107), h, 0.98, 1.1, 1.05, 0, 0.158, -0.022)];
  for (const s of [1, -1]) parts.push(part(ball(0.024), sk, 0.5, 1, 0.8, s * 0.094, 0.115, 0)); if (v % 3 === 0) { for (const s of [1, -1]) parts.push(part(ball(0.03), 0x08090a, 1, 0.75, 0.4, s * 0.038, 0.135, 0.094)); } else for (const s of [1, -1]) parts.push(part(ball(0.011), 0x15110e, 1, 1, 0.6, s * 0.036, 0.135, 0.098));
  if (v % 4 === 1) { parts.push(part(ball(0.115), SHIRT[(v * 5) % 7], 1, 0.85, 1.08, 0, 0.185, -0.012)); parts.push(part(new THREE.CylinderGeometry(0.09, 0.095, 0.012, 14), SHIRT[(v * 5) % 7], 0.95, 1, 1, 0, 0.185, 0.085)); } if (v % 5 === 2) parts.push(part(ball(0.1), h, 1, 1.35, 0.6, 0, 0.08, -0.07)); return mergeGeometries(parts)!; }
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), cacheS = new Map<number, { torso: THREE.BufferGeometry; head: THREE.BufferGeometry }>();

/** Seated driver, origin at the hip; hands reach the wheel. */
export function driver(v: number, reach = [0, 0.24, 0.42]) {
  let c = cacheS.get(v); if (!c) { const sh = SHIRT[(v * 2 + 1) % 7], sk = SKIN[v % 5], pa = PANTS[v % 4], sleeve = v % 2 ? sh : sk; const p = [part(cap(0.155, 0.3), sh, 1.12, 1, 0.72, 0, 0.27, -0.09, -0.22)];
    for (const s of [1, -1]) { const S = V(s * 0.2, 0.45, -0.12), H = V(s * 0.15 + reach[0], reach[1] + 0.03, reach[2] - 0.03), E = V(s * 0.27, 0.2, 0.13); p.push(limb(S, E, 0.05, sh), limb(E, H, 0.036, sleeve), part(ball(0.045), sk, 0.8, 1, 1, H.x, H.y, H.z), limb(V(s * 0.1, 0.03, 0), V(s * 0.13, 0.12, 0.42), 0.075, pa), limb(V(s * 0.13, 0.12, 0.42), V(s * 0.12, -0.2, 0.7), 0.055, pa)); }
    c = { torso: mergeGeometries(p)!, head: head(v) }; cacheS.set(v, c); }
  const g = new THREE.Group(), t = new THREE.Mesh(c.torso, personMat), h = new THREE.Mesh(c.head, personMat); h.position.set(0, 0.55, -0.12); g.add(t, h); return { group: g, head: h, torso: t };
}
