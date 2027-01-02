// Scenery beyond where you can ski: natural mountains on valley sides, a tall rocky cliff down
// to a forested valley floor on cliff sides, and a ring of faceted low-poly peaks behind it all.
// Render-only. Where the skier can actually go, heights are exactly the simulation's.
import * as THREE from 'three';
import { CRASH, SCENERY, SURFACE } from '../config.ts';
import { smoothstep, valueNoise } from '../sim/math.ts';
import { newHit, polyAt, type World } from '../sim/world.ts';
import { weatherOf } from '../track/weather.ts';
import { LOOK } from './look.ts';
import { surfaceMaterial } from './surface.ts';
import { weatherLook } from './weather.ts';

const SAMPLE = 5; // metres between route samples for the distance lookup
const EDGE_BLEND = 30; // same blend between cliff sections as the simulation

interface Near {
  d: number; // distance to the nearest corridor, measured like the sim (zones and shortcuts count)
  dRoute: number; // plain distance to the route (the fence uses this)
  s: number; // arc position of the nearest route point
  right: boolean; // which side of the route
  piste: number; // height of the piste centre there
  drop: number; // 0 = mountainside, 1 = cliff drop
}

export interface Scenery {
  /** Height of the drawn ground: the simulation's where you can ski, scenery beyond. */
  height(x: number, z: number): number;
  /** 0 where the ground is the simulation's, 1 where it's scenery only (for colouring). */
  wild(x: number, z: number): number;
  /** Distance to the route and the piste height there, at any distance. */
  nearest(x: number, z: number): { d: number; piste: number };
  /** Distance and piste height found by the last height() call. */
  readonly last: { d: number; piste: number; wild: number };
}

const cache = new WeakMap<World, Scenery>();

/** Ridges and peaks: ridged multi-octave noise, 0 … ~1. */
function ridged(x: number, z: number, seed: number): number {
  let sum = 0;
  let amp = 0.6;
  let cell = SCENERY.peakSize;
  for (let o = 0; o < 4; o++) {
    const n = 1 - Math.abs(2 * valueNoise(x, z, cell, seed + o) - 1);
    sum += amp * n * n;
    amp *= 0.5;
    cell *= 0.45;
  }
  return sum;
}

