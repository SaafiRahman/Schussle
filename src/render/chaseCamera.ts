// Lagging chase camera: swings round behind the direction of travel, pulls back
// and widens its FOV with speed. Render-only, so Math.exp etc. are fine here.
import * as THREE from 'three';
import { CAMERA } from '../config.ts';
import type { World } from '../sim/world.ts';

export class ChaseCamera {
  readonly camera: THREE.PerspectiveCamera;
  private dirX = 0;
  private dirZ = 1;
  private readonly look = new THREE.Vector3();
  private smoothY = 0; // skier height, smoothed
  private lookY = 0; // look-at height, smoothed
  private readonly target = new THREE.Vector3();

  private readonly world: World;

  constructor(aspect: number, world: World) {
    this.camera = new THREE.PerspectiveCamera(CAMERA.fovMin, aspect, 0.1, 1500);
    this.world = world;
  }

  /** Jump straight to the resting position (used on restart). */
  snap(x: number, y: number, z: number, heading: number): void {
    this.dirX = Math.sin(heading);
    this.dirZ = Math.cos(heading);
    this.smoothY = y;
    this.computeTarget(x, y, z, 0);
    this.lookY = this.look.y;
    this.camera.position.copy(this.target);
    this.camera.fov = CAMERA.fovMin;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.look);
  }

  update(dt: number, x: number, y: number, z: number, vx: number, vz: number, heading: number): void {
    const speed = Math.hypot(vx, vz);
    // Follow the velocity when moving, the skis when nearly stopped.
    const w = Math.min(speed / 5, 1);
    let tx = Math.sin(heading) * (1 - w) + (speed > 0 ? (vx / speed) * w : 0);
    let tz = Math.cos(heading) * (1 - w) + (speed > 0 ? (vz / speed) * w : 0);
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    const kd = 1 - Math.exp(-dt / CAMERA.dirLag);
    this.dirX += (tx - this.dirX) * kd;
    this.dirZ += (tz - this.dirZ) * kd;
    const dl = Math.hypot(this.dirX, this.dirZ) || 1;
    this.dirX /= dl;
    this.dirZ /= dl;

    // Smooth the height the camera follows, so bumps (moguls) don't shake the view.
    const kv = 1 - Math.exp(-dt / CAMERA.vertLag);
    this.smoothY += (y - this.smoothY) * kv;
    this.computeTarget(x, this.smoothY, z, speed);
    this.lookY += (this.look.y - this.lookY) * kv;
    this.look.y = this.lookY;
    const kp = 1 - Math.exp(-dt / CAMERA.posLag);
    this.camera.position.lerp(this.target, kp);
    const ground = this.world.height(this.camera.position.x, this.camera.position.z) + 1.2;
    if (this.camera.position.y < ground) this.camera.position.y = ground;

    const t = Math.min(speed / CAMERA.speedForMax, 1);
    const fov = CAMERA.fovMin + (CAMERA.fovMax - CAMERA.fovMin) * t;
    this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-dt / CAMERA.fovLag));
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.look);
  }

  private computeTarget(x: number, y: number, z: number, speed: number): void {
    const t = Math.min(speed / CAMERA.speedForMax, 1);
    const dist = CAMERA.distMin + (CAMERA.distMax - CAMERA.distMin) * t;
    const h = CAMERA.heightMin + (CAMERA.heightMax - CAMERA.heightMin) * t;
    this.target.set(x - this.dirX * dist, y + h, z - this.dirZ * dist);
    const ax = x + this.dirX * CAMERA.lookAhead;
    const az = z + this.dirZ * CAMERA.lookAhead;
    this.look.set(ax, Math.max(this.world.height(ax, az), y - 1) + CAMERA.lookHeight, az);
  }
}
