import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import carUrl from '../assets/car.glb?url';
import type { Vehicle } from '../physics/vehicle.ts';

export const PAINTS = [
  { name: 'Ember', c: '#a31508', m: 0.7 }, { name: 'Dune', c: '#a8814f', m: 0.6 }, { name: 'Bone', c: '#d9d3c4', m: 0.05 }, { name: 'Graphite', c: '#2a2d31', m: 0.75 },
  { name: 'Cobalt', c: '#0b2f77', m: 0.6 }, { name: 'Agave', c: '#1d4a3a', m: 0.6 }, { name: 'Sulphur', c: '#c79a06', m: 0.1 }, { name: 'Ink', c: '#07080a', m: 0.3 }];

export class CarModel {
  root = new THREE.Group(); private wheels: THREE.Group[] = []; private hubs: THREE.Group[] = []; private wheelBase: THREE.Vector3[] = [];
  private steering?: THREE.Object3D; private steerRest = new THREE.Quaternion(); private axis = new THREE.Vector3(); private paint!: THREE.MeshPhysicalMaterial; private brakeMat!: THREE.MeshStandardMaterial; private blob: THREE.Mesh;
  private m = new THREE.Matrix4(); private spinQ = new THREE.Quaternion();
  glass!: THREE.MeshPhysicalMaterial;

  constructor() { // soft ambient occlusion under the car
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d')!; g.filter = 'blur(11px)'; g.fillStyle = 'rgba(0,0,0,0.95)'; g.fillRect(24, 26, 80, 204);
    if (g.filter === undefined || !('filter' in g)) { /* Safari without canvas filters: gradient fallback */ }
    const img = g.getImageData(64, 6, 1, 1).data[3];
    if (img === 0) { g.clearRect(0, 0, 128, 256); g.filter = 'none'; for (let i = 0; i < 22; i++) { g.fillStyle = 'rgba(0,0,0,0.09)'; g.beginPath(); g.roundRect(8 + i * 1.3, 10 + i * 1.5, 112 - i * 2.6, 236 - i * 3, 24); g.fill(); } }
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 5.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
    this.blob.geometry.rotateX(-Math.PI / 2); this.blob.renderOrder = 1;
  }

