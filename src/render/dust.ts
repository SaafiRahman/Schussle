// Snow dust on windy days: wisps of loose snow the wind drags along just above the ground, in gusts. Each is a
// soft cloud that faces the camera, drifts with the wind and follows the slope, with grains streaming through it.
// The graphics card moves them; the ground is only looked up when one starts. Render-only.
import * as THREE from 'three';
import { LIFE } from '../config.ts';
import type { World } from '../sim/world.ts';
import { weatherOf } from '../track/weather.ts';
import { between } from './bits.ts';
import { airOf } from './surface.ts';

const VERT = /* glsl */ `
attribute vec4 aFrom; // where it starts, and when
attribute vec4 aTo; // where it ends, and how long it takes
attribute vec4 aLook; // length, height, its own number, how steep the ground is across the wind
uniform float uTime, uThick;
varying vec2 vUv;
varying float vSeed, vAlpha, vLong, vAge;
void main() {
  float t = (uTime - aFrom.w) / aTo.w;
  vUv = uv;
  vSeed = aLook.z;
  vAge = uTime - aFrom.w;
  vAlpha = 0.;
  gl_Position = vec4(2., 2., 2., 1.);
  if (t <= 0. || t >= 1.) return;
  vec3 path = aTo.xyz - aFrom.xyz, along = normalize(path);
  vec3 mid = aFrom.xyz + path * t;
  float far = distance(cameraPosition, mid), grown = .65 + .35 * t;
  // It stands up from the snow and faces you: long when it blows across, a short puff when it blows at you.
  vec3 right = normalize(cross(mid - cameraPosition, vec3(0., 1., 0.)));
  float across = dot(along, right), k = abs(across);
  right *= across < 0. ? -1. : 1.;
  vec3 axis = normalize(mix(right, vec3(along.x, 0., along.z), smoothstep(.25, .9, k)));
  vec2 w = normalize(path.xz); // tilted like the ground under it, or the slope would cut it off in a hard line
  axis.y = dot(axis.xz, w) * path.y / length(path.xz) + dot(axis.xz, vec2(-w.y, w.x)) * aLook.w;
  float wide = mix(aLook.y * 2.6, aLook.x, k);
  vLong = wide / aLook.y;
  vec3 at = mid + axis * (uv.x - .5) * wide * grown + vec3(0., 1., 0.) * (uv.y - .1) * aLook.y * (.7 + .6 * t);
  vAlpha = uThick * (.6 + .4 * fract(aLook.z * 7.3)) * smoothstep(0., .22, t) * (1. - smoothstep(.55, 1., t)) * smoothstep(2.5, 7., far) * (1. - smoothstep(50., 85., far));
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}`;
const FRAG = /* glsl */ `
uniform vec3 uColour;
varying vec2 vUv;
varying float vSeed, vAlpha, vLong, vAge;
float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  if (vAlpha <= .003) discard;
  vec2 c = vUv * 2. - 1.;
  // Thick near the snow, thinning upwards and to both ends.
  float body = (1. - smoothstep(.1, 1., abs(c.x))) * smoothstep(.06, .36, vUv.y) * (1. - smoothstep(.34, 1., vUv.y));
  vec2 q = vec2(vUv.x * vLong * .8 - vAge * .9, vUv.y * 2.2 + vUv.x * .6) + vSeed * 37.;
  float smoke = n(q) * .6 + n(q * vec2(2.1, 2.6) + 5.) * .4;
  vec2 g = vec2(vUv.x * vLong * 9. - vAge * 7., vUv.y * 13.) + vSeed * 91.; // grains, a bit quicker than the dust
  float grain = step(.93, h(floor(g))) * (1. - smoothstep(.15, .5, length(fract(g) - .5)));
  float a = vAlpha * body * (smoothstep(.3, .75, smoke) + grain * .8);
  gl_FragColor = vec4(uColour, min(a, .9));
  #include <colorspace_fragment>
}`;

export class Dust {
  private readonly mesh: THREE.InstancedMesh | null = null;
  private readonly from!: THREE.InstancedBufferAttribute;
  private readonly to!: THREE.InstancedBufferAttribute;
  private readonly look!: THREE.InstancedBufferAttribute;
  private readonly time = { value: 0 };
  private readonly world: World;
  private readonly strength: number;
  private readonly wx: number;
  private readonly wz: number;
  private next = 0;
  private gustIn = 0;
  private readonly ahead = new THREE.Vector3();

  constructor(scene: THREE.Scene, world: World) {
    const air = airOf(world.track), D = LIFE.drift;
    this.world = world;
    this.strength = air.drift;
    this.wx = Math.sin(air.angle);
    this.wz = Math.cos(air.angle);
    if (this.strength <= 0) return;
    const geo = new THREE.PlaneGeometry(1, 1), add = (name: string) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(D.max * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      return a;
    };
    this.from = add('aFrom');
    this.to = add('aTo');
    this.look = add('aLook');
    for (let i = 0; i < D.max; i++) this.from.setW(i, -1e4), this.to.setW(i, 1);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: this.time, uThick: { value: D.strength }, uColour: { value: new THREE.Color(weatherOf(world.track).night ? D.night : D.colour) } },
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, D.max);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    scene.add(this.mesh);
  }

  /** share: GRAPHICS.levels[].life. vx, vz: how fast you go, so there's some where you'll be. */
  update(dt: number, share: number, camera: THREE.Camera, vx: number, vz: number): void {
    if (!this.mesh) return;
    this.mesh.visible = share > 0;
    if (share <= 0 || dt <= 0) return;
    this.time.value += dt;
    if ((this.gustIn -= dt) > 0) return;
    const D = LIFE.drift;
    this.gustIn = between(D.every) / (share * this.strength);
    // A gust: a few wisps side by side, somewhere in front of you.
    camera.getWorldDirection(this.ahead).setY(0).normalize();
    const f = this.ahead, out = 6 + Math.random() ** 1.3 * 48, over = (Math.random() - 0.5) * (18 + out * 0.9);
    const gx = camera.position.x + f.x * out - f.z * over + vx * 0.9, gz = camera.position.z + f.z * out + f.x * over + vz * 0.9;
    for (let i = Math.round(between(D.wisps)); i > 0; i--) {
      const a = (Math.random() - 0.5) * 9, b = (Math.random() - 0.5) * 7, life = between(D.life), far = D.speed * (0.75 + Math.random() * 0.5) * life;
      const x = gx + this.wx * (a - far / 2) - this.wz * b, z = gz + this.wz * (a - far / 2) + this.wx * b;
      const x1 = x + this.wx * far, z1 = z + this.wz * far, y = this.world.height(x, z), y1 = this.world.height(x1, z1), mid = this.world.height((x + x1) / 2, (z + z1) / 2);
      if (Math.abs(mid - (y + y1) / 2) > 1.2) continue; // over an edge or through a bump
      const mx = (x + x1) / 2, mz = (z + z1) / 2, across = (this.world.height(mx - this.wz * 2, mz + this.wx * 2) - this.world.height(mx + this.wz * 2, mz - this.wx * 2)) / 4;
      if (Math.abs(across) > 0.8) continue;
      const up = Math.max(0, mid - (y + y1) / 2), k = this.next;
      this.next = (k + 1) % D.max;
      this.from.setXYZW(k, x, y + up, z, this.time.value + Math.random() * 0.35);
      this.to.setXYZW(k, x1, y1 + up, z1, life);
      this.look.setXYZW(k, between(D.length), between(D.height), Math.random(), across);
    }
    this.from.needsUpdate = this.to.needsUpdate = this.look.needsUpdate = true;
  }
}
