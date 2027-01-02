// Scenery built from the track: terrain mesh, trees and rocks, gates, jumps, cliffs,
// shortcut signs, split lines, start and finish. Render-only, no gameplay effect.
import { isClear, weatherOf } from '../track/weather.ts';
import * as THREE from 'three';
import { SURFACE, VISUAL } from '../config.ts';
import type { Jump, Obstacle } from '../track/types.ts';
import { smoothstep, valueNoise } from '../sim/math.ts';
import { DROP_SIDE, newHit, polyAt, polyLength, type World } from '../sim/world.ts';
import { LOOK, outlineGeometry, outlineMaterial, toon } from './look.ts';
import { bakeProp, buildRock, buildTree, type BakedProp, type RockKind, type TreeKind } from './props.ts';
import { buildMountains, scenery, snowSettles } from './mountains.ts';
import { airOf, cloudShade, moveAir, setAir, setSurfaceDetail, shadeSnow, surfaceMaterial } from './surface.ts';
import { buildFinish, buildGate, buildSplit, buildStart, updateHolograms } from './gates.ts';
import { buildSetPieces } from './setPieces.ts';
import { buildScenic } from './scenic.ts';
import { Hazards, buildPipeLips } from './storm.ts';
import { FinishCrowd } from './finishCrowd.ts';
import { Springy, type Swing } from './springy.ts';

const STEP = 2.5; // terrain mesh resolution (m)
const SUB = 3; // mogul-field cells are split SUB × SUB (2.5 m → 0.83 m)
const HALF_EXTENT = 110; // mesh reaches this far from the route

const COLORS = {
  groomed: new THREE.Color(LOOK.snow.groomed),
  corduroy: new THREE.Color(LOOK.snow.groomed), // the lines come from groomTexture
  powder: new THREE.Color(LOOK.snow.powder),
  ice: new THREE.Color(LOOK.snow.ice),
  rock: new THREE.Color(LOOK.rockFace),
  red: LOOK.gateRed,
  blue: LOOK.gateBlue,
  passed: LOOK.passed,
  missed: LOOK.missed,
  shortcut: LOOK.shortcut,
};

export interface WorldView {
  /** Recolour gates from the skier's per-gate results. */
  /** Gate colours, plus the highlighted next gate (red marker when the run is void). */
  updateGates(results: number[], next: number, voided: boolean, now: number): void;
  /** Trees and rocks with or without their shadows and outlines (render/quality.ts). */
  setTrees(shadows: boolean, outlines: boolean): void;
  /** Rock blocks, ripples and glints on or off (render/surface.ts). */
  setSurface(on: boolean): void;
  /** Only draw the trees and rocks in view (call before each frame; the sun's shadow camera needs
   * PROP_SHADOW_LAYER enabled). Without it everything is drawn. */
  cullProps(camera: THREE.Camera, far: number, shadowCamera: THREE.Camera | null): void;
  /** Whatever moves by itself at this moment (ms): waterfalls, balloons, smoke, Sunday storms' wind. */
  updateHazards(now: number): void;
  /** How much small life there is (GRAPHICS.levels: 1 = all, 0 = none): the crowd, cloud shadows, drifting snow. */
  setLife(share: number): void;
  /** The crowd at the finish. */
  crowd: FinishCrowd;
  /** Things that rock when touched (render/life.ts). */
  trees: Trees;
  poles: Poles;
  /** Where you are, for the gates (how near each post you pass), and where the camera is, for the crowd and the lift. */
  at(x: number, z: number, camera: THREE.Vector3): void;
}

/** A tree as drawn: where, how tall (m), how wide its crown is, and how much snow is on it (0 … 1). */
export interface TreeSpot { x: number; y: number; z: number; h: number; r: number; snow: number; small: boolean; set: number; i: number; shaken: number }
export interface Trees {
  /** Every tree within r metres (the flat distance, give or take a few metres). */
  near(x: number, z: number, r: number, fn: (t: TreeSpot) => void): void;
  push(t: TreeSpot, lean: number, dx: number, dz: number, how: Swing): void;
  update(dt: number): void;
}
export interface Poles { near(x: number, z: number, r: number, fn: (i: number, x: number, z: number) => void): void; push(i: number, lean: number, dx: number, dz: number, how: Swing): void; update(dt: number): void }

/** overlay: the many-runs video, seen from far above: shorter redwoods. */
export interface WorldOptions {
  overlay?: boolean;
}

export function buildWorld(scene: THREE.Scene, world: World, opts: WorldOptions = {}): WorldView {
  const t = world.track;
  scene.add(buildTerrain(world));
  scene.add(buildValleyFloor(world));
  scene.add(buildMountains(world, HALF_EXTENT));
  const props = buildObstacles(world, opts);
  scene.add(props.group);
  const poles = buildPistePoles(world);
  scene.add(poles.mesh);
  const signs = buildTurnSigns(world);
  if (signs) scene.add(signs);
  for (const j of t.jumps) scene.add(j.kind === 'drop' ? buildCliffFace(world, j) : buildKicker(world, j));
  scene.add(buildShortcutSigns(world));
  const pieces = buildSetPieces(world);
  scene.add(pieces.group);
  const crowd = new FinishCrowd(world);
  scene.add(crowd.group);
  const scenic = buildScenic(world, opts.overlay);
  scene.add(scenic.group);
  const lips = buildPipeLips(world);
  if (lips) scene.add(lips);
  const hazards = t.wind ? new Hazards(world) : null;
  if (hazards) scene.add(hazards.group);
  t.checkpoints.forEach((cp, i) => scene.add(buildSplit(world, cp, i)));
  const arches = [buildStart(world, t.start, t.name), buildFinish(world, t.finish)];
  for (const a of arches) scene.add(a.group);
  const gates = t.gates.map((g, i) => buildGate(world, g, i + 1, t.gates.length));
  for (const g of gates) scene.add(g.group);
  let last: number[] = [];
  let lastNext = -1;
  let atX = NaN, atZ = NaN, far = 0; // far: how much further the camera is from you than usual
  const air = airOf(t);
  setAir(air, 1);
  return {
    crowd,
    trees: props.trees,
    poles,
    setLife(share) {
      crowd.share = share;
      pieces.setRiders(share);
      setAir(air, share);
    },
    at(x, z, camera) {
      atX = x;
      atZ = z;
      far = Math.hypot(camera.x - x, camera.z - z) > 60 ? 1 : 0;
      crowd.camX = camera.x;
      crowd.camZ = camera.z;
    },
    setTrees(shadows, outlines) {
      props.setTrees(shadows, outlines);
    },
    setSurface(on) {
      setSurfaceDetail(on);
      scenic.setDetail(on);
    },
    cullProps(camera, far, shadowCamera) {
      props.cull(camera, far, shadowCamera);
    },
    updateHazards(now) {
      hazards?.update(now);
      scenic.update(now);
      pieces.update(now, atX, atZ, far > 0);
      crowd.update(now);
      moveAir(now);
    },
    updateGates(results, next, _voided, now) {
      for (let i = 0; i < gates.length; i++) {
        if (results[i] !== last[i] || (i === next) !== (i === lastNext)) gates[i].setState(results[i], i === next, atX, atZ);
      }
      last = results.slice();
      lastNext = next;
      updateHolograms(now, scene.fog instanceof THREE.Fog ? scene.fog : null);
      for (const gv of gates) gv.tick(now);
      for (const a of arches) a.tick(now);
    },
  };
}

