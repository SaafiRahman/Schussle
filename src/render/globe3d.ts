// The 3D snow globe on the Snow Globes screen: toon base, glass sphere (rim light + shine), a little
// snowy scene inside built from the game's own trees, and snowflakes. Opening one plays a sequence:
// shake harder and harder, crack (glowing in the prize's colour for epics and up), crack, crack,
// then everything holds its breath and the glass bursts into shards.
// Each crack can light the globe up a rarity (white, blue, purple, gold): it only ever shows what you've already got.
// Its own canvas/renderer; only draws while visible. Render-only.
import * as THREE from 'three';
import { LOOK, outlined, toon } from './look.ts';
import { buildTree } from './props.ts';

const FLAKES = 220;
const BITS = 170; // most bits of paper in a burst
const R = 1; // glass radius
const CY = 1.25; // glass centre height (base top at ~0.3)
const FLOOR = 0.55; // snow floor inside the glass
const GLASS_PX = 250; // most the glass may measure across on screen (CSS px)
const SETTLE = 0.45; // s the globe takes to glide to the centre before it starts shaking
const CAM_DIR = new THREE.Vector3(0, 0.5, 6.2).normalize(); // camera direction from its target
const TARGET = new THREE.Vector3(0, 1.05, 0);

/** One crack: how long after the one before (ms; the first: after the shaking), and the light that comes out
 * (level 0 = plain … 3 = legendary; `up`: brighter than the last one). */
export interface GlobeCrack { wait: number; colour: number; level: number; up: boolean }
/** What an opening needs: timings (ms) and callbacks. */
export interface GlobeOpening {
  shake: number; // ms of shaking before the first crack
  cracks: GlobeCrack[];
  settle: number; // ms from the last crack to the silence …
  hush: number; // … and how long that lasts before the burst
  onCrack(i: number): void;
  /** What a skip leaves of the build-up (ms): between cracks, before the silence, the silence. null: nothing, it bursts. */
  quick: { crack: number; settle: number; hush: number } | null;
  onHush(ms: number): void;
  onBurst(): void;
}
/** Seconds from play() to the burst. */
export const openingTime = (o: GlobeOpening): number => SETTLE + (o.shake + o.cracks.reduce((n, c) => n + c.wait, 0) + o.settle + o.hush) / 1000;

interface Shard { c: THREE.Vector3; v: THREE.Vector3; axis: THREE.Vector3; spin: number; local: THREE.Vector3[] }

