// The other people in a live match, on your slope. Each game sends what its player has pressed so far, about once a
// second; here that's skied again, a moment late, so everyone moves smoothly and exactly as they did. How late
// adjusts itself: a little slower when their keys only just arrive in time, a little faster when there are plenty.
// At the start of a round they're shown as of right now, so you leave the line together. What they press then isn't
// here yet for a moment, so it's guessed (what they last did goes on) and put right once it comes.
// With the quick line (wire.ts) their keys are here almost at once, so they're shown as of now the whole way down; bots too,
// whose keys come ahead of time. The rest (no line, or it broke): late, as above.
// While you only watch, there's no hurry: everyone is shown LIVE.watchBehind late, at their real speed, never guessed.
import * as THREE from 'three';
import { COMPARE, GHOST, LIVE } from '../config.ts';
import { cleanLoadout, defaultLoadout } from '../cosmetics.ts';
import { NameTag } from '../nametag.ts';
import type { LivePlayer } from '../net/online.ts';
import { SkierView, crashOf } from '../render/skierView.ts';
import { GHOST_TRACKS, SkiTracks } from '../render/skiTracks.ts';
import { decodeRLE } from '../sim/replay.ts';
import { INPUT, copyState, createState, speedOf, step, type SkierState } from '../sim/skier.ts';
import type { World } from '../sim/world.ts';
import type { WireRun } from './wire.ts';

