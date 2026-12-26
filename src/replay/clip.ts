// The short daily clip (vault: Short Clips): one moment, 10 to 20 seconds, no voice, hardly any words.
// Finds a day's candidates and turns one into a cast and a few shots for the stage. The runs are the
// real ones, but a pile-up is retimed: everyone who hit the tree arrives one after another instead of
// spread over minutes. Pure: no drawing. Numbers in CLIP (config.ts).
import { CLIP, RECAP, SIM } from '../config.ts';
import { newHit, type World } from '../sim/world.ts';
import { analyse, type Hotspot } from './analysis.ts';
import type { Edit, Line, Rig, Shot } from './director.ts';
import { FLAG, PROGRESS_EVERY, type Frames, type OverlayRun } from './runs.ts';

const RATE = SIM.tickRate;
export interface Clip {
  kind: 'race' | 'crash' | 'jump' | 'winner';
  what: string; // for the list in /replay/
  headline: string;
  build(): { cast: OverlayRun[]; edit: Edit };
}

/** The same run, starting `by` ticks into it (negative: it stands still that long first). */
function shifted(r: OverlayRun, by: number): OverlayRun {
  const f = r.frames, move = (a: Float32Array): Float32Array => {
    if (by >= 0) return a.subarray(by);
    const out = new Float32Array(a.length - by).fill(a[0]);
    out.set(a, -by);
    return out;
  };
  const bits = (a: Uint8Array): Uint8Array => {
    if (by >= 0) return a.subarray(by);
    const out = new Uint8Array(a.length - by);
    out.set(a, -by);
    return out;
  };
  const frames: Frames = { x: move(f.x), y: move(f.y), z: move(f.z), heading: move(f.heading), steer: move(f.steer), speed: move(f.speed), flags: bits(f.flags), air: bits(f.air), length: f.length - by };
  return { ...r, frames, finishTick: Math.max(1, r.finishTick - by), mishaps: r.mishaps.filter((m) => m.tick >= by).map((m) => ({ ...m, tick: m.tick - by })) };
}

/** A camera standing still by a spot: of a ring of places around it, the clearest view of the points. */
export function stand(world: World, x: number, z: number, dx: number, dz: number, points: { x: number; y: number; z: number }[], o: { away: number; up: number; fov: number; push: number; angles: readonly number[]; lookUp: number }): Rig {
  const y = world.height(x, z), look: Rig['look'] = [x, y + o.lookUp, z];
  let best: Rig['from'] = [x + dx * o.away, y + o.up, z + dz * o.away], score = -Infinity;
  for (const deg of o.angles) for (const up of [o.up, o.up * 1.7]) {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), ux = dx * c - dz * s, uz = dz * c + dx * s; // 0: down the course, looking back up it
    const cx = x + ux * o.away, cz = z + uz * o.away, cy = Math.max(world.height(cx, cz) + 1.5, y + up);
    let seen = 0;
    for (const p of points) {
      let ok = true;
      for (let k = 1; k < 20 && ok; k++) {
        const t = k / 20, qx = cx + (p.x - cx) * t, qz = cz + (p.z - cz) * t, qy = cy + (p.y - cy) * t;
        if (qy < world.height(qx, qz) + 0.2) ok = false;
        world.forNearbyObstacles(qx, qz, (b) => {
          if (Math.hypot(b.x - x, b.z - z) < 1) return; // the tree itself
          if (Math.hypot(b.x - qx, b.z - qz) < (b.kind === 'tree' ? Math.max(RECAP.canopy, b.r * 2.6) : b.r) + 0.3 && qy < world.height(b.x, b.z) + b.h * 1.2) ok = false;
        });
      }
      if (ok) seen++;
    }
    const sc = seen / Math.max(1, points.length) - Math.abs(deg) * 0.0015 - (up > o.up ? 0.05 : 0);
    if (sc > score) [best, score] = [[cx, cy, cz], sc];
  }
  return { from: best, look, fov: o.fov, push: o.push };
}

