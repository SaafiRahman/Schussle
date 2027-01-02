// Sound with Web Audio, made in code except the jump boost and the crash (sound files, see public/sounds/CREDITS.txt): wind and ski hiss that follow speed and
// carving, plus one-shots for landings, crashes, gates, countdown and finish. Starts on the
// first key press or touch (browsers block audio before that). M toggles mute; the volume
// sliders live in the settings panel (src/settings.ts). The music is written in src/music.ts; the
// chimes (gates, splits, finish …) take their notes from the chord it's playing.
import { AUDIO, CRASH_LOOK } from './config.ts';
import { Music } from './music.ts';

const LIFE_SOUNDS = ['cowbell-1', 'cowbell-2', 'cowbell-3', 'deer', 'hare', 'marmot', 'pole-1', 'pole-2', 'snow', 'wings'] as const;
type LifeSound = (typeof LIFE_SOUNDS)[number];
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
  ice: boolean;
  running: boolean; // false at the start line / after a restart
}

export class Sound {
  private ctx: AudioContext | null = null; // null until the browser allows sound
  private built: AudioContext | null = null; // set up already, waiting for that
  private master!: GainNode;
  private ambienceBus!: GainNode; // wind and ski hiss
  private effectsBus!: GainNode; // beeps, gates, crashes, landings
  private noise!: AudioBuffer;
  private windGain!: GainNode;
  private gustLevel = 0;
  private weatherWind = 0; // wind you hear standing still on snowy days (it gusts)
  private windFilter!: BiquadFilterNode;
  private hissGain!: GainNode;
  private hissFilter!: BiquadFilterNode;
  private edgeGain!: GainNode; // the bite of the edges: hard carving, and scraping over ice
  private edgeFilter!: BiquadFilterNode;
  private wasEdge = 0;
  readonly music: Music;
  private readonly samples = new Map<SoundFile, AudioBuffer>();
  private trail: string | null = null; // the special trail being worn, if it has sounds (AUDIO.trail.kinds)
  private trailBus!: GainNode;
  private trailSoft!: BiquadFilterNode; // takes the harsh highs off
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