interface Lane {
  run: number; // the try the server last told us about …
  rle: number[]; // … and what we have of it
  next: { run: number; inputs: number[]; at: number } | null; // a newer try, once this one has played out
  playing: number;
  inputs: number[];
  play: number; // where in the try we are, in ticks and parts of one (below 0: waiting to set off) …
  index: number; // … and the ticks skied for that
  lows: number[]; // how many ticks were left each time new ones came, the last few times
  stalled: boolean; // ran out (they paused, or the connection did): wait for some to build up
  state: SkierState;
  prev: SkierState;
  view: SkierView;
  dressed: boolean; // their outfit has come
  trail: SkiTracks;
  tag: NameTag;
  el: HTMLElement;
  shown: { x: number; y: number; z: number; opacity: number };
  launch: boolean; // on the start line, or just off it
  began: number; // ticks after GO that they set off (0 until we know)
  base: SkierState; // at the last tick we're sure of …
  baseAt: number; // … which was this one
  err: { x: number; y: number; z: number }; // what a wrong guess was off by: fades, so nobody jumps
  heard: number; // when the quick line last said something (performance.now()) …
  ticks: number; // … and how far they were then
  bot: boolean;
  at: number; // when the try we play set off, s after the start of the match (NaN: not known)
  gone: boolean; // out, or left
  staged: boolean; // someone else moves them now (being knocked out, or the winner)
  fade: number; // 0 … 1
  quiet: number; // seconds their game hasn't told us anything new …
  stood: number; // … and that they've stood still on the slope
  far: number; // … and how much of them is left when there are too many nearer ones
}
const ease = (a: number, b: number, v: number): number => {
  const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

const DARK = 0x1d2433;
/** A player's colour in a match (you're always yellow on the list). */
const COLOURS = COMPARE.colours.filter((c) => c !== 0xffb400 && c !== DARK); // (too like yours, and too dark for the numbers on it)
export const colourOf = (slot: number): number => COLOURS[slot % COLOURS.length];

export class LiveSkiers {
  private readonly lanes = new Map<number, Lane>();
  private readonly scene: THREE.Scene;
  private readonly world: World;
  private readonly tags: HTMLElement;
  private goAt = Infinity; // when the round starts (performance.now(); Infinity: standing on the line until told)
  private roundAt = 0; // … in seconds after the start of the match
  private last = 0;
  private steady = false; // you're only watching
  private readonly start: SkierState;

  /** hud: where the name tags go (in a box of their own: #crew-tags is emptied on every restart). */
  constructor(scene: THREE.Scene, world: World, hud: HTMLElement) {
    this.scene = scene;
    this.world = world;
    this.start = createState(world);
    this.tags = document.createElement('div');
    this.tags.id = 'live-tags';
    hud.prepend(this.tags);
  }

  /** What we have already, so the server only sends the rest. Not for someone whose outfit hasn't come yet (their game hadn't checked in): it only comes with everything. */
  have(): Record<string, [number, number]> {
    return Object.fromEntries([...this.lanes].filter(([, l]) => l.dressed).map(([i, l]) => [i, [l.run, l.rle.length]]));
  }

  /** Everyone (still in) back at the start, to wait there. The round starts `roundAt` seconds after the match did. */
  line(roundAt: number): void {
    this.goAt = Infinity;
    this.roundAt = roundAt;
    for (const l of this.lanes.values()) if (!l.gone) this.toLine(l);
  }

  /** … and off at this moment (performance.now()). */
  go(goAt: number): void {
    this.goAt = goAt;
  }

  private toLine(l: Lane): void {
    l.launch = true;
    l.playing = -1;
    l.inputs = [];
    l.next = null;
    l.index = l.baseAt = l.began = l.play = 0;
    l.at = NaN;
    l.lows = [];
    l.stalled = false;
    l.quiet = l.stood = 0;
    copyState(l.state, this.start);
    copyState(l.prev, this.start);
    copyState(l.base, this.start);
    l.err.x = l.err.y = l.err.z = 0;
    l.trail.clear();
  }

  update(players: LivePlayer[]): void {
    for (const p of players) {
      if (p.me) continue;
      const lane = this.lanes.get(p.i) ?? this.add(p);
      if (!lane.dressed && p.loadout) this.dress(lane, p);
      if (p.run === undefined || !p.inputs) continue;
      lane.rle = p.run === lane.run ? lane.rle.slice(0, p.from ?? 0).concat(p.inputs) : p.inputs;
      lane.run = p.run;
      if (p.place !== undefined) continue;
      if (this.live(lane) && p.run !== lane.playing) continue; // (the quick line knows better)
      const inputs = decodeRLE(lane.rle);
      if (lane.playing < 0 && this.leaving(lane)) {
        // (a try from before this round says nothing about it)
        if (p.at !== undefined && inputs.length > 0 && p.at / 1000 > this.roundAt - 0.5) this.setOff(lane, p.run, inputs, (p.at / 1000 - this.roundAt) * 60);
      } else if (p.run === lane.playing) this.more(lane, inputs);
      else lane.next = { run: p.run, inputs, at: (p.at ?? NaN) / 1000 };
    }
    for (const [i, l] of this.lanes) {
      const p = players.find((q) => q.i === i);
      if (!p || p.place !== undefined) l.gone = true; // left, or out: they fade
    }
  }

  /** From the quick line: everything someone has pressed in the try they're on. */
  hear(m: WireRun): void {
    const l = this.lanes.get(m.i);
    if (!l || l.gone) return;
    const inputs = decodeRLE(m.k), at = (m.a ?? NaN) / 1000;
    l.heard = performance.now();
    l.ticks = inputs.length;
    if (l.playing < 0 && this.leaving(l)) {
      if (inputs.length > 0 && at > this.roundAt - 0.5) this.setOff(l, m.r, inputs, (at - this.roundAt) * 60);
    } else if (m.r === l.playing) this.more(l, inputs);
    else l.next = { run: m.r, inputs, at };
  }
  /** Whether the quick line is telling us about them. */
  private live(l: Lane): boolean {
    return performance.now() - l.heard < LIVE.wireLost * 1000;
  }
  /** Where they are in their try right now, in ticks (null: we can't tell, or needn't, as you only watch). */
  private nowAt(l: Lane, now: number): number | null {
    if (this.steady) return null;
    if (l.bot) {
      const tick = ((now - this.goAt) / 1000 + this.roundAt - l.at) * 60;
      return tick <= l.inputs.length + LIVE.wireBots * 60 ? tick : null; // (also null if we don't know when)
    }
    return this.live(l) ? l.ticks + ((now - l.heard) / 1000 + LIVE.wireTrip) * 60 : null;
  }

  /** Whether they're on the line or just off it; ends by itself. */
  private leaving(l: Lane): boolean {
    if (l.launch && performance.now() - this.goAt > LIVE.lineTime * 1000) l.launch = false;
    return l.launch;
  }

  /** First word of their try off the line: until now it was a guess. */
  private setOff(l: Lane, run: number, inputs: number[], began: number): void {
    l.playing = run;
    l.began = Math.max(0, began);
    l.at = this.roundAt + began / 60;
    const t = (performance.now() - this.goAt) / 1000;
    l.inputs = inputs;
    if (this.steady) return void (l.play = (t - LIVE.watchBehind) * 60 - l.began); // (below 0: still on the line)
    l.play = this.nowAt(l, performance.now()) ?? Math.max(-60, t * 60 - l.began - Math.max(0, t - 1) * LIVE.slower * 60);
    this.redo(l);
  }

  /** More of the try that's being shown. */
  private more(l: Lane, inputs: number[]): void {
    const had = l.inputs.length;
    if (inputs.length <= had) return;
    l.lows.push(had - l.play);
    if (l.lows.length > 3) l.lows.shift();
    l.inputs = inputs;
    if (l.index > had) this.redo(l);
  }

  /** You start watching: from here on everyone is shown late enough to need no guessing (the camera cuts anyway). */
  private settle(l: Lane): void {
    if (l.playing < 0) return void (l.launch && this.toLine(l));
    const play = Math.min(l.play, l.inputs.length - LIVE.watchBehind * 60);
    if (play >= l.play) return;
    copyState(l.base, this.start);
    l.baseAt = 0;
    l.trail.clear();
    l.play = play;
    l.stalled = false;
    this.redo(l);
    l.err.x = l.err.y = l.err.z = 0;
  }

  /** Part of it was a guess: ski it again with what they really pressed. */
  private redo(l: Lane): void {
    const s = l.state, x = s.x, y = s.y, z = s.z;
    this.sureTo(l, Math.floor(l.play));
    copyState(s, l.base);
    copyState(l.prev, s);
    l.index = l.baseAt;
    this.skiTo(l);
    l.err.x += x - s.x;
    l.err.y += y - s.y;
    l.err.z += z - s.z;
    if (Math.hypot(l.err.x, l.err.z) > 25) l.err.x = l.err.y = l.err.z = 0; // (fell, or was put back: no gliding across the slope)
  }

  /** Ski what we're sure of, up to this tick. Their trail follows this, so it never shows a wrong guess. */
  private sureTo(l: Lane, to: number): void {
    while (l.baseAt < Math.min(to, l.inputs.length)) {
      const s = l.base;
      step(s, l.inputs[l.baseAt++], this.world);
      l.trail.update({ x: s.x, z: s.z, heading: s.heading, carve: 0, slide: 0, grounded: s.started && !s.airborne && s.tumble === 0 && s.falling === 0 });
    }
  }

  /** Up to where we are in the try, guessing what isn't known yet. */
  private skiTo(l: Lane): void {
    const to = Math.ceil(l.play);
    for (; l.index < to && !l.state.finished; l.index++) {
      const s = l.state;
      copyState(l.prev, s);
      step(s, l.inputs[l.index] ?? (l.inputs[l.inputs.length - 1] ?? INPUT.TUCK) & ~(INPUT.RESPAWN | INPUT.FLY), this.world);
      if ((l.prev.falling > 0 && s.falling === 0) || s.respawns > l.prev.respawns) copyState(l.prev, s); // put back: no blend
    }
  }

  /** On by one frame. */
  private advance(l: Lane, dt: number, now: number): void {
    const t = (now - this.goAt) / 1000;
    if (l.playing < 0 && this.leaving(l)) { // not a word from them yet: they'll have gone with everyone
      l.play = !this.steady && t > 0 && t <= LIVE.sure ? t * 60 : 0;
      if (l.play === 0 && l.index > 0) { // … but no
        this.toLine(l);
        l.fade = 0;
      }
      return this.skiTo(l);
    }
    const have = l.inputs.length;
    if (l.next && l.next.inputs.length > 0 && (l.playing < 0 || l.fade === 0)) { // on to their next try, once this one has faded
      const { run, inputs, at } = l.next;
      this.toLine(l);
      l.launch = false;
      l.playing = run;
      l.inputs = inputs;
      l.at = at;
      l.play = this.nowAt(l, now) ?? Math.min(0, inputs.length - (this.steady ? LIVE.watchBehind : LIVE.behind) * 60);
      this.sureTo(l, Math.floor(l.play));
      copyState(l.state, l.base);
      copyState(l.prev, l.base);
      l.index = l.baseAt;
      this.skiTo(l);
      return;
    }
    if (l.playing < 0 || l.state.finished) return;
    const real = this.nowAt(l, now);
    if (real !== null) {
      l.stalled = false;
      if (l.next) return; // (that try is over)
      const off = real - (l.play + dt * 60);
      l.play += dt * 60 + (Math.abs(off) > LIVE.wireJump * 60 ? off : Math.max(-dt * 40, off * Math.min(1, dt / LIVE.wireCatch)));
      if (l.play < l.index - 1) this.redo(l);
      this.sureTo(l, Math.floor(l.play));
      return this.skiTo(l);
    }
    if (l.stalled) {
      if (!l.next && have - l.play < LIVE.resume * 60) return; // (a newer try: play this one out)
      l.stalled = false;
      l.lows = [0]; // (build up some more on the way)
    }
    const low = l.lows.length ? Math.min(...l.lows) : LIVE.spare;
    const left = have - l.play, dry = !l.next && t >= LIVE.lineTime && left < 6; // about to run out: ease off, don't stop dead
    const rate = left > LIVE.late * 60 ? 2 : this.steady ? (left < 6 && !l.next ? 0.55 : 1) : dry ? 0.55 : 1 + Math.min(LIVE.faster, Math.max(-LIVE.slower, (low - LIVE.spare) * 0.01));
    l.play += dt * 60 * rate;
    const most = l.next || this.steady ? have : have + LIVE.guess[t < LIVE.lineTime ? 0 : 1] * 60;
    if (l.play > most) {
      l.play = most;
      l.stalled = !l.next;
    }
    this.sureTo(l, Math.floor(l.play));
    this.skiTo(l);
  }

  private souls = 0;
  /** Nobody else is drawn (someone's being knocked out, or it's the results). */
  hidden = false;
  /** How many are out: that many ghosts circle whoever wears the Grim jacket. */
  setSouls(n: number): void {
    this.souls = n;
    for (const l of this.lanes.values()) l.view.setSouls(n);
  }

  private dress(l: Lane, p: LivePlayer): void {
    l.dressed = true;
    l.view.wear(cleanLoadout(p.loadout) ?? defaultLoadout());
  }

  private add(p: LivePlayer): Lane {
    const colour = colourOf(p.i);
    const el = document.createElement('div');
    el.className = 'nametag';
    el.hidden = true;
    this.tags.append(el);
    const tag = new NameTag(el);
    tag.set(p.name, p.title, p.supporter, p.bot);
    const view = new SkierView(this.scene, { ghost: true, ghostColor: colour, height: (x, z) => this.world.height(x, z) });
    view.wear(cleanLoadout(p.loadout) ?? defaultLoadout());
    view.setTint(GHOST.skinTint);
    view.setOpacity(0);
    view.setSouls(this.souls);
    const lane: Lane = {
      run: -1, rle: [], next: null, playing: -1, inputs: [], play: 0, index: 0, lows: [], stalled: false,
      dressed: !!p.loadout, state: createState(this.world), prev: createState(this.world), view, tag, el,
      launch: true, began: 0, heard: -Infinity, ticks: 0, bot: !!p.bot, at: NaN, base: createState(this.world), baseAt: 0, err: { x: 0, y: 0, z: 0 }, gone: false, staged: false, fade: 0, quiet: 0, stood: 0, far: 1,
      trail: new SkiTracks(this.scene, this.world, { ...GHOST_TRACKS, color: colour }), shown: { x: 0, y: 0, z: 0, opacity: 0 },
    };
    this.lanes.set(p.i, lane);
    return lane;
  }

  /** Their skier, to move about yourself (null: we never saw them). Their trail goes. */
  stage(slot: number): SkierView | null {
    const l = this.lanes.get(slot);
    if (!l) return null;
    l.staged = true;
    l.trail.setVisible(false);
    l.shown.opacity = 0;
    l.view.setTint(0);
    return l.view;
  }
  unstage(slot: number): void {
    const l = this.lanes.get(slot);
    if (!l) return;
    l.staged = false;
    l.fade = 0;
    l.view.still = false;
    l.view.root.scale.setScalar(1);
    l.view.setOpacity(0);
  }
  /** Where someone is, for the camera (null: not here). */
  whereIs(slot: number): { x: number; y: number; z: number; vx: number; vz: number; heading: number; airborne: boolean } | null {
    const l = this.lanes.get(slot), s = l?.state;
    return l && s ? { x: l.shown.x, y: l.shown.y, z: l.shown.z, vx: s.vx, vz: s.vz, heading: s.heading, airborne: s.airborne && s.falling === 0 } : null;
  }
  /** Seconds into their run (null: at the start). */
  timeOf(slot: number): number | null {
    const l = this.lanes.get(slot);
    return l && l.state.started && l.play > 0 ? Math.min(l.play, l.state.finished ? l.state.tick : Infinity) / 60 : null;
  }

  /** On by a frame, whatever you're doing yourself. now: the frame's own time (not when we get to it: that varies, and shows). follow: the camera is on this one instead of you. You're at (youX, youZ), and eye is the camera. */
  render(now: number, youX: number, youZ: number, eye: THREE.Vector3, follow: number | null): void {
    const dt = Math.min(0.1, Math.max(0, now - this.last) / 1000), t = (now - this.goAt) / 1000;
    this.last = now;
    if (this.steady !== (follow !== null)) {
      this.steady = follow !== null;
      if (this.steady) for (const l of this.lanes.values()) if (!l.gone) this.settle(l);
    }
    const crouch = this.steady ? t - LIVE.watchBehind : t;
    const together = 1 - ease(2.5, 5, t); // off the line they can be seen, however close to you or the camera
    const away = (l: Lane) => (l.gone && l.fade === 0 ? Infinity : Math.hypot(l.shown.x - eye.x, l.shown.z - eye.z));
    const drawn = new Set(this.lanes.size > LIVE.drawn ? [...this.lanes].sort((a, b) => Number(b[0] === follow) - Number(a[0] === follow) || away(a[1]) - away(b[1])).slice(0, LIVE.drawn).map(([i]) => i) : this.lanes.keys());
    for (const [slot, l] of this.lanes) {
      if (l.staged) continue;
      l.far = Math.min(1, Math.max(0, l.far + (drawn.has(slot) ? dt : -dt) / 0.4));
      if (!l.gone) this.advance(l, dt, now);
      const launch = this.leaving(l);
      // Their game stopped (in the background, paused, closed): they'd stand there like a statue until the server drops them.
      l.quiet = l.stalled ? l.quiet + dt : 0;
      l.stood = l.playing >= 0 && l.state.started && !l.state.finished && l.state.falling === 0 && l.state.tumble === 0 && speedOf(l.state) < 0.3 ? l.stood + dt : 0;
      const still = slot !== follow && (l.quiet > LIVE.stillGone || l.stood > LIVE.stillStood);
      const over = l.next !== null && l.playing >= 0 && (l.play >= l.inputs.length || l.state.finished || (!l.bot && this.nowAt(l, now) !== null)); // that try is over: gone until the next one sets off
      l.fade = Math.min(1, Math.max(0, l.fade + (l.gone || over || still ? -dt : dt) / 0.5));
      if (l.fade === 0 || this.hidden) {
        l.view.setOpacity(0);
        l.trail.setVisible(false);
        l.shown.opacity = 0;
        continue;
      }
      const at = l.index > 0 && !l.state.finished ? Math.min(1, Math.max(0, 1 - (l.index - l.play))) : 1;
      const p = l.prev, s = l.state;
      let x = p.x + (s.x - p.x) * at, y = p.y + (s.y - p.y) * at, z = p.z + (s.z - p.z) * at;
      const heal = Math.exp(-dt / 0.25);
      l.err.x *= heal;
      l.err.y *= heal;
      l.err.z *= heal;
      if (l.err.x !== 0 || l.err.z !== 0) {
        x += l.err.x;
        z += l.err.z;
        y = Math.max(y + l.err.y, this.world.height(x, z));
      }
      let dh = s.heading - p.heading;
      if (dh > Math.PI) dh -= 2 * Math.PI;
      if (dh < -Math.PI) dh += 2 * Math.PI;
      // Later tries set off from the same spot as yours: not drawn while they'd stand inside you.
      const near = Math.hypot(x - youX, z - youZ);
      const close = Math.max(launch ? together * ease(LIVE.lineClear[0], LIVE.lineClear[1], near) : 0, Math.min(1, Math.max(0, (near - GHOST.fadeNear) / (GHOST.fadeFar - GHOST.fadeNear))));
      // Someone right in front of the camera would hide you and the slope.
      const view = Math.max(launch ? 0.45 * together : 0, Math.min(1, Math.max(LIVE.eyeOpacity, (Math.hypot(x - eye.x, y - eye.y, z - eye.z) - LIVE.eyeNear) / (LIVE.eyeFar - LIVE.eyeNear))));
      const watched = slot === follow, on = watched || launch || (l.index > 0 && s.started && !s.finished);
      l.view.ready01 = launch && crouch > -1.8 && crouch <= 0 ? 0.45 + 0.55 * ((crouch + 1.8) / 1.8) : 0; // down for the start, like you
      if (on && l.far > 0) l.view.update(x, y, z, this.world.height(x, z), p.heading + dh * at, p.steer + (s.steer - p.steer) * at, speedOf(s), s.tuck, s.carve, s.airborne, crashOf(s, at), false);
      l.view.setOpacity(l.far * (watched ? l.fade : on ? l.fade * LIVE.opacity * (launch ? LIVE.lineOpacity + (1 - LIVE.lineOpacity) * close : GHOST.closeOpacity + (1 - GHOST.closeOpacity) * close) * view : 0));
      Object.assign(l.shown, { x, y, z, opacity: on ? l.far * close * view * l.fade * (launch ? ease(LIVE.namesAt[0], LIVE.namesAt[1], t) : 1) * (1 - ease(LIVE.namesNear, LIVE.namesFar, near)) : 0 });
      l.trail.commit();
      l.trail.setVisible(l.index > 0);
    }
  }

  /** The names over them, after the camera has moved. show: false hides them all. */
  names(camera: THREE.PerspectiveCamera, show: boolean): void {
    for (const l of this.lanes.values()) {
      if (show) l.tag.place(camera, l.shown.x, l.shown.y, l.shown.z, l.shown.opacity);
      else l.tag.hide();
    }
  }
}
