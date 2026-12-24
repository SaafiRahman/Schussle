// Cinematic view for replays: cuts between cameras the way the daily recap video does (a drone, a
// cameraman at the side of a jump, one down by the snow, the chase camera, the finish), picked by
// itself for the run being watched. Every shot is worked out over its whole length before it's shown and
// smoothed, and only used if the skier can be seen in it, so scrubbing and any speed look the same.
// The recap video itself (src/replay/stage.ts) has its own cameras and isn't affected by this.
// Render-only: any Math is fine here.
import { CAMERA, CINEMA, SIM } from '../config.ts';
import type { Frames, OverlayRun } from '../replay/runs.ts';
import type { World } from '../sim/world.ts';

type Cam = 'front' | 'drone' | 'side' | 'low' | 'wide' | 'chase' | 'finish';
type V3 = [number, number, number];
/** One shot: from tick a to tick b. fly: the ticks of the jump it's about. */
interface Cut { a: number; b: number; cams: Cam[]; fly?: [number, number] }
/** A shot's camera, a sample every EVERY ticks: where it stands, the direction it looks, its field of view. */
interface Path { cam: Cam; from: Float64Array; dir: Float64Array; fov: Float64Array }
export interface CinePose { shot: number; from: V3; look: V3; fov: number }

const RATE = SIM.tickRate;
const EVERY = 3;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const deg = 180 / Math.PI;

/** Gaussian smoothing, in place, of `stride`-long vectors (sigma in samples). */
function smooth(v: Float64Array, stride: number, sigma: number): void {
  if (sigma < 0.5) return;
  const n = v.length / stride, r = Math.ceil(sigma * 2.5), src = v.slice();
  const w = Array.from({ length: 2 * r + 1 }, (_, k) => Math.exp(-((k - r) ** 2) / (2 * sigma * sigma)));
  for (let i = 0; i < n; i++) for (let j = 0; j < stride; j++) {
    let sum = 0, all = 0;
    for (let k = -r; k <= r; k++) {
      const at = i + k;
      if (at < 0 || at >= n) continue; // (not repeating the ends: a moving camera would slow down there)
      sum += src[at * stride + j] * w[k + r];
      all += w[k + r];
    }
    v[i * stride + j] = sum / all;
  }
}

export class Cinema {
  private runs: OverlayRun[] = []; // the one being watched first
  private cuts: Cut[] = [];
  private paths: (Path | null)[] = [];
  private aspect = 1;
  private readonly out: CinePose = { shot: -1, from: [0, 0, 0], look: [0, 0, 0], fov: 50 };
  private readonly world: World;

  private readonly poles: [number, number][]; // both poles of every gate

  constructor(world: World) {
    this.world = world;
    this.poles = world.track.gates.flatMap((g) => [-1, 1].map((s): [number, number] => [g.x - g.dz * s * (g.width / 2), g.z + g.dx * s * (g.width / 2)]));
  }

  /** The runs on the slope (the watched one first) and how many ticks of them play. */
  plan(runs: OverlayRun[], length: number): void {
    this.runs = runs;
    this.paths = [];
    this.cuts = runs.length ? this.edit(runs[0], length) : [];
  }

  /** The camera at a tick. aspect: screen width ÷ height (another one works the shots out again). */
  at(tick: number, aspect: number): CinePose | null {
    if (!this.cuts.length) return null;
    if (Math.abs(aspect - this.aspect) > 0.05) {
      this.aspect = aspect;
      this.paths = [];
    }
    let i = this.cuts.length - 1;
    while (i > 0 && this.cuts[i].a > tick) i--;
    // (In order: a shot avoids the camera of the one before.)
    for (let k = 0; k <= i; k++) this.paths[k] ??= this.film(this.cuts[k], this.paths[k - 1]?.cam);
    const p = this.paths[i]!, o = this.out;
    const f = clamp((tick - this.cuts[i].a) / EVERY, 0, p.fov.length - 1), a = Math.floor(f), b = Math.min(p.fov.length - 1, a + 1), k = f - a;
    o.shot = i;
    o.fov = p.fov[a] + (p.fov[b] - p.fov[a]) * k;
    for (let j = 0; j < 3; j++) {
      o.from[j] = p.from[a * 3 + j] + (p.from[b * 3 + j] - p.from[a * 3 + j]) * k;
      o.look[j] = o.from[j] + (p.dir[a * 3 + j] + (p.dir[b * 3 + j] - p.dir[a * 3 + j]) * k) * 30;
    }
    return o;
  }

