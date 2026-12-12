// Titles: earned by achievements (never in cases), shown next to your name. This list is the source:
// npm run shop:sql writes it into supabase/shop.sql, and the server decides who has earned what
// (title_stats / my_titles in schema.sql). Add or tune titles here, then re-run that and paste it.
import { CASE_POOL } from './cosmetics.ts';
import * as online from './net/online.ts';
import type { RunStats } from './sim/runStats.ts';

/** A stat the server counts (see title_stats in schema.sql). */
export type TitleStat = 'days' | 'streak' | 'golds' | 'top10' | 'podiums' | 'wins' | 'epics' | 'skins'
  | 'runs' | 'clean' | 'nobrake' | 'air' | 'airtotal' | 'speed' | 'crashes' | 'falls' | 'shortcuts';
export interface Title { id: string; name: string; coins: number; stat: TitleStat; goal: number; how: string } // coins: paid once, when earned

const STAT_UNIT: Record<TitleStat, [string, string]> = {
  days: ['day skied', 'days skied'],
  streak: ['day in a row', 'days in a row'],
  golds: ['gold medal', 'gold medals'],
  top10: ['top 10 % finish', 'top 10 % finishes'],
  podiums: ['podium', 'podiums'],
  wins: ['daily win', 'daily wins'],
  epics: ['epic from a snow globe', 'epics from snow globes'],
  skins: ['skin', 'skins'],
  runs: ['finished run', 'finished runs'],
  clean: ['clean run', 'clean runs'],
  nobrake: ['run without braking', 'runs without braking'],
  air: ['s best jump', 's best jump'],
  airtotal: ['s in the air', 's in the air'],
  speed: ['km/h', 'km/h'],
  crashes: ['crash', 'crashes'],
  falls: ['fall', 'falls'],
  shortcuts: ['shortcut found', 'shortcuts found'],
};

/** A stat's number as shown (air jumps are kept in tenths of a second). */
export const statValue = (stat: TitleStat, n: number): string => (stat === 'air' ? (n / 10).toFixed(1) : String(n));

/** Easiest first within each kind. */
export const TITLES: Title[] = [
  { id: 'rookie', name: 'Rookie', coins: 25, stat: 'days', goal: 1, how: 'Post a run on the leaderboard' },
  { id: 'regular', name: 'Regular', coins: 50, stat: 'days', goal: 7, how: 'Ski on 7 different days' },
  { id: 'veteran', name: 'Veteran', coins: 150, stat: 'days', goal: 30, how: 'Ski on 30 different days' },
  { id: 'on_a_roll', name: 'On a Roll', coins: 25, stat: 'streak', goal: 3, how: 'Ski 3 days in a row' },
  { id: 'iron_legs', name: 'Iron Legs', coins: 75, stat: 'streak', goal: 7, how: 'Ski 7 days in a row' },
  { id: 'unstoppable', name: 'Unstoppable', coins: 250, stat: 'streak', goal: 30, how: 'Ski 30 days in a row' },
  { id: 'shiny', name: 'Shiny', coins: 25, stat: 'golds', goal: 1, how: 'Get a gold medal' },
  { id: 'gold_digger', name: 'Gold Digger', coins: 75, stat: 'golds', goal: 10, how: 'Get 10 gold medals' },
  { id: 'golden_touch', name: 'Golden Touch', coins: 250, stat: 'golds', goal: 50, how: 'Get 50 gold medals' },
  { id: 'sharp', name: 'Sharp', coins: 50, stat: 'top10', goal: 1, how: 'Finish a day in the top 10 %' },
  { id: 'podium_regular', name: 'Podium Regular', coins: 150, stat: 'podiums', goal: 5, how: 'Finish a day on the podium 5 times' },
  { id: 'champion', name: 'Champion', coins: 150, stat: 'wins', goal: 1, how: 'Win a day' },
  { id: 'dynasty', name: 'Dynasty', coins: 400, stat: 'wins', goal: 10, how: 'Win 10 days' },
  { id: 'lucky', name: 'Lucky', coins: 25, stat: 'epics', goal: 1, how: 'Find an epic in a snow globe' },
  // From the runs themselves (these can unlock mid-run).
  { id: 'pathfinder', name: 'Pathfinder', coins: 25, stat: 'shortcuts', goal: 1, how: 'Take a shortcut' },
  { id: 'trailblazer', name: 'Trailblazer', coins: 75, stat: 'shortcuts', goal: 10, how: 'Find 10 different shortcuts' },
  { id: 'cartographer', name: 'Cartographer', coins: 200, stat: 'shortcuts', goal: 40, how: 'Find 40 different shortcuts' },
  { id: 'hang_time', name: 'Hang Time', coins: 50, stat: 'air', goal: 15, how: 'Stay in the air for 1.5 s in one jump' },
  { id: 'moon_landing', name: 'Moon Landing', coins: 100, stat: 'air', goal: 20, how: 'Stay in the air for 2 s in one jump' },
  { id: 'frequent_flyer', name: 'Frequent Flyer', coins: 50, stat: 'airtotal', goal: 60, how: 'Spend a minute in the air' },
  { id: 'astronaut', name: 'Astronaut', coins: 200, stat: 'airtotal', goal: 600, how: 'Spend 10 minutes in the air' },
  { id: 'speed_demon', name: 'Speed Demon', coins: 25, stat: 'speed', goal: 150, how: 'Hit 150 km/h' },
  { id: 'bullet', name: 'Bullet', coins: 100, stat: 'speed', goal: 190, how: 'Hit 190 km/h' },
  { id: 'clean_sheet', name: 'Clean Sheet', coins: 25, stat: 'clean', goal: 1, how: 'Finish without a crash, fall or going back' },
  { id: 'flawless', name: 'Flawless', coins: 100, stat: 'clean', goal: 25, how: 'Finish 25 clean runs' },
  { id: 'no_brakes', name: 'No Brakes', coins: 50, stat: 'nobrake', goal: 1, how: 'Finish without ever braking' },
  { id: 'grinder', name: 'Grinder', coins: 150, stat: 'runs', goal: 100, how: 'Finish 100 runs' },
  { id: 'yard_sale', name: 'Yard Sale', coins: 50, stat: 'crashes', goal: 50, how: 'Crash 50 times' },
  { id: 'cliff_diver', name: 'Cliff Diver', coins: 50, stat: 'falls', goal: 10, how: 'Fall off the mountain 10 times' },
  { id: 'collector', name: 'Collector', coins: 300, stat: 'skins', goal: CASE_POOL.length, how: 'Own every skin from the snow globes' },
];

