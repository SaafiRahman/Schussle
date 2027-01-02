// Lots of small things in the air at once, for render/life.ts: lumps of snow, paper confetti, and soft
// clouds of fine snow or breath. Fixed-size pools, one draw call each. Render-only: uses Math.random freely.
import * as THREE from 'three';
import { toon } from './look.ts';
import { puffs } from './smoke.ts';

export const between = ([a, b]: readonly [number, number]): number => a + Math.random() * (b - a);

interface Look { gravity: number; drag: number; height: (x: number, z: number) => number }
const N = 11; // numbers per bit: x y z vx vy vz age life size turn spin

/** Solid bits that fly, fall and lie on the snow for a moment. paper: flat, and it flutters. */
export class Bits {
  readonly mesh: THREE.InstancedMesh;
  private readonly d: Float32Array;
  private n = 0;
  private readonly look: Look;
  private readonly paper: boolean;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();
  private readonly colours: Float32Array;

  constructor(scene: THREE.Scene, max: number, paper: boolean, colour: number, look: Look) {
    this.look = look;
    this.paper = paper;
    this.d = new Float32Array(max * N);
    const geo = paper ? new THREE.PlaneGeometry(1, 0.62) : new THREE.IcosahedronGeometry(1, 0);
    const mat = paper ? new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }) : Object.assign(toon(colour), { flatShading: true });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.setColorAt(0, this.c.set(0xffffff));
    this.colours = this.mesh.instanceColor!.array as Float32Array;
    this.colours.fill(1);
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  /** How many are in the air or lying about. */
  get count(): number {
    return this.n;
  }

  clear(): void {
    this.n = this.mesh.count = 0;
    this.mesh.visible = false;
  }

  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, colour?: number): void {
    if ((this.n + 1) * N > this.d.length) return;
    this.d.set([x, y, z, vx, vy, vz, 0, life, size, Math.random() * 6.3, 4 + Math.random() * 9], this.n * N);
    if (colour !== undefined) this.c.set(colour).toArray(this.colours, this.n * 3);
    this.n++;
  }

  update(dt: number): void {
    if (!this.n) {
      this.mesh.visible = false;
      return;
    }
    const { d, look } = this, slow = Math.exp(-look.drag * dt);
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      const a = i * N, age = d[a + 6] + dt;
      if (age >= d[a + 7]) continue;
      d[a + 6] = age;
      d[a + 3] *= slow;
      d[a + 5] *= slow;
      d[a + 4] = d[a + 4] * slow - look.gravity * dt;
      const sway = this.paper ? Math.sin(age * 5 + d[a + 9]) * 0.9 : 0;
      d[a] += (d[a + 3] + sway) * dt;
      d[a + 1] += d[a + 4] * dt;
      d[a + 2] += d[a + 5] * dt;
      let lying = false;
      if (d[a + 4] < 0) { // (rising: nothing to hit)
        const ground = look.height(d[a], d[a + 2]) + 0.03;
        if (d[a + 1] < ground) {
          d[a + 1] = ground;
          d[a + 3] = d[a + 4] = d[a + 5] = 0;
          lying = true;
        }
      }
      if (k !== i) {
        d.copyWithin(k * N, a, a + N);
        if (this.paper) this.colours.copyWithin(k * 3, i * 3, i * 3 + 3);
      }
      const t = age / d[a + 7], size = d[a + 8] * (this.paper ? Math.min(1, (1 - t) * 6) : 1 - t ** 3);
      const turn = d[a + 9] + (lying ? 0 : age * d[a + 10]);
      this.q.setFromEuler(this.paper ? (lying ? this.e.set(-Math.PI / 2, 0, d[a + 9]) : this.e.set(turn, d[a + 9], turn * 0.6)) : this.e.set(d[a + 9], lying ? 0 : age * 2, d[a + 9] * 2));
      this.mesh.setMatrixAt(k, this.m.compose(this.p.set(d[a], d[a + 1], d[a + 2]), this.q, this.s.setScalar(size)));
      k++;
    }
    this.n = k;
    this.mesh.count = k;
    this.mesh.visible = k > 0;
    const im = this.mesh.instanceMatrix;
    im.clearUpdateRanges();
    im.addUpdateRange(0, k * 16);
    im.needsUpdate = true;
    if (this.paper) this.mesh.instanceColor!.needsUpdate = true;
  }
}

const M = 11; // x y z vx vy vz age life from to drag
/** Soft clouds that spread and thin out. They can't fade one by one, so they're gone by shrinking at the end. */
export class Puffs {
  readonly mesh: THREE.InstancedMesh;
  private readonly d: Float32Array;
  private n = 0;
  private readonly m = new THREE.Matrix4();

  constructor(scene: THREE.Scene, max: number, colour: number, opacity: number) {
    this.d = new Float32Array(max * M);
    this.mesh = puffs(max, opacity);
    (this.mesh.material as THREE.MeshBasicMaterial).color.set(colour);
    (this.mesh.instanceColor!.array as Float32Array).fill(1);
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  clear(): void {
    this.n = this.mesh.count = 0;
    this.mesh.visible = false;
  }

  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, from: number, to: number, life: number, drag = 1.6): void {
    if ((this.n + 1) * M > this.d.length) return;
    this.d.set([x, y, z, vx, vy, vz, 0, life, from, to, drag], this.n++ * M);
  }

  update(dt: number): void {
    if (!this.n) {
      this.mesh.visible = false;
      return;
    }
    const d = this.d;
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      const a = i * M, age = d[a + 6] + dt;
      if (age >= d[a + 7]) continue;
      const slow = Math.exp(-d[a + 10] * dt);
      d[a + 6] = age;
      for (let j = 0; j < 3; j++) d[a + j] += (d[a + 3 + j] *= slow) * dt;
      if (k !== i) d.copyWithin(k * M, a, a + M);
      const t = age / d[a + 7], grown = 1 - (1 - t) ** 2, size = (d[a + 8] + (d[a + 9] - d[a + 8]) * grown) * (t < 0.55 ? 1 : 1 - ((t - 0.55) / 0.45) ** 2);
      this.mesh.setMatrixAt(k++, this.m.makeScale(size, size, size).setPosition(d[a], d[a + 1], d[a + 2]));
    }
    this.n = this.mesh.count = k;
    this.mesh.visible = k > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
