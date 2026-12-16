// Set pieces (generator 16+): a chairlift beside the course, a signpost
// where the course forks, and the markers on gap jumps. Looks only: their collision shapes are plain
// obstacles in the track file (kind 'pylon').
import * as THREE from 'three';
import type { Jump } from '../track/types.ts';
import type { World } from '../sim/world.ts';
import { LOOK, outlineGeometry, outlineMaterial, toon } from './look.ts';

const LIFT = { height: 10, steel: 0x6d7a8c, cable: 0x2a3140, chairs: [0xff5a3c, 0xffc21a, 0x2f8cff], chairSpacing: 16, sag: 1.2 };

export function buildSetPieces(world: World): THREE.Group {
  const g = new THREE.Group();
  const t = world.track;
  for (const p of t.setPieces ?? []) {
    if (p.kind === 'lift') g.add(buildLift(world, p.towers));
    else g.add(buildForkSign(world, p.x, p.z, p.dx, p.dz));
  }
  for (const j of t.jumps) if (j.kind === 'gap') g.add(buildGapMarkers(world, j));
  return g;
}

const withOutline = (mesh: THREE.Mesh, width: number = LOOK.outlineThin * 4): THREE.Mesh => {
  mesh.add(new THREE.Mesh(outlineGeometry(mesh.geometry), outlineMaterial(width)));
  mesh.castShadow = true;
  return mesh;
};

/** Chairlift towers with a cable each side and chairs hanging off it. */
function buildLift(world: World, towers: { x: number; z: number }[]): THREE.Group {
  const g = new THREE.Group();
  const steel = toon(LIFT.steel);
  const pole = new THREE.CylinderGeometry(0.22, 0.32, LIFT.height, 7).translate(0, LIFT.height / 2, 0);
  const bar = new THREE.BoxGeometry(4.2, 0.35, 0.35);
  const tops: THREE.Vector3[] = [];
  const dirAt = (i: number) => {
    const a = towers[Math.max(0, i - 1)];
    const b = towers[Math.min(towers.length - 1, i + 1)];
    return Math.atan2(b.x - a.x, b.z - a.z);
  };
  towers.forEach((tw, i) => {
    const y = world.height(tw.x, tw.z) - 0.3;
    const m = withOutline(new THREE.Mesh(pole, steel), 0.05);
    m.position.set(tw.x, y, tw.z);
    g.add(m);
    const b = withOutline(new THREE.Mesh(bar, steel), 0.05);
    b.position.set(tw.x, y + LIFT.height, tw.z);
    b.rotation.y = dirAt(i);
    g.add(b);
    tops.push(new THREE.Vector3(tw.x, y + LIFT.height + 0.25, tw.z));
  });
  const cableMat = new THREE.MeshBasicMaterial({ color: LIFT.cable });
  const seat = new THREE.BoxGeometry(1.3, 0.18, 0.6);
  const back = new THREE.BoxGeometry(1.3, 0.7, 0.12).translate(0, 0.35, -0.25);
  const hanger = new THREE.CylinderGeometry(0.04, 0.04, 1.6, 4).translate(0, 0.8, 0);
  const chairMats = LIFT.chairs.map((c) => toon(c));
  let chairN = 0;
  for (let i = 0; i + 1 < tops.length; i++) {
    const a = tops[i];
    const b = tops[i + 1];
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    for (const side of [-1, 1]) {
      const sx = Math.cos(yaw) * 1.9 * side;
      const sz = -Math.sin(yaw) * 1.9 * side;
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 8; k++) {
        const u = k / 8;
        pts.push(new THREE.Vector3(a.x + (b.x - a.x) * u + sx, a.y + (b.y - a.y) * u - LIFT.sag * 4 * u * (1 - u), a.z + (b.z - a.z) * u + sz));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.045, 4, false), cableMat));
      const len = a.distanceTo(b);
      for (let d = (side > 0 ? 4 : 11); d < len - 3; d += LIFT.chairSpacing) {
        const c = curve.getPointAt(d / len);
        const chair = new THREE.Group();
        const mat = chairMats[chairN++ % chairMats.length];
        chair.add(new THREE.Mesh(hanger, steel));
        const st = withOutline(new THREE.Mesh(seat, mat), 0.04);
        chair.add(st);
        const bk = withOutline(new THREE.Mesh(back, mat), 0.04);
        chair.add(bk);
        st.position.y = 0;
        chair.position.set(c.x, c.y - 1.6, c.z);
        chair.rotation.y = yaw + (side > 0 ? 0 : Math.PI);
        g.add(chair);
      }
    }
  }
  return g;
}

/** A wooden signpost on the nose between the two ways down, with an arrow board each way. */
function buildForkSign(world: World, x: number, z: number, dx: number, dz: number): THREE.Group {
  const g = new THREE.Group();
  const y = world.height(x, z);
  const wood = Object.assign(toon(0x8a6a48), { flatShading: true });
  const post = withOutline(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 3.2, 6).translate(0, 1.6, 0), wood), 0.04);
  g.add(post);
  const boards: [number, number, number][] = [[-1, 0x2f6fff, 2.55], [1, 0x1a1d24, 2.0]]; // blue (left) and black (right) arrows
  for (const [dir, colour, h] of boards) {
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.28);
    shape.lineTo(1.25, -0.28);
    shape.lineTo(1.25, -0.45);
    shape.lineTo(1.75, 0);
    shape.lineTo(1.25, 0.45);
    shape.lineTo(1.25, 0.28);
    shape.lineTo(0, 0.28);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.1, bevelEnabled: false }).translate(0.1, 0, -0.05);
    const board = withOutline(new THREE.Mesh(geo, toon(colour)), 0.04);
    board.position.y = h;
    board.scale.x = dir;
    board.rotation.y = 0.25 * dir;
    g.add(board);
  }
  g.position.set(x, y - 0.1, z);
  g.scale.setScalar(1.5);
  // Boards face the skiers coming down (local +z towards them), arrows pointing either way across.
  g.rotation.y = Math.atan2(-dx, -dz);
  return g;
}

/** Gap jump: orange flags on the far lip (the landing) and a blue dye line across it. */
function buildGapMarkers(world: World, j: Jump): THREE.Group {
  const g = new THREE.Group();
  const gap = j.gap ?? 0;
  const pt = (u: number, v: number) => ({ x: j.x + j.dx * u + j.dz * v, z: j.z + j.dz * u - j.dx * v });
  const half = (j.width / 2) * 2.6;
  const poleMat = toon(0xff7a1a);
  const flagMat = toon(0xffc21a, { side: THREE.DoubleSide });
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.06, 1.9, 6);
  const flagGeo = new THREE.BufferGeometry();
  flagGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, -0.42, 0, 0.62, -0.21, 0], 3));
  flagGeo.computeVertexNormals();
  for (const v of [-j.width / 2, j.width / 2, -half + 1, half - 1]) {
    const p = pt(gap + 1.2, v);
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(p.x, world.height(p.x, p.z) + 0.95, p.z);
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(0, 0.92, 0);
    flag.rotation.y = Math.atan2(-j.dx, -j.dz) + Math.PI / 2;
    pole.add(flag);
    g.add(pole);
  }
  // Dye line on the far lip.
  const pos: number[] = [];
  const idx: number[] = [];
  const n = 24;
  for (let i = 0; i <= n; i++) {
    const v = -half + (2 * half * i) / n;
    for (const u of [gap + 0.4, gap + 0.9]) {
      const p = pt(u, v);
      pos.push(p.x, world.height(p.x, p.z) + 0.05, p.z);
    }
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x1e7bff, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide })));
  return g;
}
