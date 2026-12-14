// Daily track generator: date → Track. Pure and deterministic (seeded PRNG, our own
// trig), no Node or browser APIs, so it can run anywhere. scripts/generate.ts writes
// the files; generateValidated() rerolls until the bot is happy.
//
// The route is built from sections (straights, sweepers, S-curves, hairpins) as a 2D
// polyline sampled by arc length. Shortcuts are straight lines cutting corners.
import { GEN } from './genConfig.ts';
import { mountainName } from '../track/names.ts';
import { CAUTION_LEVELS, planLine, runBot, runBotClean } from './bot.ts';
import { medalTimes } from './medals.ts';
import type { PowderPatch, Weather, CornerKind, EdgeSection, Gate, IceZone, Jump, Line, Obstacle, Polyline, Section, Shortcut, ShortcutKind, TerrainZone, Track, Twist, ZoneKind } from '../track/types.ts';
import { atan2, cos, hashString, mulberry32, sin } from '../sim/math.ts';
import { ZONE_BLEND, createWorld, newHit, polyAt, polyLength } from '../sim/world.ts';

/** Weekday (0 = Sunday) of a YYYY-MM-DD date, independent of time zone. */
export function weekdayOf(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const r4 = (v: number) => Math.round(v * 10000) / 10000;

interface RouteBuild {
  route: Polyline;
  heading: number[]; // per sample
  sections: Section[];
  startS: number;
  finishS: number;
}

/** Lay out the route from sections. Returns null if it wanders too far or comes back on itself. */
function buildRoute(rand: () => number, diff: number, courseLength: number): RouteBuild | null {
  const R = GEN.route;
  const step = GEN.routeStep;
  const byDiff = (pair: number[]) => pair[0] + (pair[1] - pair[0]) * diff;
  const between = (a: number, b: number) => a + (b - a) * rand();
  const xs: number[] = [0];
  const zs: number[] = [-R.preStart];
  const hs: number[] = [0];
  const sections: Section[] = [];
  let th = 0;

  const advance = (dth: number) => {
    const mid = th + dth / 2;
    th += dth;
    xs.push(xs[xs.length - 1] + sin(mid) * step);
    zs.push(zs[zs.length - 1] + cos(mid) * step);
    hs.push(th);
  };
  const straight = (len: number) => {
    for (let i = Math.round(len / step); i > 0; i--) advance(0);
  };
  /** Turn to heading `to` along an arc of the given radius. */
  const arc = (to: number, radius: number) => {
    to = Math.max(-R.maxHeading, Math.min(R.maxHeading, to));
    const n = Math.max(1, Math.round((Math.abs(to - th) * radius) / step));
    const d = (to - th) / n;
    for (let i = 0; i < n; i++) advance(d);
  };
  const s = () => (xs.length - 1) * step;
  const x = () => xs[xs.length - 1];
  const section = (kind: CornerKind, build: () => void) => {
    const s0 = s();
    build();
    sections.push({ s0, s1: s(), kind });
  };
  /** Turn direction that heads back towards the middle when far out, else random. */
  const towardsMiddle = () => (Math.abs(x()) > R.xSoft ? -Math.sign(x()) : rand() < 0.5 ? -1 : 1);

  straight(R.preStart);
  const startS = s();
  section('straight', () => straight(R.startStraight));
  const endS = startS + courseLength - R.finishStraight;
  const W = R.weights;
  const kinds: CornerKind[] = ['straight', 'sweeper', 'scurve', 'hairpin'];
  const weights = [byDiff(W.straight), byDiff(W.sweeper), byDiff(W.scurve), byDiff(W.hairpin)];
  const total = weights.reduce((a, b) => a + b, 0);
  let lastKind: CornerKind = 'straight';
  while (s() < endS) {
    let r = rand() * total;
    let kind: CornerKind = 'straight';
    for (let i = 0; i < kinds.length; i++) {
      if ((r -= weights[i]) <= 0) {
        kind = kinds[i];
        break;
      }
    }
    if (kind === lastKind && kind !== 'scurve') kind = kind === 'straight' ? 'sweeper' : 'straight'; // vary the rhythm
    lastKind = kind;
    if (kind === 'straight') {
      section('straight', () => {
        arc(th * 0.6, 90);
        straight(between(R.straight.length[0], R.straight.length[1]));
      });
    } else if (kind === 'sweeper') {
      const dir = Math.abs(x()) > R.xSoft ? -Math.sign(x()) : th > 0.2 ? -1 : th < -0.2 ? 1 : towardsMiddle();
      section('sweeper', () => arc(dir * between(R.sweeper.heading[0], R.sweeper.heading[1]), byDiff(R.sweeper.radius)));
    } else if (kind === 'scurve') {
      const arcs = Math.round(between(R.scurve.arcs[0], R.scurve.arcs[1]));
      let dir = th > 0 ? -1 : th < 0 ? 1 : towardsMiddle();
      section('scurve', () => {
        for (let k = 0; k < arcs; k++) {
          arc(dir * between(R.scurve.heading[0], R.scurve.heading[1]), byDiff(R.scurve.radius) * between(0.85, 1.15));
          if (k < arcs - 1) straight(between(R.scurve.gap[0], R.scurve.gap[1]));
          dir = -dir;
        }
      });
    } else {
      // Hairpin: traverse away from the middle, turn hard through the fall line, traverse back.
      const out = Math.abs(x()) > R.xSoft ? -Math.sign(x()) : rand() < 0.5 ? -1 : 1;
      const h = between(R.hairpin.heading[0], R.hairpin.heading[1]);
      section('hairpin', () => {
        arc(out * h, R.hairpin.entryRadius);
        straight(between(R.hairpin.traverse[0], R.hairpin.traverse[1]));
        arc(-out * h, byDiff(R.hairpin.radius));
        straight(between(R.hairpin.traverse[0], R.hairpin.traverse[1]));
      });
    }
    if (Math.abs(x()) > R.xMax) return null;
  }
  section('straight', () => {
    arc(0, 80);
    straight(R.finishStraight);
  });
  const finishS = s();
  straight(R.runOut);

  // Parts of the route that aren't neighbours along it must keep their corridors apart.
  const reach = GEN.terrain.pisteHalfWidth[0] + GEN.terrain.bank;
  const minSep = 2 * reach + R.separation;
  const gapSamples = Math.ceil((3 * minSep) / step);
  for (let i = 0; i < xs.length; i += 2) {
    for (let j = i + gapSamples; j < xs.length; j += 2) {
      const dx = xs[i] - xs[j];
      const dz = zs[i] - zs[j];
      if (dx * dx + dz * dz < minSep * minSep) return null;
    }
  }
  return { route: { step, x: xs.map(r2), z: zs.map(r2) }, heading: hs, sections, startS, finishS };
}

/** A line across the course at arc position s of a polyline. */
function lineAt(path: Polyline, s: number, half: number): Line {
  const p = polyAt(path, s, newHit());
  return { x: r2(p.x), z: r2(p.z), dx: r4(p.dx), dz: r4(p.dz), half };
}

/** The day's weather, from the date alone (the same whatever reroll is picked). */
function pickWeather(date: string, diff: number, chaos: boolean): Weather {
  const W = GEN.weather;
  const r = mulberry32(hashString(`${date}:weather`));
  if (chaos) return { ...W.chaos[Math.floor(r() * W.chaos.length) % W.chaos.length] };
  const snow = r() < W.snowChance;
  const blizzard = snow && r() < W.blizzardChance[0] + (W.blizzardChance[1] - W.blizzardChance[0]) * diff;
  return { snowfall: blizzard ? 'blizzard' : snow ? 'snow' : 'none', fog: r() < W.fogChance, night: r() < W.nightChance };
}

export function generateTrack(date: string, reroll = 0, lengthScale = 1): Track {
  const seed = hashString(date);
  const rand = mulberry32(seed ^ Math.imul(reroll + 1, 0x9e3779b1));
  const between = (a: number, b: number) => a + (b - a) * rand();
  const weekday = weekdayOf(date);
  const day = GEN.weekdays[weekday];
  const diff = day.difficulty;
  const byDiff = (pair: number[]) => pair[0] + (pair[1] - pair[0]) * diff;
  const chaos = day.twist === 'chaos';
  if (chaos) rand(); // (generator ≤ 11 drew the chaos twist here; kept so courses stay the same)
  const weather = pickWeather(date, diff, chaos);
  const twist: Twist = weather.night ? 'night' : weather.fog || weather.snowfall === 'blizzard' ? 'fog' : 'none'; // for old readers
  const targetSeconds = Math.round((day.seconds + between(-1, 1) * GEN.secondsJitter) * 10) / 10;
  const courseLength = targetSeconds * GEN.expectedSpeed * lengthScale;

  // --- Route: try layouts until one fits (stays near the middle, doesn't fold onto itself).
  let built: RouteBuild | null = null;
  for (let tries = 0; tries < 40 && !built; tries++) built = buildRoute(rand, diff, courseLength);
  if (!built) throw new Error(`no route layout fits for ${date}`);
  const { route, heading, sections, startS, finishS } = built;
  const step = route.step;
  const routeLen = polyLength(route);
  const idx = (s: number) => Math.max(0, Math.min(heading.length - 1, Math.round(s / step)));
  const at = (s: number) => polyAt(route, s, newHit());
  const T = GEN.terrain;
  const HW = byDiff(T.pisteHalfWidth);
  const inHairpin = (s: number, margin: number) => sections.some((sec) => sec.kind === 'hairpin' && s > sec.s0 - margin && s < sec.s1 + margin);

  // --- Terrain zones: forest trail, mogul field, open bowl, narrow chute, ridge.
  const Z = GEN.zones;
  const zones: TerrainZone[] = [];
  const zoneKinds = Object.keys(Z.kinds) as ZoneKind[];
  const zoneWeights = zoneKinds.map((k) => (diff >= Z.kinds[k].minDifficulty ? byDiff(Z.kinds[k].weight) : 0));
  const zoneTotal = zoneWeights.reduce((a, b) => a + b, 0);
  const zoneCount = Math.max(0, Math.round(byDiff(Z.count) + between(-1, 1)));
  /** Would a corridor this wide over [s0, s1] come too close to another part of the route? */
  const roomFor = (s0: number, s1: number, half: number) => {
    const minSep = half + HW + 2 * T.bank + 6;
    const near = Math.ceil((2 * minSep + 40) / step);
    for (let i = idx(s0); i <= idx(s1); i++) {
      for (let j = 0; j < route.x.length; j += 2) {
        if (Math.abs(j - i) < near) continue;
        if ((route.x[i] - route.x[j]) ** 2 + (route.z[i] - route.z[j]) ** 2 < minSep * minSep) return false;
      }
    }
    return true;
  };
  for (let attempt = 0; attempt < 40 && zones.length < zoneCount && zoneTotal > 0; attempt++) {
    let r = rand() * zoneTotal;
    let kind = zoneKinds[0];
    for (let i = 0; i < zoneKinds.length; i++) {
      if ((r -= zoneWeights[i]) <= 0) {
        kind = zoneKinds[i];
        break;
      }
    }
    if (attempt < 25 && zones.some((z) => z.kind === kind)) continue; // prefer variety
    const half = r2(HW * Z.kinds[kind].width);
    // Try a few spots for this kind before picking another.
    for (let spot = 0; spot < 15; spot++) {
      const len = Math.round(between(Z.length[0], Z.length[1]));
      const s0 = Math.round(between(startS + Z.clearStart, finishS - Z.clearFinish - len));
      const s1 = s0 + len;
      if (s1 > finishS - Z.clearFinish) continue;
      if (zones.some((z) => s0 < z.s1 + Z.gap && s1 > z.s0 - Z.gap)) continue;
      // Narrow or wide zones don't go on hairpins (too brutal / no room between the legs).
      if (kind !== 'forest' && kind !== 'moguls' && sections.some((sec) => sec.kind === 'hairpin' && s0 < sec.s1 + 30 && s1 > sec.s0 - 30)) continue;
      if (half > HW && !roomFor(s0, s1, half)) continue;
      zones.push({ s0, s1, kind, halfWidth: half });
      break;
    }
  }
  zones.sort((p, q) => p.s0 - q.s0);
  const zoneAt = (s: number, margin = 0) => zones.find((z) => s > z.s0 - margin && s < z.s1 + margin)?.kind ?? null;
  /** Local piste half-width (no blending: the narrowest the zone gets). */
  const halfAt = (s: number) => {
    let h = HW;
    for (const z of zones) if (s > z.s0 - ZONE_BLEND / 2 && s < z.s1 + ZONE_BLEND / 2) h = Math.min(h, z.halfWidth);
    return h;
  };

  // --- Shortcuts: straight lines that cut a corner, leaving the route at s0 and rejoining at s1.
  const S = GEN.shortcuts;
  const shortcuts: Shortcut[] = [];
  const shortcutCount = Math.round(byDiff(S.count));
  const candidates: { s0: number; s1: number }[] = [];
  for (let s0 = startS + 70; s0 < finishS - S.routeSpan[0] - 30; s0 += 10) {
    for (let s1 = s0 + S.routeSpan[0]; s1 <= Math.min(s0 + S.routeSpan[1], finishS - 40); s1 += 10) {
      const p0 = at(s0);
      const p1 = at(s1);
      const cx = p1.x - p0.x;
      const cz = p1.z - p0.z;
      const c = Math.sqrt(cx * cx + cz * cz);
      if (cz <= 0 || s1 - s0 - c < S.minSave || (s1 - s0) / c < S.minRatio) continue;
      if (zones.some((z) => z.kind !== 'forest' && z.kind !== 'moguls' && s0 < z.s1 + 30 && s1 > z.s0 - 30)) continue;
      const dirx = cx / c;
      const dirz = cz / c;
      if (Math.abs(atan2(dirx, dirz)) > S.maxHeading) continue;
      if (dirx * p0.dx + dirz * p0.dz < cos(S.maxBranch) || dirx * p1.dx + dirz * p1.dz < cos(S.maxBranch)) continue;
      // Never straight ahead: the piste clearly carries on another way before and after the split.
      let aside = true;
      for (let s = s0 - S.branchBefore; s <= s0 + S.branchAfter && aside; s += 5) {
        const p = at(s);
        if (dirx * p.dx + dirz * p.dz > cos(S.minBranch)) aside = false;
      }
      if (!aside) continue;
      // The line must stay clear of every other part of the route.
      let clear = true;
      for (let i = 0; i < route.x.length && clear; i += 2) {
        // Near the branch points the shortcut naturally runs beside the route it leaves/joins.
        const si = i * step;
        const near0 = Math.abs(si - s0) < 60 && (route.x[i] - p0.x) ** 2 + (route.z[i] - p0.z) ** 2 < S.branchClear ** 2;
        const near1 = Math.abs(si - s1) < 60 && (route.x[i] - p1.x) ** 2 + (route.z[i] - p1.z) ** 2 < S.branchClear ** 2;
        if (near0 || near1) continue;
        const t = Math.max(0, Math.min(1, ((route.x[i] - p0.x) * cx + (route.z[i] - p0.z) * cz) / (c * c)));
        const ex = p0.x + cx * t - route.x[i];
        const ez = p0.z + cz * t - route.z[i];
        if (ex * ex + ez * ez < (HW + 10) * (HW + 10)) clear = false;
      }
      if (clear) candidates.push({ s0, s1 });
    }
  }
  const spans: { s0: number; s1: number }[] = [];
  for (let attempt = 0; attempt < 60 && spans.length < shortcutCount && candidates.length > 0; attempt++) {
    const c = candidates[Math.floor(rand() * candidates.length)];
    if (spans.some((sp) => c.s0 < sp.s1 + S.gap && c.s1 > sp.s0 - S.gap)) continue;
    spans.push({ s0: c.s0, s1: c.s1 });
  }
  if (spans.length < S.minCount) throw new Error(`only ${spans.length} shortcut(s)`);
  spans.sort((p, q) => p.s0 - q.s0);
  for (const sp of spans) {
    const kinds: ShortcutKind[] = ['trees', 'gully', 'cliff'];
    const p0 = at(sp.s0);
    const p1 = at(sp.s1);
    const len = Math.sqrt((p1.x - p0.x) ** 2 + (p1.z - p0.z) ** 2);
    let kind = kinds[Math.floor(rand() * kinds.length)];
    if (kind === 'cliff' && len < 90) kind = 'gully';
    const n = Math.max(2, Math.round(len / step));
    const path: Polyline = { step: len / n, x: [], z: [] };
    for (let i = 0; i <= n; i++) {
      path.x.push(r2(p0.x + ((p1.x - p0.x) * i) / n));
      path.z.push(r2(p0.z + ((p1.z - p0.z) * i) / n));
    }
    const halfWidth = S.halfWidth[kind];
    shortcuts.push({
      kind,
      path,
      s0: sp.s0,
      s1: sp.s1,
      halfWidth,
      depth: kind === 'gully' ? S.gullyDepth : 0,
      decide: lineAt(path, len / 2, halfWidth + 6),
    });
  }

  // --- Jumps: kickers where the route runs fairly straight downhill, plus the cliffs.
  const J = GEN.jumps;
  const jumps: Jump[] = [];
  const kickerS: number[] = []; // arc positions of the kickers' lips
  const jumpCount = Math.max(1, Math.round(byDiff(J.count) + between(-1, 1)));
  const jumpHeight = r2(byDiff(J.height));
  const spots: number[] = [];
  for (let s = startS + 90; s < finishS - 80; s += 10) {
    if (shortcuts.some((sc) => Math.abs(s - sc.s0) < J.shortcutClear || Math.abs(s - sc.s1) < J.shortcutClear)) continue;
    const zk = zoneAt(s, 40);
    if (zk === 'moguls' || zk === 'ridge' || zk === 'chute') continue;
    const a = idx(s - jumpHeight * J.lengthPerHeight - 4);
    const b = idx(s + J.straightAfter);
    let ok = true;
    for (let i = a; i <= b && ok; i++) {
      if (Math.abs(heading[i]) > J.maxHeading || Math.abs(heading[i] - heading[a]) > J.maxTurn) ok = false;
    }
    if (ok) spots.push(s);
  }
  while (spots.length > 0 && kickerS.length < jumpCount) {
    const s = spots.splice(Math.floor(rand() * spots.length), 1)[0];
    if (kickerS.some((k) => Math.abs(k - s) < J.minSpacing)) continue;
    const h = r2(jumpHeight * between(0.8, 1.15));
    const p = at(s);
    jumps.push({ x: r2(p.x), z: r2(p.z), dx: r4(p.dx), dz: r4(p.dz), width: J.width, length: r2(h * J.lengthPerHeight), height: h, kind: 'kicker' });
    kickerS.push(s);
  }
  if (kickerS.length < J.minCount) throw new Error(`only ${kickerS.length} ramp(s)`);
  for (const sc of shortcuts) {
    if (sc.kind !== 'cliff') continue;
    const len = polyLength(sc.path);
    const p = polyAt(sc.path, len * 0.35, newHit());
    jumps.push({
      x: r2(p.x), z: r2(p.z), dx: r4(p.dx), dz: r4(p.dz),
      width: sc.halfWidth * 2 + 2, length: r2(Math.min(S.cliffRecover, len * 0.65 - 15)), height: S.cliffHeight, kind: 'drop',
    });
  }

  // --- Gates along the route, alternating sides, every one mandatory. None beside a shortcut:
  // one just before it splits off and one just after it rejoins, so both lines are legal.
  const G = GEN.gates;
  const gates: Gate[] = [];
  const gateSpacing = G.spacingSeconds * GEN.expectedSpeed;
  const minGap = G.minGapSeconds * GEN.expectedSpeed;
  const offset = byDiff(G.offset);
  const width = byDiff(G.width);
  const clearAfter = byDiff(G.clearAfterJump);
  const spotsG: { s: number; shortcut: number }[] = [];
  const lastEnd = finishS - G.finishClear;
  const push = (gs: number) => {
    const prev = spotsG[spotsG.length - 1];
    if (prev && gs - prev.s < minGap) spotsG.pop(); // too close: this one wins
    spotsG.push({ s: Math.round(gs), shortcut: -1 });
  };
  for (let s = startS + G.startClear; s < lastEnd; ) {
    const js = kickerS.find((k) => s > k - G.clearBeforeJump && s < k + clearAfter);
    if (js !== undefined) {
      s = js + clearAfter;
      continue;
    }
    const sc = shortcuts.find((c) => s > c.s0 - G.shortcutGateBefore - minGap && s < c.s1 + G.shortcutGateAfter);
    if (sc) {
      push(Math.max(startS + G.startClear, sc.s0 - G.shortcutGateBefore));
      const after = sc.s1 + G.shortcutGateAfter;
      if (after < lastEnd) push(after);
      s = after + gateSpacing * between(0.9, 1.1);
      continue;
    }
    push(s);
    s += gateSpacing * between(0.9, 1.1);
  }
  spotsG.sort((p, q) => p.s - q.s);
  let gateSide = rand() < 0.5 ? -1 : 1;
  for (const spot of spotsG) {
    const p = at(spot.s);
    const gw = Math.min(width, 2 * (halfAt(spot.s) - 1.5));
    const room = Math.max(0, halfAt(spot.s) - gw / 2 - 2);
    const e = gateSide * Math.min(room, offset * between(0.7, 1));
    const gate: Gate = {
      x: r2(p.x + p.dz * e),
      z: r2(p.z - p.dx * e),
      dx: r4(p.dx),
      dz: r4(p.dz),
      s: spot.s,
      width: r2(gw),
      color: gates.length % 2 === 0 ? 'red' : 'blue',
    };
    if (spot.shortcut >= 0) gate.shortcut = spot.shortcut;
    gates.push(gate);
    gateSide = -gateSide;
  }

  // --- Ice patches on the route.
  const I = GEN.ice;
  const ice: IceZone[] = [];
  const iceCount = Math.round(byDiff(I.count)) + (chaos ? I.chaosExtra : 0);
  for (let k = 0; k < iceCount; k++) {
    const len = Math.round(between(I.length[0], I.length[1]));
    const s0 = Math.round(between(startS + 60, finishS - 60 - len));
    ice.push({ s0, s1: s0 + len });
  }

  // --- Fresh snow on snowy days: powder patches on one side of the piste. Their own random
  // stream, so the course itself is the same as on a clear day.
  const powder: PowderPatch[] = [];
  if (weather.snowfall !== 'none') {
    const P = GEN.weather.powder;
    const prand = mulberry32((seed ^ 0x2c1b3c6d) ^ Math.imul(reroll + 1, 0x85ebca6b));
    const pick = (a: number, b: number) => a + (b - a) * prand();
    const [lo, hi] = P.count[weather.snowfall];
    const n = Math.round(pick(lo, hi));
    for (let k = 0; k < n * 4 && powder.length < n; k++) {
      const len = Math.round(pick(P.length[0], P.length[1]));
      const s0 = Math.round(pick(startS + P.clearStart, finishS - P.clearStart - len));
      if (powder.some((p) => s0 < p.s1 + 20 && s0 + len > p.s0 - 20)) continue; // keep patches apart
      powder.push({ s0, s1: s0 + len, side: prand() < 0.5 ? -1 : 1, from: Math.round(pick(P.from[0], P.from[1]) * 100) / 100 });
    }
    powder.sort((a, b) => a.s0 - b.s0);
  }

  // --- Split lines.
  const lineHalf = HW + 12;
  const splitCount = targetSeconds > GEN.splits.threeAbove ? 3 : targetSeconds > GEN.splits.twoAbove ? 2 : 1;
  const checkpoints: Line[] = [];
  for (let k = 1; k <= splitCount; k++) {
    const cs = startS + ((finishS - startS) * k) / (splitCount + 1);
    checkpoints.push(lineAt(route, cs, Math.max(lineHalf, zones.reduce((h, z) => (cs > z.s0 - 20 && cs < z.s1 + 20 ? Math.max(h, z.halfWidth + 12) : h), 0))));
  }

  // --- Cliffside: sections with a wall or a drop on each side. Hairpins always get walls
  // (a drop in the infield between the legs would swallow the turn).
  const E = GEN.edges;
  const edges: EdgeSection[] = [];
  let dropSide: 'left' | 'right' = rand() < 0.5 ? 'left' : 'right';
  for (let s = 0; s < routeLen; ) {
    const s1 = Math.min(routeLen, Math.round(s + between(E.sectionLength[0], E.sectionLength[1])));
    const r = rand();
    const ridge = byDiff(E.ridgeChance) + (chaos ? 0.15 : 0);
    const valley = byDiff(E.valleyChance);
    let left: 'wall' | 'drop';
    let right: 'wall' | 'drop';
    if (s < startS + E.startSafe) {
      left = dropSide === 'left' ? 'drop' : 'wall';
      right = dropSide === 'right' ? 'drop' : 'wall';
    } else if (r < ridge) left = right = 'drop';
    else if (r < ridge + valley) left = right = 'wall';
    else {
      if (rand() < E.switchSide) dropSide = dropSide === 'left' ? 'right' : 'left';
      left = dropSide === 'left' ? 'drop' : 'wall';
      right = dropSide === 'right' ? 'drop' : 'wall';
    }
    edges.push({ s0: s, s1, left, right });
    s = s1;
  }
  edges[0].s0 = -200;
  edges[edges.length - 1].s1 = routeLen + 200;
  const walled: EdgeSection[] = [];
  for (const e of edges) {
    let s = e.s0;
    while (s < e.s1) {
      // Forced sides: hairpins and forest/bowl/chute zones get walls, ridges get drops.
      const forced = (q: number): 'wall' | 'drop' | null => {
        if (inHairpin(q, 40)) return 'wall';
        const zk = zoneAt(q);
        return zk === 'ridge' ? 'drop' : zk === 'forest' || zk === 'bowl' || zk === 'chute' ? 'wall' : null;
      };
      const f = forced(s);
      let s1 = s + 2;
      while (s1 < e.s1 && forced(s1) === f) s1 += 2;
      s1 = Math.min(s1, e.s1);
      const prev = walled[walled.length - 1];
      const left = f ?? e.left;
      const right = f ?? e.right;
      if (prev && prev.left === left && prev.right === right) prev.s1 = s1;
      else walled.push({ s0: s, s1, left, right });
      s = s1;
    }
  }

  const track: Track = {
    format: 2,
    generatorVersion: GEN.version,
    date,
    name: mountainName(date),
    seed,
    reroll,
    settings: { weekday, difficulty: diff, targetSeconds, twist, weather },
    terrain: {
      seed: seed & 0x7fffffff,
      grade: r2(byDiff(T.grade) * 1000) / 1000,
      pisteHalfWidth: r2(HW),
      bank: T.bank,
      pisteNoise: T.pisteNoise,
      offPisteNoise: T.offPisteNoise,
      noiseCell: T.noiseCell,
      detailNoise: T.detailNoise,
      detailCell: T.detailCell,
      valleyCurve: T.valleyCurve,
      valleyHalfWidth: T.valleyHalfWidth,
      wallSteepness: T.wallSteepness,
      shoulder: r2(byDiff(E.shoulder)),
      dropDepth: E.dropDepth,
      mogulHeight: T.mogulHeight,
      mogulSpacing: T.mogulSpacing,
      mogulShape: 'bumps',
      ridgeShoulder: T.ridgeShoulder,
      chuteWall: T.chuteWall,
    },
    route,
    sections,
    startS,
    finishS,
    start: lineAt(route, startS, HW + 15),
    finish: lineAt(route, finishS, HW + 15),
    gates,
    jumps,
    shortcuts,
    obstacles: [],
    ice,
    powder,
    corduroy: mulberry32(hashString(`${date}:groomed`))() < GEN.corduroyChance,
    checkpoints,
    edges: walled,
    zones,
    bot: { time: 0, gates: gates.length },
  };
  track.obstacles = placeObstacles(track, rand);
  return track;
}

/** Trees and rocks: dense off-piste, sparse on the piste, never on the racing line. */
function placeObstacles(track: Track, rand: () => number): Obstacle[] {
  const O = GEN.obstacles;
  const T = track.terrain;
  const diff = track.settings.difficulty;
  const byDiff = (pair: number[]) => pair[0] + (pair[1] - pair[0]) * diff;
  const pisteDensity = byDiff(O.pisteDensity);
  const lineClearance = byDiff(O.lineClearance);
  const world = createWorld(track); // no obstacles yet: used for distances and cliff edges
  const between = (a: number, b: number) => a + (b - a) * rand();
  const out: Obstacle[] = [];
  const reach = T.valleyHalfWidth + 25;
  const hit = newHit();
  const hitS = newHit();

  // Racing lines (main + every shortcut) on a grid, for the clearance check.
  const LINE_CELL = 8;
  const linePts = new Map<number, number[]>();
  const lkey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
  for (let line = -1; line < track.shortcuts.length; line++) {
    const L = planLine(track, line);
    for (let i = 0; i < L.x.length; i++) {
      const k = lkey(Math.floor(L.x[i] / LINE_CELL), Math.floor(L.z[i] / LINE_CELL));
      let list = linePts.get(k);
      if (!list) linePts.set(k, (list = []));
      list.push(L.x[i], L.z[i]);
    }
  }
  const lineDist = (x: number, z: number): number => {
    let best = Infinity;
    const cx = Math.floor(x / LINE_CELL);
    const cz = Math.floor(z / LINE_CELL);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const list = linePts.get(lkey(cx + i, cz + j));
        if (!list) continue;
        for (let k = 0; k < list.length; k += 2) {
          const d = (list[k] - x) ** 2 + (list[k + 1] - z) ** 2;
          if (d < best) best = d;
        }
      }
    }
    return Math.sqrt(best);
  };

  let minX = Infinity;
  let maxX = -Infinity;
  for (const v of track.route.x) {
    minX = Math.min(minX, v);
    maxX = Math.max(maxX, v);
  }
  const z0 = track.route.z[0];
  const z1 = track.route.z[track.route.z.length - 1];
  const startP = polyAt(track.route, track.startS, newHit());
  const finishP = polyAt(track.route, track.finishS, newHit());
  for (let cz = z0 - reach; cz < z1 + reach; cz += O.cell) {
    for (let cx = minX - reach; cx < maxX + reach; cx += O.cell) {
      // Always draw the same number of randoms per cell, so layouts stay stable.
      const x = cx + rand() * O.cell;
      const z = cz + rand() * O.cell;
      const roll = rand();
      const kindRoll = rand();
      const sizeRoll = rand();
      const heightRoll = rand();

      const dRoute = world.nearRoute(x, z, hit).d;
      if (dRoute > reach) continue;
      const half = world.zones.halfWidth(hit.s);
      const onPiste = dRoute < half;
      let density = onPiste ? pisteDensity : O.offPisteDensity;
      // Terrain zones: ridges are bare, chutes have only rocks on the walls, forests are dense
      // trees right up to a clear trail, bowls are open, mogul fields have nothing on the piste.
      const zone = world.zones.at(hit.s);
      const zw = (k: ZoneKind) => world.zones.weight(k, hit.s);
      if (zw('ridge') > 0.05) continue;
      let zoneTrees = false;
      let zoneRocks = false;
      if (zone === 'chute' || zone === 'forest' || zone === 'moguls') {
        if (onPiste) continue;
        if (zone === 'chute') zoneRocks = true;
        if (zone === 'forest') {
          density *= GEN.zones.forestDensity;
          zoneTrees = true;
        }
      }
      if (zone === 'bowl') density *= GEN.zones.bowlDensity;
      // Sparse on the shoulder before a drop, so the edge stays open (and dangerous).
      if (density === O.offPisteDensity && world.beyondEdge(x, z) > -1e8) density *= O.shoulderShare;
      let treesOnly = false;
      let blocked = false;
      for (let i = 0; i < track.shortcuts.length; i++) {
        const sc = track.shortcuts[i];
        const h = world.nearShortcut(i, x, z, hitS);
        if (h.s <= 0 || h.s >= polyLength(sc.path)) continue;
        if (h.d > sc.halfWidth + 2) {
          if (h.d < sc.halfWidth + GEN.shortcuts.screenWidth && !onPiste) {
            density = Math.max(density, GEN.shortcuts.screenDensity);
            treesOnly = true;
          }
          continue;
        }
        if (sc.kind === 'trees' && h.d > GEN.shortcuts.treeRunClear) {
          density = GEN.shortcuts.treeDensity; // a tree run, with a narrow clear line down the middle
          treesOnly = true;
        } else blocked = true;
      }
      if (blocked || roll >= density * O.cell * O.cell) continue;

      if (treesOnly) zoneRocks = false;
      const rock = zoneRocks || (!treesOnly && !zoneTrees && kindRoll < O.rockShare);
      const r = rock ? between(O.rockRadius[0], O.rockRadius[1]) : O.treeRadius[0] + (O.treeRadius[1] - O.treeRadius[0]) * sizeRoll;
      const nearPiste = dRoute < half + 3;
      if (nearPiste && (x - startP.x) ** 2 + (z - startP.z) ** 2 < O.startClear ** 2) continue;
      if (nearPiste && (x - finishP.x) ** 2 + (z - finishP.z) ** 2 < O.finishClear ** 2) continue;
      if (
        track.jumps.some((j) => {
          const u = (x - j.x) * j.dx + (z - j.z) * j.dz;
          const v = (x - j.x) * j.dz - (z - j.z) * j.dx;
          return Math.abs(v) < j.width / 2 + 4 && u > -j.length - 6 && u < 45;
        })
      ) continue;
      if (lineDist(x, z) < lineClearance + r) continue;
      if (world.beyondEdge(x, z) > -r) continue; // nothing grows on the cliff face

      out.push({
        x: r2(x),
        z: r2(z),
        r: r2(r),
        kind: rock ? 'rock' : 'tree',
        h: rock ? r2(O.rockHeight[0] + (O.rockHeight[1] - O.rockHeight[0]) * heightRoll) : O.treeHeight,
      });
    }
  }
  return out;
}

