// People at the finish: a small crowd on both sides with flags and cowbells. They look at you as you come
// down, get louder the nearer you are, go wild when you cross the line, and hop out of your way if you
// ski at them (nothing here can be hit). Render-only.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CROWD, LIFE } from '../config.ts';
import { newHit, type World } from '../sim/world.ts';
import { outlineGeometry, outlineMaterial, toon } from './look.ts';

interface Person { x: number; y: number; z: number; face: number; size: number; pace: number; at: number; keen: number; flag: boolean; bell: boolean; ox: number; oz: number; turn: number }

/** Position hash → [0, 1). */
function hash(x: number, z: number, salt: number): number {
  let h = Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(z * 10) | 0, 19349663) ^ Math.imul(salt, 83492791);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export class FinishCrowd {
  readonly group = new THREE.Group();
  /** How many of them come (1 = all, 0 = nobody): graphics quality. */
  share = 1;
  /** How wild they are, 0 … 1 (render/life.ts; the videos leave it as it is). */
  wild = 0.55;
  /** Where they look (the skier), and who they get out of the way of. NaN: up the slope. */
  lookX = NaN;
  lookZ = NaN;
  /** Where they're seen from. NaN: near enough. */
  camX = NaN;
  camZ = NaN;
  readonly x: number;
  readonly z: number;
  private readonly people: Person[] = [];
  private readonly bodies: THREE.InstancedMesh;
  private readonly all: THREE.InstancedMesh[] = [];
  private readonly arms: THREE.InstancedMesh;
  private readonly flags: THREE.InstancedMesh[] = [];
  private readonly bells: THREE.InstancedMesh[] = [];
  private eased = 0.3;
  private last = NaN;
  private readonly o = new THREE.Object3D();
  private readonly a = new THREE.Matrix4();
  private readonly b = new THREE.Matrix4();

  constructor(world: World) {
    const t = world.track, C = LIFE.crowd, hit = newHit(), side2 = newHit();
    this.x = t.finish.x;
    this.z = t.finish.z;
    const spots: Person[] = [], grad = { x: 0, z: 0 };
    for (let s = t.finishS + C.from; s <= Math.min(world.routeLength - 4, t.finishS + C.to); s += C.step) {
      if (Math.abs(s - t.finishS) < 3) continue; // the arch stands there
      for (const side of [-1, 1]) {
        for (let row = 0; row < C.rows; row++) {
          world.routeAt(s, hit);
          const r = (k: number) => hash(s * 3.1, side * 7 + row * 13, k);
          if (r(1) > C.fill * (1 - row * 0.12)) continue;
          const off = side * (world.zones.halfWidth(s) + 1.7 + row * C.rowGap + (r(2) - 0.5) * 0.5), along = (r(3) - 0.5) * 0.7 + (row % 2) * 0.6;
          const x = hit.x + hit.dz * off + hit.dx * along, z = hit.z - hit.dx * off + hit.dz * along;
          if (world.beyondEdge(x, z) > -0.9) continue;
          world.gradient(x, z, grad);
          if (Math.hypot(grad.x, grad.z) > 0.95) continue;
          let free = true;
          world.forNearbyObstacles(x, z, (o) => {
            if (Math.hypot(o.x - x, o.z - z) < o.r + 0.75) free = false;
          });
          for (let i = 0; i < t.shortcuts.length && free; i++) if (world.nearShortcut(i, x, z, side2).d < 7) free = false;
          if (!free) continue;
          // They look at the slope just above the line.
          const up = world.routeAt(Math.max(0, t.finishS - 18), side2);
          spots.push({
            x, y: world.height(x, z) - 0.05, z, face: Math.atan2(up.x - x, up.z - z), size: (r(5) < 0.16 ? 0.68 : 0.92) + r(6) * 0.18, pace: 0.85 + r(7) * 0.4, at: r(8) * 9,
            keen: 0.4 + r(9) * 0.6, flag: row > 0 && r(10) < CROWD.flags * 2.2, bell: row < 2 && r(11) < C.bells, ox: 0, oz: 0, turn: 0,
          });
        }
      }
    }
    // Too many places: some stay empty, evenly. Any first part of the list is spread over the whole stretch.
    spots.sort((p, q) => hash(p.x, p.z, 21) - hash(q.x, q.z, 21));
    this.people = spots.slice(0, C.most);

    const n = this.people.length, g = this.group;
    const pick = (list: readonly number[], p: Person, k: number) => new THREE.Color(list[Math.floor(hash(p.x, p.z, k) * list.length)]);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, num: number, like?: THREE.InstancedMesh) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, num));
      if (like) m.instanceMatrix = like.instanceMatrix;
      m.frustumCulled = false;
      g.add(m);
      return m;
    };
    const white = toon(0xffffff);
    const legs = mergeGeometries([-0.12, 0.12].map((x) => new THREE.CylinderGeometry(0.1, 0.11, 0.6, 6).translate(x, 0.3, 0)));
    const coat = new THREE.CapsuleGeometry(0.255, 0.5, 2, 9).translate(0, 0.88, 0);
    const head = new THREE.SphereGeometry(0.2, 9, 7).translate(0, 1.5, 0);
    const scarf = new THREE.TorusGeometry(0.17, 0.065, 5, 10).rotateX(Math.PI / 2).translate(0, 1.31, 0);
    const hat = mergeGeometries([new THREE.SphereGeometry(0.22, 9, 4, 0, Math.PI * 2, 0, 1.45).translate(0, 1.54, 0), new THREE.SphereGeometry(0.075, 5, 4).translate(0, 1.79, 0)]);
    const arm = (s: number) => new THREE.CapsuleGeometry(0.08, 0.46, 1, 6).rotateZ(-s * 0.16).translate(s * 0.31, 0.3, 0);
    const armGeo = mergeGeometries([arm(-1), arm(1)]);
    this.bodies = add(coat, white, n);
    this.bodies.castShadow = true;
    const look = { coat: this.bodies, legs: add(legs, toon(0x2b3a67), n, this.bodies), head: add(head, white, n, this.bodies), scarf: add(scarf, white, n, this.bodies), hat: add(hat, white, n, this.bodies) };
    const line = add(outlineGeometry(mergeGeometries([legs, coat, head, hat].map((q) => q.clone()))), outlineMaterial(0.022), n, this.bodies);
    this.arms = add(armGeo, white, n);
    const armLine = add(outlineGeometry(armGeo), outlineMaterial(0.022), n, this.arms);
    this.people.forEach((p, i) => {
      const jacket = pick(CROWD.jackets, p, 31);
      look.coat.setColorAt(i, jacket);
      this.arms.setColorAt(i, jacket);
      look.head.setColorAt(i, pick(CROWD.skin, p, 32));
      look.hat.setColorAt(i, pick(CROWD.hats, p, 33));
      look.scarf.setColorAt(i, pick(CROWD.hats, p, 34));
    });
    this.all.push(look.coat, look.legs, look.head, look.scarf, look.hat, line, this.arms, armLine);
    // Flags (a swallowtail, in the colours of the gates) and cowbells.
    const flag = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.8, 0.02, 0, 0, 0.5, 0, 0.8, 0.48, 0, 0.58, 0.25, 0], 3));
    flag.setIndex([0, 4, 2, 0, 1, 4, 2, 4, 3]);
    flag.computeVertexNormals();
    flag.translate(0.36, 1.25, 0);
    const pole = new THREE.CylinderGeometry(0.02, 0.02, 1.5, 5).translate(0.36, 1.02, 0);
    const flagged = this.people.filter((p) => p.flag).length, belled = this.people.filter((p) => p.bell).length;
    const pm = add(pole, toon(0xf4f7fb), flagged), fm = add(flag, toon(0xffffff, { side: THREE.DoubleSide }), flagged, pm);
    this.people.filter((p) => p.flag).forEach((p, i) => fm.setColorAt(i, pick(CROWD.flagColours, p, 35)));
    this.flags.push(pm, fm);
    const bell = new THREE.CylinderGeometry(0.07, 0.14, 0.22, 6).translate(0.3, 0.62, 0.02), bm = add(bell, toon(0xffb81f), belled);
    this.bells.push(bm, add(outlineGeometry(bell), outlineMaterial(0.02), belled, bm));
  }

  /** How many there are at the moment. */
  get count(): number {
    return Math.round(this.people.length * Math.min(1, this.share));
  }

  /** now: ms. */
  update(now: number): void {
    const n = this.count, far = Math.hypot(this.camX - this.x, this.camZ - this.z) > LIFE.crowd.draw; // (NaN: false)
    this.group.visible = n > 0 && !far;
    const dt = Number.isFinite(this.last) ? Math.min(0.1, Math.max(0, (now - this.last) / 1000)) : 0;
    this.last = now;
    if (!this.group.visible) return;
    this.eased += (this.wild - this.eased) * Math.min(1, dt * 4);
    const { o, a, b } = this, t = now / 1000, seen = Number.isFinite(this.lookX);
    let f = 0, c = 0;
    for (let i = 0; i < n; i++) {
      const p = this.people[i], w = Math.min(1, this.eased * (0.55 + p.keen)), beat = t * 7.5 * p.pace + p.at;
      let want = 0, jump = 0;
      if (seen) {
        const dx = this.lookX - p.x, dz = this.lookZ - p.z, d = Math.hypot(dx, dz);
        if (d < 70) want = Math.max(-1.9, Math.min(1.9, Math.atan2(Math.sin(Math.atan2(dx, dz) - p.face), Math.cos(Math.atan2(dx, dz) - p.face))));
        // Out of the way.
        const R = LIFE.crowd.dodge, k = d < R ? 1 - d / R : 0, q = Math.min(1, dt * (k ? 16 : 1.6));
        p.ox += (-(dx / (d || 1)) * k * R - p.ox) * q;
        p.oz += (-(dz / (d || 1)) * k * R - p.oz) * q;
        jump = k;
      }
      p.turn += (want - p.turn) * Math.min(1, dt * 6);
      o.position.set(p.x + p.ox, p.y + Math.abs(Math.sin(beat)) * CROWD.hop * w * w + jump * 0.5, p.z + p.oz);
      o.rotation.set(0, p.face + p.turn + Math.sin(t * 1.3 + p.at) * 0.12, Math.sin(beat * 0.5) * 0.07 * (0.3 + w));
      o.scale.setScalar(p.size);
      o.updateMatrix();
      this.bodies.setMatrixAt(i, o.matrix);
      const up = Math.min(1, Math.max(0, w * 1.7 - 0.25 + jump));
      a.makeRotationX((1 - up) * 2.75 + up * (0.15 + Math.sin(beat * 1.1) * 0.35));
      b.makeTranslation(0, 1.12, 0).multiply(a).premultiply(o.matrix);
      this.arms.setMatrixAt(i, b);
      if (p.bell) { // in the right hand, shaken in time with the jumping
        a.makeRotationX((1 - up) * 2.75 + up * (0.15 + Math.sin(beat * 1.1) * 0.35 + Math.sin(beat * 2.6) * 0.3 * w));
        this.bells[0].setMatrixAt(c++, b.makeTranslation(0, 1.12, 0).multiply(a).premultiply(o.matrix));
      }
      if (p.flag) {
        a.makeRotationZ(Math.sin(t * (2 + 3 * w) + p.at) * (0.12 + 0.35 * w));
        b.makeTranslation(0, 0.85, 0.1).multiply(a).premultiply(o.matrix);
        this.flags[0].setMatrixAt(f++, b);
      }
    }
    for (const m of this.all) m.count = n;
    for (const m of this.flags) m.count = f;
    for (const m of this.bells) m.count = c;
    for (const m of [this.bodies, this.arms, this.flags[0], this.bells[0]]) m.instanceMatrix.needsUpdate = true;
  }
}