export const titleName = (id: string | null | undefined): string | null => TITLES.find((t) => t.id === id)?.name ?? null;
export const statLabel = (stat: TitleStat, n: number) => STAT_UNIT[stat][n === 1 ? 0 : 1];

/** Your stats with a run in progress added on top (base = your stats before the run started;
 * found = shortcuts you'd already found, 'track:index'). Mirrors title_stats in schema.sql. */
export function withRun(base: Partial<Record<TitleStat, number>>, run: RunStats, found: ReadonlySet<string>, track: string): Partial<Record<TitleStat, number>> {
  const b = (k: TitleStat) => base[k] ?? 0;
  const clean = run.finished && run.crashes === 0 && run.falls === 0 && run.respawns === 0;
  let fresh = 0;
  for (let i = 0; i < 16; i++) if (run.shortcuts & (1 << i) && !found.has(`${track}:${i}`)) fresh++;
  return {
    ...base,
    runs: b('runs') + (run.finished ? 1 : 0),
    clean: b('clean') + (clean ? 1 : 0),
    nobrake: b('nobrake') + (run.finished && !run.braked ? 1 : 0),
    air: Math.max(b('air'), Math.floor(run.longestAir * 10 + 0.001)),
    airtotal: b('airtotal') + Math.floor(run.totalAir), // the server floors the sum: this never over-counts
    speed: Math.max(b('speed'), Math.floor(run.topSpeed * 3.6)),
    crashes: b('crashes') + run.crashes,
    falls: b('falls') + run.falls,
    shortcuts: b('shortcuts') + fresh,
  };
}

export interface TitlesState {
  readonly stats: Partial<Record<TitleStat, number>>;
  /** Shortcuts you've found ('track:index'). */
  readonly found: ReadonlySet<string>;
  /** Unlocked during a run (the server has it too): don't announce it again. */
  markEarned(id: string): void;
  readonly earned: ReadonlySet<string>;
  /** The title you show (null = none). */
  readonly current: string | null;
  /** Ask the server. Returns titles earned since the last answer (empty on the first one). */
  load(): Promise<string[]>;
  /** Show a title (null = none). */
  set(id: string | null): Promise<boolean>;
  /** Collect the coins for titles earned but not yet paid (the server pays each title once). */
  claim(): Promise<{ rewards: online.Reward[]; coins: number | null } | null>;
}

export function setupTitles(): TitlesState {
  let stats: Partial<Record<TitleStat, number>> = {};
  let earned = new Set<string>();
  let found = new Set<string>();
  let current: string | null = null;
  let loaded = false;
  return {
    get stats() {
      return stats;
    },
    get earned() {
      return earned;
    },
    get found() {
      return found;
    },
    markEarned(id) {
      earned.add(id);
    },
    get current() {
      return current;
    },
    async load() {
      const r = await online.myTitles();
      if (!r) return [];
      const fresh = loaded ? r.earned.filter((id) => !earned.has(id)) : [];
      stats = r.stats ?? {};
      found = new Set(r.found ?? []);
      for (const id of earned) if (!r.earned.includes(id)) r.earned.push(id); // unlocked mid-run, still being saved
      earned = new Set(r.earned);
      current = r.title;
      loaded = true;
      return fresh;
    },
    claim: () => online.claimTitles(),
    async set(id) {
      const r = await online.setTitle(id);
      if (r?.ok) current = id;
      return !!r?.ok;
    },
  };
}
