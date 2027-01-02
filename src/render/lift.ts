// A chairlift that runs: one endless cable round a big wheel at each end, chairs hanging off it, and people
// riding up who wave when you ski past underneath. The towers' collision shapes are plain obstacles in the
// track file, so this is looks only.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CROWD, LIFE } from '../config.ts';
import type { World } from '../sim/world.ts';
import { outlineGeometry, outlineMaterial, outlined, toon } from './look.ts';

const LOOKS = { height: 10, arm: 1.9, steel: 0x6d7a8c, cable: 0x2a3140, chairs: [0xff5a3c, 0xffc21a, 0x2f8cff], sag: 1.2, wheel: 0xffc21a };
const STEP = 0.5; // m between the points the cable is stored at

const paint = (g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry => {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  return g.setAttribute('color', new THREE.BufferAttribute(a, 3));
};

export class Lift {
  readonly group = new THREE.Group();
  riders = true;
  private readonly path: THREE.Vector3[] = []; // round the whole loop, every STEP metres
  private readonly up: boolean[] = []; // … and whether it's going up the mountain there
  private readonly wheels: THREE.Object3D[] = [];
  private readonly chairs: THREE.InstancedMesh[] = [];
  private readonly people: THREE.InstancedMesh[] = [];
  private readonly arms: THREE.InstancedMesh;
  private readonly seats: { on: boolean; at: number; wave: number }[] = [];
  private readonly mid = new THREE.Vector3();
  private readonly reach: number;
  private last = NaN;
  private at = 0;
  private drawn = false;
  private readonly o = new THREE.Object3D();
  private readonly sit = new THREE.Matrix4();
  private readonly arm = new THREE.Matrix4();
  private readonly none = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(world: World, towers: { x: number; z: number }[], index: number) {
    const g = this.group, L = LOOKS, steel = toon(L.steel);
    const pole = new THREE.CylinderGeometry(0.22, 0.32, L.height, 7).translate(0, L.height / 2, 0);
    const bar = new THREE.BoxGeometry(L.arm * 2 + 0.4, 0.35, 0.35);
    const dirAt = (i: number) => {
      const a = towers[Math.max(0, i - 1)], b = towers[Math.min(towers.length - 1, i + 1)];
      return Math.atan2(b.x - a.x, b.z - a.z);
    };
    const tops = towers.map((tw, i) => {
      const y = world.height(tw.x, tw.z) - 0.3, end = i === 0 || i === towers.length - 1;
      const m = outlined(pole, steel, 0.05);
      m.position.set(tw.x, y, tw.z);
      g.add(m);
      if (end) { // the wheel the cable turns round
        const w = outlined(new THREE.CylinderGeometry(L.arm - 0.06, L.arm - 0.06, 0.22, 18), toon(L.wheel), 0.05);
        for (const turn of [0, Math.PI / 2]) w.add(new THREE.Mesh(new THREE.BoxGeometry(L.arm * 1.9, 0.3, 0.3).rotateY(turn), steel));
        w.position.set(tw.x, y + L.height + 0.25, tw.z);
        g.add(w);
        this.wheels.push(w);
      } else {
        const b = outlined(bar, steel, 0.05);
        b.position.set(tw.x, y + L.height, tw.z);
        b.rotation.y = dirAt(i);
        g.add(b);
        for (const side of [-1, 1]) { // little wheels the cable runs over
          const r = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 8).rotateZ(Math.PI / 2), toon(L.cable));
          r.position.set(side * L.arm, 0.2, 0);
          b.add(r);
        }
      }
      return new THREE.Vector3(tw.x, y + L.height + 0.25, tw.z);
    });

    // The loop: down one side, round the bottom wheel, up the other side, round the top one.
    const loop: { p: THREE.Vector3; up: boolean }[] = [], n = tops.length;
    const side = (i: number, s: number) => {
      const yaw = dirAt(i);
      return new THREE.Vector3(tops[i].x + Math.cos(yaw) * L.arm * s, tops[i].y, tops[i].z - Math.sin(yaw) * L.arm * s);
    };
    const span = (a: THREE.Vector3, b: THREE.Vector3, up: boolean) => {
      for (let k = 0; k < 24; k++) {
        const u = k / 24, p = a.clone().lerp(b, u);
        p.y -= L.sag * Math.min(1, a.distanceTo(b) / 30) * 4 * u * (1 - u);
        loop.push({ p, up });
      }
    };
    const round = (i: number, from: number) => {
      const yaw = dirAt(i), out = i === 0 ? -1 : 1;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI, across = Math.cos(a) * from * L.arm, along = Math.sin(a) * out * L.arm;
        loop.push({ p: new THREE.Vector3(tops[i].x + Math.cos(yaw) * across + Math.sin(yaw) * along, tops[i].y, tops[i].z - Math.sin(yaw) * across + Math.cos(yaw) * along), up: false });
      }
    };
    const climbs = tops[n - 1].y > tops[0].y; // which way the towers are listed
    for (let i = 0; i + 1 < n; i++) span(side(i, 1), side(i + 1, 1), climbs);
    round(n - 1, 1);
    for (let i = n - 1; i > 0; i--) span(side(i, -1), side(i - 1, -1), !climbs);
    round(0, -1);
    const curve = new THREE.CatmullRomCurve3(loop.map((l) => l.p), true, 'centripetal');
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, loop.length * 2, 0.045, 4, true), new THREE.MeshBasicMaterial({ color: L.cable })));
    // Kept as evenly spaced points: looking one up is nearly free.
    let total = 0;
    const ends = loop.map((l, i) => (total += l.p.distanceTo(loop[(i + 1) % loop.length].p)));
    const count = Math.max(8, Math.round(total / STEP));
    for (let k = 0, i = 0; k < count; k++) {
      const d = (k / count) * total;
      while (ends[i] < d) i++;
      const a = loop[i].p, b = loop[(i + 1) % loop.length].p, from = i ? ends[i - 1] : 0;
      this.path.push(a.clone().lerp(b, (d - from) / Math.max(1e-6, ends[i] - from)));
      this.up.push(loop[i].up);
    }
    for (const t of tops) this.mid.addScaledVector(t, 1 / n);
    this.reach = Math.max(...tops.map((t) => t.distanceTo(this.mid)));

    const many = Math.max(3, Math.round(total / LIFE.lift.spacing));
    const hanger = new THREE.CylinderGeometry(0.045, 0.045, 1.75, 4).translate(0, -0.88, -0.2);
    const chair = (hex: number) => mergeGeometries([
      paint(new THREE.BoxGeometry(1.45, 0.16, 0.6).translate(0, -1.75, 0.08).toNonIndexed(), hex),
      paint(new THREE.BoxGeometry(1.45, 0.72, 0.12).translate(0, -1.4, -0.22).toNonIndexed(), hex),
      paint(hanger.clone().toNonIndexed(), L.steel),
    ]);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, num: number, like?: THREE.InstancedMesh) => {
      const m = new THREE.InstancedMesh(geo, mat, num);
      if (like) m.instanceMatrix = like.instanceMatrix;
      m.frustumCulled = false;
      g.add(m);
      return m;
    };
    const mat = toon(0xffffff, { vertexColors: true });
    for (let c = 0; c < L.chairs.length; c++) {
      const num = Math.ceil((many - c) / L.chairs.length);
      if (num <= 0) continue;
      const geo = chair(L.chairs[c]), m = add(geo, mat, num);
      m.castShadow = true;
      add(outlineGeometry(geo), outlineMaterial(0.04), num, m);
      this.chairs.push(m);
    }
    const r = (i: number, k: number) => (((Math.imul(i * 7 + k + index * 131, 2654435761) >>> 0) % 997) / 997);
    for (let i = 0; i < many; i++) this.seats.push({ on: r(i, 1) < LIFE.lift.riders, at: i, wave: 0 });
    // Sitting, seen mostly from below and behind: jacket, legs with skis dangling, head and hat.
    const body = new THREE.CapsuleGeometry(0.25, 0.42, 2, 8).translate(0, -1.25, 0.08);
    const legs = mergeGeometries([-0.12, 0.12].flatMap((x) => [
      paint(new THREE.BoxGeometry(0.17, 0.17, 0.52).translate(x, -1.58, 0.36).toNonIndexed(), 0x2b3a67),
      paint(new THREE.BoxGeometry(0.16, 0.5, 0.17).translate(x, -1.84, 0.58).toNonIndexed(), 0x2b3a67),
      paint(new THREE.BoxGeometry(0.1, 0.05, 1.35).rotateX(0.14).translate(x, -2.13, 0.72).toNonIndexed(), 0xff5a3c),
    ]));
    const head = new THREE.SphereGeometry(0.19, 8, 6).translate(0, -0.72, 0.1);
    const hat = mergeGeometries([new THREE.SphereGeometry(0.21, 9, 4, 0, Math.PI * 2, 0, 1.45).translate(0, -0.68, 0.1), new THREE.SphereGeometry(0.07, 5, 4).translate(0, -0.44, 0.1)]);
    const first = add(body, toon(0xffffff), many);
    const coloured = (m: THREE.InstancedMesh, list: readonly number[], k: number) => {
      const c = new THREE.Color();
      for (let i = 0; i < many; i++) m.setColorAt(i, c.set(list[Math.floor(r(i, k) * list.length)]));
      this.people.push(m);
    };
    coloured(first, CROWD.jackets, 2);
    this.people.push(add(legs, mat, many, first));
    coloured(add(head, toon(0xffffff), many, first), CROWD.skin, 3);
    coloured(add(hat, toon(0xffffff), many, first), CROWD.hats, 4);
    this.people.push(add(outlineGeometry(mergeGeometries([body, head, hat].map((q) => q.clone()))), outlineMaterial(0.03), many, first));
    this.arms = add(new THREE.CapsuleGeometry(0.075, 0.44, 1, 5).translate(0, 0.28, 0), toon(0xffffff), many);
    coloured(this.arms, CROWD.jackets, 2);
  }

  update(now: number, x: number, z: number, all = false): void {
    const dt = Number.isFinite(this.last) ? Math.min(0.1, Math.max(0, (now - this.last) / 1000)) : 0;
    this.last = now;
    this.at += dt * LIFE.lift.speed;
    const away = Math.hypot(x - this.mid.x, z - this.mid.z) - this.reach;
    if (away > 420 && !all && this.drawn) return;
    this.drawn = true; // (too far to see it move)
    const { path, o } = this, n = path.length, many = this.seats.length, t = now / 1000;
    const close = away < LIFE.lift.wave * 2;
    for (const w of this.wheels) w.rotation.y = -(this.at / LOOKS.arm);
    for (let i = 0; i < many; i++) {
      const u = ((this.at / STEP + (i / many) * n) % n + n) % n, k = Math.floor(u), f = u - k;
      const a = path[k], b = path[(k + 1) % n], c = path[(k + 3) % n];
      o.position.lerpVectors(a, b, f);
      o.rotation.set(Math.sin(t * 1.1 + i * 2.1) * LIFE.lift.sway, Math.atan2(c.x - a.x, c.z - a.z), Math.sin(t * 0.8 + i) * LIFE.lift.sway * 0.7, 'YXZ');
      o.updateMatrix();
      this.chairs[i % this.chairs.length].setMatrixAt(Math.floor(i / this.chairs.length), o.matrix);
      const s = this.seats[i], on = this.riders && s.on && this.up[k];
      if (!on) {
        this.people[0].setMatrixAt(i, this.none);
        this.arms.setMatrixAt(i, this.none);
        continue;
      }
      this.people[0].setMatrixAt(i, o.matrix);
      const near = close && Math.hypot(a.x - x, a.z - z) < LIFE.lift.wave * (0.6 + 0.4 * ((i * 37) % 10) / 10);
      s.wave += ((near ? 1 : 0) - s.wave) * Math.min(1, dt * 5);
      // Hand in the lap, or up and waving.
      this.arm.makeRotationZ(-s.wave * (0.35 + 0.38 * Math.sin(t * 9 + i))).multiply(this.sit.makeRotationX((1 - s.wave) * 2.1));
      this.sit.makeTranslation(0.27, -1.02, 0.1).multiply(this.arm).premultiply(o.matrix);
      this.arms.setMatrixAt(i, this.sit);
    }
    for (const m of this.chairs) m.instanceMatrix.needsUpdate = true;
    this.people[0].instanceMatrix.needsUpdate = this.arms.instanceMatrix.needsUpdate = true;
    for (const m of this.people) m.visible = this.riders;
  }
}
