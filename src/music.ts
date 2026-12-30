// The music. Written in code: every mountain gets its own tune, made from its date (key, chords, arpeggio
// and melody), so the day sounds the same for everyone and tomorrow sounds different.
// Each layer (pad, bass, arpeggio, drums, lead …) is rendered once into a loop that repeats without a
// seam; from then on playing it costs next to nothing. All race layers run in step the whole time and
// only their volumes move: they join in as you go faster, and drop away in a big jump.
// Sound only: Math.random and Math.sin are fine here, nothing reaches the simulation.
import { MUSIC } from './config.ts';

export type MusicScene = 'menu' | 'race' | 'finish' | 'off';
export interface MusicState {
  speed: number; // m/s
  airborne: boolean;
  running: boolean; // skiing (false: at the start, paused …)
  down: boolean; // lying in the snow, or falling off the mountain
}

type Layer = 'pad' | 'bass' | 'arp' | 'kick' | 'drums' | 'lead';
const RACE: Layer[] = ['pad', 'bass', 'arp', 'kick', 'drums', 'lead'];
const MENU = ['m-pad', 'm-keys'] as const;
type LoopName = Layer | (typeof MENU)[number];

/** Small seeded random numbers (mulberry32), so a date always gives the same tune. */
function seeded(text: string): () => number {
  let h = 1779033703;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 3432918353), h = (h << 13) | (h >>> 19);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const SCALE = [0, 2, 4, 5, 7, 9, 11];
/** A note of the major scale: step 0 = the key note, 7 = an octave up, −1 = the one below. */
const degree = (key: number, step: number) => key + 12 * Math.floor(step / 7) + SCALE[((step % 7) + 7) % 7];

/** Four chords of two bars each, as scale steps of their roots (5 = the minor one that makes it soar). */
const CHORDS = [[5, 3, 0, 4], [0, 4, 5, 3], [3, 0, 4, 5], [5, 4, 3, 4], [3, 4, 5, 0], [0, 5, 3, 4]];
/** Which 16ths the arpeggio plays, and which chord note (0 root, 1 third, 2 fifth, 3 octave, 4 = the third above). */
const ARPS = [
  [0, -1, 2, -1, 3, -1, 2, 1, -1, 2, -1, 3, -1, 2, 4, -1],
  [0, 2, -1, 3, -1, 2, 4, -1, 0, 2, -1, 3, -1, 4, 3, 2],
  [3, -1, 2, 0, -1, 2, 3, -1, 4, -1, 3, 2, -1, 3, -1, 2],
  [0, -1, 1, 2, -1, 3, -1, 2, 0, -1, 1, 2, -1, 4, -1, 3],
];
const BASSES = [
  [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0],
  [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1],
  [1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 0],
];
/** Rhythms of the melody: where in two bars (32 16ths) its notes start. */
const HOOKS = [[0, 6, 12, 16, 22, 28], [0, 3, 6, 12, 16, 19, 22, 28], [0, 8, 14, 16, 24, 27, 30], [4, 7, 10, 16, 20, 23, 26]];

export interface Tune { key: number; bpm: number; chords: number[]; arp: number[]; bass: number[]; hook: { at: number; step: number; len: number }[][] }

/** The day's tune. */
export function tuneOf(day: string): Tune {
  const r = seeded(`schussle ${day}`), pick = <T>(a: T[]): T => a[Math.floor(r() * a.length)];
  const chords = pick(CHORDS), rhythm = pick(HOOKS);
  // A melody that mostly walks by step and lands on a chord note at the start of every bar.
  let at = 4;
  const shape = rhythm.map(() => Math.floor(r() * 5) - 2);
  const hook = chords.map((root, c) => rhythm.map((start, i) => {
    const tones = [root, root + 2, root + 4, root + 7].map((t) => (t > 9 ? t - 7 : t));
    at += shape[i] + (c === 3 && i > 2 ? -1 : 0);
    at = at > 10 ? at - 4 : at < 1 ? at + 4 : at;
    if (start % 16 === 0) at = tones.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a));
    const next = rhythm[i + 1] ?? 32;
    return { at: start, step: at, len: Math.min(8, next - start) };
  }));
  return { key: 57 + Math.floor(r() * 7), bpm: MUSIC.bpm[0] + Math.floor(r() * (MUSIC.bpm[1] - MUSIC.bpm[0] + 1)), chords, arp: pick(ARPS), bass: pick(BASSES), hook };
}

