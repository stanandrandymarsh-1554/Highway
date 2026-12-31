import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { centerX, headingAt, height, stopAt, nearestStop, lotEdge, LOT, OUTER, type Stop } from './road.ts';

export interface Box { x: number; z: number; yaw: number; hw: number; hl: number }
export interface Stall { x: number; z: number; yaw: number; dz: number; e: number; taken: object | null }
export interface Site { stop: Stop; group: THREE.Group; boxes: Box[]; stalls: Stall[]; pumps: Stall[]; door: { x: number; z: number }; populated: boolean }

/** World position of a point e metres past the shoulder, dz metres along from the middle of the stop. */
export function sitePoint(s: Stop, e: number, dz: number) { const z = s.z + dz, h = headingAt(z); return { x: centerX(z) - (OUTER + e) / Math.cos(h), z, h }; }

const colr = (g: THREE.BufferGeometry, c: number, x = 0, y = 0, z = 0) => { g.translate(x, y, z); const q = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) q.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const box = (w: number, h: number, l: number, c: number, x: number, y: number, z: number) => colr(new THREE.BoxGeometry(w, h, l), c, x, y + h / 2, z), cyl = (r: number, h: number, c: number, x: number, y: number, z: number) => colr(new THREE.CylinderGeometry(r, r, h, 12), c, x, y + h / 2, z);

function board(w: number, h: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void, emissive = 0.5) { const c = document.createElement('canvas'); c.width = 512; c.height = Math.round(512 * h / w); draw(c.getContext('2d')!, 512, c.height); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: emissive, roughness: 0.5 })); }
const text = (g: CanvasRenderingContext2D, s: string, x: number, y: number, px: number, c: string, al: CanvasTextAlign = 'center') => { g.font = `800 ${px}px Arial, sans-serif`; g.fillStyle = c; g.textAlign = al; g.fillText(s, x, y); };

