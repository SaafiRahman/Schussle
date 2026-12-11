// Settings screen controls (10j / 11k): ambience and effects volume, mute, ghost on/off,
// speedometer style. Opening and closing the screen is main.ts's job.
import type { Sound } from './audio.ts';
import { AUDIO } from './config.ts';
import type { SpeedoMode } from './speedometer.ts';

export interface SettingsOptions {
  ghost: boolean; // ghost shown at start
  onGhost: (on: boolean) => void;
  speedo: SpeedoMode;
  onSpeedo: (mode: SpeedoMode) => void;
}

export interface SettingsUI {
  /** Back to the defaults (sound 50 %, unmuted, ghost on, compact speedometer). */
  reset(): void;
}

export function setupSettings(sound: Sound, opts: SettingsOptions): SettingsUI {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const section = $('settings');
  const ambience = $<HTMLInputElement>('vol-ambience');
  const effects = $<HTMLInputElement>('vol-effects');
  const mute = $<HTMLInputElement>('mute-toggle');
  const ghost = $<HTMLInputElement>('ghost-toggle');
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
  for (const el of [ambience, effects, mute, ghost]) el.addEventListener('change', () => el.blur()); // keep keys for the game
  mute.addEventListener('change', () => sound.setMuted(mute.checked));

  ghost.checked = opts.ghost;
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

  return {
    reset() {
      sound.setMuted(false);
      sound.setAmbience(AUDIO.defaultVolume);
      sound.setVolume(AUDIO.defaultVolume);
      ghost.checked = true;
      opts.onGhost(true);
      showSeg('compact');
      opts.onSpeedo('compact');
    },
  };
}