// ---------- The instruments. All of them write into an offline render, never live. ----------
type Ctx = OfflineAudioContext;

function env(ctx: Ctx, to: AudioNode, t: number, vol: number, attack: number, hold: number, release: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.setValueAtTime(vol, t + Math.max(attack, hold));
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack, hold) + release);
  g.connect(to);
  return g;
}

function osc(ctx: Ctx, to: AudioNode, type: OscillatorType, freq: number, t: number, end: number, detune = 0): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.detune.value = detune;
  o.connect(to);
  o.start(t);
  o.stop(end);
  return o;
}

function low(ctx: Ctx, to: AudioNode, from: number, peak: number, t: number, fall: number, q = 1): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = q;
  f.frequency.setValueAtTime(peak, t);
  f.frequency.exponentialRampToValueAtTime(from, t + fall);
  f.connect(to);
  return f;
}

/** Side of the stereo picture, −1 … 1 (plain mono where the browser can't). */
function panned(ctx: Ctx, to: AudioNode, side: number): AudioNode {
  if (!ctx.createStereoPanner || !side) return to;
  const p = ctx.createStereoPanner();
  p.pan.value = side;
  p.connect(to);
  return p;
}

let noiseOf: { rate: number; buffer: AudioBuffer } | null = null;
function noise(ctx: Ctx): AudioBuffer {
  if (noiseOf?.rate === ctx.sampleRate) return noiseOf.buffer;
  const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = b.getChannelData(0), r = seeded('noise');
  for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
  noiseOf = { rate: ctx.sampleRate, buffer: b };
  return b;
}

/** A burst of noise: hats, claps, shakers. */
function hiss(ctx: Ctx, to: AudioNode, t: number, vol: number, type: BiquadFilterType, freq: number, q: number, len: number): void {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
  s.buffer = noise(ctx);
  s.loop = true;
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  s.connect(f).connect(env(ctx, to, t, vol, 0.001, 0.002, len));
  s.start(t, (t * 7.31) % 0.9);
  s.stop(t + len + 0.05);
}

/** The room everything sits in: a short, bright tail made of fading noise. */
function room(ctx: Ctx, to: AudioNode, seconds: number, wet: number): AudioNode {
  const n = Math.floor(ctx.sampleRate * seconds), ir = ctx.createBuffer(2, n, ctx.sampleRate), r = seeded('room');
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let soft = 0;
    for (let i = 0; i < n; i++) {
      const k = 1 - i / n;
      soft += ((r() * 2 - 1) - soft) * (0.25 + 0.6 * k); // darker as it fades
      d[i] = soft * k ** 3;
    }
  }
  const input = ctx.createGain(), conv = ctx.createConvolver(), g = ctx.createGain();
  conv.buffer = ir;
  g.gain.value = wet;
  input.connect(to);
  input.connect(conv).connect(g).connect(to);
  return input;
}

/** Echoes on the dotted eighth. */
function echo(ctx: Ctx, to: AudioNode, time: number, back: number, wet: number): AudioNode {
  const input = ctx.createGain(), d = ctx.createDelay(1.5), fb = ctx.createGain(), g = ctx.createGain(), f = ctx.createBiquadFilter();
  d.delayTime.value = time;
  fb.gain.value = back;
  g.gain.value = wet;
  f.type = 'lowpass';
  f.frequency.value = 3200;
  input.connect(to);
  input.connect(d).connect(f).connect(g).connect(to);
  f.connect(fb).connect(d);
  return input;
}