export function scenery(world: World): Scenery {
  const cached = cache.get(world);
  if (cached) return cached;
  const t = world.track;
  const T = t.terrain;
  const HW = T.pisteHalfWidth;
  const seed = T.seed & 0xffff;

  // --- Route samples in a bucket grid, for the nearest point at any distance.
  const hit = newHit();
  const n = Math.floor(((t.route.x.length - 1) * t.route.step) / SAMPLE) + 1;
  const sx = new Float64Array(n);
  const sz = new Float64Array(n);
  const sdx = new Float64Array(n);
  const sdz = new Float64Array(n);
  const sh = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    polyAt(t.route, i * SAMPLE, hit);
    sx[i] = hit.x;
    sz[i] = hit.z;
    sdx[i] = hit.dx;
    sdz[i] = hit.dz;
    sh[i] = world.heightBase(hit.x, hit.z);
  }
  const shoulderAt = T.shoulder;
  const near: Near = { d: 0, s: 0, right: false, piste: 0, dRoute: 0, drop: 0 };
  const simHit = newHit();
  const scHit = newHit();
  const hasZones = (t.zones?.length ?? 0) > 0;
  const exactWithin = T.valleyHalfWidth + 60; // inside this, use the sim's exact search (it's slow far away)
  // Each shortcut's bounding box, so the (slow) exact shortcut search only runs where it can matter.
  const scBox = t.shortcuts.map((sc) => {
    const xs = sc.path.x, zs = sc.path.z;
    return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  });
  let lastX = NaN, lastZ = NaN; // the last point asked for (height and colour ask for the same vertex)
  const nearest = (x: number, z: number): Near => {
    if (x === lastX && z === lastZ) return near;
    lastX = x;
    lastZ = z;
    // Coarse pass over every 4th sample, then refine around the best one.
    let best = 0;
    let bd = Infinity;
    for (let k = 0; k < n; k += 4) {
      const dd = (x - sx[k]) ** 2 + (z - sz[k]) ** 2;
      if (dd < bd) {
        bd = dd;
        best = k;
      }
    }
    for (let k = Math.max(0, best - 4); k <= Math.min(n - 1, best + 4); k++) {
      const dd = (x - sx[k]) ** 2 + (z - sz[k]) ** 2;
      if (dd < bd) {
        bd = dd;
        best = k;
      }
    }
    const r = bd < exactWithin * exactWithin ? world.nearRoute(x, z, simHit) : null;
    if (r && r.d < 1e5) {
      best = Math.min(n - 1, Math.max(0, Math.round(r.s / SAMPLE)));
      // Distance measured like the sim's corridor: a wider or narrower piste (terrain zones) and
      // the shortcuts count too, so the scenery never takes over ground the sim lets you ski.
      near.d = hasZones ? r.d + HW - world.zones.halfWidth(r.s) : r.d;
      near.dRoute = r.d;
      near.s = r.s;
      near.right = r.e > 0;
      for (let i = 0; i < t.shortcuts.length; i++) {
        // A shortcut whose box is already farther than the route can't be nearer.
        const b = scBox[i];
        const bx = Math.max(b.x0 - x, 0, x - b.x1), bz = Math.max(b.z0 - z, 0, z - b.z1);
        const reach = near.d - HW + t.shortcuts[i].halfWidth;
        if (reach <= 0 || bx * bx + bz * bz >= reach * reach) continue;
        const sh = world.nearShortcut(i, x, z, scHit);
        if (sh.d >= 1e5) continue;
        const d = sh.d + HW - t.shortcuts[i].halfWidth;
        if (d < near.d) {
          near.d = d;
          near.right = sh.e > 0;
        }
      }
    } else {
      near.d = Math.sqrt(bd);
      near.dRoute = near.d;
      near.s = best * SAMPLE;
      near.right = (x - sx[best]) * sdz[best] - (z - sz[best]) * sdx[best] > 0;
    }
    // The mountain keeps falling away along its grade past the ends of the course (and between
    // far-apart bends), so the land beyond the finish lies below you instead of walling you in.
    const base = world.baseH(z);
    near.piste = sh[best] + base - world.baseH(sz[best]);
    near.drop = near.d > HW ? dropWeight(near.s, near.right) : 0;
    // Out of reach, all the bends nearby count, the nearest most. With only the nearest one, the ground would
    // jump where another bend becomes the nearest: sheer cutouts and thin spikes of rock.
    // (Ground you can reach never uses this: height() gives the sim's own there.)
    if (near.d > HW + shoulderAt) {
      let sum = 0, piste = 0, drop = 0;
      for (let k = 0; k < n; k += 4) {
        const dd = (x - sx[k]) ** 2 + (z - sz[k]) ** 2;
        if (dd > bd * 5) continue;
        const w = (bd / dd) ** SCENERY.bendMix;
        sum += w;
        piste += w * (sh[k] + base - world.baseH(sz[k]));
        drop += w * dropWeight(k * SAMPLE, (x - sx[k]) * sdz[k] - (z - sz[k]) * sdx[k] > 0);
      }
      near.piste = piste / sum;
      near.drop = smoothstep(SCENERY.openFrom, 1, drop / sum);
    }
    return near;
  };

  /** 0 = wall (valley side), 1 = cliff drop, as the simulation blends it. */
  const edges = t.edges ?? [];
  const dropWeight = (s: number, right: boolean): number => {
    let w = 0;
    for (const e of edges) {
      if ((right ? e.right : e.left) !== 'drop') continue;
      w += smoothstep(e.s0 - EDGE_BLEND / 2, e.s0 + EDGE_BLEND / 2, s) * (1 - smoothstep(e.s1 - EDGE_BLEND / 2, e.s1 + EDGE_BLEND / 2, s));
    }
    return Math.min(1, w);
  };

  // Where the scenery takes over: past the invisible fence (valley sides), or once you're
  // committed to falling off (cliff sides). Nothing reachable is changed.
  const fence = T.valleyHalfWidth + CRASH.fenceMargin + 2;
  const wallSim = (d: number) => T.valleyCurve * (d - HW) ** 2 + T.wallSteepness * Math.max(0, d - T.valleyHalfWidth) ** 2;
  const wallSlope = 2 * T.valleyCurve * (fence - HW) + 2 * T.wallSteepness * Math.max(0, fence - T.valleyHalfWidth);
  const commit = CRASH.fallMargin + 3; // metres past the cliff edge
  const floorDepth = T.dropDepth + SCENERY.valleyBelowDrop;

  /** Valley side: the wall keeps rising, then breaks into rocky ridges and peaks. */
  const wallScenery = (x: number, z: number, d: number, piste: number): number => {
    const g = Math.max(0, d - fence);
    const shoulder = wallSlope * SCENERY.wallEase * (g / (g + SCENERY.wallEase)); // eases off the sim wall's slope
    const height = SCENERY.peakHeight * smoothstep(0, SCENERY.peakRamp, g) * (0.55 + 0.6 * valueNoise(x, z, 520, seed + 9));
    // Crags break up the steep ground just past the fence so it isn't one smooth sheet.
    const crags = SCENERY.crags * (valueNoise(x, z, 13, seed + 7) - 0.5 + 0.6 * (valueNoise(x, z, 5, seed + 8) - 0.5)) * smoothstep(0, 25, g);
    return piste + wallSim(fence) + shoulder + g * SCENERY.rangeRise + height * ridged(x, z, seed + 20) + crags;
  };

  /** Cliff side: a tall rocky face down to a rolling, forested valley floor, and a range beyond. */
  const dropScenery = (x: number, z: number, past: number, piste: number, simAtCommit: number): number => {
    const floor = piste - floorDepth + 18 * valueNoise(x, z, 140, seed + 3) + 8 * valueNoise(x, z, 45, seed + 4);
    const f = smoothstep(commit, commit + SCENERY.cliffRun, past);
    const fall = Math.pow(f, 0.6); // steep at the top, easing into the scree at the bottom
    const crags = SCENERY.crags * (valueNoise(x, z, 11, seed + 5) - 0.5 + 0.6 * (valueNoise(x, z, 4, seed + 6) - 0.5)) * Math.min(1, 4 * f * (1 - f) + 0.15);
    let h = simAtCommit + (floor - simAtCommit) * fall + crags;
    // Across the valley: another range, hazy in the distance.
    const g = past - SCENERY.valleyWidth;
    if (g > 0) h += g * SCENERY.rangeRise + SCENERY.peakHeight * smoothstep(0, SCENERY.peakRamp * 1.4, g) * ridged(x, z, seed + 40);
    return h;
  };

  const simFence = T.valleyHalfWidth + CRASH.fenceMargin;
  const reachable = (x: number, z: number, dRoute: number) => dRoute <= simFence && world.beyondEdge(x, z) <= CRASH.fallMargin;
  const blendInfo = (x: number, z: number) => {
    const nr = nearest(x, z);
    const out = nr.d - HW;
    const kw = smoothstep(fence, fence + SCENERY.blend, nr.dRoute); // from the run itself: beside a shortcut the sim's wall, never meant to be seen out there, towered up
    const past = out - shoulderAt;
    const kd = smoothstep(commit, commit + 6, past);
    const dw = out > 0 ? nr.drop : 0;
    return { nr, kw, kd, past, dw };
  };

  const last = { d: 0, piste: 0, wild: 0 }; // nearest-route info from the last height() call
  const self: Scenery = {
    height(x, z) {
      const { nr, kw, kd, past, dw } = blendInfo(x, z);
      last.d = nr.d;
      last.piste = nr.piste;
      last.wild = kw * (1 - dw) + kd * dw;
      const wallK = kw * (1 - dw);
      const dropK = kd * dw;
      if (wallK === 0 && dropK === 0) return world.heightBase(x, z);
      // Wherever a skier can stand (inside the fence, not committed to falling off a cliff), the
      // drawn ground is exactly the sim's: you can never ski on thin air or through rock.
      if (reachable(x, z, nr.dRoute)) {
        last.wild = 0;
        return world.heightBase(x, z);
      }
      const piste = nr.piste;
      const d = nr.d;
      const h = nr.d < T.valleyHalfWidth + 80 ? world.heightBase(x, z) : NaN; // the sim's own (only defined near the route)
      let wall = 0;
      if (dw < 1) {
        const m = wallScenery(x, z, d, piste);
        wall = h === h ? h + (m - h) * kw : m;
      }
      let drop = 0;
      if (dw > 0) {
        const simAtCommit = piste - T.dropDepth * ((commit / 6) ** 2 / (1 + (commit / 6) ** 2));
        const m = dropScenery(x, z, past, piste, simAtCommit);
        drop = h === h ? h + (m - h) * kd : m;
      }
      return wall * (1 - dw) + drop * dw;
    },
    wild(x, z) {
      const { nr, kw, kd, dw } = blendInfo(x, z);
      last.d = nr.d;
      last.piste = nr.piste;
      last.wild = kw * (1 - dw) + kd * dw;
      if (last.wild > 0 && reachable(x, z, nr.dRoute)) last.wild = 0;
      return last.wild;
    },
    nearest(x, z) {
      const nr = nearest(x, z);
      return { d: nr.d, piste: nr.piste };
    },
    last,
  };
  cache.set(world, self);
  return self;
}

