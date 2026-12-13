// Speed lines round the edges of the screen: a few thin icy ones that build with your speed, and a
// burst of big fiery ones on a jump boost, with fire blasting off the skis, fading as the boost wears
// off. Bigger boost = more of both. Render-only: uses Math.random freely (never touches the simulation).
import * as THREE from 'three';
import { BOOST_FX } from '../config.ts';
import type { World } from '../sim/world.ts';

interface Bit { x: number; y: number; z: number; /* y: above the snow */ vx: number; vy: number; vz: number; age: number; life: number; size: number }

export interface BoostFxInput {
  x: number; y: number; z: number; // skier feet
  vx: number; vz: number;
  heading: number;
  left: number; // 1 = just landed … 0 = the boost has worn off
  grounded: boolean;
  racing: boolean; // skiing, seen from behind (no speed lines otherwise)
}

const LINES_VERTEX = `
varying vec2 vP;
void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// Wedges pointing at the middle of the screen, each shooting outwards and off the edge, over and over.
const LINES_FRAGMENT = `
precision highp float;
varying vec2 vP;
uniform float uTime, uSpeedy, uBoost, uAspect, uCount, uInner;
uniform vec3 uColours[3], uIcy;
float rnd(vec2 v) { return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float r = length(vP); // 1 = the middle of each screen edge, 1.41 = the corners
  float a = (atan(vP.y, vP.x * uAspect) / 6.2831853 + 0.5) * uCount;
  float cell = floor(a);
  float trip = uTime * (0.75 + 0.5 * rnd(vec2(cell, 3.0))) + rnd(vec2(cell, 7.0));
  float go = floor(trip);
  vec2 id = vec2(cell, go);
  float tip = uInner + 0.22 * (1.0 - uBoost) * (1.0 - uSpeedy) + 0.35 * rnd(id) + fract(trip) * fract(trip) * 0.9; // the sharp end, moving outwards
  float along = (r - tip) / 0.55;
  float wide = mix(0.1 + (0.12 + 0.12 * uSpeedy) * rnd(id + 5.0), 0.16 + 0.34 * rnd(id + 5.0), uBoost) * clamp(along, 0.0, 1.0);
  float off = abs(fract(a) - 0.5);
  float aa = fwidth(a) * 1.2;
  float line = (1.0 - smoothstep(wide - min(aa, wide), wide + 0.001, off)) * step(0.0, along);
  float many = max(0.75 * uSpeedy, uBoost > 0.0 ? 0.25 + 0.7 * uBoost : 0.0); // share of the places with a line
  float pick = rnd(id + 11.0);
  line *= 1.0 - smoothstep(many - 0.08, many, pick);
  float c = rnd(id + 17.0);
  vec3 icy = c < 0.5 ? vec3(1.0) : uIcy;
  vec3 fiery = c < 0.45 ? vec3(1.0) : c < 0.7 ? uColours[0] : uColours[1];
  bool hot = rnd(id + 23.0) < uBoost * 1.6; // back to icy as the boost fades
  gl_FragColor = vec4(hot ? fiery : icy, line * max(0.6 + 0.3 * uSpeedy, min(1.0, uBoost * 1.5) * 0.95));
}`;

const rgb = (h: number) => new THREE.Vector3((h >> 16) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255);

export class BoostFx {
  private strength = 0; // 0 … 1, the current boost's size
  private readonly bits: Bit[] = [];
  private readonly fire: THREE.InstancedMesh;
  private readonly lines: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private time = 0; // how far the speed lines have run
  private speedy = 0; // 0 … 1, the everyday speed lines (eased)
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches; // boost lines only
  private blast = false; // fire burst owed
  private owedBits = 0;
  private readonly world: World;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();
  private readonly c2 = new THREE.Color();

  constructor(scene: THREE.Scene, world: World) {
    this.world = world;
    this.fire = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), BOOST_FX.maxFire);
    this.fire.setColorAt(0, this.c); // makes the colour buffer, so the shader is built with it
    this.fire.count = 0;
    this.fire.frustumCulled = false;
    scene.add(this.fire);
    // Screen-filling, drawn over everything in the world (and under the HUD).
    this.lines = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      vertexShader: LINES_VERTEX, fragmentShader: LINES_FRAGMENT, transparent: true, depthTest: false, depthWrite: false,
      uniforms: {
        uTime: { value: 0 }, uSpeedy: { value: 0 }, uBoost: { value: 0 }, uAspect: { value: 1 },
        uCount: { value: BOOST_FX.lines }, uInner: { value: BOOST_FX.lineInner },
        // As written in the config: these go straight to the screen, without the scene's colour conversion.
        uColours: { value: BOOST_FX.colours.map(rgb) }, uIcy: { value: rgb(BOOST_FX.icy) },
      },
    }));
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 1000;
    this.lines.visible = false;
    scene.add(this.lines);
  }

  /** A boosted landing. strength 0 … 1. */
  start(strength: number): void {
    this.strength = strength;
    this.blast = true;
  }

  get active(): boolean {
    return this.strength > 0;
  }

  clear(): void {
    this.strength = this.speedy = 0;
    this.blast = false;
    this.bits.length = 0;
    this.fire.count = 0;
    this.lines.visible = false;
  }

  /** aspect: screen width / height. */
  update(dt: number, k: BoostFxInput, aspect: number): void {
    const F = BOOST_FX;
    if (k.left <= 0) { // worn off, or cut short by a crash (then it doesn't come back when you get up)
      this.strength = 0;
      this.blast = false;
    }
    const on = this.strength * k.left;
    const speed = Math.hypot(k.vx, k.vz);
    const fx = Math.sin(k.heading), fz = Math.cos(k.heading);

    // Fire off the ski tails.
    this.owedBits += k.grounded ? F.fireRate * on * dt : 0;
    if (this.blast && dt > 0) {
      this.owedBits += F.fireBlast * this.strength;
      this.blast = false;
    }
    for (; this.owedBits >= 1; this.owedBits--) {
      if (this.bits.length >= F.maxFire) continue;
      const ski = Math.random() < 0.5 ? -1 : 1;
      const back = 0.65 + Math.random() * 0.3 - Math.random() * speed * dt; // spread over the frame's travel
      const keep = 0.5 + Math.random() * 0.25; // of your speed, so they fall behind you
      this.bits.push({
        x: k.x - fx * back + fz * ski * 0.13, y: 0.08, z: k.z - fz * back - fx * ski * 0.13,
        vx: k.vx * keep + (Math.random() - 0.5) * 1.6, vy: 0.2 + Math.random() * 0.9, vz: k.vz * keep + (Math.random() - 0.5) * 1.6,
        age: 0, life: F.fireLife * (0.6 + Math.random() * 0.6), size: F.fireSize * (0.6 + Math.random() * 0.7) * (0.6 + 0.4 * this.strength),
      });
    }
    let n = 0;
    for (const b of this.bits) {
      b.age += dt;
      if (b.age >= b.life) continue;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.y += b.vy * dt;
      const t = b.age / b.life;
      const sz = b.size * (1 - t) * (1 + t);
      this.q.set(b.size * 4, b.age * 3, b.size * 2, 1).normalize();
      this.m.compose(this.p.set(b.x, this.world.height(b.x, b.z) + b.y, b.z), this.q, this.s.setScalar(sz));
      this.fire.setMatrixAt(n, this.m);
      this.fire.setColorAt(n, this.blend(t));
      this.bits[n++] = b;
    }
    this.bits.length = n;
    this.fire.count = n;
    this.fire.instanceMatrix.needsUpdate = true;
    if (this.fire.instanceColor) this.fire.instanceColor.needsUpdate = true;

    // Speed lines: more with speed; a boost is full for the first moment, then fades.
    const fast = k.racing && !this.calm ? Math.min(1, Math.max(0, (speed - F.lineFrom) / (F.lineFull - F.lineFrom))) : 0;
    this.speedy += (fast - this.speedy) * (1 - Math.exp(-dt / 0.2));
    const boost = this.strength > 0 ? (0.55 + 0.45 * this.strength) * Math.min(1, k.left * 1.25) : 0;
    this.time = (this.time + dt * F.lineSpeed * (0.6 + 0.4 * Math.max(this.speedy, boost))) % 1000;
    this.lines.visible = k.racing && (boost > 0.02 || this.speedy > 0.02);
    const u = this.lines.material.uniforms;
    u.uTime.value = this.time;
    u.uSpeedy.value = this.speedy;
    u.uBoost.value = boost;
    u.uAspect.value = aspect;
  }

  /** Fire colour over its life: yellow, orange, red. */
  private blend(t: number): THREE.Color {
    const [yellow, orange, red] = BOOST_FX.colours;
    return t < 0.5 ? this.c.setHex(yellow).lerp(this.c2.setHex(orange), t * 2) : this.c.setHex(orange).lerp(this.c2.setHex(red), t * 2 - 1);
  }
}
