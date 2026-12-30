// Trail effects: small things in the air and on the snow just behind you. Glitter twinkles,
// Frostbreath lays mist that sheds flakes, Blaze burns, Crystal throws up ice, Storm strikes along your
// tracks, Bloom flowers, Bubbles float off and pop, Confetti flies, Aurora stands up in curtains of light. Only your own trail has them
// (ghosts don't). Shapes: src/trailShapes.ts. Render-only (never touches the simulation).
import * as THREE from 'three';
import { TRACKS, TRAIL_FX } from '../config.ts';
import { finishOf, trailEffect, TRAIL, type Slot, type TrailEffect } from '../cosmetics.ts';
import type { World } from '../sim/world.ts';
import { puffTexture } from './smoke.ts';
import { CONFETTI, effectColours, TRAIL_SHAPES, type Pt } from '../trailShapes.ts';

export interface TrailFxInput { x: number; z: number; heading: number; laying: boolean } // laying: track is being drawn

/** loose: not one of the main shapes (embers, petals): smaller, and flies. side: −1 / 1, which groove. */
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; turn: number; side: number; loose: boolean; colour: number }
interface Point { x: number; z: number; d: number; start: boolean } // start: first point after a break

/** A flat shape facing +z. */
export function shapeGeometry(outer: Pt[], hole?: Pt[]): THREE.BufferGeometry {
  const v = (p: Pt[]) => p.map(([x, y]) => new THREE.Vector2(x, y));
  const s = new THREE.Shape(v(outer));
  if (hole) s.holes.push(new THREE.Path(v(hole)));
  return new THREE.ShapeGeometry(s);
}

/** 0 → 1 with a little overshoot: how things pop up. */
const pop = (t: number): number => (t >= 1 ? 1 : 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2);

