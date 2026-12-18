// The runs of one day for the overlay video: fetched from the leaderboard, replayed once through
// the simulation, and kept as plain per-tick arrays so any moment of the video can be drawn directly.
import { OVERLAY, SIM } from '../config.ts';
import { cleanLoadout, defaultLoadout, ghostTrailPaint, type Loadout, type Paint } from '../cosmetics.ts';
import { fetchBoard, watchRun } from '../net/online.ts';
import { newRunPath, type RunPath } from '../render/overview.ts';
import { decodeRLE } from '../sim/replay.ts';
import { createState, raceTime, speedOf, step } from '../sim/skier.ts';
import { newHit, type World } from '../sim/world.ts';

export const FLAG = { TUCK: 1, CARVE: 2, AIR: 4, DOWN: 8, FALLING: 16 } as const;

/** A run at every tick, carried on past the finish line while the skier pulls up. */
export interface Frames extends RunPath {
  y: Float32Array;
  heading: Float32Array;
  steer: Float32Array;
  speed: Float32Array;
  flags: Uint8Array;
}
/** A crash, or a fall off a cliff. */
export interface Mishap { tick: number; x: number; z: number; heading: number; dx: number; dz: number; fall: boolean }
export interface OverlayRun {
  name: string;
  title: string | null; // title id
  time: number;
  loadout: Loadout;
  paint: Paint;
  colour: [number, number, number];
  finishTick: number;
  frames: Frames;
  mishaps: Mishap[];
  topSpeed: number; // m/s
  longestAir: number; // seconds, the longest jump
  progress: Float32Array; // metres down the course, every PROGRESS_EVERY ticks
  shortcuts: { i: number; tick: number }[]; // shortcuts taken (index in the track's list) and when (crossing its decide line)
}
export interface RawRun { name: string; time: number; inputs: number[]; loadout: unknown; title?: string | null }
export const PROGRESS_EVERY = 5;

/** A colour from the name, so a skier with the plain trail looks the same every day. */
function nameColour(name: string): number {
  let h = 7;
  for (const c of name) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  return OVERLAY.palette[h % OVERLAY.palette.length];
}

/** Replay a run and keep every tick. Null if it no longer gives the time on the leaderboard. */
export function replayRun(world: World, raw: RawRun): OverlayRun | null {
  const inputs = decodeRLE(raw.inputs);
  const past = Math.round((OVERLAY.after + OVERLAY.winnerCard + OVERLAY.endCard + 1) * SIM.tickRate);
  const max = inputs.length + past + 1;
  const frames: Frames = {
    ...newRunPath(max),
    y: new Float32Array(max), heading: new Float32Array(max), steer: new Float32Array(max),
    speed: new Float32Array(max), flags: new Uint8Array(max),
  };
  const mishaps: Mishap[] = [];
  const progress: number[] = [];
  const hit = newHit();
  const s = createState(world);
  const shortcuts: { i: number; tick: number }[] = [];
  let finishTick = -1, far = 0, topSpeed = 0, air = 0;
  for (let i = 0; i < max; i++) {
    frames.x[i] = s.x;
    frames.y[i] = s.y;
    frames.z[i] = s.z;
    frames.heading[i] = s.heading;
    frames.steer[i] = s.steer;
    frames.speed[i] = speedOf(s);
    frames.air[i] = s.airborne || s.falling > 0 ? 1 : 0;
    frames.flags[i] = (s.tuck ? FLAG.TUCK : 0) | (s.carve ? FLAG.CARVE : 0) | (s.airborne ? FLAG.AIR : 0)
      | (s.tumble > 0 ? FLAG.DOWN : 0) | (s.falling > 0 ? FLAG.FALLING : 0);
    if (i % PROGRESS_EVERY === 0) progress.push((far = Math.max(far, world.nearRoute(s.x, s.z, hit).s)));
    frames.length = i + 1;
    if (s.finished && finishTick < 0) finishTick = i;
    if (finishTick < 0) {
      if (s.tumble === 0 && s.falling === 0) topSpeed = Math.max(topSpeed, speedOf(s)); // as in runStats.ts
      if (s.airborne) air = Math.max(air, s.airTicks);
    }
    if (finishTick < 0 ? i >= inputs.length : i >= finishTick + past) break;
    const { crashes, falling, x, z, shortcutsTaken } = s;
    step(s, inputs[i] ?? 0, world);
    for (let k = 0; k < 16; k++) if (s.shortcutsTaken & ~shortcutsTaken & (1 << k)) shortcuts.push({ i: k, tick: i + 1 });
    if (s.crashes > crashes) mishaps.push({ tick: i + 1, x, z, heading: s.crashHeading, dx: s.crashX, dz: s.crashZ, fall: false });
    else if (falling === 0 && s.falling > 0) mishaps.push({ tick: i + 1, x, z, heading: s.heading, dx: 0, dz: 1, fall: true });
  }
  // Not ===: the server rounds the time to 15 digits (see checkInputs in main.ts).
  if (finishTick < 0 || s.voided || Math.abs(raceTime(s) - raw.time) > 1e-6) return null;
  const loadout = cleanLoadout(raw.loadout) ?? defaultLoadout();
  const screen = ghostTrailPaint(loadout.trail) ?? ghostTrailPaint({ item: 'tint', colour: nameColour(raw.name) })!;
  const colour: [number, number, number] = [0, 0, 0];
  screen(0, colour);
  // Three.js takes the ribbon's colours as linear light: converted, or they come out pale.
  const paint: Paint = (d, out) => {
    screen(d, out);
    for (let i = 0; i < 3; i++) out[i] = out[i] ** 2.2;
  };
  return {
    name: raw.name, title: raw.title ?? null, time: raw.time, loadout, paint, colour, finishTick, frames, mishaps,
    topSpeed, longestAir: air / SIM.tickRate, progress: Float32Array.from(progress), shortcuts,
  };
}

/** The day's leaderboard with everyone's inputs, fastest first. Null = couldn't ask.
 * failed: names whose run couldn't be fetched. */
export async function fetchRuns(world: World, onProgress: (done: number, of: number) => void): Promise<{ runs: RawRun[]; failed: string[] } | null> {
  const t = world.track;
  const key = `${t.seed}.${t.reroll}.${t.generatorVersion}`; // as in leaderboard.ts
  const board = await fetchBoard(t.date, key);
  if (!board) return null;
  const rows = board.rows.slice(0, OVERLAY.maxRuns);
  const out: (RawRun | null)[] = rows.map(() => null);
  let next = 0, done = 0;
  const worker = async () => {
    while (next < rows.length) {
      const i = next++;
      const r = (await watchRun(t.date, key, rows[i].name))?.run;
      if (r) out[i] = { name: r.name, time: r.time, inputs: r.inputs, loadout: r.loadout, title: r.title };
      onProgress(++done, rows.length);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return { runs: out.filter((r) => r !== null), failed: rows.filter((_, i) => !out[i]).map((r) => r.name) };
}

/** A [few, many] setting for this many runs. */
export function forCrowd([few, many]: [number, number], count: number): number {
  const k = Math.min(1, Math.max(0, Math.log(Math.max(1, count) / 3) / Math.log(OVERLAY.manyRuns / 3)));
  return few + (many - few) * k;
}