  async load(scene: THREE.Scene, env: THREE.Texture, onProgress: (f: number) => void) {
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync(carUrl, (e) => onProgress(e.total ? e.loaded / e.total : 0.5));
    const get = (n: string) => gltf.scene.getObjectByName(n)!;
    const cast = /Paint|Glass|Trim|Tire|Rim|Mechanical/;
    gltf.scene.traverse((o) => { const me = o as THREE.Mesh; if (!me.isMesh) return; const mt = me.material as THREE.MeshStandardMaterial; me.castShadow = cast.test(mt.name) && mt.name !== 'Glass'; me.receiveShadow = !/Glass|light/.test(mt.name);
      if (mt.name === 'Glass') { if (!this.glass) this.glass = new THREE.MeshPhysicalMaterial({ name: 'Glass', color: 0x0a0d0f, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.42, envMapIntensity: 1.6, side: THREE.FrontSide, depthWrite: false, specularIntensity: 1 }); me.material = this.glass; me.renderOrder = 3; }
      else if (mt.name === 'Paint 1 Carmine') { if (!this.paint) { this.paint = (mt as THREE.MeshPhysicalMaterial); this.paint.clearcoat = 1; this.paint.clearcoatRoughness = 0.03; this.paint.roughness = 0.42; this.paint.normalScale.setScalar(0.14); } }
      else if (mt.name === 'Paint 2 Carmine') { mt.color.set(0x0c0d0f); mt.metalness = 0.3; mt.roughness = 0.32; }
      else if (mt.name === 'Brakelight') { this.brakeMat = mt; }
      else if (mt.name === 'Interior 3 Carmine') { mt.color.set(0x6d2a14); mt.metalness = 0; }
      else if (mt.name === 'Rim1') { mt.color.set(0x17181a); mt.metalness = 0.9; mt.roughness = 0.34; }
      else if (mt.name === 'Rim2') { mt.color.set(0xb9bcc0); mt.metalness = 1; mt.roughness = 0.2; }
      else if (mt.name === 'License') { mt.color.set(0xcfc7b0); }
      const mm = me.material as THREE.MeshStandardMaterial; mm.envMap = env; mm.envMapIntensity = /Glass|Rim|Mirror/.test(mt.name) ? 0.7 : /Paint/.test(mt.name) ? 0.42 : 0.3;
      if (mt.name === 'Tireside' || mt.name === 'Tiretread') { mt.roughness = 0.92; mt.metalness = 0; }
    });
    this.root.add(get('Body'));
    for (const id of ['FL', 'FR', 'RL', 'RR']) { const w = get('Wheel_' + id), c = get('Caliper_' + id), hub = new THREE.Group(); if (id[0] === 'F') for (const o of [w, c]) { o.rotation.reorder('YXZ'); o.rotation.y = 0; } // the source model is posed mid-turn
      const spin = new THREE.Group(); this.wheelBase.push(w.position.clone());
      c.position.set(0, 0, 0); w.position.set(0, 0, 0); spin.add(w); hub.add(spin, c); this.root.add(hub); this.wheels.push(spin); this.hubs.push(hub); }
    this.steering = get('SteeringWheel'); this.root.add(this.steering); this.steering.rotation.y = 0; this.steerRest.copy(this.steering.quaternion); this.axis.set(0, 1, 0);
    this.root.matrixAutoUpdate = true; scene.add(this.root, this.blob);
  }

  setPaint(i: number) { const p = PAINTS[i] ?? PAINTS[0]; this.paint.color.set(p.c); this.paint.metalness = p.m; }

  sync(car: Vehicle, ox: number, oz: number, spin: number[], lights: boolean) {
    const R = car.R, s = car.spec, off = s.cgToFront - 1.486; // model origin (ground, body centre) relative to the CG
    this.m.set(R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, 0, 0, 0, 1); this.root.quaternion.setFromRotationMatrix(this.m);
    const h = s.cgHeight;
    this.root.position.set(car.pos[0] - ox - R[3] * h + R[6] * off, car.pos[1] - R[4] * h + R[7] * off, car.pos[2] - oz - R[5] * h + R[8] * off);
    for (let i = 0; i < 4; i++) { const w = car.wheels[i], b = this.wheelBase[i]; this.hubs[i].position.set(b.x, w.q + h, b.z); this.hubs[i].rotation.set(0, w.steer, (w.left ? 1 : -1) * -(w.front ? s.camberF : s.camberR) * 0.0175 + 0, 'YXZ'); this.wheels[i].rotation.x = spin[i]; }
    if (this.steering) this.steering.quaternion.copy(this.steerRest).multiply(this.spinQ.setFromAxisAngle(this.axis, car.steer * s.steerRatio * 0.6));
    this.brakeMat.emissiveIntensity = lights ? 9 : 0.9;
    const f = car.wheels[0], g = car.wheels[2]; let cx = 0, cy = 0, cz = 0, n = 0; for (const w of car.wheels) { cx += w.px; cy += w.py; cz += w.pz; n++; }
    this.blob.visible = f.contact || g.contact; this.blob.position.set(cx / n - ox - R[6] * 0.05, cy / n + 0.012, cz / n - oz - R[8] * 0.05);
    const gn = f.g, F = new THREE.Vector3(R[6], R[7], R[8]), N = new THREE.Vector3(gn.nx, gn.ny, gn.nz), X = new THREE.Vector3().crossVectors(N, F).normalize(); F.crossVectors(X, N); this.blob.quaternion.setFromRotationMatrix(this.m.makeBasis(X, N, F));
  }
}
