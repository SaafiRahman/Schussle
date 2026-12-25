// Emotes: what your skier does after your run and on the podium. No animation files: an emote says where the
// hips, hands, head and feet are at each moment, and EmoteRig works out the arms and legs (so the skis stay
// planted unless they're lifted, in any outfit). The poles stand in the snow meanwhile. Render-only.
import * as THREE from 'three';
import { EMOTE } from '../config.ts';

type V3 = [number, number, number];
/** A moment of an emote, in the skier's space: +x their left, +y up, +z ahead. Metres and radians. */
export interface EmotePose {
  hips: V3; // from standing
  lean: number; // chest forward (+) or back
  side: number; // … and towards their left (+)
  twist: number; // … and turned to their left (+)
  head: V3; // nod down, turn left, tilt left
  handL: V3; // from the shoulder; an arm reaches 0.49
  handR: V3;
  elbowL: V3; // which way the elbow points
  elbowR: V3;
  footL: V3; // from where it stands
  footR: V3;
  tipL: number; // ski tip up
  tipR: number;
  up: number; // the whole skier off the snow
  spin: number; // … turned round
  flip: number; // … over forwards
  squash: number; // flatter (+) or longer (−)
}
export interface Emote { id: string; name: string; length: number; pose(t: number): Partial<EmotePose> }