/** A warm chord out of slightly detuned saws. */
function strings(ctx: Ctx, to: AudioNode, notes: number[], t: number, len: number, vol: number, bright: number): void {
  notes.forEach((n, i) => {
    const out = env(ctx, panned(ctx, to, (i / Math.max(1, notes.length - 1) - 0.5) * 1.1), t, vol / notes.length, 0.35, len - 0.1, 0.7);
    const f = low(ctx, out, bright * 0.7, bright, t, len, 0.6);
    for (const d of [-9, 0, 8]) osc(ctx, f, 'sawtooth', hz(n), t, t + len + 0.8, d);
  });
}

/** A soft electric piano: a sine bent by another one, the shimmer dying first. */
function keys(ctx: Ctx, to: AudioNode, note: number, t: number, len: number, vol: number, side = 0): void {
  const f = hz(note), out = env(ctx, panned(ctx, to, side), t, vol, 0.004, 0.02, len);
  const car = osc(ctx, out, 'sine', f, t, t + len + 0.1), mg = ctx.createGain();
  mg.gain.setValueAtTime(f * 1.7, t);
  mg.gain.exponentialRampToValueAtTime(f * 0.05, t + Math.min(0.5, len));
  osc(ctx, mg, 'sine', f * 2, t, t + len + 0.1);
  mg.connect(car.frequency);
  const ping = env(ctx, panned(ctx, to, side), t, vol * 0.18, 0.002, 0.004, 0.25);
  osc(ctx, ping, 'sine', f * 4, t, t + 0.4);
}

/** The notes of the chord on this scale step, folded into one octave so changing chords moves little. */
function voicing(key: number, root: number, from: number): number[] {
  return [root, root + 2, root + 4, root + 8].map((s) => {
    let n = degree(key, s);
    while (n >= from + 12) n -= 12;
    while (n < from) n += 12;
    return n;
  }).sort((a, b) => a - b);
}