/**
 * The terrain grid, shared by the mesh and terrainSurface. Cells are STEP metres; only cells
 * near the route are built. Cells in mogul fields are split SUB × SUB so the bumps keep their
 * shape. Where a split cell meets a plain one, the extra points on the shared edge sit on the
 * plain cell's straight edge, so there are no cracks.
 */
interface TerrainGrid {
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  keep: Uint8Array; // 1 = cell is built
  fine: Uint8Array; // 1 = cell is split SUB × SUB
  /** Height of the point (fx, fz) on the fine grid (SUB points per cell). */
  heightAt(fx: number, fz: number): number;
}

const grids = new WeakMap<World, TerrainGrid>();

function terrainGrid(world: World): TerrainGrid {
  const cached = grids.get(world);
  if (cached) return cached;
  const r = world.track.route;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const v of r.x) {
    minX = Math.min(minX, v);
    maxX = Math.max(maxX, v);
  }
  const x0 = minX - HALF_EXTENT;
  const z0 = r.z[0] - HALF_EXTENT;
  const nx = Math.ceil((maxX - minX + 2 * HALF_EXTENT) / STEP);
  const nz = Math.ceil((r.z[r.z.length - 1] - r.z[0] + 2 * HALF_EXTENT) / STEP);
  const hit = newHit();
  const keep = new Uint8Array(nx * nz);
  const fine = new Uint8Array(nx * nz);
  const reach = world.track.terrain.pisteHalfWidth + 2 * STEP;
  const steps = world.track.jumps.filter((j) => isStep(world, j));
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const cx = x0 + (ix + 0.5) * STEP;
      const cz = z0 + (iz + 0.5) * STEP;
      const d = world.nearRoute(cx, cz, hit).d;
      if (d >= HALF_EXTENT) continue;
      keep[iz * nx + ix] = 1;
      // Split cells on the piste wherever a mogul field reaches (checked at the centre and corners).
      if (d < reach + STEP) {
        const h = STEP / 2;
        if (world.moguls(cx, cz) > 0 || world.moguls(cx - h, cz - h) > 0 || world.moguls(cx + h, cz - h) > 0 ||
            world.moguls(cx - h, cz + h) > 0 || world.moguls(cx + h, cz + h) > 0) fine[iz * nx + ix] = 1;
        else if (steps.some((j) => {
          const u = (cx - j.x) * j.dx + (cz - j.z) * j.dz;
          return Math.abs(u) < 2 * STEP && Math.abs((cx - j.x) * j.dz - (cz - j.z) * j.dx) < j.width / 2 + 10;
        })) fine[iz * nx + ix] = 1; // the edges of a staircase
      }
    }
  }
  const sc = scenery(world); // the sim's heights where you can ski, scenery beyond
  const hb = (x: number, z: number) => sc.height(x, z);
  const cellIs = (a: Uint8Array, ix: number, iz: number) => ix >= 0 && iz >= 0 && ix < nx && iz < nz && a[iz * nx + ix] === 1;
  const plain = (ix: number, iz: number) => cellIs(keep, ix, iz) && !cellIs(fine, ix, iz);
  const f = STEP / SUB;
  const heightAt = (fx: number, fz: number): number => {
    const x = x0 + fx * f;
    const z = z0 + fz * f;
    const ix = Math.floor(fx / SUB);
    const iz = Math.floor(fz / SUB);
    const onX = fx % SUB === 0; // on a coarse line of constant x
    const onZ = fz % SUB === 0; // on a coarse line of constant z
    if (onX && onZ) return hb(x, z);
    // On an edge shared with a plain cell: follow that cell's straight edge.
    if (onX && (plain(ix - 1, iz) || plain(ix, iz))) {
      const t = (fz % SUB) / SUB;
      const za = z0 + iz * STEP;
      return hb(x, za) * (1 - t) + hb(x, za + STEP) * t;
    }
    if (onZ && (plain(ix, iz - 1) || plain(ix, iz))) {
      const t = (fx % SUB) / SUB;
      const xa = x0 + ix * STEP;
      return hb(xa, z) * (1 - t) + hb(xa + STEP, z) * t;
    }
    return hb(x, z);
  };
  const grid = { x0, z0, nx, nz, keep, fine, heightAt };
  grids.set(world, grid);
  return grid;
}

/**
 * Height of the drawn terrain mesh (flat triangles between grid points), plus any jump or bump
 * on top. Decals like ski tracks use this so they sit exactly on the visible snow instead of
 * sinking into it where the smooth heightfield dips below the mesh.
 */
export function terrainSurface(world: World): (x: number, z: number) => number {
  const g = terrainGrid(world);
  return (x, z) => {
    const cx = Math.floor((x - g.x0) / STEP);
    const cz = Math.floor((z - g.z0) / STEP);
    const n = cx >= 0 && cz >= 0 && cx < g.nx && cz < g.nz && g.fine[cz * g.nx + cx] ? SUB : 1;
    const step = STEP / n;
    const fx = (x - g.x0) / step;
    const fz = (z - g.z0) / step;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const u = fx - ix;
    const v = fz - iz;
    const m = SUB / n; // fine-grid points per triangle-grid step
    const h = (i: number, j: number) => g.heightAt((ix + i) * m, (iz + j) * m);
    const hb = h(1, 0);
    const hd = h(0, 1);
    // Cells are split along the b–d diagonal, as in buildTerrain.
    const mesh = u + v <= 1 ? h(0, 0) * (1 - u - v) + hb * u + hd * v : h(1, 1) * (u + v - 1) + hb * (1 - v) + hd * (1 - u);
    return mesh + (world.height(x, z) - world.heightBase(x, z));
  };
}

