// Game loop: loads today's track, runs the fixed 60 Hz simulation, renders interpolated between ticks.
// Screens (index.html, "Sunny dock" design): menu, race (with countdown, void and replay states),
// finish, leaderboard, pause and settings.
import * as THREE from 'three';
import { AUDIO, CAMERA, COSMETICS, COUNTDOWN, CRASH, GHOST, SIM, SPRAY, UI } from './config.ts';
import { DT, GATE_PASSED, copyState, createState, raceTime, speedOf, step, type SkierState } from './sim/skier.ts';
import { InputRecorder, decodeRLE, encodeRLE } from './sim/replay.ts';
import { createWorld, newHit, type World } from './sim/world.ts';
import type { Track, Weather } from './track/types.ts';
import { buildWorld } from './render/world.ts';
import { SkierView } from './render/skierView.ts';
import { ChaseCamera } from './render/chaseCamera.ts';
import { Input } from './input.ts';
import { Speedometer, type SpeedoMode } from './speedometer.ts';
import { adminEnabled, setupAdmin } from './admin.ts';
import { nameCounter, setupLeaderboard, typing } from './leaderboard.ts';
import { Snowfall, weatherLook } from './render/weather.ts';
import { weatherLabel, weatherOf } from './track/weather.ts';
import { gameDate, msToReset } from './net/online.ts';
import { dayNumber, mountainName } from './track/names.ts';
import { LOOK, skyTexture } from './render/look.ts';
import { SnowSpray } from './render/snowSpray.ts';
import { ICE_TRACKS, SkiTracks } from './render/skiTracks.ts';
import { Sound } from './audio.ts';
import { setupSettings } from './settings.ts';
import { loadBest, saveBest, type Best } from './best.ts';
import { Ghost, progressOf, simulate } from './ghost.ts';
import { setupCustomize } from './customize.ts';
import { trailPaint, type Loadout } from './cosmetics.ts';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const GEAR = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M19.4 13a7.5 7.5 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.6 7.6 0 0 0-1.7-1L15 3.3h-4l-.4 2.6a7.6 7.6 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.5 7.5 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.6 7.6 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z" transform="translate(-1 0)"/></svg>';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const hud = {
  root: $('hud'),
  timer: $('timer'),
  gates: $('gates'),
  gatesPhone: $('gates-phone'),
  gapline: $('gapline'),
  gap: $('gap'),
  gapRef: $('gap-ref'),
  split: $('split'),
  popup: $('popup'),
  voidBanner: $('void-banner'),
  voidNote: $('void-note'),
  voidBack: $('void-back'),
  flash: $('flash'),
  countdown: $('countdown'),
  cdName: $('cd-name'),
  cdNum: $('cd-num'),
  cdDots: $('cd-dots'),
  cdGhost: $('cd-ghost'),
  cdHint: $('cd-hint'),
  cdSteer: $('cd-steer'),
  landing: $('landing'),
  hint: $('hint'),
  debug: $('debug'),
  error: $('error'),
  menuBest: $('menu-best'),
  menuRank: $('menu-rank'),
  menuRankStat: $('menu-rank-stat'),
  menuName: $('menu-name'),
  menuInfo: $('menu-info'),
  finishLabel: $('finish-label'),
  finishTime: $('finish-time'),
  finishBadges: $('finish-badges'),
  finishNote: $('finish-note'),
  finishCard: $('finish-card'),
  finishSplits: $('finish-splits'),
  finishFoot: $('finish-foot'),
  finishCtaLabel: $('finish-cta-label'),
  finishCtaKey: $('finish-cta-key'),
  finishAnon: $('finish-anon'),
  finishAnonSep: $('finish-anon-sep'),
  finishWatch: $('finish-watch'),
  finishWatchLabel: $('finish-watch-label'),
  finishWatchSep: $('finish-watch-sep'),
  finishBoard: $('finish-board'),
  finishBoardSep: $('finish-board-sep'),
  nameCard: $<HTMLFormElement>('name-card'),
  nameInput: $<HTMLInputElement>('name-input'),
  nameErr: $('name-err'),
  pauseLabel: $('pause-label'),
  pauseTime: $('pause-time'),
  pauseGap: $('pause-gap'),
  replayWho: $('replay-who'),
  replayPlay: $('replay-play'),
  replayTrack: $('replay-track'),
  replayFill: $('replay-fill'),
  replayKnob: $('replay-knob'),
  replayTicks: $('replay-ticks'),
  replayTime: $('replay-time'),
  replaySpeed: $('replay-speed'),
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
const signed = (d: number): string => `${d <= 0 ? '−' : '+'}${fmt(Math.abs(d))}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const badge = (cls: string, text: string, id = '') => `<span class="badge ${cls}"${id ? ` id="${id}"` : ''}>${text}</span>`;
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage blocked: lasts this visit only */
  }
};
const stored = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

async function main(): Promise<void> {
  const track = await loadTrack();
  start(createWorld(track));
  void setupAdmin(track.date);
}

/** Fills the menu's title block: day, difficulty pips, mountain name, course facts. */
function fillMenu(track: Track, mountain: string): void {
  const s = track.settings;
  $('menu-day').textContent = `DAY ${dayNumber(track.date, UI.dayOne)} · ${WEEKDAYS[s.weekday].toUpperCase()}`;
  const labels = UI.difficultyLabels;
  const pips = Math.min(labels.length, Math.max(1, Math.floor(s.difficulty * labels.length) + 1));
  const label = s.weekday === 0 ? 'CHAOS' // Sunday is chaos day
    : labels[pips - 1];
  $('menu-diff').innerHTML = `<span class="pips">${labels.map((_, i) => `<i class="${i < pips ? 'on' : ''}"></i>`).join('')}</span>${label}`;
  $('menu-mountain').textContent = mountain;
  $('race-name').textContent = mountain;
  hud.cdName.textContent = mountain;
  document.title = `Schussle · ${mountain}`;
}

type Mode = 'menu' | 'race' | 'finish' | 'board' | 'pause' | 'settings' | 'customize';
type FinishKind = 'void' | 'practice' | 'first' | 'best' | 'slower';

function start(world: World): void {
  const track = world.track;
  const canvas = $<HTMLCanvasElement>('game');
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
  const skierView = new SkierView(scene, { height: (x, z) => world.height(x, z) });
  const cam = new ChaseCamera(window.innerWidth / window.innerHeight, world);
  const speedo = new Speedometer($('speedo'));
  const spray = new SnowSpray(scene, world);
  const skiTracks = new SkiTracks(scene, world);
  const iceTracks = new SkiTracks(scene, world, ICE_TRACKS); // thin scratches on ice instead of grooves
  // Cosmetics: the outfit on the skier and the colour of your trail (looks only).
  const dressUp = (l: Loadout) => {
    skierView.wear(l);
    skiTracks.setPaint(trailPaint(l.trail));
  };
  const customizer = setupCustomize(dressUp);
  dressUp(customizer.loadout());
  const sound = new Sound();
  sound.setWeatherWind(weather.snowfall === 'blizzard' ? AUDIO.blizzardWind : weather.snowfall === 'snow' ? AUDIO.snowWind : 0);
  let best: Best | null = loadBest(track);
  const debugOn = adminEnabled(); // AIR/TUCK/snow readout, dev only
  hud.debug.hidden = !debugOn;
  document.querySelectorAll('.gear').forEach((b) => b.insertAdjacentHTML('afterbegin', GEAR));
  hud.hint.innerHTML = '<b class="keys">PRESS ANY CONTROL TO GO</b>' +
    '<span class="keys"><kbd>A</kbd><kbd>D</kbd> steer</span><span class="keys"><kbd>W</kbd> tuck</span><span class="keys"><kbd>S</kbd> carve</span><span class="keys"><kbd>⌫</kbd> last gate</span>' +
    '<b class="touch-msg">TOUCH TO GO</b><span class="touch-msg">Hold left or right to steer · drag up to tuck · down to carve</span>';
  const mountain = track.name ?? mountainName(track.date);
  const MOUNTAIN = mountain.toUpperCase();
  fillMenu(track, mountain);
  hud.root.classList.toggle('night', night);
  const leaderboard = setupLeaderboard(track, mountain, () => best);

  // --- Ghost: your best run by default, or the day's #1 (Race #1's ghost). Inputs are replayed
  // once on load to check they still reproduce the time (they won't if the physics changed).
  const ghost = new Ghost(scene, world);
  let ghostPref = stored('skidle.ghost') !== '0'; // the player's setting (racing #1's ghost shows it regardless)
  ghost.visible = ghostPref;
  let bestInputs: number[] | null = null;
  let ghostLabel: { who: string; time: number } | null = null; // what the ghost is (null = none)
  let racingTop = false;
  function checkInputs(rle: number[] | undefined, time: number): number[] | null {
    if (!rle) return null;
    const inputs = decodeRLE(rle);
    const check = simulate(world, inputs);
    if (check.finished && raceTime(check) === time) return inputs;
    console.warn(`Saved run no longer replays to ${time} s (got ${check.finished ? raceTime(check) : 'no finish'})`);
    return null;
  }
  function useBestInputs(rle: number[] | undefined, time: number): void {
    bestInputs = checkInputs(rle, time);
    if (!racingTop) loadBestGhost();
  }
  function loadBestGhost(): void {
    racingTop = false;
    ghost.visible = ghostPref;
    ghostLabel = bestInputs && best ? { who: 'your best', time: best.time } : null;
    if (bestInputs) ghost.load(bestInputs);
    else ghost.load([]);
  }
  if (best) useBestInputs(best.inputs, best.time);
  let speedoMode: SpeedoMode = 'compact';
  const sv = stored('skidle.speedo');
  if (sv === 'off' || sv === 'compact' || sv === 'detailed') speedoMode = sv;
  speedo.setMode(speedoMode);
  const settings = setupSettings(sound, {
    ghost: ghost.visible,
    onGhost: (on) => {
      ghostPref = on;
      ghost.visible = on;
      store('skidle.ghost', on ? '1' : '0');
    },
    speedo: speedoMode,
    onSpeedo: (m) => {
      speedo.setMode(m);
      store('skidle.speedo', m);
    },
  });

  // --- Screens.
  let mode: Mode = 'menu';
  let returnTo: Mode = 'menu'; // where Back goes from the leaderboard / settings
  let finishShownAt = 0;
  function setMode(m: Mode): void {
    if (mode === 'customize' && m !== 'customize') {
      // Leaving the Customize preview: back to the chase camera.
      cam.camera.clearViewOffset();
      cam.snap(state.x, state.y, state.z, state.heading);
    }
    mode = m;
    hud.root.dataset.mode = m;
    (document.activeElement as HTMLElement | null)?.blur?.(); // keep Space/arrow keys for the game
  }
  const flag = (name: string, on: boolean) => {
    if (on) hud.root.setAttribute(`data-${name}`, '');
    else hud.root.removeAttribute(`data-${name}`);
  };

  const state = createState(world);
  const prev = createState(world);
  const recorder = new InputRecorder();
  const tumbleTicks = Math.round(CRASH.tumbleTime * SIM.tickRate);
  const totalGates = track.gates.length;
  let acc = 0;
  let flashUntil = 0;
  let splitUntil = 0;
  let popupUntil = 0;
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
  let youProgress = 0; // furthest you've got down the course this run (for the gap readout)
  let gapAt = 0;
  let lastGap: number | null = null;
  // Countdown: the full 3-2-1 when you start from the menu; restarts flash GO when you set off.
  let countdownEnd = 0; // when the running 3-2-1 reaches GO (0 = none running)
  let countdownShown = -1; // last number shown (3, 2, 1, 0 = GO)
  let goUntil = 0;

  // Replay: recorded inputs drive the sim instead of the controls (watch a run, scrub, speed).
  interface Replay { inputs: number[]; who: string; splitTicks: number[] }
  let replay: Replay | null = null;
  let replayIndex = 0;
  let replayPlaying = false;
  let replaySpeed = 1;
  // The run that just finished (for Watch replay / See where you missed).
  let lastRun: { inputs: number[]; time: number; tag: string } | null = null;

  function showCountdownNumber(n: number): void {
    hud.countdown.hidden = false;
    flag('countdown', true);
    hud.cdNum.textContent = n > 0 ? String(n) : 'GO!';
    hud.cdNum.classList.toggle('go', n === 0);
    hud.cdNum.classList.remove('pop');
    void hud.cdNum.offsetWidth; // restart the pop animation
    hud.cdNum.classList.add('pop');
    hud.cdDots.querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', n === 0 || i < 4 - n));
    hud.cdDots.hidden = false;
  }
  function hideCountdown(): void {
    hud.countdown.hidden = true;
    hud.cdHint.hidden = true;
    hud.cdSteer.hidden = true;
    flag('countdown', false);
  }

  function showBest(): void {
    hud.menuBest.textContent = best ? fmt(best.time) : '–';
    hud.gapRef.textContent = ghostLabel ? (racingTop ? `vs #1 ${ghostLabel.who}` : `vs best ${fmt(ghostLabel.time)}`) : '';
  }

  // Dev/admin only: ?at=<metres> starts that far down the course (to look at one section).
  const startAt = adminEnabled() ? Number(new URLSearchParams(location.search).get('at')) || 0 : 0;
  function startState(): SkierState {
    const s = createState(world);
    if (startAt > 0) {
      const at = world.routeAt(world.track.startS + startAt, newHit());
      s.x = at.x;
      s.z = at.z;
      s.y = world.height(at.x, at.z);
      s.heading = Math.atan2(at.dx, at.dz);
    }
    return s;
  }
  /** Mark everything the HUD reacts to as already seen (no toasts or sounds for it). */
  function syncSeen(): void {
    seenMissed = state.missed;
    seenSplits = state.splits.length;
    seenFalls = state.falls;
    seenCrashes = state.crashes;
    seenRespawns = state.respawns;
    seenShortcuts = state.shortcutsTaken;
    seenLand = state.landTick;
    seenPassed = state.gateResults.filter((r) => r === GATE_PASSED).length;
    wasFalling = state.falling > 0;
    wasStarted = state.started;
  }

  /** Back to the start, ready to ski (R, Ski again, Restart). Skips the 3-2-1: restarts must be instant. */
  function restart(): void {
    setMode('race');
    setReplay(null);
    ghost.hidden = false;
    ghost.reset();
    youProgress = 0;
    lastGap = null;
    hud.gapline.hidden = true;
    copyState(state, startState());
    copyState(prev, state);
    recorder.reset();
    speedo.reset();
    acc = 0;
    syncSeen();
    goShown = false;
    airFrom = -1;
    spray.clear();
    skiTracks.clear();
    iceTracks.clear();
    countdownEnd = 0;
    hideCountdown();
    showBest();
    flashUntil = splitUntil = landingUntil = popupUntil = 0;
    hud.landing.hidden = hud.flash.hidden = hud.split.hidden = hud.popup.hidden = true;
    worldView.updateGates(state.gateResults, state.nextGate, state.voided, performance.now());
    cam.snap(state.x, state.y, state.z, state.heading);
    hud.hint.hidden = false;
  }

  /** SKI IT: a fresh run with the 3-2-1. */
  function startRun(): void {
    restart();
    countdownEnd = performance.now() + 3 * COUNTDOWN.step * 1000;
    countdownShown = -1;
    hud.cdGhost.hidden = !(ghostLabel && ghost.visible);
    if (ghostLabel) hud.cdGhost.innerHTML = `<i></i>Ghost <b>${esc(ghostLabel.who)}</b> <em>${fmt(ghostLabel.time)}</em>`;
    hud.cdHint.hidden = false;
    hud.cdSteer.hidden = false;
  }

  /** The main menu, with the skier back at the start behind it. */
  function showMenu(): void {
    if (racingTop) loadBestGhost();
    restart();
    setMode('menu');
    refreshMenu();
  }

  function refreshMenu(): void {
    const facts = [plural(totalGates, 'gate')];
    if (track.shortcuts.length) facts.push(plural(track.shortcuts.length, 'shortcut'));
    const conditions = weatherLabel(weatherOf(track));
    if (conditions) facts.push(conditions);
    if (track.date === gameDate()) {
      const m = Math.max(0, Math.round(msToReset() / 60000));
      facts.push(`new mountain in ${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`);
    } else facts.push(`a ${track.date < gameDate() ? 'past' : 'future'} day (${track.date})`);
    hud.menuInfo.textContent = facts.join(' · ');
    showBest();
    void leaderboard.standing().then((st) => {
      hud.menuRankStat.hidden = !st;
      if (st) hud.menuRank.innerHTML = `#${st.rank} <small>of ${st.total}</small>`;
    });
    void leaderboard.name().then((n) => {
      hud.menuName.hidden = !n;
      if (n) hud.menuName.textContent = n;
    });
  }
  setInterval(() => mode === 'menu' && refreshMenu(), 60_000);

  // --- Leaderboard, pause, settings.
  function openBoard(): void {
    if (mode !== 'menu' && mode !== 'finish') return;
    returnTo = mode;
    setMode('board');
    void leaderboard.render();
  }
  function closeBoard(): void {
    leaderboard.closeRename();
    setMode(returnTo);
    if (returnTo === 'menu') refreshMenu();
  }
  // Customize: the camera circles the skier at the start (drag to turn).
  let orbit = 0;
  function openCustomize(): void {
    if (mode !== 'menu') return;
    orbit = COSMETICS.previewStartAngle;
    setMode('customize');
    customizer.open();
  }
  function previewCamera(x: number, y: number, z: number, heading: number): void {
    const c = cam.camera;
    // Frame the skier in the middle of the empty preview area (between the list and the card on
    // wide screens, above them on phones), filling most of its height.
    const w = window.innerWidth;
    const h = window.innerHeight;
    const r = $('custom-preview').getBoundingClientRect();
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(COSMETICS.previewFov / 2));
    const d = COSMETICS.previewSkierHeight / (2 * tanHalf * COSMETICS.previewFill * Math.max(0.2, r.height / h));
    const a = heading + orbit;
    const cx = x + Math.sin(a) * d;
    const cz = z + Math.cos(a) * d;
    c.position.set(cx, Math.max(y + COSMETICS.previewHeight, world.height(cx, cz) + 0.6), cz);
    c.lookAt(x, y + COSMETICS.previewLookHeight, z);
    c.fov = COSMETICS.previewFov;
    c.setViewOffset(w, h, w / 2 - (r.left + r.width / 2), h / 2 - (r.top + r.height / 2), w, h);
    c.updateProjectionMatrix();
  }
  let dragX: number | null = null;
  window.addEventListener('pointerdown', (e) => {
    if (mode !== 'customize' || (e.target instanceof Element && e.target.closest('button, .card, .dock, nav'))) return;
    dragX = e.clientX;
  });
  window.addEventListener('pointermove', (e) => {
    if (dragX === null || mode !== 'customize') return;
    orbit -= (e.clientX - dragX) * COSMETICS.dragSpeed;
    dragX = e.clientX;
  });
  window.addEventListener('pointerup', () => (dragX = null));

  function openSettings(): void {
    returnTo = mode;
    setMode('settings');
  }
  function closeSettings(): void {
    setMode(returnTo);
  }
  function pause(): void {
    if (mode !== 'race' || replay || state.finished) return;
    const next = Math.min(state.nextGate + 1, totalGates);
    hud.pauseLabel.textContent = `${MOUNTAIN} · GATE ${next} OF ${totalGates}`;
    hud.pauseTime.textContent = fmt(state.started ? state.tick / SIM.tickRate : 0);
    hud.pauseGap.hidden = lastGap === null;
    if (lastGap !== null) {
      hud.pauseGap.textContent = signed(lastGap);
      hud.pauseGap.className = `badge ${lastGap <= 0 ? 'ahead' : 'behind'}`;
    }
    setMode('pause');
  }
  const resume = () => setMode('race');

  /** Race the day's #1 run as your ghost (G, or the button on the leaderboard). */
  async function raceTopGhost(): Promise<void> {
    const btn = $('board-ghost');
    btn.classList.add('busy');
    const top = await leaderboard.topRun();
    btn.classList.remove('busy');
    const inputs = top ? checkInputs(top.inputs, top.time) : null;
    if (!top || !inputs) {
      flashMessage(top ? "#1's run doesn't replay on this version" : "Couldn't load #1's run");
      return;
    }
    racingTop = true;
    ghostLabel = { who: top.name, time: top.time };
    ghost.load(inputs);
    ghost.visible = true;
    startRun();
  }

  function flashMessage(text: string): void {
    hud.flash.textContent = text;
    hud.flash.hidden = false;
    flashUntil = performance.now() + 1800;
    if (mode !== 'race') {
      // Off the slope there's no flash line: reuse the finish note or the leaderboard footer.
      const host = mode === 'board' ? $('board-count') : hud.finishNote;
      host.textContent = text;
    }
  }

  // --- Replay (10g).
  function setReplay(r: Replay | null): void {
    replay = r;
    replayIndex = 0;
    replayPlaying = r !== null;
    flag('replay', r !== null);
    if (!r) return;
    hud.replayWho.textContent = r.who;
    const total = Math.max(1, r.inputs.length);
    hud.replayTicks.innerHTML = r.splitTicks.map((t) => `<i style="left:${(100 * t) / total}%"></i>`).join('');
    showReplaySpeed();
  }
  function watchRun(inputs: number[], who: string): void {
    const end = simulate(world, inputs);
    restart();
    ghost.hidden = true;
    hud.hint.hidden = true;
    setReplay({ inputs, who, splitTicks: end.splits.map((t) => Math.round(t * SIM.tickRate)) });
  }
  function watchLast(): void {
    if (!lastRun) return;
    watchRun(lastRun.inputs, lastRun.tag);
  }
  function exitReplay(): void {
    setReplay(null);
    setMode(lastRun ? 'finish' : 'menu');
  }
  function seekReplay(tick: number): void {
    if (!replay) return;
    const t = Math.max(0, Math.min(replay.inputs.length, Math.round(tick)));
    copyState(state, startState());
    for (let i = 0; i < t; i++) step(state, replay.inputs[i], world);
    replayIndex = t;
    copyState(prev, state);
    acc = 0;
    syncSeen();
    goShown = true;
    spray.clear();
    skiTracks.clear();
    iceTracks.clear();
    hud.split.hidden = hud.popup.hidden = hud.landing.hidden = true;
    cam.snap(state.x, state.y, state.z, state.heading);
  }
  function showReplaySpeed(): void {
    hud.replaySpeed.querySelectorAll('button').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === replaySpeed));
  }
  hud.replayPlay.addEventListener('click', () => toggleReplay());
  function toggleReplay(): void {
    if (!replay) return;
    if (!replayPlaying && state.finished) seekReplay(0); // at the end: play again from the top
    replayPlaying = !replayPlaying;
  }
  hud.replaySpeed.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    replaySpeed = Number(b.dataset.v);
    showReplaySpeed();
    b.blur();
  });
  let scrubbing = false;
  const scrubTo = (e: PointerEvent) => {
    if (!replay) return;
    const r = hud.replayTrack.getBoundingClientRect();
    seekReplay(((e.clientX - r.left) / r.width) * replay.inputs.length);
  };
  hud.replayTrack.addEventListener('pointerdown', (e) => {
    scrubbing = true;
    hud.replayTrack.setPointerCapture(e.pointerId);
    scrubTo(e);
  });
  hud.replayTrack.addEventListener('pointermove', (e) => scrubbing && scrubTo(e));
  hud.replayTrack.addEventListener('pointerup', () => (scrubbing = false));
  $('replay-exit').addEventListener('click', () => exitReplay());

  // --- Buttons.
  $('menu-cta').addEventListener('click', () => startRun());
  $('menu-board').addEventListener('click', () => openBoard());
  $('menu-settings').addEventListener('click', () => openSettings());
  $('customize').addEventListener('click', () => openCustomize());
  $('custom-cta').addEventListener('click', () => startRun());
  $('custom-random').addEventListener('click', () => customizer.randomize());
  document.querySelectorAll('#custom .back').forEach((b) => b.addEventListener('click', () => showMenu()));
  hud.menuName.addEventListener('click', () => openBoard());
  $('pause-button').addEventListener('click', () => pause());
  hud.voidBack.addEventListener('click', () => input.requestRespawn());
  $('finish-cta').addEventListener('click', () => void finishCta());
  hud.finishWatch.addEventListener('click', () => watchLast());
  hud.finishBoard.addEventListener('click', () => openBoard());
  $('finish-menu').addEventListener('click', () => showMenu());
  hud.finishAnon.addEventListener('click', () => {
    store('skidle.anon', '1');
    showNameCard(false);
  });
  $('board-ghost').addEventListener('click', () => void raceTopGhost());
  document.querySelectorAll('#board .back').forEach((b) => b.addEventListener('click', () => closeBoard()));
  document.querySelectorAll('#settings .back').forEach((b) => b.addEventListener('click', () => closeSettings()));
  $('settings-done').addEventListener('click', () => closeSettings());
  $('settings-reset').addEventListener('click', () => settings.reset());
  $('pause-resume').addEventListener('click', () => resume());
  $('pause-restart').addEventListener('click', () => restart());
  $('pause-respawn').addEventListener('click', () => {
    resume();
    input.requestRespawn();
  });
  $('pause-menu').addEventListener('click', () => showMenu());
  $('pause-settings').addEventListener('click', () => openSettings());
  nameCounter(hud.nameInput, $('name-count'));
  hud.nameCard.addEventListener('submit', (e) => {
    e.preventDefault();
    void finishCta();
  });

  // --- Keyboard (game controls themselves are in input.ts).
  window.addEventListener('keydown', (e) => {
    if (typing(e)) {
      if (e.code === 'Escape') {
        (e.target as HTMLElement).blur();
        if (mode === 'board') leaderboard.closeRename();
      }
      return;
    }
    if (e.repeat) return;
    const k = e.code;
    const go = k === 'Space' || k === 'Enter';
    switch (mode) {
      case 'menu':
        if (go) startRun();
        else if (k === 'KeyL') openBoard();
        else if (k === 'KeyG') void raceTopGhost();
        else if (k === 'KeyC') openCustomize();
        else return;
        break;
      case 'customize':
        if (go) startRun();
        else if (k === 'Escape' || k === 'KeyC') showMenu();
        else if (k === 'KeyX') customizer.randomize();
        else return;
        break;
      case 'race':
        if (replay) {
          if (k === 'Escape') exitReplay();
          else if (k === 'Space' || k === 'KeyK') toggleReplay();
          else if (k === 'ArrowLeft' || k === 'ArrowRight') seekReplay(replayIndex + (k === 'ArrowLeft' ? -2 : 2) * SIM.tickRate);
          else return;
        } else if (k === 'Escape') pause();
        else return;
        break;
      case 'pause':
        if (k === 'Escape') resume();
        else if (k === 'Backspace') resume(); // input.ts queued the respawn
        else return;
        break;
      case 'finish':
        if (go && performance.now() - finishShownAt > 400) void finishCta(); // a short grace so a carve held over the line doesn't skip the result
        else if (k === 'Escape') showMenu();
        else if (k === 'KeyL' && !hud.finishBoard.hidden) openBoard();
        else if ((k === 'KeyW' || k === 'KeyP') && lastRun) watchLast();
        else if (k === 'KeyG') void raceTopGhost();
        else return;
        break;
      case 'board':
        if (k === 'Escape' || k === 'KeyL') closeBoard();
        else if (k === 'KeyG') void raceTopGhost();
        else return;
        break;
      case 'settings':
        if (k === 'Escape') closeSettings();
        else return;
        break;
    }
    e.preventDefault();
  });

  const input = new Input(() => {
    if (mode === 'race' || mode === 'finish' || mode === 'pause') restart();
  });

  function resize(): void {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    cam.camera.aspect = window.innerWidth / window.innerHeight;
    cam.camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();
  restart();
  setMode('menu');
  setTimeout(refreshMenu, 1600); // rank and name once the leaderboard has signed in
  refreshMenu();

  // Compile every material up front, hidden things included (the ghost and its trail first show
  // at GO): compiling a shader mid-run stalls a frame and the camera lurches. Cheap to repeat.
  function warmUp(): void {
    const hidden: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (!o.visible) {
        hidden.push(o);
        o.visible = true;
      }
    });
    renderer.compile(scene, cam.camera);
    for (const o of hidden) o.visible = false;
  }
  warmUp();
  setTimeout(warmUp, 1500); // again once the skier model and textures have arrived
  setTimeout(warmUp, 5000);

  let last = performance.now();
  function frame(now: number): void {
    // rAF stamps a frame with when it began, which can be before `last` (the first frame after the
    // slow world build): never let time run backwards (it made the camera shake wildly at load).
    const frameDt = Math.max(0, Math.min((now - last) / 1000, 0.25));
    last = now;
    const frozen = mode === 'pause' || (mode === 'settings' && returnTo === 'pause') || (replay !== null && !replayPlaying);
    if (frozen) {
      if (countdownEnd > 0) countdownEnd += frameDt * 1000; // the 3-2-1 waits too
    } else acc += frameDt * (replay ? replaySpeed : 1);
    let steps = 0;
    while (acc >= DT && steps < 8) {
      copyState(prev, state);
      let mask: number;
      const held = input.mask(); // read every tick, so a key pressed on the menu isn't kept for later
      if (replay) mask = replayIndex < replay.inputs.length ? replay.inputs[replayIndex++] : 0;
      else mask = mode !== 'race' || now < countdownEnd ? 0 : held; // locked off the slope and during the 3-2-1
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
    const a = frozen ? 1 : acc / DT;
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
    if (mode === 'customize') previewCamera(x, y, z, heading);
    else cam.update(frozen ? 0 : frameDt, x, y, z, state.vx, state.vz, heading);
    const ground = world.height(x, z);
    skiTracks.commit();
    iceTracks.commit();
    const snowHere = world.snowAt(x, z);
    spray.update(frozen ? 0 : frameDt, {
      x, y: ground, z, vx: state.vx, vz: state.vz, heading, steer,
      carve: state.carveAmount, slide: state.slide, speed,
      grounded: !state.airborne && state.tumble === 0 && state.falling === 0 && state.started && !state.finished,
      powder: snowHere === 'powder',
      ice: snowHere === 'ice',
    });
    sound.update({
      speed: frozen ? 0 : speed, carve: state.carveAmount, steer, skidding: state.skidding && !frozen, grounded: !state.airborne && state.falling === 0,
      tuck: state.tuck, running: state.started && state.falling === 0 && !frozen,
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

    // Countdown (from the menu) and GO.
    if (countdownEnd > 0) {
      const left = (countdownEnd - now) / 1000;
      const n = left > 0 ? Math.ceil(left / COUNTDOWN.step) : 0;
      if (n !== countdownShown) {
        countdownShown = n;
        showCountdownNumber(n);
        sound.beep(n === 0);
        if (n === 0) {
          goShown = true;
          goUntil = now + COUNTDOWN.goTime * 1000;
          countdownEnd = 0;
          hud.cdHint.hidden = hud.cdSteer.hidden = hud.cdGhost.hidden = true;
        }
      }
    }
    if (state.started && !wasStarted && !goShown && !replay) {
      goShown = true;
      // Setting off after a restart: a quick GO (no waiting).
      showCountdownNumber(0);
      hud.cdDots.hidden = hud.cdGhost.hidden = true;
      sound.beep(true);
      goUntil = now + COUNTDOWN.goTime * 1000 * 0.7;
    }
    wasStarted = state.started;
    if (!hud.countdown.hidden && countdownEnd === 0 && now > goUntil) hideCountdown();
    sun.position.set(x + LOOK.sunDir[0] * 60, y + LOOK.sunDir[1] * 60, z + LOOK.sunDir[2] * 60);
    sun.target.position.set(x, y, z);
    lamp.position.set(x, y + 2.2, z);
    lamp.target.position.set(x + Math.sin(heading) * 20, y - 3, z + Math.cos(heading) * 20);
    worldView.updateGates(state.gateResults, state.nextGate, state.voided, now);

    // HUD: timer, gate dashes, live gap, void, toasts.
    const running = (state.tick + (frozen ? 0 : a)) / SIM.tickRate;
    hud.timer.textContent = fmt(state.finished ? raceTime(state) : state.started ? running : 0);
    if (now >= gapAt && !frozen) {
      gapAt = now + GHOST.gapEvery * 1000;
      const gap = replay ? null : ghost.gap(state, youProgress);
      lastGap = gap;
      hud.gapline.hidden = gap === null;
      if (gap !== null) {
        hud.gap.textContent = signed(gap);
        hud.gap.className = gap <= 0 ? 'ahead' : 'behind';
      }
    }
    const voided = state.voided && !state.finished;
    const gateKey = `${state.nextGate}${voided ? 'v' : ''}`;
    if (hud.gates.dataset.k !== gateKey) {
      hud.gates.dataset.k = gateKey;
      const done = state.nextGate;
      let dashes = '';
      for (let i = 0; i < totalGates; i++) dashes += `<i class="${i < done ? 'on' : voided && i === done ? 'miss' : ''}"></i>`;
      hud.gates.innerHTML = `${dashes}<span>${done}/${totalGates}</span>`;
      hud.gatesPhone.innerHTML = dashes;
    }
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
    }
    flag('void', voided);
    hud.voidBanner.hidden = hud.voidNote.hidden = hud.voidBack.hidden = !voided;
    if (voided) {
      const missedText = `MISSED GATE ${state.nextGate + 1}`;
      if (hud.voidBanner.dataset.t !== missedText) {
        hud.voidBanner.dataset.t = missedText;
        hud.voidBanner.innerHTML = `${missedText}<span class="keys-only"> · RUN WON'T COUNT</span>`;
        hud.voidBack.querySelector('span')!.textContent = state.nextGate > 0 ? `Back to gate ${state.nextGate}` : 'Back to the start';
      }
    }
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
      const ref = replay || racingTop ? undefined : best?.splits[seenSplits - 1];
      const diff = ref !== undefined ? t - ref : null;
      hud.split.innerHTML = `<span class="lab">Split ${seenSplits}</span><span class="t">${fmt(t)}</span>` +
        (diff !== null ? `<span class="d ${diff <= 0 ? 'good' : 'bad'}">${signed(diff)}</span>` : '');
      if (diff !== null) sound.split(diff <= 0);
      hud.split.hidden = false;
      splitUntil = now + UI.splitToastTime * 1000;
    }
    if (now > splitUntil) hud.split.hidden = true;

    // Jump boost (bottom left, above the speed) and shortcut found (centre).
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
        hud.landing.textContent = `JUMP BOOST +${kmh}`;
        hud.landing.hidden = false;
        landingUntil = now + UI.popupTime * 1000;
      }
    }
    if (state.shortcutsTaken !== seenShortcuts) {
      const fresh = state.shortcutsTaken & ~seenShortcuts;
      seenShortcuts = state.shortcutsTaken;
      if (fresh !== 0) {
        const taken = track.shortcuts.filter((_, i) => state.shortcutsTaken & (1 << i)).length;
        hud.popup.innerHTML = `<span class="dot"></span>Shortcut found <span class="d good">${taken}/${track.shortcuts.length}</span>`;
        hud.popup.hidden = false;
        popupUntil = now + UI.popupTime * 1000 * 1.4;
      }
    }
    if (now > landingUntil) hud.landing.hidden = true;
    if (now > popupUntil) hud.popup.hidden = true;

    speedo.update(speed, state.tuck);
    const flags = `${state.airborne ? 'AIR ' : ''}${state.tuck ? 'TUCK ' : ''}${state.carve ? 'CARVE ' : ''}${state.skidding ? 'SKID ' : ''}`;
    if (debugOn) hud.debug.textContent = `${flags}${world.snowAt(x, z)}`;
    hud.hint.hidden = state.started || countdownEnd > 0 || !hud.countdown.hidden || replay !== null;

    // Replay bar.
    if (replay) {
      const total = Math.max(1, replay.inputs.length);
      const f = Math.min(1, replayIndex / total);
      hud.replayFill.style.width = `${f * 100}%`;
      hud.replayKnob.style.left = `${f * 100}%`;
      hud.replayTime.innerHTML = `<b>${fmt(state.finished ? raceTime(state) : replayIndex / SIM.tickRate)}</b> / ${fmt(total / SIM.tickRate)}`;
      if (state.finished || replayIndex >= replay.inputs.length) replayPlaying = false;
      hud.replayPlay.classList.toggle('playing', replayPlaying);
    } else if (state.finished && mode === 'race') showFinish();

    snowfall?.update(cam.camera, frameDt);
    renderer.render(scene, cam.camera);
    requestAnimationFrame(frame);
  }

  // --- Finish (9d, 10d–10f).
  let finishKind: FinishKind = 'slower';
  let finishToken = 0;

  function showNameCard(show: boolean): void {
    hud.nameCard.hidden = !show;
    hud.finishCard.hidden = show || hud.finishSplits.childElementCount === 0;
    hud.finishAnon.hidden = hud.finishAnonSep.hidden = !show;
    hud.finishBoard.hidden = hud.finishBoardSep.hidden = show || finishKind === 'void';
    hud.finishCtaLabel.textContent = show ? 'SAVE & SKI AGAIN' : 'SKI AGAIN';
    hud.finishCtaKey.textContent = show ? 'Enter' : 'Space';
    hud.nameErr.textContent = '';
  }

  /** Ski again; with the name card up and a name typed, save it (and post your best) first. */
  async function finishCta(): Promise<void> {
    if (!hud.nameCard.hidden && hud.nameInput.value.trim()) {
      hud.nameErr.textContent = 'Saving…';
      const err = await leaderboard.saveName(hud.nameInput.value);
      if (err) {
        hud.nameErr.textContent = err;
        return;
      }
      void leaderboard.postBest();
    }
    restart();
  }

  /** Estimated rank for a time against today's board (before it's posted): "#k of n". */
  async function wouldBe(time: number): Promise<{ rank: number; total: number } | null> {
    const board = await leaderboard.board();
    if (!board) return null;
    const faster = board.rows.filter((r) => r.time < time && !r.me).length;
    const mine = board.rows.some((r) => r.me) || board.me.rank !== null;
    return { rank: faster + 1, total: board.me.total + (mine ? 0 : 1) };
  }

  /** After a counted run: post your best (if it was one) and show where you stand. */
  async function postAndRank(token: number): Promise<void> {
    if (!leaderboard.live() || finishKind === 'void' || finishKind === 'practice') return;
    const before = leaderboard.lastRank;
    const n = await leaderboard.name();
    if (token !== finishToken || n === null) return;
    if (n === '') {
      // No name: the board doesn't have your run, so estimate.
      const est = best ? await wouldBe(best.time) : null;
      if (token !== finishToken || !est) return;
      const b = document.getElementById('best-badge');
      if (b && best) b.textContent = `BEST ${fmt(best.time)} · #${est.rank} OF ${est.total}`;
      else setRankBadge(`#${est.rank} OF ${est.total}`, 'yellow');
      return;
    }
    const st = finishKind === 'slower' ? await leaderboard.standing() : await leaderboard.postBest();
    if (token !== finishToken || !st || st.rank === null) return;
    if (finishKind === 'slower') {
      const b = document.getElementById('best-badge');
      if (b && best) b.textContent = `BEST ${fmt(best.time)} · STILL #${st.rank}`;
    } else {
      const up = before !== null && st.rank < before ? ` · UP FROM #${before}` : '';
      setRankBadge(`#${st.rank} OF ${st.total}${up}`, 'yellow');
    }
    const top = document.getElementById('finish-top');
    if (top) top.innerHTML = `Top <b>${Math.max(1, Math.ceil((st.rank / st.total) * 100))}%</b>`;
    void leaderboard.standing(); // remember this rank for the next "up from"
  }
  function setRankBadge(text: string, cls: string): void {
    let b = document.getElementById('rank-badge');
    if (!b) {
      hud.finishBadges.insertAdjacentHTML('beforeend', badge(cls, '', 'rank-badge'));
      b = document.getElementById('rank-badge')!;
    }
    b.textContent = text;
  }

  /** The finish screen: big time, result badges, splits card or name card, dock. */
  function showFinish(): void {
    setMode('finish');
    finishShownAt = performance.now();
    const token = ++finishToken;
    hud.gapline.hidden = true;
    hideCountdown();
    flag('void', false);
    const time = raceTime(state);
    const prevBest = best;
    hud.finishNote.textContent = '';
    hud.finishTime.textContent = fmt(time);
    hud.finishTime.classList.toggle('struck', state.voided);
    let badges = '';
    let compareTo: Best | null = racingTop ? null : prevBest; // the splits card compares with your best before this run
    const missedGate = state.nextGate + 1;

    if (state.voided) {
      // Missed a gate and didn't go back: the run doesn't count.
      finishKind = 'void';
      badges = badge('red', `VOID · MISSED GATE ${missedGate}`);
      sound.finish(false);
      compareTo = prevBest;
      if (leaderboard.live()) {
        void wouldBe(time).then((est) => {
          if (token !== finishToken) return;
          const would = est ? `Would have been #${est.rank}.` : 'Every gate counts.';
          hud.finishNote.textContent = `${would} ${prevBest ? `Your ${fmt(prevBest.time)} still stands.` : 'Go back with ⌫ after a miss.'}`;
        });
      } else hud.finishNote.textContent = prevBest ? `Your ${fmt(prevBest.time)} still stands.` : 'Every gate counts: go back with ⌫ after a miss.';
    } else if (startAt > 0) {
      finishKind = 'practice';
      badges = badge('glass', 'PRACTICE START · NOT SAVED');
      sound.finish(false);
    } else if (!prevBest || time < prevBest.time || bestInputs === null) {
      // Personal best (saved on this device), with the run's inputs so it can be replayed. The
      // inputs are checked first: replaying them must give exactly the same time. (A saved best
      // without a replay, from before replays existed or older physics, is replaced too.)
      const inputs = recorder.inputs.slice();
      const check = simulate(world, inputs);
      const ok = check.finished && raceTime(check) === time;
      if (ok) console.info(`Replay check: ${inputs.length} ticks reproduce ${time} s exactly`);
      else console.error(`Replay check FAILED: run ${time} s, replay ${check.finished ? raceTime(check) : 'did not finish'}`);
      best = { time, splits: state.splits.slice(), inputs: ok ? encodeRLE(inputs) : undefined };
      saveBest(track, best);
      useBestInputs(best.inputs, time);
      finishKind = prevBest ? 'best' : 'first';
      if (!prevBest) {
        badges = '';
        hud.finishNote.textContent = "Now it's your ghost to beat.";
      } else badges = badge('green', time < prevBest.time ? `NEW BEST ${signed(time - prevBest.time)}` : 'PERSONAL BEST');
      sound.finish(true);
    } else {
      finishKind = 'slower';
      badges = badge('red', `${signed(time - prevBest.time)} VS BEST`) + badge('glass', `BEST ${fmt(prevBest.time)}`, 'best-badge');
      sound.finish(false);
    }
    hud.finishLabel.textContent = `${MOUNTAIN} · ${finishKind === 'first' ? 'FIRST RUN' : 'FINISH'}`;
    hud.finishBadges.innerHTML = badges;

    // Splits card: each split and the finish, against your previous best.
    const rows = state.splits.map((t, i) => ({ label: `Split ${i + 1}`, t, ref: compareTo?.splits[i] }));
    if (!state.voided) rows.push({ label: 'Finish', t: time, ref: compareTo?.time });
    hud.finishSplits.innerHTML = rows.map((r) => {
      const d = r.ref !== undefined ? r.t - r.ref : null;
      return `<div class="split-row"><span class="lab">${r.label}</span><span class="t">${fmt(r.t)}</span><span class="d ${d === null ? '' : d <= 0 ? 'good' : 'bad'}">${d === null ? '' : signed(d)}</span></div>`;
    }).join('');
    const shortcuts = track.shortcuts.filter((_, i) => state.shortcutsTaken & (1 << i)).length;
    const passed = state.gateResults.filter((r) => r === GATE_PASSED).length;
    const foot: string[] = [];
    if (state.respawns > 0 || state.crashes > 0) {
      if (state.respawns > 0) foot.push(`Back to gate <b>${state.respawns}</b>`);
      if (state.crashes > 0) foot.push(`Crashes <b>${state.crashes}</b>`);
    } else {
      foot.push(`Gates <b>${passed}/${totalGates}</b>`);
      if (track.shortcuts.length) foot.push(`Shortcuts <b>${shortcuts}/${track.shortcuts.length}</b>`);
    }
    hud.finishFoot.innerHTML = foot.map((f) => `<span>${f}</span>`).join('') + '<span id="finish-top"></span>';

    // The run you just did, for Watch replay / See where you missed.
    const tag = finishKind === 'void' ? 'void' : finishKind === 'first' ? 'first run' : finishKind === 'best' ? 'new best' : finishKind === 'slower' && prevBest ? `${signed(time - prevBest.time)} vs best` : '';
    lastRun = { inputs: recorder.inputs.slice(), time, tag: '' };
    void leaderboard.name().then((n) => {
      if (lastRun) lastRun.tag = [n || 'You', fmt(time), tag].filter(Boolean).join(' · ');
    });
    lastRun.tag = ['You', fmt(time), tag].filter(Boolean).join(' · ');
    hud.finishWatchLabel.textContent = finishKind === 'void' ? 'See where you missed' : 'Watch replay';
    hud.finishWatch.hidden = hud.finishWatchSep.hidden = false;

    // First counted run without a name: the name card (10d) instead of the splits.
    showNameCard(false);
    if (finishKind === 'first' || finishKind === 'best') {
      void leaderboard.name().then((n) => {
        if (token !== finishToken) return;
        const ask = n === '' && leaderboard.live() && stored('skidle.anon') !== '1';
        if (ask) {
          hud.nameInput.value = '';
          hud.nameInput.dispatchEvent(new Event('input'));
          showNameCard(true);
        }
        void postAndRank(token);
      });
    } else void postAndRank(token);
    showBest();
  }

  requestAnimationFrame(frame);
  // Handy for debugging in the console: window.skidle.recorder.inputs etc.
  const dev = adminEnabled()
    ? {
      /** Dev only: finish a run from recorded inputs as if you'd just skied it (to check finish screens). */
      finishWith(inputs: number[], voidAt = -1): void {
        restart();
        for (let i = 0; i < inputs.length; i++) {
          const m = inputs[i];
          if (state.finished) break;
          if (i === voidAt) state.voided = true; // pretend a gate was missed here
          if (state.started || m !== 0) recorder.push(m);
          step(state, m, world);
        }
        copyState(prev, state);
        syncSeen();
      },
    }
    : {};
  (window as unknown as { skidle: unknown }).skidle = { state, recorder, track, world, input, ghost, watchRun, cam, ...dev };
}

main().catch((err: unknown) => {
  hud.error.hidden = false;
  hud.error.textContent = String(err instanceof Error ? err.message : err);
});
