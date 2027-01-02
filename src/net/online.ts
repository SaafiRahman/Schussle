// Online leaderboard (Supabase). The library is loaded lazily, after the game is running, so it
// never slows down the first run. Every call fails soft (returns null) so the game works offline.
// Players get an anonymous account on first use: no sign-up. See supabase/schema.sql.
import type { SupabaseClient } from '@supabase/supabase-js';

// Public by design: these two ship inside the page. The database rules decide what they allow.
// (VITE_SUPABASE_URL: npm run dev against a local copy, to try database changes before they're live. Never in the build.)
const SUPABASE_URL = (import.meta.env?.DEV && (import.meta.env.VITE_SUPABASE_URL as string | undefined)) || 'https://cfjevgajijccnodwqbqf.supabase.co';
const SUPABASE_KEY = 'sb_publishable_fO3VYOLwLA7ok7ldZBuhsQ_F3TcB1FN';


import type { QuestStat } from '../questText.ts';
export type Standing = { rank: number | null; time: number | null; total: number; rewards?: Reward[]; coins?: number | null };
/** A coin reward the server paid (see coin_amount in schema.sql). */
export type Reward = { reason: string; amount: number; days?: number; day?: string; rank?: number; of?: number; title?: string; label?: string; past?: boolean; globes?: number }; // globes: free snow globes on top (a podium)
export type BoardRow = { rank: number; name: string; country?: string | null; title?: string | null; supporter?: boolean; time: number; me: boolean; device?: 'pc' | 'mobile' | null; late?: boolean;
  /** You may watch and race this run (missing: a database from before friends, so yes). friend: they're your friend. private: only they may watch it until the day is over. */
  watch?: boolean; friend?: boolean; private?: boolean;
  effort?: Effort }; // on this mountain (missing: an older database)
/** Attempts on a mountain (restarts too) and seconds on its slope. */
export type Effort = { attempts: number; seconds: number };
export type Board = { rows: BoardRow[]; me: Standing };

let clientP: Promise<SupabaseClient | null> | null = null;

function client(): Promise<SupabaseClient | null> {
  clientP ??= (async () => {
    try {
      const { createClient } = await import('@supabase/supabase-js');
      const c = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storageKey: 'schussle.auth', persistSession: true, autoRefreshToken: true } });
      const { data } = await c.auth.getSession();
      if (!data.session) {
        const { error } = await c.auth.signInAnonymously();
        if (error) throw error;
      }
      return c;
    } catch (e) {
      console.warn('Leaderboard unavailable:', e);
      clientP = null; // try again next time
      return null;
    }
  })();
  return clientP;
}

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T | null> {
  const c = await client();
  if (!c) return null;
  try {
    const { data, error } = await c.rpc(fn, args);
    if (error) throw error;
    return data as T;
  } catch (e) {
    console.warn(`Leaderboard ${fn} failed:`, e);
    return null;
  }
}

/** Days in a row with a finish, up to today (or yesterday, if you haven't skied today); next: the
 * coins for the next day of it; had: the days of STREAK's gifts you've been given; gifts: just now; free: globes waiting. */
export interface StreakInfo { days: number; today: boolean; next: number; gifts?: StreakPaid[]; had?: number[]; free?: number }
/** A streak reward: a skin (new: you didn't have it) and/or free globes. */
export interface StreakPaid { day: number; item: string | null; new: boolean; globes: number }
/** Your streak, and any rewards it has reached (claim_streak in schema.sql gives each one once). */
export async function myStreak(): Promise<StreakInfo | null> {
  return (await rpc<StreakInfo>('claim_streak')) ?? rpc('my_streak'); // (a database without streak rewards yet)
}

// --- Optional sign-in with an email and a code (src/account.ts). The email goes on the anonymous
// account the player already has ('save'); on another device the same email signs in to it ('signin').
export type CodeKind = 'save' | 'signin';

const authProblem = (e: { code?: string; status?: number } | null): string => {
  switch (e?.code) {
    case 'email_exists': case 'user_already_exists': return 'exists';
    case 'email_address_invalid': case 'validation_failed': return 'email';
    case 'over_email_send_rate_limit': case 'over_request_rate_limit': return 'wait';
    case 'otp_expired': return 'code'; // wrong or too old: the server doesn't say which
    default: return e?.status ? 'unknown' : 'offline';
  }
};
async function auth(run: (c: SupabaseClient) => Promise<{ error: { code?: string; status?: number } | null }>, ok: string): Promise<string> {
  const c = await client();
  if (!c) return 'offline';
  try {
    const { error } = await run(c);
    if (error) console.warn('Account:', error);
    return error ? authProblem(error) : ok;
  } catch (e) {
    console.warn('Account:', e);
    return 'offline';
  }
}

