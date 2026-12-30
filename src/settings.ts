// Settings screen controls (10j / 11k): music, ambience and effects volume, mute, ghost on/off,
// speedometer style. Opening and closing the screen is main.ts's job.
import type { Sound } from './audio.ts';
import { AUDIO, MUSIC, TOUCH } from './config.ts';
import { CAMERA_DEFAULTS, type CameraPrefs } from './render/chaseCamera.ts';
import type { QualityMode } from './render/quality.ts';
import type { SpeedoMode } from './speedometer.ts';

/** How much of the racing display shows (luiejan's idea, 2026-12-27). Hidden: only the timer. */
export type HudSize = 'full' | 'small' | 'hidden';
/** Jump boost, missed gate, split and shortcut messages. */
export type HudPops = 'full' | 'small' | 'off';

export interface SettingsOptions {
  ghost: boolean; // ghost shown at start
  rival: boolean; // the next skier's ghost shown at start
  onRival: (on: boolean) => void;
  onGhost: (on: boolean) => void;
  attempts: boolean; // everyone's attempts and time on the leaderboard
  onAttempts: (on: boolean) => void;
  podium: boolean; // yesterday's podium when the game opens
  onPodium: (on: boolean) => void;
  speedo: SpeedoMode;
  onSpeedo: (mode: SpeedoMode) => void;
  minimal: boolean; // minimal mode: small display, no jump boost message, only names over other skiers
  onMinimal: (on: boolean) => void;
  chat: boolean; // the chat in live matches (computers)
  onChat: (on: boolean) => void;
  hudSize: HudSize;
  onHudSize: (v: HudSize) => void;
  hudPops: HudPops;
  onHudPops: (v: HudPops) => void;
  graphics: QualityMode;
  onGraphics: (mode: QualityMode) => void;
  camera: CameraPrefs;
  onCamera: (p: CameraPrefs) => void;
  /** A camera slider is being dragged: show the view live (null = done). */
  onCameraPreview: (which: keyof CameraPrefs | 'pads' | null) => void;
  padSize: number; // touch buttons, 0 … 100 (50 = as tuned)
  onPadSize: (v: number) => void;
}

export interface SettingsUI {
  /** Back to the defaults (sound 50%, unmuted, ghosts, attempts and podium on, compact speedometer, minimal mode off, full display and pop-ups, automatic graphics, camera and touch buttons as tuned). */
  reset(): void;
}

