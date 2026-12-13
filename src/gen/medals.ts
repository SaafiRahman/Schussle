// Medal times for a track, from the bot (see GEN.medals). Used by the generator for new tracks
// and by scripts/medals.ts to add medals to track files made before medals existed.
import { GEN } from './genConfig.ts';
import { runBotClean } from './bot.ts';
import { createWorld } from '../sim/world.ts';
import type { Medals, Track } from '../track/types.ts';

/** botTime: the bot's clean run on the main route; saves: seconds each shortcut saves it. */
export function medalTimes(botTime: number, saves: number[]): Medals {
  const M = GEN.medals;
  const saved = saves.reduce((a, s) => a + Math.max(0, s), 0);
  const long = Math.min(1, Math.max(0, (botTime - M.cutFrom) / (M.cutFull - M.cutFrom)));
  const cut = long * (M.cutPlain + (M.cutShortcuts - M.cutPlain) * Math.min(1, saved / M.cutSaved));
  const base = botTime - saved * (1 - M.shortcutAllowance);
  const round = (t: number) => Math.round(Math.ceil(t / M.round - 1e-9) * M.round * 1000) / 1000; // up, to 0.1 s
  // Silver takes half the cut and bronze none, so a first medal stays within a beginner's reach.
  return { gold: round(base * (1 - cut)), silver: round(base * M.silver * (1 - cut / 2)), bronze: round(base * M.bronze) };
}

/** Run the bot on a finished track (main route and each shortcut) and work out its medals. */
export function measureMedals(track: Track): Medals {
  const max = GEN.bot.maxSeconds * 2;
  const main = runBotClean(createWorld(track), max);
  const saves = track.shortcuts.map((_, i) => {
    const r = runBotClean(createWorld(track), max, i);
    return r.clean ? main.time - r.time : 0;
  });
  return medalTimes(main.time, saves);
}
