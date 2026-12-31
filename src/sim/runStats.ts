// Live run stats for the achievement titles: shortcuts taken, longest jump, total airtime, top speed,
// crashes, falls, whether you ever braked, a crash in the first seconds, and metres skied on ice and
// in powder. RunTracker watches the sim state tick by tick (the
// game uses it during a run so titles can unlock mid-run); measureRun replays inputs through it.
// No Three.js here, so it also runs in Node.
import { cos, sin } from './math.ts';
import type { World } from './world.ts';
import { createState, DT, INPUT, speedOf, step, type SkierState } from './skier.ts';

export interface RunStats {
  finished: boolean; // crossed the finish with every gate (not a voided run)
  shortcuts: number; // bitmask: bit i = took shortcut i
  longestAir: number; // seconds, the longest single jump
  totalAir: number; // seconds in the air over the whole run
  topSpeed: number; // m/s
  crashes: number;
  falls: number;
  respawns: number;
  braked: boolean; // held carve/brake at any point after the start
  earlyCrash: boolean; // crashed within EARLY_CRASH ticks of the start (Snow Angel)
  iceDist: number; // metres skied on ice (on the snow, in control)
  powderDist: number; // metres skied in powder
  backwards: boolean; // finished, skiing backwards all the way from the first gate (Wrong Way)
}

/** Ticks after the first gate you may ski forwards and still have gone backwards the whole way (a wobble). */
const FORWARD_SLACK = 15;

/** A crash this soon after the start counts as early (3 s at 60 Hz). */
export const EARLY_CRASH = 180;

export class RunTracker {
  stats: RunStats = RunTracker.empty();
  static empty(): RunStats {
    return { finished: false, shortcuts: 0, longestAir: 0, totalAir: 0, topSpeed: 0, crashes: 0, falls: 0, respawns: 0, braked: false, earlyCrash: false, iceDist: 0, powderDist: 0, backwards: false };
  }
  private forward = 0; // ticks skied forwards since the first gate
  reset(): void {
    this.stats = RunTracker.empty();
    this.forward = 0;
  }
  /** Call once per tick, after step(), with the input that tick used. world: to measure snow (the run
   * checker passes it; the game's own live tracker doesn't need those). */
  observe(s: SkierState, input: number, world?: World): void {
    const r = this.stats;
    r.respawns = s.respawns;
    if (s.hold > 0) return; // watching the way to the gate again: none of it counts twice
    if (input & INPUT.CARVE && s.started) r.braked = true;
    if (s.airborne) {
      r.totalAir += DT;
      r.longestAir = Math.max(r.longestAir, s.airTicks * DT);
    }
    if (s.tumble === 0 && s.falling === 0) {
      r.topSpeed = Math.max(r.topSpeed, speedOf(s));
      if (world && !s.airborne && s.started) {
        const kind = world.snowAt(s.x, s.z);
        if (kind === 'ice') r.iceDist += speedOf(s) * DT;
        else if (kind === 'powder') r.powderDist += speedOf(s) * DT;
      }
    }
    // The start faces downhill, so turning round is free until the first gate.
    if (s.nextGate > 0 && !s.finished && speedOf(s) > 1 && s.vx * sin(s.heading) + s.vz * cos(s.heading) > 0) this.forward++;
    if (s.crashes > r.crashes && s.crashTick >= 0 && s.crashTick < EARLY_CRASH) r.earlyCrash = true;
    r.shortcuts = s.shortcutsTaken;
    r.crashes = s.crashes;
    r.falls = s.falls;
    if (s.finished && !r.finished) r.backwards = !s.voided && this.forward <= FORWARD_SLACK;
    r.finished = s.finished && !s.voided;
  }
}

export function measureRun(world: World, inputs: ArrayLike<number>): RunStats {
  const s = createState(world);
  const t = new RunTracker();
  for (let i = 0; i < inputs.length && !s.finished; i++) {
    step(s, inputs[i], world);
    t.observe(s, inputs[i], world);
  }
  return t.stats;
}
