// Trail effects: small things in the air just above a fresh ski trail. Glitter leaves twinkling
// four-point sparkles, Frostbreath a low band of mist that sheds flakes. Only your own trail has
// them (ghosts don't), only right behind you. Render-only (never touches the simulation).
import * as THREE from 'three';
import { TRAIL_FX } from '../config.ts';
import { finishOf, trailEffect, type Slot } from '../cosmetics.ts';
import type { World } from '../sim/world.ts';

export interface TrailFxInput { x: number; z: number; heading: number; laying: boolean } // laying: track is being drawn

interface Bit { x: number; y: number; z: number; vy: number; age: number; size: number; turn: number }
interface Point { x: number; z: number; d: number; start: boolean } // start: first point after a break

/** A flat star (n points) facing +z, radius 1. */
function starGeometry(n: number, inner: number): THREE.BufferGeometry {
  const pos: number[] = [0, 0, 0];
  const idx: number[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? inner : 1;
    pos.push(Math.cos(a) * r, Math.sin(a) * r, 0);
    idx.push(0, i + 1, ((i + 1) % (n * 2)) + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export class TrailFx {
  private kind: 'glitter' | 'mist' | null = null;
  private readonly bits: Bit[] = [];
  private readonly rims: Record<'glitter' | 'mist', THREE.InstancedMesh>;
  private readonly cores: Record<'glitter' | 'mist', THREE.InstancedMesh>;
  private readonly points: Point[] = [];
  private readonly mist: THREE.Mesh;
  private readonly mistPos: THREE.BufferAttribute;
  private readonly mistCol: THREE.BufferAttribute;
  private readonly mistColour = new THREE.Color();
  private dist = 0;
  private time = 0;
  private carry = 0; // fractional bits owed
  private lastX = 0;
  private lastZ = 0;
  private laying = false;
  private readonly world: World;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly spin = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(scene: THREE.Scene, world: World) {
    this.world = world;
    const stars = (geo: THREE.BufferGeometry, order: number) => {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.InstancedMesh(geo, mat, TRAIL_FX.maxBits);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      scene.add(mesh);
      return mesh;
    };
    const sparkle = starGeometry(4, 0.3);
    const flake = starGeometry(6, 0.5);
    this.rims = { glitter: stars(sparkle, 3), mist: stars(flake, 3) };
    this.cores = { glitter: stars(sparkle, 4), mist: stars(flake, 4) };

    // The mist: a strip five points wide (clear at both edges), rebuilt each frame from the last few metres.
    const n = TRAIL_FX.mistPoints;
    const geo = new THREE.BufferGeometry();
    this.mistPos = new THREE.BufferAttribute(new Float32Array(n * 5 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.mistCol = new THREE.BufferAttribute(new Float32Array(n * 5 * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.mistPos);
    geo.setAttribute('color', this.mistCol);
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < 4; k++) {
      const a = i * 5 + k;
      idx.push(a, a + 1, a + 5, a + 5, a + 1, a + 6);
    }
    geo.setIndex(idx);
    this.mist = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mist.frustumCulled = false;
    this.mist.renderOrder = 2;
    this.mist.visible = false;
    scene.add(this.mist);
  }

  /** Pick the effect and colour of a trail (most trails have none). */
  setTrail(slot: Slot): void {
    const kind = trailEffect(slot);
    if (kind !== this.kind) this.clear();
    this.kind = kind;
    const colour = new THREE.Color(finishOf(slot.finish)?.trail[0] ?? slot.colour ?? 0xffffff);
    this.mistColour.set(TRAIL_FX.mistColour).lerp(colour, TRAIL_FX.mistTint);
    for (const k of ['glitter', 'mist'] as const) (this.rims[k].material as THREE.MeshBasicMaterial).color.copy(colour);
  }

  clear(): void {
    this.bits.length = 0;
    this.points.length = 0;
    this.laying = false;
    this.carry = 0;
    this.mist.visible = false;
    for (const k of ['glitter', 'mist'] as const) this.rims[k].count = this.cores[k].count = 0;
  }

  /** Once per rendered frame, after the camera has moved. dt 0 = paused. */
  update(dt: number, k: TrailFxInput, camera: THREE.Camera): void {
    const kind = this.kind;
    if (!kind) return;
    this.time += dt;
    const moved = Math.hypot(k.x - this.lastX, k.z - this.lastZ);
    const joined = this.laying && k.laying && moved < 8; // not after a jump, crash or respawn
    const rx = -Math.cos(k.heading), rz = Math.sin(k.heading);
    if (joined) {
      this.dist += moved;
      this.carry += moved * (kind === 'glitter' ? TRAIL_FX.sparklesPerMetre : TRAIL_FX.flakesPerMetre);
      while (this.carry >= 1) {
        this.carry -= 1;
        const t = Math.random();
        const side = (Math.random() - 0.5) * 2 * TRAIL_FX.spread;
        const x = this.lastX + (k.x - this.lastX) * t + rx * side, z = this.lastZ + (k.z - this.lastZ) * t + rz * side;
        const glitter = kind === 'glitter';
        if (this.bits.length < TRAIL_FX.maxBits) this.bits.push({
          x, z, y: this.world.height(x, z) + (glitter ? 0.03 + Math.random() * 0.07 : TRAIL_FX.mistHeight),
          vy: glitter ? 0 : -TRAIL_FX.mistHeight / TRAIL_FX.life, age: 0,
          size: (glitter ? TRAIL_FX.sparkleSize : TRAIL_FX.flakeSize) * (0.6 + Math.random() * 0.8), turn: Math.random() * Math.PI,
        });
      }
    } else if (moved >= 8) this.clear();
    if (kind === 'mist') this.drawMist(k, joined);
    this.laying = k.laying;
    this.lastX = k.x;
    this.lastZ = k.z;

    const rim = this.rims[kind], core = this.cores[kind];
    let n = 0;
    for (const b of this.bits) {
      b.age += dt;
      b.y += b.vy * dt;
      const far = Math.hypot(b.x - k.x, b.z - k.z) / TRAIL_FX.length;
      if (b.age >= TRAIL_FX.life || far >= 1) continue;
      this.bits[n] = b;
      const sz = b.size * Math.min(1, b.age / 0.08) * (1 - (b.age / TRAIL_FX.life) ** 2) * (0.75 + 0.25 * Math.sin(b.age * 22 + b.turn * 5)) * Math.min(1, (1 - far) * 2); // pops in, twinkles, shrinks
      this.q.copy(camera.quaternion).multiply(this.spin.setFromAxisAngle(FACING, b.turn + (kind === 'mist' ? b.age * 2 : 0)));
      this.m.compose(this.p.set(b.x, b.y, b.z), this.q, this.s.setScalar(sz));
      rim.setMatrixAt(n, this.m);
      this.m.compose(this.p, this.q, this.s.setScalar(sz * 0.55));
      core.setMatrixAt(n++, this.m);
    }
    this.bits.length = n;
    rim.count = core.count = n;
    rim.instanceMatrix.needsUpdate = core.instanceMatrix.needsUpdate = true;
  }

  private drawMist(k: TrailFxInput, joined: boolean): void {
    const pts = this.points;
    const last = pts[pts.length - 1];
    if (k.laying && (!joined || !last || this.dist - last.d > TRAIL_FX.length / (TRAIL_FX.mistPoints - 3))) {
      pts.push({ x: k.x, z: k.z, d: this.dist, start: !joined });
    }
    while (pts.length && (pts.length > TRAIL_FX.mistPoints - 1 || this.dist - pts[0].d > TRAIL_FX.length)) pts.shift();
    // The newest point follows the skier, so the mist always reaches the skis.
    const line = k.laying && joined ? [...pts, { x: k.x, z: k.z, d: this.dist, start: false }] : pts;
    const n = line.length;
    this.mist.visible = n > 1;
    if (n < 2) return;
    const c = this.mistColour;
    // Metres from each point to the nearest end of its stretch (a jump breaks the mist), to fade both ends.
    const ends = line.map(() => Infinity);
    for (let i = 0, from = line[0].d; i < n; i++) {
      if (line[i].start) from = line[i].d;
      ends[i] = line[i].d - from;
    }
    for (let i = n - 1, to = Infinity; i >= 0; i--) {
      if (line[i + 1]?.start) to = line[i].d;
      ends[i] = Math.min(ends[i], to - line[i].d);
    }
    for (let i = 0; i < n; i++) {
      const at = line[i], a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
      const back = (this.dist - at.d) / TRAIL_FX.length;
      const alpha = TRAIL_FX.mistOpacity * Math.min(1, back * 6) * (1 - back) * Math.min(1, ends[i] / 3);
      const half = TRAIL_FX.mistWidth * (0.5 + back * 0.35);
      const sway = Math.sin(at.d * 1.7 + this.time * 2) * 0.07 * back;
      for (let j = 0; j < 5; j++) {
        const w = (j - 2) / 2;
        const x = at.x + nx * (w * half + sway), z = at.z + nz * (w * half + sway);
        const lift = TRAIL_FX.mistHeight * (0.5 + 0.5 * (1 - w * w)) + Math.sin(at.d * 2.3 - this.time * 3) * 0.02;
        this.mistPos.setXYZ(i * 5 + j, x, this.world.height(x, z) + lift, z);
        this.mistCol.setXYZW(i * 5 + j, c.r, c.g, c.b, alpha * (1 - w * w));
      }
    }
    this.mistPos.needsUpdate = this.mistCol.needsUpdate = true;
    this.mist.geometry.setDrawRange(0, (n - 1) * 24);
  }
}
const FACING = new THREE.Vector3(0, 0, 1);
