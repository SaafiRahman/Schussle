// Daily track generator: date → Track. Pure and deterministic (seeded PRNG, our own
// trig), no Node or browser APIs, so it can run anywhere. scripts/generate.ts writes
// the files; generateValidated() rerolls until the bot is happy.
//
// The route is built from sections (straights, sweepers, S-curves, hairpins) as a 2D
// polyline sampled by arc length. Shortcuts are straight lines cutting corners.
import { GEN, type ThemeConfig } from './genConfig.ts';
import { mountainName } from '../track/names.ts';
import { CAUTION_LEVELS, planLine, runBot, runBotClean } from './bot.ts';
import { medalTimes } from './medals.ts';
import type { SkyId, WindZone, Feature, GradeProfile, SetPiece, ThemeId, PowderPatch, Weather, CornerKind, EdgeSection, Gate, IceZone, Jump, Line, Obstacle, Polyline, Section, Shortcut, ShortcutKind, TerrainZone, Track, Twist, ZoneKind } from '../track/types.ts';
import { atan2, cos, hashString, mulberry32, sin } from '../sim/math.ts';
import { isClear } from '../track/weather.ts';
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
  berms: { s0: number; s1: number; outside: 1 | -1 }[]; // banked turning arcs
  forks: { s0: number; s1: number; alt: { x: number; z: number }[]; altSide: 1 | -1 }[]; // the other way round (dense points)
}

const CORNER_KINDS: CornerKind[] = ['straight', 'sweeper', 'scurve', 'hairpin', 'switchbacks', 'tightener', 'wiggle', 'berm', 'fork'];
/** Sections that turn through the fall line: walls both sides, no narrow or wide zones. */
const BIG_TURNS: CornerKind[] = ['hairpin', 'switchbacks', 'berm', 'fork'];

/** Evenly spaced resample of a dense path (exact uniform step ≈ approx). */
function resample(pts: { x: number; z: number }[], approx: number): Polyline {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.sqrt((pts[i].x - pts[i - 1].x) ** 2 + (pts[i].z - pts[i - 1].z) ** 2));
  const total = cum[cum.length - 1];
  const n = Math.max(2, Math.round(total / approx));
  const out: Polyline = { step: total / n, x: [], z: [] };
  let j = 1;
  for (let k = 0; k <= n; k++) {
    const d = (total * k) / n;
    while (j < pts.length - 1 && cum[j] < d) j++;
    const t = cum[j] > cum[j - 1] ? (d - cum[j - 1]) / (cum[j] - cum[j - 1]) : 0;
    out.x.push(r2(pts[j - 1].x + (pts[j].x - pts[j - 1].x) * t));
    out.z.push(r2(pts[j - 1].z + (pts[j].z - pts[j - 1].z) * t));
  }
  return out;
}

