// Whether the game runs in slow motion: someone can slow a page's clock down to get more time to react. The game's clock
// is held against two others while you ski: when the browser stamps an event, and the time of day. Whichever of those
// went furthest is the real one. A slow computer isn't slow motion: its frames are far apart, but the clocks agree.
import { CLOCK_GUARD } from './config.ts';

export class ClockGuard {
  private game = 0; // ms of skiing by the game's clock …
  private stamps = 0; // … and by the others
  private day = 0;
  private last: [number, number, number] | null = null;

  /** A new run. */
  reset(): void {
    this.game = this.stamps = this.day = 0;
    this.last = null;
  }

  /** Every frame. now: the frame's time, as the game sees it. on: skiing right now (not paused, not at the start). */
  frame(now: number, on: boolean, stamp = new Event('x').timeStamp, day = Date.now()): void {
    const was = this.last;
    this.last = on ? [now, stamp, day] : null;
    if (!on || !was) return;
    const by = [now - was[0], stamp - was[1], day - was[2]];
    if (by.some((ms) => ms > CLOCK_GUARD.gap * 1000 || ms < -5)) return;
    this.game += by[0];
    this.stamps += by[1];
    this.day += by[2];
  }

  /** This run was skied in slow motion. */
  get slow(): boolean {
    const real = Math.max(this.stamps, this.day);
    return real > CLOCK_GUARD.after * 1000 && this.game / real < CLOCK_GUARD.slow;
  }
}
