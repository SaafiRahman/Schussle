// Trees and poles that rock when you brush past: whole instances of an InstancedMesh, tipped about their
// foot and swinging back. Only the ones that were touched cost anything. Render-only.
import * as THREE from 'three';

/** shiver: a quick shake across the swing (share of the lean), shiverSpeed: how fast. */
export interface Swing { swing: number; settle: number; shiver?: number; shiverSpeed?: number }
interface Rocking { key: number; t: number; lean: number; ax: number; az: number; how: Swing }

/** Rocks the matrices in `all` (16 numbers each) in place. */
export class Springy {
  private readonly all: Float32Array;
  private readonly rest = new Map<number, Float32Array>(); // where the rocking ones belong
  private moving: Rocking[] = [];
  private readonly a = new THREE.Matrix4();
  private readonly r = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();

  constructor(all: Float32Array) {
    this.all = all;
  }

  /** Push instance i over by `lean` radians towards (dx, dz). */
  push(i: number, lean: number, dx: number, dz: number, how: Swing): void {
    const old = this.moving.find((m) => m.key === i), len = Math.hypot(dx, dz) || 1;
    if (!this.rest.has(i)) this.rest.set(i, this.all.slice(i * 16, i * 16 + 16));
    const next: Rocking = { key: i, t: 0, lean, ax: dz / len, az: -dx / len, how };
    if (old) Object.assign(old, next);
    else this.moving.push(next);
  }

  /** Move on by dt. True when something changed. */
  update(dt: number): boolean {
    if (!this.moving.length || dt <= 0) return false;
    this.moving = this.moving.filter((m) => {
      m.t += dt;
      const rest = this.rest.get(m.key)!, left = Math.exp(-m.how.settle * m.t);
      if (left < 0.03) {
        this.all.set(rest, m.key * 16);
        this.rest.delete(m.key);
        return false;
      }
      const angle = m.lean * 1.25 * left * Math.sin(m.how.swing * m.t);
      this.a.fromArray(rest);
      const x = rest[12], y = rest[13], z = rest[14];
      const side = m.how.shiver ? m.lean * m.how.shiver * left * Math.sin(m.how.shiverSpeed! * m.t) : 0, turn = Math.hypot(angle, side) || 1e-9;
      this.r.makeRotationAxis(this.v.set((m.ax * angle - m.az * side) / turn, 0, (m.az * angle + m.ax * side) / turn), turn);
      this.a.setPosition(0, 0, 0).premultiply(this.r).setPosition(x, y, z).toArray(this.all, m.key * 16);
      return true;
    });
    return true;
  }
}
