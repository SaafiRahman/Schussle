// Game loop: loads today's track, runs the fixed 60 Hz simulation, renders interpolated between ticks.
import * as THREE from 'three';
import { CRASH, RACE, SIM } from './config.ts';
import { DT, GATE_MISSED, GATE_SKIPPED, copyState, createState, raceTime, speedOf, step } from './sim/skier.ts';
import { InputRecorder } from './sim/replay.ts';
import { createWorld, type World } from './sim/world.ts';
import type { Track } from './track/types.ts';
import { buildWorld } from './render/world.ts';
import { SkierView } from './render/skierView.ts';
import { ChaseCamera } from './render/chaseCamera.ts';
import { Input } from './input.ts';
import { Speedometer } from './speedometer.ts';
import { setupAdmin } from './admin.ts';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const hud = {
  timer: document.getElementById('timer')!,
  day: document.getElementById('day')!,
  gates: document.getElementById('gates')!,
  flash: document.getElementById('flash')!,
  split: document.getElementById('split')!,
  landing: document.getElementById('landing')!,
  debug: document.getElementById('debug')!,
  hint: document.getElementById('hint')!,
  finish: document.getElementById('finish')!,
  finishTime: document.getElementById('finish-time')!,
  finishDetail: document.getElementById('finish-detail')!,
  error: document.getElementById('error')!,
};

