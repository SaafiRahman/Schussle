// Art direction mocks (dev only: /mocks.html). Renders a real track in several looks side by
// side, portrait 9:16, with a skier riding the course and a chase camera. Render-only code.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Track } from './track/types.ts';
import { createWorld, newHit, polyAt, type World } from './sim/world.ts';
import { valueNoise } from './sim/math.ts';

const TRACK_DATE = '2026-12-12';
const CELL = 2.5; // terrain mesh resolution (m)
const REACH = 95; // terrain this far from the route
const SKI_SPEED = 24; // m/s along the route

interface Style {
  name: string;
  blurb: string;
  sky: [string, string, string]; // top, middle, horizon
  fog: number;
  fogRange: [number, number];
  sun: number;
  sunIntensity: number;
  sunDir: [number, number, number];
  hemi: [number, number, number]; // sky colour, ground (shadow tint) colour, intensity
  snow: { groomed: number; powder: number; ice: number; rock: number };
  patch: number; // how much darker the soft snow patches are
  leaf: [number, number];
  trunk: number;
  rock: number;
  outline: number;
  outlineWidth: number;
  gate: [number, number]; // red-ish, blue-ish
  marker: [number, number]; // piste edge poles, left / right
  glow: boolean; // gates and markers glow (unlit), skier carries a lamp
  skier: { jacket: number; pants: number; helmet: number; goggles: number; skis: number };
  bands: number[]; // toon light steps (0…255)
  hud: { font: string; color: string; shadow: string; italic: string; good: string };
}

