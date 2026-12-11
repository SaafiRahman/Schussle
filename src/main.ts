// Game loop: loads today's track, runs the fixed 60 Hz simulation, renders interpolated between ticks.
import * as THREE from 'three';
import { AUDIO, CAMERA, COUNTDOWN, CRASH, GHOST, SIM, SPRAY } from './config.ts';
import { DT, GATE_PASSED, copyState, createState, raceTime, speedOf, step } from './sim/skier.ts';
import { InputRecorder, decodeRLE, encodeRLE } from './sim/replay.ts';
import { createWorld, newHit, type World } from './sim/world.ts';
import type { Track, Weather } from './track/types.ts';
import { buildWorld } from './render/world.ts';
import { SkierView } from './render/skierView.ts';
import { ChaseCamera } from './render/chaseCamera.ts';
import { Input } from './input.ts';
import { Speedometer } from './speedometer.ts';
import { adminEnabled, setupAdmin } from './admin.ts';
import { setupLeaderboard, typing } from './leaderboard.ts';
import { Snowfall, weatherLook } from './render/weather.ts';
import { weatherLabel, weatherOf } from './track/weather.ts';
import { gameDate } from './net/online.ts';
import { LOOK, skyTexture } from './render/look.ts';
import { SnowSpray } from './render/snowSpray.ts';
import { ICE_TRACKS, SkiTracks } from './render/skiTracks.ts';
import { Sound } from './audio.ts';
import { setupSettings } from './settings.ts';
import { loadBest, saveBest, type Best } from './best.ts';
import { Ghost, progressOf, simulate } from './ghost.ts';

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
  gap: document.getElementById('gap')!,
  void: document.getElementById('void')!,
  post: document.getElementById('post')!,
  respawn: document.getElementById('respawn')!,
  replay: document.getElementById('replay')!,
  watchBest: document.getElementById('watch-best')!,
  finishLabel: document.querySelector('#finish .label')!,
};

/** Today's mountain (days change at midnight US Eastern, worldwide), or ?date=YYYY-MM-DD. */
function wantedDate(): string {
  const q = new URLSearchParams(location.search).get('date');
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return q;
  return gameDate();
}

