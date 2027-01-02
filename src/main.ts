// Game loop: loads today's track, runs the fixed 60 Hz simulation, renders interpolated between ticks.
// Screens (index.html, "Sunny dock" design): menu, race (with countdown, void and replay states),
// finish, leaderboard, pause and settings.
import { isKey, resetKeys, setupKeybindUI, showKeys } from './keybinds.ts';
import * as THREE from 'three';
import { fontsReady, leaveFor, loadFailed, loadStep, nextPaint, revealGame, whenShown } from './loader.ts';
import { ACCOUNT, AIR, AUDIO, CAMERA, CASES, CINEMA, CLOCK_GUARD, CLOSE_CALL, COMPARE, COSMETICS, COUNTDOWN, CRASH, CRASH_LOOK, EMOTE, FINISH_STOP, FLY_ON, GHOST, LIFE, LIVE, LOADING, MEDAL_REVEAL, NAMETAG, OVERVIEW, PODIUM, SIM, SOCIALS, SPRAY, STORM_LOOK, UI, VERSION } from './config.ts';
import { DT, GATE_PASSED, INPUT, copyState, createState, raceTime, speedOf, step, type SkierState } from './sim/skier.ts';
import { InputRecorder, decodeRLE, encodeRLE } from './sim/replay.ts';
import { createWorld, newHit, type World } from './sim/world.ts';
import type { SkyId, Track, Weather } from './track/types.ts';
import { PROP_SHADOW_LAYER, buildWorld } from './render/world.ts';
import { SkierView, crashFall, crashOf } from './render/skierView.ts';
import { CAMERA_DEFAULTS, ChaseCamera, cleanCameraPrefs, type CameraPrefs } from './render/chaseCamera.ts';
import { Input } from './input.ts';
import { ReplayReadout } from './replayReadout.ts';
import { Speedometer, type SpeedoMode } from './speedometer.ts';
import { adminEnabled, setupAdmin } from './admin.ts';
import { nameCounter, setupLeaderboard, typing } from './leaderboard.ts';
import { closeReport } from './reportName.ts';
import { Snowfall, weatherLook } from './render/weather.ts';
import { Sky } from './render/sky.ts';
import { Charge, Rain } from './render/storm.ts';
import { weatherOf } from './track/weather.ts';
import { gameDate, msToReset, type NextRun } from './net/online.ts';
import { mountainName, shortDate } from './track/names.ts';
import { LOOK, skyTexture } from './render/look.ts';
import { SnowSpray } from './render/snowSpray.ts';
import { BoostFx } from './render/boostFx.ts';
import { ICE_TRACKS, SkiTracks } from './render/skiTracks.ts';
import { TrailFx } from './render/trailFx.ts';
import { Life } from './render/life.ts';
import { Flight } from './render/flight.ts';
import { Sound } from './audio.ts';
import { setupSettings, type HudPops, type HudSize } from './settings.ts';
import { setupAccount } from './account.ts';
import { loadBest, saveBest, type Best } from './best.ts';
import { Ghost, progressOf, simulate } from './ghost.ts';
import { setupCustomize } from './customize.ts';
import { setupShop } from './shop.ts';
import { setupCases } from './cases.ts';
import { setupQuests } from './quests.ts';
import { setupCoach } from './coach.ts';
import { NameTag } from './nametag.ts';
import * as online from './net/online.ts';
import { supporterMark, titleTag } from './titleTag.ts';
import { setupTitles } from './titles.ts';
import { ClockGuard } from './clockGuard.ts';
import { setupRunTitles } from './runTitles.ts';
import { setupUnnamedPlay } from './unnamedPlay.ts';
import { Quality } from './render/quality.ts';
import { setupProfile } from './profile.ts';
import { CameraDirector, newPose, type Pose } from './render/director.ts';
import { cleanLoadout, ghostTrailPaint, packShown, trailEffect, trailPaint, type Loadout, type Paint, type Slot } from './cosmetics.ts';
import { OverviewMarker, OverviewTrail, newRunPath } from './render/overview.ts';
import { MEDAL_NAME, medalFor, medalRank, medalRow, medalsOf, nextMedalNote, type Medal } from './medals.ts';
import { setupMedalReveal } from './medalReveal.ts';
import { setupCoins, summarize } from './coins.ts';
import { shareRun } from './share.ts';
import { setupStreak, streakNote } from './streak.ts';
import { setupNews } from './news.ts';
import { setupFlagAsk } from './flagAsk.ts';
import { setupSecretTitle } from './secretTitle.ts';
import { setupFeedback, type FeedbackUI } from './feedback.ts';
import { setupFriends } from './friends.ts';
import { setupPodium } from './podium.ts';
import { FREE_EMOTE, emoteOf, emoteTry } from './render/emotes.ts';
import { Crew, plainPaint, type CrewRun } from './replayCrew.ts';
import { Cinema } from './render/cinema.ts';
import { FreeCam } from './render/freeCam.ts';
import { setupCalendar } from './calendar.ts';
import { dayState } from './pastDays.ts';
import { dropMatch, joinedMatch } from './live/back.ts';
import { setupMatch, type Match } from './live/match.ts';
import { LiveSkiers } from './live/skiers.ts';

import { setupLiveMenu, type LiveMenu } from './live/menu.ts';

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
  charge: $('charge'),
  chargeFill: $('charge').querySelector<HTMLElement>('i')!,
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
  replayView: $('replay-view'),
};

/** Today's mountain (days change at midnight US Eastern, worldwide), or ?date=YYYY-MM-DD. */
function wantedDate(): string {
  const q = new URLSearchParams(location.search).get('date');
  if (q && /^\d{4}-\d{2}-\d{2}$/.test(q) && (q <= gameDate() || adminEnabled())) return q; // (future days: admin only)
  return gameDate();
}

/** Dev only: ?weather=blizzard,fog,night previews any weather (looks only; the course keeps its own snow). */
function previewWeather(): Weather | null {
  const q = adminEnabled() ? new URLSearchParams(location.search).get('weather') : null;
  if (q === null) return null;
  const p = q.split(',');
  return { snowfall: p.includes('blizzard') ? 'blizzard' : p.includes('snow') ? 'snow' : 'none', fog: p.includes('fog'), night: p.includes('night'), rain: p.includes('rain'), sky: p.find((x): x is SkyId => x in LOOK.skies) };
}


/** A little snow globe picture (the one in the welcome popup). */
const GLOBE = document.querySelector('.mini-globe')!.outerHTML;
/** The tutorial course instead of the day's mountain (/?learn). */
const BUNNY = new URLSearchParams(location.search).has('learn');

/** /?live=CODE: a live match (src/live/). /?live: look for one. */
const liveAsk = BUNNY ? null : new URLSearchParams(location.search).get('live');
let liveRoom: string | null = null; // the match we're in
let liveError = ''; // … or why not
let liveLobby: string | null = null; // … or it's a lobby still: that's on the menu

/** Ask again until there's an answer: one lost request mustn't cost you the match. */
async function keepAsking<T>(ask: () => Promise<T | null>): Promise<T | null> {
  for (let i = 0; i < LIVE.joinTries; i++) {
    if (i > 0) await new Promise((ok) => setTimeout(ok, LIVE.joinWait * 1000));
    const got = await Promise.race([ask().catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), LIVE.joinSlow * 1000))]);
    if (got !== null) return got;
  }
  return null;
}

async function loadTrack(): Promise<Track> {
  if (liveAsk) {
    const code = liveAsk.slice(0, 5).toUpperCase(), j = await keepAsking(() => online.liveJoin(code));
    if (j?.room && j.lobby) liveLobby = j.room;
    else if (j?.room && j.map) {
      if (!j.watch) joinedMatch(j.room); // (if the rest doesn't load, the menu has a way back)
      const file = `/${j.map.startsWith('live-') ? 'live' : 'tracks'}/${j.map}.json`;
      const map = await keepAsking(async () => {
        const r = await fetch(file);
        return r.ok && (r.headers.get('content-type') ?? '').includes('json') ? ((await r.json()) as Track) : null;
      });
      if (map) {
        liveRoom = j.room;
        // Not a day of the leaderboard's, even on a past mountain: nothing here is posted or saved.
        return { ...map, date: 'live' };
      }
    }
    if (j?.error) dropMatch(code);
    if (!liveLobby) liveError = j?.error ?? "Couldn't reach the server.";
  }
  if (BUNNY) {
    const r = await fetch('/bunny-hill.json');
    if (r.ok && (r.headers.get('content-type') ?? '').includes('json')) return r.json();
  }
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

const fmt = (t: number): string => t.toFixed(UI.timeDecimals); // a finished time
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
  loadStep(0.35, 1.5);
  const track = await loadTrack();
  loadStep(0.7, 1.2); // glides on while the mountain is built
  await nextPaint();
  start(createWorld(track));
  if (!track.lessons && !liveRoom) void setupAdmin(track.date);
}

/** A mountain's heading: its day line and difficulty badge (menu and leaderboard). */
function fillHead(track: Track, day: HTMLElement, el: HTMLElement): void {
  const s = track.settings;
  if (track.date === 'live') return void (day.textContent = 'LIVE');
  day.textContent = `${shortDate(track.date).toUpperCase()} · ${WEEKDAYS[s.weekday].toUpperCase()}`; // no theme here (user, 2026-12-22)
  const labels = UI.difficultyLabels;
  const level = s.weekday === 0 ? labels.length // Sunday is chaos day: the last level
    : Math.min(labels.length - 1, Math.max(1, Math.floor(s.difficulty * (labels.length - 1)) + 1));
  el.style.setProperty('--dc', UI.difficultyColours[level - 1]);
  el.innerHTML = `<span class="pips">${labels.map((_, i) => `<i class="${i < level ? 'on' : ''}"></i>`).join('')}</span>${labels[level - 1]}`;
}
/** Fills the menu's title block: day, difficulty pips, mountain name, course facts. */
function fillMenu(track: Track, mountain: string): void {
  fillHead(track, $('menu-day'), $('menu-diff'));
  $('menu-mountain').textContent = mountain;
  $('race-name').textContent = mountain;
  hud.cdName.textContent = mountain;
}

type Mode = 'podium' | 'menu' | 'race' | 'finish' | 'board' | 'pause' | 'settings' | 'customize' | 'cases' | 'profile' | 'howto';
type FinishKind = 'void' | 'practice' | 'first' | 'best' | 'slower';

/** The browser couldn't start WebGL (graphics acceleration off, blocked, or too old). */
class NoGraphics extends Error {}

function makeRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  try {
    return new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch (err) {
    throw new NoGraphics("WebGL didn't start", { cause: err });
  }
}