  /** Which shots, in order: everyone dropping in, a cameraman at each big jump, the finish, and others in turn between. */
  private edit(run: OverlayRun, length: number): Cut[] {
    const f = run.frames, end = Math.max(1, Math.min(length, f.length - 1)), s = (sec: number) => Math.round(sec * RATE);
    const last = Math.max(s(CINEMA.open), run.finishTick - s(CINEMA.finish)); // the finish shot starts here
    const jumps: [number, number][] = [];
    for (let i = 1; i < last; i++) {
      if (!f.air[i] || f.air[i - 1]) continue;
      let j = i;
      while (j < f.length && f.air[j]) j++;
      if (j - i >= s(CINEMA.jump) && j < last) jumps.push([i, j]);
      i = j;
    }
    // A skier put back (fell off, or back to the last gate) has to be a cut: the camera can't follow that.
    const jumpsBack: number[] = [];
    for (let i = 1; i <= end; i++) if (Math.hypot(f.x[i] - f.x[i - 1], f.z[i] - f.z[i - 1]) > 3) jumpsBack.push(i);

    const cuts: Cut[] = [{ a: 0, b: 0, cams: ['front', 'low', 'drone'] }];
    const between: Cam[][] = [['drone', 'low', 'wide'], ['low', 'side', 'wide'], ['chase'], ['wide', 'low', 'drone'], ['side', 'low', 'drone']];
    let at = s(CINEMA.open), turn = 0;
    const cut = (a: number, cams: Cam[], fly?: [number, number]) => {
      cuts[cuts.length - 1].b = a;
      cuts.push({ a, b: end, cams, fly });
    };
    while (at < last) {
      const jump = jumps.find(([a]) => a - s(CINEMA.jumpLead) >= at - s(0.4));
      const next = jump ? jump[0] - s(CINEMA.jumpLead) : last;
      if (jump && next - at < s(CINEMA.shortest)) {
        // Close enough: straight to the jump, until just after the landing.
        cut(Math.max(at, next), ['side', 'wide', 'low', 'drone'], jump);
        at = jump[1] + s(CINEMA.jumpHold);
        continue;
      }
      // Shots of about CINEMA.shot seconds, stretched a little so none is left too short.
      const room = Math.min(next, last) - at, n = Math.max(1, Math.round(room / s(CINEMA.shot)));
      cut(at, between[turn++ % between.length]);
      at += Math.round(room / n);
      if (last - at < s(1)) at = last;
    }
    if (run.finishTick < end || run.finishTick - last > 0) cut(Math.min(last, end), ['finish', 'low', 'wide']);
    cuts[cuts.length - 1].b = end;
    for (const j of jumpsBack) {
      const i = cuts.findIndex((c) => c.a < j && c.b > j);
      if (i < 0) continue;
      const c = cuts[i];
      cuts.splice(i, 1, { ...c, b: j - 1, fly: undefined }, { a: j, b: c.b, cams: ['chase'] });
    }
    return cuts.filter((c, i) => c.b > c.a || i === 0);
  }

  /** The first camera on the shot's list that keeps the skier in sight, else the chase camera (or whatever does it
   * best). before: the last shot's camera, tried last so it isn't the same one twice. */
  private film(c: Cut, before?: Cam): Path {
    let best: Path | null = null, most = -1;
    const cams = [...new Set<Cam>([...c.cams, 'chase', 'drone', 'wide'])];
    if (before && cams.includes(before)) cams.push(...cams.splice(cams.indexOf(before), 1));
    for (const cam of cams) {
      const places = this.places(cam, c).map((p) => ({ p, seen: this.seenFrom(p, c) })).sort((a, b) => b.seen - a.seen);
      if (!places.length && cam !== 'chase' && cam !== 'drone') continue; // (nowhere to stand)
      const all = cam === 'front'; // the opening: the best of every place (the first gate is often in the way), not the first good one
      let good: Path | null = null, top = 0;
      for (const { p } of places.length ? (all ? places : places.slice(0, 3)) : [{ p: null }]) {
        const path = this.path(cam, c, p), seen = this.judge(path, c);
        if (seen >= CINEMA.seen && seen > top) [good, top] = [path, seen];
        if (good && (!all || top === 1)) return good;
        if (seen > most) [best, most] = [path, seen];
      }
      if (good) return good;
    }
    return best!;
  }

