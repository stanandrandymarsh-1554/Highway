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

let blobMat: THREE.Material | null = null; const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
/** Soft occlusion under a car; unit size, scale it to fit. */
export function contactShadow() {
  if (!blobMat) { const W = 64, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!, im = g.createImageData(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = Math.max(0, (Math.abs(x + 0.5 - W / 2) / (W / 2) - 0.52) / 0.48), v = Math.max(0, (Math.abs(y + 0.5 - H / 2) / (H / 2) - 0.68) / 0.32), r = Math.min(1, Math.hypot(u, v)); im.data[(y * W + x) * 4 + 3] = 235 * (1 - r) ** 1.6; } g.putImageData(im, 0, 0); blobMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: 0, transparent: true, depthWrite: false, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }); }
  const m = new THREE.Mesh(blobGeo, blobMat); m.renderOrder = 1; return m; }

/** Anything that can be drawn as a car. The origin is on the ground under the middle of the front axle. */
export interface CarVisual {
  root: THREE.Group; id: string; eye: [number, number, number]; door: [number, number]; size: { L: number; W: number; H: number; fo: number; wb: number; R: number };
  setPaint(hex: string): void; lamps(brake: number, head: number, left: number): void; setDriver(v: number | null): void; look(yaw: number): void; close?(on: boolean): void; near(on: boolean): void; cockpit(on: boolean): void;
  wheel(i: number, y: number, steer: number, spin: number): void; steering(a: number): void; dispose(): void;
}
let env: THREE.Texture | null = null; export const setCarEnv = (t: THREE.Texture) => { env = t; };
const geos = new Map<string, CarGeo>(), atlases = new Map<string, Atlas>(), wheels4 = new Map<string, THREE.BufferGeometry>();

