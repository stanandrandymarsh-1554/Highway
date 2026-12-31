import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { centerX, headingAt, height, stopAt, nearestStop, lotEdge, LOT, OUTER, type Stop } from './road.ts';
import { ASPHALT, maps } from './surfaces.ts';

import { interiors, FRONT, type Spot } from './interior.ts';
import { SUN } from './sun.ts';
import type { Solid } from '../physics/crash.ts';
export type Box = Solid;
export interface Stall { x: number; z: number; yaw: number; dz: number; e: number; taken: object | null }
/** Bollards along the shop front, clear of the doorway. */
const POSTS = [-7.5, -4.5, -1.7, 1.7, 4.5, 7.5];
export interface Seat extends Spot { taken: object | null }
export interface Site { /** Shelves, counters and tables: in the way of people but behind walls for cars. */ inner: Box[]; seats: Seat[]; /** Building frame to world and back. */ at(x: number, z: number): { x: number; z: number }; local(x: number, z: number): [number, number]; yaw: number; half: number; shop: THREE.Object3D; near: boolean; open: number; want: boolean;  stop: Stop; group: THREE.Group; boxes: Box[]; stalls: Stall[]; pumps: Stall[]; door: { x: number; z: number }; populated: boolean }

/** World position of a point e metres past the shoulder, dz metres along from the middle of the stop. */
export function sitePoint(s: { z: number; side?: number }, e: number, dz: number) { const z = s.z + dz, h = headingAt(z); return { x: centerX(z) + (s.side ?? -1) * (OUTER + e) / Math.cos(h), z, h }; }

export const colr = (g: THREE.BufferGeometry, c: number, x = 0, y = 0, z = 0) => { g.translate(x, y, z); const q = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) q.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
export const box = (w: number, h: number, l: number, c: number, x: number, y: number, z: number) => colr(new THREE.BoxGeometry(w, h, l), c, x, y + h / 2, z);
export const cyl = (r: number, h: number, c: number, x: number, y: number, z: number) => colr(new THREE.CylinderGeometry(r, r, h, 12), c, x, y + h / 2, z);

export function board(w: number, h: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void, emissive = 0.5) { const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); draw(c.getContext('2d')!, 512, c.height); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: emissive, roughness: 0.5 })); }
export const text = (g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, c: string, al: CanvasTextAlign = 'center') => { g.font = `800 ${px}px Arial, sans-serif`; g.fillStyle = c; g.textAlign = al; g.fillText(s, x, y); };

