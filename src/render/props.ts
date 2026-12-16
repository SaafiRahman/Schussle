// Trees and rocks: a TypeScript port of the "Skidle trees & rocks kit" (the game's old name; now Schussle) generator
// (art/props/source/props.js). buildTree/buildRock make one seeded variant as a group of
// faceted parts; bakeProp flattens it into one vertex-coloured geometry (for an instanced toon
// mesh) plus one outline geometry, so a whole forest is a handful of draw calls. Render-only:
// uses its own seeded RNG and Math freely (nothing here touches the simulation).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const PAL = {
  greens: ['#1FA35B', '#178A55', '#2BB673', '#1E8F7A'],
  larch: ['#E8A93A', '#DB8F2C'],
  trunk: '#8A4B2A',
  redwood: ['#A5502F', '#8E4127', '#B45F38'], // redwood bark: base, grooves/roots, sunlit ridges
  redwoodGreens: ['#1F6E4C', '#277C55', '#195C43', '#2E8A5E'],
  bare: '#7A6458',
  snow: '#F4F8FC',
  rocks: ['#6E7898', '#7D88A6', '#5E6787', '#888499'],
};

export type TreeKind = 'pine' | 'spruce' | 'snowpine' | 'frosted' | 'frostedspruce' | 'sapling' | 'larch' | 'leaning' | 'bare' | 'buried' | 'redwood';
export type RockKind = 'boulder' | 'slab' | 'crag' | 'snowcap' | 'cluster' | 'pebbles';

function rng(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Marker materials: only used to tell fill parts (with a colour) from outline-only parts.
const OUTLINE = new THREE.MeshBasicMaterial();
const fills = new Map<string, THREE.MeshBasicMaterial>();
function fill(color: string): THREE.MeshBasicMaterial {
  let m = fills.get(color);
  if (!m) fills.set(color, (m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color) })));
  return m;
}

/** Outward "hull" normals from an interior point: keeps the inverted-hull outline watertight on faceted shapes. */
function hull(g: THREE.BufferGeometry, c = new THREE.Vector3()): THREE.BufferGeometry {
  const p = g.attributes.position;
  const n = new Float32Array(p.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(c);
    if (v.lengthSq() < 1e-9) v.set(0, 1, 0);
    v.normalize();
    n.set([v.x, v.y, v.z], i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}

/** A faceted part with its own outline. */
function mk(parent: THREE.Object3D, name: string, geo: THREE.BufferGeometry, color: string): THREE.Mesh {
  const m = new THREE.Mesh(geo, fill(color));
  m.name = name;
  m.add(new THREE.Mesh(geo, OUTLINE));
  parent.add(m);
  return m;
}

const cone = (r: number, h: number, sides = 8) => hull(new THREE.ConeGeometry(r, h, sides, 1), new THREE.Vector3(0, -h * 0.25, 0));
const trunk = (r0: number, r1: number, h: number, sides = 6) => hull(new THREE.CylinderGeometry(r1, r0, h, sides, 1));

function jitterIco(r: number, detail: number, amt: number, R: () => number, flatBottom = 0.4): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position;
  const cache: Record<string, number> = {};
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = v.toArray().map((x) => x.toFixed(3)).join();
    const f = cache[k] ?? (cache[k] = 1 + (R() - 0.5) * 2 * amt);
    v.multiplyScalar(f);
    v.y = Math.max(v.y, -r * flatBottom);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return hull(g);
}

// ---------------- trees ----------------
interface TierOpts { n: number; H: number; R0: number; Rtop: number; tH: number; tR: number; ov?: number; color: string; snow?: boolean; sides?: number; base?: number }

function tiered(g: THREE.Object3D, R: () => number, o: TierOpts): void {
  const { n, H, R0, Rtop, tH, tR, ov = 0.45, color, snow = false, sides = 8, base = 0 } = o;
  const th = (H - tH) / ((n - 1) * (1 - ov) + 1);
  const step = th * (1 - ov);
  mk(g, 'trunk', trunk(tR, tR * 0.75, tH + th * 0.4, 6).translate(0, (tH + th * 0.4) / 2 + base * 0.5, 0), PAL.trunk);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    const r = (R0 + (Rtop - R0) * t) * (0.9 + R() * 0.2);
    const y = base + tH + i * step;
    const rot = R() * Math.PI;
    const tier = mk(g, `tier_${i + 1}`, cone(r, th, sides), color);
    tier.position.set((R() - 0.5) * 0.06 * r, y + th / 2, (R() - 0.5) * 0.06 * r);
    tier.rotation.y = rot;
    if (snow && (i === n - 1 || R() > 0.35)) {
      const k = 0.42;
      const cap = mk(g, `snow_${i + 1}`, cone(r * k * 1.07, th * k, sides), PAL.snow);
      cap.position.set(tier.position.x, y + th - (th * k) / 2 + 0.012, tier.position.z);
      cap.rotation.y = rot;
    }
  }
}

