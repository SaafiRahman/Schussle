// The "Multiplayer is here" trailer (dev only: /replay/trailer.html on npm run dev; not in the build). Eight real runs of
// a match mountain, filmed shot by shot with every cut on the beat of the game's own music. Render-only.
import * as THREE from 'three';
import { SIM } from '../config.ts';
import { defaultLoadout, type Loadout } from '../cosmetics.ts';
import { renderLoop } from '../music.ts';
import { videoStep } from '../render/clock.ts';
import { LOOK, skyTexture } from '../render/look.ts';
import { SkiTracks, GHOST_TRACKS } from '../render/skiTracks.ts';
import { SkierView } from '../render/skierView.ts';
import { SnowSpray } from '../render/snowSpray.ts';
import { TrailFx } from '../render/trailFx.ts';
import { weatherLook } from '../render/weather.ts';
import { weatherOf } from '../track/weather.ts';
import { buildWorld } from '../render/world.ts';
import { createWorld } from '../sim/world.ts';
import { FLAG, replayRun, type OverlayRun } from './runs.ts';
import RUNS from './trailer-runs.json';
import { renderVideo } from './video.ts';

const W = 1080, H = 1920, RATE = SIM.tickRate, BPM = 128, BAR = (60 / BPM) * 4, TUNE = '2027-02-16';
const DISPLAY = "'Sofia Sans Extra Condensed', 'Arial Narrow', sans-serif", BODY = "'Sofia Sans', system-ui, sans-serif";
const INK = '#14213d', YELLOW = '#ffc21a', RED = '#e5283b';

// --- The cast (made-up names).
type Wear = Partial<Record<string, string | [string, number]>>;
const all = (id: string, cats: string[]) => Object.fromEntries(cats.map((c) => [c, id]));
const BODY_CATS = ['helmet', 'jacket', 'pants', 'mittens', 'boots', 'skis'];
interface Actor { name: string; colour: number; run: number; late: number; side: number; wear: Wear }
const CAST: Actor[] = [ // late: ticks behind their real run; side: metres beside it (in a match everyone may ski inside each other)
  { name: 'Milo', colour: 0xffb400, run: 0, late: 0, side: 0, wear: { ...all('dynamo', BODY_CATS), trail: ['storm', 0x1e8fff] } },
  { name: 'Juno', colour: 0x18b25e, run: 1, late: 3, side: 1.9, wear: { ...all('grim', [...BODY_CATS, 'poles', 'trail']) } },
  { name: 'Waffle', colour: 0x9b4dff, run: 2, late: 7, side: -2, wear: { ...all('kraken', BODY_CATS), poles: 'trident', trail: ['ink', 0x5b2fd6] } },
  { name: 'Frosty', colour: 0xff4d6d, run: 3, late: 13, side: 1, wear: { helmet: 'dragon', jacket: 'dragon', mittens: 'dragon', poles: 'katana', trail: 'confetti' } },
  { name: 'Pixel', colour: 0x00b8c4, run: 4, late: 17, side: -1.2, wear: { helmet: 'astro', jacket: 'astro', pants: 'astro', boots: 'moonboot', trail: ['starry', 0xffc21a] } },
  { name: 'Biscuit', colour: 0xff7a1a, run: 5, late: 21, side: 2.6, wear: { helmet: 'hockey', jacket: 'hockey', poles: 'hockey', trail: ['tint', 0xff7a1a] } },
  { name: 'Nova', colour: 0xf23fb3, run: 6, late: 25, side: -2.7, wear: { helmet: 'unicorn', jacket: ['hoodie', 0xf23fb3], skis: 'starglide', trail: 'rainbow' } },
  { name: 'Tango', colour: 0x1e8fff, run: 8, late: 29, side: 0.4, wear: { helmet: 'viking', jacket: ['quilt', 0x1e8fff], skis: 'galleon', trail: ['tint', 0x1e8fff] } },
];
const loadout = (w: Wear) => ({ ...defaultLoadout(), ...Object.fromEntries(Object.entries(w).map(([c, v]) => [c, Array.isArray(v) ? { item: v[0], colour: v[1] } : { item: v, colour: null }])) }) as unknown as Loadout;

const START_SPOT = 200; // the winner and the skin stand on the piste here
// --- The shots. at/len in bars; from: race tick at its start; rate: speed of time.
type Cam = (p: Ctx) => void;
interface Ctx { t: number; k: number; tick: number }
interface Shot { at: number; len: number; from: number; rate: number; who: number[]; ghost?: number[]; cam: Cam; out?: { who: number; t: number }; gap?: (tick: number) => number; words?: (g: CanvasRenderingContext2D, t: number, len: number) => void; stage?: { who: number; tick: number; emote: string; from: number } }

const track = await (await fetch('/live/live-12.json')).json();
const world = createWorld(track);
const runs = (RUNS as { time: number; inputs: number[] }[]).map((r) => replayRun(world, { name: '', time: r.time, inputs: r.inputs, loadout: null }, true)!) as OverlayRun[];

const canvas = document.createElement('canvas');
canvas.width = W;
canvas.height = H;
document.body.append(canvas);
const g = canvas.getContext('2d', { alpha: false })!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, W / H, 0.2, 2500);
const wl = weatherLook(weatherOf(track));
scene.background = skyTexture(wl.sky);
scene.fog = new THREE.Fog(new THREE.Color(wl.sky[2]), wl.fogRange[0], wl.fogRange[1]);
scene.add(new THREE.HemisphereLight(LOOK.hemiSky, LOOK.hemiGround, wl.hemiIntensity));
const sun = new THREE.DirectionalLight(wl.sun, wl.sunIntensity);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 500 });
scene.add(sun, sun.target);
const view3 = buildWorld(scene, world, {});
const height = (x: number, z: number) => world.height(x, z);

