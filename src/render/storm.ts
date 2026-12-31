// Sunday storms (generator 18): rain, wind you can see coming (windsocks, coloured streaks) and
// lightning (a ring closes in on you while you're in the air, then the bolt). Looks only; the numbers
// that push and knock you down are STORM (config.ts) and the track file.
import * as THREE from 'three';
import { STORM_LOOK } from '../config.ts';
import type { WindZone } from '../track/types.ts';
import { newHit, type World } from '../sim/world.ts';
import { toon } from './look.ts';

/** Rain around the camera: short streaks that wrap round it like the snow does. */
export class Rain {
  private readonly lines: THREE.LineSegments;
  private readonly at: Float32Array;
  private readonly pos: Float32Array;
  private readonly lean: number;

  constructor(scene: THREE.Scene, night: boolean, coarse: boolean, windy: boolean) {
    const R = STORM_LOOK.rain;
    const n = Math.round(R.count * (coarse ? R.phoneShare : 1));
    this.at = new Float32Array(n * 3);
    this.pos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      this.at[i * 3] = (Math.random() - 0.5) * R.box[0];
      this.at[i * 3 + 1] = (Math.random() - 0.5) * R.box[1];
      this.at[i * 3 + 2] = (Math.random() - 0.5) * R.box[0];
    }
    this.lean = windy ? R.leanWindy : R.lean;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: night ? 0x8fa8e0 : 0x6f8fbd, transparent: true, opacity: R.opacity, depthWrite: false }));
    this.lines.frustumCulled = false;
    scene.add(this.lines);
  }

  update(camera: THREE.Camera, dt: number): void {
    const R = STORM_LOOK.rain;
    const { at, pos, lean } = this;
    const c = camera.position;
    const wrap = (v: number, mid: number, size: number) => v - size * Math.round((v - mid) / size);
    for (let i = 0, j = 0; i < at.length; i += 3, j += 6) {
      at[i] = wrap(at[i] + R.fall * lean * dt, c.x, R.box[0]);
      at[i + 1] = wrap(at[i + 1] - R.fall * dt, c.y, R.box[1]);
      at[i + 2] = wrap(at[i + 2], c.z, R.box[0]);
      pos[j] = at[i];
      pos[j + 1] = at[i + 1];
      pos[j + 2] = at[i + 2];
      pos[j + 3] = at[i] - R.length * lean;
      pos[j + 4] = at[i + 1] + R.length;
      pos[j + 5] = at[i + 2];
    }
    this.lines.geometry.attributes.position.needsUpdate = true;
  }
}

/** Steady pseudo-random numbers for the looks (0 … 1). */
const hash = (n: number) => {
  const v = Math.sin(n * 127.1) * 43758.5453;
  return v - Math.floor(v);
};

const LANES = 21; // lines down the piste that streaks along the course keep to
const LANE_STEP = 3; // m

/** Wind on the mountain. */
export class Hazards {
  readonly group = new THREE.Group();
  private readonly socks: { cloth: THREE.Object3D; seed: number }[] = [];
  private readonly gusts: { zone: WindZone; lines: THREE.Mesh; pos: Float32Array; seeds: Float32Array; half: number; lanes: Float32Array | null }[] = [];
  private readonly world: World;
  private readonly hit = newHit();

  constructor(world: World) {
    this.world = world;
    for (const z of world.track.wind ?? []) this.addWind(z);
  }

