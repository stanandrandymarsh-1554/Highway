import * as THREE from 'three';
import { INNER, OUTER, LANE0, LANE_END, LANE_W } from './road.ts';
import { ASPHALT, maps } from './surfaces.ts';

/** Tileable noise: r = broad fbm, g = fine grain, b = crack lines, a = medium fbm. */
export function makeNoiseTexture(size = 512) {
  const data = new Uint8Array(size * size * 4);
  const rnd = mulberry(7);
  const layer = (cells: number) => {
    const g = new Float32Array(cells * cells).map(() => rnd());
    return (u: number, v: number) => {
      const x = u * cells, y = v * cells, ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
      fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const at = (a: number, b: number) => g[(b % cells) * cells + (a % cells)];
      return (at(ix, iy) * (1 - fx) + at(ix + 1, iy) * fx) * (1 - fy) + (at(ix, iy + 1) * (1 - fx) + at(ix + 1, iy + 1) * fx) * fy;
    };
  };
  const o = [4, 8, 16, 32, 64, 128, 256].map(layer), m = [16, 32, 64, 128].map(layer);
  const pts: number[][] = []; const C = 9; for (let i = 0; i < C * C; i++) pts.push([rnd(), rnd()]); // jittered cells for cracks
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, i = (y * size + x) * 4;
    let f = 0, a = 0.5; for (const l of o.slice(0, 6)) { f += l(u, v) * a; a *= 0.55; }
    let n = 0; a = 0.5; for (const l of m) { n += l(u, v) * a; a *= 0.6; }
    const wu = u + (m[0](u, v) - 0.5) * 0.09, wv = v + (m[0](v, u) - 0.5) * 0.09, cx = Math.floor(wu * C), cy = Math.floor(wv * C); let d1 = 9, d2 = 9;
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const p = pts[((cy + j + C) % C) * C + ((cx + k + C) % C)], dx = cx + k + p[0] - wu * C, dy = cy + j + p[1] - wv * C, d = Math.hypot(dx, dy); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    data[i] = Math.min(255, f / 1.05 * 255); data[i + 1] = (o[6](u, v) * 0.55 + rnd() * 0.45) * 255;
    data[i + 2] = Math.min(255, (d2 - d1) * 600); data[i + 3] = Math.min(255, n / 1.09 * 255);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
export function mulberry(a: number) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const f = (v: number) => v.toFixed(3);
/** One material draws asphalt, paint, gravel, desert floor and rock; the lateral road coordinate, slope and height decide which.
 *  z restarts every 256 m, so every repeat along the road divides 256. */
export function makeGroundMaterial(noise: THREE.Texture) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tN: { value: noise }, tA: { value: maps.asphaltN }, tG: { value: maps.gravel }, tGn: { value: maps.gravelN }, tR: { value: maps.rock }, tRn: { value: maps.rockN } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRoad; varying vec4 vRoad; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = aRoad; vWN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      ${ASPHALT}
      uniform sampler2D tG, tGn, tR, tRn; varying vec4 vRoad; varying vec3 vWN; float gRough; vec3 gBump;`)
      .replace('#include <color_fragment>', `
      float d = vRoad.x, ad = abs(d), z = vRoad.y; vec2 uv = vec2(vRoad.z, z);
      float fd = max(fwidth(d), 1e-4), fz = max(fwidth(z), 1e-4), fw = max(fd, fz), dist = length(vViewPosition);
      vec4 nA = texture2D(tN, uv / 128.0), nB = texture2D(tN, uv / 16.0), nC = texture2D(tN, uv / 4.0 + 0.37);
      vec3 col; gBump = vec3(0.0); gRough = 0.96;
      float pave = smoothstep(-0.05, 0.05 + fd, min(ad - ${f(INNER)}, ${f(OUTER)} - ad) + (nB.a - 0.5) * 0.18 + (nC.r - 0.5) * 0.08);
      if (pave < 1.0) {
        vec3 N = normalize(vWN); float slope = 1.0 - N.y, big = texture2D(tN, uv / 512.0).r;
        // ---- desert floor: photographed gravel tinted by the local sand, at two scales so it never visibly repeats
        vec3 sand = mix(vec3(0.49, 0.285, 0.155), vec3(0.62, 0.42, 0.255), smoothstep(0.3, 0.7, big));
        sand = mix(sand, vec3(0.41, 0.195, 0.105), smoothstep(0.5, 0.75, nA.a) * 0.6); sand *= 0.80 + 0.38 * nB.r;
        float nearG = 1.0 - smoothstep(18.0, 70.0, dist); vec3 g1 = vec3(0.225), h1 = vec3(0.5), g2 = texture2D(tG, vec2(uv.y, -uv.x) / 12.8).rgb; if (nearG > 0.0) { g1 = texture2D(tG, uv / 2.0).rgb; h1 = texture2D(tGn, uv / 2.0).rgb; }
        float stony = clamp(smoothstep(0.38, 0.62, nB.a * 0.55 + nA.r * 0.5 + (h1.b - 0.5) * 0.25), 0.0, 1.0);
        vec3 det = g1 / 0.225 * mix(0.55, 1.0, h1.b); col = sand * mix(vec3(1.0), mix(vec3(0.86) + 0.28 * nC.a, det, 0.30 + 0.55 * stony), nearG); col *= mix(vec3(1.0), g2 / 0.225, 0.45);
        gBump.xz = vec2(h1.r - 0.5, 0.5 - h1.g) * (0.5 + 1.1 * stony) * nearG; 
        { float r = sin((uv.x * 0.8 + uv.y * 0.6) * 38.0 + nB.r * 26.0 + nA.a * 60.0); float rip = (1.0 - stony) * smoothstep(0.42, 0.6, big) * (1.0 - smoothstep(8.0, 30.0, dist)); gBump.x += r * 0.16 * rip; col *= 1.0 + 0.07 * r * rip; } // wind ripples
        // ---- rock: bands of stone laid by height, faces mapped from the side so they never smear
        float bare = smoothstep(0.05, 0.19, slope + (nA.r - 0.5) * 0.10 + (nB.r - 0.5) * 0.06) * smoothstep(${f(OUTER + 14)}, ${f(OUTER + 60)}, ad);
        if (bare > 0.0) {
          vec2 w = abs(N.xz); w /= w.x + w.y + 1e-4; vec2 px = vec2(z, vRoad.w), pz = vec2(uv.x, vRoad.w);
          vec3 r1 = texture2D(tR, px / 8.0).rgb * w.x + texture2D(tR, pz / 8.0).rgb * w.y, r2 = texture2D(tR, px / 42.667).rgb * w.x + texture2D(tR, pz / 42.667).rgb * w.y; vec3 rn = texture2D(tRn, px / 8.0).rgb * w.x + texture2D(tRn, pz / 8.0).rgb * w.y, rm = texture2D(tRn, px / 42.667).rgb * w.x + texture2D(tRn, pz / 42.667).rgb * w.y;
          float yb = vRoad.w + nA.r * 9.0, st = texture2D(tN, vec2(yb / 70.0, 0.31)).a, thin = texture2D(tN, vec2(yb / 14.0, 0.77)).a;
          vec3 rock = mix(vec3(0.36, 0.125, 0.062), vec3(0.62, 0.345, 0.195), smoothstep(0.34, 0.64, st)); rock = mix(rock, vec3(0.70, 0.52, 0.36), smoothstep(0.60, 0.70, thin) * 0.55); rock *= 1.0 - 0.38 * smoothstep(0.42, 0.33, thin);
          rock *= mix(vec3(1.0), r1 / 0.225, 0.62 * (1.0 - smoothstep(80.0, 400.0, dist))) * mix(vec3(1.0), r2 / 0.225, 0.8) * (0.62 + 0.55 * rm.b);
          col = mix(col, rock, bare); vec2 t = (rn.rg - 0.5) * 1.3 * (1.0 - smoothstep(60.0, 300.0, dist)) + (rm.rg - 0.5) * 1.7; vec3 rb = vec3(t.x * w.y, -t.y, t.x * w.x); gBump = mix(gBump, rb, bare);
        }
        // gully shading and far-off scrub, which take over where the real bushes stop
        float far = smoothstep(120.0, 330.0, dist); if (far > 0.0) { vec2 gl = texture2D(tN, uv / 64.0 + 0.4).ra - 0.5; gBump.xz += gl * 0.9 * far * (0.35 + slope * 4.0);
        float cover = far * (1.0 - bare) * smoothstep(0.34, 0.62, nA.a * 0.6 + big * 0.5), sp = texture2D(tN, uv / 341.333).g, sh = texture2D(tN, (uv + vec2(1.3, -1.0)) / 341.333).g;
        col *= 1.0 - 0.42 * cover * smoothstep(0.56, 0.72, sh); col = mix(col, vec3(0.135, 0.130, 0.062), cover * smoothstep(0.58, 0.72, sp) * 0.85); }
        // graded gravel verge
        float verge = smoothstep(5.0, 0.6, max(ad - ${f(OUTER)}, ${f(INNER)} - ad) + (nB.a - 0.5) * 2.4); if (verge > 0.0) { vec3 grit = texture2D(tG, uv / 1.28 + 0.3).rgb; vec3 gn = texture2D(tGn, uv / 1.28 + 0.3).rgb;
        col = mix(col, vec3(0.34, 0.285, 0.235) * mix(vec3(1.0), grit / 0.225, nearG) * (0.75 + 0.4 * nB.r), verge * 0.72); gBump.xz = mix(gBump.xz, vec2(gn.r - 0.5, 0.5 - gn.g) * 1.7 * nearG, verge * 0.8); }
      }
      // ---- pavement
      if (pave > 0.0) {
        float lane = (ad - ${f(LANE0)}) / ${f(LANE_W)}, inLane = step(0.0, lane) * step(lane, 3.0), lx = (fract(lane) - 0.5) * ${f(LANE_W)};
        float track = exp(-pow((abs(lx) - 0.82) / 0.34, 2.0)) * inLane, oil = exp(-pow(lx / 0.30, 2.0)) * inLane; vec2 n; float rough;
        vec3 asp = asphalt(uv, track, fw, n, rough); asp *= 1.0 - 0.30 * track * (0.5 + 0.9 * nA.a) - 0.20 * oil * smoothstep(0.35, 0.65, nB.a); asp = mix(asp, asp * 1.25 + 0.012, (1.0 - inLane) * 0.8);
        // repairs: a fresher rectangle in one lane here and there
        { float cell = floor(z / 32.0), li = floor(lane), rn = hash1(vec2(cell, li + (d > 0.0 ? 9.0 : 2.0))), e; vec2 q = vec2(lx - 0.35 * (rn - 0.5), mod(z, 32.0) - 16.0); float pt = patchAt(q, vec2(1.45, 2.5 + 9.0 * fract(rn * 7.3)), e) * step(0.80, rn) * inLane; asp = mix(asp, asp * 0.56 + 0.004, pt); asp = mix(asp, vec3(0.013), e * step(0.80, rn) * inLane * 0.85); }
        // skid marks, joints between passes of the paver
        { float cell = floor(z / 64.0), li = floor(lane), rn = hash1(vec2(cell + 5.0, li * 3.0 + (d > 0.0 ? 1.0 : 6.0))), t = (mod(z, 64.0) - 8.0) / (14.0 + 30.0 * fract(rn * 5.1)), sk = smoothstep(0.0, 0.35, t) * step(t, 1.0) * step(0.72, rn) * inLane, off = 0.55 * (fract(rn * 9.7) - 0.5) + 0.25 * t * t * (rn - 0.86) * 4.0; asp *= 1.0 - 0.55 * sk * max(ln(lx - 0.74 - off, 0.19), ln(lx + 0.74 - off, 0.19)) * (0.5 + 0.5 * nC.a); }
        float joint = max(ln(ad - ${f(LANE0 + LANE_W + 0.24)}, 0.022), ln(ad - ${f(LANE0 + 2 * LANE_W + 0.24)}, 0.022)); asp *= 1.0 - 0.6 * joint * smoothstep(0.3, 0.5, nB.r);
        // rumble strips
        float inS = abs(ad - ${f(LANE_END + 0.45)}), inI = abs(ad - ${f(LANE0 - 0.45)}), rs = step(min(inS, inI), 0.2), rz = fract(z * 853.0 / 256.0), nr = 1.0 - smoothstep(0.05, 0.2, fz);
        asp *= 1.0 - rs * mix(0.14, smoothstep(0.35, 0.5, abs(rz - 0.5) + 0.12) * 0.5, nr); n.y += rs * nr * sin(rz * 6.2832) * 0.45;
        // paint: worn by traffic and grit, with a little thickness
        float wear = smoothstep(0.26, 0.50, nB.a * 0.5 + nC.r * 0.3 + texture2D(tA, uv / 0.8).b * 0.28 * (1.0 - smoothstep(0.01, 0.05, fw)) + 0.07);
        float dash = clamp((1.52 - abs(mod(z, 12.190476) - 6.0952)) / fz + 0.5, 0.0, 1.0); dash = mix(dash, 0.25, smoothstep(4.0, 10.0, fz));
        float white = max(ln(ad - ${f(LANE_END + 0.02)}, 0.15), dash * max(ln(ad - ${f(LANE0 + LANE_W)}, 0.13), ln(ad - ${f(LANE0 + 2 * LANE_W)}, 0.13))), yellow = ln(ad - ${f(LANE0 - 0.02)}, 0.15), paint = max(white, yellow) * (0.25 + 0.7 * wear);
        asp = mix(asp, mix(vec3(0.66, 0.65, 0.61), vec3(0.64, 0.37, 0.05), step(white, yellow)) * (0.82 + 0.3 * nC.a), paint); rough = mix(rough, 0.55, paint); n *= 1.0 - 0.5 * paint;
        // sand drifting in from the edges
        float drift = smoothstep(1.9, -0.1, min(ad - ${f(INNER)}, ${f(OUTER)} - ad)) * smoothstep(0.40, 0.60, nB.r * 0.6 + nA.a * 0.45); asp = mix(asp, vec3(0.50, 0.32, 0.18) * (0.8 + 0.4 * nC.g), drift * 0.8); rough = mix(rough, 0.96, drift);
        col = mix(col, asp, pave); gRough = mix(gRough, rough, pave); gBump = mix(gBump, vec3(n.x, 0.0, n.y), pave);
      }
      diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gBump, 0.0)).xyz);');
  };
  return mat;
}
