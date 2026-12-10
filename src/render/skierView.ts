// The placeholder capsule skier: body leans into turns and crouches in tuck.
// Skis point along the heading, the body moves along the velocity, so a skid is visible.
import * as THREE from 'three';
import { VISUAL } from '../config.ts';

export class SkierView {
  readonly root = new THREE.Group(); // positioned on the snow, yawed to the heading
  private readonly lean = new THREE.Group(); // rolls into turns
  private readonly body: THREE.Mesh;
  private readonly shadow: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    const jacket = new THREE.MeshLambertMaterial({ color: 0xff5a1f, flatShading: true });
    this.body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.9, 4, 10), jacket);
    this.body.position.y = 0.32 + 0.45 + 0.05;
    this.body.castShadow = true;

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 10, 8),
      new THREE.MeshLambertMaterial({ color: 0x1f2a44, flatShading: true }),
    );
    head.position.set(0, 0.62, 0.12); // goggles side faces forward (+z)
    this.body.add(head);

    const skiMat = new THREE.MeshLambertMaterial({ color: 0x1b9cff });
    for (const x of [-0.16, 0.16]) {
      const ski = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 1.75), skiMat);
      ski.position.set(x, 0.02, 0.1);
      this.lean.add(ski);
    }
    this.lean.add(this.body);
    this.root.add(this.lean);
    scene.add(this.root);

    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.7, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x23406b, transparent: true, opacity: 0.22, depthWrite: false }),
    );
    scene.add(this.shadow);
  }

  /**
   * groundY: snow height under the skier (for the shadow). tumble: 0…1 progress of a crash
   * tumble (0 = upright). airborne: tilts the body back a little in the air.
   */
  update(
    x: number, y: number, z: number, groundY: number, heading: number, steer: number, speed: number,
    tuck: boolean, carve: boolean, airborne: boolean, tumble: number, blink: boolean,
  ): void {
    this.root.position.set(x, y, z);
    this.root.rotation.y = heading;
    const speedT = Math.min(speed / VISUAL.leanFullSpeed, 1);
    if (tumble > 0) {
      // Cartoon cartwheel: two full rolls while sliding.
      this.lean.rotation.z = tumble * Math.PI * 4;
      this.lean.position.y = Math.sin(tumble * Math.PI) * 0.6;
      this.body.rotation.x = 0;
      this.body.scale.y = 1;
    } else {
      this.lean.position.y = 0;
      this.lean.rotation.z = steer * VISUAL.maxLean * (0.35 + 0.65 * speedT) * (carve ? 1.3 : 1) * (airborne ? 0.3 : 1);
      this.body.scale.y = tuck ? 0.72 : 1;
      this.body.rotation.x = airborne ? -0.25 : tuck ? 0.45 : carve ? -0.15 : 0.08;
    }
    this.root.visible = !blink;
    const h = Math.max(0, y - groundY);
    this.shadow.position.set(x, groundY + 0.03, z);
    this.shadow.scale.setScalar(1 / (1 + h * 0.3));
  }
}