function start(world: World): void {
  const track = world.track;
  const canvas = $<HTMLCanvasElement>('game');
  const renderer = makeRenderer(canvas);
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
  // Shadows are drawn in a box around the skier: small and sharp behind them, big in the mountain view
  // (which sees far up the slope; a small box shows its edge there).
  let sunWide = false;
  const sunBox = (wide: boolean) => {
    sunWide = wide;
    const b = wide ? OVERVIEW.shadowBox : 25;
    const size = wide ? 2048 : 1024;
    Object.assign(sun.shadow.camera, { left: -b, right: b, top: b, bottom: -b, near: 1, far: wide ? 900 : 200 });
    sun.shadow.camera.updateProjectionMatrix();
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose(); // made again at the new size
      sun.shadow.map = null;
    }
  };
  sunBox(false);
  sun.shadow.camera.layers.enable(PROP_SHADOW_LAYER); // the trees' shadow-only copies (render/world.ts)
  scene.add(sun, sun.target);
  // At night the skier carries a headlamp.
  const lamp = new THREE.SpotLight(0xfff1c4, night ? 60 : 0, 70, 0.6, 0.5, 1.2);
  scene.add(lamp, lamp.target);

  const snowfall = weather.snowfall === 'none' ? null : new Snowfall(scene, weather.snowfall, night, matchMedia('(pointer: coarse)').matches);
  const charge = track.lightning ? new Charge(scene) : null;
  const rain = weather.rain ? new Rain(scene, night, matchMedia('(pointer: coarse)').matches, !!weather.wind) : null;
  const worldView = buildWorld(scene, world);
  const sky = new Sky(scene, weather, track.seed);
  let life: Life | null = null; // (made below: it needs the sound)
  const quality = new Quality((q) => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.sharpness));
    worldView.setTrees(q.treeShadows, q.treeOutlines);
    worldView.setSurface(q.surface);
    life?.setShare(q.life);
  });
  const skierView = new SkierView(scene, { snowy: true, height: (x, z) => world.height(x, z) });
  const cam = new ChaseCamera(window.innerWidth / window.innerHeight, world);
  const speedo = new Speedometer($('speedo'));
  const readout = new ReplayReadout($('replay-read'));
  new ResizeObserver(() => $('hud').style.setProperty('--replay-h', `${$('replay-bar').offsetHeight}px`)).observe($('replay-bar')); // (the readout sits on it)
  const spray = new SnowSpray(scene, world);
  const boostFx = new BoostFx(scene, world);
  const skiTracks = new SkiTracks(scene, world);
  const iceTracks = new SkiTracks(scene, world, ICE_TRACKS); // thin scratches on ice instead of grooves
  const trailFx = new TrailFx(scene, world); // sparkles and mist over the trail (Glitter, Frostbreath)
  const sound = new Sound(track.date);
  life = new Life(scene, world, worldView, sound); // trees that shake, animals, the crowd …
  life.setShare(quality.now.life);
  if (liveRoom) sound.prepare();
  document.addEventListener('click', (e) => { // (the race's own buttons are the controls: silent)
    if (mode !== 'race' && (e.target as Element | null)?.closest?.('button:not(:disabled), .set-row input')) sound.tap();
  });
  const podium = setupPodium(renderer, sound, () => quality.level === 0);
  // Cosmetics: the outfit on the skier, and the colour and sound of your trail (no effect on skiing).
  const dressUp = (l: Loadout) => {
    skierView.wear(l);
    skiTracks.setPaint(trailPaint(l.trail));
    trailFx.setTrail(l.trail);
    sound.setTrail(trailEffect(l.trail));
  };
  const shop = setupShop();
  let coinsUI: { balance: number | null; setBalance(c: number | null | undefined): void } | null = null;
  const titles = setupTitles();
  const customizer = setupCustomize(dressUp, { shop, titles, tryTrail: () => sound.tryTrail(), titleChanged: () => refreshMenu(), coins: () => coinsUI?.balance ?? null, paid: (c) => coinsUI?.setBalance(c), bought: () => sound.purchase(), buyPack: () => void buyPack() });
  const cases = setupCases({
    shop,
    sound,
    balance: () => coinsUI?.balance ?? null,
    setBalance: (c) => coinsUI?.setBalance(c),
    equip: (cat, item, finish) => customizer.wear(cat, item, finish),
  });
  dressUp(customizer.loadout());
  // Profiles: yours, or another skier's (their outfit goes on the preview skier while it's open).
  const profileUI = setupProfile({ addFriend: (n) => friends.add(n), openRecord: (stat) => openRecord(stat), myLoadout: () => customizer.loadout(), wear: (l) => dressUp(l ?? customizer.loadout()) });
  let profileFrom: Mode = 'menu';
  sound.setWeatherWind(weather.snowfall === 'blizzard' ? AUDIO.blizzardWind : weather.snowfall === 'snow' ? AUDIO.snowWind : weather.rain ? AUDIO.rain : 0);
  let best: Best | null = loadBest(track);
  const medals = medalsOf(track);
  const reveal = setupMedalReveal(hud.root, (k) => sound.medal(k));
  const debugOn = adminEnabled(); // AIR/TUCK/snow readout, dev only
  hud.debug.hidden = !debugOn;
  document.querySelectorAll('.gear').forEach((b) => b.insertAdjacentHTML('afterbegin', GEAR));
  hud.hint.innerHTML = '<b class="keys">PRESS ANY CONTROL TO GO</b>' +
    '<span class="keys"><kbd data-key="left">A</kbd><kbd data-key="right">D</kbd> steer</span><span class="keys"><kbd data-key="tuck">W</kbd> tuck</span><span class="keys"><kbd data-key="carve">S</kbd> carve</span><span class="keys"><kbd data-key="respawn">⌫</kbd> last gate</span>' +
    '<b class="touch-msg">PRESS ANY BUTTON TO GO</b>';
  showKeys();
  setupKeybindUI($('keybinds'), $('keybind-hint'));
  const mountain = track.name ?? mountainName(track.date);
  const MOUNTAIN = mountain.toUpperCase();
  fillMenu(track, mountain);
  hud.root.classList.toggle('night', night);
  const coins = setupCoins(sound, () => reveal.active || mode === 'podium', () => globeDot());
  coinsUI = coins;
  /** The little dot on Customize (and Snow globes): you can open a globe. */
  function globeDot(): void {
    const can = shop.free > 0 || shop.epic > 0 || (coinsUI?.balance ?? 0) >= CASES.price;
    document.querySelectorAll<HTMLElement>('.dot').forEach((d) => (d.hidden = !can));
  }
  // What you own from the shop (the server's answer replaces this device's copy).
  setTimeout(() => void shop.load().then((ok) => {
    if (ok) customizer.sync();
    globeDot();
  }), 1200);
  setTimeout(() => void titles.load().then(() => {
    refreshMenu();
    claimTitleCoins(); // titles earned before they paid coins, or while offline
    secretTitle.maybeShow(titles.earned); // a secret title given by hand: its popup
    // Dev only: ?secret=dead_heat shows that popup (and lists the title as yours) without being given it.
    const preview = import.meta.env.DEV ? new URLSearchParams(location.search).get('secret') : null;
    if (preview) {
      titles.markEarned(preview);
      secretTitle.preview(preview);
    }
  }), 1300);
  /** Get paid for newly earned titles: chips + flying coins on the finish screen or menu, else just the balance. */
  function claimTitleCoins(): void {
    void titles.claim().then((r) => {
      if (!r) return;
      if (r.rewards.length && mode === 'finish') coins.celebrate(r.rewards, r.coins, $('finish-rewards'));
      else if (r.rewards.length && (mode === 'menu' || mode === 'podium')) coins.celebrate(r.rewards, r.coins, $('menu-rewards'));
      else coins.setBalance(r.coins);
      if (mode === 'cases') cases.refresh();
    });
  }
  const leaderboard = setupLeaderboard(track, () => best, (t) => fillHead(t, $('board-day'), $('board-diff')), (rewards, balance) => {
    // After a run: under the result, with coins flying into the counter. When the game opens
    // (catch-up and closed days' podiums): on the menu. Mid-race: just the new balance.
    if (mode === 'finish') {
      coins.celebrate(rewards, balance, $('finish-rewards'));
      // A new title from this run? (medals, streaks …) Its coins come after the run's.
      void titles.load().then((fresh) => {
        if (fresh.length) claimTitleCoins();
      });
    }
    else if (mode === 'menu' || mode === 'podium') coins.celebrate(summarize(rewards, track.date), balance, $('menu-rewards'));
    else coins.setBalance(balance);
    if (mode === 'cases') cases.refresh();
    if (rewards.some((r) => r.globes)) void shop.load().then(() => { // a podium's snow globes: ready to open
      globeDot();
      if (mode === 'cases') cases.refresh();
    });
    quests.refresh(); // a medal may have finished one
  }, () => shop.supporter, () => visiting);
  let toastTimer = 0;
  const questsUI = setupQuests($('quests'), {
    coins,
    shop,
    globe: GLOBE,
    opened: () => (stored('skidle.quests') === null ? null : stored('skidle.quests') === 'open'),
    setOpened: (open) => store('skidle.quests', open ? 'open' : 'folded'),
    host: () => (mode === 'finish' ? $('finish-rewards') : mode === 'menu' ? $('menu-rewards') : null),
    toast: (html) => {
      const t = $('title-toast');
      if (mode !== 'race' || replay || !t.hidden) return;
      t.innerHTML = html;
      t.hidden = false;
      t.classList.remove('pop');
      void t.offsetWidth; // restart the animation
      t.classList.add('pop');
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => (t.hidden = true), 2600);
    },
    openGlobes: (epic) => openCases(epic),
    changed: () => globeDot(),
  });
  const quests = { refresh: () => !track.lessons && leaderboard.ranked() && questsUI.refresh(), render: (show: boolean) => questsUI.render(show && !track.lessons) };
  whenShown(() => {
    setTimeout(() => flag('waiting', false), LOADING.slideAt * 1000); // the screen slides in as the mountains slide away
    quests.refresh();
  });

  // --- Ghost: your best run. Inputs are replayed
  // once on load to check they still reproduce the time (they won't if the physics changed).
  const ghost = new Ghost(scene, world);
  let ghostPref = stored('skidle.ghost') !== '0'; // the player's setting
  ghost.visible = ghostPref;
  let bestInputs: number[] | null = null;
  let ghostLabel: { who: string; time: number } | null = null; // what the ghost is (null = none)
  // The skier just ahead of you on the leaderboard (the last one, if you have no time yet): looked
  // up when the game opens, after a new best and now and then on a restart, and swapped in only
  // while you're not skiing. Or a skier you picked on the leaderboard (Race), until you pick again or reload.
  const rival = new Ghost(scene, world, GHOST.rivalColor);
  let rivalPref = stored('skidle.rival') !== '0';
  let podiumPref = stored('skidle.podiumOff') !== '1'; // yesterday's podium when the game opens (Settings)
  const showAttempts = (on: boolean) => $('board-list').classList.toggle('no-eff', !on); // everyone's attempts and time on the leaderboard
  showAttempts(stored('skidle.attempts') !== '0');
  let picked: string | null = null; // the skier you chose to race
  let pickedCode: string | null = null; // … from their "Race me" link, with this code in it
  const showRival = () => (rival.visible = rivalPref || picked !== null);
  showRival();
  let rivalInfo: { rank: number; name: string; title?: string | null; supporter?: boolean; time: number } | null = null; // who is loaded
  let rivalNext: NextRun | null | undefined; // the latest answer, not loaded yet (null = nobody ahead)
  let rivalAt = Infinity; // when it was last asked (the first time is once the game is up and running)
  let rivalToken = 0;
  let rivalTries = 0;
  /** ahead: look for someone faster than this; tries: how many more to ask for if a run no longer replays. */
  async function findRival(ahead: number | null = best?.time ?? null, tries = 3): Promise<void> {
    if (picked === null && (!rivalPref || !leaderboard.ranked())) return;
    const token = ++rivalToken;
    rivalAt = performance.now();
    rivalTries = picked === null ? tries : 0;
    const r = await (picked === null ? leaderboard.nextRun(ahead) : pickedCode ? leaderboard.sharedRun(picked, pickedCode) : leaderboard.watchRun(picked)); // (they may have a new best)
    if (token !== rivalToken || !r) return;
    rivalNext = r.run;
    // Not mid-run: then it waits for the next restart. (On the finish screen it's ready before you restart.)
    if (mode === 'finish' || (!state.started && !replay)) useRival();
  }
  /** Load the latest answer, and drop a skier you've since beaten. */
  function useRival(): void {
    const n = rivalNext;
    rivalNext = undefined;
    if (n === undefined) {
      if (picked === null && rivalInfo && best && best.time <= rivalInfo.time) {
        rivalInfo = null;
        rival.load([]);
      }
    } else if (!n || !rivalInfo || n.name !== rivalInfo.name || n.time !== rivalInfo.time) {
      const time = rival.load(n ? decodeRLE(n.inputs) : [], n ? cleanLoadout(n.loadout) : null);
      const ok = n && time !== null && Math.abs(time - n.time) < 1e-6; // see checkInputs
      rivalInfo = ok ? n : null;
      if (n && !ok) {
        rival.load([]); // a run that no longer replays: the one above them, then
        if (rivalTries > 0) void findRival(n.time, rivalTries - 1);
      }
    } else rivalInfo = n; // the same run: just the rank or title
    tagRival();
  }
  /** The name tag and the live gap follow who you're racing. */
  function tagRival(): void {
    if (rivalInfo) nametag.set(rivalInfo.name, rivalInfo.title, rivalInfo.supporter);
    showBest();
  }
  const rivalOn = () => rival.visible && rivalInfo !== null;
  /** The live gap is to your own best; to the other skier if you picked them, or that's off, or you have none. */
  const gapToRival = () => rivalOn() && (picked !== null || !(ghostPref && ghost.loaded));
  function checkInputs(rle: number[] | undefined, time: number): number[] | null {
    if (!rle) return null;
    const inputs = decodeRLE(rle);
    const check = simulate(world, inputs);
    // Not ===: the server's copy of the time comes back rounded to 15 digits (Postgres float8 →
    // JSON), so it is off in the last bits. A run that truly no longer replays misses by far more.
    if (check.finished && Math.abs(raceTime(check) - time) < 1e-6) return inputs;
    console.warn(`Saved run no longer replays to ${time} s (got ${check.finished ? raceTime(check) : 'no finish'})`);
    return null;
  }
  function useBestInputs(rle: number[] | undefined, time: number): void {
    bestInputs = checkInputs(rle, time);
    loadBestGhost();
  }
  function loadBestGhost(): void {
    ghost.visible = ghostPref;
    ghostLabel = bestInputs && best ? { who: 'your best', time: best.time } : null;
    // A best from before outfits were saved with runs wears today's outfit.
    if (bestInputs) ghost.load(bestInputs, cleanLoadout(best?.loadout) ?? customizer.loadout());
    else ghost.load([]);
  }
  if (best) useBestInputs(best.inputs, best.time);
  let speedoMode: SpeedoMode = 'compact';
  const sv = stored('skidle.speedo');
  if (sv === 'off' || sv === 'compact' || sv === 'dial' || sv === 'detailed') speedoMode = sv;
  speedo.setMode(speedoMode);
  readout.setMode(speedoMode);
  let cameraPrefs = CAMERA_DEFAULTS;
  try {
    cameraPrefs = cleanCameraPrefs(JSON.parse(stored('skidle.camera') ?? '{}'));
  } catch {
    /* bad data: the defaults */
  }
  cam.setPrefs(cameraPrefs);
  let camPreview: keyof CameraPrefs | 'pads' | null = null; // a camera or button size slider is being dragged in the settings
  // How much shows while racing. Not on the bunny hill: what it teaches is on that display.
  const showHud = () => {
    if (track.lessons) return;
    $('hud').dataset.size = minimal ? 'small' : hudSize;
    $('hud').dataset.pops = minimal ? 'small' : hudPops;
    $('hud').toggleAttribute('data-minimal', minimal);
  };
  const pick = <T extends string>(v: string | null, ...all: T[]): T => all.find((x) => x === v) ?? all[0];
  let hudSize = pick<HudSize>(stored('skidle.hudSize'), 'full', 'small', 'hidden');
  let hudPops = pick<HudPops>(stored('skidle.hudPops'), 'full', 'small', 'off');
  let minimal = stored('skidle.minimal') === 'on';
  showHud();
  const settings = setupSettings(sound, {
    minimal,
    chat: stored('skidle.chat') !== 'off',
    onChat(on) {
      store('skidle.chat', on ? 'on' : 'off');
      live?.setChat(on);
    },
    onMinimal(on) {
      store('skidle.minimal', (minimal = on) ? 'on' : 'off');
      showHud();
    },
    hudSize,
    onHudSize(v) {
      store('skidle.hudSize', (hudSize = v));
      showHud();
    },
    hudPops,
    onHudPops(v) {
      store('skidle.hudPops', (hudPops = v));
      showHud();
    },
    camera: cameraPrefs,
    onCamera: (p) => {
      cam.setPrefs(p);
      store('skidle.camera', JSON.stringify(p));
    },
    onCameraPreview: (which) => {
      if (which && shot !== 'chase') {
        cam.snap(state.x, state.y, state.z, state.heading);
        shot = 'chase';
        director.glide(CAMERA.glideTime / 2, performance.now());
      }
      if (which === 'shake') cam.shake(CAMERA.crashShake);
      camPreview = which;
    },
    padSize: Math.min(100, Math.max(0, Number(stored('skidle.pads') ?? 50) || 0)),
    onPadSize: (v) => store('skidle.pads', String(v)),
    rival: rivalPref,
    attempts: stored('skidle.attempts') !== '0',
    onAttempts(on) {
      store('skidle.attempts', on ? '1' : '0');
      showAttempts(on);
    },
    podium: podiumPref,
    onPodium(on) {
      podiumPref = on;
      store('skidle.podiumOff', on ? '0' : '1');
    },
    onRival: (on) => {
      rivalPref = on;
      if (!on) picked = null;
      showRival();
      store('skidle.rival', on ? '1' : '0');
      if (on && !rivalInfo) void findRival();
      showBest();
    },
    ghost: ghost.visible,
    onGhost: (on) => {
      ghostPref = on;
      ghost.visible = on;
      store('skidle.ghost', on ? '1' : '0');
      showBest();
    },
    graphics: quality.mode,
    onGraphics: (m) => quality.set(m),
    speedo: speedoMode,
    onSpeedo: (m) => {
      speedo.setMode(m);
      readout.setMode(m);
      store('skidle.speedo', m);
    },
  });

  // --- Camera shots (see render/director.ts).
  type Shot = 'menu' | 'chase' | 'finish' | 'custom' | 'profile' | 'overview' | 'cine' | 'free';
  let shot: Shot = 'menu';
  const director = new CameraDirector(cam.camera);
  const shotPose = newPose();
  let shotX = 0, shotZ = 0;

  // --- Screens.
  let mode: Mode = 'menu';
  let returnTo: Mode = 'menu'; // where Back goes from the leaderboard / settings
  let finishShownAt = 0;
  let finishShotAt = 0;
  let emoteFrom = 0; // when your emote starts (0: not doing one)
  let emoteTurn = 0; // how far you hop round for it, to face the camera
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let finishAngle: number = FINISH_STOP.camAngles[0]; // the one of camAngles it's using
  let finishTurn = finishAngle; // … eased
  let finishSide = 0; // which side of the skier that camera is on (eases to the side they stopped facing)
  const finishHeading = Math.atan2(track.finish.dx, track.finish.dz);
  const screen = (m: Mode) => $(m === 'customize' ? 'custom' : m);
  let slideTimer = 0;
  let slides = 0;
  let leftReplay = false; // a replay just closed: its controls are gone, and the race ones never showed
  /** The old screen slides out while the new one slides in ("Motion" in style.css). */
  function slideOver(from: Mode, to: Mode): void {
    const pair = (...list: Mode[]) => list.includes(from) && list.includes(to);
    const blurred = (m: Mode) => ['board', 'pause', 'settings', 'cases', 'howto'].includes(m);
    document.querySelectorAll('#hud > section.leaving').forEach((s) => s.classList.remove('leaving'));
    if (!(from === 'race' && leftReplay)) screen(from).classList.add('leaving');
    leftReplay = false;
    flag('same-title', pair('menu', 'board'));
    flag('same-logo', pair('menu', 'board', 'customize', 'cases', 'profile', 'settings', 'howto'));
    flag('unblur', blurred(from) && !blurred(to));
    flag('unfade', to === 'race');
    clearTimeout(slideTimer);
    const token = ++slides;
    // Timed from the first frame that shows it: opening a screen can take a moment.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (token !== slides) return;
      slideTimer = window.setTimeout(() => {
        screen(from).classList.remove('leaving');
        flag('unblur', false);
        flag('unfade', false);
      }, UI.slideOutTime * 1000);
    }));
  }
  function setMode(m: Mode): void {
    if (m !== 'finish') reveal.cancel();
    if (m !== mode) streak.close();
    if (mode === 'customize' && m !== 'customize') customizer.leave();
    if (mode === 'profile' && m !== 'profile') dressUp(customizer.loadout()); // someone else's outfit comes off
    // Each screen has a camera shot; a new one is glided to. (Leaderboard, settings and pause keep
    // the shot behind them.)
    const next: Shot = m === 'menu' || m === 'podium' ? 'menu' : m === 'customize' || m === 'cases' ? 'custom' : m === 'profile' ? 'profile'
      : m === 'finish' ? 'finish' : m === 'race' ? raceShot() : shot;
    if (next !== shot) {
      shot = next;
      // Just over the line: a slower swing round to the front while the skier pulls up.
      director.glide(next === 'finish' && mode === 'race' && !replay ? FINISH_STOP.camTime : CAMERA.glideTime, performance.now());
      if (next === 'finish') {
        finishShotAt = performance.now();
        finishAngle = finishTurn = FINISH_STOP.camAngles[0];
      }
    }
    overviewScene(shot === 'overview');
    if (m !== mode) slideOver(mode, m);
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
  const totalGates = track.gates.length;
  let acc = 0;
  let flashUntil = 0;
  let splitUntil = 0;
  let popupUntil = 0;
  let landingUntil = 0;
  let seenLand = -1;
  let seenShortcuts = 0;
  let seenMissed = 0;
  let gateRun = 0; // clean gates in a row
  let gatesMissed = 0;
  let closeCallAt = 0; // when the next one may be heard
  let seenRespawns = 0;
  let seenSplits = 0;
  let seenFalls = 0;
  let wasFalling = false;
  let seenCrashes = 0;
  let seenZaps = 0; // lightning strikes already shown
  let stormTold = false; // the storm's rule has been explained (once a visit)
  let crackleAt = 0;
  const gust = { x: 0, z: 0, ax: 0, az: 0 };
  let wasDown = false; // lying in the snow after a crash
  let seenPassed = 0;
  let wasStarted = false;
  let goShown = false; // GO already shown for this run
  let airFrom = -1; // tick the current jump left the ground (-1 = on the ground)
  let lastAir = 0; // seconds in the air of the last jump
  const clock = new ClockGuard();
  let youProgress = 0; // furthest you've got down the course this run (for the gap readout)
  let gapAt = 0;
  let crewAt = 0; // when the compare list is worked out again
  let lastGap: number | null = null;
  // Countdown: the full 3-2-1 when you start from the menu; restarts flash GO when you set off.
  let countdownEnd = 0; // when the running 3-2-1 reaches GO (0 = none running)
  let countdownShown = -1; // last number shown (3, 2, 1, 0 = GO)
  let goUntil = 0;

  // Replay: recorded inputs drive the sim instead of the controls (watch a run, scrub, speed).
  // length: ticks it plays (a little past the finish, and until everyone's home when comparing).
  interface Replay { inputs: number[]; who: string; splitTicks: number[]; length: number }
  let replay: Replay | null = null;
  let replayIndex = 0;
  let replayPlaying = false;
  let replaySpeed = 1;
  // Replay camera: behind the skier, or the mountain view (high over the slope, the whole line drawn).
  // … or cinematic: cuts between cameras like the recap video (render/cinema.ts).
  // … or free: you move it (render/freeCam.ts). Computers only, it needs a mouse; every replay starts with one of the others.
  type ReplayView = 'chase' | 'cine' | 'overview' | 'free';
  const VIEWS: ReplayView[] = ['chase', 'cine', 'overview'];
  let replayView: ReplayView = VIEWS.find((v) => v === stored('skidle.replayView')) ?? 'chase';
  const hasMouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (hasMouse) VIEWS.push('free');
  const freeCam = new FreeCam(world);
  const cinema = new Cinema(world);
  let cineShot = -1; // the shot on screen (a new one is a cut)
  const crew = new Crew(scene, world, $('crew-tags')); // others in the replay (comparing)
  let watched: CrewRun | null = null; // the run being replayed
  let others: CrewRun[] = []; // … and who it's compared with
  const overTrail = new OverviewTrail(scene, world);
  const overMarker = new OverviewMarker(scene);
  const overCam = { x: 0, y: 0, z: 0, ok: false }; // the point the mountain view follows (smoothed)
  const baseFog = scene.fog instanceof THREE.Fog ? { near: scene.fog.near, far: scene.fog.far } : null;
  function raceShot(): Shot {
    return replay && replayView !== 'chase' ? replayView : 'chase';
  }
  /** Switch the replay camera (V, or the buttons). */
  function setReplayView(v: ReplayView): void {
    replayView = v;
    fitReplay();
    if (v !== 'free') store('skidle.replayView', v);
    showReplayView();
    if (mode === 'race') refreshShot();
  }
  function showReplayView(): void {
    hud.replayView.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === replayView));
    flag('free', replayView === 'free');
  }
  /** Pick the shot for the current screen again (glide to it), and set the scene up for it. */
  function refreshShot(): void {
    const next = raceShot();
    if (mode !== 'race') return;
    if (next !== shot) {
      if (next === 'chase') cam.snap(state.x, state.y, state.z, state.heading); // its smoothing is stale
      if (next === 'overview') overCam.ok = false;
      if (next === 'free') freeCam.follow(cam.camera.position, state.x, state.y, state.z);
      const cut = next === 'cine' || shot === 'cine'; // its cameras can be far away: no gliding there and back
      shot = next;
      cineShot = -1;
      if (cut) director.cut();
      else director.glide(CAMERA.glideTime, performance.now());
    }
    overviewScene(shot === 'overview');
  }
  /** The free camera goes back to circling the skier (F, or the button). */
  function freeFollow(): void {
    if (shot !== 'free' || !freeCam.flying) return;
    freeCam.follow(cam.camera.position, state.x, state.y, state.z);
    director.glide(CAMERA.glideTime, performance.now());
  }
  /** The ribbon, the marker and far fog exist only in the mountain view. */
  function overviewScene(over: boolean): void {
    if (over !== sunWide) sunBox(over);
    overTrail.visible = over && !crew.on; // (comparing: src/replayCrew.ts draws everyone's)
    overMarker.visible = over;
    if (scene.fog instanceof THREE.Fog && baseFog) {
      scene.fog.near = over ? Math.max(baseFog.near, OVERVIEW.fogNear) : baseFog.near;
      scene.fog.far = over ? Math.max(baseFog.far, OVERVIEW.fogFar) : baseFog.far;
    }
  }
  /** Trail paint at full strength for the ribbon (Classic's grey groove gets a stand-in colour). */
  function ribbonPaint(slot: Slot): Paint {
    return ghostTrailPaint(slot) ?? ghostTrailPaint({ item: 'tint', colour: OVERVIEW.classicColour })!;
  }
  /** Replay a run once, keeping where it was every tick, and build its ribbon. */
  /** The line for the mountain view. Gives the run's top speed (m/s). */
  function buildOverview(inputs: number[]): number {
    let peak = 0;
    const path = newRunPath(inputs.length + 1);
    const s = startState();
    const put = (i: number) => {
      path.x[i] = s.x;
      path.z[i] = s.z;
      path.air[i] = s.airborne || s.falling > 0 ? 1 : 0;
    };
    put(0);
    for (let i = 0; i < inputs.length; i++) {
      step(s, inputs[i], world);
      peak = Math.max(peak, speedOf(s));
      put(i + 1);
    }
    path.length = inputs.length + 1;
    const paint = ribbonPaint((replayOutfit ?? customizer.loadout()).trail);
    overTrail.build(path, paint);
    const c = [0, 0, 0];
    paint(0, c);
    overMarker.setColour(c[0], c[1], c[2]);
    return peak;
  }
  /** How long the replay plays: to the line, or a little longer to see everyone in. */
  function fitReplay(): void {
    if (!replay) return;
    const after = Math.max(crew.on ? COMPARE.after : 0, replayView === 'cine' ? CINEMA.after : 0);
    replay.length = Math.max(replay.inputs.length, crew.length) + Math.round(after * SIM.tickRate);
    const total = Math.max(1, replay.length);
    hud.replayTicks.innerHTML = replay.splitTicks.map((t) => `<i style="left:${(100 * t) / total}%"></i>`).join('');
    if (replayView === 'cine') cinema.plan(crew.runs, replay.length);
  }
  // The run that just finished (for Watch replay / See where you missed).
  let lastRun: { inputs: number[]; time: number; tag: string; name: string } | null = null;
  const nametag = new NameTag($('nametag')); // over the skier in a replay, or over the other skier's ghost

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
    $('menu-medals').innerHTML = medalRow(medals, best?.time) + nextMedalNote(medals, best?.time);
    if (gapToRival()) hud.gapRef.textContent = `vs #${rivalInfo!.rank} ${rivalInfo!.name}`;
    else hud.gapRef.textContent = ghostLabel ? `vs best ${fmt(ghostLabel.time)}` : '';
  }

  // Dev/admin only: ?at=<metres> starts that far down the course (to look at one section).
  // --- The bunny hill: no menu, no leaderboard, nothing saved; a coach instead.
  const coach = track.lessons ? setupCoach($('coach'), track, () => sound.split(true), () => leaveBunny()) : null;
  if (coach) {
    hud.root.dataset.bunny = '';
    $('coach').hidden = false;
  }
  // --- A live match: no menu, no leaderboard, nothing saved; the server keeps the times.
  const matchSkiers = liveRoom ? new LiveSkiers(scene, world, $('race')) : null;

  /** What the winner does beside the results. */
  function champEmote(): SkierView['emote'] {
    const id = live?.winner?.emote ?? FREE_EMOTE;
    return emoteOf(id) && !calm.matches ? { id, t: Math.max(0, performance.now() - stageAt) / 1000, turn: LIVE.stageAngle } : null;
  }
  let stageAt = 0, staged: SkierView | null = null, wasWatching: number | null = null; // the winner beside the results, since when; who the camera was on
  let pushFrom = 0, pushUntil = 0; // a round's GO: you leave with everyone, and have until then to press something
  let liveLast: Best | null = null; // your last run that counted, whichever round
  let liveAt = 0; // when to stand at the start again after a finish (0: not finished)
  const live: Match | null = liveRoom && matchSkiers ? setupMatch({
    room: liveRoom, mountain: track.name ?? mountainName(track.date), hud: hud.root, sound, skiers: matchSkiers,
    inputs: () => encodeRLE(recorder.inputs), ticks: () => recorder.inputs.length, mask: () => recorder.inputs[recorder.inputs.length - 1] ?? 0, gates: () => state.nextGate, loadout: () => customizer.loadout(), chat: stored('skidle.chat') !== 'off',
    countdown: (at) => {
      if (at <= performance.now()) return;
      countdownEnd = at;
      countdownShown = -1;
      pushFrom = at;
      pushUntil = at + LIVE.push * 1000;
    },
    restart: () => restart(),
    wipe: () => {
      best = null;
      bestInputs = null;
      loadBestGhost();
    },
    souls: (n) => {
      skierView.setSouls(n);
      matchSkiers.setSouls(n);
    },
    go: (url) => goTo(url),
    ended: async () => {
      const fresh = await titles.load();
      if (fresh.length) claimTitleCoins();
      return fresh;
    },
  }) : null;
  /** Over the line in a match: how it went, and back to the start. */
  function liveFinish(): void {
    if (liveAt) return;
    liveAt = performance.now() + LIVE.again * 1000;
    flag('void', false);
    const time = raceTime(state), inputs = encodeRLE(recorder.inputs), better = !state.voided && !clock.slow && (!best || time < best.time);
    live!.finished(inputs, { time, voided: state.voided, slow: clock.slow, gate: state.nextGate + 1, splits: state.splits.slice(), last: liveLast, best });
    hud.split.hidden = true;
    if (!state.voided && !clock.slow) liveLast = { time, splits: state.splits.slice() };
    if (better) {
      best = { time, splits: state.splits.slice(), inputs };
      useBestInputs(inputs, time);
    }
    sound.finish(better);
  }
  function goBunny(): void {
    goTo('/?learn');
  }
  /** Off to the day's mountain; ski = straight into a run. */
  function leaveBunny(ski = false): void {
    store('skidle.bunny', '1'); // seen it: the menu stops offering it
    try {
      if (ski) sessionStorage.setItem('skidle.go', '1');
    } catch {
      /* storage blocked: they land on the menu */
    }
    goTo('/');
  }
  function finishBunny(): void {
    hud.gapline.hidden = true;
    sound.finish(true);
    const learned = coach!.results();
    const n = learned.filter((l) => l.done).length;
    hud.finishLabel.textContent = 'BUNNY HILL · FINISHED';
    hud.finishTime.textContent = n === learned.length ? 'READY!' : 'NICE!';
    hud.finishTime.classList.remove('struck');
    hud.finishBadges.innerHTML = state.voided ? badge('red', 'MISSED A GATE') : badge('green', `${n} OF ${learned.length} LEARNED`);
    hud.finishNote.textContent = state.voided ? "On a real mountain this run wouldn't get a time. After a miss, go back to the last gate."
      : n === learned.length ? "You know everything you need. Now for today's mountain." : 'Schuss it again to try the rest, or head for the mountain.';
    $('finish-medals').innerHTML = $('finish-rewards').innerHTML = '';
    $('finish-card-head').textContent = 'LESSONS';
    hud.finishSplits.innerHTML = learned.map((l) => `<div class="lesson-row${l.done ? ' done' : ''}"><i>${l.done ? '✓' : ''}</i>${l.name}</div>`).join('');
    hud.finishFoot.innerHTML = '';
    showNameCard(false);
    hud.finishCtaLabel.textContent = "SKI TODAY'S MOUNTAIN";
    hud.finishWatchLabel.textContent = 'Again';
    hud.finishWatch.hidden = hud.finishWatchSep.hidden = false;
    hud.finishBoard.hidden = hud.finishBoardSep.hidden = true;
    store('skidle.bunny', '1');
    bunnyStep('ski');
    if (titles.earned.has('snow_bunny')) return; // collected before
    store('skidle.bunnyOwed', '1'); // collected below, or later if they have no name yet or are offline
    const token = finishToken;
    void leaderboard.name().then(async (name) => {
      if (token !== finishToken || mode !== 'finish') return;
      if (name) await collectBunny();
      else if (name === '') bunnyStep('name');
      else bunnyNote("You're offline, so your rewards will be waiting on the menu.");
    });
  }
  // The bunny hill's finish screen. The big button is always the mountain (2026-12-31: 15% of new phone players stopped
  // here, when it was the rewards); the small one picks a name (rewards live on it) or opens the globe. Left for
  // later, they wait on the menu.
  let bunnyNext: 'name' | 'globe' | 'ski' = 'ski';
  const bunnyNote = (t: string) => (hud.finishNote.textContent = t);
  const bunnyPrizes = (got: boolean) => ($('finish-rewards').innerHTML =
    `<span class="reward">${titleTag('snow_bunny')}<span>${got ? 'New title' : 'Title'}</span></span><span class="reward" style="animation-delay:.12s">${GLOBE}<span>Free snow globe</span></span>`);
  function bunnyStep(step: typeof bunnyNext): void {
    bunnyNext = step;
    showNameCard(false); // the name is asked in a popup when they press the button (the corner card was easy to miss)
    hud.finishBoard.hidden = hud.finishBoardSep.hidden = true;
    hud.finishCtaLabel.textContent = "SKI TODAY'S MOUNTAIN";
    $('name-card-head').textContent = 'PICK A NAME TO GET YOUR REWARDS';
    hud.finishAnon.textContent = 'Not now';
    $('finish-watch-icon').hidden = true; // (nothing to play here)
    hud.finishWatchLabel.textContent = step === 'name' ? 'Get my rewards' : step === 'globe' ? 'Open my snow globe' : 'Again';
    if (step !== 'name') return;
    bunnyPrizes(false);
    bunnyNote('Yours once you pick a name, now or later.');
  }
  /** Ask the server for the bunny hill's reward. True once it's on the account. */
  let collecting = false;
  async function collectBunny(): Promise<boolean> {
    if (collecting) return false;
    collecting = true;
    const r = await online.claimBunny();
    collecting = false;
    if (!r?.ok) {
      if (coach && mode === 'finish') {
        bunnyStep('ski');
        bunnyNote("Couldn't reach the server. Your rewards will be waiting on the menu.");
      }
      return false;
    }
    store('skidle.bunnyOwed', '0');
    shop.free = r.free;
    globeDot();
    await titles.load();
    if (r.fresh) sound.medal('gold');
    if (coach && mode === 'finish') {
      bunnyStep(r.free > 0 ? 'globe' : 'ski');
      if (r.fresh) {
        bunnyPrizes(true);
        bunnyNote('Two rewards for you:');
      } else $('finish-rewards').innerHTML = '';
    } else if (mode === 'menu') {
      if (r.fresh) bunnyPrizesOnMenu();
      refreshMenu();
    }
    return true;
  }
  // Wildlife Menace: skiing at animals, counted over all your runs on this device. Its popup comes up on the menu.
  let asking = false;
  async function claimWildlifeMenace(): Promise<void> {
    if (asking || stored('skidle.menace') === '1' || (Number(stored('skidle.animals')) || 0) < LIFE.animals.charge.goal) return;
    asking = true;
    const r = await online.claimWildlifeMenace();
    asking = false;
    if (!r?.ok) return; // offline or no name yet: asked again on the menu
    store('skidle.menace', '1');
    await titles.load();
    claimTitleCoins();
    secretTitle.maybeShow(titles.earned);
  }
  life.onCharge = () => {
    if (replay || coach || mode !== 'race' || stored('skidle.menace') === '1') return;
    store('skidle.animals', String((Number(stored('skidle.animals')) || 0) + 1));
    void claimWildlifeMenace();
  };
  function bunnyPrizesOnMenu(): void {
    $('menu-rewards').innerHTML = `<span class="reward">${titleTag('snow_bunny')}<span>New title</span></span><button type="button" class="reward" id="menu-free">${GLOBE}<span>Open your free snow globe</span></button>`;
    $('menu-free').addEventListener('click', () => {
      $('menu-rewards').innerHTML = '';
      openCases();
    });
  }
  // Yesterday's podium (src/podium.ts): plays once a day, when the game is opened. Never on someone's first day
  // (user, 2026-12-26): who is new when the page opens counts as having seen it.
  let podiumSeen = false; // this visit (storage can be blocked)
  let justOpened = false; // plainly: not from a link to something else
  const podiumTry = import.meta.env.DEV && new URLSearchParams(location.search).has('podium'); // dev: on any day, every time
  const podiumDue = () => !coach && !live && (podiumTry || (podiumPref && track.date === gameDate() && !podiumSeen && !newHere() && stored('skidle.podium') !== gameDate()));
  function openPodium(): boolean {
    if (mode !== 'menu' || !podiumDue() || !podium.ready(podiumTry ? '' : gameDate()) || document.querySelector('#hud [role="dialog"]:not([hidden])')) return false;
    podiumSeen = true;
    store('skidle.podium', gameDate());
    setMode('podium');
    podium.play();
    return true;
  }
  function closePodium(): void {
    if (mode !== 'podium') return;
    podium.stop();
    setMode('menu');
    refreshMenu();
    askWelcome(); // whatever else was waiting: the patch notes
  }
  $('podium-go').addEventListener('click', closePodium);
  /** First visit: ask whether they want the tutorial before anything else. */
  function askWelcome(): void {
    if (!newHere() || stored('skidle.welcomed') === '1' || new URLSearchParams(location.search).has('watch')) return news.maybeShow();
    news.markSeen(); // new here: no patch notes popup
    $('welcome-title-tag').innerHTML = titleTag('snow_bunny');
    $('welcome').hidden = false;
  }
  function closeWelcome(learn: boolean): void {
    if ($('welcome').hidden) return;
    if ($('welcome').classList.contains('leaving')) return; // already on its way out
    store('skidle.welcomed', '1');
    leavePopup($('welcome'));
    if (learn) goBunny();
    else startRun();
  }
  function leavePopup(el: HTMLElement): void {
    el.classList.add('leaving');
    setTimeout(() => {
      el.hidden = true;
      el.classList.remove('leaving');
    }, UI.slideOutTime * 1000);
  }
  // Patch notes: the newest once on the menu for returning players (src/news.ts, src/patchNotes.ts).
  let replyBox: FeedbackUI | null = null; // (set up further down)
  const news = setupNews({
    globe: GLOBE.replace('mini-globe', 'mini-globe epic'),
    async claimGift() {
      const r = await online.claimEpicGift();
      if (!r) return null;
      if (!r.ok) return 'name';
      shop.epic = r.epic ?? shop.epic;
      globeDot();
      if (r.fresh) sound.medal('gold');
      return 'ok';
    },
    openGift: () => openCases(true),
    replies: () => replyBox?.replies ?? [],
    openReply: (id) => replyBox?.openReply(id),
    stored,
    store,
    newHere: () => newHere(),
    leave: leavePopup,
    ok: () => mode === 'menu' && !coach && !reveal.active && !account.isOpen && $('welcome').hidden && $('challenge').hidden && $('calendar').hidden
      && $('name-ask').hidden && $('streak').hidden && $('secret-title').hidden && $('flag-ask').hidden && !('waiting' in hud.root.dataset) && !new URLSearchParams(location.search).has('watch'),
  });
  $('menu-news').addEventListener('click', () => mode === 'menu' && news.toggleMenu());
  // The day changes while the page is open (user, 2026-12-21: you could keep racing yesterday's mountain
  // forever without knowing). Once, on the menu or finish screen (never mid-run): go to today's, or stay
  // (it's a past mountain now: runs count on its All time board only, as the server already does).
  const openedOnToday = track.date === gameDate() && !coach;
  let toldNewDay = false;
  const fakeNewDay = import.meta.env.DEV && new URLSearchParams(location.search).has('newday'); // dev: act as if midnight just passed
  const newDayOk = () => (mode === 'menu' || mode === 'finish') && !reveal.active && !account.isOpen && !news.isOpen && !secretTitle.isOpen
    && $('welcome').hidden && $('challenge').hidden && $('calendar').hidden && $('name-ask').hidden && $('streak').hidden && $('flag-ask').hidden && !('waiting' in hud.root.dataset);
  const closeNewDay = (go: boolean): void => {
    if (go) return goTo('/');
    leavePopup($('new-day'));
    refreshMenu();
  };
  window.setInterval(() => {
    if (!openedOnToday || toldNewDay || (gameDate() === track.date && !fakeNewDay) || !newDayOk()) return;
    toldNewDay = true;
    $('new-day').hidden = false;
  }, 5000);
  $('new-day-go').addEventListener('click', () => closeNewDay(true));
  $('new-day-stay').addEventListener('click', () => closeNewDay(false));
  // A secret title someone was given (src/secretTitle.ts): its popup once, on the menu.
  const secretTitle = setupSecretTitle({
    stored,
    store,
    leave: leavePopup,
    ok: () => mode === 'menu' && !coach && !reveal.active && !account.isOpen && !news.isOpen && $('welcome').hidden && $('challenge').hidden && $('calendar').hidden
      && $('name-ask').hidden && $('streak').hidden && $('flag-ask').hidden && !('waiting' in hud.root.dataset) && !document.querySelector('.fly-coin'),
    wear: async (id) => {
      const ok = await titles.set(id);
      if (ok) refreshMenu();
      return ok;
    },
  });
  // Returning players without a flag: asked once to pick one (src/flagAsk.ts).
  const flagTry = import.meta.env.DEV && new URLSearchParams(location.search).has('flagask'); // dev: every time
  const flagAsk = setupFlagAsk({
    stored,
    store,
    leave: leavePopup,
    ok: () => mode === 'menu' && !coach && !reveal.active && !account.isOpen && !news.waiting && !news.menuOpen && !('waiting' in hud.root.dataset)
      && !document.querySelector('#hud [role="dialog"]:not([hidden]), .fly-coin') && !new URLSearchParams(location.search).has('watch'),
    name: () => leaderboard.name(),
    country: () => leaderboard.country(),
    save: (code) => leaderboard.setCountry(code),
    returning: !newHere(),
    preview: flagTry,
  });
  // Feedback and bug reports (src/feedback.ts), from Settings.
  const feedback = replyBox = setupFeedback({
    leave: leavePopup,
    onReplies: () => news.refresh(),
    globe: GLOBE,
    onGift(now) {
      coins.setBalance(now.coins);
      shop.free = now.free;
      globeDot();
      sound.medal('gold');
    },
    extra: () => ({ version: VERSION, day: track.date, track: `${track.seed}.${track.reroll}.${track.generatorVersion}`, today: gameDate(), graphics: quality.mode, level: quality.level, bunny: !!coach }),
  });
  $('settings-feedback').addEventListener('click', () => feedback.open());
  // About the developer: a small card from Settings.
  const aboutOpen = () => !$('about').hidden && !$('about').classList.contains('leaving');
  const closeAbout = () => aboutOpen() && leavePopup($('about'));
  $('settings-about').addEventListener('click', () => ($('about').hidden = false));
  $('about-close').addEventListener('click', closeAbout);
  $('settings-version').textContent = `v${VERSION}`;
  // The calendar of mountains (src/calendar.ts): past days are other mountains, so picking one loads the page with it.
  const calendar = setupCalendar({
    here: track.date,
    today: gameDate,
    supporter: () => shop.supporter,
    ski: (d) => {
      if (d === gameDate()) return goTo('/');
      if (leaderboard.knownName === '') return askName('past', () => goTo(`/?date=${d}`));
      goTo(`/?date=${d}`);
    },
    locked: () => online.logStep('cal_locked'),
    unlock: () => {
      online.logStep('cal_pack');
      openCustomize();
      customizer.showPack();
    },
    leave: leavePopup,
  });
  // "NEW" on the Past mountains button until the calendar has been opened once on this device.
  // (Phones use the dock's icon, menu-calendar-dock, instead of the button at the top.)
  const calNew = () => document.querySelectorAll<HTMLElement>('#menu-calendar .cal-new, #menu-calendar-dock .cal-new');
  calNew().forEach((el) => (el.hidden = stored('skidle.calendarSeen') === '1'));
  const openCalendar = calendar.open;
  calendar.open = (...a) => {
    online.logStep('calendar');
    store('skidle.calendarSeen', '1');
    calNew().forEach((el) => (el.hidden = true));
    openCalendar(...a);
  };
  for (const id of ['menu-calendar', 'menu-calendar-dock']) $(id).addEventListener('click', () => mode === 'menu' && calendar.open());
  $('menu-today').addEventListener('click', () => goTo('/'));
  $('board-ski').addEventListener('click', () => {
    const d = leaderboard.shownDay;
    if (d === gameDate()) return goTo('/');
    if (visiting && d === track.date) return goTo(`/?date=${d}`); // here to watch a run: now to ski it (locked: the calendar says why)
    if (dayState(d, gameDate(), shop.supporter) === 'locked') {
      showMenu();
      return calendar.open(d);
    }
    goTo(`/?date=${d}`);
  });

  // Friends (src/friends.ts): from the menu (top right, F), the leaderboard and Settings.
  const friends = setupFriends({
    leave: leavePopup,
    changed: () => mode === 'board' && void leaderboard.render(true),
    profile: (n) => {
      if (mode === 'settings') setMode(returnTo === 'pause' ? 'menu' : returnTo);
      openProfile(n);
    },
    nameless: () => leaderboard.knownName === '',
    pickName: (then) => {
      if (mode !== 'menu') showMenu();
      askName('menu', () => {
        refreshMenu();
        then();
      });
    },
  });
  const openFriends = () => friends.open();
  $('menu-friends').addEventListener('click', openFriends);
  $('board-friends').addEventListener('click', openFriends);
  $('settings-friends').addEventListener('click', openFriends);
  if (!coach) setTimeout(() => void friends.refresh(), 2500);
  setTimeout(() => friends.start(), 3000);
  /** The menu with nothing over it. */
  const menuFree = () => mode === 'menu' && !document.querySelector('#hud [role="dialog"]:not([hidden])');
  if (!coach) whenShown(() => setTimeout(() => feedback.showReplies(menuFree), 2500));

  // A shared link, /?race=Name&k=code: race that skier's ghost on today's mountain. It comes back after
  // the bunny hill, for friends who want to learn first.
  let raceCode: string | null = null; // from the link: lets us race them without being friends
  const raceName = ((): string | null => {
    if (coach) return null;
    const q = new URLSearchParams(location.search).get('race');
    raceCode = new URLSearchParams(location.search).get('k')?.slice(0, 32) ?? null;
    if (q !== null) history.replaceState(null, '', '/'); // a refresh is a normal visit
    let kept: string | null = null;
    try {
      kept = sessionStorage.getItem('skidle.race');
      if (q === null) raceCode = sessionStorage.getItem('skidle.raceCode');
      sessionStorage.removeItem('skidle.race');
      sessionStorage.removeItem('skidle.raceCode');
    } catch {
      /* storage blocked */
    }
    return (q ?? kept)?.slice(0, 32) || null;
  })();
  let challenger: NextRun | null = null; // null with the popup up: they have no run on this mountain
  let challengeAsked: Promise<online.Watched | null> | null = null;
  if (raceName && track.date === gameDate()) {
    challengeAsked = Promise.race([
      Promise.all([leaderboard.sharedRun(raceName, raceCode), leaderboard.name()])
        .then(([r, me]) => (me && me.toLowerCase() === raceName.toLowerCase() ? null : r)) // your own link
        .catch(() => null),
      new Promise<null>((ok) => setTimeout(() => ok(null), LOADING.challengeWait * 1000)),
    ]);
  }
  /** The popup for a shared link. False: nothing to show (offline, your own link). */
  async function askChallenge(): Promise<boolean> {
    const r = await challengeAsked;
    if (!r || mode !== 'menu') return false;
    challenger = r.run && checkInputs(r.run.inputs, r.run.time) ? r.run : null;
    const c = challenger;
    const t = c ?? r.locked ?? null; // locked: a link without their code (an old one): a time to beat, but no ghost
    $('challenge-top').textContent = t ? 'You’ve been challenged' : 'New mountain';
    $('challenge-title').textContent = t ? `Beat ${t.name}` : 'Your friend hasn’t skied today';
    $('challenge-time').hidden = !t;
    $('challenge-time').innerHTML = t ? `${fmt(t.time)}<small>#${t.rank} on ${esc(mountain)}</small>` : '';
    $('challenge-text').textContent = t && !c ? `Get to the bottom first.${r.locked?.private ? '' : ' Add them as a friend to race their ghost.'}` : c ? 'Their ghost skis the run with you. Get to the bottom first.' : 'There’s a new mountain every day. Set a time on this one and send it back.';
    $('challenge-go').firstElementChild!.textContent = c ? 'RACE' : 'SCHUSS';
    $('challenge-skip').textContent = newHere() ? 'Learn on the bunny hill first' : 'Not now';
    $('challenge').hidden = false;
    return true;
  }
  function closeChallenge(go: boolean): void {
    const el = $('challenge');
    if (el.hidden || el.classList.contains('leaving')) return;
    const learn = !go && newHere();
    store('skidle.welcomed', '1');
    leavePopup(el);
    if (go) {
      if (challenger) race(challenger, raceCode);
      else startRun();
    } else if (learn) {
      try {
        if (raceName) sessionStorage.setItem('skidle.race', raceName);
        if (raceName && raceCode) sessionStorage.setItem('skidle.raceCode', raceCode);
      } catch {
        /* storage blocked: they come back to the normal menu */
      }
      goBunny();
    }
  }
  $('challenge-go').addEventListener('click', () => closeChallenge(true));
  $('challenge-skip').addEventListener('click', () => closeChallenge(false));
  $('welcome-go').addEventListener('click', () => closeWelcome(true));
  $('welcome-skip').addEventListener('click', () => closeWelcome(false));
  /** Offer the bunny hill on the menu to people who haven't skied here before. */
  function newHere(): boolean {
    if (stored('skidle.bunny') === '1' || best) return false;
    try {
      return !Object.keys(localStorage).some((k) => k.startsWith('skidle.best.'));
    } catch {
      return true;
    }
  }

  const startAt = adminEnabled() ? Number(new URLSearchParams(location.search).get('at')) || 0 : 0;
  // Titles that unlock mid-run (airtime, speed, shortcuts …): only runs that count.
  const runTitles = setupRunTitles(titles, track.date, `${track.seed}.${track.reroll}.${track.generatorVersion}`, sound, $('title-toast'),
    () => leaderboard.ranked() && startAt === 0 && !!leaderboard.knownName && replay === null, () => claimTitleCoins(), () => quests.refresh()); // past mountains count too (2026-12-21)
  // Players without a name: only how much they ski.
  const unnamed = setupUnnamedPlay(track.date, () => leaderboard.ranked() && startAt === 0 && leaderboard.knownName === '' && replay === null);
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
    $('name-ask').hidden = true; // (R from the name popup)
    setMode('race');
    setReplay(null);
    refreshShot();
    ghost.hidden = false;
    ghost.reset();
    useRival();
    rival.hidden = false;
    rival.reset();
    if (performance.now() - rivalAt > GHOST.rivalEvery * 1000) void findRival();
    youProgress = 0;
    lastGap = null;
    hud.gapline.hidden = true;
    copyState(state, startState());
    copyState(prev, state);
    recorder.reset();
    if (clock.slow) runTitles.drop();
    clock.reset();
    if (live) {
      live.newTry();
      liveAt = pushUntil = 0;
    }
    coach?.reset();
    runTitles.begin();
    unnamed.begin();
    speedo.reset();
    acc = 0;
    syncSeen();
    goShown = false;
    airFrom = -1;
    spray.clear();
    boostFx.clear();
    life?.reset(state);
    sound.cancelCrash();
    skiTracks.clear();
    iceTracks.clear();
    trailFx.clear();
    countdownEnd = 0;
    hideCountdown();
    showBest();
    flashUntil = splitUntil = landingUntil = popupUntil = 0;
    hud.landing.hidden = hud.flash.hidden = hud.split.hidden = hud.popup.hidden = true;
    worldView.updateGates(state.gateResults, state.nextGate, state.voided, performance.now());
    cam.snap(state.x, state.y, state.z, state.heading);
    hud.hint.hidden = false;
  }

  /** A run set off: note the step (online.logStep), and how many runs today (2nd, 5th, 10th are steps too). */
  function runStarted(): void {
    if (coach) return online.logStep('bunny_start');
    online.logStep('race_start');
    const today = gameDate();
    let n = 0;
    try {
      const d = JSON.parse(stored('skidle.dayRuns') ?? 'null') as { day?: string; n?: number } | null;
      if (d?.day === today && typeof d.n === 'number') n = d.n;
    } catch {
      /* bad data: start again */
    }
    store('skidle.dayRuns', JSON.stringify({ day: today, n: ++n }));
    if (n === 2) online.logStep('race_2');
    else if (n === 5) online.logStep('race_5');
    else if (n === 10) online.logStep('race_10');
  }

  /** Past mountains need a name (user, 2026-12-23). True: they have none, and the popup is asking for one
   * (then carries on with go). Offline, or the name not known yet: let them ski. */
  function nameFirst(go: () => void): boolean {
    if (coach || !leaderboard.past() || leaderboard.knownName !== '') return false;
    if (mode !== 'menu' && mode !== 'finish') showMenu(); // the popup belongs to those two
    askName('past', go);
    return true;
  }

  /** SCHUSS: a fresh run with the 3-2-1. */
  let nameWait = false;
  function startRun(): void {
    if (live) return restart();
    if (nameWait) return;
    if (!coach && leaderboard.past() && leaderboard.knownName === undefined) {
      // A past mountain, pressed before the name has loaded: wait for it a moment.
      nameWait = true;
      const from = mode;
      void Promise.race([leaderboard.name(), new Promise((ok) => setTimeout(ok, 2500))]).then(() => {
        nameWait = false;
        if (mode === from && !nameFirst(startRun)) setOff();
      });
      return;
    }
    if (!nameFirst(startRun)) setOff();
  }
  function setOff(): void {
    const fromCloseUp = shot !== 'chase';
    restart();
    // From the menu / Customize: the camera swings round behind the skier first, then the 3-2-1.
    countdownEnd = performance.now() + (fromCloseUp ? CAMERA.glideTime * 1000 : 0) + 3 * COUNTDOWN.step * 1000;
    countdownShown = -1;
    const ghosts: string[] = [];
    if (ghostLabel && ghost.visible) ghosts.push(`<span><i></i>Ghost <b>${esc(ghostLabel.who)}</b> <em>${fmt(ghostLabel.time)}</em></span>`);
    if (rivalOn()) ghosts.push(`<span><i class="rival"></i>#${rivalInfo!.rank} <b>${esc(rivalInfo!.name)}</b> <em>${fmt(rivalInfo!.time)}</em></span>`);
    hud.cdGhost.hidden = ghosts.length === 0;
    hud.cdGhost.innerHTML = ghosts.join('');
    hud.cdHint.hidden = false;
    hud.cdSteer.hidden = false;
  }

  // --- The supporter pack: its tab is in src/customize.ts, the payment in supabase/functions/pay.
  /** Take a note out of this tab's memory (and put another in): it survives the page loading again. */
  function sessionStore(key: string, v: string | null): string | null {
    try {
      const was = sessionStorage.getItem(key);
      if (v === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, v);
      return was;
    } catch {
      return null;
    }
  }
  const PACK_ERRORS: Record<string, string> = {
    name: 'Pick a name on the leaderboard first, then come back.',
    owned: 'You have it already!',
    closed: "It isn't for sale yet. Soon!",
    offline: "Can't reach the server. Try again in a moment.",
  };
  async function buyPack(): Promise<void> {
    // Inside Listdle Stripe's page can't show, so it gets a tab of its own. Opened now, while it still counts as the
    // player's click (popup blockers), and pointed at Stripe once we have the address.
    const tab = document.documentElement.classList.contains('framed') ? window.open('', '_blank') : null;
    if (tab) tab.opener = null;
    const r = await online.buyPack();
    if ('url' in r) {
      if (tab) {
        tab.location.href = `${location.origin}/?pay=${encodeURIComponent(r.url)}`;
        void packInOtherTab();
      } else location.href = r.url; // Stripe's page; it comes back to /?pack=thanks or /?pack=back
      return;
    }
    tab?.close();
    if (mode !== 'customize' || !customizer.packOpen) return;
    if (r.error === 'email' || r.error === 'signin') {
      sessionStore('skidle.wantPack', '1');
      customizer.showPack('Save your progress first, so you never lose the pack.');
      account.open();
    } else {
      if (r.error === 'owned') await shop.load();
      customizer.showPack(PACK_ERRORS[r.error] ?? 'Something went wrong. You were not charged.');
    }
  }
  /** Paying in a tab of its own (the game is inside Listdle): watch for the pack here meanwhile, for up to 15 minutes. */
  async function packInOtherTab(): Promise<void> {
    customizer.showPack('Finish paying in the new tab. Your pack shows up here when it\'s done.');
    for (let i = 0; i < 360 && !shop.supporter; i++) {
      await new Promise((r) => setTimeout(r, 2500));
      await shop.load();
    }
    if (!shop.supporter) return;
    sound.medal('gold');
    refreshMenu();
    if (mode === 'customize' && customizer.packOpen) customizer.showPack('The pack is yours.');
  }
  /** Back from paying. Stripe tells our server by itself, usually within seconds: wait for it. */
  async function packReturned(how: string): Promise<void> {
    openCustomize();
    // The tab opened just for paying (see packInOtherTab): this tab may be another account, so send them back.
    if (sessionStore('skidle.payTab', null)) {
      return customizer.showPack(how === 'thanks' ? 'Payment received. Go back to the game on Listdle: your pack is there. You can close this tab.' : 'No payment was made. You can close this tab.');
    }
    if (how !== 'thanks') return customizer.showPack();
    customizer.showPack('Payment received. Getting your pack…');
    for (let i = 0; i < 20 && !shop.supporter; i++) {
      await new Promise((r) => setTimeout(r, i < 5 ? 1000 : 2500));
      await shop.load();
    }
    if (shop.supporter) {
      sound.medal('gold');
      refreshMenu();
    }
    if (mode === 'customize' && customizer.packOpen) {
      customizer.showPack(shop.supporter ? 'The pack is yours.' : "It's taking longer than usual. Your pack will be here soon: check back in a few minutes, or write to hello@schussle.com.");
    }
  }

  // --- Sign-in (src/account.ts): saves your progress, and brings it back on another device.
  const account = setupAccount({ reload: () => goTo('/'), changed: () => {
    void showAccount();
    if (sessionStore('skidle.wantPack', null) && mode === 'customize') customizer.showPack('Saved. Now you can get the pack.');
  } });
  async function showAccount(): Promise<void> {
    if (!account.on) return;
    const email = await account.email();
    $('settings-account-head').hidden = $('settings-account').hidden = email === undefined;
    $('settings-account-sub').textContent = email ? `Saved with ${email}` : 'Only on this device';
    $('settings-account-go').textContent = email ? 'Account' : 'Save or sign in';
    if (email) document.getElementById('finish-save')?.remove();
  }
  $('settings-account-go').addEventListener('click', () => account.open());
  $('welcome-signin').hidden = !account.on;
  $('welcome-signin').addEventListener('click', () => account.open(true));
  /** Offer to save your progress with an email. paid: a run that paid coins, which gets a small button
   * once a day. Players with a lot to lose (ACCOUNT.nudgeRuns / nudgeCoins) get a clearer note after
   * any finish instead, every few days, a few times. */
  async function offerSave(token: number, paid: boolean): Promise<void> {
    const today = gameDate();
    if (!account.on || stored('skidle.ageFrom') || document.getElementById('finish-save')) return;
    const runs = titles.stats.runs ?? 0;
    const coinsNow = coinsUI?.balance ?? 0;
    let nudge = { day: '', n: 0 };
    try {
      nudge = { ...nudge, ...(JSON.parse(stored('skidle.saveNudge') ?? 'null') as typeof nudge | null) };
    } catch {
      /* bad data */
    }
    const daysSince = nudge.day ? (Date.parse(today) - Date.parse(nudge.day)) / 86_400_000 : Infinity;
    const big = (runs >= ACCOUNT.nudgeRuns || coinsNow >= ACCOUNT.nudgeCoins) && nudge.n < ACCOUNT.nudgeTimes && daysSince >= ACCOUNT.nudgeEvery;
    if (!big && (!paid || stored('skidle.saveAsked') === today)) return;
    if ((await account.email()) !== null || token !== finishToken || mode !== 'finish' || document.getElementById('finish-save')) return;
    if (big) {
      store('skidle.saveNudge', JSON.stringify({ day: today, n: nudge.n + 1 }));
      const what = [runs >= 5 ? `<b>${runs} finished runs</b>` : '', coinsNow > 0 ? `<b>${coinsNow} coins</b>` : ''].filter(Boolean).join(' and ') || 'Your progress';
      $('finish-rewards').insertAdjacentHTML('beforeend', `<div id="finish-save" class="save-note"><span>${what} ${what === 'Your progress' ? 'is' : 'are'} only kept in this browser. Add your email so you never lose them.</span><button class="reward" type="button">Save my progress</button></div>`);
      $('finish-save').querySelector('button')!.addEventListener('click', () => account.open());
      return;
    }
    store('skidle.saveAsked', today);
    $('finish-rewards').insertAdjacentHTML('beforeend', '<button id="finish-save" class="reward" type="button">Save your progress</button>');
    $('finish-save').addEventListener('click', () => account.open());
  }
  /** Signed in: if your best on this mountain was skied on another device, bring it here (time, ghost and splits). */
  async function fetchBest(): Promise<void> {
    if (coach || live || visit || !(await account.email())) return;
    const run = (await leaderboard.watchRun(null))?.run;
    if (!run || mode !== 'menu' || (best && best.time <= run.time + 1e-6)) return;
    const inputs = checkInputs(run.inputs, run.time);
    if (!inputs) return;
    const end = simulate(world, inputs);
    best = { time: raceTime(end), splits: end.splits.slice(), inputs: run.inputs, loadout: cleanLoadout(run.loadout) ?? undefined, posted: true };
    saveBest(track, best);
    useBestInputs(best.inputs, best.time);
    refreshMenu();
  }

  /** The main menu, with the skier back at the start behind it. */
  function showMenu(): void {
    if (coach) return leaveBunny();
    if (live) return live.leave();
    restart();
    setMode('menu');
    runTitles.end(); // send the run you left (quests and titles on the menu count it)
    unnamed.send();
    refreshMenu();
    news.maybeShow();
    if (podiumDue()) setTimeout(() => void podium.load().then(openPodium), 1200); // not seen yet today: it came too late
  }

  let toldRemoved = false; // the "your name was removed" popup was shown this visit
  function refreshMenu(): void {
    const facts = [plural(totalGates, 'gate')];
    const marked = track.shortcuts.filter((sc) => !sc.secret).length; // a secret one isn't given away
    if (marked) facts.push(plural(marked, 'shortcut'));
    if (track.date === gameDate()) {
      const m = Math.max(0, Math.round(msToReset() / 60000));
      facts.push(`new mountain in ${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`);
    } else facts.push(track.date < gameDate() ? (leaderboard.ranked() ? 'past mountain · your runs post after hours' : 'past mountain') : `a future day (${track.date})`);
    hud.menuInfo.textContent = facts.join(' · ');
    $('menu-today').hidden = track.date === gameDate() || !!coach;
    $('menu-calendar').hidden = $('menu-calendar-dock').hidden = !!coach;
    $('menu-rank-stat').querySelector('span')!.textContent = leaderboard.past() ? 'Rank' : 'Today';
    $('menu-bunny').hidden = !newHere();
    quests.render(track.date === gameDate() && !newHere()); // (first-timers get the bunny hill there)
    $('settings-bunny-sub').textContent = titles.earned.has('snow_bunny') ? 'A short run that teaches the controls' : 'Learn the controls, get a title and a free snow globe';
    showBest();
    void refreshStreak();
    void leaderboard.standing().then((st) => {
      hud.menuRankStat.hidden = !st;
      if (st) hud.menuRank.innerHTML = `#${st.rank} <small>of ${st.total}</small>`;
    });
    void leaderboard.name().then((n) => {
      if (n && !coach) void claimWildlifeMenace();
      if (n && !coach && stored('skidle.bunnyOwed') === '1') void collectBunny(); // finished the bunny hill before picking a name
      hud.menuName.hidden = !n;
      // No name yet (and online): a nudge to pick one, since otherwise it's only in the leaderboard. New
      // players get the bunny hill button there instead.
      $('menu-pickname').hidden = n !== '' || newHere();
      // Name taken away after reports (npm run reports -- --hide): say so, once per visit.
      if (n === '' && !toldRemoved) {
        void online.nameRemoved().then((gone) => {
          if (!gone || toldRemoved || mode !== 'menu' || !nameAsk.hidden || !$('welcome').hidden || !$('flag-ask').hidden || news.isOpen || (newHere() && stored('skidle.welcomed') !== '1')) return; // (the welcome popup comes first: next time)
          toldRemoved = true;
          askName('removed');
        });
      }
      const owed = stored('skidle.bunnyOwed') === '1';
      $('menu-pickname-tag').hidden = !owed;
      if (n) {
        // Avatar: your initial on a colour picked from your name (the same every time).
        let hash = 0;
        for (const ch of n.toLowerCase()) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
        hud.menuName.innerHTML = `<span class="avatar" style="--av:${hash % 360}">${esc([...n][0].toUpperCase())}</span>` +
          `<span class="who"><b>${esc(n)}${supporterMark(shop.supporter)}</b>${titleTag(titles.current)}</span>`;
      }
    });
  }
  setInterval(() => mode === 'menu' && refreshMenu(), 60_000);
  const streak = setupStreak({
    sound,
    shop,
    globe: GLOBE,
    today: gameDate,
    stored,
    store,
    clear: () => (mode === 'finish' || mode === 'menu') && !reveal.active && !account.isOpen && hud.nameCard.hidden
      && $('welcome').hidden && $('challenge').hidden && $('flag-ask').hidden && !news.isOpen && !calendar.isOpen && !('waiting' in hud.root.dataset) && !document.querySelector('.fly-coin'),
    changed: () => {
      customizer.sync();
      globeDot();
    },
    wear: (cat, item) => customizer.wear(cat, item),
    openGlobes: () => openCases(),
  });
  async function refreshStreak() {
    return leaderboard.live() && !coach ? streak.refresh() : null;
  }

  // --- Leaderboard, pause, settings.
  function openBoard(): void {
    if (mode !== 'menu' && mode !== 'finish') return;
    returnTo = mode;
    setMode('board');
    void leaderboard.render();
  }
  function closeBoard(): void {
    leaderboard.closeRename();
    closeReport();
    if (visiting) return goTo(visitFrom ? `/?date=${visitFrom}` : '/'); // came to watch a past day's run: back to the mountain you came from
    setMode(returnTo);
    if (returnTo === 'menu') refreshMenu();
  }
  // Customize: the camera circles the skier at the start (drag to turn).
  let orbit = 0;
  function openCustomize(): void {
    if (mode !== 'menu' && mode !== 'cases') return;
    orbit = COSMETICS.previewStartAngle;
    setMode('customize');
    customizer.open();
  }
  // Cases live inside Customize: opened from there, and Back returns there.
  let casesFrom: Mode = 'customize';
  function openCases(epic?: boolean): void {
    if (mode !== 'customize' && mode !== 'finish' && mode !== 'menu') return;
    casesFrom = mode;
    setMode('cases');
    cases.open(epic);
  }
  function closeCases(): void {
    if (cases.busy) return;
    if (casesFrom === 'customize') return openCustomize();
    setMode(casesFrom);
    if (casesFrom === 'menu') refreshMenu();
    else if (coach && shop.free === 0) {
      bunnyStep('ski');
      $('finish-rewards').innerHTML = '';
      bunnyNote("You're all set. Now for today's mountain.");
    }
  }
  function openProfile(name: string | null): void {
    if (mode !== 'menu' && mode !== 'board' && mode !== 'finish') return;
    profileFrom = mode;
    orbit = COSMETICS.previewStartAngle;
    setMode('profile');
    profileUI.open(name);
  }
  /** From a profile: the board of one of its records. */
  function openRecord(stat: online.RecordStat): void {
    if (mode !== 'profile') return;
    if (profileFrom !== 'board') returnTo = profileFrom;
    setMode('board');
    leaderboard.openRecord(stat);
  }
  function closeProfile(): void {
    if (profileFrom === 'board') setMode('board');
    else if (profileFrom === 'finish') setMode('finish');
    else {
      setMode('menu');
      refreshMenu();
    }
  }
  /** A close-up shot: the skier framed in the middle of an empty area of the screen (the preview
   * area on Customize / Profile, the open space on the menu), filling `fill` of its height. */
  const stageRects = new Map<string, DOMRect>();
  /** Mountain view: hang above and downhill of a point that drifts after the skier, looking back up
   * the slope at them. Also draws the run's ribbon up to now and the marker over the skier. */
  function overviewPose(x: number, y: number, z: number, vx: number, vz: number, dt: number): void {
    // Smoothing alone trails a moving skier by speed × lag, so aim that far ahead of them: the
    // camera keeps pace and only the wobble of turns is smoothed out. A teleport snaps.
    if (!overCam.ok || Math.hypot(x - overCam.x, z - overCam.z) > OVERVIEW.snapDistance) Object.assign(overCam, { x, y, z, ok: true });
    const k = 1 - Math.exp(-dt / OVERVIEW.lag);
    overCam.x += (x + vx * OVERVIEW.lag - overCam.x) * k;
    overCam.y += (y - overCam.y) * k;
    overCam.z += (z + vz * OVERVIEW.lag - overCam.z) * k;
    // One run alone (a replay) is framed closer than the many-runs view of the overlay video.
    // (Comparing: farther back the more they've spread out.)
    const pull = (window.innerWidth < window.innerHeight ? OVERVIEW.portraitPull : 1) * (OVERVIEW.soloZoom + (1 - OVERVIEW.soloZoom) * Math.min(1, crew.spread(replayIndex) / 90));
    const camZ = overCam.z + OVERVIEW.front * pull;
    const camY = Math.max(overCam.y + OVERVIEW.height * pull, world.height(overCam.x, camZ) + OVERVIEW.clearance);
    Object.assign(shotPose, {
      px: overCam.x - x, py: camY - y, pz: camZ - z,
      lx: overCam.x - x, ly: overCam.y - y, lz: overCam.z - OVERVIEW.lookUp * pull - z,
      fov: OVERVIEW.fov, ox: 0, oy: 0,
    });
    overTrail.showTo(replayIndex);
    overMarker.place(x, y, z, window.innerHeight);
  }
  /** The cinematic view's camera at a tick of the replay. */
  function cinePose(tick: number, x: number, y: number, z: number): void {
    const p = cinema.at(tick, window.innerWidth / window.innerHeight);
    if (!p) return;
    if (p.shot !== cineShot) director.cut();
    cineShot = p.shot;
    Object.assign(shotPose, { px: p.from[0] - x, py: p.from[1] - y, pz: p.from[2] - z, lx: p.look[0] - x, ly: p.look[1] - y, lz: p.look[2] - z, fov: p.fov, ox: 0, oy: 0, roll: 0 });
  }
  /** Is a tree or rock between this camera pose and the skier (or right by the camera)? */
  function blocked(p: Pose, x: number, z: number): boolean {
    const d = Math.hypot(p.px, p.pz);
    let hit = false;
    for (let k = 1.5; k < d + 2 && !hit; k += 1) {
      const px = x + (p.px / d) * k, pz = z + (p.pz / d) * k;
      world.forNearbyObstacles(px, pz, (o) => {
        if (Math.hypot(o.x - px, o.z - pz) < o.r + 1.6) hit = true;
      });
    }
    return hit;
  }
  function closeUp(out: Pose, stage: string, angle: number, fill: number, x: number, y: number, z: number, heading: number): Pose {
    const w = window.innerWidth;
    const h = window.innerHeight;
    let r = $(stage).getBoundingClientRect();
    if (r.height < 1) r = stageRects.get(stage) ?? new DOMRect(0, 0, w, h); // hidden (screen on top): its last place
    else stageRects.set(stage, r);
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(COSMETICS.previewFov / 2));
    const d = COSMETICS.previewSkierHeight / (2 * tanHalf * fill * Math.max(0.2, r.height / h));
    const a = heading + angle;
    const cx = Math.sin(a) * d;
    const cz = Math.cos(a) * d;
    out.px = cx;
    out.pz = cz;
    out.py = Math.max(COSMETICS.previewHeight, world.height(x + cx, z + cz) + 0.6 - y);
    out.lx = 0;
    out.ly = COSMETICS.previewLookHeight;
    out.lz = 0;
    out.fov = COSMETICS.previewFov;
    out.ox = (w / 2 - (r.left + r.width / 2)) / w;
    out.oy = (h / 2 - (r.top + r.height / 2)) / h;
    return out;
  }
  let dragX: number | null = null;
  window.addEventListener('pointerdown', (e) => {
    if ((mode !== 'customize' && mode !== 'profile') || (e.target instanceof Element && e.target.closest('button, .card, .dock, nav'))) return;
    dragX = e.clientX;
  });
  window.addEventListener('pointermove', (e) => {
    if (dragX === null || (mode !== 'customize' && mode !== 'profile')) return;
    orbit -= (e.clientX - dragX) * COSMETICS.dragSpeed;
    dragX = e.clientX;
  });
  window.addEventListener('pointerup', () => (dragX = null));
  window.addEventListener('pointercancel', () => (dragX = null)); // (a phone took the touch away)

  // The free camera of a replay: drag to look, scroll to get closer (the keys are with the others, below).
  let lookAt: { x: number; y: number } | null = null;
  let shiftHeld = false;
  const onPicture = (e: Event) => shot === 'free' && replay !== null && mode === 'race' && !(e.target instanceof Element && e.target.closest('button, input, .glass, .card, #crew'));
  window.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || !onPicture(e)) return;
    lookAt = { x: e.clientX, y: e.clientY };
    flag('looking', true);
  });
  window.addEventListener('pointermove', (e) => {
    if (!lookAt) return;
    freeCam.drag(e.clientX - lookAt.x, e.clientY - lookAt.y);
    lookAt = { x: e.clientX, y: e.clientY };
  });
  const lookDone = () => {
    lookAt = null;
    flag('looking', false);
  };
  window.addEventListener('pointerup', lookDone);
  window.addEventListener('pointercancel', lookDone);
  window.addEventListener('contextmenu', (e) => onPicture(e) && e.preventDefault()); // (dragging with the right button works too)
  window.addEventListener('wheel', (e) => {
    if (!onPicture(e)) return;
    e.preventDefault(); // (Ctrl and scroll would zoom the page)
    freeCam.scroll(e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY);
  }, { passive: false });
  window.addEventListener('keydown', (e) => (shiftHeld = e.shiftKey));
  window.addEventListener('keyup', (e) => {
    shiftHeld = e.shiftKey;
    freeCam.release(e.code);
  });
  window.addEventListener('blur', () => { // alt-tabbed: the key never comes up here
    freeCam.releaseAll();
    shiftHeld = false;
    lookDone();
  });
  $('free-back').addEventListener('click', (e) => {
    freeFollow();
    (e.currentTarget as HTMLElement).blur();
  });

  function openSettings(): void {
    void showAccount();
    returnTo = mode;
    setMode('settings');
  }
  function closeSettings(): void {
    setMode(returnTo);
  }
  let howtoFrom: Mode = 'menu';
  function openHowto(): void {
    howtoFrom = mode;
    document.querySelectorAll<HTMLElement>('.how-week li').forEach((d) => {
      const today = Number(d.dataset.day) === track.settings.weekday;
      d.classList.toggle('today', today);
      if (today) d.setAttribute('aria-current', 'date');
    });
    setMode('howto');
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
  // Switched to another app or tab mid-run (or in the 3-2-1): wait for them.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (state.started || countdownEnd > 0)) pause();
    if (document.hidden) {
      runTitles.end(true); // they may not come back: send what's waiting
      unnamed.send(true);
    }
  });

  /** Race one skier from the leaderboard: their ghost takes the next skier's place (yours stays). */
  async function raceSkier(name: string, btn: HTMLElement): Promise<void> {
    if (coach || watching || leaderboard.shownDay !== track.date) return;
    if (picked === name) {
      // Already racing them: back to whoever is just ahead of you.
      picked = null;
      rivalNext = null;
      showRival();
      leaderboard.markRacing(null);
      void findRival();
      return;
    }
    watching = true;
    btn.classList.add('busy');
    const r = await leaderboard.watchRun(name);
    btn.classList.remove('busy');
    watching = false;
    if (mode !== 'board') return; // moved on meanwhile
    const run = r?.run;
    if (!run || !checkInputs(run.inputs, run.time)) {
      flashMessage(run ? 'That run is from an older version of the game, so it has no ghost.' : r?.locked ? lockedNote(name, r.locked.private) : r ? 'That run is gone from the board.' : "Couldn't load that run.");
      return;
    }
    race(run);
  }
  /** Set off against this run's ghost. (Its inputs have been checked.) code: from their "Race me" link. */
  function race(run: NextRun, code: string | null = null): void {
    picked = run.name;
    pickedCode = code;
    rivalToken++; // any "who's next" still on its way no longer counts
    rivalNext = run;
    rivalAt = performance.now();
    rivalTries = 0;
    showRival();
    leaderboard.markRacing(run.name);
    startRun();
  }

  const lockedNote = (name: string, secret = false) => (secret ? `${name}'s replays are private. This run opens when the day is over.` : `${name}'s run opens when the day is over. Friends can watch it now: tap their name to add them.`);
  function flashMessage(text: string, storm = false): void {
    hud.flash.textContent = text;
    hud.flash.classList.toggle('storm', storm);
    hud.flash.hidden = false;
    flashUntil = performance.now() + 1800;
    if (mode !== 'race') {
      // Off the slope there's no flash line: reuse the finish note or the leaderboard footer.
      if (mode === 'board') leaderboard.say(text);
      else hud.finishNote.textContent = text;
    }
  }

  // --- Replay (10g).
  // Watching someone's run from the leaderboard: they're dressed in what they wore, and Exit goes back to the board.
  let replayOutfit: Loadout | null = null;
  let replayFromBoard = false;
  function setReplay(r: Replay | null): void {
    if (!r && replayOutfit) {
      replayOutfit = null;
      dressUp(customizer.loadout());
    }
    if (!r) {
      replayFromBoard = false;
      crew.clear();
      watched = null;
      others = [];
      closePick();
    }
    if (replay) leftReplay = !r;
    replay = r;
    replayIndex = 0;
    replayPlaying = r !== null;
    flag('replay', r !== null);
    if (!r) {
      freeCam.releaseAll();
      if (replayView === 'free') { // the next replay starts with a camera that needs no hands
        replayView = VIEWS.find((v) => v !== 'free' && v === stored('skidle.replayView')) ?? 'chase';
        showReplayView();
      }
      tagRival(); // back from the replay's name to the ghost's
      return;
    }
    const [who, ...rest] = r.who.split(' · '); // (phones: the name on its own line)
    hud.replayWho.innerHTML = `<b>${esc(who)}</b>${rest.length ? `<i> · </i><span>${esc(rest.join(' · '))}</span>` : ''}`;
    showReplaySpeed();
  }
  const BEST = 'Your best'; // your own best next to the run you just did
  const LAST = 'You'; // … and that run
  function watchRun(inputs: number[], who: string, name: string, title: string | null, outfit: Loadout | null = null, supporter = false, time: number | null = null, rank?: number, along: CrewRun[] = []): void {
    const end = simulate(world, inputs);
    restart();
    watched = { name, title, supporter, time: time ?? raceTime(end), rank, inputs: encodeRLE(inputs), loadout: outfit ?? customizer.loadout() };
    if (outfit) dressUp((replayOutfit = outfit));
    ghost.hidden = rival.hidden = true;
    hud.hint.hidden = true;
    nametag.set(name, title, supporter);
    readout.open(buildOverview(inputs), track.date < gameDate() || [LAST, BEST, leaderboard.knownName].includes(name)); // someone else's keys: not before the day is over
    setReplay({ inputs, who, splitTicks: end.splits.map((t) => Math.round(t * SIM.tickRate)), length: inputs.length });
    compareWith(along);
    showDiscord();
  }

  // --- Comparing replays: up to COMPARE.max skiers at once. The one being watched is the game's own skier
  // (camera, clock, sounds); the others are src/replayCrew.ts. Clicking a name watches that one instead.
  /** Put these runs next to the watched one. */
  function compareWith(list: CrewRun[]): void {
    if (!replay || !watched) return;
    const lost = crew.set([watched, ...list]);
    others = list.filter((r) => !lost.includes(r.name));
    if (lost.length) $('crew-note').textContent = `${lost.join(', ')}: from an older version of the game, so it can't be shown.`;
    if (crew.on) {
      const c = crew.colour(0), paint = plainPaint(c), rgb = [0, 0, 0];
      paint(0, rgb);
      overMarker.setColour(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255);
    }
    $('crew-add').firstElementChild!.textContent = crew.on ? 'Add or remove' : 'Compare';
    crewShown = $('crew-list').innerHTML = '';
    fitReplay();
    refreshShot();
    cineShot = -1;
  }
  const whoOf = (r: CrewRun) => [r.name, r.rank ? `#${r.rank}` : '', fmt(r.time), track.date === gameDate() ? '' : shortDate(track.date)].filter(Boolean).join(' · ');
  /** Watch another of the compared skiers, from the same moment. */
  function watchOther(i: number): void {
    const next = others[i - 1], was = watched;
    if (!next || !was || !replay) return;
    const at = replayIndex, playing = replayPlaying, board = replayFromBoard, rest = [was, ...others.filter((r) => r !== next)];
    watchRun(decodeRLE(next.inputs), whoOf(next), next.name, next.title, cleanLoadout(next.loadout), next.supporter, next.time, next.rank, rest);
    replayFromBoard = board;
    showDiscord();
    seekReplay(at);
    replayPlaying = playing;
  }
  const phoneScreen = matchMedia('(max-aspect-ratio: 1/1), (max-height: 500px)');
  let crewAll = false; // on a phone: the whole list, not just the first few
  let crewShown = ''; // what the list says (redrawn only when it changes)
  function showCrew(tick: number): void {
    const list = crew.on ? crew.standings(tick) : [];
    // Phones: the first few and the one you're watching; the rest behind "+6 more".
    const most = COMPARE.phoneRows, few = phoneScreen.matches && list.length > most + 1, mine = list.findIndex((p) => p.i === 0);
    if (!list.length) crewAll = false;
    const shown = (p: { i: number }, n: number) => !few || crewAll || p.i === 0 || n < (mine < most ? most : most - 1);
    const html = list.map((p, n) => !shown(p, n) ? '' : `<li data-i="${p.i}"${p.i === 0 ? ' class="on"' : ''}><button type="button" title="${p.i === 0 ? 'Watching' : 'Watch from here'}"><i style="background:${p.colour}"></i><b>${esc(p.name)}</b><em>${n === 0 ? (p.done === null ? 'first' : fmt(p.done)) : `+${p.gap.toFixed(p.done === null ? 2 : UI.timeDecimals)}`}</em></button></li>`).join('')
      + (few ? `<li class="more" data-more><button type="button">${crewAll ? 'Show less' : `+${list.length - most} more`}</button></li>` : '');
    if (html === crewShown) return;
    crewShown = html;
    $('crew-list').innerHTML = html;
  }
  $('crew-list').addEventListener('pointerdown', (e) => { // (not click: the list is redrawn under the finger)
    const li = (e.target as Element).closest<HTMLElement>('li'), i = Number(li?.dataset.i ?? 0);
    if (li && 'more' in li.dataset) {
      crewAll = !crewAll;
      showCrew(replayIndex);
    }
    if (i > 0) watchOther(i);
  });
  // The list to pick from: friends first, then everyone whose run you may watch.
  let pickRows: online.BoardRow[] = [];
  let pickFriends = false; // the list's Friends side: only you and your friends
  const pickName = (r: online.BoardRow) => (r.me ? leaderboard.knownName || r.name : r.name);
  const crewName = (r: { name: string; me: boolean }) => (r.me && watched?.name === r.name ? BEST : r.name);
  function drawPick(): void {
    const find = $<HTMLInputElement>('crew-find').value.trim().toLowerCase();
    const inIt = (n: string) => others.some((r) => r.name === n);
    const rows = pickRows.filter((r) => pickName(r) !== watched?.name || (r.me && Math.abs(r.time - (watched?.time ?? 0)) > 1e-6)).filter((r) => r.name.toLowerCase().includes(find) && (!pickFriends || r.friend || r.me));
    $('crew-who').querySelectorAll('button').forEach((b) => b.classList.toggle('on', (b.dataset.v === 'friends') === pickFriends));
    $('crew-find').hidden = pickRows.length < 9;
    $('crew-names').innerHTML = rows.map((r) => `<li><button type="button" data-name="${esc(r.name)}" class="${inIt(crewName(r)) ? 'on' : ''}"><span>#${r.rank}</span><b>${esc(r.name)}</b>${r.me ? '<small>YOUR BEST</small>' : r.friend ? '<small>FRIEND</small>' : ''}<em>${fmt(r.time)}</em></button></li>`).join('')
      || `<li class="none">${find ? 'Nobody by that name.' : pickFriends ? 'None of your friends have a run here that you can watch.' : leaderboard.past() ? 'Nobody else has a run here.' : "Nobody to compare with yet. Some players keep today's runs for friends, or private. Every run opens when the day is over."}</li>`;
  }
  async function openPick(): Promise<void> {
    replayPlaying = false;
    $('crew-note').textContent = '';
    $('crew-pick').hidden = false;
    $('crew-names').innerHTML = '<li class="none">Loading…</li>';
    pickRows = await leaderboard.watchable();
    if (!$('crew-pick').hidden) drawPick();
  }
  function closePick(play = false): void {
    if ($('crew-pick').hidden) return;
    $('crew-pick').hidden = true;
    $<HTMLInputElement>('crew-find').value = '';
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (play && replay) {
      if (replayIndex >= replay.length) seekReplay(0);
      replayPlaying = true;
    }
  }
  /** The run of someone on the board, ready to compare. Null: not to be had (says why). */
  async function crewRun(row: { name: string; me: boolean }): Promise<CrewRun | null> {
    const r = await leaderboard.watchRun(row.me ? null : row.name), run = r?.run;
    if (!run) $('crew-note').textContent = r?.locked ? lockedNote(row.name, r.locked.private) : "Couldn't load that run.";
    return run ? { name: crewName({ name: run.name, me: row.me }), title: run.title ?? null, supporter: run.supporter, time: run.time, rank: run.rank, inputs: run.inputs, loadout: run.loadout } : null;
  }
  $('crew-names').addEventListener('click', async (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-name]'), row = pickRows.find((r) => r.name === b?.dataset.name);
    if (!b || !row || b.classList.contains('busy')) return;
    $('crew-note').textContent = '';
    const name = crewName(row);
    if (others.some((r) => r.name === name)) {
      compareWith(others.filter((r) => r.name !== name));
      return drawPick();
    }
    if (others.length + 1 >= COMPARE.max) return void ($('crew-note').textContent = `${COMPARE.max} skiers at most.`);
    b.classList.add('busy');
    const of = watched, run = await crewRun(row);
    b.classList.remove('busy');
    if (!run || watched !== of || !replay || others.length + 1 >= COMPARE.max) return;
    compareWith([...others, run]);
    drawPick();
  });
  $('crew-find').addEventListener('input', () => drawPick());
  $('crew-who').addEventListener('click', (e) => {
    const v = (e.target as Element).closest<HTMLButtonElement>('button')?.dataset.v;
    if (!v) return;
    pickFriends = v === 'friends';
    if (pickRows.length) drawPick(); // (still loading: drawn when it's here)
    $('crew-names').scrollTop = 0;
  });
  $('crew-add').addEventListener('click', () => ($('crew-pick').hidden ? void openPick() : closePick()));
  $('crew-done').addEventListener('click', () => closePick(true));
  /** Everyone on the board's Friends tab at once ('' = you): the first is watched, the rest come along. */
  async function compareFromBoard(names: string[], btn?: HTMLElement): Promise<void> {
    const pick = (names.includes('') ? ['', ...names.filter((n) => n)] : names).slice(0, COMPARE.max);
    if (pick.length < 2 || watching) return;
    if (leaderboard.shownDay !== track.date) return goTo(`${watchUrl(pick[0])}&with=${encodeURIComponent(JSON.stringify(pick.slice(1)))}`);
    await watchFromBoard(pick[0] || null, btn);
    const of = watched;
    if (!replay || !of) return;
    replayPlaying = false; // until everyone's here
    const runs = await Promise.all(pick.slice(1).map((n) => crewRun({ name: n, me: false })));
    if (!replay || watched !== of) return;
    compareWith(runs.filter((r) => r !== null));
    seekReplay(0);
    replayPlaying = true;
  }
  $('board-compare').addEventListener('click', () => void compareFromBoard(leaderboard.shownNames(), $('board-compare')));
  function watchLast(): void {
    if (!lastRun) return;
    watchRun(lastRun.inputs, lastRun.tag, lastRun.name, titles.current);
  }
  /** Watch a run on the leaderboard (name null = yours). Past days are other mountains: the page reloads with that one. */
  let watching = false;
  const watchUrl = (name: string) => `/?date=${leaderboard.shownDay}&watch=${encodeURIComponent(name)}&scope=${leaderboard.scope}${backTo() ? `&from=${backTo()}` : ''}`;
  /** The past mountain you're skiing (null = today's), also while here only to watch a run. */
  const backTo = () => (visiting ? visitFrom : track.date !== gameDate() ? track.date : null);
  async function watchFromBoard(name: string | null, btn?: HTMLElement, code: string | null = null): Promise<void> {
    if (watching) return;
    // (from: the mountain you were on, to go back to it after; user, 2026-12-22: it went to today's)
    if (leaderboard.shownDay !== track.date) return goTo(watchUrl(name ?? ''));
    watching = true;
    btn?.classList.add('busy');
    const r = await (name && code ? leaderboard.sharedRun(name, code) : leaderboard.watchRun(name));
    btn?.classList.remove('busy');
    watching = false;
    if (mode !== 'board' || leaderboard.shownDay !== track.date) return; // moved on meanwhile
    const run = r?.run;
    const inputs = run ? checkInputs(run.inputs, run.time) : null;
    if (!run || !inputs) {
      flashMessage(run ? 'That run is from an older version of the game and no longer plays back.' : r?.locked ? lockedNote(r.locked.name, r.locked.private) : r ? 'That run is gone from the board.' : "Couldn't load that run.");
      return;
    }
    const day = track.date === gameDate() ? '' : shortDate(track.date);
    watchRun(inputs, [run.name, `#${run.rank}`, fmt(run.time), day].filter(Boolean).join(' · '), run.name, run.title ?? null, cleanLoadout(run.loadout), run.supporter, run.time, run.rank);
    replayFromBoard = true;
    showDiscord();
  }
  const goTo = (url: string): void => leaveFor(url);
  // Opened to watch a run on this (past) day: ?date=…&watch=name (empty = yours).
  const watchName = coach ? null : new URLSearchParams(location.search).get('watch');
  const watchCode = new URLSearchParams(location.search).get('k')?.slice(0, 32) ?? null; // posted by the player (Discord): lets us watch a run that's for friends only
  let visiting = false;
  const visitFrom = (() => { const f = new URLSearchParams(location.search).get('from'); return f && /^\d{4}-\d{2}-\d{2}$/.test(f) && f < gameDate() ? f : null; })();
  let visit: Promise<void> | null = null; // fetched behind the loading screen
  if (watchName !== null) {
    visiting = track.date !== gameDate() || visitFrom !== null;
    let withNames: string[] = []; // … compared with these (&with=[names])
    try {
      const w: unknown = JSON.parse(new URLSearchParams(location.search).get('with') ?? '[]');
      if (Array.isArray(w)) withNames = w.filter((n): n is string => typeof n === 'string');
    } catch {
      /* not a list */
    }
    history.replaceState(null, '', '/'); // a refresh goes back to today
    visit = Promise.resolve().then(() => {
      openBoard();
      return withNames.length ? compareFromBoard([watchName, ...withNames]) : watchFromBoard(watchName || null, undefined, watchCode);
    });
  }
  function exitReplay(): void {
    hideControls(false);
    if (replayFromBoard) {
      if (returnTo === 'finish') seekReplay(replay!.inputs.length);
      else restart(); // back at the start, behind the board
      setReplay(null);
      refreshShot();
      setMode('board');
      return;
    }
    if (replay) seekReplay(replay.inputs.length); // at the finish, where the skier pulls up (not left skiing on behind the screen)
    setReplay(null);
    refreshShot();
    if (lastRun) setMode('finish');
    else showMenu();
  }
  function seekReplay(tick: number): void {
    if (!replay) return;
    const t = Math.max(0, Math.min(replay.length, Math.round(tick)));
    copyState(state, startState());
    for (let i = 0; i < t; i++) step(state, replay.inputs[i] ?? 0, world);
    replayIndex = t;
    copyState(prev, state);
    acc = 0;
    syncSeen();
    goShown = true;
    spray.clear();
    boostFx.clear();
    life?.reset(state);
    sound.cancelCrash();
    skiTracks.clear();
    iceTracks.clear();
    trailFx.clear();
    hud.split.hidden = hud.popup.hidden = hud.landing.hidden = true;
    readout.clear();
    cam.snap(state.x, state.y, state.z, state.heading);
    overCam.ok = false; // the mountain view jumps to the new spot too
  }
  const tallPhone = matchMedia('(max-aspect-ratio: 1/1)');
  function showReplaySpeed(): void {
    hud.replaySpeed.querySelectorAll('button').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === replaySpeed));
  }
  hud.replayPlay.addEventListener('click', () => toggleReplay());
  /** Only the run: the replay's controls slide away (the timer, names and gaps stay). B, or the buttons. */
  function hideControls(on: boolean): void {
    if (on) closePick();
    $('hud').classList.toggle('bare', on);
    (document.activeElement as HTMLElement | null)?.blur?.();
  }
  /** The speed and keys in replays, on or off (N, or the button): kept for next time. */
  function showReadout(on: boolean): void {
    $('hud').classList.toggle('no-read', !on);
    const b = $('replay-info');
    b.setAttribute('aria-pressed', String(on));
    b.title = `${on ? 'Hide' : 'Show'} the speed and keys (N)`;
    store('skidle.replayInfo', on ? '1' : '0');
  }
  showReadout(stored('skidle.replayInfo') !== '0');
  const flipReadout = () => showReadout($('hud').classList.contains('no-read'));
  $('replay-info').addEventListener('click', () => {
    flipReadout();
    (document.activeElement as HTMLElement | null)?.blur?.();
  });
  $('replay-hide').addEventListener('click', () => hideControls(true));
  $('replay-show').addEventListener('click', () => hideControls(false));
  function toggleReplay(): void {
    if (!replay) return;
    if (!replayPlaying && replayIndex >= replay.length) seekReplay(0); // at the end: play again from the top
    replayPlaying = !replayPlaying;
  }
  hud.replaySpeed.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    const all = [...hud.replaySpeed.querySelectorAll('button')];
    const pick = b.classList.contains('on') && tallPhone.matches ? all[(all.indexOf(b) + 1) % all.length] : b; // (upright phones show one button: a tap goes to the next speed)
    replaySpeed = Number(pick.dataset.v);
    showReplaySpeed();
    b.blur();
  });
  let scrubbing = false;
  const scrubTo = (e: PointerEvent) => {
    if (!replay) return;
    const r = hud.replayTrack.getBoundingClientRect();
    seekReplay(((e.clientX - r.left) / r.width) * replay.length);
  };
  hud.replayTrack.addEventListener('pointerdown', (e) => {
    scrubbing = true;
    hud.replayTrack.setPointerCapture(e.pointerId);
    scrubTo(e);
  });
  hud.replayTrack.addEventListener('pointermove', (e) => scrubbing && scrubTo(e));
  hud.replayTrack.addEventListener('pointerup', () => (scrubbing = false));
  $('replay-exit').addEventListener('click', () => exitReplay());
  hud.replayView.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    const v = VIEWS.find((x) => x === b?.dataset.v);
    if (v) setReplayView(v);
    b?.blur();
  });
  showReplayView();

  // --- Buttons.
  $('menu-cta').addEventListener('click', () => startRun());
  $('menu-board').addEventListener('click', () => openBoard());
  $('menu-settings').addEventListener('click', () => openSettings());
  $('customize').addEventListener('click', () => openCustomize());
  $('custom-cta').addEventListener('click', () => startRun());
  $('custom-random').addEventListener('click', () => customizer.randomize());
  document.querySelectorAll('#custom .back').forEach((b) => b.addEventListener('click', () => showMenu()));
  document.querySelectorAll('#cases .back').forEach((b) => b.addEventListener('click', () => closeCases()));
  $('custom-cases').addEventListener('click', () => openCases());
  hud.menuName.addEventListener('click', () => openProfile(null));
  document.querySelectorAll('#profile .back').forEach((b) => b.addEventListener('click', () => closeProfile()));
  $('profile-cta').addEventListener('click', () => {
    setMode('menu');
    openCustomize();
  });
  $('board-list').addEventListener('click', (e) => {
    const li = (e.target as Element).closest<HTMLElement>('li[data-name]');
    const watch = (e.target as Element).closest<HTMLElement>('.watch');
    const race = (e.target as Element).closest<HTMLElement>('.race');
    if ((e.target as Element).closest('.report')) return; // the "!": src/reportName.ts
    if ((e.target as Element).closest('.add-friends')) return openFriends();
    if (li && race) void (li.dataset.name && raceSkier(li.dataset.name, race));
    else if (li && watch?.classList.contains('locked')) flashMessage(lockedNote(li.dataset.name!, 'private' in watch.dataset));
    else if (li && watch) void watchFromBoard(li.dataset.name || null, watch);
    else if (li) openProfile(li.dataset.name || null);
  });
  $('pause-button').addEventListener('click', () => pause());
  hud.voidBack.addEventListener('click', () => input.requestRespawn());
  $('finish-cta').addEventListener('click', () => void finishCta());
  hud.finishWatch.addEventListener('click', () => (!coach ? watchLast() : bunnyNext === 'globe' ? openCases() : bunnyNext === 'name' ? askName('bunny') : restart()));
  $('menu-bunny').addEventListener('click', () => goBunny());
  $('menu-pickname').addEventListener('click', () => askName(stored('skidle.bunnyOwed') === '1' ? 'bunny' : 'menu'));
  // Follow us for the daily recap (SOCIALS in config.ts).
  document.querySelectorAll<HTMLAnchorElement>('a[data-social]').forEach((l) => (l.href = SOCIALS[l.dataset.social as 'tiktok' | 'instagram' | 'youtube' | 'discord']));
  if (SOCIALS.live || import.meta.env.DEV) $('menu-socials').hidden = false;
  $('settings-bunny').addEventListener('click', () => goBunny());
  hud.finishBoard.addEventListener('click', () => openBoard());
  $('finish-menu').addEventListener('click', () => showMenu());
  hud.finishAnon.addEventListener('click', () => {
    if (coach) {
      bunnyStep('ski');
      bunnyNote('Your rewards are kept for when you pick a name.');
      return;
    }
    showNameCard(false); // just this finish: the card comes back after the next run
  });
  document.querySelectorAll('#board .back').forEach((b) => b.addEventListener('click', () => closeBoard()));
  document.querySelectorAll('#settings .back').forEach((b) => b.addEventListener('click', () => closeSettings()));
  $('settings-done').addEventListener('click', () => closeSettings());
  for (const id of ['menu-howto', 'settings-howto']) $(id).addEventListener('click', () => openHowto());
  document.querySelectorAll('#howto .back, #howto-done').forEach((b) => b.addEventListener('click', () => setMode(howtoFrom)));
  $('howto-bunny').addEventListener('click', () => goBunny());
  document.querySelectorAll('.settings-reset').forEach((b) => b.addEventListener('click', () => { settings.reset(); resetKeys(); })); // in the dock; on phones in the card
  $('pause-resume').addEventListener('click', () => resume());
  $('pause-restart').addEventListener('click', () => restart());
  $('pause-respawn').addEventListener('click', () => {
    resume();
    input.requestRespawn();
  });
  $('pause-fly').hidden = $('pause-fly-sep').hidden = !FLY_ON;
  $('pause-fly').addEventListener('click', () => {
    resume();
    input.requestFly();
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
    if (live?.cardOpen) {
      if (e.code === 'Escape') live.closeCard();
      return;
    }
    if (liveMenu?.isOpen) {
      if (e.code === 'Escape') liveMenu.close();
      return;
    }
    if (account.isOpen) {
      if (e.code === 'Escape') account.close();
      return; // the popup has the keys
    }
    if (friends.isOpen) {
      if (e.code === 'Escape') friends.close();
      return;
    }
    if (!$('reply').hidden) {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        feedback.closeReply();
        e.preventDefault();
      }
      return;
    }
    if (typing(e)) {
      if (e.code === 'Escape') {
        (e.target as HTMLElement).blur();
        if ((mode === 'finish' || mode === 'menu') && !$('name-ask').hidden) $('name-ask-skip').click();
        if (mode === 'board') leaderboard.closeRename();
        if (feedback.isOpen) feedback.close();
      }
      return;
    }
    if (e.repeat) return;
    if (document.body.classList.contains('binding')) return; // Settings is waiting for a key to bind
    if (!isKey('restart', e.code) && streak.key(e.code)) { // (restart still restarts)
      e.preventDefault();
      return;
    }
    if (reveal.active) {
      // The medal reveal swallows keys. Only a deliberate key skips it (not racing keys still being
      // tapped after the line), and not in the first moment either.
      const skipKey = e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Escape';
      if (skipKey && performance.now() - finishShownAt > MEDAL_REVEAL.skipGrace) reveal.skip();
      e.preventDefault();
      return;
    }
    const k = e.code;
    const go = k === 'Space' || k === 'Enter';
    switch (mode) {
      case 'podium':
        if (go || k === 'Escape') closePodium();
        else return;
        break;
      case 'menu':
        if (!$('name-ask').hidden) {
          if (k === 'Escape') $('name-ask-skip').click();
          else if (k === 'Enter') $('name-ask').querySelector('form')!.requestSubmit();
          else return;
        } else if (flagAsk.isOpen) {
          if (k === 'Escape') flagAsk.close();
          else if (k === 'Enter') flagAsk.save();
          else return;
        } else if (!$('challenge').hidden) {
          if (go) closeChallenge(true);
          else if (k === 'Escape') closeChallenge(false);
          else return;
        } else if (!$('welcome').hidden) {
          if (go) closeWelcome(true);
          else if (k === 'Escape') closeWelcome(false);
          else return;
        } else if (news.isOpen) {
          if (go || k === 'Escape') news.close(go);
          else return;
        } else if (news.menuOpen && k === 'Escape') {
          news.closeMenu();
        } else if (!$('new-day').hidden) {
          if (go) closeNewDay(true);
          else if (k === 'Escape') closeNewDay(false);
          else return;
        } else if (secretTitle.isOpen) {
          if (go) secretTitle.wear();
          else if (k === 'Escape') secretTitle.close();
          else return;
        } else if (calendar.isOpen) {
          if (k === 'Escape' || k === 'KeyK') calendar.close();
          else if (k === 'Enter') calendar.go();
          else return;
        } else if (go) startRun();
        else if (k === 'KeyK' && !coach) calendar.open();
        else if (k === 'KeyL') openBoard();
        else if (k === 'KeyF' && !coach) openFriends();
        else if (k === 'KeyC') openCustomize();
        else if (k === 'KeyP') openProfile(null);
        else return;
        break;
      case 'profile':
        if (k === 'Escape' || k === 'KeyP') closeProfile();
        else if (k === 'KeyC' && profileUI.mine) {
          setMode('menu');
          openCustomize();
        } else return;
        break;
      case 'cases':
        if (cases.key(k)) break;
        if (k === 'Escape') closeCases();
        else return;
        break;
      case 'customize':
        if (go) startRun();
        else if (k === 'Escape' || k === 'KeyC') showMenu();
        else if (k === 'KeyX') customizer.randomize();
        else return;
        break;
      case 'race':
        if (k === 'KeyH') $('hud').classList.toggle('clean'); // clean screen for recording clips: only the timer and the logo
        else if (replay) {
          if (k === 'Escape' && !$('crew-pick').hidden) closePick();
          else if (k === 'Escape') exitReplay();
          else if (k === 'Space' || k === 'KeyK') toggleReplay();
          else if (k === 'ArrowLeft' || k === 'ArrowRight') seekReplay(replayIndex + (k === 'ArrowLeft' ? -2 : 2) * SIM.tickRate);
          else if (k === 'KeyN') flipReadout();
          else if (k === 'KeyB') hideControls(!$('hud').classList.contains('bare'));
          else if (shot === 'free' && k === 'KeyF') freeFollow();
          else if (shot === 'free' && !e.ctrlKey && !e.metaKey && !e.altKey && freeCam.press(k)) { /* flying */ }
          else if (k === 'KeyV') setReplayView(VIEWS[(VIEWS.indexOf(replayView) + 1) % VIEWS.length]);
          else return;
        } else if (k === 'Escape') pause();
        else return;
        break;
      case 'pause':
        if (k === 'Escape') resume();
        else if (isKey('respawn', k) || isKey('fly', k)) resume(); // input.ts queued it
        else return;
        break;
      case 'finish':
        if (!$('name-ask').hidden) {
          if (k === 'Escape') $('name-ask-skip').click();
          else if (k === 'Enter') $('name-ask').querySelector('form')!.requestSubmit();
          else return;
        } else if (go && performance.now() - finishShownAt > 400) void finishCta(); // a short grace so a carve held over the line doesn't skip the result
        else if (k === 'Escape') showMenu();
        else if (k === 'KeyL' && !hud.finishBoard.hidden) openBoard();
        else if ((k === 'KeyW' || k === 'KeyP') && lastRun && !coach) watchLast();
        else return;
        break;
      case 'board':
        if (k === 'Escape' || k === 'KeyL') closeBoard();
        else if (k === 'ArrowLeft' || k === 'ArrowRight') leaderboard.flip(k === 'ArrowLeft' ? -1 : 1);
        else return;
        break;
      case 'settings':
        if (feedback.isOpen) {
          if (k === 'Escape') feedback.close();
          else return;
        } else if (aboutOpen()) {
          if (k === 'Escape') closeAbout();
          else return;
        } else if (k === 'Escape') closeSettings();
        else return;
        break;
      case 'howto':
        if (k === 'Escape' || k === 'Enter') setMode(howtoFrom);
        else return;
        break;
    }
    e.preventDefault();
  });

  const input = new Input(() => {
    if (live && (live.locked || live.cardOpen)) return;
    if (mode === 'finish' && nameFirst(restart)) return;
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
  if (live) {
    restart();
    whenShown(() => director.cut());
  } else if (!coach) {
    setMode('menu');
    // A past mountain older than the free days: for supporters. Others go back to today, with the calendar
    // saying why (?calendar=that day).
    if (!visiting && dayState(track.date, gameDate(), false) === 'locked') {
      void shop.load().then(() => {
        if (!shop.supporter) whenShown(() => goTo(`/?calendar=${track.date}`)); // (while it's loading, goTo does nothing)
      });
    }
    const calendarAsk = new URLSearchParams(location.search).get('calendar');
    // Straight from the bunny hill: into a run.
    try {
      const straightIn = sessionStorage.getItem('skidle.go');
      sessionStorage.removeItem('skidle.go');
      const pack = new URLSearchParams(location.search).get('pack');
      if (pack) history.replaceState(null, '', location.pathname); // not again when the page is refreshed
      if (account.resume()) {
        // Back from reading the email with the code: that popup first.
      } else if (calendarAsk !== null) {
        history.replaceState(null, '', '/'); // not again when the page is refreshed
        const d = /^\d{4}-\d{2}-\d{2}$/.test(calendarAsk) ? calendarAsk : track.date;
        whenShown(() => calendar.open(d, d === track.date ? '' : `That mountain is for supporters. The last ${UI.pastFreeDays} days are free for everyone.`));
      } else if (pack && packShown()) whenShown(() => void packReturned(pack));
      else if (packShown() && sessionStore('skidle.wantPack', null)) whenShown(() => void packReturned('back')); // signed in on the way to buying it
      else if (challengeAsked) whenShown(() => void askChallenge().then((shown) => shown || askWelcome()));
      else if (straightIn) {
        whenShown(() => setTimeout(() => mode === 'menu' && startRun(), 900));
      } else {
        justOpened = true;
        whenShown(() => mode !== 'podium' && askWelcome());
      }
    } catch {
      whenShown(askWelcome); // storage blocked
    }
  }
  const liveMenu: LiveMenu | null = live || coach ? null : setupLiveMenu({
    hud: hud.root, sound, go: goTo,
    onMenu: () => mode === 'menu' && !document.hidden,
    free: () => !replay && mode !== 'podium' && (mode !== 'race' || (!state.started && countdownEnd === 0)),
    withName: (go) => void leaderboard.name().then((n) => (n === '' ? askName('live', go) : go())),
    supporter: () => shop.supporter,
    pack: (note) => {
      openCustomize();
      customizer.showPack(note);
    },
  });
  if (liveMenu && liveAsk !== null) {
    history.replaceState(null, '', '/');
    whenShown(() => (liveAsk === '' ? liveMenu.wait() : liveLobby || liveError === 'name' ? liveMenu.enter(liveAsk.slice(0, 5).toUpperCase()) : liveMenu.open(liveError)));
  }
  setTimeout(() => void fetchBest().then(() => findRival()), 1800);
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
  online.logStep('open');
  // Once the skier is dressed and the fonts are in: everything again, and the game shows.
  loadStep(0.9, 1);
  // Opening the game on a new day: yesterday's podium first, if it's ready in time.
  if (newHere()) {
    podiumSeen = true;
    store('skidle.podium', gameDate());
  }
  const podiumIn = podiumDue() ? podium.load() : null;
  void revealGame([skierView.dressed(), fontsReady(), ...(visit ? [visit] : []), ...(challengeAsked ? [challengeAsked] : []),
    ...(podiumIn && justOpened ? [Promise.race([podiumIn, new Promise((r) => setTimeout(r, PODIUM.waitFor))])] : [])], () => {
    warmUp();
    revealed = true;
    if (justOpened) openPodium();
  });
  setTimeout(warmUp, 5000);

  // The flight over the mountain on your first visit of the day (render/flight.ts).
  let flight: Flight | null = null;
  let flightSkip = false;
  let revealed = false; // the loading screen is gone
  let flightDue = !coach && !live && !challengeAsked && track.date === gameDate() && !calm.matches && quality.now.life > 0 && stored('skidle.flight') !== gameDate();
  for (const e of ['pointerdown', 'keydown'] as const) window.addEventListener(e, () => (flightSkip ||= !!flight?.on), { capture: true });

  let last = performance.now();
  let lastDrawn = 0;
  // Page writes only when something changed: writing the same text or flag still makes the browser
  // recheck the HUD's styles, every frame.
  const hide = (el: HTMLElement, h: boolean) => {
    if (el.hidden !== h) el.hidden = h;
  };
  const setText = (el: HTMLElement, t: string) => {
    if (el.textContent !== t) el.textContent = t;
  };
  function frame(now: number): void {
    // Only skiing, replays and camera moves need every frame (dragging the skier round on Customize /
    // Profile too): the menus, the finish and the boards draw at a lower rate, which roughly halves
    // what an idle tab costs (and more on a 120 Hz screen).
    const menuFps = skierView.lively && (mode === 'menu' || mode === 'customize' || mode === 'profile') ? UI.livelyFps : UI.calmFps;
    if (!(mode === 'race' || mode === 'podium' || replay || flight?.on || (mode === 'finish' && life?.busy) || countdownEnd > 0 || director.gliding(now) || dragX !== null || (skierView.emote !== null && (mode === 'customize' || skierView.emote.t < EMOTE.smooth))) && now - lastDrawn < 1000 / menuFps - 2) {
      requestAnimationFrame(frame);
      return;
    }
    lastDrawn = now;
    // rAF stamps a frame with when it began, which can be before `last` (the first frame after the
    // slow world build): never let time run backwards (it made the camera shake wildly at load).
    if (mode === 'race' && state.started && !state.finished) quality.frame((now - last) / 1000);
    else quality.rest();
    const frameDt = Math.max(0, Math.min((now - last) / 1000, 0.25));
    last = now;
    clock.frame(now, mode === 'race' && !replay && state.started && !state.finished);
    const frozen = mode === 'pause' || ((mode === 'settings' || (mode === 'howto' && howtoFrom === 'settings')) && returnTo === 'pause') || (replay !== null && !replayPlaying);
    if (frozen) {
      if (countdownEnd > 0) countdownEnd += frameDt * 1000; // the 3-2-1 waits too
    } else acc += frameDt * (replay ? replaySpeed : coach && mode === 'race' ? coach.pace(frameDt) : 1);
    let steps = 0;
    while (acc >= DT && steps < 8) {
      copyState(prev, state);
      let mask: number;
      const held = input.mask(); // read every tick, so a key pressed on the menu isn't kept for later
      if (replay) mask = replayIndex < replay.length ? (replay.inputs[replayIndex++] ?? 0) : 0;
      else mask = mode !== 'race' || now < countdownEnd || live?.locked || live?.cardOpen ? 0 : held; // locked off the slope and during the 3-2-1
      if (live && mode === 'race' && !replay && now >= pushFrom && now < pushUntil && !live.locked && !live.cardOpen) {
        if (held !== 0) pushUntil = 0; // yours from here
        else mask = INPUT.TUCK;
      }
      const racing = state.started || mask !== 0;
      if (racing && !state.finished && !replay) {
        recorder.push(mask);
        if (recorder.inputs.length === CLOCK_GUARD.markAt && !live && !coach && startAt === 0 && leaderboard.live() && leaderboard.knownName) void online.markRun(recorder.inputs.slice());
      }
      if (racing) rival.tick();
      if (racing) ghost.tick(); // the ghost moves one tick for each of yours, from your first input
      const wasFinished = state.finished;
      step(state, mask, world);
      if (racing && !replay && !wasFinished) {
        runTitles.tick(state, mask);
        unnamed.tick(state.finished);
        if (state.finished && clock.slow) runTitles.drop();
        else if (state.finished) {
          runTitles.end();
          unnamed.send();
        }
      }
      if (state.started && !state.finished) youProgress = Math.max(youProgress, progressOf(world, state));
      if (coach && racing && !state.finished) coach.tick(state, mask, youProgress);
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
    const crash = crashOf(state, a);
    const blink = state.immune > 0 && !crash && Math.floor(now / 80) % 2 === 0;

    // Your emote, once you've come to a stop after a run of your own that counts (never in replays).
    const mine = emoteTry() ?? shop.emote ?? FREE_EMOTE;
    const celebrating = emoteOf(mine) !== null && mode === 'finish' && !replay && !coach && state.finished && !state.voided && !crash && !calm.matches && speed < 0.3 && !reveal.active;
    if (!celebrating) emoteFrom = 0;
    else if (!emoteFrom) {
      emoteFrom = now + EMOTE.finishWait * 1000;
      const cam = finishHeading + finishAngle * finishSide - heading;
      emoteTurn = Math.atan2(Math.sin(cam), Math.cos(cam));
    }
    skierView.emote = celebrating && now >= emoteFrom ? { id: mine, t: (now - emoteFrom) / 1000, turn: emoteTurn } : null;
    if (mode === 'customize' && customizer.emote) skierView.emote = { id: customizer.emote.id, t: EMOTE.turn - 0.15 + Math.max(0, now - customizer.emote.since) / 1000, turn: 0 }; // trying one on
    if (staged === skierView) skierView.emote = champEmote();
    // Down in the start crouch for the 3-2-1, and lower on every beat.
    skierView.ready01 = countdownEnd > 0 && countdownShown > 0 ? 0.45 + 0.55 * ((4 - countdownShown) / 3) : 0;
    skierView.setSolid(state.hold === 0);
    skierView.update(x, y, z, world.height(x, z), heading, steer, speed, state.tuck, state.carve, state.airborne, crash, blink);
    const ghostsShown = shot !== 'menu' && shot !== 'custom' && shot !== 'profile';
    rival.render(a, now, x, z, ghostsShown);
    const watching = live?.watching ?? null, champ = live?.winner ?? null;
    if (matchSkiers) matchSkiers.hidden = !!champ;
    matchSkiers?.render(now, watching === null ? x : 1e6, watching === null ? z : 1e6, cam.camera.position, watching);
    // The match is over: the winner at the start, doing their emote beside the results.
    if (champ && !stageAt) {
      stageAt = now;
      staged = champ.slot === null ? skierView : matchSkiers!.stage(champ.slot);
      staged?.setOpacity(1);
      director.cut();
    }
    if (staged && champ) {
      staged.emote = champEmote();
      if (staged !== skierView) staged.update(x, y, z, world.height(x, z), heading, 0, 0, false, false, false, null, false);
    }
    if (watching !== null || (champ && staged !== skierView)) skierView.hide();
    // Who the camera is on: you, or the one you're watching.
    const on = watching === null ? null : matchSkiers!.whereIs(watching), fx = on?.x ?? x, fy = on?.y ?? y, fz = on?.z ?? z;
    if (watching !== wasWatching || (on && Math.hypot(on.x - shotX, on.z - shotZ) > 8)) {
      wasWatching = watching;
      const v = on ?? { vx: state.vx, vz: state.vz, heading };
      cam.snap(fx, fy, fz, v.heading, Math.hypot(v.vx, v.vz));
      director.cut();
    }
    ghost.render(a, now, x, z, ghostsShown); // those are pictures of you alone
    // Camera: this screen's shot (gliding in from the last one). A teleport (back to the start,
    // a respawn) cuts instead of gliding across the mountain.
    if (Math.hypot(fx - shotX, fz - shotZ) > 8) director.cut();
    shotX = fx;
    shotZ = fz;
    const replayTick = replay ? Math.max(0, replayIndex - 1 + a) : 0; // where the picture is, between two ticks
    if (replay) crew.draw(replayTick, shot === 'overview');
    shotPose.roll = 0;
    if (champ) closeUp(shotPose, 'live-stage', LIVE.stageAngle, LIVE.stageFill, x, y, z, heading);
    else if (on) {
      cam.airborne = on.airborne;
      cam.update(frameDt, fx, fy, fz, on.vx, on.vz, on.heading);
      const p = cam.camera.position, l = cam.lookPoint;
      Object.assign(shotPose, { px: p.x - fx, py: p.y - fy, pz: p.z - fz, lx: l.x - fx, ly: l.y - fy, lz: l.z - fz, fov: cam.fov, ox: 0, oy: 0, roll: cam.roll });
    } else if (shot === 'chase') {
      // Dragging a camera slider: jump straight to where the camera would settle (or let it shake).
      cam.airborne = state.airborne && state.falling === 0;
      if (camPreview && camPreview !== 'shake') cam.snap(x, y, z, heading, Math.hypot(state.vx, state.vz));
      else cam.update(frozen && !camPreview ? 0 : frameDt, x, y + crashFall(crash), z, state.vx, state.vz, heading);
      const p = cam.camera.position, l = cam.lookPoint;
      Object.assign(shotPose, { px: p.x - x, py: p.y - y, pz: p.z - z, lx: l.x - x, ly: l.y - y, lz: l.z - z, fov: cam.fov, ox: 0, oy: 0, roll: cam.roll });
    } else if (shot === 'overview') {
      overviewPose(x, y, z, state.vx, state.vz, frozen ? 0 : frameDt * (replay ? replaySpeed : 1));
    } else if (shot === 'finish') {
      finishSide += (Math.sign(Math.sin(heading - finishHeading)) - finishSide) * Math.min(1, frameDt * 2);
      const sway = FINISH_STOP.camSway * Math.sin((now - finishShotAt) / 6000);
      const pose = (angle: number) => closeUp(shotPose, 'finish-stage', angle * finishSide, FINISH_STOP.camFill, x, y, z, finishHeading);
      if (blocked(pose(finishAngle), x, z)) finishAngle = FINISH_STOP.camAngles.find((a) => !blocked(pose(a), x, z)) ?? finishAngle;
      finishTurn += (finishAngle - finishTurn) * Math.min(1, frameDt * 3);
      pose(finishTurn + sway);
    } else if (shot === 'cine') cinePose(replayTick, x, y, z);
    else if (shot === 'free') {
      freeCam.update(shotPose, frameDt, shiftHeld, x, y, z);
      hud.root.toggleAttribute('data-flying', freeCam.flying);
    }
    else if (shot === 'menu') closeUp(shotPose, 'menu-stage', CAMERA.menuAngle, CAMERA.menuFill, x, y, z, heading);
    else closeUp(shotPose, shot === 'profile' ? 'profile-preview' : 'custom-preview', orbit, COSMETICS.previewFill, x, y, z, heading);
    if (flightDue && revealed && mode === 'menu' && !document.querySelector('#hud [role="dialog"]:not([hidden])')) {
      // First time today: over the whole mountain first, behind the menu.
      flightDue = false;
      store('skidle.flight', gameDate());
      flight = new Flight(world);
      flight.start(now);
      director.cut();
    }
    if (flight?.on && (mode !== 'menu' || flightSkip)) { // a tap, or off to another screen
      flight.stop();
      director.cut();
    } else if (flight?.on && !flight.pose(now, shotPose, fx, fy, fz)) {
      flight.stop();
      director.glide(LIFE.flight.settle, now);
    }
    director.show(shotPose, fx, fy, fz, now, window.innerWidth, window.innerHeight);
    if (replay) {
      nametag.place(cam.camera, x, y, z, 1, shot === 'overview' ? NAMETAG.overviewLift : 0);
      crew.names(replayTick, cam.camera, shot === 'overview' ? NAMETAG.overviewLift : 0);
    }
    else if (rivalOn() && mode === 'race') {
      const g = rival.shown;
      nametag.place(cam.camera, g.x, g.y, g.z, g.opacity);
    }
    else nametag.hide();
    matchSkiers?.names(cam.camera, mode === 'race' && !champ);
    const ground = world.height(x, z);
    skiTracks.commit();
    iceTracks.commit();
    const snowHere = world.snowAt(x, z);
    const laying = !state.airborne && state.tumble === 0 && state.falling === 0 && state.started && snowHere !== 'ice';
    trailFx.update(frozen ? 0 : frameDt, { x, z, heading, laying }, cam.camera);
    sound.updateTrail(frozen ? 0 : frameDt, laying && !frozen, speed);
    life?.update(frozen ? 0 : frameDt * (replay ? replaySpeed : 1), { x, y, z, heading, speed, powder: snowHere === 'powder', state, watched: shot !== 'menu' && shot !== 'custom' && shot !== 'profile', camera: cam.camera, covered: reveal.active });
    skierView.snowOn.value = life?.snow ?? 0;
    spray.update(frozen ? 0 : frameDt, {
      x, y: ground, z, vx: state.vx, vz: state.vz, heading, steer,
      carve: state.carveAmount, slide: state.slide, speed,
      grounded: !state.airborne && state.tumble === 0 && state.falling === 0 && state.started && (!state.finished || speed > 2),
      powder: snowHere === 'powder',
      ice: snowHere === 'ice',
    });
    boostFx.update(frozen ? 0 : frameDt, {
      x, y: ground, z, vx: state.vx, vz: state.vz, heading,
      left: state.tumble > 0 || state.falling > 0 || state.finished ? 0 : state.boostTicks / (AIR.boostCarry * SIM.tickRate),
      grounded: !state.airborne,
      racing: shot === 'chase' && state.started && !state.finished && state.tumble === 0 && state.falling === 0,
    }, cam.camera.aspect);
    $('speedo').classList.toggle('boosting', boostFx.active);
    sound.update({
      speed: frozen ? 0 : speed, carve: state.carveAmount, steer, skidding: state.skidding && !frozen, grounded: !state.airborne && state.falling === 0,
      tuck: state.tuck, ice: snowHere === 'ice', running: state.started && state.falling === 0 && !frozen,
    });
    const down = state.tumble > 0 || state.falling > 0;
    sound.music.setScene(mode === 'podium' ? 'off' : mode === 'finish' ? 'finish' : shot === 'chase' || replay ? 'race' : 'menu');
    sound.music.update(frameDt, { speed, airborne: state.airborne, running: state.started && !state.finished && !frozen, down: down || frozen });
    // A tree you only just missed: hear it go by.
    if (!frozen && !down && !state.airborne && state.started && !state.finished && speed > CLOSE_CALL.speed && now > closeCallAt) {
      world.forNearbyObstacles(x, z, (o) => {
        const dx = o.x - x, dz = o.z - z, ahead = (dx * state.vx + dz * state.vz) / speed;
        const side = (dz * state.vx - dx * state.vz) / speed; // + = on your right
        if (Math.abs(ahead) > 1 || Math.abs(side) - o.r > CLOSE_CALL.gap || now <= closeCallAt) return;
        closeCallAt = now + CLOSE_CALL.again * 1000;
        sound.closeCall(Math.sign(side), Math.min(1, speed / 30));
      });
    }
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
    if (wasDown && state.tumble === 0 && crash) spray.burst(x, ground, z, 0, 0, CRASH_LOOK.getUpSpray); // shake the snow off
    wasDown = state.tumble > 0;

    // Countdown (from the menu) and GO.
    if (countdownEnd > 0) {
      const left = (countdownEnd - now) / 1000;
      const n = left > 0 ? Math.ceil(left / COUNTDOWN.step) : 0;
      if (n !== countdownShown && n <= 3) { // (nothing while the camera is still swinging round)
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
    if (state.started && !wasStarted && !replay) {
      input.resetDevice(); // count this run's keys vs thumbs
      runStarted();
    }
    wasStarted = state.started;
    if (!hud.countdown.hidden && countdownEnd === 0 && now > goUntil) hideCountdown();
    // The mountain view looks back up the slope (−z): its shadow box is centred uphill of the skier.
    const sz = sunWide ? z - OVERVIEW.shadowUphill : fz;
    const sd = sunWide ? 400 : 60;
    const [sx, sy, sz2] = flight?.on ? flight.target : [fx, fy, sz]; // the shadows go where the camera looks
    sun.position.set(sx + LOOK.sunDir[0] * sd, sy + LOOK.sunDir[1] * sd, sz2 + LOOK.sunDir[2] * sd);
    sun.target.position.set(sx, sy, sz2);
    const look = on?.heading ?? heading;
    lamp.position.set(fx, fy + 2.2, fz);
    lamp.target.position.set(fx + Math.sin(look) * 20, fy - 3, fz + Math.cos(look) * 20);
    if (champ) { // on the winner, from the camera's side
      lamp.position.set(x + shotPose.px * 1.5, y + shotPose.py + 4, z + shotPose.pz * 1.5);
      lamp.target.position.set(x, y + 0.6, z);
    }
    worldView.updateGates(state.gateResults, shot === 'cine' || shot === 'free' || on ? -1 : state.nextGate, state.voided, now); // (no beam over the next gate in the cinematic and free views)

    // HUD: timer, gate dashes, live gap, void, toasts.
    const running = (state.tick + (frozen ? 0 : a)) / SIM.tickRate;
    setText(hud.timer, state.finished ? fmt(raceTime(state)) : fmt(state.started ? running : 0));
    if (now >= gapAt && !frozen) {
      gapAt = now + GHOST.gapEvery * 1000;
      const gap = replay ? null : (gapToRival() ? rival : ghost).gap(state, youProgress);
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
    for (const el of [hud.voidBanner, hud.voidNote, hud.voidBack]) hide(el, !voided);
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
      cam.snap(state.x, state.y, state.z, state.heading, speedOf(state));
      if (state.hold > 0) {
        hud.flash.textContent = `Back to gate ${state.nextGate} · +${CRASH.flyHold} s`;
        hud.flash.hidden = false;
        flashUntil = now + CRASH.flyHold * 1000;
      }
    }
    if (now > flashUntil) hide(hud.flash, true);
    const passed = state.gateResults.filter((r) => r === GATE_PASSED).length;
    if (state.missed > gatesMissed) gateRun = 0; // the chimes climb with every clean gate in a row
    gatesMissed = state.missed;
    if (passed < seenPassed) gateRun = 0;
    if (passed > seenPassed) sound.gate((gateRun += passed - seenPassed), passed === totalGates);
    seenPassed = passed;
    if (state.splits.length > seenSplits) {
      seenSplits = state.splits.length;
      // Green if ahead of your personal best's split, red if behind.
      const t = state.splits[seenSplits - 1];
      const ref = replay ? undefined : best?.splits[seenSplits - 1];
      const diff = ref !== undefined ? t - ref : null;
      hud.split.innerHTML = `<span class="lab">Split ${seenSplits}</span><span class="t">${fmt(t)}</span>` +
        (diff !== null ? `<span class="d ${diff <= 0 ? 'good' : 'bad'}">${signed(diff)}</span>` : '');
      if (diff !== null) sound.split(diff <= 0);
      hud.split.hidden = false;
      splitUntil = now + UI.splitToastTime * 1000;
    }
    if (now > splitUntil) hide(hud.split, true);

    // Jump boost and shortcut found (both under the timer).
    if (state.landTick !== seenLand) {
      seenLand = state.landTick;
      // Real jumps only (mogul hops land often and would shake all the time).
      if (state.landTick > 0 && state.started && lastAir >= CAMERA.landShakeMinAir) {
        const k = (state.landImpact - CAMERA.landShakeMin) / (CAMERA.landShakeFull - CAMERA.landShakeMin);
        if (k > 0) cam.shake(Math.min(1, k) * 0.8);
        cam.land(Math.min(1, state.landImpact / CAMERA.landShakeFull));
        if (snowHere !== 'ice' || SPRAY.iceMul > 0) spray.burst(x, ground, z, state.vx, state.vz, (snowHere === 'ice' ? SPRAY.iceMul : 1) * (0.3 + 0.7 * Math.min(1, state.landImpact / CAMERA.landShakeFull)));
        if (state.landGain <= 0) sound.land(Math.max(state.landImpact, 3)); // a boost has its own thud
      }
      const kmh = Math.round(state.landGain * 3.6);
      if (kmh > 0) {
        const k = Math.min(1, state.landGain / Math.max(1, Math.hypot(state.vx, state.vz) - state.landGain) / AIR.maxBoost);
        boostFx.start(k);
        cam.boost(k);
        sound.boost(k, Math.hypot(state.vx, state.vz));
        hud.landing.innerHTML = `<span>Jump boost</span><b>+${kmh}</b>`;
        hud.landing.style.setProperty('--k', k.toFixed(2));
        hud.landing.hidden = true; // two jumps in a row: pop again
        void hud.landing.offsetWidth;
        hud.landing.hidden = false;
        landingUntil = now + UI.popupTime * 1000;
        if (replay) readout.boost(kmh);
      }
    }
    if (state.shortcutsTaken !== seenShortcuts) {
      const fresh = state.shortcutsTaken & ~seenShortcuts;
      seenShortcuts = state.shortcutsTaken;
      if (fresh !== 0) {
        const marked = track.shortcuts.filter((sc) => !sc.secret).length;
        const taken = track.shortcuts.filter((sc, i) => !sc.secret && state.shortcutsTaken & (1 << i)).length;
        hud.popup.innerHTML = track.shortcuts.some((sc, i) => sc.secret && fresh & (1 << i)) ? '<span class="dot"></span><span class="d good">SECRET FOUND!</span>'
          : `<span class="dot"></span>Shortcut found <span class="d good">${taken}/${marked}</span>`;
        hud.popup.hidden = false;
        sound.shortcut();
        popupUntil = now + UI.popupTime * 1000 * 1.4;
      }
    }
    if (now > landingUntil) hide(hud.landing, true);
    if (replay && now > landingUntil) readout.clear();
    if (now > popupUntil) hide(hud.popup, true);

    speedo.update(speed, state.tuck);
    const flags = `${state.airborne ? 'AIR ' : ''}${state.tuck ? 'TUCK ' : ''}${state.carve ? 'CARVE ' : ''}${state.skidding ? 'SKID ' : ''}`;
    if (debugOn) hud.debug.textContent = `${flags}${world.snowAt(x, z)}`;
    hide(hud.hint, state.started || !!live?.locked || countdownEnd > 0 || !hud.countdown.hidden || replay !== null);

    // Replay bar.
    if (replay) {
      const total = Math.max(1, replay.length);
      const f = Math.min(1, replayIndex / total);
      hud.replayFill.style.width = `${f * 100}%`;
      hud.replayKnob.style.left = `${f * 100}%`;
      hud.replayTime.innerHTML = `<b>${state.finished ? fmt(raceTime(state)) : fmt(replayIndex / SIM.tickRate)}</b> / ${fmt(replay.inputs.length / SIM.tickRate)}`;
      readout.update(speed, state.finished ? 0 : (replay.inputs[replayIndex - 1] ?? 0));
      if (replayIndex >= replay.length) replayPlaying = false;
      if (now >= crewAt) {
        crewAt = now + GHOST.gapEvery * 1000;
        showCrew(replayTick);
      }
      hud.replayPlay.classList.toggle('playing', replayPlaying);
    } else if (state.finished && mode === 'race') live ? liveFinish() : showFinish();
    if (live) {
      live.frame();
      if (liveAt && now > liveAt && mode === 'race') restart();
    }

    sky.update(cam.camera, now);
    snowfall?.update(cam.camera, frameDt);
    rain?.update(cam.camera, frameDt);
    worldView.updateHazards(now);
    if (track.wind) sound.setGust(state.started && !state.finished && world.windAt(state.x, state.z, gust) ? Math.min(1, (Math.hypot(gust.x, gust.z) + Math.hypot(gust.ax, gust.az)) / 3) : 0);
    if (charge && track.lightning) {
      const k = frozen ? 0 : state.charge / track.lightning.air;
      if (state.zaps > seenZaps) {
        charge.strike(x, ground, z, now);
        sound.thunder();
        flashMessage('Struck by lightning! Too long in the air', true);
      } else if (!stormTold && state.started && mode === 'race' && !replay) {
        stormTold = true;
        flashMessage('Stay in the air too long and lightning strikes!', true);
        flashUntil = now + 3500;
      }
      seenZaps = state.zaps;
      charge.update(x, y, z, k, now);
      const from = STORM_LOOK.lightning.showFrom;
      hide(hud.charge, k < from);
      if (k >= from) {
        hud.chargeFill.style.width = `${Math.min(1, k) * 100}%`;
        hud.charge.classList.toggle('hot', k > 0.75);
        if (now > crackleAt) {
          crackleAt = now + 90;
          sound.crackle(k);
        }
      }
    }
    worldView.cullProps(cam.camera, scene.fog instanceof THREE.Fog ? scene.fog.far : cam.camera.far, sun.shadow.camera);
    if (!podium.draw(renderer, frameDt)) renderer.render(scene, cam.camera); // (yesterday's podium has a stage of its own)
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
    if (!shareCode && !show && leaderboard.live() && leaderboard.knownName) void askShareCode();
    $('finish-share').hidden = show || !!coach || !best || finishKind === 'void' || finishKind === 'practice' || !leaderboard.live();
    showDiscord();
    hud.finishCtaLabel.textContent = show ? 'SAVE & SCHUSS AGAIN' : 'SCHUSS AGAIN';
    hud.finishCtaKey.textContent = show ? 'Enter' : 'Space';
    hud.nameErr.textContent = '';
  }

  /** Share your best today (that's the ghost they'd race). */
  let shareStanding: { rank: number; total: number } | null = null;
  let shareTimer = 0;
  // The code for your link, asked for as soon as you could share.
  let shareCode: Promise<string | null> | null = null;
  function askShareCode(): Promise<string | null> {
    shareCode = online.shareCode().then((c) => {
      if (!c) shareCode = null; // offline, or no name yet: ask again next time
      return c;
    });
    return shareCode;
  }
  async function share(): Promise<void> {
    if (!best) return;
    const name = (await Promise.race([leaderboard.name(), new Promise<null>((ok) => setTimeout(() => ok(null), 400))])) ?? '';
    const code = name ? await Promise.race([shareCode ?? askShareCode(), new Promise<null>((ok) => setTimeout(() => ok(null), 700))]) : null; // (a phone only opens its share sheet right after the tap)
    const done = await shareRun({ code, date: track.date, mountain, time: best.time, medal: medalFor(best.time, medals), standing: name ? shareStanding : null, name });
    if (done === 'shared') return;
    $('finish-share-label').textContent = done === 'copied' ? 'COPIED' : "CAN'T COPY";
    clearTimeout(shareTimer);
    shareTimer = window.setTimeout(() => ($('finish-share-label').textContent = 'SHARE'), 1800);
  }
  $('finish-share').addEventListener('click', () => void share());

  // Post your best today to our Discord, from the finish or while watching it. The server looks the run up itself,
  // and takes each time once.
  let discordPosted: number | null = null; // the time that's up there already
  let discordNote: string | null = null; // while posting, or why it didn't work
  const discordButtons = [$('finish-discord'), $('replay-discord')] as HTMLButtonElement[];
  /** The replay on screen is your own best on today's mountain (the run the server would post): its time. */
  function ownReplay(): number | null {
    const me = leaderboard.knownName;
    if (!replay || !watched || !me || coach || !leaderboard.live() || watched.name.toLowerCase() !== me.toLowerCase()) return null;
    return replayFromBoard || (best && Math.abs(best.time - watched.time) < 1e-6) ? watched.time : null;
  }
  function showDiscord(): void {
    const [finish, watching] = discordButtons;
    const own = ownReplay();
    finish.hidden = $('finish-discord-sep').hidden = $('finish-share').hidden || !leaderboard.knownName;
    watching.hidden = own === null;
    for (const [b, time] of [[finish, best?.time ?? null], [watching, own]] as const) {
      const posted = time !== null && discordPosted !== null && Math.abs(time - discordPosted) < 1e-6;
      b.disabled = posted || discordNote !== null;
      const label = b.querySelector(':scope > span')!;
      if (discordNote !== null || posted) label.textContent = discordNote ?? 'Posted ✓';
      else if (b === watching) label.textContent = 'Share'; // (it has the Discord sign)
      else label.innerHTML = '<span class="long">Post to </span>Discord'; // (phones have no room for "Post to")
    }
  }
  async function postDiscord(time: number | null): Promise<void> {
    if (time === null || discordNote !== null) return;
    discordNote = 'Posting…';
    showDiscord();
    const r = await online.postToDiscord(track.date);
    if (r === 'ok' || r === 'same') discordPosted = time;
    else {
      discordNote = { wait: 'Wait a minute', limit: '5 a day is the most', none: 'Not on the board yet', day: 'That day is over' }[r] ?? "Couldn't post";
      showDiscord();
      await new Promise((ok) => setTimeout(ok, 2200));
    }
    discordNote = null;
    showDiscord();
  }
  $('finish-discord').addEventListener('click', () => void postDiscord(best?.time ?? null));
  $('replay-discord').addEventListener('click', () => void postDiscord(ownReplay()));

  /** Ski again; with the name card up and a name typed, save it (and post your best) first. */
  async function finishCta(): Promise<void> {
    if (coach) return leaveBunny(true);
    if (!hud.nameCard.hidden && !hud.nameInput.value.trim()) return nameFirst(restart) ? undefined : askName('finish'); // no name typed: ask once more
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

  /** Ski again with no name: a popup asks once more. Saving posts your best; "Ski without a name" just skis. */
  const nameAsk = $('name-ask');
  const nameAskInput = $<HTMLInputElement>('name-ask-input');
  /** why: after a run ('finish'), with the bunny hill's rewards waiting ('bunny', its finish screen or the
   * menu), from the menu's "Pick a name" button ('menu'), or on the menu after your name was taken away ('removed').
   * 'past': skiing a past mountain needs one; then: what to do once it's saved. */
  let askThen: (() => void) | null = null;
  function askName(why: 'finish' | 'bunny' | 'menu' | 'removed' | 'past' | 'live', then: (() => void) | null = null): void {
    askThen = then;
    const bunny = why === 'bunny', removed = why === 'removed', past = why === 'past';
    $('name-ask-eyebrow').textContent = bunny ? 'Your rewards are waiting' : removed ? 'Your name was removed' : past ? 'Past mountains' : why === 'live' ? 'Live' : "You're not on the leaderboard yet";
    $('name-ask-title').textContent = removed ? 'Pick a new name' : 'Pick a name';
    $('name-ask-text').textContent = bunny ? 'Your new title and free snow globe are kept under it, along with your best times.'
      : removed ? "Other players reported it. Your times, coins and items are safe: pick a new name to get back on the leaderboard."
      : past ? 'You need a name to ski past mountains. Your runs go on their leaderboards.'
      : why === 'live' ? 'The others in the match see it.'
      : "Without one, your time doesn't show on today's leaderboard.";
    $('name-ask-go').textContent = bunny ? 'GET MY REWARDS' : past ? 'SAVE & SCHUSS' : why === 'menu' || why === 'live' || removed ? 'SAVE' : 'SAVE & SCHUSS AGAIN';
    $('name-ask-skip-label').textContent = why === 'finish' ? 'Schuss without a name' : 'Not now';
    nameAskInput.value = '';
    nameAskInput.dispatchEvent(new Event('input'));
    $('name-ask-err').textContent = '';
    nameAsk.hidden = false;
    if (matchMedia('(pointer: fine)').matches) nameAskInput.focus({ preventScroll: true }); // (a phone would throw its keyboard up)
  }
  function closeNameAsk(): void {
    if (nameAsk.hidden || nameAsk.classList.contains('leaving')) return;
    nameAskInput.blur();
    leavePopup(nameAsk);
  }
  nameCounter(nameAskInput, $('name-ask-count'));
  nameAsk.querySelector('form')!.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!nameAskInput.value.trim()) return nameAskInput.focus();
    $('name-ask-err').textContent = 'Saving…';
    const err = await leaderboard.saveName(nameAskInput.value);
    $('name-ask-err').textContent = err ?? '';
    if (err) return;
    if (coach) {
      closeNameAsk();
      if (mode === 'finish') await collectBunny();
      return;
    }
    void leaderboard.postBest();
    void titles.load();
    closeNameAsk();
    if (askThen) askThen();
    else if (mode === 'finish') restart();
    else if (mode === 'menu') refreshMenu(); // shows the name, and hands over any bunny hill rewards
  });
  $('name-ask-skip').addEventListener('click', () => {
    closeNameAsk();
    if (coach) {
      if (mode === 'finish') {
        bunnyStep('ski');
        bunnyNote('Your rewards are kept for when you pick a name.');
      }
      return;
    }
    if (mode === 'finish') askThen ? showMenu() : restart(); // (no skiing a past mountain without one)
  });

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
    if (!leaderboard.ranked() || finishKind === 'void' || finishKind === 'practice') return;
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
    void refreshStreak().then((s) => {
      if (token !== finishToken || !s?.today) return;
      $('finish-streak').innerHTML = streakNote(s);
      $('finish-streak').hidden = false;
      streak.celebrate();
    });
    if (token !== finishToken || !st || st.rank === null) return;
    shareStanding = { rank: st.rank, total: st.total };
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
    void offerSave(token, finishKind !== 'slower');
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
    if (coach) {
      online.logStep('bunny_done');
      return finishBunny();
    }
    if (!state.voided) online.logStep('race_finish');
    const time = raceTime(state);
    const prevBest = best;
    hud.finishNote.textContent = '';
    $('finish-rewards').innerHTML = '';
    $('finish-streak').hidden = true;
    shareStanding = null;
    hud.finishTime.textContent = fmt(time);
    hud.finishTime.classList.toggle('struck', state.voided);
    let badges = '';
    let compareTo: Best | null = prevBest; // the splits card compares with your best before this run
    const missedGate = state.nextGate + 1;

    if (state.voided) {
      // Missed a gate and didn't go back: the run doesn't count.
      finishKind = 'void';
      badges = badge('red', `VOID · MISSED GATE ${missedGate}`);
      sound.finish(false);
      compareTo = prevBest;
      if (leaderboard.ranked()) {
        void wouldBe(time).then((est) => {
          if (token !== finishToken) return;
          const would = est ? `Would have been #${est.rank}.` : 'Every gate counts.';
          hud.finishNote.textContent = `${would} ${prevBest ? `Your ${fmt(prevBest.time)} still stands.` : 'Go back with ⌫ after a miss.'}`;
        });
      } else hud.finishNote.textContent = prevBest ? `Your ${fmt(prevBest.time)} still stands.` : 'Every gate counts: go back with ⌫ after a miss.';
    } else if (startAt > 0 || clock.slow) {
      finishKind = 'practice';
      badges = badge('glass', startAt > 0 ? 'PRACTICE START · NOT SAVED' : 'CLOCK RAN SLOW · NOT SAVED');
      hud.finishNote.textContent = startAt > 0 ? '' : "Your game ran slower than real time, so this run doesn't count.";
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
      best = { time, splits: state.splits.slice(), inputs: ok ? encodeRLE(inputs) : undefined, loadout: customizer.loadout(), device: input.device() ?? undefined };
      saveBest(track, best);
      useBestInputs(best.inputs, time);
      void findRival(); // you may have passed them: who's next?
      finishKind = prevBest ? 'best' : 'first';
      if (!prevBest) {
        badges = '';
        hud.finishNote.textContent = "Now it's your ghost to beat.";
      } else badges = badge('green', time < prevBest.time ? `NEW BEST ${signed(time - prevBest.time)}` : 'PERSONAL BEST');
      sound.finish(true);
      if (finishKind === 'first' || time < prevBest!.time) life?.celebrate();
    } else {
      finishKind = 'slower';
      badges = (time === prevBest.time ? badge('glass', 'TIES YOUR BEST') : badge('red', `${signed(time - prevBest.time)} VS BEST`)) + badge('glass', `BEST ${fmt(prevBest.time)}`, 'best-badge');
      sound.finish(false);
    }
    // Medals: this run's time against the day's medal times; a better medal than before gets a badge.
    const counts = finishKind !== 'void' && finishKind !== 'practice';
    const medal = counts ? medalFor(time, medals) : null;
    let newMedal: Medal | null = null;
    if ((finishKind === 'first' || finishKind === 'best') && medal && medalRank(medal) > medalRank(medalFor(prevBest?.time, medals))) {
      newMedal = medal;
      badges = badge(`medal-badge ${medal}`, `${MEDAL_NAME[medal].toUpperCase()} MEDAL`) + badges;
    }
    $('finish-medals').innerHTML = medalRow(medals, counts ? time : null) + nextMedalNote(medals, best?.time);
    if (newMedal) {
      const k = newMedal;
      const under = medals[k] - time;
      reveal.play(k, `${MEDAL_NAME[k].toUpperCase()} MEDAL`, `${fmt(time)} · ${under < 0.0005 ? 'right on' : `${fmt(under)} s under`} ${MEDAL_NAME[k].toLowerCase()}`,
        () => document.querySelector<HTMLElement>(`#finish-medals .medal.${k} i`));
    }
    // A past mountain pays half coins for a first finish and medals (the server sends them as usual).
    // Practice (a day that isn't ranked) pays nothing: say so.
    if (counts && !leaderboard.live() && !leaderboard.ranked()) {
      const text = "Practice: coins only on today's mountain";
      $('finish-rewards').innerHTML = `<span class="reward off"><i class="coin" aria-hidden="true"></i><span>${text}</span></span>`;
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
    const marked = track.shortcuts.filter((sc) => !sc.secret).length;
    const shortcuts = track.shortcuts.filter((sc, i) => !sc.secret && state.shortcutsTaken & (1 << i)).length;
    const secret = track.shortcuts.some((sc, i) => sc.secret && state.shortcutsTaken & (1 << i));
    const passed = state.gateResults.filter((r) => r === GATE_PASSED).length;
    const foot: string[] = [];
    if (state.respawns > 0 || state.crashes > 0) {
      if (state.respawns > 0) foot.push(`Back to gate <b>${state.respawns}</b>`);
      if (state.crashes > 0) foot.push(`Crashes <b>${state.crashes}</b>`);
    } else {
      foot.push(`Gates <b>${passed}/${totalGates}</b>`);
      if (marked) foot.push(`Shortcuts <b>${shortcuts}/${marked}</b>`);
      if (secret) foot.push('<b>Secret found</b>');
    }
    hud.finishFoot.innerHTML = foot.map((f) => `<span>${f}</span>`).join('') + '<span id="finish-top"></span>';

    // The run you just did, for Watch replay / See where you missed.
    const tag = finishKind === 'void' ? 'void' : finishKind === 'first' ? 'first run' : finishKind === 'best' ? 'new best' : finishKind === 'slower' && prevBest ? `${signed(time - prevBest.time)} vs best` : '';
    lastRun = { inputs: recorder.inputs.slice(), time, tag: '', name: LAST };
    void leaderboard.name().then((n) => {
      if (lastRun) lastRun.name = n || 'You';
      if (lastRun) lastRun.tag = [n || 'You', fmt(time), tag].filter(Boolean).join(' · ');
    });
    lastRun.tag = ['You', fmt(time), tag].filter(Boolean).join(' · ');
    hud.finishWatchLabel.textContent = finishKind === 'void' ? 'See where you missed' : 'Watch replay';
    hud.finishWatch.hidden = hud.finishWatchSep.hidden = false;

    // First counted run without a name: the name card (10d) instead of the splits.
    showNameCard(false);
    if (finishKind === 'first' || finishKind === 'best' || finishKind === 'slower') {
      void leaderboard.name().then((n) => {
        if (token !== finishToken) return;
        const ask = n === '' && leaderboard.ranked();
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
  // For poking at the game from the console; never on the live site (it would make cheating trivial).
  if (import.meta.env.DEV) (window as unknown as { skidle: unknown }).skidle = { state, recorder, track, world, input, ghost, rival, watchRun, cam, scene, renderer, matchSkiers, match: live, life, skierView, ...dev };
}

main().catch((err: unknown) => {
  console.error(err);
  loadFailed(err instanceof NoGraphics
    ? "Your browser couldn't start 3D graphics. Turn on graphics acceleration or try another browser."
    : "The mountain didn't load. Check your connection and try again.");
});
