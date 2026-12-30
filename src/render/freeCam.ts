// The free camera of a replay (computers only: it needs a mouse). It starts out circling the skier: drag to
// look round them, scroll to get closer. A flying key (WASD, Q, E) lets go of them, and it goes wherever you
// want; F brings it back. Render-only: any Math is fine here.
import { FREE_CAM } from '../config.ts';
import type { World } from '../sim/world.ts';
import type { Pose } from './director.ts';

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const FLY = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'];

export class FreeCam {
  /** Let go of the skier: standing where you left it. */
  flying = false;
  private yaw = 0; // which way it looks (0: +z, as headings) …
  private pitch = 0; // … and how far up
  private dist: number = FREE_CAM.start;
  private wanted: number = FREE_CAM.start; // where the scroll wheel is taking it
  private x = 0;
  private y = 0;
  private z = 0;
  private readonly keys = new Set<string>();
  private readonly world: World;
  constructor(world: World) {
    this.world = world;
  }

  /** Circle the skier (sx, sy, sz), from where the camera is now. */
  follow(camera: { x: number; y: number; z: number }, sx: number, sy: number, sz: number): void {
    const dx = sx - camera.x, dy = sy + FREE_CAM.lookUp - camera.y, dz = sz - camera.z, flat = Math.hypot(dx, dz);
    this.flying = false;
    this.yaw = Math.atan2(dx, dz);
    this.pitch = clamp(Math.atan2(dy, flat), -FREE_CAM.steepest, FREE_CAM.steepest);
    this.dist = this.wanted = clamp(Math.hypot(flat, dy), FREE_CAM.near, FREE_CAM.back);
  }

  /** The mouse was dragged this many pixels: right looks right, down looks down. */
  drag(dx: number, dy: number): void {
    this.yaw -= dx * FREE_CAM.turn;
    this.pitch = clamp(this.pitch - dy * FREE_CAM.turn, -FREE_CAM.steepest, FREE_CAM.steepest);
  }

  /** The wheel, in pixels (down is positive): farther or closer, or forward and back when flying. */
  scroll(px: number): void {
    const by = clamp(px, -200, 200);
    if (this.flying) this.go(0, 0, -by * FREE_CAM.scrollFly);
    else this.wanted = clamp(this.wanted * Math.exp(by * FREE_CAM.scrollZoom), FREE_CAM.near, FREE_CAM.far);
  }

  /** A key went down. True if it's one of the camera's. */
  press(code: string): boolean {
    if (!FLY.includes(code)) return false;
    this.keys.add(code);
    this.flying = true; // (it's already standing where it was last drawn)
    return true;
  }
  release(code: string): void {
    this.keys.delete(code);
  }
  releaseAll(): void {
    this.keys.clear();
  }

  /** Move on by dt (real seconds, so it flies in a paused or slowed replay too) and put the pose, round the skier, in `out`. */
  update(out: Pose, dt: number, fast: boolean, sx: number, sy: number, sz: number): void {
    const on = (a: string, b: string) => (this.keys.has(a) ? 1 : 0) - (this.keys.has(b) ? 1 : 0);
    const cos = Math.cos(this.pitch), dx = Math.sin(this.yaw) * cos, dy = Math.sin(this.pitch), dz = Math.cos(this.yaw) * cos;
    if (this.flying) {
      const step = FREE_CAM.speed * (fast ? FREE_CAM.fast : 1) * dt, right = on('KeyD', 'KeyA'), up = on('KeyE', 'KeyQ'), ahead = on('KeyW', 'KeyS');
      const n = Math.hypot(right, up, ahead) || 1;
      this.go((right / n) * step, (up / n) * step, (ahead / n) * step);
    } else {
      this.dist += (this.wanted - this.dist) * Math.min(1, dt * 12);
      this.x = sx - dx * this.dist;
      this.y = sy + FREE_CAM.lookUp - dy * this.dist;
      this.z = sz - dz * this.dist;
    }
    const y = Math.max(this.y, this.world.height(this.x, this.z) + FREE_CAM.clear); // never under the snow
    if (this.flying) this.y = y;
    // Following, it keeps looking at them when the snow pushes it up.
    const look = this.flying ? [this.x + dx, y + dy, this.z + dz] : [sx, sy + FREE_CAM.lookUp, sz];
    Object.assign(out, { px: this.x - sx, py: y - sy, pz: this.z - sz, lx: look[0] - sx, ly: look[1] - sy, lz: look[2] - sz, fov: FREE_CAM.fov, ox: 0, oy: 0, roll: 0 });
  }

  /** Move along its own directions, inside the mountain's box. */
  private go(right: number, up: number, ahead: number): void {
    const cos = Math.cos(this.pitch), s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const ground = this.world.height(this.x, this.z);
    this.x += s * cos * ahead - c * right;
    this.z += c * cos * ahead + s * right;
    this.y = Math.min(this.y + Math.sin(this.pitch) * ahead + up, ground + FREE_CAM.highest);
  }
}
