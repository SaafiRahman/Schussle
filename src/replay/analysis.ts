// Recap v2: what the day's skiers found and did, worked out from their replays and the track:
// lines off the piste that aren't shortcuts (and whether they paid off), air with no jump to make it,
// how each shortcut did (who found it, what it really saves, who crashed in it) and the trees,
// rocks and edges that caught the most people. Pure (no drawing); render-side, so any Math is fine.
// Numbers in RECAP (config.ts).
import { RECAP, SIM } from '../config.ts';
import { newHit, type World } from '../sim/world.ts';
import type { Obstacle } from '../track/types.ts';
import { FLAG, PROGRESS_EVERY, type OverlayRun } from './runs.ts';

const RATE = SIM.tickRate, EVERY = PROGRESS_EVERY;

/** A stretch where a skier left the piste, not on any shortcut, and came back. */
export interface OffLine {
  who: number;
  from: number; // ticks: left the piste …
  to: number; // … back on it
  s0: number; // route arc positions where they left and came back
  s1: number;
  side: number; // which side of the piste (+1 / -1)
  saved: number; // seconds faster than the field's median over the same stretch (negative: slower)
  air: number; // longest air on the way, seconds
  also: number; // how many other skiers took the same way round
}
/** Air at a spot where most of the field stayed on the snow (and no built jump). */
export interface OwnAir { who: number; tick: number; end: number; air: number; others: number }
export interface ShortcutStats {
  i: number;
  takers: number[]; // run indices, fastest first
  crashed: number[]; // takers who crashed or fell in it
  saved: number; // seconds: the field's median time over its stretch minus the takers' median (negative: slower)
  winnerSkipped: boolean;
  quick: number[]; // the takers timed through its stretch, quickest first (the better placed on a tie)
}
/** One tree, rock or edge that caught several skiers. */
export interface Hotspot {
  kind: Obstacle['kind'] | 'edge';
  x: number;
  z: number;
  hits: { who: number; tick: number }[]; // each skier's (first) hit there
  every: { who: number; tick: number }[]; // every hit there, a skier's second one too
}
export interface Analysis { off: OffLine[]; air: OwnAir[]; shortcuts: ShortcutStats[]; hotspots: Hotspot[] }