  private addWind(zone: WindZone): void {
    const W = STORM_LOOK.wind;
    const { world, hit } = this;
    // A windsock on both sides where it starts, and halfway: red and white, blowing the way you'll go.
    const cloths = [toon(0xff2b3a, { side: THREE.DoubleSide }), toon(0xffffff, { side: THREE.DoubleSide })];
    const pole = toon(0x2a3140);
    for (const s of [zone.s0 + 4, (zone.s0 + zone.s1) / 2]) {
      for (const side of [-1, 1]) {
        world.routeAt(s, hit);
        const off = side * (world.zones.halfWidth(s) + 2.2);
        const x = hit.x + hit.dz * off;
        const z = hit.z - hit.dx * off;
        if (world.beyondEdge(x, z) > -0.5) continue;
        const g = new THREE.Group();
        g.position.set(x, world.height(x, z) - 0.2, z);
        g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, W.poleHeight, 6).translate(0, W.poleHeight / 2, 0), pole));
        const sock = new THREE.Group();
        sock.position.y = W.poleHeight - 0.35;
        const along = Math.sign(zone.along ?? 0);
        sock.rotation.y = Math.atan2(hit.dx * zone.dir - hit.dz * along, hit.dz * zone.dir + hit.dx * along); // +x the way it blows: (dz, -dx) × dir + (dx, dz) × along
        for (let i = 0; i < 5; i++) {
          const r0 = 0.55 - i * 0.075;
          sock.add(new THREE.Mesh(new THREE.CylinderGeometry(r0 - 0.075, r0, 0.62, 10, 1, true).rotateZ(-Math.PI / 2).translate(0.31 + i * 0.62, 0, 0), cloths[i % 2]));
        }
        g.add(sock);
        this.group.add(g);
        this.socks.push({ cloth: sock, seed: this.socks.length * 1.7 });
      }
    }
    // Streaks racing the way it blows. The colour says what it does to you.
    const n = Math.round((zone.s1 - zone.s0) * W.perMetre);
    const pos = new Float32Array(n * 9); // thin triangles, pointed at the back
    const seeds = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) seeds[i] = hash(zone.s0 + i * 1.37);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const night = world.track.settings.weather?.night;
    const colours = night ? W.nightColours : W.colours;
    const color = zone.dir ? colours.across : zone.along! > 0 ? colours.tail : colours.head;
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: W.opacity, depthWrite: false, side: THREE.DoubleSide });
    // One that passes right by the camera would fill the screen: they fade out close up.
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFar;').replace('#include <project_vertex>', '#include <project_vertex>\nvFar = -mvPosition.z;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFar;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= smoothstep(4., 13., vFar);');
    };
    mat.customProgramCacheKey = () => 'wind-streak';
    const lines = new THREE.Mesh(geo, mat);
    lines.frustumCulled = false;
    this.group.add(lines);
    const half = world.track.terrain.pisteHalfWidth + (zone.dir ? 6 : -1);
    this.gusts.push({ zone, lines, pos, seeds, half, lanes: zone.dir ? null : this.laneHeights(zone, half) });
  }

  /** The snow's height along LANES lines down a stretch, every LANE_STEP metres (streaks along the course race too fast to look it up). */
  private laneHeights(zone: WindZone, half: number): Float32Array {
    const rows = Math.ceil((zone.s1 - zone.s0) / LANE_STEP) + 1;
    const out = new Float32Array(rows * LANES);
    for (let r = 0; r < rows; r++) {
      this.world.routeAt(zone.s0 + r * LANE_STEP, this.hit);
      for (let l = 0; l < LANES; l++) {
        const e = -half + (l * 2 * half) / (LANES - 1);
        out[r * LANES + l] = this.world.height(this.hit.x + this.hit.dz * e, this.hit.z - this.hit.dx * e);
      }
    }
    return out;
  }

  /** Streaks along the course: from behind they overtake you, a headwind comes at you. */
  private alongStreaks(g: (typeof this.gusts)[number], now: number): void {
    const W = STORM_LOOK.wind;
    const { zone, pos, seeds, half, lanes } = g;
    const way = Math.sign(zone.along!);
    const p = this.hit;
    const room = zone.s1 - zone.s0;
    const put = (j: number, s: number, l: number, lift: number) => {
      const at = Math.max(0, Math.min(room, s));
      this.world.routeAt(zone.s0 + at, p);
      const e = -half + (l * 2 * half) / (LANES - 1);
      const r = Math.min(Math.floor(at / LANE_STEP), lanes!.length / LANES - 2);
      const f = at / LANE_STEP - r;
      pos[j] = p.x + p.dz * e;
      pos[j + 1] = lanes![r * LANES + l] * (1 - f) + lanes![(r + 1) * LANES + l] * f + lift;
      pos[j + 2] = p.z - p.dx * e;
    };
    for (let i = 0, j = 0; j < pos.length; i += 3, j += 9) {
      const v = (way > 0 ? W.tailSpeed : W.speed) * (0.8 + 0.4 * seeds[i + 1]);
      const run = (seeds[i] * room + (now / 1000) * v) % room;
      const s = way > 0 ? run : room - run;
      const l = Math.min(LANES - 1, Math.floor(seeds[i + 2] * LANES));
      const lift = 0.35 + seeds[i + 1] * W.height;
      put(j, s, l, lift);
      // From behind you see the far end: thicker there and longer, or they'd be hairlines.
      const thick = W.thick * (way > 0 ? 1.8 : 0.8);
      put(j + 3, s, l, lift + thick);
      put(j + 6, s - way * W.length * (way > 0 ? 1.8 : 1) * (0.8 + seeds[i + 2]), l, lift + thick / 2);
    }
    g.lines.geometry.attributes.position.needsUpdate = true;
  }

  /** Move the wind to now (ms). */
  update(now: number): void {
    const W = STORM_LOOK.wind;
    for (const s of this.socks) {
      s.cloth.rotation.z = -0.1 + 0.09 * Math.sin(now * 0.009 + s.seed) + 0.05 * Math.sin(now * 0.023 + s.seed * 2);
    }
    const p = this.hit;
    for (const g of this.gusts) {
      if (g.lanes) {
        this.alongStreaks(g, now);
        continue;
      }
      const { zone, pos, seeds, half } = g;
      const span = half * 2;
      for (let i = 0, j = 0; j < pos.length; i += 3, j += 9) {
        const s = zone.s0 + 8 + seeds[i] * (zone.s1 - zone.s0 - 16);
        const v = W.speed * (0.75 + 0.5 * seeds[i + 1]);
        const e = zone.dir * (((seeds[i + 2] * span + (now / 1000) * v) % span) - half);
        this.world.routeAt(s, p);
        const y0 = 0.35 + seeds[i + 1] * W.height;
        const x = p.x + p.dz * e;
        const z = p.z - p.dx * e;
        const tail = zone.dir * W.length * (0.6 + 0.8 * seeds[i + 2]);
        const y = this.ground(g, i / 3, x, z) + y0;
        pos[j] = x;
        pos[j + 1] = y;
        pos[j + 2] = z;
        pos[j + 3] = x;
        pos[j + 4] = y + W.thick;
        pos[j + 5] = z;
        pos[j + 6] = x - p.dz * tail;
        pos[j + 7] = y + 0.12;
        pos[j + 8] = z + p.dx * tail;
      }
      g.lines.geometry.attributes.position.needsUpdate = true;
    }
  }

  // The snow's height under each streak, looked up a few at a time (it's a slow question).
  private readonly heights = new WeakMap<object, { y: Float32Array; next: number; ready: boolean }>();
  private ground(g: object & { seeds: Float32Array }, i: number, x: number, z: number): number {
    let h = this.heights.get(g);
    const n = g.seeds.length / 3;
    if (!h) this.heights.set(g, (h = { y: new Float32Array(n), next: 0, ready: false }));
    const due = (i - h.next + n) % n < STORM_LOOK.wind.lookups;
    if (!h.ready || due) h.y[i] = this.world.height(x, z);
    if (i === n - 1) {
      h.ready = true;
      h.next = (h.next + STORM_LOOK.wind.lookups) % n;
    }
    return h.y[i];
  }
}