function crash(world: World, runs: OverlayRun[], h: Hotspot): Clip {
  const thing = h.kind === 'tree' ? 'tree' : 'rock', n = h.hits.length;
  return {
    kind: 'crash', what: `${n} people hit the same ${thing}`, headline: `${runs.length} people vs. this ${thing}`,
    build() {
      // A few at first, so you see what's going on, then faster and faster.
      const hits = h.hits.slice(0, CLIP.crashMost).map((q, i, all) => ({ ...q, at: CLIP.crashFirst + CLIP.crashSpan * (i / Math.max(1, all.length - 1)) ** CLIP.crashRamp }));
      const span = Math.min(CLIP.crashSpan, hits.length * CLIP.crashGap); // a small pile-up is a shorter clip
      for (const q of hits) q.at = CLIP.crashFirst + ((q.at - CLIP.crashFirst) * span) / CLIP.crashSpan;
      const cast = hits.map((q) => shifted(runs[q.who], q.tick - Math.round(q.at * RATE)));
      const hit = newHit();
      let dx = 0, dz = 0;
      for (const q of hits) { // which way they come at it
        const f = runs[q.who].frames, a = Math.max(0, q.tick - 30);
        dx += f.x[q.tick - 1] - f.x[a];
        dz += f.z[q.tick - 1] - f.z[a];
      }
      if (Math.hypot(dx, dz) < 1) [dx, dz] = (world.nearRoute(h.x, h.z, hit), [hit.dx, hit.dz]);
      const l = Math.hypot(dx, dz), points = hits.flatMap((q) => [10, 40, 70].map((b) => {
        const f = runs[q.who].frames, i = Math.max(0, q.tick - b);
        return { x: f.x[i], y: f.y[i] + 1, z: f.z[i] };
      }));
      const rig = stand(world, h.x, h.z, dx / l, dz / l, points, CLIP.crashCam);
      const shot: Shot = { kind: 'live', cam: 'low', from: 0, rate: 1, length: CLIP.crashFirst + span + CLIP.crashAfter, who: -1, what: this.what, caption: this.headline, line: '', rig, anon: true, hits: hits.map((q) => q.at), count: true };
      return { cast, edit: { style: 'clip', shots: [shot], length: shot.length } };
    },
  };
}

interface Flight { who: number; tick: number; end: number }
/** The longest jumps in the runs on the board (all we keep: unfinished runs can have longer ones, so never say "of the day"), one a person, third to first: the last one in slow motion. */
function jumps(runs: OverlayRun[]): Clip | null {
  const best: Flight[] = [];
  runs.forEach((r, who) => {
    let top: Flight | null = null;
    for (let i = 1, start = -1; i < r.frames.length; i++) { // past the finish too: some fly right over the line
      const up = !!(r.frames.flags[i] & FLAG.AIR);
      if (up && start < 0 && i < r.finishTick) start = i;
      if (up || start < 0) continue;
      const clean = !r.mishaps.some((m) => m.tick >= start && m.tick < i + RATE); // landed it
      if (clean && i - start >= CLIP.jumpMin * RATE && (!top || i - start > top.end - top.tick)) top = { who, tick: start, end: i };
      start = -1;
    }
    if (top) best.push(top);
  });
  best.sort((a, b) => b.end - b.tick - (a.end - a.tick));
  if (!best.length) return null;
  const show = best.slice(0, CLIP.jumpShow).reverse(), star = best[0];
  return {
    kind: 'jump', what: `The longest jumps: ${runs[star.who].name}, ${((star.end - star.tick) / RATE).toFixed(2)} s in the air`, headline: 'Longest jump on the leaderboard',
    build() {
      const shots = show.map((f): Shot => {
        const rate = f === star ? CLIP.jumpRate : 1, from = Math.max(0, f.tick - Math.round(CLIP.jumpBefore * RATE));
        return { kind: 'live', cam: 'chase', from, rate, length: (f.end - from + CLIP.jumpAfter * RATE) / RATE / rate, who: f.who, what: this.what, caption: this.headline, line: '', timer: [f.tick, f.end] };
      });
      return { cast: runs, edit: { style: 'clip', shots, length: shots.reduce((t, s) => t + s.length, 0) } };
    },
  };
}

