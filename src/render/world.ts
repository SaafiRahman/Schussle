// Scenery built from the track: terrain mesh, trees and rocks, gates, jumps, cliffs,
// shortcut signs, split lines, start and finish. Render-only, no gameplay effect.
import * as THREE from 'three';
import { VISUAL } from '../config.ts';
import type { Gate, Jump, Line } from '../track/types.ts';
import { valueNoise } from '../sim/math.ts';
import { newHit, polyAt, polyLength, type World } from '../sim/world.ts';
import { GATE_MISSED, GATE_PASSED, GATE_PENDING, GATE_SKIPPED } from '../sim/skier.ts';

const STEP = 2.5; // terrain mesh resolution (m)
const HALF_EXTENT = 110; // mesh reaches this far from the route

const COLORS = {
  groomed: new THREE.Color(0xffffff),
  powder: new THREE.Color(0xe4ecfa),
  ice: new THREE.Color(0xbfe6f5),
  rock: new THREE.Color(0x6f7787),
  red: 0xff3b3b,
  blue: 0x2e7bff,
  passed: 0x3ddc6b,
  missed: 0x8a8f99,
  shortcut: 0xff8a1f,
};

export interface WorldView {
  /** Recolour gates from the skier's per-gate results. */
  updateGates(results: number[]): void;
}

export function buildWorld(scene: THREE.Scene, world: World): WorldView {
  const t = world.track;
  scene.add(buildTerrain(world));
  scene.add(buildValleyFloor(world));
  scene.add(buildObstacles(world));
  scene.add(buildPistePoles(world));
  for (const j of t.jumps) scene.add(j.kind === 'drop' ? buildCliffFace(world, j) : buildKicker(world, j));
  scene.add(buildShortcutSigns(world));
  scene.add(buildLine(world, t.start, 0x2e7bff, 0.6));
  for (const cp of t.checkpoints) scene.add(buildLine(world, cp, 0x7fd3ff, 0.35));
  scene.add(buildLine(world, t.finish, 0xff3b3b, 0.6));
  scene.add(buildArch(world, t.finish, 0xff3b3b, 0xffd21f));
  scene.add(buildArch(world, t.start, 0x2e7bff, null, 3)); // no banner: it would block the start view
  const gates = t.gates.map((g) => buildGate(world, g));
  for (const g of gates) scene.add(g.group);
  let last: number[] = [];
  return {
    updateGates(results) {
      for (let i = 0; i < gates.length; i++) {
        if (results[i] !== last[i]) gates[i].setState(results[i]);
      }
      last = results.slice();
    },
  };
}

/** Terrain grid over the course area; only cells within HALF_EXTENT of the route are built. */
function buildTerrain(world: World): THREE.Mesh {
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
  // Which cells to build: near the route (checked at the cell centre, with a margin).
  const keep = new Uint8Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const d = world.nearRoute(x0 + (ix + 0.5) * STEP, z0 + (iz + 0.5) * STEP, hit).d;
      if (d < HALF_EXTENT) keep[iz * nx + ix] = 1;
    }
  }
  const vid = new Int32Array((nx + 1) * (nz + 1)).fill(-1);
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const vertex = (ix: number, iz: number): number => {
    const k = iz * (nx + 1) + ix;
    if (vid[k] >= 0) return vid[k];
    const x = x0 + ix * STEP;
    const z = z0 + iz * STEP;
    vid[k] = pos.length / 3;
    pos.push(x, world.heightBase(x, z), z);
    const past = world.beyondEdge(x, z);
    if (past > 1) c.copy(COLORS.rock).offsetHSL(0, 0, Math.min(0.08, past * 0.004) - 0.04 * valueNoise(x, z, 4, 79));
    else c.copy(COLORS[world.snowAt(x, z)]);
    // Soft blue-grey patches so speed and bumps read on the white snow.
    const patch = valueNoise(x, z, 7, 77) * 0.6 + valueNoise(x, z, 2.5, 78) * 0.4;
    c.offsetHSL(0, 0, -0.06 - 0.06 * patch);
    col.push(c.r, c.g, Math.min(1, c.b + 0.03));
    return vid[k];
  };
  const idx: number[] = [];
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      if (!keep[iz * nx + ix]) continue;
      const a = vertex(ix, iz);
      const b = vertex(ix + 1, iz);
      const d = vertex(ix, iz + 1);
      const e = vertex(ix + 1, iz + 1);
      idx.push(a, d, b, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.receiveShadow = true;
  return mesh;
}

/** A big hazy slope far below the course, so cliff drops read as height instead of sky. */
function buildValleyFloor(world: World): THREE.Mesh {
  const t = world.track;
  const mid = polyAt(t.route, (t.startS + t.finishS) / 2, newHit());
  const zMid = mid.z;
  const size = 4000;
  const geo = new THREE.PlaneGeometry(size, size, 40, 40).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const depth = (t.terrain.dropDepth ?? 60) + 90;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + mid.x;
    const z = pos.getZ(i) + zMid;
    pos.setX(i, x);
    pos.setZ(i, z);
    // Follows the mountain's grade far below, with gentle rolling hills.
    pos.setY(i, -t.terrain.grade * z - depth + 25 * valueNoise(x, z, 260, 91));
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xdfe9f5, flatShading: true }));
}

