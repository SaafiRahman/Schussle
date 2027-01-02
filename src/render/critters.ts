// Animals beside the run: marmots that pop out of the snow and duck again, hares and deer that watch you
// come and bound off when you get near, and birds that fly up out of the trees. None of them can be hit.
// Where they are comes from the track, so everyone meets the same ones. Render-only.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LIFE } from '../config.ts';
import { mulberry32 } from '../sim/math.ts';
import { newHit, type World } from '../sim/world.ts';
import { outlineGeometry, outlineMaterial, toon } from './look.ts';
import { scenery } from './mountains.ts';
import type { Trees, TreeSpot } from './world.ts';

/** What they ask for when something happens. */
export interface Effects { puff(x: number, y: number, z: number, n: number): void; whistle(x: number, z: number): void; flutter(x: number, z: number): void; startled(kind: 'deer' | 'hare', x: number, z: number): void; charged(): void }

type Part = [THREE.BufferGeometry, number];
/** Coloured parts in one faceted piece. */
function model(parts: Part[]): { fill: THREE.BufferGeometry; line: THREE.BufferGeometry } {
  const geos = parts.map(([g, hex]) => {
    const q = (g.index ? g.toNonIndexed() : g.clone()).deleteAttribute('uv'), n = q.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color(hex);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    return q.setAttribute('color', new THREE.BufferAttribute(a, 3));
  });
  const fill = mergeGeometries(geos);
  return { fill, line: mergeGeometries(geos.map((g) => outlineGeometry(g.clone().deleteAttribute('color')))) };
}
const ball = (r: number, sx: number, sy: number, sz: number, x: number, y: number, z: number, detail = 1) => new THREE.IcosahedronGeometry(r, detail).scale(sx, sy, sz).translate(x, y, z);
const A = LIFE.animals, F = A.fur;
let fur: THREE.Material | null = null;
function mesh(parts: Part[], line = 0.022): THREE.Mesh {
  fur ??= Object.assign(toon(0xffffff, { vertexColors: true }), { flatShading: true });
  const { fill, line: edge } = model(parts), m = new THREE.Mesh(fill, fur);
  m.castShadow = true;
  m.add(new THREE.Mesh(edge, outlineMaterial(line)));
  return m;
}

interface Animal {
  x: number; z: number;
  update(dt: number, t: number, x: number, z: number, speed: number): void;
  reset(): void;
  startle(): void; // you're about to run it over
  readonly root: THREE.Group;
  readonly kind: 'deer' | 'hare' | 'marmot';
  charged: boolean; // you already went for this one on this run
}