/** Terrain grid over the course area; only cells within HALF_EXTENT of the route are built. */
function buildTerrain(world: World): THREE.Mesh {
  const g = terrainGrid(world);
  const sc = scenery(world);
  const edgeOf: number[] = []; // metres past the edge of the piste
  const rocky: number[] = []; // 1 = past a cliff's edge
  const wildOf: number[] = [];
  const offPiste: number[] = [];
  const pisteOf: number[] = [];
  const distOf: number[] = [];
  const HW = world.track.terrain.pisteHalfWidth;
  const { x0, z0, nx, nz, keep, fine } = g;
  const f = STEP / SUB;
  const fw = nx * SUB + 1; // fine-grid points per row
  const vid = new Map<number, number>();
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const near = newHit();
  const c = new THREE.Color();
  const sun = new THREE.Vector3(...LOOK.sunDir).normalize();
  const shadeE = 0.35; // metres: finite-difference step for the mogul shading
  const vertex = (fx: number, fz: number): number => {
    const k = fz * fw + fx;
    const known = vid.get(k);
    if (known !== undefined) return known;
    const id = point(x0 + fx * f, g.heightAt(fx, fz), z0 + fz * f);
    vid.set(k, id);
    return id;
  };
  const point = (x: number, y: number, z: number): number => {
    const id = pos.length / 3;
    const wild = sc.wild(x, z);
    wildOf.push(wild); // scenery share: coloured by slope once the normals are known
    pisteOf.push(sc.last.piste);
    distOf.push(sc.last.d);
    offPiste.push(smoothstep(world.track.terrain.pisteHalfWidth + 4, world.track.terrain.pisteHalfWidth + 12, sc.last.d));
    pos.push(x, y, z);
    const past = world.beyondEdge(x, z);
    const snow = world.snowAt(x, z);
    world.nearRoute(x, z, near);
    uv.push(near.d < 1e5 ? near.e / VISUAL.groomSpacing : 0, snow === 'corduroy' ? 0.25 : 0.75);
    edgeOf.push(near.d < 1e5 ? near.d - world.zones.halfWidth(near.s) : 99);
    rocky.push(past > 1 ? 1 : 0);
    c.copy(COLORS[snow]); // always the colour of the snow you'd ski on, shortcuts too
    // Soft blue-grey patches so speed and bumps read on the white snow.
    const patch = valueNoise(x, z, 7, 77) * 0.6 + valueNoise(x, z, 2.5, 78) * 0.4;
    c.offsetHSL(0, 0, -LOOK.patch * patch);
    // Moguls: brighter on the sunny side of each bump, bluer and darker on the shaded side, so
    // they read even where the toon lighting puts the whole slope in one band.
    if (world.moguls(x, z) > 0) {
      const gx = (world.heightBase(x + shadeE, z) - world.heightBase(x - shadeE, z)) / (2 * shadeE);
      const gz = (world.heightBase(x, z + shadeE) - world.heightBase(x, z - shadeE)) / (2 * shadeE);
      // Local relief only: subtract the slope's own tilt, measured over a wider step.
      const W = 3;
      const bx = (world.heightBase(x + W, z) - world.heightBase(x - W, z)) / (2 * W);
      const bz = (world.heightBase(x, z + W) - world.heightBase(x, z - W)) / (2 * W);
      const lit = -(gx - bx) * sun.x - (gz - bz) * sun.z;
      c.offsetHSL(lit < 0 ? 0.02 : 0, 0, Math.max(-0.35, Math.min(0.12, lit * LOOK.mogulShade)));
    }
    col.push(c.r, c.g, c.b);
    return id;
  };
  const idx: number[] = [];
  const quad = (fx: number, fz: number, n: number) => {
    const a = vertex(fx, fz);
    const b = vertex(fx + n, fz);
    const d = vertex(fx, fz + n);
    const e = vertex(fx + n, fz + n);
    tri(a, d, b);
    tri(b, d, e);
  };
  // A staircase's steps don't run along the grid: triangles over an edge are cut along it, the upper part
  // ending at the top and the lower one starting at the foot (buildCliffFace fills in the front).
  const steps = world.track.jumps.filter((j) => isStep(world, j));
  const cuts = new Map<string, number>();
  const tri = (...t: [number, number, number]) => {
    for (const j of steps) {
      const u = t.map((i) => (pos[i * 3] - j.x) * j.dx + (pos[i * 3 + 2] - j.z) * j.dz);
      const below = u.map((q) => q > 0), n = below.filter(Boolean).length;
      if (!n || n === 3 || t.every((i) => Math.abs((pos[i * 3] - j.x) * j.dz - (pos[i * 3 + 2] - j.z) * j.dx) > j.width / 2 + DROP_SIDE)) continue;
      const k = below.findIndex((q) => q === (n === 1)); // the corner on its own side
      const [l, p, q] = [t[k], t[(k + 1) % 3], t[(k + 2) % 3]], [ul, up, uq] = [u[k], u[(k + 1) % 3], u[(k + 2) % 3]];
      const cut = (b: number, ub: number, low: boolean): number => {
        const key = `${Math.min(l, b)},${Math.max(l, b)},${low}`, known = cuts.get(key);
        if (known !== undefined) return known;
        const m = ul / (ul - ub), x = pos[l * 3] + (pos[b * 3] - pos[l * 3]) * m, z = pos[l * 3 + 2] + (pos[b * 3 + 2] - pos[l * 3 + 2]) * m, off = low ? 0.01 : -0.01;
        const id = point(x, world.height(x + j.dx * off, z + j.dz * off), z);
        cuts.set(key, id);
        return id;
      };
      const mine = below[k];
      idx.push(l, cut(p, up, mine), cut(q, uq, mine), p, q, cut(q, uq, !mine), p, cut(q, uq, !mine), cut(p, up, !mine));
      return;
    }
    idx.push(...t);
  };
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      if (!keep[iz * nx + ix]) continue;
      if (fine[iz * nx + ix]) {
        for (let j = 0; j < SUB; j++) for (let i = 0; i < SUB; i++) quad(ix * SUB + i, iz * SUB + j, 1);
      } else quad(ix * SUB, iz * SUB, SUB);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // Rock on steep faces and in the mountains, snow on gentle ones: surface.ts draws both from `surf`.
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  const surf = new Float32Array(wildOf.length * 4);
  for (let i = 0; i < wildOf.length; i++) {
    const wild = wildOf[i];
    const x = pos[i * 3];
    const y = pos[i * 3 + 1];
    const z = pos[i * 3 + 2];
    const ny = nrm.getY(i);
    // Off-piste within reach: snow, with rock only on really steep faces.
    const steep = (1 - smoothstep(0.62, 0.8, ny + (valueNoise(x, z, 60, 501) - 0.5) * 0.15)) * Math.max(wild, offPiste[i]);
    // Mountain: the scenery beyond the fence, and the valley walls that rise well above the piste
    // away from it. Rock, with snow only where it settles; the skiable snow near the run stays.
    const wall = smoothstep(HW + 12, HW + 28, distOf[i]) * smoothstep(3, 12, y - pisteOf[i]);
    surf.set([Math.max(steep, smoothstep(0, 0.6, wild), wall, rocky[i]), edgeOf[i], offPiste[i], snowSettles(x, y, z, pisteOf[i])], i * 4);
  }
  geo.setAttribute('surf', new THREE.BufferAttribute(surf, 4));
  shadeSnow(pos, idx, nrm, geo.attributes.color as THREE.BufferAttribute, (i) => (surf[i * 4] < 0.8 ? 1 : 0));
  const w = weatherOf(world.track);
  const mesh = new THREE.Mesh(geo, surfaceMaterial({
    cell: SURFACE.cell, tilt: SURFACE.tilt, haze: 1, sparkle: isClear(w) ? SURFACE.sparkle : w.night && !w.rain ? SURFACE.sparkle * 0.5 : 0,
    ...(world.track.corduroy ? { map: groomTexture() } : {}),
  }));
  mesh.receiveShadow = true;
  return mesh;
}

/** Groomed lines, for corduroy days: across = distance from the middle of the piste; bottom half striped (piste), top half plain. */
function groomTexture(): THREE.Texture {
  const w = 64;
  const h = 32;
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const line = y < h / 2 ? smoothstep(0.62, 0.86, Math.abs((x / w) * 2 - 1)) : 0;
      const v = 1 - VISUAL.groomStrength * line;
      data.set([255 * v, 255 * (1 - (1 - v) * 0.75), 255 * (1 - (1 - v) * 0.35), 255], (y * w + x) * 4);
    }
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** A big hazy slope far below the course, so cliff drops read as height instead of sky. */
function buildValleyFloor(world: World): THREE.Mesh {
  const t = world.track;
  const mid = polyAt(t.route, (t.startS + t.finishS) / 2, newHit());
  const zMid = mid.z;
  const size = 4000;
  const geo = new THREE.PlaneGeometry(size, size, 40, 40).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const depth = (t.terrain.dropDepth ?? 60) + 260; // under the background mountains; only seen far away
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + mid.x;
    const z = pos.getZ(i) + zMid;
    pos.setX(i, x);
    pos.setZ(i, z);
    // Follows the mountain's grade far below, with gentle rolling hills.
    pos.setY(i, world.baseH(z) - depth + 25 * valueNoise(x, z, 260, 91));
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, toon(LOOK.valley));
}