const STYLES: Style[] = [
  {
    name: 'A · Pop Alpine',
    blurb: 'bold primaries, Mario Kart sunny',
    sky: ['#1f6fff', '#5fb4ff', '#d4f3ff'],
    fog: 0xd4f3ff,
    fogRange: [140, 460],
    sun: 0xfff4dc,
    sunIntensity: 2.4,
    sunDir: [-0.4, 1, -0.55],
    hemi: [0xbfe3ff, 0x5f7dff, 1.15],
    snow: { groomed: 0xffffff, powder: 0xeef4ff, ice: 0x8fe3ff, rock: 0x56668a },
    patch: 0.05,
    leaf: [0x18c060, 0x0e924c],
    trunk: 0x8a4b22,
    rock: 0x7d88a8,
    outline: 0x14203d,
    outlineWidth: 0.05,
    gate: [0xff2b3a, 0x1f5bff],
    marker: [0xff7a00, 0x1f5bff],
    glow: false,
    skier: { jacket: 0xff2b3a, pants: 0x1b2a5c, helmet: 0xffd21f, goggles: 0x1fd1ff, skis: 0xffd21f },
    bands: [110, 190, 255],
    hud: { font: '"Arial Black", system-ui, sans-serif', color: '#ffffff', shadow: '0 3px 0 #14203d', italic: 'italic', good: '#3dff7a' },
  },
  {
    name: 'B · Candy Slopes',
    blurb: 'saturated pastels, pink light, mint pines',
    sky: ['#6a5cff', '#c47bff', '#ffc6ea'],
    fog: 0xffc6ea,
    fogRange: [130, 440],
    sun: 0xfff0f8,
    sunIntensity: 2.1,
    sunDir: [0.5, 1, -0.35],
    hemi: [0xffd6f2, 0xa07dff, 1.25],
    snow: { groomed: 0xfffbff, powder: 0xfde8ff, ice: 0xa5f3ff, rock: 0x8f6bd9 },
    patch: 0.06,
    leaf: [0x2ee6c5, 0x17bfb2],
    trunk: 0xb0577a,
    rock: 0xb69cff,
    outline: 0x3b1f66,
    outlineWidth: 0.05,
    gate: [0xff4fa3, 0x4f7bff],
    marker: [0xff4fa3, 0x4fd0ff],
    glow: false,
    skier: { jacket: 0xffe14d, pants: 0xff4fa3, helmet: 0x2ee6c5, goggles: 0x6a5cff, skis: 0xff4fa3 },
    bands: [140, 205, 255],
    hud: { font: '"Trebuchet MS", system-ui, sans-serif', color: '#ffffff', shadow: '0 3px 0 #6a3fd1', italic: 'normal', good: '#7dffd6' },
  },
  {
    name: 'C · Golden Hour',
    blurb: 'low warm sun, violet shadows, teal pines',
    sky: ['#3b2a7a', '#ff6f61', '#ffd27a'],
    fog: 0xffb98a,
    fogRange: [110, 400],
    sun: 0xffb070,
    sunIntensity: 2.9,
    sunDir: [-0.85, 0.42, -0.35],
    hemi: [0xffcf9e, 0x5550e0, 1.05],
    snow: { groomed: 0xfff3e6, powder: 0xffe7d6, ice: 0xb6d8ff, rock: 0x6b4a7a },
    patch: 0.06,
    leaf: [0x138a7a, 0x0b6262],
    trunk: 0x6b3524,
    rock: 0x8a6a9a,
    outline: 0x26123a,
    outlineWidth: 0.055,
    gate: [0xff3d5a, 0x2e6bff],
    marker: [0xff7a00, 0x2e6bff],
    glow: false,
    skier: { jacket: 0x00b7ff, pants: 0x26123a, helmet: 0xffffff, goggles: 0xffa21f, skis: 0x00b7ff },
    bands: [90, 175, 255],
    hud: { font: 'Impact, "Arial Narrow", system-ui, sans-serif', color: '#fff7e6', shadow: '0 3px 0 #7a2a3a', italic: 'normal', good: '#b6ff5c' },
  },
  {
    name: 'D · Neon Night',
    blurb: 'moonlit violet, glowing gates and trail',
    sky: ['#07041f', '#1d0b4a', '#5a1c8a'],
    fog: 0x2a0f55,
    fogRange: [60, 320],
    sun: 0xa6bcff,
    sunIntensity: 1.4,
    sunDir: [0.3, 1, 0.6],
    hemi: [0x5a4aff, 0x1a0b3a, 1.0],
    snow: { groomed: 0xdfe6ff, powder: 0xc9d0ff, ice: 0x7ff6ff, rock: 0x2a2350 },
    patch: 0.07,
    leaf: [0x174a7f, 0x0f3462],
    trunk: 0x2a1a3a,
    rock: 0x3a3270,
    outline: 0x000000,
    outlineWidth: 0.05,
    gate: [0xff2fd6, 0x21e6ff],
    marker: [0xff2fd6, 0x21e6ff],
    glow: true,
    skier: { jacket: 0x21e6ff, pants: 0x1a0b3a, helmet: 0xff2fd6, goggles: 0xfff04d, skis: 0xff2fd6 },
    bands: [80, 170, 255],
    hud: { font: 'system-ui, sans-serif', color: '#e8fbff', shadow: '0 0 10px #21e6ff, 0 0 2px #21e6ff', italic: 'italic', good: '#5dff9c' },
  },
];

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