  private point(f: Frames, tick: number): V3 {
    const i = clamp(Math.round(tick), 0, f.length - 1);
    return [f.x[i], f.y[i], f.z[i]];
  }
  /** Which way the course runs where the skier is (steadier than the way they face). */
  private down(x: number, z: number): [number, number] {
    const hit = { s: 0, d: 0, e: 0, x: 0, z: 0, dx: 0, dz: 1 };
    this.world.nearRoute(x, z, hit);
    const l = Math.hypot(hit.dx, hit.dz) || 1;
    return [hit.dx / l, hit.dz / l];
  }

  /** Where a camera that stands still could stand for this shot. */
  private places(cam: Cam, c: Cut): V3[] {
    const f = this.runs[0].frames, w = this.world, out: V3[] = [];
    const add = (x: number, z: number, up: number, level = -Infinity) => {
      if (!this.byPole(x, z)) out.push([x, Math.max(w.height(x, z) + up, level), z]);
    };
    if (cam === 'front') {
      // Down the course, just past where they get to in the shot: they come at it.
      const [x, , z] = this.point(f, c.b), [dx, dz] = this.down(x, z);
      for (const d of [3, 8, 14]) for (const s of [5, -5, 10, -10, 16, -16]) add(x + dx * d - dz * s, z + dz * d + dx * s, 3);
    } else if (cam === 'finish') {
      const { finish } = w.track, [x, , z] = this.point(f, Math.min(c.b, this.runs[0].finishTick + RATE));
      for (const d of [11, 16, 22]) for (const s of [6, -6, 11, -11]) add(x + finish.dx * d - finish.dz * s, z + finish.dz * d + finish.dx * s, 1.7);
    } else if (cam === 'side') {
      const [a, b] = c.fly ?? [c.a, c.b], p = this.point(f, a), q = this.point(f, b);
      const mx = (p[0] + q[0]) / 2, mz = (p[2] + q[2]) / 2, long = Math.hypot(q[0] - p[0], q[2] - p[2]), [dx, dz] = this.down(mx, mz);
      const away = 18 + long * 0.45;
      for (const s of [1, -1]) for (const k of [1, 0.7]) for (const up of [2.2, 6]) add(mx - dz * away * k * s, mz + dx * away * k * s, up, (p[1] + q[1]) / 2 + 1.5);
    } else if (cam === 'low' || cam === 'wide') {
      // low: by the snow just past where the shot ends, so they come right at it. wide: high beside the middle of it.
      const [x, y, z] = this.point(f, cam === 'low' ? c.b : c.a + (c.b - c.a) * 0.6), [dx, dz] = this.down(x, z);
      for (const s of [1, -1]) {
        if (cam === 'low') for (const k of [4, 8]) for (const up of [1.3, 3]) add(x - dz * k * s + dx * 7, z + dx * k * s + dz * 7, up);
        else for (const k of [28, 19]) for (const up of [14, 22]) add(x - dz * k * s, z + dx * k * s, 4, y + up);
      }
    }
    return out;
  }

  /** Right by a gate pole? (Its glow would fill the picture.) */
  private byPole(x: number, z: number): boolean {
    return this.poles.some(([px, pz]) => Math.hypot(px - x, pz - z) < CINEMA.gateRoom);
  }
  /** Does a gate pole look bigger than CINEMA.poleSize in this picture? (Zoomed in, even one well away can.) */
  private poleInFace(c: V3, v: Float64Array, fov: number): boolean {
    const t = Math.tan(fov / 2 / deg), flat = Math.hypot(v[0], v[2]) || 1, half = Math.atan(t * this.aspect);
    return this.poles.some(([px, pz]) => {
      const dx = px - c[0], dz = pz - c[2], d = Math.hypot(dx, dz) || 0.01;
      if (0.7 / (2 * t * Math.hypot(d, c[1] - this.world.height(px, pz))) < CINEMA.poleSize) return false;
      return Math.acos(clamp((dx * v[0] + dz * v[2]) / (d * flat), -1, 1)) < half + 0.7 / d;
    });
  }
  /** Share of the shot the skier can be seen from a place. */
  private seenFrom(p: V3, c: Cut): number {
    const f = this.runs[0].frames;
    let n = 0;
    for (let i = 0; i < 9; i++) if (this.clear(p, this.point(f, c.a + ((c.b - c.a) * i) / 8))) n++;
    return n / 9;
  }