/** Stands up out of its hole to look at you, and is gone before you get there. */
class Marmot implements Animal {
  readonly kind = 'marmot';
  charged = false;
  startle(): void {} // it's down its hole by then
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly head: THREE.Mesh;
  private up = 0;
  private v = 0;
  private out = false;
  private shy = 0;
  readonly x: number;
  readonly z: number;
  private readonly y: number;
  private readonly fx: Effects;
  constructor(x: number, y: number, z: number, size: number, fx: Effects) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.fx = fx;
    const mound = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.17, 5, 11).rotateX(Math.PI / 2).scale(1, 0.75, 1), Object.assign(toon(0xe9f1fd), { flatShading: true }));
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.34, 12).rotateX(-Math.PI / 2).translate(0, 0.045, 0), new THREE.MeshBasicMaterial({ color: 0x3a4a78 }));
    const torso = mesh([
      [ball(0.27, 0.95, 1.35, 0.9, 0, 0.34, 0), F.marmot], [ball(0.2, 0.85, 1.35, 0.6, 0, 0.32, 0.12), F.marmotBelly],
      [ball(0.07, 0.8, 1.6, 0.9, -0.16, 0.42, 0.2), F.marmot], [ball(0.07, 0.8, 1.6, 0.9, 0.16, 0.42, 0.2), F.marmot],
    ]);
    this.head = mesh([
      [ball(0.19, 1, 0.9, 1.05, 0, 0, 0), F.marmot], [ball(0.1, 1.1, 0.8, 0.9, 0, -0.05, 0.14), F.marmotBelly], [ball(0.032, 1.2, 0.9, 1, 0, -0.01, 0.235, 0), F.dark],
      [ball(0.03, 1, 1.2, 1, -0.095, 0.05, 0.155, 0), F.dark], [ball(0.03, 1, 1.2, 1, 0.095, 0.05, 0.155, 0), F.dark],
      [ball(0.055, 1, 1, 0.6, -0.14, 0.14, -0.02, 0), F.marmot], [ball(0.055, 1, 1, 0.6, 0.14, 0.14, -0.02, 0), F.marmot],
      [new THREE.BoxGeometry(0.06, 0.06, 0.03).translate(0, -0.11, 0.21), 0xffffff],
    ]);
    this.head.position.y = 0.76;
    this.body.add(torso, this.head);
    this.root.add(mound, hole, this.body);
    this.root.position.set(x, y, z);
    this.root.scale.setScalar(size);
    this.body.visible = false;
  }
  reset(): void {
    this.charged = false;
    this.up = this.v = this.shy = 0;
    this.out = false;
    this.body.visible = false;
  }
  update(dt: number, t: number, x: number, z: number, speed: number): void {
    const dx = x - this.x, dz = z - this.z, d = Math.hypot(dx, dz);
    this.shy -= dt;
    const scare = A.marmotDown * (0.8 + Math.min(1, speed / 25) * 0.6);
    if (this.out && d < scare) {
      this.out = false;
      this.shy = 2.5; // peeks out again once you've gone by
      this.fx.puff(this.x, this.y + 0.15, this.z, 9);
      this.fx.whistle(this.x, this.z);
    } else if (!this.out && this.shy <= 0 && d < A.marmotUp && d > scare * 1.25) {
      this.out = true;
      this.fx.puff(this.x, this.y + 0.15, this.z, 7);
    } else if (this.out && d > A.marmotUp * 1.5) this.out = false;
    // A springy pop up; a quick drop down.
    const steps = Math.max(1, Math.ceil(dt / 0.012)), h = dt / steps, to = this.out ? 1 : 0, k = this.out ? 190 : 420, c = this.out ? 13 : 36;
    for (let i = 0; i < steps; i++) this.up += (this.v += ((to - this.up) * k - this.v * c) * h) * h;
    this.body.visible = this.up > 0.03;
    this.body.position.y = -1.05 + 1.05 * this.up;
    this.body.scale.set(1, 0.9 + 0.1 * Math.min(1.5, Math.max(0, this.up)), 1);
    const look = Math.atan2(dx, dz);
    this.body.rotation.y = look;
    this.head.rotation.set(Math.sin(t * 2.3 + this.x) * 0.06, Math.sin(t * 0.9 + this.z) * 0.25 * (d > 25 ? 1 : 0), 0);
  }
}

