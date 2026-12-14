// The prize that comes out of a snow globe, as a real 3D model you can spin by dragging: the item's
// own part model (with its finish), or for a trail a floating chunk of slope with the trail carved
// across it. Its own canvas/renderer, made for the first prize; only draws while visible. Render-only.
import * as THREE from 'three';
import { PRIZE_VIEW } from '../config.ts';
import { trailEffect, trailPaint, trailSpan, TRAIL, type FinishId, type PoolItem, type Slot } from '../cosmetics.ts';
import { LOOK, outlineGeometry, outlineMaterial, toon } from './look.ts';
import { CONFETTI, effectColours, TRAIL_SHAPES, type Pt } from '../trailShapes.ts';
import { buildPart, PART_LEAN, partTilt, partTurn } from './thumbs.ts';

interface Model {
  root: THREE.Group; // centred on the origin, 1 unit to its farthest corner
  turn: number; // yaw it starts at (radians)
  tilt: number; // how far it's tipped toward you (radians)
  tick?: (t: number) => void;
}

export class Prize3D {
  readonly canvas = document.createElement('canvas');
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  private readonly pivot = new THREE.Group();
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private key = '';
  private ready: Promise<Model> | null = null;
  private model: Model | null = null;
  private yaw = 0;
  private pitch = 0;
  private spin = 0; // yaw speed (rad/s)
  private drag: { id: number; x: number; y: number; t: number } | null = null;
  private shownAt = 0;
  private raf = 0;
  private last = 0;

  /** Throws if the browser has no WebGL context left (the caller shows a picture instead). `onDrag`: the player took hold of it. */
  constructor(onDrag: () => void) {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.scene.add(new THREE.HemisphereLight(LOOK.hemiSky, LOOK.hemiGround, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(2, 3, 4);
    this.scene.add(sun, this.pivot);

    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (this.drag || !this.model) return;
      c.setPointerCapture(e.pointerId);
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
      this.spin = 0;
      onDrag();
    });
    c.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      const now = performance.now();
      const turn = (e.clientX - d.x) * PRIZE_VIEW.dragSpeed;
      this.yaw += turn;
      this.pitch = THREE.MathUtils.clamp(this.pitch + (e.clientY - d.y) * PRIZE_VIEW.dragSpeed, -PRIZE_VIEW.maxTilt, PRIZE_VIEW.maxTilt);
      // Speed of the hand, smoothed, so letting go flings it.
      this.spin += (turn / Math.max(0.004, (now - d.t) / 1000) - this.spin) * 0.4;
      Object.assign(d, { x: e.clientX, y: e.clientY, t: now });
    });
    const release = (e: PointerEvent) => {
      if (this.drag?.id !== e.pointerId) return;
      // Held still before letting go: no fling.
      if (this.still || performance.now() - this.drag.t > 80) this.spin = 0;
      this.spin = THREE.MathUtils.clamp(this.spin, -PRIZE_VIEW.maxSpin, PRIZE_VIEW.maxSpin);
      this.drag = null;
    };
    c.addEventListener('pointerup', release);
    c.addEventListener('pointercancel', release);
  }

  /** Get a prize's model ready (while the globe is still shaking), so it's there the moment the glass bursts. */
  load(won: PoolItem, finish: FinishId | null): Promise<Model> {
    const key = `${won.key}:${finish ?? ''}`;
    if (this.ready && this.key === key) return this.ready;
    this.clear();
    this.key = key;
    const p = (won.cat.id === 'trail' ? Promise.resolve(slope({ item: won.item.id, colour: won.item.colours ? won.cat.colours[1] ?? won.cat.colours[0] : null, finish: finish ?? undefined })) : gear(won, finish)).then((m) => {
      if (this.ready !== p) return m; // another prize was asked for meanwhile
      this.model = m;
      this.pivot.add(m.root);
      this.renderer.compile(this.scene, this.camera);
      return m;
    });
    this.ready = p;
    return p;
  }

  /** Show it: pops out of the burst with a quick spin that settles into a slow turn. Rejects if the model can't load. */
  async show(won: PoolItem, finish: FinishId | null): Promise<void> {
    const m = await this.load(won, finish);
    if (this.model !== m) return;
    this.pitch = m.tilt;
    this.spin = this.still ? 0 : PRIZE_VIEW.popSpin;
    // Start turned back by what the spin will cover, so it settles with its best side to you.
    this.yaw = m.turn - (this.still ? 0 : (PRIZE_VIEW.popSpin - PRIZE_VIEW.idleSpin) / PRIZE_VIEW.settle + PRIZE_VIEW.idleSpin * 2.5);
    this.shownAt = this.last = performance.now();
    cancelAnimationFrame(this.raf);
    const frame = (now: number) => {
      this.raf = 0;
      if (!this.canvas.isConnected || this.canvas.offsetParent === null) return; // put away
      this.step(Math.min(0.05, Math.max(0, now - this.last) / 1000), now);
      this.last = now;
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  private clear(): void {
    this.drag = null;
    const old = this.model;
    this.model = null;
    this.ready = null;
    if (!old) return;
    this.pivot.remove(old.root);
    old.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      // Part geometry and outline materials are shared with the skier: only free what's ours.
      if (m.userData.own) m.geometry.dispose();
      if (!m.userData.hull) (m.material as THREE.Material).dispose();
    });
  }

  private step(dt: number, now: number): void {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    const pr = this.renderer.getPixelRatio();
    if (this.canvas.width !== Math.floor(w * pr) || this.canvas.height !== Math.floor(h * pr)) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      // Far enough back that it fits whichever way it's turned.
      const half = THREE.MathUtils.degToRad(this.camera.fov / 2);
      const narrow = Math.min(half, Math.atan(Math.tan(half) * this.camera.aspect));
      this.camera.position.set(0, 0, PRIZE_VIEW.room / Math.sin(narrow));
      this.camera.updateProjectionMatrix();
    }
    if (!this.drag) {
      this.yaw += this.spin * dt;
      const idle = this.still ? 0 : PRIZE_VIEW.idleSpin * (this.spin < 0 ? -1 : 1); // keeps turning the way you flung it
      this.spin += (idle - this.spin) * Math.min(1, dt * PRIZE_VIEW.settle);
    }
    this.pivot.rotation.set(this.pitch, this.yaw, 0); // turn, then tip toward the camera
    const k = this.still ? 1 : Math.min(1, (now - this.shownAt) / 450);
    this.pivot.scale.setScalar(Math.max(0.01, 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2)); // overshoots a little
    this.model?.tick?.(now / 1000);
    this.renderer.render(this.scene, this.camera);
  }
}