// ---------------- trees & rocks ----------------
// Obstacles keep their gameplay shape (collision radius, height) from the track; only how they
// look is chosen here, from where they stand: forests get dense spruce and frosted trees, cliff
// edges get wind-bent pines, snags and crags, the top of the course is wintry, chutes are lined
// with crags. Picks are seeded from the position, so everyone sees the same mountain.

type Mix<K extends string> = [K, number][];
const TREE_MIX: Record<'normal' | 'forest' | 'edge' | 'top', Mix<TreeKind>> = {
  normal: [['pine', 26], ['spruce', 18], ['snowpine', 12], ['frosted', 12], ['frostedspruce', 8], ['larch', 5], ['leaning', 4], ['bare', 3]],
  forest: [['pine', 22], ['spruce', 26], ['frosted', 16], ['frostedspruce', 14], ['snowpine', 12], ['larch', 5], ['leaning', 2], ['bare', 1]],
  edge: [['leaning', 30], ['pine', 22], ['snowpine', 20], ['bare', 16], ['spruce', 12]],
  top: [['frosted', 26], ['snowpine', 24], ['frostedspruce', 14], ['pine', 14], ['bare', 12], ['leaning', 10]],
};
const ROCK_MIX: Record<'normal' | 'chute' | 'edge' | 'piste', Mix<RockKind>> = {
  normal: [['boulder', 40], ['snowcap', 30], ['cluster', 20], ['crag', 10]],
  chute: [['crag', 35], ['boulder', 30], ['cluster', 20], ['snowcap', 15]],
  edge: [['crag', 35], ['boulder', 35], ['cluster', 30]],
  piste: [['snowcap', 45], ['boulder', 40], ['cluster', 15]],
};
const SEEDS: Record<string, number> = { frosted: 3, frostedspruce: 3, larch: 2, bare: 2, leaning: 3, crag: 3 }; // variants per kind (default 4)

/** Position hash → [0, 1). */
function hash(x: number, z: number, salt: number): number {
  let h = Math.imul(Math.round(x * 10) | 0, 73856093) ^ Math.imul(Math.round(z * 10) | 0, 19349663) ^ Math.imul(salt, 83492791);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

function pickFrom<K extends string>(mix: Mix<K>, r: number, boost?: (k: K) => number): K {
  const w = mix.map(([k, v]) => v * (boost ? boost(k) : 1));
  let x = r * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < mix.length; i++) if ((x -= w[i]) <= 0) return mix[i][0];
  return mix[0][0];
}

interface Placement { x: number; y: number; z: number; rot: number; sx: number; sy: number; sz: number }

/** Instanced toon meshes (+ outlines) for every (kind, seed) prototype that got placements. */
class PropBatch {
  private protos = new Map<string, BakedProp>();
  private placed = new Map<string, Placement[]>();

  proto(type: 'tree' | 'rock', kind: string, seed: number): BakedProp {
    const key = `${type}:${kind}:${seed}`;
    let p = this.protos.get(key);
    if (!p) {
      p = bakeProp(type === 'tree' ? buildTree(kind as TreeKind, seed) : buildRock(kind as RockKind, seed));
      this.protos.set(key, p);
    }
    return p;
  }

  add(type: 'tree' | 'rock', kind: string, seed: number, pl: Placement): void {
    this.proto(type, kind, seed);
    const key = `${type}:${kind}:${seed}`;
    const list = this.placed.get(key) ?? [];
    list.push(pl);
    this.placed.set(key, list);
  }

