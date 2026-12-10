import * as THREE from 'three';
import { outlineMaterial, toonGradient } from './skier.js';

export const PAL = {
  greens: ['#1FA35B', '#178A55', '#2BB673', '#1E8F7A'],
  larch: ['#E8A93A', '#DB8F2C'],
  trunk: '#8A4B2A', bare: '#7A6458', snow: '#F4F8FC',
  rocks: ['#6E7898', '#7D88A6', '#5E6787', '#888499']
};

export function rng(seed) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

const mats = {};
function mat(name, color, toon) {
  const k = name + color + toon;
  if (!mats[k]) {
    const c = new THREE.Color(color);
    mats[k] = toon ? new THREE.MeshToonMaterial({ color: c, gradientMap: toonGradient(), flatShading: true })
      : new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, metalness: 0, flatShading: true });
    mats[k].name = name;
  }
  return mats[k];
}

// outward "hull" normals from an interior point: keeps the inverted-hull outline watertight on faceted shapes
function hull(g, c = new THREE.Vector3()) {
  const p = g.attributes.position, n = new Float32Array(p.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).sub(c); if (v.lengthSq() < 1e-9) v.set(0, 1, 0); v.normalize(); n.set([v.x, v.y, v.z], i * 3); }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}

function mk(parent, name, geo, matName, color, toon) {
  const m = new THREE.Mesh(geo, mat(matName, color, toon)); m.name = name;
  if (toon) m.add(new THREE.Mesh(geo, outlineMaterial()));
  parent.add(m); return m;
}

function cone(r, h, sides = 8) { return hull(new THREE.ConeGeometry(r, h, sides, 1), new THREE.Vector3(0, -h * 0.25, 0)); }
function trunk(r0, r1, h, sides = 6) { return hull(new THREE.CylinderGeometry(r1, r0, h, sides, 1)); }

function jitterIco(r, detail, amt, R, flatBottom = 0.4) {
  const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position, cache = {}, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = v.toArray().map(x => x.toFixed(3)).join();
    const f = cache[k] ?? (cache[k] = 1 + (R() - 0.5) * 2 * amt);
    v.multiplyScalar(f); v.y = Math.max(v.y, -r * flatBottom);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return hull(g);
}

// ---------------- trees ----------------
function tiered(g, R, o, toon) {
  const { n, H, R0, Rtop, tH, tR, ov = 0.45, color, snow = false, sides = 8, base = 0 } = o;
  const th = (H - tH) / ((n - 1) * (1 - ov) + 1), step = th * (1 - ov);
  mk(g, 'trunk', trunk(tR, tR * 0.75, tH + th * 0.4, 6).translate(0, (tH + th * 0.4) / 2 + base * 0.5, 0), 'trunk', PAL.trunk, toon);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1), r = (R0 + (Rtop - R0) * t) * (0.9 + R() * 0.2), y = base + tH + i * step, rot = R() * Math.PI;
    const tier = mk(g, `tier_${i + 1}`, cone(r, th, sides), 'needles', color, toon);
    tier.position.set((R() - 0.5) * 0.06 * r, y + th / 2, (R() - 0.5) * 0.06 * r); tier.rotation.y = rot;
    if (snow && (i === n - 1 || R() > 0.35)) {
      const k = 0.42, cap = mk(g, `snow_${i + 1}`, cone(r * k * 1.07, th * k, sides), 'snow', PAL.snow, toon);
      cap.position.set(tier.position.x, y + th - th * k / 2 + 0.012, tier.position.z); cap.rotation.y = rot;
    }
  }
}

