import * as THREE from 'three';
import type { Vehicle } from '../physics/vehicle.ts';

import { height } from '../world/road.ts';
import type { Impact } from '../physics/crash.ts';

const MAX = 420, SEG = 1400, BITS = 260;
/** Tyre smoke, sand plumes and skid marks. Everything is stored relative to the floating origin. */
export class Effects {
  private pos = new Float32Array(MAX * 3); private dat = new Float32Array(MAX * 4); private vel = new Float32Array(MAX * 3); private life = new Float32Array(MAX); private max = new Float32Array(MAX); private kind = new Uint8Array(MAX);
  private next = 0; private geo = new THREE.BufferGeometry(); mat: THREE.ShaderMaterial;
  private sp = new Float32Array(SEG * 4 * 3); private sa = new Float32Array(SEG * 4); private sgeo = new THREE.BufferGeometry(); private sn = 0; private trails = new WeakMap<Vehicle, { acc: number[]; last: ({ l: number[]; r: number[]; a: number } | null)[] }>();

  private bits!: THREE.InstancedMesh; private bp = new Float64Array(BITS * 3); private bv = new Float32Array(BITS * 3); private br = new Float32Array(BITS * 4); private bl = new Float32Array(BITS); private bs = new Float32Array(BITS * 3); private bn = 0; private steamT = 0;
  /** Broken glass, trim and paint thrown out of a crash. World positions; `vel` is the wreck's own motion. */
  burst(i: Impact, vel: number[], paint: string) {
    const n = Math.min(70, Math.round((i.v - 2.5) * 3.2)); if (n <= 0) return; const c = new THREE.Color(), r = () => Math.random() - 0.5, sp = 1 + i.v * 0.16;
    for (let k = 0; k < n; k++) { const b = this.bn = (this.bn + 1) % BITS, q = Math.random(), glass = q < 0.5; this.bp.set([i.x + r() * 0.9, i.y + r() * 0.5, i.z + r() * 0.9], b * 3); this.bv.set([vel[0] * 0.7 + r() * 2 * sp, 1 + Math.random() * 1.6 * sp, vel[2] * 0.7 + r() * 2 * sp], b * 3); this.br.set([r(), r(), r(), 4 + Math.random() * 14], b * 4); this.bl[b] = 14 + Math.random() * 10; const s = glass ? 0.012 + Math.random() * 0.018 : 0.03 + Math.random() ** 3 * 0.2; this.bs.set(glass ? [s, s * 0.6, s] : [s, 0.006 + s * 0.08, s * (0.4 + Math.random())], b * 3); this.bits.setColorAt(b, glass ? c.setRGB(0.55, 0.72, 0.7) : q < 0.8 ? c.setRGB(0.03, 0.03, 0.032) : c.set(paint)); }
    this.bits.instanceColor!.needsUpdate = true; }
  /** Dust knocked off the panels, at a point relative to the floating origin. */
  puff(x: number, y: number, z: number, v: number) { for (let k = 0; k < Math.min(16, v); k++) { const r = () => Math.random() - 0.5; this.emit(x + r(), y + r() * 0.4, z + r(), r() * 3, 0.4 + Math.random(), r() * 3, 0.5, 0.2, 0.9 + Math.random(), 0.5); } }
  /** Coolant boiling off a holed radiator. */
  steam(x: number, y: number, z: number, k: number, dt: number) { this.steamT += dt * 26 * k; while (this.steamT > 1) { this.steamT--; const r = () => Math.random() - 0.5; this.emit(x + r() * 0.5, y, z + r() * 0.3, r() * 0.5, 1.1 + Math.random() * 0.8, r() * 0.5, 0.35, 0.34 * k, 1.8 + Math.random() * 1.2, 0); } }
  private bitStep(dt: number, ox: number, oz: number) {
    const m = BM, q = BQ, e = BE, p = BP, s = BS; for (let b = 0; b < BITS; b++) { if (this.bl[b] <= 0) { if (this.bl[b] > -1) { this.bl[b] = -1; m.makeScale(0, 0, 0); this.bits.setMatrixAt(b, m); } continue; } this.bl[b] -= dt; const i = b * 3, P = this.bp, V = this.bv, w = this.br[b * 4 + 3]; V[i + 1] -= 9.81 * dt; P[i] += V[i] * dt; P[i + 1] += V[i + 1] * dt; P[i + 2] += V[i + 2] * dt; const g = height(P[i], P[i + 2]) + 0.03; if (P[i + 1] < g) { P[i + 1] = g; if (V[i + 1] < -0.6) { V[i + 1] *= -0.32; V[i] *= 0.7; V[i + 2] *= 0.7; this.br[b * 4 + 3] *= 0.6; } else { V[i + 1] = 0; const f = Math.exp(-dt * 7); V[i] *= f; V[i + 2] *= f; this.br[b * 4 + 3] *= f; } }
      const t = this.bl[b] * 1.7; e.set(this.br[b * 4] * w * t, this.br[b * 4 + 1] * 6, this.br[b * 4 + 2] * w * t); q.setFromEuler(e); const f = Math.min(1, this.bl[b]); m.compose(p.set(P[i] - ox, P[i + 1], P[i + 2] - oz), q, s.set(this.bs[i] * f, this.bs[i + 1] * f, this.bs[i + 2] * f)); this.bits.setMatrixAt(b, m); }
    this.bits.instanceMatrix.needsUpdate = true; }