  build(): Props {
    const g = new THREE.Group();
    // Faceted like the kit: the normals stored are hull normals (for the outline), so the fill
    // shades flat from its faces instead. MeshToonMaterial honours flatShading at runtime.
    const mat = cloudShade(Object.assign(toon(0xffffff, { vertexColors: true }), { flatShading: true }));
    const out = outlineMaterial(LOOK.propOutline);
    const spots = new Map<number, TreeSpot[]>(); // trees by where they stand
    const cell = (x: number, z: number) => Math.floor(x / CELL) * 100_003 + Math.floor(z / CELL);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const sets: PropSet[] = [];
    for (const [key, list] of this.placed) {
      const proto = this.protos.get(key)!;
      const n = list.length;
      const body = new THREE.InstancedMesh(proto.geo, mat, n);
      const edge = new THREE.InstancedMesh(proto.outline, out, n);
      edge.instanceMatrix = body.instanceMatrix; // the same trees: one upload for both
      const shadow = new THREE.InstancedMesh(proto.geo, mat, n); // only the ones near the skier cast shadows
      const all = new Float32Array(n * 16);
      const spheres = new Float32Array(n * 4);
      list.forEach((pl, i) => {
        m.compose(p.set(pl.x, pl.y, pl.z), q.setFromAxisAngle(up, pl.rot), s.set(pl.sx, pl.sy, pl.sz));
        m.toArray(all, i * 16);
        body.setMatrixAt(i, m);
        shadow.setMatrixAt(i, m);
        const half = (proto.height * pl.sy) / 2;
        const [type, kind] = key.split(':');
        if (type === 'tree') {
          const c = cell(pl.x, pl.z), h = proto.height * pl.sy;
          if (!spots.has(c)) spots.set(c, []);
          spots.get(c)!.push({ x: pl.x, y: pl.y, z: pl.z, h, r: proto.radius * pl.sx, snow: TREE_SNOW[kind as TreeKind] ?? 0, small: kind === 'sapling' || kind === 'buried', set: sets.length, i, shaken: -1e9 });
        }
        spheres.set([pl.x, pl.y + half, pl.z, Math.hypot(proto.radius * Math.max(pl.sx, pl.sz), half)], i * 4);
      });
      body.castShadow = true;
      edge.userData.outline = true;
      shadow.castShadow = true;
      shadow.visible = false; // until culling starts (the replay page draws them all, the old way)
      shadow.layers.set(PROP_SHADOW_LAYER);
      for (const x of [body, edge, shadow]) x.frustumCulled = false; // culled tree by tree below
      g.add(body, edge, shadow);
      sets.push({ body, edge, shadow, all, spheres, n, seen: new Int32Array(n), cast: new Int32Array(n), nSeen: -1, nCast: -1, springy: new Springy(all) });
    }

    let culling = false;
    let shadows = true;
    let outlines = true;
    const view = new THREE.Frustum();
    const sun = new THREE.Frustum();
    const vp = new THREE.Matrix4();
    // Is the sphere inside the frustum (planes point inwards)?
    const inside = (f: THREE.Frustum, x: number, y: number, z: number, r: number) => {
      for (const pl of f.planes) if (pl.normal.x * x + pl.normal.y * y + pl.normal.z * z + pl.constant < -r) return false;
      return true;
    };
    const copy = (from: Float32Array, i: number, to: THREE.InstancedBufferAttribute, k: number) => {
      (to.array as Float32Array).set(from.subarray(i * 16, i * 16 + 16), k * 16);
    };
    const upload = (a: THREE.InstancedBufferAttribute, count: number) => {
      a.clearUpdateRanges();
      if (count) a.addUpdateRange(0, count * 16);
      a.needsUpdate = true;
    };
    const showShadows = () => {
      for (const x of sets) {
        x.body.castShadow = shadows && !culling;
        x.shadow.visible = shadows && culling;
      }
    };

    const trees: Trees = {
      near(x, z, r, fn) {
        for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
          for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) spots.get(i * 100_003 + j)?.forEach(fn);
        }
      },
      push: (t, lean, dx, dz, how) => sets[t.set].springy.push(t.i, lean, dx, dz, how),
      update(dt) {
        for (const x of sets) if (x.springy.update(dt)) x.nSeen = x.nCast = -1; // sent again by the next cull
      },
    };

    return {
      group: g,
      trees,
      setTrees(sh, ol) {
        shadows = sh;
        outlines = ol;
        for (const x of sets) x.edge.visible = ol;
        showShadows();
      },
      cull(camera, far, shadowCamera) {
        if (!culling) {
          culling = true;
          showShadows();
        }
        camera.updateMatrixWorld();
        view.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
        // The shadow camera's matrices are from the last frame (the renderer sets them): a little margin.
        const sunOk = shadows && !!shadowCamera;
        if (sunOk) sun.setFromProjectionMatrix(vp.multiplyMatrices(shadowCamera!.projectionMatrix, shadowCamera!.matrixWorldInverse));
        const cx = camera.position.x;
        const cz = camera.position.z;
        for (const x of sets) {
          // Pass 1: which trees, compared with last frame's (most frames nothing changes: nothing is sent).
          let k = 0;
          let ks = 0;
          let same = true;
          let sameCast = true;
          for (let i = 0; i < x.n; i++) {
            const j = i * 4;
            const sx = x.spheres[j], sy = x.spheres[j + 1], sz = x.spheres[j + 2], r = x.spheres[j + 3];
            const dx = sx - cx, dz = sz - cz;
            if (dx * dx + dz * dz < (far + r) * (far + r) && inside(view, sx, sy, sz, r)) {
              if (x.seen[k] !== i) {
                same = false;
                x.seen[k] = i;
              }
              k++;
            }
            if (sunOk && inside(sun, sx, sy, sz, r + 3)) {
              if (x.cast[ks] !== i) {
                sameCast = false;
                x.cast[ks] = i;
              }
              ks++;
            }
          }
          if (!same || k !== x.nSeen) {
            for (let q = 0; q < k; q++) copy(x.all, x.seen[q], x.body.instanceMatrix, q);
            x.nSeen = k;
            x.body.count = x.edge.count = k;
            upload(x.body.instanceMatrix, k);
          }
          x.body.visible = k > 0;
          x.edge.visible = outlines && k > 0;
          if (sunOk) {
            if (!sameCast || ks !== x.nCast) {
              for (let q = 0; q < ks; q++) copy(x.all, x.cast[q], x.shadow.instanceMatrix, q);
              x.nCast = ks;
              x.shadow.count = ks;
              upload(x.shadow.instanceMatrix, ks);
            }
            x.shadow.visible = ks > 0;
          }
        }
      },
    };
  }
}

const CELL = 12; // m: how trees are sorted by place
/** How much snow there is to come off each kind of tree. */
const TREE_SNOW: Partial<Record<TreeKind, number>> = { frosted: 1, frostedspruce: 1, buried: 1, snowpine: 0.9, redwood: 0.7, sapling: 0.4, pine: 0.35, spruce: 0.35, leaning: 0.3, larch: 0.2, bare: 0.1 };

/** The layer of the trees' shadow-only copies: the sun's shadow camera sees it, the view doesn't. */
export const PROP_SHADOW_LAYER = 1;

interface PropSet {
  body: THREE.InstancedMesh;
  edge: THREE.InstancedMesh;
  shadow: THREE.InstancedMesh;
  all: Float32Array; // every tree's matrix
  spheres: Float32Array; // every tree's bounding sphere: x, y, z, r
  n: number;
  seen: Int32Array; // which trees were drawn last frame (the first nSeen), so an unchanged set isn't sent again
  cast: Int32Array; // … and which cast shadows
  nSeen: number;
  nCast: number;
  springy: Springy;
}

interface Props {
  group: THREE.Group;
  trees: Trees;
  setTrees(shadows: boolean, outlines: boolean): void;
  /** Draw only the trees and rocks in view and nearer than far (m), and give shadows only to the ones
   * in the sun's shadow box. Called before each frame; until it is, everything is drawn as before. */
  cull(camera: THREE.Camera, far: number, shadowCamera: THREE.Camera | null): void;
}

type Drawn = { type: 'tree' | 'rock'; kind: TreeKind | RockKind; seed: number; sx: number; sy: number; sink: number };
/** Which model a tree or rock is drawn as, and its size (redwoods and pylons are their own thing). */
function drawnAs(world: World, o: Obstacle, batch: PropBatch): Drawn {
  const t = world.track;
  const r1 = hash(o.x, o.z, 1);
  const r2 = hash(o.x, o.z, 2);
  const near = world.nearRoute(o.x, o.z, newHit());
  const s = near.s;
  const zone = world.zones.at(s);
  const edge = world.beyondEdge(o.x, o.z) > -10;
  if (o.kind === 'tree') {
    const wintry = !isClear(weatherOf(t)); // snowy, foggy and night days lean on the snowier trees
    const ctx = edge ? 'edge' : s < polyLength(t.route) * 0.12 ? 'top' : zone === 'forest' ? 'forest' : 'normal';
    const kind = pickFrom(TREE_MIX[ctx], r1, (k) => (wintry && (k === 'frosted' || k === 'frostedspruce' || k === 'snowpine') ? 2 : 1));
    // Sized from the collision radius (0.5–0.75 m) so bigger trunks get bigger trees, ±10%.
    const k = (o.r / 0.62) * 1.15 * (0.9 + hash(o.x, o.z, 4) * 0.2);
    return { type: 'tree', kind, seed: 1 + Math.floor(r2 * (SEEDS[kind] ?? 4)), sx: k, sy: k, sink: 0.15 };
  }
  const ctx = zone === 'chute' ? 'chute' : edge ? 'edge' : near.d < world.zones.halfWidth(s) ? 'piste' : 'normal';
  const kind = o.h < 0.85 && r1 < 0.5 ? 'slab' : pickFrom(ROCK_MIX[ctx], r1);
  const seed = 1 + Math.floor(r2 * (SEEDS[kind] ?? 4));
  const proto = batch.proto('rock', kind, seed);
  // Fit the rock to its collision shape: footprint ≈ radius, top ≈ the jump-over height.
  const sxz = (o.r * 1.05) / proto.radius;
  return { type: 'rock', kind, seed, sx: sxz, sy: kind === 'crag' ? sxz : Math.max(0.5, o.h / proto.height) * (kind === 'slab' ? 0.8 : 1), sink: 0.08 };
}

