// Titles: earned by achievements (never in cases), shown next to your name. This list is the source:
// npm run shop:sql writes it into supabase/shop.sql, and the server decides who has earned what
// (title_stats / my_titles in schema.sql). Add or tune titles here, then re-run that and paste it.
import { CASE_POOL, LIVE_ITEMS, type Rarity } from './cosmetics.ts';
import * as online from './net/online.ts';
import type { RunStats } from './sim/runStats.ts';

/** A stat the server counts (see title_stats in schema.sql). */
export type TitleStat = 'bunny' | 'days' | 'streak' | 'golds' | 'top10' | 'podiums' | 'wins' | 'epics' | 'skins'
  | 'runs' | 'clean' | 'nobrake' | 'air' | 'airtotal' | 'speed' | 'crashes' | 'falls' | 'shortcuts'
  | 'top50' | 'top25' | 'seconds' | 'photo' | 'runaway' | 'backtoback' | 'phonepodium' | 'buzzer'
  | 'chaosgold' | 'expertgold' | 'goldenweek' | 'early' | 'firsttry' | 'snowangel' | 'restarts' | 'ice' | 'powder'
  | 'backwards' | 'backgold' | 'crashgold' | 'mostcrashes' | 'soclose' | 'dayruns' | 'hours' | 'tourist'
  | 'pastrecord' // past mountains whose winning time you beat later (within the free days)
  | 'live' | 'livewins' | 'liveseconds' | 'livefirstout' | 'livepartywins' | 'livestreak' | 'liveset' // public live matches, and the skins won in them
  | 'last' // last of the day, 10+ players
  | 'middle' | 'sametime' | 'sevens' | 'sameskin' // more secret ones (2027-01-01)
  | 'wildlife_menace' // kept in title_gifts like the hand-given ones, but the game asks for it (claim_wildlife_menace)
  | 'dead_heat' | 'silver_lining' | 'contributor'; // given by hand (title_gifts in schema.sql)
/** A title's tier: the case rarities, and 'secret' above legendary (given by hand for one moment, or a surprise). */
export type TitleRarity = Rarity | 'secret';
/** rarity: how hard it is to earn; sets how it looks (titleTag.ts). */
export interface Title { id: string; name: string; rarity: TitleRarity; coins: number; stat: TitleStat; goal: number; how: string; secret?: boolean } // coins: paid once, when earned; secret: listed only once you have it

const TITLES_BATCH_MS = 800; // title reloads this close together share one request

const STAT_UNIT: Record<TitleStat, [string, string]> = {
  bunny: ['bunny hill', 'bunny hills'],
  days: ['day skied', 'days skied'],
  streak: ['day in a row', 'days in a row'],
  golds: ['gold medal', 'gold medals'],
  top10: ['top 10% finish', 'top 10% finishes'],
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
  top50: ['top half finish', 'top half finishes'],
  top25: ['top 25% finish', 'top 25% finishes'],
  seconds: ['second place', 'second places'],
  photo: ['photo finish', 'photo finishes'],
  runaway: ['win by over 0.5 s', 'wins by over 0.5 s'],
  backtoback: ['win in a row', 'wins in a row'],
  phonepodium: ['podium on a phone', 'podiums on a phone'],
  buzzer: ['best in the last hour', 'bests in the last hour'],
  chaosgold: ['Sunday gold', 'Sunday golds'],
  expertgold: ['Saturday gold', 'Saturday golds'],
  goldenweek: ['golden week', 'golden weeks'],
  early: ['early start', 'early starts'],
  firsttry: ['first-try gold', 'first-try golds'],
  snowangel: ['early crash', 'early crashes'],
  restarts: ['restart', 'restarts'],
  ice: ['m on ice', 'm on ice'],
  powder: ['m in powder', 'm in powder'],
  pastrecord: ['past mountain record', 'past mountain records'],
  backwards: ['medal skiing backwards', 'medals skiing backwards'],
  backgold: ['gold skiing backwards', 'golds skiing backwards'],
  crashgold: ['gold with a crash', 'golds with a crash'],
  mostcrashes: ['crash in one run', 'crashes in one run'],
  soclose: ['near miss', 'near misses'],
  dayruns: ['try in a day', 'tries in a day'],
  hours: ['hour skied', 'hours skied'],
  tourist: ['past mountain', 'past mountains'],
  live: ['live match', 'live matches'],
  livewins: ['live win', 'live wins'],
  liveseconds: ['2nd place live', '2nd places live'],
  livefirstout: ['time out first', 'times out first'],
  livepartywins: ['live win with friends', 'live wins with friends'],
  livestreak: ['live win in a row', 'live wins in a row'],
  liveset: ['piece', 'pieces'],
  last: ['last place', 'last places'],
  middle: ['day in the exact middle', 'days in the exact middle'],
  sametime: ['time repeated', 'times repeated'],
  sevens: ['time ending in .777', 'times ending in .777'],
  sameskin: ['of the same skin', 'of the same skin'],
  wildlife_menace: ['animal chased', 'animals chased'],
  dead_heat: ['shared win', 'shared wins'],
  silver_lining: ['shared 2nd place', 'shared 2nd places'],
  contributor: ['idea in the game', 'ideas in the game'],
};

