// The playable world built from a track file: terrain height, slope, snow type, route and
// obstacle lookups. Deterministic and Three.js-free, shared by game, bot and Node.
//
// The route is a 2D polyline (sampled by arc length) that may wind across the slope. The
// terrain is the mountain (base grade + bumps) with a benched corridor cut along the route:
// inside the piste the ground follows the route's own height (a smooth average of nearby
// centreline heights, so hairpins and traverses don't tilt you sideways), blending back into
// the mountain over `bank` metres. Past that: valley walls, or a shoulder and a cliff drop.
import type { GradeProfile, Line, Obstacle, Polyline, SnowKind, Track, ZoneKind } from '../track/types.ts';
import { clamp, cos, sin, smoothstep, valueNoise } from './math.ts';

/** Nearest point on a polyline. */
export interface PathHit {
  s: number; // arc position
  d: number; // distance from the centreline
  e: number; // signed across offset (+ = across vector (dz, -dx) side)
  x: number; // the nearest centreline point
  z: number;
  dx: number; // direction of travel there (unit)
  dz: number;
}

/** Wind on a skier: x, z = carried sideways (m/s); ax, az = pushed along the course (m/s²). */
export interface Wind {
  x: number;
  z: number;
  ax: number;
  az: number;
}

export interface World {
  track: Track;
  routeLength: number;
  /** Ground height including jump ramps. */
  height(x: number, z: number): number;
  /** Ground height without kicker ramps (the renderer draws those separately); includes drops. */
  heightBase(x: number, z: number): number;
  /** Ground slope (dh/dx, dh/dz) written into `out`. Jump lips don't spike it. */
  gradient(x: number, z: number, out: { x: number; z: number }): void;
  snowAt(x: number, z: number): SnowKind;
  /** Nearest point on the route (writes into and returns `out`). */
  nearRoute(x: number, z: number, out: PathHit): PathHit;
  /** Nearest point on shortcut i's path. */
  nearShortcut(i: number, x: number, z: number, out: PathHit): PathHit;
  /** Point and direction on the route at arc position s. */
  routeAt(s: number, out: PathHit): PathHit;
  /** How far (m) past a cliff edge (x, z) is: > 0 means over the drop. Very negative when there's no drop near. */
  beyondEdge(x: number, z: number): number;
  /** Calls `fn` for every obstacle whose cell is near (x, z). */
  forNearbyObstacles(x: number, z: number, fn: (o: Obstacle) => void): void;
  /** Piste half-width and terrain-type weights along the route. */
  zones: ZoneProfile;
  /** True on a kicker ramp or just past its lip (take-offs there keep their full launch). */
  onKicker(x: number, z: number): boolean;
  /** Mogul field weight (0…1) at (x, z): the legs keep the skis on the snow there. */
  moguls(x: number, z: number): number;
  /** Rollers weight (0…1) at (x, z): little hops, no landing boost (generator 16+). */
  rollers(x: number, z: number): number;
  /** Banked corner weight (0…1) at (x, z): more grip and a tighter turn (generator 16+). */
  bank(x: number, z: number): number;
  /** Wind at (x, z): how fast it carries you sideways (m/s, world x and z written into `out`). False: none here. */
  windAt(x: number, z: number, out: Wind): boolean;
  /** True over the pit of a gap jump (landing there is a hard landing). */
  inPit(x: number, z: number): boolean;
  /** The mountain's height along its fall line at z (the centreline height the course is benched to). */
  baseH(z: number): number;
}

export const newHit = (): PathHit => ({ s: 0, d: 0, e: 0, x: 0, z: 0, dx: 0, dz: 1 });

const EPS = 0.25;
const EDGE_BLEND = 30; // metres over which one edge section blends into the next
const DROP_SCALE = 6; // horizontal size (m) of the cliff's rounded lip and steep face
const CELL = 8; // obstacle grid cell size (m)
const PATH_CELL = 8; // polyline lookup grid cell size (m)
const PIPE_FLOOR = 0.4; // share of a halfpipe's half-width that is flat
const WIND_FADE = 18; // metres over which a windy stretch builds up and dies down
const FAR = 1e6; // distance reported when nothing is within the search radius
export const DROP_SIDE = 10; // drops fade out over this many metres to the side

