import * as THREE from 'three';
/** Filmic curve plus a colour grade. ACES on its own drains strong sunlit colours, which left the desert looking pale. */
export function installGrade() {
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `vec3 CustomToneMapping( vec3 color ) {
    vec3 c = ACESFilmicToneMapping(color); float l = dot(c, vec3(.2126,.7152,.0722)); c = max(mix(vec3(l), c, mix(.92, 1.3, smoothstep(.03, .3, l))), 0.); c = mix(c, c*c*(3.-2.*c), .22);
    return c * mix(vec3(1.0,1.0,1.01), vec3(1.03,1.,.95), smoothstep(.05,.6,l)); }`);
}