const ROCK = new THREE.Color(SCENERY.rock);
const ROCK_DARK = new THREE.Color(SCENERY.rockDark);
const ROCK_LIGHT = new THREE.Color(SCENERY.rockLight);
const SNOW = new THREE.Color(SCENERY.snow);
/**
 * Colour of mountain ground: rock in layered bands, with snow only where it would settle (gentle
 * ledges, more of it higher up, caps on the tops). ny: the face's normal y (1 = flat). piste:
 * height of the nearby piste, so "higher up" is measured from where you ski.
 */
export function mountainColour(x: number, y: number, z: number, ny: number, piste: number, out: THREE.Color): THREE.Color {
  const rel = y - piste;
  const n1 = valueNoise(x, z, 45, 601);
  const n2 = valueNoise(x, z, 14, 602);
  // Rock strata: horizontal bands that wander a little.
  const band = (((y + (n1 - 0.5) * 16) / 7) % 3 + 3) % 3;
  out.copy(band < 1 ? ROCK : band < 2 ? ROCK_DARK : ROCK_LIGHT).lerp(ROCK, 0.15);
  out.offsetHSL(0, 0, (n2 - 0.5) * 0.05);
  // Snow: gentle faces, mostly above the snow line; the high tops are capped even when steeper.
  const flat = smoothstep(SCENERY.snowSlope - 0.06, SCENERY.snowSlope + 0.06, ny + (n1 - 0.5) * 0.14);
  const alt = smoothstep(SCENERY.snowLine - 30, SCENERY.snowLine + 40, rel + (n2 - 0.5) * 40);
  const cap = smoothstep(SCENERY.snowCap - 30, SCENERY.snowCap + 30, rel + (n1 - 0.5) * 50) * smoothstep(0.55, 0.7, ny);
  const amount = Math.max(flat * (0.3 + 0.7 * alt), cap);
  const snow = smoothstep(0.4, 0.6, amount + (n2 - 0.5) * 0.3); // crisp patches, not a grey blend
  return out.lerp(SNOW, snow);
}

