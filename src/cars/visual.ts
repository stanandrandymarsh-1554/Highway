import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import carUrl from '../assets/car.glb?url';
import { designOf } from './designs.ts';
import { buildAtlas, buildGeometry, carMaterials, type Atlas, type CarGeo, type CarMats } from './build.ts';
import { wheelGeometry, wheelMaterials } from './wheels.ts';
import { driver, personMat } from './person.ts';
import { seated } from './walker.ts';
import { Dents, type Fallen } from './dents.ts';
import { panelsOf, type Panelled } from './panels.ts';
import { torn } from '../render/loose.ts';
import { CARS, STOCK, buildSpec } from '../physics/spec.ts';
import { Shell, cageFor } from '../physics/shell.ts';
import { shapeOf } from '../physics/shapes.ts';
import type { Vehicle } from '../physics/vehicle.ts';

let blobMat: THREE.Material | null = null; const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
/** Soft occlusion under a car; unit size, scale it to fit. */
export function contactShadow() {
  if (!blobMat) { const W = 64, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!, im = g.createImageData(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = Math.max(0, (Math.abs(x + 0.5 - W / 2) / (W / 2) - 0.52) / 0.48), v = Math.max(0, (Math.abs(y + 0.5 - H / 2) / (H / 2) - 0.68) / 0.32), r = Math.min(1, Math.hypot(u, v)); im.data[(y * W + x) * 4 + 3] = 235 * (1 - r) ** 1.6; } g.putImageData(im, 0, 0); blobMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: 0, transparent: true, depthWrite: false, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }); }
  const m = new THREE.Mesh(blobGeo, blobMat); m.renderOrder = 1; return m; }

/** Anything that can be drawn as a car. The origin is on the ground under the middle of the front axle. */
export interface CarVisual {
  root: THREE.Group; id: string; eye: [number, number, number]; door: [number, number]; size: { L: number; W: number; H: number; fo: number; wb: number; R: number };
  setPaint(hex: string): void; lamps(brake: number, head: number, left: number): void; setDriver(v: number | null): void; look(yaw: number): void; close?(on: boolean): void; near(on: boolean): void; cockpit(on: boolean): void;
  /** Follow the crash structure of this car's physics; null puts the metal straight again. */ bend(car: Vehicle | null): void; lean?: THREE.Vector3;
  wheel(i: number, y: number, steer: number, spin: number): void; steering(a: number): void; dispose(): void;
}
let env: THREE.Texture | null = null; export const setCarEnv = (t: THREE.Texture) => { env = t; };
const panelled = new Map<string, { g: CarGeo; p: Panelled }>(), geos = new Map<string, CarGeo>(), atlases = new Map<string, Atlas>(), wheels4 = new Map<string, THREE.BufferGeometry>();

/** The cut-up body for a model, ready to be wrecked. */
function panelsFor(id: string) { let k = panelled.get(id); if (!k) { const d = designOf(id)!, g = buildGeometry(d, 1.3); panelled.set(id, k = { g, p: panelsOf(d, g) }); } return k; }
/** Do that work while loading, so the first crash doesn't stutter. */
/** Send a car's artwork to the graphics card now, which also frees the canvases it was drawn on. */
export function upload(r: THREE.WebGLRenderer, id: string) { const a = atlases.get(id); if (a) for (const t of [a.map, a.mask, a.lamp]) r.initTexture(t); }
export function warmPanels(id: string) { const k = panelsFor(id), s = CARS[id], q = buildSpec(id, { ...STOCK }); if (!s) return; const root = new THREE.Group(), L = [k.p.geo, k.g.glass, k.g.cabin].map((g, i) => new THREE.Mesh(g, new THREE.MeshBasicMaterial({ name: i === 1 ? 'glass' : 'body' }))); root.add(...L); new Dents(root, L, new Shell(cageFor(id, shapeOf(id), q.mass, q.cgHeight, q.cgToFront)), q.cgHeight, q.cgToFront, k.p).dispose(); }