function buildObstacles(world: World): THREE.Group {
  const obs = world.track.obstacles;
  const trees = obs.filter((o) => o.kind === 'tree');
  const rocks = obs.filter((o) => o.kind === 'rock');
  const g = new THREE.Group();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const e = new THREE.Euler();
  const tint = new THREE.Color();
  let seed = 1;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

  const foliage = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1, 3, 7).translate(0, 2.6, 0),
    new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }),
    trees.length,
  );
  const trunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.3, 0.38, 1.2, 6).translate(0, 0.6, 0),
    new THREE.MeshLambertMaterial({ color: 0x7a4a2a, flatShading: true }),
    trees.length,
  );
  trees.forEach((o, i) => {
    const scale = o.r * 2.3; // foliage looks a bit wider than its collision radius (forgiving)
    p.set(o.x, world.height(o.x, o.z) - 0.15, o.z);
    q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rnd() * Math.PI * 2);
    s.set(scale, scale * (0.9 + rnd() * 0.5), scale);
    m.compose(p, q, s);
    foliage.setMatrixAt(i, m);
    trunk.setMatrixAt(i, m);
    foliage.setColorAt(i, tint.setHSL(0.37 + rnd() * 0.05, 0.5, 0.24 + rnd() * 0.1));
  });
  foliage.castShadow = true;

  const rockMesh = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }),
    rocks.length,
  );
  rocks.forEach((o, i) => {
    p.set(o.x, world.height(o.x, o.z) + o.h * 0.25, o.z);
    q.setFromEuler(e.set(rnd() * 3, rnd() * 3, rnd() * 3));
    s.set(o.r, o.h * 0.8, o.r);
    m.compose(p, q, s);
    rockMesh.setMatrixAt(i, m);
    rockMesh.setColorAt(i, tint.setHSL(0.6, 0.08, 0.5 + rnd() * 0.15));
  });
  rockMesh.castShadow = true;
  g.add(foliage, trunk, rockMesh);
  return g;
}

/** Small orange/blue poles marking the piste edges. */
function buildPistePoles(world: World): THREE.InstancedMesh {
  const t = world.track;
  const ss: number[] = [];
  for (let s = t.startS; s <= t.finishS; s += VISUAL.poleSpacing) ss.push(s);
  const mesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.07, 0.07, 1.4, 6).translate(0, 0.7, 0),
    new THREE.MeshLambertMaterial(),
    ss.length * 2,
  );
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  const p = newHit();
  let k = 0;
  for (const s of ss) {
    polyAt(t.route, s, p);
    for (const side of [-1, 1]) {
      const off = side * (world.zones.halfWidth(s) + 1);
      const x = p.x + p.dz * off;
      const z = p.z - p.dx * off;
      m.makeTranslation(x, world.height(x, z), z);
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k++, c.set(side < 0 ? 0xff7a1a : 0x2e7bff));
    }
  }
  return mesh;
}

function buildGate(world: World, gate: Gate): { group: THREE.Group; setState: (r: number) => void } {
  const group = new THREE.Group();
  const base = gate.color === 'red' ? COLORS.red : COLORS.blue;
  const flagMat = new THREE.MeshLambertMaterial({ color: base, side: THREE.DoubleSide });
  const poleMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.08, 2.6, 6).translate(0, 1.3, 0);
  const flagGeo = new THREE.PlaneGeometry(1.2, 0.95);
  const ax = gate.dz; // across the course
  const az = -gate.dx;
  const heading = Math.atan2(gate.dx, gate.dz);
  const pole = (side: number) => ({ x: gate.x + (ax * side * gate.width) / 2, z: gate.z + (az * side * gate.width) / 2 });
  for (const side of [-1, 1]) {
    const { x, z } = pole(side);
    const y = world.height(x, z);
    const p = new THREE.Mesh(poleGeo, poleMat);
    p.position.set(x, y, z);
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(x - side * 0.62 * ax, y + 2.05, z - side * 0.62 * az);
    flag.rotation.y = heading;
    group.add(p, flag);
  }
  // A faint line on the snow between the poles.
  const lineMat = new THREE.MeshBasicMaterial({ color: base, transparent: true, opacity: 0.35, depthWrite: false });
  const a = pole(-1);
  const b = pole(1);
  group.add(buildStrip(world, a.x, a.z, b.x, b.z, gate.dx, gate.dz, 0.12, lineMat));
  // Gates that a shortcut lets you skip get orange pole caps.
  if (gate.shortcut !== undefined) {
    const capMat = new THREE.MeshLambertMaterial({ color: COLORS.shortcut });
    for (const side of [-1, 1]) {
      const { x, z } = pole(side);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), capMat);
      cap.position.set(x, world.height(x, z) + 2.65, z);
      group.add(cap);
    }
  }
  return {
    group,
    setState(r) {
      const color =
        r === GATE_PASSED ? COLORS.passed : r === GATE_MISSED || r === GATE_SKIPPED || r === GATE_PENDING ? COLORS.missed : base;
      flagMat.color.set(color);
      lineMat.color.set(color);
    },
  };
}