/** Centre a model on the origin and scale it to 1 unit across its farthest corner, with outlines of the same thickness on every item. */
function fit(g: THREE.Group): THREE.Group {
  const box = new THREE.Box3();
  g.updateMatrixWorld(true);
  g.traverse((o) => (o as THREE.Mesh).isMesh && !(o instanceof THREE.InstancedMesh) && box.expandByObject(o, true));
  const centre = box.getCenter(new THREE.Vector3());
  // The farthest point from the middle (tighter than the box's corners, so round things fill the space too).
  let r = 0;
  const v = new THREE.Vector3();
  const meshes: THREE.Mesh[] = [];
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || o instanceof THREE.InstancedMesh) return; // a trail's floating bits don't count
    meshes.push(m);
    const pos = m.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) r = Math.max(r, v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).distanceTo(centre));
  });
  for (const m of meshes) {
    if (m.userData.plain) continue;
    const hull = new THREE.Mesh(outlineGeometry(m.geometry), outlineMaterial(Math.max(0.001, r * PRIZE_VIEW.outline)));
    hull.userData = { own: true, hull: true };
    m.add(hull);
  }
  g.position.sub(centre);
  const out = new THREE.Group();
  out.add(g);
  out.scale.setScalar(1 / r);
  return out;
}

async function gear(won: PoolItem, finish: FinishId | null): Promise<Model> {
  const g = await buildPart(won.cat.id, won.item.id, won.cat.materials, null, finish);
  const lean = new THREE.Group();
  lean.rotation.z = PART_LEAN[won.cat.id] ?? 0;
  lean.add(g);
  return { root: fit(lean), turn: partTurn(won.cat.id), tilt: partTilt(won.cat.id) };
}

