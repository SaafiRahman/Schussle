// Ghosts: your best run, and the skier just ahead of you on the leaderboard. A ghost is the saved inputs replayed through the same simulation, one tick for
// each of yours, drawn as a see-through skier with a faint line behind it. Also answers "how far
// ahead or behind am I right now?" for the live gap readout.
import * as THREE from 'three';
import { GHOST } from './config.ts';
import { DT, copyState, createState, raceTime, speedOf, step, type SkierState } from './sim/skier.ts';
import { newHit, type World } from './sim/world.ts';
import { SkierView, crashOf } from './render/skierView.ts';
import { defaultLoadout, ghostTrailPaint, type Loadout } from './cosmetics.ts';
import { GHOST_TRACKS, SkiTracks } from './render/skiTracks.ts';

/** Replay inputs from the start. Returns the final state (finished = it reached the finish). */
export function simulate(world: World, inputs: ArrayLike<number>): SkierState {
  const s = createState(world);
  for (let i = 0; i < inputs.length && !s.finished; i++) step(s, inputs[i], world);
  return s;
}

/** Route progress (m) of a skier, never going backwards (for comparing two runs). */
export function progressOf(world: World, s: SkierState, hit = newHit()): number {
  return world.nearRoute(s.x, s.z, hit).s;
}

export interface GhostMark { at: SkierState; index: number; inputs: number[] }

export class Ghost {
  private inputs: number[] = [];
  private readonly state: SkierState;
  private readonly prev: SkierState;
  private index = 0;
  private finishedAt = -1; // performance.now() when the ghost crossed the line
  private readonly view: SkierView;
  private readonly trail: SkiTracks;
  // Per tick of the saved run: furthest route progress so far and race time (incl. penalties).
  private progress = new Float64Array(0);
  private times = new Float64Array(0);
  private readonly hit = newHit();
  visible = true; // player setting (settings panel)
  hidden = false; // hidden for now (e.g. while watching a replay)
  /** Where it was last drawn, and how visible (0 … 1): for a name tag over it. */
  readonly shown = { x: 0, y: 0, z: 0, opacity: 0 };

  private readonly world: World;

  constructor(scene: THREE.Scene, world: World, color: number = GHOST.color) {
    this.world = world;
    this.state = createState(world);
    this.prev = createState(world);
    this.view = new SkierView(scene, { ghost: true, ghostColor: color, height: (x, z) => world.height(x, z) });
    this.view.setOpacity(0);
    this.trail = new SkiTracks(scene, world, { ...GHOST_TRACKS, color });
  }

  /** Whether a run is loaded. */
  get loaded(): boolean {
    return this.inputs.length > 0;
  }

  /** Load the inputs of a (verified) run and what its skier wore (null = unknown: plain blue
   * ghost); takes effect from the next reset. Returns the run's time, null if it doesn't finish. */
  load(inputs: number[], loadout: Loadout | null = null): number | null {
    this.view.wear(loadout ?? defaultLoadout());
    this.view.setTint(loadout ? GHOST.skinTint : 1);
    this.trail.setPaint(loadout ? ghostTrailPaint(loadout.trail) : null);
    const world = this.world;
    this.inputs = inputs;
    // Run it once up front to build the progress → time table for the gap readout.
    const s = createState(world);
    const progress: number[] = [];
    const times: number[] = [];
    let best = -Infinity;
    for (let i = 0; i < inputs.length && !s.finished; i++) {
      step(s, inputs[i], world);
      best = Math.max(best, progressOf(world, s, this.hit));
      progress.push(best);
      times.push(raceTime(s));
    }
    this.progress = Float64Array.from(progress);
    this.times = Float64Array.from(times);
    this.reset();
    return s.finished ? raceTime(s) : null;
  }

  /** Back to the start line (on every restart). */
  reset(): void {
    copyState(this.state, createState(this.world));
    copyState(this.prev, this.state);
    this.index = 0;
    this.finishedAt = -1;
    this.trail.clear();
  }