type Ease = 'in' | 'out' | 'back' | 'line' | 'soft';
type Key<T> = [at: number, value: T, ease?: Ease]; // ease: how it gets there from the one before
const EASES: Record<Ease, (k: number) => number> = {
  line: (k) => k,
  in: (k) => k * k,
  out: (k) => 1 - (1 - k) ** 3,
  soft: (k) => k * k * (3 - 2 * k),
  back: (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2, // a little past it, and back
};
/** Where a value is at time t, going from key to key. */
export function track(t: number, ...keys: Key<number>[]): number;
export function track(t: number, ...keys: Key<V3>[]): V3;
export function track(t: number, ...keys: Key<number | V3>[]): number | V3 {
  let i = 0;
  while (i < keys.length && keys[i][0] <= t) i++;
  if (i === 0) return keys[0][1];
  if (i === keys.length) return keys[i - 1][1];
  const [t0, a] = keys[i - 1], [t1, b, ease] = keys[i], k = EASES[ease ?? 'soft']((t - t0) / (t1 - t0));
  return typeof a === 'number' ? a + ((b as number) - a) * k : (a.map((v, j) => v + ((b as V3)[j] - v) * k) as V3);
}
/** Off the snow from a to b, h metres high. */
const hop = (t: number, a: number, b: number, h: number) => (t > a && t < b ? 4 * h * ((t - a) / (b - a)) * (1 - (t - a) / (b - a)) : 0);

/** 0 → 1 from a to b, there until c, back to 0 at d. */
const part = (t: number, a: number, b: number, c: number, d: number, ease: Ease = 'soft') => (t < b ? EASES[ease](Math.min(1, Math.max(0, (t - a) / (b - a)))) : 1 - EASES.soft(Math.min(1, Math.max(0, (t - c) / (d - c)))));
const to = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** A sine that gets there fast and waits: a sharper dance move. */
const snap = (v: number, soft = 0.12) => (v * Math.sqrt(1 + soft)) / Math.sqrt(v * v + soft);

/** Standing tall between emotes, breathing. */
const REST: EmotePose = {
  hips: [0, 0, 0], lean: 0.03, side: 0, twist: 0, head: [0, 0, 0],
  handL: [0.13, -0.42, 0.1], handR: [-0.13, -0.42, 0.1], elbowL: [0.7, -0.2, -0.7], elbowR: [-0.7, -0.2, -0.7],
  footL: [0, 0, 0], footR: [0, 0, 0], tipL: 0, tipR: 0, up: 0, spin: 0, flip: 0, squash: 0,
};

export const EMOTES: Emote[] = [
  {
    id: 'hop', name: 'Little Hop', length: 1.5,
    pose: (t) => {
      // Everyone's: two happy hops, hands up a bit.
      const on = part(t, 0, 0.2, 1.1, 1.5), dip = Math.max(part(t, 0, 0.14, 0.16, 0.24), part(t, 0.5, 0.6, 0.62, 0.72), part(t, 0.98, 1.06, 1.08, 1.3)), up = hop(t, 0.2, 0.54, 0.13) + hop(t, 0.68, 1.02, 0.13);
      const arms = (out: number): V3 => [out * 0.3, -0.12 + 0.9 * up, 0.14];
      return {
        hips: [0, -0.1 * dip, 0], lean: 0.03 + 0.12 * dip - 0.06 * on, side: 0.08 * Math.sin(t * 6.5) * on, head: [0.08 * dip - 0.1 * on, 0, 0.1 * Math.sin(t * 6.5) * on],
        handL: to(REST.handL, arms(1), on), handR: to(REST.handR, arms(-1), on), elbowL: to(REST.elbowL, [0.7, -0.8, -0.2], on), elbowR: to(REST.elbowR, [-0.7, -0.8, -0.2], on),
        up, tipL: up * 1.2, tipR: up * 1.2, squash: 0.06 * dip - 0.25 * up,
      };
    },
  },
  {
    id: 'fist-pump', name: 'Fist Pump', length: 2.5,
    pose: (t) => ({
      // Wind up low, punch the sky with a jump, then twice more on the way down.
      hips: [track(t, [0, 0], [0.3, 0.05], [0.46, 0, 'out'], [2.5, 0]), track(t, [0, 0], [0.3, -0.17], [0.44, 0.03, 'out'], [0.8, 0], [0.9, -0.13, 'out'], [1.08, 0.02], [1.24, -0.08], [1.4, 0.03, 'back'], [1.56, -0.08], [1.72, 0.03, 'back'], [2.1, 0.02], [2.5, 0]), 0],
      lean: track(t, [0, 0.03], [0.3, 0.36], [0.46, -0.16, 'out'], [0.9, 0.12], [1.08, -0.06], [1.24, 0.14], [1.4, -0.14, 'back'], [1.56, 0.14], [1.72, -0.16, 'back'], [2.1, -0.12], [2.5, 0.03]),
      side: track(t, [0, 0], [0.3, -0.12], [0.46, 0.12, 'out'], [1.24, -0.05], [1.4, 0.1, 'back'], [1.56, -0.05], [1.72, 0.12, 'back'], [2.1, 0.1], [2.5, 0]),
      twist: track(t, [0, 0], [0.3, -0.5], [0.46, 0.3, 'out'], [1.08, 0.1], [1.24, -0.22], [1.4, 0.24, 'back'], [1.56, -0.22], [1.72, 0.26, 'back'], [2.1, 0.2], [2.5, 0]),
      head: [
        track(t, [0, 0], [0.32, 0.3], [0.52, -0.3, 'out'], [0.95, 0.12], [1.28, 0.1], [1.46, -0.2, 'out'], [1.6, 0.08], [1.8, -0.24, 'out'], [2.15, -0.16], [2.5, 0]),
        track(t, [0, 0], [0.32, 0.22], [0.52, -0.12, 'out'], [2.1, -0.05], [2.5, 0]),
        track(t, [0, 0], [0.32, -0.08], [0.52, 0.12, 'out'], [1.8, 0.12], [2.5, 0]),
      ],
      handR: track(t, [0, REST.handR], [0.28, [-0.17, -0.2, -0.05]], [0.42, [-0.2, 0.44, 0.08], 'out'], [0.95, [-0.2, 0.4, 0.08]], [1.24, [-0.12, -0.12, 0.2]], [1.38, [-0.2, 0.44, 0.08], 'out'], [1.56, [-0.12, -0.12, 0.2]], [1.7, [-0.2, 0.45, 0.06], 'out'], [2.12, [-0.2, 0.43, 0.06]], [2.5, REST.handR]),
      elbowR: track(t, [0, REST.elbowR], [0.28, [-0.5, -0.1, -0.9]], [0.44, [-0.9, -0.3, 0.1]], [1.1, [-0.9, -0.4, 0.1]], [1.24, [-0.6, -0.7, -0.4]], [1.38, [-0.9, -0.4, 0.1]], [1.56, [-0.6, -0.7, -0.4]], [1.7, [-0.9, -0.4, 0.1]], [2.1, [-0.9, -0.4, 0.1]], [2.5, REST.elbowR]),
      handL: track(t, [0, REST.handL], [0.3, [0.2, -0.16, 0.3]], [0.5, [0.26, -0.3, -0.08], 'out'], [0.95, [0.24, -0.2, 0.14]], [1.4, [0.24, -0.22, 0.1]], [2.1, [0.22, -0.24, 0.1]], [2.5, REST.handL]),
      elbowL: track(t, [0, REST.elbowL], [0.4, [0.7, -0.3, -0.7]], [2.1, [0.7, -0.3, -0.7]], [2.5, REST.elbowL]),
      up: hop(t, 0.4, 0.86, 0.3),
      footL: [0, track(t, [0.4, 0], [0.56, 0.1, 'out'], [0.78, 0.02], [0.86, 0]), 0],
      footR: [0, track(t, [0.4, 0], [0.6, 0.15, 'out'], [0.8, 0.02], [0.86, 0]), track(t, [0.4, 0], [0.6, -0.08], [0.84, 0])],
      tipL: track(t, [0.4, 0], [0.58, 0.16], [0.86, 0]),
      tipR: track(t, [0.4, 0], [0.6, -0.2], [0.86, 0]),
      squash: track(t, [0, 0], [0.3, 0.07], [0.44, -0.08, 'out'], [0.8, -0.02], [0.92, 0.09, 'out'], [1.1, 0], [2.5, 0]),
    }),
  },
  {
    id: 'wave', name: 'Big Wave', length: 2.8,
    pose: (t) => {
      const on = part(t, 0.1, 0.45, 2.2, 2.7), s = Math.sin((t - 0.4) * 9.5) * on;
      return {
        hips: [0.05 * on + 0.02 * s, 0.012 * Math.abs(s), 0], lean: 0.03 - 0.06 * on, side: 0.12 * on + 0.05 * s, twist: 0.12 * on,
        head: [-0.08 * on, 0.05 * on, 0.16 * on + 0.05 * s],
        handR: to(REST.handR, [-0.27 - 0.13 * s, 0.4, 0.1], on), elbowR: to(REST.elbowR, [-1, -0.5, 0], on),
        handL: to(REST.handL, [0.12, -0.36, 0.12], on), elbowL: to(REST.elbowL, [1, 0, -0.5], on),
        footR: [0, 0.05 * on, -0.02 * on], tipR: -0.12 * on,
      };
    },
  },
  {
    id: 'hype', name: 'Louder!', length: 3,
    pose: (t) => {
      // Scooping the noise out of the crowd, then a hand to the ear.
      const on = part(t, 0, 0.25, 1.75, 1.95), beat = (t * 1.75) % 1, lift = on * (beat < 0.45 ? EASES.out(beat / 0.45) : 1 - EASES.soft((beat - 0.45) / 0.55));
      const ear = part(t, 1.8, 2.1, 2.65, 3), bob = 0.05 * on * lift;
      const scoop = (out: number): V3 => [out * (0.3 + 0.05 * lift), -0.2 + 0.52 * lift, 0.22 - 0.1 * lift];
      return {
        hips: [0.07 * ear, -0.07 * on + bob * 1.6, 0], lean: 0.03 + 0.14 * on - 0.24 * lift + 0.1 * ear, side: 0.2 * ear, twist: -0.12 * ear,
        head: [0.1 * on - 0.32 * lift, -0.25 * ear, 0.2 * ear],
        handL: to(to(REST.handL, scoop(1), on), [0.17, 0.3, -0.02], ear), elbowL: to(to(REST.elbowL, [0.6, -0.8, -0.2], on), [1, 0.1, -0.2], ear),
        handR: to(to(REST.handR, scoop(-1), on), [-0.12, -0.3, 0.08], ear), elbowR: to(to(REST.elbowR, [-0.6, -0.8, -0.2], on), [-1, 0, -0.6], ear),
      };
    },
  },
  {
    id: 'bow', name: 'Take a Bow', length: 3.2,
    pose: (t) => {
      const open = part(t, 0, 0.4, 0.55, 0.95), down = part(t, 0.55, 1.15, 1.8, 2.45), up = part(t, 2.1, 2.55, 2.75, 3.2);
      return {
        hips: [0, -0.05 * down, -0.16 * down], lean: 0.03 - 0.12 * open + 1.12 * down - 0.1 * up, twist: 0.12 * down,
        head: [0.45 * down - 0.12 * open - 0.12 * up, 0, 0],
        handR: to(to(to(REST.handR, [-0.42, 0.18, 0.12], open), [0.24, -0.16, 0.24], down), [-0.36, -0.12, 0.16], up), elbowR: to(REST.elbowR, [-0.8, -0.5, -0.1], Math.max(open, down, up)),
        handL: to(to(to(REST.handL, [0.42, 0.18, 0.12], open), [0.38, 0.14, -0.24], down), [0.36, -0.12, 0.16], up), elbowL: to(REST.elbowL, [0.7, 0.2, -0.6], Math.max(open, down)),
        footR: [0, 0, -0.14 * down],
      };
    },
  },
  {
    id: 'flex', name: 'Flex', length: 3,
    pose: (t) => {
      // Both arms up and squeeze, then the low one from the side.
      const a = part(t, 0.05, 0.4, 1.3, 1.55, 'back'), b = part(t, 1.4, 1.75, 2.6, 3, 'back');
      const sq = 0.5 + 0.5 * Math.sin(t * 13), squeeze = a * sq * 0.045;
      return {
        hips: [0.03 * b, -0.04 * a - 0.08 * b, 0], lean: 0.03 - 0.12 * a + 0.24 * b, side: 0.05 * Math.sin(t * 6.5) * a, twist: 0.55 * b,
        head: [-0.12 * a, 0.5 * Math.sin((t - 0.4) * 5) * a - 0.45 * b, 0.1 * b],
        handL: to(to(REST.handL, [0.27 - squeeze, 0.2 + squeeze, 0.05], a), [-0.06, -0.24, 0.28], b), elbowL: to(to(REST.elbowL, [1, -0.35, 0], a), [1, 0.2, 0.1], b),
        handR: to(to(REST.handR, [-0.27 + squeeze, 0.2 + squeeze, 0.05], a), [0.06, -0.24 - 0.02 * sq, 0.28], b), elbowR: to(to(REST.elbowR, [-1, -0.35, 0], a), [-1, 0.2, 0.1], b),
        squash: -0.03 * a + 0.03 * b,
      };
    },
  },
  {
    id: 'air-guitar', name: 'Air Guitar', length: 3.6,
    pose: (t) => {
      const on = part(t, 0, 0.35, 3.1, 3.6), beat = Math.sin(t * 15), bang = Math.sin(t * 7.5) * on, solo = part(t, 1.7, 2.1, 2.9, 3.2);
      const mill = -(t - 1.7) * 11.5, wheel: V3 = [-0.16, 0.42 * Math.cos(mill), 0.14 + 0.36 * Math.sin(mill)]; // the solo: big circles with the strumming arm
      return {
        hips: [0.03 * bang, -0.1 * on - 0.04 * Math.abs(bang) - 0.05 * solo, 0.06 * solo], lean: 0.03 + 0.1 * on + 0.07 * bang * (1 - solo) - 0.5 * solo, side: 0.12 * on, twist: -0.3 * on,
        head: [on * (0.22 + 0.26 * Math.sin(t * 15 + 0.8)) * (1 - solo) - 0.3 * solo, 0.2 * on, 0.1 * bang],
        handL: to(REST.handL, [0.38 + 0.05 * Math.sin(t * 5) * on, 0.06 + 0.12 * solo, 0.2], on), elbowL: to(REST.elbowL, [0.7, -0.9, 0], on), // on the neck
        handR: to(to(REST.handR, [-0.02 - 0.03 * beat, -0.24 + 0.15 * beat, 0.32], on), wheel, solo), elbowR: to(REST.elbowR, [-1, 0.1, -0.3], on), // strumming
        footL: [0.1 * on, 0.05 * solo, 0.08 * on], tipL: 0.22 * solo, footR: [-0.1 * on, 0, -0.08 * on],
      };
    },
  },
  {
    id: 'dance', name: 'Slope Shuffle', length: 4,
    pose: (t) => {
      // Arms swing across in front and behind while the hips go the other way, then hands in the air.
      const on = part(t, 0, 0.25, 3.7, 4), air = part(t, 2.2, 2.45, 3.6, 3.85), a = Math.sin(t * 10) * on, b = Math.sin(t * 10 - 0.7) * on, bounce = Math.abs(Math.cos(t * 10)) * on;
      const swing = (out: number): V3 => [0.4 * a + out * 0.02, -0.26, (Math.floor((t * 10) / Math.PI + 0.5) % 2 ? out : -out) * 0.25 * Math.abs(a)];
      return {
        hips: [-0.14 * a, -0.09 * on + 0.06 * bounce, 0], lean: 0.05 * on, side: 0.2 * a, twist: 0.22 * b, head: [0.08 * bounce, -0.14 * b, -0.2 * a],
        handL: to(to(REST.handL, swing(1), on), [0.25 + 0.14 * b, 0.36 - 0.1 * bounce, 0.08], air), elbowL: to(REST.elbowL, [0.9, -0.3, -0.2], on),
        handR: to(to(REST.handR, swing(-1), on), [-0.25 + 0.14 * b, 0.36 - 0.1 * bounce, 0.08], air), elbowR: to(REST.elbowR, [-0.9, -0.3, -0.2], on),
        footL: [0, Math.max(0, a) * 0.11, 0], tipL: Math.max(0, a) * 0.16, footR: [0, Math.max(0, -a) * 0.11, 0], tipR: Math.max(0, -a) * 0.16,
      };
    },
  },
  {
    id: 'backflip', name: 'Backflip', length: 2.6,
    pose: (t) => {
      const wind = part(t, 0, 0.36, 0.4, 0.5), tuck = part(t, 0.52, 0.68, 0.95, 1.14), land = part(t, 1.16, 1.28, 1.34, 1.7), win = part(t, 1.45, 1.75, 2.2, 2.6, 'back'), swing = part(t, 0.38, 0.52, 0.6, 0.72);
      const arms = (out: number): V3 => to(to(to(to(to([out * 0.13, -0.42, 0.1], [out * 0.2, -0.3, -0.3], wind), [out * 0.16, 0.44, 0.12], swing), [out * 0.12, -0.28, 0.34], tuck), [out * 0.4, -0.02, 0.2], land), [out * 0.3, 0.38, 0.04], win);
      return {
        hips: [0, -0.24 * wind - 0.2 * land + 0.02 * win, -0.05 * wind - 0.06 * land], lean: 0.03 + 0.5 * wind + 0.3 * tuck + 0.42 * land - 0.16 * win,
        head: [0.1 * wind - 0.2 * swing + 0.2 * tuck - 0.18 * win, 0, 0],
        handL: arms(1), handR: arms(-1), elbowL: to(REST.elbowL, [0.9, -0.3, -0.1], Math.max(tuck, win)), elbowR: to(REST.elbowR, [-0.9, -0.3, -0.1], Math.max(tuck, win)),
        up: hop(t, 0.46, 1.18, 0.95), flip: -Math.PI * 2 * EASES.soft(Math.min(1, Math.max(0, (t - 0.5) / 0.64))),
        footL: [0, 0.27 * tuck, 0.1 * tuck], footR: [0, 0.27 * tuck, 0.1 * tuck], tipL: 0.35 * tuck, tipR: 0.35 * tuck,
        squash: 0.08 * wind - 0.07 * swing + 0.1 * land,
      };
    },
  },
  // --- Dances everyone knows (user, 2026-12-25).
  {
    id: 'six-seven', name: 'Six Seven', length: 3.4,
    pose: (t) => {
      // Palms up, weighing one against the other.
      const on = part(t, 0, 0.3, 3, 3.4), s = snap(Math.sin(t * 8.5), 0.5) * on;
      const palm = (out: number): V3 => [out * 0.2, -0.12 + out * 0.2 * s, 0.32];
      return {
        hips: [0.03 * s, -0.03 * on + 0.015 * Math.abs(s), 0], lean: 0.03 - 0.06 * on, side: -0.09 * s, head: [-0.05 * on, 0, 0.12 * s],
        handL: to(REST.handL, palm(1), on), handR: to(REST.handR, palm(-1), on), elbowL: to(REST.elbowL, [0.6, -0.9, -0.3], on), elbowR: to(REST.elbowR, [-0.6, -0.9, -0.3], on),
      };
    },
  },
  {
    id: 'robot', name: 'Robot', length: 4.2,
    pose: (t) => {
      // Elbows stuck out, forearms like clock hands, everything in ticks: move, stop, move.
      const on = part(t, 0, 0.2, 3.9, 4.2), at = Math.max(0, t - 0.2) / 0.42, n = Math.floor(at), k = EASES.out(Math.min(1, (at - n) / 0.38));
      const tick = (list: number[]) => list[n % list.length] + (list[(n + 1) % list.length] - list[n % list.length]) * k;
      const jolt = 0.02 * Math.sin(Math.min(1, (at - n) / 0.5) * Math.PI) * on;
      // a forearm's angle: 1 up, 0 ahead, −1 down
      const arm = (out: number, v: number): V3 => [out * 0.25, 0.25 * Math.sin((v * Math.PI) / 2), 0.03 + 0.25 * Math.cos((v * Math.PI) / 2)];
      const elbow = (out: number, v: number): V3 => [out, -Math.sin((v * Math.PI) / 2), -Math.cos((v * Math.PI) / 2)];
      const l = tick([1, -1, -1, 1, 0, 0, 1, -1]), r = tick([-1, 1, -1, 1, 0, 1, 0, -1]);
      return {
        hips: [0, -0.03 * on - jolt, 0], lean: 0.03 + on * tick([0, 0, 0.18, 0, 0, 0.1, 0.1, 0]), side: on * tick([0, 0.1, -0.1, 0, 0, 0, 0, 0]), twist: on * tick([0, 0.3, 0.3, 0, -0.35, -0.35, 0, 0]), head: [0, on * tick([0.4, -0.4, 0, 0.4, 0.4, -0.4, 0, 0]), on * tick([0, 0, 0.2, 0, 0, 0, -0.2, 0])],
        handL: to(REST.handL, arm(1, l), on), handR: to(REST.handR, arm(-1, r), on), elbowL: to(REST.elbowL, elbow(1, l), on), elbowR: to(REST.elbowR, elbow(-1, r), on),
      };
    },
  },
  {
    id: 'giddy-up', name: 'Giddy Up', length: 4.4,
    pose: (t) => {
      // Riding: wrists crossed on the reins, trotting; then a lasso overhead.
      const on = part(t, 0, 0.25, 4.05, 4.4), rope = part(t, 2.1, 2.4, 3.8, 4.1), w = t * 10, trot = Math.abs(Math.sin(w)) * on, l = Math.max(0, Math.sin(w)) * on, r = Math.max(0, -Math.sin(w)) * on, a = t * 13;
      const rein = (out: number): V3 => [-out * 0.17, -0.2 + 0.08 * trot, 0.34];
      return {
        hips: [0, -0.15 * on + 0.08 * trot, -0.05 * on], lean: 0.03 + 0.12 * on - 0.08 * trot, side: 0.07 * (r - l), twist: 0.1 * (l - r) - 0.12 * rope, head: [0.1 * trot - 0.1 * on, 0, 0.05 * (r - l)],
        handL: to(REST.handL, rein(1), on), elbowL: to(REST.elbowL, [0.9, -0.5, -0.2], on),
        handR: to(to(REST.handR, rein(-1), on), [-0.2 + 0.15 * Math.cos(a), 0.42, 0.02 + 0.15 * Math.sin(a)], rope), elbowR: to(to(REST.elbowR, [-0.9, -0.5, -0.2], on), [-1, -0.2, 0], rope),
        footL: [0.09 * on, 0.13 * l, 0], footR: [-0.09 * on, 0.13 * r, 0], tipL: 0.12 * l, tipR: 0.12 * r,
      };
    },
  },
];
/** What a player does who never picked one, and the choice to do nothing. */
export const FREE_EMOTE = 'hop', NO_EMOTE = 'none';
/** To try one without owning it (dev only; all of them at once: /replay/emotes.html): ?emote=backflip, or ?emote=flex,bow,wave for 1st, 2nd and 3rd. */
export const emoteTry = (place = 0): string | null => {
  const ids = import.meta.env.DEV ? new URLSearchParams(location.search).get('emote')?.split(',') : null;
  return ids?.[Math.min(place, ids.length - 1)] ?? null;
};
export const emoteOf = (id: string): Emote | null => EMOTES.find((e) => e.id === id) ?? null;

/** Which emote, and how far into it. turn: radians the skier hops round first, to face the camera. */
export interface EmoteState { id: string; t: number; turn: number; still?: boolean }

const quat = () => new THREE.Quaternion(), vec = () => new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);
const UPPER = { arm: 0.24, leg: 0.36 }, LOWER = { arm: 0.25, leg: 0.36 }; // metres, as modelled