/** Ways round a cliff, the smallest turn first (radians). */
const TURNS = [0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.3, -2.3, Math.PI];
/** Hares and deer: sit or stand there watching, then away over the snow in bounds, until they're well clear of you. */
class Runner implements Animal {
  readonly kind: 'deer' | 'hare';
  charged = false;
  readonly root = new THREE.Group();
  private readonly body: THREE.Group;
  private readonly head: THREE.Object3D;
  private readonly legs: THREE.Object3D[] = [];
  private readonly ears: THREE.Object3D[] = [];
  private readonly deer: boolean;
  private run = -1; // seconds since it took off (−1: standing)
  private go = 0; // how much it's bounding: 0 = standing, 1 = flat out
  private dir = 0; // the way it faces while standing
  private leap = -1; // seconds into its leap or somersault (−1: none)
  private round = 0; // how far it has turned from its way out to get round a cliff
  private bound = 0;
  private turn = 0;
  private px = 0;
  private pz = 0;
  readonly x: number;
  readonly z: number;
  private readonly face: number;
  private readonly away: number;
  private readonly height: (x: number, z: number) => number;
  private readonly fx: Effects;
  private readonly late: number;
  private readonly canStop: (x: number, z: number) => boolean;
  constructor(deer: boolean, antlers: boolean, x: number, z: number, face: number, away: number, size: number, late: number, height: (x: number, z: number) => number, canStop: (x: number, z: number) => boolean, fx: Effects) {
    this.deer = deer;
    this.kind = deer ? 'deer' : 'hare';
    this.canStop = canStop;
    this.x = x;
    this.z = z;
    this.face = face;
    this.away = away;
    this.late = late;
    this.height = height;
    this.fx = fx;
    this.body = new THREE.Group();
    const leg = (px: number, py: number, pz: number, geo: Part[]) => {
      const g = new THREE.Group();
      g.position.set(px, py, pz);
      g.add(mesh(geo, 0.018));
      this.body.add(g);
      this.legs.push(g);
    };
    if (deer) {
      this.body.add(mesh([
        [ball(0.36, 0.78, 0.88, 1.65, 0, 1.12, 0), F.deer], [ball(0.28, 0.75, 0.75, 1.5, 0, 0.98, 0), F.deerBelly], [ball(0.13, 1, 1.1, 0.7, 0, 1.24, -0.58), 0xffffff],
        [new THREE.CylinderGeometry(0.12, 0.2, 0.7, 7).rotateX(0.55).translate(0, 1.55, 0.58), F.deer],
      ]));
      for (const [lx, lz] of [[-0.15, 0.4], [0.15, 0.4], [-0.15, -0.4], [0.15, -0.4]]) {
        leg(lx, 0.95, lz, [[new THREE.CylinderGeometry(0.085, 0.05, 0.95, 6).translate(0, -0.44, 0), F.deer], [new THREE.CylinderGeometry(0.055, 0.065, 0.12, 6).translate(0, -0.9, 0.01), F.dark]]);
      }
      const head = new THREE.Group();
      head.position.set(0, 1.9, 0.78);
      const parts: Part[] = [
        [ball(0.17, 0.85, 0.9, 1.1, 0, 0, 0.02), F.deer], [new THREE.CylinderGeometry(0.075, 0.125, 0.3, 7).rotateX(Math.PI / 2).translate(0, -0.045, 0.24), F.deer], [ball(0.06, 1, 0.8, 0.8, 0, -0.03, 0.4, 0), F.dark],
        [ball(0.03, 0.8, 1.2, 1, -0.135, 0.05, 0.1, 0), F.dark], [ball(0.03, 0.8, 1.2, 1, 0.135, 0.05, 0.1, 0), F.dark],
      ];
      for (const s of [-1, 1]) {
        parts.push([ball(0.1, 1.5, 0.55, 0.4, s * 0.24, 0.09, -0.04, 0), F.deer]);
        if (antlers) {
          const stick = (l: number, r: number, rz: number, rx: number, ax: number, ay: number, az: number): Part => [new THREE.CylinderGeometry(r * 0.6, r, l, 5).translate(0, l / 2, 0).rotateX(rx).rotateZ(-s * rz).translate(s * ax, ay, az), F.antler];
          parts.push(stick(0.55, 0.035, 0.5, -0.25, 0.07, 0.13, 0), stick(0.3, 0.026, -0.1, 0.5, 0.18, 0.33, -0.05), stick(0.26, 0.024, 0.95, 0.15, 0.27, 0.47, -0.09), stick(0.24, 0.022, 0.05, -0.1, 0.3, 0.55, -0.11));
        }
      }
      head.add(mesh(parts, 0.018));
      this.head = head;
    } else {
      this.body.add(mesh([
        [ball(0.2, 0.9, 0.95, 1.35, 0, 0.25, -0.04), F.hare], [ball(0.15, 1, 1.05, 1, 0, 0.24, -0.18), F.hare], [ball(0.07, 1, 1, 1, 0, 0.27, -0.35, 0), 0xffffff],
      ], 0.016));
      for (const [lx, lz, l] of [[-0.08, 0.16, 0.16], [0.08, 0.16, 0.16], [-0.12, -0.15, 0.15], [0.12, -0.15, 0.15]]) leg(lx, 0.16, lz, [[ball(0.055, 0.8, 1.4, 1.7, 0, -l / 2 - 0.02, 0.04, 0), F.hare]]);
      const head = new THREE.Group();
      head.position.set(0, 0.47, 0.2);
      head.add(mesh([
        [ball(0.12, 0.95, 0.95, 1.1, 0, 0, 0), F.hare], [ball(0.02, 1.2, 0.9, 1, 0, 0.0, 0.135, 0), F.dark], [ball(0.022, 0.8, 1.3, 1, -0.085, 0.03, 0.06, 0), F.dark], [ball(0.022, 0.8, 1.3, 1, 0.085, 0.03, 0.06, 0), F.dark],
      ], 0.014));
      for (const s of [-1, 1]) {
        const ear = new THREE.Group();
        ear.position.set(s * 0.05, 0.08, -0.03);
        ear.rotation.z = -s * 0.16;
        ear.add(mesh([[ball(0.05, 0.75, 3, 0.5, 0, 0.14, 0), F.hare], [ball(0.03, 0.9, 1.3, 0.8, 0, 0.27, 0, 0), F.hareEar]], 0.012));
        head.add(ear);
        this.ears.push(ear);
      }
      this.head = head;
    }
    this.body.add(this.head);
    this.root.add(this.body);
    this.root.scale.setScalar(size);
    this.reset();
  }
  reset(): void {
    this.run = -1;
    this.charged = false;
    this.leap = -1;
    this.bound = this.turn = this.go = this.round = 0;
    this.dir = this.face;
    this.px = this.x;
    this.pz = this.z;
    this.root.position.set(this.x, this.height(this.x, this.z), this.z);
    this.root.rotation.set(0, this.face, 0);
    this.body.position.y = 0;
    this.body.rotation.x = 0;
    for (const l of this.legs) l.rotation.x = 0;
  }
  startle(): void {
    if (this.leap >= 0) return;
    this.leap = 0;
    if (this.run < 0) this.run = 0;
    this.fx.puff(this.px, this.height(this.px, this.pz) + 0.2, this.pz, 8);
    this.fx.startled(this.kind, this.px, this.pz);
  }
  /** Could it run that way? Not up a wall or over an edge. */
  private open(way: number): boolean {
    let y = this.height(this.px, this.pz);
    for (let r = 1.5; r <= 6; r += 1.5) {
      const next = this.height(this.px + Math.sin(way) * r, this.pz + Math.cos(way) * r);
      if (Math.abs(next - y) > 1.5) return false; // steeper than 45°
      y = next;
    }
    return true;
  }
  update(dt: number, t: number, x: number, z: number, speed: number): void {
    const dx = x - this.px, dz = z - this.pz, d = Math.hypot(dx, dz);
    const scare = (this.deer ? A.deerScare : A.hareScare) * (0.7 + Math.min(1, speed / 25) * 0.5) * this.late;
    const want = Math.atan2(dx, dz);
    if (this.run < 0) {
      if (d < scare && speed > 1) this.run = 0;
      // The head follows you, as far as a neck goes.
      const off = Math.atan2(Math.sin(want - this.dir), Math.cos(want - this.dir)), notice = d < 60 ? 1 : 0;
      this.turn += (Math.max(-1.35, Math.min(1.35, off)) * notice - this.turn) * Math.min(1, dt * 5);
      this.head.rotation.set(notice ? 0 : Math.max(0, Math.sin(t * 0.5 + this.x)) * 0.5, this.turn, 0);
      for (const [i, e] of this.ears.entries()) e.rotation.x = -0.1 + 0.18 * Math.max(0, Math.sin(t * 1.7 + i * 2 + this.z)) ** 6;
      return;
    }
    this.run += dt;
    // Far enough, and you're not right behind it: it slows down where there's room to stand.
    const way0 = this.away + Math.sin(this.run * (this.deer ? 1.5 : 4.5) + this.x) * (this.deer ? 0.12 : 0.45); // hares zigzag
    let stuck = false;
    if (!this.open(way0 + this.round)) {
      const turn = TURNS.find((a) => this.open(way0 + this.round + a));
      if (turn === undefined) stuck = true;
      else this.round += turn;
    }
    const tired = this.leap < 0 && (stuck || this.run > A.runFor && !(d < scare) && (this.go < 1 || this.run > A.runFor + 2 || this.canStop(this.px, this.pz)));
    this.go = Math.min(1, Math.max(0, this.go + (tired ? -dt / 0.45 : dt / 0.25)));
    const go = this.go;
    if (tired && go === 0) {
      this.run = -1;
      this.bound = 0;
      this.dir = this.root.rotation.y;
    }
    const v = (this.deer ? A.deerSpeed : A.hareSpeed) * go, pace = this.deer ? 2.1 : 3;
    const way = way0 + this.round;
    if (!stuck) {
      this.px += Math.sin(way) * v * dt;
      this.pz += Math.cos(way) * v * dt;
    }
    const was = this.bound;
    this.bound += dt * pace;
    const k = this.bound % 1, up = Math.sin(Math.PI * Math.min(1, k / 0.78)), y = this.height(this.px, this.pz), ahead = this.height(this.px + Math.sin(way), this.pz + Math.cos(way));
    if (Math.floor(was) !== Math.floor(this.bound)) this.fx.puff(this.px, y + 0.1, this.pz, this.deer ? 5 : 3);
    this.root.position.set(this.px, y, this.pz);
    const now = this.root.rotation.y, to = Math.atan2(Math.sin(way - now), Math.cos(way - now));
    this.root.rotation.set(0, now + to * Math.min(1, dt * 12), 0);
    this.body.position.y = up * (this.deer ? 0.85 : 0.45) * go;
    this.body.rotation.x = -Math.atan2(ahead - y, 1) * 0.8 - Math.cos(Math.PI * Math.min(1, k / 0.78)) * 0.3 * go;
    const reach = Math.cos(Math.PI * k) * (this.deer ? 0.95 : 0.8) * go;
    this.legs.forEach((l, i) => (l.rotation.x = i < 2 ? -reach : reach));
    this.body.position.z = 0;
    if (this.leap >= 0) {
      const [time, high] = this.deer ? A.leap.deer : A.leap.hare, k = (this.leap += dt) / time;
      if (k >= 1) {
        this.leap = -1;
        this.bound = 0;
        this.body.position.y = this.body.rotation.x = 0;
        this.fx.puff(this.px, y + 0.1, this.pz, this.deer ? 10 : 6);
      } else {
        this.body.position.y = high * 4 * k * (1 - k);
        if (this.deer) { // stretched out, nose up and then down
          this.body.rotation.x = -0.6 * Math.cos(Math.PI * k);
          const out = Math.sin(Math.PI * k);
          this.legs.forEach((l, i) => (l.rotation.x = (i < 2 ? -1.3 : 1.2) * out));
        } else { // head over heels, round its middle
          const a = -2 * Math.PI * k * k * (3 - 2 * k), mid = 0.25;
          this.body.rotation.x = a;
          this.body.position.y += mid - mid * Math.cos(a);
          this.body.position.z = -mid * Math.sin(a);
          this.legs.forEach((l, i) => (l.rotation.x = (i < 2 ? -1 : 1) * 0.9 + Math.sin(this.leap * 40 + i * 2) * 0.5)); // paddling
        }
      }
    }
    this.turn *= Math.exp(-dt * 8);
    this.head.rotation.set(0.1, this.turn, 0);
    for (const e of this.ears) e.rotation.x = -0.9;
  }
}