// tier split into a green skirt and a white snow drape with a scalloped lower edge (two meshes, one outline)
function drapedTier(g, i, r, th, sides, y, color, toon, R, cover) {
  const holder = new THREE.Group(); holder.name = `tier_${i}`; holder.position.y = y + th / 2; holder.rotation.y = R() * Math.PI; g.add(holder);
  // parametric cone surface split along a smooth wavy snow line (t = 0 at skirt, 1 at apex)
  const seg = sides * 3, lobes = 6 + Math.floor(R() * 2) * 2, phase = R() * 6;
  const tb = a => Math.min(0.92, Math.max(0.05, 1 - cover + 0.06 - 0.15 * Math.pow(Math.abs(Math.cos(lobes * a / 2 + phase)), 1.4)));
  const P = (t, a, k = 1) => [Math.cos(a) * r * (1 - t) * k, -th / 2 + t * th, Math.sin(a) * r * (1 - t) * k];
  const strip = (out, t0f, t1f, rings, k) => {
    for (let j = 0; j < seg; j++) {
      const aA = 2 * Math.PI * j / seg, aB = 2 * Math.PI * (j + 1) / seg;
      for (let q = 0; q < rings; q++) {
        const u0 = q / rings, u1 = (q + 1) / rings;
        const tA0 = t0f(aA) + (t1f(aA) - t0f(aA)) * u0, tA1 = t0f(aA) + (t1f(aA) - t0f(aA)) * u1;
        const tB0 = t0f(aB) + (t1f(aB) - t0f(aB)) * u0, tB1 = t0f(aB) + (t1f(aB) - t0f(aB)) * u1;
        const A0 = P(tA0, aA, k), A1 = P(tA1, aA, k), B0 = P(tB0, aB, k), B1 = P(tB1, aB, k);
        out.push(...A0, ...A1, ...B0); if (tA1 < 0.999 || tB1 < 0.999) out.push(...B0, ...A1, ...B1);
      }
    }
  };
  const green = [], snow = [];
  strip(green, () => 0, tb, 2, 1);
  strip(snow, tb, () => 1, 3, 1.012);
  for (let j = 0; j < seg; j++) { const aA = 2 * Math.PI * j / seg, aB = 2 * Math.PI * (j + 1) / seg; green.push(0, -th / 2, 0, ...P(0, aA), ...P(0, aB)); }
  const c = new THREE.Vector3(0, -th * 0.25, 0);
  const part = (arr, name, mname, col) => {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); hull(geo, c);
    const m = new THREE.Mesh(geo, mat(mname, col, toon)); m.name = name; holder.add(m);
  };
  part(green, `tier_${i}_needles`, 'needles', color); part(snow, `tier_${i}_snow`, 'snow', PAL.snow);
  if (toon) holder.add(new THREE.Mesh(cone(r, th, sides), outlineMaterial()));
}
function frosted(g, R, o, toon) {
  const { n, H, R0, Rtop, tH, tR, ov = 0.42, color, sides = 12 } = o;
  const th = (H - tH) / ((n - 1) * (1 - ov) + 1), step = th * (1 - ov);
  mk(g, 'trunk', trunk(tR, tR * 0.8, tH + th * 0.4, 6).translate(0, (tH + th * 0.4) / 2, 0), 'trunk', PAL.trunk, toon);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1), r = (R0 + (Rtop - R0) * t) * (0.93 + R() * 0.14);
    drapedTier(g, i + 1, r, th, sides, tH + i * step, color, toon, R, i === n - 1 ? 0.6 : 0.74 + (R() - 0.5) * 0.08);
  }
}

export const TREES = {
  pine: { label: 'Pine', note: 'The workhorse. 3–4 wide skirts.' },
  spruce: { label: 'Spruce', note: 'Tall and narrow, 5–6 tiers. Breaks up the skyline.' },
  snowpine: { label: 'Snowy pine', note: 'Pine with snow caps on random tiers.' },
  frosted: { label: 'Frosted pine', note: 'Wavy snow drapes on every tier, like your reference.' },
  frostedspruce: { label: 'Frosted spruce', note: 'Taller, slimmer frosted tree. Pairs with the pine.' },
  sapling: { label: 'Sapling', note: 'Knee-to-head height. Fills gaps near the run.' },
  larch: { label: 'Golden larch', note: 'A rare warm accent: about 1 in 20 trees.' },
  leaning: { label: 'Leaning pine', note: 'Wind-bent. Use on ridges and edges.' },
  bare: { label: 'Dead snag', note: 'Bare trunk and branches. Above the tree line.' },
  buried: { label: 'Buried pine', note: 'Just the top poking out of a drift.' }
};

