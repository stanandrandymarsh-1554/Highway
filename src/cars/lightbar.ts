import * as THREE from 'three';
import type { Design } from './designs.ts';

/** Flashing roof lights for a police car. Everything that flashes is shared, so ten cars cost no more than one. */
const mat = (c: number) => new THREE.MeshBasicMaterial({ color: c }), shell = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.35, metalness: 0.2 }), dull = [mat(0x4a0c0c), mat(0x0c1648)], lit = [mat(0xff2a22), mat(0x2a55ff)], white = mat(0x8f979c), geo = new Map<string, THREE.BufferGeometry>();
let halo: THREE.Texture | null = null; const spriteMats: THREE.SpriteMaterial[] = [], washMats: THREE.MeshBasicMaterial[] = [];
function glowTex() { if (!halo) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.18, 'rgba(255,255,255,.55)'); q.addColorStop(0.5, 'rgba(255,255,255,.12)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); halo = new THREE.CanvasTexture(c); for (const k of [0xff3a2c, 0x3a66ff]) { spriteMats.push(new THREE.SpriteMaterial({ map: halo, color: k, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); washMats.push(new THREE.MeshBasicMaterial({ map: halo, color: k, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.3, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })); } } return halo; }
const box = (k: string, w: number, h: number, l: number) => { let g = geo.get(k); if (!g) geo.set(k, g = new THREE.BoxGeometry(w, h, l)); return g; }, wash = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

export class LightBar {
  root = new THREE.Group(); private lens: THREE.Mesh[] = []; private glow: THREE.Sprite[] = []; private wash: THREE.Mesh[] = []; on = false;
  constructor(d: Design) {
    glowTex(); const w = d.cab.hr * 1.72, y = d.H + 0.055, z = d.fo - (d.cab.rf + (d.cab.rr - d.cab.rf) * 0.42), add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, dy: number) => { const o = new THREE.Mesh(g, m); o.position.set(x, y + dy, z); this.root.add(o); return o; };
    add(box(d.id + 'base', w, 0.035, 0.24), shell, 0, -0.035); add(box(d.id + 'mid', w * 0.14, 0.085, 0.2), white, 0, 0.025); for (const s of [1, -1]) { this.lens.push(add(box(d.id + 'lens', w * 0.42, 0.09, 0.22), dull[s > 0 ? 0 : 1], s * w * 0.285, 0.027)); add(box(d.id + 'foot', 0.05, 0.06, 0.16), shell, s * w * 0.36, -0.07); }
    for (const i of [0, 1]) { const g = new THREE.Sprite(spriteMats[i]); g.position.set((i ? -1 : 1) * w * 0.29, y + 0.05, z); g.scale.setScalar(1.7); this.glow.push(g); const f = new THREE.Mesh(wash, washMats[i]); f.position.set((i ? -1 : 1) * 1.9, 0.06, z); f.scale.set(5.5, 1, 7); this.wash.push(f); this.root.add(g, f); } this.set(false, 0, 0); }
  /** t: seconds, dist: how far off the camera is. */
  set(on: boolean, t: number, dist: number) { this.on = on; const p = (t * 2.1) % 1, q = (p * 6) % 1 < 0.62; for (const i of [0, 1]) { const up = on && q && (i ? p >= 0.5 : p < 0.5); this.lens[i].material = up ? lit[i] : dull[i]; this.glow[i].visible = up; if (up) this.glow[i].scale.setScalar(1.7 + dist * 0.012); this.wash[i].visible = up && dist < 70; } }
}