export function polyLength(p: Polyline): number {
  return (p.x.length - 1) * p.step;
}

/** Point and direction at arc position s (clamped to the ends). */
export function polyAt(p: Polyline, s: number, out: PathHit): PathHit {
  const n = p.x.length - 1;
  const f = clamp(s / p.step, 0, n);
  const i = Math.min(n - 1, Math.floor(f));
  const t = f - i;
  const ax = p.x[i];
  const az = p.z[i];
  const bx = p.x[i + 1];
  const bz = p.z[i + 1];
  const len = Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az)) || 1;
  out.x = ax + (bx - ax) * t;
  out.z = az + (bz - az) * t;
  out.dx = (bx - ax) / len;
  out.dz = (bz - az) / len;
  out.s = f * p.step;
  out.d = 0;
  out.e = 0;
  return out;
}

/** Height along the fall line from a grade profile: the integral of the grade, linear between knots. */
export function profileHeight(grade: number, p: GradeProfile | undefined): (z: number) => number {
  if (!p || p.grade.length < 2) return (z) => -grade * z;
  const g = p.grade;
  const n = g.length;
  const H = new Float64Array(n);
  H[0] = -g[0] * p.z0;
  for (let k = 0; k < n - 1; k++) H[k + 1] = H[k] - (p.step * (g[k] + g[k + 1])) / 2;
  const zEnd = p.z0 + (n - 1) * p.step;
  return (z) => {
    if (z <= p.z0) return H[0] - g[0] * (z - p.z0);
    if (z >= zEnd) return H[n - 1] - g[n - 1] * (z - zEnd);
    const u = (z - p.z0) / p.step;
    const k = Math.min(n - 2, Math.floor(u));
    const t = u - k;
    return H[k] - p.step * (g[k] * t + ((g[k + 1] - g[k]) * t * t) / 2);
  };
}

/** Pit of a gap jump: 0 at the lip, `depth` in the middle, 0 again `gap` metres on. */
const pitShape = (u: number, gap: number) => {
  const q = sin((3.14159265 * u) / gap);
  return q * q;
};

export const ZONE_BLEND = 30; // metres over which a terrain zone blends in and out

/**
 * Mogul pattern at (x, z), before height and zone weight. Old tracks: a diagonal egg-crate of
 * bumps and dips (−1 … 1). 'bumps': only the raised half, squared so each bump fades smoothly into
 * flat snow (0 … 1), leaving diagonal lanes between them to weave through.
 */
export function mogulShape(shape: 'bumps' | undefined, spacing: number, x: number, z: number): number {
  if (shape !== 'bumps') {
    const k = 6.2831853 / (spacing * 1.4142136);
    return sin(k * (x + z)) * sin(k * (x - z));
  }
  // = (cos 2kz − cos 2kx) / 2: crests on a square grid `spacing` apart (x across, z down the
  // hill), flat lanes straight down and diagonally between them.
  const k = 3.14159265 / spacing;
  const p = sin(k * (x + z)) * sin(k * (x - z));
  return p > 0 ? p * p : 0;
}

const ZONE_KINDS: ZoneKind[] = ['forest', 'moguls', 'bowl', 'chute', 'ridge', 'grove', 'pipe'];

/** Piste half-width and terrain-type weights (0…1) at any arc position on the route. */
export interface ZoneProfile {
  halfWidth(s: number): number;
  weight(kind: ZoneKind, s: number): number;
  /** The zone covering arc position s (no blending), or null. */
  at(s: number): ZoneKind | null;
}

/** Precomputed per route sample, so lookups are cheap. */
export function zoneProfile(track: Track): ZoneProfile {
  const step = track.route.step;
  const n = track.route.x.length;
  const HW = track.terrain.pisteHalfWidth;
  const zones = track.zones ?? [];
  const hw = new Float64Array(n).fill(HW);
  const w = new Map<ZoneKind, Float64Array>(ZONE_KINDS.map((k) => [k, new Float64Array(n)]));
  for (let i = 0; i < n; i++) {
    const s = i * step;
    for (const z of zones) {
      const f = smoothstep(z.s0 - ZONE_BLEND / 2, z.s0 + ZONE_BLEND / 2, s) * (1 - smoothstep(z.s1 - ZONE_BLEND / 2, z.s1 + ZONE_BLEND / 2, s));
      if (f <= 0) continue;
      hw[i] += f * (z.halfWidth - HW);
      w.get(z.kind)![i] += f;
    }
  }
  const lookup = (a: Float64Array, s: number) => {
    const f = clamp(s / step, 0, n - 1);
    const i = Math.min(n - 2, Math.floor(f));
    return a[i] + (a[i + 1] - a[i]) * (f - i);
  };
  return {
    halfWidth: (s) => lookup(hw, s),
    weight: (kind, s) => lookup(w.get(kind)!, s),
    at(s) {
      for (const z of zones) if (s >= z.s0 && s < z.s1) return z.kind;
      return null;
    },
  };
}

