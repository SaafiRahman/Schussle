// The bunny hill's coach: one lesson at a time, shown when you reach its stretch of the course
// (track.lessons) and ticked off when you've done it. When a lesson needs a key you haven't
// pressed yet, time slows down for a moment so there's time to read.
import { COACH } from './config.ts';
import { firstKey } from './keybinds.ts';
import { INPUT, type SkierState } from './sim/skier.ts';
import type { Track } from './track/types.ts';

interface Lesson {
  id: string;
  name: string; // in the list at the end
  title: string;
  keys: string; // what to press: keyboard …
  touch: string; // … and touch
  text: string;
  /** Progress 0 … 1 (1 = learned), called every tick while it's the current lesson. */
  tick(c: Counters, s: SkierState, mask: number): number;
  needsKey: boolean; // slow down until they press something for it
}
interface Counters { left: number; right: number; tuck: number; carve: number; gates: number; air: boolean }

const key = (k: string) => `<kbd>${k}</kbd>`;
const both = (a: number, b: number) => (Math.min(1, a) + Math.min(1, b)) / 2;
const LESSONS: Lesson[] = [
  {
    id: 'steer', name: 'Steer', title: 'Steer', needsKey: false,
    get keys() { return `Hold ${key(firstKey('left'))} then ${key(firstKey('right'))}`; }, touch: 'Hold <b>◀</b> then <b>▶</b>',
    text: 'Pointing straight down the hill is fastest.',
    tick: (c) => both(c.left / COACH.steerTime, c.right / COACH.steerTime),
  },
  {
    id: 'gates', name: 'Ski the gates', title: 'Ski through the gates', needsKey: false,
    get keys() { return `Missed one? ${key(firstKey('respawn'))} takes you back`; }, touch: 'Missed one? Tap <b>⌫</b> to go back',
    text: 'Every gate counts: a run with a missed gate gets no time.',
    tick: (c) => c.gates / 2,
  },
  {
    id: 'tuck', name: 'Tuck', title: 'Tuck for speed', needsKey: true,
    get keys() { return `Hold ${key(firstKey('tuck'))}`; }, touch: 'Hold <b>Tuck</b>',
    text: 'Great on straights. You turn much wider, so let go before a bend.',
    tick: (c) => c.tuck / COACH.tuckTime,
  },
  {
    id: 'carve', name: 'Carve', title: 'Carve tight bends', needsKey: true,
    get keys() { return `Hold ${key(firstKey('carve'))} and ${key(firstKey('left'))} or ${key(firstKey('right'))}`; }, touch: 'Hold <b>Carve</b> and <b>◀</b> or <b>▶</b>',
    text: 'You turn sharply but lose speed, so only as long as you need it.',
    tick: (c) => c.carve / COACH.carveTime,
  },
  {
    id: 'jump', name: 'Jump', title: 'Hit the ramp', needsKey: false,
    keys: 'Aim for the middle', touch: 'Aim for the middle',
    text: 'More time in the air means a bigger speed boost when you land.',
    tick: (c, s) => (c.air && !s.airborne && s.tumble === 0 ? 1 : 0),
  },
];

export interface Coach {
  /** New run. */
  reset(): void;
  /** Every tick of a run. along = how far down the route you are (m). */
  tick(s: SkierState, mask: number, along: number): void;
  /** How fast time runs now (1 = normal). */
  pace(dt: number): number;
  /** The lessons, learned or not, for the finish screen. */
  results(): { name: string; done: boolean }[];
}

