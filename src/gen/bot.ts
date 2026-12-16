// A planning bot that skis a racing line through every gate. The generator uses it to
// validate tracks (finishable, every gate reachable, time in range). It plans the line and a
// speed profile up front, then only produces inputs; the sim does the rest, so its runs
// replay exactly like a player's. Uses only + − × ÷ and sqrt (deterministic everywhere).
import type { Line, Track } from '../track/types.ts';
import { SKI } from '../config.ts';
import { GEN } from './genConfig.ts';
import { cos, sin, smoothstep } from '../sim/math.ts';
import { INPUT, createState, raceTime, speedOf, step, type SkierState } from '../sim/skier.ts';
import { crossLine, zoneProfile, type World } from '../sim/world.ts';

/** Planner settings (generator-only: they change validation, never the game). */
const PLAN = {
  gateMargin: 2.2, // keep the line this far inside each gate pole
  pisteMargin: 5, // keep the line this far inside the groomed corridor
  shortcutMargin: 1.5, // and this far inside a shortcut's corridor
  jumpMargin: 2, // inside a kicker's width, so the bot takes every jump
  tautIters: 1500, // string-pulling passes (shortest line through the windows)
  smoothIters: 600, // curvature-smoothing passes (rounds the corners)
  curvSpan: 3, // samples either side used to measure curvature
  gripShare: 0.8, // use at most this share of the skis' grip in a bend
  brakeDecel: 5, // m/s² the bot assumes it can brake by (carve + steer) when planning
  lookTime: 0.18, // seconds of look-ahead for steering (plus lookMin metres)
  lookMin: 3,
  tuckMargin: 1.15, // tuck only when the planned speed ahead is this much above our speed
};

/** A planned racing line: points and max speed, roughly every route step. */
export interface PlannedLine {
  x: number[];
  z: number[];
  vmax: number[];
}

/**
 * Plan the line. The reference path is the route (or, with `shortcut`, the route with that
 * shortcut spliced in). Each sample has an allowed across-offset window (corridor, narrowed at
 * gates and kickers). Pull a taut string through the windows (shortest line), then smooth it to
 * minimise curvature (a racing line). Speeds come from curvature, turning and grip limits, with
 * a backward pass so the bot brakes before bends, not in them.
 */