/** Signed crossing of a Line by the move (x0,z0) → (x1,z1): fraction 0…1 along the move, or -1. */
export function crossLine(l: Line, x0: number, z0: number, x1: number, z1: number, out: { f: number; a: number }): boolean {
  const f0 = (x0 - l.x) * l.dx + (z0 - l.z) * l.dz;
  const f1 = (x1 - l.x) * l.dx + (z1 - l.z) * l.dz;
  if (!(f0 < 0 && f1 >= 0)) return false;
  const f = -f0 / (f1 - f0);
  const qx = x0 + (x1 - x0) * f;
  const qz = z0 + (z1 - z0) * f;
  const a = (qx - l.x) * l.dz - (qz - l.z) * l.dx; // offset along the line (across the course)
  if (Math.abs(a) > l.half) return false;
  out.f = f;
  out.a = a;
  return true;
}

/** Grid of polyline sample indices for fast nearest-point queries. */
class PathIndex {
  private readonly cells: (number[] | undefined)[] = []; // every cell from min to max, column by column
  private readonly rows: number;
  // The last question and its answer: the same point is asked about several times in a row.
  private lastX = NaN;
  private lastZ = NaN;
  private lastMax = NaN;
  private last = -1;
  readonly p: Polyline;
  // Cell range that holds any samples: rings outside it are empty and skipped.
  private minCx = Infinity;
  private maxCx = -Infinity;
  private minCz = Infinity;
  private maxCz = -Infinity;
  constructor(p: Polyline) {
    this.p = p;
    for (let i = 0; i < p.x.length; i++) {
      const cx = Math.floor(p.x[i] / PATH_CELL);
      const cz = Math.floor(p.z[i] / PATH_CELL);
      this.minCx = Math.min(this.minCx, cx);
      this.maxCx = Math.max(this.maxCx, cx);
      this.minCz = Math.min(this.minCz, cz);
      this.maxCz = Math.max(this.maxCz, cz);
    }
    this.rows = this.maxCz - this.minCz + 1;
    for (let i = 0; i < p.x.length; i++) {
      const k = (Math.floor(p.x[i] / PATH_CELL) - this.minCx) * this.rows + Math.floor(p.z[i] / PATH_CELL) - this.minCz;
      (this.cells[k] ??= []).push(i);
    }
  }
  private cell(cx: number, cz: number): number[] | undefined {
    if (cx < this.minCx || cx > this.maxCx || cz < this.minCz || cz > this.maxCz) return undefined;
    return this.cells[(cx - this.minCx) * this.rows + cz - this.minCz];
  }

  /** Nearest sample index within maxDist, or -1. */
  nearestSample(x: number, z: number, maxDist: number): number {
    if (x === this.lastX && z === this.lastZ && maxDist === this.lastMax) return this.last;
    const p = this.p;
    const cx = Math.floor(x / PATH_CELL);
    const cz = Math.floor(z / PATH_CELL);
    // Rings closer than the sample area, or past its far side, hold nothing.
    const firstRing = Math.max(0, this.minCx - cx, cx - this.maxCx, this.minCz - cz, cz - this.maxCz);
    const maxRing = Math.min(Math.ceil(maxDist / PATH_CELL) + 1, Math.max(cx - this.minCx, this.maxCx - cx, cz - this.minCz, this.maxCz - cz));
    let best = -1;
    let bestD2 = maxDist * maxDist;
    const visit = (i: number, j: number) => {
      const list = this.cell(cx + i, cz + j);
      if (!list) return;
      for (const k of list) {
        const ddx = p.x[k] - x;
        const ddz = p.z[k] - z;
        const d2 = ddx * ddx + ddz * ddz;
        if (d2 < bestD2 || (d2 === bestD2 && k < best)) {
          bestD2 = d2;
          best = k;
        }
      }
    };
    for (let r = firstRing; r <= maxRing; r++) {
      // Only the cells on ring r (walking the whole square made far lookups cost r³).
      if (r === 0) visit(0, 0);
      else {
        for (let i = -r; i <= r; i++) {
          visit(i, -r);
          visit(i, r);
        }
        for (let j = -r + 1; j < r; j++) {
          visit(-r, j);
          visit(r, j);
        }
      }
      // Anything in a further ring is at least r × cell away.
      if (best >= 0 && bestD2 <= r * PATH_CELL * (r * PATH_CELL)) break;
    }
    this.lastX = x;
    this.lastZ = z;
    this.lastMax = maxDist;
    this.last = best;
    return best;
  }

