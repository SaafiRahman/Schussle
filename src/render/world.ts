// Static scenery: terrain mesh built from the sim's height function, trees,
// course-edge poles, start and finish lines. Render-only, no gameplay effect.
import * as THREE from 'three';
import { TERRAIN, VISUAL } from '../config.ts';
import { height } from '../sim/terrain.ts';
import { mulberry32, valueNoise } from '../sim/math.ts';

const STEP = 2.5; // terrain mesh resolution in metres
const HALF_EXTENT = 110; // how far the mesh extends sideways
const Z_BEFORE = 80; // mesh starts this far above the start
const Z_AFTER = 160; // and ends this far past the finish

export function buildWorld(scene: THREE.Scene): void {
  scene.add(buildTerrain());
  scene.add(buildTrees());
  scene.add(buildPoles());
  const finishZ = TERRAIN.startZ + TERRAIN.courseLength;
  scene.add(buildLine(TERRAIN.startZ, 0x2e7bff));
  scene.add(buildLine(finishZ, 0xff3b3b));
  scene.add(buildFinishArch(finishZ));
}

function buildTerrain(): THREE.Mesh {
  const z0 = TERRAIN.startZ - Z_BEFORE;
  const z1 = TERRAIN.startZ + TERRAIN.courseLength + Z_AFTER;
  const nx = Math.round((2 * HALF_EXTENT) / STEP);
  const nz = Math.round((z1 - z0) / STEP);
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
  const col = new Float32Array((nx + 1) * (nz + 1) * 3);
  const piste = new THREE.Color(0xffffff);
  const offPiste = new THREE.Color(0xdde9f7);
  const c = new THREE.Color();
  let i = 0;
  for (let iz = 0; iz <= nz; iz++) {
    for (let ix = 0; ix <= nx; ix++) {
      const x = -HALF_EXTENT + ix * STEP;
      const z = z0 + iz * STEP;
      pos[i] = x;
      pos[i + 1] = height(x, z);
      pos[i + 2] = z;
      const edge = THREE.MathUtils.smoothstep(Math.abs(x), TERRAIN.halfWidth - 4, TERRAIN.halfWidth + 4);
      c.copy(piste).lerp(offPiste, edge);
      // Soft blue-grey patches so speed and bumps read on the white snow.
      const patch = valueNoise(x, z, 7, 77) * 0.6 + valueNoise(x, z, 2.5, 78) * 0.4;
      c.offsetHSL(0, 0, -0.06 - 0.06 * patch);
      c.b = Math.min(1, c.b + 0.03);
      col[i] = c.r;
      col[i + 1] = c.g;
      col[i + 2] = c.b;
      i += 3;
    }
  }
  const idx: number[] = [];
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const a = iz * (nx + 1) + ix;
      const b = a + 1;
      const d = a + nx + 1;
      const e = d + 1;
      idx.push(a, d, b, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

function buildTrees(): THREE.Group {
  const rand = mulberry32(TERRAIN.seed ^ 0x7ee5);
  const z0 = TERRAIN.startZ - Z_BEFORE;
  const z1 = TERRAIN.startZ + TERRAIN.courseLength + Z_AFTER;
  const inner = TERRAIN.halfWidth + 4;
  const area = 2 * (HALF_EXTENT - inner) * (z1 - z0);
  const count = Math.floor(area * VISUAL.treeDensity);

  const foliage = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1.6, 4.5, 7).translate(0, 3.6, 0),
    new THREE.MeshLambertMaterial({ color: 0x2f7d4a, flatShading: true }),
    count,
  );
  const trunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.28, 0.35, 1.6, 6).translate(0, 0.8, 0),
    new THREE.MeshLambertMaterial({ color: 0x7a4a2a, flatShading: true }),
    count,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const tint = new THREE.Color();
  for (let n = 0; n < count; n++) {
    const side = rand() < 0.5 ? -1 : 1;
    const x = side * (inner + rand() * (HALF_EXTENT - inner));
    const z = z0 + rand() * (z1 - z0);
    const scale = 0.7 + rand() * 0.9;
    p.set(x, height(x, z) - 0.2, z);
    q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rand() * Math.PI * 2);
    s.set(scale, scale * (0.85 + rand() * 0.4), scale);
    m.compose(p, q, s);
    foliage.setMatrixAt(n, m);
    trunk.setMatrixAt(n, m);
    foliage.setColorAt(n, tint.setHSL(0.38 + rand() * 0.04, 0.45, 0.26 + rand() * 0.1));
  }
  foliage.castShadow = true;
  const g = new THREE.Group();
  g.add(foliage, trunk);
  return g;
}

function buildPoles(): THREE.Group {
  const n = Math.floor(TERRAIN.courseLength / VISUAL.poleSpacing) + 1;
  const geo = new THREE.CylinderGeometry(0.12, 0.12, 2.4, 6).translate(0, 1.2, 0);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), n * 2);
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  let k = 0;
  for (let i = 0; i < n; i++) {
    const z = TERRAIN.startZ + i * VISUAL.poleSpacing;
    for (const side of [-1, 1]) {
      const x = side * TERRAIN.halfWidth;
      m.makeTranslation(x, height(x, z), z);
      mesh.setMatrixAt(k, m);
      mesh.setColorAt(k, c.set(i % 2 === 0 ? 0xff7a1a : 0x2e7bff));
      k++;
    }
  }
  const g = new THREE.Group();
  g.add(mesh);
  return g;
}

/** A thin coloured strip across the course that follows the terrain. */
function buildLine(z: number, color: number): THREE.Mesh {
  const segs = 64;
  const w = TERRAIN.halfWidth;
  const depth = 0.6;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const x = -w + (2 * w * i) / segs;
    pos.push(x, height(x, z - depth) + 0.04, z - depth, x, height(x, z + depth) + 0.04, z + depth);
    if (i < segs) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
}

function buildFinishArch(z: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0xff3b3b, flatShading: true });
  const w = TERRAIN.halfWidth;
  const postH = 7;
  for (const side of [-1, 1]) {
    const x = side * w;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.8, postH, 0.8), mat);
    post.position.set(x, height(x, z) + postH / 2, z);
    g.add(post);
  }
  const topY = Math.max(height(-w, z), height(w, z)) + postH;
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(2 * w + 0.8, 1.6, 0.5),
    new THREE.MeshLambertMaterial({ color: 0xffd21f, flatShading: true }),
  );
  banner.position.set(0, topY, z);
  g.add(banner);
  return g;
}