const actors = CAST.map((a) => {
  const solid = new SkierView(scene, { height }), ghost = new SkierView(scene, { ghost: true, ghostColor: 0x8fc4ff, height });
  for (const v of [solid, ghost]) v.wear(loadout(a.wear));
  ghost.setTint(0.75);
  const fx = new TrailFx(scene, world);
  fx.setTrail(loadout(a.wear).trail);
  return { ...a, r: runs[a.run], solid, ghost, fx, spray: new SnowSpray(scene, world), tracks: new SkiTracks(scene, world, { ...GHOST_TRACKS, color: a.colour }), air: 0 };
});
type Who = (typeof actors)[number];

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => { const k = clamp(v); return k * k * (3 - 2 * k); };
const pop = (v: number) => { const k = clamp(v) - 1; return 1 + 2.4 * k ** 3 + 1.4 * k ** 2; };

interface At { x: number; y: number; z: number; heading: number; steer: number; speed: number; flags: number }
let gapNow = 0; // the finale: how many ticks Juno is moved up on Milo
function place(a: Who, tick: number): At {
  const f = a.r.frames, want = tick - a.late * clamp((tick - 5) / 60) + (a.name === 'Juno' ? gapNow : 0), t = Math.max(0, Math.min(f.length - 2, want)), past = Math.max(0, want - t), i = Math.floor(t), k = t - i;
  const m = (v: Float32Array) => v[i] + (v[i + 1] - v[i]) * k;
  let dh = f.heading[i + 1] - f.heading[i];
  if (dh > Math.PI) dh -= 2 * Math.PI;
  if (dh < -Math.PI) dh += 2 * Math.PI;
  const heading = f.heading[i] + dh * k, x = m(f.x), z = m(f.z), side = a.side * ease(tick / 40);
  const on = (past / RATE) * m(f.speed); // over the line and on
  const nx = x - Math.cos(heading) * side + Math.sin(heading) * on, nz = z + Math.sin(heading) * side + Math.cos(heading) * on;
  return { x: nx, z: nz, y: m(f.y) + height(nx, nz) - height(x, z), heading, steer: m(f.steer), speed: m(f.speed), flags: f.flags[i] };
}
/** Where they are and which way they go, without the wobble (for the camera). */
function calm(who: number[], tick: number, s = 14): { p: THREE.Vector3; d: THREE.Vector3 } {
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  let w = 0, w2 = 0;
  for (let k = -3; k <= 3; k++) {
    const e = Math.exp(-(k * k) / 3);
    for (const i of who) {
      const a = place(actors[i], tick + k * s), b = place(actors[i], tick + k * s + 24);
      p.add(new THREE.Vector3(a.x, a.y, a.z).multiplyScalar(e));
      q.add(new THREE.Vector3(b.x - a.x, 0, b.z - a.z).multiplyScalar(e));
      w += e;
    }
    w2 += e;
  }
  void w2;
  return { p: p.divideScalar(w), d: q.normalize() };
}
function put(from: THREE.Vector3, look: THREE.Vector3, fov: number, up = 0.9): void {
  from.y = Math.max(from.y, height(from.x, from.z) + up);
  camera.fov = fov;
  camera.position.copy(from);
  camera.lookAt(look);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
/** A camera that goes along: ahead (−: behind), beside and above whoever it's on, metres. */
const ride = (who: number[], a: [number, number, number], b: [number, number, number], fov: [number, number], lift = 1, stop = Infinity, close = stop < Infinity): Cam => ({ k, tick: now }) => {
  const s = close ? 5 : 14, tick = now > stop ? stop + 4 * (1 - Math.exp(-(now - stop) / 4)) : now; // (out: the camera stops with them)
  const { p, d } = calm(who, tick, s), m = (i: number) => a[i] + (b[i] - a[i]) * ease(k);
  put(new THREE.Vector3(p.x + d.x * m(0) - d.z * m(1), p.y + m(2), p.z + d.z * m(0) + d.x * m(1)), p.clone().setY(p.y + lift), fov[0] + (fov[1] - fov[0]) * ease(k));
};
/** Round someone who stands still. */
const round = (who: number, tick: number, a0: number, a1: number, dist: number, up: number, fov: number, lift: number): Cam => ({ k }) => {
  const p = place(actors[who], tick + START_SPOT), a = p.heading + a0 + (a1 - a0) * k;
  put(new THREE.Vector3(p.x + Math.sin(a) * dist, p.y + up, p.z + Math.cos(a) * dist), new THREE.Vector3(p.x, p.y + lift, p.z), fov, 0.3);
};

// --- Words.
function plate(text: string, y: number, size: number, t: number, o: { bg?: string; ink?: string; end?: number; x?: number; rot?: number } = {}): void {
  const k = pop(t / 0.24), off = o.end !== undefined ? clamp((t - o.end + 0.14) / 0.14) : 0;
  if (t < 0 || off >= 1) return;
  g.save();
  g.translate(o.x ?? W / 2, y);
  g.rotate(((o.rot ?? -3) * Math.PI) / 180);
  g.scale(k * (1 - off * 0.3), k * (1 - off * 0.3));
  g.globalAlpha = clamp(t / 0.06) * (1 - off);
  g.font = `italic 900 ${size}px ${DISPLAY}`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  let w = g.measureText(text).width + size * 0.62;
  if (w > W - 90) { // too wide: smaller
    const s = (W - 90) / w;
    g.scale(s, s);
  }
  w /= 2;
  const h = size * 0.98, sk = h * 0.18;
  g.shadowColor = 'rgba(10,25,60,.4)';
  g.shadowBlur = 34;
  g.shadowOffsetY = 12;
  g.fillStyle = o.bg ?? YELLOW;
  g.beginPath();
  g.moveTo(-w + sk, -h / 2);
  g.lineTo(w + sk, -h / 2);
  g.lineTo(w - sk, h / 2);
  g.lineTo(-w - sk, h / 2);
  g.fill();
  g.shadowColor = 'transparent';
  g.fillStyle = o.ink ?? INK;
  g.fillText(text, 0, size * 0.33);
  g.restore();
}
const white = { bg: '#fff' };

/** The match's clock, `left` seconds before zero (a second is half a bar, so each one lands on the beat). big: its size. */
function clock(t: number, left: number, big = 1): void {
  const s = Math.max(0, left - 1e-4), text = `0:0${Math.ceil(s)}`, since = s > 0 ? Math.ceil(s) - s : -left;
  const beat = 1 + (s > 0 ? 0.16 : 0.3) * Math.exp(-since * 7), size = beat * big * pop(t / 0.2);
  if (left < 3) { // the edges of the picture go red with every second
    const e = g.createRadialGradient(W / 2, H / 2, H * 0.32, W / 2, H / 2, H * 0.62);
    e.addColorStop(0, 'rgba(229,40,59,0)');
    e.addColorStop(1, `rgba(229,40,59,${(s > 0 ? 0.65 : 0.85) * Math.exp(-since * 2.2)})`);
    g.fillStyle = e;
    g.fillRect(0, 0, W, H);
  }
  g.save();
  g.translate(W / 2, 330);
  g.scale(size, size);
  g.fillStyle = s <= 0 ? RED : '#fff';
  g.shadowColor = 'rgba(10,25,60,.35)';
  g.shadowBlur = 26;
  g.beginPath();
  g.roundRect(-165, -88, 330, 176, 34);
  g.fill();
  g.shadowColor = 'transparent';
  g.fillStyle = s <= 0 ? '#fff' : RED;
  g.font = `italic 900 170px ${DISPLAY}`;
  g.textAlign = 'center';
  g.fillText(text, -6, 58);
  g.restore();
}
function outPlate(name: string, colour: number, t: number): void { // as in the game: the name, stamped OUT
  if (t < 0) return;
  const size = 170, y = 1370, k = pop(t / 0.2);
  g.save();
  g.translate(W / 2 - 100, y);
  g.scale(k, k);
  g.transform(1, 0, -0.17, 1, 0, 0);
  g.font = `italic 900 ${size}px ${DISPLAY}`;
  const w = g.measureText(name).width + 150;
  g.shadowColor = 'rgba(10,25,60,.35)';
  g.shadowBlur = 30;
  g.fillStyle = '#fff';
  g.beginPath();
  g.roundRect(-w / 2, -100, w, 200, 18);
  g.fill();
  g.shadowColor = 'transparent';
  g.fillStyle = `#${colour.toString(16).padStart(6, '0')}`;
  g.fillRect(-w / 2, -100, 26, 200);
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.fillText(name, 8, 58);
  const u = t - 0.2;
  if (u > 0) {
    const s = u < 0.13 ? 3.2 - 2.3 * (u / 0.13) : 0.9 + 0.1 * clamp((u - 0.13) / 0.07);
    g.translate(w / 2 + 70, 6);
    g.rotate(-0.17);
    g.scale(s, s);
    g.globalAlpha = clamp(u / 0.09);
    g.fillStyle = RED;
    g.strokeStyle = '#fff';
    g.lineWidth = 12;
    g.beginPath();
    g.roundRect(-130, -82, 260, 164, 24);
    g.fill();
    g.stroke();
    g.fillStyle = '#fff';
    g.font = `italic 900 150px ${DISPLAY}`;
    g.fillText('OUT', -4, 50);
  }
  g.restore();
}
function label(a: Who, tick: number, o: number): void { // names over heads, as in a match
  const p = place(a, tick), v = new THREE.Vector3(p.x, p.y + 2.75, p.z).project(camera);
  if (v.z > 1 || o <= 0 || Math.abs(v.x) > 1.1 || (0.5 - v.y * 0.5) * H < 560) return; // (not under the words)
  const x = (v.x * 0.5 + 0.5) * W, y = (0.5 - v.y * 0.5) * H;
  g.save();
  g.globalAlpha = o;
  g.font = `800 38px ${BODY}`;
  const w = g.measureText(a.name).width + 40;
  g.fillStyle = 'rgba(255,255,255,.92)';
  g.beginPath();
  g.roundRect(x - w / 2, y - 30, w, 58, 29);
  g.fill();
  g.fillStyle = INK;
  g.textAlign = 'center';
  g.fillText(a.name, x, y + 13);
  g.restore();
}
const logo = new Image();
logo.src = '/logo.svg';
await logo.decode();
await Promise.all([document.fonts.load(`italic 900 100px ${DISPLAY}`), document.fonts.load(`800 40px ${BODY}`)]);

const ALL = [0, 1, 2, 3, 4, 5, 6, 7];
const SEC = BAR / 2; // the clock's seconds, on the beat
const LINE = 1406; // the tick Milo's run crosses the finish
/** The last two: Juno leads, Milo comes back at them, and only gets past in the last metre. In ticks on the way there … */
function duel(tick: number): number {
  if (tick < LINE - 94) return 9.6 - 2 * ease((tick - (LINE - 200)) / 90);
  // … and on the way to the line in metres: + is Juno in front.
  const u = tick - LINE, lead = 1.3 - 0.9 * ease((u + 94) / 45) + 0.35 * ease((u + 45) / 25) - 1.2 * ease((u + 9) / 9.5) - 0.5 * ease(u / 9);
  const f = track.finish, along = (a: At) => (a.x - f.x) * f.dx + (a.z - f.z) * f.dz, keep = gapNow, to = along(place(actors[0], tick)) + lead;
  let lo = -20, hi = 30;
  for (let i = 0; i < 22; i++) {
    gapNow = (lo + hi) / 2;
    if (along(place(actors[1], tick)) < to) lo = gapNow;
    else hi = gapNow;
  }
  gapNow = keep;
  return (lo + hi) / 2;
}
/** Standing at the finish line, `side` metres off the course's middle, watching them come. */
const atLine = (side: number, ahead: number, up: number, fov: [number, number]): Cam => ({ k, tick }) => {
  const f = track.finish, a = place(actors[0], tick), b = place(actors[1], tick), z = Math.min(1.2, ((a.x + b.x) / 2 - f.x) * f.dx + ((a.z + b.z) / 2 - f.z) * f.dz);
  const lx = f.x + f.dx * z, lz = f.z + f.dz * z, at = new THREE.Vector3(f.x + f.dz * side + f.dx * ahead, 0, f.z - f.dx * side + f.dz * ahead);
  at.y = height(at.x, at.z) + up;
  put(at, new THREE.Vector3(lx, height(lx, lz) + 1.5, lz), fov[0] + (fov[1] - fov[0]) * ease(k), 0.4);
};
/** Air rushing past the edges of the picture. */
function rush(t: number, k: number): void {
  const n = Math.floor(t * 24);
  g.save();
  g.translate(W / 2, H * 0.56);
  for (let i = 0; i < 34; i++) {
    const a = ((i * 137.5 + n * 53) % 360) * (Math.PI / 180), from = 640 + ((i * 71 + n * 97) % 300), w = 0.006 + ((i * 31 + n) % 5) * 0.002;
    g.fillStyle = `rgba(255,255,255,${k * (0.35 + ((i * 17 + n * 7) % 5) * 0.1)})`;
    g.beginPath();
    g.moveTo(Math.cos(a) * from, Math.sin(a) * from);
    g.lineTo(Math.cos(a - w) * 1500, Math.sin(a - w) * 1500);
    g.lineTo(Math.cos(a + w) * 1500, Math.sin(a + w) * 1500);
    g.fill();
  }
  g.restore();
}
const final = (left: number, big = 1.45) => clock(9, left, big); // (its seconds: 4 to 0, zero at the line)
type Side = [number, number, number];
/** A quick knockout: the clock runs out, they're gone, and there's one fewer left. zero: when, in bars. */
function ko(at: number, len: number, zero: number, from: number, who: number, rest: number[], left: number, a: Side, b: Side): Shot {
  const T = zero * BAR, rate = 0.9;
  return {
    at, len, from, rate, who: [who, ...rest], out: { who, t: T }, cam: ride([who], a, b, [54, 50], 1.6, from + T * rate * RATE),
    words: (_g, t) => {
      clock(9, (T - t) / SEC, 1.25);
      plate(t < T ? `${left} left` : `${left - 1} left`, 590, 210, t < T ? 9 : t - T, { bg: t < T ? '#fff' : YELLOW });
      outPlate(CAST[who].name, CAST[who].colour, t - T);
    },
  };
}
const SHOTS: Shot[] = [
  // Multiplayer / is / here: see slam().
  { at: 0, len: 0.5, from: 1000, rate: 0.7, who: [2], cam: ride([2], [5.6, 1.8, 1.1], [4.8, 1, 1.1], [56, 54], 2.2, Infinity, true) },
  { at: 0.5, len: 0.5, from: 380, rate: 0.7, who: [1], cam: ride([1], [5.4, -1.6, 1.1], [4.6, -0.8, 1.1], [56, 54], 2.5, Infinity, true) },
  { at: 1, len: 1, from: 60, rate: 1, who: ALL, cam: ride([0, 3], [7.5, 2.6, 2], [9.5, 1, 2.8], [58, 62], 3) },
  { at: 2, len: 1, from: 722, rate: 0.62, who: ALL, cam: ride([0, 1, 2, 3], [9.5, -3.5, 0.6], [8, -4.5, 0.4], [62, 58], 2), words: (_g, t) => { plate('8 players', 390, 230, t, { rot: -4 }); plate('one mountain', 620, 210, t - BAR / 4, { rot: -4, bg: '#fff' }); } },
  // The clock: 5 4 / 3 2 / 1 0.
  { at: 3, len: 1, from: 330, rate: 0.9, who: ALL, cam: ride([0, 1, 2], [9, 1.4, 1.7], [7, -0.6, 1.8], [60, 56], 3), words: (_g, t) => { clock(t, 5 - t / SEC, 1.6); plate('When the timer', 640, 190, t, white); plate('runs out', 850, 230, t - SEC); } },
  { at: 4, len: 1, from: 395, rate: 0.9, who: [7, 0, 1, 4], cam: ride([7], [2.6, 4.4, 1.5], [3.6, 2.8, 1.4], [56, 50], 2.2, Infinity, true), words: (_g, t) => { clock(9, 3 - t / SEC, 1.75); plate('the slowest', 660, 230, t, white); } },
  { at: 5, len: 1, from: 256, rate: 0.9, who: [7, 0, 1, 2, 4], out: { who: 7, t: SEC }, cam: ride([7], [4.6, 2.6, 1.6], [4, 1.2, 1.5], [54, 48], 2.1, 256 + SEC * 0.9 * RATE), words: (_g, t) => { clock(9, 1 - t / SEC, 1.9); plate('the slowest', 660, 230, 9, white); plate('is out', 890, 300, t - SEC); outPlate(CAST[7].name, CAST[7].colour, t - SEC - 0.12); } },
  ko(6, 1, 0.5, 600, 5, [0, 1, 2, 3], 7, [4.2, -3.4, 1.7], [4.2, -2, 1.5]),
  ko(7, 0.5, 0.25, 480, 6, [0, 1, 2], 6, [4.2, 2.4, 1.6], [4, 1.6, 1.5]),
  ko(7.5, 0.5, 0.25, 130, 4, [0, 1, 3], 5, [4.2, -2.4, 1.6], [4, -1.6, 1.5]),
  ko(8, 0.5, 0.25, 875, 3, [0, 2], 4, [4, 3.4, 1.6], [4, 2.2, 1.5]),
  ko(8.5, 0.5, 0.25, 1015, 2, [0, 1], 3, [4.6, -2, 1.5], [4.4, -1.2, 1.4]),
  // The last two, a race to the finish: 4 / 3 2 / 1 and over the line on the beat (bar 12.5).
  { at: 9, len: 1, from: LINE - 300, rate: 0.95, who: [1, 0], gap: duel, cam: ride([0, 1], [-8.5, 1.6, 2.4], [-6, -1.2, 1.7], [60, 66], 2.2), words: (_g, t) => { rush(t, 0.5); plate('Last two', 420, 260, t, { rot: -4 }); } },
  { at: 10, len: 0.5, from: LINE - 190, rate: 0.85, who: [1, 0], gap: duel, cam: ride([1], [4.4, 2.2, 1], [3.6, 1.4, 0.9], [58, 54], 1.7, Infinity, true), words: (_g, t) => { rush(t, 0.45); } },
  { at: 10.5, len: 0.5, from: LINE - 142, rate: 0.85, who: [0, 1], gap: duel, cam: ride([0], [3.8, -2.4, 0.9], [3.2, -1.5, 0.9], [58, 54], 1.7, Infinity, true), words: (_g, t) => { rush(t, 0.45); final(4 - t / SEC); } },
  { at: 11, len: 1, from: LINE - 94, rate: 0.76, who: [0, 1], gap: duel, cam: ride([0, 1], [-6.5, 0.5, 2], [-4.6, -0.3, 1.5], [62, 72], 1.9), words: (_g, t) => { rush(t, 0.7); final(3 - t / SEC); } },
  { at: 12, len: 1, from: LINE - 10, rate: 10 / (SEC * RATE), who: [0, 1], gap: duel, out: { who: 1, t: SEC + 0.3 }, cam: atLine(8.5, 0.8, 2.5, [44, 38]), words: (_g, t) => { final(1 - t / SEC, 1.6); if (t >= SEC) plate('by 0.01 s', 620, 230, t - SEC, { rot: -3 }); outPlate(CAST[1].name, CAST[1].colour, t - SEC - 0.3); } },
  { at: 13, len: 1, from: 0, rate: 0, who: [0], stage: { who: 0, tick: 0, emote: 'fist-pump', from: 0.3 }, cam: round(0, 0, 0.45, 0.1, 4.9, 1.2, 44, 1.8), words: (_g, t) => { plate('Last one left', 360, 210, t, white); plate('wins', 620, 300, t - BAR / 4); } },
  { at: 14, len: 2, from: 150, rate: 1, who: ALL, cam: ride([0, 1, 2, 3], [-13, 5, 7.5], [-16, -3, 9], [56, 60], 1), words: (_g, t, len) => endCard(t, len) },
];
/** The opening: a word on each hit, each one crashing down onto the pile. */
const SLAMS: [string, number, number, number, string][] = [['Multiplayer', 0, 330, 250, '#fff'], ['is', BAR / 2, 545, 230, '#fff'], ['here', BAR, 835, 380, YELLOW]];
const SLAM = 0.11; // seconds a word falls for: it lands on the beat
function slam(time: number): void {
  if (time >= 2 * BAR) return;
  for (const [text, hit, y, size, bg] of SLAMS) {
    const u = (time - hit + SLAM) / SLAM;
    if (u < 0) continue;
    const s = u < 1 && hit > 0 ? 3 - 2 * u * u : 1 + 0.1 * Math.exp(-(time - hit) * 14);
    g.save();
    g.translate(W / 2, y);
    g.scale(s, s);
    g.translate(-W / 2, -y);
    g.globalAlpha = 1;
    if (u < 1 && hit > 0) g.filter = 'opacity(0.75)';
    plate(text, y, size, 9, { bg, rot: -4 });
    g.restore();
  }
}
/** The picture jumps when a word lands. */
function shake(time: number): void {
  const zeros = SHOTS.filter((s) => s.out).map((s) => s.at * BAR + s.out!.t); // … and when the clock hits zero
  for (const hit of [...SLAMS.map((s) => s[1]), ...zeros, 12.5 * BAR]) { // (… and on the finish line)
    const t = time - hit;
    if (t < 0 || t > 0.45) continue;
    const k = Math.exp(-t * 11) * (hit === BAR ? 0.05 : 0.032);
    camera.rotateX(Math.cos(t * 75) * k);
    camera.rotateZ(Math.sin(t * 60) * k * 0.6);
    camera.updateMatrixWorld();
  }
}
function endCard(t: number, _len: number): void {
  g.fillStyle = `rgba(20,33,61,${0.55 * clamp(t / 0.3)})`;
  g.fillRect(0, 0, W, H);
  const k = pop(t / 0.3), w = 880 * k, h = (w * 250) / 778;
  g.save();
  g.shadowColor = 'rgba(0,0,0,.35)';
  g.shadowBlur = 40;
  g.drawImage(logo, W / 2 - w / 2, 640 - h / 2, w, h);
  g.restore();
  plate('Play free at', 960, 190, t - BAR / 4, white);
  plate('schussle.com', 1190, 250, t - BAR / 2);
}
const LENGTH = 16 * BAR;

// --- Knocked out: they go up in a puff of snow.
const puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#e6eeff', emissiveIntensity: 0.6 }), 60);
puffs.frustumCulled = false;
scene.add(puffs);
function puff(p: At | null, t: number): void {
  puffs.visible = p !== null && t > 0 && t < 0.8;
  if (!p || !puffs.visible) return;
  const m = new THREE.Matrix4(), grow = 1 - (1 - t / 0.8) ** 3, size = Math.min(1, t / 0.06) * (1 - t / 0.8) ** 0.7;
  for (let j = 0; j < 60; j++) {
    const a = j * 2.4, out = (0.25 + (j % 5) * 0.26) * (0.3 + grow) * 1.5, r = (0.17 + ((j * 7) % 5) * 0.055) * size;
    m.makeScale(r, r, r).setPosition(p.x + Math.cos(a) * out, p.y + 0.2 + (j % 7) * 0.27 * (0.7 + 0.5 * grow), p.z + Math.sin(a) * out);
    puffs.setMatrixAt(j, m);
  }
  puffs.instanceMatrix.needsUpdate = true;
}

const shotAt = (time: number) => { let i = SHOTS.length - 1; while (i > 0 && SHOTS[i].at * BAR > time + 1e-6) i--; return i; };
let live = -1, last = 0;
const away = (v: SkierView) => v.update(0, -9999, 0, -9999, 0, 0, 0, false, false, true, null, true);

/** Everyone in this shot at its local time t. */
function people(s: Shot, t: number, dt: number): void {
  const tick = s.from + t * s.rate * RATE;
  gapNow = s.gap?.(tick) ?? 0;
  for (const [i, a] of actors.entries()) {
    const here = s.who.includes(i), gh = s.ghost?.includes(i) ?? false, gone = s.out?.who === i && t >= s.out.t;
    const v = gh ? a.ghost : a.solid;
    away(gh ? a.solid : a.ghost);
    a.solid.emote = null;
    if (!(here || gh) || gone) {
      away(v);
      a.fx.clear();
      a.tracks.setVisible(!gone ? false : true);
      a.spray.update(dt, { x: 0, y: -999, z: 0, vx: 0, vz: 0, heading: 0, steer: 0, carve: 0, slide: 0, speed: 0, grounded: false, powder: false, ice: false });
      continue;
    }
    if (s.stage) {
      const p = place(a, s.stage.tick + START_SPOT);
      a.tracks.setVisible(false);
      a.fx.clear();
      a.spray.clear();
      a.solid.emote = { id: s.stage.emote, t: s.stage.from + t, turn: 0 };
      a.solid.update(p.x, height(p.x, p.z), p.z, height(p.x, p.z), p.heading, 0, 0, false, false, false, null, false);
      continue;
    }
    const p = place(a, tick), air = !!(p.flags & FLAG.AIR);
    if (gh) a.ghost.setOpacity(0.5);
    v.update(p.x, p.y, p.z, height(p.x, p.z), p.heading, p.steer, p.speed, !!(p.flags & FLAG.TUCK), !!(p.flags & FLAG.CARVE), air, null, false);
    const q = place(a, tick - 1), vx = (p.x - q.x) * RATE, vz = (p.z - q.z) * RATE;
    if (a.air > 0.35 && !air) a.spray.burst(p.x, p.y, p.z, vx, vz, 0.8); // real jumps only
    a.air = air ? a.air + dt * s.rate : 0;
    a.tracks.setVisible(true);
    a.tracks.update({ x: p.x, z: p.z, heading: p.heading, carve: 0, slide: 0, grounded: !air });
    a.tracks.commit();
    if (!gh) {
      a.fx.update(dt * s.rate, { x: p.x, z: p.z, heading: p.heading, laying: !air }, camera);
      a.spray.update(dt * s.rate, { x: p.x, y: p.y, z: p.z, vx, vz, heading: p.heading, steer: p.steer, carve: p.flags & FLAG.CARVE ? 1 : 0, slide: 0, speed: p.speed, grounded: !air, powder: false, ice: false });
    }
  }
}

function draw(time: number, step = 1 / 60): void {
  const i = shotAt(time), s = SHOTS[i], t = Math.max(0, time - s.at * BAR), len = s.len * BAR;
  if (i !== live || time < last) { // a cut: run into the shot, so trails, spray and poses are already going
    live = i;
    for (const a of actors) {
      a.tracks.clear();
      a.fx.clear();
      a.spray.clear();
      a.air = 0;
    }
    for (let k = 90; k > 0; k--) {
      videoStep(1 / 60);
      people(s, s.stage ? 0 : t - (k / 60) / Math.max(0.3, s.rate), 1 / 60);
    }
  }
  last = time;
  videoStep(step);
  const tick = s.stage ? s.stage.tick + START_SPOT : s.from + t * s.rate * RATE;
  gapNow = s.gap?.(tick) ?? 0;
  s.cam({ t, k: clamp(t / len), tick });
  people(s, t, step);
  s.cam({ t, k: clamp(t / len), tick });
  shake(time);
  puff(s.out ? place(actors[s.out.who], s.from + s.out.t * s.rate * RATE) : null, s.out ? t - s.out.t : -1);
  const c = s.stage ? { p: new THREE.Vector3().copy(camera.position) } : calm(s.who.slice(0, 3), tick, 4);
  sun.position.set(c.p.x + LOOK.sunDir[0] * 200, c.p.y + LOOK.sunDir[1] * 200, c.p.z + LOOK.sunDir[2] * 200);
  sun.target.position.copy(c.p);
  view3.updateGates(track.gates.map(() => 0), -1, false, time * 1000);
  renderer.render(scene, camera);
  g.globalAlpha = 1;
  g.drawImage(renderer.domElement, 0, 0);
  if (s.gap && s.at !== 9 && s.at < 11) for (const j of s.who) label(actors[j], tick, 1);
  s.words?.(g, t, len);
  slam(time);
  const over = time - 12.5 * BAR; // over the line: a flash like a finish photo
  const flash = over >= 0 && over < 0.3 ? 0.85 - over / 0.35 : i === 2 ? 0.8 - t / 0.3 : 0.35 - t / 0.2; // a white blink on the cuts, a big one when the ghosts turn real
  if (i > 0 && flash > 0) {
    g.fillStyle = `rgba(255,255,255,${flash})`;
    g.fillRect(0, 0, W, H);
  }
}

// --- The sound: the game's own music, put together for this, with its own sounds on top.
async function sound(): Promise<{ wav: Uint8Array; }> {
  const rate = 48000, ctx = new OfflineAudioContext(2, Math.ceil((LENGTH + 0.3) * rate), rate);
  const out = ctx.createDynamicsCompressor();
  out.threshold.value = -10;
  out.ratio.value = 4;
  const master = ctx.createGain();
  master.gain.value = 0.9;
  out.connect(master).connect(ctx.destination);
  const at = (bar: number) => bar * BAR;
  // [bar, level] steps of each part.
  const parts: Record<string, [number, number][]> = { // (the beat drops out for the last second before a big zero)
    pad: [[0, 0.9], [1, 0.5], [3, 0.8], [5.5, 0.5], [9, 1.3], [10.5, 0.6]],
    arp: [[0, 0], [1, 0.6], [3, 0.9], [5, 0.5], [5.5, 0.6], [9, 1.2], [10, 0.6], [11, 0.6]],
    bass: [[0, 0], [1, 0.75], [3, 0.45], [5, 0], [5.5, 0.75], [9, 0], [10.5, 0.75]],
    kick: [[0, 0], [1, 0.85], [3, 0.6], [5, 0], [5.5, 0.85], [9, 0.5], [10, 0], [11, 0.85]],
    drums: [[0, 0], [1, 0.7], [3, 0.3], [5, 0], [5.5, 0.7], [9, 0], [11, 0.7]],
    lead: [[0, 0], [1, 0.75], [3, 0], [5.5, 0.55], [9, 0], [11, 0.75]],
  };
  for (const [name, steps] of Object.entries(parts)) {
    const src = ctx.createBufferSource(), vol = ctx.createGain();
    src.buffer = await renderLoop(TUNE, name);
    src.loop = true;
    for (const [b, v] of steps) vol.gain.setTargetAtTime(v, Math.max(0, at(b) - 0.01), 0.008);
    vol.gain.setTargetAtTime(0, LENGTH - 1.1, 0.35);
    src.connect(vol).connect(out);
    src.start(0);
  }
  const load = async (f: string) => ctx.decodeAudioData(await (await fetch(`/sounds/${f}`)).arrayBuffer());
  const boost = await load('boost-rocket.wav');
  const play = (b: AudioBuffer, t: number, v: number, speed = 1) => {
    const s = ctx.createBufferSource(), k = ctx.createGain();
    s.buffer = b;
    s.playbackRate.value = speed;
    k.gain.value = v;
    s.connect(k).connect(out);
    s.start(Math.max(0, t));
  };
  const noise = ctx.createBuffer(1, rate * 2, rate), n = noise.getChannelData(0);
  for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  const whoosh = (end: number, len: number, v: number) => { // rises into a cut
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), k = ctx.createGain(), t0 = Math.max(0, end - len);
    s.buffer = noise;
    s.loop = true;
    f.type = 'bandpass';
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(300, t0);
    f.frequency.exponentialRampToValueAtTime(5000, end);
    k.gain.setValueAtTime(0.0001, t0);
    k.gain.exponentialRampToValueAtTime(v, end);
    k.gain.exponentialRampToValueAtTime(0.0001, end + 0.25);
    s.connect(f).connect(k).connect(out);
    s.start(t0);
    s.stop(end + 0.3);
  };
  const tick = (t: number, hz: number, v: number) => {
    const o = ctx.createOscillator(), k = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = hz;
    k.gain.setValueAtTime(v, t);
    k.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(k).connect(out);
    o.start(t);
    o.stop(t + 0.15);
  };
  // The game's own effects (audio.ts), no explosions (user, 2026-12-30).
  const note = (t: number, hz: number, to: number, len: number, v: number, type: OscillatorType = 'triangle') => {
    const o = ctx.createOscillator(), k = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(hz, t);
    o.frequency.exponentialRampToValueAtTime(to, t + len);
    k.gain.setValueAtTime(0, t);
    k.gain.linearRampToValueAtTime(v, t + 0.008);
    k.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(k).connect(out);
    o.start(t);
    o.stop(t + len + 0.02);
  };
  const hiss = (t: number, from: number, to: number, len: number, v: number, soft: number) => { // snow: soft = seconds to its loudest
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), k = ctx.createGain();
    s.buffer = noise;
    f.type = 'bandpass';
    f.Q.value = 0.7;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + len);
    k.gain.setValueAtTime(0, t);
    k.gain.linearRampToValueAtTime(v, t + soft);
    k.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(k).connect(out);
    s.start(t, 0.3);
    s.stop(t + len + 0.02);
  };
  const hit = (t: number, v: number) => { // a drum hit under a word
    note(t, 150, 52, 0.2, v, 'sine');
    hiss(t, 1900, 1500, 0.11, v * 0.55, 0.002);
  };
  // "Multiplayer", "is", "here": a drum and a chord each, higher every time.
  const word = (t: number, k: number, len: number) => {
    hit(t, 1);
    for (const f of [262, 392, 523]) note(t, f * k, f * k, len, 0.2);
    note(t, 131 * k, 131 * k, len, 0.3);
  };
  word(0.03, 1, 0.8);
  word(at(0.5), 1.122, 0.8);
  whoosh(at(1), 0.8, 0.3);
  word(at(1), 1.335, 0.9);
  play(boost, at(2), 0.45);
  whoosh(at(3), 0.3, 0.16);
  // The clock: a tick every second and, close to zero, on the half too; each one a little higher.
  const count = (zero: number, from: number) => {
    for (let s = from; s > 0; s--) {
      tick(at(zero - s / 2), 1180 - s * 70, 0.75);
      if (s <= 2) tick(at(zero - s / 2 + 0.25), 1180 - s * 70, 0.45);
    }
    whoosh(at(zero), 0.9, 0.18);
  };
  const out_ = (zero: number, v: number) => { // gone in a puff of snow, "missed", and the ice cracks under the stamp
    const z = at(zero), s = z + 0.33;
    hiss(z, 2400, 700, 0.5, 0.5 * v, 0.05);
    note(z, 196, 175, 0.16, 0.13 * v, 'square');
    note(z + 0.13, 147, 98, 0.34, 0.13 * v, 'square');
    hiss(s, 5200, 2600, 0.07, 0.6 * v, 0.002);
    note(s, 2900, 900, 0.07, 0.16 * v, 'square');
    note(s + 0.02, 5400, 5400, 0.14, 0.07 * v, 'sine');
  };
  count(5.5, 5);
  out_(5.5, 1.3);
  tick(at(6), 1110, 0.7);
  tick(at(6.25), 1110, 0.45);
  out_(6.5, 0.9);
  for (const b of [7, 7.5, 8, 8.5]) {
    tick(at(b), 1110, 0.7);
    out_(b + 0.25, 0.8);
  }
  count(10.5, 3);
  out_(10.5, 1.3);
  hit(at(11), 0.8);
  [784, 988, 1175, 1568, 1976].forEach((f, i) => note(at(11.25) + i * 0.09, f, f, i === 4 ? 0.7 : 0.2, 0.17)); // the gold medal
  whoosh(at(12), 0.6, 0.3);
  hit(at(12), 0.9);
  const b = await ctx.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1);
  let peak = 0;
  for (let i = 0; i < L.length; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const wav = new DataView(new ArrayBuffer(44 + L.length * 4)), text = (o: number, s: string) => [...s].forEach((c, i) => wav.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF'); wav.setUint32(4, 36 + L.length * 4, true); text(8, 'WAVEfmt '); wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 2, true);
  wav.setUint32(24, rate, true); wav.setUint32(28, rate * 4, true); wav.setUint16(32, 4, true); wav.setUint16(34, 16, true); text(36, 'data'); wav.setUint32(40, L.length * 4, true);
  const k = 0.89 / peak;
  for (let i = 0; i < L.length; i++) {
    wav.setInt16(44 + i * 4, L[i] * k * 32767, true);
    wav.setInt16(46 + i * 4, R[i] * k * 32767, true);
  }
  return { wav: new Uint8Array(wav.buffer) };
}

await Promise.all(actors.flatMap((a) => [a.solid.dressed(), a.ghost.dressed()]));
draw(0);
let file: Uint8Array | null = null, done = 0;
Object.assign(window, {
  trailer: {
    canvas, LENGTH, BAR, SHOTS,
    /** A moment, as it will look (run into from a little before). */
    see(t: number) { live = -1; for (let q = 6; q >= 0; q--) draw(Math.max(SHOTS[shotAt(t)].at * BAR, t - q / 60)); },
    async film() { live = -1; const b = await renderVideo(canvas, LENGTH, draw, (p) => (done = p), () => false); file = new Uint8Array(await b!.arrayBuffer()); done = 1; return file.length; },
    async sound() { file = (await sound()).wav; return file.length; },
    get done() { return done; },
    part(from: number, n: number) { let s = ''; const p = file!.subarray(from, from + n); for (let i = 0; i < p.length; i += 8192) s += String.fromCharCode(...p.subarray(i, i + 8192)); return btoa(s); },
  },
});