export class EmoteRig {
  private readonly bone = new Map<string, THREE.Object3D>();
  private readonly ankle: Record<string, THREE.Quaternion> = {}; // how the feet stand
  private readonly foot: Record<string, THREE.Vector3> = {};
  private readonly e = new THREE.Euler();
  private readonly m = new THREE.Matrix4();
  private readonly a = vec(); private readonly b = vec(); private readonly c = vec(); private readonly d = vec();
  private readonly q = quat(); private readonly q2 = quat(); private readonly chest = quat(); private readonly head = quat();
  private readonly at = vec();
  private readonly spin: THREE.Object3D;

  /** bones: in their skiing stance, which says where the feet are. */
  constructor(bones: THREE.Object3D[], spin: THREE.Object3D) {
    this.spin = spin;
    for (const b of bones) this.bone.set(b.name, b);
    spin.updateWorldMatrix(true, true);
    const inv = spin.matrixWorld.clone().invert(), s = vec();
    for (const side of ['L', 'R']) this.m.multiplyMatrices(inv, this.bone.get(`ankle_${side}`)!.matrixWorld).decompose((this.foot[side] = vec()), (this.ankle[side] = quat()), s);
  }

  /** The emote's pose at its time, resting before and after it, over and over. */
  private pose(s: EmoteState): EmotePose {
    const e = emoteOf(s.id), t = s.t - EMOTE.turn;
    const breathe = Math.sin(s.t * 2.4), rest: EmotePose = { ...REST, hips: [0, 0.006 * breathe, 0], lean: REST.lean - 0.015 * breathe };
    if (!e || t < 0 || s.still) return rest;
    const at = t % (e.length + EMOTE.rest);
    return at < e.length ? { ...rest, ...e.pose(at) } : rest;
  }