  /** Nearest point on the polyline (projected onto the segments around the nearest sample). */
  near(x: number, z: number, maxDist: number, out: PathHit): PathHit {
    const p = this.p;
    const k = this.nearestSample(x, z, maxDist);
    if (k < 0) {
      out.d = FAR;
      out.e = FAR;
      out.s = 0;
      return out;
    }
    let bestD2 = Infinity;
    for (let i = Math.max(0, k - 1); i <= Math.min(p.x.length - 2, k); i++) {
      const ax = p.x[i];
      const az = p.z[i];
      const sx = p.x[i + 1] - ax;
      const sz = p.z[i + 1] - az;
      const l2 = sx * sx + sz * sz || 1;
      const t = clamp(((x - ax) * sx + (z - az) * sz) / l2, 0, 1);
      const qx = ax + sx * t;
      const qz = az + sz * t;
      const d2 = (x - qx) * (x - qx) + (z - qz) * (z - qz);
      if (d2 < bestD2) {
        bestD2 = d2;
        const len = Math.sqrt(l2);
        out.x = qx;
        out.z = qz;
        out.dx = sx / len;
        out.dz = sz / len;
        out.s = (i + t) * p.step;
      }
    }
    out.d = Math.sqrt(bestD2);
    out.e = (x - out.x) * out.dz - (z - out.z) * out.dx;
    return out;
  }

  /** Calls fn(i, d²) for every sample within radius r of (x, z). */
  forWithin(x: number, z: number, r: number, fn: (i: number, d2: number) => void): void {
    const p = this.p;
    const r2 = r * r;
    const c0x = Math.floor((x - r) / PATH_CELL);
    const c1x = Math.floor((x + r) / PATH_CELL);
    const c0z = Math.floor((z - r) / PATH_CELL);
    const c1z = Math.floor((z + r) / PATH_CELL);
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cz = c0z; cz <= c1z; cz++) {
        const list = this.cell(cx, cz);
        if (!list) continue;
        for (const k of list) {
          const ddx = p.x[k] - x;
          const ddz = p.z[k] - z;
          const d2 = ddx * ddx + ddz * ddz;
          if (d2 < r2) fn(k, d2);
        }
      }
    }
  }
}