export interface Validation {
  track: Track;
  attempts: number;
  log: string[];
}

/**
 * Obstacles are placed by density, so a few can land where the bot (and a good player) wants
 * to ski. Ski the main line and every shortcut, and remove whatever gets hit, a few times over.
 */
function clearBotLines(track: Track, maxSeconds: number): number {
  let removed = 0;
  // Every caution level skis a slightly different line, and validation may use any of them.
  for (let line = -1; line < track.shortcuts.length; line++) for (const caution of CAUTION_LEVELS) {
    for (let pass = 0; pass < GEN.bot.clearPasses; pass++) {
      const hits = new Set<Obstacle>();
      const world = createWorld(track);
      runBot(world, maxSeconds, line, caution, (x, z) => {
        let best: Obstacle | null = null;
        let bestD = Infinity;
        world.forNearbyObstacles(x, z, (o) => {
          const d = Math.hypot(o.x - x, o.z - z) - o.r;
          if (d < bestD) {
            bestD = d;
            best = o;
          }
        });
        if (best && bestD < 2) hits.add(best);
      });
      if (hits.size === 0) break;
      track.obstacles = track.obstacles.filter((o) => !hits.has(o));
      removed += hits.size;
    }
  }
  return removed;
}

/**
 * Clear the bot's lines and ski the main line. If the bot only missed gates, move each missed
 * gate part of the way towards where the bot crossed and try again: a near-miss gate is a
 * fixable layout, not a broken mountain. Returns the last run and how many gates were moved.
 */