export function buildTree(kind, seed = 1, { toon = true } = {}) {
  const R = rng(seed * 31 + kind.charCodeAt(0) * 7 + kind.length), g = new THREE.Group(); g.name = `tree_${kind}_${seed}`;
  const s = 0.82 + R() * 0.42, green = PAL.greens[Math.floor(R() * PAL.greens.length)];
  if (kind === 'pine') tiered(g, R, { n: 3 + (R() > 0.6 ? 1 : 0), H: 3.6 * s, R0: 1.2 * s, Rtop: 0.6 * s, tH: 0.45 * s, tR: 0.14 * s, color: green }, toon);
  else if (kind === 'spruce') tiered(g, R, { n: 5 + (R() > 0.5 ? 1 : 0), H: 5.4 * s, R0: 0.95 * s, Rtop: 0.38 * s, tH: 0.4 * s, tR: 0.13 * s, ov: 0.52, color: green, sides: 7 }, toon);
  else if (kind === 'snowpine') tiered(g, R, { n: 3 + (R() > 0.5 ? 1 : 0), H: 3.8 * s, R0: 1.2 * s, Rtop: 0.55 * s, tH: 0.45 * s, tR: 0.14 * s, color: green, snow: true }, toon);
  else if (kind === 'frosted') frosted(g, R, { n: 4, H: 3.9 * s, R0: 1.25 * s, Rtop: 0.62 * s, tH: 0.5 * s, tR: 0.16 * s, color: green }, toon);
  else if (kind === 'frostedspruce') frosted(g, R, { n: 5, H: 5.0 * s, R0: 1.0 * s, Rtop: 0.45 * s, tH: 0.45 * s, tR: 0.14 * s, ov: 0.45, color: green, sides: 11 }, toon);
  else if (kind === 'sapling') tiered(g, R, { n: 2, H: 1.5 * s, R0: 0.6 * s, Rtop: 0.4 * s, tH: 0.22 * s, tR: 0.07 * s, color: PAL.greens[2], sides: 7 }, toon);
  else if (kind === 'larch') tiered(g, R, { n: 4 + (R() > 0.5 ? 1 : 0), H: 4.6 * s, R0: 1.0 * s, Rtop: 0.4 * s, tH: 0.45 * s, tR: 0.13 * s, ov: 0.5, color: PAL.larch[Math.floor(R() * 2)], sides: 7 }, toon);
  else if (kind === 'leaning') {
    const inner = new THREE.Group(); inner.name = 'lean'; g.add(inner);
    tiered(inner, R, { n: 3, H: 3.4 * s, R0: 1.1 * s, Rtop: 0.55 * s, tH: 0.55 * s, tR: 0.14 * s, color: green }, toon);
    inner.rotation.z = 0.17 + R() * 0.08; inner.rotation.y = R() * Math.PI * 2;
    const wrap = new THREE.Group(); wrap.add(inner); g.add(wrap); wrap.rotation.y = R() * Math.PI * 2;
  } else if (kind === 'bare') {
    const H = 3.2 * s;
    mk(g, 'trunk', trunk(0.15 * s, 0.04 * s, H, 6).translate(0, H / 2, 0), 'deadwood', PAL.bare, toon);
    const nb = 3 + Math.floor(R() * 2);
    for (let i = 0; i < nb; i++) {
      const L = (0.9 - i * 0.12) * s, b = mk(g, `branch_${i + 1}`, trunk(0.055 * s, 0.015 * s, L, 5).translate(0, L / 2, 0), 'deadwood', PAL.bare, toon);
      b.position.y = H * (0.35 + i * 0.16); b.rotation.set(0, R() * Math.PI * 2 + i * 2.1, 0); b.rotateZ(0.75 + R() * 0.3);
    }
  } else if (kind === 'buried') {
    const mound = mk(g, 'drift', jitterIco(1.25 * s, 1, 0.06, R, 0.05), 'snow', PAL.snow, toon); mound.scale.set(1, 0.42, 1);
    tiered(g, R, { n: 2, H: 1.6 * s, R0: 0.75 * s, Rtop: 0.45 * s, tH: 0.0, tR: 0.08 * s, color: green, snow: R() > 0.4, base: 0.25 * s }, toon);
    g.getObjectByName('trunk').visible = false; g.remove(g.getObjectByName('trunk'));
  }
  return g;
}

// ---------------- rocks ----------------
export const ROCKS = {
  boulder: { label: 'Boulder', note: 'Chunky, about 1–1.5 m. The default rock.' },
  slab: { label: 'Slab', note: 'Low and wide. Reads as ground, not an obstacle.' },
  crag: { label: 'Crag', note: 'A tall spike for cliffs and the tree line.' },
  snowcap: { label: 'Snowy boulder', note: 'A boulder wearing a pillow of snow.' },
  cluster: { label: 'Cluster', note: 'Three boulders in one. Breaks up repetition.' },
  pebbles: { label: 'Scree', note: 'Small loose stones. Decoration only, no collision.' }
};

