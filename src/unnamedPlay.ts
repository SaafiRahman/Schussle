// Skiing by players who haven't picked a name. Their runs aren't sent (the server keeps runs by name),
// so this only counts them: runs, ticks and finishes, sent when a run ends or the page is left.
import * as online from './net/online.ts';

export interface UnnamedPlay {
  /** A new run starts. */
  begin(): void;
  /** After each sim tick of your run. */
  tick(finished: boolean): void;
  /** Send what's been counted. leaving: the page may be closing. */
  send(leaving?: boolean): void;
}

/** counts: whether the player has no name and this run would count with one. */
export function setupUnnamedPlay(day: string, counts: () => boolean): UnnamedPlay {
  let runs = 0, ticks = 0, finishes = 0; // not sent yet
  let on: boolean | null = null; // whether this run counts (decided at its first tick)
  return {
    begin() {
      on = null;
    },
    tick(finished) {
      if (on === null && (on = counts())) runs++;
      if (!on) return;
      ticks++;
      if (finished) finishes++;
    },
    send(leaving = false) {
      if (!ticks) return;
      const r = runs, t = ticks, f = finishes;
      runs = ticks = finishes = 0;
      void online.logUnnamed(day, r, t, f, leaving).then((ok) => {
        if (ok) return;
        runs += r; // again with the next ones
        ticks += t;
        finishes += f;
      });
    },
  };
}