/** The email on this account: null = none yet, undefined = couldn't ask. */
export async function accountEmail(): Promise<string | null | undefined> {
  const c = await client();
  if (!c) return undefined;
  const { data } = await c.auth.getSession();
  return data.session ? data.session.user.email || null : undefined;
}
/** Put an email on this account: 'sent' (a code is on its way), 'exists' (it has an account already) or a problem. */
export const saveWithEmail = (email: string): Promise<string> => auth((c) => c.auth.updateUser({ email }), 'sent');
/** Email a code to sign in to an account that exists: 'sent' or a problem. */
export const emailCode = (email: string): Promise<string> => auth((c) => c.auth.signInWithOtp({ email, options: { shouldCreateUser: false } }), 'sent');
/** Type in the code: 'ok' or a problem. */
export const confirmCode = (email: string, token: string, kind: CodeKind): Promise<string> =>
  auth((c) => c.auth.verifyOtp({ email, token, type: kind === 'save' ? 'email_change' : 'email' }), 'ok');
/** Sign out on this device only. */
export const signOut = async (): Promise<boolean> => (await auth((c) => c.auth.signOut({ scope: 'local' }), 'ok')) === 'ok';

/** Start loading the library and signing in, in the background. */
export function warmUp(): void {
  void client();
}

/** Your display name; '' if you haven't picked one; null if offline. */
export async function myName(): Promise<string | null> {
  const c = await client();
  if (!c) return null;
  const { data, error } = await c.rpc('my_name');
  if (error) return null;
  return (data as string | null) ?? '';
}

/** Pick or change your name: 'ok' or a reason (see NAME_ERRORS). */
export async function setName(name: string): Promise<string> {
  return (await rpc<string>('set_name', { p_name: name })) ?? 'offline';
}

/** The flag you picked to show by your name ('' for none); null if offline or you have no name yet. */
export const myCountry = (): Promise<string | null> => rpc('my_country');
/** Pick a flag (src/flags.ts), or '' for none. True if saved. */
export const setCountry = async (code: string): Promise<boolean> => (await rpc<boolean>('set_country', { p_country: code })) === true;

/** A run for the server: what was pressed, run-length encoded. It skis the run again by itself
 * (supabase/functions/run) and takes the time and the stats from that. */
export interface SentRun { id: string; inputs: number[]; device?: 'pc' | 'mobile' }
/** Post runs of today's mountain for their stats (titles, quests). board: also put the best one on the leaderboard,
 * in this outfit, and pay its coins. leaving: the page may be closing. Null: not posted (offline, no name, the day is over). */