/** One lightning bolt, from the snow up into the clouds. */
export class Bolt {
  private readonly mesh: THREE.Mesh;
  private readonly core = new THREE.MeshBasicMaterial({ color: STORM_LOOK.lightning.bolt, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  private readonly halo = new THREE.MeshBasicMaterial({ color: STORM_LOOK.lightning.halo, transparent: true, depthWrite: false, side: THREE.DoubleSide });

  constructor(scene: THREE.Scene) {
    const w = STORM_LOOK.lightning.width;
    this.mesh = new THREE.Mesh(boltGeometry(3, w), this.core);
    this.mesh.add(new THREE.Mesh(boltGeometry(3, w * 3.2), this.halo));
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Where it hits. seed: turns it, so no two look alike; size: × its width (seen from far away). */
  place(x: number, y: number, z: number, seed: number, size = 1): void {
    this.mesh.position.set(x, y, z);
    this.mesh.rotation.y = seed;
    this.mesh.scale.set(size, 1, size);
  }

  /** since: seconds since it struck (outside the time it's seen: hidden). */
  show(since: number): void {
    const age = since / STORM_LOOK.lightning.boltTime;
    this.mesh.visible = age >= 0 && age < 1;
    this.core.opacity = 1 - age * age;
    this.halo.opacity = 0.4 * (1 - age);
  }
}

/** Lightning building up on a skier in the air: a ring closing in, sparks, and the bolt when it's too long. */
export class Charge {
  private readonly group = new THREE.Group();
  private readonly ring: THREE.Mesh;
  private readonly ringMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  private readonly sparks: THREE.LineSegments;
  private readonly sparkPos = new Float32Array(STORM_LOOK.lightning.sparks * 12); // two joined strokes each
  private readonly bolt: Bolt;
  private struck = -1e9; // ms
  private readonly from = new THREE.Color(STORM_LOOK.lightning.colours[0]);
  private readonly to = new THREE.Color(STORM_LOOK.lightning.colours[1]);

  constructor(scene: THREE.Scene) {
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 40).rotateX(-Math.PI / 2), this.ringMat);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    this.sparks = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }));
    this.sparks.frustumCulled = false;
    this.group.add(this.ring, this.sparks);
    this.group.visible = false;
    this.bolt = new Bolt(scene);
    scene.add(this.group);
  }

  /** It hits: the bolt comes down on (x, y, z). */
  strike(x: number, y: number, z: number, now: number): void {
    this.struck = now;
    this.bolt.place(x, y, z, now);
  }

  /** k: how far the charge has built up (0 … 1). */
  update(x: number, y: number, z: number, k: number, now: number): void {
    const L = STORM_LOOK.lightning;
    this.bolt.show((now - this.struck) / 1000);
    const t = Math.max(0, (k - L.showFrom) / (1 - L.showFrom));
    this.group.visible = t > 0;
    if (t <= 0) return;
    this.group.position.set(x, y, z);
    const r = L.ring[0] + (L.ring[1] - L.ring[0]) * t;
    this.ring.scale.set(r, 1, r);
    this.ring.position.y = 0.6;
    this.ringMat.color.copy(this.from).lerp(this.to, t);
    this.ringMat.opacity = 0.35 + 0.6 * t;
    const n = Math.ceil(L.sparks * t);
    const seed = Math.floor(now / 45); // they jump about
    const p = this.sparkPos.fill(0);
    for (let i = 0, j = 0; i < n; i++, j += 12) {
      const a = hash(seed + i * 3.1) * Math.PI * 2;
      const h = hash(seed + i * 5.7) * 1.9;
      const at = (out: number, q: number, o: number) => {
        p[j + o] = Math.cos(a + q) * out;
        p[j + o + 1] = h + q * 0.7;
        p[j + o + 2] = Math.sin(a + q) * out;
      };
      at(0.4, 0, 0);
      at(0.75, 0.35 * (hash(seed + i) - 0.5) * 2, 3);
      at(0.75, 0.35 * (hash(seed + i) - 0.5) * 2, 6);
      at(1.15, 0.5 * (hash(seed + i * 9) - 0.5) * 2, 9);
    }
    this.sparks.geometry.attributes.position.needsUpdate = true;
  }
}