export function createWorld(track: Track): World {
  const T = track.terrain;
  const route = track.route;
  const routeIdx = new PathIndex(route);
  const scIdx = track.shortcuts.map((sc) => new PathIndex(sc.path));
  const HW = T.pisteHalfWidth;
  const R = HW + T.bank; // corridor reach: the bench blends out by here
  const zones = zoneProfile(track);
  const hasZones = (track.zones ?? []).length > 0;
  const pipeH = T.pipeHeight ?? 0;
  const pipeBack = T.pipeBack;
  const SEARCH = T.valleyHalfWidth + 80; // beyond this from the route, everything is "far"

  // Centreline heights the corridor is benched to: the mountain's grade (or grade profile) along the route.
  const centreH = profileHeight(T.grade, track.profile);
  const rollerList = (track.features ?? []).filter((f) => f.kind === 'rollers');
  const bermList = (track.features ?? []).filter((f) => f.kind === 'berm');
  const BERM_FADE = 14; // metres over which a banked corner tilts in and out
  /** Rollers height factor along the route (0…1 × height), before the across fade. */
  const rollerAt = (s: number): number => {
    let h = 0;
    for (const f of rollerList) {
      if (f.kind !== 'rollers' || s < f.s0 || s > f.s1) continue;
      const fade = smoothstep(f.s0, f.s0 + f.wave / 2, s) * (1 - smoothstep(f.s1 - f.wave / 2, f.s1, s));
      h += f.height * fade * (0.5 - 0.5 * cos((6.2831853 * (s - f.s0)) / f.wave));
    }
    return h;
  };
  const rollerWeight = (s: number): number => {
    for (const f of rollerList) if (s > f.s0 && s < f.s1) return 1;
    return 0;
  };
  /** Banked corner along the route: signed tilt (outside sign × tilt × fade). */
  const bermAt = (s: number): number => {
    let t = 0;
    for (const f of bermList) {
      if (f.kind !== 'berm' || s < f.s0 - BERM_FADE || s > f.s1 + BERM_FADE) continue;
      t += f.outside * f.tilt * smoothstep(f.s0 - BERM_FADE, f.s0 + BERM_FADE / 2, s) * (1 - smoothstep(f.s1 - BERM_FADE / 2, f.s1 + BERM_FADE, s));
    }
    return t;
  };

  /** Nearest corridor (route or shortcut) at (x, z): distance in "piste half-width units". */
  const hitR = newHit();
  const hitS = newHit();
  // d is measured in "standard piste" terms: a wider or narrower piste (terrain zones,
  // shortcuts) shifts it, so every rule below can compare against HW.
  const corr = { d: 0, dr: 0, e: 0, sc: -1, dRoute: 0, s: 0, cz: 0 }; // dr: d of the route alone
  const corridor = (x: number, z: number) => {
    routeIdx.near(x, z, SEARCH, hitR);
    corr.d = hitR.d >= FAR || !hasZones ? hitR.d : hitR.d + HW - zones.halfWidth(hitR.s);
    corr.dr = corr.d;
    corr.cz = hitR.z;
    corr.e = hitR.e;
    corr.sc = -1;
    corr.dRoute = hitR.d;
    corr.s = hitR.s;
    for (let i = 0; i < scIdx.length; i++) {
      const sc = track.shortcuts[i];
      scIdx[i].near(x, z, R + 20, hitS);
      if (hitS.d >= FAR) continue;
      const d = hitS.d + (HW - sc.halfWidth); // narrower corridor
      if (d < corr.d) {
        corr.d = d;
        corr.e = hitS.e;
        corr.sc = i;
      }
    }
    return corr;
  };

  // --- Cliffside: drop or wall on each side, by arc position along the route.
  const edges = track.edges ?? [];
  /** 0 = wall, 1 = drop, blended between sections. */
  const dropWeight = (s: number, right: boolean): number => {
    let w = 0;
    for (const e of edges) {
      if ((right ? e.right : e.left) !== 'drop') continue;
      w += smoothstep(e.s0 - EDGE_BLEND / 2, e.s0 + EDGE_BLEND / 2, s) * (1 - smoothstep(e.s1 - EDGE_BLEND / 2, e.s1 + EDGE_BLEND / 2, s));
    }
    return clamp(w, 0, 1);
  };
  /** Snow between the piste and a cliff edge: very little on a ridge. */
  const shoulderAt = (s: number) => (hasZones ? T.shoulder + zones.weight('ridge', s) * (T.ridgeShoulder - T.shoulder) : T.shoulder);
  const dropProfile = (e: number) => {
    if (e <= 0) return 0;
    const q = e / DROP_SCALE;
    return (T.dropDepth * q * q) / (1 + q * q);
  };

  /** Smooth average of centreline heights near (x, z), or NaN if no centreline is in reach. */
  const benchHeight = (x: number, z: number): number => {
    let sw = 0;
    let sh = 0;
    const acc = (p: Polyline) => (i: number, d2: number) => {
      const q = 1 - d2 / (R * R);
      const w = q * q;
      sw += w;
      sh += w * centreH(p.z[i]);
    };
    routeIdx.forWithin(x, z, R, acc(route));
    for (let i = 0; i < scIdx.length; i++) scIdx[i].forWithin(x, z, R, acc(track.shortcuts[i].path));
    return sw > 1e-6 ? sh / sw : NaN;
  };

  const hitG = newHit();
  /** Terrain without any jumps. */
  const terrain = (x: number, z: number): number => {
    const c = corridor(x, z);
    const d = c.d;
    const edge = smoothstep(HW, HW + 12, d);
    const bumps = (T.pisteNoise + (T.offPisteNoise - T.pisteNoise) * edge) * valueNoise(x, z, T.noiseCell, T.seed);
    let h = centreH(z) + bumps;
    // Bench the corridor: inside the piste the ground follows the route's own height.
    const b = 1 - smoothstep(HW, R, d);
    if (b > 0) {
      const bh = benchHeight(x, z);
      // Wide pistes (bowls) reach past the averaging radius: use the nearest centreline height.
      h = b * ((bh === bh ? bh : centreH(c.cz)) + bumps) + (1 - b) * h;
    }
    if (c.sc < 0 && (rollerList.length > 0 || bermList.length > 0)) {
      // Rollers: humps straight across the piste, fading out at its edges.
      if (rollerList.length > 0) {
        const r = rollerAt(c.s);
        if (r > 0) h += r * (1 - smoothstep(HW - 2, HW + 3, d));
      }
      // Banked corner: the outside of the piste rises (smoothly from the middle), fading out past the bench.
      if (bermList.length > 0) {
        const t = bermAt(c.s);
        if (t !== 0) {
          const q = (t > 0 ? c.e : -c.e) * (1 - smoothstep(HW + 2, R + 4, d)) + 0; // across offset towards the outside
          const raise = (q + Math.sqrt(q * q + 16)) / 2 - 2; // ≈ 0 on the inside, ≈ q − 2 on the outside
          h += Math.abs(t) * raise;
        }
      }
    }
    if (hasZones && c.sc < 0) {
      // Moguls: a regular field of bumps on the piste (diagonal grid).
      const mw = zones.weight('moguls', c.s) * (1 - smoothstep(HW - 3, HW, d));
      if (mw > 0) {
        h += mw * T.mogulHeight * mogulShape(T.mogulShape, T.mogulSpacing, x, z);
      }
    }
    // Halfpipe: flat in the middle, curving up to a lip at both edges of the piste.
    if (pipeH > 0) {
      const pw = zones.weight('pipe', c.s);
      if (pw > 0 && (c.sc < 0 || pipeBack)) { // (with a way hidden behind it the wall stays whole across that line too)
        const q = clamp(((pipeBack ? c.dr : d) - HW * PIPE_FLOOR) / (HW * (1 - PIPE_FLOOR)), 0, 1);
        h += pw * pipeH * q * q * (pipeBack ? 1 - smoothstep(HW + pipeBack[0], HW + pipeBack[1], c.dr) : 1);
      }
    }
    // Off-piste: rising valley walls, or a shoulder and then a drop.
    const out = d - HW;
    if (out > 0) {
      let wallTerm = T.valleyCurve * out * out;
      if (hasZones) wallTerm += zones.weight('chute', c.s) * T.chuteWall * out * out * (1 / (1 + out / 12)); // steep, then levelling off
      const wall = c.dRoute - T.valleyHalfWidth;
      if (wall > 0) wallTerm += T.wallSteepness * wall * wall;
      const w = edges.length > 0 ? dropWeight(c.s, c.e > 0) : 0;
      h += (1 - w) * wallTerm - w * dropProfile(out - shoulderAt(c.s));
    }
    // Gullies: a channel cut along the shortcut, faded in and out at its ends.
    for (let i = 0; i < scIdx.length; i++) {
      const sc = track.shortcuts[i];
      if (sc.depth <= 0) continue;
      scIdx[i].near(x, z, sc.halfWidth * 2, hitG);
      if (hitG.d >= FAR) continue;
      const len = polyLength(sc.path);
      const fade = smoothstep(0, 20, hitG.s) * (1 - smoothstep(len - 20, len, hitG.s));
      h -= sc.depth * fade * (1 - smoothstep(sc.halfWidth * 0.5, sc.halfWidth * 1.6, hitG.d));
    }
    return h + T.detailNoise * valueNoise(x, z, T.detailCell, T.seed + 1);
  };

  // --- Jumps, in their own frame: u along the direction of travel, v across.
  const drops = track.jumps.filter((j) => j.kind === 'drop');
  // Pits after the lip of a gap jump, right across the piste.
  const pits = [
    ...track.jumps.filter((j) => j.kind === 'gap').map((j) => ({ x: j.x, z: j.z, dx: j.dx, dz: j.dz, half: (j.width / 2) * 2.6, gap: j.gap ?? 0, depth: j.depth ?? 0 })),
  ];
  /** Pits are part of the ground, drawn by the terrain mesh. */
  const pitHeight = (x: number, z: number, g?: { x: number; z: number }): number => {
    let h = 0;
    for (const j of pits) {
      const ox = x - j.x;
      const oz = z - j.z;
      const u = ox * j.dx + oz * j.dz;
      const gap = j.gap;
      if (u <= 0 || u >= gap) continue;
      const v = Math.abs(ox * j.dz - oz * j.dx);
      const half = j.half;
      if (v >= half + 4) continue;
      const side = 1 - smoothstep(half, half + 4, v);
      h -= j.depth * pitShape(u, gap) * side;
      if (g) {
        // d/du of sin²(πu/gap) = (π/gap) sin(2πu/gap)
        const du = -j.depth * (3.14159265 / gap) * sin((6.2831853 * u) / gap) * side;
        g.x += du * j.dx;
        g.z += du * j.dz;
      }
    }
    return h;
  };
  const sideFade = (j: (typeof track.jumps)[number], v: number) =>
    j.kind === 'drop'
      ? 1 - smoothstep(j.width / 2, j.width / 2 + DROP_SIDE, Math.abs(v))
      : 1 - smoothstep(j.width / 2 - 1.5, j.width / 2, Math.abs(v));

  /** Height added by kickers (t² ramp up to the lip) or drops (−h at the edge, recovering). */
  const jumpHeight = (list: typeof track.jumps, x: number, z: number, g?: { x: number; z: number }): number => {
    let h = 0;
    for (const j of list) {
      const ox = x - j.x;
      const oz = z - j.z;
      const u = ox * j.dx + oz * j.dz;
      const v = ox * j.dz - oz * j.dx;
      if (Math.abs(v) >= j.width / 2 + (j.kind === 'drop' ? DROP_SIDE : 0)) continue;
      let t: number;
      if (j.kind === 'drop') {
        t = u / j.length;
        if (t <= 0 || t > 1) continue;
        h -= j.height * (1 - t * t) * sideFade(j, v);
      } else {
        t = (u + j.length) / j.length;
        if (t <= 0 || t > 1) continue;
        h += j.height * t * t * sideFade(j, v);
      }
      if (g) {
        // Both shapes rise along the direction of travel (ramp up / recover from the drop).
        // Along u only, so the lip itself never shows up as a huge slope.
        const du = ((2 * j.height * t) / j.length) * sideFade(j, v);
        g.x += du * j.dx;
        g.z += du * j.dz;
      }
    }
    return h;
  };

  const hasPits = pits.length > 0;
  const height = hasPits
    ? (x: number, z: number) => terrain(x, z) + jumpHeight(track.jumps, x, z) + pitHeight(x, z)
    : (x: number, z: number) => terrain(x, z) + jumpHeight(track.jumps, x, z);
  const heightNoKickers = hasPits
    ? (x: number, z: number) => terrain(x, z) + jumpHeight(drops, x, z) + pitHeight(x, z)
    : (x: number, z: number) => terrain(x, z) + jumpHeight(drops, x, z);

  const gradient = (x: number, z: number, out: { x: number; z: number }) => {
    out.x = (terrain(x + EPS, z) - terrain(x - EPS, z)) / (2 * EPS);
    out.z = (terrain(x, z + EPS) - terrain(x, z - EPS)) / (2 * EPS);
    jumpHeight(track.jumps, x, z, out);
    if (hasPits) pitHeight(x, z, out);
  };

  const winds = track.wind ?? [];
  const hitW = newHit();
  const powder = track.powder ?? [];
  const snowAt = (x: number, z: number): SnowKind => {
    const c = corridor(x, z);
    if (c.d > HW) return 'powder';
    if (c.sc >= 0) {
      const sc = track.shortcuts[c.sc];
      // Tree run: a packed line down the middle, powder towards the trees.
      if (sc.kind === 'trees') return Math.abs(c.e) <= sc.halfWidth * 0.5 ? 'groomed' : 'powder';
      // Fork: the other way round is ungroomed, with one packed lane down the middle.
      if (sc.kind === 'fork') return Math.abs(c.e) <= sc.halfWidth * 0.3 ? 'groomed' : 'powder';
      return 'groomed';
    }
    // Fresh snow (snowy days): powder on one side of the piste, a groomed lane left open.
    for (const p of powder) {
      if (c.s >= p.s0 && c.s <= p.s1 && c.e * p.side >= p.from * (hasZones ? zones.halfWidth(c.s) : HW)) return 'powder';
    }
    for (const ice of track.ice) if (c.s >= ice.s0 && c.s <= ice.s1) return 'ice';
    return track.corduroy ? 'corduroy' : 'groomed';
  };

  // Obstacle grid for quick collision lookups.
  const grid = new Map<number, Obstacle[]>();
  const key = (cx: number, cz: number) => cx * 100003 + cz;
  for (const o of track.obstacles) {
    const k = key(Math.floor(o.x / CELL), Math.floor(o.z / CELL));
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push(o);
  }
  const forNearbyObstacles = (x: number, z: number, fn: (o: Obstacle) => void) => {
    const cx = Math.floor(x / CELL);
    const cz = Math.floor(z / CELL);
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const list = grid.get(key(cx + i, cz + j));
        if (list) for (const o of list) fn(o);
      }
    }
  };

  return {
    track,
    routeLength: polyLength(route),
    height,
    heightBase: heightNoKickers,
    gradient,
    snowAt,
    nearRoute: (x, z, out) => routeIdx.near(x, z, SEARCH, out),
    nearShortcut: (i, x, z, out) => scIdx[i].near(x, z, SEARCH, out),
    routeAt: (s, out) => polyAt(route, s, out),
    beyondEdge(x, z) {
      if (edges.length === 0) return -1e9;
      const c = corridor(x, z);
      const out = c.d - HW;
      if (out <= 0 || dropWeight(c.s, c.e > 0) < 0.5) return -1e9;
      return out - shoulderAt(c.s);
    },
    forNearbyObstacles,
    zones,
    moguls(x, z) {
      if (!hasZones) return 0;
      const c = corridor(x, z);
      return c.sc >= 0 ? 0 : zones.weight('moguls', c.s);
    },
    rollers(x, z) {
      if (rollerList.length === 0) return 0;
      const c = corridor(x, z);
      return c.sc >= 0 || c.d > HW + 2 ? 0 : rollerWeight(c.s);
    },
    bank(x, z) {
      if (bermList.length === 0) return 0;
      const c = corridor(x, z);
      if (c.sc >= 0) return 0;
      return Math.min(1, Math.abs(bermAt(c.s)) / 0.25) * (1 - smoothstep(HW, HW + 4, c.d));
    },
    inPit(x, z) {
      for (const j of pits) {
        const u = (x - j.x) * j.dx + (z - j.z) * j.dz;
        const v = (x - j.x) * j.dz - (z - j.z) * j.dx;
        if (u > j.gap * 0.12 && u < j.gap * 0.88 && Math.abs(v) < j.half) return true;
      }
      return false;
    },
    windAt(x, z, out) {
      if (winds.length === 0) return false;
      const n = routeIdx.near(x, z, SEARCH, hitW);
      let w = 0;
      let along = 0;
      for (const g of winds) {
        if (n.s <= g.s0 || n.s >= g.s1) continue;
        const k = smoothstep(g.s0, g.s0 + WIND_FADE, n.s) * (1 - smoothstep(g.s1 - WIND_FADE, g.s1, n.s));
        w += g.dir * g.speed * k;
        along += (g.along ?? 0) * k;
      }
      out.x = n.dz * w;
      out.z = -n.dx * w;
      out.ax = n.dx * along;
      out.az = n.dz * along;
      return w !== 0 || along !== 0;
    },
    baseH: centreH,
    onKicker(x, z) {
      for (const j of track.jumps) {
        if (j.kind !== 'kicker' && j.kind !== 'gap') continue;
        const u = (x - j.x) * j.dx + (z - j.z) * j.dz;
        const v = (x - j.x) * j.dz - (z - j.z) * j.dx;
        if (u > -j.length && u < 1.5 && Math.abs(v) < j.width / 2) return true;
      }
      return false;
    },
  };
}
