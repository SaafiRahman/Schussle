// Things to look at beyond where you can ski: waterfalls (running or frozen) over their own rock cliffs, a
// castle on a crag, mountain huts with smoking chimneys, hot air balloons. Each mountain gets its own mix.
// Render-only, and the same for everyone that day.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CRASH, SCENIC, SURFACE } from '../config.ts';
import { mulberry32 } from '../sim/math.ts';
import { newHit, polyAt, polyLength, type World } from '../sim/world.ts';
import { isClear, weatherOf } from '../track/weather.ts';
import { outlineGeometry, outlineMaterial, toon } from './look.ts';
import { scenery } from './mountains.ts';
import { puffs } from './smoke.ts';
import { surfaceMaterial } from './surface.ts';

/** A place on the mountainside: its foot, which way is out (downhill), how far the ground rises behind it. */
export interface Site { s: number; x: number; z: number; y: number; ox: number; oz: number; rise: number; h: number; seen: number }
export interface ScenicView {
  group: THREE.Group;
  update(now: number): void;
  /** Which kinds this mountain got. */
  mix: Decor[];
  /** Mist and smoke on or off (the lowest graphics level). */
  setDetail(on: boolean): void;
}

export type Decor = 'falls' | 'frozen' | 'castle' | 'huts' | 'balloons';
const KINDS: Decor[] = ['falls', 'castle', 'balloons', 'frozen']; // huts only ever come as a second one