export function planLine(track: Track, shortcut = -1): PlannedLine {
  const route = track.route;
  const step = route.step;
  const zones = zoneProfile(track);
  const sc = shortcut >= 0 ? track.shortcuts[shortcut] : null;
  // Reference samples: position, across vector, corridor half-width.
  const px: number[] = [];
  const pz: number[] = [];
  const half: number[] = [];
  const bank: number[] = []; // banked-corner weight per reference sample (grip and turn bonus)
  const berms = (track.features ?? []).filter((f) => f.kind === 'berm');
  const bankAt = (s: number) => {
    let w = 0;
    for (const f of berms) w += smoothstep(f.s0 - 14, f.s0 + 7, s) * (1 - smoothstep(f.s1 - 7, f.s1 + 14, s)) * Math.min(1, f.kind === 'berm' ? f.tilt / 0.25 : 0);
    return Math.min(1, w);
  };
  const routeIndex = new Map<number, number>(); // route sample → reference sample
  const i0 = Math.max(0, Math.round((track.startS - 2) / step));
  const iEnd = route.x.length - 1;
  const pushRoute = (from: number, to: number) => {
    for (let i = from; i <= to; i++) {
      routeIndex.set(i, px.length);
      px.push(route.x[i]);
      pz.push(route.z[i]);
      const hw = zones.halfWidth(i * step);
      half.push(hw - Math.min(PLAN.pisteMargin, hw * 0.45)); // narrow zones: smaller margin
      bank.push(bankAt(i * step));
    }
  };
  if (!sc) pushRoute(i0, iEnd);
  else {
    pushRoute(i0, Math.round(sc.s0 / step));
    const w = (sc.kind === 'trees' ? GEN.shortcuts.treeRunClear : sc.halfWidth) - PLAN.shortcutMargin;
    for (let i = 1; i < sc.path.x.length - 1; i++) {
      px.push(sc.path.x[i]);
      pz.push(sc.path.z[i]);
      half.push(w);
      bank.push(0);
    }
    pushRoute(Math.round(sc.s1 / step), iEnd);
  }
  const n = px.length;
  const nx: number[] = new Array(n);
  const nz: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    const dx = px[b] - px[a];
    const dz = pz[b] - pz[a];
    const len = Math.sqrt(dx * dx + dz * dz) || 1;
    nx[i] = dz / len; // across vector (dz, -dx)
    nz[i] = -dx / len;
  }
  const lo: number[] = half.map((h) => -h);
  const hi: number[] = half.slice();
  const narrow = (i: number, a: number, b: number) => {
    if (i < 0 || i >= n) return;
    const nl = Math.max(lo[i], a);
    const nh = Math.min(hi[i], b);
    if (nl <= nh) {
      lo[i] = nl;
      hi[i] = nh;
    } else {
      // Window and constraint don't overlap: take the constraint's nearest point.
      const m = Math.max(a, Math.min(b, (lo[i] + hi[i]) / 2));
      lo[i] = hi[i] = m;
    }
  };
  for (const g of track.gates) {
    if (sc && g.shortcut === shortcut) continue; // skipped by taking the shortcut
    const ri = routeIndex.get(Math.round(g.s / step));
    if (ri === undefined) continue;
    const e = (g.x - px[ri]) * nx[ri] + (g.z - pz[ri]) * nz[ri];
    const room = Math.max(0.2, g.width / 2 - PLAN.gateMargin);
    narrow(ri, e - room, e + room);
  }
  for (const j of track.jumps) {
    if (j.kind !== 'kicker' && j.kind !== 'gap') continue;
    // The reference sample at the lip (kickers sit on the route).
    let best = -1;
    let bestD = 9;
    for (let i = 0; i < n; i++) {
      const d = (px[i] - j.x) ** 2 + (pz[i] - j.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best < 0) continue;
    const room = j.width / 2 - PLAN.jumpMargin;
    const e = (j.x - px[best]) * nx[best] + (j.z - pz[best]) * nz[best];
    for (let i = best - Math.ceil(j.length / step); i <= best; i++) narrow(i, e - room, e + room);
  }
  lo[0] = hi[0] = 0; // start on the route centre

  const e: number[] = new Array(n);
  for (let i = 0; i < n; i++) e[i] = (lo[i] + hi[i]) / 2;
  const clampAt = (i: number, v: number) => (v < lo[i] ? lo[i] : v > hi[i] ? hi[i] : v);
  for (let it = 0; it < PLAN.tautIters; it++) {
    for (let i = 1; i < n - 1; i++) e[i] = clampAt(i, (e[i - 1] + e[i + 1]) / 2);
    e[n - 1] = clampAt(n - 1, e[n - 2]);
  }
  for (let it = 0; it < PLAN.smoothIters; it++) {
    for (let i = 2; i < n - 2; i++) e[i] = clampAt(i, (-e[i - 2] + 4 * e[i - 1] + 4 * e[i + 1] - e[i + 2]) / 6);
  }
  const x: number[] = new Array(n);
  const z: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = px[i] + nx[i] * e[i];
    z[i] = pz[i] + nz[i] * e[i];
  }

  // Max speed from curvature (three points: 2 × |cross| ÷ product of the side lengths): the
  // turning radius (radiusMin + radiusGrowth v²) and grip (v² / r ≤ gripShare × gripAccel)
  // must both fit.
  const vmax: number[] = new Array(n);
  const k = PLAN.curvSpan;
  for (let i = 0; i < n; i++) {
    const a = i - k;
    const b = i + k;
    if (a < 0 || b >= n) {
      vmax[i] = 99;
      continue;
    }
    const abx = x[i] - x[a];
    const abz = z[i] - z[a];
    const acx = x[b] - x[a];
    const acz = z[b] - z[a];
    const bcx = x[b] - x[i];
    const bcz = z[b] - z[i];
    const cr = Math.abs(abx * acz - abz * acx);
    const prod = Math.sqrt((abx * abx + abz * abz) * (acx * acx + acz * acz) * (bcx * bcx + bcz * bcz));
    const curv = prod > 1e-9 ? (2 * cr) / prod : 0;
    if (curv < 1e-4) {
      vmax[i] = 99;
      continue;
    }
    const r = 1 / curv;
    // On a banked corner the turn tightens and the grip grows (sim/skier.ts groundStep).
    const turnMul = 1 + (SKI.bermTurnMul - 1) * bank[i];
    const gripMul = 1 + (SKI.bermGripMul - 1) * bank[i];
    const byRadius = Math.sqrt(Math.max(0, r * turnMul - SKI.radiusMin) / SKI.radiusGrowth);
    const byGrip = Math.sqrt(SKI.gripAccel * gripMul * PLAN.gripShare * r);
    vmax[i] = Math.min(byRadius, byGrip);
  }
  // Backward pass: be slow enough to brake down to every later limit.
  for (let i = n - 2; i >= 0; i--) {
    const ds = Math.sqrt((x[i + 1] - x[i]) ** 2 + (z[i + 1] - z[i]) ** 2);
    vmax[i] = Math.min(vmax[i], Math.sqrt(vmax[i + 1] * vmax[i + 1] + 2 * PLAN.brakeDecel * ds));
  }
  return { x, z, vmax };
}

export class Bot {
  private readonly line: PlannedLine;
  private readonly caution: number;
  private at = 0; // progress along the line (sample index)

  /** caution < 1 plans every speed lower (slower but safer). */
  constructor(track: Track, shortcut = -1, caution = 1) {
    this.line = planLine(track, shortcut);
    this.caution = caution;
  }