/** A trail: an S of ski track across a floating chunk of snow, in the trail's real colours. */
function slope(slot: Slot): Model {
  const g = new THREE.Group();
  const height = (x: number, z: number) => 0.14 * Math.sin(x * 2.6 + 0.6) * Math.cos(z * 2.2) - 0.07 * (x * x + z * z);
  /** A round surface from a profile listed from the bottom middle up (or rim to middle), following the bumps. */
  const lathe = (pts: [number, number][], color: number) => {
    const geo = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 40);
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + height(p.getX(i), p.getZ(i)));
    const m = new THREE.Mesh(outlineGeometry(geo), toon(color));
    m.userData.own = true;
    g.add(m);
  };
  lathe(Array.from({ length: 13 }, (_, i) => [Math.max(0.0001, 1 - i / 12), 0] as [number, number]), LOOK.snow.groomed);
  lathe([[0.0001, -0.52], [0.36, -0.46], [0.74, -0.32], [0.97, -0.13], [1, 0]], LOOK.snow.ice);

  // The track: one whole pattern (or a few of the short ones) from edge to edge.
  const N = 220;
  const path = (t: number): [number, number] => [0.42 * Math.sin(t * Math.PI * 2), (t * 2 - 1) * 0.9];
  const paint = trailPaint(slot);
  const span = trailSpan(slot);
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const c = [0, 0, 0];
  for (const side of [-1, 1]) {
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const [x, z] = path(t), [x2, z2] = path(t + 0.001);
      const l = Math.hypot(x2 - x, z2 - z);
      const nx = (z2 - z) / l, nz = -(x2 - x) / l;
      paint(t * span, c);
      for (const e of [-1, 1]) {
        const off = side * PRIZE_VIEW.trackGap + e * PRIZE_VIEW.trackWidth;
        const px = x + nx * off, pz = z + nz * off;
        pos.push(px, height(px, pz) + 0.012, pz);
        col.push(c[0], c[1], c[2]);
      }
      if (i < N) {
        const v = pos.length / 3 - 2;
        idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  const tracks = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  tracks.userData = { own: true, plain: true };
  g.add(tracks);

  // The floating effects: glints that twinkle over Glitter, drifting puffs over Frostbreath.
  const fx = trailEffect(slot);
  let tick: Model['tick'];
  if (fx && fx !== 'glitter' && fx !== 'mist') {
    // The same shapes as in the race, cut thick, popping up and bobbing along the ribbon.
    const shape = TRAIL_SHAPES[fx], [outer, inner] = effectColours(fx, slot.colour ?? TRAIL[0]);
    const solid = (pts: Pt[], depth: number, hole?: Pt[]) => {
      const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
      if (hole) s.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))));
      return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2);
    };
    const n = fx === 'confetti' ? 26 : 15;
    const parts = [[solid(shape.outer, 0.3, shape.hole), outer], [solid(shape.inner, 0.42), inner]] as const;
    const meshes = parts.map(([geo, colour]) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: fx === 'confetti' ? 0xffffff : colour }), n);
      m.userData = { own: true, plain: true };
      m.frustumCulled = false;
      return m;
    });
    if (fx === 'confetti') meshes.pop(); // one colour each
    const r = (i: number, k: number) => ((Math.sin((i + 1) * k) * 43758.5453) % 1 + 1) % 1; // scattered, the same every time
    if (fx === 'confetti') for (let i = 0; i < n; i++) meshes[0].setColorAt(i, new THREE.Color(CONFETTI[i % CONFETTI.length]));
    const at = new THREE.Object3D();
    tick = (t) => {
      for (let i = 0; i < n; i++) {
        const [x, z] = path((i + 0.5) / n);
        const w = Math.sin(t * (fx === 'storm' ? 19 : 2.6) + i * 2.1);
        const size = (shape.stands ? 0.055 : fx === 'confetti' ? 0.035 : 0.06) * (0.75 + r(i, 91.3) * 0.5);
        const px = x + (r(i, 12.9) - 0.5) * 0.24, pz = z * 0.93;
        at.position.set(px, height(px, pz) + (shape.stands ? 0 : fx === 'bloom' ? size : 0.08 + r(i, 78.2) * 0.2 + w * 0.02), pz);
        at.rotation.set(fx === 'confetti' ? t * 2 + i : 0, r(i, 37.7) * 0.8 - 0.4, (r(i, 55.1) - 0.5) * 0.6 + (fx === 'flame' ? w * 0.15 : fx === 'confetti' ? i : 0));
        at.scale.set(size, size * (fx === 'storm' ? (w > -0.2 ? 1 : 0.01) : shape.stands ? 0.85 + 0.15 * w : 1), size);
        at.updateMatrix();
        for (const m of meshes) m.setMatrixAt(i, at.matrix);
      }
      for (const m of meshes) m.instanceMatrix.needsUpdate = true;
    };
    tick(0);
    g.add(...meshes);
  } else if (fx) {
    const mist = fx === 'mist';
    const n = mist ? 14 : 34;
    const bits = Array.from({ length: n }, (_, i) => {
      const [x, z] = path((i + 0.5) / n);
      const r = (k: number) => ((Math.sin((i + 1) * k) * 43758.5453) % 1 + 1) % 1; // scattered, the same every time
      return { x: x + (r(12.9) - 0.5) * 0.3, z: z * 0.93, y: 0.05 + r(78.2) * (mist ? 0.08 : 0.2), phase: r(37.7) * 6.28, size: mist ? 0.07 + r(91.3) * 0.05 : 0.016 + r(91.3) * 0.016 };
    });
    const mesh = new THREE.InstancedMesh(
      mist ? new THREE.IcosahedronGeometry(1, 1) : new THREE.OctahedronGeometry(1, 0),
      new THREE.MeshBasicMaterial(mist ? { color: 0xe6fbff, transparent: true, opacity: 0.5, depthWrite: false } : { color: 0xfff3b0 }), n);
    mesh.userData = { own: true, plain: true };
    mesh.frustumCulled = false;
    const m4 = new THREE.Matrix4();
    tick = (t) => {
      bits.forEach((b, i) => {
        const w = 0.5 + 0.5 * Math.sin(t * (mist ? 1.1 : 3.4) + b.phase);
        const s = b.size * (mist ? 0.75 + 0.4 * w : 0.15 + w);
        m4.makeScale(s, s * (mist ? 0.7 : 1.6), s).setPosition(b.x, height(b.x, b.z) + b.y + (mist ? w * 0.05 : 0), b.z);
        mesh.setMatrixAt(i, m4);
      });
      mesh.instanceMatrix.needsUpdate = true;
    };
    tick(0);
    g.add(mesh);
  }
  return { root: fit(g), turn: 0.5, tilt: 0.62, tick };
}