export async function postRuns(day: string, track: string, runs: SentRun[], { board, leaving = false }: { board?: { loadout: unknown }; leaving?: boolean } = {}): Promise<(Standing & { refused?: { id: string; why: string }[] }) | null> {
  const c = await client();
  const { data } = (await c?.auth.getSession()) ?? { data: { session: null } };
  if (!data.session) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/run`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${data.session.access_token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ day, track, runs, board: !!board, loadout: board?.loadout ?? null }),
      keepalive: leaving,
    });
    const r = (await res.json()) as Standing & { error?: string; refused?: { id: string; why: string }[] };
    if (r.error || !res.ok) throw new Error(r.error ?? String(res.status));
    if (r.refused?.length) console.warn('Runs refused:', r.refused);
    return r;
  } catch (e) {
    console.warn('Posting runs failed:', e);
    return null;
  }
}
/** Your run has started: what you pressed so far, as a fingerprint. The server notes the time, so it can tell a run skied in slow motion. */
export async function markRun(inputs: number[]): Promise<void> {
  try {
    const digest = await crypto.subtle.digest('SHA-256', Uint8Array.from(inputs));
    await rpc('mark_run', { p_ticks: inputs.length, p_hash: [...new Uint8Array(digest).slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('') });
  } catch { /* the run counts all the same */ }
}
/** Post one finished run: your standing, or null if it didn't get on the board. */
export async function submitRun(day: string, track: string, inputs: number[], loadout: unknown, device?: 'pc' | 'mobile'): Promise<Standing | null> {
  const r = await postRuns(day, track, [{ id: `best-${Date.now().toString(36)}`, inputs, device }], { board: { loadout } });
  return r && !r.refused?.length ? r : null;
}

/** Your coins (null if offline or you haven't picked a name). */
export function myCoins(): Promise<number | null> {
  return rpc<number | null>('my_coins');
}

/** The case items you own (item keys, e.g. helmet.viking) and your free globes. Null if offline. */
export function myShop(): Promise<{ items: string[]; finishes?: string[]; free?: number | null; epic?: number | null; supporter?: boolean; emotes?: string[]; emote?: string | null } | null> {
  return rpc('my_shop');
}

/** Buy an emote with coins. Null if offline. */
export const buyEmote = (id: string): Promise<{ ok: boolean; error?: string; coins: number | null } | null> => rpc('buy_emote', { p_id: id });
/** Do this emote from now on. True if saved. */
export const setEmote = async (id: string): Promise<boolean> => (await rpc<boolean>('set_emote', { p_id: id })) === true;

/** The address of Stripe's payment page for the supporter pack, or why not: 'email' (no email saved yet),
 * 'name' (pick a name first), 'owned', 'closed' (not for sale yet), 'offline'. See supabase/functions/pay. */
export async function buyPack(): Promise<{ url: string } | { error: string }> {
  const c = await client();
  const { data } = (await c?.auth.getSession()) ?? { data: { session: null } };
  if (!data.session) return { error: 'offline' };
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/pay/checkout`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${data.session.access_token}`, 'content-type': 'application/json' },
      body: '{}',
    });
    const r = (await res.json()) as { url?: string; error?: string };
    return r.url?.startsWith('https://checkout.stripe.com/') ? { url: r.url } : { error: r.error ?? 'failed' };
  } catch {
    return { error: 'offline' };
  }
}

/** Open a case (the server rolls and pays). error: 'coins' (not enough), 'name' (pick a name first), 'empty'. */
export type CaseResult =
  | { ok: true; item: string; rarity: string; finish?: string | null; had?: boolean; duplicate: boolean; refund: number; coins: number; free?: number; epic?: number }
  | { ok: false; error: string; coins: number | null };
/** epic: an Epic globe (only epics and legendaries). */
export function openCase(epic = false): Promise<CaseResult | null> {
  return rpc<CaseResult>('open_case', epic ? { p_epic: true } : undefined);
}

/** Today's quests and your progress; also pays what you've finished (rewards: just paid, globe: just
 * earned the free one). named: you have a name (runs only count with one). */
export interface DailyQuests {
  quests: { stat: QuestStat; goal: number; coins: number; have: number; done: boolean }[];
  rewards: { stat: QuestStat; goal: number; amount: number }[];
  globe: boolean;
  /** This week's, the same way. days: how many are left, today included. Missing: a database without them yet. */
  weekly?: Pick<DailyQuests, 'quests' | 'rewards' | 'globe'> & { days: number };
  named: boolean;
  free: number; // globes to open without paying
  epic?: number; // … and Epic globes
  coins: number | null;
}
export function dailyQuests(): Promise<DailyQuests | null> {
  return rpc('daily_quests');
}

/** The bunny hill's reward (a title and a free globe, once per player). Null: offline, or a database without it yet. */
export function claimBunny(): Promise<{ ok: true; fresh: boolean; free: number } | { ok: false; error: string } | null> {
  return rpc('claim_bunny');
}

/** The Wildlife Menace title (the game counts the animals). Null: offline, or a database without it yet. */
export function claimEpicGift(): Promise<{ ok: boolean; fresh?: boolean; epic?: number } | null> {
  return rpc('claim_epic_gift');
}
export function claimWildlifeMenace(): Promise<{ ok: boolean } | null> {
  return rpc('claim_wildlife_menace');
}

/** Your title stats, the titles you've earned (ids) and the one you show. */
export function myTitles(): Promise<{ stats: Record<string, number>; earned: string[]; title: string | null; found?: string[] } | null> {
  return rpc('my_titles');
}

/** Show a title (null = none). Only an earned one. */
export function setTitle(id: string | null): Promise<{ ok: boolean; error?: string } | null> {
  return rpc('set_title', { p_id: id });
}

export interface Profile {
  name: string;
  title: string | null;
  supporter?: boolean;
  me: boolean;
  since: string | null; // first day skied (YYYY-MM-DD)
  loadout: unknown; // untrusted: pass through cleanLoadout
  stats: Record<string, number>;
  medals: { gold: number; silver: number; bronze: number } | null;
  earned: string[];
  friend?: FriendState; // how you stand with them
}

// --- Friends (src/friends.ts). Until a mountain's day is over, each player chooses who can watch their run on it: nobody, friends or everyone.
/** sent: you asked them; asked: they asked you. */
export type FriendState = 'friends' | 'sent' | 'asked' | null;
export type FriendRow = { name: string; title?: string | null; supporter?: boolean; online?: boolean }; // online: friends only
export interface Friends { friends: FriendRow[]; asked: FriendRow[]; sent: FriendRow[]; replays: 'private' | 'friends' | 'everyone' }
/** Tell friends your game is open. Returns how many of them are online. */
export function here(): Promise<number | null> {
  return rpc('here');
}
/** Your friends and requests. Null: offline, or no name yet. */
export function myFriends(): Promise<Friends | null> {
  return rpc('my_friends');
}
/** Ask to be friends (or accept, if they asked): 'sent', 'friends', or a problem ('name', 'gone', 'self', 'limit'). Null: offline. */
export function addFriend(name: string): Promise<string | null> {
  return rpc('add_friend', { p_name: name });
}
/** Turn down a request, take back your own, or stop being friends. */
export async function dropFriend(name: string): Promise<boolean> {
  return (await rpc<boolean>('drop_friend', { p_name: name })) ?? false;
}
/** Who may watch your runs before the day is over. */
export async function setReplays(who: Friends['replays']): Promise<boolean> {
  return (await rpc<boolean>('set_replays', { p_who: who })) ?? false;
}
/** The board with only you and your friends, their ranks among everyone. */
export function friendsBoard(day: string, track: string, all = false): Promise<Board | null> {
  return rpc('friends_board', { p_day: day, p_track: track, p_all: all });
}
/** The code that goes in your own "Race me" link today, so whoever gets it may race your ghost. */
export function shareCode(): Promise<string | null> {
  return rpc('share_code');
}
/** Post your best run of today to our Discord (supabase/functions/discord): 'ok', or why not: same (posted already), wait
 * (one a minute), limit (5 a day), none (not on the board yet), name, day, failed. */
export async function postToDiscord(day: string): Promise<string> {
  const c = await client();
  const { data } = (await c?.auth.getSession()) ?? { data: { session: null } };
  if (!data.session) return 'failed';
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/discord/share`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${data.session.access_token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ day }),
    });
    const r = (await res.json()) as { ok?: boolean; error?: string };
    return r.ok ? 'ok' : (r.error ?? 'failed');
  } catch (e) {
    console.warn('Posting to Discord failed:', e);
    return 'failed';
  }
}
/** The run behind someone's "Race me" link (see watchRun). */
export function sharedRun(day: string, track: string, name: string, code: string): Promise<Watched | null> {
  return rpc('shared_run', { p_day: day, p_track: track, p_name: name, p_code: code });
}

