// The 3D snow globe on the Snow Globes screen: toon base, glass sphere (rim light + shine), a little
// snowy scene inside built from the game's own trees, and snowflakes. Opening one plays a sequence:
// shake harder and harder, crack (glowing in the prize's colour for epics and up), crack, crack,
// then the glass bursts into shards. Its own canvas/renderer; only draws while visible. Render-only.
import * as THREE from 'three';
import { LOOK, outlined, toon } from './look.ts';
import { buildTree } from './props.ts';

const FLAKES = 220;
const R = 1; // glass radius
const CY = 1.25; // glass centre height (base top at ~0.3)
const FLOOR = 0.55; // snow floor inside the glass
const GLASS_PX = 250; // most the glass may measure across on screen (CSS px)
const SETTLE = 0.45; // s the globe takes to glide to the centre before it starts shaking
const CAM_DIR = new THREE.Vector3(0, 0.5, 6.2).normalize(); // camera direction from its target
const TARGET = new THREE.Vector3(0, 1.05, 0);

/** What an opening needs: timings (ms), the prize colour, whether the cracks glow, and callbacks. */
export interface GlobeOpening {
  shake: number; // ms of shaking before the first crack
  gap: number; // ms between cracks (and from the last crack to the burst)
  cracks: number;
  colour: number;
  glow: boolean;
  onCrack(i: number): void;
  onBurst(): void;
}

interface Shard { c: THREE.Vector3; v: THREE.Vector3; axis: THREE.Vector3; spin: number; local: THREE.Vector3[] }

export class Globe3D {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  private readonly root = new THREE.Group(); // wobbles when shaken
  private readonly inside = new THREE.Group(); // turns slowly
  private readonly flakes: THREE.Points;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private raf = 0;
  private last = 0;
  private readonly canvas: HTMLCanvasElement;
  private readonly glass = new THREE.Group(); // rim, shine, outline, cracks: hidden once it bursts
  private readonly rimTint: THREE.Color;
  private readonly crackCore: THREE.Mesh;
  private readonly crackGlow: THREE.Mesh;
  private crackEnds: number[] = [];
  private get glowMat(): THREE.ShaderMaterial {
    return this.crackGlow.material as THREE.ShaderMaterial;
  } // vertex count at the end of each crack
  private readonly light = new THREE.PointLight(0xffffff, 0, 4, 1.5);
  private readonly shardMesh: THREE.Mesh;
  private shards: Shard[] = [];
  private seq: (GlobeOpening & { start: number; shown: number; burst: boolean; silent: boolean }) | null = null;
  private burstAt = 0;
  private free = false; // snow escaped the broken glass
  private appearAt = 0;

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
    this.root.add(plinth, band, collar);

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
    this.root.add(this.inside);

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

  /** Open: shake, crack `cracks` times, burst. Callbacks fire at each crack and at the burst. */
  play(o: GlobeOpening): void {
    this.reset(false);
    this.buildCracks(o.cracks);
    const c = new THREE.Color(o.colour);
    (this.crackCore.material as THREE.MeshBasicMaterial).color.copy(o.glow ? c.clone().lerp(new THREE.Color(0xffffff), 0.45) : new THREE.Color(0xffffff));
    this.glowMat.uniforms.color.value.copy(o.glow ? c : new THREE.Color(0xcfe6ff));
    this.light.color.copy(c);
    (this.shardMesh.material as THREE.MeshBasicMaterial).color.copy(o.glow ? c.clone().lerp(new THREE.Color(0xffffff), 0.65) : new THREE.Color(0xe6f4ff));
    this.seq = { ...o, start: performance.now(), shown: 0, burst: false, silent: false };
  }

  /** Jump straight to the burst (all cracks shown, their sounds skipped). */
  skip(): void {
    const q = this.seq;
    if (!q || q.burst) return;
    q.silent = true;
    q.start = performance.now() - (SETTLE * 1000 + q.shake + q.gap * q.cracks);
  }

  /** A whole globe again (after a prize); `pop` makes it bounce in. */
  reset(pop = true): void {
    this.seq = null;
    this.free = false;
    this.glass.visible = true;
    this.shardMesh.visible = false;
    this.showCracks(0);
    this.light.intensity = 0;
    this.rimTint.set(0xbfe0ff);
    for (let i = 0; i < FLAKES; i++) this.respawn(i, true);
    if (pop) this.appearAt = performance.now();
  }

  private burst(now: number): void {
    this.burstAt = now;
    this.glass.visible = false;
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

  /** Where the opening is at `now`: rocking amount, crack reveal, glow, burst. */
  private runSequence(now: number): number {
    const q = this.seq;
    if (!q) return 0;
    const t = (now - q.start) / 1000;
    const shakeEnd = SETTLE + q.shake / 1000;
    const gap = q.gap / 1000;
    const crackAt = (i: number) => shakeEnd + i * gap;
    while (q.shown < q.cracks && t >= crackAt(q.shown)) {
      if (!q.silent || q.shown === q.cracks - 1) q.onCrack(q.shown);
      q.shown++;
      this.kick(1);
    }
    if (!q.burst && t >= crackAt(q.cracks)) {
      q.burst = true;
      this.burst(now);
      q.onBurst();
    }
    if (q.burst) return 0;
    // Cracks grow over 0.18 s each.
    let v = 0;
    for (let i = 0; i < q.cracks; i++) {
      const k = Math.min(1, Math.max(0, (t - crackAt(i)) / 0.18));
      const from = i ? this.crackEnds[i - 1] : 0;
      if (k > 0) v = from + (this.crackEnds[i] - from) * k;
    }
    this.showCracks(v);
    // Glow builds with each crack (and pulses) on rare prizes; the glass tints toward it.
    const lvl = q.shown / q.cracks;
    const pulse = 0.75 + 0.25 * Math.sin(t * 16);
    this.glowMat.uniforms.opacity.value = q.glow ? (0.8 + 0.8 * lvl) * pulse : 0.35;
    this.light.intensity = q.glow ? lvl * 7 * pulse : 0;
    if (q.glow) this.rimTint.set(0xbfe0ff).lerp(this.light.color, lvl * 0.55);
    // Rocking: none while gliding, builds through the shake, then harder with each crack plus a jolt.
    if (t < SETTLE) return 0;
    if (t < shakeEnd) return 0.04 + 0.14 * ((t - SETTLE) / (shakeEnd - SETTLE));
    const since = t - crackAt(q.shown - 1);
    return 0.18 + 0.05 * q.shown + 0.3 * Math.exp(-since * 9);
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
      // Back off on narrow canvases so the whole globe (and some room round it) fits the width, and on
      // tall ones (the centred opening) so the glass is never more than GLASS_PX across.
      const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      const d = Math.max(6.2, 3.1 / (2 * tan * this.camera.aspect), (R * h) / (tan * GLASS_PX));
      this.camera.position.copy(TARGET).addScaledVector(CAM_DIR, d);
      this.camera.lookAt(TARGET);
      this.camera.updateProjectionMatrix();
    }
    const amp = this.runSequence(now);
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
      this.root.position.y = Math.sin(now / 1100) * 0.04;
    }
    // Bounce in after a reset.
    const ka = (now - this.appearAt) / 450;
    const back = (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
    this.root.scale.setScalar(ka < 1 ? 0.5 + 0.5 * back(Math.max(0, ka)) : 1);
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
      if (shaking) {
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
        if (shaking) vy = Math.abs(vy) * 0.6 + 0.5;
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
