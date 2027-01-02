// The small things that make the mountain react to you: trees that shake and drop their snow, marker poles
// that whip, snow that sticks to you, steam from your mouth, animals, the crowd and the confetti at the
// finish. All the numbers are in LIFE (config.ts). Render-only: nothing here touches the simulation.
import * as THREE from 'three';
import { LIFE } from '../config.ts';
import type { World } from '../sim/world.ts';
import type { SkierState } from '../sim/skier.ts';
import { isClear, weatherOf } from '../track/weather.ts';
import { CONFETTI } from '../trailShapes.ts';
import type { Sound } from '../audio.ts';
import { Bits, Puffs, between } from './bits.ts';
import { Critters } from './critters.ts';
import { Dust } from './dust.ts';
import type { TreeSpot, WorldView } from './world.ts';

export interface LifeInput {
  x: number; y: number; z: number; // skier feet
  heading: number;
  speed: number;
  powder: boolean;
  state: SkierState;
  watched: boolean; // the camera is on you out on the slope (not the menus)
  camera: THREE.Camera;
  covered: boolean; // a medal is filling the screen: the second confetti waits
}

export class Life {
  /** How much snow is on you, 0 … 1 (SkierView draws it). */
  snow = 0;
  private share = 1;
  private readonly clumps: Bits;
  private readonly paper: Bits;
  private readonly puffs: Puffs;
  private readonly steam: Puffs;
  private readonly view: WorldView;
  private readonly world: World;
  private readonly sound: Sound;
  private readonly dust: Dust;
  private critters: Critters | null = null;
  private readonly critterGroup = new THREE.Group();
  private t = 0;
  private idleIn = 2;
  private breathIn = 1;
  private tired = 0;
  private bitsDue = 0;
  private seenCrashes = 0;
  private seenLand = 0;
  private wasFinished = false;
  private cheering = 0;
  private bellIn = 0;
  private second = -1;
  private ready = false; // the crowd's sounds are on their way
  private readonly poleAt = new Map<number, number>();
  private readonly right = new THREE.Vector3();

  /** You skied right at an animal (once per animal and run). */
  onCharge: (() => void) | null = null;
  constructor(scene: THREE.Scene, world: World, view: WorldView, sound: Sound) {
    this.world = world;
    this.view = view;
    this.sound = sound;
    const w = weatherOf(world.track), height = (x: number, z: number) => world.height(x, z), C = LIFE.clumps;
    this.clumps = new Bits(scene, C.max, false, C.colour, { gravity: C.gravity, drag: C.drag, height });
    this.paper = new Bits(scene, LIFE.confetti.max, true, 0xffffff, { gravity: LIFE.confetti.gravity, drag: LIFE.confetti.drag, height });
    this.puffs = new Puffs(scene, LIFE.puffs.max, w.night ? LIFE.puffs.night : LIFE.puffs.colour, LIFE.puffs.opacity);
    this.steam = new Puffs(scene, 12, w.night ? LIFE.puffs.night : LIFE.breath.colour, isClear(w) ? 0.3 : 0.38);
    this.dust = new Dust(scene, world);
    scene.add(this.critterGroup);
  }

  /** Graphics quality (GRAPHICS.levels). The animals are only made once there are any. */
  setShare(share: number): void {
    this.share = share;
    this.view.setLife(share);
    if (share > 0 && !this.critters) {
      this.critters = new Critters(this.world, this.view.trees, {
        puff: (x, y, z, n) => this.burst(x, y, z, n, 1.7),
        whistle: (x, z) => this.hear(x, z, 45, (k, pan) => this.sound.whistle(k, pan)),
        flutter: (x, z) => this.hear(x, z, 45, (k, pan) => this.sound.flutter(k, pan)),
        startled: (kind, x, z) => this.hear(x, z, 45, (k, pan) => this.sound.startled(kind, k, pan)),
        charged: () => this.onCharge?.(),
      });
      this.critterGroup.add(this.critters.group);
    }
    this.critterGroup.visible = share > 0;
    if (share <= 0) {
      this.clumps.clear();
      this.puffs.clear();
      this.steam.clear();
      this.snow = 0;
    }
  }

  /** Something's in the air that would stutter at the menus' low frame rate. */
  get busy(): boolean {
    return this.cheering > 0 || this.paper.count > 0 || this.second >= 0;
  }

  /** Put somewhere else (back at the start, or another moment of a replay). */
  reset(s: SkierState): void {
    this.clumps.clear();
    this.puffs.clear();
    this.paper.clear();
    this.critters?.reset();
    this.snow = this.cheering = this.tired = 0;
    this.seenCrashes = s.crashes;
    this.seenLand = s.landTick;
    this.wasFinished = s.finished;
    this.second = -1;
  }