/** Our answers to feedback you sent (the last 20, oldest first). seen: they've had their popup. */
export interface Reply { id: number; message: string; reply: string; at: string; seen: boolean; coins?: number; globes?: number } // coins, globes: a thank-you, theirs when they close it
export function myReplies(): Promise<Reply[] | null> {
  return rpc('my_replies');
}
/** They closed it. Returns what they have now, any gift included. */
export function seenReply(id: number): Promise<{ coins: number; free: number } | null> {
  return rpc('seen_reply', { p_id: id });
}

/** A skier's profile by name (null = yours): the profile, 'none' (no such skier / you have no
 * name), 'offline', or 'outdated' (the database doesn't have profiles yet: run schema.sql). */
export async function profile(name: string | null): Promise<Profile | 'none' | 'offline' | 'outdated'> {
  const c = await client();
  if (!c) return 'offline';
  try {
    const { data, error } = await c.rpc('profile', { p_name: name });
    if (error) {
      console.warn('Leaderboard profile failed:', error);
      return error.code === 'PGRST202' || /function .*profile/i.test(error.message ?? '') ? 'outdated' : 'offline';
    }
    return (data as Profile | null) ?? 'none';
  } catch (e) {
    console.warn('Leaderboard profile failed:', e);
    return 'offline';
  }
}