  /** Lay the emote over the pose the bones are in, `weight` (0 … 1) of the way. */
  apply(s: EmoteState, weight: number): void {
    const p = this.pose(s), { e, q, spin } = this;
    // Turning to the camera: a small hop.
    const k = Math.min(1, s.t / EMOTE.turn), turning = Math.abs(s.turn) > 0.05;
    const yaw = s.turn * EASES.soft(k) + p.spin, up = p.up + (turning ? hop(k, 0.08, 0.92, EMOTE.turnHop) : 0);
    const mid = 0.85, over = q.setFromEuler(e.set(p.flip, yaw, 0, 'YXZ'));
    spin.position.copy(this.a.set(0, -mid, 0).applyQuaternion(over)).add(this.b.set(0, mid + up, 0)).multiplyScalar(weight);
    if (Math.abs(p.flip) < 1e-4) spin.position.set(0, up * weight, 0);
    spin.quaternion.identity().slerp(over, weight);
    spin.scale.set(1 + p.squash * 0.5 * weight, 1 - p.squash * weight, 1 + p.squash * 0.5 * weight);

    const crouch = turning ? -0.1 * Math.sin(Math.PI * Math.min(1, k / 0.16)) * (k < 0.16 ? 1 : 0) - 0.09 * Math.sin(Math.PI * Math.min(1, Math.max(0, (s.t / EMOTE.turn - 0.9) / 0.35))) : 0;
    this.chest.setFromEuler(e.set(p.lean, p.twist, -p.side, 'YXZ'));
    const pelvis = this.at.set(p.hips[0], EMOTE.stand + p.hips[1] + crouch, -0.03 - Math.sin(p.lean) * 0.12 + p.hips[2]);
    this.set('pelvis', pelvis, this.chest, null, weight);
    this.head.setFromEuler(e.set(p.head[0], p.head[1] + p.twist * 0.35, -p.head[2], 'YXZ'));
    this.set('neck', null, this.head, this.chest, weight);
    for (const side of ['L', 'R'] as const) {
      const out = side === 'L' ? 1 : -1;
      const hand = side === 'L' ? p.handL : p.handR, elbow = side === 'L' ? p.elbowL : p.elbowR;
      this.limb('arm', `shoulder_${side}`, `elbow_${side}`, this.a.set(0, 0, 0), this.b.fromArray(hand), this.c.fromArray(elbow), weight);
      const f = side === 'L' ? p.footL : p.footR, tip = side === 'L' ? p.tipL : p.tipR;
      const hip = this.a.set(0.09 * out, 0, 0).applyQuaternion(this.chest).add(pelvis);
      const ankle = this.b.copy(this.foot[side]);
      ankle.x += f[0]; ankle.y += f[1]; ankle.z += f[2];
      const shin = this.limb('leg', `hip_${side}`, `knee_${side}`, hip, ankle, this.c.set(0.12 * out, 0.1, 1), weight);
      this.set(`ankle_${side}`, null, this.q2.setFromAxisAngle(X, -tip).multiply(this.ankle[side]), shin, weight);
    }
    this.plant(Math.min(1, s.t / EMOTE.plant), weight);
  }