function winner(runs: OverlayRun[]): Clip {
  const w = runs[0];
  return {
    kind: 'winner', what: `${w.name}'s winning run, the last ${CLIP.winnerTime} s`, headline: `#1 of ${runs.length} people`,
    build() {
      const from = Math.max(0, w.finishTick - Math.round(CLIP.winnerTime * RATE)), length = (w.finishTick - from) / RATE + CLIP.winnerAfter;
      const shot: Shot = { kind: 'live', cam: 'chase', from, rate: 1, length, who: 0, what: this.what, caption: this.headline, line: '', timer: [0, w.finishTick], hits: w.mishaps.filter((m) => !m.fall && m.tick > from && m.tick < w.finishTick).map((m) => (m.tick - from) / RATE) };
      return { cast: runs, edit: { style: 'clip', shots: [shot], length } };
    },
  };
}

/** The tick a run first gets `s` metres down the course (never: Infinity). */
function passed(r: OverlayRun, s: number): number {
  const i = r.progress.findIndex((p) => p >= s);
  if (i <= 0) return i < 0 ? Infinity : 0;
  const a = r.progress[i - 1], b = r.progress[i];
  return (i - 1 + (s - a) / (b - a)) * PROGRESS_EVERY;
}
/** The elimination race: everyone starts together, and each line shuts behind the first so many. Of all
 * the stretches of the board it could take, the one with the closest finish. */
