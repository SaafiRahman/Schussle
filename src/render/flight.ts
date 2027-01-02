// The look over today's mountain the first time you open it each day: the camera flies up the whole run,
// from the finish to you at the start, behind the menu. Any tap ends it. Render-only.
import { LIFE } from '../config.ts';
import { newHit, type World } from '../sim/world.ts';
import type { Pose } from './director.ts';

const STEP = 8; // m between the points of the path

export class Flight {
  private readonly cam: Float32Array; // x, y, z from the finish up
  private readonly look: Float32Array;
  private readonly n: number;
  private from = -1;
  private readonly p = [0, 0, 0];
  private readonly l = [0, 0, 0];

  constructor(world: World) {
    const F = LIFE.flight, t = world.track, hit = newHit();
    const giants = t.obstacles.some((o) => o.kind === 'tree' && o.h >= 20); // under the redwoods' crowns, between the trunks
    const top = t.startS + 4, long = t.finishS + 12 - top, n = Math.ceil(long / STEP) + 1, smooth = giants ? 1 : 4, high = giants ? F.height * 0.5 : F.height;
    const line = (back: number, up: number): Float32Array => {
      const raw = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        world.routeAt(Math.max(0, Math.min(world.routeLength, top + (1 - i / (n - 1)) * long + back)), hit);
        raw.set([hit.x, world.heightBase(hit.x, hit.z) + up, hit.z], i * 3);
      }
      const out = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 3; k++) {
          let sum = 0, w = 0;
          for (let j = -smooth * 2; j <= smooth * 2; j++) {
            const q = Math.max(0, Math.min(n - 1, i + j)), g = Math.exp(-((j / smooth) ** 2));
            sum += raw[q * 3 + k] * g;
            w += g;
          }
          out[i * 3 + k] = sum / w;
        }
        const ground = world.heightBase(out[i * 3], out[i * 3 + 2]); // cutting a corner: still clear of it
        out[i * 3 + 1] = Math.max(out[i * 3 + 1], ground + up * 0.7);
      }
      return out;
    };
    this.n = n;
    this.cam = line(F.back, high);
    this.look = line(-F.ahead, giants ? 6 : 3);
  }

  start(now: number): void {
    this.from = now;
  }
  get on(): boolean {
    return this.from >= 0;
  }
  stop(): void {
    this.from = -1;
  }

  /** The camera at this moment, relative to the skier at (x, y, z); false when it has arrived. */
  pose(now: number, out: Pose, x: number, y: number, z: number): boolean {
    const u = (now - this.from) / (LIFE.flight.time * 1000);
    if (u >= 1) return false;
    const e = u < 0 ? 0 : u * u * (3 - 2 * u) * 0.55 + u * 0.45; // sets off at once, slows a little at the top
    this.at(this.cam, e, this.p);
    this.at(this.look, e, this.l);
    Object.assign(out, { px: this.p[0] - x, py: this.p[1] - y, pz: this.p[2] - z, lx: this.l[0] - x, ly: this.l[1] - y, lz: this.l[2] - z, fov: 62, ox: 0, oy: 0, roll: 0 });
    return true;
  }
  /** Where it's looking, in the world. */
  get target(): number[] {
    return this.l;
  }
  private at(line: Float32Array, u: number, out: number[]): void {
    const f = Math.min(this.n - 1.001, u * (this.n - 1)), i = Math.floor(f), k = f - i;
    for (let j = 0; j < 3; j++) out[j] = line[i * 3 + j] * (1 - k) + line[i * 3 + 3 + j] * k;
  }
}