/** Get paid for titles you've earned and haven't been paid for (each title pays once). */
export function claimTitles(): Promise<{ rewards: Reward[]; coins: number | null } | null> {
  return rpc('claim_titles');
}

/** How many players there are and how many own each title (recounted by the server at most hourly). */
export type RecordStat = 'wins' | 'playtime' | 'runs' | 'jump' | 'airtime' | 'speed' | 'longest' | 'shortest';
export interface RecordRow { rank: number; name: string; country?: string | null; title?: string | null; supporter?: boolean; value: number; me: boolean }
/** The top 25 of an all-time record, and your own place on it (null: nothing yet). */
export function records(stat: RecordStat): Promise<{ rows: RecordRow[]; me: { rank: number; value: number } | null } | null> {
  return rpc('records', { p_stat: stat });
}
/** A player's records (null = yours): each value, and its place if that's in the top 25. */
export function recordRanks(name: string | null): Promise<Partial<Record<RecordStat, { value: number; rank: number | null }>> | null> {
  return rpc('record_ranks', { p_name: name });
}
export function titleShares(): Promise<{ players: number; owners: Record<string, number> } | null> {
  return rpc('title_shares');
}

/** Collect podium / top-10% rewards for days that have closed. */
export function settleRewards(): Promise<{ rewards: Reward[]; coins: number | null } | null> {
  return rpc('settle_rewards');
}

/** Report a skier's name ("!" on the leaderboard): 'ok', 'name' (pick a name first), 'self', 'gone'
 * (nobody has that name now), 'limit' (too many reports today), or null if offline. */
export function reportName(name: string): Promise<'ok' | 'name' | 'self' | 'gone' | 'limit' | null> {
  return rpc('report_name', { p_name: name });
}

/** Send feedback or a bug report: 'ok', 'empty', 'limit' (10 a day), 'name' (not signed in), or null if offline. Needs send_feedback in schema.sql. */
export function sendFeedback(kind: 'bug' | 'idea' | 'other', message: string, contact: string, info: Record<string, unknown>): Promise<'ok' | 'empty' | 'limit' | 'name' | null> {
  return rpc('send_feedback', { p_kind: kind, p_message: message, p_contact: contact || null, p_info: info });
}

/** True if your name was taken away after reports (you show as "Schussler 1234" until you pick a new one). */
export async function nameRemoved(): Promise<boolean> {
  return (await rpc<boolean>('name_removed')) ?? false;
}

/** A day's totals (everyone, not one player): who played, finished, played for the first time; attempts, crashes, finished runs. Needs day_totals in schema.sql. */
export interface DayTotals { played: number; finishers: number; fresh: number; freshFinishers?: number; attempts: number; crashes: number; finished: number }
export function dayTotals(day: string): Promise<DayTotals | null> {
  return rpc<DayTotals>('day_totals', { p_day: day });
}

export interface PodiumDay {
  day: string;
  players: number;
  fans?: unknown[]; // what other skiers of the day wore (untrusted too), most dressed-up first
  /** attempts … podiums: numbers for the big screen; topSpeed in m/s, null if not known. */
  rows: { name: string; title: string | null; emote?: string | null; time: number; loadout: unknown; attempts?: number; crashes?: number; topSpeed?: number | null; wins?: number; podiums?: number }[]; // 1st, 2nd, 3rd (loadout untrusted: pass through cleanLoadout)
}
/** The last finished day's top three (null: too few skiers, or offline). Needs podium in schema.sql. */
export function podium(): Promise<PodiumDay | null> {
  return rpc<PodiumDay>('podium');
}

/** One page of a day's board: `limit` rows (server caps it at 200) from rank offset + 1, plus your standing. */
/** all: a past mountain's All time board (the day's final board plus runs since it closed). */
/** Yours on a mountain. Needs my_effort in schema.sql. */
export function myEffort(day: string, track: string): Promise<Effort | null> {
  return rpc('my_effort', { p_day: day, p_track: track });
}
export function fetchBoard(day: string, track: string, offset = 0, limit = 100, all = false): Promise<Board | null> {
  return rpc<Board>('board', { p_day: day, p_track: track, p_limit: limit, p_offset: offset, p_all: all });
}

/** A page of a day's runs with their inputs, fastest first, up to 250 (day_runs in schema.sql): for the overlay video. */
export function dayRuns(day: string, track: string, offset: number, limit = 250): Promise<{ name: string; title: string | null; time: number; inputs: number[]; loadout: unknown }[] | null> {
  return rpc('day_runs', { p_day: day, p_track: track, p_offset: offset, p_limit: limit });
}

