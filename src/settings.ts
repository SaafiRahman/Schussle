// Settings button (gear, top right) and its panel: volume slider, mute, ghost on/off.
import type { Sound } from './audio.ts';

export interface SettingsOptions {
  ghost: boolean; // ghost shown at start
  onGhost: (on: boolean) => void;
}

export function setupSettings(sound: Sound, opts: SettingsOptions): void {
  const button = document.getElementById('settings-button')!;
  const panel = document.getElementById('settings') as HTMLDivElement;
  const slider = document.getElementById('volume') as HTMLInputElement;
  const value = document.getElementById('volume-value')!;
  const mute = document.getElementById('mute') as HTMLButtonElement;

  const refresh = () => {
    const pct = Math.round(sound.volume * 100);
    slider.value = String(pct);
    slider.style.setProperty('--fill', `${pct}%`);
    value.textContent = sound.muted ? 'Muted' : `${pct}%`;
    mute.textContent = sound.muted ? 'Unmute' : 'Mute';
    panel.classList.toggle('muted', sound.muted);
  };
  sound.onChange = refresh;
  refresh();

  const setOpen = (open: boolean) => {
    panel.hidden = !open;
    button.classList.toggle('open', open);
    button.blur(); // keep Space/arrow keys for skiing
  };
  button.addEventListener('click', () => setOpen(panel.hidden !== false));
  document.getElementById('settings-close')!.addEventListener('click', () => setOpen(false));
  // Clicking anywhere outside the panel closes it.
  window.addEventListener('pointerdown', (e) => {
    const el = e.target instanceof Element ? e.target : null;
    if (!panel.hidden && !el?.closest('#settings, #settings-button')) setOpen(false);
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') setOpen(false);
  });

  slider.addEventListener('input', () => {
    if (sound.muted) sound.setMuted(false); // moving the slider means "I want sound"
    sound.setVolume(Number(slider.value) / 100);
  });
  slider.addEventListener('change', () => {
    sound.preview();
    slider.blur();
  });
  const ghostToggle = document.getElementById('ghost-toggle') as HTMLInputElement;
  ghostToggle.checked = opts.ghost;
  ghostToggle.addEventListener('change', () => {
    opts.onGhost(ghostToggle.checked);
    ghostToggle.blur();
  });
  mute.addEventListener('click', () => {
    sound.toggleMute();
    mute.blur();
  });
}