  /** Bend an arm or a leg from `from` so its end is at `to`, the joint towards `hint`. Returns the lower half's rotation. */
  private limb(kind: 'arm' | 'leg', upper: string, lower: string, from: THREE.Vector3, to: THREE.Vector3, hint: THREE.Vector3, weight: number): THREE.Quaternion {
    const l1 = UPPER[kind], l2 = LOWER[kind], arm = kind === 'arm';
    const way = this.d.subVectors(to, from), far = Math.min(way.length(), (l1 + l2) * 0.998);
    way.normalize();
    hint.addScaledVector(way, -hint.dot(way)).normalize();
    const along = (l1 * l1 - l2 * l2 + far * far) / (2 * far), off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const u = vec().copy(way).multiplyScalar(along).addScaledVector(hint, off), w = vec().copy(way).multiplyScalar(far).sub(u);
    u.normalize();
    w.normalize();
    const hinge = vec().crossVectors(hint, way).normalize(); // elbows bend one way, knees the other
    if (!arm) hinge.negate();
    const turn = (y: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(this.m.makeBasis(hinge, y, vec().crossVectors(hinge, y)));
    const qu = turn(u), ql = turn(w);
    if (arm) qu.premultiply(this.chest), ql.premultiply(this.chest); // (hands are told in the chest's space)
    this.set(upper, null, qu, this.chest, weight);
    this.set(lower, null, ql, qu, weight);
    return ql;
  }

  /** The poles stand in the snow on either side, wherever the hands go. k: how far they've got there. */
  private plant(k: number, weight: number): void {
    this.spin.updateMatrix();
    this.spin.parent!.updateWorldMatrix(true, false);
    for (const [side, out] of [['L', 1], ['R', -1]] as const) {
      const hand = this.bone.get(`hand_${side}`);
      if (!hand?.parent) continue;
      hand.parent.updateWorldMatrix(true, false);
      // Standing at …, leaning out a little, in the root's space → the hand bone's own.
      const q = quat().setFromEuler(new THREE.Euler(Math.PI - 0.12, 0, out * EMOTE.poleLean)), at = vec().set(out * EMOTE.poles[0], EMOTE.poles[1], EMOTE.poles[2]);
      const m = new THREE.Matrix4().compose(at, q, new THREE.Vector3(1, 1, 1)).premultiply(this.spin.parent!.matrixWorld).premultiply(this.m.copy(hand.parent.matrixWorld).invert());
      const p = vec(), r = quat(), s = vec();
      m.decompose(p, r, s);
      const w = EASES.soft(k) * weight;
      hand.position.lerp(p, w);
      hand.quaternion.slerp(r, w);
    }
  }

  /** Give a bone its rotation in the skier's space (inside: its parent's), and place. */
  private set(name: string, at: THREE.Vector3 | null, q: THREE.Quaternion, inside: THREE.Quaternion | null, weight: number): void {
    const b = this.bone.get(name);
    if (!b) return;
    const local = quat().copy(q);
    if (inside) local.premultiply(quat().copy(inside).invert());
    b.quaternion.slerp(local, weight);
    if (at) b.position.lerp(at, weight);
  }
}