/** onDone: a lesson was just learned (play a sound). */
export function setupCoach(el: HTMLElement, track: Track, onDone: () => void, onSkip: () => void): Coach {
  const stops = track.lessons ?? [];
  const done = new Set<string>();
  let c: Counters;
  let current = -1; // index in stops
  let shownAt = 0; // seconds (real time) this lesson has been up
  let pace = 1;
  let pressed = false;
  let stuck = 0; // ticks at a crawl

  el.innerHTML = '<div class="coach-top"><span class="coach-pips"></span><button class="coach-skip" type="button">Skip</button></div>' +
    '<b class="coach-title"></b><span class="coach-do keys-only"></span><span class="coach-do touch-only"></span><span class="coach-text"></span><div class="coach-bar"><i></i></div>' +
    `<div class="coach-stuck"><b>Stuck?</b><span class="keys-only">Press <kbd data-key="respawn">${firstKey('respawn')}</kbd> to go back</span><span class="touch-only">Tap <b>⌫</b> to go back</span></div>`;
  const q = (sel: string) => el.querySelector<HTMLElement>(sel)!;
  q('.coach-skip').addEventListener('click', onSkip);

  const lessonAt = (i: number) => LESSONS.find((l) => l.id === stops[i]?.id);
  function show(i: number): void {
    current = i;
    shownAt = 0;
    pressed = false;
    const l = lessonAt(i);
    el.classList.remove('done', 'in');
    void el.offsetWidth; // restart the entrance
    el.classList.add('in');
    q('.coach-title').textContent = l?.title ?? "That's everything!";
    q('.coach-do.keys-only').innerHTML = l?.keys ?? 'Cross the finish line';
    q('.coach-do.touch-only').innerHTML = l?.touch ?? 'Cross the finish line';
    q('.coach-text').textContent = l?.text ?? '';
    q('.coach-bar').hidden = !l;
    bar(0);
    pips();
  }
  const bar = (f: number) => (q('.coach-bar i').style.width = `${Math.round(100 * Math.min(1, f))}%`);
  const pips = () => (q('.coach-pips').innerHTML = LESSONS.map((l) => `<i class="${done.has(l.id) ? 'done' : l.id === stops[current]?.id ? 'on' : ''}"></i>`).join(''));

  return {
    reset() {
      c = { left: 0, right: 0, tuck: 0, carve: 0, gates: 0, air: false };
      done.clear();
      pace = 1;
      stuck = 0;
      el.classList.remove('stuck');
      show(0);
    },
    tick(s, mask, along) {
      // Crawling (not just setting off): show the way back.
      stuck = s.tick > 180 && Math.hypot(s.vx, s.vz) < COACH.stuckSpeed ? stuck + 1 : 0;
      el.classList.toggle('stuck', stuck > COACH.stuckTime);
      // The next stretch brings the next lesson, learned or not (R starts over).
      const next = stops.findIndex((l, i) => i > current && along >= l.s);
      if (next > current) {
        Object.assign(c, { left: 0, right: 0, tuck: 0, carve: 0, air: false });
        show(next);
      }
      const l = lessonAt(current);
      if (!l || done.has(l.id)) return;
      const left = (mask & INPUT.LEFT) !== 0, right = (mask & INPUT.RIGHT) !== 0, carve = (mask & INPUT.CARVE) !== 0;
      if (left && !right) c.left++;
      if (right && !left) c.right++;
      if (mask & INPUT.TUCK) c.tuck++;
      if (carve && left !== right) c.carve++;
      if (s.airborne && s.airTicks > 12) c.air = true;
      c.gates = s.nextGate;
      if ((l.id === 'tuck' && c.tuck > 0) || (l.id === 'carve' && c.carve > 0)) pressed = true;
      const f = l.tick(c, s, mask);
      bar(f);
      if (f >= 1) {
        done.add(l.id);
        el.classList.add('done');
        pips();
        onDone();
      }
    },
    pace(dt) {
      shownAt += dt;
      const l = lessonAt(current);
      const slow = !!l?.needsKey && !pressed && shownAt < COACH.slowTime;
      pace += ((slow ? COACH.slowPace : 1) - pace) * (1 - Math.exp(-dt / 0.12)); // eases in and out
      return pace;
    },
    results: () => LESSONS.map((l) => ({ name: l.name, done: done.has(l.id) })),
  };
}