/** A jagged line from the snow up into the clouds, as two crossed ribbons. */
function boltGeometry(seed: number, width: number): THREE.BufferGeometry {
  const L = STORM_LOOK.lightning;
  const pos: number[] = [];
  const idx: number[] = [];
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= L.joints; i++) {
    const u = i / L.joints;
    const k = i === 0 ? 0 : L.jag * (0.4 + u);
    pts.push([(hash(seed + i) - 0.5) * k, u * L.height, (hash(seed + i + 50) - 0.5) * k]);
  }
  for (const [ax, az] of [[1, 0], [0, 1]]) {
    const base = pos.length / 3;
    pts.forEach(([x, y, z], i) => {
      const w = width * (0.5 + (0.9 * i) / L.joints);
      pos.push(x - ax * w, y, z - az * w, x + ax * w, y, z + az * w);
      if (i < L.joints) {
        const a = base + i * 2;
        idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return geo;
}

/** A halfpipe's lips: a blue dye line along both edges, like in a real one. */
export function buildPipeLips(world: World): THREE.Mesh | null {
  const pipes = world.track.zones.filter((z) => z.kind === 'pipe');
  if (!pipes.length) return null;
  const pos: number[] = [];
  const idx: number[] = [];
  const p = newHit();
  for (const z of pipes) {
    for (const side of [-1, 1]) {
      let first = true;
      for (let s = z.s0 + 12; s <= z.s1 - 12; s += 2) {
        world.routeAt(s, p);
        const base = pos.length / 3;
        for (const off of [world.zones.halfWidth(s) - 0.15, world.zones.halfWidth(s) + 0.3]) {
          const x = p.x + p.dz * off * side;
          const zz = p.z - p.dx * off * side;
          pos.push(x, world.height(x, zz) + 0.12, zz);
        }
        if (!first) idx.push(base - 2, base - 1, base, base, base - 1, base + 1);
        first = false;
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x1e7bff, side: THREE.DoubleSide }));
}
