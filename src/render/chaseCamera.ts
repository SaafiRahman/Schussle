// Lagging chase camera: swings round behind the direction of travel, pulls back
// and widens its FOV with speed. Render-only, so Math.exp etc. are fine here.
import * as THREE from 'three';
import { BOOST_FX, CAMERA } from '../config.ts';
import type { World } from '../sim/world.ts';

/** A player's camera settings as slider positions, 0 … 100 (50 = as tuned; shake 100 = full). */
export interface CameraPrefs { distance: number; height: number; fov: number; shake: number }
export const CAMERA_DEFAULTS: CameraPrefs = { distance: 50, height: 50, fov: 50, shake: 100 };
/** Settings from storage: anything odd falls back to the default. */
export function cleanCameraPrefs(data: unknown): CameraPrefs {
  const d = (data && typeof data === 'object' ? data : {}) as Partial<Record<string, unknown>>;
  const out = { ...CAMERA_DEFAULTS };
  for (const k of Object.keys(out) as (keyof CameraPrefs)[]) {
    const v = d[k];
    if (typeof v === 'number' && v >= 0 && v <= 100) out[k] = v;
  }
  return out;
}
const reach = ([min, max]: [number, number], v: number) => (v < 50 ? min + (1 - min) * (v / 50) : 1 + (max - 1) * ((v - 50) / 50));

export class ChaseCamera {
  private mul = { distance: 1, height: 1, fov: 1, shake: 1 }; // the player's settings
  readonly camera: THREE.PerspectiveCamera;
  private dirX = 0;
  private dirZ = 1;
  private readonly look = new THREE.Vector3();
  private smoothY = 0; // skier height, smoothed
  private lookY = 0; // look-at height, smoothed
  private readonly target = new THREE.Vector3();
  private readonly base = new THREE.Vector3(); // camera position before shake
  private trauma = 0; // 0 … 1, decays; shake offset grows with trauma²
  private shakeTime = 0;
  private fovNow = CAMERA.fovMin;
  /** In the air (main.ts sets it every frame): the camera drops back to show the jump. */
  airborne = false;
  private air = 0; // how far back it has dropped, 0 … 1
  private airFor = 0;
  private lean = 0; // roll into the turn (radians, + = the picture tips left)
  private dip = 0; // a landing pushes the camera down (m); a spring
  private dipV = 0;
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private kick = 0; // extra field of view from a jump boost (degrees), fading

  private readonly world: World;

  constructor(aspect: number, world: World) {
    this.camera = new THREE.PerspectiveCamera(CAMERA.fovMin, aspect, 0.1, 1500);
    this.world = world;
  }

  /** Use a player's camera settings (shows from the next update or snap). */
  setPrefs(p: CameraPrefs): void {
    const a = CAMERA.adjust;
    this.mul = { distance: reach(a.distance, p.distance), height: reach(a.height, p.height), fov: reach(a.fov, p.fov), shake: p.shake / 100 };
  }