function toonBands(vals: number[]): THREE.DataTexture {
  const data = new Uint8Array(vals.length * 4);
  vals.forEach((v, i) => data.set([v, v, v, 255], i * 4));
  const t = new THREE.DataTexture(data, vals.length, 1, THREE.RGBAFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

/** Inverted hull outline: back faces, pushed out along the normals. */
function outlineMaterial(color: number, width: number): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed += normal * ${width.toFixed(3)};`);
  };
  m.customProgramCacheKey = () => `outline${width}`;
  return m;
}

function skyTexture(c: [string, string, string]): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 2;
  cv.height = 256;
  const g = cv.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, c[0]);
  grad.addColorStop(0.55, c[1]);
  grad.addColorStop(1, c[2]);
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// --- Shared terrain data (positions + what each vertex is), coloured per style later.
interface TerrainData {
  geo: THREE.BufferGeometry; // positions + index + normals
  kind: Uint8Array; // 0 groomed, 1 powder, 2 ice, 3 rock
  shade: Float32Array; // 0…1 patch noise
}

function buildTerrainData(world: World): TerrainData {
  const r = world.track.route;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const v of r.x) {
    minX = Math.min(minX, v);
    maxX = Math.max(maxX, v);
  }
  const x0 = minX - REACH;
  const z0 = r.z[0] - REACH;
  const nx = Math.ceil((maxX - minX + 2 * REACH) / CELL);
  const nz = Math.ceil((r.z[r.z.length - 1] - r.z[0] + 2 * REACH) / CELL);
  const hit = newHit();
  const keep = new Uint8Array(nx * nz);
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      if (world.nearRoute(x0 + (ix + 0.5) * CELL, z0 + (iz + 0.5) * CELL, hit).d < REACH) keep[iz * nx + ix] = 1;
    }
  }
  const vid = new Int32Array((nx + 1) * (nz + 1)).fill(-1);
  const pos: number[] = [];
  const kind: number[] = [];
  const shade: number[] = [];
  const vertex = (ix: number, iz: number) => {
    const k = iz * (nx + 1) + ix;
    if (vid[k] >= 0) return vid[k];
    const x = x0 + ix * CELL;
    const z = z0 + iz * CELL;
    vid[k] = pos.length / 3;
    pos.push(x, world.height(x, z), z);
    const s = world.snowAt(x, z);
    kind.push(world.beyondEdge(x, z) > 1 ? 3 : s === 'groomed' ? 0 : s === 'powder' ? 1 : 2);
    shade.push(valueNoise(x, z, 7, 77) * 0.6 + valueNoise(x, z, 2.5, 78) * 0.4);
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
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return { geo, kind: Uint8Array.from(kind), shade: Float32Array.from(shade) };
}

function treeGeometries(): { leaf: THREE.BufferGeometry; trunk: THREE.BufferGeometry } {
  const cones = [
    new THREE.ConeGeometry(1.7, 2.4, 7).translate(0, 2.2, 0),
    new THREE.ConeGeometry(1.3, 2.0, 7).translate(0, 3.4, 0),
    new THREE.ConeGeometry(0.85, 1.7, 7).translate(0, 4.5, 0),
  ];
  return {
    leaf: mergeGeometries(cones)!,
    trunk: new THREE.CylinderGeometry(0.22, 0.3, 1.4, 6).translate(0, 0.7, 0),
  };
}

/** A mesh plus its outline twin (same geometry and transform). */
function withOutline(geo: THREE.BufferGeometry, mat: THREE.Material, outline: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  g.add(m, new THREE.Mesh(geo, outline));
  return g;
}

function buildSkier(st: Style, grad: THREE.Texture, outline: THREE.Material): THREE.Group {
  const toon = (c: number) => new THREE.MeshToonMaterial({ color: c, gradientMap: grad });
  const root = new THREE.Group();
  const body = new THREE.Group(); // leans
  root.add(body);
  const part = (geo: THREE.BufferGeometry, c: number, x: number, y: number, z: number, rx = 0, rz = 0) => {
    const p = withOutline(geo, toon(c), outline);
    p.position.set(x, y, z);
    p.rotation.set(rx, 0, rz);
    body.add(p);
    return p;
  };
  for (const side of [-1, 1]) {
    part(new THREE.BoxGeometry(0.11, 0.05, 1.75), st.skier.skis, side * 0.17, 0.03, 0.1);
    part(new THREE.BoxGeometry(0.16, 0.16, 0.28), 0x222233, side * 0.17, 0.12, 0.02);
    part(new THREE.CapsuleGeometry(0.11, 0.38, 4, 8), st.skier.pants, side * 0.15, 0.45, -0.04, -0.35);
    part(new THREE.CapsuleGeometry(0.07, 0.42, 4, 8), st.skier.jacket, side * 0.3, 0.95, 0.12, -0.9, side * 0.25);
    part(new THREE.CylinderGeometry(0.018, 0.018, 1.15, 5), 0xdddddd, side * 0.36, 0.55, -0.22, 0.55);
  }
  part(new THREE.CapsuleGeometry(0.21, 0.32, 4, 10), st.skier.jacket, 0, 0.98, 0.04, 0.38);
  part(new THREE.SphereGeometry(0.17, 12, 10), 0xffd3b0, 0, 1.42, 0.18);
  part(new THREE.SphereGeometry(0.19, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), st.skier.helmet, 0, 1.45, 0.16);
  part(new THREE.BoxGeometry(0.28, 0.08, 0.08), st.skier.goggles, 0, 1.43, 0.33);
  return root;
}

interface Panel {
  style: Style;
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  skier: THREE.Group;
  view: HTMLElement;
  hud: { timer: HTMLElement; speed: HTMLElement; split: HTMLElement };
}

function buildScene(st: Style, world: World, terrain: TerrainData, trees: ReturnType<typeof treeGeometries>): { scene: THREE.Scene; sun: THREE.DirectionalLight; skier: THREE.Group } {
  const t = world.track;
  const scene = new THREE.Scene();
  scene.background = skyTexture(st.sky);
  scene.fog = new THREE.Fog(st.fog, st.fogRange[0], st.fogRange[1]);
  const grad = toonBands(st.bands);
  const outline = outlineMaterial(st.outline, st.outlineWidth);

  scene.add(new THREE.HemisphereLight(st.hemi[0], st.hemi[1], st.hemi[2]));
  const sun = new THREE.DirectionalLight(st.sun, st.sunIntensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -45;
  sc.right = sc.top = 45;
  sc.near = 1;
  sc.far = 300;
  sun.shadow.bias = -0.0008;
  scene.add(sun, sun.target);

  // Terrain, coloured by snow type with soft patches.
  const geo = terrain.geo.clone();
  const col = new Float32Array(terrain.kind.length * 3);
  const c = new THREE.Color();
  const kinds = [st.snow.groomed, st.snow.powder, st.snow.ice, st.snow.rock];
  for (let i = 0; i < terrain.kind.length; i++) {
    c.set(kinds[terrain.kind[i]]).offsetHSL(0, 0, -st.patch * terrain.shade[i]);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const ground = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: grad }));
  ground.receiveShadow = true;
  scene.add(ground);

  // Trees and rocks (instanced, with outlines).
  const treeList = t.obstacles.filter((o) => o.kind === 'tree');
  const rockList = t.obstacles.filter((o) => o.kind === 'rock');
  const leafMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: grad });
  const trunkMat = new THREE.MeshToonMaterial({ color: st.trunk, gradientMap: grad });
  const rockMat = new THREE.MeshToonMaterial({ color: st.rock, gradientMap: grad });
  const leaf = new THREE.InstancedMesh(trees.leaf, leafMat, treeList.length);
  const leafOut = new THREE.InstancedMesh(trees.leaf, outline, treeList.length);
  const trunk = new THREE.InstancedMesh(trees.trunk, trunkMat, treeList.length);
  const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const rock = new THREE.InstancedMesh(rockGeo, rockMat, rockList.length);
  const rockOut = new THREE.InstancedMesh(rockGeo, outline, rockList.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc3 = new THREE.Vector3();
  const tint = new THREE.Color();
  treeList.forEach((o, i) => {
    const k = o.r / 0.62;
    const h = (Math.sin(o.x * 12.9898 + o.z * 78.233) * 43758.5453) % 1;
    q.setFromAxisAngle(v.set(0, 1, 0), h * 6.28);
    m.compose(v.set(o.x, world.height(o.x, o.z) - 0.2, o.z), q, sc3.set(k, k * (0.9 + Math.abs(h) * 0.3), k));
    leaf.setMatrixAt(i, m);
    leafOut.setMatrixAt(i, m);
    trunk.setMatrixAt(i, m);
    leaf.setColorAt(i, tint.set(st.leaf[0]).lerp(new THREE.Color(st.leaf[1]), Math.abs(h)));
  });
  rockList.forEach((o, i) => {
    q.setFromAxisAngle(v.set(0.3, 1, 0.2).normalize(), o.x);
    m.compose(v.set(o.x, world.height(o.x, o.z), o.z), q, sc3.set(o.r, o.h, o.r * 0.9));
    rock.setMatrixAt(i, m);
    rockOut.setMatrixAt(i, m);
  });
  for (const im of [leaf, trunk, rock]) {
    im.castShadow = true;
    im.receiveShadow = true;
  }
  scene.add(leaf, leafOut, trunk, rock, rockOut);

  // Gates and piste markers.
  const flagMat = (col: number) =>
    st.glow ? new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }) : new THREE.MeshToonMaterial({ color: col, gradientMap: grad, side: THREE.DoubleSide });
  const poleGeo = new THREE.CylinderGeometry(0.07, 0.07, 2.6, 6).translate(0, 1.3, 0);
  const flagGeo = new THREE.PlaneGeometry(1.2, 0.95);
  for (const g of t.gates) {
    const mat = flagMat(g.color === 'red' ? st.gate[0] : st.gate[1]);
    const ax = g.dz;
    const az = -g.dx;
    for (const side of [-1, 1]) {
      const x = g.x + (ax * side * g.width) / 2;
      const z = g.z + (az * side * g.width) / 2;
      const y = world.height(x, z);
      const pole = withOutline(poleGeo, mat, outline);
      pole.position.set(x, y, z);
      const flag = new THREE.Mesh(flagGeo, mat);
      flag.position.set(x - side * 0.62 * ax, y + 2.05, z - side * 0.62 * az);
      flag.rotation.y = Math.atan2(g.dx, g.dz);
      scene.add(pole, flag);
    }
  }
  const markerGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.2, 5).translate(0, 0.6, 0);
  const markerMats = [flagMat(st.marker[0]), flagMat(st.marker[1])];
  const p = newHit();
  for (let s = t.startS; s < t.finishS; s += 14) {
    polyAt(t.route, s, p);
    const hw = world.zones.halfWidth(s) + 1;
    [-1, 1].forEach((side, k) => {
      const x = p.x + p.dz * side * hw;
      const z = p.z - p.dx * side * hw;
      const mk = new THREE.Mesh(markerGeo, markerMats[k]);
      mk.position.set(x, world.height(x, z), z);
      scene.add(mk);
    });
  }

  const skier = buildSkier(st, grad, outline);
  if (st.glow) {
    const lamp = new THREE.PointLight(st.gate[1], 30, 25, 1.5);
    lamp.position.set(0, 1.6, 0.6);
    skier.add(lamp);
  }
  scene.add(skier);
  return { scene, sun, skier };
}

function buildPanel(st: Style, grid: HTMLElement): { view: HTMLElement; hud: Panel['hud']; el: HTMLElement } {
  const el = document.createElement('div');
  el.className = 'panel';
  const sw = [st.sky[1], hex(st.snow.groomed), hex(st.leaf[0]), hex(st.skier.jacket), hex(st.gate[0]), hex(st.gate[1]), hex(st.outline)];
  el.innerHTML = `
    <div class="view" style="--font:${st.hud.font};--hud:${st.hud.color};--shadow:${st.hud.shadow};--italic:${st.hud.italic};--good:${st.hud.good}">
      <div class="hud"><div class="timer">0:00.00</div><div class="split">Split 1 −0.42</div><div class="speed">0<small>km/h</small></div></div>
    </div>
    <div class="label"><div><b>${st.name}</b><br /><span>${st.blurb}</span></div>
      <div class="swatches">${sw.map((c) => `<i style="background:${c}"></i>`).join('')}</div></div>`;
  grid.appendChild(el);
  const view = el.querySelector<HTMLElement>('.view')!;
  return {
    el,
    view,
    hud: { timer: view.querySelector('.timer')!, speed: view.querySelector('.speed')!, split: view.querySelector('.split')! },
  };
}

async function main(): Promise<void> {
  const track: Track = await fetch(`/tracks/${TRACK_DATE}.json`).then((r) => r.json());
  const world = createWorld(track);
  const terrain = buildTerrainData(world);
  const trees = treeGeometries();

  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.setScissorTest(true);

  const grid = document.getElementById('grid')!;
  const sizeViews = () => {
    const big = grid.querySelector('.panel.big');
    const h = big ? window.innerHeight - 130 : Math.min(window.innerHeight - 130, (((window.innerWidth - 120) / 4) * 16) / 9);
    for (const v of grid.querySelectorAll<HTMLElement>('.view')) v.style.height = `${h}px`;
  };
  const panels: Panel[] = STYLES.map((st) => {
    const { scene, sun, skier } = buildScene(st, world, terrain, trees);
    const { view, hud, el } = buildPanel(st, grid);
    el.addEventListener('click', () => {
      const isBig = el.classList.contains('big');
      for (const p of grid.querySelectorAll<HTMLElement>('.panel')) {
        p.classList.remove('big');
        p.style.display = '';
      }
      if (!isBig) {
        el.classList.add('big');
        for (const p of grid.querySelectorAll<HTMLElement>('.panel')) if (p !== el) p.style.display = 'none';
      }
      sizeViews();
    });
    return { style: st, scene, sun, skier, view, hud };
  });
  sizeViews();
  window.addEventListener('resize', sizeViews);

  const camera = new THREE.PerspectiveCamera(72, 9 / 16, 0.3, 900);
  const camPos = new THREE.Vector3();
  const look = new THREE.Vector3();
  const p = newHit();
  const q = newHit();
  let s = track.startS;
  let last = performance.now();
  let started = false;
  let prevHeading = 0;
  let lean = 0;

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    s += SKI_SPEED * dt;
    if (s > track.finishS) s = track.startS;
    // Ride the route with a gentle carving weave.
    const e = (sAt: number) => 2.2 * Math.sin(sAt * 0.12);
    polyAt(track.route, s, p);
    polyAt(track.route, s + 1.5, q);
    const x = p.x + p.dz * e(s);
    const z = p.z - p.dx * e(s);
    const nx = q.x + q.dz * e(s + 1.5);
    const nz = q.z - q.dx * e(s + 1.5);
    const heading = Math.atan2(nx - x, nz - z);
    const y = world.height(x, z);
    let dh = heading - prevHeading;
    if (dh > Math.PI) dh -= Math.PI * 2;
    if (dh < -Math.PI) dh += Math.PI * 2;
    prevHeading = heading;
    lean += (Math.max(-0.6, Math.min(0.6, (-dh / Math.max(dt, 1e-3)) * 0.35)) - lean) * Math.min(1, dt * 6);
    const fx = Math.sin(heading);
    const fz = Math.cos(heading);
    const target = new THREE.Vector3(x - fx * 8.5, y + 4.4, z - fz * 8.5);
    if (!started) {
      camPos.copy(target);
      started = true;
    }
    camPos.lerp(target, 1 - Math.exp(-dt / 0.18));
    look.set(x + fx * 7, y + 1.0, z + fz * 7);
    camera.position.copy(camPos);
    camera.lookAt(look);

    const elapsed = (s - track.startS) / SKI_SPEED;
    const kmh = Math.round((SKI_SPEED + 3 * Math.sin(now / 900)) * 3.6);
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    for (const pn of panels) {
      pn.skier.position.set(x, y, z);
      pn.skier.rotation.set(0, heading, 0);
      pn.skier.children[0].rotation.z = lean;
      pn.sun.position.set(x + pn.style.sunDir[0] * 120, y + pn.style.sunDir[1] * 120, z + pn.style.sunDir[2] * 120);
      pn.sun.target.position.set(x, y, z);
      pn.hud.timer.textContent = `${Math.floor(elapsed / 60)}:${(elapsed % 60).toFixed(2).padStart(5, '0')}`;
      pn.hud.speed.innerHTML = `${kmh}<small>km/h</small>`;

      const r = pn.view.getBoundingClientRect();
      if (r.width === 0) continue;
      const bottom = window.innerHeight - r.bottom;
      renderer.setViewport(r.left, bottom, r.width, r.height);
      renderer.setScissor(r.left, bottom, r.width, r.height);
      camera.aspect = r.width / r.height;
      camera.updateProjectionMatrix();
      renderer.render(pn.scene, camera);
    }
    requestAnimationFrame(frame);
  };
  const resize = () => renderer.setSize(window.innerWidth, window.innerHeight, false);
  resize();
  window.addEventListener('resize', resize);
  requestAnimationFrame(frame);
}

void main();