/** Lay out the route from sections. Returns null if it wanders too far or comes back on itself. */
function buildRoute(rand: () => number, diff: number, courseLength: number, theme: ThemeConfig, drift: number, halfWidth: number): RouteBuild | null {
  const R = GEN.route;
  const step = GEN.routeStep;
  const byDiff = (pair: number[]) => pair[0] + (pair[1] - pair[0]) * diff;
  const between = (a: number, b: number) => a + (b - a) * rand();
  const xs: number[] = [0];
  const zs: number[] = [-R.preStart];
  const hs: number[] = [0];
  const sections: Section[] = [];
  const berms: RouteBuild['berms'] = [];
  const forks: RouteBuild['forks'] = [];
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
  /** Follow a dense path that starts at the current point, emitting a sample every `step` metres. */
  const follow = (pts: { x: number; z: number }[]) => {
    let carry = 0; // distance walked since the last sample
    for (let i = 1; i < pts.length; i++) {
      const ax = pts[i - 1].x;
      const az = pts[i - 1].z;
      const L = Math.sqrt((pts[i].x - ax) ** 2 + (pts[i].z - az) ** 2);
      let at = 0;
      while (carry + (L - at) >= step) {
        at += step - carry;
        carry = 0;
        const t = at / L;
        const nx = ax + (pts[i].x - ax) * t;
        const nz = az + (pts[i].z - az) * t;
        th = atan2(nx - xs[xs.length - 1], nz - zs[zs.length - 1]);
        xs.push(nx);
        zs.push(nz);
        hs.push(th);
      }
      carry += L - at;
    }
  };
  const s = () => (xs.length - 1) * step;
  const x = () => xs[xs.length - 1];
  /** Sideways position relative to the day's drifting centre line. */
  const rel = () => x() - drift * zs[zs.length - 1];
  const section = (kind: CornerKind, build: () => void) => {
    const s0 = s();
    build();
    sections.push({ s0, s1: s(), kind });
  };
  /** Turn direction that heads back towards the middle when far out, else random. */
  const towardsMiddle = () => (Math.abs(rel()) > R.xSoft ? -Math.sign(rel()) : rand() < 0.5 ? -1 : 1);
  const awayOut = () => (Math.abs(rel()) > R.xSoft ? -Math.sign(rel()) : rand() < 0.5 ? -1 : 1) as 1 | -1;

  straight(R.preStart);
  const startS = s();
  section('straight', () => straight(R.startStraight));
  const endS = startS + courseLength - R.finishStraight;
  const W = R.weights as Record<CornerKind, number[]>;
  const weights = CORNER_KINDS.map((k) => byDiff(W[k]) * (theme.corners[k] ?? 1));
  const total = weights.reduce((a, b) => a + b, 0);
  let lastKind: CornerKind = 'straight';
  while (s() < endS) {
    let r = rand() * total;
    let kind: CornerKind = 'straight';
    for (let i = 0; i < CORNER_KINDS.length; i++) {
      if ((r -= weights[i]) <= 0) {
        kind = CORNER_KINDS[i];
        break;
      }
    }
    if (kind === lastKind && kind !== 'scurve') kind = kind === 'straight' ? 'sweeper' : 'straight'; // vary the rhythm
    if (kind === 'fork' && (forks.length >= R.maxForks || endS - s() < R.fork.length[1] + 40)) kind = 'sweeper';
    lastKind = kind;
    if (kind === 'straight') {
      section('straight', () => {
        arc(th * 0.6, 90);
        straight(between(R.straight.length[0], R.straight.length[1]));
      });
    } else if (kind === 'sweeper') {
      const dir = Math.abs(rel()) > R.xSoft ? -Math.sign(rel()) : th > 0.2 ? -1 : th < -0.2 ? 1 : towardsMiddle();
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
    } else if (kind === 'hairpin' || kind === 'berm') {
      // Hairpin: traverse away from the middle, turn hard through the fall line, traverse back.
      // Berm: the same with a wider, banked turn and shorter traverses.
      const out = awayOut();
      const C = kind === 'berm' ? R.berm : R.hairpin;
      const h = between(C.heading[0], C.heading[1]);
      section(kind, () => {
        arc(out * h, R.hairpin.entryRadius);
        straight(between(C.traverse[0], C.traverse[1]));
        const b0 = s();
        arc(-out * h, byDiff(C.radius));
        if (kind === 'berm' || rand() < theme.bermHairpins) berms.push({ s0: b0, s1: s(), outside: out });
        straight(between(C.traverse[0], C.traverse[1]));
      });
    } else if (kind === 'switchbacks') {
      // A stack of hairpins down a steep face.
      const C = R.switchbacks;
      let out = awayOut();
      const h = between(C.heading[0], C.heading[1]);
      const turns = Math.round(between(C.turns[0], C.turns[1]));
      section('switchbacks', () => {
        arc(out * h, R.hairpin.entryRadius);
        for (let k = 0; k < turns; k++) {
          straight(between(C.traverse[0], C.traverse[1]));
          const b0 = s();
          arc(-out * h, byDiff(C.radius));
          if (rand() < theme.bermHairpins) berms.push({ s0: b0, s1: s(), outside: out });
          out = -out as 1 | -1;
        }
        straight(between(C.traverse[0], C.traverse[1]));
      });
    } else if (kind === 'tightener') {
      // Opens wide, then keeps tightening.
      const C = R.tightener;
      const dir = th > 0.2 ? -1 : th < -0.2 ? 1 : towardsMiddle();
      const a = th;
      const final = dir * between(C.heading[0], C.heading[1]);
      section('tightener', () => {
        arc(a + (final - a) * 0.3, C.radii[0]);
        arc(a + (final - a) * 0.65, C.radii[1]);
        arc(final, C.radii[2] * between(0.9, 1.1));
      });
    } else if (kind === 'wiggle') {
      const C = R.wiggle;
      const n = Math.round(between(C.arcs[0], C.arcs[1]));
      let dir = th > 0 ? -1 : 1;
      const base = th * 0.3;
      section('wiggle', () => {
        for (let k = 0; k < n; k++) {
          arc(base + dir * between(C.heading[0], C.heading[1]), byDiff(C.radius));
          dir = -dir;
        }
      });
    } else {
      // Fork: the course splits round an outcrop. The route bows out one side (long, groomed);
      // the other way bows less the other side (shorter, ungroomed).
      const C = R.fork;
      section('fork', () => {
        arc(th * 0.3, 70);
        const s0 = s();
        const L = between(C.length[0], C.length[1]);
        const A = between(C.bow[0], C.bow[1]);
        const Aalt = A * between(C.altBow[0], C.altBow[1]);
        const side = (rel() > 20 ? -1 : rel() < -20 ? 1 : rand() < 0.5 ? -1 : 1) as 1 | -1; // the route bows towards the middle
        const dx = sin(th);
        const dz = cos(th);
        const bx = x();
        const bz = zs[zs.length - 1];
        const dense = (amp: number) => {
          const pts: { x: number; z: number }[] = [];
          const N = Math.ceil(L / 0.5);
          for (let i = 0; i <= N; i++) {
            const t = i / N;
            const q = sin(3.14159265 * t);
            const o = amp * q * q;
            pts.push({ x: bx + dx * L * t + dz * o, z: bz + dz * L * t - dx * o });
          }
          return pts;
        };
        follow(dense(side * A));
        forks.push({ s0, s1: s(), alt: dense(-side * Aalt), altSide: -side as 1 | -1 });
      });
    }
    if (Math.abs(rel()) > R.xMax) return null;
  }
  section('straight', () => {
    arc(0, 80);
    straight(R.finishStraight);
  });
  const finishS = s();
  straight(R.runOut);

  // Parts of the route that aren't neighbours along it must keep their corridors apart.
  const reach = halfWidth + GEN.terrain.bank;
  const minSep = 2 * reach + R.separation;
  const gapSamples = Math.ceil((3 * minSep) / step);
  for (let i = 0; i < xs.length; i += 2) {
    for (let j = i + gapSamples; j < xs.length; j += 2) {
      const dx = xs[i] - xs[j];
      const dz = zs[i] - zs[j];
      if (dx * dx + dz * dz < minSep * minSep) return null;
    }
  }
  // The other way round a fork must keep clear of every other part of the route too.
  const altSep = halfWidth + R.fork.altHalfWidth + 2 * GEN.terrain.bank;
  for (const f of forks) {
    for (let k = 0; k < f.alt.length; k += 8) {
      for (let j = 0; j < xs.length; j += 2) {
        const sj = j * step;
        if (sj > f.s0 - 2 * minSep && sj < f.s1 + 2 * minSep) continue;
        if ((f.alt[k].x - xs[j]) ** 2 + (f.alt[k].z - zs[j]) ** 2 < altSep * altSep) return null;
      }
    }
  }
  return { route: { step, x: xs.map(r2), z: zs.map(r2) }, heading: hs, sections, startS, finishS, berms, forks };
}