/** How well snow settles this high up (0 … 1), for surface.ts. */
export function snowSettles(x: number, y: number, z: number, piste: number): number {
  const rel = y - piste + (valueNoise(x, z, 45, 601) - 0.5) * 40;
  return 0.55 * smoothstep(SCENERY.snowLine - 30, SCENERY.snowLine + 40, rel) + 0.45 * smoothstep(SCENERY.snowCap - 40, SCENERY.snowCap + 40, rel);
}

/** The ring of mountains beyond the terrain mesh: faceted, rock on the steep faces, snow on top. */
export function buildMountains(world: World, innerReach: number): THREE.Mesh {
  const t = world.track;
  const sc = scenery(world);
  const R = SCENERY.reach;
  const C = SCENERY.cell;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const v of t.route.x) {
    minX = Math.min(minX, v);
    maxX = Math.max(maxX, v);
  }
  const x0 = minX - R;
  const z0 = t.route.z[0] - R;
  const nx = Math.ceil((maxX - minX + 2 * R) / C);
  const nz = Math.ceil((t.route.z[t.route.z.length - 1] - t.route.z[0] + 2 * R) / C);
  // Heights at grid points, sunk a little under the terrain mesh where the two overlap.
  const W = nx + 1;
  const H = new Float64Array(W * (nz + 1));
  const dist = new Float64Array(W * (nz + 1));
  const below = new Float64Array(W * (nz + 1)); // piste height nearby (for the forest test)
  for (let iz = 0; iz <= nz; iz++) {
    for (let ix = 0; ix <= nx; ix++) {
      const x = x0 + ix * C;
      const z = z0 + iz * C;
      if (sc.nearest(x, z).d < innerReach - 16) {
        dist[iz * W + ix] = 0; // inside the terrain mesh: not built
        continue;
      }
      const h = sc.height(x, z);
      const d = sc.last.d;
      dist[iz * W + ix] = d;
      below[iz * W + ix] = sc.last.piste;
      H[iz * W + ix] = h - 4 * (1 - smoothstep(innerReach - 2, innerReach + 12, d));
    }
  }
  const pos: number[] = [];
  const col: number[] = [];
  const surf: number[] = [];
  const forest = new THREE.Color(SCENERY.forest);
  const c = new THREE.Color();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const tri = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, piste: number) => {
    nrm.crossVectors(u.subVectors(q, p), v.subVectors(r, p)).normalize();
    if (nrm.y < 0) nrm.negate();
    const cx = (p.x + q.x + r.x) / 3;
    const cy = (p.y + q.y + r.y) / 3;
    const cz = (p.z + q.z + r.z) / 3;
    // Rock with snow where it settles. Far below the piste (cliff sides): forest patches.
    mountainColour(cx, cy, cz, nrm.y, piste, c);
    const low = piste - cy;
    let rocky = 1;
    if (low > SCENERY.forestBelow && nrm.y > 0.8) {
      const patch = valueNoise(cx, cz, 35, 502);
      if (patch > 0.38) rocky = 0;
      if (patch > 0.38) c.copy(forest).offsetHSL(0, 0, (patch - 0.6) * 0.12);
    }
    c.offsetHSL(0, 0, (valueNoise(cx, cz, 23, 503) - 0.5) * 0.06);
    for (const w of [p, q, r]) {
      pos.push(w.x, w.y, w.z);
      col.push(c.r, c.g, c.b);
      surf.push(rocky, 99, 0, snowSettles(w.x, w.y, w.z, piste));
    }
  };
  const P = (ix: number, iz: number) => new THREE.Vector3(x0 + ix * C, H[iz * W + ix], z0 + iz * C);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const i0 = iz * W + ix;
      // Only beyond the inner part of the terrain mesh (overlapping it a little, so its ragged edge is hidden).
      if (Math.min(dist[i0], dist[i0 + 1], dist[i0 + W], dist[i0 + W + 1]) < innerReach - 14) continue;
      const piste = below[i0];
      const pa = P(ix, iz);
      const pb = P(ix + 1, iz);
      const pd = P(ix, iz + 1);
      const pe = P(ix + 1, iz + 1);
      // Same winding as the terrain mesh (a, d, b); the diagonal alternates for a less gridded look.
      if ((ix + iz) % 2 === 0) {
        tri(pa, pd, pb, piste);
        tri(pb, pd, pe, piste);
      } else {
        tri(pa, pd, pe, piste);
        tri(pa, pe, pb, piste);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('surf', new THREE.Float32BufferAttribute(surf, 4));
  geo.computeVertexNormals(); // non-indexed: one normal per face, so the facets show
  const clear = weatherLook(weatherOf(t)).fogRange[1] >= LOOK.fogRange[1];
  return new THREE.Mesh(geo, surfaceMaterial({ cell: SURFACE.farCell, tilt: SURFACE.farTilt, haze: clear ? SURFACE.farHaze : 1, sparkle: 0, far: true }));
}