function boulder(g, R, name, r, color, toon, scl = [1.15, 0.78, 1]) {
  const m = mk(g, name, jitterIco(r, 1, 0.17, R), 'rock', color, toon);
  m.scale.set(scl[0] * (0.9 + R() * 0.2), scl[1] * (0.85 + R() * 0.3), scl[2] * (0.9 + R() * 0.2));
  m.rotation.y = R() * Math.PI * 2; m.position.y = r * 0.4 * m.scale.y - 0.04;
  return m;
}

export function buildRock(kind, seed = 1, { toon = true } = {}) {
  const R = rng(seed * 17 + kind.charCodeAt(0) * 13 + kind.length), g = new THREE.Group(); g.name = `rock_${kind}_${seed}`;
  const s = 0.8 + R() * 0.45, color = PAL.rocks[Math.floor(R() * PAL.rocks.length)];
  if (kind === 'boulder') boulder(g, R, 'rock', 0.8 * s, color, toon);
  else if (kind === 'slab') boulder(g, R, 'rock', 0.9 * s, color, toon, [1.7, 0.42, 1.2]);
  else if (kind === 'crag') {
    const m = mk(g, 'rock', jitterIco(0.75 * s, 1, 0.22, R, 0.3), 'rock', color, toon);
    m.scale.set(0.95, 1.9 + R() * 0.5, 0.8); m.rotation.set((R() - 0.5) * 0.25, R() * 6, (R() - 0.5) * 0.25);
    m.position.y = 0.75 * s * 0.3 * m.scale.y - 0.05;
    const m2 = mk(g, 'rock_2', jitterIco(0.45 * s, 1, 0.2, R, 0.3), 'rock', color, toon);
    m2.scale.set(0.9, 1.5, 0.8); m2.position.set(0.55 * s, 0.45 * s * 0.3 * 1.5 - 0.05, 0.2 * s); m2.rotation.y = R() * 6;
  } else if (kind === 'snowcap') {
    const b = boulder(g, R, 'rock', 0.85 * s, color, toon);
    const cap = mk(g, 'snow', jitterIco(0.72 * s, 1, 0.06, R, 0.2), 'snow', PAL.snow, toon);
    cap.scale.set(b.scale.x * 1.02, 0.36, b.scale.z * 1.0); cap.position.y = b.position.y + 0.85 * s * b.scale.y * 0.78;
  } else if (kind === 'cluster') {
    boulder(g, R, 'rock_1', 0.75 * s, color, toon).position.x -= 0.15;
    const b2 = boulder(g, R, 'rock_2', 0.5 * s, PAL.rocks[(PAL.rocks.indexOf(color) + 1) % 4], toon); b2.position.x += 0.95 * s; b2.position.z += 0.3 * s;
    const b3 = boulder(g, R, 'rock_3', 0.32 * s, color, toon); b3.position.x += 0.3 * s; b3.position.z -= 0.85 * s;
  } else if (kind === 'pebbles') {
    for (let i = 0; i < 6; i++) {
      const a = i * 1.1 + R(), d = 0.3 + R() * 0.9, b = boulder(g, R, `stone_${i + 1}`, (0.12 + R() * 0.16) * s, PAL.rocks[Math.floor(R() * 4)], toon);
      b.position.x = Math.cos(a) * d; b.position.z = Math.sin(a) * d;
    }
  }
  return g;
}

export function buildProp(type, kind, seed, opts) { return type === 'tree' ? buildTree(kind, seed, opts) : buildRock(kind, seed, opts); }

// weighted scatter mix for a forest edge
export const MIX = { trees: [['pine', 24], ['spruce', 16], ['snowpine', 10], ['frosted', 12], ['frostedspruce', 8], ['sapling', 10], ['buried', 8], ['leaning', 4], ['larch', 5], ['bare', 3]], rocks: [['boulder', 35], ['slab', 20], ['snowcap', 20], ['cluster', 10], ['pebbles', 10], ['crag', 5]] };
export function pick(list, r) { const t = list.reduce((a, b) => a + b[1], 0); let x = r * t; for (const [k, w] of list) { if ((x -= w) <= 0) return k; } return list[0][0]; }