/** The day's theme: weighted by the date, never one used in the last `avoidDays` days (a chain from the epoch). */
const themeCache = new Map<string, ThemeId>();
export function pickTheme(date: string): ThemeId {
  const T = GEN.themes;
  if (date < T.epoch) return 'classic';
  if (GEN.planned[date]) return GEN.planned[date] as ThemeId;
  if (date >= T.from18 && isChaos(date)) return 'chaos';
  const cached = themeCache.get(date);
  if (cached) return cached;
  const ids = Object.keys(T.list) as ThemeId[];
  const recent: ThemeId[] = [];
  let d = T.epoch;
  let pick: ThemeId = 'classic';
  for (let guard = 0; guard < 5000; guard++) {
    if (d >= T.from18 && isChaos(d)) { // Sundays aren't part of the chain
      d = nextDate(d);
      continue;
    }
    const known = themeCache.get(d);
    if (known) pick = known;
    else {
      const r = mulberry32(hashString(`${d}:theme`))();
      const ok = ids.filter((id) => T.list[id].weight > 0 && !recent.includes(id) && d >= (T.list[id].from ?? ''));
      const tot = ok.reduce((a, id) => a + T.list[id].weight, 0);
      let x = r * tot;
      pick = ok[ok.length - 1];
      for (const id of ok) if ((x -= T.list[id].weight) <= 0) { pick = id; break; }
      themeCache.set(d, pick);
    }
    if (d === date) return pick;
    recent.push(pick);
    if (recent.length > T.avoidDays) recent.shift();
    d = nextDate(d);
  }
  return pick;
}
const isChaos = (date: string) => GEN.weekdays[weekdayOf(date)].twist === 'chaos';
function nextDate(date: string): string {
  const [y, m, dd] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, dd + 1));
  return t.toISOString().slice(0, 10);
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
  if (chaos && date >= GEN.themes.from18) {
    const [y, m, d] = date.split('-').map(Number);
    const week = Math.floor(Date.UTC(y, m - 1, d) / (7 * 86400000));
    return { ...GEN.storms[week % GEN.storms.length] };
  }
  if (chaos) return { ...W.chaos[Math.floor(r() * W.chaos.length) % W.chaos.length] };
  const snow = r() < W.snowChance;
  const blizzard = snow && r() < W.blizzardChance[0] + (W.blizzardChance[1] - W.blizzardChance[0]) * diff;
  const w: Weather = { snowfall: blizzard ? 'blizzard' : snow ? 'snow' : 'none', fog: r() < W.fogChance, night: r() < W.nightChance };
  if (date >= GEN.themes.from18 && r() < GEN.wind.chance) w.wind = true;
  return w;
}

