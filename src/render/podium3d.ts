// The podium ceremony: a stage of its own at night (yesterday's mountain, not today's), with snow-capped
// gold, silver and bronze steps, a big screen, a lighting rig, fans and fireworks, and the top three jumping
// onto the steps in the outfits they raced in. Behind it: the peaks and trees of the mountain they raced on. Its own little scene, drawn instead of the mountain. Render-only.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { EMOTE, PODIUM, SCREEN } from '../config.ts';
import type { Loadout } from '../cosmetics.ts';
import { CONFETTI } from '../trailShapes.ts';
import { createWorld } from '../sim/world.ts';
import type { Track } from '../track/types.ts';
import { weatherOf } from '../track/weather.ts';
import { Crowd, type Spot } from './crowd3d.ts';
import { BigScreen, type Box, type Card, type Split } from './bigScreen.ts';
import { Fans, photographFans, portraits } from './fans3d.ts';
import { buildMountains } from './mountains.ts';
import { weatherLook } from './weather.ts';
import { buildStartTrees } from './world.ts';
import { outlined, skyTexture, toon } from './look.ts';
import { FREE_EMOTE, emoteOf, emoteTry, type EmoteState } from './emotes.ts';
import { SkierView } from './skierView.ts';

const INK = '#14213d';
const ease = (t: number) => t * t * (3 - 2 * t);

/** Something drawn for the front of a block. */
function picture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.MeshBasicMaterial {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return new THREE.MeshBasicMaterial({ map: t, transparent: true });
}
const font = (px: number) => `italic 900 ${px}px ${getComputedStyle(document.documentElement).getPropertyValue('--display') || 'sans-serif'}`;

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** What the camera frames: a point (x: metres to the side, y: above the foot), how much fits, and from how far round and up. */
interface Shot { x: number; y: number; w: number; h: number; round: number; up: number }

/** The parts of the ceremony the big screen has something for (hello: before anyone's on the podium; next: making room for 2nd; gold: the winner has landed). */
export type Part = 'hello' | 'third' | 'second' | 'drum' | 'gold' | 'all' | 'next';

interface Step { x: number; z: number; top: number }