/** A tier split into a green skirt and a white snow drape with a scalloped lower edge (one outline). */
function drapedTier(g: THREE.Object3D, i: number, r: number, th: number, sides: number, y: number, color: string, R: () => number, cover: number): void {
  const holder = new THREE.Group();
  holder.position.y = y + th / 2;
  holder.rotation.y = R() * Math.PI;
  g.add(holder);
  const seg = sides * 2; // kit uses ×3; ×2 keeps frosted trees near the kit's ~600-triangle budget
  const lobes = 6 + Math.floor(R() * 2) * 2;
  const phase = R() * 6;
  const tb = (a: number) => Math.min(0.92, Math.max(0.05, 1 - cover + 0.06 - 0.15 * Math.pow(Math.abs(Math.cos((lobes * a) / 2 + phase)), 1.4)));
  const P = (t: number, a: number, k = 1) => [Math.cos(a) * r * (1 - t) * k, -th / 2 + t * th, Math.sin(a) * r * (1 - t) * k];
  const strip = (out: number[], t0f: (a: number) => number, t1f: (a: number) => number, rings: number, k: number) => {
    for (let j = 0; j < seg; j++) {
      const aA = (2 * Math.PI * j) / seg;
      const aB = (2 * Math.PI * (j + 1)) / seg;
      for (let q = 0; q < rings; q++) {
        const u0 = q / rings;
        const u1 = (q + 1) / rings;
        const tA0 = t0f(aA) + (t1f(aA) - t0f(aA)) * u0;
        const tA1 = t0f(aA) + (t1f(aA) - t0f(aA)) * u1;
        const tB0 = t0f(aB) + (t1f(aB) - t0f(aB)) * u0;
        const tB1 = t0f(aB) + (t1f(aB) - t0f(aB)) * u1;
        const A0 = P(tA0, aA, k), A1 = P(tA1, aA, k), B0 = P(tB0, aB, k), B1 = P(tB1, aB, k);
        out.push(...A0, ...A1, ...B0);
        if (tA1 < 0.999 || tB1 < 0.999) out.push(...B0, ...A1, ...B1);
      }
    }
  };
  const green: number[] = [];
  const snow: number[] = [];
  strip(green, () => 0, tb, 1, 1);
  strip(snow, tb, () => 1, 2, 1.012);
  for (let j = 0; j < seg; j++) {
    const aA = (2 * Math.PI * j) / seg;
    const aB = (2 * Math.PI * (j + 1)) / seg;
    green.push(0, -th / 2, 0, ...P(0, aA), ...P(0, aB));
  }
  const c = new THREE.Vector3(0, -th * 0.25, 0);
  const part = (arr: number[], col: string) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    hull(geo, c);
    holder.add(new THREE.Mesh(geo, fill(col)));
  };
  part(green, color);
  part(snow, PAL.snow);
  holder.add(new THREE.Mesh(cone(r, th, sides), OUTLINE));
  void i;
}

function frosted(g: THREE.Object3D, R: () => number, o: TierOpts): void {
  const { n, H, R0, Rtop, tH, tR, ov = 0.42, color, sides = 12 } = o;
  const th = (H - tH) / ((n - 1) * (1 - ov) + 1);
  const step = th * (1 - ov);
  mk(g, 'trunk', trunk(tR, tR * 0.8, tH + th * 0.4, 6).translate(0, (tH + th * 0.4) / 2, 0), PAL.trunk);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    const r = (R0 + (Rtop - R0) * t) * (0.93 + R() * 0.14);
    drapedTier(g, i + 1, r, th, sides, tH + i * step, color, R, i === n - 1 ? 0.6 : 0.74 + (R() - 0.5) * 0.08);
  }
}

/** A faceted part whose fill shows its facets (flat normals) while its outline stays watertight (hull normals). */
function mkFaceted(parent: THREE.Object3D, name: string, geo: THREE.BufferGeometry, color: string): THREE.Mesh {
  const flat = geo.index ? geo.toNonIndexed() : geo.clone();
  flat.computeVertexNormals();
  const m = new THREE.Mesh(flat, fill(color));
  m.name = name;
  m.add(new THREE.Mesh(hull(geo.clone()), OUTLINE));
  parent.add(m);
  return m;
}

