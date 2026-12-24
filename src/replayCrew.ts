// Comparing replays: other skiers' runs on the slope with the one being watched, everyone setting off
// together. Each run is replayed once and kept tick by tick (src/replay/runs.ts), so scrubbing is free.
// The watched run itself is drawn by the game (main.ts); this draws the others, a line in its own colour
// behind each, their names, and works out who's ahead by how much.
import * as THREE from 'three';
import { COMPARE, CRASH, CRASH_LOOK, OVERVIEW, SIM } from './config.ts';
import { cleanLoadout, defaultLoadout, type Paint } from './cosmetics.ts';
import { NameTag } from './nametag.ts';
import { OverviewTrail } from './render/overview.ts';
import { SkierView, type Crash } from './render/skierView.ts';
import { FLAG, PROGRESS_EVERY, replayRun, type OverlayRun } from './replay/runs.ts';
import type { World } from './sim/world.ts';

/** A run to watch: inputs run-length encoded, as the leaderboard sends them. */
export interface CrewRun { name: string; title: string | null; supporter?: boolean; time: number; rank?: number; inputs: number[]; loadout: unknown }
/** Where someone stands at a moment. gap: seconds behind whoever leads (null: not known); done: home, with this time. */
export interface Place { i: number; name: string; colour: string; gap: number; done: number | null }

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
/** A line all in one colour. (Three.js takes a line's colours as linear light: converted, or they come out pale.) */
export const plainPaint = (colour: number): Paint => (_d, out) => {
  out[0] = (((colour >> 16) & 255) / 255) ** 2.2;
  out[1] = (((colour >> 8) & 255) / 255) ** 2.2;
  out[2] = ((colour & 255) / 255) ** 2.2;
};

interface Lane { run: OverlayRun; view: SkierView | null; near: OverviewTrail; far: OverviewTrail; tag: NameTag | null; colour: number }

export class Crew {
  private lanes: Lane[] = []; // the watched run first
  private readonly worn = new Map<string, number>(); // whose colour is which, so it stays theirs when you watch someone else
  private readonly skied = new WeakMap<number[], { name: string; any: boolean; run: OverlayRun }>(); // runs replayed already, by their inputs: adding one doesn't ski the others again
  private readonly spare: SkierView[] = [];
  private readonly scene: THREE.Scene;
  private readonly world: World;
  private readonly tags: HTMLElement;

  /** tags: the element the name tags go in. */
  constructor(scene: THREE.Scene, world: World, tags: HTMLElement) {
    this.scene = scene;
    this.world = world;
    this.tags = tags;
  }

  /** More than one skier? */
  get on(): boolean {
    return this.lanes.length > 1;
  }
  get runs(): OverlayRun[] {
    return this.lanes.map((l) => l.run);
  }
  colour(i: number): number {
    return this.lanes[i]?.colour ?? COMPARE.colours[0];
  }
  /** Ticks until the last of them is home. */
  get length(): number {
    return Math.max(0, ...this.lanes.map((l) => l.run.finishTick));
  }

  /** The runs on the slope, the watched one first. Returns the names of runs that no longer play back. */
  set(runs: CrewRun[]): string[] {
    this.clear();
    const lost: string[] = [];
    if (runs.length < 2) this.worn.clear();
    for (const n of [...this.worn.keys()]) if (!runs.some((r) => r.name === n)) this.worn.delete(n);
    runs.forEach((r, i) => {
      const run = this.replay(r, i === 0); // the one you watch may be a run that didn't count
      if (!run) return void lost.push(r.name);
      const n = this.lanes.length, used = [...this.worn.values()];
      const colour = this.worn.get(r.name) ?? COMPARE.colours.find((c) => !used.includes(c)) ?? COMPARE.colours[0], paint = plainPaint(colour);
      this.worn.set(r.name, colour);
      const line = (width: number) => {
        const t = new OverviewTrail(this.scene, this.world, { width, order: 2 + n * 0.1 });
        if (runs.length > 1) t.build(run.frames, paint);
        return t;
      };
      let view: SkierView | null = null, tag: NameTag | null = null;
      if (i > 0) {
        view = this.spare.pop() ?? new SkierView(this.scene, { height: (x, z) => this.world.height(x, z) });
        view.wear(cleanLoadout(r.loadout) ?? defaultLoadout());
        const el = document.createElement('div');
        el.className = 'nametag';
        el.hidden = true;
        this.tags.append(el);
        tag = new NameTag(el);
        tag.set(r.name, r.title, r.supporter);
      }
      this.lanes.push({ run, view, near: line(COMPARE.line), far: line(OVERVIEW.trailWidth), tag, colour });
    });
    return lost;
  }

  private replay(r: CrewRun, any: boolean): OverlayRun | null {
    const had = this.skied.get(r.inputs);
    if (had && had.name === r.name && (any || !had.any)) return had.run;
    const run = replayRun(this.world, r, any);
    if (run) this.skied.set(r.inputs, { name: r.name, any, run });
    return run;
  }