  /** Where it is now, to come back to (practice from a gate). */
  mark(): GhostMark {
    const at = createState(this.world);
    copyState(at, this.state);
    return { at, index: this.index, inputs: this.inputs };
  }
  back(m: GhostMark): void {
    if (m.inputs !== this.inputs) return; // (another run is loaded by now)
    copyState(this.state, m.at);
    copyState(this.prev, m.at);
    this.index = m.index;
    this.finishedAt = -1;
  }

  /** One simulation tick, in step with yours (call only on ticks where you are racing). */
  tick(): void {
    if (!this.loaded) return;
    copyState(this.prev, this.state);
    if (this.state.finished) return;
    step(this.state, this.index < this.inputs.length ? this.inputs[this.index] : 0, this.world);
    this.index++;
    if ((this.prev.falling > 0 && this.state.falling === 0) || this.state.respawns > this.prev.respawns) copyState(this.prev, this.state); // respawn: no blend
    const s = this.state;
    this.trail.update({
      x: s.x, z: s.z, heading: s.heading, carve: 0, slide: 0,
      grounded: this.visible && s.started && !s.airborne && s.tumble === 0 && s.falling === 0,
    });
  }

  /**
   * Draw at fraction `a` between the last two ticks. Fades out when it's right on top of you
   * (dx, dz: your position) and after it crosses the finish line. Not drawn while it waits at the
   * start (it would stand inside you, its hat showing through yours) or when `show` is false.
   */
  render(a: number, now: number, youX: number, youZ: number, show = true): void {
    if (!this.loaded) return;
    const p = this.prev;
    const s = this.state;
    if (s.finished && this.finishedAt < 0) this.finishedAt = now;
    const x = p.x + (s.x - p.x) * a;
    const z = p.z + (s.z - p.z) * a;
    const y = p.y + (s.y - p.y) * a;
    let dh = s.heading - p.heading;
    if (dh > Math.PI) dh -= 2 * Math.PI;
    if (dh < -Math.PI) dh += 2 * Math.PI;
    this.view.update(x, y, z, this.world.height(x, z), p.heading + dh * a, p.steer + (s.steer - p.steer) * a,
      speedOf(s), s.tuck, s.carve, s.airborne, crashOf(s, a), false);
    const near = Math.hypot(x - youX, z - youZ);
    const closeFade = Math.min(1, Math.max(0, (near - GHOST.fadeNear) / (GHOST.fadeFar - GHOST.fadeNear)));
    const finishFade = this.finishedAt < 0 ? 1 : Math.max(0, 1 - (now - this.finishedAt) / 1000 / GHOST.finishFade);
    const opacity = GHOST.opacity * (GHOST.closeOpacity + (1 - GHOST.closeOpacity) * closeFade) * finishFade;
    const on = show && this.visible && !this.hidden;
    this.view.setOpacity(on && this.index > 0 ? opacity : 0);
    // The tag goes away completely up close, where it would be in your way.
    Object.assign(this.shown, { x, y, z, opacity: on && this.index > 0 ? closeFade * finishFade : 0 });
    this.trail.commit();
    this.trail.setVisible(on);
  }

  /**
   * Gap to the ghost in seconds (negative = you're ahead): your race time now minus the ghost's
   * race time when it had got as far down the course as you. Null when there's nothing to compare.
   */
  gap(you: SkierState, youProgress: number): number | null {
    const n = this.progress.length;
    if (n === 0 || !you.started || you.finished) return null;
    if (youProgress <= this.progress[0]) return null;
    // First tick where the ghost had got at least as far.
    let lo = 0;
    let hi = n - 1;
    if (this.progress[hi] < youProgress) return null; // past where the ghost ever got
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.progress[mid] >= youProgress) hi = mid;
      else lo = mid + 1;
    }
    // Interpolate within that tick for a smooth readout.
    let t = this.times[lo];
    if (lo > 0) {
      const p0 = this.progress[lo - 1];
      const p1 = this.progress[lo];
      if (p1 > p0) t = this.times[lo - 1] + ((youProgress - p0) / (p1 - p0)) * DT;
    }
    return raceTime(you) - t;
  }
}