function repairAndRun(track: Track): { res: ReturnType<typeof runBotClean>; repaired: number } {
  const B = GEN.bot;
  let repaired = 0;
  for (let round = 0; ; round++) {
    clearBotLines(track, B.maxSeconds * 2);
    const res = runBotClean(createWorld(track), B.maxSeconds * 2);
    const s = res.state;
    if (res.clean || round >= B.repairRounds || !res.finished || s.falls > 0 || s.missed === 0) return { res, repaired };
    track.gates.forEach((g, k) => {
      const a = res.gateA[k];
      if (!Number.isFinite(a) || Math.abs(a) <= g.width / 2) return; // passed first time (misses are retried now)
      const move = a * B.repairShare; // along the gate line (across the course)
      g.x = r2(g.x + g.dz * move);
      g.z = r2(g.z - g.dx * move);
      repaired++;
    });
  }
}

/** Share of the course where the line has to be skied slower than GEN.bot.cornerSpeed. */
export function cornerShare(track: Track): number {
  const v = planLine(track).vmax;
  const n = Math.min(v.length, Math.round((track.finishS - track.startS) / track.route.step));
  let slow = 0;
  for (let i = 0; i < n; i++) if (v[i] < GEN.bot.cornerSpeed) slow++;
  return slow / n;
}