export interface NextRun { rank: number; name: string; title?: string | null; supporter?: boolean; time: number; inputs: number[]; loadout?: unknown }
/** The skier just ahead of a time (null = no time yet: the last one on the board), with their inputs.
 * run is null when nobody is ahead; null = couldn't ask. Needs next_run in schema.sql. */
export function nextRun(day: string, track: string, time: number | null, all = false): Promise<{ run: NextRun | null } | null> {
  return rpc('next_run', { p_day: day, p_track: track, p_time: time, p_all: all });
}

/** A skier's run on a day's leaderboard, with inputs and outfit (untrusted), to watch it. name null = your own.
 * run is null if they have none, or if it's private or for their friends until the day is over (then locked says whose);
 * null = couldn't ask. Needs watch_run in schema.sql. */
export interface Watched { run: NextRun | null; locked?: { name: string; rank: number; time: number; private?: boolean } | null }
export function watchRun(day: string, track: string, name: string | null, all = false): Promise<Watched | null> {
  return rpc('watch_run', { p_day: day, p_track: track, p_name: name, p_all: all });
}

/** Your best time on each day you've skied (that day or since), for the calendar. Null if offline. Needs my_days in schema.sql. */
export function myDays(): Promise<Record<string, number> | null> {
  return rpc('my_days');
}

/** The game's date: days change at midnight US Eastern, the same moment worldwide. */
export function gameDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** How far players get, to see where new players stop (log_step in supabase/schema.sql). Anonymous. */
export type Step = 'open' | 'bunny_start' | 'bunny_done' | 'race_start' | 'race_finish' | 'race_2' | 'race_5' | 'race_10'
  | 'calendar' | 'cal_locked' | 'cal_pack'; // opened the calendar, picked a locked mountain, went to the supporter pack from it
const STEPS_KEY = 'skidle.steps'; // {day, done: steps already logged that day}
const stepsSending = new Set<string>();
function stepsDone(day: string): Step[] {
  try {
    const s = JSON.parse(localStorage.getItem(STEPS_KEY) ?? 'null') as { day?: string; done?: Step[] } | null;
    return s?.day === day && Array.isArray(s.done) ? s.done : [];
  } catch {
    return [];
  }
}
/** Note that this player reached a step today: once per step and day, only on the live site. */
export function logStep(step: Step): void {
  if (!/^(www\.)?schussle\.com$/.test(location.hostname)) return; // (not from dev or the benchmark)
  const day = gameDate();
  if (stepsSending.has(day + step) || stepsDone(day).includes(step)) return;
  stepsSending.add(day + step);
  void (async () => {
    const args: Record<string, unknown> = { p_step: step };
    if (step === 'open') {
      try {
        args.p_src = sessionStorage.getItem('skidle.src'); // set in index.html, where the visit is counted
      } catch {
        /* storage blocked */
      }
      args.p_device = matchMedia('(pointer: coarse)').matches ? 'mobile' : 'pc';
    }
    const c = await client();
    const ok = c ? !(await c.rpc('log_step', args).then((r) => r.error, (e: unknown) => e)) : false;
    if (!ok) return void stepsSending.delete(day + step); // try again next time
    try {
      localStorage.setItem(STEPS_KEY, JSON.stringify({ day, done: [...stepsDone(day), step] }));
    } catch {
      /* storage blocked: stepsSending stops repeats for this visit */
    }
  })();
}

/** Skiing by a player with no name: how much, on which mountain (src/unnamedPlay.ts). Only on the live site. False: not saved. */
export function logUnnamed(day: string, runs: number, ticks: number, finished: number, leaving = false): Promise<boolean> {
  return count('log_unnamed', { p_day: day, p_runs: runs, p_ticks: ticks, p_finished: finished }, leaving);
}

/** A patch note was on screen (src/news.ts). seconds: since the last call. end: its last line was reached (null: it fits
 * without scrolling). left: how it was closed (null: still open, or the page was left). */
export interface NoteView { how: 'popup' | 'bell'; seconds: number; end: boolean | null; left: 'ok' | 'all' | 'close' | null }
export function logNote(note: string, v: NoteView, leaving = false): Promise<boolean> {
  return count('log_note', { p_note: note, p_how: v.how, p_seconds: v.seconds, p_end: v.end, p_left: v.left }, leaving);
}

