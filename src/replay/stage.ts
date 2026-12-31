// Draws any moment of the overlay video: the mountain with every skier, their trails and crash
// marks (Three.js), then the words on top (a 2D canvas, which is also what gets recorded).
// Render-only: any Math is fine here.
import * as THREE from 'three';
import { CAMERA, CLIP, COSMETICS, CRASH, CRASH_LOOK, FINISH_STOP, OVERLAY, OVERVIEW, RECAP, SIM, STORM_LOOK, UI } from '../config.ts';
import type { Profile } from '../net/online.ts';
import { LOOK, outlineGeometry, outlineMaterial, skyTexture } from '../render/look.ts';
import { scenery } from '../render/mountains.ts';
import { OverviewTrail } from '../render/overview.ts';
import { SkierView, type Crash } from '../render/skierView.ts';
import { TrailFx } from '../render/trailFx.ts';
import { trailEffect } from '../cosmetics.ts';
import { Sky } from '../render/sky.ts';
import { Bolt, Rain } from '../render/storm.ts';
import { Snowfall, weatherLook } from '../render/weather.ts';
import { buildWorld, type WorldView } from '../render/world.ts';
import type { World } from '../sim/world.ts';
import { titleIcon } from '../titleTag.ts';
import { TITLES } from '../titles.ts';
import { videoStep } from '../render/clock.ts';
import { mountainName, shortDate } from '../track/names.ts';
import { weatherOf } from '../track/weather.ts';
import { lineStartsOf, startsOf, type Cam, type Edit, type Line, type Shot } from './director.ts';
import { FLAG, PROGRESS_EVERY, forCrowd, type Mishap, type OverlayRun } from './runs.ts';

/** A shot's planned camera: per sample, where it stands, what it looks at, and its field of view. */
interface Plan { key: string; cam: Cam; why: string; from: Float64Array; look: Float64Array; fov: Float64Array; size: number }
const PLAN_HZ = 30; // camera samples per second of video
/** Gaussian smoothing, in place, of a series of `stride`-long vectors (sigma in samples). */
function smooth(v: Float64Array, stride: number, sigma: number): void {
  if (sigma < 0.5) return;
  const n = v.length / stride, r = Math.ceil(sigma * 3), src = v.slice(), w: number[] = [];
  for (let j = -r; j <= r; j++) w.push(Math.exp(-(j * j) / (2 * sigma * sigma)));
  for (let i = 0; i < n; i++) for (let c = 0; c < stride; c++) {
    let sum = 0, tw = 0;
    for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) [sum, tw] = [sum + src[j * stride + c] * w[j - i + r], tw + w[j - i + r]];
    v[i * stride + c] = sum / tw;
  }
}

const W = OVERLAY.width, H = OVERLAY.height, RATE = SIM.tickRate;
const DISPLAY = "'Sofia Sans Extra Condensed', 'Arial Narrow', sans-serif";
const BODY = "'Sofia Sans', system-ui, sans-serif";
const INK = '#14213d', MUTED = '#55607a';
const ease = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};
/** 0 → 1, overshooting a little. */
const pop = (t: number) => {
  const k = Math.min(1, Math.max(0, t)) - 1;
  return 1 + 2.7 * k * k * k + 1.7 * k * k;
};
const fmt = (t: number) => t.toFixed(2);

/** Title badges on the canvas, after titleTag.css: plate from left to right, lettering, edge. */
const PLATE: Record<string, [string[], string, string]> = {
  common: [['#e3e8f1', '#e3e8f1'], '#46526d', '#c9d0de'],
  rare: [['#3f9dff', '#1667d8'], '#ffffff', '#8cc0fa'],
  epic: [['#7a3fd0', '#46208a'], '#ffffff', '#b79cff'],
  snow_bunny: [['#ffe3ee', '#ffbdd6'], '#8a2a55', '#e79dba'],
  veteran: [['#1f7a5c', '#0c3d3a'], '#ffe9a8', '#d9b75a'],
  cartographer: [['#f8e6b8', '#e2bf7c'], '#5d3510', '#a8753a'],
  moon_landing: [['#1d2a66', '#3d4fa3'], '#fff3c4', '#aab8ff'],
  bullet: [['#ff6a1a', '#3a3f4d', '#171a24'], '#ffffff', '#ff9a4d'],
  flawless: [['#ffffff', '#c8f3ff', '#a5e4fb'], '#0c4a78', '#4fc0ea'],
  grinder: [['#5b6375', '#2b303d'], '#ffd95c', '#b39a4c'],
  unstoppable: [['#d4160c', '#ff7a00', '#ffb300', '#ff7a00', '#d4160c'], '#ffffff', '#ffe08a'],
  golden_touch: [['#f0a800', '#fff0a6', '#f5b90a', '#d88d00'], '#5a3200', '#a86a00'],
  champion: [['#0a2fa8', '#2a6bff', '#0a2fa8'], '#ffdf70', '#ffc21a'],
  dynasty: [['#16091f', '#5d1391', '#16091f'], '#ffd766', '#ffc21a'],
  party_crasher: [['#ff4f9a', '#ff8a2b'], '#ffffff', '#ffd9a8'],
  untouchable: [['#14213d', '#1f56c4'], '#ffd34d', '#7fb4ff'],
  gladiator: [['#c98a4a', '#7a3f17'], '#fff3dc', '#f0c48c'],
  knockout_king: [['#a30d1c', '#ec2f3c', '#a30d1c'], '#ffe07a', '#ffc21a'],
  grim_reaper: [['#0b0d12', '#23331a', '#0b0d12'], '#b4ff4a', '#7ddb1f'],
  collector: [['#e0307a', '#b24bf0', '#2f6df0', '#0f93a8', '#2a9a4a', '#c47400'], '#ffffff', '#ffffff'],
};

interface Placed { x: number; y: number; z: number; heading: number; steer: number; speed: number; flags: number }

export class Stage {
  readonly canvas = document.createElement('canvas');
  runs: OverlayRun[] = [];
  /** Moments of the video, in seconds: the winner crosses the line, the camera goes to them, the results come up, the end. */
  cut = { winnerAt: 0, endAt: 0, resultsAt: 0, length: 0 };
  profile: Profile | null = null; // the winner's, if it could be fetched
  /** Recap v2: the shots to film (null = the classic one-camera video). */
  edit: Edit | null = null;
  /** The script on screen, as a preview only (the user lets TikTok make the captions): off while the file is made. */
  captions = true;
  private editStarts: number[] = [];
  private readonly g: CanvasRenderingContext2D;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(OVERVIEW.fov, W / H, 1, 2500);
  private readonly sun: THREE.DirectionalLight;
  private readonly worldView: WorldView;
  private readonly snowfall: Snowfall | null;
  private readonly rain: Rain | null;
  private readonly sky: Sky;
  private readonly bolts: Bolt[] = []; // thunder days: as many as can be in the picture at once
  private readonly world: World;
  private readonly noGates: number[];
  private readonly spare: SkierView[] = []; // skiers from an earlier cast, to dress again
  private readonly spareGhosts: SkierView[] = []; // … and ghost skiers
  private readonly spareLite: SkierView[] = []; // … and the crowd's plain ones (OVERLAY.fullDetail)
  private trails: { ribbon: OverviewTrail; opacity: number; close: number; who: number }[] = []; // close: its opacity in the winner's close-up
  private skiers: { view: SkierView; run: OverlayRun; ghost: boolean; lite: boolean }[] = [];
  private fx: { fx: TrailFx; run: OverlayRun; last: number }[] = []; // trail effects, as in the game (OVERLAY.trailFx)
  private readonly spareFx: TrailFx[] = [];
  private marks: { group: THREE.Group; tick: number }[] = [];
  private focus = { x: new Float32Array(0), y: new Float32Array(0), z: new Float32Array(0), up: new Float32Array(0), yaw: new Float32Array(0) }; // up: the camera's height above it; yaw: its way round from straight downhill
  private zoom = 1;
  private dyn = new Float32Array(0); // the zoom with the race (× zoom), at each focus point
  private scale = 1; // of the skiers
  private close = 0; // 0 = the mountain view … 1 = close up on the winner
  private angle = 0; // which way round the winner that camera stands
  private last = 0;
  private readonly at: Placed = { x: 0, y: 0, z: 0, heading: 0, steer: 0, speed: 0, flags: 0 };
  private readonly v = new THREE.Vector3();
  private readonly from = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly nudge = [0, 0, 0]; // how far each name label is moved up or down to clear the others (eased)
  private readonly mountain: string;
  private readonly day: string; // 'Day 3 · Dec 17'
  private readonly dayNo: string; // 'Day 3'

  constructor(world: World) {
    this.world = world;
    const t = world.track;
    this.noGates = t.gates.map(() => 0);
    this.mountain = t.name ?? mountainName(t.date);
    const n = Math.round((Date.parse(`${t.date}T12:00:00Z`) - Date.parse(`${OVERLAY.dayOne}T12:00:00Z`)) / 86_400_000) + 1;
    this.dayNo = n >= 1 ? `Day ${n}` : shortDate(t.date);
    this.day = n >= 1 ? `Day ${n} · ${shortDate(t.date)}` : shortDate(t.date);
    this.canvas.width = W;
    this.canvas.height = H;
    this.g = this.canvas.getContext('2d', { alpha: false })!;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(W, H, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // The day's weather, as in the game (main.ts), with the fog pushed back.
    const weather = weatherOf(t), wl = weatherLook(weather);
    this.scene.background = skyTexture(wl.sky);
    this.scene.fog = new THREE.Fog(new THREE.Color(wl.sky[2]), Math.max(wl.fogRange[0], OVERVIEW.fogNear), Math.max(wl.fogRange[1], OVERVIEW.fogFar));
    this.scene.add(new THREE.HemisphereLight(LOOK.hemiSky, LOOK.hemiGround, wl.hemiIntensity));
    this.sun = new THREE.DirectionalLight(wl.sun, wl.sunIntensity);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    Object.assign(this.sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110, near: 1, far: 500 });
    this.scene.add(this.sun, this.sun.target);
    this.snowfall = weather.snowfall === 'none' ? null : new Snowfall(this.scene, weather.snowfall, weather.night, false);
    this.rain = weather.rain ? new Rain(this.scene, weather.night, false, !!weather.wind) : null;
    if (t.lightning) for (let i = 0; i < OVERLAY.bolts; i++) this.bolts.push(new Bolt(this.scene));
    this.worldView = buildWorld(this.scene, world, { overlay: true });
    this.sky = new Sky(this.scene, weather, t.seed);
  }