/** A stat's number as shown (air jumps are kept in tenths of a second). */
export const statValue = (stat: TitleStat, n: number): string => (stat === 'air' ? (n / 10).toFixed(1) : String(n));

/** Easiest first within each kind. */
export const TITLES: Title[] = [
  { id: 'snow_bunny', name: 'Snow Bunny', rarity: 'common', coins: 0, stat: 'bunny', goal: 1, how: 'Finish the bunny hill (in Settings)' },
  { id: 'rookie', name: 'Rookie', rarity: 'common', coins: 25, stat: 'days', goal: 1, how: 'Post a run on the leaderboard' },
  { id: 'regular', name: 'Regular', rarity: 'common', coins: 50, stat: 'days', goal: 7, how: 'Ski on 7 different days' },
  { id: 'veteran', name: 'Veteran', rarity: 'epic', coins: 150, stat: 'days', goal: 30, how: 'Ski on 30 different days' },
  { id: 'on_a_roll', name: 'On a Roll', rarity: 'common', coins: 25, stat: 'streak', goal: 3, how: 'Ski 3 days in a row' },
  { id: 'iron_legs', name: 'Iron Legs', rarity: 'rare', coins: 75, stat: 'streak', goal: 7, how: 'Ski 7 days in a row' },
  { id: 'unstoppable', name: 'Unstoppable', rarity: 'legendary', coins: 250, stat: 'streak', goal: 30, how: 'Ski 30 days in a row' },
  { id: 'shiny', name: 'Shiny', rarity: 'common', coins: 25, stat: 'golds', goal: 1, how: 'Get a gold medal' },
  { id: 'gold_digger', name: 'Gold Digger', rarity: 'rare', coins: 75, stat: 'golds', goal: 10, how: 'Get 10 gold medals' },
  { id: 'golden_touch', name: 'Golden Touch', rarity: 'legendary', coins: 250, stat: 'golds', goal: 50, how: 'Get 50 gold medals' },
  { id: 'sharp', name: 'Sharp', rarity: 'rare', coins: 50, stat: 'top10', goal: 1, how: 'Finish a day in the top 10%' },
  { id: 'podium_regular', name: 'Podium Regular', rarity: 'epic', coins: 150, stat: 'podiums', goal: 5, how: 'Finish a day on the podium 5 times' },
  { id: 'champion', name: 'Champion', rarity: 'legendary', coins: 150, stat: 'wins', goal: 1, how: 'Win a day' },
  { id: 'dynasty', name: 'Dynasty', rarity: 'legendary', coins: 400, stat: 'wins', goal: 10, how: 'Win 10 days' },
  { id: 'lucky', name: 'Lucky', rarity: 'common', coins: 25, stat: 'epics', goal: 1, how: 'Find an epic in a snow globe' },
  // From the runs themselves (these can unlock mid-run).
  { id: 'pathfinder', name: 'Pathfinder', rarity: 'common', coins: 25, stat: 'shortcuts', goal: 1, how: 'Take a shortcut' },
  { id: 'trailblazer', name: 'Trailblazer', rarity: 'rare', coins: 75, stat: 'shortcuts', goal: 10, how: 'Find 10 different shortcuts' },
  { id: 'cartographer', name: 'Cartographer', rarity: 'epic', coins: 200, stat: 'shortcuts', goal: 40, how: 'Find 40 different shortcuts' },
  { id: 'hang_time', name: 'Hang Time', rarity: 'rare', coins: 50, stat: 'air', goal: 15, how: 'Stay in the air for 1.5 s in one jump' },
  { id: 'moon_landing', name: 'Moon Landing', rarity: 'epic', coins: 100, stat: 'air', goal: 20, how: 'Stay in the air for 2 s in one jump' },
  { id: 'frequent_flyer', name: 'Frequent Flyer', rarity: 'rare', coins: 50, stat: 'airtotal', goal: 60, how: 'Spend a minute in the air' },
  { id: 'astronaut', name: 'Astronaut', rarity: 'epic', coins: 200, stat: 'airtotal', goal: 600, how: 'Spend 10 minutes in the air' },
  { id: 'speed_demon', name: 'Speed Demon', rarity: 'common', coins: 25, stat: 'speed', goal: 150, how: 'Hit 150 km/h' },
  { id: 'bullet', name: 'Bullet', rarity: 'epic', coins: 100, stat: 'speed', goal: 190, how: 'Hit 190 km/h' },
  { id: 'clean_sheet', name: 'Clean Sheet', rarity: 'common', coins: 25, stat: 'clean', goal: 1, how: 'Finish without a crash, fall or going back' },
  { id: 'flawless', name: 'Flawless', rarity: 'epic', coins: 100, stat: 'clean', goal: 25, how: 'Finish 25 clean runs' },
  { id: 'no_brakes', name: 'No Brakes', rarity: 'rare', coins: 50, stat: 'nobrake', goal: 1, how: 'Finish without ever braking' },
  { id: 'grinder', name: 'Grinder', rarity: 'epic', coins: 150, stat: 'runs', goal: 100, how: 'Finish 100 runs' },
  { id: 'yard_sale', name: 'Yard Sale', rarity: 'rare', coins: 50, stat: 'crashes', goal: 50, how: 'Crash 50 times' },
  { id: 'cliff_diver', name: 'Cliff Diver', rarity: 'rare', coins: 50, stat: 'falls', goal: 10, how: 'Fall off the mountain 10 times' },
  // Where you finished on a closed day (paid out when the day closes).
  { id: 'upper_half', name: 'Upper Half', rarity: 'common', coins: 25, stat: 'top50', goal: 1, how: 'Finish a day in the top half (4+ players)' },
  { id: 'contender', name: 'Contender', rarity: 'rare', coins: 50, stat: 'top25', goal: 1, how: 'Finish a day in the top 25% (8+ players)' },
  { id: 'photo_finish', name: 'Photo Finish', rarity: 'rare', coins: 75, stat: 'photo', goal: 1, how: 'Finish 2nd, less than 0.1 s behind the winner' },
  { id: 'bridesmaid', name: 'Bridesmaid', rarity: 'epic', coins: 150, stat: 'seconds', goal: 3, how: 'Finish a day 2nd three times' },
  { id: 'thumbs_of_steel', name: 'Thumbs of Steel', rarity: 'epic', coins: 150, stat: 'phonepodium', goal: 1, how: 'Finish a day on the podium, playing on a phone' },
  { id: 'runaway', name: 'Runaway', rarity: 'legendary', coins: 250, stat: 'runaway', goal: 1, how: 'Win a day by more than half a second' },
  // Past mountains (2026-12-21): beat a day's winning time after the day closed (All time board).
  { id: 'time_traveler', name: 'Time Traveler', rarity: 'epic', coins: 150, stat: 'pastrecord', goal: 1, how: "Beat a past mountain's winning time" },
  { id: 'history_maker', name: 'History Maker', rarity: 'legendary', coins: 300, stat: 'pastrecord', goal: 5, how: "Beat the winning time on 5 past mountains" },
  // Secret: only the players who have it see it. Scenic Route is earned (a player's idea, Łettuce, 2026-12-26); the rest are given by hand, for one moment.
  { id: 'scenic_route', name: 'Scenic Route', rarity: 'secret', coins: 150, stat: 'last', goal: 1, how: 'Finish a day in last place (10+ players)', secret: true },
  { id: 'wildlife_menace', name: 'Wildlife Menace', rarity: 'secret', coins: 50, stat: 'wildlife_menace', goal: 1, how: 'Tried to run over 10 animals', secret: true }, // LIFE.animals.charge (user's idea, 2027-01-01)
  // Four more, added without telling anyone (user, 2027-01-01). Only what happens from then on counts (schema.sql).
  { id: 'average_joe', name: 'Average Joe', rarity: 'secret', coins: 100, stat: 'middle', goal: 1, how: 'Finish a day exactly in the middle (11+ players)', secret: true },
  { id: 'deja_vu', name: 'Déjà Vu', rarity: 'secret', coins: 100, stat: 'sametime', goal: 1, how: 'Finish a mountain twice in exactly the same time', secret: true },
  { id: 'jackpot', name: 'Jackpot', rarity: 'secret', coins: 100, stat: 'sevens', goal: 1, how: 'Finish a run with a time ending in .777', secret: true },
  { id: 'not_again', name: 'Not Again', rarity: 'secret', coins: 100, stat: 'sameskin', goal: 5, how: 'Get the same skin from a snow globe 5 times', secret: true },
  { id: 'dead_heat', name: 'Dead Heat', rarity: 'secret', coins: 150, stat: 'dead_heat', goal: 1, how: 'Shared first place on Dec 20, 2026', secret: true },
  { id: 'silver_lining', name: 'Silver Lining', rarity: 'secret', coins: 150, stat: 'silver_lining', goal: 1, how: 'Shared second place on Dec 28, 2026', secret: true }, // squirtle and Big BERT, 0.0000004 s apart
  { id: 'contributor', name: 'Contributor', rarity: 'secret', coins: 150, stat: 'contributor', goal: 1, how: 'Had an idea that made it into the game', secret: true }, // npm run gift, when a player's feedback is added
  { id: 'back_to_back', name: 'Back to Back', rarity: 'legendary', coins: 300, stat: 'backtoback', goal: 2, how: 'Win two days in a row' },
  // The week and the clock.
  { id: 'early_bird', name: 'Early Bird', rarity: 'common', coins: 25, stat: 'early', goal: 1, how: 'Ski a new mountain in its first hour' },
  { id: 'buzzer_beater', name: 'Buzzer Beater', rarity: 'rare', coins: 50, stat: 'buzzer', goal: 1, how: 'Set your best in the last hour of a day' },
  { id: 'chaos_tamer', name: 'Chaos Tamer', rarity: 'epic', coins: 100, stat: 'chaosgold', goal: 1, how: 'Get gold on a Sunday chaos day' },
  { id: 'expert', name: 'Expert', rarity: 'epic', coins: 100, stat: 'expertgold', goal: 1, how: 'Get gold on a Saturday expert run' },
  { id: 'golden_week', name: 'Golden Week', rarity: 'legendary', coins: 300, stat: 'goldenweek', goal: 1, how: 'Get gold on all 7 days of one week (Monday to Sunday)' },
  // More from the runs.
  { id: 'snow_angel', name: 'Snow Angel', rarity: 'common', coins: 25, stat: 'snowangel', goal: 1, how: 'Crash in the first 3 seconds of a run' },
  { id: 'rewind', name: 'Rewind', rarity: 'common', coins: 50, stat: 'restarts', goal: 50, how: 'Restart 50 times' },
  { id: 'ice_skater', name: 'Ice Skater', rarity: 'rare', coins: 50, stat: 'ice', goal: 2000, how: 'Ski 2 km on ice' },
  { id: 'powder_hound', name: 'Powder Hound', rarity: 'rare', coins: 50, stat: 'powder', goal: 1000, how: 'Ski 1 km in powder' },
  { id: 'first_try', name: 'First Try', rarity: 'epic', coins: 100, stat: 'firsttry', goal: 1, how: 'Get gold on your first finished run of a day' },
  // Skiing backwards (a player's idea, Łettyce, 2026-12-23), and more from the runs (2026-12-23).
  { id: 'wrong_way', name: 'Wrong Way', rarity: 'epic', coins: 150, stat: 'backwards', goal: 1, how: 'Get bronze or better skiing backwards from the first gate to the finish, without crashing' },
  { id: 'no_look', name: 'No Look', rarity: 'legendary', coins: 300, stat: 'backgold', goal: 1, how: 'Get gold skiing backwards from the first gate to the finish, without crashing' },
  { id: 'walk_it_off', name: 'Walk It Off', rarity: 'rare', coins: 50, stat: 'crashgold', goal: 1, how: 'Get gold in a run you crashed in' },
  { id: 'rag_doll', name: 'Rag Doll', rarity: 'rare', coins: 50, stat: 'mostcrashes', goal: 8, how: 'Crash 8 times in one run and still finish' },
  { id: 'so_close', name: 'So Close', rarity: 'rare', coins: 50, stat: 'soclose', goal: 1, how: 'Miss gold by less than 0.1 s' },
  { id: 'one_more_run', name: 'One More Run', rarity: 'rare', coins: 75, stat: 'dayruns', goal: 100, how: "Try a day's mountain 100 times" },
  { id: 'obsessed', name: 'Obsessed', rarity: 'epic', coins: 150, stat: 'dayruns', goal: 500, how: "Try a day's mountain 500 times" },
  { id: 'snowed_in', name: 'Snowed In', rarity: 'epic', coins: 150, stat: 'hours', goal: 5, how: 'Spend 5 hours skiing' },
  { id: 'tourist', name: 'Tourist', rarity: 'rare', coins: 75, stat: 'tourist', goal: 5, how: 'Finish 5 different past mountains' },
  { id: 'ski_bum', name: 'Ski Bum', rarity: 'legendary', coins: 300, stat: 'runs', goal: 500, how: 'Finish 500 runs' },
  // Live knockout (2026-12-30): public matches only, counted once a match is over.
  { id: 'challenger', name: 'Challenger', rarity: 'common', coins: 25, stat: 'live', goal: 1, how: 'Play a public live match' },
  { id: 'survivor', name: 'Survivor', rarity: 'rare', coins: 75, stat: 'livewins', goal: 1, how: 'Win a public live match' },
  { id: 'runner_up', name: 'Runner-up', rarity: 'rare', coins: 50, stat: 'liveseconds', goal: 3, how: 'Finish 2nd in 3 public live matches' },
  { id: 'first_out', name: 'First Out', rarity: 'rare', coins: 50, stat: 'livefirstout', goal: 5, how: 'Get knocked out first in 5 public live matches' },
  { id: 'party_crasher', name: 'Party Crasher', rarity: 'epic', coins: 100, stat: 'livepartywins', goal: 1, how: 'Win a public live match you queued for with friends' },
  { id: 'untouchable', name: 'Untouchable', rarity: 'epic', coins: 150, stat: 'livestreak', goal: 3, how: 'Win 3 public live matches in a row' },
  { id: 'gladiator', name: 'Gladiator', rarity: 'epic', coins: 150, stat: 'live', goal: 50, how: 'Play 50 public live matches' },
  { id: 'knockout_king', name: 'Knockout King', rarity: 'legendary', coins: 300, stat: 'livewins', goal: 25, how: 'Win 25 public live matches' },
  { id: 'grim_reaper', name: 'Grim Reaper', rarity: 'legendary', coins: 300, stat: 'liveset', goal: LIVE_ITEMS.length, how: 'Collect the whole Grim set from live matches' },
  { id: 'collector', name: 'Collector', rarity: 'legendary', coins: 300, stat: 'skins', goal: CASE_POOL.length, how: 'Own every skin from the snow globes' },
];

/** The titles a player sees in their list: every normal one, and the secret ones they have. */
export const listedTitles = (earned: { has(id: string): boolean }): Title[] => TITLES.filter((t) => !t.secret || earned.has(t.id));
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
  let queued: Promise<string[]> | null = null;
  async function fetchTitles(): Promise<string[]> {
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
  }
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
    load() {
      // Calls within TITLES_BATCH_MS of each other share one request (after a run, its stats and its result both ask).
      queued ??= new Promise((done) => setTimeout(() => {
        queued = null;
        done(fetchTitles());
      }, loaded ? TITLES_BATCH_MS : 0));
      return queued;
    },
    claim: () => online.claimTitles(),
    async set(id) {
      const r = await online.setTitle(id);
      if (r?.ok) current = id;
      return !!r?.ok;
    },
  };
}