export class Stops {
  sites = new Map<number, Site>(); private scene: THREE.Scene; private lotMat: THREE.MeshStandardMaterial; private std = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }); private glassMat = new THREE.MeshStandardMaterial({ color: 0x2e444c, roughness: 0.06, metalness: 0.3, envMapIntensity: 1 }); private clearMat = new THREE.MeshStandardMaterial({ color: 0x9db8b8, transparent: true, opacity: 0.17, roughness: 0.03, depthWrite: false }); private proto: Record<string, THREE.Object3D> = {};
  constructor(scene: THREE.Scene, noise: THREE.Texture) {
    this.scene = scene; this.lotMat = new THREE.MeshStandardMaterial({ roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.lotMat.onBeforeCompile = (s) => { Object.assign(s.uniforms, { tN: { value: noise }, tA: { value: maps.asphaltN }, tG: { value: maps.gravel }, tGn: { value: maps.gravelN } }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aLot; varying vec4 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = aLot;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        ${ASPHALT}
        uniform sampler2D tG, tGn; varying vec4 vL; float gRough; vec3 gBump;
        float box2(vec2 q, vec2 h) { vec2 v = abs(q) - h; float d = max(v.x, v.y), f = max(fwidth(d), 1e-4); return clamp(0.5 - d / f, 0.0, 1.0); }
        float arrow(vec2 q) { float shaft = box2(q + vec2(0.0, 0.55), vec2(0.09, 0.75)); float t = (0.95 - q.y) * 0.55, d = abs(q.x) - t * 0.8, f = max(fwidth(d), 1e-4); return max(shaft, clamp(0.5 - d / f, 0.0, 1.0) * step(0.15, q.y) * step(q.y, 0.95)); }`).replace('#include <color_fragment>', `
        float e = vL.x, dz = vL.y, gas = vL.z, fw = max(fwidth(e), fwidth(dz)), dist = length(vViewPosition); vec2 p = vec2(-e, dz), n; float rough;
        vec4 a = texture2D(tN, p / 40.0), b = texture2D(tN, p / 7.0), g = texture2D(tN, p / 2.3);
        float s0 = gas > 0.5 ? 7.0 : -43.5, s1 = gas > 0.5 ? 50.5 : 43.5; if (gas < -0.5) { s0 = 900.0; s1 = 901.0; } float inr = step(s0 - 0.1, dz) * step(dz, s1 + 0.1), bay = floor((dz - s0) / 2.9), bx = mod(dz - s0, 2.9) - 1.45;
        // where cars run, the surface is polished and darker
        float lane1 = exp(-pow((e - 27.0) / 3.4, 2.0)), track = clamp(lane1 * 0.7 + exp(-pow((abs(bx) - 0.75) / 0.25, 2.0)) * inr * step(33.6, e) * step(e, 39.0) * 0.6, 0.0, 1.0);
        vec3 c = asphalt(p, track, fw, n, rough); c *= 1.0 - 0.22 * track;
        // patched trenches
        { float q, m = patchAt(vec2(e - 12.5, dz - 14.0), vec2(0.75, 34.0), q); c = mix(c, c * 0.62, m); c = mix(c, vec3(0.013), q * 0.8); m = patchAt(vec2(e - 25.0, dz + 6.0), vec2(4.4, 2.6), q); c = mix(c, c * 1.35, m); c = mix(c, vec3(0.013), q * 0.8); m = patchAt(vec2(e - 29.5, dz - 31.0), vec2(1.9, 3.4), q); c = mix(c, c * 0.55, m); c = mix(c, vec3(0.013), q * 0.8); }
        // concrete slab under the pumps, jointed, stained where cars stand
        { vec2 q = vec2(e - 19.0, dz + 28.0); float pad = max(gas, 0.0) * box2(q, vec2(8.6, 14.5)); vec3 con = vec3(0.43, 0.405, 0.36) * (0.72 + 0.5 * a.r) * (0.82 + 0.36 * b.a) * (0.93 + 0.14 * g.g); float slab = hash1(floor(vec2(q.x + 8.6, q.y + 14.5) / vec2(4.3, 4.143))); con *= 0.88 + 0.24 * slab; float jx = ln(mod(q.x + 8.6 + 2.15, 4.3) - 2.15, 0.03), jz = ln(mod(q.y + 14.5 + 2.07, 4.143) - 2.07, 0.03); con *= 1.0 - 0.7 * max(jx, jz);
          float lx = min(min(abs(q.x + 6.1), abs(q.x + 1.9)), min(abs(q.x - 1.9), abs(q.x - 6.1))); con *= 1.0 - 0.6 * smoothstep(1.3, 0.1, lx + (b.a - 0.5) * 1.5) * smoothstep(0.35, 0.65, a.a * 0.5 + b.r * 0.5); float cr = texture2D(tN, p / 21.0).b; con *= 1.0 - 0.6 * (1.0 - smoothstep(0.0, 0.03 + fw * 0.5, cr)) * smoothstep(0.5, 0.6, a.a) * (1.0 - smoothstep(0.03, 0.12, fw)); c = mix(c, con, pad); rough = mix(rough, 0.86, pad); n = mix(n, (vec2(b.g, g.a) - 0.5) * 0.12, pad); }
        // oil: a pool under each engine and stray drips
        { float rn = hash1(vec2(bay, gas + 3.0)); float r = length(vec2(bx - 0.3 * (rn - 0.5), (e - 37.0 - rn) * 0.8)) + (b.a - 0.5) * 0.7 + (g.a - 0.5) * 0.25; float oil = smoothstep(0.55, 0.12, r) * inr * step(33.0, e) * smoothstep(0.15, 0.6, rn); float drip = smoothstep(0.70, 0.76, texture2D(tN, p / 9.0 + 0.2).a) * smoothstep(0.55, 0.7, b.r) * 0.6; oil = max(oil * 0.85, drip); c *= 1.0 - 0.72 * oil; rough = mix(rough, 0.48, oil * 0.8); n *= 1.0 - 0.5 * oil; }
        // tyre scrubs curling out of the bays
        { float rn = hash1(vec2(bay, 7.0)), t = clamp((33.4 - e) / 6.0, 0.0, 1.0), off = t * t * 2.6 * (rn > 0.5 ? 1.0 : -1.0); c *= 1.0 - 0.45 * inr * step(0.45, rn) * step(27.5, e) * step(e, 34.5) * (1.0 - t) * max(ln(bx - off - 0.75, 0.17), ln(bx - off + 0.75, 0.17)) * (0.4 + 0.6 * b.a); }
        // paint, chipped
        float wear = smoothstep(0.30, 0.52, b.a * 0.5 + g.r * 0.3 + texture2D(tA, p / 0.8).b * 0.28 * (1.0 - smoothstep(0.01, 0.05, fw)) + 0.05);
        float m = ln(mod(dz - s0 + 1.45, 2.9) - 1.45, 0.1) * box2(vec2(e - 36.2, dz - (s0 + s1) * 0.5), vec2(2.7, (s1 - s0) * 0.5 + 0.1));
        if (gas > -0.5) m = max(m, arrow(vec2(-(e - 24.6), mod(dz + 9.0, 30.0) - 15.0))); m = max(m, ln(e - 30.9, 0.1) * step(s0, dz) * step(dz, s1) * step(mod(dz, 3.0), 1.5) * 0.7);
        float hatch = ln(mod(e + dz, 1.1) - 0.55, 0.14) * box2(vec2(e - 37.0, dz - s0 + 1.9), vec2(1.9, 1.7)) * max(gas, 0.0); m *= 0.2 + 0.75 * wear; hatch *= 0.2 + 0.75 * wear;
        c = mix(c, vec3(0.64, 0.63, 0.59), m); c = mix(c, vec3(0.62, 0.40, 0.05), hatch); rough = mix(rough, 0.6, max(m, hatch)); n *= 1.0 - 0.5 * max(m, hatch);
        // pavement in front of the shop, with a painted kerb edge
        { float walk = smoothstep(39.18, 39.22, e) * step(s0 - 1.0, dz) * step(dz, s1 + 1.0); vec3 w = vec3(0.47, 0.44, 0.385) * (0.72 + 0.45 * a.r) * (0.84 + 0.32 * b.a) * (0.94 + 0.12 * g.g); w *= 1.0 - 0.55 * max(ln(mod(dz, 1.5) - 0.75, 0.02), ln(e - 40.9, 0.02)); w *= 1.0 - 0.5 * smoothstep(0.66, 0.74, texture2D(tN, p / 5.0).a) ; float kerb = ln(e - 39.3, 0.17); w = mix(w, vec3(0.60, 0.10, 0.06), kerb * wear * 0.8); c = mix(c, w, walk); c *= 1.0 - 0.6 * smoothstep(0.35, 0.0, abs(e - 39.12)) * step(e, 39.19) * inr; rough = mix(rough, 0.85, walk); n = mix(n, (vec2(b.g, g.a) - 0.5) * 0.12, walk); }
        // the desert creeping back in from the edges
        { float s = smoothstep(0.42, 0.66, a.a * 0.5 + b.r * 0.4 + g.a * 0.12) * smoothstep(9.0, 0.0, min(vL.w, 9.0)); vec3 sd = vec3(0.52, 0.31, 0.165) * mix(vec3(1.0), texture2D(tG, p / 2.0).rgb / 0.225, 0.6 * (1.0 - smoothstep(18.0, 60.0, dist))); vec3 gn = texture2D(tGn, p / 2.0).rgb; c = mix(c, sd, s * 0.85); n = mix(n, vec2(gn.r - 0.5, 0.5 - gn.g) * (1.0 - smoothstep(18.0, 60.0, dist)), s); rough = mix(rough, 0.95, s); }
        gRough = rough; gBump = vec3(n.x, 0.0, n.y); diffuseColor.rgb = c;`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;').replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gBump, 0.0)).xyz);'); };
    this.build();
  }

  private build() {
    const mesh = (g: THREE.BufferGeometry[]) => { const m = new THREE.Mesh(mergeGeometries(g)!, this.std); m.castShadow = m.receiveShadow = true; return m; };
    // canopy: local +x = towards the road, z along it
    { const g: THREE.BufferGeometry[] = [box(15, 0.85, 26, 0xe9e4d8, 0, 4.9, 0), box(15.06, 0.3, 26.06, 0xb5271b, 0, 5.15, 0)]; for (const x of [-4, 4]) for (const z of [-8, 8]) g.push(box(0.4, 5, 0.4, 0xd5d0c4, x, 0, z));
      for (const x of [-4, 4]) { g.push(box(1.3, 0.16, 20, 0xb9b3a6, x, 0, 0)); for (const z of [-4, 4]) { g.push(box(0.62, 1.75, 1.0, 0xddd8cc, x, 0.16, z), box(0.64, 0.4, 1.02, 0xb5271b, x, 1.6, z), box(0.66, 0.45, 0.6, 0x14181a, x, 1.02, z)); for (const s of [1, -1]) g.push(cyl(0.02, 0.9, 0x111111, x + 0.36 * s, 0.6, z + 0.4), box(0.08, 0.2, 0.12, 0x1a7a3a, x + 0.36 * s, 0.95, z - 0.3)); } for (const z of [-9.4, 9.4]) g.push(cyl(0.09, 1.0, 0xd8b400, x, 0.1, z)); }
      for (const x of [-4, 4]) for (const z of [-6, 0, 6]) g.push(box(0.9, 0.04, 0.9, 0xfffdf4, x + (x > 0 ? -1.8 : 1.8), 4.87, z)); const o = new THREE.Group(); o.add(mesh(g)); const f = (x: number, ry: number) => { const b = board(6, 0.62, (c, W, H) => { c.fillStyle = '#e9e4d8'; c.fillRect(0, 0, W, H); text(c, 'COYOTE FUEL', W / 2, H * 0.8, H * 0.78, '#b5271b'); }, 0.25); b.position.set(x, 5.62, 6); b.rotation.y = ry; o.add(b); }; f(7.56, Math.PI / 2); this.proto.canopy = o; }
    // a real building: four walls, glass along the front, a doorway, and a roof over it
    const shop = (gas: boolean) => { const f = gas ? FRONT.gas : FRONT.diner, W = f.W, H = W / 2, D = 9.5, c = gas ? 0xd9c7a4 : 0xe4e0d6, tr = gas ? 0xb5271b : 0x1f6f78, X = D / 2 - 0.075, g = [box(0.13, 4.0, W, c, -X, -0.6, 0), box(D, 4.0, 0.13, c, 0, -0.6, H - 0.065), box(D, 4.0, 0.13, c, 0, -0.6, 0.065 - H), box(D, 0.32, W, 0xcfc9bb, 0, 3.12, 0), box(D + 0.4, 0.75, W + 0.4, 0xefe9db, 0, 3.4, 0), box(D + 0.46, 0.22, W + 0.46, tr, 0, 3.62, 0), box(1.7, 0.12, W * 0.8, tr, D / 2 + 0.8, 2.78, 0)];
      const front = (z0: number, z1: number, y0: number, y1: number, k = c) => g.push(box(0.13, y1 - y0, z1 - z0, k, X, y0, (z0 + z1) / 2)); front(-H, H, 2.7, 3.4); front(-H, f.win[0][0], -0.6, 2.7); front(f.win[1][1], H, -0.6, 2.7); for (const [p, q] of f.win) { front(p, q, -0.6, 0.5); g.push(box(0.05, 0.42, q - p - 0.1, 0x8d5f41, D / 2 + 0.01, 0.02, (p + q) / 2), box(0.17, 0.05, q - p, 0xb9bcbd, X, 0.5, (p + q) / 2), box(0.12, 0.06, q - p, 0xb9bcbd, X, 2.64, (p + q) / 2)); for (let z = Math.ceil((p - 1.5) / 3) * 3 + 0.5; z < q; z += 3) if (z > p + 0.3 && z < q - 0.3) g.push(box(0.1, 2.2, 0.08, 0xb9bcbd, X, 0.5, z)); }
      for (const z of [-1.12, 1.12]) g.push(box(0.16, 2.7, 0.08, 0x3a3f41, X, 0, z)); g.push(box(0.16, 0.42, 2.2, 0x3a3f41, X, 2.28, 0), box(0.5, 0.05, 2.2, 0x9a978e, X, 0, 0));
      g.push(box(2, 1.3, 2.4, 0xb7b9b8, -1, 4.1, -5), box(1.6, 1, 1.6, 0xa8aaa9, 1, 4.1, 6), box(1.4, 1.5, 2.2, 0x3b5a3a, -1, 0, H + 2)); if (gas) g.push(box(0.8, 1.9, 1.8, 0xe8f0f3, D / 2 + 0.5, 0, H - 1.6), box(0.82, 0.4, 1.82, 0x2a62a8, D / 2 + 0.5, 1.3, H - 1.6)); for (const z of POSTS) g.push(cyl(0.09, 1, 0xd8b400, D / 2 + 1.9, 0, z)); if (!gas) for (let i = 0; i < 3; i++) g.push(box(0.5, 0.45, 1.8, 0x7a4a2c, D / 2 + 0.6, 0, -9 + i * 2.6));
      const o = new THREE.Group(); o.add(mesh(g)); const pane = (m: THREE.Material, n: string, t: number) => { const q = new THREE.Mesh(mergeGeometries([...f.win.map(([p, r]) => { const b = new THREE.BoxGeometry(t, 2.2, r - p); b.translate(X, 1.6, (p + r) / 2); return b; }), ...(n === 'far' ? [new THREE.BoxGeometry(t, 2.3, 2.2).translate(X, 1.15, 0)] : [])])!, m); q.name = n; q.renderOrder = 3; o.add(q); }; pane(this.glassMat, 'far', 0.06); pane(this.clearMat, 'near', 0.012);
      const inn = interiors(SUN)[gas ? 'gas' : 'diner'], room = inn.group.clone(); room.name = 'room'; room.position.y = 0.05; o.add(room);
      for (const s2 of [-1, 1]) { const d = new THREE.Group(); d.name = s2 < 0 ? 'doorA' : 'doorB'; const L = 1.06, fr = mesh([box(0.05, 0.12, L, 0x3a3f41, 0, 0.05, 0), box(0.05, 0.08, L, 0x3a3f41, 0, 2.18, 0), box(0.05, 2.2, 0.07, 0x3a3f41, 0, 0.05, L / 2 - 0.035), box(0.05, 2.2, 0.07, 0x3a3f41, 0, 0.05, 0.035 - L / 2), box(0.11, 0.5, 0.03, 0xc9ced0, 0, 0.85, -s2 * (L / 2 - 0.14))]), gl = new THREE.Mesh(new THREE.BoxGeometry(0.012, 2.06, L - 0.14), this.clearMat); gl.position.y = 1.16; gl.renderOrder = 3; d.add(fr, gl); d.position.set(X - 0.1, 0, s2 * 0.54); o.add(d); }
      const s = board(9, 1.25, (q, X, Y) => { q.fillStyle = gas ? '#b5271b' : '#1f6f78'; q.fillRect(0, 0, X, Y); text(q, gas ? 'MARKET' : 'MESA DINER', X / 2, Y * 0.78, Y * 0.8, '#fff6df'); }, 0.45); s.position.set(D / 2 + 0.35, 4.05, 0); s.rotation.y = Math.PI / 2; o.add(s); return o; };
    this.proto.shop1 = shop(true); this.proto.shop0 = shop(false);
    for (const gas of [true, false]) { const o = new THREE.Group(); o.add(mesh([box(0.45, 15, 0.45, 0x9a9b98, 0, -0.6, -1.7), box(0.45, 15, 0.45, 0x9a9b98, 0, -0.6, 1.7), box(0.7, 5.3, 5.6, 0x2b2b2b, 0, 9.4, 0)])); for (const s of [1, -1]) { const b = board(5.3, 5, (c, W, H) => { c.fillStyle = '#f3eddf'; c.fillRect(0, 0, W, H); if (gas) { c.fillStyle = '#b5271b'; c.fillRect(0, 0, W, H * 0.36); text(c, 'COYOTE', W / 2, H * 0.27, 110, '#fff6df'); [['REGULAR', '3.79'], ['PLUS', '4.19'], ['DIESEL', '4.45']].forEach(([a, p], i) => { text(c, a, 24, H * (0.53 + i * 0.19), 48, '#1b1b1b', 'left'); text(c, p, W - 22, H * (0.54 + i * 0.19), 78, '#1b1b1b', 'right'); }); } else { c.fillStyle = '#1f6f78'; c.fillRect(0, 0, W, H); text(c, 'MESA', W / 2, H * 0.36, 150, '#ffd9a0'); text(c, 'DINER', W / 2, H * 0.66, 140, '#fff6df'); text(c, 'OPEN 24 HOURS', W / 2, H * 0.87, 52, '#ffd9a0'); } }, 0.5); b.position.set(0, 12.05, s * 2.83); if (s < 0) b.rotation.y = Math.PI; b.position.z = s * 2.83; const face = b; face.rotation.y = s > 0 ? 0 : Math.PI; o.add(face); }
      // turn the sign to face along the road
      const post = o.children[0] as THREE.Mesh; post.geometry.rotateY(Math.PI / 2); for (const b of o.children.slice(1)) b.position.z = Math.sign(b.position.z) * 0.37; this.proto['sign' + (gas ? 1 : 0)] = o; }
    { const o = new THREE.Group(); o.add(mesh([cyl(0.09, 8.5, 0x5a5c5b, 0, -0.5, 0), box(1.9, 0.12, 0.3, 0x5a5c5b, 0, 7.95, 0), box(0.6, 0.1, 0.36, 0xfff8e8, 0.8, 7.88, 0), box(0.6, 0.1, 0.36, 0xfff8e8, -0.8, 7.88, 0), cyl(0.28, 0.8, 0xa9a598, 0, -0.1, 0)])); this.proto.lamp = o; }
  }

  /** The tarmac of a lot, one strip following the road, relative to its middle at the shoulder. */
  pave(stop: Stop) {
    const p: number[] = [], l: number[] = [], ix: number[] = [], len = LOT.half + LOT.ramp, N = 80, C = 12, o = sitePoint(stop, 0, 0), kind = stop.shop ? -1 : stop.gas ? 1 : 0;
    for (let i = 0; i <= N; i++) { const dz = -len + 2 * len * i / N, ed = lotEdge(dz); for (let j = 0; j <= C; j++) { const e = -0.12 + (ed + 0.12) * j / C, q = sitePoint(stop, e, dz); p.push(q.x - o.x, height(q.x, q.z) + 0.025, q.z - o.z); l.push(e, dz, kind, Math.min(ed - e, len - Math.abs(dz))); } }
    for (let i = 0; i < N; i++) for (let j = 0; j < C; j++) { const a = i * (C + 1) + j, b = a + C + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aLot', new THREE.Float32BufferAttribute(l, 4)); g.setIndex(ix); g.computeVertexNormals(); if (g.attributes.normal.getY(20) < 0) { for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; g.setIndex(ix); g.computeVertexNormals(); }
    const lot = new THREE.Mesh(g, this.lotMat); lot.receiveShadow = true; return lot; }

  private make(k: number): Site {
    const stop = stopAt(k), s: Site = { stop, group: new THREE.Group(), boxes: [], stalls: [], pumps: [], door: { x: 0, z: 0 }, populated: false, inner: [], seats: [], at: () => ({ x: 0, z: 0 }), local: () => [0, 0], yaw: 0, half: (stop.gas ? FRONT.gas.W : FRONT.diner.W) / 2, shop: this.scene, near: false, open: 0, want: false }, gas = stop.gas;
    const o = sitePoint(stop, 0, 0); s.group.add(this.pave(stop));
    let last!: THREE.Object3D; const put = (n: string, e: number, dz: number, solid?: [number, number][], hw = 0, hl = 0, tall = 4, r?: number) => { const q = sitePoint(stop, e, dz), m = this.proto[n].clone(); m.position.set(q.x - o.x, height(q.x, q.z), q.z - o.z); m.rotation.y = q.h; s.group.add(m); last = m; for (const [ox, oz] of solid ?? []) { const c = Math.cos(q.h), t = Math.sin(q.h); s.boxes.push({ x: q.x + ox * c + oz * t, z: q.z - ox * t + oz * c, yaw: q.h, hw, hl, r, y0: height(q.x, q.z), y1: height(q.x, q.z) + tall }); } };
    const shopDz = gas ? 28.8 : 0; put('shop' + (gas ? 1 : 0), 46.6, shopDz); { // walls, with a gap at the door, and everything inside
      const q = sitePoint(stop, 46.6, shopDz), c = Math.cos(q.h), t = Math.sin(q.h), y = height(q.x, q.z), f = gas ? FRONT.gas : FRONT.diner, H = f.W / 2, P = interiors(SUN)[gas ? 'gas' : 'diner']; s.shop = last; s.yaw = q.h; s.at = (x, z) => ({ x: q.x + x * c + z * t, z: q.z - x * t + z * c }); s.local = (x, z) => [(x - q.x) * c - (z - q.z) * t, (x - q.x) * t + (z - q.z) * c];
      const wall = (x: number, z: number, hw: number, hl: number, to = s.boxes, h = 3.6, r?: number) => to.push({ ...s.at(x, z), yaw: q.h, hw, hl, y0: y - 0.1, y1: y + h, r }); wall(-4.67, 0, 0.08, H); wall(0, H - 0.08, 4.75, 0.08); wall(0, 0.08 - H, 4.75, 0.08); wall(4.67, -(H + 1.12) / 2, 0.08, (H - 1.12) / 2); wall(4.67, (H + 1.12) / 2, 0.08, (H - 1.12) / 2); for (const z of POSTS) wall(6.65, z, 0.09, 0.09, s.boxes, 1, 0.09); if (gas) { wall(5.25, H - 1.6, 0.4, 0.9, s.boxes, 1.9); wall(0, (f.z1 + H) / 2, 4.6, (H - f.z1) / 2, s.inner); }
      for (const k of P.fixtures) wall(k.x, k.z, k.hw, k.hl, s.inner, k.h + 0.05); s.seats = P.spots.map((k) => ({ ...k, taken: null })); }  put('sign' + (gas ? 1 : 0), 3.5, -66, [[0, 0]], 2, 0.4);
    if (gas) { put('canopy', 19, -28); const q = sitePoint(stop, 19, -28), c = Math.cos(q.h), t = Math.sin(q.h); for (const x of [-4, 4]) s.boxes.push({ x: q.x + x * c, z: q.z - x * t, yaw: q.h, hw: 0.55, hl: 9.8, y0: height(q.x, q.z), y1: height(q.x, q.z) + 1.9 }); for (const [x, z] of [[-6.1, -4], [-1.9, 4], [1.9, -4], [6.1, 4]]) { const e = 19 - x, dz = -28 + z, w = sitePoint(stop, e, dz); s.pumps.push({ x: w.x, z: w.z, yaw: w.h, dz, e, taken: null }); } }
    for (const dz of [-45, 0, 45]) put('lamp', 5.5, dz, [[0, 0]], 0.25, 0.25, 8, 0.2);
    const s0 = gas ? 7 : -43.5, n = gas ? 15 : 30; for (let i = 0; i < n; i++) { const dz = s0 + 1.45 + i * 2.9, q = sitePoint(stop, 36.1, dz); s.stalls.push({ x: q.x, z: q.z, yaw: q.h - Math.PI / 2, dz, e: 36.1, taken: null }); }
    { const g = s.stalls.map((t) => { const q = sitePoint(stop, 38.75, t.dz), b = box(0.16, 0.13, 1.7, 0xa8a297, 0, -0.02, 0); b.rotateY(q.h); b.translate(q.x - o.x, height(q.x, q.z), q.z - o.z); return b; }), m = new THREE.Mesh(mergeGeometries(g)!, this.std); m.castShadow = m.receiveShadow = true; s.group.add(m); }
    const d = sitePoint(stop, 41.4, shopDz); s.door = { x: d.x, z: d.z }; s.group.userData = { x: o.x, z: o.z }; return s;
  }

  /** The building a point is inside, if any. */
  roomAt(x: number, z: number): Site | null { for (const s of this.sites.values()) if (Math.abs(s.stop.z - z) < 90) { const [u, w] = s.local(x, z); if (Math.abs(u) < 4.7 && Math.abs(w) < s.half) return s; } return null; }
  /** Interiors are only drawn from close by; further off the windows are dark glass. */
  private open(s: Site, px: number, pz: number, dt: number) { const [u, w] = s.local(px, pz), d = Math.hypot(Math.max(0, Math.abs(u) - 4.7), Math.max(0, Math.abs(w) - s.half)); s.near = d < (s.near ? 74 : 68); s.open += ((s.want ? 1 : 0) - s.open) * (1 - Math.exp(-dt * 6)); for (const o of s.shop.children) { if (o.name === 'far') o.visible = !s.near; else if (o.name === 'near' || o.name === 'room') o.visible = s.near; else if (o.name === 'doorA' || o.name === 'doorB') { const k = o.name === 'doorA' ? -1 : 1; o.visible = s.near; if (s.stop.gas) o.position.z = k * (0.54 + s.open * 0.98); else { const a = s.open * 1.45; o.rotation.y = -k * a; o.position.set(4.575 + Math.sin(a) * 0.53, 0, k * (1.07 - Math.cos(a) * 0.53)); } } } }

  update(pz: number, ox: number, oz: number, px = 0, dt = 0) {
    const c = nearestStop(pz).k; for (const [k, s] of this.sites) if (Math.abs(s.stop.z - pz) > 2100) { this.scene.remove(s.group); (s.group.children[0] as THREE.Mesh).geometry.dispose(); this.sites.delete(k); }
    for (const k of [c, c + 1, c - 1]) if (!this.sites.has(k) && Math.abs(stopAt(k).z - pz) < 1800) { const s = this.make(k); this.sites.set(k, s); s.group.traverse((o) => { o.frustumCulled = true; }); this.scene.add(s.group); break; }
    for (const s of this.sites.values()) { s.group.position.set(s.group.userData.x - ox, 0, s.group.userData.z - oz); this.open(s, px, pz, dt); }
  }
}