export class ProcCar implements CarVisual {
  root = new THREE.Group(); id: string; eye: [number, number, number]; door: [number, number]; size; private m: CarMats; private hubs: THREE.Mesh[] = []; private far: THREE.Mesh; private cabin: THREE.Mesh; private drv: ReturnType<typeof driver> | null = null; private seat: [number, number, number]; private rim: THREE.Mesh; private own: Atlas | null = null; private glass: THREE.Mesh; private hideDriver = false; private isNear = true;
  constructor(id: string, player: boolean) {
    const d = designOf(id)!; this.id = id; this.size = { L: d.L, W: d.W, H: d.H, fo: d.fo, wb: d.wb, R: d.R };
    const k = id + (player ? 1 : 0); let g = geos.get(k); if (!g) { g = buildGeometry(d, player ? 1 : 0.62); geos.set(k, g); }
    let a: Atlas; if (player) a = this.own = buildAtlas(d, 2048); else { a = atlases.get(id)!; if (!a) { a = buildAtlas(d, 1024); atlases.set(id, a); } }
    this.m = carMaterials(a, env, player, d.tint); const body = new THREE.Mesh(g.body, this.m.body); body.castShadow = body.receiveShadow = true; this.cabin = new THREE.Mesh(g.cabin, this.m.cabin); this.glass = new THREE.Mesh(g.glass, this.m.glass); this.glass.renderOrder = 3; this.root.add(body, this.cabin, this.glass);
    this.eye = g.eye; this.seat = g.seat; this.door = [d.W / 2 + 0.55, g.seat[2] + 0.1];
    const wg = wheelGeometry(d), wm = wheelMaterials(env); let w4 = wheels4.get(id); if (!w4) { const all: THREE.BufferGeometry[] = [[], []].map((_, m) => { const gr = wg.groups[m], parts: THREE.BufferGeometry[] = []; for (const z of [0, -d.wb]) for (const s of [1, -1]) { const q = wg.clone(); q.setIndex(Array.from(wg.index!.array).slice(gr.start, gr.start + gr.count)); q.clearGroups(); if (s < 0) q.rotateY(Math.PI); q.translate(s * d.track / 2, d.R, z); parts.push(q); } return mergeGeometries(parts)!; }); w4 = mergeGeometries(all, true)!; wheels4.set(id, w4); }
    if (!player) { const b = contactShadow(); b.scale.set(d.W * 1.42, 1, d.L * 1.24); b.position.set(0, 0.03, d.fo - d.L / 2); this.root.add(b); }
    this.far = new THREE.Mesh(w4, wm); this.root.add(this.far); this.far.visible = false;
    for (let i = 0; i < 4; i++) { const h = new THREE.Mesh(wg, wm); h.castShadow = true; h.rotation.order = 'YXZ'; h.position.set((i % 2 ? -1 : 1) * d.track / 2, d.R, i < 2 ? 0 : -d.wb); this.hubs.push(h); this.root.add(h); }
    // steering wheel
    const r = new THREE.TorusGeometry(0.18, 0.014, 10, 40), sp = [new THREE.BoxGeometry(0.34, 0.035, 0.015), new THREE.BoxGeometry(0.035, 0.18, 0.015).translate(0, -0.09, 0), new THREE.CylinderGeometry(0.055, 0.055, 0.03, 16).rotateX(Math.PI / 2)]; const sg = mergeGeometries([r, ...sp].map((q) => { q.deleteAttribute('uv'); return q; }))!; const n = sg.attributes.position.count; sg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.02), 3)); this.rim = new THREE.Mesh(sg, personMat); const h = new THREE.Group(); h.position.set(...g.wheelAt); h.rotation.x = 0.42; h.add(this.rim); this.root.add(h);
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
  near(on: boolean) { if (on === this.isNear) return; this.isNear = on; this.cabin.visible = on; this.far.visible = !on; for (const h of this.hubs) h.visible = on; this.rim.visible = on; this.applyDriver(); }
  cockpit(on: boolean) { this.hideDriver = on; this.applyDriver(); this.glass.visible = !on; }
  wheel(i: number, y: number, st: number, spin: number) { const h = this.hubs[i]; h.position.y = y; h.rotation.y = st + (i % 2 ? Math.PI : 0); h.rotation.x = i % 2 ? -spin : spin; }
  steering(a: number) { this.rim.rotation.z = -a; }
  dispose() { this.m.body.dispose(); this.m.glass.dispose(); this.m.cabin.dispose(); if (this.own) for (const t of [this.own.map, this.own.mask, this.own.lamp]) t.dispose(); }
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
  root = new THREE.Group(); id = 'concept'; eye: [number, number, number] = [0, 0.99, 0.42 - 1.486]; door: [number, number] = [1.5, -1.1]; size = { L: 4.37, W: 1.95, H: 1.15, fo: 0.9, wb: 2.8, R: 0.384 };
  private hubs: THREE.Group[] = []; private spins: THREE.Group[] = []; private at: THREE.Vector3[] = []; private st: THREE.Object3D; private rest = new THREE.Quaternion(); private paint: THREE.MeshPhysicalMaterial; private brake: THREE.MeshStandardMaterial; private q = new THREE.Quaternion(); private glass: THREE.Object3D[] = [];
  constructor() { const g = proto!.clone(true), inner = new THREE.Group(); inner.position.z = -1.486; this.root.add(inner); const get = (n: string) => g.getObjectByName(n)!; let p!: THREE.MeshPhysicalMaterial, b!: THREE.MeshStandardMaterial;
    g.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const mt = m.material as THREE.MeshPhysicalMaterial; if (mt.name === 'Paint 1 Carmine') m.material = p ||= mt.clone(); if (mt.name === 'Brakelight') m.material = b ||= mt.clone(); if (mt.name === 'Glass') this.glass.push(m); }); this.paint = p; this.brake = b;
    const body = get('Body'); body.scale.x *= NARROW; inner.add(body); for (const id of ['FL', 'FR', 'RL', 'RR']) { const w = get('Wheel_' + id), c = get('Caliper_' + id), hub = new THREE.Group(), spin = new THREE.Group(); if (id[0] === 'F') for (const o of [w, c]) { o.rotation.reorder('YXZ'); o.rotation.y = 0; } this.at.push(new THREE.Vector3(w.position.x * NARROW, 0, w.position.z)); c.position.set(0, 0, 0); w.position.set(0, 0, 0); spin.add(w); hub.add(spin, c); hub.position.copy(this.at[this.at.length - 1]).setY(0.384); inner.add(hub); this.hubs.push(hub); this.spins.push(spin); }
    this.st = get('SteeringWheel'); this.st.rotation.y = 0; inner.add(this.st); this.rest.copy(this.st.quaternion); }
  setPaint(hex: string) { this.paint.color.set(hex); } lamps(b: number) { this.brake.emissiveIntensity = 0.9 + b * 8; } setDriver() { /* single central seat behind dark glass */ } look() { /* none */ } near() { /* always detailed */ }
  cockpit(on: boolean) { for (const g of this.glass) g.visible = !on; }
  wheel(i: number, y: number, st: number, spin: number) { this.hubs[i].position.y = y; this.hubs[i].rotation.y = st; this.spins[i].rotation.x = spin; }
  steering(a: number) { this.st.quaternion.copy(this.rest).multiply(this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a)); } dispose() { this.paint.dispose(); this.brake.dispose(); }
}
export const makeCar = (id: string, player: boolean): CarVisual => (id === 'concept' && proto ? new ConceptCar() : new ProcCar(designOf(id) ? id : 'hatch', player));