  input(s: SkierState): number {
    const L = this.line;
    const n = L.x.length;
    const speed = speedOf(s);
    // Progress: the nearest sample a little around where we were (never far backwards).
    let best = this.at;
    let bestD = Infinity;
    for (let i = Math.max(0, this.at - 2); i < Math.min(n, this.at + 25); i++) {
      const d = (L.x[i] - s.x) ** 2 + (L.z[i] - s.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    this.at = best;
    const at = best;
    const stepLen = n > 1 ? Math.sqrt((L.x[Math.min(n - 1, at + 1)] - L.x[at]) ** 2 + (L.z[Math.min(n - 1, at + 1)] - L.z[at]) ** 2) || 2 : 2;

    // Steer: aim at a point on the line a little ahead.
    const look = PLAN.lookMin + speed * PLAN.lookTime;
    const ti = Math.min(n - 1, at + Math.max(1, Math.round(look / stepLen)));
    const tx = L.x[ti] - s.x;
    const tz = L.z[ti] - s.z;
    const dist = Math.sqrt(tx * tx + tz * tz) || 1;
    let dx = sin(s.heading);
    let dz = cos(s.heading);
    if (speed > 3) {
      dx = s.vx / speed;
      dz = s.vz / speed;
    }
    const cross = (dx * tz - dz * tx) / dist; // > 0: target is to the right (screen)
    const dot = (dx * tx + dz * tz) / dist;
    let m = 0;
    if (dot < 0) m |= cross > 0 ? INPUT.RIGHT : INPUT.LEFT;
    else if (cross > 0.02) m |= INPUT.RIGHT;
    else if (cross < -0.02) m |= INPUT.LEFT;
    if (s.airborne) return m; // in the air: steer only

    // Speed: follow the planned profile (a short look-ahead covers reaction time).
    let target = 99;
    const reach = Math.min(n - 1, at + Math.max(1, Math.round((speed * 0.25) / stepLen)));
    for (let i = at; i <= reach; i++) target = Math.min(target, L.vmax[i]);
    target *= this.caution;
    if (speed > target * 1.03 || (dot < 0.5 && speed > 12)) m |= INPUT.CARVE;
    else if (dot > 0 && Math.abs(cross) < 0.04) {
      // Tuck only if the line stays fast for a while (tuck widens turns a lot).
      let ahead = 99;
      const far = Math.min(n - 1, at + Math.round((speed * 1.0) / stepLen));
      for (let i = at; i <= far; i++) ahead = Math.min(ahead, L.vmax[i] * this.caution);
      if (ahead > speed * PLAN.tuckMargin) m |= INPUT.TUCK;
    }
    if (!s.started && m === 0) m = INPUT.TUCK;
    return m;
  }
}

export interface BotResult {
  state: SkierState;
  inputs: number[];
  finished: boolean;
  time: number; // seconds incl. penalties (or the time it gave up)
  gateA: number[]; // where along each gate's line (across offset from its centre) the bot first crossed; NaN if never
}

export function runBot(
  world: World, maxSeconds = 120, shortcut = -1, caution = 1, onCrash?: (x: number, z: number) => void,
): BotResult {
  const bot = new Bot(world.track, shortcut, caution);
  const s = createState(world);
  const inputs: number[] = [];
  const maxTicks = Math.round(maxSeconds * 60);
  const gates = world.track.gates;
  const gateA = gates.map(() => NaN);
  const line: Line = { x: 0, z: 0, dx: 0, dz: 1, half: 1e9 };
  const cross = { f: 0, a: 0 };
  while (!s.finished && inputs.length < maxTicks) {
    const m = bot.input(s);
    inputs.push(m);
    const crashes = s.crashes;
    const x = s.x;
    const z = s.z;
    const next = s.nextGate;
    step(s, m, world);
    if (onCrash && s.crashes > crashes) onCrash(x, z);
    for (let k = next; k < s.nextGate; k++) {
      const g = gates[k];
      line.x = g.x;
      line.z = g.z;
      line.dx = g.dx;
      line.dz = g.dz;
      if (Number.isNaN(gateA[k]) && crossLine(line, x, z, s.x, s.z, cross)) gateA[k] = cross.a;
    }
  }
  return { state: s, inputs, finished: s.finished, time: s.finished ? raceTime(s) : maxSeconds, gateA };
}

export const CAUTION_LEVELS = [1, 0.85, 0.7];

/** Run the bot, retrying more carefully until it gets a clean run (no misses, no crashes). */
export function runBotClean(world: World, maxSeconds = 120, shortcut = -1): BotResult & { clean: boolean } {
  let last: BotResult | null = null;
  for (const caution of CAUTION_LEVELS) {
    last = runBot(world, maxSeconds, shortcut, caution);
    if (last.finished && last.state.missed === 0 && last.state.crashes === 0 && last.state.falls === 0) return { ...last, clean: true };
  }
  return { ...last!, clean: false };
}