  // --- The elimination race: its lines across the snow, and the puffs of whoever is out.
  private gone = new Map<OverlayRun, number>(); // when each is knocked out (race tick)
  private lines: { group: THREE.Group; tape: THREE.MeshBasicMaterial; wall: THREE.MeshBasicMaterial; tick: number }[] = [];
  private puffs: THREE.InstancedMesh | null = null;
  private setLines(lines: Line[]): void {
    for (const l of this.lines) {
      this.scene.remove(l.group);
      l.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    }
    this.gone.clear();
    for (const l of lines) for (const who of l.out) this.gone.set(this.runs[who], l.tick);
    this.lines = lines.map((l) => {
      const strip = (across: [number, number], up: [number, number]) => {
        const n = 40, v: number[] = [], index: number[] = [];
        for (let i = 0; i <= n; i++) for (const k of [0, 1]) {
          const e = (i / n) * 2 * l.half - l.half, x = l.x + l.dz * e + l.dx * across[k], z = l.z - l.dx * e + l.dz * across[k];
          v.push(x, this.world.height(x, z) + up[k], z);
        }
        for (let i = 0; i < n; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
        g.setIndex(index);
        return g;
      };
      const tape = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), wall = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: '#ff2f3d', transparent: true, depthWrite: false });
      const group = new THREE.Group();
      group.add(new THREE.Mesh(strip([-0.7, 0.7], [0.14, 0.14]), tape), new THREE.Mesh(strip([0, 0], [0.1, 3.4]), wall));
      this.scene.add(group);
      return { group, tape, wall, tick: l.tick };
    });
    if (lines.length && !this.puffs) {
      this.puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#e6eeff', emissiveIntensity: 0.6 }), 120 * 8);
      this.puffs.frustumCulled = false;
      this.scene.add(this.puffs);
    }
    if (this.puffs) this.puffs.visible = lines.length > 0;
  }
  private drawLines(tick: number): void {
    for (const l of this.lines) {
      const t = (tick - l.tick) / RATE;
      l.group.visible = Math.abs(t) < 4;
      l.tape.color.set(t < 0 ? '#ffc21a' : '#ff2f3d');
      l.wall.opacity = t < 0 ? 0 : 0.5 * Math.min(1, t / 0.06) * Math.max(0.35, 1 - t);
    }
    if (!this.puffs?.visible) return;
    const m = new THREE.Matrix4();
    let n = 0, k = 0;
    for (const [run, at] of this.gone) {
      k++;
      const t = (tick - at) / RATE / CLIP.racePuff;
      if (t <= 0 || t >= 1) continue;
      const p = this.place(run, at), grow = 1 - (1 - t) ** 3, size = Math.min(1, t / 0.15) * (1 - t) ** 0.7;
      for (let j = 0; j < 8 && n < 960; j++) {
        const a = j * 2.4 + k, out = (0.35 + (j % 3) * 0.35) * grow * 1.5, r = (0.32 + ((j * 7 + k) % 5) * 0.07) * size;
        m.makeScale(r, r, r).setPosition(p.x + Math.cos(a) * out, p.y + 0.5 + (j % 4) * 0.4 * (0.6 + grow), p.z + Math.sin(a) * out);
        this.puffs.setMatrixAt(n++, m);
      }
    }
    this.puffs.count = n;
    this.puffs.instanceMatrix.needsUpdate = true;
  }

  /** Use an edit (Recap v2), or null for the classic video. Call again after changing its shots. */
  setEdit(e: Edit | null): void {
    this.edit = e;
    this.editStarts = e ? startsOf(e) : [];
    this.setLines(e?.lines ?? []);
  }
  /** The video's length in seconds. */
  get length(): number {
    return this.edit ? this.edit.length : this.cut.length;
  }
  /** Where the live race hands over to the winner's close-up, in race ticks. */
  get endTick(): number {
    return Math.round((this.cut.endAt - OVERLAY.intro) * RATE);
  }
  /** Mountain name and day number, for the director's script. */
  get info(): { mountain: string; dayNo: string } {
    return { mountain: this.mountain, dayNo: this.dayNo };
  }

  /** Set the cast (fastest first) and build their trails. */
  async setRuns(runs: OverlayRun[]): Promise<void> {
    for (const t of this.trails) t.ribbon.dispose();
    for (const m of this.marks) this.scene.remove(m.group);
    for (const s of this.skiers) (s.ghost ? this.spareGhosts : s.lite ? this.spareLite : this.spare).push(s.view);
    this.trails = [];
    this.marks = [];
    this.skiers = [];
    this.runs = runs;
    this.zoom = forCrowd(OVERLAY.zoom, runs.length) * OVERVIEW.portraitPull;
    this.scale = forCrowd(OVERLAY.skierScale, runs.length);
    // Everyone is a skier: the fastest solid, the rest (a big day) see-through ghosts in their own outfit.
    const height = (x: number, z: number) => this.world.height(x, z);
    runs.forEach((r, i) => {
      const ghost = i >= OVERLAY.models, lite = !ghost && i >= OVERLAY.fullDetail;
      const view = (ghost ? this.spareGhosts : lite ? this.spareLite : this.spare).pop() ?? new SkierView(this.scene, ghost ? { ghost, height } : { lite, height });
      view.wear(r.loadout);
      if (ghost) {
        view.setTint(OVERLAY.ghostTint);
        view.setOpacity(OVERLAY.ghostOpacity);
      }
      this.skiers.push({ view, run: r, ghost, lite });
    });
    for (const v of [...this.spare, ...this.spareGhosts, ...this.spareLite]) v.update(0, -9999, 0, -9999, 0, 0, 0, false, false, true, null, true); // out of sight, shadow too
    // Trail effects for the fastest few who wear one (the effect trails are what people show off).
    for (const f of this.fx) {
      f.fx.setTrail({ item: 'tint', colour: 0 }); // none
      this.spareFx.push(f.fx);
    }
    this.fx = runs.filter((r) => trailEffect(r.loadout.trail)).slice(0, OVERLAY.trailFx).map((run) => {
      const fx = this.spareFx.pop() ?? new TrailFx(this.scene, this.world);
      fx.setTrail(run.loadout.trail);
      fx.clear();
      return { fx, run, last: -1 };
    });
    if (!runs.length) {
      this.cut = { winnerAt: 0, endAt: 0, resultsAt: 0, length: 0 };
      return;
    }

    // Slowest first, so the faster lines lie on top, and the winner's on top of everything.
    const gold = new THREE.Color(OVERLAY.glowColour);
    const away = Math.hypot(OVERVIEW.height, OVERVIEW.front) * this.zoom; // camera to leader
    const metres = (px: number) => (px / H) * 2 * away * Math.tan(THREE.MathUtils.degToRad(OVERVIEW.fov / 2));
    const thin = metres(forCrowd(OVERLAY.trailPx, runs.length)), solid = forCrowd(OVERLAY.trailOpacity, runs.length);
    const bold = metres(forCrowd(OVERLAY.winnerPx, runs.length));
    const trail = (r: OverlayRun, width: number, opacity: number, order: number, paint = r.paint, close = 0) => {
      const t = new OverviewTrail(this.scene, this.world, { width, opacity, order });
      t.build(r.frames, paint);
      this.trails.push({ ribbon: t, opacity, close, who: runs.indexOf(r) });
    };
    for (let i = runs.length - 1; i > 0; i--) trail(runs[i], thin, solid, 2 + (runs.length - i) / runs.length);
    OVERLAY.glow.forEach(([w, o], i) => trail(runs[0], bold * w, o, 4 + i, (_d, out) => void gold.toArray(out)));
    trail(runs[0], bold, 1, 8);
    trail(runs[0], OVERLAY.closeTrail, 0, 9, runs[0].paint, 0.9);

    for (const r of runs) {
      for (const m of r.mishaps) {
        const group = crossedSkis(new THREE.Color().setRGB(...r.colour, THREE.SRGBColorSpace));
        const z = m.z + OVERLAY.crashSize * 0.6; // on the camera's side of the tree
        group.position.set(m.x, this.world.height(m.x, z), z);
        group.rotation.y = (((m.tick * 37) % 60) - 30) * (Math.PI / 180);
        this.scene.add(group);
        this.marks.push({ group, tick: m.tick });
      }
    }

    const win = runs[0].finishTick / RATE;
    const third = runs[Math.min(2, runs.length - 1)].finishTick / RATE;
    const winnerAt = OVERLAY.intro + win;
    const endAt = winnerAt + Math.min(OVERLAY.after, Math.max(OVERLAY.afterMin, third - win + 0.8));
    const resultsAt = endAt + OVERLAY.winnerCard;
    this.cut = { winnerAt, endAt, resultsAt, length: resultsAt + OVERLAY.endCard };
    this.planCamera();
    this.angle = this.clearAngle();
    await Promise.all(this.skiers.map((s) => s.view.dressed()));
  }

  /** The point the camera follows at every moment: whoever is furthest down the course, smoothed
   * both ways in time (so it never lags). Once the winner is home, it stays with them. */
  private planCamera(): void {
    const n = Math.ceil(((this.cut.length + 1) * RATE) / PROGRESS_EVERY);
    const raw = { x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n) };
    const leads: OverlayRun[] = []; // who leads at each point
    for (let i = 0; i < n; i++) {
      let lead = this.runs[0], best = -1;
      if (i * PROGRESS_EVERY < lead.finishTick) {
        for (const r of this.runs) {
          const p = r.progress[Math.min(i, r.progress.length - 1)];
          if (p > best) [best, lead] = [p, r];
        }
      }
      leads.push(lead);
      const t = Math.min(i * PROGRESS_EVERY, lead.frames.length - 1);
      raw.x[i] = lead.frames.x[t];
      raw.z[i] = lead.frames.z[t];
      raw.y[i] = this.world.height(raw.x[i], raw.z[i]);
    }
    const sigma = (OVERLAY.camSmooth * RATE) / PROGRESS_EVERY, reach = Math.ceil(sigma * 3);
    const smooth = (a: Float32Array) => a.map((_, i) => {
      let sum = 0, w = 0;
      for (let k = -reach; k <= reach; k++) {
        const g = Math.exp(-(k * k) / (2 * sigma * sigma));
        sum += a[Math.min(n - 1, Math.max(0, i + k))] * g;
        w += g;
      }
      return sum / w;
    });
    const x = smooth(raw.x), y = smooth(raw.y), z = smooth(raw.z);
    // The zoom with the race, section by section: the leader's speed and turning (fast and straight = out,
    // bends and slow parts = in), kept wide enough for the top 3; in a little for jumps and the finish.
    const top = this.runs.slice(0, 3), win = this.runs[0];
    const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
    const dyn = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const t = i * PROGRESS_EVERY, f = leads[i].frames, j = Math.min(t, f.length - 1);
      const h0 = f.heading[Math.max(0, j - RATE / 2)], h1 = f.heading[Math.min(f.length - 1, j + RATE / 2)];
      let turn = Math.abs(h1 - h0); // over a second
      if (turn > Math.PI) turn = 2 * Math.PI - turn;
      const fast = clamp01((f.speed[j] - OVERLAY.zoomSlow) / (OVERLAY.zoomFast - OVERLAY.zoomSlow));
      const bend = clamp01(THREE.MathUtils.radToDeg(turn) / OVERLAY.zoomTurn);
      let spread = 0;
      for (const r of top) {
        const k = Math.min(t, r.frames.length - 1);
        spread = Math.max(spread, Math.hypot(r.frames.x[k] - raw.x[i], r.frames.z[k] - raw.z[i]));
      }
      const k = Math.max(fast * (1 - bend), clamp01((spread - OVERLAY.spreadNear) / (OVERLAY.spreadFar - OVERLAY.spreadNear)));
      let z = OVERLAY.zoomIn + (OVERLAY.zoomOut - OVERLAY.zoomIn) * k;
      if (t < f.length && f.flags[j] & FLAG.AIR) z *= OVERLAY.airZoom;
      const left = (win.finishTick - t) / RATE;
      if (left > 0 && left < OVERLAY.finishZoomTime) z *= OVERLAY.finishZoom;
      dyn[i] = z;
    }
    const zs = (OVERLAY.zoomSmooth * RATE) / PROGRESS_EVERY, zr = Math.ceil(zs * 3);
    this.dyn = dyn.map((_, i) => {
      let sum = 0, w = 0;
      for (let k = -zr; k <= zr; k++) {
        const g = Math.exp(-(k * k) / (2 * zs * zs));
        sum += dyn[Math.min(n - 1, Math.max(0, i + k))] * g;
        w += g;
      }
      return sum / w;
    });
    // Where the camera stands: downhill of the leader, turned up to yawMax either way to look past a
    // canyon wall or ridge instead of climbing over it (the way that needs the least height wins,
    // straight on preferred), and lower around jumps so the airtime shows. Never steeper than maxSteep.
    const ground = scenery(this.world);
    const rad = THREE.MathUtils.degToRad;
    const airNear = new Float32Array(n); // 1 = the leader is in the air within jumpWindow seconds
    const near = Math.ceil((OVERLAY.jumpWindow * RATE) / PROGRESS_EVERY);
    for (let i = 0; i < n; i++) {
      for (let k = Math.max(0, i - near); k <= Math.min(n - 1, i + near) && !airNear[i]; k++) {
        const f = leads[k].frames, t = Math.min(k * PROGRESS_EVERY, f.length - 1);
        if (k * PROGRESS_EVERY < leads[k].finishTick && f.flags[t] & FLAG.AIR) airNear[i] = 1;
      }
    }
    const low = smooth(airNear);
    /** Height the camera needs at point i, standing at `yaw` (radians round from straight downhill). */
    const needAt = (i: number, yaw: number): number => {
      const pull = this.pullAt(OVERLAY.intro + (i * PROGRESS_EVERY) / RATE), front = OVERVIEW.front * pull;
      const sx = Math.sin(yaw), sz = Math.cos(yaw);
      const base = OVERVIEW.height * pull * (1 - (1 - OVERLAY.jumpLow) * low[i]);
      let up = Math.max(base, ground.height(x[i] + sx * front, z[i] + sz * front) + OVERVIEW.clearance - y[i]);
      for (let d = 10; d < front; d += 5) up = Math.max(up, (ground.height(x[i] + sx * d, z[i] + sz * d) + OVERLAY.sightGap - y[i]) / (d / front));
      return up;
    };
    const ways: number[] = [];
    for (let a = -OVERLAY.yawMax; a <= OVERLAY.yawMax + 1e-6; a += OVERLAY.yawMax / 5) ways.push(rad(a));
    const yawRaw = x.map((_, i) => {
      let best = 0, cost = Infinity;
      for (const a of ways) {
        const c = needAt(i, a) * (1 + OVERLAY.yawCost * Math.abs(a));
        if (c < cost - 1e-6) [best, cost] = [a, c];
      }
      return best;
    });
    const ys = (OVERLAY.yawSmooth * RATE) / PROGRESS_EVERY, yr = Math.ceil(ys * 3);
    const yaw = yawRaw.map((_, i) => {
      let sum = 0, w = 0;
      for (let k = -yr; k <= yr; k++) {
        const g = Math.exp(-(k * k) / (2 * ys * ys));
        sum += yawRaw[Math.min(n - 1, Math.max(0, i + k))] * g;
        w += g;
      }
      return sum / w;
    });
    // It starts rising well before a ridge is in the way, so the highest need nearby counts, smoothed.
    const need = x.map((_, i) => Math.min(needAt(i, yaw[i]), OVERVIEW.front * this.pullAt(OVERLAY.intro + (i * PROGRESS_EVERY) / RATE) * OVERLAY.maxSteep));
    const peak = need.map((_, i) => {
      let m = 0;
      for (let k = Math.max(0, i - reach); k <= Math.min(n - 1, i + reach); k++) m = Math.max(m, need[k]);
      return m;
    });
    this.focus = { x, y, z, up: smooth(peak), yaw };
  }

  /** Where the winner ends up, standing after the finish. */
  private rest(): Placed {
    return this.place(this.runs[0], (this.cut.endAt + OVERLAY.swoop - OVERLAY.intro) * RATE);
  }

  /** The way round the winner for the close-up: in front of them, looking back up the hill, on the
   * side they face, with no tree or rock in between (as on the game's finish screen). */
  private clearAngle(): number {
    const { finish } = this.world.track, p = this.rest(), front = Math.atan2(finish.dx, finish.dz);
    const side = Math.sin(p.heading - front) >= 0 ? 1 : -1;
    const clear = (a: number) => {
      for (let d = 1.5; d < 14; d += 1) {
        const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
        let hit = false;
        this.world.forNearbyObstacles(x, z, (o) => (hit ||= Math.hypot(o.x - x, o.z - z) < o.r + 1.8));
        if (hit) return false;
      }
      return true;
    };
    const ways = FINISH_STOP.camAngles.map((a) => front + side * a);
    return ways.find(clear) ?? ways[0];
  }

  /** How far back the camera is at a moment of the video: it pulls away under the results. */
  private pullAt(time: number): number {
    const d = this.dyn, i = Math.max(0, ((time - OVERLAY.intro) * RATE) / PROGRESS_EVERY);
    const a = Math.min(d.length - 1, Math.floor(i)), b = Math.min(d.length - 1, a + 1);
    const near = this.zoom * (d.length ? d[a] + (d[b] - d[a]) * (i - Math.floor(i)) : 1);
    const far = Math.max(near, Math.min(this.zoom * OVERLAY.endPull, OVERLAY.endMax * OVERVIEW.portraitPull));
    return near + (far - near) * ease((time - this.cut.resultsAt) / OVERLAY.endCard);
  }

  private aim(time: number): void {
    const { x, y, z, up, yaw } = this.focus;
    const i = Math.max(0, (time - OVERLAY.intro) * RATE) / PROGRESS_EVERY;
    const a = Math.min(x.length - 1, Math.floor(i)), b = Math.min(x.length - 1, a + 1), k = i - Math.floor(i);
    const fx = x[a] + (x[b] - x[a]) * k, fy = y[a] + (y[b] - y[a]) * k, fz = z[a] + (z[b] - z[a]) * k;
    const pull = this.pullAt(time);
    const turn = yaw[a] + (yaw[b] - yaw[a]) * k, sx = Math.sin(turn), sz = Math.cos(turn);
    const cy = fy + up[a] + (up[b] - up[a]) * k;
    const from = this.from.set(fx + sx * OVERVIEW.front * pull, cy, fz + sz * OVERVIEW.front * pull);
    const look = this.look.set(fx - sx * OVERLAY.lookUp * pull, fy, fz - sz * OVERLAY.lookUp * pull);
    // The close-up on the winner, and back out again.
    this.close = ease((time - this.cut.endAt) / OVERLAY.swoop) * (1 - ease((time - this.cut.resultsAt) / OVERLAY.swoop));
    if (this.close > 0) {
      const p = this.place(this.runs[0], (time - OVERLAY.intro) * RATE), fov = COSMETICS.previewFov;
      const d = COSMETICS.previewSkierHeight / (2 * Math.tan(THREE.MathUtils.degToRad(fov / 2)) * OVERLAY.winnerFill);
      const a = this.angle + (time - this.cut.endAt - OVERLAY.winnerCard / 2) * 0.05; // a slow drift round them
      const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
      from.lerp(this.v.set(x, Math.max(p.y + 1.1, this.world.height(x, z) + 1.3), z), this.close);
      look.lerp(this.v.set(p.x, p.y + COSMETICS.previewLookHeight - 0.32, p.z), this.close);
    }
    const fov = OVERVIEW.fov + (COSMETICS.previewFov - OVERVIEW.fov) * this.close;
    if (fov !== this.camera.fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.copy(from);
    this.camera.lookAt(look);
    this.camera.updateMatrixWorld();
    this.sun.position.set(fx + LOOK.sunDir[0] * 200, fy + LOOK.sunDir[1] * 200, fz + LOOK.sunDir[2] * 200);
    this.sun.target.position.set(fx, fy, fz);
  }

  /** Where a run is at a tick (fractions blend the two ticks around it). */
  private place(r: OverlayRun, tick: number): Placed {
    const f = r.frames, p = this.at;
    const i = Math.min(f.length - 1, Math.max(0, Math.floor(tick))), j = Math.min(f.length - 1, i + 1);
    const jump = Math.hypot(f.x[j] - f.x[i], f.z[j] - f.z[i]) > OVERVIEW.breakDistance; // a respawn
    const k = jump ? 0 : tick - Math.floor(tick);
    const mix = (a: Float32Array) => a[i] + (a[j] - a[i]) * k;
    let dh = f.heading[j] - f.heading[i];
    if (dh > Math.PI) dh -= 2 * Math.PI;
    if (dh < -Math.PI) dh += 2 * Math.PI;
    p.x = mix(f.x);
    p.y = mix(f.y);
    p.z = mix(f.z);
    p.heading = f.heading[i] + dh * k;
    p.steer = mix(f.steer);
    p.speed = mix(f.speed);
    p.flags = f.flags[i];
    return p;
  }

  /** The crash to draw at a tick (crashOf in skierView.ts, from the recorded run). */
  private crashAt(r: OverlayRun, tick: number, flags: number): Crash | null {
    if (flags & FLAG.FALLING) return null;
    let m: Mishap | null = null;
    for (const x of r.mishaps) if (!x.fall && x.tick <= tick) m = x;
    if (!m) return null;
    const t = (tick - m.tick) / RATE, upT = (t - CRASH.tumbleTime) / CRASH_LOOK.upTime;
    return upT >= 1 ? null : { t, up: !(flags & FLAG.DOWN), upT: Math.max(0, upT), heading: m.heading, dx: m.dx, dz: m.dz };
  }

  /** Draw a moment of the video. step: seconds since the frame before (left out: by the clock). */
  draw(time: number, step?: number): void {
    videoStep(step ?? null);
    const now = performance.now();
    const dt = step ?? Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.edit && this.runs.length) return this.drawEdit(time, dt);
    this.tagCheck = false;
    const tick = Math.max(0, (time - OVERLAY.intro) * RATE);
    if (this.runs.length) this.aim(time);
    this.film(tick, dt, this.scale + (1 - this.scale) * this.close);
    if (this.runs.length) this.words(time, tick, dt);
    if (this.runs.length) this.brand(time);
  }

  /** schussle.com on every frame (marketing: the name should always be on screen). Just above the
   * captions; above the winner's card while that's up. t: time on the classic video's timeline. */
  private brand(t: number): void {
    const g = this.g, size = OVERLAY.brandSize;
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    if (OVERLAY.brandStyle === 'header') { // white lettering like the rest of the header, above it
      this.note('schussle.com', W / 2, OVERLAY.brandTop, size);
    } else { // a white card like the captions', low down
      const y = t >= this.cut.endAt && t < this.cut.resultsAt ? OVERLAY.brandHigh : OVERLAY.brandY;
      g.font = `800 ${size}px ${BODY}`;
      const w = g.measureText('schussle.com').width + size * 1.4, h = size * 1.75;
      this.card(W / 2 - w / 2, y - h / 2, w, h, h / 2, 18);
      g.fillStyle = INK;
      g.fillText('schussle.com', W / 2, y + size * 0.36);
    }
    g.restore();
  }

  /** The mountain and everyone on it at a tick, through the camera as it's set; `size`: the skiers' scale. */
  private film(tick: number, dt: number, size: number): void {
    for (const t of this.trails) {
      t.ribbon.showTo(Math.min(tick, this.gone.get(this.runs[t.who]) ?? Infinity) + 1);
      const o = t.opacity + (t.close - t.opacity) * this.close;
      // A story's shot: the trails behind who it's about stand out, and nobody's glow gives the winner away.
      const s = this.telling;
      t.ribbon.fade(!s ? o : (t.who === s.who || s.also?.includes(t.who)) && t.opacity > 0.5 ? 0.95 : t.opacity > 0.5 ? o * (s.who >= 0 ? RECAP.storyTrail : RECAP.storyTrailField) : 0);
    }
    // Close up the winner is life-size, and alone: the others stop in the same spot.
    const alone = this.close > 0.4;
    // A story's close shot: nobody between the camera and who it's about (everyone skis the same line,
    // so the camera would be inside the crowd). Everyone else near them stays (see stays).
    const s = this.telling, stays = s && s.who >= 0 && s.cam === 'chase' ? this.stays(s) : null, local = s ? (tick - s.from) / (s.rate * RATE) : 0;
    for (const { view, run } of this.skiers) {
      const p = this.place(run, tick);
      view.update(p.x, p.y, p.z, this.world.height(p.x, p.z), p.heading, p.steer, p.speed,
        !!(p.flags & FLAG.TUCK), !!(p.flags & FLAG.CARVE), !!(p.flags & FLAG.AIR), this.crashAt(run, tick, p.flags), false);
      const stay = stays?.get(run), room = stay ? Math.min(1, Math.max(0, ...stay.map(([a, b]) => Math.min(local - a, b - local) / RECAP.storyPop))) : 1;
      view.root.scale.setScalar(size * Math.max(room, 0.01));
      if ((alone && run !== this.runs[0]) || !room || tick >= (this.gone.get(run) ?? Infinity)) view.update(0, -9999, 0, -9999, 0, 0, 0, false, false, true, null, true);
    }
    for (const f of this.fx) {
      const step = tick - f.last;
      const out = tick >= (this.gone.get(f.run) ?? Infinity);
      if (out || step < 0 || step > 12 || (alone && f.run !== this.runs[0])) f.fx.clear(); // a cut back in time (a replay) or ahead: start the effect afresh
      if (!out && !(alone && f.run !== this.runs[0])) {
        const p = this.place(f.run, tick);
        const laying = !(p.flags & (FLAG.AIR | FLAG.FALLING)) && !this.crashAt(f.run, tick, p.flags) && p.speed > 1;
        f.fx.update(step > 0 && step <= 12 ? step / RATE : 0, { x: p.x, z: p.z, heading: p.heading, laying }, this.camera);
      }
      f.last = tick;
    }
    for (const m of this.marks) {
      const t = (tick - m.tick) / RATE;
      m.group.visible = t > 0.3 && !this.edit; // the crash crosses: the classic video only (user, 2026-12-19: not in the recap)
      m.group.scale.setScalar(Math.max(0.01, pop((t - 0.3) / 0.35)) * (size / (this.scale + (1 - this.scale) * this.close))); // close up: life-size
    }
    this.worldView.updateGates(this.noGates, -1, false, (tick / RATE) * 1000);
    if (this.lines.length || this.puffs) this.drawLines(tick);
    this.sky.update(this.camera, (tick / RATE) * 1000);
    this.snowfall?.update(this.camera, dt);
    this.rain?.update(this.camera, dt);
    if (this.bolts.length) this.strikes(tick, size, alone);
    this.worldView.updateHazards((tick / RATE) * 1000);
    this.renderer.render(this.scene, this.camera);
    this.g.drawImage(this.renderer.domElement, 0, 0);
  }

  /** Everyone struck by lightning just before this tick. */
  private strikes(tick: number, size: number, alone: boolean): void {
    let k = 0;
    for (const { run } of this.skiers) {
      if ((alone && run !== this.runs[0]) || tick >= (this.gone.get(run) ?? Infinity)) continue;
      for (const m of run.mishaps) {
        const since = (tick - m.tick) / RATE;
        if (!m.zap || since < 0 || since >= STORM_LOOK.lightning.boltTime || k >= this.bolts.length) continue;
        this.bolts[k].place(m.x, this.world.height(m.x, m.z), m.z, m.tick, size);
        this.bolts[k++].show(since);
      }
    }
    for (; k < this.bolts.length; k++) this.bolts[k].show(-1);
  }

  // --- Recap v2: one shot of the edit at a time.
  private drawEdit(time: number, dt: number): void {
    const shots = this.edit!.shots, starts = this.editStarts;
    let i = starts.length - 1;
    while (i > 0 && starts[i] > time) i--;
    const s = shots[i], local = Math.max(0, time - starts[i]);
    if (s.kind === 'ending') { // the classic video's winner close-up and results, from where the race ends
      const t = this.cut.endAt + OVERLAY.swoop + local, tick = (t - OVERLAY.intro) * RATE; // already close in: the slide to a stop just showed them
      this.tagCheck = false;
      this.aim(t);
      this.film(tick, dt, this.scale + (1 - this.scale) * this.close);
      this.words(t, tick, dt);
      this.brand(t);
      this.script(time);
      return;
    }
    const tick = Math.max(0, s.from + local * s.rate * RATE), clip = this.edit!.style === 'clip', story = clip || this.edit!.style === 'story';
    this.telling = story ? s : null;
    this.close = 0;
    const size = this.shoot(s, tick, local);
    this.tagCheck = size !== this.scale;
    this.film(tick, dt, size);
    this.telling = null;
    if (clip) return this.clipWords(s, local, tick);
    if (story && s.kind !== 'hook') return this.storyWords(s, i, local, tick);
    this.shotWords(s, i, local, tick, dt);
    this.brand(0);
    if (story) this.saying(s, local);
    else this.script(time);
  }

  /** Where a run is (x, y, z) at a tick, and which way it's moving over the `over` ticks before. */
  private track(r: OverlayRun, tick: number, over: number): { x: number; y: number; z: number; dx: number; dz: number; heading: number } {
    const p = this.place(r, tick), x = p.x, y = p.y, z = p.z, heading = p.heading;
    const q = this.place(r, Math.max(0, tick - over));
    let dx = x - q.x, dz = z - q.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.5) [dx, dz] = [Math.sin(heading), Math.cos(heading)]; // standing or tumbling: the way they face
    else [dx, dz] = [dx / d, dz / d];
    return { x, y, z, dx, dz, heading };
  }

  /** Point the camera for a shot, from its planned (smoothed) path; returns the skiers' scale. */
  private shoot(s: Shot, tick: number, local: number): number {
    if (s.rig) {
      const [fx, fy, fz] = s.rig.from, [lx, ly, lz] = s.rig.look, k = s.rig.push * Math.min(1, local / s.length);
      this.look.set(lx, ly, lz);
      this.from.set(fx, fy, fz).lerp(this.look, k);
      this.from.y = Math.max(this.from.y, this.world.height(this.from.x, this.from.z) + 1.2);
      this.put(s.rig.fov);
      return 1;
    }
    const p = s.cam === 'overview' ? null : this.plan(s);
    if (!p || p.cam === 'overview') {
      this.aim(OVERLAY.intro + tick / RATE);
      return this.scale;
    }
    const n = p.fov.length, f = Math.min(n - 1, Math.max(0, local * PLAN_HZ)), a = Math.floor(f), b = Math.min(n - 1, a + 1), k = f - a;
    const at = (v: Float64Array, i: number) => v[a * 3 + i] + (v[b * 3 + i] - v[a * 3 + i]) * k;
    this.from.set(at(p.from, 0), at(p.from, 1), at(p.from, 2));
    this.look.set(at(p.look, 0), at(p.look, 1), at(p.look, 2));
    this.put(p.fov[a] + (p.fov[b] - p.fov[a]) * k);
    return p.size;
  }

  private plans = new WeakMap<Shot, Plan>();
  /** A shot's camera, worked out over the whole shot before it plays and smoothed (no jolts), then
   * checked: if it still turns or zooms too fast, loses its skiers or shows them tiny, another camera
   * takes the shot (see judge). */
  private plan(s: Shot): Plan {
    const key = JSON.stringify([s.cam, s.who, s.from, s.length, s.rate, s.spot, s.span, s.also]), old = this.plans.get(s);
    if (old && old.key === key) return old;
    const tries: Cam[] = [s.cam, ...((s.who >= 0 ? [...(s.spot ? ['wide'] : []), 'side', 'chase'] : ['wide', 'front']) as Cam[])] // a skier at a spot (a crash): high over the same spot before a moving camera.filter((c, i, l) => l.indexOf(c) === i);
    let out: Plan | null = null, why = '';
    for (const cam of tries) {
      const p = this.path(s, cam), bad = this.judge(s, p);
      if (!bad) {
        out = p;
        break;
      }
      why ||= bad;
    }
    out ??= { key, cam: 'overview', why, from: new Float64Array(0), look: new Float64Array(0), fov: new Float64Array(0), size: this.scale };
    out.key = key;
    out.why = out.cam === s.cam ? '' : why;
    if (out.why && import.meta.env.DEV) console.info(`[recap] ${s.what}: ${s.cam} camera ${why}, using ${out.cam}`);
    this.plans.set(s, out);
    return out;
  }
  private stayed = new WeakMap<Plan, Map<OverlayRun, [number, number][]>>();
  /** When each skier is in a story's close shot (seconds into it): the stretches they don't cover
   * who it's about, short ones left out. Those who never cover them aren't listed. */
  private stays(s: Shot): Map<OverlayRun, [number, number][]> {
    const plan = this.plan(s), old = this.stayed.get(plan);
    if (old) return old;
    const out = new Map<OverlayRun, [number, number][]>(), star = this.runs[s.who], n = plan.fov.length;
    this.stayed.set(plan, out);
    if (plan.cam !== 'chase') return out;
    for (const run of this.runs) {
      if (run === star || s.also?.some((k) => this.runs[k] === run)) continue;
      const clears: [number, number][] = [];
      let from = -1, covered = false;
      for (let i = 0; i <= n; i++) {
        let clear = false;
        if (i < n) {
          const tick = Math.max(0, s.from + (i / PLAN_HZ) * s.rate * RATE), cx = plan.from[i * 3], cz = plan.from[i * 3 + 2];
          const p = this.place(star, tick), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz) || 1;
          const q = this.place(run, tick), ahead = ((q.x - cx) * dx + (q.z - cz) * dz) / d, off = Math.abs((q.x - cx) * dz - (q.z - cz) * dx) / d;
          clear = ahead > d * RECAP.storyFace && (ahead < d ? off : Math.hypot(ahead - d, off)) > RECAP.storyClear;
          covered ||= !clear;
        }
        if (clear && from < 0) from = i;
        if (!clear && from >= 0) {
          // From the first frame or to the last: no growing in or shrinking away there.
          if ((i - from) / PLAN_HZ >= RECAP.storyStay) clears.push([from ? from / PLAN_HZ : -9, i === n ? 1e9 : i / PLAN_HZ]);
          from = -1;
        }
      }
      if (covered) out.set(run, clears);
    }
    return out;
  }
  /** Which camera actually films a shot, and why it isn't the one asked for ('' if it is). */
  camFor(s: Shot): { cam: Cam; why: string } {
    if (s.kind === 'ending' || s.cam === 'overview' || s.rig) return { cam: s.cam, why: '' };
    const p = this.plan(s);
    return { cam: p.cam, why: p.why };
  }

  /** A camera's path through a shot: sampled PLAN_HZ times a second, then smoothed. */
  private path(s: Shot, cam: Cam): Plan {
    const t: Shot = { ...s, cam }, m = Math.max(2, Math.ceil(s.length * PLAN_HZ) + 1);
    const moving = cam === 'chase' || cam === 'drone';
    // A story's moving camera is worked out from before the shot to after it, so the smoothing has
    // something to average at both ends (it used to start on top of the skier, on the first frame).
    const pad = moving && this.edit?.style ? Math.ceil(RECAP.smoothZoom * PLAN_HZ * 3) : 0, n = m + 2 * pad;
    const from = new Float64Array(n * 3), dir = new Float64Array(n * 3), fov = new Float64Array(n);
    let size = 1;
    for (let i = 0; i < n; i++) {
      const local = (i - pad) / PLAN_HZ;
      size = this.raw(t, Math.max(0, s.from + local * s.rate * RATE), local);
      const d = this.look.clone().sub(this.from).normalize();
      [from[i * 3], from[i * 3 + 1], from[i * 3 + 2]] = [this.from.x, this.from.y, this.from.z];
      [dir[i * 3], dir[i * 3 + 1], dir[i * 3 + 2]] = [d.x, d.y, d.z];
      fov[i] = this.rawFov;
    }
    smooth(from, 3, (moving ? RECAP.smoothMove : 0) * PLAN_HZ);
    smooth(dir, 3, RECAP.smoothTurn * PLAN_HZ);
    smooth(fov, 1, RECAP.smoothZoom * PLAN_HZ);
    const look = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) {
      if (moving) from[i * 3 + 1] = Math.max(from[i * 3 + 1], this.world.height(from[i * 3], from[i * 3 + 2]) + 1.2);
      const l = Math.hypot(dir[i * 3], dir[i * 3 + 1], dir[i * 3 + 2]) || 1;
      for (let j = 0; j < 3; j++) look[i * 3 + j] = from[i * 3 + j] + (dir[i * 3 + j] / l) * 30;
    }
    return { key: '', cam, why: '', from: from.slice(pad * 3, (pad + m) * 3), look: look.slice(pad * 3, (pad + m) * 3), fov: fov.slice(pad, pad + m), size };
  }

  /** What's wrong with a planned camera ('' if nothing): turning or zooming too fast, the skiers out
   * of frame or behind the snow too much of the time, or too small to make out. */
  private judge(s: Shot, p: Plan): string {
    const n = p.fov.length, v = (a: Float64Array, i: number) => new THREE.Vector3(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]);
    let turn = 0, zoom = 0, move = 0;
    for (let i = 1; i < n; i++) {
      const a = v(p.look, i - 1).sub(v(p.from, i - 1)).normalize(), b = v(p.look, i).sub(v(p.from, i)).normalize();
      turn = Math.max(turn, Math.acos(Math.min(1, a.dot(b))) * (180 / Math.PI) * PLAN_HZ);
      zoom = Math.max(zoom, Math.abs(p.fov[i] - p.fov[i - 1]) * PLAN_HZ);
      move = Math.max(move, v(p.from, i).distanceTo(v(p.from, i - 1)) * PLAN_HZ);
    }
    const fixed = p.cam !== 'chase' && p.cam !== 'drone'; // these stand still: any movement is a jump from one place to another
    if (turn > RECAP.maxTurn || zoom > RECAP.maxZoom || (fixed && move > RECAP.maxMove)) return 'too shaky';
    const [x, z] = s.spot ?? [this.runs[0].frames.x[0], this.runs[0].frames.z[0]];
    let seen = 0, looks = 0, px = 0;
    for (let i = 0; i < n; i += 3) {
      const cam = v(p.from, i), dir = v(p.look, i).sub(cam).normalize(), tick = Math.max(0, s.from + (i / PLAN_HZ) * s.rate * RATE);
      const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(right, dir);
      const half = Math.tan((p.fov[i] * Math.PI) / 360) * 0.92;
      const subs = this.subjects(s, tick, x, z).slice(0, s.who >= 0 ? 1 : undefined); // a skier's shot: them; the field's: anyone
      looks++;
      for (const q of subs) {
        const w = new THREE.Vector3(q.x, q.y, q.z).sub(cam), d = w.dot(dir);
        if (d < 2 || Math.abs(w.dot(up) / d) > half || Math.abs(w.dot(right) / d) > half * (W / H) || !this.clearLine(cam, q)) continue;
        seen++;
        px = Math.max(px, (1.8 * p.size * H) / (2 * half * d));
        break;
      }
    }
    if (seen < looks * RECAP.minSeen) return 'loses them';
    if (px < RECAP.minPx) return 'shows them too small';
    return '';
  }
  /** Whether the snow, and every tree and rock, is out of the way between a camera and a point. */
  private clearLine(c: THREE.Vector3, p: { x: number; y: number; z: number }): boolean {
    for (let i = 1; i < 12; i++) {
      const k = i / 12, qx = c.x + (p.x - c.x) * k, qz = c.z + (p.z - c.z) * k;
      if (c.y + (p.y - c.y) * k < this.world.height(qx, qz) + 0.3) return false;
    }
    return !this.propInWay(c, p);
  }
  /** Whether a tree or rock (as a solid column about its drawn size) stands between a camera and a
   * point. Not one right by the point: the tree a skier hits is what the shot is about. User,
   * 2026-12-19: a tree cut off the ditch shot; the camera checks only knew about the snow. */
  private propInWay(c: { x: number; y: number; z: number }, p: { x: number; y: number; z: number }): boolean {
    const len = Math.hypot(p.x - c.x, p.z - c.z), steps = Math.ceil(len / 1.5);
    let hit = false;
    for (let i = 0; i < steps && !hit; i++) {
      const k = i / steps, qx = c.x + (p.x - c.x) * k, qz = c.z + (p.z - c.z) * k, qy = c.y + (p.y - c.y) * k;
      if ((1 - k) * len < RECAP.propKeep) break;
      this.world.forNearbyObstacles(qx, qz, (o) => {
        if (hit) return;
        const wide = o.kind === 'tree' ? (o.h >= 20 ? o.r * 1.2 : Math.max(RECAP.canopy, o.r * 2.6)) : o.r * 1.05;
        const tall = o.kind === 'tree' ? o.h * 1.2 : o.h;
        if (Math.hypot(o.x - qx, o.z - qz) < wide + 0.4 && qy < this.world.height(o.x, o.z) + tall) hit = true;
      });
    }
    return hit;
  }
  private rawFov = 60;
  private tagCheck = false; // name tags only for skiers in sight (the recap's own cameras)

  /** Where a camera would point for a shot at a tick, before smoothing (sets from, look, rawFov). */
  private raw(s: Shot, tick: number, local: number): number {
    const r = this.runs[Math.max(0, Math.min(s.who, this.runs.length - 1))], ground = (x: number, z: number) => this.world.height(x, z);
    const from = this.from, look = this.look;
    let fov: number, size = 1;
    /** What a fixed camera turns toward: the skier it's about, or the middle of the field near its spot. */
    const subject = (x: number, z: number) => {
      if (s.who >= 0) return this.place(r, tick);
      let n = 0, sx = 0, sy = 0, sz = 0;
      for (const run of this.runs) {
        const p = this.place(run, tick);
        if (Math.hypot(p.x - x, p.z - z) > 70) continue;
        [n, sx, sy, sz] = [n + 1, sx + p.x, sy + p.y, sz + p.z];
      }
      return n ? { x: sx / n, y: sy / n, z: sz / n } : { x, y: ground(x, z), z };
    };
    if (s.cam === 'chase') {
      // The game's chase camera: farther back, higher and wider the faster they go.
      const p = this.track(r, tick, RECAP.chaseTurn * RATE), q = this.place(r, Math.max(0, tick - 6));
      const speed = (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) * RATE) / 6, k = Math.min(1, speed / CAMERA.speedForMax), near = this.edit?.style ? RECAP.storyNear : 1;
      const back = (CAMERA.distMin + (CAMERA.distMax - CAMERA.distMin) * k) * near, up = (CAMERA.heightMin + (CAMERA.heightMax - CAMERA.heightMin) * k) * near;
      from.set(p.x - p.dx * back, 0, p.z - p.dz * back);
      from.y = Math.max(p.y + up, ground(from.x, from.z) + 1.2);
      look.set(p.x + p.dx * CAMERA.lookAhead, p.y + CAMERA.lookHeight, p.z + p.dz * CAMERA.lookAhead);
      fov = Math.min(CAMERA.fovCap, (CAMERA.fovMin + (CAMERA.fovMax - CAMERA.fovMin) * k) * CAMERA.portraitFovMul);
    } else if (s.cam === 'side') {
      // A cameraman standing still well off to the side, panning to keep the skier in frame. Placed
      // beside the whole moment (a jump: take-off to landing), or beside the spot.
      let a: { x: number; y: number; z: number; heading: number }, b: typeof a;
      if (s.span) [a, b] = [{ ...this.place(r, s.span[0]) }, { ...this.place(r, s.span[1]) }]; // copies: place() reuses one object
      else {
        const [x, z, dx, dz] = s.spot ?? [r.frames.x[0], r.frames.z[0], 0, 1];
        a = { x: x - dx * 8, y: ground(x - dx * 8, z - dz * 8), z: z - dz * 8, heading: Math.atan2(dx, dz) };
        b = { x: x + dx * 8, y: ground(x + dx * 8, z + dz * 8), z: z + dz * 8, heading: a.heading };
      }
      const p = s.who >= 0 ? this.place(r, tick) : subject((a.x + b.x) / 2, (a.z + b.z) / 2);
      let dx = b.x - a.x, dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d < 1) [dx, dz] = [Math.sin(a.heading), Math.cos(a.heading)];
      else [dx, dz] = [dx / d, dz / d];
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, my = (a.y + b.y) / 2 + 1, away = RECAP.sideAway + d * RECAP.sideAwayPerM;
      // Either side, nearer or farther: wherever he can actually see them (see pick).
      const cands: [number, number, number][] = [];
      for (const side of [-1, 1]) for (const k of [1, 0.6]) {
        const cx = mx - dz * away * k * side, cz = mz + dx * away * k * side;
        cands.push([cx, cz, Math.max(ground(cx, cz) + 2, my + RECAP.sideLevel)]);
      }
      from.copy(this.pick(s, cands, mx, mz));
      look.set(p.x, p.y + 1, p.z);
      fov = this.frame(s, tick, mx, mz, RECAP.sideFov, look);
    } else if (s.cam === 'wide' || s.cam === 'low' || s.cam === 'front') {
      // Fixed cameras at a spot on the course. wide: high up beside it, the field pouring through;
      // low: down by the snow past it, looking back up as skiers come at the camera; front: higher
      // and farther down, face-on to everyone coming (the opening).
      const [x, z, dx, dz] = s.spot ?? [r.frames.x[0], r.frames.z[0], 0, 1], y = ground(x, z);
      // Several places it could stand (both sides, nearer and farther); it takes the one that sees most.
      const cands: [number, number, number][] = [];
      if (s.cam === 'wide') {
        for (const side of [-1, 1]) for (const k of [1, 0.7]) {
          const cx = x - dz * RECAP.wideAway * k * side - dx * RECAP.wideBack, cz = z + dx * RECAP.wideAway * k * side - dz * RECAP.wideBack;
          cands.push([cx, cz, Math.max(ground(cx, cz) + 4, y + RECAP.wideUp)]);
        }
        fov = RECAP.wideFov;
        size = RECAP.wideScale;
      } else if (s.cam === 'front') {
        for (const side of [0, -1, 1, -2, 2]) {
          const cx = x + dx * RECAP.frontAhead - dz * 12 * side, cz = z + dz * RECAP.frontAhead + dx * 12 * side;
          cands.push([cx, cz, Math.max(ground(cx, cz), y) + RECAP.frontUp]);
        }
        fov = RECAP.frontFov;
        size = RECAP.wideScale;
      } else {
        for (const side of [1, -1]) for (const k of [1, 1.7]) {
          const cx = x + dx * RECAP.lowAhead * k - dz * RECAP.lowAway * side, cz = z + dz * RECAP.lowAhead * k + dx * RECAP.lowAway * side;
          cands.push([cx, cz, ground(cx, cz) + RECAP.lowUp]);
        }
        fov = RECAP.lowFov;
      }
      from.copy(this.pick(s, cands, x, z));
      fov = this.frame(s, tick, x, z, fov, look);
    } else { // drone: high over the course, flying down the winner's line
      const w = this.runs[0], k = Math.min(1, local / Math.max(0.1, s.length));
      const p = this.track(w, Math.max(0, s.from + k * RECAP.droneReach * w.finishTick), RATE);
      from.set(p.x - p.dx * RECAP.droneBack, 0, p.z - p.dz * RECAP.droneBack);
      from.y = Math.max(p.y + RECAP.droneUp, ground(from.x, from.z) + 8);
      look.set(p.x + p.dx * 20, p.y, p.z + p.dz * 20);
      fov = RECAP.droneFov;
    }
    this.rawFov = fov;
    return size;
  }

  /** Put the camera at this.from, looking at this.look. */
  private put(fov: number): void {
    const { from, look } = this;
    if (fov !== this.camera.fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.position.copy(from);
    this.camera.lookAt(look);
    this.camera.updateMatrixWorld();
    this.sun.position.set(look.x + LOOK.sunDir[0] * 200, look.y + LOOK.sunDir[1] * 200, look.z + LOOK.sunDir[2] * 200);
    this.sun.target.position.copy(look);
  }

  /** The vertical field of view (degrees) a camera at `cam` looking along `dir` needs to hold all the points on a 9:16 screen. */
  private fitView(pts: THREE.Vector3[], cam: THREE.Vector3, dir: THREE.Vector3): number {
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(right, dir);
    let ax = 0, ay = 0;
    for (const p of pts) {
      const v = p.clone().sub(cam), d = v.dot(dir);
      if (d < 1) continue;
      ax = Math.max(ax, Math.atan(Math.abs(v.dot(right)) / d));
      ay = Math.max(ay, Math.atan(Math.abs(v.dot(up)) / d));
    }
    return Math.max(2 * ay, 2 * Math.atan(Math.tan(ax) / (W / H))) * (180 / Math.PI);
  }

  /** Who a fixed camera's shot is about at a tick: its skier, or everyone near its spot. */
  private subjects(s: Shot, tick: number, x: number, z: number): { x: number; y: number; z: number }[] {
    if (s.who >= 0) return [s.who, ...(s.also ?? [])].filter((k) => k < this.runs.length).map((k) => {
      const p = this.place(this.runs[k], tick);
      return { x: p.x, y: p.y + 1, z: p.z };
    });
    const out: { x: number; y: number; z: number }[] = [];
    for (const r of this.runs) {
      const p = this.place(r, tick);
      if (Math.hypot(p.x - x, p.z - z) <= RECAP.near) out.push({ x: p.x, y: p.y + 1, z: p.z });
    }
    return out;
  }

  private picked = new WeakMap<Shot, { key: string; at: THREE.Vector3 }>();
  /** Where a fixed camera stands: of the candidate spots (x, z, lowest height), the one that can see
   * the shot's skiers for the most of it, raised (up to pickRise) where the snow is in the way.
   * Worked out once per shot. */
  private pick(s: Shot, cands: [number, number, number][], x: number, z: number): THREE.Vector3 {
    const key = `${s.cam}|${s.who}|${s.from}|${s.length}|${x.toFixed(1)},${z.toFixed(1)}`, old = this.picked.get(s);
    if (old && old.key === key) return old.at;
    const ground = (a: number, b: number) => this.world.height(a, b), pts: { x: number; y: number; z: number }[] = [];
    const end = s.from + s.length * s.rate * RATE;
    for (let t = s.from; t <= end; t += 10) pts.push(...this.subjects(s, t, x, z));
    if (!pts.length) pts.push({ x, y: ground(x, z) + 1, z });
    const avgY = pts.reduce((t, p) => t + p.y, 0) / pts.length;
    const sees = (c: THREE.Vector3, p: { x: number; y: number; z: number }) => {
      for (let i = 1; i < 16; i++) {
        const k = i / 16, qx = c.x + (p.x - c.x) * k, qz = c.z + (p.z - c.z) * k;
        if (c.y + (p.y - c.y) * k < ground(qx, qz) + RECAP.pickClear * Math.min(1, (1 - k) * 4)) return false; // a margin over the snow, not grazing a crest
      }
      return !this.propInWay(c, p);
    };
    let best = new THREE.Vector3(cands[0][0], cands[0][2], cands[0][1]), score = -Infinity;
    for (const [cx, cz, cy] of cands) for (const rise of [0, RECAP.pickRise / 2, RECAP.pickRise]) {
      const c = new THREE.Vector3(cx, cy + rise, cz), seen = pts.filter((p) => sees(c, p)).length / pts.length;
      const below = Math.max(0, avgY - c.y); // looking up at them from under a crest reads badly
      const close = Math.max(0, RECAP.pickNear - Math.min(...pts.map((p) => Math.hypot(p.x - c.x, p.z - c.z)))); // skiers passing right under it: looking straight down
      const sc = seen * 100 - rise * 0.6 - below * 2 - close * 4;
      if (sc > score) [best, score] = [c, sc];
    }
    this.picked.set(s, { key, at: best });
    return best;
  }

  private framing = new WeakMap<Shot, { key: string; dir: THREE.Vector3; fov: number }>();
  /** Frame a fixed camera (already placed at this.from) on a tall screen: zoomed out enough that
   * everyone the shot is about stays in view for all of it, turning (partly) to follow them.
   * Sets `look` and returns the field of view (vertical, degrees). */
  private frame(s: Shot, tick: number, x: number, z: number, minFov: number, look: THREE.Vector3): number {
    const cam = this.from;
    if (s.who >= 0) { // about one skier (or a few): turn to keep them centred, zoomed just enough to hold them all
      const pts: THREE.Vector3[] = [];
      for (let t = tick - 12; t <= tick + 12; t += 6) for (const p of this.subjects(s, Math.max(0, t), x, z)) pts.push(new THREE.Vector3(p.x, p.y, p.z));
      const dir = new THREE.Vector3();
      for (const p of pts) dir.add(p.clone().sub(cam).normalize());
      dir.normalize();
      look.copy(cam).addScaledVector(dir, 30);
      return Math.min(RECAP.fovMax, Math.max(minFov * RECAP.trackZoom, this.fitView(pts, cam, dir) * RECAP.frameMargin + 4));
    }
    const key = `${s.cam}|${s.who}|${s.from}|${s.length}|${cam.x.toFixed(1)},${cam.z.toFixed(1)}`;
    let f = this.framing.get(s);
    if (!f || f.key !== key) {
      // Every point the shot will need to show, from its first tick to its last.
      const pts: THREE.Vector3[] = [], end = s.from + s.length * s.rate * RATE;
      for (let t = s.from; t <= end; t += 6) for (const p of this.subjects(s, t, x, z)) pts.push(new THREE.Vector3(p.x, p.y, p.z));
      if (!pts.length) pts.push(new THREE.Vector3(x, this.world.height(x, z) + 1, z));
      const dir = new THREE.Vector3();
      for (const p of pts) dir.add(p.clone().sub(cam).normalize());
      dir.normalize();
      f = { key, dir, fov: Math.min(RECAP.fovMax, Math.max(minFov, this.fitView(pts, cam, dir) * RECAP.frameMargin + 6)) };
      this.framing.set(s, f);
    }
    // Turn partly toward where they are now; the zoom above leaves room for it.
    // Weighted by how near the spot they are, so nobody pops in or out of the sum.
    const d = f.dir.clone(), c = new THREE.Vector3();
    let wt = 0;
    for (const r of this.runs) {
      const p = this.place(r, tick), w = Math.max(0, 1 - Math.hypot(p.x - x, p.z - z) / RECAP.near) ** 2;
      if (w > 0) [wt, c.x, c.y, c.z] = [wt + w, c.x + p.x * w, c.y + (p.y + 1) * w, c.z + p.z * w];
    }
    if (wt > 0.05) d.lerp(c.divideScalar(wt).sub(cam).normalize(), RECAP.follow * Math.min(1, wt)).normalize();
    look.copy(cam).addScaledVector(d, 30);
    return f.fov;
  }



  /** The words over a shot of the edit: the hook, the clock, REPLAY, captions and the script. */
  private shotWords(s: Shot, i: number, local: number, tick: number, dt: number): void {
    const g = this.g;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    const first = this.edit!.shots.findIndex((x) => x.kind === 'live') === i;
    // The opening is the title (user, 2026-12-18: always the very first thing); the hook's big words
    // come on the next shot, where the voice says them.
    const hookWords = first ? 1 - ease((local - RECAP.titleTime + 0.4) / 0.4) : 0;
    this.fade(640, 0.5);
    if (s.kind === 'hook') {
      const k = pop(local / 0.35);
      this.eyebrow(`${shortDate(this.world.track.date)} · ${this.runs.length} ${this.runs.length === 1 ? 'Schussler' : 'Schusslers'}`, W / 2, 230, 38);
      g.save();
      g.translate(W / 2, 400);
      g.scale(0.85 + 0.15 * k, 0.85 + 0.15 * k);
      this.title(this.mountain, 0, 0, this.fit(this.mountain, 220, W - 140));
      g.restore();
      if (this.dayNo.startsWith('Day')) {
        g.font = `900 italic 120px ${DISPLAY}`;
        this.soft(this.dayNo.toUpperCase(), W / 2, 540, 120, OVERLAY.medals[0]);
      }
    } else {
      const hook = this.edit!.shots[0]?.kind === 'hook' ? this.edit!.shots[0].caption : '';
      const title = hook ? hookWords : 0;
      g.globalAlpha = title;
      if (title > 0) {
        this.eyebrow(`${this.mountain} · ${this.dayNo}`, W / 2, 205, 32);
        this.headline(hook, 360, pop(local / 0.35));
      }
      g.globalAlpha = 1 - title;
      if (s.stat) { // the number this spot is about, where the clock goes: a label over it, a note under it
        const k = pop((local - 0.15) / 0.4);
        g.globalAlpha = (1 - title) * Math.min(1, k * 1.5);
        this.eyebrow(s.stat.label, W / 2, 215, 40);
        g.save();
        g.translate(W / 2, 375);
        g.scale(0.8 + 0.2 * k, 0.8 + 0.2 * k);
        this.title(s.stat.big, 0, 0, this.fit(s.stat.big, 190, W - 160));
        g.restore();
        if (s.stat.note) this.note(s.stat.note, W / 2, 460, 44);
      } else {
        // Following one skier: their own clock (gold once the winner is home). The whole field: no clock.
        this.eyebrow(`${this.mountain} · ${this.dayNo}`, W / 2, 205, 32);
        const r = s.who >= 0 ? this.runs[s.who] : null;
        if (r) {
          const home = tick >= r.finishTick;
          this.clock(home ? r.time : tick / RATE, W / 2, 365, 190, home && s.who === 0 ? OVERLAY.medals[0] : '#fff');
        }
      }
      g.globalAlpha = 1;
      if (s.kind === 'replay') this.pill('REPLAY', W / 2, s.stat ? 530 : 455);
      this.labels(tick, 1, dt);
      if (s.who >= 3 && !s.anon) this.followTag(s.who, tick);
    }
    g.globalAlpha = 1;
  }

  private telling: Shot | null = null; // the story shot being drawn (null: any other video)
  /** The words over a story's shot: one headline, the times that were #1 as they fall, who it's
   * about, and captions as they're said. In the video file too: these are part of the picture. */
  private storyWords(s: Shot, i: number, local: number, tick: number): void {
    const g = this.g, before = this.edit!.shots[i - 1];
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    this.fade(560, 0.42);
    this.eyebrow(`schussle.com · ${this.dayNo}`, W / 2, 190, 34);
    if (s.end) {
      const k = pop(local / 0.35);
      this.title('Race it today', W / 2, 345, this.fit('Race it today', 170, W - 160));
      g.save();
      g.translate(W / 2, 460);
      g.scale(0.85 + 0.15 * k, 0.85 + 0.15 * k);
      this.card(-300, -72, 600, 144, 44, 30, OVERLAY.medals[0]);
      g.fillStyle = INK;
      g.font = `900 italic 92px ${DISPLAY}`;
      g.fillText('schussle.com', 0, 28);
      g.restore();
    } else if (s.top) this.top(s.top, local);
    else if (s.board) this.record(s.board.rows, local, before?.board?.rows.length ?? 0);
    if (!s.end && s.caption && !s.board && !s.top) this.headline(s.caption, 335, i <= 1 ? 1 : pop(local / 0.3)); // the hook is there the moment the title goes
    const tags: { x: number; y: number; w: number }[] = [];
    for (const k of [s.who, ...(s.also ?? [])]) if (k >= 0) this.bigTag(k, tick, tags, k === s.who && local < (s.reveal ?? 0));
    this.saying(s, local);
    g.globalAlpha = 1;
  }
  /** The words over a short clip: one headline and one number that moves. */
  private clipWords(s: Shot, local: number, tick: number): void {
    const g = this.g, y = 335;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    this.fade(620, 0.42);
    this.eyebrow(`schussle.com · ${this.dayNo}`, W / 2, 190, 34);
    if (this.edit?.lines) return this.raceWords(s, local, tick);
    this.headline(s.caption, y, 1);
    g.font = `900 italic 130px ${DISPLAY}`;
    const under = y + (g.measureText(s.caption).width > W - 140 ? 300 : 180);
    if (s.count) {
      let n = 0, last = -9;
      for (const h of s.hits ?? []) if (h <= local) [n, last] = [n + 1, h];
      const size = 210 * (1 + 0.16 * (1 - ease((local - last) / 0.18)));
      g.font = `900 italic ${size}px ${DISPLAY}`;
      if (n) this.soft(String(n), W / 2, under + 10, size, OVERLAY.medals[0]);
    } else if (s.timer) {
      const [a, b] = s.timer, t = (Math.min(b, tick) - a) / RATE;
      if (t > 0) this.clock(t, W / 2, under, 170, tick >= b ? OVERLAY.medals[0] : '#fff');
    }
    if (s.who >= 0 && !s.anon) this.bigTag(s.who, tick, []);
    g.globalAlpha = 1;
  }
  /** The elimination race: the rule first, then how many are left, and who's the last one. */
  private raceWords(s: Shot, local: number, tick: number): void {
    const g = this.g, big = (text: string, colour: string, since: number) => {
      const size = 230 * (1 + 0.3 * (1 - ease(since / 0.22)));
      g.font = `900 italic ${size}px ${DISPLAY}`;
      this.soft(text, W / 2, 420, size, colour);
    }, small = (text: string) => this.eyebrow(text, W / 2, 510, 62);
    if (s.last) {
      const t = local - s.last.at, tags: { x: number; y: number; w: number }[] = [];
      this.bigTag(s.last.who, tick, tags);
      this.bigTag(s.last.other, tick, tags);
      if (t >= 0.35) { // a beat to look for yourself first
        const name = this.runs[s.last.who].name, k = pop((t - 0.35) / 0.2);
        g.save();
        g.translate(W / 2, 380);
        g.scale(0.85 + 0.15 * k, 0.85 + 0.15 * k);
        this.card(-430, -140, 860, 280, 50, 24);
        g.fillStyle = INK;
        g.font = `900 italic ${this.fit(name, 130, 760)}px ${DISPLAY}`;
        g.fillText(name, 0, 10);
        g.font = `800 50px ${BODY}`;
        g.fillText(`wins by ${s.last.gap.toFixed(3)} seconds`, 0, 90);
        g.restore();
      }
    } else if (s.race && s.race.had === this.runs.length && local < s.race.shut) this.headline(s.caption, 335, 1);
    else if (s.race) {
      const t = local - s.race.shut, last = Math.max(-9, ...s.race.past.filter((p) => p <= local));
      if (t >= 0) {
        big(String(s.race.keep), OVERLAY.medals[0], t);
        small('left');
      } else {
        big(String(s.race.keep - s.race.past.filter((p) => p <= local).length), '#fff', local - last);
        small('spots');
      }
    } else if (s.also) {
      const tags: { x: number; y: number; w: number }[] = [];
      big(String(s.left), OVERLAY.medals[0], 9);
      small('left');
      for (const k of [s.who, ...s.also]) this.bigTag(k, tick, tags);
    } else {
      big(String(s.left), OVERLAY.medals[0], 9);
      small('left');
    }
    g.globalAlpha = 1;
  }
  /** A story's captions: the few words being said now. */
  private saying(s: Shot, local: number): void {
    const g = this.g;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    let c = -1;
    (s.words ?? []).forEach((w, k) => { if (w.at <= local + 0.04) c = k; });
    if (c >= 0) {
      const w = s.words![c], size = 92, k = pop((local - w.at + 0.04) / 0.14), text = w.text.toUpperCase().replace(/[.,]$/, '');
      g.save();
      g.translate(W / 2, RECAP.capY);
      g.scale(0.9 + 0.1 * k, 0.9 + 0.1 * k);
      g.font = `900 italic ${this.fit(text, size, W - 220)}px ${DISPLAY}`;
      g.lineJoin = 'round';
      g.lineWidth = 20;
      g.strokeStyle = INK;
      g.strokeText(text, 0, 0);
      g.fillStyle = /\d/.test(text) ? OVERLAY.medals[0] : '#fff';
      g.fillText(text, 0, 0);
      g.restore();
    }
    g.globalAlpha = 1;
  }
  /** The times that were #1, the newest at the top in gold, pushing the older ones down. */
  private record(rows: NonNullable<Shot['board']>['rows'], local: number, had: number): void {
    const g = this.g, w = 760, x = (W - w) / 2, top = 240, h = 92;
    const up = rows.filter((r) => local >= r.at), n = up.length;
    if (!n) return;
    const push = up[n - 1].at > 0 || !had ? ease((local - up[n - 1].at) / 0.22) : 1;
    for (let j = Math.max(0, n - 4); j < n; j++) {
      const r = up[j], deep = n - 1 - j - (1 - push), first = j === n - 1, y = top + Math.max(0, deep) * (h + 10);
      g.globalAlpha = first ? push : Math.max(0, Math.min(1, 3 - deep)) * 0.92;
      if (g.globalAlpha <= 0) continue;
      this.card(x, y, w, h, 26, 16, first ? OVERLAY.medals[0] : undefined);
      g.fillStyle = INK;
      g.textAlign = 'right';
      g.font = `900 italic 70px ${DISPLAY}`;
      g.fillText(r.time, x + w - 34, y + 68);
      g.textAlign = 'left';
      g.font = `800 ${first ? 46 : 40}px ${BODY}`;
      g.fillText(first ? `#1  ${r.name}` : r.name, x + 34, y + 62);
      g.textAlign = 'center';
    }
    g.globalAlpha = 1;
  }
  /** The day's final top 3, 1st at the top: the winner is there at once, 2nd and 3rd drop in under them. */
  private top(rows: NonNullable<Shot['top']>, local: number): void {
    const g = this.g, w = 860, x = (W - w) / 2, h = 108;
    for (let j = rows.length - 1; j >= 0; j--) {
      const k = j ? ease((local - 0.15 * j) / 0.25) : 1, y = 240 + j * (h + 12) - (1 - k) * 40;
      if (k <= 0) continue;
      g.globalAlpha = k;
      const place = rows.findIndex((r) => r.time === rows[j].time); // the same time: the same place
      this.card(x, y, w, h, 28, 16, OVERLAY.medals[place]);
      g.fillStyle = INK;
      g.textAlign = 'right';
      g.font = `900 italic 78px ${DISPLAY}`;
      g.fillText(rows[j].time, x + w - 36, y + 80);
      g.textAlign = 'left';
      g.font = `800 50px ${BODY}`;
      g.fillText(`#${place + 1}  ${rows[j].name}`, x + 36, y + 72, w - 340);
      g.textAlign = 'center';
    }
    g.globalAlpha = 1;
  }
  /** The name of who a story's shot is about, over them (no rank: that would give the end away). */
  private bigTag(k: number, tick: number, others: { x: number; y: number; w: number }[], secret = false): void {
    const g = this.g, r = this.runs[k], p = this.place(r, tick), size = 50, h = 84, name = secret ? '?' : r.name;
    this.v.set(p.x, p.y + 2.3, p.z).project(this.camera);
    if (this.v.z > 1 || Math.abs(this.v.x) > 1.05 || Math.abs(this.v.y) > 1.05) return;
    g.font = `800 ${size}px ${BODY}`;
    const w = g.measureText(name).width + 56, x = ((this.v.x + 1) / 2) * W, y = ((1 - this.v.y) / 2) * H;
    const cx = Math.min(W - 40 - w / 2, Math.max(40 + w / 2, x)), top = Math.max(660, y - h / 2 - 16);
    let cy = top;
    for (const o of [...others].sort((a, b) => b.y - a.y)) if (Math.abs(o.x - cx) < (o.w + w) / 2 + 10 && Math.abs(o.y - cy) < h + 8) cy = o.y - h - 8; // side by side: names stacked
    others.push({ x: cx, y: cy, w });
    if (cy < top - 20) { // a stacked name keeps a line down to its skier
      g.strokeStyle = 'rgba(255, 255, 255, 0.94)';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(cx, cy + h / 2);
      g.lineTo(x, y);
      g.stroke();
    }
    this.card(cx - w / 2, cy - h / 2, w, h, h / 2, 16);
    g.fillStyle = 'rgba(255, 255, 255, 0.94)'; // pointing at them
    g.beginPath();
    g.moveTo(cx - 18, cy + h / 2 - 1);
    g.lineTo(cx + 18, cy + h / 2 - 1);
    g.lineTo(cx, cy + h / 2 + 20);
    g.fill();
    g.fillStyle = INK;
    g.fillText(name, cx, cy + size * 0.35);
  }

  /** Big words for the hook, on one or two lines. */
  private headline(text: string, y: number, k: number): void {
    const g = this.g, words = text.split(' ');
    let lines = [text];
    g.font = `900 italic 130px ${DISPLAY}`;
    if (g.measureText(text).width > W - 140 && words.length > 1) {
      let best = 1, diff = Infinity;
      for (let j = 1; j < words.length; j++) {
        const d = Math.abs(g.measureText(words.slice(0, j).join(' ')).width - g.measureText(words.slice(j).join(' ')).width);
        if (d < diff) [best, diff] = [j, d];
      }
      lines = [words.slice(0, best).join(' '), words.slice(best).join(' ')];
    }
    const size = Math.min(130, ...lines.map((l) => this.fit(l, 130, W - 140)));
    g.save();
    g.globalAlpha = Math.min(1, k * 1.5);
    g.translate(W / 2, y);
    g.scale(0.85 + 0.15 * k, 0.85 + 0.15 * k);
    lines.forEach((l, j) => this.title(l, 0, j * size * 0.95, size));
    g.restore();
  }

  /** A red pill (REPLAY). */
  private pill(text: string, x: number, y: number): void {
    const g = this.g;
    g.font = `800 30px ${BODY}`;
    g.letterSpacing = '4px';
    const w = g.measureText(text).width + 60, h = 54;
    this.card(x - w / 2, y - h / 2, w, h, h / 2, 16, '#e5484d');
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(x - w / 2 + 26, y, 7, 0, Math.PI * 2);
    g.fill();
    g.fillText(text, x + 12, y + 11);
    g.letterSpacing = '0px';
  }

  /** The followed skier's name over them (close-up shots). */
  private followTag(k: number, tick: number): void {
    const r = this.runs[k];
    if (!r) return;
    const p = this.place(r, tick);
    this.v.set(p.x, p.y + 2.2, p.z).project(this.camera);
    if (this.v.z > 1 || Math.abs(this.v.x) > 1.1 || Math.abs(this.v.y) > 1.1) return;
    const g = this.g, size = 40, h = size * 1.75, x = ((this.v.x + 1) / 2) * W, y = ((1 - this.v.y) / 2) * H;
    g.font = `700 ${size}px ${BODY}`;
    const ranked = k < 3, w = (ranked ? h : size * 0.75) + g.measureText(r.name).width + size * 0.75;
    const cx = Math.min(W - 40 - w / 2, Math.max(40 + w / 2, x)), cy = Math.max(640 + h / 2, y - h / 2 - 20);
    this.card(cx - w / 2, cy - h / 2, w, h, h / 2, 14);
    if (ranked) this.rank(k, cx - w / 2 + h / 2, cy, h * 0.37);
    g.textAlign = 'left';
    g.font = `700 ${size}px ${BODY}`;
    g.fillStyle = INK;
    g.fillText(r.name, cx - w / 2 + (ranked ? h : size * 0.75), cy + size * 0.34);
    g.textAlign = 'center';
  }

  /** The script as captions, a few words at a time at speaking pace, above TikTok's own caption area. */
  /** The voiceover line being said, whole, from its shot's start until the next line starts (it runs
   * on over shots with none). Red when it takes longer to say than it has. Preview only. */
  private script(time: number): void {
    if (!this.captions || !RECAP.captions || !this.edit) return;
    const shots = this.edit.shots, starts = lineStartsOf(this.edit);
    let j = -1;
    for (let k = 0; k < shots.length && starts[k] <= time; k++) if (shots[k].line) j = k;
    if (j < 0) return;
    let next = this.edit.length;
    for (let k = j + 1; k < shots.length; k++) if (shots[k].line) {
      next = starts[k];
      break;
    }
    const line = shots[j].line, long = line.split(/\s+/).filter(Boolean).length / RECAP.wordsPerSecond > next - starts[j];
    const g = this.g, size = 54, max = W - 160;
    g.save();
    g.font = `900 italic ${size}px ${DISPLAY}`;
    const rows: string[] = [];
    for (const w of line.split(/\s+/).filter(Boolean)) {
      const row = rows.length ? `${rows[rows.length - 1]} ${w}` : w;
      if (rows.length && g.measureText(row).width <= max) rows[rows.length - 1] = row;
      else rows.push(w);
    }
    g.textAlign = 'center';
    g.lineJoin = 'round';
    g.lineWidth = size * 0.16;
    const y0 = H * 0.74 - ((rows.length - 1) * size * 1.1) / 2;
    rows.forEach((r, k) => {
      g.strokeStyle = long ? '#8a0d12' : INK;
      g.strokeText(r, W / 2, y0 + k * size * 1.1);
      g.fillStyle = long ? '#ffb3b5' : '#fff';
      g.fillText(r, W / 2, y0 + k * size * 1.1);
    });
    if (long) this.pill('TOO LONG TO SAY HERE', W / 2, y0 + rows.length * size * 1.1 + 20);
    g.restore();
  }


  // --- The words, in the game's style (style.css): white display lettering with a soft blue shadow,
  // small spaced-out labels, white cards. TikTok's own buttons and caption cover the right edge and
  // the bottom fifth, so everything stays in the upper part and clear of the sides.
  private words(time: number, tick: number, dt: number): void {
    const g = this.g, { winnerAt, endAt, resultsAt } = this.cut;
    const end = ease((time - resultsAt - 0.3) / 0.3);
    const won = ease((time - endAt - 0.7) / 0.3) * (1 - ease((time - resultsAt) / 0.3));
    const race = ease((time - OVERLAY.intro + 0.05) / 0.3) * (1 - ease((time - endAt + 0.3) / 0.3));
    const intro = 1 - ease((time - OVERLAY.intro + 0.35) / 0.35);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    this.fade(620 + 200 * intro, 0.5 * Math.max(intro, race, won));
    this.fade(H, 0.5 * end);

    // Start: what this is.
    if (intro > 0) {
      const n = this.runs.length;
      g.globalAlpha = intro;
      this.eyebrow(`${shortDate(this.world.track.date)} · ${n} ${n === 1 ? 'Schussler' : 'Schusslers'}`, W / 2, 250, 40);
      this.title(this.mountain, W / 2, 435, this.fit(this.mountain, 240, W - 140));
      // The day number on its own line under the name, in gold: players like seeing which day it is.
      if (this.dayNo.startsWith('Day')) {
        this.g.font = `900 italic 130px ${DISPLAY}`;
        this.soft(this.dayNo.toUpperCase(), W / 2, 590, 130, OVERLAY.medals[0]);
      }
      this.note('schussle.com', W / 2, this.dayNo.startsWith('Day') ? 690 : 540, 54);
    }

    // During the race: the clock, stopped on the winning time.
    if (race > 0) {
      const home = time >= winnerAt;
      const size = 190 * (home ? 1 + 0.16 * (1 - ease((time - winnerAt) / 0.4)) : 1);
      g.globalAlpha = race;
      this.eyebrow(`${this.mountain} · ${this.dayNo}`, W / 2, 205, 32);
      this.clock(home ? this.runs[0].time : tick / RATE, W / 2, 365, size, home ? OVERLAY.medals[0] : '#fff');
      this.labels(tick, race, dt);
    }

    if (won > 0) this.winner(time - endAt - 0.7, won);
    if (end > 0) this.results(time - resultsAt - 0.3, end);
    g.globalAlpha = 1;
  }

  /** Names of the top 3 over their skiers: the winner's straight up, 2nd to the left, 3rd to the
   * right, and moved up or down if they'd still cover each other. They fade out under the clock. */
  private labels(tick: number, alpha: number, dt: number): void {
    const g = this.g, side = [0, -1, 1], rise = [170, 95, 95];
    const placed: { cx: number; cy: number; w: number; h: number }[] = [];
    for (let i = 0; i < Math.min(3, this.runs.length); i++) {
      const r = this.runs[i], p = this.place(r, tick);
      this.v.set(p.x, p.y + 1.9 * this.scale, p.z).project(this.camera);
      if (this.v.z > 1 || Math.abs(this.v.x) > 1.05 || Math.abs(this.v.y) > 1.05) continue;
      // In the recap's own cameras: no tag for someone far off or behind the snow.
      if (this.tagCheck && (this.camera.position.distanceTo(new THREE.Vector3(p.x, p.y, p.z)) > RECAP.tagFar || !this.clearLine(this.camera.position, { x: p.x, y: p.y + 1, z: p.z }))) continue;
      const x = ((this.v.x + 1) / 2) * W, y = ((1 - this.v.y) / 2) * H - 8;
      const size = i === 0 ? 42 : 33, h = size * 1.75;
      g.font = `700 ${size}px ${BODY}`;
      const w = h + g.measureText(r.name).width + size * 0.75;
      const cx = Math.min(W - 40 - w / 2, Math.max(40 + w / 2, x + side[i] * (w / 2 + 34)));
      let want = 0;
      for (let again = 0; again < 2; again++) {
        for (const o of placed) {
          const cy = y - rise[i] + want, room = (h + o.h) / 2 + 12;
          if (Math.abs(cx - o.cx) < (w + o.w) / 2 + 12 && Math.abs(cy - o.cy) < room) want += o.cy - cy + (y > o.cy ? room : -room);
        }
      }
      this.nudge[i] += (want - this.nudge[i]) * (1 - Math.exp(-dt * 9));
      const cy = y - rise[i] + this.nudge[i];
      placed.push({ cx, cy, w, h });
      g.globalAlpha = alpha * ease((cy - h / 2 - 410) / 60);
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.strokeStyle = OVERLAY.medals[i];
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(cx - side[i] * (w / 2 - 14), cy);
      g.stroke();
      this.card(cx - w / 2, cy - h / 2, w, h, h / 2, 14);
      this.rank(i, cx - w / 2 + h / 2, cy, h * 0.37);
      g.textAlign = 'left';
      g.font = `700 ${size}px ${BODY}`;
      g.fillStyle = INK;
      g.fillText(r.name, cx - w / 2 + h, cy + size * 0.34);
      g.textAlign = 'center';
    }
  }

  /** The winner, close up: name, title, time and what they've done. */
  private winner(t: number, alpha: number): void {
    const g = this.g, r = this.runs[0], p = this.profile;
    g.globalAlpha = alpha;
    this.eyebrow('Winner', W / 2, 215, 40);
    this.title(r.name, W / 2, 400, this.fit(r.name, 240, W - 150));
    this.badge(r.title, W / 2, 505, 56);

    // Their time, then this run's numbers and the profile's (only what there is to show).
    const cells: [string, string][] = [[`${Math.round(r.topSpeed * 3.6)}`, 'Top km/h'], [`${r.longestAir.toFixed(1)} s`, 'Best jump']];
    const gold = p?.medals?.gold ?? 0, days = p?.stats?.days ?? 0;
    if (gold > 0) cells.push([String(gold), gold === 1 ? 'Gold medal' : 'Gold medals']);
    if (days > 0) cells.push([String(days), days === 1 ? 'Day skied' : 'Days skied']);
    const k = (t - 0.15) / 0.4;
    if (k <= 0) return;
    const w = Math.max(560, cells.length * 222 + 24), cell = (w - 24) / cells.length, x = (W - w) / 2, y = 1235 + (1 - pop(k)) * 60;
    g.globalAlpha = alpha * Math.min(1, k * 2);
    this.card(x, y, w, 318, 44, 34);
    g.fillStyle = INK;
    g.font = `900 italic 168px ${DISPLAY}`;
    g.fillText(r.time.toFixed(UI.timeDecimals), W / 2, y + 148);
    g.fillStyle = 'rgba(20, 33, 61, 0.1)';
    g.fillRect(x + 36, y + 182, w - 72, 2);
    cells.forEach(([n, label], i) => {
      const cx = x + 12 + cell * (i + 0.5);
      if (i > 0) {
        g.fillStyle = 'rgba(20, 33, 61, 0.1)';
        g.fillRect(x + 12 + cell * i - 1, y + 204, 2, 88);
      }
      g.fillStyle = INK;
      g.font = `900 italic 74px ${DISPLAY}`;
      g.fillText(n, cx, y + 254);
      g.fillStyle = MUTED;
      this.spaced(label, cx, y + 293, 26, 0.04);
    });
  }

  /** A title's badge, centred on (x, y): the slanted plate with its emblem. */
  private badge(id: string | null, x: number, y: number, size: number): void {
    const t = TITLES.find((o) => o.id === id), g = this.g;
    if (!t) return;
    const [plate, ink, edge] = PLATE[t.id] ?? PLATE[t.rarity] ?? PLATE.common;
    const name = t.rarity === 'epic' || t.rarity === 'legendary' ? t.name.toUpperCase() : t.name;
    g.font = `900 italic ${size}px ${DISPLAY}`;
    const tw = g.measureText(name).width, icon = size * 0.8, w = tw + icon + size * 1.35, h = size * 1.5;
    g.save();
    g.translate(x, y);
    g.transform(1, 0, -0.12, 1, 0, 0);
    const fill = g.createLinearGradient(-w / 2, 0, w / 2, 0);
    plate.forEach((c, i) => fill.addColorStop(i / (plate.length - 1), c));
    g.fillStyle = fill;
    g.strokeStyle = edge;
    g.lineWidth = size * 0.09;
    g.beginPath();
    g.roundRect(-w / 2, -h / 2, w, h, size * 0.34);
    g.fill();
    g.stroke();
    g.restore();
    const left = x - (tw + icon + size * 0.3) / 2;
    g.fillStyle = ink;
    g.save();
    g.translate(left, y - icon / 2);
    g.scale(icon / 24, icon / 24);
    g.fill(new Path2D(titleIcon(t)), 'evenodd');
    g.restore();
    g.textAlign = 'left';
    g.fillText(name, left + icon + size * 0.3, y + size * 0.33);
    g.textAlign = 'center';
  }

  /** The end: the top 3 as the leaderboard shows them, and where to play. */
  private results(t: number, alpha: number): void {
    const g = this.g, n = Math.min(3, this.runs.length), x = 90, wide = W - 180, row = 128, top = 500;
    g.globalAlpha = alpha;
    this.eyebrow(this.day, W / 2, 215, 36);
    this.title(this.mountain, W / 2, 385, this.fit(this.mountain, 210, W - 140));
    this.card(x, top, wide, n * row + 36, 44, 34);
    for (let i = 0; i < n; i++) {
      const k = (t - 0.15 - i * 0.14) / 0.4;
      if (k <= 0) continue;
      const r = this.runs[i], y = top + 18 + i * row, mid = y + row / 2, slide = (1 - pop(k)) * -60;
      g.globalAlpha = alpha * Math.min(1, k * 2);
      if (i === 0) {
        g.fillStyle = 'rgba(255, 194, 26, 0.38)';
        g.beginPath();
        g.roundRect(x + 18, y, wide - 36, row, 28);
        g.fill();
      }
      this.rank(i, x + 84 + slide, mid, 33);
      g.fillStyle = INK;
      g.textAlign = 'right';
      g.font = `800 76px ${DISPLAY}`;
      const time = r.time.toFixed(UI.timeDecimals), tw = g.measureText(time).width;
      g.fillText(time, x + wide - 48, mid + 26);
      g.textAlign = 'left';
      g.font = `700 50px ${BODY}`;
      const size = Math.min(50, (50 * (wide - 240 - tw)) / g.measureText(r.name).width);
      g.font = `700 ${size}px ${BODY}`;
      g.fillText(r.name, x + 144 + slide, mid + size * 0.34);
      g.textAlign = 'center';
    }
    const k = (t - 0.8) / 0.4;
    if (k > 0) {
      const y = top + n * row + 36 + 100;
      g.globalAlpha = alpha * Math.min(1, k * 2);
      this.note('A new mountain every day', W / 2, y, 44);
      // The game's yellow button.
      const w = 560, h = 136, cy = y + 112, grow = 0.85 + 0.15 * pop(k);
      g.save();
      g.translate(W / 2, cy);
      g.scale(grow, grow);
      this.card(-w / 2, -h / 2, w, h, 42, 30, OVERLAY.medals[0]);
      g.fillStyle = INK;
      g.font = `900 italic 84px ${DISPLAY}`;
      g.fillText('schussle.com', 0, 26);
      g.restore();
    }
  }

  // --- The game's lettering and boxes.
  /** Blue behind the words, from the top down to `to`, so white reads on snow (#fade-top). */
  private fade(to: number, strength: number): void {
    if (strength <= 0) return;
    const g = this.g, f = g.createLinearGradient(0, 0, 0, to);
    f.addColorStop(0, `rgba(18, 70, 200, ${strength})`);
    f.addColorStop(0.5, `rgba(18, 70, 200, ${strength * 0.7})`);
    f.addColorStop(1, 'rgba(18, 70, 200, 0)');
    g.globalAlpha = 1;
    g.fillStyle = f;
    g.fillRect(0, 0, W, to);
  }

  /** White (or coloured) words with the game's soft blue shadow, drawn twice to hold up on snow. */
  private soft(s: string, x: number, y: number, size: number, colour = '#fff'): void {
    const g = this.g;
    g.save();
    g.shadowColor = 'rgba(10, 40, 120, 0.5)';
    g.shadowBlur = Math.max(14, size * 0.16);
    g.shadowOffsetY = Math.max(3, size * 0.035);
    g.fillStyle = colour;
    g.fillText(s, x, y);
    g.fillText(s, x, y);
    g.restore();
  }

  /** Big display lettering (.mountain, .bigtime). */
  private title(s: string, x: number, y: number, size: number): void {
    this.g.font = `900 italic ${size}px ${DISPLAY}`;
    this.soft(s, x, y, size);
  }

  /** A running time (#timer): every digit takes the same room, so it doesn't jitter. */
  private clock(t: number, x: number, y: number, size: number, colour: string): void {
    const g = this.g, s = fmt(t);
    g.font = `900 italic ${size}px ${DISPLAY}`;
    const digit = g.measureText('0').width, dot = g.measureText('.').width;
    let at = x - ((s.length - 1) * digit + dot) / 2;
    for (const c of s) {
      const w = c === '.' ? dot : digit;
      this.soft(c, at + w / 2, y, size, colour);
      at += w;
    }
  }

  /** Small capitals, spaced out (.eyebrow). */
  private eyebrow(s: string, x: number, y: number, size: number): void {
    const g = this.g;
    g.font = `800 ${size}px ${BODY}`;
    g.letterSpacing = `${size * 0.16}px`;
    this.soft(s.toUpperCase(), x + size * 0.08, y, size);
    g.letterSpacing = '0px';
  }

  /** The same without a shadow, for labels on a card. */
  private spaced(s: string, x: number, y: number, size: number, gap: number): void {
    const g = this.g;
    g.font = `800 ${size}px ${BODY}`;
    g.letterSpacing = `${size * gap}px`;
    g.fillText(s.toUpperCase(), x + (size * gap) / 2, y);
    g.letterSpacing = '0px';
  }

  /** A plain line (.info). */
  private note(s: string, x: number, y: number, size: number): void {
    this.g.font = `700 ${size}px ${BODY}`;
    this.soft(s, x, y, size);
  }

  /** A white card with a soft shadow under it. */
  private card(x: number, y: number, w: number, h: number, round: number, blur: number, colour = 'rgba(255, 255, 255, 0.94)'): void {
    const g = this.g;
    g.save();
    g.shadowColor = 'rgba(15, 45, 110, 0.28)';
    g.shadowBlur = blur;
    g.shadowOffsetY = blur * 0.3;
    g.fillStyle = colour;
    g.beginPath();
    g.roundRect(x, y, w, h, round);
    g.fill();
    g.restore();
  }

  /** The leaderboard's rank circle. */
  private rank(i: number, x: number, y: number, radius: number): void {
    const g = this.g;
    g.fillStyle = OVERLAY.medals[i];
    g.beginPath();
    g.arc(x, y, radius, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = INK;
    g.textAlign = 'center';
    g.font = `800 ${radius * 1.05}px ${BODY}`;
    g.fillText(String(i + 1), x, y + radius * 0.36);
  }

  /** The size (at most `size`) at which the text fits in `width`. */
  private fit(s: string, size: number, width: number): number {
    this.g.font = `900 italic ${size}px ${DISPLAY}`;
    return Math.min(size, (size * width) / this.g.measureText(s).width);
  }
}

/** The "graveyard": two skis stuck in the snow as a cross, in the skier's trail colour. */
function crossedSkis(colour: THREE.Color): THREE.Group {
  const g = new THREE.Group(), h = OVERLAY.crashSize;
  for (const side of [-1, 1]) {
    const box = new THREE.BoxGeometry(h * 0.16, h, h * 0.04);
    const ski = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: colour })); // unlit: bright from any side
    ski.add(new THREE.Mesh(outlineGeometry(box), outlineMaterial(0.12)));
    ski.position.set(0, h * 0.36, side * h * 0.03);
    ski.rotation.z = side * 0.6;
    g.add(ski);
  }
  g.visible = false;
  return g;
}