  /** A new best: confetti from both sides of the finish. */
  celebrate(): void {
    this.cannons(LIFE.confetti.count);
    this.second = LIFE.confetti.secondAt;
    this.sound.roar();
  }

  update(dt: number, k: LifeInput): void {
    const { state: s, x, z } = k;
    this.t += dt;
    this.view.at(x, z, k.camera.position);
    this.camera = k.camera;
    if (dt > 0) {
      if (k.watched) {
        this.brush(k);
        this.shed(dt, k);
      }
      if (this.share > 0) {
        this.cover(dt, k);
        this.breathe(dt, k);
      }
      if (this.second >= 0 && !k.covered && (this.second -= dt) < 0) this.shower(k);
    }
    this.crowd(dt, k);
    if (this.share > 0) this.critters?.update(dt, this.t, k.watched ? x : NaN, k.y, k.watched ? z : NaN, s.started ? k.speed : 0, s.vx, s.vz);
    this.dust.update(dt, this.share, k.camera, s.started && k.watched ? s.vx : 0, s.started && k.watched ? s.vz : 0);
    this.view.trees.update(dt);
    this.view.poles.update(dt);
    this.clumps.update(dt);
    this.paper.update(dt);
    this.puffs.update(dt);
    this.steam.update(dt);
  }
  private camera: THREE.Camera | null = null;

  /** Volume and side of something at (x, z), from the camera. */
  private hear(x: number, z: number, far: number, play: (k: number, pan: number) => void): void {
    const c = this.camera;
    if (!c) return;
    const dx = x - c.position.x, dz = z - c.position.z, d = Math.hypot(dx, dz);
    if (d > far) return;
    this.right.setFromMatrixColumn(c.matrixWorld, 0);
    play((1 - d / far) ** 1.3, ((dx * this.right.x + dz * this.right.z) / (d || 1)) * 0.8);
  }

  private clump(x: number, y: number, z: number, vx: number, vy: number, vz: number, big = 1): void {
    this.clumps.add(x, y, z, vx, vy, vz, between(LIFE.clumps.size) * big, between(LIFE.clumps.life));
  }
  /** Snow thrown up from the ground. */
  private burst(x: number, y: number, z: number, n: number, up: number): void {
    if (this.share <= 0) return;
    for (let i = 0; i < n * this.share; i++) {
      const a = Math.random() * 6.3, out = 0.5 + Math.random() * 1.3;
      this.clump(x + Math.sin(a) * 0.25, y, z + Math.cos(a) * 0.25, Math.sin(a) * out, up * (0.6 + Math.random()), Math.cos(a) * out, 0.55);
    }
  }

  /** Snow coming down off a tree. vx, vz: dragged along by whoever brushed it. */
  private drop(t: TreeSpot, n: number, vx: number, vz: number): void {
    const count = Math.round(n * this.share * t.snow);
    if (count <= 0) return;
    const top = Math.min(t.h, 9);
    for (let i = 0; i < count; i++) {
      const up = 0.25 + 0.7 * Math.random(), a = Math.random() * 6.3, r = t.r * (1.05 - up) * (0.5 + 0.5 * Math.random()) * 1.1;
      this.clump(t.x + Math.sin(a) * r, t.y + top * up, t.z + Math.cos(a) * r, vx * Math.random() + Math.sin(a) * 0.7, -Math.random() * 0.8, vz * Math.random() + Math.cos(a) * 0.7);
    }
    for (let i = 0; i < Math.min(5, 1 + count / 8); i++) {
      const a = Math.random() * 6.3, up = 0.3 + 0.5 * Math.random(), r = t.r * (1 - up) * 0.8;
      this.puffs.add(t.x + Math.sin(a) * r, t.y + top * up, t.z + Math.cos(a) * r, vx * 0.3 + Math.sin(a) * 0.6, -0.9, vz * 0.3 + Math.cos(a) * 0.6, 0.25, 0.75 + Math.random() * 0.5, 1 + Math.random() * 0.5);
    }
  }

