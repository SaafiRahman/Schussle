// Sound with Web Audio, made in code except the jump boost and the crash (sound files, see public/sounds/CREDITS.txt): wind and ski hiss that follow speed and
// carving, plus one-shots for landings, crashes, gates, countdown and finish. Starts on the
// first key press or touch (browsers block audio before that). M toggles mute; the volume
// slider lives in the settings panel (src/settings.ts).
import { AUDIO, CRASH_LOOK } from './config.ts';

const FILES = ['boost-thud-slow', 'boost-thud-fast', 'boost-rocket', 'crash-hit', 'crash-flop'] as const;
type SoundFile = (typeof FILES)[number];

/** Yesterday's podium (public/sounds/podium): fetched only when the ceremony is going to play. */
const PODIUM_FILES = ['claps', 'cheer-third', 'cheer-second', 'roar', 'drumroll', 'slide', 'slide-gold', 'land', 'land-win', 'fanfare', 'cannons', 'fireworks'] as const;
export type PodiumSound = (typeof PODIUM_FILES)[number];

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
  private readonly samples = new Map<SoundFile, AudioBuffer>();
  private trail: string | null = null; // the special trail being worn, if it has sounds (AUDIO.trail.kinds)
  private trailBus!: GainNode;
  private readonly trailFiles = new Map<string, AudioBuffer | null>(); // null: still loading, or failed
  private trailLoop: { kind: string; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private trailNext: number[] = []; // per group of single sounds: how far to the next one (1 = due)
  private trailOff = 0; // seconds since the trail was last on the snow
  private trailTry = 0; // until when (audio clock) it's being tried on
  private readonly podiumRaw = new Map<PodiumSound, ArrayBuffer>(); // fetched, waiting for the sound to be allowed
  private readonly podiumFiles = new Map<PodiumSound, AudioBuffer>();
  private podiumBus: GainNode | null = null; // while the ceremony is on
  private podiumBed: GainNode | null = null; // the crowd's clapping
  private podiumCheers: GainNode | null = null; // the cheers for 3rd and 2nd: they hush for the drum roll too
  private flop: AudioBufferSourceNode | null = null; // the second half of a crash, still to come
  muted = false;
  volume: number = AUDIO.defaultVolume; // effects volume setting, 0 … 1 (beeps, gates, crashes)
  ambience: number = AUDIO.defaultVolume; // ambience volume setting, 0 … 1 (wind, ski hiss)
  boostVolume = 1; // jump boost sound setting, 0 … 1, on top of the effects volume (1 = as tuned)
  onChange: (() => void) | null = null; // called when mute or volume changes (settings panel refresh)

  constructor() {
    try {
      this.muted = localStorage.getItem('skidle.muted') === '1';
      const v = parseFloat(localStorage.getItem('skidle.volume') ?? '');
      if (v >= 0 && v <= 1) this.volume = this.ambience = v;
      const a = parseFloat(localStorage.getItem('skidle.ambience') ?? '');
      if (a >= 0 && a <= 1) this.ambience = a;
      const b = parseFloat(localStorage.getItem('skidle.boostVolume') ?? '');
      if (b >= 0 && b <= 1) this.boostVolume = b;
    } catch {
      /* storage blocked: default to sound on */
    }
    const unlock = () => this.unlock();
    window.addEventListener('keydown', unlock);
    window.addEventListener('touchstart', unlock);
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.repeat && !document.body.classList.contains('binding') && !(e.target as HTMLElement | null)?.closest?.('input, textarea, select, #account')) this.toggleMute();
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

  /** Jump boost volume 0 … 1, on top of the effects volume. */
  setBoostVolume(v: number): void {
    this.boostVolume = Math.min(1, Math.max(0, v));
    this.save('skidle.boostVolume', String(this.boostVolume));
    this.onChange?.();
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
    this.trailBus = ctx.createGain();
    this.trailBus.gain.value = AUDIO.trail.level;
    this.trailBus.connect(this.effectsBus);
    void this.loadSamples(ctx);
    this.loadTrail();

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

  /** The trail you wear: the special ones (fire, lightning, crystal …) have their own sounds. */
  setTrail(kind: string | null): void {
    const k = kind && kind in AUDIO.trail.kinds ? kind : null;
    if (k === this.trail) return;
    this.trail = k;
    this.trailNext = [];
    this.loadTrail();
  }

  /** Let the player hear the trail they just picked. */
  tryTrail(): void {
    if (this.ctx && this.trail) this.trailTry = this.ctx.currentTime + AUDIO.trail.preview;
  }

  /** Load the worn trail's files (only those, and only once). */
  private loadTrail(): void {
    const ctx = this.ctx;
    const K = this.trail ? AUDIO.trail.kinds[this.trail] : null;
    if (!ctx || !K) return;
    const names = [...(K.loop ? [K.loop] : []), ...K.hits.flatMap((h) => h.files), ...K.land].map(([n]) => n);
    for (const n of names) {
      if (this.trailFiles.has(n)) continue;
      this.trailFiles.set(n, null);
      void fetch(`${import.meta.env.BASE_URL}sounds/trail/${n}.wav`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => ctx.decodeAudioData(b))
        .then((b) => this.trailFiles.set(n, b))
        .catch(() => this.trailFiles.delete(n)); // offline: silent, tried again next time it's put on
    }
  }

  private trailShot(name: string, vol: number, rate = 1): void {
    const buffer = this.trailFiles.get(name);
    if (!this.ctx || !buffer) return;
    const src = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    g.gain.value = vol;
    src.connect(g).connect(this.trailBus);
    src.start();
  }

  /** Every frame. laying: the trail is being drawn (on the snow, not in the air or on ice). */
  updateTrail(dt: number, laying: boolean, speed: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const T = AUDIO.trail;
    const K = this.trail ? T.kinds[this.trail] : null;
    const trying = ctx.currentTime < this.trailTry;
    const on = K !== null && (laying || trying);
    const v = trying && !laying ? 0.7 : Math.min(1, speed / T.full);
    const loud = on ? Math.min(1, v * 8) * (T.quiet + (1 - T.quiet) * v) : 0; // nothing while standing still
    // The steady sound: a loop that swells with speed and rises a little in pitch.
    if (this.trailLoop && this.trailLoop.kind !== this.trail) {
      const old = this.trailLoop;
      old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      old.src.stop(ctx.currentTime + 0.3);
      this.trailLoop = null;
    }
    const loop = K?.loop ? this.trailFiles.get(K.loop[0]) : null;
    if (!this.trailLoop && loop && on) {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = loop;
      src.loop = true;
      gain.gain.value = 0;
      src.connect(gain).connect(this.trailBus);
      src.start();
      this.trailLoop = { kind: this.trail!, src, gain };
    }
    if (this.trailLoop && K?.loop) {
      this.trailLoop.gain.gain.setTargetAtTime(K.loop[1] * loud, ctx.currentTime, on ? T.fadeIn : T.fadeOut);
      this.trailLoop.src.playbackRate.setTargetAtTime(0.92 + 0.16 * v, ctx.currentTime, 0.2);
    }
    if (!K || dt <= 0) return;
    if (!on) {
      this.trailOff += dt;
      return;
    }
    const any = <X>(list: X[]): X => list[Math.floor(Math.random() * list.length)];
    if (laying && K.land.length && this.trailOff > T.landAfter && speed > 5) {
      const [file, vol] = any(K.land);
      this.trailShot(file, vol * (0.5 + 0.5 * v));
    }
    this.trailOff = 0;
    // Single sounds (snaps, taps) at uneven moments, more of them the faster you go.
    if (loud === 0) return;
    K.hits.forEach((h, i) => {
      this.trailNext[i] = (this.trailNext[i] ?? Math.random()) + dt * (h.every[0] + (h.every[1] - h.every[0]) * v);
      if (this.trailNext[i] < 1) return;
      this.trailNext[i] = Math.random() * 0.8 - 0.4;
      const [file, vol] = any(h.files);
      this.trailShot(file, vol * loud * (0.6 + 0.4 * Math.random()), 1 + (Math.random() * 2 - 1) * h.pitch);
    });
  }

  /** Landing thump; impact in m/s. */
  land(impact: number): void {
    const k = Math.min(1, impact / AUDIO.landFull);
    if (k < 0.08) return;
    this.thump(AUDIO.land * k, 160 + 120 * k, 0.18);
  }

  /** Landing a jump boost: a thud (a bigger one at speed) with a rocket roaring off behind it. It
   * replaces the normal landing thump. strength 0 … 1: a bigger boost is a little louder. The
   * slower you land, the sooner it trails off. */
  boost(strength: number, speed: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const L = AUDIO.boost;
    // Never louder than full scale, however high the effects slider is.
    if (this.boostVolume <= 0) return void this.land(AUDIO.landFull); // boost sound off: an ordinary landing
    const vol = Math.min(L.level * this.boostVolume * (0.8 + 0.2 * strength), 1 / Math.max(0.01, this.volume * AUDIO.master));
    const fast = Math.min(1, Math.max(0, (speed - L.slow) / (L.fast - L.slow)));
    const dur = L.lengthSlow + (L.lengthFast - L.lengthSlow) * fast;
    if (!this.sample(speed >= L.fastFrom ? 'boost-thud-fast' : 'boost-thud-slow', vol * L.thud, dur)) this.land(AUDIO.landFull); // not loaded yet
    this.sample('boost-rocket', vol * L.rocket, dur);
    // Wind and ski hiss make room for the hit, then come back.
    const t = ctx.currentTime;
    this.ambienceBus.gain.setTargetAtTime(this.ambience * L.duck, t, 0.01);
    this.ambienceBus.gain.setTargetAtTime(this.ambience, t + 0.25, 0.25);
  }

  /** Play a sound file, `delay` seconds from now, faded out to nothing after `dur` (if given); null
   * if it hasn't loaded. */
  private sample(name: SoundFile, vol: number, dur?: number, delay = 0): AudioBufferSourceNode | null {
    const buffer = this.samples.get(name);
    if (!this.ctx || !buffer) return null;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime + delay;
    g.gain.setValueAtTime(vol, t);
    if (dur) {
      g.gain.setValueAtTime(vol, t + dur * 0.3);
      g.gain.exponentialRampToValueAtTime(vol * 0.12, t + dur * 0.8);
      g.gain.linearRampToValueAtTime(0, t + dur);
    }
    src.connect(g).connect(this.effectsBus);
    src.start(t);
    if (dur) src.stop(t + dur + 0.02);
    return src;
  }

  private async loadSamples(ctx: AudioContext): Promise<void> {
    await Promise.all(FILES.map(async (name) => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}sounds/${name}.wav`);
        if (res.ok) this.samples.set(name, await ctx.decodeAudioData(await res.arrayBuffer()));
      } catch {
        /* offline: the plain thump plays instead */
      }
    }));
  }

  /** Crash: running into the tree, then flopping onto the snow as the skier does. */
  crash(): void {
    if (!this.sample('crash-hit', AUDIO.crash)) return this.thump(AUDIO.crash, 220, 0.35); // not loaded yet
    this.flop = this.sample('crash-flop', AUDIO.crash, undefined, CRASH_LOOK.fallTime - 0.02);
  }

  /** Back to the start before you hit the snow: no flop. */
  cancelCrash(): void {
    this.flop?.stop();
    this.flop = null;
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

  /** A coin landing in the counter: a bright two-note ping, a semitone higher each time (i). */
  coin(i: number): void {
    const k = 2 ** (Math.min(i, 14) / 12);
    this.tone(1318 * k, 0.06, AUDIO.beep * 0.32, 'square');
    this.tone(1976 * k, 0.22, AUDIO.beep * 0.32, 'square', undefined, 0.055);
  }

  /** A purchase: a register-style ka-ching (thump, then a bright rising pair). */
  purchase(): void {
    this.thump(AUDIO.beep * 0.9, 1400, 0.08);
    [1047, 1319, 1568, 2093].forEach((f, i) => this.tone(f, i === 3 ? 0.45 : 0.12, AUDIO.beep * 0.4, 'square', undefined, 0.06 + i * 0.07));
  }

  /** The case reel passing a tile: a short wooden click. */
  reelTick(): void {
    this.tone(1800, 0.025, AUDIO.beep * 0.22, 'square');
    this.thump(AUDIO.beep * 0.25, 2400, 0.02);
  }

  /** Glass cracking (i = 0, 1, 2…: louder and sharper each time). */
  crack(i: number): void {
    const k = 1 + i * 0.35;
    this.thump(AUDIO.beep * 1.1 * k, 2600, 0.07);
    this.tone(3600 - i * 350, 0.07, AUDIO.beep * 0.2 * k, 'square', 900);
    this.tone(5400, 0.14, AUDIO.beep * 0.1, 'sine', undefined, 0.02);
  }

  /** Glass bursting: a crash, then a shower of tinkles. */
  shatter(): void {
    this.thump(AUDIO.beep * 2.2, 1500, 0.35);
    this.thump(AUDIO.beep * 1.2, 5200, 0.16);
    for (let i = 0; i < 12; i++) this.tone(2600 + Math.random() * 3600, 0.09, AUDIO.beep * 0.11, 'sine', undefined, 0.03 + Math.random() * 0.55);
  }

  /** A reward chip popping in. */
  rewardPop(i: number): void {
    this.tone(660 * 2 ** (Math.min(i, 6) * 2 / 12), 0.12, AUDIO.beep * 0.45, 'triangle', undefined);
  }

  /** The streak going up: a whoosh and a rising trio, higher the longer it is. */
  streak(days: number): void {
    const k = 2 ** (Math.min(days, 14) / 24);
    this.thump(AUDIO.beep * 1.3, 700, 0.3);
    [523, 784, 1046].forEach((f, i) => this.tone(f * k, i === 2 ? 0.45 : 0.13, AUDIO.beep * 0.8, 'triangle', undefined, i * 0.08));
  }

  /** Medal reveal impact: a metal clang, then a rising chime (grander for better medals). */
  medal(kind: 'gold' | 'silver' | 'bronze'): void {
    this.thump(AUDIO.beep * 1.6, 900, 0.25);
    this.tone(2093, 0.5, AUDIO.beep * 0.5, 'triangle');
    this.tone(3136, 0.35, AUDIO.beep * 0.25, 'sine');
    const notes = kind === 'gold' ? [784, 988, 1175, 1568, 1976] : kind === 'silver' ? [659, 831, 988, 1318] : [523, 659, 784, 1046];
    notes.forEach((f, i) => this.tone(f, i === notes.length - 1 ? 0.7 : 0.2, AUDIO.beep, 'triangle', undefined, 0.12 + i * 0.09));
  }

  /** Try to get going without a click (browsers allow it on sites you use a lot). */
  wake(): void {
    this.unlock();
  }

  /** Sounds can really be heard right now. */
  get awake(): boolean {
    return this.ctx?.state === 'running';
  }

  /** Fetch the ceremony's sounds. */
  async loadPodium(): Promise<void> {
    await Promise.all(PODIUM_FILES.map(async (name) => {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}sounds/podium/${name}.mp3`);
        if (res.ok) this.podiumRaw.set(name, await res.arrayBuffer());
      } catch {
        /* offline: without this one */
      }
    }));
    this.decodePodium();
  }
  private decodePodium(): void {
    const ctx = this.ctx;
    if (!ctx) return; // (once the player has clicked: podiumCrowd)
    for (const [name, raw] of this.podiumRaw) void ctx.decodeAudioData(raw).then((b) => this.podiumFiles.set(name, b)).catch(() => {});
    this.podiumRaw.clear();
  }

  /** One of the ceremony's sounds. from: seconds into it (the player clicked late). pan: −1 left … 1 right, sliding from the first to the second. */
  podium(name: PodiumSound, { from = 0, delay = 0, pan }: { from?: number; delay?: number; pan?: [number, number] } = {}): void {
    const ctx = this.ctx, buffer = this.podiumFiles.get(name);
    if (!ctx || !this.podiumBus || !buffer || from >= buffer.duration) return;
    const src = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime + delay;
    src.buffer = buffer;
    g.gain.value = AUDIO.podium[name];
    let end: AudioNode = src.connect(g);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(pan[0], t);
      p.pan.linearRampToValueAtTime(pan[1], t + buffer.duration * 0.7);
      end = end.connect(p);
    }
    end.connect(name.startsWith('cheer') && this.podiumCheers ? this.podiumCheers : this.podiumBus);
    src.start(t, from);
  }

  /** The crowd clapping under the ceremony, at this level (0 … 1). Call every frame; it starts when the sound may. */
  podiumCrowd(level: number, cheers = level): void {
    const ctx = this.ctx;
    if (!ctx || !this.awake) return;
    if (this.podiumRaw.size) this.decodePodium();
    if (!this.podiumBus) {
      this.podiumBus = ctx.createGain();
      const limit = ctx.createDynamicsCompressor(); // roar, boom, brass and cannons land together: keeps them from clipping
      limit.threshold.value = -8;
      limit.ratio.value = 6;
      limit.attack.value = 0.004;
      limit.release.value = 0.25;
      this.podiumBus.connect(limit).connect(this.effectsBus);
      this.podiumCheers = ctx.createGain();
      this.podiumCheers.connect(this.podiumBus);
    }
    const claps = this.podiumFiles.get('claps');
    if (!this.podiumBed && claps) {
      const src = ctx.createBufferSource();
      src.buffer = claps;
      src.loop = true;
      this.podiumBed = ctx.createGain();
      this.podiumBed.gain.value = 0;
      src.connect(this.podiumBed).connect(this.podiumBus);
      src.start();
    }
    this.podiumBed?.gain.setTargetAtTime(AUDIO.podium.claps * level, ctx.currentTime, 0.2);
    this.podiumCheers?.gain.setTargetAtTime(cheers, ctx.currentTime, 0.2);
  }

  /** One of the five starting lights comes on. */
  podiumLight(): void {
    this.tone(294, 0.26, AUDIO.podium.light, 'triangle');
    this.tone(588, 0.2, AUDIO.podium.light * 0.35, 'sine');
  }

  /** The ceremony is over: everything fades away. */
  podiumEnd(): void {
    const bus = this.podiumBus, ctx = this.ctx;
    this.podiumBus = this.podiumBed = this.podiumCheers = null;
    if (!bus || !ctx) return;
    bus.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    setTimeout(() => bus.disconnect(), 900);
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