/**
 * Giant redwood, 40 m tall at scale 1 with a trunk 2 m in radius (its hitbox): a deeply fluted red
 * trunk, bare for the lower half and flaring into root buttresses at the foot; short limbs; then a
 * narrow, clumpy crown of dark green pads with snow lying on them, rounded at the top.
 */
function redwood(g: THREE.Object3D, R: () => number): void {
  const H = 40;
  // Trunk: a star-shaped cross-section (ridge, groove, ridge…) tapering to the top, slightly crooked.
  const ridges = 11;
  const rows = 8;
  const pos: number[] = [];
  const ring = (y: number, r: number, ox: number) => {
    const pts: [number, number, number][] = [];
    for (let k = 0; k < ridges * 2; k++) {
      const a = (Math.PI * k) / ridges + y * 0.012;
      const rr = r * (k % 2 === 0 ? 1 : 0.86) * (0.96 + R() * 0.08);
      pts.push([Math.cos(a) * rr + ox, y, Math.sin(a) * rr]);
    }
    return pts;
  };
  const rings: [number, number, number][][] = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    const y = t * H * 0.93;
    const r = 2.0 * (1 - t) ** 1.35 + 0.35 + (t < 0.12 ? (0.12 - t) * 4 : 0); // flares at the foot
    rings.push(ring(y, r, Math.sin(t * 3.1 + R()) * 0.25));
  }
  for (let j = 0; j < rows; j++) {
    for (let k = 0; k < ridges * 2; k++) {
      const k2 = (k + 1) % (ridges * 2);
      const a = rings[j][k], b = rings[j][k2], c = rings[j + 1][k], d = rings[j + 1][k2];
      pos.push(...a, ...c, ...b, ...b, ...c, ...d);
    }
  }
  const trunkGeo = new THREE.BufferGeometry();
  trunkGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  mkFaceted(g, 'trunk', trunkGeo, PAL.redwood[0]);
  // Root buttresses: fins running out from the foot of the trunk.
  const roots = 5 + Math.floor(R() * 2);
  for (let i = 0; i < roots; i++) {
    const a = (Math.PI * 2 * i) / roots + R() * 0.5;
    const len = 3.2 + R() * 1.6;
    const fin = mkFaceted(g, `root_${i + 1}`, new THREE.ConeGeometry(1.0, len, 4), PAL.redwood[1]);
    fin.scale.set(1, 1, 0.45);
    fin.position.set(Math.cos(a) * 1.75, len * 0.36 - 0.5, Math.sin(a) * 1.75);
    fin.rotation.set(0, -a, 0);
    fin.rotateZ(-0.62); // leaning out from the trunk
  }
  // Short limbs, from about half way up.
  const limbs = 9;
  for (let i = 0; i < limbs; i++) {
    const t = 0.46 + (i / limbs) * 0.36;
    const L = 3.4 - t * 2;
    const limb = mkFaceted(g, `limb_${i + 1}`, new THREE.CylinderGeometry(0.1, 0.22, L, 5).translate(0, L / 2, 0), PAL.redwood[1]);
    limb.position.y = H * t;
    limb.rotation.y = i * 2.4 + R();
    limb.rotateZ(1.75 + R() * 0.2); // out and a little down
  }
  // Crown: clumps of foliage, wide low down and close in near the top.
  const clumps = 15;
  for (let i = 0; i < clumps; i++) {
    const t = i / (clumps - 1);
    const y = H * (0.5 + 0.46 * t) + (R() - 0.5) * 1.5;
    const r = (3.4 - 2.0 * t) * (0.8 + R() * 0.35);
    const a = i * 2.39996 + R() * 0.6; // golden angle: spread round the trunk
    const off = (1 - t) * 3.2 + 0.6;
    const green = PAL.redwoodGreens[Math.floor(R() * PAL.redwoodGreens.length)];
    const pad = mkFaceted(g, `clump_${i + 1}`, jitterIco(r, 0, 0.22, R, 0.3), green);
    pad.scale.set(1, 0.58, 1);
    pad.position.set(Math.cos(a) * off, y, Math.sin(a) * off);
    pad.rotation.y = R() * Math.PI;
    if (R() > 0.35) {
      const cap = mkFaceted(g, `snow_${i + 1}`, jitterIco(r * 0.72, 0, 0.18, R, 0.1), PAL.snow);
      cap.scale.set(1, 0.3, 1);
      cap.position.set(pad.position.x + (R() - 0.5) * 0.4, y + r * 0.3, pad.position.z + (R() - 0.5) * 0.4);
      cap.rotation.y = R() * Math.PI;
    }
  }
  const top = mkFaceted(g, 'top', jitterIco(1.5, 0, 0.2, R, 0.3), PAL.redwoodGreens[0]);
  top.scale.set(1, 1.3, 1);
  top.position.y = H * 0.98;
}