  /** Trees and poles you pass or hit. */
  private brush(k: LifeInput): void {
    const T = LIFE.trees, P = LIFE.poles, { state: s, x, z, speed } = k;
    if (s.crashes > this.seenCrashes) {
      // Into a tree: it shakes hard and everything on it comes down.
      this.seenCrashes = s.crashes;
      let hit: TreeSpot | null = null, best = 3.5;
      this.view.trees.near(x, z, 6, (t) => {
        const d = Math.hypot(t.x - x, t.z - z);
        if (!t.small && d < best) {
          best = d;
          hit = t;
        }
      });
      if (hit) {
        const t: TreeSpot = hit;
        t.shaken = this.t;
        this.view.trees.push(t, T.crashLean * Math.min(1, 5 / t.h), t.x - x, t.z - z, T);
        this.drop({ ...t, snow: Math.max(0.55, t.snow) }, T.crashClumps, 0, 0);
        if (this.share > 0) this.sound.snowFall(1);
      }
      if (this.share > 0) this.snow = Math.max(this.snow, LIFE.snowOn.crash);
    } else this.seenCrashes = s.crashes;
    if (!s.started || speed < 2 || s.tumble > 0 || s.falling > 0) return;
    const vx = s.vx, vz = s.vz, pace = Math.min(1, Math.max(0, (speed - T.minSpeed) / (T.fullSpeed - T.minSpeed))), shake = pace ** T.curve;
    const early = speed * T.early;
    this.view.trees.near(x + (vx / speed) * early * 0.5, z + (vz / speed) * early * 0.5, T.gap + early * 0.5 + 2, (t) => {
      const dx = t.x - x, dz = t.z - z, d = Math.hypot(dx, dz);
      if (this.t - t.shaken < T.again || k.y > t.y + Math.min(t.h, 9) + 0.5) return;
      if (t.small) {
        if (d > t.r + 0.35) return;
        t.shaken = this.t;
        this.view.trees.push(t, T.brushLean * (0.12 + 0.88 * shake), vx, vz, T);
        this.drop(t, 12 * (0.15 + 0.85 * shake), vx * 0.35, vz * 0.35);
        return;
      }
      if (pace <= 0) return;
      const ahead = (dx * vx + dz * vz) / speed, beside = Math.abs(dx * vz - dz * vx) / speed; // how near you'll pass
      if (beside - t.r * 0.5 > T.gap || ahead > early || ahead < -2) return;
      t.shaken = this.t;
      const near = Math.min(1, 1 - (beside - t.r * 0.5) / T.gap), hard = shake * near; // mostly your speed
      // Dragged along with you, and away from you.
      this.view.trees.push(t, T.lean * hard * Math.min(1, 7 / t.h), vx / speed + dx / (d || 1), vz / speed + dz / (d || 1), T);
      if (beside > T.snowGap) return;
      this.drop(t, T.clumps * 1.6 * hard, vx * 0.3, vz * 0.3);
      if (this.share > 0 && t.snow > 0.3) this.sound.snowFall(hard * 0.6);
    });
    if (s.airborne) return;
    this.view.poles.near(x, z, P.gap, (i, px, pz) => {
      if (Math.hypot(px - x, pz - z) > P.gap || this.t - (this.poleAt.get(i) ?? -9) < 1) return;
      this.poleAt.set(i, this.t);
      this.view.poles.push(i, P.lean * (0.4 + 0.6 * pace), vx, vz, P);
      this.sound.poleHit(0.4 + 0.6 * pace);
    });
  }

  /** Now and then a tree ahead of you lets some go by itself. */
  private shed(dt: number, k: LifeInput): void {
    if (this.share <= 0 || (this.idleIn -= dt) > 0) return;
    this.idleIn = between(LIFE.trees.idleEvery) / this.share;
    const ahead = 14 + Math.random() * 26 + k.speed * 0.5, a = k.heading + (Math.random() - 0.5) * 1.1;
    const x = k.x + Math.sin(a) * ahead, z = k.z + Math.cos(a) * ahead;
    let pick: TreeSpot | null = null, seen = 0;
    this.view.trees.near(x, z, 9, (t) => {
      if (!t.small && t.snow >= 0.7 && Math.random() < 1 / ++seen) pick = t;
    });
    if (!pick) return;
    this.drop(pick, LIFE.trees.idleClumps, 0, 0);
  }

