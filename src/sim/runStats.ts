// Live run stats for the achievement titles: shortcuts taken, longest jump, total airtime, top speed,
// crashes, falls, and whether you ever braked. RunTracker watches the sim state tick by tick (the
// game uses it during a run so titles can unlock mid-run); measureRun replays inputs through it.
// No Three.js here, so it also runs in Node.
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
}

export class RunTracker {
  stats: RunStats = RunTracker.empty();
  static empty(): RunStats {
    return { finished: false, shortcuts: 0, longestAir: 0, totalAir: 0, topSpeed: 0, crashes: 0, falls: 0, respawns: 0, braked: false };
  }
  reset(): void {
    this.stats = RunTracker.empty();
  }
  /** Call once per tick, after step(), with the input that tick used. */
  observe(s: SkierState, input: number): void {
    const r = this.stats;
    if (input & INPUT.CARVE && s.started) r.braked = true;
    if (s.airborne) {
      r.totalAir += DT;
      r.longestAir = Math.max(r.longestAir, s.airTicks * DT);
    }
    if (s.tumble === 0 && s.falling === 0) r.topSpeed = Math.max(r.topSpeed, speedOf(s));
    r.shortcuts = s.shortcutsTaken;
    r.crashes = s.crashes;
    r.falls = s.falls;
    r.respawns = s.respawns;
    r.finished = s.finished && !s.voided;
  }
}

export function measureRun(world: World, inputs: ArrayLike<number>): RunStats {
  const s = createState(world);
  const t = new RunTracker();
  for (let i = 0; i < inputs.length && !s.finished; i++) {
    step(s, inputs[i], world);
    t.observe(s, inputs[i]);
  }
  return t.stats;
}