export class ProcCar implements CarVisual {
  private lost = [false, false, false, false]; /** While the metal is moving, redraw it every other frame; it's the costliest part of a crash. */ private beat = Math.random() < 0.5; private drawnOnce = false; private dents: Dents | null = null; private body: THREE.Mesh; private g: CarGeo; private blob: THREE.Object3D | null = null; private rimBase: THREE.Group; private half: number;
  root = new THREE.Group(); id: string; eye: [number, number, number]; door: [number, number]; size; private m: CarMats; private hubs: THREE.Mesh[] = []; private far: THREE.Mesh; private cabin: THREE.Mesh; private drv: ReturnType<typeof driver> | null = null; private seat: [number, number, number]; private rim: THREE.Mesh; private own: Atlas | null = null; private glass: THREE.Mesh; private hideDriver = false; private isNear = true;
  constructor(id: string, player: boolean) {
    const d = designOf(id)!; this.id = id; this.size = { L: d.L, W: d.W, H: d.H, fo: d.fo, wb: d.wb, R: d.R };
    this.half = d.track / 2; const k = id + (player ? 1 : 0); let g = geos.get(k); if (!g) { g = buildGeometry(d, player ? 1 : 0.62); geos.set(k, g); }
    let a: Atlas; if (player) a = this.own = buildAtlas(d, 2048); else { a = atlases.get(id)!; if (!a) { a = buildAtlas(d, 1024); atlases.set(id, a); } }
    this.m = carMaterials(a, env, player, d.tint); const body = new THREE.Mesh(g.body, this.m.body); body.castShadow = body.receiveShadow = true; this.body = body; this.g = g; this.cabin = new THREE.Mesh(g.cabin, this.m.cabin); this.glass = new THREE.Mesh(g.glass, this.m.glass); this.glass.renderOrder = 3; this.root.add(body, this.cabin, this.glass);
    this.eye = g.eye; this.seat = g.seat; this.door = [d.W / 2 + 0.55, g.seat[2] + 0.1];
    const wg = wheelGeometry(d), wm = wheelMaterials(env); let w4 = wheels4.get(id); if (!w4) { const all: THREE.BufferGeometry[] = [[], []].map((_, m) => { const gr = wg.groups[m], parts: THREE.BufferGeometry[] = []; for (const z of [0, -d.wb]) for (const s of [1, -1]) { const q = wg.clone(); q.setIndex(Array.from(wg.index!.array).slice(gr.start, gr.start + gr.count)); q.clearGroups(); if (s < 0) q.rotateY(Math.PI); q.translate(s * d.track / 2, d.R, z); parts.push(q); } return mergeGeometries(parts)!; }); w4 = mergeGeometries(all, true)!; wheels4.set(id, w4); }
    if (!player) { const b = contactShadow(); b.scale.set(d.W * 1.42, 1, d.L * 1.24); b.position.set(0, 0.03, d.fo - d.L / 2); this.root.add(b); this.blob = b; }
    this.far = new THREE.Mesh(w4, wm); this.root.add(this.far); this.far.visible = false;
    for (let i = 0; i < 4; i++) { const h = new THREE.Mesh(wg, wm); h.castShadow = true; h.rotation.order = 'YXZ'; h.position.set((i % 2 ? -1 : 1) * d.track / 2, d.R, i < 2 ? 0 : -d.wb); this.hubs.push(h); this.root.add(h); }
    // steering wheel
    const r = new THREE.TorusGeometry(0.18, 0.014, 10, 40), sp = [new THREE.BoxGeometry(0.34, 0.035, 0.015), new THREE.BoxGeometry(0.035, 0.18, 0.015).translate(0, -0.09, 0), new THREE.CylinderGeometry(0.055, 0.055, 0.03, 16).rotateX(Math.PI / 2)]; const sg = mergeGeometries([r, ...sp].map((q) => { q.deleteAttribute('uv'); return q; }))!; const n = sg.attributes.position.count; sg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.02), 3)); this.rim = new THREE.Mesh(sg, personMat); const h = new THREE.Group(); h.position.set(...g.wheelAt); h.rotation.x = 0.42; h.add(this.rim); this.root.add(h); this.rimBase = h;
  }
  setPaint(hex: string) { this.m.paint.set(hex); }
  lamps(b: number, h: number, t: number) { this.m.lamps.set(b, h, t); } // t: + left, - right, 100 both
  /** A simple figure from a distance; the real person once you're close enough to see in. v < 0 is the player. */
  setDriver(v: number | null) { for (const d of [this.drv, this.real]) if (d) this.root.remove(d.group); this.drv = this.real = null; this.who = v; if (v !== null) { this.drv = driver(Math.abs(v)); this.drv.group.position.set(...this.seat); this.root.add(this.drv.group); this.applyDriver(); } }
  private real: ReturnType<typeof seated> = null; private who: number | null = null; private isClose = false;
  private applyDriver() { const on = this.isNear && !this.hideDriver; if (on && this.isClose && !this.real && this.who !== null) { this.real = seated(this.who); if (this.real) { this.real.group.position.set(this.seat[0], this.seat[1] + 0.02, this.seat[2] - 0.1); this.root.add(this.real.group); } } if (this.real) this.real.group.visible = on && this.isClose; if (this.drv) this.drv.group.visible = on && !(this.isClose && this.real); }
  /** Swap in the detailed driver. */
  close(on: boolean) { if (on !== this.isClose) { this.isClose = on; this.applyDriver(); } }
  look(yaw: number) { yaw = Math.max(-1.2, Math.min(1.2, yaw)); if (this.drv) this.drv.head.rotation.y = yaw; if (this.real) this.real.head.rotation.y = yaw; }
  near(on: boolean) { if (on === this.isNear) return; this.isNear = on; this.cabin.visible = on; this.far.visible = !on && !this.dents; this.hubs.forEach((h, i) => { h.visible = (on || !!this.dents) && !this.lost[i]; }); this.rim.visible = on; this.applyDriver(); }
  bend(car: Vehicle | null) {
    const d = designOf(this.id)!; if (!car?.shell) { if (!this.dents) return; this.dents.dispose(); this.dents = null; this.drawnOnce = false; for (const [m, q] of [[this.body, this.g.body], [this.glass, this.g.glass], [this.cabin, this.g.cabin]] as const) { m.geometry = q; m.frustumCulled = true; } this.lost.fill(false); this.hubs.forEach((h, i) => { h.visible = this.isNear; h.position.set((i % 2 ? -1 : 1) * this.half, d.R, i < 2 ? 0 : -d.wb); }); this.rimBase.position.set(...this.g.wheelAt); this.lean.set(0, 0, 0); if (this.blob) this.blob.visible = true; return; }
    const s = car.shell; if (this.dents?.shell !== s) { if (!this.dents && !s.absorbed) return; this.dents?.dispose(); const k = panelsFor(this.id), f = k.g; this.body.geometry = k.p.geo; this.glass.geometry = f.glass; this.cabin.geometry = f.cabin; this.dents = new Dents(this.root, [this.body, this.glass, this.cabin], s, car.spec.cgHeight, car.spec.cgToFront, k.p); this.lost = car.wheels.map((w) => w.gone); }
    const off: Fallen[] = []; this.beat = !this.beat; if (!(s.awake && this.beat && this.drawnOnce) && this.dents.update(off)) { this.drawnOnce = true; this.root.updateMatrixWorld(true); const shed = (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], at: THREE.Object3D, wheel: number) => { const q = new THREE.Mesh(g, m); at.matrixWorld.decompose(q.position, q.quaternion, q.scale); torn.push({ mesh: q, vel: new THREE.Vector3(...car.vel).multiplyScalar(0.9), wheel }); }; for (const p of off) shed(p.geo, p.mat, this.root, 0); this.hubs.forEach((h, i) => { if (car.wheels[i].gone && !this.lost[i]) { this.lost[i] = true; h.updateMatrixWorld(); shed(h.geometry, h.material, h, d.R); } h.visible = !this.lost[i]; }); const o = { x: 0, y: 0, z: 0 }, at = (p: number[]) => s.offset(p[0], p[1] - car.spec.cgHeight, p[2] + car.spec.cgToFront, o); at(this.g.wheelAt); this.rimBase.position.set(this.g.wheelAt[0] + o.x, this.g.wheelAt[1] + o.y, this.g.wheelAt[2] + o.z); at([this.seat[0], this.seat[1] + 0.2, this.seat[2] - 0.2]); this.lean.set(o.x, o.y, o.z); for (const q of [this.drv, this.real]) if (q) q.group.position.set(this.seat[0] + o.x, this.seat[1] + o.y, this.seat[2] + o.z - (q === this.real ? 0.1 : 0)); this.hubs.forEach((h, i) => { h.position.x = (i % 2 ? -1 : 1) * this.half + car.wheels[i].ox; h.position.z = (i < 2 ? 0 : -d.wb) + car.wheels[i].oz; }); }
    if (this.blob) this.blob.visible = car.R[4] > 0.8; if (this.far.visible) { this.far.visible = false; this.hubs.forEach((h, i) => { h.visible = !this.lost[i]; }); } }
  /** How far the driver's seat has been pushed. */ lean = new THREE.Vector3();
  /** Up on a lift: nothing on the ground beneath, wheels hanging. */
  lifted() { if (this.blob) this.blob.visible = false; this.hubs.forEach((h) => { h.position.y -= 0.07; }); }
  /** Up on stands with the wheels off. */
  strip() { this.lost.fill(true); for (const h of this.hubs) h.visible = false; }
  cockpit(on: boolean) { this.hideDriver = on; this.applyDriver(); this.glass.visible = !on; }
  wheel(i: number, y: number, st: number, spin: number) { const h = this.hubs[i]; h.position.y = y; h.rotation.y = st + (i % 2 ? Math.PI : 0); h.rotation.x = i % 2 ? -spin : spin; }
  steering(a: number) { this.rim.rotation.z = -a; }
  dispose() { this.dents?.dispose(); this.m.body.dispose(); this.m.glass.dispose(); this.m.cabin.dispose(); if (this.own) for (const t of [this.own.map, this.own.mask, this.own.lamp]) t.dispose(); }
}