export function setupSettings(sound: Sound, opts: SettingsOptions): SettingsUI {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const section = $('settings');
  const ambience = $<HTMLInputElement>('vol-ambience');
  const effects = $<HTMLInputElement>('vol-effects');
  const music = $<HTMLInputElement>('vol-music');
  const boost = $<HTMLInputElement>('vol-boost');
  const mute = $<HTMLInputElement>('mute-toggle');
  const ghost = $<HTMLInputElement>('ghost-toggle');
  const rival = $<HTMLInputElement>('rival-toggle');
  const attempts = $<HTMLInputElement>('attempts-toggle');
  const podium = $<HTMLInputElement>('podium-toggle');
  const chat = $<HTMLInputElement>('chat-toggle');
  const seg = $('speedo-mode');

  const showSlider = (el: HTMLInputElement, v: number) => {
    const pct = Math.round(v * 100);
    el.value = String(pct);
    el.style.setProperty('--fill', `${pct}%`);
    $(`${el.id}-v`).textContent = String(pct);
  };
  const refresh = () => {
    showSlider(ambience, sound.ambience);
    showSlider(effects, sound.volume);
    showSlider(music, sound.music.volume);
    showSlider(boost, sound.boostVolume);
    mute.checked = sound.muted;
    section.classList.toggle('muted', sound.muted);
  };
  sound.onChange = refresh;
  refresh();

  ambience.addEventListener('input', () => {
    if (sound.muted) sound.setMuted(false); // moving a slider means "I want sound"
    sound.setAmbience(Number(ambience.value) / 100);
  });
  effects.addEventListener('input', () => {
    if (sound.muted) sound.setMuted(false);
    sound.setVolume(Number(effects.value) / 100);
  });
  effects.addEventListener('change', () => sound.preview());
  music.addEventListener('input', () => {
    if (sound.muted) sound.setMuted(false);
    sound.setMusic(Number(music.value) / 100);
  });
  boost.addEventListener('input', () => {
    if (sound.muted) sound.setMuted(false);
    sound.setBoostVolume(Number(boost.value) / 100);
  });
  boost.addEventListener('change', () => sound.boost(0.5, 25)); // hear it: a mid-size boost at 90 km/h
  for (const el of [music, ambience, effects, boost, mute, ghost, rival, attempts, podium, chat]) el.addEventListener('change', () => el.blur()); // keep keys for the game
  mute.addEventListener('change', () => sound.setMuted(mute.checked));

  ghost.checked = opts.ghost;
  rival.checked = opts.rival;
  attempts.checked = opts.attempts;
  chat.checked = opts.chat;
  chat.addEventListener('change', () => opts.onChat(chat.checked));
  podium.checked = opts.podium;
  podium.addEventListener('change', () => opts.onPodium(podium.checked));
  attempts.addEventListener('change', () => opts.onAttempts(attempts.checked));
  rival.addEventListener('change', () => opts.onRival(rival.checked));
  ghost.addEventListener('change', () => opts.onGhost(ghost.checked));

  const showSeg = (mode: SpeedoMode) => seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === mode));
  showSeg(opts.speedo);
  seg.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    const mode = b.dataset.v as SpeedoMode;
    showSeg(mode);
    opts.onSpeedo(mode);
    b.blur();
  });

  /** A row of buttons, one of them on. Returns how to show another. */
  const choice = <T extends string>(id: string, now: T, picked: (v: T) => void) => {
    const box = $(id), show = (v: T) => box.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    show(now);
    box.addEventListener('click', (e) => {
      const b = (e.target as Element).closest('button');
      if (!b) return;
      show(b.dataset.v as T);
      picked(b.dataset.v as T);
      b.blur();
    });
    return show;
  };
  // Minimal mode decides both of these, so they're put away while it's on (and come back as they were).
  const minimal = $<HTMLInputElement>('minimal-toggle');
  const showMinimal = (on: boolean) => {
    minimal.checked = on;
    for (const id of ['hud-size', 'hud-pops']) $(id).closest<HTMLElement>('.set-row')!.hidden = on;
  };
  showMinimal(opts.minimal);
  minimal.addEventListener('change', () => {
    showMinimal(minimal.checked);
    opts.onMinimal(minimal.checked);
    minimal.blur();
  });
  const showSize = choice('hud-size', opts.hudSize, opts.onHudSize), showPops = choice('hud-pops', opts.hudPops, opts.onHudPops);

  const gfx = $('graphics-mode');
  const showGfx = (mode: QualityMode) => gfx.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === mode));
  showGfx(opts.graphics);
  gfx.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b) return;
    const mode = b.dataset.v as QualityMode;
    showGfx(mode);
    opts.onGraphics(mode);
    b.blur();
  });

  // Camera: while a slider moves, the rest of the screen fades so you see the view you're choosing.
  let camera = { ...opts.camera };
  const camKeys = Object.keys(CAMERA_DEFAULTS) as (keyof CameraPrefs)[];
  const showCamera = () => camKeys.forEach((k) => showSlider($<HTMLInputElement>(`cam-${k}`), camera[k] / 100));
  showCamera();
  let held = false;
  let endPreview = 0;
  const finishPreview = () => {
    clearTimeout(endPreview);
    endPreview = window.setTimeout(() => {
      if (held) return;
      delete section.dataset.preview;
      opts.onCameraPreview(null);
    }, 900);
  };
  for (const k of camKeys) {
    const el = $<HTMLInputElement>(`cam-${k}`);
    el.addEventListener('pointerdown', () => (held = true));
    el.addEventListener('input', () => {
      camera = { ...camera, [k]: Number(el.value) };
      showSlider(el, camera[k] / 100);
      section.dataset.preview = k;
      opts.onCamera(camera);
      opts.onCameraPreview(k);
      finishPreview();
    });
    el.addEventListener('change', () => el.blur());
  }
  // Touch button size: the same, with the buttons themselves on show.
  const pad = $<HTMLInputElement>('pad-size');
  const setPad = (v: number) => {
    const { padSize, padMin, padMax } = TOUCH;
    const px = v < 50 ? padMin + ((padSize - padMin) * v) / 50 : padSize + ((padMax - padSize) * (v - 50)) / 50;
    $('hud').style.setProperty('--pad', `${px}px`);
    showSlider(pad, v / 100);
  };
  setPad(opts.padSize);
  pad.addEventListener('pointerdown', () => (held = true));
  pad.addEventListener('input', () => {
    setPad(Number(pad.value));
    section.dataset.preview = 'pads';
    opts.onPadSize(Number(pad.value));
    opts.onCameraPreview('pads');
    finishPreview();
  });
  pad.addEventListener('change', () => pad.blur());
  for (const e of ['pointerup', 'pointercancel']) window.addEventListener(e, () => {
    if (!held) return;
    held = false;
    if (section.dataset.preview) finishPreview();
  });

  return {
    reset() {
      sound.setMuted(false);
      sound.setAmbience(AUDIO.defaultVolume);
      sound.setVolume(AUDIO.defaultVolume);
      sound.setBoostVolume(1);
      sound.setMusic(MUSIC.defaultVolume);
      ghost.checked = true;
      opts.onGhost(true);
      rival.checked = true;
      opts.onRival(true);
      attempts.checked = true;
      opts.onAttempts(true);
      chat.checked = true;
      opts.onChat(true);
      podium.checked = true;
      opts.onPodium(true);
      showSeg('compact');
      opts.onSpeedo('compact');
      showMinimal(false);
      opts.onMinimal(false);
      showSize('full');
      opts.onHudSize('full');
      showPops('full');
      opts.onHudPops('full');
      showGfx('auto');
      opts.onGraphics('auto');
      camera = { ...CAMERA_DEFAULTS };
      showCamera();
      opts.onCamera(camera);
      setPad(50);
      opts.onPadSize(50);
    },
  };
}