const median = (v: number[]) => {
  if (!v.length) return NaN;
  const s = [...v].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function analyse(world: World, runs: OverlayRun[]): Analysis {
  const track = world.track, hit = newHit(), scHit = newHit();
  // Every run sampled every EVERY ticks: how far down the route (never going back) and whether off the piste.
  const samples = runs.map((r) => {
    const n = Math.floor(Math.min(r.frames.length, r.finishTick) / EVERY), s = new Float64Array(n), off = new Int8Array(n);
    let best = -Infinity;
    for (let k = 0; k < n; k++) {
      const i = k * EVERY, x = r.frames.x[i], z = r.frames.z[i];
      world.nearRoute(x, z, hit);
      if (hit.d < 1e5) best = Math.max(best, hit.s);
      s[k] = best;
      if (hit.d < world.zones.halfWidth(hit.s) + RECAP.offPisteMargin) continue;
      let onShortcut = false;
      track.shortcuts.forEach((sc, j) => {
        if (!onShortcut && world.nearShortcut(j, x, z, scHit).d < sc.halfWidth * 1.6) onShortcut = true;
      });
      off[k] = onShortcut ? 0 : hit.e >= 0 ? 1 : -1;
    }
    return { s, off };
  });
  /** Ticks when a run first got to route arc position s (NaN if it never did). */
  const tickAt = (k: number, s: number) => {
    const a = samples[k].s;
    let lo = 0, hi = a.length - 1;
    if (hi < 0 || a[hi] < s) return NaN;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (a[m] >= s) hi = m;
      else lo = m + 1;
    }
    return lo * EVERY;
  };
  /** Each run's time (s) from route position s0 to s1 … */
  const raw = (s0: number, s1: number) => runs.map((_, k) => (tickAt(k, s1) - tickAt(k, s0)) / RATE);
  // … at the same pace (below), so a line is compared like with like: the good players
  // find the shortcuts, so unscaled, a shortcut "saved" what its takers were faster everywhere
  // (Dec 18: the ditch looked worth 4.5 s; among the top 10 it saved nothing).
  // A run's pace: the median, over short sections down the route, of its time against the field's
  // median there. A median, so a few crashes (or a shortcut) don't move it, unlike the finish time.
  const ratios: number[][] = runs.map(() => []);
  for (let s0 = track.startS; s0 + RECAP.paceStep <= track.finishS; s0 += RECAP.paceStep) {
    const t = raw(s0, s0 + RECAP.paceStep), m = median(t.filter((x) => x > 0));
    if (m > 0) t.forEach((x, k) => x > 0 && ratios[k].push(x / m));
  }
  const pace = ratios.map((v) => median(v) || 1);
  const stretch = (s0: number, s1: number) => raw(s0, s1).map((t, k) => t / pace[k]);
  const airIn = (r: OverlayRun, a: number, b: number) => {
    let best = 0, run = 0;
    for (let i = a; i < b; i++) {
      run = r.frames.flags[i] & FLAG.AIR ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return best / RATE;
  };

  // Lines off the piste.
  const off: OffLine[] = [];
  runs.forEach((r, k) => {
    const { s, off: o } = samples[k], gap = Math.round((RECAP.offGap * RATE) / EVERY);
    for (let a = 0; a < o.length;) {
      if (!o[a]) {
        a++;
        continue;
      }
      let b = a;
      while (b < o.length) { // runs on through short dips back onto the piste
        let c = b + 1;
        while (c < o.length && !o[c] && c - b <= gap) c++;
        if (c < o.length && o[c] && c - b <= gap) b = c;
        else break;
      }
      const from = Math.max(0, a - 1) * EVERY, to = Math.min(o.length - 1, b + 1) * EVERY;
      if ((to - from) / RATE >= RECAP.offMin && b + 1 < o.length) {
        // Timed on to a bit past where they came back, so the cost of getting back on line counts too
        // (a skier who cuts across a hairpin, hits a tree and gets sent back looks fast up to the cut's end).
        const s0 = s[Math.max(0, a - 1)], s1 = s[b + 1], all = stretch(s0, s1 + RECAP.offAfter), field = all.filter((t, j) => j !== k && t > 0);
        const mine = all[k] > 0 ? all[k] : (to - from) / RATE / pace[k] + median(stretch(s1, s1 + RECAP.offAfter).filter((t) => t > 0));
        off.push({ who: k, from, to, s0, s1, side: o[a], saved: median(field) - mine, air: airIn(r, from, to), also: 0 });
      }
      a = b + 1;
    }
  });
  for (const l of off) l.also = new Set(off.filter((m) => m.who !== l.who && m.side === l.side && m.s0 < l.s1 && m.s1 > l.s0).map((m) => m.who)).size;

  // Air nobody planned: not off a built jump or the cliff shortcut, and at a spot where most of the
  // field stayed on the snow (on a bumpy mountain everyone gets some air; that's not a find).
  const hops: { who: number; tick: number; end: number; air: number; s: number; x: number; z: number }[] = [];
  runs.forEach((r, k) => {
    const f = r.frames, end = Math.min(f.length, r.finishTick);
    for (let i = 0, start = -1; i < end; i++) {
      const up = !!(f.flags[i] & FLAG.AIR);
      if (up && start < 0) start = i;
      if (up || start < 0) continue;
      const t = (i - start) / RATE;
      if (t >= 0.5) hops.push({ who: k, tick: start, end: i, air: t, s: samples[k].s[Math.min(samples[k].s.length - 1, Math.floor(start / EVERY))], x: f.x[start], z: f.z[start] });
      start = -1;
    }
  });
  const air: OwnAir[] = [];
  for (const h of hops) {
    if (h.air < RECAP.ownAirMin) continue;
    if (track.jumps.some((j) => Math.hypot(j.x - h.x, j.z - h.z) < RECAP.jumpNear)) continue;
    if (track.shortcuts.some((sc, j) => sc.kind === 'cliff' && world.nearShortcut(j, h.x, h.z, scHit).d < sc.halfWidth * 2)) continue;
    const others = new Set(hops.filter((o) => o.who !== h.who && Math.abs(o.s - h.s) < RECAP.airNear).map((o) => o.who)).size;
    if (others <= runs.length * RECAP.ownAirShare) air.push({ who: h.who, tick: h.tick, end: h.end, air: h.air, others });
  }

  // How each shortcut did.
  const shortcuts: ShortcutStats[] = track.shortcuts.map((sc, i) => {
    const takers = runs.flatMap((r, k) => (r.shortcuts.some((t) => t.i === i) ? [k] : []));
    const crashed = takers.filter((k) => runs[k].mishaps.some((m) => world.nearShortcut(i, m.x, m.z, scHit).d < sc.halfWidth * 1.6 && scHit.s > 0));
    const times = stretch(sc.s0 - RECAP.offAfter, sc.s1 + RECAP.offAfter), real = raw(sc.s0, sc.s1); // timed from a bit before to a bit after, like lines off the piste
    const took = takers.map((k) => times[k]).filter((t) => t > 0), not = times.filter((t, k) => t > 0 && !takers.includes(k));
    const quick = takers.filter((k) => real[k] > 0).sort((x, y) => real[x] - real[y] || x - y); // the real times: who actually went through quickest
    return { i, takers, crashed, saved: took.length && not.length ? median(not) - median(took) : NaN, winnerSkipped: runs.length > 1 && !takers.includes(0) && takers.length > runs.length / 2, quick };
  });

  // The trees, rocks and edges that caught the most skiers.
  const spots = new Map<string, Hotspot>();
  runs.forEach((r, k) => {
    for (const m of r.mishaps) {
      if (m.zap) continue; // lightning: not the fault of any tree or edge
      if (m.tick > r.finishTick) continue;
      let key: string, spot: Omit<Hotspot, 'hits' | 'every'>;
      if (m.fall) { // edges: by where they went over, in cells
        const cx = Math.round(m.x / RECAP.edgeCell), cz = Math.round(m.z / RECAP.edgeCell);
        [key, spot] = [`e${cx},${cz}`, { kind: 'edge', x: cx * RECAP.edgeCell, z: cz * RECAP.edgeCell }];
      } else {
        let near: Obstacle | null = null, d = RECAP.hotNear;
        world.forNearbyObstacles(m.x, m.z, (o) => {
          const e = Math.hypot(o.x - m.x, o.z - m.z) - o.r;
          if (e < d) [near, d] = [o, e];
        });
        const o = near as Obstacle | null;
        if (!o) continue;
        [key, spot] = [`o${o.x},${o.z}`, { kind: o.kind, x: o.x, z: o.z }];
      }
      const h = spots.get(key) ?? { ...spot, hits: [], every: [] };
      if (!h.hits.some((x) => x.who === k)) h.hits.push({ who: k, tick: m.tick });
      h.every.push({ who: k, tick: m.tick });
      spots.set(key, h);
    }
  });
  const hotspots = [...spots.values()].filter((h) => h.hits.length >= RECAP.hotMin).sort((a, b) => b.hits.length - a.hits.length);

  return { off, air, shortcuts, hotspots };
}
