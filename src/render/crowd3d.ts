// Stand-in fans at the podium, until the ones in players' outfits are ready (fans3d.ts), or if there are none:
// simple people in ski jackets, all drawn together (a handful of draw calls for the lot). How wild they go is one number, 0 (holding their breath) … 1. Render-only.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CROWD } from '../config.ts';
import { outlineGeometry, outlineMaterial, toon } from './look.ts';

/** face: the way they look (radians, 0 = +z). flag: a flag here wouldn't be in front of the podium.
 * bank: on one of the side banks (seen from the front), not in the pit. */
export interface Spot { x: number; y: number; z: number; face: number; flag: boolean; bank: boolean }

export class Crowd {
  readonly group = new THREE.Group();
  private readonly spots: (Spot & { size: number; pace: number; at: number; keen: number })[];
  private readonly bodies: THREE.InstancedMesh;
  private readonly arms: THREE.InstancedMesh;
  private readonly flags: THREE.InstancedMesh;
  private readonly poles: THREE.InstancedMesh;
  private readonly flagged: number[] = []; // who holds a flag
  private readonly o = new THREE.Object3D();
  private readonly shoulder = new THREE.Matrix4();
  private readonly turn = new THREE.Matrix4();

  constructor(spots: Spot[]) {
    const r = Math.random;
    this.spots = spots.map((s) => ({ ...s, x: s.x + (r() - 0.5) * 0.3, z: s.z + (r() - 0.5) * 0.3, face: s.face + (r() - 0.5) * 0.4, size: 0.92 + r() * 0.2, pace: 0.85 + r() * 0.4, at: r() * 9, keen: 0.45 + r() * 0.55 }));
    const n = spots.length, pick = (list: readonly number[]) => new THREE.Color(list[Math.floor(r() * list.length)]);
    const body = new THREE.CapsuleGeometry(0.25, 0.75, 2, 8).translate(0, 0.72, 0);
    const head = new THREE.SphereGeometry(0.2, 8, 6).translate(0, 1.5, 0);
    const hat = mergeGeometries([new THREE.SphereGeometry(0.22, 9, 4, 0, Math.PI * 2, 0, 1.45).translate(0, 1.54, 0), new THREE.SphereGeometry(0.075, 5, 4).translate(0, 1.79, 0)]);
    const arm = (side: number) => new THREE.CapsuleGeometry(0.075, 0.46, 1, 5).rotateZ(-side * 0.16).translate(side * 0.31, 0.3, 0);
    const armGeo = mergeGeometries([arm(-1), arm(1)]);
    const people = (geo: THREE.BufferGeometry, mat: THREE.Material, colours?: readonly number[], like?: THREE.InstancedMesh) => {
      const m = new THREE.InstancedMesh(geo, mat, n);
      if (like) m.instanceMatrix = like.instanceMatrix; // moves with it
      if (colours) for (let i = 0; i < n; i++) m.setColorAt(i, pick(colours));
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    };
    this.bodies = people(body, toon(0xffffff), CROWD.jackets);
    people(outlineGeometry(mergeGeometries([body, head, hat])), outlineMaterial(0.022), undefined, this.bodies);
    people(head, toon(0xffffff), CROWD.skin, this.bodies);
    people(hat, toon(0xffffff), CROWD.hats, this.bodies);
    this.arms = people(armGeo, toon(0xffffff));
    for (let i = 0; i < n; i++) this.arms.setColorAt(i, this.colourOf(this.bodies, i)); // sleeves match
    people(outlineGeometry(armGeo), outlineMaterial(0.022), undefined, this.arms);
    this.spots.forEach((p, i) => p.flag && r() < CROWD.flags && this.flagged.push(i));
    const f = Math.max(1, this.flagged.length);
    this.poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.018, 1.3, 5).translate(0.36, 1.05, 0), toon(0xf4f7fb), f);
    this.flags = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.72, 0.44).translate(0.72, 1.48, 0), toon(0xffffff, { side: THREE.DoubleSide }), f);
    for (let i = 0; i < f; i++) this.flags.setColorAt(i, pick(CROWD.flagColours));
    for (const m of [this.poles, this.flags]) {
      m.frustumCulled = false;
      this.group.add(m);
    }
  }
  private colourOf(m: THREE.InstancedMesh, i: number): THREE.Color {
    const c = new THREE.Color();
    m.getColorAt(i, c);
    return c;
  }

  update(t: number, wild: number, _dark: number): void {
    const o = this.o;
    let f = 0;
    this.spots.forEach((s, i) => {
      const w = Math.min(1, wild * (0.5 + s.keen)), beat = t * 7.5 * s.pace + s.at;
      o.position.set(s.x, s.y + Math.abs(Math.sin(beat)) * CROWD.hop * w, s.z);
      o.rotation.set(0, s.face + Math.sin(t * 1.3 + s.at) * 0.12, Math.sin(beat * 0.5) * 0.07 * (0.3 + w));
      o.scale.setScalar(s.size);
      o.updateMatrix();
      this.bodies.setMatrixAt(i, o.matrix);
      // Arms hang (turned right down) when calm, and go up and wave when wild.
      const up = Math.min(1, Math.max(0, w * 1.7 - 0.25));
      this.turn.makeRotationX((1 - up) * 2.75 + up * (0.15 + Math.sin(beat * 1.1) * 0.35));
      this.shoulder.makeTranslation(0, 1.12, 0).multiply(this.turn).premultiply(o.matrix);
      this.arms.setMatrixAt(i, this.shoulder);
      if (this.flagged[f] === i) {
        this.turn.makeRotationZ(Math.sin(t * (2 + 3 * w) + s.at) * (0.12 + 0.35 * w));
        this.shoulder.makeTranslation(0, 0.85, 0.1).multiply(this.turn).premultiply(o.matrix);
        this.poles.setMatrixAt(f, this.shoulder);
        this.flags.setMatrixAt(f++, this.shoulder);
      }
    });
    for (const m of [this.bodies, this.arms, this.poles, this.flags]) m.instanceMatrix.needsUpdate = true;
  }
}
