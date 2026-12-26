// Camera director: every screen has a shot (the menu close-up, the chase camera, the Customize and
// Profile views), and changing shot glides the camera from one to the other instead of cutting.
// Poses are kept relative to the skier; the glide swings round the skier (angle, distance, height)
// so it never passes through them. Render-only, so any Math is fine here.
import * as THREE from 'three';

/** A camera pose relative to the skier: position and look-at point (metres from the skier),
 * field of view, view offset (shifts the picture: fraction of the screen width/height) and roll (radians). */
export interface Pose { px: number; py: number; pz: number; lx: number; ly: number; lz: number; fov: number; ox: number; oy: number; roll: number }

export const newPose = (): Pose => ({ px: 0, py: 0, pz: 0, lx: 0, ly: 0, lz: 0, fov: 50, ox: 0, oy: 0, roll: 0 });

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2); // ease in-out cubic

export class CameraDirector {
  private from: Pose | null = null;
  private readonly last = newPose(); // the pose shown last frame
  private hasLast = false;
  private start = 0;
  private time = 1;
  private readonly mixed = newPose();

  private readonly camera: THREE.PerspectiveCamera;
  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  /** Glide from what's on screen now to the next shot over `seconds`. */
  glide(seconds: number, now: number): void {
    if (!this.hasLast) return;
    this.from = { ...this.last };
    this.start = now;
    this.time = Math.max(0.01, seconds);
  }

  /** Jump straight to the next shot (the skier teleported, or a restart). */
  cut(): void {
    this.from = null;
  }

  /** True while gliding. */
  gliding(now: number): boolean {
    return this.from !== null && now - this.start < this.time * 1000;
  }

  /** Show `target` (blended from the glide's start pose while gliding), around the skier at (x, y, z). */
  show(target: Pose, x: number, y: number, z: number, now: number, w: number, h: number): void {
    let p = target;
    if (this.from) {
      const t = (now - this.start) / (this.time * 1000);
      if (t >= 1) this.from = null;
      else p = this.mix(this.from, target, ease(Math.max(0, t)));
    }
    const c = this.camera;
    c.position.set(x + p.px, y + p.py, z + p.pz);
    c.fov = p.fov;
    if (Math.abs(p.ox) > 1e-4 || Math.abs(p.oy) > 1e-4) c.setViewOffset(w, h, p.ox * w, p.oy * h, w, h);
    else c.clearViewOffset();
    c.updateProjectionMatrix();
    c.lookAt(x + p.lx, y + p.ly, z + p.lz);
    if (p.roll) c.rotateZ(p.roll);
    Object.assign(this.last, p);
    this.hasLast = true;
  }

  private mix(a: Pose, b: Pose, t: number): Pose {
    const m = this.mixed;
    // Position: round the skier (shortest way), not straight through them.
    const aa = Math.atan2(a.px, a.pz), ba = Math.atan2(b.px, b.pz);
    let da = ba - aa;
    if (da > Math.PI) da -= 2 * Math.PI;
    if (da < -Math.PI) da += 2 * Math.PI;
    const ang = aa + da * t;
    const ad = Math.hypot(a.px, a.pz), bd = Math.hypot(b.px, b.pz);
    // Swing out a little mid-glide so the camera arcs past the skier, not close by them.
    const d = ad + (bd - ad) * t + Math.sin(Math.PI * t) * Math.min(1.5, Math.abs(da)) * 0.8;
    m.px = Math.sin(ang) * d;
    m.pz = Math.cos(ang) * d;
    m.py = a.py + (b.py - a.py) * t;
    m.lx = a.lx + (b.lx - a.lx) * t;
    m.ly = a.ly + (b.ly - a.ly) * t;
    m.lz = a.lz + (b.lz - a.lz) * t;
    m.fov = a.fov + (b.fov - a.fov) * t;
    m.ox = a.ox + (b.ox - a.ox) * t;
    m.oy = a.oy + (b.oy - a.oy) * t;
    m.roll = a.roll + (b.roll - a.roll) * t;
    return m;
  }
}