/** How tall each of a mountain's trees and rocks is drawn (m above its base), in order; null: not one of those (scripts/hitboxes.ts). */
export function drawnTops(world: World): (number | null)[] {
  const batch = new PropBatch();
  return world.track.obstacles.map((o) => {
    if (o.kind === 'pylon' || o.h >= 20) return null;
    const d = drawnAs(world, o, batch);
    return batch.proto(d.type, d.kind, d.seed).height * d.sy - d.sink;
  });
}

function buildObstacles(world: World, opts: WorldOptions): Props {
  const t = world.track;
  const batch = new PropBatch();
  const sc = scenery(world);

  for (const o of t.obstacles) {
    if (o.kind === 'pylon') continue; // drawn by their set piece (lift tower, arch leg, signpost)
    const rot = hash(o.x, o.z, 3) * Math.PI * 2;
    const ground = sc.height(o.x, o.z); // the drawn ground (same as the sim's where you can reach)
    if (sc.last.wild > 0.5) {
      // Out of reach in the scenery: skip anything that would sit on a steep rock face.
      const e = 2;
      const gx = (sc.height(o.x + e, o.z) - sc.height(o.x - e, o.z)) / (2 * e);
      const gz = (sc.height(o.x, o.z + e) - sc.height(o.x, o.z - e)) / (2 * e);
      if (gx * gx + gz * gz > 0.8) continue;
    }
    if (o.kind === 'tree' && o.h >= 20) {
      // Redwood (generator 17): drawn to its trunk radius and height. Shorter in the overlay video,
      // whose camera hangs far above the course.
      const k = o.r / 2;
      const sy = (o.h / 40) * (0.92 + hash(o.x, o.z, 4) * 0.16) * (opts.overlay ? 0.3 : 1);
      batch.add('tree', 'redwood', 1 + Math.floor(hash(o.x, o.z, 2) * 3), { x: o.x, y: ground - 0.3, z: o.z, rot, sx: k, sy, sz: k });
    } else {
      const d = drawnAs(world, o, batch);
      batch.add(d.type, d.kind, d.seed, { x: o.x, y: ground - d.sink, z: o.z, rot, sx: d.sx, sy: d.sy, sz: d.sx });
    }
  }
  addEdgeDecor(world, batch);
  return batch.build();
}

/** The day's own trees and rocks from beside its start, stood on level snow, for the podium's background
 * (podium3d.ts). place: where one goes, from metres downhill of the start and to the side (null: leave it out). */
export function buildStartTrees(world: World, place: (down: number, side: number) => { x: number; z: number } | null): THREE.Object3D {
  const batch = new PropBatch(), l = world.track.start;
  for (const o of world.track.obstacles) {
    if (o.kind === 'pylon') continue;
    const dx = o.x - l.x, dz = o.z - l.z, at = place(dx * l.dx + dz * l.dz, dx * l.dz - dz * l.dx);
    if (!at) continue;
    const rot = hash(o.x, o.z, 3) * Math.PI * 2;
    if (o.kind === 'tree' && o.h >= 20) {
      batch.add('tree', 'redwood', 1 + Math.floor(hash(o.x, o.z, 2) * 3), { ...at, y: -0.3, rot, sx: o.r / 2, sy: o.h / 40, sz: o.r / 2 });
    } else {
      const d = drawnAs(world, o, batch);
      batch.add(d.type, d.kind, d.seed, { ...at, y: -d.sink, rot, sx: d.sx, sy: d.sy, sz: d.sx });
    }
  }
  return batch.build().group;
}

/**
 * Decoration along the piste edges (no collision): saplings, buried pines and scree, so the
 * run edges don't end in bare snow. Kept off shortcuts, jumps, the start and cliff edges.
 */
function addEdgeDecor(world: World, batch: PropBatch): void {
  const t = world.track;
  const len = polyLength(t.route);
  const at = newHit();
  const sh = newHit();
  for (let s = 40; s < len - 30; s += VISUAL.decorSpacing) {
    world.routeAt(s, at);
    const half = world.zones.halfWidth(s);
    if (world.zones.weight('ridge', s) > 0.05) continue;
    for (const side of [-1, 1]) {
      const r = hash(s, side, 11);
      if (r > VISUAL.decorChance) continue;
      const off = half + 1.5 + hash(s, side, 12) * 7;
      const x = at.x + at.dz * off * side;
      const z = at.z - at.dx * off * side;
      if (world.beyondEdge(x, z) > -3) continue;
      if (t.shortcuts.some((sc, i) => world.nearShortcut(i, x, z, sh).d < sc.halfWidth + 3 && sh.s > 0 && sh.s < polyLength(sc.path))) continue;
      if (t.jumps.some((j) => (x - j.x) ** 2 + (z - j.z) ** 2 < (j.width + j.length + 8) ** 2)) continue;
      if (t.obstacles.some((o) => (x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + 1.2) ** 2)) continue;
      const kr = hash(s, side, 13);
      const rot = hash(s, side, 14) * Math.PI * 2;
      const seed = 1 + Math.floor(hash(s, side, 15) * 4);
      const y = world.height(x, z);
      const k = 0.85 + hash(s, side, 16) * 0.3;
      if (kr < 0.4) batch.add('tree', 'sapling', seed, { x, y: y - 0.05, z, rot, sx: k, sy: k, sz: k });
      else if (kr < 0.65) batch.add('tree', 'buried', seed, { x, y: y - 0.1, z, rot, sx: k, sy: k, sz: k });
      else batch.add('rock', 'pebbles', seed, { x, y: y - 0.03, z, rot, sx: k, sy: k, sz: k });
    }
  }
}

