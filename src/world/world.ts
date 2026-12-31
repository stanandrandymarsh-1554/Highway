import { SUN } from './sun.ts';
import type { Solid } from '../physics/crash.ts';
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { centerX, centerY, headingAt, height, noise, INNER, OUTER, LANE0, LANE_END, LANE_W } from './road.ts';
import { makeGroundMaterial, makeNoiseTexture } from './ground-material.ts';
import { Props, type PropSet } from './props.ts';

const CHUNK = 256, ROWS = 48, AHEAD = 12, BEHIND = 3;
const span = (a: number, b: number, s: number) => { const o: number[] = []; for (let v = a; v < b; v += s) o.push(v); return o; };
const half = [0, 3.5, 5.6, INNER, LANE0, LANE0 + LANE_W, LANE0 + 2 * LANE_W, LANE_END, OUTER, OUTER + 0.6, OUTER + 2, OUTER + 4, OUTER + 7, 34, 40, 48, 58, 69, 80, 92, 105, ...span(119, 260, 15), ...span(260, 900, 21), ...span(900, 1700, 54), 1750, 2100, 2700, 3400];
const COLS = [...half.slice(1).reverse().map((v) => -v), ...half];
const NC = COLS.length;

interface Chunk { ci: number; x0: number; mesh: THREE.Mesh; props: PropSet }

export { SUN };
const HAZE = new THREE.Color(0.47, 0.53, 0.62);