  private path(cam: Cam, c: Cut, place: V3 | null): Path {
    const f = this.runs[0].frames, n = Math.max(2, Math.ceil((c.b - c.a) / EVERY) + 1);
    const from = new Float64Array(n * 3), dir = new Float64Array(n * 3), fov = new Float64Array(n);
    const tall = this.aspect < 1, ground = (x: number, z: number) => this.world.height(x, z);
    for (let i = 0; i < n; i++) {
      const tick = Math.min(c.b, c.a + i * EVERY), [x, y, z] = this.point(f, tick);
      let look: V3 = [x, y + 1, z];
      if (place) from.set(place, i * 3);
      else {
        // The two that move with the skier.
        const back = this.point(f, Math.max(c.a, tick - 15)), fwd = this.point(f, Math.min(c.b, tick + 15));
        let dx = fwd[0] - back[0], dz = fwd[2] - back[2];
        const d = Math.hypot(dx, dz);
        if (d < 0.5) [dx, dz] = this.down(x, z);
        else [dx, dz] = [dx / d, dz / d];
        if (cam === 'drone') {
          const turn = CINEMA.droneSwing * ((tick - c.a) / Math.max(1, c.b - c.a) - 0.5); // a slow drift round them
          // The way they're going over the whole shot, not every bend.
          const p0 = this.point(f, c.a), p1 = this.point(f, c.b), pl = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
          const [rx, rz] = pl > 5 ? [(p1[0] - p0[0]) / pl, (p1[2] - p0[2]) / pl] : this.down(x, z), sx = rx * Math.cos(turn) - rz * Math.sin(turn), sz = rx * Math.sin(turn) + rz * Math.cos(turn);
          const px = x - sx * CINEMA.droneBack, pz = z - sz * CINEMA.droneBack;
          from.set([px, Math.max(y + CINEMA.droneUp, ground(px, pz) + 6), pz], i * 3);
          look = [x + rx * 5, y, z + rz * 5];
        } else {
          const k = clamp(f.speed[clamp(Math.round(tick), 0, f.length - 1)] / CAMERA.speedForMax, 0, 1), far = CAMERA.distMin + (CAMERA.distMax - CAMERA.distMin) * k;
          const px = x - dx * far, pz = z - dz * far;
          from.set([px, Math.max(y + CAMERA.heightMin + (CAMERA.heightMax - CAMERA.heightMin) * k, ground(px, pz) + 1.2), pz], i * 3);
          look = [x + dx * CAMERA.lookAhead, y + CAMERA.lookHeight, z + dz * CAMERA.lookAhead];
        }
      }
      const p: V3 = [from[i * 3], from[i * 3 + 1], from[i * 3 + 2]];
      // Others near the watched skier are fitted in too: look at the middle of them all, as wide as it takes.
      const all = [[x, y + 1, z] as V3, ...this.runs.slice(1).map((r) => this.point(r.frames, tick)).filter((q) => Math.hypot(q[0] - x, q[2] - z) < CINEMA.together)];
      if (place && all.length > 1) look = [0, 1, 2].map((j) => all.reduce((t, q) => t + q[j], 0) / all.length) as V3;
      const l = Math.hypot(look[0] - p[0], look[1] - p[1], look[2] - p[2]) || 1;
      const v: V3 = [(look[0] - p[0]) / l, (look[1] - p[1]) / l, (look[2] - p[2]) / l];
      dir.set(v, i * 3);
      if (cam === 'chase') fov[i] = Math.min(CAMERA.fovCap, (CAMERA.fovMin + (CAMERA.fovMax - CAMERA.fovMin) * clamp(f.speed[clamp(tick, 0, f.length - 1)] / CAMERA.speedForMax, 0, 1)) * (tall ? CAMERA.portraitFovMul : 1));
      else {
        let half = Math.atan(1.8 / (2 * l * CINEMA.fill)); // the skier this share of the screen's height …
        for (const q of all) {
          const qx = q[0] - p[0], qy = q[1] - p[1], qz = q[2] - p[2], ql = Math.hypot(qx, qy, qz) || 1;
          const off = Math.acos(clamp((qx * v[0] + qy * v[1] + qz * v[2]) / ql, -1, 1)) + 1.6 / ql;
          half = Math.max(half, tall ? Math.atan(Math.tan(Math.min(off, 1.2)) / this.aspect) : off); // … and everyone inside it
        }
        fov[i] = clamp(half * 2 * deg, CINEMA.fovMin, CINEMA.fovMax);
      }
    }
    const sec = RATE / EVERY;
    if (!place) {
      smooth(from, 3, CINEMA.smoothMove * sec);
      for (let i = 0; i < n; i++) from[i * 3 + 1] = Math.max(from[i * 3 + 1], ground(from[i * 3], from[i * 3 + 2]) + 1.2);
    }
    smooth(dir, 3, CINEMA.smoothTurn * sec);
    smooth(fov, 1, CINEMA.smoothZoom * sec);
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(dir[i * 3], dir[i * 3 + 1], dir[i * 3 + 2]) || 1;
      for (let j = 0; j < 3; j++) dir[i * 3 + j] /= l;
    }
    return { cam, from, dir, fov };
  }

  /** How much of a shot shows the skier (0 … 1); 0 if the camera has to whip round to follow. */
  private judge(p: Path, c: Cut): number {
    const f = this.runs[0].frames, n = p.fov.length;
    let seen = 0, looks = 0, turn = 0;
    for (let i = 0; i < n; i += 2) {
      const v = p.dir.subarray(i * 3, i * 3 + 3);
      if (i >= 2) {
        const u = p.dir.subarray((i - 2) * 3, (i - 2) * 3 + 3);
        turn = Math.max(turn, (Math.acos(clamp(u[0] * v[0] + u[1] * v[1] + u[2] * v[2], -1, 1)) * deg * RATE) / (2 * EVERY));
      }
      const cam: V3 = [p.from[i * 3], p.from[i * 3 + 1], p.from[i * 3 + 2]], q = this.point(f, Math.min(c.b, c.a + i * EVERY));
      const w: V3 = [q[0] - cam[0], q[1] + 1 - cam[1], q[2] - cam[2]], l = Math.hypot(...w) || 1;
      const off = Math.acos(clamp((w[0] * v[0] + w[1] * v[1] + w[2] * v[2]) / l, -1, 1)) * deg;
      looks++;
      if (off < (p.fov[i] / 2) * Math.min(1, this.aspect) * 0.95 && (p.cam === 'chase' || !this.poleInFace(cam, v, p.fov[i])) && this.clear(cam, q)) seen++;
    }
    return turn > CINEMA.maxTurn ? 0 : seen / looks;
  }

  /** Nothing between a camera and a skier: snow, trees or rocks. */
  private clear(c: V3, p: V3): boolean {
    const len = Math.hypot(p[0] - c[0], p[2] - c[2]), steps = Math.max(4, Math.ceil(len / 1.5));
    let hit = false;
    for (let i = 0; i < steps && !hit; i++) {
      const k = i / steps, x = c[0] + (p[0] - c[0]) * k, z = c[2] + (p[2] - c[2]) * k, y = c[1] + (p[1] + 1 - c[1]) * k;
      if (y < this.world.height(x, z) + 0.25) return false;
      if ((1 - k) * len < 2) break; // (a tree they're right beside doesn't count)
      this.world.forNearbyObstacles(x, z, (o) => {
        const wide = o.kind === 'tree' ? Math.max(1.6, o.r * 2.6) : o.r * 1.05;
        if (Math.hypot(o.x - x, o.z - z) < wide + 0.4 && y < this.world.height(o.x, o.z) + o.h * 1.2) hit = true;
      });
    }
    return !hit;
  }
}
