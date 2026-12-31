import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { height, shopAt, nearestStop, type Stop } from './road.ts';
import { sitePoint, box, board, text, type Stops } from './stops.ts';
import { workshop, LIFT, STANDS, X, Z, WALL, type Workshop } from './workshop.ts';
import { SUN } from './sun.ts';
import { ProcCar } from '../cars/visual.ts';
import type { Solid } from '../physics/crash.ts';

/** Dusty's: buys cars, asks few questions, and does the paperwork. */
export interface Yard { stop: Stop; group: THREE.Group; boxes: Solid[]; yaw: number; at(x: number, z: number): { x: number; z: number }; local(x: number, z: number): [number, number]; /** Where the boss stands. */ desk: { x: number; z: number; yaw: number }; /** Everyone who works there, and where. */ crew: Post[]; inside: THREE.Object3D; /** Cars being worked on, or past it. */ jobs: ProcCar[]; spot: THREE.Group }
export interface Post { x: number; z: number; yaw: number; v: number; act: 'arms' | 'work' | 'bench'; who: object | null }
/** Where the dead cars lie: place and heading. */
const JUNK: [number, number, number][] = [[-1.6, -13.4, 1.75], [0.6, -17.6, 1.2]];
const E = 42, PAD = { x: 12.2, z: 2.3 };