/** Write one race layer, starting at `t0`. */
function writeRace(ctx: Ctx, out: AudioNode, name: Layer, T: Tune, t0: number): void {
  const six = 60 / T.bpm / 4, bar = six * 16;
  const at = (b: number, s: number) => t0 + b * bar + s * six + (s % 2 ? six * MUSIC.swing : 0);
  for (let b = 0; b < 8; b++) {
    const root = T.chords[b >> 1], last = b === 7;
    if (name === 'pad' && b % 2 === 0) strings(ctx, out, voicing(T.key, root, 57), at(b, 0), bar * 2, 0.34, 1500);
    if (name === 'bass') T.bass.forEach((on, s) => {
      if (!on) return;
      let n = degree(T.key, root) - 12;
      while (n > 45) n -= 12;
      if (s === 14 && b % 2) n += 12;
      const g = env(ctx, out, at(b, s), 0.5, 0.004, six * 0.9, 0.09), f = low(ctx, g, 160, 900, at(b, s), 0.16, 4);
      osc(ctx, f, 'sawtooth', hz(n), at(b, s), at(b, s) + six * 2.2);
      osc(ctx, g, 'sine', hz(n), at(b, s), at(b, s) + six * 2.2);
    });
    if (name === 'arp') T.arp.forEach((c, s) => {
      if (c < 0) return;
      let n = degree(T.key, root + [0, 2, 4, 7, 9][c]) + 12;
      while (n > 86) n -= 12;
      const t = at(b, s), vol = 0.17 * (s % 4 === 0 ? 1 : 0.72);
      const g = env(ctx, panned(ctx, out, s % 4 < 2 ? -0.35 : 0.35), t, vol, 0.003, 0.03, 0.19), f = low(ctx, g, 500, 4200, t, 0.16, 2);
      osc(ctx, f, 'square', hz(n), t, t + 0.3, -5);
      osc(ctx, f, 'sawtooth', hz(n), t, t + 0.3, 6);
    });
    if (name === 'kick') for (const s of last ? [0, 4, 8, 12, 14] : [0, 4, 8, 12]) {
      const t = at(b, s), g = env(ctx, out, t, 0.85, 0.001, 0.03, 0.2), o = osc(ctx, g, 'sine', 150, t, t + 0.3);
      o.frequency.exponentialRampToValueAtTime(46, t + 0.09);
      hiss(ctx, out, t, 0.12, 'lowpass', 3000, 0.7, 0.012);
    }
    if (name === 'drums') {
      for (let s = 0; s < 16; s++) {
        const open = s % 4 === 2;
        hiss(ctx, panned(ctx, out, 0.2), at(b, s), open ? 0.16 : s % 2 ? 0.05 : 0.085, 'highpass', open ? 7500 : 9000, 0.7, open ? 0.12 : 0.035);
      }
      for (const s of last ? [4, 12, 13, 15] : [4, 12]) {
        for (const d of [0, 0.011, 0.023]) hiss(ctx, out, at(b, s) + d, 0.24, 'bandpass', 1700, 0.9, d > 0.02 ? 0.16 : 0.02);
        const g = env(ctx, out, at(b, s), 0.2, 0.001, 0.01, 0.1);
        osc(ctx, g, 'triangle', 190, at(b, s), at(b, s) + 0.14);
      }
      if (b === 0) hiss(ctx, out, at(0, 0), 0.2, 'highpass', 5200, 0.5, 1.5); // a crash cymbal as it comes round
    }
    if (name === 'lead' && b % 2 === 0) for (const h of T.hook[b >> 1]) {
      const t = at(b, h.at), len = h.len * six * 0.92, n = degree(T.key, h.step) + (T.key > 59 ? 0 : 12);
      const g = env(ctx, out, t, 0.15, 0.012, len, 0.16), f = low(ctx, g, 2300, 5200, t, 0.25, 1);
      for (const [d, type] of [[-11, 'sawtooth'], [0, 'square'], [11, 'sawtooth']] as const) osc(ctx, f, type, hz(n), t, t + len + 0.25, d);
    }
  }
}

/** Write one menu layer: the same chords and melody, half asleep in the snow. */
function writeMenu(ctx: Ctx, out: AudioNode, name: (typeof MENU)[number], T: Tune, t0: number): void {
  const beat = 60 / MUSIC.menuBpm, bar = beat * 4;
  for (let b = 0; b < 8; b++) {
    const root = T.chords[b >> 1], t = t0 + b * bar, v = voicing(T.key, root, 55);
    if (name === 'm-pad') {
      if (b % 2 === 0) strings(ctx, out, v, t, bar * 2, 0.26, 750);
      let n = degree(T.key, root) - 12;
      while (n > 45) n -= 12;
      osc(ctx, env(ctx, out, t, 0.2, 0.05, bar * 0.6, bar * 0.35), 'sine', hz(n), t, t + bar);
    } else {
      // A broken chord, and a few notes of the day's melody high above it.
      [0, 1, 2, 3, 2, 1].forEach((c, i) => keys(ctx, out, v[c] + 12, t + i * beat * 0.5 + (i > 3 ? beat * 0.5 : 0), 1.7, i ? 0.085 : 0.12, (c - 1.5) * 0.3));
      if (b % 2 === 0) for (const h of T.hook[b >> 1].filter((_, i) => i % 2 === 0)) keys(ctx, out, degree(T.key, h.step) + 24, t + (h.at / 4) * beat, 2.4, 0.07, 0.35);
    }
  }
}

/** Render a loop. It's written twice in a row and the second time is kept, so the tails of the last
 * notes already ring over its first: no seam. */