  constructor(scene: THREE.Scene) {
    this.bits = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.35 }), BITS); this.bits.frustumCulled = false; this.bits.setColorAt(0, new THREE.Color(1, 1, 1)); this.bl.fill(-0.5); scene.add(this.bits);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); this.geo.setAttribute('dat', new THREE.BufferAttribute(this.dat, 4));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 800 } },
      vertexShader: 'attribute vec4 dat; uniform float h; varying vec4 v; void main(){ v = dat; vec4 p = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix*p; gl_PointSize = min(dat.x * h * projectionMatrix[1][1] / max(-p.z,.3), 900.); }',
      fragmentShader: 'varying vec4 v; float n(vec2 p){ return sin(p.x*7.+v.w*9.)*sin(p.y*6.3+v.w*5.)*.5+.5; } void main(){ vec2 c = gl_PointCoord*2.-1.; float r = dot(c,c); if(r>1.) discard; float a = (1.-r)*(1.-r)*(.65+.35*n(c+v.w)); vec3 k = mix(vec3(.62,.61,.60), vec3(.60,.45,.31), v.z); k *= .82+.28*(-c.y*.5+.5); gl_FragColor = vec4(k, a*v.y);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
    const pts = new THREE.Points(this.geo, this.mat); pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
    const ix = new Uint32Array(SEG * 6); for (let i = 0; i < SEG; i++) ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    this.sgeo.setIndex(new THREE.BufferAttribute(ix, 1)); this.sgeo.setAttribute('position', new THREE.BufferAttribute(this.sp, 3)); this.sgeo.setAttribute('al', new THREE.BufferAttribute(this.sa, 1));
    const sm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, vertexShader: 'attribute float al; varying float a; void main(){ a=al; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float a; void main(){ gl_FragColor=vec4(.012,.011,.010,a); }' });
    const sk = new THREE.Mesh(this.sgeo, sm); sk.frustumCulled = false; sk.renderOrder = 0; scene.add(sk);
  }

  shift(dx: number, dz: number) { for (const a of [this.pos, this.sp]) for (let i = 0; i < a.length; i += 3) { a[i] -= dx; a[i + 2] -= dz; } this.trails = new WeakMap(); this.sgeo.attributes.position.needsUpdate = true; }

  private emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, alpha: number, life: number, sand: number) {
    const i = this.next = (this.next + 1) % MAX; this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.dat.set([size, 0, sand, Math.random() * 6], i * 4); this.life[i] = this.max[i] = life; this.kind[i] = alpha * 255;
  }

  /** What one car's tyres throw up and leave behind. */
  private tyres(car: Vehicle, dt: number, ox: number, oz: number) {
    let T = this.trails.get(car); if (!T) this.trails.set(car, T = { acc: [0, 0, 0, 0], last: [null, null, null, null] }); const { acc, last } = T;
    for (let i = 0; i < 4; i++) {
      const w = car.wheels[i], loose = w.g.loose > 0.3, v = Math.abs(w.vx), x = w.px - ox, z = w.pz - oz;
      let rate = 0, a = 0;
      if (w.contact) {
        if (loose) { const p = Math.min(1, v / 22) + Math.min(1, w.slideSpeed / 8); rate = p * 34; a = 0.16 + 0.2 * Math.min(1, p); }
        else { const p = Math.min(1, Math.max(0, (w.slideSpeed - 1.6) / 6)) * Math.min(1.4, w.load / 4500) * (w.rho > 1.05 ? 1 : 0.2); rate = p * 46; a = p * 0.5; }
      }
      acc[i] += rate * dt; while (acc[i] > 1) { acc[i]--; const r = () => Math.random() - 0.5, k = loose ? 0.3 : 0.22; this.emit(x + r() * 0.3, w.py + 0.12, z + r() * 0.4, car.vel[0] * k + r() * 1.2, 0.5 + Math.random() * 0.9, car.vel[2] * k + r() * 1.2, loose ? 0.7 : 0.45, a, loose ? 1.6 + Math.random() * 1.3 : 1.1 + Math.random(), loose ? 1 : 0); }
      // skid marks
      const mark = w.contact ? loose ? Math.min(0.28, 0.1 + w.slideSpeed * 0.03) * (v > 0.5 ? 1 : 0) : Math.min(0.62, Math.max(0, w.rho - 0.92) * 0.45 * Math.min(1, w.slideSpeed / 1.5)) : 0;
      if (mark > 0.02 && v + w.slideSpeed > 0.6) {
        const hw = 0.125, L = car.R, y = w.py + 0.008, l = [x + L[0] * hw, y + L[1] * hw, z + L[2] * hw], r = [x - L[0] * hw, y - L[1] * hw, z - L[2] * hw], p = last[i];
        if (!p) last[i] = { l, r, a: 0 };
        else if (Math.hypot(l[0] - p.l[0], l[2] - p.l[2]) > 0.22) { const s = this.sn = (this.sn + 1) % SEG; this.sp.set([...p.l, ...p.r, ...l, ...r], s * 12); this.sa.set([p.a, p.a, mark, mark], s * 4); last[i] = { l, r, a: mark };
          for (const [k, n] of [['position', 12], ['al', 4]] as const) { const at = this.sgeo.attributes[k] as THREE.BufferAttribute; at.addUpdateRange(s * n, n); at.needsUpdate = true; } }
      } else last[i] = null;
    } }
  /** others: cars nearby that are sliding about on full physics too. */
  update(car: Vehicle, dt: number, ox: number, oz: number, others: Vehicle[] = []) {
    this.bitStep(dt, ox, oz); this.tyres(car, dt, ox, oz); for (const c of others) this.tyres(c, dt, ox, oz);
    for (let i = 0; i < MAX; i++) { if (this.life[i] <= 0) { this.dat[i * 4 + 1] = 0; continue; } this.life[i] -= dt; const t = 1 - this.life[i] / this.max[i], d = Math.exp(-dt * 1.4); this.vel[i * 3] = this.vel[i * 3] * d + 0.9 * dt; this.vel[i * 3 + 2] *= d; this.vel[i * 3 + 1] *= d;
      for (let k = 0; k < 3; k++) this.pos[i * 3 + k] += this.vel[i * 3 + k] * dt; this.dat[i * 4] += dt * (1.7 - t); this.dat[i * 4 + 1] = this.kind[i] / 255 * Math.min(1, t * 8) * (1 - t) * (1 - t); }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.dat.needsUpdate = true;
  }
  afterRender() { for (const k of ['position', 'al']) (this.sgeo.attributes[k] as THREE.BufferAttribute).clearUpdateRanges(); }
}
const BM = new THREE.Matrix4(), BQ = new THREE.Quaternion(), BE = new THREE.Euler(), BP = new THREE.Vector3(), BS = new THREE.Vector3();