  /** Snow on you: from powder and crashes, and off again. */
  private cover(dt: number, k: LifeInput): void {
    const S = LIFE.snowOn, { state: s, speed } = k, was = this.snow;
    const pace = Math.min(1, speed / 25), up = s.tumble === 0 && s.falling === 0;
    if (k.powder && up && !s.airborne && s.started && !s.finished && this.snow < S.powder) this.snow = Math.min(S.powder, this.snow + S.powderRate * pace * dt);
    else if (up) this.snow = Math.max(0, this.snow - (S.fade + S.fadeFast * pace) * dt);
    if (s.landTick !== this.seenLand) {
      this.seenLand = s.landTick;
      const off = Math.min(this.snow, S.land * Math.min(1, s.landImpact / 8));
      this.snow -= off;
      this.fly(k, Math.round(off * 40));
    }
    if (was > 0.04 && this.snow < was) {
      this.bitsDue += S.bits * was * (0.25 + 0.75 * pace) * this.share * dt;
      const n = Math.floor(this.bitsDue);
      this.bitsDue -= n;
      this.fly(k, n);
    }
  }
  private fly(k: LifeInput, n: number): void {
    const { vx, vz } = k.state;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.3;
      this.clump(k.x + Math.sin(a) * 0.25, k.y + 0.4 + Math.random() * 1.2, k.z + Math.cos(a) * 0.25, vx * 0.72 + Math.sin(a) * 0.6, 0.4 + Math.random(), vz * 0.72 + Math.cos(a) * 0.6, 0.36);
    }
  }

  private breathe(dt: number, k: LifeInput): void {
    const B = LIFE.breath, { state: s } = k;
    this.tired = Math.max(0, this.tired - dt);
    if (k.speed > B.maxSpeed || s.tumble > 0 || s.falling > 0) return;
    if ((this.breathIn -= dt) > 0) return;
    this.breathIn = this.tired > 0 ? B.tired + (B.every - B.tired) * (1 - this.tired / B.tiredFor) : B.every;
    const fx = Math.sin(k.heading), fz = Math.cos(k.heading);
    for (let i = 0; i < 2; i++) this.steam.add(k.x + fx * (0.34 + i * 0.05), k.y + 1.42, k.z + fz * (0.34 + i * 0.05), s.vx + fx * (0.9 + i * 0.35), 0.12 + i * 0.08, s.vz + fz * (0.9 + i * 0.35), B.size * 0.3, B.size * (1 + i * 0.35), 1.25 + i * 0.2, 1.9);
  }

  private crowd(dt: number, k: LifeInput): void {
    const C = LIFE.crowd, c = this.view.crowd, { state: s } = k, d = Math.hypot(c.x - k.x, c.z - k.z);
    c.lookX = k.x;
    c.lookZ = k.z;
    if (!this.ready && s.started && c.count > 3 && d < C.hear * 4) {
      this.ready = true;
      this.sound.prepareFans();
    }
    if (s.finished && !this.wasFinished) {
      this.cheering = C.afterFinish;
      this.tired = LIFE.breath.tiredFor;
      if (c.count > 3 && k.watched && !s.voided) this.sound.cheer();
    }
    this.wasFinished = s.finished;
    this.cheering = Math.max(0, this.cheering - dt);
    const near = Math.max(0, 1 - d / C.hear), coming = s.started && !s.finished ? near ** 1.4 : 0;
    c.wild = Math.max(C.calm, coming, this.cheering > 0 ? 0.35 + 0.65 * Math.min(1, this.cheering / 3) : 0);
    // Cowbells: a few hands shaking away, quicker and louder as you come.
    if (dt <= 0 || c.count < 4 || !s.started || (!this.cheering && coming <= 0.02)) return;
    if ((this.bellIn -= dt) > 0) return;
    const loud = Math.max(coming, this.cheering > 0 ? 0.6 * Math.min(1, this.cheering / 3) : 0);
    this.bellIn = (0.07 + Math.random() * 0.13) / (0.5 + loud);
    this.hear(c.x, c.z, C.hear, (v, pan) => this.sound.cowbell(loud * (0.35 + 0.65 * v) * (0.5 + 0.5 * Math.random()), pan * 0.5 + (Math.random() - 0.5) * 0.9));
  }

  /** The second round, once you can see it: shot up on both sides of you, so it comes down all around. */
  private shower(k: LifeInput): void {
    const C = LIFE.confetti;
    this.sound.confetti();
    const rx = Math.cos(k.heading), rz = -Math.sin(k.heading);
    for (let i = 0; i < C.second * Math.max(0.35, this.share); i++) {
      const side = i % 2 ? 1 : -1, out = side * (3 + Math.random() * 2.5), along = (Math.random() - 0.5) * 7, inward = -side * (1 + Math.random() * 5);
      this.paper.add(k.x + rx * out + rz * along, k.y + 0.6, k.z + rz * out - rx * along, rx * inward, 8 + Math.random() * 6, rz * inward, C.size * 0.42 * (0.75 + Math.random() * 0.6), between(C.life), CONFETTI[Math.floor(Math.random() * CONFETTI.length)]);
    }
  }

  private cannons(n: number): void {
    const C = LIFE.confetti, f = this.world.track.finish, half = this.world.zones.halfWidth(this.world.track.finishS) + 1;
    this.sound.confetti();
    for (const side of [-1, 1]) {
      const x = f.x + f.dz * half * side, z = f.z - f.dx * half * side, y = this.world.height(x, z) + 1.2;
      for (let i = 0; i < (n / 2) * Math.max(0.35, this.share); i++) {
        const inward = between(C.in), along = (Math.random() - 0.25) * 9;
        this.paper.add(x, y, z, -f.dz * side * inward + f.dx * along, between(C.up), f.dx * side * inward + f.dz * along, C.size * (0.75 + Math.random() * 0.6), between(C.life), CONFETTI[Math.floor(Math.random() * CONFETTI.length)]);
      }
    }
  }
}