/** A thin strip from (ax, az) to (bx, bz) that follows the snow, `depth` deep along (fx, fz). */
function buildStrip(
  world: World, ax: number, az: number, bx: number, bz: number, fx: number, fz: number, depth: number, mat: THREE.Material,
): THREE.Mesh {
  const len = Math.hypot(bx - ax, bz - az);
  const segs = Math.max(2, Math.ceil(len / 1.5));
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const x = ax + ((bx - ax) * i) / segs;
    const z = az + ((bz - az) * i) / segs;
    const x0 = x - fx * depth;
    const z0 = z - fz * depth;
    const x1 = x + fx * depth;
    const z1 = z + fz * depth;
    pos.push(x0, world.height(x0, z0) + 0.05, z0, x1, world.height(x1, z1) + 0.05, z1);
    if (i < segs) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return new THREE.Mesh(geo, mat);
}

function buildLine(world: World, l: Line, color: number, depth: number): THREE.Mesh {
  const w = world.track.terrain.pisteHalfWidth;
  const ax = l.dz;
  const az = -l.dx;
  return buildStrip(world, l.x - ax * w, l.z - az * w, l.x + ax * w, l.z + az * w, l.dx, l.dz, depth,
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
}

function buildArch(world: World, l: Line, postColor: number, bannerColor: number | null, postH = 7): THREE.Group {
  const g = new THREE.Group();
  const w = world.track.terrain.pisteHalfWidth;
  const ax = l.dz;
  const az = -l.dx;
  const heading = Math.atan2(l.dx, l.dz);
  const mat = new THREE.MeshLambertMaterial({ color: postColor, flatShading: true });
  let top = -Infinity;
  for (const side of [-1, 1]) {
    const x = l.x + ax * side * w;
    const z = l.z + az * side * w;
    const y = world.height(x, z);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.8, postH, 0.8), mat);
    post.position.set(x, y + postH / 2, z);
    post.rotation.y = heading;
    g.add(post);
    top = Math.max(top, y + postH);
  }
  if (bannerColor === null) return g;
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(2 * w + 0.8, 1.4, 0.4),
    new THREE.MeshLambertMaterial({ color: bannerColor, flatShading: true }),
  );
  banner.position.set(l.x, top, l.z);
  banner.rotation.y = heading;
  g.add(banner);
  return g;
}

/** World position of a jump-local point: u along the direction of travel, v across. */
const jumpPoint = (j: Jump, u: number, v: number) => ({ x: j.x + j.dx * u + j.dz * v, z: j.z + j.dz * u - j.dx * v });

/** Kicker: the ramp surface at fine resolution (orange lip) plus its front face. */
function buildKicker(world: World, j: Jump): THREE.Group {
  const g = new THREE.Group();
  const nv = 12;
  const nu = Math.max(6, Math.ceil(j.length / 0.5));
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const snow = new THREE.Color(0xf4f8ff);
  const lip = new THREE.Color(0xff8a1f);
  for (let iu = 0; iu <= nu; iu++) {
    const u = -j.length + (j.length * iu) / nu;
    for (let iv = 0; iv <= nv; iv++) {
      const p = jumpPoint(j, u, -j.width / 2 + (j.width * iv) / nv);
      pos.push(p.x, world.height(p.x, p.z) + 0.03, p.z);
      const c = iu >= nu - 1 ? lip : snow;
      col.push(c.r, c.g, c.b);
    }
  }
  for (let iu = 0; iu < nu; iu++) {
    for (let iv = 0; iv < nv; iv++) {
      const a = iu * (nv + 1) + iv;
      idx.push(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  g.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })));
  g.add(buildFace(j, 0xcfdcef, (p) => world.height(p.x - j.dx * 0.01, p.z - j.dz * 0.01), (p) => world.heightBase(p.x + j.dx * 0.01, p.z + j.dz * 0.01)));
  return g;
}

/** Cliff: a dark rock face at the drop edge. */
function buildCliffFace(world: World, j: Jump): THREE.Mesh {
  return buildFace(j, 0x5d6573, (p) => world.height(p.x - j.dx * 0.01, p.z - j.dz * 0.01), (p) => world.height(p.x + j.dx * 0.05, p.z + j.dz * 0.05) - 0.3);
}

function buildFace(
  j: Jump, color: number, top: (p: { x: number; z: number }) => number, bottom: (p: { x: number; z: number }) => number,
): THREE.Mesh {
  const segs = 12;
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
  return new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, flatShading: true }));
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