/** The order a mountain tries the kinds in: its own, then the ones its neighbours don't have. Days go through all four before one comes back. */
export function decorOrder(date: string, seed: number): Decor[] {
  const day = Math.floor(Date.parse(date) / 86_400_000), n = Number.isFinite(day) ? day : seed;
  const bag = (k: number): Decor[] => {
    const r = mulberry32(Math.imul(k, 7919) ^ 0xdec0), out = [...KINDS];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const k = Math.floor(n / KINDS.length), now = bag(k), i = n - k * KINDS.length;
  if (now[0] === bag(k - 1)[KINDS.length - 1]) now.push(now.shift()!);
  return [0, 2, 3, 1].map((j) => now[(i + j) % KINDS.length]);
}

interface Eye { s: number; x: number; y: number; z: number; dx: number; dz: number; tilt: number }

const grids = new WeakMap<World, Map<number, number>>();
/** The ground's height near enough for choosing places: from a coarse grid, each point worked out once (the exact height is slow). */
function roughHeight(world: World): (x: number, z: number) => number {
  const sc = scenery(world), C = SCENIC.sites.grid, seen = grids.get(world) ?? new Map<number, number>();
  grids.set(world, seen);
  const point = (ix: number, iz: number): number => {
    const key = ix * 65536 + iz;
    let y = seen.get(key);
    if (y === undefined) seen.set(key, (y = sc.height(ix * C, iz * C)));
    return y;
  };
  return (x, z) => {
    const ix = Math.floor(x / C), iz = Math.floor(z / C), fx = x / C - ix, fz = z / C - iz;
    return (point(ix, iz) * (1 - fx) + point(ix + 1, iz) * fx) * (1 - fz) + (point(ix, iz + 1) * (1 - fx) + point(ix + 1, iz + 1) * fx) * fz;
  };
}

/** The best places for waterfalls and huts: out of reach, and in view on the way down. */
export function findSites(world: World, want: { crags: number; huts: number }): { crags: Site[]; huts: Site[] } {
  const t = world.track, sc = scenery(world), rough = roughHeight(world), h = newHit(), eyes: Eye[] = [], P = SCENIC.sites;
  const fence = t.terrain.valleyHalfWidth + CRASH.fenceMargin + 4;
  for (let s = t.startS; s < t.finishS; s += P.eyeStep) {
    polyAt(t.route, s, h);
    const eye: Eye = { s, x: h.x, z: h.z, dx: h.dx, dz: h.dz, y: world.heightBase(h.x, h.z) + 4, tilt: 0 };
    polyAt(t.route, s + 12, h);
    eye.tilt = Math.atan((world.heightBase(h.x, h.z) + 1 - eye.y) / 16); // the camera looks down the slope
    eyes.push(eye);
  }
  // Cheap first: how many points of the course have it ahead of them and face it. Then the line of sight.
  const look = (q: Eye, c: Site) => { // how well you see it from there: 0 = not at all, bigger when it's near
    const ax = c.x - q.x, az = c.z - q.z, r = Math.hypot(ax, az);
    return r > P.near && r < P.far && (ax * q.dx + az * q.dz) / r > P.ahead && -(ax * c.ox + az * c.oz) / r > P.facing ? 100 / r : 0;
  };
  const clear = (q: Eye, c: Site, up: number) => {
    for (let i = 7; i > 0; i--) { // (from its end: that's where it's mostly blocked)
      const u = i / 8.5;
      if (rough(q.x + (c.x - q.x) * u, q.z + (c.z - q.z) * u) > q.y + (c.y + up - q.y) * u) return false;
    }
    return true;
  };
  /** A crag has to be in the picture, not above its top edge: most of it, seen from there. */
  const onScreen = (q: Eye, c: Site) => !c.h || Math.atan((c.y + c.h * 0.8 - q.y) / Math.hypot(c.x - q.x, c.z - q.z)) - q.tilt < P.highest;
  const falls: Site[] = [], huts: Site[] = [], L = polyLength(t.route), e = 9;
  for (let s = 20; s < L - 5; s += P.step) {
    for (const side of [-1, 1]) {
      for (let d = fence + 4; d < fence + P.reach; d += P.stepOut) {
        polyAt(t.route, s, h);
        const x = h.x + h.dz * side * d, z = h.z - h.dx * side * d;
        const c: Site = { s, x, z, y: 0, ox: 0, oz: 0, rise: 0, h: 0, seen: 0 };
        // (Which way it faces isn't known yet: assume towards the course.)
        c.ox = -h.dz * side;
        c.oz = h.dx * side;
        if (!eyes.some((q) => look(q, c) > 0)) continue;
        c.y = rough(x, z);
        const gx = (rough(x + e, z) - rough(x - e, z)) / (2 * e), gz = (rough(x, z + e) - rough(x, z - e)) / (2 * e), g = Math.hypot(gx, gz);
        if (g < 0.05) continue;
        const steep = want.crags > 0 && g > P.fallSlope, flat = want.huts > 0 && g < P.hutSlope;
        if (!steep && !flat) continue;
        c.ox = -gx / g;
        c.oz = -gz / g;
        c.seen = eyes.reduce((n, q) => n + look(q, c), 0);
        if (c.seen) (steep ? falls : huts).push(c);
      }
    }
  }
  // A village past the finish, looking back up at it.
  polyAt(t.route, L - 1, h);
  const end = { x: h.x, z: h.z, dx: h.dx, dz: h.dz };
  for (let on = fence + 2; on < fence + 75; on += 12) {
    for (let a = -66; a <= 66; a += 12) {
      const x = end.x + end.dx * on + end.dz * a, z = end.z + end.dz * on - end.dx * a, r = Math.hypot(on, a);
      const c: Site = { s: L, x, z, y: rough(x, z), ox: -(end.dx * on + end.dz * a) / r, oz: -(end.dz * on - end.dx * a) / r, rise: 0, h: 0, seen: 0 };
      c.seen = eyes.reduce((n, q) => n + look(q, c), 0);
      if (c.seen) huts.push(c);
    }
  }
  /** On the exact ground: a crag's foot isn't buried or over a drop, and the hill doesn't cover its top. */
  const stands = (c: Site) => {
    const up = (a: number, o: number) => sc.height(c.x + c.ox * o + c.oz * a, c.z + c.oz * o - c.ox * a) - c.y, w = SCENIC.falls.width[0] / 2;
    return [[0, 5], [0, 12], [-w * 0.6, 5], [w * 0.6, 5], [-w, 3], [w, 3]].every(([a, o]) => {
      const d = up(a, o);
      return d < (a ? 12 : 5) && d > -16;
    }) && [-w * 0.5, 0, w * 0.5].every((a) => up(a, -7) < c.h * 0.9);
  };
  const pick = (list: Site[], most: number, apart: number, ok: (c: Site) => boolean, up: (c: Site) => number[], taken: Site[]) => {
    const good: Site[] = [], out: Site[] = [];
    let tries = 0, asked = 0;
    list.sort((a, b) => b.seen - a.seen);
    for (const c of list) {
      if (tries > P.tries || asked > P.asked) break;
      if (good.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < P.step) || taken.some((p) => Math.hypot(p.x - c.x, p.z - c.z) < apart)) continue;
      asked++;
      if (!ok(c)) continue;
      tries++;
      const heights = up(c), seen = eyes.reduce((n, q) => n + (look(q, c) && onScreen(q, c) && heights.every((h) => clear(q, c, h)) ? look(q, c) : 0), 0);
      if (seen >= P.minSeen) good.push({ ...c, seen });
    }
    good.sort((a, b) => b.seen - a.seen);
    for (const q of good) {
      if (out.length >= most) break;
      if (out.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < apart)) continue;
      const c = { ...q, y: sc.height(q.x, q.z) };
      if (!c.h || stands(c)) out.push(c);
    }
    return out;
  };
  /** Nothing of it, w wide and deep, may stand where a skier can get to. */
  const free = (c: Site, w: number, deep: number) => [-w / 2, 0, w / 2].every((a) => [6, -deep].every((o) => sc.nearest(c.x + c.ox * o + c.oz * a, c.z + c.oz * o - c.ox * a).d > fence - 2));
  /** Nothing sticks up beside or behind it that would swallow a hut. */
  const level = (c: Site) => [-13, -7, 0, 7, 13].every((a) => [-11, 0, 8, 16].every((o) => {
    const up = rough(c.x + c.ox * o + c.oz * a, c.z + c.oz * o - c.ox * a) - c.y;
    return up < (o < 0 ? 16 : 6) && up > -24;
  }));
  const F = SCENIC.falls;
  const chosen = pick(falls, want.crags, P.apart, (c) => {
    c.rise = rough(c.x - c.ox * 40, c.z - c.oz * 40) - c.y;
    c.h = Math.min(F.height[1], Math.max(F.height[0], c.rise * 1.2 + 10));
    return c.rise > F.minRise && free(c, F.width[0], 20);
  }, (c) => [c.h * 0.45, c.h * 0.9], []);
  return { crags: chosen, huts: pick(huts, want.huts, SCENIC.huts.apart, (c) => level(c) && free(c, 16, 10), () => [5], chosen) };
}