export class Globe3D {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  private readonly root = new THREE.Group(); // wobbles when shaken
  private readonly inside = new THREE.Group(); // turns slowly
  private readonly base = new THREE.Group(); // the foot and the scene on it: drops away after the burst
  private readonly flakes: THREE.Points;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private raf = 0;
  private last = 0;
  private readonly canvas: HTMLCanvasElement;
  private readonly glass = new THREE.Group(); // rim, shine, outline, cracks: hidden once it bursts
  private readonly rimTint: THREE.Color;
  private readonly foot: THREE.MeshToonMaterial[];
  private glassColour = 0xbfe0ff; // (an Epic globe's is violet)
  /** An Epic globe: a purple foot and violet glass. */
  setEpic(on: boolean): void {
    this.foot[0].color.set(on ? 0x7a35d6 : 0xd8372c);
    this.foot[1].color.set(on ? 0x3c1675 : 0x7d1d16);
    this.glassColour = on ? 0xcfa8ff : 0xbfe0ff;
    this.rimTint.set(this.glassColour);
  }
  private readonly crackCore: THREE.Mesh;
  private readonly crackGlow: THREE.Mesh;
  private crackEnds: number[] = [];
  private get glowMat(): THREE.ShaderMaterial {
    return this.crackGlow.material as THREE.ShaderMaterial;
  } // vertex count at the end of each crack
  private readonly light = new THREE.PointLight(0xffffff, 0, 4, 1.5);
  private readonly shardMesh: THREE.Mesh;
  private shards: Shard[] = [];
  private seq: (GlobeOpening & { start: number; shown: number; hushed: boolean; burst: boolean; silent: boolean; hurried: boolean }) | null = null;
  private burstAt = 0;
  private free = false; // snow escaped the broken glass
  private appearAt = 0;
  private readonly tint = new THREE.Color(0xffffff); // the light inside right now …
  private readonly tintTo = new THREE.Color(0xffffff); // … and where it's heading
  private level = 0;
  private jolt = 0; // 1 at a crack, fading: the camera jumps closer
  private hush = 0; // 0 … 1: the silence before the burst
  private push = 0; // how far the camera has crept in
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly rings: THREE.Mesh[] = []; // the shock wave
  private readonly bits: THREE.InstancedMesh; // paper and stars out of the better ones
  private bitAt: { p: THREE.Vector3; v: THREE.Vector3; axis: THREE.Vector3; spin: number; size: number }[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera.position.set(0, 1.55, 6.2);
    this.camera.lookAt(0, 1.05, 0);
    this.scene.add(new THREE.HemisphereLight(LOOK.hemiSky, LOOK.hemiGround, 2.0));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(3, 5, 4);
    this.scene.add(sun);
    this.scene.add(this.root);

    // Base: a chunky red plinth with a gold band and a dark collar the glass sits in.
    const plinth = outlined(new THREE.CylinderGeometry(1.0, 1.22, 0.55, 32), toon(0xd8372c), 0.03);
    plinth.position.y = 0.28;
    const band = outlined(new THREE.TorusGeometry(1.12, 0.05, 8, 40), toon(0xffc21a), 0.02);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.3;
    const collar = outlined(new THREE.CylinderGeometry(0.86, 0.95, 0.14, 32), toon(0x7d1d16), 0.02);
    collar.position.y = 0.6;
    this.base.add(plinth, band, collar);
    this.foot = [plinth.material as THREE.MeshToonMaterial, collar.material as THREE.MeshToonMaterial];
    this.root.add(this.base);

    // Inside: a snowy mound, three of the game's pines, a rock and a tiny skier.
    this.inside.position.y = 0;
    const mound = new THREE.Mesh(new THREE.SphereGeometry(0.93, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), toon(0xffffff));
    mound.scale.y = 0.32;
    mound.position.y = FLOOR;
    this.inside.add(mound);
    const tree = (kind: 'snowpine' | 'spruce' | 'pine', seed: number, x: number, z: number, h: number) => {
      const t = buildTree(kind, seed);
      const box = new THREE.Box3().setFromObject(t);
      t.scale.setScalar(h / (box.max.y - box.min.y));
      t.position.set(x, FLOOR + 0.12 - Math.hypot(x, z) * 0.12, z);
      this.inside.add(t);
    };
    tree('spruce', 3, -0.35, -0.3, 0.95);
    tree('snowpine', 7, 0.38, -0.2, 0.7);
    tree('pine', 11, 0.05, -0.55, 0.55);
    this.inside.add(this.skier(0.05, 0.25));
    this.base.add(this.inside);

    // Snowflakes: points inside the glass.
    this.pos = new Float32Array(FLAKES * 3);
    this.vel = new Float32Array(FLAKES * 3);
    for (let i = 0; i < FLAKES; i++) this.respawn(i, true);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.flakes = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.045, sizeAttenuation: true, transparent: true, opacity: 0.95, depthWrite: false }));
    this.root.add(this.flakes);

    // Glass: a soft blue rim (brighter at the edges) and a sharp shine, drawn last.
    const glassGeo = new THREE.SphereGeometry(R, 48, 32);
    const rim = new THREE.Mesh(glassGeo, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { tint: { value: new THREE.Color(0xbfe0ff) } },
      vertexShader: `varying vec3 vN; varying vec3 vV;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 tint; varying vec3 vN; varying vec3 vV;
        void main() { float f = pow(1.0 - max(dot(normalize(vN), normalize(vV)), 0.0), 2.2); gl_FragColor = vec4(mix(tint, vec3(1.0), f * 0.7), 0.12 + f * 0.7); }`,
    }));
    rim.position.y = CY;
    rim.renderOrder = 2;
    this.rimTint = (rim.material as THREE.ShaderMaterial).uniforms.tint.value as THREE.Color;
    // Outline: a ring round the glass's silhouette (a back-face hull would show through the glass).
    const outline = new THREE.Mesh(new THREE.RingGeometry(R * 0.995, R * 1.04, 72), new THREE.MeshBasicMaterial({ color: LOOK.outline }));
    outline.position.y = CY;
    outline.lookAt(this.camera.position);
    // Shine: two cartoon streaks and a dot on the front of the glass.
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false });
    const shine = new THREE.Group();
    const streak = (r: number, w: number, from: number, len: number) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, w, 6, 32, len), white);
      m.rotation.z = from;
      m.position.z = Math.sqrt(R * R - r * r) * 0.98;
      shine.add(m);
    };
    streak(R * 0.8, 0.035, 1.95, 0.95);
    streak(R * 0.66, 0.02, 2.2, 0.45);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), white);
    const a = 3.3;
    dot.position.set(Math.cos(a) * R * 0.74, Math.sin(a) * R * 0.74, Math.sqrt(1 - 0.74 * 0.74) * R);
    shine.add(dot);
    shine.position.y = CY;
    shine.renderOrder = 3;
    this.glass.add(rim, shine, outline);
    this.root.add(this.glass);

    // Cracks: thin bright lines on the front of the glass, and a wider soft glow under them.
    const core = new THREE.BufferGeometry();
    const glowGeo = new THREE.BufferGeometry();
    this.crackCore = new THREE.Mesh(core, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    // The glow fades out across its width (attribute e: -1 at one edge, 0 on the line, 1 at the other).
    this.crackGlow = new THREE.Mesh(glowGeo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { color: { value: new THREE.Color(0xffffff) }, opacity: { value: 0.3 } },
      vertexShader: `attribute float e; varying float vE; void main() { vE = e; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 color; uniform float opacity; varying float vE; void main() { float k = 1.0 - abs(vE); gl_FragColor = vec4(color, k * k * opacity); }`,
    }));
    this.crackCore.renderOrder = 5;
    this.crackGlow.renderOrder = 4;
    const cracks = new THREE.Group();
    cracks.position.y = CY;
    cracks.add(this.crackGlow, this.crackCore);
    this.glass.add(cracks);
    this.light.position.y = CY;
    this.root.add(this.light);

    // Shards: the glass broken into triangles, one buffer moved by hand after the burst.
    const ico = new THREE.IcosahedronGeometry(R, 1).toNonIndexed();
    const sp = ico.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i += 3) {
      const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(sp, i + k));
      const c = v[0].clone().add(v[1]).add(v[2]).divideScalar(3);
      this.shards.push({ c, v: new THREE.Vector3(), axis: new THREE.Vector3(), spin: 0, local: v.map((x) => x.sub(c)) });
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(sp.count * 3), 3));
    this.shardMesh = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0xe6f4ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
    this.shardMesh.position.y = CY;
    this.shardMesh.visible = false;
    this.shardMesh.frustumCulled = false;
    this.root.add(this.shardMesh);
    // The burst: two rings that race outwards, and a shower of bits (epic and up, a few for a rare).
    for (const [w, order] of [[0.09, 6], [0.035, 7]] as const) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(1 - w, 1, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false, depthWrite: false }));
      ring.position.y = CY;
      ring.renderOrder = order;
      ring.visible = false;
      this.rings.push(ring);
      this.scene.add(ring);
    }
    this.bits = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.11, 0.065), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, depthTest: false, transparent: true }), BITS);
    this.bits.count = 0;
    this.bits.renderOrder = 8;
    this.bits.frustumCulled = false;
    this.scene.add(this.bits);
    this.buildCracks(3);
  }

  /** A tiny skier: red jacket, yellow helmet, on two skis. */
  private skier(x: number, z: number): THREE.Group {
    const g = new THREE.Group();
    const body = outlined(new THREE.CapsuleGeometry(0.06, 0.1, 4, 10), toon(0x2f6fe0), 0.012);
    body.position.y = 0.17;
    const head = outlined(new THREE.SphereGeometry(0.055, 14, 10), toon(0xffc21a), 0.012);
    head.position.y = 0.3;
    const legs = outlined(new THREE.BoxGeometry(0.1, 0.1, 0.06), toon(0x1d2b55), 0.012);
    legs.position.y = 0.07;
    for (const sx of [-0.035, 0.035]) {
      const ski = outlined(new THREE.BoxGeometry(0.025, 0.012, 0.32), toon(0xe2483a), 0.008);
      ski.position.set(sx, 0.01, 0.02);
      g.add(ski);
    }
    g.add(body, head, legs);
    g.position.set(x, FLOOR + 0.2, z);
    g.rotation.y = 0.5;
    return g;
  }

  /** A flake back at the top of the glass (or anywhere inside, at the start). */
  private respawn(i: number, anywhere: boolean): void {
    let x: number, y: number, z: number;
    do {
      x = (Math.random() * 2 - 1) * R * 0.9;
      z = (Math.random() * 2 - 1) * R * 0.9;
      y = anywhere ? FLOOR + Math.random() * (CY + R - FLOOR) : CY + R * 0.6 + Math.random() * 0.3;
    } while (Math.hypot(x, y - CY, z) > R * 0.92);
    this.pos.set([x, y, z], i * 3);
    this.vel.set([0, -0.05 - Math.random() * 0.08, 0], i * 3);
  }

  /** Kick every flake (a shake or a crack jolt). */
  private kick(k: number): void {
    for (let i = 0; i < FLAKES; i++) {
      this.vel[i * 3] += (Math.random() - 0.5) * 2.5 * k;
      this.vel[i * 3 + 1] += (1 + Math.random() * 2.5) * k;
      this.vel[i * 3 + 2] += (Math.random() - 0.5) * 2.5 * k;
    }
  }

  /** Random crack patterns: from an impact point, jagged arms that branch, plus a ring round it. */
  private buildCracks(n: number): void {
    const core: number[] = [];
    const glow: number[] = [];
    const edge: number[] = [];
    this.crackEnds = [];
    const up = new THREE.Vector3(0, 1, 0);
    const spots = [[-0.32, 0.28], [0.38, -0.05], [-0.05, -0.2], [0.15, 0.45]];
    const quad = (out: number[], a: THREE.Vector3, b: THREE.Vector3, wa: number, wb: number, lift: number) => {
      const side = b.clone().sub(a).cross(a).normalize();
      const A = a.clone().multiplyScalar(R * lift), B = b.clone().multiplyScalar(R * lift);
      const a1 = A.clone().addScaledVector(side, wa / 2), a2 = A.clone().addScaledVector(side, -wa / 2);
      const b1 = B.clone().addScaledVector(side, wb / 2), b2 = B.clone().addScaledVector(side, -wb / 2);
      for (const v of [a1, a2, b1, b1, a2, b2]) out.push(v.x, v.y, v.z);
      if (out === glow) edge.push(1, -1, 1, 1, -1, -1);
    };
    for (let c = 0; c < n; c++) {
      const segs: { a: THREE.Vector3; b: THREE.Vector3; order: number }[] = [];
      const [sx, sy] = spots[c % spots.length];
      const x = sx + (Math.random() - 0.5) * 0.15, y = sy + (Math.random() - 0.5) * 0.15;
      const hit = new THREE.Vector3(x, y, Math.sqrt(Math.max(0.05, 1 - x * x - y * y))).normalize();
      const t1 = new THREE.Vector3().crossVectors(hit, up).normalize();
      const t2 = new THREE.Vector3().crossVectors(t1, hit).normalize();
      const walk = (p0: THREE.Vector3, ang: number, steps: number, order: number, depth: number) => {
        const p = p0.clone();
        let dir = t1.clone().multiplyScalar(Math.cos(ang)).addScaledVector(t2, Math.sin(ang));
        for (let k = 0; k < steps; k++) {
          dir.applyAxisAngle(p, (Math.random() - 0.5) * 0.9);
          const q = p.clone().addScaledVector(dir, 0.06 + Math.random() * 0.06).normalize();
          if (q.z < 0.15) break; // stay on the front of the glass
          segs.push({ a: p.clone(), b: q.clone(), order: order + k });
          dir = dir.addScaledVector(q, -dir.dot(q)).normalize();
          p.copy(q);
          if (depth < 2 && Math.random() < 0.28) walk(p, Math.atan2(dir.dot(t2), dir.dot(t1)) + (Math.random() < 0.5 ? 0.7 : -0.7), Math.max(2, steps - k - 2), order + k + 1, depth + 1);
        }
      };
      const arms = 6 + Math.floor(Math.random() * 3);
      for (let a = 0; a < arms; a++) walk(hit, (a / arms) * Math.PI * 2 + Math.random() * 0.6, 4 + Math.floor(Math.random() * 5), 0, 0);
      // A jagged ring round the impact.
      const ring = Array.from({ length: 8 }, (_, k) => {
        const ang = (k / 8) * Math.PI * 2, r = 0.07 + Math.random() * 0.04;
        return hit.clone().addScaledVector(t1, Math.cos(ang) * r).addScaledVector(t2, Math.sin(ang) * r).normalize();
      });
      ring.forEach((p, k) => segs.push({ a: p, b: ring[(k + 1) % 8], order: 1 }));
      segs.sort((p, q) => p.order - q.order);
      for (const g of segs) {
        const wa = Math.max(0.008, 0.03 - g.order * 0.0028), wb = Math.max(0.008, 0.03 - (g.order + 1) * 0.0028);
        quad(core, g.a, g.b, wa, wb, 1.006);
        quad(glow, g.a, g.b, wa * 5 + 0.05, wb * 5 + 0.05, 1.003);
      }
      this.crackEnds.push(core.length / 3);
    }
    (this.crackCore.geometry as THREE.BufferGeometry).setAttribute('position', new THREE.Float32BufferAttribute(core, 3));
    (this.crackGlow.geometry as THREE.BufferGeometry).setAttribute('position', new THREE.Float32BufferAttribute(glow, 3));
    (this.crackGlow.geometry as THREE.BufferGeometry).setAttribute('e', new THREE.Float32BufferAttribute(edge, 1));
    this.showCracks(0);
  }

  /** Draw the first `v` vertices of the cracks (a multiple of 6 = whole segments). */
  private showCracks(v: number): void {
    const n = Math.floor(v / 6) * 6;
    this.crackCore.geometry.setDrawRange(0, n);
    this.crackGlow.geometry.setDrawRange(0, n);
  }

  /** Seconds of opening before crack i (i = how many there are: before the burst). */
  private crackTime(q: GlobeOpening, i: number): number {
    let t = SETTLE + q.shake / 1000;
    for (let k = 0; k < Math.min(i + 1, q.cracks.length); k++) t += q.cracks[k].wait / 1000;
    return i < q.cracks.length ? t : t + (q.settle + q.hush) / 1000;
  }

  /** Open: shake, crack, hold still, burst. Callbacks fire at each crack, at the silence and at the burst. */
  play(o: GlobeOpening): void {
    this.reset(false);
    this.buildCracks(o.cracks.length);
    this.light0(o.cracks[0].colour);
    this.seq = { ...o, start: performance.now(), shown: 0, hushed: false, burst: false, silent: false, hurried: false };
  }

  /** Back to a plain light. */
  private light0(colour: number): void {
    this.tint.set(colour);
    this.tintTo.set(colour);
    this.level = 0;
    this.jolt = this.hush = this.push = 0;
  }

  /** Skip: a common bursts at once. Anything better only hurries: the cracks still to come go off quickly,
   * each lighting it up, then a short silence and the burst. Skipping again changes nothing. */
  skip(): void {
    const q = this.seq;
    if (!q || q.burst || q.hurried) return;
    q.hurried = true;
    const now = performance.now(), n = q.cracks.length, t = (now - q.start) / 1000;
    if (q.quick === null) {
      q.silent = true;
      q.start = now - this.crackTime(q, n) * 1000;
      return;
    }
    const before = this.crackTime(q, n) - t; // never slower than waiting
    const { crack, settle, hush } = q.quick;
    if (q.hushed || before <= (settle + hush + crack * (n - q.shown)) / 1000) return;
    q.cracks = q.cracks.map((c, i) => (i < q.shown ? c : { ...c, wait: crack }));
    q.settle = settle;
    q.hush = hush;
    // Move the clock so what comes next is just about to happen.
    q.start = now - (q.shown < n ? this.crackTime(q, q.shown) * 1000 - 60 : this.crackTime(q, n) * 1000 - settle - hush);
  }

  /** A whole globe again (after a prize); `pop` makes it bounce in. */
  reset(pop = true): void {
    this.seq = null;
    this.free = false;
    this.light0(0xffffff);
    this.bits.count = 0;
    for (const r of this.rings) r.visible = false;
    this.glass.visible = true;
    this.shardMesh.visible = false;
    this.showCracks(0);
    this.light.intensity = 0;
    this.rimTint.set(this.glassColour);
    for (let i = 0; i < FLAKES; i++) this.respawn(i, true);
    if (pop) this.appearAt = performance.now();
  }

  private burst(now: number): void {
    this.burstAt = now;
    this.hush = 0;
    this.jolt = 1;
    this.glass.visible = false;
    this.tint.copy(this.tintTo);
    for (const r of this.rings) (r.material as THREE.MeshBasicMaterial).color.copy(this.tint).lerp(new THREE.Color(0xffffff), 0.35);
    (this.shardMesh.material as THREE.MeshBasicMaterial).color.copy(this.level ? this.tint.clone().lerp(new THREE.Color(0xffffff), 0.6) : new THREE.Color(0xe6f4ff));
    // Bits: in the prize's colour, paler ones, white; more of them the rarer it is.
    const n = this.calm.matches ? 0 : [0, 36, 90, BITS][this.level], c = new THREE.Color(), white = new THREE.Color(0xffffff);
    this.bitAt = Array.from({ length: n }, (_, i) => {
      const a = Math.random() * Math.PI * 2, out = 1.2 + Math.random() * 3.6;
      this.bits.setColorAt(i, c.copy(this.tint).lerp(white, [0, 0.35, 0.65, 0.95][i % 4]));
      return {
        p: new THREE.Vector3(Math.cos(a) * 0.4, CY + Math.random() * 0.5, Math.sin(a) * 0.4), v: new THREE.Vector3(Math.cos(a) * out, 2.6 + Math.random() * 4.2, Math.sin(a) * out * 0.6 + 0.6),
        axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), spin: 4 + Math.random() * 12, size: 0.7 + Math.random() * 0.8,
      };
    });
    this.bits.count = n;
    if (this.bits.instanceColor) this.bits.instanceColor.needsUpdate = true;
    this.shardMesh.visible = true;
    this.free = true;
    (this.shardMesh.material as THREE.MeshBasicMaterial).opacity = 0.85;
    for (const s of this.shards) {
      s.v.copy(s.c).normalize().multiplyScalar(3 + Math.random() * 4).add(new THREE.Vector3(0, 1.5, 1));
      s.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      s.spin = 6 + Math.random() * 10;
    }
    for (let i = 0; i < FLAKES; i++) {
      const k = i * 3, dx = this.pos[k], dy = this.pos[k + 1] - CY, dz = this.pos[k + 2];
      const d = Math.hypot(dx, dy, dz) || 1, sp = 2 + Math.random() * 4;
      this.vel.set([(dx / d) * sp, (dy / d) * sp + 1.5, (dz / d) * sp], k);
    }
  }

  /** Where the opening is at `now`: rocking amount, crack reveal, light, silence, burst. */
  private runSequence(now: number, dt: number): number {
    const q = this.seq;
    if (!q) return 0;
    const t = (now - q.start) / 1000;
    const shakeEnd = SETTLE + q.shake / 1000, last = q.cracks.length - 1;
    const burstAt = this.crackTime(q, q.cracks.length), hushAt = burstAt - q.hush / 1000;
    while (q.shown <= last && t >= this.crackTime(q, q.shown)) {
      const c = q.cracks[q.shown];
      this.tintTo.set(c.colour);
      this.level = c.level;
      this.jolt = c.up ? 1 : 0.55;
      if (!q.silent || q.shown === last) q.onCrack(q.shown);
      q.shown++;
      this.kick(c.up ? 1.5 : 1);
    }
    if (!q.hushed && t >= hushAt) {
      q.hushed = true;
      if (!q.silent) q.onHush(q.hush);
    }
    if (!q.burst && t >= burstAt) {
      q.burst = true;
      this.burst(now);
      q.onBurst();
    }
    if (q.burst) return 0;
    // Cracks grow over 0.18 s each.
    let v = 0;
    for (let i = 0; i <= last; i++) {
      const k = Math.min(1, Math.max(0, (t - this.crackTime(q, i)) / 0.18));
      const from = i ? this.crackEnds[i - 1] : 0;
      if (k > 0) v = from + (this.crackEnds[i] - from) * k;
    }
    this.showCracks(v);
    // The light inside: grows with each crack and turns to that crack's colour; in the silence it draws in, then swells.
    this.tint.lerp(this.tintTo, 1 - Math.exp(-dt * 14));
    this.hush = q.hushed ? Math.min(1, (t - hushAt) / (q.hush / 1000)) : 0;
    this.push = Math.min(1, t / burstAt);
    const lvl = (q.shown / q.cracks.length) * (0.35 + 0.22 * this.level), pulse = 0.78 + 0.22 * Math.sin(t * (10 + 5 * this.level));
    const swell = 1 + 1.6 * this.hush ** 3 + this.jolt * 0.8;
    const white = this.white;
    this.glowMat.uniforms.color.value.copy(this.tint);
    this.glowMat.uniforms.opacity.value = (0.35 + 1.2 * lvl) * pulse * swell;
    (this.crackCore.material as THREE.MeshBasicMaterial).color.copy(this.tint).lerp(white, 0.5);
    this.light.color.copy(this.tint);
    this.light.intensity = lvl * 8 * pulse * swell;
    this.rimTint.set(this.glassColour).lerp(this.tint, Math.min(0.85, lvl * 0.7 + this.hush * 0.3));
    // Rocking: none while gliding, builds through the shake, then harder with each crack plus a jolt; dead still at the end.
    if (t < SETTLE) return 0;
    if (t < shakeEnd) return 0.04 + 0.15 * ((t - SETTLE) / (shakeEnd - SETTLE)) ** 1.5;
    if (q.hushed) return 0.012 * this.hush;
    if (q.shown === 0) return 0.19;
    const since = t - this.crackTime(q, q.shown - 1);
    return (0.1 + 0.04 * q.shown) * Math.max(0.25, 1 - since * 0.8) + 0.32 * Math.exp(-since * 9);
  }
  private readonly white = new THREE.Color(0xffffff);

  private readonly bm = new THREE.Matrix4();
  private readonly bq = new THREE.Quaternion();
  private readonly bs = new THREE.Vector3();
  /** The shock wave and the bits, t seconds after the burst. */
  private drawBurst(t: number, dt: number): void {
    this.rings.forEach((r, i) => {
      const k = (t - i * 0.07) / (0.55 + i * 0.15);
      r.visible = this.free && k > 0 && k < 1 && !this.calm.matches;
      if (!r.visible) return;
      r.quaternion.copy(this.camera.quaternion);
      r.scale.setScalar(0.9 + (3.2 + this.level * 1.1) * (1 - (1 - k) ** 3));
      (r.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.9;
    });
    if (!this.bits.count) return;
    this.bitAt.forEach((b, i) => {
      b.v.y -= 5.5 * dt;
      b.v.multiplyScalar(Math.exp(-dt * 1.3));
      b.p.addScaledVector(b.v, dt);
      this.bq.setFromAxisAngle(b.axis, b.spin * t);
      this.bits.setMatrixAt(i, this.bm.compose(b.p, this.bq, this.bs.setScalar(b.size)));
    });
    this.bits.instanceMatrix.needsUpdate = true;
    (this.bits.material as THREE.MeshBasicMaterial).opacity = Math.max(0, Math.min(1, (2.6 - t) / 0.7));
    if (t > 2.6) this.bits.count = 0;
  }

  start(): void {
    if (this.raf) return;
    this.last = performance.now();
    const frame = (now: number) => {
      this.raf = requestAnimationFrame(frame);
      if (!this.canvas.isConnected || this.canvas.offsetParent === null) return this.stop(); // screen closed
      this.step(Math.min(0.05, (now - this.last) / 1000), now);
      this.last = now;
    };
    this.raf = requestAnimationFrame(frame);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private step(dt: number, now: number): void {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (w && h && (this.canvas.width !== Math.round(w * this.renderer.getPixelRatio()) || this.canvas.height !== Math.round(h * this.renderer.getPixelRatio()))) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    const amp = this.runSequence(now, dt) * (this.calm.matches ? 0.35 : 1);
    this.jolt *= Math.exp(-dt * 5);
    if (h) {
      // Back off on narrow canvases so the whole globe (and some room round it) fits the width, and on
      // tall ones (the centred opening) so the glass is never more than GLASS_PX across.
      const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      const d = Math.max(6.2, 3.1 / (2 * tan * this.camera.aspect), (R * h) / (tan * GLASS_PX));
      // It creeps closer all through an opening, jumps in at every crack and leans right in for the silence.
      const near = this.calm.matches ? 0 : 0.14 * this.push + 0.06 * this.jolt + 0.12 * this.hush * this.hush * (3 - 2 * this.hush);
      this.camera.position.copy(TARGET).addScaledVector(CAM_DIR, d * (1 - near));
      this.camera.lookAt(TARGET);
    }
    const shaking = amp > 0;
    const t = now / 1000;
    if (shaking) {
      this.root.rotation.z = Math.sin(t * 27) * amp + (Math.random() - 0.5) * amp * 0.3;
      this.root.position.x = Math.sin(t * 31 + 0.6) * amp * 0.8;
      this.root.position.y = Math.abs(Math.sin(t * 19)) * amp * 0.4;
      if (Math.random() < 0.15) this.kick(0.25);
    } else {
      this.root.rotation.z *= 0.85;
      this.root.position.x *= 0.85;
      this.root.position.y = Math.sin(now / 1100) * 0.04 * (1 - this.hush) + 0.16 * this.hush * (2 - this.hush); // it floats up in the silence
    }
    // Burst: the blow knocks the base down and out of the picture, so the prize has the stage.
    const gone = this.free ? (now - this.burstAt) / 1000 : 0;
    this.base.position.y = -1.2 * gone - 16 * gone * gone;
    this.base.rotation.z = 0.5 * gone;
    this.base.visible = gone < 1.2;
    // Bounce in after a reset.
    const ka = (now - this.appearAt) / 450;
    const back = (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
    // In the silence it draws itself in, trembling, and swells just before it goes.
    const breath = this.hush > 0 ? 1 - 0.09 * Math.sin(Math.min(1, this.hush * 1.25) * Math.PI) + 0.1 * Math.max(0, this.hush - 0.8) * 5 : 1;
    this.root.scale.setScalar((ka < 1 ? 0.5 + 0.5 * back(Math.max(0, ka)) : 1) * breath);
    this.drawBurst((now - this.burstAt) / 1000, dt);
    // Shards fly out, spin and fade.
    if (this.shardMesh.visible) {
      const st = (now - this.burstAt) / 1000;
      const attr = this.shardMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const q = new THREE.Quaternion(), p = new THREE.Vector3(), v = new THREE.Vector3();
      this.shards.forEach((s, i) => {
        p.copy(s.c).addScaledVector(s.v, st);
        p.y -= 4 * st * st;
        q.setFromAxisAngle(s.axis, s.spin * st);
        for (let k = 0; k < 3; k++) {
          v.copy(s.local[k]).applyQuaternion(q).add(p);
          attr.setXYZ(i * 3 + k, v.x, v.y, v.z);
        }
      });
      attr.needsUpdate = true;
      (this.shardMesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.85 * (1 - st / 1.1));
      if (st > 1.2) this.shardMesh.visible = false;
    }
    this.inside.rotation.y += dt * 0.25;

    // Snow: whirl round while shaking (swirl + kicks), else drift down slowly and settle.
    for (let i = 0; i < FLAKES; i++) {
      const k = i * 3;
      let x = this.pos[k], y = this.pos[k + 1], z = this.pos[k + 2];
      let vx = this.vel[k], vy = this.vel[k + 1], vz = this.vel[k + 2];
      if (this.free) {
        vy -= 5 * dt;
        this.pos[k] = x + vx * dt;
        this.pos[k + 1] = y + vy * dt;
        this.pos[k + 2] = z + vz * dt;
        this.vel[k + 1] = vy;
        continue;
      }
      if (this.hush > 0) { // every flake is pulled to the heart of it, spinning
        const pull = 26 * this.hush;
        vx += (-x * pull - z * 9) * dt;
        vy += (CY - y) * pull * dt;
        vz += (-z * pull + x * 9) * dt;
        const slow = Math.exp(-dt * 3);
        vx *= slow;
        vy *= slow;
        vz *= slow;
      } else if (shaking) {
        vx += -z * 6 * dt + (Math.random() - 0.5) * 8 * dt;
        vz += x * 6 * dt + (Math.random() - 0.5) * 8 * dt;
        vy += (Math.random() - 0.35) * 8 * dt;
      } else {
        vy += (-0.12 - vy) * Math.min(1, dt * 1.5); // settle to a slow fall
        vx += (Math.sin(now / 700 + i) * 0.04 - vx) * Math.min(1, dt * 1.5);
        vz += (Math.cos(now / 800 + i) * 0.04 - vz) * Math.min(1, dt * 1.5);
      }
      x += vx * dt;
      y += vy * dt;
      z += vz * dt;
      // Keep inside the glass: bounce off the wall.
      const dx = x, dy = y - CY, dz = z, d = Math.hypot(dx, dy, dz);
      if (d > R * 0.93) {
        const s = (R * 0.93) / d;
        x = dx * s;
        y = CY + dy * s;
        z = dz * s;
        const vn = (vx * dx + vy * dy + vz * dz) / d;
        if (vn > 0) {
          vx -= 1.6 * vn * (dx / d);
          vy -= 1.6 * vn * (dy / d);
          vz -= 1.6 * vn * (dz / d);
        }
      }
      if (y < FLOOR + 0.05 + 0.25 * (1 - Math.min(1, Math.hypot(x, z) / R))) {
        if (shaking || this.hush > 0) vy = Math.abs(vy) * 0.6 + 0.5;
        else {
          this.respawn(i, false);
          continue;
        }
      }
      this.pos[k] = x;
      this.pos[k + 1] = y;
      this.pos[k + 2] = z;
      this.vel[k] = vx;
      this.vel[k + 1] = vy;
      this.vel[k + 2] = vz;
    }
    (this.flakes.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }
}
