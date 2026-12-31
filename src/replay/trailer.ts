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
interface Shot { at: number; len: number; from: number; rate: number; who: number[]; ghost?: number[]; cam: Cam; out?: { who: number; t: number }; words?: (g: CanvasRenderingContext2D, t: number, len: number) => void; stage?: { who: number; tick: number; emote: string; from: number } }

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
function place(a: Who, tick: number): At {
  const f = a.r.frames, t = Math.max(0, Math.min(f.length - 2, tick - a.late * clamp((tick - 5) / 60))), i = Math.floor(t), k = t - i;
  const m = (v: Float32Array) => v[i] + (v[i + 1] - v[i]) * k;
  let dh = f.heading[i + 1] - f.heading[i];
  if (dh > Math.PI) dh -= 2 * Math.PI;
  if (dh < -Math.PI) dh += 2 * Math.PI;
  const heading = f.heading[i] + dh * k, x = m(f.x), z = m(f.z), side = a.side * ease(tick / 40);
  const nx = x - Math.cos(heading) * side, nz = z + Math.sin(heading) * side;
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

function clock(t: number, left: number): void { // the match's clock: white with a red last second
  const s = Math.max(0, left), text = `0:0${Math.ceil(s)}`, beat = 1 + 0.14 * Math.exp(-((Math.ceil(s) - s) * 9));
  g.save();
  g.translate(W / 2, 330);
  g.scale(beat * pop(t / 0.2), beat * pop(t / 0.2));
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
/** A knockout: the clock runs out on the first beats, then the name and the stamp. */
const cut = (who: number, words: string, bg = '#fff') => (_g: CanvasRenderingContext2D, t: number) => {
  clock(t, BAR / 2 - t);
  plate(words, 560, 180, t, { bg });
  outPlate(CAST[who].name, CAST[who].colour, t - BAR / 2);
};
const END = 924; // where the last two race
const KO = (BAR / 2) * 0.9 * RATE; // ticks into a knockout shot at which they're out
const SHOTS: Shot[] = [
  // Multiplayer / is / here: see slam().
  { at: 0, len: 0.5, from: 1000, rate: 0.7, who: [2], cam: ride([2], [5.6, 1.8, 1.1], [4.8, 1, 1.1], [56, 54], 2.2, Infinity, true) },
  { at: 0.5, len: 0.5, from: 380, rate: 0.7, who: [1], cam: ride([1], [5.4, -1.6, 1.1], [4.6, -0.8, 1.1], [56, 54], 2.5, Infinity, true) },
  { at: 1, len: 1, from: 60, rate: 1, who: ALL, cam: ride([0, 3], [7.5, 2.6, 2], [9.5, 1, 2.8], [58, 62], 3) },
  { at: 2, len: 1, from: 722, rate: 0.62, who: ALL, cam: ride([0, 1, 2, 3], [9.5, -3.5, 0.6], [8, -4.5, 0.4], [62, 58], 2), words: (_g, t) => { plate('8 players', 390, 230, t, { rot: -4 }); plate('one mountain', 620, 210, t - BAR / 4, { rot: -4, bg: '#fff' }); } },
  { at: 3, len: 1, from: 330, rate: 0.9, who: ALL, cam: ride([0, 1, 2], [9, 1.4, 1.7], [7, -0.6, 1.8], [60, 56], 2.3), words: (_g, t) => { plate('Everyone races', 390, 190, t, white); plate('at once', 610, 240, t - BAR / 4); } },
  { at: 4, len: 1, from: 256, rate: 0.9, who: [0, 1, 2, 4, 6, 7], out: { who: 7, t: BAR / 2 }, cam: ride([7], [4.6, 2.6, 1.6], [4.2, 1.4, 1.5], [54, 50], 1.6, 256 + KO), words: cut(7, 'Every round') },
  { at: 5, len: 1, from: 600, rate: 0.9, who: [0, 1, 2, 5], out: { who: 5, t: BAR / 2 }, cam: ride([5], [4.2, -3.4, 1.7], [4.2, -2, 1.5], [54, 50], 1.6, 600 + KO), words: cut(5, 'the slowest') },
  { at: 6, len: 1, from: 860, rate: 0.9, who: [0, 3], out: { who: 3, t: BAR / 2 }, cam: ride([3], [4, 3.6, 1.6], [4, 2.2, 1.5], [54, 50], 1.6, 860 + KO), words: cut(3, 'is out', YELLOW) },
  { at: 7, len: 1, from: 50, rate: 1, who: [0, 1], cam: ride([0, 1], [5.5, 1.6, 1.3], [6.5, -0.4, 1.8], [56, 58], 2.3), words: (_g, t) => { plate('Down to', 390, 200, t, white); plate('the last two', 610, 240, t - BAR / 4); } },
  { at: 8, len: 1, from: END, rate: 0.55, who: [0, 1], cam: ride([0, 1], [-10, 0.4, 3], [-7.5, -0.6, 2.2], [58, 56], 2), words: (_g, t) => plate('Last one left', 390, 210, t, white) },
  { at: 9, len: 1, from: END + 152, rate: 0.75, who: [0, 1], cam: ride([0, 1], [8, -1.2, 1.4], [6.6, 0.6, 1.4], [54, 50], 2), words: (_g, t) => { plate('Last one left', 390, 210, 9, white); plate('wins', 650, 290, t); } },
  { at: 10, len: 1, from: 0, rate: 0, who: [0], stage: { who: 0, tick: 0, emote: 'fist-pump', from: 0.3 }, cam: round(0, 0, 0.45, 0.1, 4.6, 1.2, 44, 1.45), words: (_g, t) => plate('Winner', 390, 290, t) },
  { at: 11, len: 1, from: 480, rate: 0.9, who: ALL, cam: ride([0, 1, 2, 3], [4, 8.5, 2.6], [1, 7.5, 2.2], [60, 56], 2.2), words: (_g, t) => { plate('With friends', 390, 210, t, white); plate('or strangers', 610, 230, t - BAR / 4); } },
  { at: 12, len: 2, from: 150, rate: 1, who: ALL, cam: ride([0, 1, 2, 3], [-13, 5, 7.5], [-16, -3, 9], [56, 60], 1), words: (_g, t, len) => endCard(t, len) },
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
  for (const [, hit] of SLAMS) {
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
const LENGTH = 14 * BAR;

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
  if (s.at === 3 || s.at === 8) for (const j of s.who) label(actors[j], tick, 1);
  s.words?.(g, t, len);
  slam(time);
  const flash = i === 2 ? 0.8 - t / 0.3 : 0.35 - t / 0.2; // a white blink on the cuts, a big one when the ghosts turn real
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
  const parts: Record<string, [number, number][]> = {
    pad: [[0, 0.9], [1, 0.5], [8, 1.5], [9, 0.8], [10, 0.5]],
    arp: [[0, 0], [1, 0.6], [8, 1.4], [9, 0.75], [10, 0.6]],
    bass: [[0, 0], [1, 0.75], [8, 0], [9, 0.5], [10, 0.75]],
    kick: [[0, 0], [1, 0.85], [8, 0], [9, 0.7], [10, 0.85]],
    drums: [[0, 0], [1, 0.7], [8, 0], [10, 0.7]],
    lead: [[0, 0], [1, 0.75], [4, 0.45], [8, 0.45], [10, 0.75]],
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
  const [thud, boost, land] = await Promise.all(['boost-thud-fast.wav', 'boost-rocket.wav', 'crash-flop.wav'].map(load));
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
  const tick = (t: number, hz: number) => {
    const o = ctx.createOscillator(), k = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = hz;
    k.gain.setValueAtTime(0.35, t);
    k.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(k).connect(out);
    o.start(t);
    o.stop(t + 0.15);
  };
  const boom = (t: number, v: number) => { // the hit under each word
    const o = ctx.createOscillator(), k = ctx.createGain(), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), q = ctx.createGain();
    o.frequency.setValueAtTime(170, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.22);
    k.gain.setValueAtTime(v, t);
    k.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
    o.connect(k).connect(out);
    o.start(t);
    o.stop(t + 0.8);
    s.buffer = noise;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(7000, t);
    f.frequency.exponentialRampToValueAtTime(300, t + 0.35);
    q.gain.setValueAtTime(v * 0.6, t);
    q.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    s.connect(f).connect(q).connect(out);
    s.start(t);
    s.stop(t + 0.45);
  };
  boom(0, 1);
  play(thud, 0, 0.9);
  boom(at(0.5), 1);
  play(thud, at(0.5), 0.9);
  whoosh(at(1), 0.8, 0.45);
  boom(at(1), 1.3);
  play(thud, at(1), 1);
  play(boost, at(2), 0.45);
  for (const b of [3, 4, 5, 6]) whoosh(at(b), 0.3, 0.16);
  for (const b of [4, 5, 6]) {
    tick(at(b), 880);
    tick(at(b) + BAR / 4, 880);
    play(land, at(b) + BAR / 2, 0.8);
    play(thud, at(b) + BAR / 2 + 0.33, 0.9, 1.2);
  }
  boom(at(7), 0.8);
  whoosh(at(8), 0.5, 0.2);
  whoosh(at(10), 1.6, 0.5);
  boom(at(10), 1);
  whoosh(at(11), 0.3, 0.16);
  whoosh(at(12), 0.6, 0.3);
  boom(at(12), 1);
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