async function render(name: LoopName, T: Tune): Promise<AudioBuffer> {
  const menu = name.startsWith('m-'), length = (menu ? (60 / MUSIC.menuBpm) * 4 : (60 / T.bpm) * 4) * 8;
  const rate = MUSIC.rate, frames = Math.round(length * rate), wide = !['bass', 'kick'].includes(name);
  const ctx = new OfflineAudioContext(wide ? 2 : 1, frames * 2, rate);
  const six = 60 / T.bpm / 4;
  let out: AudioNode = ctx.destination;
  if (name === 'pad' || name === 'lead') out = room(ctx, out, 1.6, 0.5);
  if (name === 'm-pad' || name === 'm-keys') out = room(ctx, out, 2.6, 0.7);
  if (name === 'lead' || name === 'arp') out = echo(ctx, out, six * 3, 0.35, name === 'lead' ? 0.35 : 0.28);
  if (name === 'm-keys') out = echo(ctx, out, (60 / MUSIC.menuBpm) * 0.75, 0.3, 0.25);
  for (const t0 of [0, frames / rate]) {
    if (menu) writeMenu(ctx, out, name as (typeof MENU)[number], T, t0);
    else writeRace(ctx, out, name as Layer, T, t0);
  }
  const all = await ctx.startRendering();
  const loop = new AudioBuffer({ length: frames, numberOfChannels: all.numberOfChannels, sampleRate: rate });
  for (let c = 0; c < all.numberOfChannels; c++) loop.copyToChannel(all.getChannelData(c).subarray(frames, frames * 2), c);
  return loop;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export class Music {
  private ctx: AudioContext | null = null;
  private out!: GainNode; // the player's volume
  private duckGain!: GainNode;
  private filter!: BiquadFilterNode; // closes in the air and when you're down
  private readonly tune: Tune;
  private readonly gains = new Map<LoopName, GainNode>();
  private raceStart = 0; // audio clock: when the race loops began (0 = not yet)
  private menuStart = 0;
  private scene: MusicScene = 'off';
  private making = false;
  private raceOnly = false;
  private readonly written = new Map<LoopName, AudioBuffer>(); // before sound was allowed (prepare)
  private intensity = 0; // 0 … 1, eased: up quickly, down slowly, so a turn doesn't drop the drums
  private airFor = 0;
  volume: number = MUSIC.defaultVolume;

  constructor(day: string) {
    this.tune = tuneOf(day);
  }

  /** Write the race loops before sound is allowed (Sound.prepare). A match has no menu, so those are left out. */
  prepare(): void {
    this.raceOnly = true;
    if (this.volume > 0) void this.make();
  }

  /** Once the browser allows sound. `to`: the master volume. */
  begin(ctx: AudioContext, to: AudioNode): void {
    if (this.ctx) return;
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.gain.value = this.volume * MUSIC.level;
    this.duckGain = ctx.createGain();
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = MUSIC.open;
    this.filter.Q.value = 0.8;
    const glue = ctx.createDynamicsCompressor(); // all the layers together stay even, and never clip
    glue.threshold.value = -16;
    glue.ratio.value = 3;
    glue.attack.value = 0.01;
    glue.release.value = 0.2;
    this.filter.connect(glue).connect(this.duckGain).connect(this.out).connect(to);
    for (const [name, b] of this.written) this.join(name, b);
    this.written.clear();
    if (this.volume > 0) void this.make();
  }

  setVolume(v: number): void {
    this.volume = clamp01(v);
    if (!this.ctx) return;
    this.out.gain.setTargetAtTime(this.volume * MUSIC.level, this.ctx.currentTime, 0.05);
    if (this.volume > 0) void this.make(); // it was off until now: nothing has been written yet
  }

  /** Notes (Hz) of the chord playing right now, so other sounds can be in tune with it. */
  chordNote(i: number): number {
    const T = this.tune, ctx = this.ctx;
    const racing = this.raceStart > 0 && this.scene !== 'menu';
    const bar = (60 / (racing ? T.bpm : MUSIC.menuBpm)) * 4, from = racing ? this.raceStart : this.menuStart;
    const chord = ctx && from > 0 && this.volume > 0 ? Math.floor(Math.max(0, ctx.currentTime - from) / (bar * 2)) % 4 : T.chords.indexOf(0);
    const root = T.chords[Math.max(0, chord)] ?? 0;
    return hz(degree(T.key, root + [0, 2, 4][i % 3] + 7 * Math.floor(i / 3)));
  }

  setScene(s: MusicScene): void {
    this.scene = s;
  }

  /** Something loud needs room for a moment (a boost, a crash, a globe bursting). */
  duck(depth: number, seconds: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const g = this.duckGain.gain, t = ctx.currentTime;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(1 - depth, t, 0.015);
    g.setTargetAtTime(1, t + seconds, 0.25);
  }

  /** Write the loops one by one, those for the screen you're on first; each joins in as soon as it's there. */
  private async make(): Promise<void> {
    if (this.making) return;
    this.making = true;
    const failed = new Set<LoopName>();
    for (;;) {
      const race: LoopName[] = ['kick', 'bass', 'arp', 'drums', 'pad', 'lead'], menu: LoopName[] = this.raceOnly ? [] : [...MENU];
      const name = (this.scene === 'race' ? [...race, ...menu] : [...menu, ...race]).find((n) => !this.gains.has(n) && !this.written.has(n) && !failed.has(n));
      if (!name) break;
      try {
        const b = await render(name, this.tune);
        if (this.ctx) this.join(name, b);
        else this.written.set(name, b);
      } catch {
        failed.add(name); // a browser that can't: without this layer
      }
      await new Promise((r) => setTimeout(r, 60)); // let the game breathe in between
    }
    this.making = false;
  }

  /** Start a loop (silent; update() brings it up), in step with the others of its kind already playing. */
  private join(name: LoopName, buffer: AudioBuffer): void {
    const ctx = this.ctx!, t = ctx.currentTime + 0.08, menu = name.startsWith('m-');
    const began = menu ? (this.menuStart ||= t) : (this.raceStart ||= t);
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buffer;
    src.loop = true;
    g.gain.value = 0;
    src.connect(g).connect(this.filter);
    src.start(t, (t - began) % buffer.duration);
    this.gains.set(name, g);
  }

  /** Every frame. */
  update(dt: number, s: MusicState): void {
    const ctx = this.ctx;
    if (!ctx || !this.gains.size) return;
    const t = ctx.currentTime, M = MUSIC, racing = this.scene === 'race';
    const want = racing && s.running && !s.down ? clamp01(s.speed / M.fullSpeed) : 0;
    this.intensity += (want - this.intensity) * (1 - Math.exp(-dt / (want > this.intensity ? M.rise : s.running ? M.fall : M.rest)));
    this.airFor = s.airborne && s.running ? this.airFor + dt : 0;
    const flying = racing && this.airFor > M.airAfter;
    for (const [name, g] of this.gains) {
      let v = 0;
      if (name === 'm-pad' || name === 'm-keys') v = this.scene === 'menu' ? 1 : 0;
      else if (this.scene === 'finish') v = name === 'pad' ? 1 : name === 'arp' ? 0.45 : 0;
      else if (racing) {
        const [from, full] = M.layers[name];
        v = full <= from ? 1 : clamp01((this.intensity - from) / (full - from));
        if (flying && (name === 'kick' || name === 'drums' || name === 'bass')) v = 0; // weightless: the floor goes
      }
      const L = M.mix[name] ?? 1;
      g.gain.setTargetAtTime(v * L, t, flying ? 0.05 : v > 0 && this.airFor === 0 && racing ? 0.06 : M.sceneFade);
    }
    this.filter.frequency.setTargetAtTime(racing && s.down ? M.shut : flying ? M.airFilter : M.open, t, flying ? 0.12 : s.down ? 0.08 : 0.05);
  }
}

/** For checking by eye and ear in dev: one loop as raw samples. */
export const renderLoop = (day: string, name: string): Promise<AudioBuffer> => render(name as LoopName, tuneOf(day));
export const LOOP_NAMES: string[] = [...MENU, ...RACE];