/** Small orange/blue poles marking the piste edges. */
function buildPistePoles(world: World): Poles & { mesh: THREE.InstancedMesh } {
  const t = world.track;
  const ss: number[] = [];
  for (let s = t.startS; s <= t.finishS; s += VISUAL.poleSpacing) ss.push(s);
  const mesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.1, 0.1, VISUAL.poleHeight, 6).translate(0, VISUAL.poleHeight / 2, 0),
    toon(0xffffff),
    ss.length * 2,
  );
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  const p = newHit();
  const spots: number[] = [];
  let k = 0;
  for (const s of ss) {
    polyAt(t.route, s, p);
    for (const side of [-1, 1]) {
      const off = side * (world.zones.halfWidth(s) + 1);
      const x = p.x + p.dz * off;
      const z = p.z - p.dx * off;
      m.makeTranslation(x, world.height(x, z), z);
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k++, c.set(side < 0 ? LOOK.markers[0] : LOOK.markers[1]));
      spots.push(x, z);
    }
  }
  const springy = new Springy(mesh.instanceMatrix.array as Float32Array);
  return {
    mesh,
    near(x, z, r, fn) {
      for (let i = 0; i < spots.length; i += 2) if (Math.abs(spots[i] - x) < r && Math.abs(spots[i + 1] - z) < r) fn(i / 2, spots[i], spots[i + 1]);
    },
    push: (i, lean, dx, dz, how) => springy.push(i, lean, dx, dz, how),
    update(dt) {
      if (springy.update(dt)) mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/**
 * Yellow arrow boards on the outside of sharp corners, facing you as you come in: the piste goes
 * this way. Anything straight on past them is off-piste or a shortcut.
 */
function buildTurnSigns(world: World): THREE.Object3D | null {
  const t = world.track;
  const T = VISUAL.turnSigns;
  const R = t.route;
  const dir = (i: number) => Math.atan2(R.x[i + 1] - R.x[i], R.z[i + 1] - R.z[i]);
  const p = newHit();
  const h = newHit();
  const spots: { x: number; z: number; yaw: number; side: number }[] = [];
  const last = Math.min(R.x.length - 2, Math.floor(t.finishS / R.step));
  for (let i = Math.ceil(t.startS / R.step); i < last; ) {
    const bend = dir(i + 1) - dir(i);
    if (Math.abs(bend) < R.step / T.sharp) {
      i++;
      continue;
    }
    let j = i;
    while (j < last && Math.sign(dir(j + 1) - dir(j)) === Math.sign(bend) && Math.abs(dir(j + 1) - dir(j)) >= R.step / T.sharp) j++;
    const turn = dir(j) - dir(i);
    if (Math.abs(turn) >= T.minTurn) {
      // Heading grows towards +x, which is the across vector's + side: the outside is the other one.
      const side = -Math.sign(turn);
      const len = (j - i) * R.step;
      const n = Math.min(T.most, Math.max(2, Math.round(len / T.spacing)));
      const facing = dir(i) + turn * 0.35; // all boards of a corner face the way you come in
      for (let k = 0; k < n; k++) {
        const s = i * R.step + (len * (k + 0.5)) / n;
        polyAt(R, s, p);
        const off = side * (world.zones.halfWidth(s) + T.off);
        const x = p.x + p.dz * off;
        const z = p.z - p.dx * off;
        if (world.beyondEdge(x, z) > -1.5) continue;
        if (world.nearRoute(x, z, h).d < world.zones.halfWidth(h.s) + 1) continue; // on another part of the piste
        if (t.shortcuts.some((sc, q) => world.nearShortcut(q, x, z, h).d < sc.halfWidth + 1.8)) continue;
        if (t.obstacles.some((o) => (x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + 1.4) ** 2)) continue;
        spots.push({ x, z, yaw: facing, side: -side });
      }
    }
    i = j + 1;
  }
  if (spots.length === 0) return null;
  const W = 2.6;
  const H = 1.3;
  const pos: number[] = [];
  const col: number[] = [];
  const yellow = new THREE.Color(LOOK.gateMarker);
  const dark = new THREE.Color(LOOK.outline);
  const tri = (c: THREE.Color, pts: number[][]) => {
    for (const q of pts) {
      pos.push(q[0], q[1], q[2]);
      col.push(c.r, c.g, c.b);
    }
  };
  const quad = (c: THREE.Color, a: number[], b: number[], d: number[], e: number[]) => tri(c, [a, b, d, a, d, e]);
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  for (const s of spots) {
    // Board-local: x across as you see it (right = +), y up, z towards you.
    m.makeRotationY(s.yaw + Math.PI);
    m.setPosition(s.x, world.height(s.x, s.z), s.z);
    const P = (x: number, y: number, z: number) => v.set(x, y, z).applyMatrix4(m).toArray();
    const box = (c: THREE.Color, x0: number, x1: number, y0: number, y1: number, z: number) => quad(c, P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z));
    for (const x of [-W * 0.32, W * 0.32]) box(dark, x - 0.07, x + 0.07, -0.4, 1.1, 0);
    box(dark, -W / 2 - 0.09, W / 2 + 0.09, 1.0 - 0.09, 1.0 + H + 0.09, 0.02);
    box(yellow, -W / 2, W / 2, 1.0, 1.0 + H, 0.05);
    const f = -s.side; // + side is on your left
    for (const c of [-0.62, 0.18]) {
      const y = 1.0 + H / 2;
      const a = 0.4;
      for (const u of [-1, 1]) quad(dark, P(f * c, y + u * a, 0.08), P(f * (c + 0.34), y + u * a, 0.08), P(f * (c + 0.78), y, 0.08), P(f * (c + 0.44), y, 0.08));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
}

/** A chunky downward arrow that floats over the next gate. */
/** World position of a jump-local point: u along the direction of travel, v across. */
const jumpPoint = (j: Jump, u: number, v: number) => ({ x: j.x + j.dx * u + j.dz * v, z: j.z + j.dz * u - j.dx * v });

/** Kicker: the ramp surface at fine resolution (orange lip) plus its front face. */
/**
 * Kicker: a built snow ramp. Groomed top with faint corduroy, solid shaded side walls down to the
 * slope, blue paint lines along both edges, an orange-and-white striped lip, and a marker pole with
 * a pennant at each lip corner so you can see it coming. Looks only (the sim has its own shape).
 */
function buildKicker(world: World, j: Jump): THREE.Group {
  const g = new THREE.Group();
  const nv = 14;
  const nu = Math.max(8, Math.ceil(j.length / 0.4));
  const lipLen = Math.min(0.85, j.length * 0.12); // striped band at the top
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const snow = new THREE.Color(0xf6f9ff);
  const cord = new THREE.Color(0xe6eefb); // corduroy stripes
  const wall = new THREE.Color(0xeef4fd);
  const wallLow = new THREE.Color(0xdbe6f5);
  const paint = new THREE.Color(0x1e7bff);
  const orange = new THREE.Color(0xff7a1a);
  const white = new THREE.Color(0xffffff);
  const top = (u: number, v: number) => {
    const p = jumpPoint(j, u, v);
    return { x: p.x, y: world.height(p.x, p.z) + 0.03, z: p.z };
  };
  const quad = (a: number, b: number, c: number, d: number) => idx.push(a, b, c, b, d, c);
  const vert = (x: number, y: number, z: number, c: THREE.Color) => {
    pos.push(x, y, z);
    col.push(c.r, c.g, c.b);
    return pos.length / 3 - 1;
  };

  // Top: cells laid out on the edges of every stripe (corduroy, paint lines, lip stripes) so
  // each one is crisp. Colour per cell from its centre.
  const W = j.width / 2;
  const vs = new Set<number>([-W, W]);
  for (let v = -W; v < W; v += 0.45) vs.add(+v.toFixed(3)); // corduroy
  for (let v = -W; v < W; v += 1.1) vs.add(+v.toFixed(3)); // lip stripes
  for (const e of [0.18, 0.36]) {
    vs.add(-W + e);
    vs.add(W - e);
  }
  const vList = [...vs].filter((v) => v >= -W && v <= W).sort((a, b) => a - b);
  const uList: number[] = [];
  for (let iu = 0; iu <= nu; iu++) uList.push(-j.length + (j.length * iu) / nu);
  uList.push(-lipLen);
  uList.sort((a, b) => a - b);
  const cellColour = (u: number, v: number): THREE.Color => {
    const fromEdge = W - Math.abs(v);
    if (u > -lipLen) return Math.floor((v + W) / 1.1) % 2 === 0 ? orange : white;
    if (fromEdge > 0.18 && fromEdge < 0.36) return paint;
    return Math.floor((v + W) / 0.45) % 2 === 0 ? snow : cord;
  };
  for (let a = 0; a < uList.length - 1; a++) {
    const u0 = uList[a];
    const u1 = uList[a + 1];
    if (u1 - u0 < 1e-4) continue;
    for (let b = 0; b < vList.length - 1; b++) {
      const v0 = vList[b];
      const v1 = vList[b + 1];
      if (v1 - v0 < 1e-4) continue;
      const c = cellColour((u0 + u1) / 2, (v0 + v1) / 2);
      const p = [top(u0, v0), top(u0, v1), top(u1, v0), top(u1, v1)];
      const n = p.map((q) => vert(q.x, q.y, q.z, c));
      quad(n[0], n[1], n[2], n[3]);
    }
  }

  // Side walls, from the top edge down to the slope underneath (darker towards the bottom).
  for (const side of [0, nv]) {
    const v = -j.width / 2 + (j.width * side) / nv;
    for (let iu = 0; iu < nu; iu++) {
      const u0 = -j.length + (j.length * iu) / nu;
      const u1 = u0 + j.length / nu;
      const a = top(u0, v);
      const b = top(u1, v);
      const pa = jumpPoint(j, u0, v);
      const pb = jumpPoint(j, u1, v);
      const ga = world.heightBase(pa.x, pa.z) - 0.05;
      const gb = world.heightBase(pb.x, pb.z) - 0.05;
      const n = [vert(a.x, a.y, a.z, wall), vert(b.x, b.y, b.z, wall), vert(pa.x, Math.min(ga, a.y), pa.z, wallLow), vert(pb.x, Math.min(gb, b.y), pb.z, wallLow)];
      if (side === 0) quad(n[0], n[2], n[1], n[3]);
      else quad(n[0], n[1], n[2], n[3]);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const flat = geo.toNonIndexed();
  flat.computeVertexNormals();
  const mesh = new THREE.Mesh(flat, toon(0xffffff, { vertexColors: true, side: THREE.DoubleSide }));
  mesh.receiveShadow = true;
  g.add(mesh);
  // The face under the lip, where you take off: snow, a shade darker.
  g.add(buildFace(j, 0xe3ecf8, (p) => world.height(p.x - j.dx * 0.01, p.z - j.dz * 0.01), (p) => world.heightBase(p.x + j.dx * 0.01, p.z + j.dz * 0.01), true));

  // Marker poles with pennants at both lip corners.
  const poleMat = toon(0xff7a1a);
  const flagMat = toon(0xffc21a, { side: THREE.DoubleSide });
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.06, 1.9, 6);
  const flagGeo = new THREE.BufferGeometry();
  flagGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.42, 0, 0.62, -0.21, 0], 3));
  flagGeo.computeVertexNormals();
  for (const v of [-j.width / 2 - 0.25, j.width / 2 + 0.25]) {
    const p = jumpPoint(j, -0.15, v);
    const y = world.heightBase(p.x, p.z);
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(p.x, y + 0.95, p.z);
    pole.castShadow = true;
    pole.add(new THREE.Mesh(outlineGeometry(poleGeo), outlineMaterial(LOOK.outlineThin)));
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(0, 0.92, 0);
    flag.rotation.y = Math.atan2(-j.dx, -j.dz) + Math.PI / 2; // streams back up the slope
    pole.add(flag);
    g.add(pole);
  }
  return g;
}

/** Cliff: a dark rock face at the drop edge. */
/** One step of a staircase (generator 18): right across the piste, not a shortcut's cliff. */
const isStep = (world: World, j: Jump) => j.kind === 'drop' && j.width >= world.track.terrain.pisteHalfWidth * 2 - 0.1;

function buildCliffFace(world: World, j: Jump): THREE.Object3D {
  if (isStep(world, j)) {
    const face = buildFace({ ...j, width: j.width + DROP_SIDE * 2 }, LOOK.stepFace, (p) => world.height(p.x - j.dx * 0.01, p.z - j.dz * 0.01), (p) => world.height(p.x + j.dx * 0.05, p.z + j.dz * 0.05) - 0.3, true);
    // A dye line along the edge, so you see the step coming.
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= 24; i++) {
      for (const u of [-0.75, -0.1]) {
        const p = jumpPoint(j, u, -j.width / 2 + (j.width * i) / 24);
        pos.push(p.x, world.height(p.x, p.z) + 0.1, p.z);
      }
      if (i < 24) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    face.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: LOOK.stepEdge, side: THREE.DoubleSide })));
    return face;
  }
  return buildFace(j, 0x5d6573, (p) => world.height(p.x - j.dx * 0.01, p.z - j.dz * 0.01), (p) => world.height(p.x + j.dx * 0.05, p.z + j.dz * 0.05) - 0.3);
}