  /** Jump straight to where it settles at a speed (0 = at rest, used on restart). */
  snap(x: number, y: number, z: number, heading: number, speed = 0): void {
    this.dirX = Math.sin(heading);
    this.dirZ = Math.cos(heading);
    this.smoothY = y;
    this.computeTarget(x, y, z, speed);
    this.lookY = this.look.y;
    this.base.copy(this.target);
    this.camera.position.copy(this.target);
    this.trauma = this.kick = this.lean = this.dip = this.dipV = this.air = this.airFor = 0;
    this.fovNow = this.fovAt(speed);
    this.camera.fov = this.fovNow;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.look);
  }

  /** Where the camera looks (world space), and its field of view, after the last update. */
  get lookPoint(): THREE.Vector3 {
    return this.look;
  }
  get fov(): number {
    return this.fovNow + this.kick;
  }

  /** Add camera shake (landings, crashes). amount 0 … 1, adds up to a max of 1. */
  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /** How far the picture is rolled (radians). */
  get roll(): number {
    return this.lean;
  }

  /** A landing: the camera sinks with the skier's knees and comes back up. amount 0 … 1. */
  land(amount: number): void {
    if (!this.calm.matches) this.dipV -= CAMERA.landDip * amount * this.mul.shake * 14;
  }

  /** A jump boost: the view snaps wider and eases back. amount 0 … 1. */
  boost(amount: number): void {
    this.kick = Math.max(this.kick, BOOST_FX.fovKick * amount * this.mul.shake);
  }

  /** Portrait screens get a wider vertical field of view so the sides of the piste stay in view. */
  private fovMul(): number {
    const a = this.camera.aspect;
    if (a >= 1) return 1;
    return 1 + (CAMERA.portraitFovMul - 1) * Math.min(1, (1 - a) / 0.45);
  }

  private fovAt(speed: number): number {
    const t = Math.min(speed / CAMERA.speedForMax, 1);
    return Math.min(CAMERA.fovCap, (CAMERA.fovMin + (CAMERA.fovMax - CAMERA.fovMin) * t) * this.fovMul()) * this.mul.fov;
  }

  update(dt: number, x: number, y: number, z: number, vx: number, vz: number, heading: number): void {
    dt = Math.max(0, dt); // never backwards (a negative dt grew the shake instead of fading it)
    const speed = Math.hypot(vx, vz);
    // Follow the velocity when moving, the skis when nearly stopped.
    const w = Math.min(speed / 5, 1);
    let tx = Math.sin(heading) * (1 - w) + (speed > 0 ? (vx / speed) * w : 0);
    let tz = Math.cos(heading) * (1 - w) + (speed > 0 ? (vz / speed) * w : 0);
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    // How sharply you're turning is how far the view lags behind: roll into it like a motorbike.
    const across = this.dirZ * tx - this.dirX * tz; // + = turning left
    const max = THREE.MathUtils.degToRad(CAMERA.rollMax);
    const roll = this.calm.matches ? 0 : THREE.MathUtils.clamp(across * CAMERA.roll, -max, max) * this.mul.shake * Math.min(1, speed / 12);
    this.lean += (roll - this.lean) * (1 - Math.exp(-dt / CAMERA.rollLag));
    this.airFor = this.airborne ? this.airFor + dt : 0;
    this.air += ((this.airFor > 0.25 ? 1 : 0) - this.air) * (1 - Math.exp(-dt / CAMERA.airLag));
    for (let i = 0, n = Math.max(1, Math.ceil(dt / 0.01)); i < n; i++) {
      this.dipV += (-this.dip * 196 - 2 * 0.55 * 14 * this.dipV) * (dt / n);
      this.dip += this.dipV * (dt / n);
    }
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
    this.base.lerp(this.target, kp);
    const ground = this.world.height(this.base.x, this.base.z) + 1.2;
    if (this.base.y < ground) this.base.y = ground;
    // Shake: smooth wobble (sums of sines) scaled by trauma², decaying over time.
    this.shakeTime += dt;
    this.trauma = Math.max(0, this.trauma - dt * CAMERA.shakeDecay);
    const amp = CAMERA.shakeMax * this.mul.shake * this.trauma * this.trauma;
    const st = this.shakeTime * CAMERA.shakeFreq;
    const ox = amp * (Math.sin(st * 1.0) + 0.5 * Math.sin(st * 2.3 + 1.7));
    const oy = amp * (Math.sin(st * 1.3 + 0.4) + 0.5 * Math.sin(st * 2.9 + 2.2));
    const oz = amp * (Math.sin(st * 0.9 + 2.5) + 0.5 * Math.sin(st * 2.1 + 0.3));
    this.camera.position.set(this.base.x + ox, this.base.y + oy + this.dip, this.base.z + oz);

    this.fovNow += (this.fovAt(speed) - this.fovNow) * (1 - Math.exp(-dt / CAMERA.fovLag));
    this.kick *= Math.exp(-dt / BOOST_FX.fovKickFade);
    this.camera.fov = this.fovNow + this.kick;
    this.camera.updateProjectionMatrix();
    this.look.y += oy * 0.5 + this.dip * 0.55; // tilt with the shake too, so it reads as a jolt not a slide
    this.camera.lookAt(this.look);
    this.camera.rotateZ(this.lean);
  }

  private computeTarget(x: number, y: number, z: number, speed: number): void {
    const t = Math.min(speed / CAMERA.speedForMax, 1);
    const dist = (CAMERA.distMin + (CAMERA.distMax - CAMERA.distMin) * t + CAMERA.airBack * this.air) * this.mul.distance;
    const h = (CAMERA.heightMin + (CAMERA.heightMax - CAMERA.heightMin) * t) * this.mul.height;
    this.target.set(x - this.dirX * dist, y + h, z - this.dirZ * dist);
    const ax = x + this.dirX * CAMERA.lookAhead;
    const az = z + this.dirZ * CAMERA.lookAhead;
    // Look at the snow ahead, but never far above the skier: against a wall the point ahead is up
    // the rock, and following it tipped the camera to stare at the sky.
    this.look.set(ax, Math.min(Math.max(this.world.height(ax, az), y - 1), y + CAMERA.lookRiseMax) + CAMERA.lookHeight, az);
  }
}