/** The light on a clear day: from the date and the day's theme. */
function pickSky(date: string, theme: ThemeConfig): SkyId {
  const list = Object.entries(theme.skies ?? GEN.skies) as [SkyId, number][];
  let x = mulberry32(hashString(`${date}:sky`))() * list.reduce((a, [, w]) => a + w, 0);
  for (const [id, w] of list) if ((x -= w) <= 0) return id;
  return 'blue';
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
  const themeId = pickTheme(date);
  const theme = GEN.themes.list[themeId];
  if ((date >= GEN.themes.from18 || GEN.planned[date]) && isClear(weather)) weather.sky = GEN.plannedSky[date] ?? pickSky(date, theme);
  const pickIn = (pair: [number, number]) => Math.round(pair[0] + (pair[1] - pair[0]) * rand());
  const drift = between(-1, 1) * GEN.route.drift * theme.drift;
  const T = GEN.terrain;
  const HW = r2(byDiff(T.pisteHalfWidth) * theme.width);

  // --- Route: try layouts until one fits (stays near the middle, doesn't fold onto itself).
  let built: RouteBuild | null = null;
  for (let tries = 0; tries < 40 && !built; tries++) built = buildRoute(rand, diff, courseLength, theme, drift, HW);
  if (!built) throw new Error(`no route layout fits for ${date}`);
  const { route, heading, sections, startS, finishS, berms, forks } = built;
  const step = route.step;
  const routeLen = polyLength(route);
  const idx = (s: number) => Math.max(0, Math.min(heading.length - 1, Math.round(s / step)));
  const at = (s: number) => polyAt(route, s, newHit());
  const inHairpin = (s: number, margin: number) =>
    sections.some((sec) => BIG_TURNS.includes(sec.kind) && s > sec.s0 - margin && s < sec.s1 + margin);
  const inFork = (s0: number, s1: number, margin: number) => forks.some((f) => s0 < f.s1 + margin && s1 > f.s0 - margin);

  // --- Terrain zones: forest trail, mogul field, open bowl, narrow chute, ridge.
  const Z = GEN.zones;
  const zones: TerrainZone[] = [];
  const zoneKinds = Object.keys(Z.kinds) as ZoneKind[];
  const zoneWeights = zoneKinds.map((k) => (diff >= Z.kinds[k].minDifficulty || (theme.zones[k] ?? 1) > 1.5 ? byDiff(Z.kinds[k].weight) * (theme.zones[k] ?? 1) : 0));
  const zoneTotal = zoneWeights.reduce((a, b) => a + b, 0);
  const zoneCount = Math.max(0, Math.round(byDiff(Z.count) + theme.zoneCount + between(-1, 1)));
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
    if (attempt > 0 && (attempt < 25 || themeId === 'chaos') && kind !== 'grove' && !(kind === 'pipe' && themeId === 'halfpipe') && zones.some((z) => z.kind === kind)) continue; // prefer variety (Redwood days want several groves)
    const half = r2(HW * Z.kinds[kind].width);
    // Try a few spots for this kind before picking another.
    for (let spot = 0; spot < 15; spot++) {
      const len = Math.round(between(Z.length[0], Z.length[1]));
      const s0 = Math.round(between(startS + Z.clearStart, finishS - Z.clearFinish - len));
      const s1 = s0 + len;
      if (s1 > finishS - Z.clearFinish) continue;
      if (zones.some((z) => s0 < z.s1 + Z.gap && s1 > z.s0 - Z.gap)) continue;
      // Narrow or wide zones don't go on hairpins (too brutal / no room between the legs).
      if (kind !== 'forest' && kind !== 'moguls' && sections.some((sec) => BIG_TURNS.includes(sec.kind) && s0 < sec.s1 + 30 && s1 > sec.s0 - 30)) continue;
      if (inFork(s0, s1, 40)) continue;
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
  const shortcutCount = Math.max(0, Math.round(byDiff(S.count)) + theme.shortcuts - forks.length);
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
      if (inFork(s0, s1, S.gap)) continue;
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
      for (const f of forks) {
        for (let k = 0; k < f.alt.length && clear; k += 6) {
          const t = Math.max(0, Math.min(1, ((f.alt[k].x - p0.x) * cx + (f.alt[k].z - p0.z) * cz) / (c * c)));
          if ((p0.x + cx * t - f.alt[k].x) ** 2 + (p0.z + cz * t - f.alt[k].z) ** 2 < (HW + 12) ** 2) clear = false;
        }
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
  if (spans.length + forks.length < S.minCount) throw new Error(`only ${spans.length + forks.length} shortcut(s)`);
  const allSpans: { s0: number; s1: number; fork?: (typeof forks)[number] }[] = [...spans, ...forks.map((f) => ({ s0: f.s0, s1: f.s1, fork: f }))];
  allSpans.sort((p, q) => p.s0 - q.s0);
  for (const sp of allSpans) {
    if (sp.fork) {
      const path = resample(sp.fork.alt, step);
      const len = polyLength(path);
      const halfWidth = GEN.route.fork.altHalfWidth;
      shortcuts.push({ kind: 'fork', path, s0: sp.s0, s1: sp.s1, halfWidth, depth: 0, decide: lineAt(path, len / 2, halfWidth + 6) });
      continue;
    }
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
    const halfWidth = S.halfWidth[kind as "trees" | "gully" | "cliff"];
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
  // Staircases first: they need the long straight stretches.
  const ST = GEN.steps;
  const stepS: number[] = []; // arc positions of their edges
  const stairs = theme.steps ? pickIn(theme.steps) : 0;
  for (let attempt = 0, made = 0; attempt < (theme.steps?.[0] ? 600 : 120) && made < stairs; attempt++) {
    const n = Math.round(between(ST.count[0], ST.count[1]));
    const gapM = between(ST.spacing[0], ST.spacing[1]);
    const s0 = between(startS + 90, finishS - 110 - n * gapM);
    const s1 = s0 + (n - 1) * gapM;
    if (s1 + gapM > finishS - 60 || inFork(s0 - 20, s1 + gapM, 20)) continue;
    if (stepS.some((k) => k > s0 - 90 && k < s1 + 90)) continue;
    if (zones.some((z) => z.kind !== 'forest' && z.kind !== 'bowl' && s0 - 20 < z.s1 && s1 + gapM > z.s0)) continue;
    if (shortcuts.some((sc) => [sc.s0, sc.s1].some((q) => q > s0 - ST.clear && q < s1 + ST.clear))) continue;
    let ok = true;
    const a = idx(s0 - 12);
    for (let i = a; i <= idx(s1 + 30) && ok; i++) if (Math.abs(heading[i]) > ST.maxHeading || Math.abs(heading[i] - heading[a]) > ST.maxTurn) ok = false;
    if (!ok) continue;
    for (let k = 0; k < n; k++) {
      const p = at(s0 + k * gapM);
      jumps.push({
        x: r2(p.x), z: r2(p.z), dx: r4(p.dx), dz: r4(p.dz),
        width: r2(2 * HW), length: r2(gapM - 4), height: r2(between(ST.height[0], ST.height[1])), kind: 'drop',
      });
      stepS.push(s0 + k * gapM);
    }
    made++;
  }
  if (theme.steps && theme.steps[0] > 0 && stepS.length < ST.minDrops) throw new Error('no room for the staircases');
  const steps = jumps.splice(0); // (the kickers below count on being first in the list)
  const kickerS: number[] = []; // arc positions of the kickers' lips
  const jumpCount = Math.max(1, Math.round(byDiff(J.count) + theme.jumps + between(-1, 1)));
  const jumpHeight = r2(byDiff(J.height));
  const spots: number[] = [];
  for (let s = startS + 90; s < finishS - 80; s += 10) {
    if (shortcuts.some((sc) => Math.abs(s - sc.s0) < J.shortcutClear || Math.abs(s - sc.s1) < J.shortcutClear)) continue;
    const zk = zoneAt(s, 40);
    if (zk === 'moguls' || zk === 'ridge' || zk === 'chute' || zk === 'pipe') continue;
    if (inFork(s, s, 30) || stepS.some((k) => Math.abs(k - s) < ST.clear + 15)) continue;
    const a = idx(s - jumpHeight * J.lengthPerHeight - 4);
    const b = idx(s + J.straightAfter);
    let ok = true;
    for (let i = a; i <= b && ok; i++) {
      if (Math.abs(heading[i]) > (theme.jumpHeading ?? J.maxHeading) || Math.abs(heading[i] - heading[a]) > J.maxTurn) ok = false;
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
  if (kickerS.length < (theme.minJumps ?? J.minCount)) throw new Error(`only ${kickerS.length} ramp(s)`);
  // Gap jumps: some kickers get a pit after the lip. They need a long straight run-out.
  const F = GEN.features;
  const gapCount = pickIn(theme.gaps);
  const gapAfter = new Map<number, number>(); // kicker lip s → metres of pit + landing after it
  for (let k = 0; k < jumps.length && gapAfter.size < gapCount; k++) {
    const j = jumps[k];
    const ks = kickerS[k];
    const gap = r2(between(F.gap.length[0], F.gap.length[1]));
    const a = idx(ks);
    const b = idx(ks + gap + F.gap.minAfter);
    if (ks + gap + F.gap.minAfter > finishS - 30) continue;
    let ok = true;
    for (let i = a; i <= b && ok; i++) if (Math.abs(heading[i] - heading[a]) > J.maxTurn) ok = false;
    if (!ok) continue;
    j.kind = 'gap';
    j.gap = gap;
    j.depth = F.gap.depth;
    j.height = r2(Math.max(j.height, jumpHeight));
    j.length = r2(j.height * J.lengthPerHeight);
    gapAfter.set(ks, gap);
  }
  // Finish style: a kicker into the finish, or a frozen lake to run out on.
  let finishStyle: 'plain' | 'jump' | 'lake' = 'plain';
  {
    const fw = theme.finish;
    let r = rand() * (fw.plain + fw.jump + fw.lake);
    finishStyle = (r -= fw.plain) <= 0 ? 'plain' : (r -= fw.jump) <= 0 ? 'jump' : 'lake';
    if (finishStyle === 'jump') {
      const ls = finishS - F.finishJump.before;
      const p = at(ls);
      const h = F.finishJump.height;
      jumps.push({ x: r2(p.x), z: r2(p.z), dx: r4(p.dx), dz: r4(p.dz), width: J.width, length: r2(h * J.lengthPerHeight), height: h, kind: 'kicker' });
      kickerS.push(ls);
    }
  }
  jumps.push(...steps);
  const lips = [...kickerS, ...stepS]; // everything that sends you flying off the main route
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
  const offset = byDiff(G.offset) * theme.gateOffset;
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
    const js = lips.find((k) => s > k - G.clearBeforeJump && s < k + clearAfter + (gapAfter.get(k) ?? 0));
    if (js !== undefined) {
      s = js + clearAfter + (gapAfter.get(js) ?? 0);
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
  if (finishStyle === 'lake') ice.push({ s0: Math.round(finishS - F.lake.before), s1: Math.round(Math.min(routeLen, finishS + F.lake.after)) });

  // --- Rollers: humps straight across the piste, on steady stretches.
  const features: Feature[] = [];
  const rollerCount = pickIn(theme.rollers);
  for (let attempt = 0; attempt < 60 && features.length < rollerCount; attempt++) {
    const RL = F.rollers;
    const len = Math.round(between(RL.length[0], RL.length[1]));
    const s0 = Math.round(between(startS + 70, finishS - 60 - len));
    const s1 = s0 + len;
    if (s1 > finishS - 60) continue;
    let ok = true;
    for (let i = idx(s0); i <= idx(s1) && ok; i++) if (Math.abs(heading[i] - heading[idx(s0)]) > RL.maxTurn) ok = false;
    if (!ok) continue;
    if (lips.some((k) => k > s0 - 45 && k < s1 + 50 + (gapAfter.get(k) ?? 0))) continue;
    if (inFork(s0, s1, 30) || shortcuts.some((c) => s0 < c.s0 + 30 && s1 > c.s0 - 30)) continue;
    const zk = zoneAt(s0, 20) ?? zoneAt(s1, 20);
    if (zk === 'moguls' || zk === 'ridge' || zk === 'pipe') continue;
    if (features.some((f) => s0 < f.s1 + 40 && s1 > f.s0 - 40)) continue;
    const wave = r2(between(RL.wave[0], RL.wave[1]));
    // Whole waves, so the run ends on flat snow.
    const waves = Math.max(2, Math.round(len / wave));
    features.push({ kind: 'rollers', s0, s1: r2(s0 + waves * wave), height: r2(between(RL.height[0], RL.height[1])), wave });
  }
  for (const b of berms) features.push({ kind: 'berm', s0: Math.round(b.s0), s1: Math.round(b.s1), outside: b.outside, tilt: r2(between(GEN.route.berm.tilt[0], GEN.route.berm.tilt[1])) });
  features.sort((p, q) => p.s0 - q.s0);

  // --- Windy stretches (and on Sundays lightning, which finds you in the air: Track.lightning).
  const winds: WindZone[] = [];
  if (weather.wind) {
    const W = GEN.wind;
    const count = (chaos ? W.count : W.countWeek) as [number, number];
    const n = pickIn(count);
    let dir: 1 | -1 = rand() < 0.5 ? -1 : 1;
    // Across, from behind and in your face, in any order: a Sunday has all three. Any more are drawn.
    const kinds = ['across', 'tail', 'head'];
    for (let i = 2; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
    }
    for (let attempt = 0; attempt < 80 && winds.length < n; attempt++) {
      const len = Math.round(between(W.length[0], W.length[1]));
      // The first ones catch you on a jump, the rest are anywhere.
      const lip = attempt < 12 && lips.length > 0 ? lips[Math.floor(rand() * lips.length)] : null;
      const s0 = Math.round(lip !== null ? lip - between(25, 45) : between(startS + 70, finishS - 50 - len));
      const s1 = s0 + len;
      if (s0 < startS + 60 || s1 > finishS - 40) continue;
      if (winds.some((w) => s0 < w.s1 + W.apart && s1 > w.s0 - W.apart)) continue;
      if (zones.some((z) => (z.kind === 'ridge' || z.kind === 'grove') && s0 < z.s1 && s1 > z.s0)) continue;
      const kind = kinds[winds.length] ?? (rand() < 0.5 ? 'across' : rand() < 0.5 ? 'tail' : 'head');
      // No headwind before a gap jump: it would drop you in the pit.
      if (kind === 'head' && [...gapAfter.keys()].some((k) => k > s0 - 10 && k < s1 + 60)) continue;
      if (kind === 'across') {
        winds.push({ s0, s1, dir, speed: r2(between(W.speed[0], W.speed[1])) });
        dir = -dir as 1 | -1;
      } else winds.push({ s0, s1, dir: 0, speed: 0, along: kind === 'tail' ? r2(between(W.tail[0], W.tail[1])) : -r2(between(W.head[0], W.head[1])) });
    }
    winds.sort((p, q) => p.s0 - q.s0);
    if (winds.length < count[0]) throw new Error(`only ${winds.length} windy stretch(es)`);
  }
  // --- Steepness along the run: pitches of steep and flat snow (by z, the fall line).
  const P = GEN.profile;
  const baseGrade = r2(byDiff(T.grade) * 1000) / 1000;
  const zFirst = route.z[0] - 60;
  const zLast = route.z[route.z.length - 1] + 60;
  const nKnots = Math.ceil((zLast - zFirst) / P.knot) + 1;
  const raw: number[] = new Array(nKnots).fill(baseGrade);
  const zStart = at(startS).z + P.calmStart;
  const zFinish = at(finishS).z;
  for (let z = zStart; z < zFinish - 30; ) {
    const len = between(P.length[0], P.length[1]);
    const r = rand();
    const mul = r < theme.pitches.steep ? between(P.steep[0], P.steep[1]) : r < theme.pitches.steep + theme.pitches.flat ? between(P.flat[0], P.flat[1]) : between(0.9, 1.1);
    for (let k = 0; k < nKnots; k++) {
      const zk = zFirst + k * P.knot;
      if (zk >= z && zk < Math.min(z + len, zFinish - 20)) raw[k] = baseGrade * mul;
    }
    z += len;
  }
  if (finishStyle === 'lake') {
    const zl = at(finishS - F.lake.before + 20).z;
    for (let k = 0; k < nKnots; k++) if (zFirst + k * P.knot >= zl) raw[k] = P.lakeGrade;
  }
  const smoothG = raw.map((_, k) => {
    let sum = 0;
    let n = 0;
    for (let q = Math.max(0, k - P.smooth); q <= Math.min(nKnots - 1, k + P.smooth); q++) {
      sum += raw[q];
      n++;
    }
    return Math.round((sum / n) * 1000) / 1000;
  });
  const profile: GradeProfile = { z0: Math.round(zFirst), step: P.knot, grade: smoothG };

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
        if (inFork(q, q, 40)) return 'wall';
        if (finishStyle === 'lake' && q > finishS - F.lake.before - 20) return 'wall';
        const zk = zoneAt(q);
        return zk === 'ridge' ? 'drop' : zk === 'pipe' || zk === 'forest' || zk === 'bowl' || zk === 'chute' || zk === 'grove' ? 'wall' : null;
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

  if (themeId === 'chaos') {
    const has = [
      ...(['pipe', 'moguls', 'ridge', 'chute', 'grove'] as ZoneKind[]).map((k) => zones.some((z) => z.kind === k)),
      gapAfter.size > 0, stepS.length > 0, features.some((f) => f.kind === 'rollers'), berms.length > 0, forks.length > 0,
    ].filter(Boolean).length;
    if (has < GEN.chaosKinds) throw new Error(`not chaotic enough (${has} kinds of thing)`);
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
      grade: baseGrade,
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
      pipeHeight: T.pipeHeight,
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
    theme: themeId,
    profile,
    features,
    setPieces: [],
    ...(winds.length ? { wind: winds } : {}),
    ...(weather.thunder ? { lightning: { air: Math.round(GEN.lightning.air * 60) } } : {}),
    finishStyle,
    bot: { time: 0, gates: gates.length },
  };
  track.obstacles = placeObstacles(track, rand);
  addSetPieces(track, rand, theme);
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
  const hitO = newHit();
  const Z17 = GEN.zones;
  const redwoodDay = track.theme === 'redwood';
  // Redwoods placed so far, on a 10 m grid: trunks keep `grove.spacing` metres of snow between them.
  const big = new Map<number, number[]>();
  const bkey = (cx: number, cz: number) => (cx + 32768) * 65536 + (cz + 32768);
  const addBig = (x: number, z: number, r: number) => {
    const k = bkey(Math.floor(x / 10), Math.floor(z / 10));
    let l = big.get(k);
    if (!l) big.set(k, (l = []));
    l.push(x, z, r);
  };
  const bigNear = (x: number, z: number, r: number) => {
    const cx = Math.floor(x / 10);
    const cz = Math.floor(z / 10);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const l = big.get(bkey(cx + i, cz + j));
      if (!l) continue;
      for (let k = 0; k < l.length; k += 3) if ((l[k] - x) ** 2 + (l[k + 1] - z) ** 2 < (l[k + 2] + r + Z17.grove.spacing) ** 2) return true;
    }
    return false;
  };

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
      const offDensity = O.offPisteDensity;
      let density = onPiste ? pisteDensity : offDensity;
      // Terrain zones: ridges are bare, chutes have only rocks on the walls, forests are dense
      // trees right up to a clear trail, bowls are open, mogul fields have nothing on the piste.
      const zone = world.zones.at(hit.s);
      const zw = (k: ZoneKind) => world.zones.weight(k, hit.s);
      if (zw('ridge') > 0.05) continue;
      let zoneTrees = false;
      let zoneRocks = false;
      let redwood = false;
      // Redwood grove: giant trees right on the piste.
      if (zone === 'grove' && onPiste) {
        density = Z17.grove.density;
        zoneTrees = true;
        redwood = true;
      } else if (!onPiste && (zone === 'grove' || redwoodDay) && kindRoll > O.rockShare && sizeRoll < Z17.redwoodShare) redwood = true;
      if (zone === 'pipe' && dRoute < half + 5) continue; // nothing on the walls or the lip
      if (zone === 'chute' || zone === 'forest' || zone === 'moguls') {
        if (onPiste && !redwood) continue;
        if (zone === 'chute') zoneRocks = true;
        if (zone === 'forest') {
          density *= GEN.zones.forestDensity;
          zoneTrees = true;
        }
      }
      if (zone === 'bowl') density *= GEN.zones.bowlDensity;
      // Sparse on the shoulder before a drop, so the edge stays open (and dangerous).
      if (density === offDensity && world.beyondEdge(x, z) > -1e8) density *= O.shoulderShare;
      let treesOnly = false;
      let blocked = false;
      let outcrop = false;
      for (let i = 0; i < track.shortcuts.length; i++) {
        const sc = track.shortcuts[i];
        const h = world.nearShortcut(i, x, z, hitS);
        if (h.s <= 0 || h.s >= polyLength(sc.path)) continue;
        if (sc.kind === 'fork') {
          if (h.d <= sc.halfWidth + 2) blocked = true;
          else if (!onPiste) {
            // Between the two ways round: a rocky, wooded outcrop.
            const legGap = world.nearRoute(h.x, h.z, hitO).d;
            if (dRoute + h.d < legGap + 4) {
              density = Math.max(density, O.offPisteDensity * 2.5);
              outcrop = true;
            }
          }
          continue;
        }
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
      if (treesOnly || outcrop) redwood = false;
      const rock = !redwood && (zoneRocks || (!treesOnly && !zoneTrees && kindRoll < (outcrop ? 0.5 : O.rockShare)));
      const r = redwood
        ? Z17.grove.radius[0] + (Z17.grove.radius[1] - Z17.grove.radius[0]) * heightRoll
        : rock ? between(O.rockRadius[0], O.rockRadius[1]) : O.treeRadius[0] + (O.treeRadius[1] - O.treeRadius[0]) * sizeRoll;
      // Giant trunks keep their distance from each other (and nothing else grows right against them).
      if (bigNear(x, z, r)) continue;
      const nearPiste = dRoute < half + 3;
      if (nearPiste && (x - startP.x) ** 2 + (z - startP.z) ** 2 < O.startClear ** 2) continue;
      if (nearPiste && (x - finishP.x) ** 2 + (z - finishP.z) ** 2 < O.finishClear ** 2) continue;
      if (
        track.jumps.some((j) => {
          const u = (x - j.x) * j.dx + (z - j.z) * j.dz;
          const v = (x - j.x) * j.dz - (z - j.z) * j.dx;
          return Math.abs(v) < j.width / 2 + 4 && u > -j.length - 6 && u < 45 + (j.gap ?? 0);
        })
      ) continue;
      if (lineDist(x, z) < lineClearance + r) continue;
      if (world.beyondEdge(x, z) > -r) continue; // nothing grows on the cliff face

      if (redwood) addBig(x, z, r);
      out.push({
        x: r2(x),
        z: r2(z),
        r: r2(r),
        kind: rock ? 'rock' : 'tree',
        h: redwood ? Z17.grove.height : rock ? r2(O.rockHeight[0] + (O.rockHeight[1] - O.rockHeight[0]) * heightRoll) : O.treeHeight,
      });
    }
  }
  return out;
}

/**
 * Things to look at, placed once the course is done: a signpost where a fork splits and a chairlift
 * beside the course. Their posts and towers are obstacles.
 */
function addSetPieces(track: Track, rand: () => number, theme: ThemeConfig): void {
  const F = GEN.features;
  const world = createWorld(track);
  const between = (a: number, b: number) => a + (b - a) * rand();
  const pieces: SetPiece[] = [];
  const extra: Obstacle[] = [];
  const hit = newHit();
  const hit2 = newHit();
  const clearAround = (x: number, z: number, r: number) => {
    track.obstacles = track.obstacles.filter((o) => (o.x - x) ** 2 + (o.z - z) ** 2 > (o.r + r) ** 2);
  };
  const offCourse = (x: number, z: number, margin: number) => {
    const r = world.nearRoute(x, z, hit2);
    if (r.d < world.zones.halfWidth(r.s) + margin) return false;
    return !track.shortcuts.some((sc, i) => {
      const h = world.nearShortcut(i, x, z, hit2);
      return h.d < sc.halfWidth + margin && h.s > 0 && h.s < polyLength(sc.path);
    });
  };

  // Fork signpost: on the nose of the outcrop, where the two ways have parted.
  for (const sc of track.shortcuts) {
    if (sc.kind !== 'fork') continue;
    const len = polyLength(sc.path);
    for (let d = 4; d < len / 2; d += 2) {
      const p = polyAt(sc.path, d, newHit());
      const r = world.nearRoute(p.x, p.z, hit);
      if (r.d < world.zones.halfWidth(r.s) + sc.halfWidth + 6) continue;
      const mx = (p.x + r.x) / 2;
      const mz = (p.z + r.z) / 2;
      pieces.push({ kind: 'forkSign', x: r2(mx), z: r2(mz), dx: r4(r.dx), dz: r4(r.dz) });
      clearAround(mx, mz, 3);
      extra.push({ x: r2(mx), z: r2(mz), r: 0.35, kind: 'pylon', h: 3 });
      break;
    }
  }

  // A chairlift: a straight line of towers beside the course, from near the top to near the bottom.
  if (rand() < theme.lift) {
    const L = F.lift;
    const side = rand() < 0.5 ? -1 : 1;
    const off = between(L.offset[0], L.offset[1]) + track.terrain.pisteHalfWidth;
    const a = polyAt(track.route, track.startS + 30, newHit());
    const b = polyAt(track.route, track.finishS - 10, newHit());
    const ax = a.x + side * off;
    const bx = b.x + side * off;
    const len = Math.sqrt((bx - ax) ** 2 + (b.z - a.z) ** 2);
    const n = Math.floor(len / L.spacing);
    let run: { x: number; z: number }[] = [];
    const flush = () => {
      if (run.length >= 2) pieces.push({ kind: 'lift', towers: run });
      run = [];
    };
    let total = 0;
    for (let k = 0; k <= n; k++) {
      const x = ax + ((bx - ax) * k) / n;
      const z = a.z + ((b.z - a.z) * k) / n;
      const ok = offCourse(x, z, L.clearance) && world.beyondEdge(x, z) < -4 && world.nearRoute(x, z, hit).d < track.terrain.valleyHalfWidth + 20;
      if (!ok) {
        flush();
        continue;
      }
      const prev = run[run.length - 1];
      if (prev) {
        // The cable must clear the snow between the towers.
        const h0 = world.height(prev.x, prev.z) + 10;
        const h1 = world.height(x, z) + 10;
        let clear = true;
        for (let t = 0.1; t < 1 && clear; t += 0.1) {
          const qx = prev.x + (x - prev.x) * t;
          const qz = prev.z + (z - prev.z) * t;
          if (world.height(qx, qz) > h0 + (h1 - h0) * t - 4) clear = false;
        }
        if (!clear) flush();
      }
      run.push({ x: r2(x), z: r2(z) });
      total++;
    }
    flush();
    if (total >= L.minTowers) {
      for (const pc of pieces) {
        if (pc.kind !== 'lift') continue;
        for (const t of pc.towers) {
          clearAround(t.x, t.z, 2.5);
          extra.push({ x: t.x, z: t.z, r: 0.5, kind: 'pylon', h: 11 });
        }
      }
    } else {
      for (let i = pieces.length - 1; i >= 0; i--) if (pieces[i].kind === 'lift') pieces.splice(i, 1);
    }
  }
  track.obstacles.push(...extra);
  track.setPieces = pieces;
}

/** Shared traits with an earlier day (0–5): theme, opening corners, terrain types, shortcut kinds, which way it swings. */
export function similarity(a: Track, b: Track): number {
  let score = 0;
  if (a.theme && a.theme === b.theme) score++;
  const opening = (t: Track) => t.sections.filter((x) => x.kind !== 'straight').slice(0, 3).map((x) => x.kind).join(',');
  if (opening(a) === opening(b)) score++;
  const zk = (t: Track) => new Set(t.zones.map((z) => z.kind));
  const za = zk(a);
  const zb = zk(b);
  const inter = [...za].filter((k) => zb.has(k)).length;
  const uni = new Set([...za, ...zb]).size;
  if (uni === 0 || inter / uni >= 0.6) score++;
  const sk = (t: Track) => t.shortcuts.map((c) => c.kind).sort().join(',');
  if (sk(a) === sk(b)) score++;
  // Which way the course swings at a quarter, half and three quarters of the way down.
  const swings = (t: Track) => [0.25, 0.5, 0.75].map((f) => {
    const p = polyAt(t.route, t.startS + (t.finishS - t.startS) * f, newHit());
    const st = polyAt(t.route, t.startS, newHit());
    return p.x - st.x > 15 ? 'R' : p.x - st.x < -15 ? 'L' : 'M';
  }).join('');
  if (swings(a) === swings(b)) score++;
  return score;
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
    const lightning = track.lightning;
    delete track.lightning; // the trees are cleared for the lines without the storm in the way
    clearBotLines(track, B.maxSeconds * 2);
    if (lightning) track.lightning = lightning; // (a line that flies too long counts as a crash: reroll)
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
export function generateValidated(date: string, firstReroll = 0, previous: Track[] = [], most = GEN.bot.maxRerolls): Validation {
  const B = GEN.bot;
  const log: string[] = [];
  for (let reroll = firstReroll; reroll < firstReroll + most; reroll++) {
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
      const themeCfg = GEN.themes.list[track.theme ?? 'classic'];
      const need = (B.minCorners[0] + (B.minCorners[1] - B.minCorners[0]) * track.settings.difficulty) * themeCfg.minCorners;
      if (corners < need) {
        log.push(`reroll ${reroll}: dull (corners on ${Math.round(corners * 100)}% of it)`);
        break;
      }
      const { res, repaired } = repairAndRun(track);
      const s = res.state;
      const target = track.settings.targetSeconds;
      if (!res.clean || s.pits > 0) {
        log.push(`reroll ${reroll}: bot ${!res.finished ? 'did not finish' : s.pits > 0 ? `landed in a gap jump's pit ${s.pits}×` : `missed ${s.missed} gates, crashed ${s.crashes}×, fell ${s.falls}×`}`);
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
          const clean = r.clean && r.state.pits === 0;
          // A fork is a second real way round: it may be a little faster or slower.
          const [lo, hi] = sc.kind === 'fork' ? B.forkSave : [B.shortcutMinSave, B.shortcutMaxSave];
          if (!clean || save < lo || save > hi) shortcutsOk = false;
          const how = !r.finished ? 'bot did not finish' : !clean ? `bot crashed ${r.state.crashes}×, fell ${r.state.falls}×, missed ${r.state.missed}` : `saves ${save.toFixed(2)} s`;
          notes.push(`shortcut ${i + 1} (${sc.kind}, ${Math.round(polyLength(sc.path))} m): ${how}`);
        });
        if (!shortcutsOk) {
          log.push(`reroll ${reroll}: shortcut check failed (${notes.join('; ')})`);
          break;
        }
        // Not too like the last few days.
        const worst = previous.reduce((m, p) => Math.max(m, similarity(track, p)), 0);
        if (worst >= GEN.similarity.maxScore) {
          log.push(`reroll ${reroll}: too like a recent day (${worst} shared traits)`);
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
  throw new Error(`No valid track for ${date} after ${most} attempts:\n${log.join('\n')}`);
}