export function buildTree(kind: TreeKind, seed = 1): THREE.Group {
  const R = rng(seed * 31 + kind.charCodeAt(0) * 7 + kind.length);
  const g = new THREE.Group();
  const s = 0.82 + R() * 0.42;
  const green = PAL.greens[Math.floor(R() * PAL.greens.length)];
  if (kind === 'pine') tiered(g, R, { n: 3 + (R() > 0.6 ? 1 : 0), H: 3.6 * s, R0: 1.2 * s, Rtop: 0.6 * s, tH: 0.45 * s, tR: 0.14 * s, color: green });
  else if (kind === 'spruce') tiered(g, R, { n: 5 + (R() > 0.5 ? 1 : 0), H: 5.4 * s, R0: 0.95 * s, Rtop: 0.38 * s, tH: 0.4 * s, tR: 0.13 * s, ov: 0.52, color: green, sides: 7 });
  else if (kind === 'snowpine') tiered(g, R, { n: 3 + (R() > 0.5 ? 1 : 0), H: 3.8 * s, R0: 1.2 * s, Rtop: 0.55 * s, tH: 0.45 * s, tR: 0.14 * s, color: green, snow: true });
  else if (kind === 'frosted') frosted(g, R, { n: 4, H: 3.9 * s, R0: 1.25 * s, Rtop: 0.62 * s, tH: 0.5 * s, tR: 0.16 * s, color: green });
  else if (kind === 'frostedspruce') frosted(g, R, { n: 5, H: 5.0 * s, R0: 1.0 * s, Rtop: 0.45 * s, tH: 0.45 * s, tR: 0.14 * s, ov: 0.45, color: green, sides: 11 });
  else if (kind === 'sapling') tiered(g, R, { n: 2, H: 1.5 * s, R0: 0.6 * s, Rtop: 0.4 * s, tH: 0.22 * s, tR: 0.07 * s, color: PAL.greens[2], sides: 7 });
  else if (kind === 'larch') tiered(g, R, { n: 4 + (R() > 0.5 ? 1 : 0), H: 4.6 * s, R0: 1.0 * s, Rtop: 0.4 * s, tH: 0.45 * s, tR: 0.13 * s, ov: 0.5, color: PAL.larch[Math.floor(R() * 2)], sides: 7 });
  else if (kind === 'leaning') {
    const inner = new THREE.Group();
    tiered(inner, R, { n: 3, H: 3.4 * s, R0: 1.1 * s, Rtop: 0.55 * s, tH: 0.55 * s, tR: 0.14 * s, color: green });
    inner.rotation.z = 0.17 + R() * 0.08;
    inner.rotation.y = R() * Math.PI * 2;
    const wrap = new THREE.Group();
    wrap.add(inner);
    g.add(wrap);
    wrap.rotation.y = R() * Math.PI * 2;
  } else if (kind === 'bare') {
    const H = 3.2 * s;
    mk(g, 'trunk', trunk(0.15 * s, 0.04 * s, H, 6).translate(0, H / 2, 0), PAL.bare);
    const nb = 3 + Math.floor(R() * 2);
    for (let i = 0; i < nb; i++) {
      const L = (0.9 - i * 0.12) * s;
      const b = mk(g, `branch_${i + 1}`, trunk(0.055 * s, 0.015 * s, L, 5).translate(0, L / 2, 0), PAL.bare);
      b.position.y = H * (0.35 + i * 0.16);
      b.rotation.set(0, R() * Math.PI * 2 + i * 2.1, 0);
      b.rotateZ(0.75 + R() * 0.3);
    }
  } else if (kind === 'redwood') {
    redwood(g, R);
  } else if (kind === 'buried') {
    const mound = mk(g, 'drift', jitterIco(1.25 * s, 1, 0.06, R, 0.05), PAL.snow);
    mound.scale.set(1, 0.42, 1);
    tiered(g, R, { n: 2, H: 1.6 * s, R0: 0.75 * s, Rtop: 0.45 * s, tH: 0.0, tR: 0.08 * s, color: green, snow: R() > 0.4, base: 0.25 * s });
    const t = g.getObjectByName('trunk');
    if (t) g.remove(t);
  }
  return g;
}