export class PodiumView {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(PODIUM.fov, 1, 0.3, 1500);
  private readonly hemi = new THREE.HemisphereLight(0xbcd0ff, 0x4a58b8, PODIUM.light[0]);
  private readonly key = new THREE.DirectionalLight(0xfff1d6, PODIUM.light[1]);
  private readonly beams: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; at: number }[] = [];
  private readonly rockets: { points: THREE.Points; mat: THREE.PointsMaterial; way: Float32Array; x: number; y: number; at: number }[] = [];
  private crowd: Crowd | Fans;
  private readonly spots: Spot[];
  private readonly fans: Loadout[];
  private gone = false;
  private wall!: THREE.MeshBasicMaterial;
  private screen: BigScreen | null = null;
  lit = 0; // starting lights on
  private readonly outfits: Loadout[];
  private readonly track: Track | null;
  private wild = 0.35; // how loud the crowd is right now, 0 … 1
  private dark = 0; // the lights going down for the drum roll, 0 … 1
  private readonly steps: Step[] = [];
  private readonly skiers: SkierView[];
  private readonly paper: THREE.InstancedMesh;
  private readonly bits: { x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number; r: number; live: boolean }[] = [];
  private readonly colour = new THREE.Color();
  private next = 0; // the next piece of confetti to throw
  private readonly dummy = new THREE.Object3D();
  private readonly yaw = 0; // facing +z, towards the crowd and the camera
  private readonly foot = { x: 0, y: 0, z: 0 }; // the stage floor under the podium
  private readonly landed = [false, false, false];
  private readonly emotes: (string | null)[]; // 1st, 2nd, 3rd (null: none)
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** Resolves when all three are dressed. */
  readonly ready: Promise<unknown>;
  t = 0; // seconds since the ceremony began

  /** fans: other players' outfits for the crowd. track: the mountain they raced on (null: just the night sky). */
  /** emotes: the one each picked (null: never picked, so the free one). */
  constructor(outfits: Loadout[], emotes: (string | null)[], line: string, fans: Loadout[], track: Track | null) {
    const P = PODIUM, cx = 0, cz = 0, y0 = 0;
    const wide = P.stepWidth * 3 + 0.7, deep = P.stepDepth + 0.7;
    const stand = this.scene; // everything is built round the podium's foot, facing +z
    this.fans = fans;
    this.outfits = outfits;
    this.emotes = [0, 1, 2].map((i) => emoteOf(emoteTry(i) ?? emotes[i] ?? FREE_EMOTE)?.id ?? null);
    this.track = track;
    this.surroundings();
    if (track) this.valley(track);
    const block = (w: number, y: number, h: number, d: number, r: number, colour: number, x = 0, line2 = 0.022) => {
      const m = outlined(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, h / 2 - 0.001)), toon(colour), line2);
      m.position.set(x, y + h / 2, 0);
      m.receiveShadow = colour === 0xffffff; // (the snow only: the fronts face the sun nearly edge on, and get stripes)
      stand.add(m);
      return m;
    };
    const flat = (mat: THREE.Material, w: number, h: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.set(x, y, z);
      stand.add(m);
      return m;
    };
    const baseTop = 0.42;
    block(wide, -0.1, 0.1 + baseTop, deep, 0.14, P.base);
    block(wide + 0.12, baseTop - 0.07, 0.16, deep + 0.12, 0.08, 0xffffff); // snow lying on it
    flat(picture(1536, 96, (g) => {
      g.font = font(84);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#ffffff';
      g.fillText(line.toUpperCase(), 768, 52, 1500);
    }), wide - 0.3, ((wide - 0.3) * 96) / 1536, 0, baseTop / 2 - 0.04, deep / 2 + 0.012);

    outfits.forEach((_, i) => {
      const x = [0, -P.stepWidth, P.stepWidth][i], h = P.steps[i], y = baseTop + 0.06, zf = P.stepDepth / 2;
      block(P.stepWidth - 0.03, y, h, P.stepDepth, 0.1, P.colours[i], x);
      block(P.stepWidth + 0.02, y, 0.17, P.stepDepth + 0.05, 0.07, P.dark[i], x);
      block(P.stepWidth + 0.03, y + h - 0.08, 0.17, P.stepDepth + 0.07, 0.085, 0xffffff, x); // snow cap
      // A medal with the place on it, on the front.
      const size = Math.min(0.7, h - 0.12), hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
      flat(picture(256, 256, (g) => {
        const disc = (r: number, c: string) => {
          g.fillStyle = c;
          g.beginPath();
          g.arc(128, 128, r, 0, Math.PI * 2);
          g.fill();
        };
        disc(126, INK);
        disc(114, '#ffffff');
        disc(98, hex(P.dark[i]));
        g.font = font(170);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#ffffff';
        g.fillText(String(i + 1), 122, 138);
      }), size, size, x, y + 0.17 + (h - 0.25) / 2, zf + 0.03);
      const c = Math.cos(this.yaw), sn = Math.sin(this.yaw);
      this.steps.push({ x: cx + c * x, z: cz - sn * x, top: y0 + y + h + 0.09 });
    });
    this.skiers = outfits.map((o) => {
      const v = new SkierView(this.scene);
      v.wear(o);
      return v;
    });
    this.paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.09, 0.14), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), P.confetti);
    this.paper.frustumCulled = false;
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < P.confetti; i++) {
      this.bits.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, r: 0, live: false });
      this.paper.setMatrixAt(i, this.dummy.matrix);
      this.paper.setColorAt(i, new THREE.Color(CONFETTI[i % CONFETTI.length]));
    }
    this.scene.add(this.paper);
    this.spots = this.places();
    this.crowd = new Crowd(this.spots);
    this.scene.add(this.crowd.group);
    this.ready = Promise.all(this.skiers.map((v) => v.dressed()));
  }

  /** Night sky, far peaks, the stage, the wall behind it, the lighting rig and the fireworks. */
  private surroundings(): void {
    const P = PODIUM, S = this.scene, add = <T extends THREE.Object3D>(o: T, x = 0, y = 0, z = 0): T => {
      o.position.set(x, y, z);
      S.add(o);
      return o;
    };
    S.background = skyTexture(P.sky);
    this.key.position.set(-5, 10, 13);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    Object.assign(this.key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 });
    this.key.shadow.bias = -0.002;
    this.key.shadow.normalBias = 0.03;
    this.key.target.position.set(0, 1.5, 0);
    S.add(this.hemi, this.key, this.key.target);

    const stars = new Float32Array(260 * 3);
    for (let i = 0; i < 260; i++) stars.set([(Math.random() - 0.5) * 1300, 60 + Math.random() * 420, -600], i * 3);
    S.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(stars, 3)), new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, opacity: 0.75, fog: false })));
    // The snow everyone stands on.
    add(new THREE.Mesh(new THREE.CircleGeometry(P.snow, 48), toon(P.ground)), 0, -P.stage, 0).rotation.x = -Math.PI / 2;

    const box = (w: number, h: number, d: number, colour: number, x: number, y: number, z: number, r = 0.08, edge = 0.035) => add(outlined(new RoundedBoxGeometry(w, h, d, 2, r), toon(colour), edge), x, y, z);
    const floor = box(P.stageWide, P.stage, 6.2, 0x22307a, 0, -P.stage / 2, -0.4, 0.12);
    floor.receiveShadow = true;
    box(P.stageWide + 0.1, 0.16, 6.3, 0xffffff, 0, -0.1, -0.4, 0.07).receiveShadow = true; // snow on its edge
    // The front of the stage: a strip of light and chevrons.
    const front = new THREE.Mesh(new THREE.PlaneGeometry(P.stageWide - 0.4, 0.62), picture(2048, 96, (g) => {
      g.fillStyle = '#1f5bff';
      g.fillRect(0, 0, 2048, 96);
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.font = font(66);
      g.textBaseline = 'middle';
      g.textAlign = 'center';
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i % 2 ? '#ffc21a' : '#ffffff';
        g.fillText('SCHUSSLE', 171 + i * 341, 52);
      }
    }));
    add(front, 0, -0.75, 2.72);
    // The big screen: rows of the name drifting by, faint, and the broadcast (bigScreen.ts) in front of them.
    box(P.wall[0] + 0.5, P.wall[1] + 0.5, 0.4, 0x14205a, 0, P.wall[1] / 2, -2.75, 0.15);
    this.wall = picture(640, 208, (g) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 640, 208);
      g.font = font(48);
      g.textBaseline = 'middle';
      g.fillStyle = 'rgba(8, 20, 90, 0.2)';
      for (const [x, y] of [[0, 52], [320, 52], [-160, 156], [160, 156], [480, 156]]) {
        g.beginPath();
        g.moveTo(x, y + 17);
        g.lineTo(x + 22, y - 19);
        g.lineTo(x + 31, y - 5);
        g.lineTo(x + 37, y - 13);
        g.lineTo(x + 54, y + 17);
        g.fill();
        g.fillText('SCHUSSLE', x + 64, y + 2);
      }
    });
    this.wall.transparent = false;
    this.wall.vertexColors = true;
    const tile = this.wall.map!;
    tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
    tile.repeat.set(P.wall[0] / 4.4, P.wall[1] / 1.43);
    const back = new THREE.PlaneGeometry(P.wall[0], P.wall[1]);
    back.setAttribute('color', new THREE.Float32BufferAttribute([0x1b3fc0, 0x1b3fc0, 0x3b7dff, 0x3b7dff].flatMap((h) => new THREE.Color(h).toArray()), 3));
    add(new THREE.Mesh(back, this.wall), 0, P.wall[1] / 2, -2.54);
    // The rig: a tower each side, a beam across, and the lamps.
    const X = P.wall[0] / 2 + 0.9, top = P.wall[1] + 1;
    for (const side of [-1, 1]) {
      box(0.5, top + P.stage, 0.5, 0x3b4a78, side * X, (top - P.stage) / 2, -2.2);
      for (let i = 0; i < 4; i++) box(0.62, 0.12, 0.62, 0xffc21a, side * X, 0.6 + i * 1.7, -2.2, 0.03, 0.02);
    }
    box(X * 2 + 0.9, 0.5, 0.5, 0x3b4a78, 0, top, -2.2);
    const glow = picture(4, 128, (g) => {
      const l = g.createLinearGradient(0, 0, 0, 128);
      l.addColorStop(0, 'rgba(255,255,255,1)');
      l.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = l;
      g.fillRect(0, 0, 4, 128);
    }).map;
    [-0.92, -0.45, 0.45, 0.92].forEach((k, i) => {
      box(0.42, 0.42, 0.5, 0x14205a, k * X, top - 0.45, -1.95, 0.08, 0.02);
      const mat = new THREE.MeshBasicMaterial({ map: glow, color: i % 3 ? 0xfff0c0 : 0x7fb4ff, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      const cone = new THREE.CylinderGeometry(0.12, 1.15, 11, 24, 1, true).translate(0, -5.5, 0).rotateX(-Math.PI / 2); // from the lamp out along +z
      this.beams.push({ mesh: add(new THREE.Mesh(cone, mat), k * X, top - 0.5, -1.75), mat, at: i });
    });
    // Fireworks behind it all, once the winner is out.
    const spark = picture(32, 32, (g) => {
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(16, 16, 14, 0, Math.PI * 2);
      g.fill();
    }).map;
    for (let i = 0; i < P.fireworks; i++) {
      const n = 110, way = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) {
        const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u) * (0.75 + Math.random() * 0.25);
        way.set([Math.cos(a) * r, u, Math.sin(a) * r], k * 3);
      }
      const mat = new THREE.PointsMaterial({ color: CONFETTI[i % CONFETTI.length], size: 0.7, map: spark, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
      const points = add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), mat));
      points.frustumCulled = false;
      this.rockets.push({ points, mat, way, x: (i % 2 ? 1 : -1) * (9 + ((i * 7) % 19)), y: 13 + ((i * 5) % 9), at: i * 0.42 });
    }
  }

  /** Yesterday's own peaks and trees, as seen from its start looking down, by night. */
  private valley(track: Track): void {
    const P = PODIUM, world = createWorld(track), l = track.start, w = weatherLook(weatherOf(track));
    const far = new THREE.Group(), y = world.height(l.x, l.z);
    const peaks = buildMountains(world, 110);
    peaks.position.set(-l.x, -y, -l.z);
    far.add(peaks);
    far.rotation.y = Math.PI - Math.atan2(l.dx, l.dz); // downhill is away from the camera
    far.position.y = -P.stage;
    const trees = buildStartTrees(world, (down, side) => {
      const x = -side, z = -down; // (seen from the front, so the sides swap)
      return down < P.trees[0] || Math.hypot(x, z) > P.trees[1] || (Math.abs(x) < 13 && down < 22) ? null : { x, z };
    });
    trees.position.y = -P.stage;
    this.scene.add(far, trees);
    const dusk = new THREE.Color(P.sky[2]);
    this.scene.fog = new THREE.Fog(dusk, w.fogRange[0], Math.max(160, w.fogRange[1] * 1.6)); // thick on foggy and snowy days
  }

  /** Photograph the fans in their outfits, and swap them in for the stand-ins while the crowd is out of the picture. */
  async dressFans(renderer: THREE.WebGLRenderer): Promise<void> {
    if (this.fans.length < 5) return;
    const late = () => this.gone || (!this.still && this.t > PodiumView.reveal + PODIUM.hold);
    const sheet = await photographFans(renderer, this.fans, late);
    if (!sheet) return;
    const old = this.crowd.group;
    this.crowd = new Fans(this.spots, sheet);
    this.scene.remove(old);
    this.scene.add(this.crowd.group);
  }

  /** Take the top three's portraits and switch the big screen on; then draw everything once, a single pixel of it,
   * so that nothing has to be got ready the moment it's first seen. */
  async prepare(renderer: THREE.WebGLRenderer, smooth: () => boolean): Promise<void> {
    const P = PODIUM;
    this.screen = new BigScreen(await portraits(renderer, this.outfits), this.track?.route ?? null, P.wall[1] / P.wall[0], this.still, smooth);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(P.wall[0], P.wall[1]), new THREE.MeshBasicMaterial({ map: this.screen.texture, transparent: true, fog: false }));
    front.position.set(0, P.wall[1] / 2, -2.5);
    this.scene.add(front);
    this.aim(this.camera, 99, window.innerWidth / window.innerHeight);
    this.skiers.forEach((v, i) => v.update(this.steps[i].x, this.steps[i].top, this.steps[i].z, this.steps[i].top, 0, 0, 0, false, false, false, null, false));
    renderer.compile(this.scene, this.camera);
    const size = renderer.getSize(new THREE.Vector2());
    renderer.setScissor(0, 0, 1, 1);
    renderer.setScissorTest(true);
    renderer.render(this.scene, this.camera);
    renderer.setScissorTest(false);
    renderer.setScissor(0, 0, size.x, size.y);
  }

  /** Move the big screen on, with the cards where the camera will see them past the skiers at that part. */
  show(part: Part, card: { mountain: Card; places: Card[] }): void {
    const P = PODIUM, S = this.screen;
    if (!S) return;
    const aspect = window.innerWidth / window.innerHeight, tall = aspect < 1, px = S.canvas.width / P.wall[0], [slide] = SCREEN.slide;
    const at = (when: number) => { // a point of the picture (-1 … 1), as the camera stands then → on the screen (its pixels)
      const cam = this.camera.clone();
      this.aim(cam, this.still ? 99 : when, aspect);
      const spot = (x: number, y: number): [number, number] => {
        const v = new THREE.Vector3(x, y, 0.5).unproject(cam).sub(cam.position), k = (-2.5 - cam.position.z) / v.z;
        return [(cam.position.x + v.x * k + P.wall[0] / 2) * px, (P.wall[1] - cam.position.y - v.y * k) * px];
      };
      const box = (x0: number, x1: number, y0: number, y1: number): Box => {
        const pad = 26, [l, t] = spot(x0, y1), [r, b] = spot(x1, y0), X = Math.max(pad, l), Y = Math.max(pad, t);
        return [X, Y, Math.min(S.canvas.width - pad, r) - X, Math.min(S.canvas.height - pad, b) - Y];
      };
      return { spot, box };
    };
    const [first, second, third] = card.places, go = (split: Split) => S.set(split, this.t);
    const close = at(1.7), mid = at(P.arrive[1] + 0.4), top = at(P.arrive[0]), end = at(99);
    const winner = { card: first, brief: tall, box: tall ? end.box(-0.95, -0.02, 0.41, 0.61) : end.box(-0.62, -0.31, -0.28, 0.66) };
    if (part === 'hello') go({ left: { card: card.mountain, box: tall ? close.box(-0.9, 0.9, 0.39, 0.66) : close.box(-0.82, -0.24, 0.02, 0.6) }, line: 'right', time: slide });
    else if (part === 'third') go({ right: { card: third, box: tall ? close.box(-0.72, 0.94, 0.39, 0.66) : close.box(0.2, 0.72, -0.36, 0.62) }, line: tall ? close.spot(-0.88, 0.52) : close.spot(-0.08, 0.2), time: slide });
    else if (part === 'next') {
      go({ line: 'left', time: slide });
      S.clear(this.t + slide * 0.4); // (it would end up behind them)
    }
    else if (part === 'second') go({ left: { card: second, box: tall ? mid.box(-0.94, 0.72, 0.39, 0.66) : mid.box(-0.76, -0.2, -0.36, 0.62) }, line: tall ? mid.spot(0.88, 0.52) : mid.spot(0.16, 0.2), time: slide });
    // Through the drum roll the line creeps away to the left; as the winner lands it shoots across, gold behind it.
    else if (part === 'drum') go({ line: 'left', time: PodiumView.reveal - P.drum - 0.1, lights: { box: tall ? top.box(-0.72, 0.72, 0.3, 0.56) : top.box(-0.27, 0.27, 0.22, 0.64), title: card.mountain.title } });
    else if (part === 'gold') go({ left: winner, line: 'right', time: SCREEN.slide[1] });
    else go({ left: winner, right: { card: card.mountain, brief: tall, box: tall ? end.box(0.18, 0.95, 0.41, 0.61) : end.box(0.31, 0.62, -0.36, 0.58) }, line: tall ? end.spot(0.1, 0.51) : end.spot(0, 0.17), time: slide });
  }

  /** Where the fans stand: a pit in front of the stage, and a bank on each side, looking at the podium. */
  private places(): Spot[] {
    const P = PODIUM, out: Spot[] = [], look = (x: number, y: number, z: number, bank = false) => out.push({ x, y, z, face: Math.atan2(-x, -z), flag: Math.abs(x) > 3.6 || z > 11, bank });
    const tall = window.innerHeight > window.innerWidth, pit = tall ? P.pitTall : P.pit; // only as many as the picture shows
    for (let row = 0; row < pit[0]; row++) for (let k = 0; k < pit[1]; k++) {
      look((k - (pit[1] - 1) / 2 + (row % 2) * 0.5) * 0.9, -P.stage, 4.6 + row * 0.95);
    }
    if (!tall) for (const side of [-1, 1]) for (let row = 0; row < P.bank[0]; row++) {
      const y = -P.stage + 0.5 + row * 0.62, x = side * (P.stageWide / 2 + 0.6 + row * 0.95);
      const tier = outlined(new RoundedBoxGeometry(0.95, y + P.stage, P.bank[1] * 0.85 + 0.6, 2, 0.06), toon(row % 2 ? 0x2b3c94 : 0x1f5bff), 0.03);
      tier.position.set(x, (y - P.stage) / 2, P.bankAt);
      this.scene.add(tier);
      for (let k = 0; k < P.bank[1]; k++) look(x, y, P.bankAt + (k - (P.bank[1] - 1) / 2) * 0.85, true);
    }
    return out;
  }

  play(): void {
    this.t = 0;
    this.landed.fill(false);
  }

  /** Gone for good: frees what's ours (the skiers' part models are shared with yours). */
  remove(): void {
    this.gone = true;
    if (this.crowd instanceof Fans) this.crowd.dispose();
    const theirs = new Set<THREE.Object3D>();
    for (const v of this.skiers) v.root.traverse((o) => theirs.add(o));
    this.scene.traverse((o) => {
      if (theirs.has(o) || !(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
      o.geometry.dispose();
      (o.material as THREE.MeshBasicMaterial).map?.dispose();
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    (this.scene.background as THREE.Texture).dispose();
    this.key.shadow.map?.dispose();
    this.scene.clear();
  }

  /** Seconds in: when the winner lands. */
  static readonly reveal = PODIUM.arrive[0] + PODIUM.jump[0];

  /** The picture at this moment: 3rd, 2nd, the empty top step through the drum roll, then all of it. */
  private shot(t: number): Shot {
    const P = PODIUM, all: Shot = { x: 0, y: P.lookAt, w: P.room, h: P.tall, round: 0, up: P.camUp - P.lookAt };
    if (this.still) return all;
    const near = (i: number, round: number, up: number): Shot => ({ x: [0, -P.stepWidth, P.stepWidth][i], y: 0.57 + P.steps[i] + P.closeUp, w: P.close[0], h: P.close[1], round, up });
    const first = near(0, 0, -0.75); // from below: they look big
    const creep = mix(1, P.drumPush, ease(Math.min(1, Math.max(0, (t - P.drum) / (P.arrive[0] - P.drum)))));
    first.w *= creep;
    first.h *= creep;
    const cuts: [number, number, Shot][] = [
      [P.arrive[1] - P.camMove[0] + 0.1, P.camMove[0], near(1, -0.3, 0.1)],
      [P.drum - 0.2, P.camMove[0], first],
      [PodiumView.reveal, 0.35, near(0, 0, -0.75)], // the landing knocks it back a little
      [PodiumView.reveal + P.hold, P.camMove[1], all],
    ];
    let s = near(2, 0.3 - Math.min(t, 2) * 0.05, 0.1);
    for (const [from, time, to] of cuts) {
      const k = ease(Math.min(1, Math.max(0, (t - from) / time)));
      if (k > 0) for (const key of ['x', 'y', 'w', 'h', 'round', 'up'] as const) s = { ...s, [key]: mix(s[key], to[key], k) };
    }
    return s;
  }

  /** Point a camera as it is t seconds in: far enough back that all of the shot fits. */
  private aim(c: THREE.PerspectiveCamera, t: number, aspect: number): void {
    const P = PODIUM, half = Math.tan(THREE.MathUtils.degToRad(P.fov / 2)), s = this.shot(t);
    const d = Math.max(s.h / (2 * half), s.w / (2 * half * aspect));
    const since = t - PodiumView.reveal, jolt = since > 0 && !this.still ? P.shake * Math.exp(-since * 5) : 0;
    const jx = Math.sin(since * 61) * jolt, jy = Math.sin(since * 73) * jolt;
    c.position.set(s.x + Math.sin(s.round) * d + jx, s.y + s.up + jy, Math.cos(s.round) * d);
    c.lookAt(s.x + jx * 0.6, s.y + jy * 0.6, 0);
    if (c.aspect !== aspect) {
      c.aspect = aspect;
      c.updateProjectionMatrix();
    }
    c.updateMatrixWorld();
  }

  /** The crowd, the lights and the fireworks follow the ceremony. */
  private atmosphere(dt: number): void {
    const P = PODIUM, t = this.t, drum = !this.still && t > P.drum && t < PodiumView.reveal - 0.1;
    const cheer = (from: number, size: number, time: number) => (t > from ? size * Math.exp(-(t - from) / time) : 0);
    const want = drum ? 0.04 : Math.max(0.3, cheer(P.arrive[2] + P.jump[2], 0.8, 1.6), cheer(P.arrive[1] + P.jump[1], 0.95, 1.6), t > PodiumView.reveal ? 0.72 + cheer(PodiumView.reveal, 0.4, 3) : 0);
    this.wild += (want - this.wild) * (1 - Math.exp(-dt * 6));
    this.crowd.update(this.still ? 0 : t, this.still ? 0.8 : this.wild, this.dark);
    this.dark += ((drum ? 1 : 0) - this.dark) * (1 - Math.exp(-dt * (drum ? 4 : 14)));
    this.hemi.intensity = P.light[0] * (1 - 0.62 * this.dark);
    this.wall.color.setScalar(1 - 0.72 * this.dark);
    if (!this.still) this.wall.map!.offset.x = -t * 0.018;
    // The starting lights: one by one through the drum roll, out as the winner jumps.
    this.lit = drum && t < P.arrive[0] ? Math.min(5, Math.max(0, Math.floor(((t - P.drum - 0.35) / (P.arrive[0] - P.drum - 0.55)) * 5) + 1)) : 0;
    this.screen?.update(t, this.lit);
    this.key.intensity = P.light[1] * (1 - 0.8 * this.dark);
    const meet = ease(Math.min(1, Math.max(0, (t - P.drum) / (P.arrive[0] - P.drum - 0.25))));
    for (const b of this.beams) {
      // Slowly sweeping the crowd; in the drum roll they search faster and close in on the top step.
      const side = b.at < 2 ? -1 : 1, free = 1 - (drum ? meet : 0), a = t * (drum ? 3.4 : 0.8) + b.at * 1.7;
      b.mesh.lookAt((side * 2.5 + Math.sin(a) * 4) * free, mix(1.9, -1, free) + Math.cos(a * 0.8) * 1.2 * free, mix(0, 5, free));
      b.mat.opacity = mix(0.13, 0.24, this.dark);
    }
    for (const r of this.rockets) {
      const k = this.still ? -1 : ((t - PodiumView.reveal - 0.15 - r.at) % (P.fireworks * 0.42 + 0.6)) / 1.5;
      const on = t > PodiumView.reveal + 0.15 + r.at && k >= 0 && k < 1;
      r.mat.opacity = on ? 1 - k * k : 0;
      r.points.visible = on;
      if (!on) continue;
      const a = r.points.geometry.getAttribute('position') as THREE.BufferAttribute, size = 7.5 * (1 - (1 - k) ** 3);
      for (let i = 0; i < a.count; i++) a.setXYZ(i, r.x + r.way[i * 3] * size, r.y + r.way[i * 3 + 1] * size - k * k * 2.5, -30 + r.way[i * 3 + 2] * size);
      a.needsUpdate = true;
    }
  }

  /** Move everything on. `on(i)`: number i has just landed on their step (0 = the winner). */
  update(dt: number, aspect: number, on: (i: number) => void): void {
    this.t += dt;
    this.atmosphere(dt);
    const P = PODIUM;
    this.skiers.forEach((v, i) => {
      const p = this.steps[i], since = this.t - (this.still ? 0 : P.arrive[i]), k = since / P.jump[i];
      if (k < 0) return v.update(p.x, -9999, p.z, -9999, this.yaw, 0, 0, false, false, true, null, true); // not here yet
      let up = 0, back = 0, air = false;
      v.emote = null;
      if (k < 1 && !this.still) { // up from behind the podium, over and onto the step
        back = (1 - k) * 1.5;
        up = -(1 - k) * 1.2 + Math.sin(Math.PI * k) * P.jumpHeight[i];
        air = true;
      } else {
        if (!this.landed[i]) {
          this.landed[i] = true;
          this.burst(p.x, p.top + 0.1, p.z, i === 0 ? 40 : 16, 0.55, true); // snow knocked off the step
          if (i === 0) for (const side of [-1, 1]) this.cannon(side, 75);
          else this.burst(p.x, p.top + 0.4, p.z, 22, 0.7);
          on(i);
        }
        const c = (since - P.jump[i] - 0.5) % P.cheerEvery;
        if (this.emotes[i]) v.emote = this.emoteAt(i, since - P.jump[i] - EMOTE.podiumWait);
        else if (i === 0 && !this.still && since > P.jump[i] + 0.5 && c < 0.5) { // the winner can't stand still
          up = Math.sin((Math.PI * c) / 0.5) * P.cheerHeight;
          air = true;
        }
      }
      v.update(p.x - Math.sin(this.yaw) * back, p.top + up, p.z - Math.cos(this.yaw) * back, p.top, this.yaw + [0.12, 0.3, -0.3][i], 0, 0, false, false, air, null, false);
    });
    // Confetti: thrown at each landing, then drifting down over the winner.
    const after = this.t - PodiumView.reveal;
    if (!this.still && after > P.hold && after - dt <= P.hold) for (const side of [-1, 1]) this.cannon(side, 55); // again as it pulls out
    if (this.landed[0] && Math.random() < dt * 14) this.burst(this.foot.x + (Math.random() - 0.5) * 5, this.foot.y + 5.2, this.foot.z + (Math.random() - 0.5) * 2, 1, 0.12);
    this.bits.forEach((b, i) => {
      if (!b.live) return;
      b.vy = Math.max(-1.3, b.vy - 7 * dt);
      const drag = Math.exp(-1.6 * dt);
      b.vx *= drag;
      b.vz *= drag;
      b.x += (b.vx + Math.sin(this.t * 3 + i) * 0.3) * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.r += b.spin * dt;
      if (b.y < -P.stage) b.live = false;
      this.dummy.position.set(b.x, b.y, b.z);
      this.dummy.rotation.set(b.r, b.r * 0.7, i);
      this.dummy.scale.setScalar(b.live ? 1 : 0);
      this.dummy.updateMatrix();
      this.paper.setMatrixAt(i, this.dummy.matrix);
    });
    this.paper.instanceMatrix.needsUpdate = true;
    this.aim(this.camera, this.t, aspect);
  }

  /** Each does their emote as they land; then the other two wait for the winner, and they take turns. */
  private emoteAt(i: number, t: number): EmoteState | null {
    const id = this.emotes[i]!, once = EMOTE.turn + (emoteOf(id)?.length ?? 0);
    if (this.still) return { id, t: 9, turn: 0, still: true };
    if (t < 0) return null;
    const again = this.t - PodiumView.reveal - PODIUM.hold - PODIUM.camMove[1] - 0.6 * i; // (since the camera has pulled out)
    if (i === 0 || t < once) return { id, t, turn: 0 };
    return again < 0 ? { id, t, turn: 0, still: true } : { id, t: EMOTE.turn + again, turn: 0 };
  }

  /** Paper shot up and in from beside the podium (side: -1 or 1). */
  private cannon(side: number, n: number): void {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), from = this.next;
    this.burst(this.foot.x + c * side * 2.3, this.foot.y + 0.8, this.foot.z - s * side * 2.3, n, 0.6);
    for (let k = 0; k < n; k++) {
      const b = this.bits[(from + k) % this.bits.length], inward = 1.5 + Math.random() * 4;
      b.vx -= c * side * inward;
      b.vz += s * side * inward;
      b.vy = 6 + Math.random() * 5;
    }
  }

  private burst(x: number, y: number, z: number, n: number, force: number, snow = false): void {
    if (this.still) return;
    this.paper.instanceColor!.needsUpdate = true;
    for (let k = 0; k < n; k++) {
      const i = this.next++ % this.bits.length, b = this.bits[i];
      this.paper.setColorAt(i, this.colour.set(snow ? 0xffffff : CONFETTI[i % CONFETTI.length]));
      const a = Math.random() * Math.PI * 2, v = (0.6 + Math.random() * 2.6) * force;
      Object.assign(b, { x, y, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: (2.5 + Math.random() * 3) * force, spin: 4 + Math.random() * 8, r: a, live: true });
    }
  }

  /** Over number i's head, for their name. */
  head(i: number): THREE.Vector3 {
    const p = this.steps[i];
    return this.dummy.position.clone().set(p.x, p.top + 2.05, p.z);
  }
}