const paint = (g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry => {
  const out = g.index ? g.toNonIndexed() : g, n = out.attributes.position.count, c = new THREE.Color(hex), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(col, i * 3);
  out.deleteAttribute('uv');
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
};
const flat = (extra: THREE.MeshToonMaterialParameters = {}) => Object.assign(toon(0xffffff, { vertexColors: true, ...extra }), { flatShading: true });

const flowTime = { value: 0 };
/** Falling water in flat bands of colour, torn at its edges. flow: across (-1 … 1), metres down, how foamy. */
function waterMaterial(light: THREE.Color, frozen: boolean): THREE.MeshBasicMaterial {
  const W = SCENIC.falls, m = new THREE.MeshBasicMaterial({ color: light, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime: frozen ? { value: 0 } : flowTime, uDeep: { value: new THREE.Color(frozen ? W.ice[2] : W.water[0]) }, uMid: { value: new THREE.Color(frozen ? W.ice[0] : W.water[1]) }, uFoam: { value: new THREE.Color(W.water[2]) } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 flow;\nvarying vec4 vFlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = flow;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
varying vec4 vFlow;
uniform float uTime;
uniform vec3 uDeep, uMid, uFoam;
float wHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y);
}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
{
  vec2 p = vec2(vFlow.x * vFlow.w * 1.1, vFlow.y * .13 - uTime * ${W.speed.toFixed(2)});
  float streak = .62 * wNoise(p) + .38 * wNoise(p * vec2(2.7, 1.9) + 7.);
  float torn = wNoise(vec2(vFlow.y * .35 - uTime * ${(W.speed * 2.6).toFixed(2)}, vFlow.x > 0. ? 3.5 : 9.5));
  if (abs(vFlow.x) > .72 + .28 * torn) discard;
  float v = streak + vFlow.z * .45 + smoothstep(.45, .8, abs(vFlow.x)) * .14;
  diffuseColor.rgb *= v < .42 ? uDeep : v < .6 ? uMid : uFoam;
}`);
  };
  m.customProgramCacheKey = () => 'waterfall';
  return m;
}

interface Mist { x: number; y: number; z: number; ox: number; oz: number; spread: number; size: number; rise: number; life: number; phase: number }

/** A cliff with a ledge part-way down, and on it a waterfall with the ice round it (its mist goes in the list), or a castle. */
function buildCrag(world: World, c: Site, seed: number, mist: Mist[] | null, castle: boolean): { rock: THREE.BufferGeometry; water?: THREE.BufferGeometry; ice?: THREE.BufferGeometry; top: THREE.Vector3 } {
  const sc = scenery(world), rand = mulberry32(seed), F = SCENIC.falls;
  const H = c.h, W = Math.min(F.width[1], Math.max(F.width[0], H * 1.05));
  const split = 0.38 + 0.2 * rand(), step = 3.5 + 2 * rand(), lipW = F.water0[0] + rand() * (F.water0[1] - F.water0[0]);
  const at = (a: number, y: number, o: number) => new THREE.Vector3(c.x + c.ox * o + c.oz * a, y, c.z + c.oz * o - c.ox * a);
  const ground = (a: number, o: number) => sc.height(c.x + c.ox * o + c.oz * a, c.z + c.oz * o - c.ox * a);
  // --- The cliff: a grid of blocks, hollowed in the middle, its shoulders sinking into the hillside.
  const NA = 18, rows = [0, 0.14, 0.28, split - 0.02, split + 0.02, split + 0.18, 0.8, 0.92, 1];
  const front = (u: number, v: number, rough: number) => -5.5 * (1 - u * u) + (v < split ? step * (1 - 0.25 * v) : 0) + (1 - v) * 1.5 + rough * Math.min(1, Math.abs(u) * 2.6);
  const tops = Array.from({ length: NA + 1 }, (_, i) => {
    const u = (i / NA) * 2 - 1, near = Math.abs(u) < (castle ? 0.5 : 0.16);
    if (castle && near) return c.y + H;
    return c.y + H * (1 - 0.62 * Math.abs(u) ** 2.4) + (near ? 0 : 1.5 + (rand() - 0.3) * 5);
  });
  const grid = rows.map((v) => tops.map((top, i) => {
    const u = (i / NA) * 2 - 1, a = (u * W) / 2, o = front(u, v, (rand() - 0.5) * 5), base = Math.min(ground(a, o), c.y) - 8;
    const wob = v > 0 && v < 1 && Math.abs(u) > 0.2 ? (rand() - 0.5) * 2.6 : 0;
    return at(a, base + (top - base) * v + wob, o);
  }));
  // Its flat top, covered in snow, runs back until the hillside covers it, then closes behind.
  const cap = [7, 16, 28].map((back, k) => tops.map((top, i) => {
    const u = (i / NA) * 2 - 1, a = (u * W) / 2;
    return at(a * (1 - 0.06 * k), k === 2 ? c.y - 10 : top + (k ? 0.5 : 0.2) + (Math.abs(u) < 0.16 ? 0 : rand()), front(u, 1, 0) - back);
  }));
  const pos: number[] = [], col: number[] = [], surf: number[] = [], rock = new THREE.Color(SURFACE.rock[0]), snow = new THREE.Color(SURFACE.ledge);
  const all = [...grid, ...cap];
  for (let j = 0; j + 1 < all.length; j++) {
    const top = j >= rows.length - 1, ink = top ? snow : rock;
    for (let i = 0; i < NA; i++) {
      const A = all[j][i], B = all[j][i + 1], C = all[j + 1][i], D = all[j + 1][i + 1];
      for (const q of (i + j) % 2 ? [A, B, C, B, D, C] : [A, B, D, A, D, C]) {
        pos.push(q.x, q.y, q.z);
        col.push(ink.r, ink.g, ink.b);
        surf.push(top ? 0 : 1, 99, 0, F.ledgeSnow);
      }
    }
  }
  const rockGeo = new THREE.BufferGeometry();
  rockGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  rockGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  rockGeo.setAttribute('surf', new THREE.Float32BufferAttribute(surf, 4));
  rockGeo.computeVertexNormals();

  if (castle) return { rock: rockGeo, top: at(0, c.y + H, front(0, 1, 0) - 9) };

  // --- The water: along the top, over the lip, onto the ledge, over that, down to the foot.
  const lip = front(0, 1, 0), ledgeY = c.y + H * split, ledgeIn = front(0, split + 0.02, 0), ledgeOut = front(0, split - 0.02, 0), foot = ledgeOut + 3.2;
  const footY = Math.max(ground(0, foot), c.y - 6);
  const path: [number, number, number][] = [[lip - 9, c.y + H + 0.7, 0.1], [lip - 1, c.y + H + 0.6, 0.15], [lip + 0.9, c.y + H + 0.1, 0.45]]; // out, height, foam
  const arc = (o0: number, y0: number, o1: number, y1: number, n: number) => {
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      path.push([o0 + (o1 - o0) * Math.sqrt(k), y0 + (y1 - y0) * k, Math.max(0, k * 1.3 - 0.75)]);
    }
  };
  arc(lip + 0.9, c.y + H + 0.1, Math.max(ledgeIn + 2, lip + 2), ledgeY + 0.9, 6);
  path.push([ledgeOut + 0.9, ledgeY + 0.5, 0.75]);
  arc(ledgeOut + 0.9, ledgeY + 0.5, foot, footY + 0.3, 6);
  const wp: number[] = [], flow: number[] = [], idx: number[] = [], N = 6;
  let down = rand() * 50;
  path.forEach(([o, y, foam], j) => {
    if (j) down += Math.hypot(o - path[j - 1][0], y - path[j - 1][1]);
    const w = (lipW * (1 + 0.55 * Math.max(0, (c.y + H - y) / H))) / 2;
    for (let i = 0; i <= N; i++) {
      const u = (i / N) * 2 - 1, p = at(u * w, y, o + (1 - u * u) * 0.7);
      wp.push(p.x, p.y, p.z);
      flow.push(u, down, foam, w);
      if (j && i < N) {
        const b = j * (N + 1) + i, t = b - N - 1;
        idx.push(t, b, t + 1, t + 1, b, b + 1);
      }
    }
  });
  const waterGeo = new THREE.BufferGeometry();
  waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3));
  waterGeo.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 4));
  waterGeo.setIndex(idx);

  // --- Ice: long icicles either side of the water, and the heap its spray freezes into.
  const ice: THREE.BufferGeometry[] = [];
  for (const [o, y, longest, wide] of [[lip + 0.7, c.y + H + 0.3, H * (1 - split) * 0.6, lipW * 0.62], [ledgeOut + 0.6, ledgeY, H * split * 0.6, lipW * 0.8]]) {
    for (const side of [-1, 1]) {
      for (let k = 0; k < 6; k++) {
        const len = longest * (1 - k * 0.13) * (0.55 + 0.45 * rand()), a = side * (wide + k * 1.15 + rand() * 0.5), p = at(a, y - len / 2, o - 0.25 * k);
        ice.push(paint(new THREE.ConeGeometry(0.5 + 0.55 * rand(), len, 5).rotateX(Math.PI).rotateY(rand() * 6).translate(p.x, p.y, p.z), k % 3 ? F.ice[0] : F.ice[1]));
      }
    }
  }
  for (let k = 0; k < 9; k++) {
    const a = ((k / 8) * 2 - 1) * lipW * 1.25, o = foot + 0.6 + 1.6 * (1 - (a / (lipW * 1.25)) ** 2) + rand(), r = 1.6 + 1.5 * rand(), p = at(a, 0, o);
    ice.push(paint(new THREE.IcosahedronGeometry(r, 0).rotateY(rand() * 6).scale(1, 0.75, 1).translate(p.x, Math.max(ground(a, o), footY) + r * 0.15, p.z), k % 2 ? F.ice[1] : F.ice[0]));
  }
  for (const [o, y, n, size] of [[foot + 2, footY + 1, F.mist, 4.2], [ledgeOut + 1, ledgeY + 0.5, F.mist >> 1, 2.1]]) {
    for (let k = 0; mist && k < n; k++) {
      const p = at((rand() - 0.5) * lipW * 1.2, y, o);
      mist.push({ x: p.x, y: p.y, z: p.z, ox: c.ox, oz: c.oz, spread: 3, size: size * (0.7 + 0.6 * rand()), rise: size * 1.1, life: 2600 + 1600 * rand(), phase: rand() });
    }
  }
  return { rock: rockGeo, water: waterGeo, ice: mergeGeometries(ice), top: at(0, c.y + H, lip) };
}

/** A castle: a keep and round towers with pointed roofs under snow, walls with battlements. Front along +z, standing on y = 0. */
function castleGeometry(roof: number): { body: THREE.BufferGeometry; windows: THREE.BufferGeometry } {
  const C = SCENIC.castle, parts: THREE.BufferGeometry[] = [], win: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) => parts.push(paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c));
  const slit = (x: number, y: number, z: number, w = 0.55, h = 1.3) => win.push(new THREE.BoxGeometry(w, h, 0.3).translate(x, y, z));
  const tower = (x: number, z: number, r: number, h: number, tip: number) => {
    parts.push(paint(new THREE.CylinderGeometry(r, r * 1.08, h + 7, 9).translate(x, (h - 7) / 2, z), C.stone));
    parts.push(paint(new THREE.CylinderGeometry(r * 1.22, r * 1.05, 1.1, 9).translate(x, h - 0.2, z), C.trim));
    parts.push(paint(new THREE.ConeGeometry(r * 1.38, tip, 9).translate(x, h + 0.3 + tip / 2, z), roof));
    parts.push(paint(new THREE.ConeGeometry(r * 0.78, tip * 0.52, 9).translate(x, h + 0.35 + tip * 0.76, z), C.snow));
    slit(x, h - 2.4, z + r);
    slit(x, h - 6, z + r * 1.02);
  };
  const wall = (x: number, w: number, h: number, z: number) => {
    box(w, h + 7, 1.8, x, (h - 7) / 2, z, C.stone);
    for (let k = 0, n = Math.round(w / 1.9); k < n; k++) box(0.95, 1, 1.9, x - w / 2 + ((k + 0.5) * w) / n, h + 0.45, z, C.trim);
  };
  wall(0, 20, 6, 4);
  box(7.5, 17, 7, -1, 1.5 + 2, -2.5, C.stone); // the keep
  for (const side of [-1, 1]) {
    parts.push(paint(new THREE.BoxGeometry(5.6, 0.5, 8).rotateZ(-side * 0.86).translate(-1 + side * 1.85, 13.9, -2.5), roof));
    parts.push(paint(new THREE.BoxGeometry(3.4, 0.5, 7.8).rotateZ(-side * 0.86).translate(-1 + side * 1.2, 15.1, -2.5), C.snow));
  }
  const gable = new THREE.Shape([new THREE.Vector2(-3.75, 0), new THREE.Vector2(3.75, 0), new THREE.Vector2(0, 4.2)]);
  parts.push(paint(new THREE.ExtrudeGeometry(gable, { depth: 7, bevelEnabled: false }).translate(-1, 12, -6), C.stone));
  tower(-10, 4, 2.3, 9.5, 6);
  tower(10, 4, 2.3, 8, 5.5);
  tower(4.6, -2.6, 2.2, 19, 8);
  tower(-6.2, -3.4, 1.7, 15, 6.5);
  box(3.2, 4, 0.5, 0, 2, 5, C.gate);
  for (const x of [-3, -1, 1]) slit(x, 9.5, 1.05, 0.8, 1.7);
  for (const x of [-6, 6]) slit(x, 3.2, 4.95);
  return { body: mergeGeometries(parts), windows: mergeGeometries(win) };
}

/** A chalet on a stone footing: wood, a deep roof under snow, a balcony. Front along +z. */
function hutGeometry(): { body: THREE.BufferGeometry; windows: THREE.BufferGeometry } {
  const C = SCENIC.huts.colours, parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) => parts.push(paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c));
  box(7, 9, 6.4, 0, -2.6, 0, C.stone); // (most of it is under the slope)
  box(7, 2.9, 6.4, 0, 3.3, 0, C.wood);
  const gable = new THREE.Shape([new THREE.Vector2(-3.5, 0), new THREE.Vector2(3.5, 0), new THREE.Vector2(0, 2.3)]);
  parts.push(paint(new THREE.ExtrudeGeometry(gable, { depth: 6.4, bevelEnabled: false }).translate(0, 4.75, -3.2), C.wood));
  for (const side of [-1, 1]) {
    const slope = (g: THREE.BufferGeometry, up: number) => g.rotateZ(-side * 0.58).translate(side * 2.15, 5.75 + up, 0.2);
    parts.push(paint(slope(new THREE.BoxGeometry(5.4, 0.3, 8.6), 0), C.roof), paint(slope(new THREE.BoxGeometry(5.2, 0.75, 8.3), 0.55), C.snow));
  }
  box(8, 0.25, 1.5, 0, 1.95, 3.9, C.trim);
  box(8, 0.2, 0.15, 0, 2.95, 4.55, C.trim);
  for (let i = 0; i < 9; i++) box(0.14, 1, 0.12, -3.9 + i * 0.975, 2.45, 4.55, C.trim);
  box(1, 3, 1, 1.9, 7, -1.2, C.stone);
  box(1.3, 0.4, 1.3, 1.9, 8.6, -1.2, C.snow);
  box(1.1, 1.8, 0.12, 0, 1, 3.25, C.trim);
  const win: THREE.BufferGeometry[] = [];
  for (const x of [-2.2, 0, 2.2]) win.push(new THREE.BoxGeometry(1, 1.1, 0.14).translate(x, 3.5, 3.24));
  for (const x of [-2.1, 2.1]) win.push(new THREE.BoxGeometry(0.9, 0.9, 0.14).translate(x, 1, 3.24));
  for (const x of [-1, 1]) for (const z of [-1.5, 1.5]) win.push(new THREE.BoxGeometry(0.14, 1, 1).translate(x * 3.52, 3.5, z));
  return { body: mergeGeometries(parts), windows: mergeGeometries(win) };
}

/** A hot air balloon: coloured panels, a skirt, a basket on ropes. Its middle is the origin. */
function balloonGeometry(colours: number[], zigzag: boolean): THREE.BufferGeometry {
  const PANELS = 12, line: [number, number][] = [[1.3, -8.2], [2.6, -6.4], [4.9, -3.6], [6.6, -0.4], [7, 2.4], [6, 5.2], [3.8, 7.1], [0, 7.9]], parts: THREE.BufferGeometry[] = [];
  const pos: number[][] = colours.map(() => []);
  for (let i = 0; i < PANELS; i++) {
    for (let j = 0; j + 1 < line.length; j++) {
      const p = (r: number, y: number, k: number) => [Math.sin((k / PANELS) * Math.PI * 2) * r, y, Math.cos((k / PANELS) * Math.PI * 2) * r];
      const a = p(...line[j], i), b = p(...line[j], i + 1), c = p(...line[j + 1], i), d = p(...line[j + 1], i + 1);
      const ink = zigzag ? (j + (i % 2)) % colours.length : i % colours.length;
      pos[ink].push(...a, ...b, ...d, ...a, ...d, ...c);
    }
  }
  pos.forEach((v, i) => {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    parts.push(paint(g, colours[i]));
  });
  parts.push(paint(new THREE.BoxGeometry(2, 1.5, 2).translate(0, -11.6, 0), SCENIC.balloons.basket));
  for (const x of [-0.85, 0.85]) for (const z of [-0.85, 0.85]) parts.push(paint(new THREE.CylinderGeometry(0.07, 0.07, 3, 3).translate(x, -9.5, z), SCENIC.balloons.rope));
  return mergeGeometries(parts);
}

/** fromAbove: the many-runs video looks down on the course, where a balloon would be in the way. */
export function buildScenic(world: World, fromAbove = false): ScenicView {
  const group = new THREE.Group(), t = world.track, w = weatherOf(t), rand = mulberry32(t.seed ^ 0x5ce1);
  const mist: Mist[] = [], smoke: Mist[] = [], D = SCENIC.mix;
  // The mix: the first kind this mountain has room and weather for, sometimes with a second one.
  const mix: Decor[] = [], calm = isClear({ ...w, night: false }) && !w.wind && !t.lightning, want = rand() < D.second ? 2 : 1;
  let crags: Site[] = [], huts: Site[] = [];
  const planned = SCENIC.planned[t.date] as Decor[] | undefined;
  for (const kind of planned?.filter((k) => k !== 'huts' && k !== 'balloons') ?? decorOrder(t.date, t.seed)) {
    if (mix.length) break;
    if (kind === 'balloons') {
      if (calm) mix.push(kind);
    } else if (!(kind === 'frozen' && w.rain)) {
      crags = findSites(world, { crags: kind === 'castle' ? 1 : SCENIC.falls.most, huts: 0 }).crags;
      if (crags.length) mix.push(kind);
    }
  }
  if (planned ? planned.includes('huts') : mix.length < want) {
    huts = findSites(world, { crags: 0, huts: SCENIC.huts.most }).huts.filter((c) => crags.every((p) => Math.hypot(p.x - c.x, p.z - c.z) > 60));
    if (huts.length) mix.push('huts');
    else if (!planned && calm && !mix.includes('balloons')) mix.push('balloons');
  }
  if (planned?.includes('balloons') && calm) mix.push('balloons');
  const dark = w.night || !!w.rain || w.fog;
  const light = new THREE.Color(w.night ? SCENIC.light.night : w.rain || w.snowfall !== 'none' ? SCENIC.light.dull : 0xffffff);

  if (crags.length) {
    const castle = mix.includes('castle'), frozen = mix.includes('frozen');
    const made = crags.map((c, i) => buildCrag(world, c, t.seed ^ (0x3a11 + i * 977), frozen ? null : mist, castle));
    const rock = new THREE.Mesh(mergeGeometries(made.map((m) => m.rock)), surfaceMaterial({ cell: SCENIC.falls.cell, tilt: SURFACE.tilt, haze: 1, sparkle: 0 }));
    group.add(rock);
    if (!castle) group.add(new THREE.Mesh(mergeGeometries(made.map((m) => m.water!)), waterMaterial(light, frozen)), new THREE.Mesh(mergeGeometries(made.map((m) => m.ice!)), flat()));
    else {
      const C = SCENIC.castle, { body, windows } = castleGeometry(C.roofs[Math.floor(rand() * C.roofs.length)]), o = new THREE.Group(), mesh = new THREE.Mesh(body, flat());
      mesh.add(new THREE.Mesh(outlineGeometry(body), outlineMaterial(C.outline)));
      o.add(mesh, new THREE.Mesh(windows, new THREE.MeshBasicMaterial({ color: dark ? SCENIC.huts.lit : C.slit })));
      o.position.copy(made[0].top);
      o.rotation.y = Math.atan2(crags[0].ox, crags[0].oz);
      o.scale.setScalar(C.size);
      group.add(o);
    }
  }

  if (huts.length) {
    const { body, windows } = hutGeometry(), S = SCENIC.huts, bodies: THREE.BufferGeometry[] = [], panes: THREE.BufferGeometry[] = [], m = new THREE.Matrix4();
    for (const c of huts) {
      const size = S.size * (0.9 + 0.25 * rand());
      m.makeRotationY(Math.atan2(c.ox, c.oz) + (rand() - 0.5) * 0.5).scale(new THREE.Vector3(size, size, size)).setPosition(c.x, c.y + 0.4, c.z);
      bodies.push(body.clone().applyMatrix4(m));
      panes.push(windows.clone().applyMatrix4(m));
      const top = new THREE.Vector3(1.9, 9, -1.2).applyMatrix4(m);
      for (let k = 0; k < S.smoke; k++) smoke.push({ x: top.x, y: top.y, z: top.z, ox: 0.6, oz: 0.3, spread: 5, size: 1.9, rise: 13, life: 7000, phase: k / S.smoke });
    }
    const geo = mergeGeometries(bodies), mesh = new THREE.Mesh(geo, flat());
    mesh.add(new THREE.Mesh(outlineGeometry(geo), outlineMaterial(S.outline)));
    group.add(mesh, new THREE.Mesh(mergeGeometries(panes), new THREE.MeshBasicMaterial({ color: dark ? S.lit : S.glass })));
  }

  const B = SCENIC.balloons, floating: { o: THREE.Group; y: number; phase: number }[] = [];
  let glow: THREE.MeshToonMaterial | null = null;
  if (!fromAbove && mix.includes('balloons')) {
    const sc = scenery(world), h = newHit(), n = B.count[0] + Math.floor(rand() * (B.count[1] - B.count[0] + 1));
    glow = flat(w.night ? { emissive: B.glow, emissiveIntensity: 0.4 } : {});
    for (let i = 0; i < n; i++) {
      const s = t.startS + (t.finishS - t.startS) * (0.25 + (0.85 * (i + rand() * 0.6)) / n), side = i % 2 ? 1 : -1, out = B.out[0] + rand() * (B.out[1] - B.out[0]);
      polyAt(t.route, Math.min(s, polyLength(t.route) - 1), h);
      const x = h.x + h.dz * side * out, z = h.z - h.dx * side * out;
      const y = Math.max(world.heightBase(h.x, h.z) + B.up[0] + rand() * (B.up[1] - B.up[0]), sc.height(x, z) + 28);
      const geo = balloonGeometry(B.colours[(i + Math.floor(t.seed % 7)) % B.colours.length], i % 3 === 1), o = new THREE.Group(), mesh = new THREE.Mesh(geo, glow);
      mesh.add(new THREE.Mesh(outlineGeometry(geo), outlineMaterial(B.outline)));
      o.add(mesh);
      o.position.set(x, y, z);
      o.scale.setScalar(B.size * (0.85 + 0.3 * rand()));
      group.add(o);
      floating.push({ o, y, phase: rand() * 6.28 });
    }
  }

  // Mist and smoke: soft puffs that swell, drift and thin out again.
  const clouds = [{ list: mist, mesh: mist.length ? puffs(mist.length, 0.5) : null, hex: 0xffffff }, { list: smoke, mesh: smoke.length ? puffs(smoke.length, 0.42) : null, hex: SCENIC.huts.smokeColour }];
  for (const c of clouds) {
    if (!c.mesh) continue;
    c.mesh.count = c.list.length;
    c.list.forEach((_, i) => c.mesh!.setColorAt(i, new THREE.Color(c.hex).multiply(light)));
    group.add(c.mesh);
  }
  const mat = new THREE.Matrix4();
  let detail = true;
  return {
    group,
    mix,
    setDetail(on) {
      detail = on;
      for (const c of clouds) if (c.mesh) c.mesh.visible = on;
    },
    update(now) {
      flowTime.value = (now / 1000) % 3600;
      for (const f of floating) {
        f.o.position.y = f.y + Math.sin(now / 2600 + f.phase) * B.bob;
        f.o.rotation.y = now / 14000 + f.phase;
      }
      if (glow && w.night) glow.emissiveIntensity = 0.4 + 0.14 * Math.sin(now / 310) * Math.sin(now / 790);
      if (!detail) return;
      for (const { list, mesh } of clouds) {
        if (!mesh) continue;
        list.forEach((m, i) => {
          const k = (now / m.life + m.phase) % 1, size = m.size * Math.sin(Math.PI * Math.min(1, k * 0.85 + 0.15));
          mat.makeScale(size, size, size).setPosition(m.x + m.ox * m.spread * k, m.y + m.rise * k * (1.3 - 0.3 * k), m.z + m.oz * m.spread * k);
          mesh.setMatrixAt(i, mat);
        });
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
