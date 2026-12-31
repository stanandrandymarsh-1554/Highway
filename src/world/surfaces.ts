import * as THREE from 'three';
import asphaltN from '../assets/asphalt_n.webp?url';
import gravel from '../assets/gravel.webp?url';
import gravelN from '../assets/gravel_n.webp?url';
import rock from '../assets/rock.webp?url';
import rockN from '../assets/rock_n.webp?url';
import shrubs from '../assets/shrubs.webp?url';
import boulder from '../assets/boulder.bin?url';

const waits: Promise<unknown>[] = [], L = new THREE.TextureLoader();
const tex = (u: string, srgb = false, repeat = true) => { let t!: THREE.Texture; waits.push(new Promise((ok, no) => { t = L.load(u, ok, undefined, no); })); if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
/** Tileable close-up maps: *N hold the normal in rg and height (or stone tone, for asphalt) in b. */
export const maps = { asphaltN: tex(asphaltN), gravel: tex(gravel, true), gravelN: tex(gravelN), rock: tex(rock, true), rockN: tex(rockN), shrubs: tex(shrubs, true, false) };
/** Scanned boulder at two levels of detail, filled in once the file arrives. */
export const boulders = [new THREE.BufferGeometry(), new THREE.BufferGeometry()];
waits.push(fetch(boulder).then((r) => r.arrayBuffer()).then((b) => { const h = new Uint32Array(b, 0, 4); let o = 16; for (let i = 0; i < 2; i++) { const nv = h[i * 2], ni = h[i * 2 + 1], v = new Float32Array(b, o, nv * 4), ib = new THREE.InterleavedBuffer(v, 4); o += nv * 16; const ix = new Uint16Array(b, o, ni); o += ni * 2; const g = boulders[i], p = new Float32Array(nv * 3), c = new Float32Array(nv * 3); for (let k = 0; k < nv; k++) { for (let j = 0; j < 3; j++) { p[k * 3 + j] = ib.array[k * 4 + j]; c[k * 3 + j] = ib.array[k * 4 + 3]; } } g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.computeVertexNormals(); } }));
export const surfacesReady = () => Promise.all(waits);

/** Asphalt shared by the highway and the lots. p is in metres; n is the surface tilt, k the wear from tyres (0 to 1). */
export const ASPHALT = /* glsl */`
  uniform sampler2D tN, tA;
  float ln(float x, float w) { float f = max(fwidth(x), 1e-4); return clamp((w * 0.5 - abs(x)) / f + 0.5, 0.0, 1.0) * min(1.0, w / f); }
  float hash1(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec3 asphalt(vec2 p, float k, float fw, out vec2 n, out float rough) {
    vec4 broad = texture2D(tN, p / 64.0), mid = texture2D(tN, p / 16.0 + 0.3), fine = texture2D(tN, p / 4.0 + 0.6);
    vec3 s = texture2D(tA, p / 0.8).rgb; float near = 1.0 - smoothstep(0.007, 0.05, fw);
    // pale stones worn clean on top of dark binder; from further off it settles to an even grey with blotches
    float tone = mix(0.36, s.b, near); vec3 c = mix(vec3(0.044, 0.042, 0.039), vec3(0.345, 0.325, 0.290), tone);
    c *= (0.66 + 0.62 * broad.r) * (0.80 + 0.40 * mid.a) * (0.90 + 0.20 * fine.g);
    c *= 1.0 - 0.22 * smoothstep(0.52, 0.72, mid.r);                       // damp-looking binder-rich patches
    n = vec2(s.r - 0.5, 0.5 - s.g) * (1.5 - 0.75 * k) * near + (vec2(fine.a, mid.r) - 0.5) * 0.10;
    rough = 0.93 - 0.17 * k - 0.10 * smoothstep(0.55, 0.75, mid.r);
    // hairline cracks, and the tar snakes laid over the worst of them
    float cr = texture2D(tN, p / vec2(17.3, 16.0) + 0.21 + (mid.ga - 0.5) * 0.012).b, zone = smoothstep(0.47, 0.60, broad.a);
    float hair = (1.0 - smoothstep(0.0, 0.035 + fw * 0.6, cr)) * zone * (1.0 - smoothstep(0.02, 0.12, fw)); c *= 1.0 - 0.72 * hair;
    float sn = texture2D(tN, p / vec2(43.0, 64.0) + 0.7 + (mid.ar - 0.5) * 0.01).b, tar = (1.0 - smoothstep(0.045, 0.06 + fw * 0.4, sn)) * smoothstep(0.50, 0.58, broad.r) * (1.0 - smoothstep(0.08, 0.4, fw));
    c = mix(c, vec3(0.013), tar * 0.9); rough = mix(rough, 0.72, tar); n *= 1.0 - 0.8 * tar;
    return c;
  }
  /** Rectangular repair: 1 inside, with a sealed rim returned in e. */
  float patchAt(vec2 q, vec2 h, out float e) { float d = max(abs(q.x) - h.x, abs(q.y) - h.y), f = max(fwidth(d), 1e-4); e = clamp((0.05 - abs(d)) / f + 0.5, 0.0, 1.0) * min(1.0, 0.1 / f); return clamp(0.5 - d / f, 0.0, 1.0); }
`;
