// Online leaderboard (Supabase). The library is loaded lazily, after the game is running, so it
// never slows down the first run. Every call fails soft (returns null) so the game works offline.
// Players get an anonymous account on first use: no sign-up. See supabase/schema.sql.
import type { SupabaseClient } from '@supabase/supabase-js';

// Public by design: these two ship inside the page. The database rules decide what they allow.
const SUPABASE_URL = 'https://cfjevgajijccnodwqbqf.supabase.co';
const SUPABASE_KEY = 'sb_publishable_fO3VYOLwLA7ok7ldZBuhsQ_F3TcB1FN';

export type Standing = { rank: number | null; time: number | null; total: number };
export type BoardRow = { rank: number; name: string; time: number; me: boolean };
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

/** Post a run (the server keeps it only if it beats your best for the day). */
export function submitRun(day: string, track: string, time: number, ticks: number, inputs: number[]): Promise<Standing | null> {
  return rpc<Standing>('submit_run', { p_day: day, p_track: track, p_time: time, p_ticks: ticks, p_inputs: inputs });
}

export function fetchBoard(day: string, track: string): Promise<Board | null> {
  return rpc<Board>('board', { p_day: day, p_track: track, p_limit: 100 });
}

/** The day's fastest run with its inputs (run-length encoded), or null. Needs top_run in schema.sql. */
export function topRun(day: string, track: string): Promise<{ name: string; time: number; inputs: number[] } | null> {
  return rpc('top_run', { p_day: day, p_track: track });
}

/** The game's date: days change at midnight US Eastern, the same moment worldwide. */
export function gameDate(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Milliseconds until the next daily reset (midnight US Eastern). */
export function msToReset(now = new Date()): number {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(now)
    .reduce<Record<string, number>>((o, x) => (x.type === 'literal' ? o : { ...o, [x.type]: Number(x.value) }), {});
  return (86400 - (p.hour * 3600 + p.minute * 60 + p.second)) * 1000 - now.getMilliseconds();
}