// ---- the concept supercar, a detailed scanned-in model that is only loaded when needed
let proto: THREE.Group | null = null, loading: Promise<void> | null = null; export const conceptReady = () => !!proto;
export function loadConcept() {
  return loading ||= (async () => { const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); const g = (await l.loadAsync(carUrl)).scene; const cast = /Paint|Trim|Tire|Rim|Mechanical/;
    g.traverse((o) => { const me = o as THREE.Mesh; if (!me.isMesh) return; const mt = me.material as THREE.MeshPhysicalMaterial; me.castShadow = cast.test(mt.name); me.receiveShadow = !/Glass|light/.test(mt.name);
      if (mt.name === 'Glass') { me.material = new THREE.MeshPhysicalMaterial({ name: 'Glass', color: 0x0a0d0f, roughness: 0.02, transparent: true, opacity: 0.6, depthWrite: false }); me.renderOrder = 3; }
      else if (mt.name === 'Paint 1 Carmine') { mt.clearcoat = 1; mt.clearcoatRoughness = 0.03; mt.roughness = 0.42; mt.normalScale.setScalar(0.14); mt.metalness = 0.5; } else if (mt.name === 'Paint 2 Carmine') { mt.color.set(0x0c0d0f); mt.metalness = 0.3; mt.roughness = 0.32; } else if (mt.name === 'Interior 3 Carmine') { mt.color.set(0x6d2a14); mt.metalness = 0; } else if (mt.name === 'Rim1') { mt.color.set(0x17181a); mt.metalness = 0.9; mt.roughness = 0.34; } else if (mt.name === 'Rim2') { mt.color.set(0xb9bcc0); mt.metalness = 1; mt.roughness = 0.2; } else if (mt.name === 'License') mt.color.set(0xcfc7b0);
      const m = me.material as THREE.MeshStandardMaterial; m.envMap = env; m.envMapIntensity = /Paint|Glass|Rim|Mirror/.test(mt.name) ? 0.5 : 0.3; if (/Tire/.test(mt.name)) { mt.roughness = 0.92; mt.metalness = 0; } });
    proto = g; })().catch((e) => { loading = null; throw e; });
}
const NARROW = 0.88; // the source model is 2.2 m wide; real supercars are under 2
export class ConceptCar implements CarVisual {
  private dents: Dents | null = null; private flatG: [THREE.Mesh, THREE.BufferGeometry][] = []; private shellOf!: THREE.Object3D;
  root = new THREE.Group(); id = 'concept'; eye: [number, number, number] = [0, 0.99, 0.42 - 1.486]; door: [number, number] = [1.5, -1.1]; size = { L: 4.37, W: 1.95, H: 1.15, fo: 0.9, wb: 2.8, R: 0.384 };
  private hubs: THREE.Group[] = []; private spins: THREE.Group[] = []; private at: THREE.Vector3[] = []; private st: THREE.Object3D; private rest = new THREE.Quaternion(); private paint: THREE.MeshPhysicalMaterial; private brake: THREE.MeshStandardMaterial; private q = new THREE.Quaternion(); private glass: THREE.Object3D[] = [];
  constructor() { const g = proto!.clone(true), inner = new THREE.Group(); inner.position.z = -1.486; this.root.add(inner); const get = (n: string) => g.getObjectByName(n)!; let p!: THREE.MeshPhysicalMaterial, b!: THREE.MeshStandardMaterial;
    g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const mt = m.material as THREE.MeshPhysicalMaterial; if (mt.name === 'Paint 1 Carmine') m.material = p ||= mt.clone(); if (mt.name === 'Brakelight') m.material = b ||= mt.clone(); if (mt.name === 'Glass') this.glass.push(m); }); this.paint = p; this.brake = b;
    const body = get('Body'); body.scale.x *= NARROW; inner.add(body); this.shellOf = body; for (const id of ['FL', 'FR', 'RL', 'RR']) { const w = get('Wheel_' + id), c = get('Caliper_' + id), hub = new THREE.Group(), spin = new THREE.Group(); if (id[0] === 'F') for (const o of [w, c]) { o.rotation.reorder('YXZ'); o.rotation.y = 0; } this.at.push(new THREE.Vector3(w.position.x * NARROW, 0, w.position.z)); c.position.set(0, 0, 0); w.position.set(0, 0, 0); spin.add(w); hub.add(spin, c); hub.position.copy(this.at[this.at.length - 1]).setY(0.384); inner.add(hub); this.hubs.push(hub); this.spins.push(spin); }
    this.st = get('SteeringWheel'); this.st.rotation.y = 0; inner.add(this.st); this.rest.copy(this.st.quaternion); }
  setPaint(hex: string) { this.paint.color.set(hex); } lamps(b: number) { this.brake.emissiveIntensity = 0.9 + b * 8; } setDriver() { /* single central seat behind dark glass */ } look() { /* none */ } near() { /* always detailed */ }
  bend(car: Vehicle | null) {
    if (!car?.shell) { if (!this.dents) return; this.dents.dispose(); this.dents = null; for (const [m, g] of this.flatG) m.geometry = g; this.hubs.forEach((h, i) => h.position.set(this.at[i].x, 0.384, this.at[i].z)); return; }
    if (this.dents?.shell !== car.shell) { if (!car.shell.absorbed) return; this.dents?.dispose(); if (!this.flatG.length) this.shellOf.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) this.flatG.push([m, m.geometry]); }); for (const [m, g] of this.flatG) m.geometry = g; this.dents = new Dents(this.root, this.flatG.map((q) => q[0]), car.shell, car.spec.cgHeight, car.spec.cgToFront); }
    if (this.dents.update()) this.hubs.forEach((h, i) => { h.position.x = this.at[i].x + car.wheels[i].ox; h.position.z = this.at[i].z + car.wheels[i].oz; }); }
  cockpit(on: boolean) { for (const g of this.glass) g.visible = !on; }
  wheel(i: number, y: number, st: number, spin: number) { this.hubs[i].position.y = y; this.hubs[i].rotation.y = st; this.spins[i].rotation.x = spin; }
  steering(a: number) { this.st.quaternion.copy(this.rest).multiply(this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a)); } dispose() { this.paint.dispose(); this.brake.dispose(); }
}
export const makeCar = (id: string, player: boolean): CarVisual => (id === 'concept' && proto ? new ConceptCar() : new ProcCar(designOf(id) ? id : 'hatch', player));