export class World {
  scene: THREE.Scene; ox = 0; oz = 0; sun: THREE.DirectionalLight; props = new Props(); mountains: THREE.Mesh;
  private chunks = new Map<number, Chunk>(); noise = makeNoiseTexture(); private mat: THREE.Material; private index: THREE.BufferAttribute; private free: THREE.BufferGeometry[] = [];

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.scene = scene; this.mat = makeGroundMaterial(this.noise);
    const idx: number[] = []; for (let r = 0; r < ROWS; r++) for (let c = 0; c < NC - 1; c++) { const a = r * NC + c, b = a + 1, d = a + NC, e = d + 1; idx.push(a, d, b, b, d, e); }
    this.index = new THREE.BufferAttribute(new Uint16Array(idx), 1);
    scene.fog = new THREE.FogExp2(HAZE, 0.000105);
    this.sun = new THREE.DirectionalLight(0xffdcae, 5); this.sun.castShadow = true;
    const sc = this.sun.shadow; sc.mapSize.set(2048, 2048); sc.camera.left = sc.camera.bottom = -14; sc.camera.right = sc.camera.top = 14; sc.camera.near = 1; sc.camera.far = 90; sc.bias = -0.0003; sc.normalBias = 0.025; sc.radius = 3;
    scene.add(this.sun, this.sun.target, this.props.group);
    this.bakeSky(renderer); this.mountains = this.makeMountains(); scene.add(this.mountains);
  }

  private bakeSky(renderer: THREE.WebGLRenderer) {
    const sky = new Sky(); sky.scale.setScalar(1000); const u = sky.material.uniforms;
    u.rayleigh.value = 1.25; u.mieCoefficient.value = 0.0025; u.mieDirectionalG.value = 0.78; u.sunPosition.value.copy(SUN);
    u.cloudCoverage.value = 0.3; u.cloudDensity.value = 0.42; u.cloudElevation.value = 0.55; u.time.value = 900;
    const s = new THREE.Scene(); s.add(sky);
    // what the car's paint reflects below the horizon: sunlit sand with a dark road through it
    const disc = new THREE.Mesh(new THREE.CircleGeometry(480, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.44, 0.25, 0.13) })); disc.rotation.x = -Math.PI / 2; disc.position.y = -3;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(26, 900), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.15, 0.142, 0.135) })); road.rotation.x = -Math.PI / 2; road.position.y = -2.9;
    s.add(disc, road);
    const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
    u.showSunDisc.value = 0; const pm = new THREE.PMREMGenerator(renderer); this.scene.environment = pm.fromScene(s, 0, 0.1, 2000, { size: 512 }).texture; this.scene.environmentIntensity = 0.3; this.scene.backgroundIntensity = 0.5;
    disc.visible = road.visible = false; u.showSunDisc.value = 1;
    const rt = new THREE.WebGLCubeRenderTarget(1536, { type: THREE.HalfFloatType, generateMipmaps: false }); const cc = new THREE.CubeCamera(0.1, 2000, rt); cc.update(renderer, s);
    this.scene.background = rt.texture; renderer.toneMapping = tm; sky.material.dispose(); pm.dispose();
  }

  /** Distant ranges on a ring that follows the camera; haze is baked into the vertex colours. */
  private makeMountains() {
    const N = 720, pos: number[] = [], colr: number[] = [], ix: number[] = [], sunXZ = new THREE.Vector2(SUN.x, SUN.z).normalize();
    const ridge = (a: number, s: number, o: number) => { let v = 0, am = 0.5, f = s; for (let i = 0; i < 5; i++) { v += am * (1 - Math.abs(2 * noise(Math.cos(a) * f + o + 50, Math.sin(a) * f + 50) - 1)); f *= 2.05; am *= 0.5; } return v; };
    const layers = [{ r: 15500, h: 1050, s: 4.5, o: 3, haze: 0.6 }, { r: 12500, h: 640, s: 6.5, o: 17, haze: 0.38 }, { r: 9800, h: 330, s: 8.5, o: 41, haze: 0.2 }];
    for (const L of layers) {
      const base = pos.length / 3, ROW = 7;
      for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2, e = ridge(a, L.s, L.o), pk = Math.max(0, e - 0.42) * 2.2;
        for (let j = 0; j <= ROW; j++) { const t = j / ROW, r = L.r + t * 900, rough = (noise(i * 0.9 + L.o, j * 1.7) - 0.5) * 0.24 * t * (1 - t) * 4, y = -160 + pk * L.h * (Math.pow(t, 1.15) + rough) + 60 * t;
          pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
          const da = 0.012, sl = (ridge(a + da, L.s, L.o) - ridge(a - da, L.s, L.o)) / (2 * da), facing = -(Math.cos(a) * sunXZ.x + Math.sin(a) * sunXZ.y);
          let li = 0.5 + 0.28 * facing + 0.13 * Math.max(-1.4, Math.min(1.4, sl * 0.5 * (-Math.sin(a) * -sunXZ.x + Math.cos(a) * -sunXZ.y))) + (noise(i * 0.55, j * 1.3 + L.o) - 0.5) * 0.42; li = Math.max(0.12, li);
          const hz = L.haze + (1 - L.haze) * 0.5 * (1 - t);
          colr.push(0.72 * li * (1 - hz) + HAZE.r * hz * 0.97, 0.31 * li * (1 - hz) + HAZE.g * hz * 0.97, 0.19 * li * (1 - hz) + HAZE.b * hz * 1.0); } }
      for (let i = 0; i < N; i++) for (let j = 0; j < ROW; j++) { const a = base + i * (ROW + 1) + j, b = a + ROW + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3)); g.setIndex(ix);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })); m.frustumCulled = false; m.renderOrder = -1; return m;
  }

  private build(ci: number): Chunk {
    const z0 = ci * CHUNK, x0 = centerX(z0), dz = CHUNK / ROWS, W = NC, H = ROWS + 3;
    const xs = new Float64Array(W * H), ys = new Float64Array(W * H);
    for (let r = 0; r < H; r++) { const z = z0 + (r - 1) * dz, cx = centerX(z), k = 1 / Math.cos(headingAt(z)); for (let c = 0; c < W; c++) { const x = cx + COLS[c] * k; xs[r * W + c] = x; ys[r * W + c] = height(x, z); } }
    let g = this.free.pop();
    if (!g) { g = new THREE.BufferGeometry(); const n = W * (ROWS + 1); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aRoad', new THREE.BufferAttribute(new Float32Array(n * 4), 4)); g.setIndex(this.index); }
    const P = g.attributes.position.array as Float32Array, Nn = g.attributes.normal.array as Float32Array, A = g.attributes.aRoad.array as Float32Array;
    let lo = 1e9, hi = -1e9;
    for (let r = 0; r <= ROWS; r++) for (let c = 0; c < W; c++) {
      const i = r * W + c, s = (r + 1) * W + c, l = c > 0 ? s - 1 : s, q = c < W - 1 ? s + 1 : s, y = ys[s]; lo = Math.min(lo, y); hi = Math.max(hi, y);
      P[i * 3] = xs[s] - x0; P[i * 3 + 1] = y; P[i * 3 + 2] = r * dz;
      // surface gradient on the skewed grid
      const gx = (ys[q] - ys[l]) / (xs[q] - xs[l]), sk = (xs[s + W] - xs[s - W]) / (2 * dz), gz = (ys[s + W] - ys[s - W]) / (2 * dz) - gx * sk, il = 1 / Math.sqrt(1 + gx * gx + gz * gz);
      Nn[i * 3] = -gx * il; Nn[i * 3 + 1] = il; Nn[i * 3 + 2] = -gz * il;
      A[i * 4] = COLS[c]; A[i * 4 + 1] = r * dz; A[i * 4 + 2] = COLS[c]; A[i * 4 + 3] = y;
    }
    for (const k of ['position', 'normal', 'aRoad']) g.attributes[k].needsUpdate = true;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (lo + hi) / 2, CHUNK / 2), 3700);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-4200, lo, 0), new THREE.Vector3(4200, hi, CHUNK));
    const mesh = new THREE.Mesh(g, this.mat); mesh.receiveShadow = true; this.scene.add(mesh);
    return { ci, x0, mesh, props: Props.scatter(ci, x0) };
  }

  /** Keep geometry loaded around the car and the render origin close to it. Returns the origin shift, if any. */
  update(px: number, pz: number, all = false): [number, number] | null {
    let shift: [number, number] | null = null, dirty = this.stale; this.stale = false; const cc = Math.floor(pz / CHUNK);
    if (Math.hypot(px - this.ox, pz - this.oz) > 1200) { const nx = Math.round(px), nz = Math.round(pz); shift = [nx - this.ox, nz - this.oz]; this.ox = nx; this.oz = nz; dirty = true; }
    for (const [k, c] of this.chunks) if (k < cc - BEHIND || k > cc + AHEAD) { this.scene.remove(c.mesh); this.free.push(c.mesh.geometry); this.chunks.delete(k); dirty = true; }
    for (let o = 0; o <= AHEAD + BEHIND; o++) { const ci = cc + (o <= AHEAD ? o : AHEAD - o); if (!this.chunks.has(ci)) { this.chunks.set(ci, this.build(ci)); dirty = true; if (!all) break; } }
    if (dirty) { for (const c of this.chunks.values()) c.mesh.position.set(c.x0 - this.ox, 0, c.ci * CHUNK - this.oz);
      this.props.rebuild([...this.chunks.values()].filter((c) => c.ci <= cc + 6 && c.ci >= cc - 1).sort((a, b) => Math.abs(a.ci - cc) - Math.abs(b.ci - cc)), this.ox, this.oz); }
    this.mountains.position.set(px - this.ox, centerY(pz), pz - this.oz);
    return shift;
  }

  // ---- poles, cacti, rocks and signs that cars can hit
  private solidOf = new WeakMap<object, Solid[]>(); private falling: { m: THREE.Mesh; x: number; z: number; ax: THREE.Vector3; q0: THREE.Quaternion; a: number; w: number }[] = [];
  solidsNear(x: number, z: number, r: number, out: Solid[]) {
    const cc = Math.floor(z / CHUNK); for (const ci of new Set([cc, Math.floor((z - r) / CHUNK), Math.floor((z + r) / CHUNK)])) { const c = this.chunks.get(ci); if (!c) continue; let L = this.solidOf.get(c); if (!L) { L = Props.solids(c.props, c.x0, ci * CHUNK); this.solidOf.set(c, L); } for (const s of L) if (Math.abs(s.z - z) < r + (s.r ?? 1) && Math.abs(s.x - x) < r + (s.r ?? 1)) out.push(s); }
  }
  /** Something gave way: take it out of the scenery and let it fall the way it was pushed. */
  knock(s: Solid, vx: number, vz: number) {
    const f = s.ref as { k: string; m: THREE.Matrix4 } | undefined; if (!f) return; for (const c of this.chunks.values()) { const L = c.props[f.k], i = L ? L.indexOf(f.m) : -1; if (i < 0) continue; L.splice(i, 1); const so = this.solidOf.get(c); if (so) so.splice(so.indexOf(s), 1);
      const drop = (k: string, mat: THREE.Matrix4) => { const src = this.props.meshes[k], m = new THREE.Mesh(src.geometry, src.material); m.castShadow = true; mat.decompose(m.position, m.quaternion, m.scale); const X = m.position.x + c.x0, Z = m.position.z + c.ci * CHUNK, l = Math.hypot(vx, vz) || 1; this.scene.add(m); this.falling.push({ m, x: X, z: Z, ax: new THREE.Vector3(vz / l, 0, -vx / l), q0: m.quaternion.clone(), a: 0.05, w: 0.4 + l * (k === 'pole' ? 0.02 : 0.16) }); };
      drop(f.k, f.m); if (f.k === 'leg') for (const k of ['sign0', 'sign1', 'leg']) for (const q of [...(c.props[k] ?? [])]) if (Math.abs(q.elements[14] - f.m.elements[14]) < 1 && Math.abs(q.elements[12] - f.m.elements[12]) < 4) { c.props[k].splice(c.props[k].indexOf(q), 1); drop(k, q); } this.stale = true; return; } }
  private stale = false;
  topple(dt: number) { for (const f of [...this.falling]) { if (f.a < 1.5) { f.w += Math.sin(f.a) * 4.5 * dt; f.a = Math.min(1.5, f.a + f.w * dt); if (f.a >= 1.5 && f.w > 0.9) { f.w *= -0.22; f.a = 1.49; } f.m.quaternion.setFromAxisAngle(f.ax, f.a).multiply(f.q0); } f.m.position.x = f.x - this.ox; f.m.position.z = f.z - this.oz; if (this.falling.length > 24) { this.scene.remove(f.m); this.falling.splice(this.falling.indexOf(f), 1); } } }

  aimSun(x: number, y: number, z: number) { // snap to texels so the shadow doesn't crawl
    const t = 28 / 2048 * 8, sx = Math.round((x - this.ox) / t) * t, sy = Math.round(y / t) * t, sz = Math.round((z - this.oz) / t) * t;
    this.sun.target.position.set(sx, sy, sz); this.sun.position.set(sx + SUN.x * 45, sy + SUN.y * 45, sz + SUN.z * 45);
  }
}
