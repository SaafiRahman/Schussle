// Procedural sound with Web Audio (no sound files): wind and ski hiss that follow speed and
// carving, plus one-shots for landings, crashes, gates, countdown and finish. Starts on the
// first key press or touch (browsers block audio before that). M toggles mute; the volume
// slider lives in the settings panel (src/settings.ts).
import { AUDIO } from './config.ts';

export interface SoundState {
  speed: number;
  carve: number; // 0 … 1
  steer: number; // −1 … 1
  skidding: boolean;
  grounded: boolean;
  tuck: boolean;
  running: boolean; // false at the start line / after a restart
}

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private ambienceBus!: GainNode; // wind and ski hiss
  private effectsBus!: GainNode; // beeps, gates, crashes, landings
  private noise!: AudioBuffer;
  private windGain!: GainNode;
  private weatherWind = 0; // wind you hear standing still on snowy days (it gusts)
  private windFilter!: BiquadFilterNode;
  private hissGain!: GainNode;
  private hissFilter!: BiquadFilterNode;
  muted = false;
  volume: number = AUDIO.defaultVolume; // effects volume setting, 0 … 1 (beeps, gates, crashes)
  ambience: number = AUDIO.defaultVolume; // ambience volume setting, 0 … 1 (wind, ski hiss)
  onChange: (() => void) | null = null; // called when mute or volume changes (settings panel refresh)

  constructor() {
    try {
      this.muted = localStorage.getItem('skidle.muted') === '1';
      const v = parseFloat(localStorage.getItem('skidle.volume') ?? '');
      if (v >= 0 && v <= 1) this.volume = this.ambience = v;
      const a = parseFloat(localStorage.getItem('skidle.ambience') ?? '');
      if (a >= 0 && a <= 1) this.ambience = a;
    } catch {
      /* storage blocked: default to sound on */
    }
    const unlock = () => this.unlock();
    window.addEventListener('keydown', unlock);
    window.addEventListener('touchstart', unlock);
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.repeat && !(e.target as HTMLElement | null)?.closest?.('input, textarea')) this.toggleMute();
    });
  }

  toggleMute(): void {
    this.setMuted(!this.muted);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.save('skidle.muted', muted ? '1' : '0');
    this.applyGain();
  }

  /** Effects volume 0 … 1. */
  setVolume(v: number): void {
    this.volume = Math.min(1, Math.max(0, v));
    this.save('skidle.volume', String(this.volume));
    this.applyGain();
  }

  /** Ambience volume 0 … 1 (wind and ski hiss). */
  setAmbience(v: number): void {
    this.ambience = Math.min(1, Math.max(0, v));
    this.save('skidle.ambience', String(this.ambience));
    this.applyGain();
  }

  /** A short blip so the player hears the new level while dragging the slider. */
  preview(): void {
    this.gate();
  }

  private gain(): number {
    return this.muted ? 0 : AUDIO.master;
  }

  private applyGain(): void {
    if (this.ctx) {
      const t = this.ctx.currentTime;
      this.master.gain.setTargetAtTime(this.gain(), t, 0.05);
      this.effectsBus.gain.setTargetAtTime(this.volume, t, 0.05);
      this.ambienceBus.gain.setTargetAtTime(this.ambience, t, 0.05);
    }
    this.onChange?.();
  }

  private save(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* storage blocked: setting lasts for this visit only */
    }
  }

  private unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.gain();
    this.master.connect(ctx.destination);
    this.effectsBus = ctx.createGain();
    this.effectsBus.gain.value = this.volume;
    this.effectsBus.connect(this.master);
    this.ambienceBus = ctx.createGain();
    this.ambienceBus.gain.value = this.ambience;
    this.ambienceBus.connect(this.master);

    // Two seconds of white noise, looped: the raw material for wind, hiss and thumps.
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    const loop = (filter: BiquadFilterNode, gain: GainNode) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      src.connect(filter).connect(gain).connect(this.ambienceBus);
      src.start();
    };
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.Q.value = 1.2;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    loop(this.windFilter, this.windGain);
    this.hissFilter = ctx.createBiquadFilter();
    this.hissFilter.type = 'bandpass';
    this.hissFilter.Q.value = 0.9;
    this.hissGain = ctx.createGain();
    this.hissGain.gain.value = 0;
    loop(this.hissFilter, this.hissGain);
  }

  /** Weather wind level (0 = calm), heard even standing still. */
  setWeatherWind(level: number): void {
    this.weatherWind = level;
  }

  /** Every frame: wind and ski hiss follow the skiing. */
  update(s: SoundState): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const v = s.running ? Math.min(1, s.speed / AUDIO.fullSpeed) : 0;
    // Wind: rises with speed², brighter and louder in a tuck and in the air.
    const gust = 0.75 + 0.25 * Math.sin(t * 0.7) * Math.sin(t * 1.9 + 1);
    const wind = Math.max(AUDIO.wind * v * v * (s.tuck ? 1.25 : 1) * (s.grounded ? 1 : 1.3), this.weatherWind * gust);
    this.windGain.gain.setTargetAtTime(wind, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(250 + 1100 * v + (s.grounded ? 0 : 300), t, 0.2);
    // Ski hiss: a quiet glide sound, much louder when carving, turning hard or skidding.
    const edge = Math.max(s.carve, Math.abs(s.steer) * 0.45, s.skidding ? 1 : 0);
    const hiss = s.grounded && s.running ? AUDIO.hiss * Math.min(1, v * 1.6) * (0.18 + 0.82 * edge) : 0;
    this.hissGain.gain.setTargetAtTime(hiss, t, 0.06);
    this.hissFilter.frequency.setTargetAtTime(s.skidding ? 900 + 700 * v : 1500 + 1500 * v, t, 0.1);
  }

  /** Landing thump; impact in m/s. */
  land(impact: number): void {
    const k = Math.min(1, impact / AUDIO.landFull);
    if (k < 0.08) return;
    this.thump(AUDIO.land * k, 160 + 120 * k, 0.18);
  }

  crash(): void {
    this.thump(AUDIO.crash, 220, 0.35);
    this.tone(110, 0.25, AUDIO.crash * 0.4, 'triangle', 55);
  }

  gate(): void {
    this.tone(1320, 0.09, AUDIO.gate, 'sine');
  }

  missed(): void {
    this.tone(180, 0.3, AUDIO.missed, 'square', 120);
  }

  /** Countdown beep: 3-2-1 low, GO high. */
  beep(go: boolean): void {
    this.tone(go ? 1046 : 523, go ? 0.35 : 0.14, AUDIO.beep, 'triangle');
  }

  split(ahead: boolean): void {
    if (ahead) {
      this.tone(880, 0.1, AUDIO.gate, 'sine');
      this.tone(1320, 0.14, AUDIO.gate, 'sine', undefined, 0.08);
    } else this.tone(330, 0.18, AUDIO.gate, 'sine');
  }

  finish(best: boolean): void {
    const notes = best ? [523, 659, 784, 1046] : [523, 659, 784];
    notes.forEach((f, i) => this.tone(f, 0.22, AUDIO.beep, 'triangle', undefined, i * 0.11));
  }

  private tone(freq: number, dur: number, vol: number, type: OscillatorType, slideTo?: number, delay = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.effectsBus);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private thump(vol: number, cutoff: number, dur: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff * 4, t);
    f.frequency.exponentialRampToValueAtTime(cutoff, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.effectsBus);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }
}
