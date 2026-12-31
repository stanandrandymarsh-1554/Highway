import type { Solid } from '../physics/crash.ts';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { centerX, headingAt, height, noise, nearestStop, nearestLot, nearestTrap, INNER, OUTER, LOT } from './road.ts';
import { mulberry } from './ground-material.ts';
import { boulders, maps } from './surfaces.ts';

const col = (g: THREE.BufferGeometry, r: number, gg: number, b: number, fn?: (x: number, y: number, z: number) => number) => {
  const p = g.attributes.position, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = fn ? fn(p.getX(i), p.getY(i), p.getZ(i)) : 1; a[i * 3] = r * k; a[i * 3 + 1] = gg * k; a[i * 3 + 2] = b * k; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
};

/** Crossed cards cut from baked renders of a scanned shrub. dry picks the straw half of the sheet. */
function shrubGeo(dry: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) { const g = new THREE.PlaneGeometry(1.7, 1.55), u = g.attributes.uv, k = i % 2; for (let j = 0; j < 4; j++) u.setXY(j, (dry ? 0.5 : 0) + k * 0.25 + 0.002 + u.getX(j) * 0.246, u.getY(j) * 0.496 + 0.002); g.translate(0, 0.7, 0); g.rotateX((i > 1 ? 1 : -1) * 0.12); g.rotateY(i * Math.PI / 4 + 0.2); const n = g.attributes.normal, p = g.attributes.position; for (let j = 0; j < 4; j++) { const v = new THREE.Vector3(p.getX(j), 0.9, p.getZ(j)).normalize(); n.setXYZ(j, v.x, v.y, v.z); } parts.push(g); }
  return mergeGeometries(parts)!;
}
/** Boulder material: the seamless rock map projected from three sides, so any size or turn works without seams. */
function rockMat() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  m.onBeforeCompile = (s) => { s.uniforms.tR = { value: maps.rock }; s.uniforms.tRn = { value: maps.rockN };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO, vON;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position * length(instanceMatrix[1].xyz) + instanceMatrix[3].y * 0.13; vON = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tR, tRn; varying vec3 vO, vON; vec3 rB;').replace('#include <color_fragment>', `
      vec3 w = pow(abs(normalize(vON)), vec3(3.0)); w /= w.x + w.y + w.z; vec3 q = vO / 1.3; vec3 rc = texture2D(tR, q.zy).rgb * w.x + texture2D(tR, q.xz).rgb * w.y + texture2D(tR, q.xy).rgb * w.z, rn = texture2D(tRn, q.zy).rgb * w.x + texture2D(tRn, q.xz).rgb * w.y + texture2D(tRn, q.xy).rgb * w.z;
      vec3 r4 = texture2D(tR, q.xz * 0.21 + q.y * 0.1).rgb; float v = clamp(vColor.r, 0.0, 1.3); diffuseColor.rgb = vec3(0.56, 0.315, 0.185) * rc / 0.225 * mix(vec3(1.0), r4 / 0.225, 0.4) * v * v * (0.65 + 0.7 * rn.b); rB = vec3(rn.r - 0.5, 0.0, 0.5 - rn.g) * 1.3;`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(rB, 0.0)).xyz);'); };
  return m;
}
function saguaroGeo(seed: number) {
  const r = mulberry(seed), parts: THREE.BufferGeometry[] = [];
  const limb = (pts: THREE.Vector3[], rad: number) => {
    const curve = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(curve, 14, rad, 18, false), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { // ribs + rounded tips
      const rib = Math.cos(uv.getY(i) * Math.PI * 2 * 9) * 0.07 * rad, u = uv.getX(i), taper = u > 0.9 ? Math.sqrt(Math.max(0, 1 - ((u - 0.9) / 0.1) ** 2)) - 1 : 0, k = rib + taper * rad;
      p.setXYZ(i, p.getX(i) + n.getX(i) * k, p.getY(i) + n.getY(i) * k, p.getZ(i) + n.getZ(i) * k);
    }
    g.computeVertexNormals(); parts.push(col(g, 0.17, 0.215, 0.1, (_x, y) => 0.75 + 0.4 * Math.min(1, y / 4))); };
  const H = 4.2 + r() * 1.6; limb([new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0.03, H * 0.5, 0), new THREE.Vector3(0, H, 0.04)], 0.25);
  const arms = 1 + Math.floor(r() * 3); for (let i = 0; i < arms; i++) { const a = i * 2.4 + r(), y = H * (0.32 + r() * 0.22), o = 0.7 + r() * 0.25, t = H * (0.68 + r() * 0.28), c = Math.cos(a), s = Math.sin(a); limb([new THREE.Vector3(0, y, 0), new THREE.Vector3(c * o * 0.7, y + 0.08, s * o * 0.7), new THREE.Vector3(c * o, y + 0.55, s * o), new THREE.Vector3(c * o, t, s * o)], 0.16); }
  return mergeGeometries(parts)!;
}
function poleGeo() {
  const a = new THREE.CylinderGeometry(0.12, 0.17, 11, 8); a.translate(0, 5.2, 0); const b = new THREE.BoxGeometry(2.6, 0.13, 0.11); b.translate(0, 10, 0);
  const parts = [a.toNonIndexed(), b.toNonIndexed()]; for (const x of [-1.15, 0, 1.15]) { const i = new THREE.CylinderGeometry(0.05, 0.06, 0.2, 6); i.translate(x, 10.17, 0); parts.push(i.toNonIndexed()); }
  return col(mergeGeometries(parts)!, 0.2, 0.145, 0.1);
}
function postGeo() { const a = new THREE.BoxGeometry(0.09, 1.15, 0.03); a.translate(0, 0.52, 0); col(a, 0.5, 0.48, 0.44); const b = new THREE.BoxGeometry(0.075, 0.13, 0.045); b.translate(0, 0.98, 0); col(b, 1.6, 1.5, 1.3); return mergeGeometries([a, b])!; }

function signTexture(kind: number) {
  const c = document.createElement('canvas'); c.width = 256; c.height = kind === 0 ? 320 : 128; const g = c.getContext('2d')!; const W = c.width, H = c.height;
  g.fillStyle = kind === 0 ? '#e9e7df' : '#0d5a3a'; g.fillRect(0, 0, W, H); g.strokeStyle = kind === 0 ? '#1b1b1b' : '#e9e7df'; g.lineWidth = 6; g.beginPath(); g.roundRect(9, 9, W - 18, H - 18, 14); g.stroke();
  g.fillStyle = g.strokeStyle; g.textAlign = 'center';
  if (kind === 0) { g.font = '700 50px Arial, sans-serif'; g.fillText('SPEED', W / 2, 74); g.fillText('LIMIT', W / 2, 124); g.font = '700 150px Arial, sans-serif'; g.fillText('75', W / 2, 270); }
  else { g.font = '700 34px Arial, sans-serif'; g.fillText('GAS  ·  FOOD', W / 2, 56); g.fillText('NEXT RIGHT', W / 2, 100); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export interface PropSet { [k: string]: THREE.Matrix4[] }
const CHUNK = 256;

export class Props {
  group = new THREE.Group(); meshes: Record<string, THREE.InstancedMesh> = {}; wires: THREE.LineSegments; private wirePos: Float32Array;
  constructor() {
    const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true, ...o });
    const add = (k: string, g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], n: number) => { const i = new THREE.InstancedMesh(g, m, n); i.frustumCulled = false; i.count = 0; this.meshes[k] = i; this.group.add(i); };
    const bm = new THREE.MeshStandardMaterial({ color: new THREE.Color(2.1, 2.0, 1.8), map: maps.shrubs, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 });
    bm.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;').replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.a *= 1.0 + 0.5 * clamp(log2(max(length(dFdx(vMapUv)), length(dFdy(vMapUv))) * 1024.0), 0.0, 3.0);`); }; // light both faces from above, and keep far bushes from thinning out
    add('bushA', shrubGeo(false), bm, 3600); add('bushB', shrubGeo(true), bm, 3600);
    const rm = rockMat(); add('rock', boulders[1], rm, 800); add('rockBig', boulders[0], rm, 90); add('cactusA', saguaroGeo(4), std({ roughness: 0.8 }), 140); add('cactusB', saguaroGeo(21), std({ roughness: 0.8 }), 140);
    add('pole', poleGeo(), std({}), 80); add('post', postGeo(), std({ roughness: 0.5 }), 160);
    const back = new THREE.MeshStandardMaterial({ color: 0x8d8d88, metalness: 0.7, roughness: 0.5 });
    for (let k = 0; k < 2; k++) { const face = new THREE.MeshStandardMaterial({ map: signTexture(k), roughness: 0.55 }); const w = k ? 4.2 : 1.5, h = k ? 2.1 : 1.9, g = new THREE.BoxGeometry(w, h, 0.03); g.translate(0, 2.2 + h / 2, 0); add('sign' + k, g, [back, back, back, back, back, face], 12); }
    const leg = new THREE.BoxGeometry(0.08, 3.4, 0.06); leg.translate(0, 1.2, 0.05); add('leg', leg, back, 40);
    const L = 20 * 4 * 3 * 8 * 2; this.wirePos = new Float32Array(L * 3); const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(this.wirePos, 3));
    this.wires = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x1b1713, transparent: true, opacity: 0.55 })); this.wires.frustumCulled = false; this.group.add(this.wires);
  }

  /** Deterministic scatter for a chunk, in chunk-local coordinates (z from 0, x relative to world x0). */
  static scatter(ci: number, x0: number): PropSet {
    const r = mulberry(ci * 7919 + 13), z0 = ci * CHUNK, out: PropSet = {}, q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
    const trap = nearestTrap(z0 + CHUNK / 2); // kept clear for a patrol car
    const put = (k: string, d: number, z: number, scale: number, rot = r() * 6.28, tilt = 0, sink = 0) => {
      const wz = z0 + z; { const L = nearestLot(wz); if (d * L.side > OUTER && Math.abs(d) < OUTER + LOT.depth + 16 && Math.abs(wz - L.z) < LOT.half + LOT.ramp + 6) return; if (Math.abs(wz - trap.z) < 8 && Math.abs(d - trap.d) < 5 && k !== 'leg' && k.slice(0, 4) !== 'sign') return; } const x = centerX(wz) + d / Math.cos(headingAt(wz)); e.set((r() - 0.5) * tilt, rot, (r() - 0.5) * tilt); q.setFromEuler(e); s.set(scale * (0.9 + r() * 0.2), scale, scale * (0.9 + r() * 0.2)); p.set(x - x0, height(x, wz) - sink, z);
      (out[k] ||= []).push(new THREE.Matrix4().compose(p, q, s)); };
    const side = () => (r() < 0.5 ? -1 : 1), far = (a: number, b: number) => a + (b - a) * Math.pow(r(), 1.7);
    for (let i = 0; i < 430; i++) { const d = side() * far(OUTER + 3.5, 460), z = r() * CHUNK; if (noise((z0 + z) / 45, d / 45) < 0.36) continue; put(r() < 0.6 ? 'bushA' : 'bushB', d, z, 0.45 + r() * r() * 1.25, undefined, 0.15, 0.04); }
    for (let i = 0; i < 9; i++) put(r() < 0.3 ? 'bushA' : 'bushB', (r() - 0.5) * (INNER - 2) * 2, r() * CHUNK, 0.3 + r() * 0.35, undefined, 0.2);
    for (let i = 0; i < 30; i++) put('rock', side() * far(OUTER + 6, 260), r() * CHUNK, 0.08 + r() ** 4 * 0.75, undefined, 0.9, 0.05);
    for (let i = 0; i < 5; i++) { const d = side() * (OUTER + 12 + r() * 100), z = r() * CHUNK, S = 0.8 + r() * r() * 2.2; put('rockBig', d, z, S, undefined, 0.5, S * 0.18); for (let k = 0; k < 5; k++) put('rock', d + (r() - 0.5) * 9 * S, Math.min(CHUNK - 1, Math.max(0, z + (r() - 0.5) * 9 * S)), S * (0.12 + r() * 0.35), undefined, 1.5, 0.05); }
    for (let i = 0; i < 60; i++) { const d = side() * (130 + r() * 620), z = r() * CHUNK, wz = z0 + z, x = centerX(wz) + d / Math.cos(headingAt(wz)), rise = Math.abs(height(x + 7, wz) - height(x - 7, wz)) + Math.abs(height(x, wz + 7) - height(x, wz - 7)); if (rise > 3.5) { const S = 0.9 + r() * r() * 4.2; put('rock', d, z, S, undefined, 1.2, S * 0.3); } } // fallen blocks under the cliffs
    for (let i = 0; i < 10; i++) if (r() < 0.75) put(r() < 0.5 ? 'cactusA' : 'cactusB', side() * far(OUTER + 14, 300), r() * CHUNK, 0.65 + r() * 0.5, undefined, 0.05);
    for (let z = 0; z < CHUNK; z += 64) { put('pole', -(OUTER + 66), z, 1, headingAt(z0 + z)); put('post', -(OUTER + 0.9), z + 20, 1, headingAt(z0 + z)); put('post', OUTER + 0.9, z + 52, 1, headingAt(z0 + z)); }
    const m = ((ci % 9) + 9) % 9;
    const st = nearestStop(z0 + 550).z - 420 - z0; // exit sign before each stop
    for (const [k, z] of [['sign0', m % 3 === 2 ? 100 : -1], ['sign1', st]] as const) if (z >= 0 && z < CHUNK) { const h = headingAt(z0 + z), d = -(OUTER + (k === 'sign0' ? 2 : 4)); put(k, d, z, 1, h); for (const o of k === 'sign0' ? [0] : [-1.3, 1.3]) put('leg', d + o, z + 0.05, 1, h); }
    return out;
  }

  /** What in a chunk is hard enough to matter in a crash. Thin posts and cacti give way. */
  static solids(p: PropSet, x0: number, z0: number): Solid[] {
    const o: Solid[] = [], K: Record<string, [number, number, number?]> = { pole: [0.16, 11, 34000], cactusA: [0.27, 4.5, 5200], cactusB: [0.27, 4.5, 5200], post: [0.05, 1.1, 160], leg: [0.05, 2.8, 420], rock: [1, 1], rockBig: [1, 1] }; for (const b of boulders) if (!b.boundingBox) b.computeBoundingBox(); const bb = boulders[0].boundingBox!, rr = (bb.max.x - bb.min.x + bb.max.z - bb.min.z) / 4 * 0.84;
    for (const k in K) for (const m of p[k] ?? []) { const e = m.elements, S = Math.hypot(e[4], e[5], e[6]), rock = k[0] === 'r', r = rock ? rr * S : K[k][0] * S; if (rock && S * bb.max.y < 0.28) continue; o.push({ x: e[12] + x0, z: e[14] + z0, y0: e[13] - 0.1, y1: e[13] + (rock ? bb.max.y * S * 0.85 : K[k][1] * S), yaw: 0, hw: 0, hl: 0, r, holds: K[k][2], ref: { k, m } }); } return o; }

  /** Fill the instance buffers from the live chunks; offsets are relative to the floating origin. */
  rebuild(chunks: { ci: number; x0: number; props: PropSet }[], ox: number, oz: number) {
    const m = new THREE.Matrix4(); for (const k in this.meshes) this.meshes[k].count = 0;
    for (const c of chunks) for (const k in c.props) { const I = this.meshes[k]; for (const src of c.props[k]) { if (I.count >= I.instanceMatrix.count) break; m.copy(src); m.elements[12] += c.x0 - ox; m.elements[14] += c.ci * CHUNK - oz; I.setMatrixAt(I.count++, m); } }
    for (const k in this.meshes) this.meshes[k].instanceMatrix.needsUpdate = true;
    // power lines sagging between poles
    let n = 0; const P = this.wirePos, top = (z: number, off: number) => { const h = headingAt(z), d = -(OUTER + 66), cx = centerX(z) + d / Math.cos(h); return [cx + Math.cos(h) * off - ox, height(cx, z) + 10.2, z - Math.sin(h) * off - oz]; };
    for (const c of chunks) for (let z = c.ci * CHUNK; z < (c.ci + 1) * CHUNK; z += 64) for (const off of [-1.15, 0, 1.15]) { const a = top(z, off), b = top(z + 64, off); for (let i = 0; i < 8; i++) for (const t of [i / 8, (i + 1) / 8]) { if (n + 3 > P.length) break; P[n++] = a[0] + (b[0] - a[0]) * t; P[n++] = a[1] + (b[1] - a[1]) * t - 5.6 * t * (1 - t); P[n++] = a[2] + (b[2] - a[2]) * t; } }
    this.wires.geometry.setDrawRange(0, n / 3); this.wires.geometry.attributes.position.needsUpdate = true;
  }
}