  /** day: the mountain's date (it has its own tune). */
  constructor(day: string) {
    this.music = new Music(day);
    try {
      this.muted = localStorage.getItem('skidle.muted') === '1';
      const v = parseFloat(localStorage.getItem('skidle.volume') ?? '');
      if (v >= 0 && v <= 1) this.volume = this.ambience = v;
      const a = parseFloat(localStorage.getItem('skidle.ambience') ?? '');
      if (a >= 0 && a <= 1) this.ambience = a;
      const b = parseFloat(localStorage.getItem('skidle.boostVolume') ?? '');
      if (b >= 0 && b <= 1) this.boostVolume = b;
      const m = parseFloat(localStorage.getItem('skidle.music') ?? '');
      if (m >= 0 && m <= 1) this.music.volume = m;
      else if (this.volume === 0 && this.ambience === 0) this.music.volume = 0; // they'd turned everything down before there was music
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

  /** Music volume 0 … 1. */
  setMusic(v: number): void {
    this.music.setVolume(v);
    this.save('skidle.music', String(this.music.volume));
    this.onChange?.();
  }

  /** A short blip so the player hears the new level while dragging the slider. */
  preview(): void {
    this.gate(3);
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

  /** Everything slow about the sound, before the browser allows any (a match: on the loading screen, or the game
   * hitches on the first key, at GO). The music goes on being written in the background: don't wait for it, it takes seconds. */
  prepare(): void {
    this.music.prepare();
    const ctx = this.built ?? this.build();
    // Allowed already (you clicked your way here from another page of the game): on with it.
    const allowed = () => void (ctx?.state === 'running' && !document.hidden && this.unlock());
    ctx?.addEventListener('statechange', allowed);
    allowed();
  }

  /** The first key, click or touch: sound is allowed from here. */
  private unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const ctx = this.built ?? this.build();
    if (!ctx) return;
    this.ctx = ctx;
    if (ctx.state === 'suspended') void ctx.resume();
    this.master.gain.value = this.gain(); // (may have changed since it was built)
    this.effectsBus.gain.value = this.volume;
    this.ambienceBus.gain.value = this.ambience;
    this.music.begin(ctx, this.master);
    // Another tab or app in front: everything waits (the music too).
    document.addEventListener('visibilitychange', () => void (document.hidden ? ctx.suspend() : ctx.resume()));
  }

  private build(): AudioContext | null {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    const ctx = new Ctx();
    this.built = ctx;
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
    this.trailSoft = ctx.createBiquadFilter();
    this.trailSoft.type = 'lowpass';
    this.trailBus.connect(this.effectsBus); // through trailSoft for the trails that need it (loadTrail)
    void this.loadSamples(ctx);
    this.loadLife(ctx);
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
    this.edgeFilter = ctx.createBiquadFilter();
    this.edgeFilter.type = 'bandpass';
    this.edgeFilter.Q.value = 2.2;
    this.edgeGain = ctx.createGain();
    this.edgeGain.gain.value = 0;
    loop(this.edgeFilter, this.edgeGain);
    return ctx;
  }

  /** Weather wind level (0 = calm), heard even standing still. */
  setWeatherWind(level: number): void {
    this.weatherWind = level;
  }

  /** A Sunday gust has you (0 … 1). */
  setGust(level: number): void {
    this.gustLevel = level;
  }

  /** The air crackles as lightning builds up (k: 0 … 1). */
  crackle(k: number): void {
    this.swish(AUDIO.crackle * k, 3000 + 3500 * Math.random(), 6500, 0.05, Math.random() - 0.5);
  }

  /** Struck by lightning. */
  thunder(): void {
    const v = AUDIO.thunder;
    this.swish(v * 0.5, 5200, 300, 0.16, 0);
    this.thump(v, 130, 0.5);
  }

  /** Every frame: wind and ski hiss follow the skiing. */
  update(s: SoundState): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const v = s.running ? Math.min(1, s.speed / AUDIO.fullSpeed) : 0;
    // Wind: rises with speed², brighter and louder in a tuck and in the air.
    const gust = 0.75 + 0.25 * Math.sin(t * 0.7) * Math.sin(t * 1.9 + 1);
    const wind = Math.max(AUDIO.wind * v * v * (s.tuck ? 1.25 : 1) * (s.grounded ? 1 : 1.3), this.weatherWind * gust, AUDIO.stormWind * this.gustLevel);
    this.windGain.gain.setTargetAtTime(wind, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(250 + 1100 * v + (s.grounded ? 0 : 300), t, 0.2);
    // Ski hiss: a quiet glide sound, much louder when carving, turning hard or skidding.
    const edge = Math.max(s.carve, Math.abs(s.steer) * 0.45, s.skidding ? 1 : 0);
    const hiss = s.grounded && s.running ? AUDIO.hiss * Math.min(1, v * 1.6) * (0.18 + 0.82 * edge) : 0;
    this.hissGain.gain.setTargetAtTime(hiss, t, 0.06);
    this.hissFilter.frequency.setTargetAtTime(s.skidding ? 900 + 700 * v : 1500 + 1500 * v, t, 0.1);
    // The edges biting: a low growl in snow that flutters like chatter, a thin high scrape on ice.
    const on = s.grounded && s.running && v > 0.12;
    const bite = on ? Math.max(s.carve, s.skidding ? 0.8 : 0, s.ice ? 0.35 : 0) * Math.min(1, v * 1.8) : 0;
    const chatter = 0.75 + 0.25 * Math.sin(t * (s.ice ? 71 : 43)) * Math.sin(t * 17);
    this.edgeGain.gain.setTargetAtTime((s.ice ? AUDIO.iceScrape : AUDIO.edge) * bite * chatter, t, 0.03);
    this.edgeFilter.frequency.setTargetAtTime(s.ice ? 4200 + 1600 * v + 500 * s.steer : 420 + 380 * v, t, 0.05);
    if (on && s.carve > 0.5 && this.wasEdge <= 0.5) this.swish(AUDIO.carveIn * Math.min(1, v * 1.6), 2600, 700, 0.22, -s.steer * 0.5); // digging in
    this.wasEdge = s.carve;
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
    const ctx = this.built;
    const K = this.trail ? AUDIO.trail.kinds[this.trail] : null;
    if (!ctx || !K) return;
    this.trailBus.disconnect();
    if (K.soften) {
      this.trailSoft.frequency.value = K.soften;
      this.trailBus.connect(this.trailSoft).connect(this.effectsBus);
    } else this.trailBus.connect(this.effectsBus);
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
    this.swish(AUDIO.landSnow * k, 3400, 500, 0.16 + 0.2 * k); // the snow giving way
    if (k > 0.45) this.tone(70, 0.22, AUDIO.land * 0.55 * k, 'sine', 38);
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
    this.music.duck(0.45, 0.2);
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
    this.music.duck(0.6, 0.5);
    if (!this.sample('crash-hit', AUDIO.crash)) return this.thump(AUDIO.crash, 220, 0.35); // not loaded yet
    this.flop = this.sample('crash-flop', AUDIO.crash, undefined, CRASH_LOOK.fallTime - 0.02);
  }

  /** Back to the start before you hit the snow: no flop. */
  cancelCrash(): void {
    this.flop?.stop();
    this.flop = null;
  }

  /** Through a gate. run: how many clean ones in a row, this one included: each rings a step higher up
   * the chord the music is on. last: the finish is next. */
  gate(run = 1, last = false): void {
    const i = 3 + Math.min(run - 1, 5);
    this.bell(this.music.chordNote(i), AUDIO.gate, 0.5);
    this.bell(this.music.chordNote(i + 2), AUDIO.gate * 0.5, 0.4, 0.045);
    if (last) this.bell(this.music.chordNote(i + 3), AUDIO.gate * 0.8, 0.7, 0.1);
  }

  /** A split-second past a tree. side: −1 left … 1 right. */
  closeCall(side: number, k: number): void {
    this.swish(AUDIO.closeCall * k, 900, 260, 0.26, side * 0.8);
  }

  // --- Small life on the mountain (render/life.ts). k: 0 … 1, pan: −1 left … 1 right.
  /** Snow sliding off a tree. */
  snowFall(k: number): void {
    this.lifeSound('snow', AUDIO.life.snow * k);
  }
  /** A marker pole you clipped. */
  poleHit(k: number): void {
    this.lifeSound(Math.random() < 0.5 ? 'pole-1' : 'pole-2', AUDIO.life.pole * k);
  }
  /** One shake of a cowbell. */
  cowbell(k: number, pan: number): void {
    this.lifeSound((['cowbell-1', 'cowbell-2', 'cowbell-3'] as const)[Math.floor(Math.random() * 3)], AUDIO.life.bell * k, pan);
  }
  /** A marmot's warning. */
  whistle(k: number, pan: number): void {
    this.lifeSound('marmot', AUDIO.life.whistle * k, pan);
  }
  /** A deer or hare you nearly ran over. */
  startled(kind: 'deer' | 'hare', k: number, pan: number): void {
    this.lifeSound(kind, AUDIO.life[kind] * k, pan);
  }
  /** Birds taking off. */
  flutter(k: number, pan: number): void {
    this.lifeSound('wings', AUDIO.life.flutter * k, pan);
  }
  private readonly lifeFiles = new Map<LifeSound, AudioBuffer>();
  /** The mountain's small sounds: real recordings (public/sounds/life/credits.txt), fetched once the sound is on. */
  private loadLife(ctx: AudioContext): void {
    for (const n of LIFE_SOUNDS) {
      void fetch(`${import.meta.env.BASE_URL}sounds/life/${n}.wav`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
        .then((b) => ctx.decodeAudioData(b))
        .then((b) => this.lifeFiles.set(n, b))
        .catch(() => {}); // not loaded: silence
    }
  }
  private lifeSound(name: LifeSound, vol: number, pan = 0): void {
    const ctx = this.ctx, buffer = this.lifeFiles.get(name);
    if (!ctx || !buffer || vol <= 0) return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = 0.93 + Math.random() * 0.14; // never twice the same
    g.gain.value = vol;
    let end: AudioNode = src.connect(g);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      end = end.connect(p);
    }
    end.connect(this.effectsBus);
    src.start();
  }
  /** The crowd at the finish. */
  cheer(): void {
    this.fans('cheer-third', AUDIO.life.cheer);
  }
  /** … and for a new best. */
  roar(): void {
    this.fans('roar', AUDIO.life.roar);
  }
  confetti(): void {
    this.fans('cannons', AUDIO.life.confetti);
  }
  private readonly fanFiles = new Map<string, Promise<AudioBuffer | null>>();
  /** The podium's crowd, fetched the first time you're near a finish. */
  private fanFile(name: PodiumSound): Promise<AudioBuffer | null> {
    const ctx = this.ctx;
    if (!ctx) return Promise.resolve(null);
    let file = this.fanFiles.get(name);
    if (!file) {
      file = fetch(`${import.meta.env.BASE_URL}sounds/podium/${name}.mp3`).then(async (r) => (r.ok ? await ctx.decodeAudioData(await r.arrayBuffer()) : null)).catch(() => null);
      this.fanFiles.set(name, file);
    }
    return file;
  }
  prepareFans(): void {
    void this.fanFile('cheer-third');
    void this.fanFile('roar');
    void this.fanFile('cannons');
  }
  private fans(name: PodiumSound, vol: number): void {
    const ctx = this.ctx, from = performance.now();
    void this.fanFile(name).then((buffer) => {
      if (!ctx || !buffer || performance.now() - from > 600) return; // loaded too late: the moment's gone
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buffer;
      g.gain.value = vol;
      src.connect(g).connect(this.effectsBus);
      src.start();
    });
  }

  /** Found a shortcut: a run of sparkles up the chord. */
  shortcut(): void {
    for (let i = 0; i < 6; i++) this.bell(this.music.chordNote(3 + i), AUDIO.gate * (0.55 + i * 0.07), 0.5, i * 0.06);
  }

  /** A button. */
  tap(): void {
    this.tone(620, 0.05, AUDIO.tap, 'triangle', 420);
    this.thump(AUDIO.tap * 0.5, 2200, 0.02);
  }

  missed(): void {
    this.tone(196, 0.16, AUDIO.missed, 'square', 175);
    this.tone(147, 0.34, AUDIO.missed, 'square', 98, 0.13);
    this.music.duck(0.5, 0.25);
  }

  /** Countdown beep: 3-2-1 low, GO high. */
  beep(go: boolean): void {
    this.thump(AUDIO.beep * (go ? 1.3 : 0.8), go ? 900 : 260, go ? 0.22 : 0.1);
    if (!go) {
      this.tone(this.music.chordNote(0), 0.16, AUDIO.beep, 'triangle');
      return;
    }
    for (const i of [3, 4, 5]) this.tone(this.music.chordNote(i), 0.5, AUDIO.beep * 0.55, 'triangle');
    this.swish(AUDIO.landSnow * 0.6, 1200, 5200, 0.3);
  }

  split(ahead: boolean): void {
    if (ahead) {
      this.bell(this.music.chordNote(4), AUDIO.gate * 0.9, 0.4);
      this.bell(this.music.chordNote(6), AUDIO.gate * 1.1, 0.7, 0.09);
    } else {
      this.tone(this.music.chordNote(1), 0.14, AUDIO.gate, 'triangle');
      this.tone(this.music.chordNote(0), 0.26, AUDIO.gate, 'triangle', undefined, 0.11);
    }
  }

  finish(best: boolean): void {
    const up = best ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3], N = (i: number) => this.music.chordNote(i);
    up.forEach((n, i) => {
      this.tone(N(n), 0.2, AUDIO.beep * 0.7, 'triangle', undefined, i * 0.075);
      this.bell(N(n + 3), AUDIO.beep * 0.3, 0.6, i * 0.075);
    });
    const end = up.length * 0.075;
    if (best) { // and it opens out
      for (const n of [0, 2, 3, 4, 5]) this.tone(N(n), 1.3, AUDIO.beep * 0.42, 'triangle', undefined, end);
      for (let i = 0; i < 9; i++) this.bell(N(6 + (i % 4)), AUDIO.beep * 0.16, 0.5, end + 0.1 + i * 0.075);
      this.swish(AUDIO.landSnow * 0.8, 1600, 7000, 0.7);
    } else this.tone(N(0), 0.6, AUDIO.beep * 0.5, 'triangle', undefined, end);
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
    this.tone(110, 0.55, AUDIO.globe.boom, 'sine', 34);
    this.thump(AUDIO.globe.boom * 0.8, 1400, 0.2);
    this.swish(AUDIO.globe.boom * 0.9, 7000, 900, 0.7);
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

  // ---------- Opening a snow globe (src/cases.ts). level: 0 common … 3 legendary. ----------
  /** The whole build-up: a rising rush under it, the music out of the way. */
  globeRise(seconds: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.music.duck(0.92, seconds + 1.2);
    const t = ctx.currentTime, end = t + seconds;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise;
    src.loop = true;
    f.type = 'bandpass';
    f.Q.value = 1.4;
    f.frequency.setValueAtTime(220, t);
    f.frequency.exponentialRampToValueAtTime(2600, end);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(AUDIO.globe.rise, end - 0.05);
    g.gain.linearRampToValueAtTime(0, end);
    src.connect(f).connect(g).connect(this.effectsBus);
    src.start(t);
    src.stop(end + 0.05);
    this.rise = { src, g };
  }
  private rise: { src: AudioBufferSourceNode; g: GainNode } | null = null;

  /** Skipped, or everything holds its breath: the rush stops. */
  globeQuiet(): void {
    if (!this.rise || !this.ctx) return;
    this.rise.g.gain.cancelScheduledValues(this.ctx.currentTime);
    this.rise.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    this.rise = null;
  }

  /** A crack lit up a rarity: a chord, higher and fuller each time. */
  globeStep(level: number): void {
    const at = [0, 3, 5, 7][level] ?? 0, v = AUDIO.globe.step * (0.7 + level * 0.18);
    [0, 4, 7, 12].slice(0, 2 + level).forEach((n, i) => {
      const f = 392 * 2 ** ((at + n) / 12);
      this.tone(f, 0.5 + level * 0.15, v * 0.6, 'triangle', undefined, i * 0.035);
      this.bell(f * 2, v * 0.5, 0.6 + level * 0.2, i * 0.035);
    });
    this.tone(60, 0.3, v * 1.2, 'sine', 42);
  }

  /** One heartbeat in the silence before it bursts. */
  heartbeat(k = 1): void {
    this.tone(66, 0.16, AUDIO.globe.heart * k, 'sine', 40);
    this.tone(58, 0.2, AUDIO.globe.heart * 0.7 * k, 'sine', 36, 0.17);
  }

  /** What came out: a small ta-da for a common, a fanfare with bells for a legendary. */
  globeWin(level: number): void {
    const v = AUDIO.globe.win, note = (n: number) => 392 * 2 ** (n / 12);
    const tune = [[0, 7, 12], [0, 4, 7, 12], [0, 4, 7, 12, 16, 19], [0, 0, 0, 5, 9, 12, 17, 21, 24]][level], gap = level === 3 ? 0.115 : 0.085;
    tune.forEach((n, i) => {
      this.tone(note(n), i === tune.length - 1 ? 0.9 : 0.2, v, 'triangle', undefined, 0.1 + i * gap);
      if (level > 1) this.tone(note(n - 12), 0.24, v * 0.35, 'sawtooth', undefined, 0.1 + i * gap);
    });
    const end = 0.1 + tune.length * gap;
    if (level < 2) return;
    for (const n of level === 3 ? [5, 9, 12, 17] : [0, 4, 7, 12]) this.tone(note(n), 1.6 + level * 0.4, v * 0.5, 'triangle', undefined, end);
    for (let i = 0; i < level * 9; i++) this.bell(note((level === 3 ? [17, 21, 24, 29] : [12, 16, 19, 24])[i % 4]) * 2, v * 0.16, 0.6, end + i * 0.07);
    this.tone(48, 0.9, v * 1.6, 'sine', 32);
  }

  /** A bell: a clear note with a quick shimmer on top. */
  private bell(freq: number, vol: number, dur: number, delay = 0): void {
    this.tone(freq, dur, vol, 'sine', undefined, delay);
    this.tone(freq * 2.76, dur * 0.35, vol * 0.28, 'sine', undefined, delay);
    this.tone(freq * 5.4, dur * 0.14, vol * 0.12, 'sine', undefined, delay);
  }

  /** A rush of air or snow, its colour sliding from one frequency to another. pan: −1 left … 1 right. */
  private swish(vol: number, from: number, to: number, dur: number, pan = 0): void {
    const ctx = this.ctx;
    if (!ctx || vol <= 0) return;
    const t = ctx.currentTime, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise;
    f.type = 'bandpass';
    f.Q.value = 0.8;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let end: AudioNode = src.connect(f).connect(g);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      end = end.connect(p);
    }
    end.connect(this.effectsBus);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }

  private tone(freq: number, dur: number, vol: number, type: OscillatorType, slideTo?: number, delay = 0, pan = 0): void {
    const ctx = this.ctx;
    if (!ctx || freq > 18000) return; // the shimmer on very high bells: nobody hears it, and the browser complains
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let end: AudioNode = o.connect(g);
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      end = end.connect(p);
    }
    end.connect(this.effectsBus);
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
