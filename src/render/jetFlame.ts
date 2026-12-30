// A rocket flame out of a thruster (the Dynamo set and the Astronaut, flameRig.ts): white hot at the nozzle,
// yellow, orange, and a ragged red edge that licks and tears off at the tip. Flat bands, like the rest of the
// game. It stands stiff on its nozzle; only its length, width and edge move. Render-only.
import * as THREE from 'three';
import { JETS } from '../config.ts';

let geo: THREE.CylinderGeometry | null = null;
export interface JetFlame { mesh: THREE.Mesh; set(t: number, long: number, wide: number): void; dispose(): void }

/** len, r: how long and wide it is at 1. seed: so no two flicker alike. Points along +y from its origin. */
export function jetFlame(len: number, r: number, seed: number): JetFlame {
  geo ??= new THREE.CylinderGeometry(1, 1, 1, 18, 20, true).translate(0, 0.5, 0);
  const u = { t: { value: 0 }, reach: { value: 1 }, seed: { value: seed * 7.3 }, bands: { value: JETS.colours.map((c) => new THREE.Color(c)) } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
uniform float t; uniform float seed; varying float v; varying vec3 dir; varying float face; varying float end;
void main() {
  v = position.y;
  dir = vec3(position.x, 0.0, position.z);
  // Out of the nozzle, a quick swell, then a long taper; a pulse runs down it.
  float w = mix(0.62, 1.0, smoothstep(0.0, 0.16, v)) * mix(1.0, 0.12, pow(v, 1.35));
  w *= 1.0 + 0.1 * sin(v * 15.0 - t * 46.0 + seed);
  vec4 mv = modelViewMatrix * vec4(position.x * w, position.y, position.z * w, 1.0);
  vec3 n = normalize(normalMatrix * dir);
  face = abs(dot(n, normalize(mv.xyz)));
  end = abs(dot(normalize(normalMatrix * vec3(0.0, 1.0, 0.0)), normalize(mv.xyz))); // looking down its length (from behind, in a tuck)
  end = smoothstep(0.6, 0.95, end);
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: /* glsl */ `
uniform float t; uniform float seed; uniform float reach; uniform vec3 bands[4]; varying float v; varying vec3 dir; varying float face; varying float end;
float h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
void main() {
  // Streaks rush from the nozzle to the tip.
  float along = v * (1.6 + 1.4 * reach) - t * 11.0;
  float n = 0.65 * noise(vec3(dir.x * 2.3, along, dir.z * 2.3) + seed + 50.0) + 0.35 * noise(vec3(dir.x * 4.6, along * 2.1, dir.z * 4.6) + seed + 90.0);
  float heat = 1.12 - v * 1.05 + mix((face - 0.75) * 0.75, 0.3, end) + (n - 0.5) * 1.5 * smoothstep(0.0, 0.55, v);
  if (heat < 0.2) discard;
  gl_FragColor = vec4(heat > 0.95 ? bands[0] : heat > 0.68 ? bands[1] : heat > 0.4 ? bands[2] : bands[3], 1.0);
  #include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return {
    mesh,
    set(t, long, wide) {
      u.t.value = t;
      u.reach.value = long;
      mesh.scale.set(r * wide, len * long, r * wide);
    },
    dispose: () => mat.dispose(),
  };
}