function race(world: World, runs: OverlayRun[]): Clip | null {
  const { raceCast: size, raceSkip, raceKeep: keep } = CLIP, t = world.track, len = t.finishS - t.startS, hit = newHit();
  if (runs.length < raceSkip + size) return null;
  const at = (r: OverlayRun, tick: number) => (world.nearRoute(r.frames.x[tick], r.frames.z[tick], hit), hit);
  const lines = CLIP.raceLines.map((f) => { // where everyone comes through close together, on the snow
    let best = 0, half = 0, cost = Infinity;
    for (let g = f - CLIP.raceShift; g <= f + CLIP.raceShift; g += 0.01) {
      const s = t.startS + g * len, off: number[] = [];
      let air = 0;
      for (const r of runs.slice(raceSkip)) {
        const k = Math.round(passed(r, s));
        if (k >= r.finishTick) continue;
        off.push(Math.abs(at(r, k).e));
        if (r.frames.flags[k] & FLAG.AIR) air++;
      }
      off.sort((a, b) => a - b);
      const w = off[Math.floor(off.length * 0.95)], c = w + (12 * air) / off.length;
      if (c < cost) [best, half, cost] = [s, w, c];
    }
    return { s: best, half: Math.max(9, half + 3) };
  });
  const run = (first: number) => {
    let left = runs.slice(first, first + size).map((r, who) => ({ r, who }));
    const cuts = lines.map((l, k) => {
      const order = left.map((q) => ({ ...q, tick: passed(q.r, l.s) })).sort((a, b) => a.tick - b.tick);
      left = order.slice(0, keep[k]);
      return { ...l, had: order.length, keep: keep[k], past: order.slice(0, keep[k]), out: order.slice(keep[k]).map((q) => q.who), tick: order[keep[k] - 1].tick };
    });
    left.sort((a, b) => a.r.time - b.r.time);
    return { first, cuts, left, gaps: left.slice(1).map((q) => q.r.time - left[0].r.time) };
  };
  let best: ReturnType<typeof run> | null = null, cost = Infinity;
  for (let a = raceSkip; a + size <= runs.length; a += 5) {
    const g = run(a), c = g.gaps[0] + g.gaps[1] * 0.1 + g.gaps[g.gaps.length - 1] * 0.03;
    if (c < cost) [best, cost] = [g, c];
  }
  const { first, cuts, left, gaps } = best!, won = left[0], second = left[1];
  return {
    kind: 'race', what: `Elimination race, places ${first + 1} to ${first + size}: won by ${gaps[0].toFixed(3)} s`, headline: `${size} start. 1 survives.`,
    build() {
      const cast = runs.slice(first, first + size), shots: Shot[] = [], base = { kind: 'live' as const, rate: 1, what: this.what, caption: this.headline, line: '', anon: true };
      const rigAt = (s: number, who: OverlayRun[], tick: number): Rig => { // looking at where they come through, not the middle of the piste
        world.routeAt(s, hit);
        const { dx, dz } = hit, mean = (a: 'x' | 'z') => who.reduce((n, r) => n + r.frames[a][Math.round(Math.min(tick, passed(r, s)))], 0) / who.length, x = mean('x'), z = mean('z');
        return stand(world, x, z, dx, dz, who.flatMap((r) => [0, 25, 50].map((b) => {
          const i = Math.max(0, Math.round(tick) - b);
          return { x: r.frames.x[i], y: r.frames.y[i] + 1, z: r.frames.z[i] };
        })), CLIP.raceCam);
      };
      const edit: Line[] = [];
      cuts.forEach((c, k) => {
        world.routeAt(c.s, hit);
        edit.push({ tick: c.tick, x: hit.x, z: hit.z, dx: hit.dx, dz: hit.dz, half: c.half, out: c.out });
        const { before, rate } = k ? { before: CLIP.raceBefore, rate: CLIP.raceRate } : CLIP.raceOpen, from = c.tick - before * RATE, sec = (tick: number) => (tick - from) / RATE / rate;
        shots.push({ ...base, cam: 'low', who: -1, from, rate, length: (before + CLIP.raceAfter) / rate, rig: rigAt(c.s, c.past.map((q) => q.r), c.tick),
          race: { keep: c.keep, had: c.had, shut: sec(c.tick), past: c.past.map((q) => sec(q.tick)) }, hits: [0, 0.07, 0.15].map((d) => sec(c.tick) + d) });
        const next = cuts[k + 1];
        if (next) { // riding with the one who only just makes the next line
          const who = next.past[next.keep - 1].who;
          shots.push({ ...base, cam: 'chase', who, from: (c.tick + next.tick) / 2 - (CLIP.raceBetween / 2) * RATE, length: CLIP.raceBetween, left: c.keep });
        }
      });
      const rate = CLIP.raceRate, end = won.r.finishTick, slow = 1 * RATE, from = end - slow;
      shots.push({ ...base, cam: 'chase', who: second.who, also: [won.who], from: from - CLIP.raceLast * RATE, length: CLIP.raceLast, left: keep[keep.length - 1] });
      // The finish from past the line, far enough back for both of them, then a photo finish: it stands still.
      const [p, q] = [won.r, second.r].map((r) => ({ x: r.frames.x[end], y: r.frames.y[end], z: r.frames.z[end] })), apart = Math.hypot(p.x - q.x, p.z - q.z);
      world.routeAt(t.finishS, hit);
      const rig = stand(world, (p.x + q.x) / 2, (p.z + q.z) / 2, hit.dx, hit.dz, [p, q].map((o) => ({ ...o, y: o.y + 1 })), { ...CLIP.raceCam, away: Math.max(15, (apart + 5) / 0.55), push: 0, lookUp: 4, angles: [0, 12, -12] });
      const last = { at: slow / RATE / rate, gap: gaps[0], who: won.who, other: second.who };
      shots.push({ ...base, cam: 'low', who: -1, from, rate, length: last.at, rig, last });
      shots.push({ ...base, cam: 'low', who: -1, from: end, rate: 1e-6, length: CLIP.raceWinner, rig, last: { ...last, at: 0 } });
      return { cast, edit: { style: 'clip', shots, lines: edit, length: shots.reduce((n, s) => n + s.length, 0) } };
    },
  };
}

/** The day's candidates, best first. */
export function findClips(world: World, runs: OverlayRun[]): Clip[] {
  if (!runs.length) return [];
  const spots = analyse(world, runs).hotspots.filter((h) => h.kind === 'tree' || h.kind === 'rock');
  const far: Hotspot[] = []; // not two next to each other: the same clip twice
  for (const h of spots) if (h.hits.length >= CLIP.crashLeast && !far.some((o) => Math.hypot(o.x - h.x, o.z - h.z) < CLIP.crashApart)) far.push(h);
  const j = jumps(runs);
  const r = race(world, runs);
  return [...(r ? [r] : []), ...far.slice(0, CLIP.crashList).map((h) => crash(world, runs, h)), ...(j ? [j] : []), winner(runs)];
}
