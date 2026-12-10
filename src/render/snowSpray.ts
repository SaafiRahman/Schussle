// Snow spray: chunky low-poly snow bits thrown off the skis when carving, skidding, braking,
// landing and crashing, plus a light puff in powder. One instanced mesh, fixed-size pool.
// Render-only: uses Math.random freely (never touches the simulation).
import * as THREE from 'three';
import { SPRAY } from '../config.ts';
import type { World } from '../sim/world.ts';
import { toon } from './look.ts';

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; age: number; size: number }

export interface SprayInput {
  x: number; y: number; z: number; // skier feet
  vx: number; vz: number; // skier velocity
  heading: number;
  steer: number; // −1 … 1, positive = right turn
  carve: number; // 0 … 1 (carve amount)
  slide: number; // sideways speed relative to the skis (m/s)
  speed: number;
  grounded: boolean;
  powder: boolean;
  ice: boolean; // on ice: spray scaled by SPRAY.iceMul
}

export class SnowSpray {
  private readonly mesh: THREE.InstancedMesh;
  private readonly bits: Bit[] = [];
  private carry = 0; // fractional particles owed to the next frame
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly world: World;

  constructor(scene: THREE.Scene, world: World) {
    this.world = world;
    const mat = Object.assign(toon(SPRAY.color), { flatShading: true });
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), mat, SPRAY.maxBits);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  clear(): void {
    this.bits.length = 0;
    this.carry = 0;
    this.mesh.count = 0;
  }

  /** A one-off burst around the feet (landing, crash). strength 0 … 1. */
  burst(x: number, y: number, z: number, vx: number, vz: number, strength: number): void {
    const n = Math.round(SPRAY.burstBits * Math.min(1, strength));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const out = (1.5 + Math.random() * 3.5) * (0.6 + strength * 0.6);
      this.spawn(x, y + 0.1, z, vx * 0.5 + Math.cos(a) * out, 1.5 + Math.random() * 3 * (0.5 + strength), vz * 0.5 + Math.sin(a) * out, 1.4);
    }
  }

  update(dt: number, k: SprayInput): void {
    // Emit from the ski tails, thrown to the outside of the turn.
    if (k.grounded && k.speed > SPRAY.minSpeed) {
      const speedT = Math.min(1, k.speed / SPRAY.fullSpeed);
      const turn = Math.abs(k.steer);
      const rate = (k.ice ? SPRAY.iceMul : 1) * (
        SPRAY.carveRate * k.carve * speedT +
        SPRAY.skidRate * Math.min(1, Math.abs(k.slide) / 4) +
        SPRAY.turnRate * turn * (SPRAY.turnMinSpeed + (1 - SPRAY.turnMinSpeed) * speedT) +
        (k.powder ? SPRAY.powderRate * speedT : 0));
      this.carry += rate * dt;
      const fx = Math.sin(k.heading);
      const fz = Math.cos(k.heading);
      const rx = -fz; // right of the skis
      const rz = fx;
      // Outside of the turn; when braking straight (snowplow), both sides.
      const side = k.steer > 0.15 ? -1 : k.steer < -0.15 ? 1 : 0;
      const kick = 2 + (4 * Math.max(k.carve, Math.min(1, Math.abs(k.slide) / 4)) + SPRAY.turnKick * turn) * speedT;
      while (this.carry >= 1) {
        this.carry -= 1;
        const sd = side !== 0 ? side : Math.random() < 0.5 ? -1 : 1;
        const back = 0.4 + Math.random() * 0.5;
        const px = k.x - fx * back + rx * sd * (0.15 + Math.random() * 0.2);
        const pz = k.z - fz * back + rz * sd * (0.15 + Math.random() * 0.2);
        const out = kick * (0.6 + Math.random() * 0.6);
        const fwd = side === 0 ? k.speed * 0.25 : 0; // a snowplow pushes snow ahead
        this.spawn(
          px, k.y + 0.05, pz,
          k.vx * SPRAY.inherit + rx * sd * out + fx * fwd + (Math.random() - 0.5) * 1.2,
          1.5 + Math.random() * 2.8 * (0.5 + speedT), // thrown up so it shows against the slope
          k.vz * SPRAY.inherit + rz * sd * out + fz * fwd + (Math.random() - 0.5) * 1.2,
          1,
        );
      }
    } else this.carry = 0;

    // Move, fade and draw.
    const drag = Math.exp(-SPRAY.drag * dt);
    let n = 0;
    for (let i = 0; i < this.bits.length; i++) {
      const b = this.bits[i];
      b.age += dt;
      b.vx *= drag;
      b.vz *= drag;
      b.vy = b.vy * drag - SPRAY.gravity * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.age >= b.life) continue;
      const ground = this.world.height(b.x, b.z);
      if (b.y < ground) {
        // Settle on the snow and finish shrinking there.
        b.y = ground;
        b.vx = b.vy = b.vz = 0;
      }
      this.bits[n++] = b;
      const t = b.age / b.life;
      const sz = b.size * (1 - t * t);
      this.p.set(b.x, b.y, b.z);
      this.q.set(b.size, b.age, b.size * 0.7, 1).normalize(); // a fixed tumble per bit
      this.s.set(sz, sz, sz);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(n - 1, this.m);
    }
    this.bits.length = n;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, sizeMul: number): void {
    if (this.bits.length >= SPRAY.maxBits) return;
    this.bits.push({
      x, y, z, vx, vy, vz,
      age: 0,
      life: SPRAY.life[0] + Math.random() * (SPRAY.life[1] - SPRAY.life[0]),
      size: (SPRAY.size[0] + Math.random() * (SPRAY.size[1] - SPRAY.size[0])) * sizeMul,
    });
  }
}