/** Generate, run the bot, fix the length once, and reroll until the track passes. */
export function generateValidated(date: string, firstReroll = 0): Validation {
  const B = GEN.bot;
  const log: string[] = [];
  for (let reroll = firstReroll; reroll < firstReroll + B.maxRerolls; reroll++) {
    let scale = 1;
    for (let pass = 0; pass < 2; pass++) {
      let track: Track;
      try {
        track = generateTrack(date, reroll, scale);
      } catch (e) {
        log.push(`reroll ${reroll}: ${e instanceof Error ? e.message : String(e)}`);
        break;
      }
      const corners = cornerShare(track);
      const need = B.minCorners[0] + (B.minCorners[1] - B.minCorners[0]) * track.settings.difficulty;
      if (corners < need) {
        log.push(`reroll ${reroll}: dull (corners on ${Math.round(corners * 100)} % of it)`);
        break;
      }
      const { res, repaired } = repairAndRun(track);
      const s = res.state;
      const target = track.settings.targetSeconds;
      if (!res.clean) {
        log.push(`reroll ${reroll}: bot ${!res.finished ? 'did not finish' : `missed ${s.missed} gates, crashed ${s.crashes}×, fell ${s.falls}×`}`);
        break;
      }
      if (repaired > 0) log.push(`reroll ${reroll}: moved ${repaired} gate${repaired > 1 ? 's' : ''} towards the bot's line`);
      const ratio = res.time / target;
      const inRange = res.time >= B.minSeconds && res.time <= B.maxSeconds && ratio >= B.tolerance[0] && ratio <= B.tolerance[1];
      if (inRange) {
        // Every shortcut must be skiable cleanly and actually save time.
        const notes: string[] = [];
        let shortcutsOk = true;
        const saves: number[] = [];
        track.shortcuts.forEach((sc, i) => {
          const r = runBotClean(createWorld(track), B.maxSeconds * 2, i);
          const save = res.time - r.time;
          saves.push(save);
          const clean = r.clean;
          if (!clean || save < B.shortcutMinSave || save > B.shortcutMaxSave) shortcutsOk = false;
          const how = !r.finished ? 'bot did not finish' : !clean ? `bot crashed ${r.state.crashes}×, fell ${r.state.falls}×, missed ${r.state.missed}` : `saves ${save.toFixed(2)} s`;
          notes.push(`shortcut ${i + 1} (${sc.kind}, ${Math.round(polyLength(sc.path))} m): ${how}`);
        });
        if (!shortcutsOk) {
          log.push(`reroll ${reroll}: shortcut check failed (${notes.join('; ')})`);
          break;
        }
        track.bot = { time: Math.round(res.time * 1000) / 1000, gates: track.gates.length };
        track.medals = medalTimes(res.time, saves);
        log.push(...notes);
        return { track, attempts: reroll - firstReroll + 1, log };
      }
      log.push(`reroll ${reroll} pass ${pass}: bot ${res.time.toFixed(2)} s vs target ${target} s`);
      scale *= target / res.time;
    }
  }
  throw new Error(`No valid track for ${date} after ${B.maxRerolls} attempts:\n${log.join('\n')}`);
}