function buildFace(
  j: Jump, color: number, top: (p: { x: number; z: number }) => number, bottom: (p: { x: number; z: number }) => number, toonShaded = false,
): THREE.Mesh {
  const segs = toonShaded ? 48 : 12;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const p = jumpPoint(j, 0, -j.width / 2 + (j.width * i) / segs);
    const t = top(p);
    pos.push(p.x, t, p.z, p.x, Math.min(bottom(p), t), p.z);
    if (i < segs) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, toonShaded ? toon(color, { side: THREE.DoubleSide }) : new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, flatShading: true }));
}

/**
 * A subtle hint at each shortcut's entrance: faint ski tracks of earlier skiers peeling off
 * into it, and one small weathered stake. No sign: spotting it is part of the skill.
 */
function buildShortcutSigns(world: World): THREE.Group {
  const g = new THREE.Group();
  const trackMat = new THREE.MeshBasicMaterial({ color: 0x9fb4cf, transparent: true, opacity: 0.45, depthWrite: false });
  const stakeMat = new THREE.MeshLambertMaterial({ color: 0x8a6a48, flatShading: true });
  const p = newHit();
  world.track.shortcuts.forEach((sc, n) => {
    if (sc.secret) return; // nothing gives it away
    const len = polyLength(sc.path);
    const reach = Math.min(45, len * 0.45);
    // Two skiers' tracks, each a pair of grooves, wandering a little.
    for (const [lane, phase] of [[-0.9, 0], [1.1, 2.1]]) {
      for (const ski of [-0.17, 0.17]) {
        const pos: number[] = [];
        const idx: number[] = [];
        const segs = Math.ceil(reach / 1.5);
        for (let i = 0; i <= segs; i++) {
          const s = 4 + ((reach - 4) * i) / segs;
          polyAt(sc.path, s, p);
          const off = lane + ski + 0.6 * Math.sin(s * 0.18 + phase + n);
          const x = p.x + p.dz * off;
          const z = p.z - p.dx * off;
          for (const w of [-0.05, 0.05]) {
            const xx = x + p.dz * w;
            const zz = z - p.dx * w;
            pos.push(xx, world.height(xx, zz) + 0.04, zz);
          }
          if (i < segs) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setIndex(idx);
        g.add(new THREE.Mesh(geo, trackMat));
      }
    }
    // A short, slightly leaning wooden stake at the edge of the entrance.
    polyAt(sc.path, Math.min(14, len / 3), p);
    const off = sc.halfWidth + 0.8;
    const x = p.x + p.dz * off;
    const z = p.z - p.dx * off;
    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.1, 5).translate(0, 0.5, 0), stakeMat);
    stake.position.set(x, world.height(x, z), z);
    stake.rotation.set(0.12, n * 1.7, -0.1);
    g.add(stake);
  });
  return g;
}
