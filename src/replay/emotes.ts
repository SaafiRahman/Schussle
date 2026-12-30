// Every emote side by side, to judge the movements (dev only: /replay/emotes.html on npm run dev; not in the
// build). Click one to see it big. Render-only.
import * as THREE from 'three';
import { CASE_POOL, LIVE_ITEMS, STREAK_ITEMS, randomLoadout } from '../cosmetics.ts';
import { EMOTES } from '../render/emotes.ts';
import { LOOK } from '../render/look.ts';
import { SkierView } from '../render/skierView.ts';

const APART = 60; // metres between them: each has their own camera and never sees the next
const canvas = document.querySelector('canvas')!, stage = document.getElementById('stage')!, names = document.getElementById('names')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.shadowMap.enabled = true;
renderer.setClearColor(0x9fd3ff);
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(LOOK.hemiSky, LOOK.hemiGround, 2));
const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
sun.position.set(3, 6, 5);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
const everything = new Set([...CASE_POOL, ...STREAK_ITEMS, ...LIVE_ITEMS].map((p) => p.key));

const skiers = EMOTES.map((e, i) => {
  const view = new SkierView(scene);
  const snow = new THREE.Mesh(new THREE.CircleGeometry(2.6, 48).rotateX(-Math.PI / 2), new THREE.MeshToonMaterial({ color: 0xffffff }));
  snow.position.set(i * APART, 0, 0);
  scene.add(snow);
  const name = document.createElement('button');
  name.textContent = e.name;
  name.addEventListener('click', () => (big = big === i ? null : i));
  names.append(name);
  return { e, view, name };
});
const dressAll = () => skiers.forEach((s) => s.view.wear(randomLoadout(everything)));
dressAll();

let big: number | null = null, speed = 1, angle = 0.35, t = 0, last = performance.now();
let held: number | null = null; // stopped at this moment of every emote (for taking pictures of them)
const pick = (id: string, set: (v: number) => void) => document.getElementById(id)!.addEventListener('click', (ev) => {
  const b = (ev.target as Element).closest('button');
  if (!b) return;
  b.parentElement!.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
  set(Number(b.dataset.v));
});
pick('speed', (v) => (speed = v));
pick('angle', (v) => (angle = v));
document.getElementById('outfit')!.addEventListener('click', dressAll);

function draw(now: number): void {
  requestAnimationFrame(draw);
  t += ((now - last) / 1000) * speed;
  last = now;
  const w = stage.clientWidth, h = stage.clientHeight, shown = skiers.filter((_, i) => big === null || big === i);
  const cols = big !== null ? 1 : w > h ? 4 : 2, rows = Math.ceil(shown.length / cols);
  names.style.gridTemplate = `repeat(${rows}, 1fr) / repeat(${cols}, 1fr)`;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) renderer.setSize(w, h, false);
  renderer.setScissorTest(true);
  skiers.forEach((s, i) => {
    s.name.hidden = !shown.includes(s);
    s.name.style.display = s.name.hidden ? 'none' : '';
    s.view.emote = { id: s.e.id, t: held ?? t, turn: 0 };
    s.view.update(i * APART, 0, 0, 0, 0, 0, 0, false, false, false, null, false);
  });
  shown.forEach((s, n) => {
    const cw = w / cols, ch = h / rows, x = (n % cols) * cw, y = h - (Math.floor(n / cols) + 1) * ch, at = skiers.indexOf(s) * APART;
    const far = Math.max(6.6, (6.6 * 0.8) / (cw / ch)); // (narrow boxes: further back)
    camera.aspect = cw / ch;
    camera.updateProjectionMatrix();
    camera.position.set(at + Math.sin(angle) * far, 1.7, Math.cos(angle) * far);
    camera.lookAt(at, 1.15, 0);
    renderer.setViewport(x, y, cw, ch);
    renderer.setScissor(x, y, cw, ch);
    renderer.render(scene, camera);
  });
}
requestAnimationFrame(draw);
(window as unknown as { emotes: unknown }).emotes = { hold: (at: number | null) => (held = at), angle: (a: number) => (angle = a), big: (i: number | null) => (big = i), list: EMOTES.map((e) => ({ id: e.id, length: e.length })) };
