// Game loop: fixed 60 Hz simulation, rendering interpolated between ticks.
import * as THREE from 'three';
import { SIM } from './config.ts';
import { DT, copyState, createState, speedOf, step } from './sim/skier.ts';
import { InputRecorder } from './sim/replay.ts';
import { height } from './sim/terrain.ts';
import { buildWorld } from './render/world.ts';
import { SkierView } from './render/skierView.ts';
import { ChaseCamera } from './render/chaseCamera.ts';
import { Input } from './input.ts';
import { Speedometer } from './speedometer.ts';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const sky = new THREE.Color(0x9fd3ff);
scene.background = sky;
scene.fog = new THREE.Fog(sky, 120, 520);
scene.add(new THREE.HemisphereLight(0xdff1ff, 0x8aa4c8, 1.6));
const sun = new THREE.DirectionalLight(0xfff4e0, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 200 });
scene.add(sun, sun.target);

buildWorld(scene);
const skierView = new SkierView(scene);
const cam = new ChaseCamera(window.innerWidth / window.innerHeight);

const hud = {
  timer: document.getElementById('timer')!,
  debug: document.getElementById('debug')!,
  hint: document.getElementById('hint')!,
  finish: document.getElementById('finish')!,
  finishTime: document.getElementById('finish-time')!,
};

const speedo = new Speedometer(document.getElementById('speedo')!);

const state = createState();
const prev = createState();
const recorder = new InputRecorder();
let acc = 0;

function restart(): void {
  copyState(state, createState());
  copyState(prev, state);
  recorder.reset();
  speedo.reset();
  acc = 0;
  cam.snap(state.x, height(state.x, state.z), state.z, state.heading);
  hud.finish.hidden = true;
  hud.hint.hidden = false;
}

const input = new Input(restart);

function resize(): void {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  cam.camera.aspect = window.innerWidth / window.innerHeight;
  cam.camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();
restart();

let last = performance.now();
function frame(now: number): void {
  const frameDt = Math.min((now - last) / 1000, 0.25);
  last = now;
  acc += frameDt;
  let steps = 0;
  while (acc >= DT && steps < 8) {
    copyState(prev, state);
    const mask = input.mask();
    if (state.started || mask !== 0) recorder.push(mask);
    step(state, mask);
    speedo.tick(speedOf(state) - speedOf(prev), DT);
    acc -= DT;
    steps++;
  }
  if (steps === 8) acc = 0; // tab was hidden; don't fast-forward

  // Interpolate between the last two ticks for smooth rendering.
  const a = acc / DT;
  const x = prev.x + (state.x - prev.x) * a;
  const z = prev.z + (state.z - prev.z) * a;
  const y = height(x, z);
  let dh = state.heading - prev.heading;
  if (dh > Math.PI) dh -= 2 * Math.PI;
  if (dh < -Math.PI) dh += 2 * Math.PI;
  const heading = prev.heading + dh * a;
  const steer = prev.steer + (state.steer - prev.steer) * a;
  const speed = speedOf(state);

  skierView.update(x, y, z, heading, steer, speed, state.tuck, state.carve);
  cam.update(frameDt, x, y, z, state.vx, state.vz, heading);
  sun.position.set(x + 35, y + 30, z - 10);
  sun.target.position.set(x, y, z);

  // HUD
  const shownTime = state.finished ? state.finishTime : state.started ? (state.tick + a) / SIM.tickRate : 0;
  hud.timer.textContent = shownTime.toFixed(2);
  speedo.update(speed, state.tuck);
  hud.debug.textContent = `${state.tuck ? 'TUCK ' : ''}${state.carve ? 'CARVE ' : ''}${state.skidding ? 'SKID ' : ''}slide ${Math.abs(state.slide).toFixed(1)} m/s`;
  hud.hint.hidden = state.started;
  if (state.finished && hud.finish.hidden) {
    hud.finish.hidden = false;
    hud.finishTime.textContent = state.finishTime.toFixed(2);
  }

  renderer.render(scene, cam.camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Handy for debugging in the console: window.skidle.recorder.inputs etc.
(window as unknown as { skidle: unknown }).skidle = { state, recorder };
