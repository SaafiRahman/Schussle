// Game loop: loads today's track, runs the fixed 60 Hz simulation, renders interpolated between ticks.
import * as THREE from 'three';
import { CAMERA, COUNTDOWN, CRASH, RACE, SIM, SPRAY } from './config.ts';
import { DT, GATE_MISSED, GATE_PASSED, GATE_SKIPPED, copyState, createState, raceTime, speedOf, step } from './sim/skier.ts';
import { InputRecorder } from './sim/replay.ts';
import { createWorld, newHit, type World } from './sim/world.ts';
import type { Track } from './track/types.ts';
import { buildWorld } from './render/world.ts';
import { SkierView } from './render/skierView.ts';
import { ChaseCamera } from './render/chaseCamera.ts';
import { Input } from './input.ts';
import { Speedometer } from './speedometer.ts';
import { adminEnabled, setupAdmin } from './admin.ts';
import { LOOK, skyTexture } from './render/look.ts';
import { SnowSpray } from './render/snowSpray.ts';
import { ICE_TRACKS, SkiTracks } from './render/skiTracks.ts';
import { Sound } from './audio.ts';
import { setupSettings } from './settings.ts';
import { loadBest, saveBest, type Best } from './best.ts';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const hud = {
  timer: document.getElementById('timer')!,
  best: document.getElementById('best')!,
  countdown: document.getElementById('countdown')!,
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
  const skyCols = night ? LOOK.night.sky : fog ? LOOK.fog.sky : LOOK.sky;
  const fogRange = night ? LOOK.night.fogRange : fog ? LOOK.fog.fogRange : LOOK.fogRange;
  scene.background = skyTexture(skyCols);
  scene.fog = new THREE.Fog(new THREE.Color(skyCols[2]), fogRange[0], fogRange[1]);
  scene.add(new THREE.HemisphereLight(LOOK.hemiSky, LOOK.hemiGround, night ? LOOK.night.hemiIntensity : LOOK.hemiIntensity));
  const sun = new THREE.DirectionalLight(night ? LOOK.night.sun : LOOK.sun, night ? LOOK.night.sunIntensity : LOOK.sunIntensity);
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
  const spray = new SnowSpray(scene, world);
  const skiTracks = new SkiTracks(scene, world);
  const iceTracks = new SkiTracks(scene, world, ICE_TRACKS); // thin scratches on ice instead of grooves
  const sound = new Sound();
  setupSettings(sound);
  let best: Best | null = loadBest(track);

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
  let seenCrashes = 0;
  let seenPassed = 0;
  let wasStarted = false;
  let goShown = false; // GO already shown for this run
  let airFrom = -1; // tick the current jump left the ground (-1 = on the ground)
  let lastAir = 0; // seconds in the air of the last jump
  // Countdown: the full 3-2-1 on the first run only; restarts flash GO when you set off.
  let countdownEnd = performance.now() + 3 * COUNTDOWN.step * 1000;
  let countdownShown = -1; // last number shown (3, 2, 1, 0 = GO)
  let goUntil = 0;
  let firstRun = true;

  function showCountdown(text: string, go: boolean): void {
    hud.countdown.textContent = text;
    hud.countdown.hidden = false;
    hud.countdown.classList.toggle('go', go);
    hud.countdown.classList.remove('pop');
    void hud.countdown.offsetWidth; // restart the pop animation
    hud.countdown.classList.add('pop');
  }

  function showBest(): void {
    hud.best.textContent = best ? `Best ${fmt(best.time)}` : '';
  }

  // Dev/admin only: ?at=<metres> starts that far down the course (to look at one section).
  const startAt = adminEnabled() ? Number(new URLSearchParams(location.search).get('at')) || 0 : 0;

  function restart(): void {
    copyState(state, createState(world));
    if (startAt > 0) {
      const at = world.routeAt(world.track.startS + startAt, newHit());
      state.x = at.x;
      state.z = at.z;
      state.y = world.height(at.x, at.z);
      state.heading = Math.atan2(at.dx, at.dz);
    }
    copyState(prev, state);
    recorder.reset();
    speedo.reset();
    acc = 0;
    seenMissed = seenSplits = seenFalls = seenCrashes = seenPassed = 0;
    wasFalling = wasStarted = goShown = false;
    airFrom = -1;
    spray.clear();
    skiTracks.clear();
    iceTracks.clear();
    if (!firstRun || performance.now() >= countdownEnd) {
      // A restart (or R during the first countdown) skips the 3-2-1.
      countdownEnd = 0;
      hud.countdown.hidden = true;
      firstRun = false;
    }
    showBest();
    hud.split.classList.remove('ahead', 'behind');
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
      const mask = now < countdownEnd ? 0 : input.mask(); // controls locked during the 3-2-1
      if (state.started || mask !== 0) recorder.push(mask);
      step(state, mask, world);
      if (prev.falling > 0 && state.falling === 0) copyState(prev, state); // respawned: don't blend the teleport
      speedo.tick(speedOf(state) - speedOf(prev), DT);
      // Ski tracks follow every tick (not every frame) so curves stay smooth at low frame rates.
      const onSnow = !state.airborne && state.tumble === 0 && state.falling === 0 && state.started;
      const onIce = world.snowAt(state.x, state.z) === 'ice';
      const trackIn = { x: state.x, z: state.z, heading: state.heading, carve: state.carveAmount, slide: state.slide };
      skiTracks.update({ ...trackIn, grounded: onSnow && !onIce });
      iceTracks.update({ ...trackIn, grounded: onSnow && onIce });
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
    const ground = world.height(x, z);
    skiTracks.commit();
    iceTracks.commit();
    const snowHere = world.snowAt(x, z);
    spray.update(frameDt, {
      x, y: ground, z, vx: state.vx, vz: state.vz, heading, steer,
      carve: state.carveAmount, slide: state.slide, speed,
      grounded: !state.airborne && state.tumble === 0 && state.falling === 0 && state.started && !state.finished,
      powder: snowHere === 'powder',
      ice: snowHere === 'ice',
    });
    sound.update({
      speed, carve: state.carveAmount, steer, skidding: state.skidding, grounded: !state.airborne && state.falling === 0,
      tuck: state.tuck, running: state.started && state.falling === 0,
    });
    if (state.airborne && airFrom < 0) airFrom = state.tick;
    if (!state.airborne && airFrom >= 0) {
      lastAir = (state.tick - airFrom) / SIM.tickRate;
      airFrom = -1;
    }
    // Crash: snow burst, shake, thump.
    if (state.crashes > seenCrashes) {
      seenCrashes = state.crashes;
      spray.burst(x, ground, z, state.vx, state.vz, 1);
      cam.shake(CAMERA.crashShake);
      sound.crash();
    }

    // Countdown (first run) and GO.
    if (countdownEnd > 0 && firstRun) {
      const left = (countdownEnd - now) / 1000;
      const n = left > 0 ? Math.ceil(left / COUNTDOWN.step) : 0;
      if (n !== countdownShown) {
        countdownShown = n;
        showCountdown(n > 0 ? String(n) : 'GO!', n === 0);
        sound.beep(n === 0);
        if (n === 0) {
          goShown = true;
          goUntil = now + COUNTDOWN.goTime * 1000;
          firstRun = false;
        }
      }
    }
    if (state.started && !wasStarted && !goShown) {
      goShown = true;
      // Setting off after a restart: a quick GO (no waiting).
      showCountdown('GO!', true);
      sound.beep(true);
      goUntil = now + COUNTDOWN.goTime * 1000 * 0.7;
    }
    wasStarted = state.started;
    if (!hud.countdown.hidden && now > goUntil && (countdownEnd === 0 || now >= countdownEnd)) hud.countdown.hidden = true;
    sun.position.set(x + LOOK.sunDir[0] * 60, y + LOOK.sunDir[1] * 60, z + LOOK.sunDir[2] * 60);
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
      sound.missed();
      hud.flash.textContent = `+${RACE.missedGatePenalty} s missed gate`;
      hud.flash.hidden = false;
      flashUntil = now + 1200;
    }
    if (now > flashUntil) hud.flash.hidden = true;
    const passed = state.gateResults.filter((r) => r === GATE_PASSED).length;
    if (passed > seenPassed) sound.gate();
    seenPassed = passed;
    if (state.splits.length > seenSplits) {
      seenSplits = state.splits.length;
      // Green if ahead of your personal best's split, red if behind.
      const t = state.splits[seenSplits - 1];
      const ref = best?.splits[seenSplits - 1];
      const diff = ref !== undefined ? t - ref : null;
      hud.split.textContent = `Split ${seenSplits}   ${fmt(t)}${diff !== null ? `   ${diff <= 0 ? '−' : '+'}${fmt(Math.abs(diff))}` : ''}`;
      hud.split.classList.toggle('ahead', diff !== null && diff <= 0);
      hud.split.classList.toggle('behind', diff !== null && diff > 0);
      if (diff !== null) sound.split(diff <= 0);
      hud.split.hidden = false;
      splitUntil = now + 2500;
    }
    if (now > splitUntil) hud.split.hidden = true;

    // Jump boost message.
    if (state.landTick !== seenLand) {
      seenLand = state.landTick;
      // Real jumps only (mogul hops land often and would shake all the time).
      if (state.landTick > 0 && state.started && lastAir >= CAMERA.landShakeMinAir) {
        const k = (state.landImpact - CAMERA.landShakeMin) / (CAMERA.landShakeFull - CAMERA.landShakeMin);
        if (k > 0) cam.shake(Math.min(1, k) * 0.8);
        if (snowHere !== 'ice' || SPRAY.iceMul > 0) spray.burst(x, ground, z, state.vx, state.vz, (snowHere === 'ice' ? SPRAY.iceMul : 1) * (0.3 + 0.7 * Math.min(1, state.landImpact / CAMERA.landShakeFull)));
        sound.land(Math.max(state.landImpact, 3));
      }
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
    hud.hint.hidden = state.started || now < countdownEnd || !hud.countdown.hidden;
    if (state.finished && hud.finish.hidden) showFinish();

    renderer.render(scene, cam.camera);
    requestAnimationFrame(frame);
  }

  function showFinish(): void {
    hud.finish.hidden = false;
    hud.finishTime.textContent = fmt(raceTime(state));
    hud.finishTime.classList.toggle('penalty', state.missed > 0);
    const time = raceTime(state);
    const prevBest = best;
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
    // Personal best (saved on this device).
    if (!prevBest || time < prevBest.time) {
      best = { time, splits: state.splits.slice() };
      saveBest(track, best);
      lines.unshift(prevBest ? `<span class="good">New personal best! −${fmt(prevBest.time - time)}</span>` : '<span class="good">Personal best!</span>');
      sound.finish(true);
    } else {
      lines.unshift(`<span class="bad">+${fmt(time - prevBest.time)}</span> vs best ${fmt(prevBest.time)}`);
      sound.finish(false);
    }
    showBest();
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