interface Bird { home: THREE.Vector3; face: number; wait: number; out: THREE.Vector3; beat: number; size: number }
interface Flock { birds: Bird[]; x: number; z: number; t: number }

/** Black mountain crows on the treetops. All of them are three draw calls. */
class Birds {
  readonly group = new THREE.Group();
  private readonly flocks: Flock[] = [];
  private readonly body: THREE.InstancedMesh;
  private readonly wings: THREE.InstancedMesh[];
  private readonly o = new THREE.Object3D();
  private readonly w = new THREE.Matrix4();
  private readonly r = new THREE.Matrix4();
  private readonly fx: Effects;
  private readonly trees: Trees;
  constructor(world: World, trees: Trees, rand: () => number, fx: Effects) {
    this.fx = fx;
    this.trees = trees;
    const B = LIFE.birds, t = world.track, hit = newHit(), from = t.startS + 70, long = t.finishS - 60 - from;
    for (let f = 0; f < B.flocks; f++) {
      const s = from + ((f + 0.2 + rand() * 0.6) / B.flocks) * long;
      world.routeAt(s, hit);
      const side = rand() < 0.5 ? -1 : 1, off = side * (world.zones.halfWidth(s) + 6), x = hit.x + hit.dz * off, z = hit.z - hit.dx * off;
      const tops: TreeSpot[] = [];
      trees.near(x, z, 15, (q) => {
        if (!q.small && q.h < 9 && Math.hypot(q.x - x, q.z - z) < 15) tops.push(q);
      });
      tops.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
      if (!tops.length) continue;
      const num = B.each[0] + Math.floor(rand() * (B.each[1] - B.each[0] + 1)), birds: Bird[] = [];
      for (let i = 0; i < Math.min(num, tops.length * 2); i++) {
        const q = tops[i % tops.length], low = i >= tops.length; // one on the tip; a second one further down, out on a branch
        const a = rand() * 6.3, out = low ? q.r * 0.5 : 0;
        const away = Math.atan2(hit.dz * side, -hit.dx * side) + (rand() - 0.5) * 1.5;
        birds.push({
          home: new THREE.Vector3(q.x + Math.sin(a) * out, q.y + q.h * (low ? 0.62 : 1) - 0.02, q.z + Math.cos(a) * out), face: a, wait: rand() * 0.55,
          out: new THREE.Vector3(Math.sin(away) + hit.dx * 0.7, 0.62 + rand() * 0.35, Math.cos(away) + hit.dz * 0.7).normalize(), beat: 13 + rand() * 4, size: 0.85 + rand() * 0.35,
        });
      }
      this.flocks.push({ birds, x: tops[0].x, z: tops[0].z, t: -1 });
    }
    const n = Math.max(1, this.flocks.reduce((a, f) => a + f.birds.length, 0));
    const mat = Object.assign(toon(0xffffff, { vertexColors: true, side: THREE.DoubleSide }), { flatShading: true });
    const tint = (parts: Part[]) => model(parts).fill;
    this.body = new THREE.InstancedMesh(tint([
      [ball(0.13, 0.8, 0.8, 1.5, 0, 0.13, 0), B.colour], [ball(0.085, 1, 1, 1, 0, 0.25, 0.17), B.colour], [new THREE.ConeGeometry(0.032, 0.12, 5).rotateX(Math.PI / 2).translate(0, 0.24, 0.3), B.beak],
      [new THREE.BoxGeometry(0.13, 0.02, 0.24).translate(0, 0.13, -0.27), B.colour],
    ]), mat, n);
    const wing = (s: number) => {
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.11, 0, 0, -0.13, s * 0.3, 0.015, 0.09, s * 0.3, 0.015, -0.14, s * 0.58, 0, -0.06], 3));
      g.setIndex(s > 0 ? [0, 2, 1, 1, 2, 3, 2, 4, 3] : [0, 1, 2, 1, 3, 2, 2, 3, 4]);
      g.computeVertexNormals();
      return tint([[g, B.colour]]);
    };
    this.wings = [-1, 1].map((s) => new THREE.InstancedMesh(wing(s), mat, n));
    for (const m of [this.body, ...this.wings]) {
      m.frustumCulled = false;
      this.group.add(m);
    }
  }
  reset(): void {
    for (const f of this.flocks) f.t = -1;
  }
  update(dt: number, t: number, x: number, z: number): void {
    const B = LIFE.birds, { o } = this;
    let k = 0;
    for (const f of this.flocks) {
      const d = Math.hypot(f.x - x, f.z - z);
      if (f.t < 0 && d < B.scare) {
        f.t = 0;
        this.fx.flutter(f.x, f.z);
        this.trees.near(f.x, f.z, 3, (q) => Math.hypot(q.x - f.x, q.z - f.z) < 0.5 && this.fx.puff(q.x, q.y + q.h * 0.9, q.z, 5));
      }
      if (f.t >= 0) f.t += dt;
      if (f.t > B.away + 0.6 || (f.t < 0 && d > 170)) continue;
      for (const b of f.birds) {
        const u = f.t < 0 ? -1 : f.t - b.wait;
        if (u > B.away) continue;
        let flap = 0, fold = 1;
        o.scale.setScalar(b.size);
        if (u < 0) { // sitting, looking about
          o.position.copy(b.home);
          o.rotation.set(-0.25, b.face + 0.9 * Math.sign(Math.sin(t * 0.7 + b.beat * 3)) * (0.5 + 0.5 * Math.sin(b.beat)), 0, 'YXZ');
        } else {
          const go = B.speed * (u - 0.35 * (1 - Math.exp(-u / 0.35))), curl = Math.sin(u * 0.8 + b.beat) * 1.6 * Math.min(1, u);
          o.position.copy(b.home).addScaledVector(b.out, go);
          o.position.x += curl * b.out.z;
          o.position.z -= curl * b.out.x;
          o.position.y += Math.sin(u * b.beat * 0.9) * 0.07 + Math.min(1.2, u * 1.6);
          o.rotation.set(-0.35 * Math.exp(-u), Math.atan2(b.out.x, b.out.z), Math.cos(u * 0.8 + b.beat) * 0.25, 'YXZ');
          const glide = Math.max(0, Math.sin(u * 1.7 + b.beat)) * Math.min(1, u / 2); // now and then it stops flapping
          flap = Math.sin(u * b.beat * 1.5) * 0.95 * (1 - glide * 0.85) + 0.15;
          fold = Math.max(0, 1 - u / 0.12);
          o.scale.setScalar(b.size * Math.min(1, (B.away - u) / 0.6));
        }
        o.updateMatrix();
        this.body.setMatrixAt(k, o.matrix);
        for (const [i, s] of [[0, -1], [1, 1]]) { // folded back along the body, or beating
          this.w.makeRotationZ(s * (flap - fold * 1.15)).multiply(this.r.makeRotationY(s * fold * 1.1)).setPosition(s * 0.08, 0.18, 0.03).premultiply(o.matrix);
          this.wings[i].setMatrixAt(k, this.w);
        }
        k++;
      }
    }
    for (const m of [this.body, ...this.wings]) {
      m.count = k;
      m.visible = k > 0;
      m.instanceMatrix.needsUpdate = true;
    }
  }
}