/** Today's date (local time until the daily reset time is decided), or ?date=YYYY-MM-DD. */
function wantedDate(): string {
  const q = new URLSearchParams(location.search).get('date');
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return q;
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function loadTrack(): Promise<Track> {
  const want = wantedDate();
  const res = await fetch(`/tracks/${want}.json`);
  if (res.ok && (res.headers.get('content-type') ?? '').includes('json')) return res.json();
  // No track for that day: fall back to the latest generated day before it (or the first one).
  const index = await fetch('/tracks/index.json').then((r) => (r.ok ? r.json() : { dates: [] }));
  const dates: string[] = index.dates ?? [];
  const pick = [...dates].reverse().find((d) => d <= want) ?? dates[0];
  if (!pick) throw new Error('No tracks found. Run: npm run gen');
  return fetch(`/tracks/${pick}.json`).then((r) => r.json());
}

const fmt = (t: number): string => t.toFixed(2);

async function main(): Promise<void> {
  const track = await loadTrack();
  const twist = track.settings.twist !== 'none' ? ` · ${track.settings.twist}` : '';
  hud.day.textContent = `${WEEKDAYS[track.settings.weekday]} ${track.date}${twist}`;
  start(createWorld(track));
  void setupAdmin(track.date);
}

function start(world: World): void {
  const track = world.track;
  const canvas = document.getElementById('game') as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const night = track.settings.twist === 'night';
  const fog = track.settings.twist === 'fog';
  const sky = new THREE.Color(night ? 0x1b2547 : fog ? 0xd5dde8 : 0x9fd3ff);
  scene.background = sky;
  scene.fog = fog ? new THREE.Fog(sky, 20, 140) : new THREE.Fog(sky, night ? 60 : 120, night ? 260 : 520);
  scene.add(new THREE.HemisphereLight(night ? 0x8aa0e0 : 0xdff1ff, 0x8aa4c8, night ? 0.9 : 1.6));
  const sun = new THREE.DirectionalLight(night ? 0xbcd0ff : 0xfff4e0, night ? 0.9 : 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 200 });
  scene.add(sun, sun.target);
  // At night the skier carries a headlamp.
  const lamp = new THREE.SpotLight(0xfff1c4, night ? 60 : 0, 70, 0.6, 0.5, 1.2);
  scene.add(lamp, lamp.target);

  const worldView = buildWorld(scene, world);
  const skierView = new SkierView(scene);
  const cam = new ChaseCamera(window.innerWidth / window.innerHeight, world);
  const speedo = new Speedometer(document.getElementById('speedo')!);

  const state = createState(world);
  const prev = createState(world);
  const recorder = new InputRecorder();
  const tumbleTicks = Math.round(CRASH.tumbleTime * SIM.tickRate);
  const totalGates = track.gates.length;
  let acc = 0;
  let flashUntil = 0;
  let splitUntil = 0;
  let landingUntil = 0;
  let seenLand = -1;
  let seenShortcuts = 0;
  let seenMissed = 0;
  let seenSplits = 0;
  let seenFalls = 0;
  let wasFalling = false;

  function restart(): void {
    copyState(state, createState(world));
    copyState(prev, state);
    recorder.reset();
    speedo.reset();
    acc = 0;
    seenMissed = seenSplits = seenFalls = 0;
    wasFalling = false;
    flashUntil = splitUntil = landingUntil = 0;
    seenLand = -1;
    seenShortcuts = 0;
    hud.landing.hidden = true;
    worldView.updateGates(state.gateResults);
    cam.snap(state.x, state.y, state.z, state.heading);
    hud.finish.hidden = true;
    hud.hint.hidden = false;
    hud.flash.hidden = true;
    hud.split.hidden = true;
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
      step(state, mask, world);
      if (prev.falling > 0 && state.falling === 0) copyState(prev, state); // respawned: don't blend the teleport
      speedo.tick(speedOf(state) - speedOf(prev), DT);
      acc -= DT;
      steps++;
    }
    if (steps === 8) acc = 0; // tab was hidden; don't fast-forward

    // Interpolate between the last two ticks for smooth rendering.
    const a = acc / DT;
    const x = prev.x + (state.x - prev.x) * a;
    const z = prev.z + (state.z - prev.z) * a;
    const y = prev.y + (state.y - prev.y) * a;
    let dh = state.heading - prev.heading;
    if (dh > Math.PI) dh -= 2 * Math.PI;
    if (dh < -Math.PI) dh += 2 * Math.PI;
    const heading = prev.heading + dh * a;
    const steer = prev.steer + (state.steer - prev.steer) * a;
    const speed = speedOf(state);
    const tumble = state.tumble > 0 ? 1 - state.tumble / tumbleTicks : 0;
    const blink = state.immune > 0 && Math.floor(now / 80) % 2 === 0;

    skierView.update(x, y, z, world.height(x, z), heading, steer, speed, state.tuck, state.carve, state.airborne, tumble, blink);
    cam.update(frameDt, x, y, z, state.vx, state.vz, heading);
    sun.position.set(x + 35, y + 30, z - 10);
    sun.target.position.set(x, y, z);
    lamp.position.set(x, y + 2.2, z);
    lamp.target.position.set(x + Math.sin(heading) * 20, y - 3, z + Math.cos(heading) * 20);
    worldView.updateGates(state.gateResults);

    // HUD: timer (red once a gate was missed), gate counter, penalty flash, split time.
    const running = (state.tick + a) / SIM.tickRate + state.missed * RACE.missedGatePenalty;
    hud.timer.textContent = fmt(state.finished ? raceTime(state) : state.started ? running : 0);
    hud.timer.classList.toggle('penalty', state.missed > 0);
    const done = state.gateResults.filter((r) => r !== 0).length;
    hud.gates.textContent = `Gates ${done}/${totalGates}`;
    if (state.falls > seenFalls) {
      seenFalls = state.falls;
      hud.flash.textContent = 'Fell off! Back to the last gate';
      hud.flash.hidden = false;
      flashUntil = now + 1600;
    }
    // Respawned: jump the camera instead of swooping back up the cliff.
    if (wasFalling && state.falling === 0) cam.snap(state.x, state.y, state.z, state.heading);
    wasFalling = state.falling > 0;
    if (state.missed > seenMissed) {
      seenMissed = state.missed;
      hud.flash.textContent = `+${RACE.missedGatePenalty} s missed gate`;
      hud.flash.hidden = false;
      flashUntil = now + 1200;
    }
    if (now > flashUntil) hud.flash.hidden = true;
    if (state.splits.length > seenSplits) {
      seenSplits = state.splits.length;
      hud.split.textContent = `Split ${seenSplits}   ${fmt(state.splits[seenSplits - 1])}`;
      hud.split.hidden = false;
      splitUntil = now + 2500;
    }
    if (now > splitUntil) hud.split.hidden = true;

    // Jump boost message.
    if (state.landTick !== seenLand) {
      seenLand = state.landTick;
      const kmh = Math.round(state.landGain * 3.6);
      if (kmh > 0) {
        hud.landing.textContent = `Jump boost +${kmh} km/h`;
        hud.landing.hidden = false;
        landingUntil = now + 1200;
      }
    }
    // Shortcut message: how many gates it lets you skip.
    if (state.shortcutsTaken !== seenShortcuts) {
      const fresh = state.shortcutsTaken & ~seenShortcuts;
      seenShortcuts = state.shortcutsTaken;
      const n = track.gates.filter((g) => g.shortcut !== undefined && fresh & (1 << g.shortcut)).length;
      if (n > 0) {
        hud.landing.textContent = `Shortcut! Skipped ${n} gate${n > 1 ? 's' : ''}`;
        hud.landing.hidden = false;
        landingUntil = now + 1800;
      }
    }
    if (now > landingUntil) hud.landing.hidden = true;

    speedo.update(speed, state.tuck);
    const flags = `${state.airborne ? 'AIR ' : ''}${state.tuck ? 'TUCK ' : ''}${state.carve ? 'CARVE ' : ''}${state.skidding ? 'SKID ' : ''}`;
    hud.debug.textContent = `${flags}${world.snowAt(x, z)}`;
    hud.hint.hidden = state.started;
    if (state.finished && hud.finish.hidden) showFinish();

    renderer.render(scene, cam.camera);
    requestAnimationFrame(frame);
  }

  function showFinish(): void {
    hud.finish.hidden = false;
    hud.finishTime.textContent = fmt(raceTime(state));
    hud.finishTime.classList.toggle('penalty', state.missed > 0);
    const missed = state.gateResults.filter((r) => r === GATE_MISSED).length;
    const lines = [`Skiing ${fmt(state.finishTime)} s`];
    if (missed > 0) {
      lines.push(`<span class="bad">${missed} missed gate${missed > 1 ? 's' : ''} +${fmt(missed * RACE.missedGatePenalty)} s</span>`);
    }
    if (state.crashes > 0) lines.push(`${state.crashes} crash${state.crashes > 1 ? 'es' : ''}`);
    if (state.falls > 0) lines.push(`${state.falls} fall${state.falls > 1 ? 's' : ''} off the edge`);
    const skipped = state.gateResults.filter((r) => r === GATE_SKIPPED).length;
    if (skipped > 0) lines.push(`Skipped ${skipped} gate${skipped > 1 ? 's' : ''} (shortcut)`);
    if (state.splits.length > 0) lines.push(`Splits: ${state.splits.map(fmt).join(' · ')}`);
    hud.finishDetail.innerHTML = lines.join('<br />');
  }

  requestAnimationFrame(frame);
  // Handy for debugging in the console: window.skidle.recorder.inputs etc.
  (window as unknown as { skidle: unknown }).skidle = { state, recorder, track, world, input };
}

main().catch((err: unknown) => {
  hud.error.hidden = false;
  hud.error.textContent = String(err instanceof Error ? err.message : err);
});
