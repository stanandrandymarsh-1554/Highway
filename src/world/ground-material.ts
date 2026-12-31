import * as THREE from 'three';
import { INNER, OUTER, LANE0, LANE_END, LANE_W } from './road.ts';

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

/** One material draws asphalt, paint, gravel and desert; the lateral road coordinate decides which. */
export function makeGroundMaterial(noise: THREE.Texture) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.tN = { value: noise };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aRoad; varying vec4 vRoad; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = aRoad; vWN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tN; varying vec4 vRoad; varying vec3 vWN; float gRough; vec2 gBump;
      float line(float x, float w, float fw) { return clamp((w * 0.5 - abs(x)) / fw + 0.5, 0.0, 1.0) * min(1.0, w / fw); }`)
      .replace('#include <color_fragment>', `
      float d = vRoad.x, ad = abs(d), z = vRoad.y; vec2 uv = vec2(vRoad.z, z);
      float fd = max(fwidth(d), 1e-4) , fz = max(fwidth(z), 1e-4);
      vec4 nA = texture2D(tN, uv / 128.0), nB = texture2D(tN, uv / 16.0), nC = texture2D(tN, uv / 4.0 + 0.37), nD = texture2D(tN, uv / 1.0);
      float farF = smoothstep(4.0, 60.0, fz * 60.0);
      // ---- desert floor
      float big = texture2D(tN, uv / 512.0).r, mid = nA.a;
      vec3 sand = mix(vec3(0.50, 0.235, 0.095), vec3(0.62, 0.36, 0.165), smoothstep(0.3, 0.7, big));
      sand = mix(sand, vec3(0.38, 0.135, 0.055), smoothstep(0.5, 0.75, mid) * 0.65);
      sand *= 0.74 + 0.5 * nB.r;
      float peb = smoothstep(0.60, 0.78, nC.g) * (1.0 - farF);
      sand = mix(sand, mix(vec3(0.23, 0.17, 0.13), vec3(0.66, 0.56, 0.45), nD.g), peb * 0.55);
      sand *= 0.86 + 0.28 * nD.a;
      float slope = 1.0 - normalize(vWN).y;
      float strata = texture2D(tN, vec2(vRoad.w / 90.0 + nA.r * 0.12, 0.31)).a;
      vec3 rock = mix(vec3(0.30, 0.105, 0.055), vec3(0.56, 0.27, 0.14), smoothstep(0.35, 0.65, strata)) * (0.75 + 0.5 * nB.a);
      sand = mix(sand, rock, smoothstep(0.045, 0.2, slope + (nA.r - 0.5) * 0.08));
      gRough = 0.96; gBump = (nC.ga - 0.5) * 0.35 + (nD.ga - 0.5) * 0.5;
      // gravel verge
      float edgeN = (nB.a - 0.5) * 1.1 + (nC.r - 0.5) * 0.5;
      float verge = smoothstep(5.0, 0.6, max(ad - ${OUTER.toFixed(2)}, ${INNER.toFixed(2)} - ad) + edgeN * 2.0);
      sand = mix(sand, vec3(0.36, 0.305, 0.25) * (0.6 + 0.8 * nD.g), verge * 0.6);
      // ---- pavement
      float pave = smoothstep(-0.05, 0.05 + fd, min(ad - ${INNER.toFixed(2)}, ${OUTER.toFixed(2)} - ad) + edgeN * 0.16);
      if (pave > 0.0) {
        float lane = (ad - ${LANE0.toFixed(2)}) / ${LANE_W.toFixed(2)}, inLane = step(0.0, lane) * step(lane, 3.0), lx = (fract(lane) - 0.5) * ${LANE_W.toFixed(2)};
        vec3 asp = vec3(0.135, 0.128, 0.120) * (0.72 + 0.55 * nA.r) * (0.88 + 0.24 * nB.r);
        asp *= mix(0.62 + 0.76 * nD.g, 1.0, farF * 0.8);
        float track = exp(-pow((abs(lx) - 0.82) / 0.36, 2.0)) * inLane, oil = exp(-pow(lx / 0.33, 2.0)) * inLane;
        asp *= 1.0 - 0.17 * track * (0.6 + 0.8 * nA.a) - 0.13 * oil * nB.a;
        asp = mix(asp, asp * 1.22, (1.0 - inLane) * 0.8);
        // tar-sealed cracks and construction joints
        float crack = (1.0 - smoothstep(0.03, 0.10 + farF * 0.2, texture2D(tN, uv / vec2(34.1, 64.0) + 0.21).b)) * smoothstep(0.5, 0.62, texture2D(tN, uv / 256.0 + 0.5).a) * (1.0 - farF);
        asp = mix(asp, vec3(0.022), crack * 0.8);
        float joint = line(abs(ad - ${LANE0.toFixed(2)} - ${LANE_W.toFixed(2)}) - 0.22, 0.025, fd); asp *= 1.0 - 0.35 * joint * nB.r;
        gRough = mix(0.90, 0.74, track * 0.7) + crack * 0.05; gBump = (nD.ga - 0.5) * 0.42 * (1.0 - 0.35 * track);
        // rumble strips
        float inS = abs(ad - ${(LANE_END + 0.45).toFixed(2)}), inI = abs(ad - ${(LANE0 - 0.45).toFixed(2)});
        float rs = step(min(inS, inI), 0.2), rz = fract(z * 853.0 / 256.0 / 1.0);
        asp *= 1.0 - rs * mix(smoothstep(0.35, 0.5, abs(rz - 0.5) + 0.12) * 0.4, 0.14, smoothstep(0.05, 0.2, fz));
        // paint: worn by traffic and grit
        float wear = smoothstep(0.30, 0.52, nB.a * 0.55 + nC.r * 0.35 + nD.g * 0.18);
        float dash = clamp((1.52 - abs(mod(z, 12.190476) - 6.0952)) / fz + 0.5, 0.0, 1.0);
        dash = mix(dash, 0.25, smoothstep(4.0, 10.0, fz));
        float white = max(line(ad - ${(LANE_END + 0.02).toFixed(2)}, 0.15, fd), dash * max(line(ad - ${(LANE0 + LANE_W).toFixed(2)}, 0.13, fd), line(ad - ${(LANE0 + 2 * LANE_W).toFixed(2)}, 0.13, fd)));
        float yellow = line(ad - ${(LANE0 - 0.02).toFixed(2)}, 0.15, fd);
        asp = mix(asp, vec3(0.62, 0.61, 0.57), white * (0.45 + 0.5 * wear));
        asp = mix(asp, vec3(0.62, 0.36, 0.045), yellow * (0.45 + 0.5 * wear));
        gRough = mix(gRough, 0.6, max(white, yellow) * wear);
        // sand drifting in from the edges
        float drift = smoothstep(1.7, -0.1, min(ad - ${INNER.toFixed(2)}, ${OUTER.toFixed(2)} - ad)) * smoothstep(0.42, 0.62, nB.r * 0.6 + nA.a * 0.45);
        asp = mix(asp, vec3(0.45, 0.26, 0.13), drift * 0.75);
        sand = mix(sand, asp, pave);
      }
      diffuseColor.rgb = sand;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', 'normal = normalize(normal + (viewMatrix * vec4(gBump.x, 0.0, gBump.y, 0.0)).xyz * (1.0 - farF * 0.85));');
  };
  return mat;
}