export class TrailFx {
  private kind: TrailEffect | null = null;
  private readonly bits: Bit[] = [];
  private readonly made = new Map<TrailEffect, { rim: THREE.InstancedMesh; core: THREE.InstancedMesh }>(); // made when first worn
  private colour = 0xffffff;
  private readonly scene: THREE.Scene;
  private readonly points: Point[] = [];
  private readonly mist: THREE.Mesh;
  private readonly mistPos: THREE.BufferAttribute;
  private readonly mistCol: THREE.BufferAttribute;
  private readonly mistColour = new THREE.Color();
  private readonly veil: THREE.Mesh; // Aurora: two curtains, each a strip five points high
  private readonly veilPos: THREE.BufferAttribute;
  private readonly veilCol: THREE.BufferAttribute;
  private readonly veilColours = TRAIL_FX.auroraColours.map((c) => new THREE.Color(c));
  private dist = 0;
  private time = 0;
  private carry = 0; // fractional bits owed
  private lastX = 0;
  private lastZ = 0;
  private laying = false;
  private readonly world: World;
  private readonly c = new THREE.Color();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly spin = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(scene: THREE.Scene, world: World) {
    this.world = world;
    this.scene = scene;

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

    const veil = new THREE.BufferGeometry();
    this.veilPos = new THREE.BufferAttribute(new Float32Array(n * 10 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.veilCol = new THREE.BufferAttribute(new Float32Array(n * 10 * 4), 4).setUsage(THREE.DynamicDrawUsage);
    veil.setAttribute('position', this.veilPos);
    veil.setAttribute('color', this.veilCol);
    const tris: number[] = [];
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < 10; k++) if (k % 5 < 4) {
      const a = i * 10 + k;
      tris.push(a, a + 1, a + 10, a + 10, a + 1, a + 11);
    }
    veil.setIndex(tris);
    this.veil = new THREE.Mesh(veil, this.mist.material);
    this.veil.frustumCulled = false;
    this.veil.renderOrder = 2;
    this.veil.visible = false;
    scene.add(this.veil);
  }

  private meshes(kind: TrailEffect): { rim: THREE.InstancedMesh; core: THREE.InstancedMesh } {
    let m = this.made.get(kind);
    if (m) return m;
    const make = (outer: Pt[], hole: Pt[] | undefined, order: number) => {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.InstancedMesh(shapeGeometry(outer, hole), mat, TRAIL_FX.maxBits);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.scene.add(mesh);
      return mesh;
    };
    const s = TRAIL_SHAPES[kind];
    m = { rim: make(s.outer, s.hole, 3), core: make(s.inner, undefined, 4) };
    if (kind === 'confetti') (m.core.material as THREE.MeshBasicMaterial).opacity = 0.35;
    if (kind === 'smoke') (m.rim.material as THREE.MeshBasicMaterial).opacity = (m.core.material as THREE.MeshBasicMaterial).opacity = TRAIL_FX.smokePuff;
    if (kind === 'smoke') for (const x of [m.rim, m.core]) { // soft, not cut out of paper
      x.geometry = new THREE.PlaneGeometry(2, 2);
      (x.material as THREE.MeshBasicMaterial).map = puffTexture();
    }
    this.made.set(kind, m);
    return m;
  }

  private ember: number = TRAIL_FX.smokeColours[3]; // the Grim trail's fire
  /** Pick the effect and colour of a trail (most trails have none). */
  setTrail(slot: Slot): void {
    const kind = trailEffect(slot);
    this.ember = slot.colour ?? TRAIL_FX.smokeColours[3];
    if (kind !== this.kind) this.clear();
    this.kind = kind;
    if (!kind) return;
    this.colour = finishOf(slot.finish)?.trail[0] ?? slot.colour ?? TRAIL[0];
    if (kind === 'smoke') this.mistColour.set(TRAIL_FX.smokeColours[0]);
    else this.mistColour.set(TRAIL_FX.mistColour).lerp(this.c.set(this.colour), TRAIL_FX.mistTint);
    const { rim, core } = this.meshes(kind);
    const [a, b] = effectColours(kind, this.colour);
    (rim.material as THREE.MeshBasicMaterial).color.set(kind === 'confetti' || kind === 'smoke' ? 0xffffff : a);
    (core.material as THREE.MeshBasicMaterial).color.set(kind === 'smoke' ? this.ember : b);
  }

  clear(): void {
    this.bits.length = 0;
    this.points.length = 0;
    this.laying = false;
    this.carry = 0;
    this.mist.visible = this.veil.visible = false;
    for (const m of this.made.values()) m.rim.count = m.core.count = 0;
  }

  /** A new shape by the trail at (x, z). (rx, rz): which way is across the trail. */
  private add(kind: TrailEffect, x: number, z: number, rx: number, rz: number): void {
    if (this.bits.length >= TRAIL_FX.maxBits) return;
    const K = TRAIL_FX.kinds[kind], R = Math.random;
    const groove = R() < 0.5 ? -1 : 1;
    const loose = kind === 'flame' ? R() < TRAIL_FX.emberShare : kind === 'bloom' ? R() < 0.3 : kind === 'crystal' ? R() < 0.2 : kind === 'smoke' ? R() < TRAIL_FX.smokeEmbers : false;
    const inGroove = (kind === 'flame' || kind === 'crystal' || kind === 'storm') && !loose;
    const off = inGroove ? groove * (TRACKS.skiGap / 2 + (R() - 0.5) * (kind === 'crystal' ? 0.22 : 0.12)) : (R() - 0.5) * 2 * TRAIL_FX.spread * (kind === 'bloom' ? 1.5 : 1);
    x += rx * off;
    z += rz * off;
    const big = kind === 'storm' && R() < 0.18 ? 1.5 : 1; // now and then a proper strike
    const b: Bit = {
      x, z, y: this.world.height(x, z), vx: 0, vy: 0, vz: 0, age: 0, life: K.life, size: K.size * (0.6 + R() * 0.8) * big,
      turn: R() * Math.PI, side: inGroove ? groove : Math.sign(off) || 1, loose, colour: CONFETTI[Math.floor(R() * CONFETTI.length)],
    };
    const fly = (out: number, up: number) => {
      b.vx = rx * b.side * out * R() + (R() - 0.5) * out * 0.5;
      b.vz = rz * b.side * out * R() + (R() - 0.5) * out * 0.5;
      b.vy = up * (0.6 + R() * 0.8);
    };
    if (kind === 'glitter') b.y += 0.03 + R() * 0.07;
    else if (kind === 'aurora') {
      b.y += 0.1 + R() * TRAIL_FX.auroraHeight;
      b.vy = 0.25;
    }
    else if (kind === 'mist') {
      b.y += TRAIL_FX.mistHeight;
      b.vy = -TRAIL_FX.mistHeight / K.life;
    } else if (kind === 'flame') {
      b.y += 0.02;
      b.vy = loose ? TRAIL_FX.emberRise * (0.6 + R() * 0.8) : TRAIL_FX.flameRise;
      if (loose) {
        b.size = K.size * 0.2 * (0.6 + R() * 0.8);
        b.life = TRAIL_FX.emberLife;
      }
    } else if (kind === 'crystal' && loose) { // a chip of ice, thrown clear
      fly(1.6, 2.6);
      b.size *= 0.28;
      b.life = 0.7;
    } else if (kind === 'bloom') {
      b.y += loose ? 0.1 : b.size * 0.75;
      if (loose) { // a small one that floats away
        fly(0.5, 0.7);
        b.size *= 0.42;
      }
    } else if (kind === 'bubble') {
      b.y += b.size;
      b.vy = TRAIL_FX.bubbleRise * (0.5 + R());
      b.life *= 0.6 + R() * 0.6;
    } else if (kind === 'star') { // hangs over the trail, drifting up
      b.y += 0.12 + R() * 0.55;
      b.vy = 0.35 * R();
      b.life *= 0.6 + R() * 0.6;
    } else if (kind === 'smoke') { // rolls up off the snow
      b.y += loose ? 0.1 : b.size * 0.3;
      fly(loose ? 0.9 : 0.6, loose ? 1.3 : 0.4);
      b.colour = loose ? this.ember : TRAIL_FX.smokeColours[Math.floor(R() * 3)];
      if (loose) b.size = K.size * 0.15 * (0.7 + R() * 0.8);
      b.life *= 0.6 + R() * 0.6;
    } else if (kind === 'ink') { // a drop flicked off the brush
      b.y += 0.05;
      fly(1.7, 2.4);
    } else if (kind === 'confetti') {
      b.y += 0.05;
      fly(1.5, TRAIL_FX.confettiUp);
    }
    this.bits.push(b);
  }

  /** Once per rendered frame, after the camera has moved. dt 0 = paused. */
  update(dt: number, k: TrailFxInput, camera: THREE.Camera): void {
    const kind = this.kind;
    if (!kind) return;
    const K = TRAIL_FX.kinds[kind];
    this.time += dt;
    const moved = Math.hypot(k.x - this.lastX, k.z - this.lastZ);
    const joined = this.laying && k.laying && moved < 8; // not after a jump, crash or respawn
    const rx = -Math.cos(k.heading), rz = Math.sin(k.heading);
    if (joined) {
      this.dist += moved;
      this.carry += moved * K.perMetre;
      for (; this.carry >= 1; this.carry -= 1) {
        const t = Math.random();
        this.add(kind, this.lastX + (k.x - this.lastX) * t, this.lastZ + (k.z - this.lastZ) * t, rx, rz);
      }
    } else if (moved >= 8) this.clear();
    this.follow(k, joined);
    if (kind === 'mist' || kind === 'smoke') this.drawMist(k, joined);
    if (kind === 'aurora') this.drawVeil(k, joined);
    if (kind === 'storm') this.strike(dt);
    this.laying = k.laying;
    this.lastX = k.x;
    this.lastZ = k.z;

    const { rim, core } = this.meshes(kind);
    let n = 0;
    for (const b of this.bits) {
      b.age += dt;
      const far = Math.hypot(b.x - k.x, b.z - k.z) / K.length;
      if (b.age >= b.life || far >= 1) continue;
      this.bits[n] = b;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      const t = b.age / b.life;
      let turn = b.turn, sx = 1, sy = 1, inner = 1;
      let size = b.size * Math.min(1, (1 - far) * 2);
      switch (kind) {
        case 'glitter': case 'mist': case 'flame': case 'aurora': // pops in, twinkles, shrinks
          size *= Math.min(1, b.age / 0.08) * (1 - t ** 2) * (0.75 + 0.25 * Math.sin(b.age * 22 + b.turn * 5));
          if (kind === 'flame') { // stands up and sways; half of them curl the other way
            turn = Math.sin(b.age * 13 + b.turn * 7) * 0.22;
            if (b.turn > Math.PI / 2) sx = -1;
          } else if (kind === 'mist') turn += b.age * 2;
          break;
        case 'crystal':
          if (b.loose) {
            b.vy -= 7 * dt;
            turn += b.age * 9;
            size *= 1 - t ** 3;
          } else { // shoots up out of the snow, leaning outwards, then sinks back
            turn = -b.side * (0.12 + (b.turn / Math.PI) * 0.4);
            sy = pop(b.age / 0.13) * (1 - Math.max(0, (t - 0.65) / 0.35) ** 2);
            sx = (b.turn > 1.4 ? -1 : 1) * Math.min(1, 0.5 + sy * 0.5);
          }
          break;
        case 'storm': // two frames of light, jumping sideways in between
          turn = b.side * 0.2 + (b.turn - 1.57) * 0.5;
          sx = (t < 0.5 ? 1 : -1) * (1 - t * 0.5);
          sy = 0.7 + b.turn * 0.25;
          break;
        case 'bloom':
          turn += b.age * (b.loose ? 3 : 0.8) * b.side;
          size *= pop(b.age / 0.22) * (1 - Math.max(0, (t - 0.7) / 0.3) ** 2);
          break;
        case 'bubble': { // wobbles up, then pops: a quick ring outwards
          const burst = Math.max(0, (t - 0.9) / 0.1);
          b.x += Math.sin(b.age * 6 + b.turn * 4) * 0.25 * dt;
          size *= pop(b.age / 0.2) * (1 + burst * 0.7);
          sx = 1 + 0.08 * Math.sin(b.age * 11 + b.turn);
          sy = 2 - sx;
          inner = burst > 0 ? 0 : 1;
          turn = 0;
          break;
        }
        case 'star': // pops in, turns slowly, twinkles out
          turn += b.age * 1.1 * b.side;
          size *= pop(b.age / 0.2) * (1 - t ** 3) * (0.82 + 0.18 * Math.sin(b.age * 15 + b.turn * 6));
          break;
        case 'smoke': // rolls and swells, then thins away; the embers just burn out
          if (b.loose) {
            size *= 1 - t ** 2;
            inner = 0;
            break;
          }
          turn += b.age * 1.1 * b.side;
          inner = 0.62 * Math.max(0, 1 - t / TRAIL_FX.smokeGlow);
          size *= (0.4 + 0.9 * Math.min(1, t * 1.8)) * (1 - Math.max(0, (t - 0.4) / 0.6) ** 1.7);
          break;
        case 'ink': { // falls back and splats on the snow
          const ground = this.world.height(b.x, b.z) + 0.03;
          b.vy -= 9 * dt;
          if (b.y <= ground) {
            b.y = ground;
            b.vx = b.vy = b.vz = 0;
            sx = 1.5;
            sy = 0.5;
          }
          size *= 1 - t ** 5;
          break;
        }
        case 'confetti': { // thrown up, tumbling down, flat on the snow at the end
          b.vy -= TRAIL_FX.confettiFall * dt;
          b.vy *= 1 - Math.min(1, 1.4 * dt); // paper is light
          const ground = this.world.height(b.x, b.z) + 0.03;
          if (b.y < ground) {
            b.y = ground;
            b.vx = b.vy = b.vz = 0;
          }
          turn += b.age * 7 * b.side;
          sy = Math.cos(b.age * 14 + b.turn * 3);
          size *= 1 - t ** 4;
          break;
        }
      }
      this.q.copy(camera.quaternion).multiply(this.spin.setFromAxisAngle(FACING, turn));
      this.m.compose(this.p.set(b.x, b.y + (kind === 'smoke' && !b.loose ? size * 0.7 : 0) /* or the snow cuts it off flat */, b.z), this.q, this.s.set(size * sx, size * sy, size));
      rim.setMatrixAt(n, this.m);
      if (inner !== 1) this.m.scale(this.s.setScalar(inner));
      core.setMatrixAt(n, this.m);
      if (kind === 'confetti' || kind === 'smoke') rim.setColorAt(n, this.c.set(b.colour));
      n++;
    }
    this.bits.length = n;
    rim.count = core.count = n;
    rim.instanceMatrix.needsUpdate = core.instanceMatrix.needsUpdate = true;
    if (rim.instanceColor) rim.instanceColor.needsUpdate = true;
  }

  /** Remember the last stretch of trail. */
  private follow(k: TrailFxInput, joined: boolean): void {
    const pts = this.points, length = TRAIL_FX.kinds[this.kind!].length;
    const last = pts[pts.length - 1];
    if (k.laying && (!joined || !last || this.dist - last.d > length / (TRAIL_FX.mistPoints - 3))) pts.push({ x: k.x, z: k.z, d: this.dist, start: !joined });
    while (pts.length && (pts.length > TRAIL_FX.mistPoints - 1 || this.dist - pts[0].d > length)) pts.shift();
  }

  /** Lightning: strikes anywhere along the last stretch of trail, for as long as you leave one. */
  private strike(dt: number): void {
    const pts = this.points;
    if (pts.length < 2) return;
    for (this.carry += dt * TRAIL_FX.stormRate; this.carry >= 1; this.carry -= 1) {
      const i = Math.min(pts.length - 2, Math.floor(Math.random() ** 0.8 * Math.max(1, pts.length - 4))); // more of them close behind you
      const a = pts[i], b = pts[i + 1], t = Math.random();
      if (b.start) continue;
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      this.add('storm', a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, -(b.z - a.z) / len, (b.x - a.x) / len);
    }
  }

  /** The trail behind you, up to the skis, and for each point the metres to the nearest end of its
   * stretch (a jump breaks it), to fade both ends. */
  private stretch(k: TrailFxInput, joined: boolean): { line: Point[]; ends: number[] } {
    const pts = this.points;
    const line = k.laying && joined ? [...pts, { x: k.x, z: k.z, d: this.dist, start: false }] : pts;
    const n = line.length;
    const ends = line.map(() => Infinity);
    if (n < 2) return { line, ends };
    for (let i = 0, from = line[0].d; i < n; i++) {
      if (line[i].start) from = line[i].d;
      ends[i] = line[i].d - from;
    }
    for (let i = n - 1, to = Infinity; i >= 0; i--) {
      if (line[i + 1]?.start) to = line[i].d;
      ends[i] = Math.min(ends[i], to - line[i].d);
    }
    return { line, ends };
  }

  /** Northern lights: two curtains that stand on the trail, swaying more towards the top. */
  private drawVeil(k: TrailFxInput, joined: boolean): void {
    const { line, ends } = this.stretch(k, joined);
    const n = line.length, t = this.time;
    this.veil.visible = n > 1;
    if (n < 2) return;
    const [lo, mid, hi] = this.veilColours, c = this.c;
    for (let i = 0; i < n; i++) {
      const at = line[i], a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
      const back = Math.min(1, (this.dist - at.d) / TRAIL_FX.kinds.aurora.length);
      const alpha = TRAIL_FX.auroraOpacity * Math.min(1, back * 9) * (1 - back ** 2) * Math.min(1, ends[i] / 2);
      const ground = this.world.height(at.x, at.z);
      for (let side = 0; side < 2; side++) {
        const way = side ? 1 : -1;
        const tall = TRAIL_FX.auroraHeight * Math.min(1, back * 5 + 0.15) * (0.72 + 0.28 * Math.sin(at.d * 0.8 + t * 1.7 + side * 2.1));
        const pleat = 0.68 + 0.32 * Math.sin(at.d * 3.1 - t * 2.6 + side * 1.3); // brighter and darker folds that travel along it
        for (let j = 0; j < 5; j++) {
          const u = j / 4;
          const off = way * (TRACKS.skiGap / 2 + u * TRAIL_FX.auroraLean) + (Math.sin(at.d * 1.15 + t * 2.2 + side * 1.9) * 0.3 + Math.sin(at.d * 2.7 - t * 1.4) * 0.09) * u;
          const o = i * 10 + side * 5 + j;
          this.veilPos.setXYZ(o, at.x + nx * off, ground + 0.02 + tall * u, at.z + nz * off);
          if (u < 0.5) c.lerpColors(lo, mid, u * 2);
          else c.lerpColors(mid, hi, u * 2 - 1);
          this.veilCol.setXYZW(o, c.r, c.g, c.b, alpha * pleat * (1 - u ** 2.2) * (1 - 0.25 * u));
        }
      }
    }
    this.veilPos.needsUpdate = this.veilCol.needsUpdate = true;
    this.veil.geometry.setDrawRange(0, (n - 1) * 48);
  }

  private drawMist(k: TrailFxInput, joined: boolean): void {
    const { line, ends } = this.stretch(k, joined);
    const n = line.length;
    this.mist.visible = n > 1;
    if (n < 2) return;
    const c = this.mistColour, F = TRAIL_FX, smoke = this.kind === 'smoke';
    const [opacity, width, height] = smoke ? [F.smokeOpacity, F.smokeWidth, F.smokeHeight] : [F.mistOpacity, F.mistWidth, F.mistHeight];
    for (let i = 0; i < n; i++) {
      const at = line[i], a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
      const back = (this.dist - at.d) / F.kinds[this.kind!].length;
      const alpha = opacity * (smoke ? 0.8 + 0.2 * Math.sin(at.d * 1.9 - this.time * 2.5) : 1) * Math.min(1, back * 6) * (1 - back) * Math.min(1, ends[i] / 3);
      const half = width * (0.5 + back * 0.35);
      const sway = Math.sin(at.d * 1.7 + this.time * 2) * 0.07 * back;
      for (let j = 0; j < 5; j++) {
        const w = (j - 2) / 2;
        const x = at.x + nx * (w * half + sway), z = at.z + nz * (w * half + sway);
        const lift = height * (0.5 + 0.5 * (1 - w * w)) + Math.sin(at.d * 2.3 - this.time * 3) * 0.02;
        this.mistPos.setXYZ(i * 5 + j, x, this.world.height(x, z) + lift, z);
        this.mistCol.setXYZW(i * 5 + j, c.r, c.g, c.b, alpha * (1 - w * w));
      }
    }
    this.mistPos.needsUpdate = this.mistCol.needsUpdate = true;
    this.mist.geometry.setDrawRange(0, (n - 1) * 24);
  }
}
const FACING = new THREE.Vector3(0, 0, 1);