export class Critters {
  readonly group = new THREE.Group();
  readonly places: { kind: string; s: number; x: number; z: number }[] = []; // (for the tests)
  private readonly animals: Animal[] = [];
  private readonly birds: Birds;
  constructor(world: World, trees: Trees, fx: Effects) {
    this.fx = fx;
    const t = world.track, rand = mulberry32((t.seed ^ 0x3c71) >>> 0), sc = scenery(world);
    this.birds = new Birds(world, trees, rand, fx);
    this.group.add(this.birds.group);
    const hit = newHit(), near = newHit(), grad = { x: 0, z: 0 };
    const clear = (x: number, z: number, r: number) => {
      if (world.beyondEdge(x, z) > -r - 1) return false;
      let ok = true;
      world.forNearbyObstacles(x, z, (o) => void (Math.hypot(o.x - x, o.z - z) < o.r + r && (ok = false)));
      trees.near(x, z, r + 1, (q) => void (q.small && Math.hypot(q.x - x, q.z - z) < r && (ok = false)));
      t.shortcuts.forEach((_, i) => world.nearShortcut(i, x, z, near).d < 6 && (ok = false));
      for (const j of t.jumps) if (Math.hypot(j.x - x, j.z - z) < 16) ok = false;
      world.gradient(x, z, grad);
      return ok && Math.hypot(grad.x, grad.z) < 0.85;
    };
    const taken: number[] = [];
    const place = (kind: string, want: number, out: [number, number], room: number, make: (x: number, z: number, side: number, s: number) => void) => {
      for (let i = 0, n = 0; i < 90 && n < want; i++) {
        const s = t.startS + 45 + rand() * (t.finishS - t.startS - 110), side = rand() < 0.5 ? -1 : 1, off = side * (world.zones.halfWidth(s) + out[0] + rand() * (out[1] - out[0]));
        if (taken.some((q) => Math.abs(q - s) < A.apart)) continue;
        world.routeAt(s, hit);
        const x = hit.x + hit.dz * off, z = hit.z - hit.dx * off;
        world.nearRoute(x, z, near);
        if (near.d < world.zones.halfWidth(near.s) + out[0] * 0.8 || !clear(x, z, room)) continue;
        taken.push(s);
        n++;
        this.places.push({ kind, s, x, z });
        make(x, z, side, s);
      }
    };
    const outward = (side: number, lean: number) => Math.atan2(hit.dz * side + hit.dx * lean, -hit.dx * side + hit.dz * lean); // away from the run, and a bit down it
    const ground = (x: number, z: number) => sc.height(x, z) + (world.height(x, z) - world.heightBase(x, z));
    const canStop = (x: number, z: number) => {
      let ok = Math.hypot(ground(x + 1, z) - ground(x - 1, z), ground(x, z + 1) - ground(x, z - 1)) < 1.5; // not on a cliff
      trees.near(x, z, 3, (q) => void (Math.hypot(q.x - x, q.z - z) < 1.6 && (ok = false)));
      return ok;
    };
    place('deer', A.deer, [6, 12], 1.6, (x, z, side) => {
      const away = outward(side, 0.9), num = 1 + Math.floor(rand() * 2.6);
      for (let i = 0; i < num; i++) {
        const px = x + (i ? (rand() - 0.5) * 5 : 0), pz = z + (i ? 2 + rand() * 2.5 : 0) * (i % 2 ? 1 : -1);
        if (i && !clear(px, pz, 1.2)) continue;
        this.add(new Runner(true, i === 0, px, pz, away + 1.3 + rand() * 1.4, away + (rand() - 0.5) * 0.4, i ? 0.72 + rand() * 0.16 : 1.05, 0.85 + rand() * 0.3, ground, canStop, fx));
      }
    });
    place('hare', A.hares, [1.5, 5], 0.8, (x, z, side) => this.add(new Runner(false, false, x, z, rand() * 6.3, outward(side, 1.1), 1.35 + rand() * 0.25, 1, ground, canStop, fx)));
    place('marmot', A.marmots, [1.6, 4.5], 0.9, (x, z) => this.add(new Marmot(x, world.height(x, z), z, 1.15 + rand() * 0.3, fx)));
  }
  private readonly fx: Effects;
  private add(a: Animal): void {
    this.animals.push(a);
    this.group.add(a.root);
  }
  reset(): void {
    this.birds.reset();
    for (const a of this.animals) a.reset();
  }
  update(dt: number, t: number, x: number, y: number, z: number, speed: number, vx: number, vz: number): void {
    this.birds.update(dt, t, x, z);
    for (const a of this.animals) {
      const at = a.root.position, show = Math.hypot(at.x - x, at.z - z) < A.show;
      if (a.root.parent !== (show ? this.group : null)) show ? this.group.add(a.root) : a.root.removeFromParent();
      if (!show) continue;
      a.update(dt, t, x, z, speed);
      if (!a.charged && speed >= A.charge.speed && Math.abs(at.y - y) < 2.5) {
        const dx = at.x - x, dz = at.z - z, ahead = (dx * vx + dz * vz) / speed, reach = A.charge[a.kind];
        if (ahead > 0 && ahead < reach + speed * A.leap.early && Math.abs(dx * vz - dz * vx) / speed < reach) a.startle();
      }
      if (a.charged || speed < A.charge.speed || Math.abs(at.y - y) > 2.5 || Math.hypot(at.x - x, at.z - z) > A.charge[a.kind]) continue;
      a.charged = true; // that was close
      a.startle();
      this.fx.puff(at.x, at.y + 0.3, at.z, 10);
      this.fx.charged();
    }
  }
}
