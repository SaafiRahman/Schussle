// Personal best for today's track, saved on this device (localStorage, wrapped in try/catch:
// private browsing or blocked storage just means no saved best). Includes the run's inputs, so
// it can be replayed (ghost, watch replay).
import type { Track } from './track/types.ts';
import type { Loadout } from './cosmetics.ts';

export interface Best {
  time: number; // finish time (s)
  splits: number[]; // split times of that run (s)
  inputs?: number[]; // the run's per-tick inputs, run-length encoded (sim/replay.ts); missing = no replay
  loadout?: Loadout; // what the skier wore on that run (its ghost wears it too)
  device?: 'pc' | 'mobile'; // what it was played on (the leaderboard shows it)
  posted?: boolean; // accepted by the online leaderboard (if not, it's posted again later)
}

// Keyed by date + seed + reroll, so a rerolled track starts fresh.
// Storage keys keep the game's old name (Skidle) so saved bests and settings survive the rename.
const key = (t: Track) => `skidle.best.${t.date}.${t.seed}.${t.reroll}`;

export function loadBest(track: Track): Best | null {
  try {
    const raw = localStorage.getItem(key(track));
    if (!raw) return null;
    const b = JSON.parse(raw) as Best;
    return typeof b.time === 'number' && Array.isArray(b.splits) ? b : null;
  } catch {
    return null;
  }
}

export function saveBest(track: Track, best: Best): void {
  try {
    localStorage.setItem(key(track), JSON.stringify(best));
  } catch {
    /* storage blocked or full: keep the best for this session only */
  }
}
