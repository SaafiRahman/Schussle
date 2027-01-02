// Graphics quality: full on a phone or computer that keeps up, less on one that doesn't. Render-only:
// the skiing, the times and the replays are the same at every level.
// Auto watches the frame rate while you ski and goes down a level when it stays low. If going all the way
// down doesn't help (a phone in battery saver shows 30 frames a second whatever is drawn), it goes back
// up and leaves it alone. Every change is one the graphics chip can take mid-run: no shader is rebuilt.
import { GRAPHICS } from '../config.ts';

export type QualityMode = 'auto' | 'high' | 'medium' | 'low';
const MEDIUM = 1; // the level 'medium' stays at
type Level = (typeof GRAPHICS.levels)[number];
const LOWEST = GRAPHICS.levels.length - 1;
const KEY = 'skidle.graphics'; // the setting
const FOUND = 'skidle.graphicsAuto'; // what auto settled on: "level day"

const read = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k: string, v: string): void => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private mode: for this visit only */
  }
};
const today = () => Math.floor(Date.now() / 86_400_000);

export class Quality {
  mode: QualityMode;
  level = 0;
  private time = 0; // of the stretch being measured (s)
  private frames = 0;
  private slow = 0; // slow stretches in a row
  private from = 0; // the level auto's first step down started at
  private before = 0; // frame rate before auto's first step down (0 = none this visit)
  private settled = false; // auto has tried everything

  private readonly apply: (level: Level) => void;

  constructor(apply: (level: Level) => void) {
    this.apply = apply;
    const m = read(KEY);
    this.mode = m === 'high' || m === 'medium' || m === 'low' ? m : 'auto';
    this.go(this.startLevel());
  }

  /** What the level it's at comes with. */
  get now(): Level {
    return GRAPHICS.levels[this.level];
  }

  set(mode: QualityMode): void {
    this.mode = mode;
    write(KEY, mode);
    if (mode === 'auto') write(FOUND, ''); // chosen again: look afresh
    this.settled = false;
    this.before = this.slow = 0;
    this.rest();
    this.go(this.startLevel());
  }

  /** Call with each frame's real length while skiing. */
  frame(dt: number): void {
    if (this.mode !== 'auto' || this.settled || dt <= 0) return;
    if (dt > GRAPHICS.hiccup) return this.rest(); // came back from another app, not a slow phone
    this.time += dt;
    this.frames++;
    if (this.time < GRAPHICS.stretch) return;
    const fps = this.frames / this.time;
    this.rest();
    if (fps >= GRAPHICS.minFps) {
      this.slow = 0;
      return;
    }
    if (++this.slow < GRAPHICS.slowStretches) return;
    this.slow = 0;
    if (this.level < LOWEST) {
      if (this.before === 0) {
        this.before = fps;
        this.from = this.level;
      }
      this.go(this.level + 1);
      write(FOUND, `${this.level} ${today()}`);
      return;
    }
    // As low as it goes and still slow: was it worth it?
    this.settled = true;
    if (this.before > 0 && fps < this.before * GRAPHICS.worthIt) {
      this.go(this.from);
      write(FOUND, this.from ? `${this.from} ${today()}` : '');
    }
  }

  /** Not skiing: start measuring again from nothing. */
  rest(): void {
    this.time = this.frames = 0;
  }

  private startLevel(): number {
    if (this.mode !== 'auto') return this.mode === 'low' ? LOWEST : this.mode === 'medium' ? MEDIUM : 0;
    const [level, day] = (read(FOUND) ?? '').split(' ').map(Number);
    // Looked at again after a while: the phone may just have been hot that day.
    return level > 0 && level <= LOWEST && today() - day < GRAPHICS.remember ? level : 0;
  }
  private go(level: number): void {
    this.level = level;
    this.apply(GRAPHICS.levels[level]);
  }
}