/** Send a number for the daily report. Only from the live site. leaving: the page may be closing. False: not saved. */
async function count(fn: string, args: Record<string, unknown>, leaving: boolean): Promise<boolean> {
  if (!/^(www\.)?schussle\.com$/.test(location.hostname)) return true;
  const c = await client();
  const { data } = (await c?.auth.getSession()) ?? { data: { session: null } };
  if (!data.session) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${data.session.access_token}`, 'content-type': 'application/json' },
      body: JSON.stringify(args),
      keepalive: leaving,
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Milliseconds until the next daily reset (midnight US Eastern). */
export function msToReset(now = new Date()): number {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(now)
    .reduce<Record<string, number>>((o, x) => (x.type === 'literal' ? o : { ...o, [x.type]: Number(x.value) }), {});
  return (86400 - (p.hour * 3600 + p.minute * 60 + p.second)) * 1000 - now.getMilliseconds();
}

// --- Live matches (src/live/, supabase/live.sql).
export interface LivePlayer {
  // best: this round's; top: the whole match's
  i: number; me?: true; name: string; bot?: true; title?: string; supporter?: true;
  best?: number; top?: number; finished: number; place?: number; why?: 'cut' | 'left'; coins?: number; globes?: number;
  prize?: 'half' | 'party' | 'new'; // yours only: why the prizes were small or none
  piece?: string; points?: number; // yours only: the piece of the set it gave, or points towards the next
  came?: number; // joined while it was running, after this many rounds …
  share?: [number, number]; // … and once it's over (yours only): the rounds you played, of how many. Prizes are that share
  loadout?: unknown; // the first time only
  run?: number; from?: number; inputs?: number[]; // their try: inputs go in from `from` on
  at?: number; // when it set off, ms after the start of the match
  talked?: true; // they said something in the match's chat (once it's over)
  friend?: 'none' | 'sent' | 'asked' | 'friends'; // how you stand with them; only before the start and once it's over, and never for bots
}
/** A message in a match's chat. i: their slot (missing: only watching). */
export interface LiveMessage { id: number; name: string; text: string; me?: true; i?: number }
/** Your way to the set: pieces you have, and points (of how many) towards the next. */
export interface LiveSet { had: number; points: number; of: number }
/** Times in seconds on the server's clock. cuts: when each round's time is up; done: how many are
 * over; then: grace to finish a run, check for the last times to come in, and rest from the cut to the next start. */
export interface LiveState { now: number; starts: number | null; ended: number | null; cuts: number[] | null; done: number; grace: number; check: number; rest: number; quick: boolean; next: string | null;
  seeking: number | null; /* a lobby looking for a public match: how many are waiting in all */ need?: number | null; /* a public match before its start: how many more real people it waits for */ found: string | null; /* … and the match it got */ pals: number | null; /* a party for public matches: how many fit (null: a lobby for a private match) */ party: string | null; /* the lobby you came from */
  watch: boolean; /* you're only watching */ watchers: string[] | null; mine: boolean; /* you're the host */ boss: string | null;
  set_to: { map: string; pace: LivePace; max: number; mins: number } | null; /* a private lobby: what its host chose, and about how long that takes */ emote: string | null; /* the winner's, once it's over */
  chat?: LiveMessage[] | null; /* new messages */
  host: number | null; set?: LiveSet | null; /* once a public match is over */ players: LivePlayer[] }
export type LivePace = 'short' | 'normal' | 'long';
type LiveError = { error: string };
export const liveNow = (): Promise<{ waiting: number; playing: number; set?: LiveSet } | null> => rpc('live_now');
export const liveWait = (): Promise<{ waiting?: number; busy?: boolean; room?: string; late?: number | null; /* it's running already: which round it's in */ error?: string } | null> => rpc('live_wait');
export const liveUnwait = (): Promise<null> => rpc('live_unwait');
/** A lobby. party: friends who look for a public match together; otherwise for a private match. */
export const liveCreate = (party: boolean): Promise<{ room?: string; error?: string } | null> => rpc('live_create', { p_party: party });
/** The host of a private match picks the mountain ('random': another one) or how long the rounds are. */
export const liveSet = (room: string, what: { map?: string; pace?: LivePace }): Promise<{ ok?: true; error?: string } | null> => rpc('live_set', { p_room: room, p_map: what.map ?? null, p_pace: what.pace ?? null });
/** Every mountain a private match can be on (day: a past daily one). */
export interface LiveMap { id: string; name: string; day: string | null }
export const liveMaps = (): Promise<LiveMap[] | null> => rpc('live_maps');
/** In a private lobby: watch, or play after all. */
export const liveRole = (room: string, watch: boolean): Promise<{ ok?: true; error?: string } | null> => rpc('live_role', { p_room: room, p_watch: watch });
/** lobby: it hasn't been started yet. watch: only to watch it. */
export const liveJoin = (room: string): Promise<{ room?: string; lobby?: boolean; watch?: boolean; map?: string; track?: string; error?: string } | null> => rpc('live_join', { p_room: room });
export const liveStart = (room: string): Promise<{ ok?: true; error?: string } | null> => rpc('live_start', { p_room: room });
/** Your online friends, to invite into this lobby. any: whether you have friends at all. */
export interface LivePal { name: string; title?: string | null; state: 'in' | 'busy' | 'invited' | 'declined' | 'free' }
export const livePals = (room: string): Promise<{ any: boolean; online: LivePal[] } | null> => rpc('live_pals', { p_room: room });
export const liveInvite = (room: string, name: string): Promise<{ ok?: true; error?: string } | null> => rpc('live_invite', { p_room: room, p_name: name });
/** Lobbies friends invite you to (at: when, so a new one for the same lobby shows again; party: for public matches; in: how many are there). */
export interface LiveInvited { room: string; at: number; name: string; title?: string | null; party: boolean; in: number }
export const liveInvited = (): Promise<{ friends: boolean; invites: LiveInvited[] } | null> => rpc('live_invited');
export const liveDecline = (room: string): Promise<null> => rpc('live_decline', { p_room: room });
/** The host has the lobby look for a public match together (or stop). */
export const liveSeek = (room: string, on: boolean): Promise<{ ok?: true; error?: string } | null> => rpc('live_seek', { p_room: room, p_on: on });
export const liveRematch = (room: string): Promise<{ room?: string; error?: string } | null> => rpc('live_rematch', { p_room: room });
export const liveLeave = (room: string): Promise<null> => rpc('live_leave', { p_room: room });
export const liveSync = (room: string, run: number, inputs: number[], gates: number, have: Record<string, [number, number]>, loadout: unknown, at: number | null, chat: number | null = null): Promise<LiveState | LiveError | null> =>
  rpc('live_sync', { p_room: room, p_run: run, p_inputs: inputs, p_gates: gates, p_have: have, p_loadout: loadout, p_at: at, p_chat: chat });
/** Report what someone said in the match: 'ok', 'gone', 'self' or 'limit'. */
export const liveReport = (room: string, name: string): Promise<string | null> => rpc('live_report', { p_room: room, p_name: name });
/** Say something to everyone in the match. */
export const liveSay = (room: string, text: string): Promise<{ ok?: true; error?: string } | null> => rpc('live_say', { p_room: room, p_text: text });
/** A line between everyone in a match (src/live/wire.ts), for what they press. Null: it couldn't be opened. send: false if it isn't connected right now. */
export interface LiveLink { send(m: unknown): boolean; close(): void }
export async function liveLink(room: string, hear: (m: unknown) => void): Promise<LiveLink | null> {
  const c = await client();
  if (!c) return null;
  try {
    let up = false;
    const ch = c.channel(`match:${room}`, { config: { broadcast: { self: false, ack: false } } });
    ch.on('broadcast', { event: 'k' }, (m) => hear(m.payload)).subscribe((s) => (up = s === 'SUBSCRIBED'));
    return {
      send(m) {
        if (up) void ch.send({ type: 'broadcast', event: 'k', payload: m }); // (never while it's down: it would go as a web request each)
        return up;
      },
      close: () => void c.removeChannel(ch),
    };
  } catch (e) {
    console.warn('No quick line to the match:', e);
    return null;
  }
}
/** Have a finished try checked: null if it didn't get there. */
export async function liveFinish(room: string, inputs: number[]): Promise<{ ok?: true; time?: number; best?: number; error?: string } | null> {
  const c = await client();
  const { data } = (await c?.auth.getSession()) ?? { data: { session: null } };
  if (!data.session) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/live`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${data.session.access_token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ room, inputs }),
    });
    const r = await res.json();
    return r.error === 'failed' ? null : r;
  } catch (e) {
    console.warn('Live run not sent:', e);
    return null;
  }
}
