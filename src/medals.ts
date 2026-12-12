// Daily medals (bronze, silver, gold, like Trackmania): finish at or under a medal's time to earn
// it. Times come from the track file (set from the bot by the generator); files from before
// medals existed fall back to the bot's time. Your medal is your best time's medal.
import { GEN } from './gen/genConfig.ts';
import type { Medals, Track } from './track/types.ts';

export type Medal = 'gold' | 'silver' | 'bronze';
export const MEDALS: Medal[] = ['gold', 'silver', 'bronze']; // best first
export const MEDAL_NAME: Record<Medal, string> = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };

export function medalsOf(track: Track): Medals {
  if (track.medals) return track.medals;
  const t = track.bot.time; // no shortcut savings known: gold = the bot's time
  const r = (x: number) => Math.ceil(x * 10 - 1e-9) / 10;
  return { gold: r(t), silver: r(t * GEN.medals.silver), bronze: r(t * GEN.medals.bronze) };
}

/** The best medal a time earns (null = none). */
export function medalFor(time: number | null | undefined, m: Medals): Medal | null {
  if (time === null || time === undefined) return null;
  return MEDALS.find((k) => time <= m[k]) ?? null;
}

/** 0 = none … 3 = gold, for "is this medal better". */
export const medalRank = (m: Medal | null) => (m ? 3 - MEDALS.indexOf(m) : 0);

/** The medal row: three chips with their times; the ones `time` earns are lit. */
export function medalRow(m: Medals, time: number | null | undefined): string {
  const won = medalRank(medalFor(time, m));
  return MEDALS.map((k) => `<span class="medal ${k}${medalRank(k) <= won ? ' won' : ''}" title="${MEDAL_NAME[k]}"><i></i><b>${m[k].toFixed(2)}</b></span>`).join('');
}

/** "1.32 s to Silver": how much faster `best` must get for the next medal ('' at gold). */
export function nextMedalNote(m: Medals, best: number | null | undefined): string {
  if (best === null || best === undefined) return '';
  const next = [...MEDALS].reverse().find((k) => best > m[k]);
  return next ? `<span class="medal-next">${(best - m[next]).toFixed(2)} s to ${MEDAL_NAME[next]}</span>` : '';
}

/** A small medal dot (leaderboard rows). */
export const medalDot = (k: Medal | null) => (k ? `<i class="medal-dot ${k}" title="${MEDAL_NAME[k]}"></i>` : '');