  clear(): void {
    for (const l of this.lanes) {
      l.near.dispose();
      l.far.dispose();
      if (l.view) {
        l.view.update(0, -9999, 0, -9999, 0, 0, 0, false, false, true, null, true); // out of sight, shadow too
        this.spare.push(l.view);
      }
    }
    this.lanes = [];
    this.tags.replaceChildren();
  }

  /** Where a run is at a tick (fractions blend the two ticks around it). */
  private at(r: OverlayRun, tick: number) {
    const f = r.frames, i = Math.min(f.length - 1, Math.max(0, Math.floor(tick))), j = Math.min(f.length - 1, i + 1);
    const k = Math.hypot(f.x[j] - f.x[i], f.z[j] - f.z[i]) > OVERVIEW.breakDistance ? 0 : tick - Math.floor(tick); // (put back: no blend)
    const mix = (a: Float32Array) => a[i] + (a[j] - a[i]) * k;
    let dh = f.heading[j] - f.heading[i];
    if (dh > Math.PI) dh -= 2 * Math.PI;
    if (dh < -Math.PI) dh += 2 * Math.PI;
    return { x: mix(f.x), y: mix(f.y), z: mix(f.z), heading: f.heading[i] + dh * k, steer: mix(f.steer), speed: mix(f.speed), flags: f.flags[i] };
  }
  private crash(r: OverlayRun, tick: number, flags: number): Crash | null {
    if (flags & FLAG.FALLING) return null;
    const m = r.mishaps.filter((x) => !x.fall && x.tick <= tick).pop();
    if (!m) return null;
    const t = (tick - m.tick) / SIM.tickRate, upT = (t - CRASH.tumbleTime) / CRASH_LOOK.upTime;
    return upT >= 1 ? null : { t, up: !(flags & FLAG.DOWN), upT: Math.max(0, upT), heading: m.heading, dx: m.dx, dz: m.dz };
  }

  /** Everyone at a tick. wide: the mountain view (bolder lines). Before the frame is drawn. */
  draw(tick: number, wide: boolean): void {
    if (!this.on) return;
    for (const { run, view, near, far } of this.lanes) {
      near.visible = !wide;
      far.visible = wide;
      (wide ? far : near).showTo(tick + 1);
      if (!view) continue;
      const p = this.at(run, tick);
      view.update(p.x, p.y, p.z, this.world.height(p.x, p.z), p.heading, p.steer, p.speed,
        !!(p.flags & FLAG.TUCK), !!(p.flags & FLAG.CARVE), !!(p.flags & FLAG.AIR), this.crash(run, tick, p.flags), false);
    }
  }
  /** The names over them. After the camera has moved. Names of skiers side by side are stacked. */
  names(tick: number, camera: THREE.PerspectiveCamera, lift = 0): void {
    if (!this.on) return;
    const spots = this.lanes.map((l) => this.at(l.run, tick)), most = Math.min(COMPARE.stackMost, Math.floor(window.innerHeight / COMPARE.stackRoom));
    this.lanes.forEach((l, i) => {
      const p = spots[i], under = spots.slice(0, i).filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < COMPARE.stackNear).length;
      if (under >= most) l.tag?.hide();
      else l.tag?.place(camera, p.x, p.y, p.z, 1, lift + under * COMPARE.stackPx);
    });
  }
  /** How far the others are from the watched skier, the farthest (m). */
  spread(tick: number): number {
    if (!this.on) return 0;
    const me = this.at(this.lanes[0].run, tick);
    return Math.max(...this.lanes.slice(1).map((l) => {
      const p = this.at(l.run, tick);
      return Math.hypot(p.x - me.x, p.z - me.z);
    }));
  }

  /** Metres down the course at a tick. */
  private far(r: OverlayRun, tick: number): number {
    const p = r.progress, i = Math.min(p.length - 1, Math.max(0, tick) / PROGRESS_EVERY), a = Math.floor(i), b = Math.min(p.length - 1, a + 1);
    return p[a] + (p[b] - p[a]) * (i - a);
  }
  /** The tick a run first got this far down the course. */
  private when(r: OverlayRun, metres: number): number {
    const p = r.progress;
    let lo = 0, hi = p.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (p[mid] >= metres) hi = mid;
      else lo = mid + 1;
    }
    const k = lo > 0 && p[lo] > p[lo - 1] ? (metres - p[lo - 1]) / (p[lo] - p[lo - 1]) - 1 : 0;
    return Math.max(0, (lo + Math.min(0, k)) * PROGRESS_EVERY);
  }
  /** Who's where at a tick, the leader first. */
  standings(tick: number): Place[] {
    const all = this.lanes.map(({ run }, i) => ({ i, run, done: tick >= run.finishTick, far: this.far(run, tick) }));
    all.sort((a, b) => (a.done && b.done ? a.run.time - b.run.time : a.done !== b.done ? (a.done ? -1 : 1) : b.far - a.far) || a.i - b.i);
    const lead = all[0];
    return all.map(({ i, run, done, far }) => ({
      i, name: run.name, colour: css(this.colour(i)), done: done ? run.time : null,
      // Both home: their times. Else: how long ago the leader was where they are now.
      gap: run === lead.run ? 0 : done ? run.time - lead.run.time : Math.max(0, (tick - this.when(lead.run, far)) / SIM.tickRate),
    }));
  }
}