// ---------------- rocks ----------------
function boulder(g: THREE.Object3D, R: () => number, name: string, r: number, color: string, scl: [number, number, number] = [1.15, 0.78, 1]): THREE.Mesh {
  const m = mk(g, name, jitterIco(r, 1, 0.17, R), color);
  m.scale.set(scl[0] * (0.9 + R() * 0.2), scl[1] * (0.85 + R() * 0.3), scl[2] * (0.9 + R() * 0.2));
  m.rotation.y = R() * Math.PI * 2;
  m.position.y = r * 0.4 * m.scale.y - 0.04;
  return m;
}

export function buildRock(kind: RockKind, seed = 1): THREE.Group {
  const R = rng(seed * 17 + kind.charCodeAt(0) * 13 + kind.length);
  const g = new THREE.Group();
  const s = 0.8 + R() * 0.45;
  const color = PAL.rocks[Math.floor(R() * PAL.rocks.length)];
  if (kind === 'boulder') boulder(g, R, 'rock', 0.8 * s, color);
  else if (kind === 'slab') boulder(g, R, 'rock', 0.9 * s, color, [1.7, 0.42, 1.2]);
  else if (kind === 'crag') {
    const m = mk(g, 'rock', jitterIco(0.75 * s, 1, 0.22, R, 0.3), color);
    m.scale.set(0.95, 1.9 + R() * 0.5, 0.8);
    m.rotation.set((R() - 0.5) * 0.25, R() * 6, (R() - 0.5) * 0.25);
    m.position.y = 0.75 * s * 0.3 * m.scale.y - 0.05;
    const m2 = mk(g, 'rock_2', jitterIco(0.45 * s, 1, 0.2, R, 0.3), color);
    m2.scale.set(0.9, 1.5, 0.8);
    m2.position.set(0.55 * s, 0.45 * s * 0.3 * 1.5 - 0.05, 0.2 * s);
    m2.rotation.y = R() * 6;
  } else if (kind === 'snowcap') {
    const b = boulder(g, R, 'rock', 0.85 * s, color);
    const cap = mk(g, 'snow', jitterIco(0.72 * s, 1, 0.06, R, 0.2), PAL.snow);
    cap.scale.set(b.scale.x * 1.02, 0.36, b.scale.z * 1.0);
    cap.position.y = b.position.y + 0.85 * s * b.scale.y * 0.78;
  } else if (kind === 'cluster') {
    boulder(g, R, 'rock_1', 0.75 * s, color).position.x -= 0.15;
    const b2 = boulder(g, R, 'rock_2', 0.5 * s, PAL.rocks[(PAL.rocks.indexOf(color) + 1) % 4]);
    b2.position.x += 0.95 * s;
    b2.position.z += 0.3 * s;
    const b3 = boulder(g, R, 'rock_3', 0.32 * s, color);
    b3.position.x += 0.3 * s;
    b3.position.z -= 0.85 * s;
  } else if (kind === 'pebbles') {
    for (let i = 0; i < 6; i++) {
      const a = i * 1.1 + R();
      const d = 0.3 + R() * 0.9;
      const b = boulder(g, R, `stone_${i + 1}`, (0.12 + R() * 0.16) * s, PAL.rocks[Math.floor(R() * 4)]);
      b.position.x = Math.cos(a) * d;
      b.position.z = Math.sin(a) * d;
    }
  }
  return g;
}

// ---------------- baking ----------------
export interface BakedProp {
  geo: THREE.BufferGeometry; // position, hull normal, vertex colour (linear)
  outline: THREE.BufferGeometry; // position, hull normal
  radius: number; // horizontal extent from the origin (m)
  height: number; // top above the ground (m)
}

/** Flatten a prop group into one coloured geometry and one outline geometry. */
export function bakeProp(root: THREE.Object3D): BakedProp {
  root.updateMatrixWorld(true);
  const fillGeos: THREE.BufferGeometry[] = [];
  const outGeos: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g = g.applyMatrix4(m.matrixWorld);
    if (m.material === OUTLINE) outGeos.push(g);
    else {
      const c = (m.material as THREE.MeshBasicMaterial).color;
      const n = g.attributes.position.count;
      const col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      fillGeos.push(g);
    }
  });
  const geo = mergeGeometries(fillGeos)!;
  const outline = mergeGeometries(outGeos)!;
  geo.computeBoundingBox();
  const b = geo.boundingBox!;
  const radius = Math.max(Math.abs(b.min.x), Math.abs(b.max.x), Math.abs(b.min.z), Math.abs(b.max.z));
  return { geo, outline, radius, height: b.max.y };
}