export class Stops {
  sites = new Map<number, Site>(); private scene: THREE.Scene; private lotMat: THREE.MeshStandardMaterial; private std = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }); private glassMat = new THREE.MeshStandardMaterial({ color: 0x2e444c, roughness: 0.06, metalness: 0.3, envMapIntensity: 1 }); private proto: Record<string, THREE.Object3D> = {};
  constructor(scene: THREE.Scene, noise: THREE.Texture) {
    this.scene = scene; this.lotMat = new THREE.MeshStandardMaterial({ roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.lotMat.onBeforeCompile = (s) => { s.uniforms.tN = { value: noise }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aLot; varying vec4 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = aLot;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tN; varying vec4 vL; float ln(float x, float w){ float f = max(fwidth(x), 1e-4); return clamp((w*.5-abs(x))/f+.5,0.,1.)*min(1.,w/f); }').replace('#include <color_fragment>', `
        float e = vL.x, dz = vL.y; vec4 a = texture2D(tN, vL.xy/40.), b = texture2D(tN, vL.xy/7.), g = texture2D(tN, vL.xy);
        vec3 c = vec3(.105,.099,.092)*(.7+.6*a.r)*(.7+.6*g.g); c = mix(c, vec3(.02), (1.-smoothstep(.01,.05,texture2D(tN, vL.xy/47.+.3).b))*.55*smoothstep(.48,.6,a.a));
        float gas = vL.z; vec2 q = abs(vec2(e-19., dz+28.)) - vec2(8., 14.); float pad = gas*step(max(q.x,q.y), 0.); vec3 con = vec3(.40,.375,.335)*(.8+.35*a.r)*(.85+.3*g.g); con *= 1.-.45*max(ln(mod(e-19.,4.)-2.,.03), ln(mod(dz,4.)-2.,.03)); con *= 1.-.5*smoothstep(.55,.75,b.r)*a.a; c = mix(c, con, pad);
        float s0 = gas > .5 ? 7. : -43.5, s1 = gas > .5 ? 50.5 : 43.5; float inr = step(s0-.1,dz)*step(dz,s1+.1); float m = ln(mod(dz-s0+1.45,2.9)-1.45,.1)*step(33.6,e)*step(e,38.9)*inr;
        c = mix(c, vec3(.62,.61,.57), m*(.5+.5*smoothstep(.3,.6,b.a))); c *= 1.-.35*smoothstep(.62,.8,b.r)*step(33.6,e)*inr;
        float walk = step(39.2,e)*step(s0-1.,dz)*step(dz,s1+1.); c = mix(c, vec3(.46,.43,.38)*(.85+.3*a.r)*(1.-.4*ln(mod(dz,1.5)-.75,.02)), walk);
        c = mix(c, vec3(.5,.29,.15), smoothstep(.52,.72,a.a*.55+b.r*.45)*.55*smoothstep(8.,0.,min(vL.w, 9.)) ); diffuseColor.rgb = c;`); };
    this.build();
  }

  private build() {
    const mesh = (g: THREE.BufferGeometry[]) => { const m = new THREE.Mesh(mergeGeometries(g)!, this.std); m.castShadow = m.receiveShadow = true; return m; };
    // canopy: local +x = towards the road, z along it
    { const g: THREE.BufferGeometry[] = [box(15, 0.85, 26, 0xe9e4d8, 0, 4.9, 0), box(15.06, 0.3, 26.06, 0xb5271b, 0, 5.15, 0)]; for (const x of [-4, 4]) for (const z of [-8, 8]) g.push(box(0.4, 5, 0.4, 0xd5d0c4, x, 0, z));
      for (const x of [-4, 4]) { g.push(box(1.3, 0.16, 20, 0xb9b3a6, x, 0, 0)); for (const z of [-4, 4]) { g.push(box(0.62, 1.75, 1.0, 0xddd8cc, x, 0.16, z), box(0.64, 0.4, 1.02, 0xb5271b, x, 1.6, z), box(0.66, 0.45, 0.6, 0x14181a, x, 1.02, z)); for (const s of [1, -1]) g.push(cyl(0.02, 0.9, 0x111111, x + 0.36 * s, 0.6, z + 0.4), box(0.08, 0.2, 0.12, 0x1a7a3a, x + 0.36 * s, 0.95, z - 0.3)); } for (const z of [-9.4, 9.4]) g.push(cyl(0.09, 1.0, 0xd8b400, x, 0.1, z)); }
      for (const x of [-4, 4]) for (const z of [-6, 0, 6]) g.push(box(0.9, 0.04, 0.9, 0xfffdf4, x + (x > 0 ? -1.8 : 1.8), 4.87, z)); const o = new THREE.Group(); o.add(mesh(g)); const f = (x: number, ry: number) => { const b = board(6, 0.62, (c, W, H) => { c.fillStyle = '#e9e4d8'; c.fillRect(0, 0, W, H); text(c, 'COYOTE FUEL', W / 2, H * 0.8, H * 0.78, '#b5271b'); }, 0.25); b.position.set(x, 5.62, 6); b.rotation.y = ry; o.add(b); }; f(7.56, Math.PI / 2); this.proto.canopy = o; }
    const shop = (gas: boolean) => { const W = gas ? 28 : 24, D = 9.5, c = gas ? 0xd9c7a4 : 0xe4e0d6, tr = gas ? 0xb5271b : 0x1f6f78, g = [box(D, 4.1, W, c, 0, -0.6, 0), box(D + 0.4, 0.75, W + 0.4, 0xefe9db, 0, 3.4, 0), box(D + 0.46, 0.22, W + 0.46, tr, 0, 3.62, 0), box(1.7, 0.12, W * 0.8, tr, D / 2 + 0.8, 2.75, 0), box(0.12, 0.55, W - 1, 0x8d5f41, D / 2 + 0.01, 0, 0)];
      for (let z = -W / 2 + 2; z < W / 2 - 1; z += 3) g.push(box(0.14, 2.3, 0.1, 0xb9bcbd, D / 2 + 0.03, 0.4, z)); g.push(box(2, 1.3, 2.4, 0xb7b9b8, -1, 4.1, -5), box(1.6, 1, 1.6, 0xa8aaa9, 1, 4.1, 6), box(0.8, 1.9, 1.8, 0xe8f0f3, D / 2 + 0.5, 0, W / 2 - 3), box(0.82, 0.4, 1.82, 0x2a62a8, D / 2 + 0.5, 1.3, W / 2 - 3), box(1.4, 1.5, 2.2, 0x3b5a3a, -1, 0, W / 2 + 2)); for (let i = -2; i < 3; i++) g.push(cyl(0.09, 1, 0xd8b400, D / 2 + 1.9, 0, i * 3)); if (!gas) for (let i = 0; i < 3; i++) g.push(box(0.5, 0.45, 1.8, 0x7a4a2c, D / 2 + 1, 0, -9 + i * 2.6));
      const o = new THREE.Group(); o.add(mesh(g)); const w = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.1, W - 3.4), this.glassMat); w.position.set(D / 2 + 0.02, 1.5, 0); o.add(w); const d = mesh([box(0.1, 2.3, 1.9, 0x24282a, D / 2 + 0.04, 0, 0), box(0.12, 2, 0.8, 0x6d8790, D / 2 + 0.05, 0.12, -0.45), box(0.12, 2, 0.8, 0x6d8790, D / 2 + 0.05, 0.12, 0.45)]); o.add(d);
      const s = board(9, 1.25, (q, X, Y) => { q.fillStyle = gas ? '#b5271b' : '#1f6f78'; q.fillRect(0, 0, X, Y); text(q, gas ? 'MARKET' : 'MESA DINER', X / 2, Y * 0.78, Y * 0.8, '#fff6df'); }, 0.45); s.position.set(D / 2 + 0.35, 4.05, 0); s.rotation.y = Math.PI / 2; o.add(s); return o; };
    this.proto.shop1 = shop(true); this.proto.shop0 = shop(false);
    for (const gas of [true, false]) { const o = new THREE.Group(); o.add(mesh([box(0.45, 15, 0.45, 0x9a9b98, 0, -0.6, -1.7), box(0.45, 15, 0.45, 0x9a9b98, 0, -0.6, 1.7), box(0.7, 5.3, 5.6, 0x2b2b2b, 0, 9.4, 0)])); for (const s of [1, -1]) { const b = board(5.3, 5, (c, W, H) => { c.fillStyle = '#f3eddf'; c.fillRect(0, 0, W, H); if (gas) { c.fillStyle = '#b5271b'; c.fillRect(0, 0, W, H * 0.36); text(c, 'COYOTE', W / 2, H * 0.27, 110, '#fff6df'); [['REGULAR', '3.79'], ['PLUS', '4.19'], ['DIESEL', '4.45']].forEach(([a, p], i) => { text(c, a, 24, H * (0.53 + i * 0.19), 48, '#1b1b1b', 'left'); text(c, p, W - 22, H * (0.54 + i * 0.19), 78, '#1b1b1b', 'right'); }); } else { c.fillStyle = '#1f6f78'; c.fillRect(0, 0, W, H); text(c, 'MESA', W / 2, H * 0.36, 150, '#ffd9a0'); text(c, 'DINER', W / 2, H * 0.66, 140, '#fff6df'); text(c, 'OPEN 24 HOURS', W / 2, H * 0.87, 52, '#ffd9a0'); } }, 0.5); b.position.set(0, 12.05, s * 2.83); if (s < 0) b.rotation.y = Math.PI; b.position.z = s * 2.83; const face = b; face.rotation.y = s > 0 ? 0 : Math.PI; o.add(face); }
      // turn the sign to face along the road
      const post = o.children[0] as THREE.Mesh; post.geometry.rotateY(Math.PI / 2); for (const b of o.children.slice(1)) b.position.z = Math.sign(b.position.z) * 0.37; this.proto['sign' + (gas ? 1 : 0)] = o; }
    { const o = new THREE.Group(); o.add(mesh([cyl(0.09, 8.5, 0x5a5c5b, 0, -0.5, 0), box(1.9, 0.12, 0.3, 0x5a5c5b, 0, 7.95, 0), box(0.6, 0.1, 0.36, 0xfff8e8, 0.8, 7.88, 0), box(0.6, 0.1, 0.36, 0xfff8e8, -0.8, 7.88, 0), cyl(0.28, 0.8, 0xa9a598, 0, -0.1, 0)])); this.proto.lamp = o; }
  }

  private make(k: number): Site {
    const stop = stopAt(k), s: Site = { stop, group: new THREE.Group(), boxes: [], stalls: [], pumps: [], door: { x: 0, z: 0 }, populated: false }, gas = stop.gas;
    // paving, one strip following the road
    const p: number[] = [], l: number[] = [], ix: number[] = [], len = LOT.half + LOT.ramp, N = 80, C = 12, o = sitePoint(stop, 0, 0);
    for (let i = 0; i <= N; i++) { const dz = -len + 2 * len * i / N, ed = lotEdge(dz); for (let j = 0; j <= C; j++) { const e = -0.12 + (ed + 0.12) * j / C, q = sitePoint(stop, e, dz); p.push(q.x - o.x, height(q.x, q.z) + 0.025, q.z - o.z); l.push(e, dz, gas ? 1 : 0, Math.min(ed - e, len - Math.abs(dz))); } }
    for (let i = 0; i < N; i++) for (let j = 0; j < C; j++) { const a = i * (C + 1) + j, b = a + C + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aLot', new THREE.Float32BufferAttribute(l, 4)); g.setIndex(ix); g.computeVertexNormals(); if (g.attributes.normal.getY(20) < 0) { for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]]; g.setIndex(ix); g.computeVertexNormals(); }
    const lot = new THREE.Mesh(g, this.lotMat); lot.receiveShadow = true; s.group.add(lot);
    const put = (n: string, e: number, dz: number, solid?: [number, number][], hw = 0, hl = 0) => { const q = sitePoint(stop, e, dz), m = this.proto[n].clone(); m.position.set(q.x - o.x, height(q.x, q.z), q.z - o.z); m.rotation.y = q.h; s.group.add(m); for (const [ox, oz] of solid ?? []) { const c = Math.cos(q.h), t = Math.sin(q.h); s.boxes.push({ x: q.x + ox * c + oz * t, z: q.z - ox * t + oz * c, yaw: q.h, hw, hl }); } };
    const shopDz = gas ? 28.8 : 0; put('shop' + (gas ? 1 : 0), 46.6, shopDz, [[0, 0]], 4.75, gas ? 14 : 12); put('sign' + (gas ? 1 : 0), 3.5, -66, [[0, 0]], 2, 0.4);
    if (gas) { put('canopy', 19, -28); const q = sitePoint(stop, 19, -28), c = Math.cos(q.h), t = Math.sin(q.h); for (const x of [-4, 4]) s.boxes.push({ x: q.x + x * c, z: q.z - x * t, yaw: q.h, hw: 0.55, hl: 9.8 }); for (const [x, z] of [[-6.1, -4], [-1.9, 4], [1.9, -4], [6.1, 4]]) { const e = 19 - x, dz = -28 + z, w = sitePoint(stop, e, dz); s.pumps.push({ x: w.x, z: w.z, yaw: w.h, dz, e, taken: null }); } }
    for (const dz of [-45, 0, 45]) put('lamp', 5.5, dz, [[0, 0]], 0.25, 0.25);
    const s0 = gas ? 7 : -43.5, n = gas ? 15 : 30; for (let i = 0; i < n; i++) { const dz = s0 + 1.45 + i * 2.9, q = sitePoint(stop, 36.1, dz); s.stalls.push({ x: q.x, z: q.z, yaw: q.h - Math.PI / 2, dz, e: 36.1, taken: null }); }
    const d = sitePoint(stop, 41.4, shopDz); s.door = { x: d.x, z: d.z }; s.group.userData = { x: o.x, z: o.z }; return s;
  }

  update(pz: number, ox: number, oz: number) {
    const c = nearestStop(pz).k; for (const [k, s] of this.sites) if (Math.abs(s.stop.z - pz) > 2100) { this.scene.remove(s.group); (s.group.children[0] as THREE.Mesh).geometry.dispose(); this.sites.delete(k); }
    for (const k of [c, c + 1, c - 1]) if (!this.sites.has(k) && Math.abs(stopAt(k).z - pz) < 1800) { const s = this.make(k); this.sites.set(k, s); s.group.traverse((o) => { o.frustumCulled = true; }); this.scene.add(s.group); break; }
    for (const s of this.sites.values()) s.group.position.set(s.group.userData.x - ox, 0, s.group.userData.z - oz);
  }
}