/** Dev only: ?weather=blizzard,fog,night previews any weather (looks only; the course keeps its own snow). */
function previewWeather(): Weather | null {
  const q = adminEnabled() ? new URLSearchParams(location.search).get('weather') : null;
  if (q === null) return null;
  const p = q.split(',');
  return { snowfall: p.includes('blizzard') ? 'blizzard' : p.includes('snow') ? 'snow' : 'none', fog: p.includes('fog'), night: p.includes('night') };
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
  const conditions = weatherLabel(weatherOf(track));
  hud.day.textContent = `${WEEKDAYS[track.settings.weekday]} ${track.date}${conditions ? ` · ${conditions}` : ''}`;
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
  // The day's weather: sky, fog and light (combinations allowed), and falling snow.
  const weather = previewWeather() ?? weatherOf(track);
  const night = weather.night;
  const wl = weatherLook(weather);
  scene.background = skyTexture(wl.sky);
  scene.fog = new THREE.Fog(new THREE.Color(wl.sky[2]), wl.fogRange[0], wl.fogRange[1]);
  scene.add(new THREE.HemisphereLight(LOOK.hemiSky, LOOK.hemiGround, wl.hemiIntensity));
  const sun = new THREE.DirectionalLight(wl.sun, wl.sunIntensity);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, near: 1, far: 200 });
  scene.add(sun, sun.target);
  // At night the skier carries a headlamp.
  const lamp = new THREE.SpotLight(0xfff1c4, night ? 60 : 0, 70, 0.6, 0.5, 1.2);
  scene.add(lamp, lamp.target);

  const snowfall = weather.snowfall === 'none' ? null : new Snowfall(scene, weather.snowfall, night, matchMedia('(pointer: coarse)').matches);
  const worldView = buildWorld(scene, world);
  const skierView = new SkierView(scene);
  const cam = new ChaseCamera(window.innerWidth / window.innerHeight, world);
  const speedo = new Speedometer(document.getElementById('speedo')!);
  const spray = new SnowSpray(scene, world);
  const skiTracks = new SkiTracks(scene, world);
  const iceTracks = new SkiTracks(scene, world, ICE_TRACKS); // thin scratches on ice instead of grooves
  const sound = new Sound();
  sound.setWeatherWind(weather.snowfall === 'blizzard' ? AUDIO.blizzardWind : weather.snowfall === 'snow' ? AUDIO.snowWind : 0);
  let best: Best | null = loadBest(track);
  const leaderboard = setupLeaderboard(track, () => best);
  // Ghost of your best run. Its inputs are replayed once on load to check they still reproduce
  // the saved time (they won't if the physics were tuned since); if not, no ghost.
  const ghost = new Ghost(scene, world);
  let bestInputs: number[] | null = null;
  function useBestInputs(rle: number[] | undefined, time: number): void {
    bestInputs = null;
    if (!rle) return;
    const inputs = decodeRLE(rle);
    const check = simulate(world, inputs);
    if (check.finished && raceTime(check) === time) {
      bestInputs = inputs;
      ghost.load(inputs);
    } else console.warn(`Saved best run no longer replays to ${time} s (got ${check.finished ? raceTime(check) : 'no finish'}): no ghost`);
  }
  if (best) useBestInputs(best.inputs, best.time);
  try {
    ghost.visible = localStorage.getItem('skidle.ghost') !== '0';
  } catch {
    /* storage blocked: ghost on */
  }
  setupSettings(sound, {
    ghost: ghost.visible,
    onGhost: (on) => {
      ghost.visible = on;
      try {
        localStorage.setItem('skidle.ghost', on ? '1' : '0');
      } catch {
        /* ignore */
      }
    },
  });
  // Watching a replay of your best run: its inputs drive the sim instead of the controls.
  let replay: number[] | null = null;
  let replayIndex = 0;
  let youProgress = 0; // furthest you've got down the course this run (for the gap readout)
  let gapAt = 0;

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
  let seenRespawns = 0;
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
    replay = null;
    hud.replay.hidden = true;
    ghost.hidden = false;
    ghost.reset();
    youProgress = 0;
    hud.gap.hidden = true;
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
    seenMissed = seenSplits = seenFalls = seenCrashes = seenPassed = seenRespawns = 0;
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
    worldView.updateGates(state.gateResults, state.nextGate, state.voided, performance.now());
    cam.snap(state.x, state.y, state.z, state.heading);
    hud.finish.hidden = true;
    hud.hint.hidden = false;
    hud.flash.hidden = true;
    hud.split.hidden = true;
  }

  const input = new Input(restart);

  /** Watch your best run play back (P, or the button on the finish screen). R goes back to skiing. */
  function watchBest(): void {
    if (!bestInputs) return;
    restart();
    replay = bestInputs;
    replayIndex = 0;
    ghost.hidden = true;
    hud.hint.hidden = true;
    hud.replay.textContent = `REPLAY · Best run ${fmt(best ? best.time : 0)}`;
    hud.replay.hidden = false;
  }
  hud.watchBest.addEventListener('click', () => watchBest());
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'KeyP' || e.repeat || hud.finish.hidden || typing(e)) return;
    if (bestInputs) watchBest();
    else {
      hud.flash.textContent = 'No replay saved yet: finish a run first';
      hud.flash.hidden = false;
      flashUntil = performance.now() + 1600;
    }
  });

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
      let mask: number;
      if (replay) mask = replayIndex < replay.length ? replay[replayIndex++] : 0;
      else mask = now < countdownEnd ? 0 : input.mask(); // controls locked during the 3-2-1
      const racing = state.started || mask !== 0;
      if (racing && !state.finished && !replay) recorder.push(mask);
      if (racing) ghost.tick(); // the ghost moves one tick for each of yours, from your first input
      step(state, mask, world);
      if (state.started && !state.finished) youProgress = Math.max(youProgress, progressOf(world, state));
      // Respawned (fell off, or back to the last gate): don't blend the teleport.
      if ((prev.falling > 0 && state.falling === 0) || state.respawns > prev.respawns) copyState(prev, state);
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
    ghost.render(a, now, x, z);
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
    worldView.updateGates(state.gateResults, state.nextGate, state.voided, now);

    // HUD: timer, gate counter, missed-gate flash, split time.
    const running = (state.tick + a) / SIM.tickRate;
    hud.timer.textContent = fmt(state.finished ? raceTime(state) : state.started ? running : 0);
    // Live gap to your best run (a few times a second, so it's readable).
    if (now >= gapAt) {
      gapAt = now + GHOST.gapEvery * 1000;
      const gap = replay ? null : ghost.gap(state, youProgress);
      hud.gap.hidden = gap === null;
      if (gap !== null) {
        hud.gap.textContent = `${gap <= 0 ? '−' : '+'}${fmt(Math.abs(gap))}`;
        hud.gap.classList.toggle('ahead', gap <= 0);
        hud.gap.classList.toggle('behind', gap > 0);
      }
    }
    const done = state.nextGate;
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
      // Every gate is mandatory: a miss voids the run until you go back to the last gate.
      seenMissed = state.missed;
      sound.missed();
      if (!state.finished) {
        hud.void.innerHTML = `Missed gate ${state.nextGate + 1}: run void` +
          '<small class="keys">Backspace: back to last gate · R: restart</small><small class="touch">Tap ⚑ to go back to the last gate</small>';
      }
    }
    hud.void.hidden = !state.voided || state.finished;
    hud.respawn.classList.toggle('urgent', state.voided && !state.finished);
    if (state.respawns > seenRespawns) {
      seenRespawns = state.respawns;
      cam.snap(state.x, state.y, state.z, state.heading);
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
      if (fresh !== 0) {
        hud.landing.textContent = 'Shortcut!';
        hud.landing.hidden = false;
        landingUntil = now + 1800;
      }
    }
    if (now > landingUntil) hud.landing.hidden = true;

    speedo.update(speed, state.tuck);
    const flags = `${state.airborne ? 'AIR ' : ''}${state.tuck ? 'TUCK ' : ''}${state.carve ? 'CARVE ' : ''}${state.skidding ? 'SKID ' : ''}`;
    hud.debug.textContent = `${flags}${world.snowAt(x, z)}`;
    hud.hint.hidden = state.started || now < countdownEnd || !hud.countdown.hidden || replay !== null;
    if (state.finished && hud.finish.hidden) showFinish();

    snowfall?.update(cam.camera, frameDt);
    renderer.render(scene, cam.camera);
    requestAnimationFrame(frame);
  }

  function showFinish(): void {
    hud.finish.hidden = false;
    hud.post.innerHTML = '';
    hud.gap.hidden = true;
    hud.finishLabel.textContent = replay ? 'REPLAY' : state.voided ? 'VOID' : 'FINISH';
    hud.finishTime.classList.toggle('penalty', state.voided);
    hud.finishTime.textContent = fmt(raceTime(state));
    const time = raceTime(state);
    const prevBest = best;
    if (state.voided) {
      // Missed a gate and didn't go back: the run doesn't count.
      hud.finishDetail.innerHTML = `<span class="bad">Missed gate ${state.nextGate + 1}: this run doesn't count</span><br />Every gate must be passed. Backspace (or ⚑) after a miss takes you back to the last gate.`;
      hud.watchBest.hidden = bestInputs === null;
      sound.finish(false);
      return;
    }
    const lines: string[] = [`All ${totalGates} gates`];
    if (state.respawns > 0) lines.push(`Went back to the last gate ${state.respawns}×`);
    if (state.crashes > 0) lines.push(`${state.crashes} crash${state.crashes > 1 ? 'es' : ''}`);
    if (state.falls > 0) lines.push(`${state.falls} fall${state.falls > 1 ? 's' : ''} off the edge`);
    const shortcuts = track.shortcuts.filter((_, i) => state.shortcutsTaken & (1 << i)).length;
    if (shortcuts > 0) lines.push(`Took ${shortcuts} shortcut${shortcuts > 1 ? 's' : ''}`);
    if (state.splits.length > 0) lines.push(`Splits: ${state.splits.map(fmt).join(' · ')}`);
    if (replay) {
      // Watching a replay: nothing to save. It must land on exactly the saved time.
      lines.unshift(prevBest && time === prevBest.time ? 'Your best run' : '<span class="bad">Replay drifted from the saved time</span>');
      hud.finishDetail.innerHTML = lines.join('<br />');
      hud.watchBest.hidden = false;
      hud.replay.hidden = true; // the finish panel says REPLAY now
      return;
    }
    // Personal best (saved on this device), with the run's inputs so it can be replayed. The
    // inputs are checked first: replaying them must give exactly the same time.
    if (startAt > 0) {
      lines.unshift('Practice start (?at=): not saved');
    } else if (!prevBest || time < prevBest.time || bestInputs === null) {
      // (A saved best without a replay, from before replays existed or from older physics,
      // is replaced by the next finished run so you get a ghost.)
      const inputs = recorder.inputs.slice();
      const check = simulate(world, inputs);
      const ok = check.finished && raceTime(check) === time;
      if (ok) console.info(`Replay check: ${inputs.length} ticks reproduce ${time} s exactly`);
      else console.error(`Replay check FAILED: run ${time} s, replay ${check.finished ? raceTime(check) : 'did not finish'}`);
      best = { time, splits: state.splits.slice(), inputs: ok ? encodeRLE(inputs) : undefined };
      saveBest(track, best);
      useBestInputs(best.inputs, time);
      lines.unshift(!prevBest || time >= prevBest.time
        ? `<span class="good">Personal best!</span>${prevBest ? ' (your old best had no replay)' : ''}`
        : `<span class="good">New personal best! −${fmt(prevBest.time - time)}</span>`);
      sound.finish(true);
    } else {
      lines.unshift(`<span class="bad">+${fmt(time - prevBest.time)}</span> vs best ${fmt(prevBest.time)}`);
      sound.finish(false);
    }
    showBest();
    hud.finishDetail.innerHTML = lines.join('<br />');
    hud.watchBest.hidden = bestInputs === null;
    if (startAt === 0) leaderboard.finished();
  }

  requestAnimationFrame(frame);
  // Handy for debugging in the console: window.skidle.recorder.inputs etc.
  (window as unknown as { skidle: unknown }).skidle = { state, recorder, track, world, input, ghost, watchBest };
}

main().catch((err: unknown) => {
  hud.error.hidden = false;
  hud.error.textContent = String(err instanceof Error ? err.message : err);
});