export class Shops {
  yards = new Map<number, Yard>(); private scene: THREE.Scene; private stops: Stops; private plan: Workshop; private pole: THREE.Group; private mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }); private pad: THREE.MeshStandardMaterial; private ahead: [THREE.Group, THREE.Group];
  constructor(scene: THREE.Scene, stops: Stops) {
    this.scene = scene; this.stops = stops; this.plan = workshop(SUN); this.pole = this.sign();
    const c = document.createElement('canvas'); c.width = 256; c.height = 512; const g = c.getContext('2d')!; g.strokeStyle = '#f2b01e'; g.lineWidth = 16; g.strokeRect(12, 12, 232, 488); g.save(); g.translate(128, 256); g.rotate(-Math.PI / 2); text(g, 'WE BUY', 0, -12, 92, '#f2b01e'); text(g, 'CARS', 0, 82, 92, '#f2b01e'); g.restore(); const d = g.getImageData(0, 0, 256, 512); for (let i = 3; i < d.data.length; i += 4) if (Math.random() < 0.16) d.data[i] *= 0.35; g.putImageData(d, 0, 0);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; this.pad = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); this.ahead = [this.advance(-1), this.advance(1)];
  }
  private solid(g: THREE.BufferGeometry[]) { const m = new THREE.Mesh(mergeGeometries(g)!, this.mat); m.castShadow = m.receiveShadow = true; return m; }
  private sign() { const o = new THREE.Group(); o.add(this.solid([box(0.35, 11.5, 0.35, 0x8f908d, -1.5, -0.6, 0), box(0.35, 11.5, 0.35, 0x8f908d, 1.5, -0.6, 0), box(5.6, 4, 0.6, 0x2b2b2b, 0, 7.4, 0)])); for (const s of [1, -1]) { const b = board(5.3, 3.7, (c, W, H2) => { c.fillStyle = '#2d6a6f'; c.fillRect(0, 0, W, H2); text(c, "DUSTY'S", W / 2, H2 * 0.36, 118, '#ffe2ab'); c.fillStyle = '#ffe2ab'; c.fillRect(0, H2 * 0.46, W, H2 * 0.54); text(c, 'WE BUY CARS', W / 2, H2 * 0.71, 74, '#7a2417'); text(c, 'NO QUESTIONS', W / 2, H2 * 0.91, 50, '#24211d'); }, 0.45); b.position.set(0, 9.4, s * 0.32); if (s < 0) b.rotation.y = Math.PI; o.add(b); } return o; }
  /** Roadside board on the player's side, 450 m before the shop. */
  private advance(side: number) { const o = new THREE.Group(); o.add(this.solid([box(0.14, 3.2, 0.14, 0x6d5a45, -1.5, -0.6, 0.06), box(0.14, 3.2, 0.14, 0x6d5a45, 1.5, -0.6, 0.06), box(4.1, 1.75, 0.08, 0x2b2b2b, 0, 1.6, 0.05)])); const b = board(4, 1.65, (c, W, H2) => { c.fillStyle = '#ffe2ab'; c.fillRect(0, 0, W, H2); text(c, "DUSTY'S AUTO", W / 2, H2 * 0.38, 66, '#7a2417'); text(c, side < 0 ? 'NEXT RIGHT' : 'ACROSS THE ROAD', W / 2, H2 * 0.78, side < 0 ? 60 : 50, '#24211d'); }, 0.25); b.position.set(0, 2.47, 0); b.rotation.y = Math.PI; o.add(b); return o; }

  private make(stop: Stop): Yard {
    const g = new THREE.Group(), o = sitePoint(stop, 0, 0), q = sitePoint(stop, E, 0), yaw = q.h + (stop.side > 0 ? Math.PI : 0), c = Math.cos(yaw), t = Math.sin(yaw), y = height(q.x, q.z), at = (x: number, z: number) => ({ x: q.x + x * c + z * t, z: q.z - x * t + z * c }), boxes: Solid[] = [];
    g.add(this.stops.pave(stop)); const spot = new THREE.Group(), inside = this.plan.inside.clone(); { // the floor lies on the ground, whatever that does under the building
      const f = inside.children[0] as THREE.Mesh, G = f.geometry.clone(), P = G.attributes.position; for (let i = 0; i < P.count; i++) { const w = at(P.getX(i), P.getZ(i)); P.setY(i, height(w.x, w.z) - y + 0.055); } f.geometry = G; }
     spot.add(this.plan.outside.clone(), inside); spot.position.set(q.x - o.x, y, q.z - o.z); spot.rotation.y = yaw; g.add(spot);
    for (const b of this.plan.blocks) boxes.push({ ...at(b.x, b.z), yaw, hw: b.hw, hl: b.hl, y0: y - 0.1, y1: y + b.h }); for (const [x, z, r] of JUNK) boxes.push({ ...at(x, z), yaw: yaw + r, hw: 0.95, hl: 2.45, y0: y, y1: y + 1.4 });
    { const s = sitePoint(stop, 3.5, -58 * -stop.side), p = this.pole.clone(); p.position.set(s.x - o.x, height(s.x, s.z), s.z - o.z); p.rotation.y = s.h; g.add(p); for (const k of [-1.5, 1.5]) boxes.push({ x: s.x + Math.cos(s.h) * k, z: s.z - Math.sin(s.h) * k, yaw: s.h, hw: 0.18, hl: 0.18, y0: height(s.x, s.z), y1: height(s.x, s.z) + 11 }); }
    { const n = this.ahead[stop.side < 0 ? 0 : 1].clone(), s = sitePoint({ z: stop.z, side: -1 }, 4.5, -450); n.position.set(s.x - o.x, height(s.x, s.z), s.z - o.z); n.rotation.y = s.h; g.add(n); }
    { const N = 10, M = 5, pos: number[] = [], uv: number[] = [], ix: number[] = []; for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const w = at(PAD.x + (i / N - 0.5) * 7, PAD.z + (j / M - 0.5) * 3.5); pos.push(w.x - o.x, height(w.x, w.z) + 0.04, w.z - o.z); uv.push(j / M, i / N); } for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, d = a + M + 1; ix.push(a, a + 1, d, d, a + 1, d + 1); } const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); m.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); m.setIndex(ix); m.computeVertexNormals(); if (m.attributes.normal.getY(0) < 0) { for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; m.setIndex(ix); m.computeVertexNormals(); } const p = new THREE.Mesh(m, this.pad); p.receiveShadow = true; p.renderOrder = 1; g.add(p); }
    g.userData = { x: o.x, z: o.z }; return { stop, group: g, boxes, yaw, at, local: (x, z) => [(x - q.x) * c - (z - q.z) * t, (x - q.x) * t + (z - q.z) * c], desk: { ...at(7.3, -0.1), yaw: yaw + Math.PI / 2 }, inside, spot, jobs: [], crew: ([[7.3, -0.1, 90, 6, 'arms'], [LIFT.x - 0.2, LIFT.z + 0.35, 90, 1001, 'work'], [-4.75, -2.7, -90, 1000, 'bench']] as [number, number, number, number, Post['act']][]).map(([x, z, a, v, act]) => ({ ...at(x, z), yaw: yaw + a * Math.PI / 180, v, act, who: null })) }; }

  /** The cars on the lift, on stands and rusting out in the yard; only there while you're close enough to see them. */
  private jobs(y: Yard, near: boolean) {
    y.inside.visible = near; if (!near) { for (const c of y.jobs) { y.spot.remove(c.root); c.dispose(); } y.jobs = []; return; } if (y.jobs.length > 3) return;
    const i = y.jobs.length, [id, x, z, h, a, hex] = ([['lark', LIFT.x, LIFT.z, LIFT.y, Math.PI / 2, '#b3341c'], ['muscle', STANDS.x, STANDS.z, 0.2, Math.PI / 2, '#6d7073'], ['sedan', JUNK[0][0], JUNK[0][1], -0.14, JUNK[0][2], '#6e4630'], ['pickup', JUNK[1][0], JUNK[1][1], -0.16, JUNK[1][2], '#7d6a52']] as [string, number, number, number, number, string][])[i], c = new ProcCar(id, false), k = c.size.fo - c.size.L / 2; c.setPaint(hex); c.lamps(0, 0, 0); c.setDriver(null); if (i) c.strip(); c.root.position.set(x - Math.sin(a) * k, h, z - Math.cos(a) * k); c.root.rotation.y = a; if (i === 0) c.lifted(); y.spot.add(c.root); y.jobs.push(c); }
  /** Under Dusty's roof: which part, and how high the ceiling is. */
  under(x: number, z: number): { roof: number; yard: Yard } | null { for (const y of this.yards.values()) if (Math.abs(y.stop.z - z) < 40) { const [u, w] = y.local(x, z); if (Math.abs(u) < X && Math.abs(w) < Z) return { roof: w > WALL ? 2.9 : 4.2, yard: y }; } return null; }


  /** Is a car parked where Dusty can look it over? On the painted bay or in an open door. */
  bay(x: number, z: number): Yard | null { for (const y of this.yards.values()) if (Math.abs(y.stop.z - z) < 40) { const [u, w] = y.local(x, z); if (u > -4 && u < 17.5 && w > -5.2 && w < 5.2) return y; } return null; }
  /** Standing close enough to talk. */
  talk(x: number, z: number): Yard | null { for (const y of this.yards.values()) if (Math.hypot(y.desk.x - x, y.desk.z - z) < 2.4) return y; return null; }
  /** The next one along, whichever way you're going. */
  next(z: number, way: number): { stop: Stop; far: number } | null { const k0 = nearestStop(z).k; for (let i = -2; i < 12; i++) { const s = shopAt(k0 + i * way); if (s && (s.z - z) * way > -60) return { stop: s, far: Math.max(0, (s.z - z) * way) }; } return null; }

  update(z: number, ox: number, oz: number) {
    const k0 = nearestStop(z).k; for (const [k, y] of this.yards) if (Math.abs(y.stop.z - z) > 2100) { this.scene.remove(y.group); this.jobs(y, false); (y.inside.children[0] as THREE.Mesh).geometry.dispose(); y.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m === y.group.children[0] || m.material === this.pad)) m.geometry.dispose(); }); this.yards.delete(k); }
    for (const k of [k0, k0 - 1, k0 + 1]) { const s = shopAt(k); if (s && !this.yards.has(k) && Math.abs(s.z - z) < 1700) { const y = this.make(s); this.yards.set(k, y); this.scene.add(y.group); break; } }
    for (const y of this.yards.values()) y.group.position.set(y.group.userData.x - ox, 0, y.group.userData.z - oz); for (const y of this.yards.values()) { const r = Math.abs(y.stop.z - z); this.jobs(y, r < (y.inside.visible ? 135 : 120)); } }
}

